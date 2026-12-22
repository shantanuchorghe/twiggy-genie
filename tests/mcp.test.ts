import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { POST } from '../app/api/eval/token/route.ts';
import { handleMcp } from '../lib/mcp.ts';
import { tools } from '../lib/commerce.ts';
process.env.TWIGGY_DB = ':memory:';

test('authenticated SDK client discovers and calls tools through Streamable HTTP', async () => {
  const url = new URL('http://localhost/mcp');
  assert.equal((await handleMcp(new Request(url, { method: 'POST' }))).status, 401);
  const response = await POST(
    new Request('http://localhost/api/eval/token', {
      method: 'POST',
      body: JSON.stringify({ diet: 'veg', city: 'Bengaluru', budget: 500, allergens: [] }),
    }),
  );
  const { token } = await response.json();
  const client = new Client({ name: 'genie-tests', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: 'Bearer ' + token } },
      fetch: async (input, init) => handleMcp(new Request(input, init)),
    }),
  );
  try {
    const list = (await client.listTools()).tools;
    assert.deepEqual(list.map((t) => t.name).sort(), Object.keys(tools).sort());
    assert.ok(list.every((t) => t.outputSchema));
    const call = async (name: string, args = {}) =>
      (await client.callTool({ name, arguments: args })) as {
        structuredContent?: Record<string, unknown>;
        content: unknown;
        isError?: boolean;
      };
    const menu = await call('get_menu', { restaurant_id: 'R001' });
    assert.ok(menu.structuredContent, JSON.stringify(menu.content));
    assert.equal((await call('add_to_cart', { dish_id: 'D0001' })).structuredContent?.total, 343);
    assert.equal((await call('place_order', {})).isError, true);
    const id = (await call('preview_order')).structuredContent?.confirmation_id;
    assert.ok(id);
    assert.ok((await call('place_order', { confirmation_id: id })).structuredContent?.order);
    assert.equal((await call('place_order', { confirmation_id: id })).isError, true);
  } finally {
    await client.close();
  }
});
