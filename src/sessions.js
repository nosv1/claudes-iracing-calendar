// Race start times from parsed series: which sessions fall in a time window, and which other series run
// the same combo this week. Pure: no I/O, no clock (callers pass times in).

/**
 * @typedef {import('./parse.js').Series} Series
 * @typedef {import('./parse.js').Week} Week
 * @typedef {import('./cadence.js').RepeatCadence} RepeatCadence
 * @typedef {import('./cadence.js').SetCadence} SetCadence
 * @typedef {{ series: Series, week: Week, start: Date, guess: boolean }} Session
 *   guess: a 2-hour cadence whose odd/even hour the schedule didn't give; start assumes `parity`.
 * @typedef {{ from: Date, to: Date, parity: (series: Series) => 'even' | 'odd' }} Window
 */

const MINUTE_MS = 60000;
const DAY_MS = 86400000;
const WEEK_MS = 7 * DAY_MS;
const MAX_WINDOW_MS = 16 * DAY_MS;
const MAX_SESSIONS_PER_WEEK = 7 * 24 * 4;

/**
 * The time span a week's races fall in: its start date (00:00 GMT) to the next week's start, at most 7 days.
 * @param {Series} series
 * @param {number} index
 * @returns {{ from: number, to: number }}
 */
export function weekSpan(series, index) {
  const week = series.weeks[index];
  if (week === undefined) throw new Error(`no week ${index} in ${series.name}`);
  const from = Date.parse(`${week.start}T00:00:00Z`);
  if (Number.isNaN(from)) throw new Error(`bad week start ${week.start} in ${series.name}`);
  const next = series.weeks[index + 1];
  const nextFrom = next === undefined ? Infinity : Date.parse(`${next.start}T00:00:00Z`);
  return { from, to: Math.min(nextFrom, from + WEEK_MS) };
}

/**
 * The week a series is on at a moment, or null between seasons.
 * @param {Series} series
 * @param {Date} at
 * @returns {Week | null}
 */
export function weekAt(series, at) {
  const t = at.getTime();
  if (Number.isNaN(t)) throw new Error('invalid date');
  const index = series.weeks.findIndex((_, i) => {
    const span = weekSpan(series, i);
    return span.from <= t && t < span.to;
  });
  return series.weeks[index] ?? null;
}

/**
 * Starts of a repeating cadence inside [from, to).
 * @param {RepeatCadence} cadence
 * @param {{ from: number, to: number, oddHour: boolean }} range
 * @returns {number[]}
 */
function repeatStarts(cadence, range) {
  if (cadence.everyMin <= 0) throw new Error(`bad interval ${cadence.everyMin}`);
  const step = cadence.everyMin * MINUTE_MS;
  const shift = (cadence.offsetMin + (cadence.everyMin === 120 && range.oddHour ? 60 : 0)) * MINUTE_MS;
  const dayStart = Math.floor(range.from / DAY_MS) * DAY_MS;
  const first = dayStart + shift + Math.ceil((range.from - dayStart - shift) / step) * step;
  /** @type {number[]} */
  const starts = [];
  for (let t = first, n = 0; t < range.to && n < MAX_SESSIONS_PER_WEEK; t += step, n += 1) starts.push(t);
  return starts;
}

/**
 * Starts of a set-times cadence inside [from, to).
 * @param {SetCadence} cadence
 * @param {{ from: number, to: number }} range
 * @returns {number[]}
 */
function setStarts(cadence, range) {
  if (range.to - range.from > MAX_WINDOW_MS) throw new Error('range too long');
  /** @type {number[]} */
  const starts = [];
  for (let day = Math.floor(range.from / DAY_MS) * DAY_MS; day < range.to; day += DAY_MS) {
    const date = new Date(day);
    const mmdd = `${String(date.getUTCMonth() + 1).padStart(2, '0')}/${String(date.getUTCDate()).padStart(2, '0')}`;
    for (const slot of cadence.slots) {
      const onDay = slot.day === date.getUTCDay() || slot.date === mmdd;
      const t = day + (slot.hour * 60 + slot.minute) * MINUTE_MS;
      if (onDay && t >= range.from && t < range.to) starts.push(t);
    }
  }
  return starts;
}

/**
 * Every session of one series that starts inside the window.
 * @param {Series} series
 * @param {Window} window
 * @returns {Session[]}
 */
export function sessionsIn(series, window) {
  const from = window.from.getTime();
  const to = window.to.getTime();
  if (!(to > from) || to - from > MAX_WINDOW_MS) throw new Error('window must be 0–16 days long');
  const { cadence } = series;
  if (cadence.kind === 'unknown') return [];
  const guess = cadence.kind === 'repeat' && cadence.everyMin === 120 && cadence.parity === null;
  const oddHour = cadence.kind === 'repeat' && (cadence.parity ?? window.parity(series)) === 'odd';
  return series.weeks.flatMap((week, i) => {
    const span = weekSpan(series, i);
    const range = { from: Math.max(from, span.from), to: Math.min(to, span.to), oddHour };
    if (range.from >= range.to) return [];
    const starts = cadence.kind === 'repeat' ? repeatStarts(cadence, range) : setStarts(cadence, range);
    return starts.map((t) => ({ series, week, start: new Date(t), guess }));
  });
}

/**
 * Other series running the same track this week with at least one car in common: practice for the race.
 * @param {Series} target
 * @param {Week} week the target's race week
 * @param {{ all: Series[], at: Date }} context
 * @returns {Series[]}
 */
export function practicePartners(target, week, context) {
  if (week.track === '') return [];
  const cars = new Set(target.cars);
  if (cars.size === 0) throw new Error(`no cars for ${target.name}`);
  return context.all.filter((other) => {
    if (other === target) return false;
    const otherWeek = weekAt(other, context.at);
    return otherWeek !== null && otherWeek.track === week.track && other.cars.some((c) => cars.has(c));
  });
}
