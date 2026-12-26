import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const remote = process.env.SMOKE_URL;
const base = remote || 'http://127.0.0.1:3187';
const dir = await mkdtemp(join(tmpdir(), 'twiggy-'));
const server = remote ? null : spawn(process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '3187'], {
    stdio: 'inherit',
    env: { ...process.env, TWIGGY_DB: join(dir, 'smoke.sqlite'), GEMINI_API_KEY: '', GROQ_API_KEY: '', GENIE_API_KEY: '' },
  });
const client = new Client({ name: 'twiggy-live-test', version: '1.0' });
async function post(path, body, token) {
  const response = await fetch(new URL(path, base), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, 200, path + ' returned ' + response.status);
  return response;
}
try {
  for (let i = 0; i < 60; i++) {
    if (server && server.exitCode !== null) throw Error('Server stopped before startup');
    const home = await fetch(base, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (home?.ok && (await home.text()).includes('Your cart')) break;
    if (i === 59) throw Error('Web app did not start');
    await sleep(500);
  }
  const profile = { city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 500 };
  const { token } = await (await post('/api/eval/token', profile)).json();
  const url = new URL('/mcp', base);
  assert.equal((await fetch(url, { method: 'POST' })).status, 401);
  await client.connect(new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { Authorization: 'Bearer ' + token } },
  }));
  const { tools } = await client.listTools();
  assert.equal(tools.length, 8);
  const call = (name, args = {}) => client.callTool({ name, arguments: args });
  const menu = await call('get_menu', { restaurant_id: 'R001' });
  assert.ok(menu.structuredContent.items.some(item => item.id === 'D0001'));
  assert.ok((await call('add_to_cart', { dish_id: 'D0002' })).isError);
  assert.equal((await call('add_to_cart', { dish_id: 'D0001' })).structuredContent.total, 343);
  const { confirmation_id } = (await call('preview_order')).structuredContent;
  const results = await Promise.all([call('place_order', { confirmation_id }), call('place_order', { confirmation_id })]);
  assert.equal(results.filter(result => result.structuredContent?.order).length, 1);
  const order_id = results.find(result => result.structuredContent?.order).structuredContent.order.order_id;
  assert.equal((await call('cancel_order', { order_id })).structuredContent.status, 'CANCELLED');
  const chat = async (message, confirmation_id) => {
    const response = await post('/api/chat', { message, confirmation_id }, token);
    const events = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
    assert.ok(events.some(event => event.tool));
    return events.at(-1);
  };
  const review = await chat('Something spicy under 300 in 30 minutes');
  assert.equal(review.kind, 'review');
  assert.ok(review.state.cart.total <= 300);
  assert.equal((await chat('yes', review.confirmation_id)).kind, 'placed');
  console.log('Passed live HTTP checks for HTML, token, MCP, duplicate checkout, cancellation and chat.');
} finally {
  await client.close().catch(() => {});
  if (server && server.exitCode === null) {
    const exited = new Promise(resolve => server.once('exit', resolve));
    server.kill();
    await Promise.race([exited, sleep(3000)]);
    if (server.exitCode === null && !server.signalCode) server.kill('SIGKILL');
  }
  await rm(dir, { recursive: true, force: true });
}
