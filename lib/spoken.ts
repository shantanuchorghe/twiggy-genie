import type { Reply } from './genie.ts';
import type { State } from './commerce.ts';

export const greeting = 'नमस्ते! आज आप क्या खाना चाहेंगे?';
export const updatedCart = 'कार्ट बदल गया है। ऑर्डर करने से पहले एक बार चेक कर लें।';

const prompts: Record<string, string> = {
  'Which dish or cuisine are you in the mood for?': 'आज आपका क्या खाने का मन है?',
  'Nothing ordered. I kept your cart for later.': 'ऑर्डर नहीं किया गया। आपका खाना कार्ट में है।',
  'Your cart is empty.': 'आपका कार्ट खाली है।',
  'No orders yet.': 'अभी तक कोई ऑर्डर नहीं है।',
  'I left your cart and orders unchanged.': 'आपके कार्ट और ऑर्डर में कोई बदलाव नहीं हुआ है।',
  'I left your cart unchanged. Which dish would you like instead?': 'कार्ट में कोई बदलाव नहीं हुआ है। आप इसकी जगह क्या खाना चाहेंगे?',
  'Please review your cart first. What would you like to order?': 'पहले अपना कार्ट देख लें। आप क्या ऑर्डर करना चाहेंगे?',
  'Those suggestions changed. What should I find?': 'पहले वाले विकल्प बदल गए हैं। अब क्या ढूँढूँ?',
  'Your cart already has food. Would you like to review it?': 'आपके कार्ट में पहले से खाना है। क्या आप कार्ट देखना चाहेंगे?',
  'No previous meal yet. Which dish should I look for?': 'कोई पिछला ऑर्डर नहीं मिला। क्या ढूँढूँ?',
  'Which item should I remove?': 'कौन सी चीज़ हटाऊँ?',
  'Which dish should I replace?': 'कौन सी डिश बदलूँ?',
  'Which dish should I change the quantity for?': 'किस डिश की मात्रा बदलनी है?',
  'How many portions would you like, between 1 and 50?': 'एक से पचास के बीच, कितनी प्लेट चाहिए?',
  'That quantity exceeds your original limit.': 'इतनी मात्रा आपके बजट से ज़्यादा है।',
  'An existing item conflicts with those preferences. Which item should I remove first?': 'कार्ट में एक डिश आपकी पसंद से मेल नहीं खाती। पहले कौन सी चीज़ हटाऊँ?',
  'This order can no longer be cancelled.': 'अब यह ऑर्डर रद्द नहीं हो सकता।',
  'Keep one restaurant per cart.': 'एक बार में एक ही रेस्टोरेंट से ऑर्डर कर सकते हैं।',
  'This restaurant is closed.': 'यह रेस्टोरेंट अभी बंद है।',
  'That dish conflicts with your diet, allergies or budget.': 'यह डिश आपके खानपान, एलर्जी या बजट के हिसाब से ठीक नहीं है।',
  'That would exceed the spending limit you gave me for this cart.': 'इससे आपका बजट पार हो जाएगा।',
  'Preview expired or changed. Review your cart again.': 'कृपया अपना कार्ट फिर से देख लें।',
};

const statuses: Record<string, string> = {
  placed: 'मिल गया है', accepted: 'स्वीकार हो गया है', preparing: 'तैयार हो रहा है',
  'out for delivery': 'डिलीवरी के लिए निकल गया है', delivered: 'डिलीवर हो गया है', cancelled: 'रद्द हो गया है',
};

// Speak checkout numbers from the validated cart, without a second model rewriting them.
export function spokenReply(reply: Reply, cart: State['cart']) {
  if (reply.kind === 'review') {
    if (reply.text.startsWith('This order is over'))
      return `कुल रकम दो हज़ार रुपये से ज़्यादा है। क्या आप ${cart.total} रुपये का ऑर्डर पक्का करना चाहते हैं?`;
    const items = cart.items.map(x => x.quantity + ' ' + x.name).join(', ');
    const extra = reply.text.includes('two confirmations') ? 'दो बार पुष्टि करनी होगी। ' : '';
    return `${items}। ${cart.items[0].restaurant_name} से कुल ${cart.total} रुपये। करीब ${cart.eta_minutes} मिनट लगेंगे। ${extra}क्या मैं ऑर्डर कर दूँ?`;
  }
  const eta = reply.text.match(/arrive in about (\d+) minutes/);
  if (reply.kind === 'placed' && eta) return `ऑर्डर हो गया है। करीब ${eta[1]} मिनट में पहुँच जाएगा।`;
  const status = reply.text.match(/^Your latest order is (.+)\.$/)?.[1];
  if (status && statuses[status]) return `आपका ऑर्डर ${statuses[status]}।`;
  const missing = reply.text.match(/^No exact match(?: for (.+?))? in (\w+)/);
  const intro = missing ? `${missing[2]} में ${missing[1] || 'ऐसी कोई डिश'} नहीं मिली। ` : '';
  if (reply.choices?.length) {
    const options = reply.choices.slice(0, 2).map(x => x.name + ', ' + x.price + ' रुपये').join(' या ');
    return intro + `आप ${options} चुन सकते हैं। आपको क्या पसंद आएगा?`;
  }
  if (missing) return intro + 'कुछ और ढूँढूँ?';
  return prompts[reply.text] ?? reply.text;
}
