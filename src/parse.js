// Parses the text of iRacing's season schedule PDF (`pdftotext -layout`) into series data.
// Pure: no I/O. tools/parse-schedule.mjs runs it; tests/parse.test.mjs covers it.
import { parseCadence } from './cadence.js';

/**
 * @typedef {import('./cadence.js').Cadence} Cadence
 * @typedef {{ mins: number | null, laps: number | null }} RaceLength
 * @typedef {{ week: number, start: string, track: string, length: RaceLength }} Week
 * @typedef {{
 *   name: string, category: string, license: string, cars: string[], team: boolean,
 *   cadenceText: string, cadence: Cadence, weeks: Week[]
 * }} Series
 * @typedef {{ name: string, category: string, license: string }} TocEntry
 */

const MAX_LINES = 100000;
const MAX_LINE_CHARS = 1000;
// Fragments of the conditions column or a wrapped name: sim dates, BoP lines, rule text.
const NOT_A_TRACK = /^[(a-z]|[:,]|^(Grand Prix|Prix|Moderate|Declare|Qual|Max|Drive|Min)\b/u;
const MIN_TRACK_CHARS = 8; // shorter is a wrapped fragment ("Prix"), not a track
const TOC_LINE = /^(.*?)\s*(?:\.\s*){3,}\d+\s*$/u;
const CLASS_LINE = /^([RDCBA]) Class Series \((.+)\)$/u;
const LICENSE_LINE = /^(Rookie|Class [DCBA])\b.*-->/u;
const WEEK_LINE = /^Week (\d+) \((\d{4}-\d{2}-\d{2})\)\s+(.+)$/u;

/**
 * Reads the table of contents: every series with its category and license class.
 * @param {string[]} lines
 * @returns {{ entries: Map<string, TocEntry>, end: number }}
 */
export function parseToc(lines) {
  if (lines.length > MAX_LINES) throw new Error(`schedule too long: ${lines.length} lines`);
  /** @type {Map<string, TocEntry>} */
  const entries = new Map();
  let category = '';
  let license = '';
  let end = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const match = TOC_LINE.exec(lines[i] ?? '');
    if (match === null) continue;
    end = i;
    const text = (match[1] ?? '').trim();
    const cls = CLASS_LINE.exec(text);
    if (cls !== null) license = cls[1] ?? '';
    else if (text === text.toUpperCase()) category = text;
    else entries.set(text, { name: text, category, license });
  }
  if (entries.size === 0) throw new Error('no table of contents found');
  return { entries, end };
}

/**
 * Finds where each series starts in the body: a line that is exactly a name from the contents.
 * @param {string[]} lines
 * @param {Map<string, TocEntry>} entries
 * @param {number} from first line after the contents
 * @returns {{ entry: TocEntry, line: number }[]}
 */
function findStarts(lines, entries, from) {
  /** @type {{ entry: TocEntry, line: number }[]} */
  const starts = [];
  for (let i = from; i < lines.length; i += 1) {
    const entry = entries.get(leftColumn(lines[i] ?? ''));
    if (entry !== undefined) starts.push({ entry, line: i });
  }
  if (starts.length === 0) throw new Error('no series found after the contents');
  return starts;
}

/**
 * The left column of a layout line. The PDF's right column (week notes) can share a line with a series
 * name or car list, separated by a run of spaces.
 * @param {string} line
 * @returns {string}
 */
export function leftColumn(line) {
  if (line.length > MAX_LINE_CHARS) throw new Error(`line too long: ${line.length} chars`);
  return (line.replace(/\f/gu, '').split(/\s{2,}/u)[0] ?? '').trim();
}

/**
 * The race length of one week: minutes, laps, or a heat event's feature laps (F:30L).
 * @param {string[]} block the week line and the lines up to the next week
 * @returns {RaceLength}
 */
export function parseLength(block) {
  if (block.length === 0) throw new Error('empty week block');
  const text = block.join('\n');
  const feature = /\bF:(\d+)L\b/u.exec(text);
  if (feature !== null) return { mins: null, laps: Number(feature[1]) };
  const inline = /(\d+)\s+(mins|laps)\s*$/mu.exec(text);
  if (inline !== null) return toLength(String(inline[1]), String(inline[2]));
  // Endurance weeks: the number ends the week line and its unit wraps to a later line ("360" … "mins").
  const bare = /\s(\d+)\s*$/u.exec(block[0] ?? '');
  const unit = /\b(mins|laps)\s*$/mu.exec(block.slice(1).join('\n'));
  if (bare !== null && unit !== null) return toLength(String(bare[1]), String(unit[1]));
  return { mins: null, laps: null };
}

/**
 * @param {string} value
 * @param {string} unit
 * @returns {RaceLength}
 */
function toLength(value, unit) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`bad race length: ${value} ${unit}`);
  return unit === 'mins' ? { mins: n, laps: null } : { mins: null, laps: n };
}

/**
 * The track from the rest of a week line. Long names run into the conditions column with one space, so
 * cut at where the conditions start. Pages with tight rows lose the name entirely (the line holds the
 * sim date or the tail of the week above); those come back as "".
 * @param {string} rest the week line after "Week N (date)"
 * @returns {string}
 */
export function cleanTrack(rest) {
  if (rest.length > MAX_LINE_CHARS) throw new Error(`week line too long: ${rest.length}`);
  const column = (rest.split(/\s{2,}/u)[0] ?? '').trim();
  const name = column.split(/\s(?=\d+\S*F\/|Rain possible|All dry|Dry\b|Wet\b|Standing start|Rolling start|Constant weather)/u)[0] ?? '';
  if (name.length < MIN_TRACK_CHARS || NOT_A_TRACK.test(name)) return '';
  return name.trim();
}

/**
 * Every week line in a series block, with its track and race length.
 * @param {string[]} block
 * @returns {Week[]}
 */
function parseWeeks(block) {
  /** @type {Week[]} */
  const weeks = [];
  const at = block.map((line, i) => (WEEK_LINE.test(line) ? i : -1)).filter((i) => i >= 0);
  at.forEach((lineIndex, k) => {
    const match = WEEK_LINE.exec(block[lineIndex] ?? '');
    if (match === null) throw new Error(`week line moved: ${lineIndex}`);
    const rest = match[3] ?? '';
    weeks.push({
      week: Number(match[1]),
      start: match[2] ?? '',
      track: cleanTrack(rest),
      length: parseLength(block.slice(lineIndex, at[k + 1] ?? block.length)),
    });
  });
  return fillLengths(weeks);
}

/**
 * The PDF merges a run of equal race lengths into one table cell, so weeks after the first in a run come
 * out blank. Each blank week takes the previous week's length (the next week's, for leading blanks).
 * @param {Week[]} weeks
 * @returns {Week[]}
 */
export function fillLengths(weeks) {
  if (!Array.isArray(weeks)) throw new Error('weeks must be an array');
  const known = (/** @type {Week | undefined} */ w) => w !== undefined && (w.length.mins !== null || w.length.laps !== null);
  const firstKnown = weeks.find(known);
  if (firstKnown === undefined) return weeks;
  let last = firstKnown.length;
  return weeks.map((w) => {
    if (known(w)) last = w.length;
    return known(w) ? w : { ...w, length: last };
  });
}

/**
 * One series: the lines from its name to the next series' name.
 * @param {TocEntry} entry
 * @param {string[]} block
 * @returns {Series}
 */
function parseSeries(entry, block) {
  const left = block.map(leftColumn);
  const licenseAt = left.findIndex((line) => LICENSE_LINE.test(line));
  if (licenseAt < 0) throw new Error(`no license line for ${entry.name}`);
  const minAt = left.findIndex((line) => line.startsWith('Min entries'));
  const cadenceEnd = minAt > licenseAt ? minAt : licenseAt + 2;
  const cadenceText = left.slice(licenseAt + 1, cadenceEnd).filter(Boolean).join(' ');
  const cars = left.slice(1, licenseAt).filter(Boolean).join(' ')
    .split(/,\s*/u).map((c) => c.trim()).filter(Boolean);
  const weeks = parseWeeks(block);
  if (weeks.length === 0) throw new Error(`no weeks for ${entry.name}`);
  return {
    name: entry.name, category: entry.category, license: entry.license, cars,
    team: /Team racing/u.test(left[licenseAt] ?? ''),
    cadenceText, cadence: parseCadence(cadenceText), weeks,
  };
}

/**
 * The whole schedule.
 * @param {string} text output of `pdftotext -layout`
 * @returns {Series[]}
 */
export function parseSchedule(text) {
  if (text.length === 0) throw new Error('empty schedule text');
  const lines = text.split(/\r?\n/u);
  const { entries, end } = parseToc(lines);
  const starts = findStarts(lines, entries, end + 1);
  return starts.map((start, k) => {
    // Through the next name line: its right column can hold this series' last race length.
    const stop = (starts[k + 1]?.line ?? lines.length - 1) + 1;
    return parseSeries(start.entry, lines.slice(start.line, stop));
  });
}
