// Prints paid calls per mode: the "efficiency" numbers for the video.
import { existsSync, readFileSync } from 'node:fs';

const path = '.demo/calls.jsonl';
if (!existsSync(path)) {
  console.log('No calls yet. Run `npm start` (with a worker) or `npm run baseline` first.');
  process.exit(0);
}
const rows = readFileSync(path, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { mode: string; kind: string });
const table: Record<string, Record<string, number>> = {};
for (const { mode, kind } of rows) {
  table[mode] ??= {};
  table[mode][kind] = (table[mode][kind] ?? 0) + 1;
}
console.table(table);
