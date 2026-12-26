import { initialize, pool } from '../lib/postgres.ts';
try {
  await initialize();
  if (process.env.SQLITE_IMPORT_PATH) {
    const { importLegacy } = await import('./import-legacy.mjs');
    await importLegacy(process.env.SQLITE_IMPORT_PATH);
  }
  console.log('Postgres schema ready.');
} catch (error) {
  console.error('Postgres setup failed. Check DATABASE_URL and schema permissions.', error.code ?? '');
  process.exitCode = 1;
} finally {
  if (process.env.DATABASE_URL && globalThis.twiggyPool) await pool().end();
}
