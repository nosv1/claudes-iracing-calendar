// Turns a series' free-text race times ("Races every 2 hours at :45 past", "Races every other Saturday at
// 7, 18 GMT and Sunday at 14 GMT") into a structured cadence. Pure: no I/O.

/**
 * @typedef {{ day: number | null, date: string | null, hour: number, minute: number }} Slot
 *   day: 0 = Sunday … 6 = Saturday (GMT); date: "MM/DD" for one-off events. Exactly one is set.
 * @typedef {{ kind: 'repeat', everyMin: number, offsetMin: number, parity: 'even' | 'odd' | null }} RepeatCadence
 *   Sessions at every GMT minute-of-day m with (m - offsetMin) % everyMin === 0. For 2-hour cadences,
 *   parity says whether the hour is even or odd; null means the schedule didn't say.
 * @typedef {{ kind: 'set', everyOther: boolean, slots: Slot[] }} SetCadence
 * @typedef {{ kind: 'unknown' }} UnknownCadence
 * @typedef {RepeatCadence | SetCadence | UnknownCadence} Cadence
 */

const MAX_TEXT = 500;
const DAYS = new Map([
  ['sun', 0], ['mon', 1], ['tue', 2], ['wed', 3], ['thu', 4], ['fri', 5], ['sat', 6],
]);
const TOKEN = /(\d{1,2}\/\d{1,2})|\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b|\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/giu;
const ET_TO_GMT_HOURS = 5;

/**
 * @param {string} text the race-times line(s) from the schedule
 * @returns {Cadence}
 */
export function parseCadence(text) {
  if (text.length > MAX_TEXT) throw new Error(`cadence text too long: ${text.length}`);
  const lower = text.toLowerCase();
  if (/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b|\d{1,2}\/\d{1,2}/u.test(lower)) return parseSet(lower);
  return parseRepeat(lower);
}

/**
 * The race part of a repeating cadence: drops "Open Qualifier …" before it and "| Qualifying …" after it.
 * @param {string} lower
 * @returns {string}
 */
function racePart(lower) {
  const raceAt = lower.search(/\brace every\b/u);
  const fromRace = raceAt > 0 ? lower.slice(raceAt) : lower;
  return (fromRace.split('|')[0] ?? '').trim();
}

/**
 * @param {string} text lower-case race part
 * @returns {number | null} minutes between races
 */
function interval(text) {
  const minutes = /every (\d+|thirty) minutes/u.exec(text);
  if (minutes !== null) return minutes[1] === 'thirty' ? 30 : Number(minutes[1]);
  if (/every (odd |even )?(2|two) hours|every other hour/u.test(text)) return 120;
  if (/every hour|hourly|every 1 hour/u.test(text)) return 60;
  const colons = [...text.matchAll(/:(\d{2})/gu)].map((m) => Number(m[1]));
  if (colons.length === 2 && Math.abs((colons[1] ?? 0) - (colons[0] ?? 0)) === 30) return 30; // "at :15 and :45"
  return null;
}

/**
 * @param {string} text lower-case race part
 * @returns {number | null} minutes past the hour of the first race
 */
function offset(text) {
  const colon = /:(\d{2})/u.exec(text);
  if (colon !== null) return Number(colon[1]);
  const past = /(\d{1,2}) past/u.exec(text);
  if (past !== null) return Number(past[1]);
  if (/half past/u.test(text)) return 30;
  // "Races every 30 minutes" with no minute given: on the hour and half hour.
  if (/on the hour|top of the hour|on the 00|^races every \d+ minutes$/u.test(text)) return 0;
  return null;
}

/**
 * @param {string} lower
 * @returns {Cadence}
 */
function parseRepeat(lower) {
  const text = racePart(lower);
  const everyMin = interval(text);
  const minute = offset(text);
  if (everyMin === null || minute === null) return { kind: 'unknown' };
  if (minute >= 60) throw new Error(`minute past the hour out of range: ${text}`);
  /** @type {'even' | 'odd' | null} */
  let parity = null;
  if (/\bodd\b/u.test(text)) parity = 'odd';
  else if (/\beven\b/u.test(text)) parity = 'even';
  return { kind: 'repeat', everyMin, offsetMin: minute, parity };
}

/**
 * One time token, converted to GMT. Times given in ET ("8pm ET") shift by 5 hours (EST).
 * @param {{ hour: number, minute: number, meridiem: string, et: boolean }} t
 * @returns {{ hour: number, minute: number, dayShift: number }}
 */
function toGmt(t) {
  if (t.hour > 23 || t.minute > 59) throw new Error(`time out of range: ${t.hour}:${t.minute}`);
  let hour = t.meridiem === 'pm' && t.hour < 12 ? t.hour + 12 : t.hour;
  if (t.et) hour += ET_TO_GMT_HOURS;
  return { hour: hour % 24, minute: t.minute, dayShift: hour >= 24 ? 1 : 0 };
}

/**
 * One race time on the current day or date.
 * @param {{ day: number | null, date: string | null }} current
 * @param {RegExpMatchArray} m a time token: hour, minute, am/pm
 * @param {boolean} et the text gives times in US Eastern
 * @returns {Slot}
 */
function slotAt(current, m, et) {
  if (current.day === null && current.date === null) throw new Error('time before any day');
  const t = toGmt({ hour: Number(m[3]), minute: Number(m[4] ?? '0'), meridiem: m[5] ?? '', et });
  const day = current.day === null ? null : (current.day + t.dayShift) % 7;
  return { day, date: current.date, hour: t.hour, minute: t.minute };
}

/**
 * Days and dates, each followed by the hours it races at.
 * @param {string} lower
 * @returns {Cadence}
 */
function parseSet(lower) {
  const et = /\bet\b/u.test(lower);
  /** @type {Slot[]} */
  const slots = [];
  /** @type {{ day: number | null, date: string | null }} */
  let current = { day: null, date: null };
  for (const m of lower.matchAll(TOKEN)) {
    if (m[1] !== undefined) current = { day: null, date: m[1].split('/').map((p) => p.padStart(2, '0')).join('/') };
    else if (m[2] !== undefined) current = { day: DAYS.get(m[2]) ?? null, date: null };
    else if (current.day !== null || current.date !== null) slots.push(slotAt(current, m, et));
  }
  if (slots.length === 0) return { kind: 'unknown' };
  return { kind: 'set', everyOther: /every other (sat|sun|fri|week)/u.test(lower), slots };
}
