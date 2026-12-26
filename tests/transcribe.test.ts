import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transcribe } from '../lib/transcribe.ts';

const recording = (type = 'audio/webm;codecs=opus') => new Request('http://localhost/api/transcribe', {
  method: 'POST', body: 'sample', headers: { 'Content-Type': type, 'Content-Length': '6' },
});

test('Gemini transcription preserves Hindi and rejects silence and provider failures', async t => {
  process.env.GEMINI_API_KEY = '';
  assert.equal((await transcribe(recording())).status, 503);
  process.env.GEMINI_API_KEY = 'test-only';
  assert.equal((await transcribe(recording('text/plain'))).status, 415);
  const text = 'मुझे एक वड़ा पाव चाहिए।';
  let transcript = text;
  let status = 200;
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
    assert.equal(new Headers(options.headers).get('x-goog-api-key'), 'test-only');
    const body = JSON.parse(String(options.body));
    assert.equal(body.store, false);
    assert.equal(body.input[0].mime_type, 'audio/webm');
    assert.equal(body.input[0].data, Buffer.from('sample').toString('base64'));
    return Response.json({ steps: [
      { type: 'user_input', content: [{ type: 'text', text: 'ignored' }] },
      { type: 'model_output', content: [{ type: 'text', text: transcript }] },
    ] }, { status });
  });
  assert.deepEqual(await (await transcribe(recording())).json(), { text });
  transcript = '[NO_SPEECH]';
  assert.equal((await transcribe(recording())).status, 422);
  status = 429;
  assert.equal((await transcribe(recording())).status, 429);
  status = 500;
  assert.equal((await transcribe(recording())).status, 502);
});
