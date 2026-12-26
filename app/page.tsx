'use client';
import { NoodleBowl, Dish, Takeaway } from './art';
import { ThemeToggle } from './theme';
import { updatedCart } from '../lib/spoken';
import { useVoice } from './voice';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ShoppingBag,
  MapPin,
  Minus,
  Plus,
  UserRound,
  SlidersHorizontal,
  Clock3,
  RotateCcw,
  X,
  ShieldCheck,
  LoaderCircle,
} from 'lucide-react';
import type { Cart, Order } from '../lib/commerce';
import type { Profile } from '../lib/catalog';
import type { ToolTrace } from '../lib/genie';

type Session = { transcription: boolean; sharing: boolean; aiEnabled: boolean; cart: Cart; profile: Profile; order: Order | null; cities: Profile['city'][] };
type Entry = {
  speech?: string;
  mine?: boolean;
  text: string;
  trace?: ToolTrace[];
  review?: boolean;
  confirmation_id?: string;
  choices?: { id: string; name: string; restaurant: string; price: number; eta: number }[];
};
function suggestionForNow() {
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata',
  }).format(new Date()));
  if (hour < 11) return ['Breakfast picks','Light and mild','Show mild South Indian breakfast options'];
  if (hour < 16) return ['Lunch for two','Within ₹500','Order lunch for two under ₹500'];
  if (hour < 19) return ['Evening snacks','Under ₹200','Show street food snacks under ₹200'];
  return ['Dinner for two','Within ₹500','Order dinner for two under ₹500'];
}
const initial: Profile = { city: 'Pune', diet: 'veg', address: '', allergens: [], budget: 500 };
const diets = { veg: 'Vegetarian', jain: 'Jain', eggetarian: 'Eggetarian', nonveg: 'Non-vegetarian' };
const ideas = [
  ['Something spicy', 'Under ₹300', 'Something spicy under ₹300'],
  ['Dinner for two', 'Within ₹500', 'Order dinner for two under ₹500'],
  ['In a hurry', 'Here in 30 min', 'Something that arrives in 30 minutes'],
  ['A sweet treat', 'Desserts under ₹150', 'A dessert under ₹150'],
];
function Genie() {
  return (
    <svg viewBox="0 0 126 100" width="118" aria-hidden="true" fill="none">
      <ellipse cx="63" cy="92" rx="36" ry="4" fill="#f4ddce" />
      <g stroke="#ea5025" strokeWidth="4" strokeLinecap="round">
        <path d="M46 31c-9-9 10-12 2-21M63 29c-11-10 10-15 2-25M80 31c-8-7 8-11 3-18" />
      </g>
      <path d="M19 43h88c-2 26-16 43-44 43S21 68 19 43" fill="#f55527" />
      <path d="M44 80h39l-4 9H48z" fill="#df4018" />
      <rect x="15" y="38" width="96" height="10" rx="5" fill="#ff7444" />
      <g stroke="#371e18" strokeWidth="4" strokeLinecap="round">
        <path d="M45 57v5m36-5v5M56 64q7 10 14 0" />
      </g>
      <path
        fill="#ffc66b"
        d="M109 9q1 12 12 13-11 1-12 13-1-12-12-13 11-1 12-13M12 52q1 9 9 10-8 1-9 10-1-9-9-10 8-1 9-10"
      />
    </svg>
  );
}
async function api(path: string, body?: unknown) {
  const response = await fetch(
    '/api/' + path,
    body === undefined
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
  if (!response.ok) throw Error((await response.json()).error || 'Try again.');
  return response;
}
export default function Home() {
  const [timely, setTimely] = useState(ideas[1]);
  const [session, setSession] = useState<Session>();
  const [messages, setMessages] = useState<Entry[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<'' | 'profile' | 'signup' | 'login'>('');
  const [mobile, setMobile] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const profile = session?.profile ?? initial,
    cart = session?.cart,
    order = session?.order;
  const lines = cart?.items ?? [],
    count = lines.reduce((n, x) => n + x.quantity, 0);
  const voice = useVoice(setDraft, setError, !!session?.transcription);
  const [invite, setInvite] = useState('');
  const [copied, setCopied] = useState(false);
  const sharing = session?.sharing;
  useEffect(() => {
    if (!sharing) { setInvite(''); return; }
    if (busy) return;
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const fresh: Session = await (await api('session')).json();
        if (stopped) return;
        if (JSON.stringify(fresh.cart) !== JSON.stringify(cart)) {
          setMessages(prev => [...prev, { speech: updatedCart, text: 'Shared cart updated. Review the new total before ordering.' }]);
        }
        setSession(fresh);
      } catch { /* Try again on the next refresh. */ }
    }, 4000);
    return () => { stopped = true; clearInterval(timer); };
  }, [sharing, busy, cart]);
  async function share(open: boolean) {
    setBusy(true);
    setError('');
    try {
      const { code } = await (await api('group', { open })).json();
      setInvite(code ? location.origin + '/group#' + code : '');
      setCopied(false);
      setSession(prev => prev && { ...prev, sharing: open });
      if (!open) await start();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function start() {
    try {
      const r = await fetch('/api/session', { cache: 'no-store' });
      const next = r.status === 401 ? await api('guest', { profile: initial }) : r;
      if (!next.ok) throw Error();
      setSession(await next.json());
      setError('');
    } catch {
      setError('Could not connect. Refresh to try again.');
    }
  }
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      setTimely(suggestionForNow());
      void start();
    }
    const timer = setInterval(() => setTimely(suggestionForNow()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);
  useEffect(() => {
    if (!order || ['DELIVERED', 'CANCELLED'].includes(order.status)) return;
    const stream = new EventSource('/api/orders/stream?id=' + encodeURIComponent(order.order_id));
    stream.onmessage = (event) => {
      const updated: Order = JSON.parse(event.data);
      if (updated.order_id !== order.order_id || updated.status === order.status) return;
      setSession(prev => prev?.order && prev.order.order_id === updated.order_id ?
        { ...prev, order: updated } : prev);
      if (['DELIVERED', 'CANCELLED'].includes(updated.status)) stream.close();
    };
    return () => stream.close();
  }, [order?.order_id, order?.status]);
  async function send(text: string, label = text) {
    if (!text.trim() || busy || !session) return;
    voice.cancel();
    setBusy(true);
    setDraft('');
    setError('');
    setMobile(false);
    const confirmation_id = messages.at(-1)?.confirmation_id;
    const before = [...messages, { mine: true, text: label }];
    const reply: Entry = { text: '', trace: [] };
    setMessages([...before, reply]);
    try {
      const response = await api('chat', { message: text, confirmation_id });
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      let partial = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const rows = (partial + value).split('\n');
        partial = rows.pop()!;
        for (const row of rows) {
          const event = JSON.parse(row);
          if (event.tool) reply.trace = [...reply.trace!, { tool: event.tool, input: event.input, outcome: event.outcome }];
          if (event.delta) reply.text += event.delta;
          if (event.state) {
            setSession(event.state);
            reply.speech = event.speech;
            reply.review = event.kind === 'review';
            reply.confirmation_id = event.confirmation_id;
            reply.choices = event.choices;
          }
        }
        setMessages([...before, { ...reply }]);
      }
      voice.readReply(reply.speech || reply.text);
    } catch (e) {
      setMessages(before);
      await start();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function adjust(dish_id: string, quantity: number) {
    voice.cancel();
    setBusy(true);
    setError('');
    try {
      const c = await (await api('commerce/add_to_cart', { dish_id, quantity, mode: 'set' })).json();
      setSession((prev) => prev && { ...prev, cart: c, sharing: !!c.items.length && prev.sharing });
      setMessages((prev) => [
        ...prev,
        { speech: updatedCart, text: 'Cart updated. Review it before ordering.', trace: [{ tool: 'add_to_cart' }] },
      ]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const p = {
      lat: data.get('lat') ? Number(data.get('lat')) : undefined,
      lng: data.get('lng') ? Number(data.get('lng')) : undefined,
      city: data.get('city'),
      address: data.get('address'),
      diet: data.get('diet'),
      budget: Number(data.get('budget')),
      allergens: data.getAll('allergens'),
    };
    setBusy(true);
    try {
      const r = await api(
        modal,
        modal === 'profile'
          ? p
          : { profile: p, email: data.get('email'), password: data.get('password') },
      );
      setSession(await r.json());
      setMessages([]);
      setModal('');
      setError('');
      setMobile(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const changeModal = (value: typeof modal) => {
    setError('');
    setModal(value);
  };
  return (
    <>
      <header>
        <div className="nav">
          <div className="brand">
            <Genie />twiggy<span>genie</span>
          </div>
          <button className="location" onClick={() => changeModal('profile')}>
            <MapPin size={18} />
            <span>{profile.city}</span>
            <ChevronDown size={15} />
          </button>
          <button className="prefs" onClick={() => changeModal('profile')}>
            <SlidersHorizontal size={16} />
            <span>
              {diets[profile.diet]} · ₹{profile.budget}
            </span>
          </button>
          <ThemeToggle />
          <button className="round" aria-label="Account" onClick={() => changeModal('login')}>
            <UserRound size={19} />
          </button>
          <button className="mobile" aria-label="Open cart" onClick={() => setMobile(true)}>
            <ShoppingBag size={19} />
            {count}
          </button>
        </div>
      </header>
      <main>
        <section className="chat">
          {messages.length > 0 && (
            <div className="chatbar">
              <strong>Ask Genie</strong>
              <button
                disabled={busy}
                onClick={async () => {
                  voice.cancel();
                  await api('clear', {});
                  setMessages([]);
                }}
              >
                <RotateCcw size={14} />
                Clear chat
              </button>
            </div>
          )}
          <div className="feed" aria-live="polite">
            {!messages.length ? (
              <div className="welcome">
                <div className="special">
                  <div>
                    <h1>What are you<br />craving?</h1>
                    <p>Tell Genie in English, Hindi or Hinglish.</p>
                  </div>
                  <NoodleBowl />
                </div>
                <div className="discover">
                  <h2>Quick picks</h2>
                  <button disabled={!session || busy} onClick={() => send('Show me the fastest options')}>
                    Browse nearby dishes <ArrowUpRight size={16} />
                  </button>
                </div>
                <div className="ideas">
                  {[ideas[0], timely, ideas[2], ideas[3]].map(([name, desc, prompt], index) => (
                    <button key={name} disabled={!session || busy} onClick={() => send(prompt)}>
                      <Dish index={index} />
                      <div>
                        <strong>{name}</strong>
                        <small>{desc}</small>
                      </div>
                      <ArrowUpRight size={16} />
                    </button>
                  ))}
                </div>
                {order && order.status !== 'CANCELLED' &&
                  <button className="usual" disabled={busy} onClick={() => send('My usual')}>
                    <RotateCcw size={15} />Order my usual
                  </button>}
              </div>
            ) : (
              <div className="thread">
                {messages.map((m, i) => (
                  <article key={i} className={m.mine ? 'mine' : ''}>
                    {!m.mine && <b>Genie</b>}
                    {!!m.trace?.length && (
                      <details>
                        <summary>
                          {m.trace.length} tool {m.trace.length === 1 ? 'call' : 'calls'}
                        </summary>
                        {m.trace.map(({ tool, input, outcome }, j) => (
                          <div key={j}>
                            <code>{tool}</code>
                            {input && <div>{input}</div>}
                            {outcome && <div>{outcome}</div>}
                          </div>
                        ))}
                      </details>
                    )}
                    {m.text || 'Checking…'}
                    {!!m.choices?.length && (
                      <div className="matches">
                        {m.choices.map(item => (
                          <button key={item.id} disabled={busy || i !== messages.length - 1}
                            onClick={() => send('Pick ' + item.id, 'Add ' + item.name)}>
                            <span><strong>{item.name}</strong><small>{item.restaurant} · {item.eta} min</small></span>
                            <b>₹{item.price}</b><Plus size={16} />
                          </button>
                        ))}
                      </div>
                    )}
                    {m.review && i === messages.length - 1 && (
                      <div className="actions">
                        <button disabled={busy} onClick={() => send('Yes')}>
                          Yes, confirm
                        </button>
                        <button disabled={busy} onClick={() => send('No')}>
                          No thanks
                        </button>
                      </div>
                    )}
                  </article>
                ))}
                <div ref={bottom} />
              </div>
            )}
          </div>
          {order && (
            <div className="order-update" role="status">
              <Clock3 size={15} />
              <span>Order #{order.order_id.slice(0, 6)} · {order.status.replaceAll('_',' ').toLowerCase()}</span>
              {order.status === 'DELIVERED' && !count &&
                <button disabled={busy} onClick={() => send('My usual')}>Reorder</button>}
            </div>
          )}
          <div className="composer">
            {error && !modal && <p role="alert">{error}</p>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send(draft);
              }}
            >
              <input
                readOnly={voice.listening}
                aria-label="Message Genie"
                maxLength={500}
                value={draft}
                onChange={(e) => { setError(''); setDraft(e.target.value); }}
                placeholder={voice.listening ? voice.prompt : "Ask Genie…"}
              />
              {voice.controls(busy || !session, messages.at(-1)?.speech || '')}
              <button aria-label="Send" disabled={voice.listening || !draft.trim() || busy || !session}>
                {busy ? <LoaderCircle size={21} /> : <ArrowUp size={22} />}
              </button>
            </form>
            <small>
              <ShieldCheck size={14} /> Simulated orders{voice.spoken && (voice.speaking ? ' · Preparing audio…' : ' · Hindi audio')}{session?.transcription && ' · Gemini voice'} · {session?.aiEnabled ? 'Chat uses an external AI planner' : 'Review before ordering'}
            </small>
          </div>
        </section>
        <aside className={mobile ? 'open' : ''}>
          <div className="cartHead">
            <ShoppingBag size={21} />
            <h2>Your cart</h2>
            <span>{count}</span>
            <button className="mobile" aria-label="Close cart" onClick={() => setMobile(false)}>
              <X />
            </button>
          </div>
          {error && mobile && <p role="alert">{error}</p>}
          {!lines.length ? (
            <div className="empty">
              <Takeaway />
              <strong>Your cart is empty</strong>
              <p>Choose a dish to start your order.</p>
            </div>
          ) : (
            <div className="lines">
              <strong>{lines[0].restaurant_name}</strong>
              <small>
                <Clock3 size={14} /> {cart?.eta_minutes} min
              </small>
              {lines.map((x) => (
                <div key={x.id} className="line">
                  <div>
                    {x.name}
                    <small>₹{x.price} each · Spice {x.spice_level}/5</small>
                    <small>{x.allergens.length ? 'Contains ' + x.allergens.join(', ').replaceAll('_', ' ') : 'No listed allergens'}</small>
                  </div>
                  <div className="step">
                    <button
                      aria-label={'Remove one ' + x.name}
                      disabled={busy}
                      onClick={() => adjust(x.id, x.quantity - 1)}
                    >
                      <Minus size={14} />
                    </button>
                    {x.quantity}
                    <button
                      aria-label={'Add one ' + x.name}
                      disabled={busy}
                      onClick={() => adjust(x.id, x.quantity + 1)}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              ))}
              <div className="line">
                <strong>Total</strong>
                <strong>₹{cart?.total}</strong>
              </div>
              <div className="sharing">
                {!sharing ? <button disabled={busy} onClick={() => share(true)}>+ Start a group order</button> : <>
                  <b>Group order open</b>
                  <p>Anyone with the link can see the cart and add dishes for 30 minutes. Only you can check out.</p>
                  {invite ? <>
                    <input aria-label="Group link" readOnly value={invite} onFocus={e => e.target.select()}/>
                    <button onClick={async () => {
                      try { await navigator.clipboard.writeText(invite); setCopied(true); }
                      catch { setError('Select the link and copy it manually.'); }
                    }}>{copied ? 'Copied!' : 'Copy link'}</button>
                  </> : <button disabled={busy} onClick={() => share(true)}>Replace invite link</button>}
                  <button disabled={busy} onClick={() => share(false)}>Stop sharing</button>
                </>}
              </div>
              <button className="primary" disabled={busy} onClick={() => send('Review cart')}>
                Review order
              </button>
            </div>
          )}
          {order && (
            <div className="tracking">
              <small>Latest order · ₹{order.total}</small>
              <strong>{order.status.replaceAll('_', ' ')}</strong>
              {['PLACED', 'ACCEPTED'].includes(order.status) && (
                <button disabled={busy} onClick={() => send('Cancel my order')}>
                  Cancel order
                </button>
              )}
            </div>
          )}
          <button className="limits" onClick={() => changeModal('profile')}>
            <SlidersHorizontal size={17} />
            <span>
              Food preferences
              <small>
                {diets[profile.diet]} · ₹{profile.budget} limit
              </small>
            </span>
            <ArrowUpRight size={16} />
          </button>
        </aside>
      </main>
      {modal && (
        <div className="shade" onClick={() => changeModal('')}>
          <form
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Account and preferences"
            onClick={(e) => e.stopPropagation()}
            onSubmit={save}
          >
            <button type="button" aria-label="Close" className="close" onClick={() => changeModal('')}>
              <X />
            </button>
            <h2>
              {modal === 'profile'
                ? 'Food preferences'
                : modal === 'login'
                  ? 'Sign in'
                  : 'Create account'}
            </h2>
            {modal !== 'profile' && (
              <>
                <label>
                  Email
                  <input type="email" required name="email" />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    minLength={8}
                    required
                    name="password"
                    placeholder="8+ characters"
                  />
                </label>
              </>
            )}
            {modal !== 'login' && (
              <>
                <label>
                  City
                  <select name="city" defaultValue={profile.city}>
                    {session?.cities.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Delivery address
                  <input
                    name="address"
                    defaultValue={profile.address}
                    placeholder="Street, neighbourhood"
                  />
                </label>
                <div className="coords">
                  <label>Latitude (optional)<input type="number" step="any" name="lat" min="-90" max="90" defaultValue={profile.lat} /></label>
                  <label>Longitude (optional)<input type="number" step="any" name="lng" min="-180" max="180" defaultValue={profile.lng} /></label>
                </div>
                <label>
                  Diet
                  <select name="diet" defaultValue={profile.diet}>
                    {Object.entries(diets).map(([key, label]) => (
                      <option value={key} key={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Budget in ₹
                  <input
                    type="number"
                    name="budget"
                    required
                    min={1}
                    max={100000}
                    defaultValue={profile.budget}
                  />
                </label>
                <fieldset>
                  <legend>Exclude allergens</legend>
                  {['peanut', 'tree_nut', 'egg', 'dairy', 'soy', 'gluten', 'shellfish'].map((a) => (
                    <label key={a}>
                      <input
                        type="checkbox"
                        name="allergens"
                        value={a}
                        defaultChecked={profile.allergens.includes(a)}
                      />
                      {a.replace('_', ' ')}
                    </label>
                  ))}
                </fieldset>
                <small>Saving starts a fresh cart. Enter both coordinates for a precise location, or leave them blank to use the city centre.</small>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {modal === 'login'
                ? 'Sign in'
                : modal === 'signup'
                  ? 'Create account'
                  : 'Save preferences'}
            </button>
            {modal !== 'profile' && (
              <button type="button" onClick={() => changeModal(modal === 'login' ? 'signup' : 'login')}>
                {modal === 'login' ? 'Create a new account' : 'Sign in instead'}
              </button>
            )}
            {modal === 'login' && (
              <button
                type="button"
                onClick={async () => {
                  await api('logout', {});
                  setMessages([]);
                  changeModal('');
                  await start();
                }}
              >
                Sign out and start as guest
              </button>
            )}
          </form>
        </div>
      )}
    </>
  );
}
