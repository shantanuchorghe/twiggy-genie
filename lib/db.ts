import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { fresh, RuleError, type State } from './commerce.ts';
import type { Profile } from './catalog.ts';

let connection: DatabaseSync;
function db() {
  if (!connection) {
    connection = new DatabaseSync(process.env.TWIGGY_DB || '.data/genie.sqlite');
    connection.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,password TEXT,state TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id),expires INTEGER);`);
  }
  return connection;
}
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
export function checkStorage() {
  return db().prepare('SELECT 1 FROM users LIMIT 1').get() !== null;
}

// Guest profiles and test tokens have a bounded lifetime. Registered users keep order history.
let lastSweep = 0;
function sweep() {
  const now = Date.now();
  if (now - lastSweep < 3600000) return;
  db().prepare('DELETE FROM sessions WHERE expires <= ?').run(now);
  db().exec('DELETE FROM users WHERE email IS NULL AND id NOT IN (SELECT user_id FROM sessions)');
  lastSweep = now;
}

function session(id: number | bigint) {
  const token = randomBytes(32).toString('hex');
  db()
    .prepare('INSERT INTO sessions VALUES (?,?,?)')
    .run(digest(token), id, Date.now() + 86400000);
  return token;
}
export function register(profile: Profile, email?: string, password?: string) {
  sweep();
  const salt = randomBytes(16).toString('hex');
  const hash = password ? salt + ':' + scryptSync(password, salt, 64).toString('hex') : null;
  const r = db()
    .prepare('INSERT OR IGNORE INTO users(email,password,state) VALUES(?,?,?)')
    .run(email ?? null, hash, JSON.stringify(fresh(profile)));
  if (!r.changes) throw new RuleError('That email is already registered.');
  return session(r.lastInsertRowid);
}
export function login(email: string, password: string) {
  const user = db().prepare('SELECT id,password FROM users WHERE email=?').get(email);
  const [salt, hash] = String(user?.password ?? 'missing:').split(':');
  const key = scryptSync(password, salt, 64);
  if (!user || !timingSafeEqual(key, Buffer.from(hash, 'hex')))
    throw new RuleError('Check your email and password.');
  return session(Number(user.id));
}
export function logout(token: string) {
  db().prepare('DELETE FROM sessions WHERE hash=?').run(digest(token));
}
export class Unauthorized extends Error {}
function lookup(token: string) {
  const row = db()
    .prepare(
      'SELECT users.id, state FROM users JOIN sessions ON users.id=sessions.user_id WHERE hash=? AND expires>?',
    )
    .get(digest(token), Date.now());
  if (!row) throw new Unauthorized('Sign in again.');
  return { id: Number(row.id), state: JSON.parse(String(row.state)) as State };
}
export function read(token: string) {
  return lookup(token).state;
}
export function change<T>(token: string, fn: (s: State) => T) {
  // Serialize validation and update, including consumption of the checkout ID.
  const sql = db();
  sql.exec('BEGIN IMMEDIATE');
  try {
    const { id, state } = lookup(token);
    const result = fn(state);
    sql.prepare('UPDATE users SET state=? WHERE id=?').run(JSON.stringify(state), id);
    sql.exec('COMMIT');
    return result;
  } catch (error) {
    sql.exec('ROLLBACK');
    throw error;
  }
}
