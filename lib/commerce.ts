import { isDeepStrictEqual } from 'node:util';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { allergies, allowed, catalog, restaurant, dish, travel, type Profile } from './catalog.ts';

export class RuleError extends Error {}
export const filters = z
  .object({
    query: z.string().max(100).optional(),
    cuisine: z.string().max(60).optional(),
    veg: z.boolean().optional(),
    jain: z.boolean().optional(),
    exclude_allergens: z.array(z.string()).max(20).optional(),
    restaurant_id: z.string().optional(),
    diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
    max_price: z.number().nonnegative().optional(),
    min_rating: z.number().min(0).max(5).optional(),
    max_eta: z.number().positive().optional(),
    min_spice: z.number().optional(),
    max_spice: z.number().optional(),
  })
  .strict();
export type Filters = z.infer<typeof filters>;
const item = dish.extend({ eta_minutes: z.int(), restaurant_name: z.string() });
const line = item.extend({ quantity: z.int() });
const cart = z.object({ items: line.array(), total: z.int(), eta_minutes: z.int() });
const receipt = cart.extend({
  confirmation_id: z.string(),
  expires_at: z.number(),
  extra_confirmation: z.boolean(),
});
const phases = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;
const order = cart.extend({
  order_id: z.string(),
  created_at: z.number(),
  status: z.enum([...phases, 'CANCELLED']),
  address: z.string(),
});
export type Cart = z.infer<typeof cart>;
export type Order = z.infer<typeof order>;
export type State = {
  speechDigest?: string;
  group?: { hash: string; expires: number };
  profile: Profile;
  cart: Cart;
  orders: Order[];
  preview?: z.infer<typeof receipt>;
  pending?: string;
  limits?: Filters;
  suggestions?: { ids: string[]; limits: Filters; quantity: number };
};
export const empty = (): Cart => ({ items: [], total: 0, eta_minutes: 0 });
export function fresh(profile: Profile): State {
  return { profile, cart: empty(), orders: [] };
}
export function current(o: Order, now = Date.now()): Order {
  const step = Math.max(0, Math.floor((now - o.created_at) / 30000));
  return { ...o, status: o.status === 'CANCELLED' ? 'CANCELLED' : phases[Math.min(step, 4)] };
}
export function invalidate(s: State) {
  delete s.speechDigest;
  delete s.preview;
  delete s.pending;
  delete s.suggestions;
}
function menu(s: State, id: string, f: Filters = {}) {
  const { restaurants, dishes } = catalog(),
    p = s.profile;
  const r = restaurants.find((x) => x.id === id && x.city === p.city);
  if (!r) throw new RuleError('Restaurant unavailable in ' + p.city + '.');
  const mins = travel(r, p);
  const q = f.query?.trim().toLowerCase() ?? '';
  const excluded = allergies.parse(f.exclude_allergens ?? []);
  const items = dishes
    .filter(
      (d) =>
        d.restaurant_id === id &&
        allowed(d, p) &&
        allowed(d, {
          diet: f.jain ? 'jain' : f.veg ? 'veg' : f.diet ?? 'nonveg',
          allergens: excluded,
        }) &&
        d.price <= Math.min(f.max_price ?? Infinity, p.budget) &&
        d.prep_minutes + mins <= (f.max_eta ?? Infinity) &&
        d.spice_level >= (f.min_spice ?? 0) &&
        d.spice_level <= (f.max_spice ?? 5) &&
        [d.name, r.name, r.cuisine].some((v) => v.toLowerCase().includes(q)),
    )
    .map((d) => ({ ...d, eta_minutes: d.prep_minutes + mins, restaurant_name: r.name }))
    .sort((a, b) => b.rating - a.rating || a.price - b.price);
  return { restaurant: r, items };
}
function checked(s: State, lines: Cart['items']): Cart {
  const items = lines.map(({ restaurant_id, id, quantity }) => {
    if (restaurant_id !== lines[0].restaurant_id) throw new RuleError('Keep one restaurant per cart.');
    const result = menu(s, restaurant_id);
    if (!result.restaurant.is_open) throw new RuleError('This restaurant is closed.');
    const match = result.items.find((x) => x.id === id);
    if (!match) throw new RuleError('That dish conflicts with your diet, allergies or budget.');
    if (quantity < 1 || quantity > 50) throw new RuleError('Choose between 1 and 50 portions.');
    return { ...match, quantity };
  });
  const total = items.reduce((sum, x) => sum + x.price * x.quantity, 0);
  if (s.limits && items.some(item =>
    !allowed(item, { diet: s.limits?.jain ? 'jain' : s.limits?.veg ? 'veg' : 'nonveg',
      allergens: s.limits?.exclude_allergens ?? [] }) ||
      item.eta_minutes > (s.limits?.max_eta ?? Infinity)))
    throw new RuleError('That change conflicts with the dietary or delivery limits in this cart.');
  if (total > (s.limits?.max_price ?? Infinity))
    throw new RuleError('That would exceed the spending limit you gave me for this cart.');
  if (total > s.profile.budget)
    throw new RuleError(
      'This exceeds your ₹' + s.profile.budget + ' budget. Adjust your preferences first.',
    );
  return { items, total, eta_minutes: Math.max(0, ...items.map((x) => x.eta_minutes)) };
}
const byOrder = z.object({ order_id: z.string() }).strict();
function findOrder(s: State, id: string) {
  const o = s.orders.find((x) => x.order_id === id);
  if (!o) throw new RuleError('Order not found.');
  return current(o);
}
function tool<I extends z.ZodObject, O extends z.ZodObject>(
  description: string,
  input: I,
  output: O,
  run: (s: State, args: z.infer<I>) => z.input<O>,
) {
  return {
    description,
    input,
    output,
    call: (s: State, args: unknown) => output.parse(run(s, input.parse(args))),
  };
}
export const tools = {
  search_restaurants: tool(
    'Find open restaurants and matching dishes in the profile city. Prices in INR, ETA in minutes.',
    filters,
    z.object({ results: z.array(z.object({ restaurant, items: item.array() })) }),
    (s, f) => ({
      results: catalog()
        .restaurants.filter(
          (r) =>
            r.is_open &&
            (!f.restaurant_id || r.id === f.restaurant_id) &&
            r.city === s.profile.city &&
            r.rating >= (f.min_rating ?? 0) &&
            r.cuisine.toLowerCase().includes(f.cuisine?.toLowerCase() ?? ''),
        )
        .map((r) => menu(s, r.id, f))
        .filter((x) => x.items.length)
        .sort((a, b) => b.restaurant.rating - a.restaurant.rating),
    }),
  ),
  get_menu: tool(
    'Read eligible dishes and opening status.',
    z.object({ restaurant_id: z.string() }).strict(),
    z.object({ restaurant, items: item.array() }),
    (s, a) => menu(s, a.restaurant_id),
  ),
  add_to_cart: tool(
    'Add quantity, or use mode set for an absolute count (zero removes). replace_id swaps a line atomically.',
    z
      .object({
        dish_id: z.string(),
        quantity: z.int().min(0).max(50).default(1),
        mode: z.enum(['add', 'set']).default('add'),
        replace_id: z.string().optional(),
        restaurant_id: z.string().optional(),
      })
      .strict(),
    cart,
    (s, a) => {
      const d = catalog().dishes.find((x) => x.id === a.dish_id);
      if (!a.quantity && (a.mode !== 'set' || a.replace_id))
        throw new RuleError('To remove a dish, set its quantity to zero.');
      if (!d || (a.restaurant_id && a.restaurant_id !== d.restaurant_id))
        throw new RuleError('Dish not found.');
      const old = s.cart.items.find((x) => x.id === d.id);
      if (a.replace_id && !s.cart.items.some((x) => x.id === a.replace_id))
        throw new RuleError('Choose an item in your cart.');
      const remaining = s.cart.items.filter((x) => x.id !== d.id && x.id !== a.replace_id);
      const quantity = a.quantity + (a.mode === 'add' ? (old?.quantity ?? 0) : 0);
      if (quantity) remaining.push({ ...d, quantity, eta_minutes: 0, restaurant_name: '' });
      s.cart = checked(s, remaining);
      invalidate(s);
      if (!remaining.length) { delete s.limits; delete s.group; }
      return s.cart;
    },
  ),
  view_cart: tool('Review the current cart.', z.object({}).strict(), cart, (s) => s.cart),
  preview_order: tool(
    'Review total and ETA with the user. Wait for explicit confirmation before placing.',
    z.object({}).strict(),
    receipt,
    (s) => {
      if (!s.cart.items.length) throw new RuleError('Your cart is empty.');
      invalidate(s);
      return (s.preview = {
        ...checked(s, s.cart.items),
        confirmation_id: randomUUID(),
        expires_at: Date.now() + 300000,
        extra_confirmation: s.cart.total > 2000,
      });
    },
  ),
  place_order: tool(
    'Use the latest unexpired confirmation_id after consent. If a second preview is returned, ask again and use its new ID.',
    z.object({ confirmation_id: z.string().min(1) }).strict(),
    z.object({ order: order.optional(), second_preview: receipt.optional() }),
    (s, a) => {
      const p = s.preview;
      if (!p || p.confirmation_id !== a.confirmation_id || p.expires_at <= Date.now())
        throw new RuleError('Preview expired or changed. Review your cart again.');
      const c = checked(s, s.cart.items);
      if (!isDeepStrictEqual(c.items, p.items) || c.total !== p.total || c.eta_minutes !== p.eta_minutes)
        throw new RuleError('Cart changed. Preview again.');
      if (p.extra_confirmation) {
        s.preview = { ...p, confirmation_id: randomUUID(), extra_confirmation: false };
        return { second_preview: s.preview };
      }
      const placed: Order = {
        ...c,
        order_id: randomUUID(),
        created_at: Date.now(),
        status: 'PLACED',
        address: s.profile.address || s.profile.city,
      };
      s.orders.unshift(placed);
      s.cart = empty();
      delete s.limits;
      invalidate(s);
      delete s.group;
      return { order: placed };
    },
  ),
  track_order: tool('Track one of your orders.', byOrder, order, (s, a) => findOrder(s, a.order_id)),
  cancel_order: tool('Cancel an order before preparation.', byOrder, order, (s, a) => {
    const o = findOrder(s, a.order_id);
    if (!['PLACED', 'ACCEPTED'].includes(o.status))
      throw new RuleError('This order can no longer be cancelled.');
    o.status = 'CANCELLED';
    s.orders[s.orders.findIndex((x) => x.order_id === o.order_id)] = o;
    return o;
  }),
};
export type ToolName = keyof typeof tools;
