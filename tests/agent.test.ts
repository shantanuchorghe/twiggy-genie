import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profileSchema } from '../lib/catalog.ts';
import { fresh, tools } from '../lib/commerce.ts';
import { register, read } from '../lib/db.ts';
import { respond } from '../lib/genie.ts';
import { parseProposal, planSearch } from '../lib/planner.ts';
import { POST } from '../app/api/[...path]/route.ts';
import { GET as stream } from '../app/api/orders/stream/route.ts';

import '../scripts/test-db.mjs';
process.env.GEMINI_API_KEY = process.env.GROQ_API_KEY = process.env.GENIE_API_KEY = '';
const profile = profileSchema.parse({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 500 });
const proposal = (name: string, args: unknown) => ({
  choices: [{ message: { tool_calls: [{ function: { name, arguments: JSON.stringify(args) } }] } }],
});

test('the planner can constrain search but cannot place orders or forge a checkout', async () => {
  assert.equal(parseProposal(proposal('place_order', { confirmation_id: 'fake' })), undefined);
  assert.equal(parseProposal(proposal('search_restaurants', { name: 'checkout' })), undefined);
  const original = globalThis.fetch;
  process.env.GENIE_API_KEY = 'test-only';
  try {
    globalThis.fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.tools.length, 1);
      assert.equal(body.tools[0].function.name, 'search_restaurants');
      return Response.json(proposal('search_restaurants', { query: 'dosa', max_price: 9999 }));
    };
    const suggestion = await planSearch('fermented rice crepe', new AbortController().signal);
    assert.equal(suggestion?.query, 'dosa');
    assert.equal(respond(fresh(profile), 'fermented rice crepe').kind, 'ask');
    const s = fresh(profile);
    assert.equal(respond(s, 'fermented rice crepe', suggestion).kind, 'review');
    assert.match(s.cart.items[0].name, /dosa/i);
    assert.ok(s.cart.total <= profile.budget);
    assert.equal(s.orders.length, 0);
    assert.equal(await planSearch('yes', new AbortController().signal), undefined);
  } finally {
    globalThis.fetch = original;
    process.env.GENIE_API_KEY = '';
  }
});

test('an AI dosa search in Pune cannot select paneer from Dosa Point', () => {
  const s = fresh({ ...profile, city: 'Pune', allergens: [] });
  respond(s, 'fermented rice crepe', { query: 'dosa' });
  assert.match(s.cart.items[0].name, /dosa/i);
});

test('browsing is read-only and only a current suggested dish can be picked', () => {
  const s = fresh(profile);
  const r = respond(s, 'show dosa options under 400');
  assert.ok(r.choices?.length);
  assert.equal(s.cart.total, 0);
  assert.equal(respond(s, 'pick ' + r.choices[0].id).kind, 'review');
  assert.throws(() => tools.add_to_cart.call(s, { dish_id: s.cart.items[0].id, quantity: 10 }));
  assert.equal(respond(s, 'pick ' + r.choices[0].id).kind, 'ask');
  assert.equal(respond(s, 'clear cart').kind, 'info');
  assert.equal(s.cart.total, 0);
});

test('Hinglish, saved orders and allergy changes preserve confirmation boundaries', () => {
  const s = fresh(profile);
  assert.equal(respond(s, 'teekha 300 ke andar, moongfali nahi').kind, 'review');
  assert.ok(s.cart.total <= 300 && s.cart.items[0].spice_level >= 4);
  assert.equal(respond(s, 'haan').kind, 'placed');
  assert.equal(respond(s, 'my usual').kind, 'review');
  assert.equal(s.orders.length, 1);
  respond(s, 'clear cart');
  s.profile = { ...profile, budget: 1 };
  assert.equal(respond(s, 'my usual').kind, 'refused');
  assert.equal(s.cart.total, 0);
  assert.equal(s.orders.length, 1);
});

test('a stale chat tab cannot approve a newer preview and order events are private', async () => {
  const token = await register(profile);
  const chat = (message: string, confirmation_id?: string) => POST(new Request('http://localhost/api/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ message, confirmation_id }),
  }));
  async function turn(message: string, id?: string) {
    const response = await chat(message, id);
    assert.equal(response.status, 200);
    return JSON.parse((await response.text()).trim().split('\n').at(-1)!);
  }
  const first = await turn('dosa');
  const second = await turn('review cart');
  assert.notEqual(first.confirmation_id, second.confirmation_id);
  assert.equal((await chat('yes', first.confirmation_id)).status, 409);
  assert.equal((await read(token)).orders.length, 0);
  const result = await turn('yes', second.confirmation_id);
  const id = result.state.order.order_id;
  const watch = (value: string) => stream(new Request('http://localhost/api/orders/stream?id=' + id,
    { headers: { Cookie: 'genie=' + value } }));
  assert.equal((await watch(await register(profile))).status, 404);
  const reader = (await watch(token)).body!.getReader();
  try {
    assert.match(new TextDecoder().decode((await reader.read()).value), /PLACED/);
  } finally { await reader.cancel(); }
});

test('Hindi voice requests distinguish an unavailable dish from an unknown request', () => {
  const s = fresh({ ...profile, city: 'Pune', allergens: [] });
  for (const message of ['मुझे एक पिज़्ज़ा खाना है।', 'मुझे एक पिज्जा चाहिए', 'एक पिज़्ज़ा']) {
    const reply = respond(s, message);
    assert.ok(reply.trace.some(({ tool }) => tool === 'search_restaurants'));
    assert.match(reply.text, /pizza/i);
    assert.ok(reply.choices?.length);
    assert.equal(s.cart.items.length, 0);
  }
  const options = respond(s, '३५० रुपये के अंदर डोसा दिखाओ।');
  assert.ok(options.choices?.length);
  assert.ok(options.choices.every(item => /dosa/i.test(item.name) && item.price <= 350));
  respond(s, 'मुझे डोसा नहीं चाहिए।');
  assert.equal(s.cart.items.length, 0);
  assert.equal(respond(s, 'मुझे एक डोसा खाना है।').kind, 'review');
  assert.match(s.cart.items[0].name, /dosa/i);
  assert.equal(s.orders.length, 0);
});

test('Hindi and mixed-script vada pav requests search the menu before review', () => {
  for (const message of [
    'हे क्या तुम मुझे एक वडा पाव order कर सकते हो क्या?',
    'मुझे एक वड़ा पाव चाहिए।', 'वडापाव', 'एक वड़ा-पाव', 'wada pav',
  ]) {
    const s = fresh({ ...profile, city: 'Pune', allergens: [] });
    respond(s, 'मुझे एक पिज़्ज़ा खाना है।');
    const reply = respond(s, message);
    assert.equal(reply.kind, 'review', message);
    assert.ok(reply.trace.some(({ tool }) => tool === 'search_restaurants'));
    assert.match(s.cart.items[0].name, /vada pav/i);
    assert.equal(s.cart.items[0].quantity, 1);
    assert.equal(s.orders.length, 0);
  }
  const s = fresh({ ...profile, city: 'Pune', allergens: [] });
  const options = respond(s, 'वड़ा  पाव दिखाओ');
  assert.ok(options.choices?.length);
  assert.ok(options.choices.every(item => /vada pav/i.test(item.name)));
  respond(s, 'वड़ा पाव ऑर्डर मत करना');
  assert.equal(s.cart.items.length, 0);
});

test('Hindi and Hinglish requests for options stay read-only with an AI suggestion', () => {
  for (const message of ['वड़ा पाव दिखाना', 'vada pav dikha do', 'वड़ा पाव के ऑप्शन बताइए', 'vada pav mein kya kya hai?']) {
    const s = fresh({ ...profile, city: 'Pune', allergens: [] });
    const reply = respond(s, message, { query: 'vada pav', max_price: 250 });
    assert.equal(reply.kind, 'info', message);
    assert.ok(reply.choices?.length);
    assert.ok(reply.choices.every(d => /vada pav/i.test(d.name) && d.price <= 250));
    assert.equal(s.cart.items.length, 0);
  }
});

test('spoken Hindi hundreds set the budget without multiplying portions', () => {
  const s = fresh({ ...profile, city: 'Pune', allergens: [] });
  const reply = respond(s, 'मुझे दो सौ रुपये के अंदर वड़ा पाव दिखाइए।', { query: 'vada pav', max_price: 200 });
  assert.equal(reply.kind, 'info');
  assert.equal(s.suggestions?.quantity, 1);
  assert.equal(s.suggestions?.limits.max_price, 200);
  assert.ok(reply.choices?.length);
  assert.ok(reply.choices.every(d => /vada pav/i.test(d.name) && d.price <= 200));
});

test('Gemini voices the current Hindi checkout only and cannot place orders', async t => {
  const token = await register({ ...profile, city: 'Pune', allergens: [] });
  const post = (path: string, body: unknown) => POST(new Request('http://localhost/api/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  }));
  const response = await post('chat', { message: 'one vada pav' });
  const { speech, state } = JSON.parse((await response.text()).trim().split('\n').at(-1)!);
  assert.ok(speech.includes(state.cart.total + ' रुपये'));
  assert.ok(speech.includes(state.cart.eta_minutes + ' मिनट'));
  assert.ok(speech.includes('क्या मैं ऑर्डर कर दूँ?'));
  assert.equal((await post('speech', { text: 'arbitrary script' })).status, 409);
  assert.equal((await post('speech', { text: speech })).status, 503);
  process.env.GEMINI_API_KEY = 'test-only';
  try {
    t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      assert.equal(body.input[0].content[0].text, speech);
      assert.equal(body.store, false);
      return Response.json({ steps: [{ content: [{ type: 'audio', mime_type: 'audio/wav', data: 'UklGRg==' }] }] });
    });
    const audio = await post('speech', { text: speech });
    assert.equal(audio.headers.get('content-type'), 'audio/wav');
    assert.equal(await audio.text(), 'RIFF');
    assert.equal((await read(token)).orders.length, 0);
    await post('clear', {});
    assert.equal((await post('speech', { text: speech })).status, 409);
  } finally { process.env.GEMINI_API_KEY = ''; }
});
