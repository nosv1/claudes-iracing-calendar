// Turns iRacing's season schedule PDF into data/season.json.
// Usage: node tools/parse-schedule.mjs <SeasonSchedule.pdf>
// Needs pdftotext (poppler; Git for Windows ships it in /mingw64/bin).
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { parseSchedule } from '../src/parse.js';

const PDFTOTEXT_TIMEOUT_MS = 60000;
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const OUT = new URL('../data/season.json', import.meta.url);

const pdf = process.argv[2];
if (pdf === undefined) throw new Error('usage: node tools/parse-schedule.mjs <SeasonSchedule.pdf>');

const result = spawnSync('pdftotext', ['-layout', '-enc', 'UTF-8', pdf, '-'], {
  encoding: 'utf8', timeout: PDFTOTEXT_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES,
});
if (result.error !== undefined) throw result.error;
if (result.status !== 0) throw new Error(`pdftotext exited ${String(result.status)}: ${result.stderr}`);

const series = parseSchedule(result.stdout);
const unknown = series.filter((s) => s.cadence.kind === 'unknown');
const noLength = series.flatMap((s) => s.weeks.filter((w) => w.length.mins === null && w.length.laps === null)
  .map((w) => `${s.name} week ${w.week}`));

writeFileSync(OUT, `${JSON.stringify({ parsedAt: new Date().toISOString(), series }, null, 1)}\n`);
console.log(`${series.length} series, ${series.reduce((n, s) => n + s.weeks.length, 0)} weeks -> data/season.json`);
console.log(`race times not understood (${unknown.length}):`);
for (const s of unknown) console.log(`  ${s.name}: ${s.cadenceText}`);
console.log(`weeks without a race length (${noLength.length}):`);
for (const line of noLength.slice(0, 20)) console.log(`  ${line}`);
