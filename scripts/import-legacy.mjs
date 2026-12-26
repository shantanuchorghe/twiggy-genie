import { backup, DatabaseSync } from 'node:sqlite';
import { transaction } from '../lib/postgres.ts';

// Run once during cutover, with legacy writers stopped. Never modify the source file.
export async function importLegacy(path) {
  return transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(87102914)');
    await client.query('CREATE TABLE IF NOT EXISTS twiggy_imports (name text PRIMARY KEY, completed_at timestamptz DEFAULT now())');
    const claimed = await client.query("INSERT INTO twiggy_imports(name) VALUES ('legacy-v1') ON CONFLICT DO NOTHING RETURNING name");
    if (!claimed.rowCount) return;
    const original = new DatabaseSync(path, { readOnly: true });
    const snapshot = path + '.pre-neon-' + Date.now() + '.sqlite';
    try {
      await backup(original, snapshot);
    } finally { original.close(); }
    const source = new DatabaseSync(snapshot, { readOnly: true });
    try {
      if (source.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
        throw Error('Legacy snapshot failed integrity check.');
      console.log('Verified SQLite backup before Neon import.');
      source.exec('BEGIN');
      const users = source.prepare('SELECT id,email,password,state FROM users ORDER BY id');
      const sessions = source.prepare('SELECT hash,expires FROM sessions WHERE user_id=? AND expires>?');
      const now = Date.now();
      let count = 0;
      for (const user of users.iterate()) {
        const active = sessions.all(user.id, now);
        if (!user.email && !active.length) continue;
        const state = JSON.parse(user.state);
        // Require a fresh checkout preview following the switch.
        delete state.pending;
        delete state.preview;
        delete state.speechDigest;
        const { rows: [row] } = await client.query(
          'INSERT INTO twiggy_users(email,password,state) VALUES ($1,$2,$3) RETURNING id',
          [user.email, user.password, state]);
        for (const session of active) {
          await client.query('INSERT INTO twiggy_sessions(hash,user_id,expires) VALUES ($1,$2,$3)',
            [session.hash, row.id, session.expires]);
        }
        count++;
      }
      console.log('Legacy profiles staged for import:', count);
    } finally { source.close(); }
  });
}
