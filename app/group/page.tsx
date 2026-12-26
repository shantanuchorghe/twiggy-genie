'use client';
import { ThemeToggle } from '../theme';
import { useEffect, useState } from 'react';
import { Plus, ShoppingBag } from 'lucide-react';
import type { visitCart } from '../../lib/db';

export default function GroupMenu() {
  const [menu, setMenu] = useState<Awaited<ReturnType<typeof visitCart>>>();
  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState('');
  async function load(dish?: string) {
    setBusy(true);
    try {
      const response = await fetch('/api/invite', {
        method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: location.hash.slice(1), dish }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (!dish) setMenu(undefined);
        throw Error(data.error);
      }
      setMenu(data);
      setNote(dish ? 'Added one serving to the shared cart.' : '');
    } catch (e) { setNote((e as Error).message); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    const reload = () => location.reload();
    window.addEventListener('hashchange', reload);
    void load();
    return () => window.removeEventListener('hashchange', reload);
  }, []);
  return <div className="groupMenu">
    <strong><ShoppingBag size={18}/> Twiggy Genie · Group order<ThemeToggle /></strong>
    <h1>{menu?.restaurant || 'Shared cart'}</h1>
    <p>Add one serving at a time. Only the host can remove items or confirm this simulated order.</p>
    <section>
      {menu?.lines.map((line, i) => <div key={i}>{line.quantity} × {line.name}</div>)}
      <div className="groupRow"><b>Cart total ₹{menu?.total ?? 0}</b>
        <button disabled={busy} onClick={() => load()}>Refresh</button></div>
      <div role="status">{busy ? 'Updating…' : note}</div>
    </section>
    {menu && <><h2>Choose your dish</h2>
      <p>Filtered for the host. Check the listed allergens for yourself before adding.</p>
      {!menu.items.length && <p>No more dishes fit the current budget and preferences.</p>}
      {menu.items.map(item => <div className="groupRow" key={item.id}>
        <div><b>{item.name}</b> · ₹{item.price}
          <small>{item.veg_type} · {item.allergens.length ? 'Contains ' + item.allergens.join(', ') : 'No listed allergens'}</small>
        </div>
        <button className="primary" aria-label={'Add ' + item.name} disabled={busy}
          onClick={() => load(item.id)}><Plus size={16}/> Add</button>
      </div>)}</>}
  </div>;
}
