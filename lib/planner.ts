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
  } catch { /* Incomplete tool arguments fall back to the local parser. */ }
}

// The service receives only the current utterance. No catalogue, address, credentials,
// previous messages or session metadata are included in the prompt.
export async function planSearch(message: string, signal: AbortSignal): Promise<Proposal | undefined> {
  const key = process.env.GENIE_API_KEY;
  if (!key || /^(yes|no|confirm|haan|nahi|stop|review|checkout|track|cancel|make it|double|repeat|reorder|my usual|place order|view cart|preview|remove|clear|pick)\b/i.test(message)) return;
  const endpoint = process.env.GENIE_API_URL || 'https://api.groq.com/openai/v1/chat/completions';
  try {
    const response = await fetch(endpoint, {
      method: 'POST', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.GENIE_MODEL || 'openai/gpt-oss-20b',
        messages: [
          { role: 'system', content: 'Convert English or Hinglish food requests into one menu search. Never guess the dish for a vague request. Return empty arguments if ambiguous. Do not issue other actions. Use only explicit preferences.' },
          { role: 'user', content: message },
        ],
        tools: [{ type: 'function', function: search }],
        tool_choice: 'required', max_completion_tokens: 700,
      }),
    });
    return response.ok ? parseProposal(await response.json()) : undefined;
  } catch { return; }
}
