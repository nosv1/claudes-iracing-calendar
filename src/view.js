// What to show: the time window for a view, the sessions that pass the filters, and short labels.
// Pure: callers pass the clock and settings.
import { sessionsIn } from './sessions.js';

/**
 * @typedef {import('./parse.js').Series} Series
 * @typedef {import('./sessions.js').Session} Session
 * @typedef {import('./settings.js').Settings} Settings
 * @typedef {import('./settings.js').Parities} Parities
 */

const JUST_STARTED_MS = 10 * 60000; // a race that started this recently still shows (late join window)
const FRIDAY = 5;
const WEEKEND_START_HOUR = 12;

/**
 * Tonight: today's fromHour–toHour in local time (tomorrow's once tonight's is over).
 * Tomorrow: tomorrow's fromHour–toHour.
 * Weekend: Friday noon to Monday 00:00, the coming one, or the rest of this one.
 * @param {Settings} settings
 * @param {Date} now
 * @returns {{ from: Date, to: Date }}
 */
export function windowFor(settings, now) {
  if (Number.isNaN(now.getTime())) throw new Error('invalid clock');
  if (settings.fromHour >= settings.toHour) throw new Error('window must end after it starts');
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  if (settings.view === 'tonight') {
    // Hour 24 is the next midnight; local-time constructors keep this right across DST changes.
    const over = new Date(y, m, d, settings.toHour) <= now ? 1 : 0;
    const from = new Date(y, m, d + over, settings.fromHour);
    const to = new Date(y, m, d + over, settings.toHour);
    return { from: new Date(Math.max(from.getTime(), now.getTime() - JUST_STARTED_MS)), to };
  }
  if (settings.view === 'tomorrow') {
    return { from: new Date(y, m, d + 1, settings.fromHour), to: new Date(y, m, d + 1, settings.toHour) };
  }
  const weekday = now.getDay();
  const daysToFriday = weekday === 0 ? -2 : FRIDAY - weekday; // Sunday counts as this weekend
  const friday = new Date(y, m, d + daysToFriday, WEEKEND_START_HOUR);
  const monday = new Date(friday.getFullYear(), friday.getMonth(), friday.getDate() + 3);
  return { from: new Date(Math.max(friday.getTime(), now.getTime() - JUST_STARTED_MS)), to: monday };
}

/**
 * Whether a session's race is long enough (laps-only races pass only when laps are allowed).
 * @param {Session} session
 * @param {Settings} settings
 * @returns {boolean}
 */
function longEnough(session, settings) {
  const { mins, laps } = session.week.length;
  if (mins !== null) return mins > settings.minMins;
  return settings.laps && laps !== null;
}

/**
 * The sessions to show, sorted by start time.
 * @param {Series[]} all
 * @param {{ settings: Settings, parities: Parities, now: Date }} context
 * @returns {Session[]}
 */
export function pickSessions(all, context) {
  if (all.length === 0) throw new Error('no series loaded');
  const { settings, parities } = context;
  const range = windowFor(settings, context.now);
  const window = { ...range, parity: (/** @type {Series} */ s) => parities[s.name] ?? 'even' };
  return all
    .filter((s) => settings.categories.includes(s.category))
    .flatMap((s) => sessionsIn(s, window))
    .filter((session) => longEnough(session, settings))
    .sort((a, b) => a.start.getTime() - b.start.getTime() || a.series.name.localeCompare(b.series.name));
}

/**
 * A series name without the season boilerplate: "GT Sprint Series by Simucube - 2026 Season 4" -> "GT Sprint
 * Series by Simucube". Fixed-setup series keep a "Fixed" chip instead (see isFixed).
 * @param {string} name
 * @returns {string}
 */
export function shortName(name) {
  if (name === '') throw new Error('empty series name');
  const short = name
    .replace(/\s*-?\s*\b20\d\d\b\s*(-\s*)?(Season)?\s*\d?/giu, ' ')
    .replace(/\bFixed\b/giu, ' ')
    .replace(/(\s*-\s*)+$/u, '')
    .replace(/^\s*-\s*/u, '')
    .replace(/\s{2,}/gu, ' ')
    .replace(/\s+-\s+-\s+/gu, ' - ')
    .trim();
  return short === '' ? name : short;
}

/**
 * @param {string} name
 * @returns {boolean}
 */
export function isFixed(name) {
  return /\bfixed\b/iu.test(name);
}

/**
 * How often a series races, in a few words.
 * @param {Series} series
 * @returns {string}
 */
export function cadenceLabel(series) {
  const c = series.cadence;
  if (c.kind === 'unknown') return series.cadenceText;
  if (c.kind === 'set') return c.everyOther ? 'set times, every other weekend' : 'set times';
  if (c.everyMin === 60) return `hourly at :${String(c.offsetMin).padStart(2, '0')}`;
  if (c.everyMin === 120) return `every 2 h at :${String(c.offsetMin).padStart(2, '0')}`;
  return `every ${c.everyMin} min`;
}

/**
 * Race length as shown: "40 min", "6 h", "65 laps".
 * @param {import('./parse.js').RaceLength} length
 * @returns {string}
 */
export function lengthLabel(length) {
  if (length.mins !== null) {
    if (length.mins >= 120 && length.mins % 60 === 0) return `${length.mins / 60} h`;
    return length.mins >= 90 ? `${Math.floor(length.mins / 60)} h ${length.mins % 60}` : `${length.mins} min`;
  }
  return length.laps === null ? '?' : `${length.laps} laps`;
}
