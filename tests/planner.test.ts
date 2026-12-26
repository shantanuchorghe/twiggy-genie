import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aiEnabled, planSearch } from '../lib/planner.ts';

test('provider fallback isolates keys, respects cancellation and stops on success', async t => {
  process.env.GEMINI_API_KEY = 'google-test';
  process.env.GROQ_API_KEY = 'groq-test';
  process.env.GENIE_API_KEY = 'legacy-test';
  const calls: string[] = [];
  const controller = new AbortController();
  const run = () => planSearch('dosa', controller.signal);
  const success = () => Response.json({ choices: [{ message: { tool_calls: [
    { function: { name: 'search_restaurants', arguments: '{"query":"dosa"}' } },
  ] } }] });
  let reply = () => new Response(null, { status: 429 });
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const host = new URL(url).host;
    calls.push(host + ' ' + new Headers(init.headers).get('authorization'));
    return host === 'api.groq.com' ? success() : reply();
  });
  assert.ok(aiEnabled());
  assert.deepEqual(await run(), { query: 'dosa' });
  assert.deepEqual(calls, ['generativelanguage.googleapis.com Bearer google-test', 'api.groq.com Bearer groq-test']);
  reply = success;
  await run();
  assert.equal(calls.length, 3);
  reply = () => Response.json({});
  assert.deepEqual(await run(), { query: 'dosa' });
  assert.equal(calls.length, 5);
  reply = () => { controller.abort(); throw new Error('cancelled'); };
  assert.equal(await run(), undefined);
  assert.equal(calls.length, 6);
  process.env.GROQ_API_KEY = '';
  assert.equal(await planSearch('dosa', new AbortController().signal), undefined);
  assert.equal(calls.length, 7);
  process.env.GEMINI_API_KEY = process.env.GENIE_API_KEY = '';
  assert.equal(aiEnabled(), false);
});
