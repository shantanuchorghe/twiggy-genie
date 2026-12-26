import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profileSchema } from '../lib/catalog.ts';
import { fresh, tools } from '../lib/commerce.ts';
import { register, read } from '../lib/db.ts';
import { respond } from '../lib/genie.ts';
import { parseProposal, planSearch } from '../lib/planner.ts';
import { POST } from '../app/api/[...path]/route.ts';
import { GET as stream } from '../app/api/orders/stream/route.ts';

process.env.TWIGGY_DB = ':memory:';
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
  const token = register(profile);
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
  assert.equal(read(token).orders.length, 0);
  const result = await turn('yes', second.confirmation_id);
  const id = result.state.order.order_id;
  const watch = (value: string) => stream(new Request('http://localhost/api/orders/stream?id=' + id,
    { headers: { Cookie: 'genie=' + value } }));
  assert.equal(watch(register(profile)).status, 404);
  const reader = watch(token).body!.getReader();
  try {
    assert.match(new TextDecoder().decode((await reader.read()).value), /PLACED/);
  } finally { await reader.cancel(); }
});
