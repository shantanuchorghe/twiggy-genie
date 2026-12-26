import test from 'node:test';
import assert from 'node:assert/strict';
import { change, register, read, shareCart, visitCart } from '../lib/db.ts';
import { tools } from '../lib/commerce.ts';
import { profileSchema } from '../lib/catalog.ts';
import { normalize } from '../lib/genie.ts';

process.env.TWIGGY_DB = ':memory:';

test('group invitations isolate hosts, preserve limits and invalidate stale previews', () => {
  const host = register(profileSchema.parse({ city: 'Bengaluru', diet: 'veg', budget: 750 }));
  const guest = register(profileSchema.parse({ city: 'Pune', diet: 'veg', budget: 500 }));
  assert.throws(() => shareCart(guest, true));
  const preview = change(host, s => {
    tools.add_to_cart.call(s, { dish_id: 'D0001' });
    return tools.preview_order.call(s, {});
  });
  const code = shareCart(host, true).code!;
  const view = visitCart(code);
  assert.deepEqual(Object.keys(view).sort(), ['items', 'lines', 'restaurant', 'total']);
  assert.ok(view.items.every(i => i.veg_type === 'veg'));
  assert.throws(() => visitCart(code, 'D0027'));
  assert.equal(visitCart(code, 'D0001').total, 686);
  assert.equal(read(guest).cart.total, 0);
  assert.throws(() => visitCart(code, 'D0001'));
  assert.throws(() => change(host, s => tools.place_order.call(s, {confirmation_id:preview.confirmation_id})));
  const next = shareCart(host, true).code!;
  assert.throws(() => visitCart(code));
  change(host, s => { s.group!.expires = 0; });
  assert.throws(() => visitCart(next));
  const final = shareCart(host, true).code!;
  shareCart(host, false);
  assert.throws(() => visitCart(final));
  const checkout = shareCart(host, true).code!;
  change(host, s => tools.place_order.call(s, {confirmation_id: tools.preview_order.call(s, {}).confirmation_id}));
  assert.throws(() => visitCart(checkout));
});

test('Hinglish dietary exclusions, browsing and cart edits', () => {
  assert.equal(normalize('Shakahari dikhao 300 rupay ke andar bina moongphali'), 'vegetarian show under 300 without peanuts');
  assert.equal(normalize('doodh ke bina'), 'without milk');
  assert.equal(normalize('cart khaali kar do'), 'clear cart');
});
