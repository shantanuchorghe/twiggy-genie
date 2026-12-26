import type { Proposal } from './planner.ts';
import { allowed, allergies } from './catalog.ts';
import { tools, RuleError, type Filters, type State, type ToolName } from './commerce.ts';

export type ToolTrace = { tool: ToolName; input?: string; outcome?: string };

export type Reply = {
  kind: 'ask' | 'review' | 'placed' | 'refused' | 'info';
  text: string;
  trace: ToolTrace[];
  choices?: { name: string; id: string; restaurant: string; price: number; eta: number }[];
};
const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 };
// Speech recognition often returns Hindi in Devanagari even for English dish names.
const hindi: Record<string, string> = {
  पिज्जा: 'pizza', पिजा: 'pizza', पीज्जा: 'pizza', पीजा: 'pizza',
  वडा: 'vada', वाडा: 'vada', पाव: 'pav', पांव: 'pav',
  वडापाव: 'vada pav', वाडापाव: 'vada pav', भाजी: 'bhaji', पावभाजी: 'pav bhaji',
  पानी: 'pani', पुरी: 'puri', पूरी: 'puri', भेल: 'bhel', चाट: 'chaat', दाबेली: 'dabeli',
  छोले: 'chole', भटूरे: 'bhature', भटुरे: 'bhature', दाल: 'dal', मखनी: 'makhani',
  कढाई: 'kadai', कडाई: 'kadai', बटर: 'butter', चिली: 'chilli', थाली: 'thali',
  रसमलाई: 'rasmalai', ब्राउनी: 'brownie', उपमा: 'upma', खिचडी: 'khichdi',
  मंचूरियन: 'manchurian', फ्राइड: 'fried', राइस: 'rice', मटन: 'mutton',
  बर्गर: 'burger', पास्ता: 'pasta', पनीर: 'paneer', चिकन: 'chicken',
  बिरयानी: 'biryani', बिरियानी: 'biryani', डोसा: 'dosa', डोसे: 'dosa',
  मसाला: 'masala', इडली: 'idli', पराठा: 'paratha', राजमा: 'rajma',
  चावल: 'rice', नूडल्स: 'noodles', सलाद: 'salad', गुलाब: 'gulab', जामुन: 'jamun',
  शाकाहारी: 'vegetarian', वेज: 'veg', जैन: 'jain', तीखा: 'spicy', मीठा: 'dessert',
  दिखाना: 'show', दिखाइये: 'show', दिखा: 'show', बताइए: 'show', बताइये: 'show',
  ऑप्शन: 'options', ऑप्शंस: 'options', मेन्यू: 'menu', मेनू: 'menu',
  दिखाओ: 'show', दिखाइए: 'show', बताओ: 'show', विकल्प: 'options',
  एक: 'one', दो: 'two', तीन: 'three', चार: 'four', पांच: 'five', पाँच: 'five',
  रुपये: 'rupees', रुपए: 'rupees', के: 'ke', अंदर: 'andar', से: 'se', कम: 'kam',
  दूध: 'milk', अंडा: 'egg', मूंगफली: 'peanuts', बिना: 'bina', ग्लूटेन: 'gluten',
};

export function normalize(message: string) {
  return message.toLowerCase().normalize('NFC').trim()
    .replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x966))
    .replace(/[।॥]+$/u, '')
    .replace(/[\u0900-\u0963\u200c\u200d]+/gu, word =>
      hindi[word.replace(/[़\u200c\u200d]/gu, '')] ?? word)
    .replace(/\b(?:wada|vada)[\s-]*(?:pav|pao)\b/g, 'vada pav')
    .replace(/\s+/g, ' ')
    // Resolve spoken prices before the leading number can become a portion count.
    .replace(/\b(one|two|three|four|five|ten|\d+) (?:सौ|sau|hundred) (?:(?:rupees?|rupaye)(?: (?:ke andar|se kam))?|ke andar|se kam)\b/g,
      (_, n) => 'under ' + (words[n] ?? Number(n)) * 100)
    .replace(/^(?:(?:हे|क्या|तुम|आप|प्लीज|कृपया)[ ,]+)*(?:मुझे|मुझको|हमें)\s+(?=one\b|two\b|three\b|four\b|five\b|\d)/, '')
    .replace(/(?:क्या|kya) (?:क्या|kya) (?:है|हैं|मिलेगा|hai|hain|milega)/g, 'options')
    .replace(/\bkam spicy\b/g, 'mild')
    .replace(/\b(?:shakahari|shaakahari)\b/g, 'vegetarian')
    .replace(/\b(?:doodh|dudh)\b/g, 'milk')
    .replace(/\b(?:anda|ande)\b/g, 'egg')
    .replace(/\b(?:moongphali|moongfali|mungfali)\b/g, 'peanuts')
    .replace(/\b(peanuts?|milk|egg|gluten|soy)\s+(?:ke bina|nahi|nahin|mat)\b/g, 'without $1')
    .replace(/\b(?:dikhao|dikhaiye|dikhana|dikha do|batao|bataiye)\b/g, 'show')
    .replace(/^cart dikha do$/, 'review cart')
    .replace(/^cart (?:khali|khaali) kar do$/, 'clear cart')
    .replace(/\b(?:zyada|bahut) mirch\b/g, 'spicy')
    .replace(/(\d),(\d{3})/g, '$1$2')
    .replace(/\b(\d+)\s*(?:rs\.?|rupees?|rupaye|rupay|rupaiye)?\s*(?:ke|se)\s*(?:andar|kam)\b/g, 'under $1')
    .replace(/\b(\d+)\s*(?:minute|min)\s*mein\b/g, '$1 min')
    .replace(/\b(?:groundnuts?)\s+(?:nahi|mat|nahin)\b/g, 'no peanuts')
    .replace(/\bbina\b/g, 'without').replace(/\b(?:meetha|mithai)\b/g, 'dessert')
    .replace(/\b(?:mirchi kam|kam teekha|kam tikha)\b/g, 'mild')
    .replace(/^(?:do kar do|do karna|do chahiye)$/, 'make it two')
    .replace(/^do (?!not\b)/, 'two ').replace(/^ek /, 'one ')
    .replace(/^(?:ha|han|haan kar do|haan ji)$/, 'haan')
    .replace(/^(?:mera usual|wahi phir se)$/, 'my usual');
}

function preferences(text: string): Filters {
  const amount = text.match(/(?:under|below|within|budget(?: of)?|up to|max|less than|₹)\s*₹?\s*(\d+)/);
  const eta = text.match(/(\d+)\s*min/);
  const rating = text.match(/(\d(?:\.\d)?)\s*(?:\+|stars?|rating)/);
  const exclude = Array.from(
    text.matchAll(/\b(peanuts?|groundnuts?|tree nuts?|nuts?|cashews?|almonds?|walnuts?|milk|dairy|gluten|soya?|shellfish|eggs?)\b/g),
  )
    .filter(
      (m) =>
        /allerg|without|exclude|\bno\b|avoid/.test(text.slice(0, m.index)) ||
        /^[ -](?:free|allerg)/.test(text.slice(m.index! + m[0].length)),
    )
    .map((m) => m[0]);
  // An ingredient inside a compound description is not a standalone dish request.
  const query = text.replace(/\brice (?:crepes?|pancakes?|cakes?)\b/g, '')
    .match(
      /\b(?:paneer biryani|chicken biryani|egg biryani|egg fried rice|fried rice|prawn curry|butter chicken|masala dosa|pav bhaji|vada pav|bhel puri|dal makhani|chole bhature|pani puri|gulab jamun|chilli paneer|kadai paneer|paneer butter masala|paneer|chicken|biryani|dosa|idli|vada|upma|noodles|rice|brownie|salad|prawn|crab|fish|mutton|paratha|rasmalai|chaat|dabeli|khichdi|manchurian|rajma|thali|pizza|burger|pasta)s?\b/,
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
    min_rating: rating && Number(rating[1]) <= 5 ? Number(rating[1]) : undefined,
    max_price: amount && !/^\s*min/.test(text.slice(amount.index! + amount[0].length)) ? Number(amount[1]) : undefined,
    max_eta: eta ? Number(eta[1]) : undefined,
    exclude_allergens: allergies.parse(exclude),
  };
}
export function respond(s: State, message: string, suggestion?: Proposal): Reply {
  const text = normalize(message);
  const trace: ToolTrace[] = [];
  const call = <K extends ToolName>(key: K, args: Record<string, unknown> = {}, state = s) => {
    const visibleInputs = ['query', 'cuisine', 'max_price', 'max_eta', 'dish_id', 'quantity', 'mode', 'replace_id'];
    const input = visibleInputs
      .filter((name) => typeof args[name] === 'string' || typeof args[name] === 'number')
      .map((name) => name.replaceAll('_', ' ') + ' ' + String(args[name]).slice(0, 100))
      .join(' · ');
    const step: ToolTrace = { tool: key, input };
    trace.push(step);
    try {
      const result = tools[key].call(state, args);
      if ('results' in result) step.outcome = `${result.results.length} matching restaurants`;
      else if ('total' in result) {
        step.outcome = `${result.items.reduce((sum, item) => sum + item.quantity, 0)} portions · ₹${result.total}`;
      } else if ('status' in result && typeof result.status === 'string') {
        step.outcome = result.status.replaceAll('_', ' ').toLowerCase();
      }
      else if ('second_preview' in result && result.second_preview) step.outcome = 'Second confirmation required';
      else if ('order' in result && result.order) step.outcome = 'Order placed';
      else if ('items' in result) step.outcome = `${result.items.length} eligible dishes`;
      return result as ReturnType<(typeof tools)[K]['call']>;
    } catch (error) {
      step.outcome = error instanceof RuleError ? error.message : 'Could not complete the call';
      throw error;
    }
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
    const suggestions = s.suggestions;
    delete s.pending;
    delete s.suggestions;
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
    const cancel = /^cancel (my |the )?(latest )?order[.!]?$/.test(text);
    if (cancel || /\b(track|status|where is)\b/.test(text)) {
      if (!s.orders.length) return say('info', 'No orders yet.');
      const order = call(cancel ? 'cancel_order' : 'track_order', {
        order_id: s.orders[0].order_id,
      });
      return say(
        'info',
        'Your latest order is ' + order.status.replaceAll('_', ' ').toLowerCase() + '.',
      );
    }
    if (/^(checkout|preview|review cart|place order|view cart)$/.test(text)) return review();
    const cart = call('view_cart');
    if (/(?<![\p{L}\p{M}])(?:नहीं|नही|मत)(?![\p{L}\p{M}])/u.test(text))
      return say('ask', 'I left your cart unchanged. Which dish would you like instead?');
    const pick = text.match(/^pick (d\d{4})$/)?.[1]?.toUpperCase();
    if (pick) {
      if (!suggestions?.ids.includes(pick)) return say('ask', 'Those suggestions changed. What should I find?');
      call('add_to_cart', { dish_id: pick, quantity: suggestions.quantity });
      s.limits = suggestions.limits;
      return review();
    }
    if (/^(?:reorder|repeat(?: my last order)?|(?:get |order )?my usual)[.!]?$/.test(text)) {
      if (cart.items.length) return say('ask', 'Your cart already has food. Would you like to review it?');
      const previous = s.orders.find(o => o.status !== 'CANCELLED');
      if (!previous) return say('ask', 'No previous meal yet. Which dish should I look for?');
      // Validate the entire reorder against today's profile before committing even one line.
      const draft = structuredClone(s);
      for (const item of previous.items) {
        call('add_to_cart', { dish_id: item.id, quantity: item.quantity }, draft);
      }
      s.cart = draft.cart;
      return review();
    }
    if (/^(clear|empty) (my |the )?cart$/.test(text)) {
      for (const item of cart.items) call('add_to_cart', { dish_id: item.id, mode: 'set', quantity: 0 });
      return say('info', 'Your cart is empty.');
    }
    if (/^remove\b/.test(text)) {
      const target = text.slice(6).trim().replace(/^(the|my) /, '');
      const matches = cart.items.filter(item => item.name.toLowerCase().includes(target));
      if (!target || matches.length !== 1) return say('ask', 'Which item should I remove?');
      const next = call('add_to_cart', { dish_id: matches[0].id, mode: 'set', quantity: 0 });
      return next.items.length ? review() : say('info', 'Your cart is empty.');
    }
    if (/\b(?:don['’]?t|do not|never)\s+(?:place|order|buy|cancel|add)\b/.test(text))
      return say('info', 'I left your cart and orders unchanged.');
    if (/^(?:something nice|anything|food|something|i am hungry|i.m hungry|surprise me|kuch accha)[.!?]?$/.test(text))
      return say('ask', 'Which dish or cuisine are you in the mood for?');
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
    if (suggestion) {
      f.query ??= suggestion.query;
      f.cuisine ??= suggestion.cuisine;
      f.min_rating ??= suggestion.min_rating;
      f.min_spice ??= suggestion.min_spice;
      f.max_spice ??= suggestion.max_spice;
      f.max_price ??= suggestion.max_price;
      f.max_eta ??= suggestion.max_eta;
      f.veg ||= suggestion.veg;
      f.jain ||= suggestion.jain;
      f.exclude_allergens = [...new Set([...(f.exclude_allergens ?? []), ...(suggestion.exclude_allergens ?? [])])];
    }
    if (old && /less spicy/.test(text)) f.max_spice = old.spice_level - 1;
    if (f.max_eta === 0) return say('refused', 'A delivery needs more than zero minutes.');
    const browse = /\b(show|list|options|choices|recommend|suggest|menu|find|browse|what can|what is available)\b/.test(text);
    if (
      !swap && !browse && !f.min_rating &&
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
    if (s.limits?.max_eta && limits.max_eta) limits.max_eta = Math.min(limits.max_eta, s.limits.max_eta);
    if (cart.items.some(item => item.id !== old?.id && (!allowed(item, {
      diet: limits.jain ? 'jain' : limits.veg ? 'veg' : 'nonveg', allergens: limits.exclude_allergens ?? [],
    }) || item.eta_minutes > (limits.max_eta ?? Infinity))))
      return say('ask', 'An existing item conflicts with those preferences. Which item should I remove first?');
    Object.assign(f, limits);
    const remaining =
      Math.min(f.max_price ?? Infinity, s.profile.budget) -
      cart.total +
      (old ? old.price * old.quantity : 0);
    f.max_price = Math.max(0, Math.floor(remaining / count));
    const noMatch = 'No exact match' + (f.query ? ' for ' + f.query : '') + ' in ' + s.profile.city;
    const result = call('search_restaurants', f);
    const restaurant = cart.items.length > (old ? 1 : 0) ? cart.items[0].restaurant_id : undefined;
    // Only an explicit restaurant request may match the venue name alone.
    const dishName = /\bfrom [a-z ]+ \d+\b/.test(text) ? undefined : f.query?.toLowerCase();
    const candidates = result.results
      .filter((r) => !restaurant || r.restaurant.id === restaurant)
      .flatMap(r => r.items).filter(d => d.id !== old?.id)
      .filter(d => !dishName || d.name.toLowerCase().includes(dishName))
      .sort((a, b) => /cheapest|budget friendly|sasta/.test(text) ? a.price - b.price
        : /fastest|quickest|jaldi/.test(text) ? a.eta_minutes - b.eta_minutes
        : b.rating - a.rating || a.eta_minutes - b.eta_minutes);
    const candidate = candidates[0];
    if (!candidate && !swap && (f.query || f.cuisine) && f.max_price > 0) {
      // Offer other dishes, but keep price, diet, allergens, quantity, rating and ETA unchanged.
      const alternatives = call('search_restaurants', { ...f, query: undefined, cuisine: undefined });
      candidates.push(...alternatives.results
        .filter(r => !restaurant || r.restaurant.id === restaurant)
        .flatMap(r => r.items.slice(0, 2)));
    }
    if (!candidates.length)
      return say('refused', noMatch +
        ' within your preferences and budget. Would you like another cuisine?');
    if ((!candidate || browse) && !swap) {
      const distinct = new Map<string, typeof candidate>();
      for (const item of candidates) {
        const name = item.name.split(' (')[0];
        if (!distinct.has(name)) distinct.set(name, item);
        if (distinct.size === 4) break;
      }
      s.suggestions = { ids: Array.from(distinct.values(), item => item.id), limits, quantity: count };
      const lead = candidate ? 'Here are some matches.' : noMatch + '. These alternatives fit your limits.';
      return { ...say(candidate ? 'info' : 'refused', lead + ' Select a dish for ' + count + (count === 1 ? ' portion.' : ' portions.')) ,
        choices: Array.from(distinct.values(), d => ({ name: d.name, id: d.id,
          restaurant: d.restaurant_name, price: d.price * count, eta: d.eta_minutes })) };
    }
    call('add_to_cart', { dish_id: candidate.id, quantity: count, replace_id: old?.id });
    s.limits = limits;
    return review();
  } catch (error) {
    if (error instanceof RuleError) return say('refused', error.message);
    throw error;
  }
}
