import type { PoolClient } from 'pg';
import { pool, transaction } from './postgres.ts';
import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { tools, fresh, RuleError, type State } from './commerce.ts';
import type { Profile } from './catalog.ts';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
export async function checkStorage() {
  await pool().query('SELECT u.state, s.expires FROM twiggy_users u JOIN twiggy_sessions s ON s.user_id=u.id LIMIT 0');
  return true;
}

let lastSweep = 0;
async function sweep(client: PoolClient) {
  const now = Date.now();
  if (now - lastSweep < 3600000) return;
  await client.query('DELETE FROM twiggy_sessions WHERE expires <= $1', [now]);
  await client.query('DELETE FROM twiggy_users u WHERE email IS NULL AND NOT EXISTS (SELECT 1 FROM twiggy_sessions s WHERE s.user_id=u.id)');
  lastSweep = now;
}

async function session(client: PoolClient, id: string) {
  const token = randomBytes(32).toString('hex');
  await client.query('INSERT INTO twiggy_sessions(hash,user_id,expires) VALUES ($1,$2,$3)',
    [digest(token), id, Date.now() + 86400000]);
  return token;
}

export async function register(profile: Profile, email?: string, password?: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = password ? salt + ':' + scryptSync(password, salt, 64).toString('hex') : null;
  return transaction(async client => {
    await sweep(client);
    const { rows } = await client.query(
      'INSERT INTO twiggy_users(email,password,state) VALUES ($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id',
      [email ?? null, hash, fresh(profile)]);
    if (!rows.length) throw new RuleError('That email is already registered.');
    return session(client, rows[0].id);
  });
}
export async function login(email: string, password: string) {
  const { rows: [user] } = await pool().query('SELECT id,password FROM twiggy_users WHERE email=$1', [email]);
  const [salt, hash] = String(user?.password ?? 'missing:').split(':');
  const key = scryptSync(password, salt, 64);
  if (!user || !timingSafeEqual(key, Buffer.from(hash, 'hex')))
    throw new RuleError('Check your email and password.');
  return transaction(client => session(client, user.id));
}
export async function logout(token: string) {
  await pool().query('DELETE FROM twiggy_sessions WHERE hash=$1', [digest(token)]);
}
export class Unauthorized extends Error {}
const lookup = `SELECT u.id, u.state FROM twiggy_users u JOIN twiggy_sessions s
  ON u.id=s.user_id WHERE s.hash=$1 AND s.expires>$2`;
export async function read(token: string): Promise<State> {
  if (!token) throw new Unauthorized('Sign in again.');
  const { rows: [user] } = await pool().query(lookup, [digest(token), Date.now()]);
  if (!user) throw new Unauthorized('Sign in again.');
  return user.state;
}

function update<T>(sql: string, args: unknown[], missing: Error, fn: (s: State) => T) {
  return transaction(async client => {
    // Lock the host row for both owner and guest edits, including confirmation consumption.
    const { rows: [user] } = await client.query<{ id: string; state: State }>(sql + ' FOR UPDATE OF u', args);
    if (!user) throw missing;
    const result = fn(user.state);
    await client.query('UPDATE twiggy_users SET state=$1 WHERE id=$2', [user.state, user.id]);
    return result;
  });
}
export function change<T>(token: string, fn: (s: State) => T) {
  return update(lookup, [digest(token), Date.now()], new Unauthorized('Sign in again.'), fn);
}

export function shareCart(token: string, open: boolean) {
  return change(token, s => {
    if (!open) {
      delete s.group;
      return {};
    }
    if (!s.cart.items.length) throw new RuleError('Choose a dish first.');
    const code = randomBytes(32).toString('hex');
    s.group = { hash: digest(code), expires: Date.now() + 30 * 60000 };
    return { code };
  });
}

// The invitation permits reading this restaurant's eligible menu and adding one serving.
// Never expose a host session, profile, order history or checkout capability.
export function visitCart(code: string, dish?: string) {
  return update("SELECT id,state FROM twiggy_users u WHERE state #>> '{group,hash}'=$1",
    [digest(code)], new RuleError('This invitation has closed.'), s => {
    const restaurant_id = s.cart.items[0]?.restaurant_id;
    if (!restaurant_id || !s.group || s.group.expires <= Date.now())
      throw new RuleError('This invitation has expired.');
    if (dish) tools.add_to_cart.call(s, { restaurant_id, dish_id: dish, quantity: 1, mode: 'add' });
    const { restaurant, items } = tools.get_menu.call(s, { restaurant_id });
    const remaining = Math.min(s.profile.budget, s.limits?.max_price ?? Infinity) - s.cart.total;
    return {
      restaurant: restaurant.name, total: s.cart.total,
      items: items.filter(item => {
        if (item.price > remaining) return false;
        try {
          tools.add_to_cart.call(structuredClone(s), { restaurant_id, dish_id: item.id, quantity: 1 });
          return true;
        } catch (e) { if (e instanceof RuleError) return false; throw e; }
      }).map(({ id, name, price, allergens, veg_type }) => ({ id, name, price, allergens, veg_type })),
      lines: s.cart.items.map(({ name, quantity }) => ({ name, quantity })),
    };
  });
}
