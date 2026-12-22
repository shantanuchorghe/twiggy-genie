import { allergies } from './catalog.ts';
import { tools, RuleError, type Filters, type State, type ToolName } from './commerce.ts';

export type Reply = {
  kind: 'ask' | 'review' | 'placed' | 'refused' | 'info';
  text: string;
  trace: ToolName[];
};
const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 };
function preferences(text: string): Filters {
  const amount = text.match(/(?:under|below|within|budget(?: of)?|up to|max|less than|₹)\s*₹?\s*(\d+)/);
  const eta = text.match(/(\d+)\s*min/);
  const exclude = Array.from(
    text.matchAll(/\b(peanuts?|groundnuts?|tree nuts?|nuts?|milk|dairy|gluten|soy|shellfish|eggs?)\b/g),
  )
    .filter(
      (m) =>
        /allerg|without|exclude|\bno\b|avoid/.test(text.slice(0, m.index)) ||
        /^[ -]free/.test(text.slice(m.index! + m[0].length)),
    )
    .map((m) => m[0]);
  const query = text
    .match(
      /\b(?:paneer biryani|chicken biryani|egg biryani|egg fried rice|fried rice|prawn curry|butter chicken|masala dosa|pav bhaji|vada pav|dal makhani|chole bhature|pani puri|gulab jamun|chilli paneer|kadai paneer|paneer butter masala|paneer|chicken|biryani|dosa|idli|vada|upma|noodles|rice|brownie|salad|prawn|crab|fish|mutton|paratha|rasmalai|chaat|dabeli|khichdi|manchurian|rajma|pizza|burger|pasta)s?\b/,
    )?.[0]
    .replace(/s$/, '')
    .replace(/^noodle$/, 'noodles');
  const cuisine = text.match(
    /south indian|north indian|chinese|dessert|street food|healthy|seafood/,
  )?.[0];
  const from = text.match(/\bfrom ([a-z ]+ \d+)\b/)?.[1];
  const mild = /mild|less spicy|not spicy|light/.test(text);
  return {
    query: from ?? query,
    cuisine,
    veg: /\bveg(etarian)?\b/.test(text.replace(/non[- ]?veg/g, '')),
    jain: /jain/.test(text),
    min_spice: !mild && /spicy|teekha|tikha/.test(text) ? 4 : undefined,
    max_spice: mild ? 2 : undefined,
    max_price: amount ? Number(amount[1]) : undefined,
    max_eta: eta ? Number(eta[1]) : undefined,
    exclude_allergens: allergies.parse(exclude),
  };
}
export function respond(s: State, message: string): Reply {
  const text = message
    .toLowerCase()
    .trim()
    .replace(/(\d),(\d{3})/g, '$1$2');
  const trace: ToolName[] = [];
  const call = <K extends ToolName>(key: K, args: unknown = {}) => {
    trace.push(key);
    return tools[key].call(s, args) as ReturnType<(typeof tools)[K]['call']>;
  };
  const say = (kind: Reply['kind'], text: string): Reply => ({ kind, text, trace });
  const review = () => {
    const p = call('preview_order');
    s.pending = p.confirmation_id;
    return say(
      'review',
      p.items.map((x) => x.quantity + ' × ' + x.name).join(', ') +
        ' from ' +
        p.items[0].restaurant_name +
        ' comes to ₹' +
        p.total +
        ' · about ' +
        p.eta_minutes +
        ' min. ' +
        (p.extra_confirmation ? 'This needs two confirmations. ' : '') +
        'Place this order?',
    );
  };
  try {
    const pending = s.pending;
    delete s.pending;
    if (/^(yes|yes please|confirm|haan)[.!]?$/.test(text)) {
      if (!pending) return say('ask', 'Please review your cart first. What would you like to order?');
      const placed = call('place_order', { confirmation_id: pending });
      if (placed.second_preview) {
        s.pending = placed.second_preview.confirmation_id;
        return say(
          'review',
          'This order is over ₹2,000. Confirm again to spend ₹' + placed.second_preview.total + '?',
        );
      }
      return say(
        'placed',
        'Order placed! It should arrive in about ' + placed.order!.eta_minutes + ' minutes.',
      );
    }
    if (/^(no|no thanks|stop|nahi)[.!]?$/.test(text)) {
      delete s.preview;
      return say('info', 'Nothing ordered. I kept your cart for later.');
    }
    if (/track|status|where is|cancel (my |the )?order/.test(text)) {
      if (!s.orders.length) return say('info', 'No orders yet.');
      const order = call(text.includes('cancel') ? 'cancel_order' : 'track_order', {
        order_id: s.orders[0].order_id,
      });
      return say(
        'info',
        'Your latest order is ' + order.status.replaceAll('_', ' ').toLowerCase() + '.',
      );
    }
    if (/^(checkout|preview|review cart|place order|view cart)$/.test(text)) return review();
    const cart = call('view_cart');
    const match = text.match(
      /(?:^|\bmake it |\bfor |\border |\bget |\bquantity (?:to )?)(one|two|three|four|five|ten|\d+)\b(?!\s*min)/,
    )?.[1];
    const qty = match ? (words[match] ?? Number(match)) : 1;
    if (qty < 1 || qty > 50) return say('ask', 'How many portions would you like, between 1 and 50?');
    if (/make it|change (it|quantity)|^double/.test(text)) {
      if (cart.items.length !== 1 || (!match && !text.startsWith('double')))
        return say('ask', 'Which dish should I change the quantity for?');
      const line = cart.items[0];
      const quantity = text.startsWith('double') ? line.quantity * 2 : qty;
      if (quantity > 50 || quantity * line.price > (s.limits?.max_price ?? Infinity))
        return say('refused', 'That quantity exceeds your original limit.');
      call('add_to_cart', { dish_id: line.id, mode: 'set', quantity });
      return review();
    }
    const swap = /swap|replace|less spicy/.test(text) && cart.items.length > 0;
    const old = swap
      ? (cart.items.find((x) => text.includes(x.name.split(' ')[0].toLowerCase())) ??
        (cart.items.length === 1 ? cart.items[0] : undefined))
      : undefined;
    if (swap && !old) return say('ask', 'Which dish should I replace?');
    const f = preferences(swap ? text.split(/ for | with /).at(-1)! : text);
    if (old && /less spicy/.test(text)) f.max_spice = old.spice_level - 1;
    if (
      !swap &&
      !f.query &&
      !f.cuisine &&
      !f.min_spice &&
      !f.max_spice &&
      !f.veg &&
      !f.jain &&
      !f.max_price &&
      !f.max_eta
    )
      return say('ask', 'Which dish or cuisine are you in the mood for?');
    const count = old?.quantity ?? qty;
    const limits: Filters = {
      veg: f.veg || s.limits?.veg,
      jain: f.jain || s.limits?.jain,
      exclude_allergens: [
        ...new Set([...(s.limits?.exclude_allergens ?? []), ...(f.exclude_allergens ?? [])]),
      ],
      max_price: Math.min(f.max_price ?? s.profile.budget, s.limits?.max_price ?? s.profile.budget),
      max_eta: f.max_eta ?? s.limits?.max_eta,
    };
    Object.assign(f, limits);
    const remaining =
      Math.min(f.max_price ?? Infinity, s.profile.budget) -
      cart.total +
      (old ? old.price * old.quantity : 0);
    f.max_price = Math.max(0, Math.floor(remaining / count));
    const result = call('search_restaurants', f);
    const restaurant = cart.items.length > (old ? 1 : 0) ? cart.items[0].restaurant_id : undefined;
    const candidate = result.results
      .filter((r) => !restaurant || r.restaurant.id === restaurant)
      .flatMap((r) => r.items)
      .find((d) => d.id !== old?.id);
    if (!candidate)
      return say(
        'refused',
        'I couldn’t find a match in ' +
          s.profile.city +
          ' within your preferences and budget. Would you like another cuisine?',
      );
    call('add_to_cart', { dish_id: candidate.id, quantity: count, replace_id: old?.id });
    s.limits = limits;
    return review();
  } catch (error) {
    if (error instanceof RuleError) return say('refused', error.message);
    throw error;
  }
}
