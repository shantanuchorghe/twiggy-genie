import { initialize } from '../lib/postgres.ts';
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || testUrl === process.env.DATABASE_URL)
  throw Error('Set TEST_DATABASE_URL to a separate Postgres test database.');
process.env.DATABASE_URL = testUrl;
await initialize();
