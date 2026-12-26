import { createHash } from 'node:crypto';
import { greeting, spokenReply, updatedCart } from '../../../lib/spoken.ts';
import { synthesize } from '../../../lib/speech.ts';
import { z } from 'zod';
import { profileSchema, cities } from '../../../lib/catalog.ts';
import {
  tools,
  RuleError,
  empty,
  invalidate,
  current,
  type State,
  type ToolName,
} from '../../../lib/commerce.ts';
import { shareCart, visitCart, register, login, logout, change, read, Unauthorized } from '../../../lib/db.ts';
import { allowedOrigin, throttled, rejectBurst } from '../../../lib/http.ts';
import { aiEnabled, planSearch } from '../../../lib/planner.ts';
import { respond } from '../../../lib/genie.ts';

const speechDigest = (text: string) => createHash('sha256').update(text).digest('hex');
const credentials = z.object({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(8).max(128),
});
function snapshot(s: State) {
  return { transcription: !!process.env.GEMINI_API_KEY?.trim(), sharing: !!s.group && s.group.expires > Date.now(), aiEnabled: aiEnabled(), profile: s.profile, cart: s.cart, order: s.orders[0] ? current(s.orders[0]) : null, cities };
}
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
async function session(token: string, request: Request) {
  const response = json(token ? snapshot(await read(token)) : { ok: true });
  const secure = process.env.RAILWAY_PUBLIC_DOMAIN || (process.env.APP_ORIGIN || request.url).startsWith('https:') ? '; Secure' : '';
  response.headers.set(
    'Set-Cookie',
    'genie=' + token + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + (token ? 86400 : 0) + secure,
  );
  return response;
}
async function action(request: Request) {
  const url = new URL(request.url),
    path = url.pathname.slice(5);
  if (!allowedOrigin(request))
    return json({ error: 'Invalid origin' }, 403);
  const token =
    request.headers.get('authorization')?.replace(/^Bearer /i, '') ||
    request.headers.get('cookie')?.match(/(?:^|;\s*)genie=([a-f0-9]+)/)?.[1] ||
    '';
  try {
    if (request.method === 'GET')
      return path === 'session' ? json(snapshot(await read(token))) : json({ error: 'Not found' }, 404);
    if (path === 'transcribe') {
      await read(token);
      if (throttled(request, 'transcribe', 10)) return rejectBurst();
      const { transcribe } = await import('../../../lib/transcribe.ts');
      return transcribe(request);
    }
    if (!request.headers.get('content-type')?.includes('application/json'))
      return json({ error: 'JSON required' }, 415);
    if (['signup','login','guest'].includes(path) && throttled(request, 'account', 90)) return rejectBurst();
    const body = z.record(z.string(), z.unknown()).parse(await request.json());
    if (path === 'speech') {
      const state = await read(token);
      const text = z.string().min(1).max(1200).parse(body.text);
      // Only voice the latest server reply or the two fixed UI announcements.
      if (text !== greeting && text !== updatedCart && speechDigest(text) !== state.speechDigest)
        return json({ error: 'Reply changed' }, 409);
      if (throttled(request, 'speech', 12)) return rejectBurst();
      return synthesize(text, request.signal);
    }
    if (path === 'signup' || path === 'login') {
      const { email, password } = credentials.parse(body);
      return await session(
        path === 'login'
          ? await login(email, password)
          : await register(profileSchema.parse(body.profile), email, password),
        request,
      );
    }
    if (path === 'guest') return await session(await register(profileSchema.parse(body.profile)), request);
    if (path === 'logout') {
      await logout(token);
      return await session('', request);
    }
    if (path === 'group' || path === 'invite') {
      if (throttled(request, 'group', 180)) return rejectBurst();
      if (path === 'group') return json(await shareCart(token, z.boolean().parse(body.open)));
      const { code, dish } = z.object({
        code: z.string().regex(/^[a-f0-9]{64}$/), dish: z.string().min(1).max(50).optional(),
      }).strict().parse(body);
      return json(await visitCart(code, dish));
    }
    if (path === 'profile')
      return json(
        await change(token, (s) => {
          const profile = profileSchema.parse(body);
          s.profile = profile;
          s.cart = empty();
          delete s.limits;
          delete s.group;
          invalidate(s);
          return snapshot(s);
        }),
      );
    if (path === 'clear') {
      return json(
        await change(token, (s) => {
          invalidate(s);
          return snapshot(s);
        }),
      );
    }
    if (path === 'chat') {
      const message = z.string().trim().min(1).max(500).parse(body.message);
      await read(token);
      if (throttled(request, 'chat', 180)) return rejectBurst();
      const suggestion = await planSearch(message, request.signal);
      const { reply, speech, state, confirmation_id } = await change(token, (s) => {
        // A yes from an old tab must never approve a different preview.
        if (s.pending && body.confirmation_id !== s.pending &&
            /^(yes|yes please|confirm|ha|han|haan|haan ji|haan kar do)[.!]?$/i.test(message))
          throw new RuleError('That preview changed. Review your cart again.');
        const reply = respond(s, message, suggestion);
        const speech = spokenReply(reply, s.cart);
        s.speechDigest = speechDigest(speech);
        return { reply, speech, state: snapshot(s), confirmation_id: s.pending };
      });
      const encoder = new TextEncoder();
      const events = [
        ...reply.trace.map((tool) => ({ tool })),
        ...reply.text.split(/(?<= )/).map((delta) => ({ delta })),
        { state, speech, kind: reply.kind, choices: reply.choices, confirmation_id, planner: suggestion ? "model" : "local" },
      ];
      return new Response(
        new ReadableStream({
          async pull(c) {
            if (events.length === 0) {
              c.close();
              return;
            }
            c.enqueue(encoder.encode(JSON.stringify(events.shift()) + '\n'));
            await new Promise((resolve) => setTimeout(resolve, 12));
          },
        }),
        {
          headers: {
            'Content-Type': 'application/x-ndjson',
            'Cache-Control': 'no-store',
            'X-Accel-Buffering': 'no',
          },
        },
      );
    }
    const name = path.slice('commerce/'.length) as ToolName;
    if (path.startsWith('commerce/') && Object.hasOwn(tools, name))
      return json(await change(token, (s) => tools[name].call(s, body)));
    return json({ error: 'Not found' }, 404);
  } catch (e) {
    if (e instanceof Unauthorized) return json({ error: e.message }, 401);
    if (e instanceof RuleError) return json({ error: e.message }, 409);
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return json(
        { error: 'Check your inputs. Use a valid email and at least 8 password characters for login.' },
        400,
      );
    throw e;
  }
}
export const GET = action;
export const POST = action;
