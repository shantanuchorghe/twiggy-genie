import { Pool, type PoolClient } from 'pg';

const shared = globalThis as typeof globalThis & { twiggyPool?: Pool };

export function pool() {
  if (shared.twiggyPool) return shared.twiggyPool;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw Error('Set DATABASE_URL to a Neon PostgreSQL connection string.');
  const target = new URL(url);
  if (!['postgres:', 'postgresql:'].includes(target.protocol)) throw Error('Expected a PostgreSQL URL.');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname))
    target.searchParams.set('sslmode', 'verify-full');
  const db = new Pool({
    connectionString: target.href, max: 5, idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000, allowExitOnIdle: true, enableChannelBinding: true,
  });
  db.on('error', () => console.warn('Idle Postgres connection dropped.'));
  return shared.twiggyPool = db;
}

export async function transaction<T>(fn: (client: PoolClient) => Promise<T>) {
  const client = await pool().connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    throw error;
  } finally { client.release(discard); }
}

export async function initialize() {
  await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(87102914)');
    await client.query(`
      CREATE TABLE IF NOT EXISTS twiggy_users (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        email text UNIQUE, password text, state jsonb NOT NULL
      );
      CREATE TABLE IF NOT EXISTS twiggy_sessions (
        hash text PRIMARY KEY, user_id bigint NOT NULL REFERENCES twiggy_users(id) ON DELETE CASCADE,
        expires bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS twiggy_sessions_user ON twiggy_sessions(user_id);
      CREATE INDEX IF NOT EXISTS twiggy_sessions_expiry ON twiggy_sessions(expires);
      CREATE UNIQUE INDEX IF NOT EXISTS twiggy_invite ON twiggy_users ((state #>> '{group,hash}'));
    `);
  });
}
