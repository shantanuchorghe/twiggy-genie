import test from 'node:test';
import assert from 'node:assert/strict';
import { change, register, read, shareCart, visitCart } from '../lib/db.ts';
import { tools } from '../lib/commerce.ts';
import { profileSchema } from '../lib/catalog.ts';
import { normalize } from '../lib/genie.ts';

import '../scripts/test-db.mjs';

test('group invitations isolate hosts, preserve limits and invalidate stale previews', async () => {
  const host = await register(profileSchema.parse({ city: 'Bengaluru', diet: 'veg', budget: 750 }));
  const guest = await register(profileSchema.parse({ city: 'Pune', diet: 'veg', budget: 500 }));
  await assert.rejects(() => shareCart(guest, true));
  const preview = await change(host, s => {
    tools.add_to_cart.call(s, { dish_id: 'D0001' });
    return tools.preview_order.call(s, {});
  });
  const code = (await shareCart(host, true)).code!;
  const view = await visitCart(code);
  assert.deepEqual(Object.keys(view).sort(), ['items', 'lines', 'restaurant', 'total']);
  assert.ok(view.items.every(i => i.veg_type === 'veg'));
  await assert.rejects(() => visitCart(code, 'D0027'));
  assert.equal((await visitCart(code, 'D0001')).total, 686);
  assert.equal((await read(guest)).cart.total, 0);
  await assert.rejects(() => visitCart(code, 'D0001'));
  await assert.rejects(() => change(host, s => tools.place_order.call(s, {confirmation_id:preview.confirmation_id})));
  const next = (await shareCart(host, true)).code!;
  await assert.rejects(() => visitCart(code));
  await change(host, s => { s.group!.expires = 0; });
  await assert.rejects(() => visitCart(next));
  const final = (await shareCart(host, true)).code!;
  await shareCart(host, false);
  await assert.rejects(() => visitCart(final));
  const checkout = (await shareCart(host, true)).code!;
  await change(host, s => tools.place_order.call(s, {confirmation_id: tools.preview_order.call(s, {}).confirmation_id}));
  await assert.rejects(() => visitCart(checkout));
});

test('Hinglish dietary exclusions, browsing and cart edits', () => {
  assert.equal(normalize('Shakahari dikhao 300 rupay ke andar bina moongphali'), 'vegetarian show under 300 without peanuts');
  assert.equal(normalize('doodh ke bina'), 'without milk');
  assert.equal(normalize('cart khaali kar do'), 'clear cart');
});
