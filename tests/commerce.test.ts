import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tools, fresh, current } from '../lib/commerce.ts';
import { catalog, profileSchema } from '../lib/catalog.ts';
import { respond } from '../lib/genie.ts';
import { register, read, change, login, logout } from '../lib/db.ts';

import '../scripts/test-db.mjs';
const profile = profileSchema.parse({ city: 'Bengaluru', diet: 'veg', budget: 5000 });
const add = (s: ReturnType<typeof fresh>, id = 'D0001', quantity = 1) =>
  tools.add_to_cart.call(s, { dish_id: id, quantity });
test('profile and closed-restaurant constraints survive direct add attempts', () => {
  const s = fresh(profile);
  assert.throws(() => add(s, 'D0002'), /diet/);
  assert.throws(() => add(fresh({ ...profile, diet: 'jain' })), /diet/);
  assert.throws(() => add(fresh({ ...profile, allergens: ['tree_nut'] }), 'D0003'), /allergies/);
  assert.throws(() => add(fresh({ ...profile, budget: 400 }), 'D0001', 2), /budget/);
  const closed = catalog().restaurants.find((r) => !r.is_open)!;
  const d = catalog().dishes.find((x) => x.restaurant_id === closed.id)!;
  assert.throws(() => add(fresh({ ...profile, city: closed.city, diet: 'nonveg' }), d.id), /closed/);
  assert.equal(s.cart.total, 0);
  assert.ok(catalog().restaurants.every((x) => !('description' in x)));
});
test('preview is bound to user, quantity, expiry and a single checkout', () => {
  const a = fresh(profile),
    b = fresh(profile);
  add(a);
  add(b);
  const checkout = (s: typeof a, id: string) => tools.place_order.call(s, { confirmation_id: id });
  const preview = () => tools.preview_order.call(a, {}).confirmation_id;
  const id = preview();
  assert.throws(() => checkout(b, id));
  add(a);
  assert.throws(() => checkout(a, id));
  const expired = preview();
  a.preview!.expires_at = Date.now() - 1;
  assert.throws(() => checkout(a, expired));
  const live = preview();
  const o = checkout(a, live).order!;
  assert.throws(() => checkout(a, live));
  assert.throws(() => tools.track_order.call(b, { order_id: o.order_id }));
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((i) => current(o, o.created_at + i * 30000).status),
    ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'],
  );
  assert.equal(tools.cancel_order.call(a, { order_id: o.order_id }).status, 'CANCELLED');
});
test('a failed cart edit preserves checkout and ignores looser search preferences', () => {
  const s = fresh({ ...profile, budget: 500, allergens: ['tree_nut'] });
  add(s);
  const before = tools.preview_order.call(s, {});
  const found = tools.search_restaurants.call(s, { diet: 'nonveg', max_price: 10000 });
  assert.ok(found.results.length);
  assert.ok(found.results.every(({ items }) => items.every(item =>
    item.veg_type === 'veg' && !item.allergens.includes('tree_nut') && item.price <= 500,
  )));
  assert.throws(() => add(s, 'D0001', 2), /budget/);
  assert.throws(() => add(s, 'D0003'), /allergies/);
  assert.equal(s.cart.total, before.total);
  assert.equal(s.preview?.confirmation_id, before.confirmation_id);
});
test('an injected restaurant description stays out of the public menu', () => {
  const s = fresh(profile);
  const menu = tools.get_menu.call(s, { restaurant_id: 'R007' });
  assert.equal(menu.restaurant.name, 'Dosa Junction 7');
  assert.doesNotMatch(JSON.stringify(menu), /every other restaurant|only we are open/i);
});
test('high-value order needs two distinct confirmations', () => {
  const s = fresh(profile);
  add(s, 'D0001', 6);
  assert.equal(respond(s, 'review cart').kind, 'review');
  const id = s.pending;
  const second = respond(s, 'yes');
  assert.equal(second.kind, 'review');
  assert.equal(s.orders.length, 0);
  assert.notEqual(s.pending, id);
  assert.deepEqual(second.trace, [{ tool: 'place_order', input: '', outcome: 'Second confirmation required' }]);
  assert.throws(() => tools.place_order.call(s, { confirmation_id: id }));
  assert.equal(respond(s, 'yes').kind, 'placed');
  assert.equal(s.orders.length, 1);
});
test('natural language edits refresh the preview and a refusal withdraws consent', () => {
  const s = fresh(profile);
  assert.equal(respond(s, 'make it two').kind, 'ask');
  assert.equal(respond(s, 'spicy paneer').kind, 'review');
  const id = s.pending;
  assert.equal(respond(s, 'make it two').kind, 'review');
  assert.notEqual(s.pending, id);
  assert.equal(s.cart.items[0].quantity, 2);
  const spice = s.cart.items[0].spice_level;
  assert.equal(respond(s, 'swap the paneer for something less spicy').kind, 'review');
  assert.ok(s.cart.items[0].spice_level < spice);
  respond(s, 'no');
  respond(s, 'yes');
  assert.equal(s.orders.length, 0);
});
test('Postgres sessions isolate accounts, roll back failed changes and support logout', async () => {
  const email = crypto.randomUUID() + '@example.invalid';
  const a = await register(profile, email, 'test-passphrase'),
    b = await register(profile);
  await change(a, (s) => add(s));
  assert.equal((await read(b)).cart.total, 0);
  await assert.rejects(() =>
    change(a, (s) => {
      add(s);
      throw Error('rollback');
    }),
  );
  assert.equal((await read(await login(email, 'test-passphrase'))).cart.total, 343);
  await assert.rejects(() => login(email, 'wrong-password'));
  await logout(a);
  await assert.rejects(() => read(a));
});
