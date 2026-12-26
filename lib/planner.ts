import { z } from 'zod';
import { allergies } from './catalog.ts';

const proposal = z.object({
  query: z.string().trim().min(1).max(70).optional(),
  cuisine: z.string().trim().min(1).max(40).optional(),
  max_price: z.number().positive().optional(),
  max_eta: z.number().positive().optional(),
  min_spice: z.int().min(1).max(5).optional(),
  max_spice: z.int().min(1).max(5).optional(),
  min_rating: z.number().min(0).max(5).optional(),
  veg: z.boolean().optional(),
  jain: z.boolean().optional(),
  exclude_allergens: allergies.optional(),
}).strict();
export type Proposal = z.infer<typeof proposal>;

const search = {
  name: 'search_restaurants',
  description: 'Extract explicit food preferences for a menu search. Leave unspecified fields out.',
  parameters: {
    type: 'object', additionalProperties: false,
    properties: {
      query: { type: 'string', description: 'Dish name or ingredient in English, e.g. dosa' },
      cuisine: { type: 'string', enum: ['North Indian','South Indian','Biryani','Seafood','Healthy','Chinese','Desserts','Street Food'] },
      max_price: { type: 'number', description: 'Maximum total in rupees for the entire order' },
      max_eta: { type: 'number', description: 'Maximum minutes to arrival' },
      min_spice: { type: 'integer', minimum: 1, maximum: 5 },
      max_spice: { type: 'integer', minimum: 1, maximum: 5 },
      min_rating: { type: 'number', minimum: 0, maximum: 5 },
      veg: { type: 'boolean' }, jain: { type: 'boolean' },
      exclude_allergens: { type: 'array', items: { type: 'string',
        enum: ['peanut','tree_nut','egg','dairy','soy','gluten','shellfish'] } },
    },
  },
};

export function parseProposal(data: unknown): Proposal | undefined {
  const envelope = z.object({ choices: z.array(z.object({
    message: z.object({ tool_calls: z.array(z.object({
      function: z.object({ name: z.literal('search_restaurants'), arguments: z.string() }),
    })).length(1) }),
  })).length(1) }).safeParse(data);
  if (!envelope.success) return;
  try {
    const raw = envelope.data.choices[0].message.tool_calls[0].function.arguments;
    const parsed = proposal.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch { /* Incomplete tool arguments are ignored. */ }
}

const groqUrl = 'https://api.groq.com/openai/v1/chat/completions';
const groqModel = 'openai/gpt-oss-20b';

function providers() {
  const list = [];
  const gemini = process.env.GEMINI_API_KEY?.trim();
  const groq = process.env.GROQ_API_KEY?.trim();
  if (gemini) list.push({
    key: gemini, model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  });
  if (groq) list.push({ key: groq, model: process.env.GROQ_MODEL || groqModel, endpoint: groqUrl });
  const legacy = process.env.GENIE_API_KEY?.trim();
  if (!list.length && legacy) list.push({
    key: legacy, model: process.env.GENIE_MODEL || groqModel,
    endpoint: process.env.GENIE_API_URL || groqUrl,
  });
  return list;
}

export function aiEnabled() {
  return providers().length > 0;
}

// The service receives only the current utterance. No catalogue, address, credentials,
// previous messages or session metadata are included in the prompt.
export async function planSearch(message: string, signal: AbortSignal): Promise<Proposal | undefined> {
  if (/^(yes|no|confirm|haan|nahi|stop|review|checkout|track|cancel|make it|double|repeat|reorder|my usual|place order|view cart|preview|remove|clear|pick)\b/i.test(message)) return;
  const configured = providers();
  for (const provider of configured) {
    if (signal.aborted) return;
    const result = await requestProposal(provider, message, signal, 6000 / configured.length);
    if (result && !signal.aborted) return result;
  }
}

async function requestProposal(
  { key, endpoint, model }: ReturnType<typeof providers>[number],
  message: string, signal: AbortSignal, timeout: number,
): Promise<Proposal | undefined> {
  try {
    const response = await fetch(endpoint, {
      method: 'POST', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: [
            'Convert English, Hindi (Devanagari), or Hinglish food requests into one menu search.',
            'Use the English menu spelling of the full dish name. Ignore politeness and ordering phrases.',
            'For "हे क्या तुम मुझे एक वडा पाव order कर सकते हो क्या?" return only {"query":"vada pav"}.',
            'For "ढाई सौ रुपये के अंदर कुछ तीखा दिखाओ" return {"max_price":250,"min_spice":4}.',
            'Only include explicit preferences. Never infer cuisine, diet or spice from a dish name.',
            'A portion count is not a price. If ambiguous return empty arguments. Never issue other actions.',
          ].join(' ') },
          { role: 'user', content: message },
        ],
        tools: [{ type: 'function', function: search }],
        tool_choice: 'required', max_completion_tokens: 700,
      }),
    });
    return response.ok ? parseProposal(await response.json()) : undefined;
  } catch { return; }
}
