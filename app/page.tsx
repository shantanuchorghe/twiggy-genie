'use client';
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
  Check,
  Clock3,
  RotateCcw,
  X,
  ShieldCheck,
  LoaderCircle,
} from 'lucide-react';
import type { Cart, Order } from '../lib/commerce';
import type { Profile } from '../lib/catalog';

type Session = { cart: Cart; profile: Profile; order: Order | null; cities: Profile['city'][] };
type Entry = { mine?: boolean; text: string; trace?: string[]; review?: boolean };
const initial: Profile = { city: 'Pune', diet: 'veg', address: '', allergens: [], budget: 500 };
const diets = { veg: 'Vegetarian', jain: 'Jain', eggetarian: 'Eggetarian', nonveg: 'Non-vegetarian' };
const ideas = [
  ['🌶️', 'Something spicy', 'Under ₹300', 'Something spicy under ₹300'],
  ['🥘', 'Dinner for two', 'Within ₹500', 'Order dinner for two under ₹500'],
  ['⏱️', 'In a hurry', 'Here in 30 min', 'Something that arrives in 30 minutes'],
  ['🍨', 'A sweet treat', 'Desserts under ₹150', 'A dessert under ₹150'],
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
      void start();
    }
  }, []);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);
  useEffect(() => {
    if (!order || ['DELIVERED', 'CANCELLED'].includes(order.status)) return;
    const id = setInterval(async () => {
      try {
        const updated = await (await api('commerce/track_order', { order_id: order.order_id })).json();
        setSession((prev) =>
          prev && prev.order?.order_id === updated.order_id ? { ...prev, order: updated } : prev,
        );
      } catch {
        clearInterval(id);
      }
    }, 5000);
    return () => clearInterval(id);
  }, [order?.order_id, order?.status]);
  async function send(text: string) {
    if (!text.trim() || busy || !session) return;
    setBusy(true);
    setDraft('');
    setError('');
    setMobile(false);
    const before = [...messages, { mine: true, text }];
    const reply: Entry = { text: '', trace: [] };
    setMessages([...before, reply]);
    try {
      const response = await api('chat', { message: text });
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      let partial = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const rows = (partial + value).split('\n');
        partial = rows.pop()!;
        for (const row of rows) {
          const event = JSON.parse(row);
          if (event.tool) reply.trace = [...reply.trace!, event.tool];
          if (event.delta) reply.text += event.delta;
          if (event.state) {
            setSession(event.state);
            reply.review = event.kind === 'review';
          }
        }
        setMessages([...before, { ...reply }]);
      }
    } catch (e) {
      setMessages(before);
      await start();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function adjust(dish_id: string, quantity: number) {
    setBusy(true);
    setError('');
    try {
      const c = await (await api('commerce/add_to_cart', { dish_id, quantity, mode: 'set' })).json();
      setSession((prev) => prev && { ...prev, cart: c });
      setMessages((prev) => [
        ...prev,
        { text: 'Cart updated. Review it before ordering.', trace: ['add_to_cart'] },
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
            twiggy<span>genie</span>
          </div>
          <button className="location" onClick={() => changeModal('profile')}>
            <MapPin size={18} />
            {profile.city}
            <ChevronDown size={15} />
          </button>
          <button className="prefs" onClick={() => changeModal('profile')}>
            <SlidersHorizontal size={16} />
            <span>
              {diets[profile.diet]} · ₹{profile.budget}
            </span>
          </button>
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
                <Genie />
                <h1>
                  What are you <em>craving?</em>
                </h1>
                <p>Tell me your tastes, budget or delivery time.</p>
                <div className="ideas">
                  {ideas.map(([emoji, name, desc, prompt]) => (
                    <button key={name} disabled={!session || busy} onClick={() => send(prompt)}>
                      <i>{emoji}</i>
                      <div>
                        <strong>{name}</strong>
                        <small>{desc}</small>
                      </div>
                      <ArrowUpRight size={16} />
                    </button>
                  ))}
                </div>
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
                        {m.trace.map((name, j) => (
                          <code key={j}>
                            <Check size={13} />
                            {name}
                          </code>
                        ))}
                      </details>
                    )}
                    {m.text || 'Checking…'}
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
          <div className="composer">
            {error && !modal && <p role="alert">{error}</p>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send(draft);
              }}
            >
              <input
                aria-label="Message Genie"
                maxLength={500}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Ask Genie for a dish or a recommendation…"
              />
              <button aria-label="Send" disabled={!draft.trim() || busy || !session}>
                {busy ? <LoaderCircle size={21} /> : <ArrowUp size={22} />}
              </button>
            </form>
            <small>
              <ShieldCheck size={14} /> You always review your cart before ordering.
            </small>
          </div>
        </section>
        <aside className={mobile ? 'open' : ''}>
          <div className="cartHead">
            <ShoppingBag size={21} />
            <h2>Your cart</h2>
            <span>{count}</span>
            <button className="mobile" onClick={() => setMobile(false)}>
              <X />
            </button>
          </div>
          {!lines.length ? (
            <div className="empty">
              <div className="bag">
                <ShoppingBag strokeWidth={1.4} size={47} />
              </div>
              <strong>Your cart is empty</strong>
              <p>Ask Genie for a meal and your picks will appear here.</p>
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
                    <small>₹{x.price} each</small>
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
            <button type="button" className="close" onClick={() => changeModal('')}>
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
                <small>Saving starts a fresh cart. Estimates use the city centre.</small>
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
