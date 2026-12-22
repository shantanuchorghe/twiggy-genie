import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';

const source = 'https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip';
const checksum = 'c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f';
const bytes = process.argv[2]
  ? await readFile(process.argv[2])
  : new Uint8Array(await (await fetch(source)).arrayBuffer());
if (createHash('sha256').update(bytes).digest('hex') !== checksum) {
  throw new Error('Unexpected dataset. Use the original Twiggy Genie v1 archive.');
}
const files = unzipSync(bytes);
await mkdir('.data', { recursive: true });
for (const [key, count] of Object.entries({ restaurants: 120, dishes: 3000, intents: 40 })) {
  const file = Object.keys(files).find(
    (name) => name.endsWith('/' + key + '.json') || name === key + '.json',
  );
  const data = JSON.parse(new TextDecoder().decode(files[file]));
  if (data.length !== count || new Set(data.map((row) => row.id)).size !== count)
    throw Error('Invalid ' + key);
  await writeFile('.data/' + key + '.json', JSON.stringify(data));
  console.log('Loaded', count, key);
}
