// Read the hand log as plain text.
//   node show.mjs 42        one hand or drill by number (or ref like K-7)
//   node show.mjs flagged   everything flagged
//   node show.mjs last 5    the most recent entries
//   node show.mjs stats     scores and common mistakes
// Add --file path/to/export.json to read a file exported from the phone.
import { readFileSync, existsSync } from 'node:fs';
import { formatRecord, refOf } from './js/log.js';
import { summarize } from './js/progress.js';

const args = process.argv.slice(2);
const at = args.indexOf('--file');
const file = at >= 0 ? args.splice(at, 2)[1] : new URL('./logs/hands.jsonl', import.meta.url);

if (!existsSync(file)) {
  console.log('No hand log yet.');
  process.exit(0);
}
const text = readFileSync(file, 'utf8').trim();
let records;
try {
  const whole = JSON.parse(text);
  records = whole.records || [whole];
} catch {
  records = text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

const [cmd = 'last', arg] = args;
let chosen;
if (cmd === 'stats') {
  console.log(JSON.stringify(summarize(records), null, 2));
  process.exit(0);
} else if (cmd === 'flagged') chosen = records.filter((r) => r.flagged);
else if (cmd === 'last') chosen = records.slice(-(Number(arg) || 5));
else {
  const want = cmd.replace('#', '').toUpperCase();
  chosen = records.filter((r) => String(r.num) === want || r.ref === want || refOf(r) === `#${want}`);
}
console.log(chosen.length ? chosen.map(formatRecord).join('\n\n==========\n\n') : 'Nothing matches.');
