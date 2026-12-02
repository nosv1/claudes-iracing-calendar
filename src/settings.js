// What the page remembers between visits (localStorage): the filters, and the hour each 2-hourly series
// runs on (even or odd), which the schedule PDF doesn't say and the driver taps to set once.

/**
 * @typedef {'tonight' | 'tomorrow' | 'weekend'} View
 * @typedef {{ view: View, minMins: number, fromHour: number, toHour: number, categories: string[], laps: boolean }} Settings
 * @typedef {Record<string, 'even' | 'odd'>} Parities series name -> the hour it races on
 */

export const CATEGORIES = ['SPORTS CAR', 'FORMULA CAR', 'OVAL', 'DIRT OVAL', 'DIRT ROAD', 'UNRANKED'];
const SETTINGS_KEY = 'iracing-calendar-settings-v1';
const PARITY_KEY = 'iracing-calendar-parity-v1';
const MAX_PARITIES = 400; // more than the series in a season

/** @type {Settings} */
export const DEFAULTS = {
  view: 'tonight', minMins: 20, fromHour: 18, toHour: 24, categories: ['SPORTS CAR', 'FORMULA CAR'], laps: false,
};

/**
 * @param {unknown} value
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 * @returns {number}
 */
function clampInt(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isInteger(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * Stored JSON, or null when missing or unreadable.
 * @param {string} key
 * @returns {unknown}
 */
function readJson(key) {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  try {
    return /** @type {unknown} */ (JSON.parse(raw));
  } catch (error) {
    console.warn(`ignoring unreadable ${key}`, error);
    return null;
  }
}

/** @returns {Settings} */
export function loadSettings() {
  const stored = readJson(SETTINGS_KEY);
  if (stored === null || typeof stored !== 'object') return { ...DEFAULTS };
  const s = /** @type {Record<string, unknown>} */ (stored);
  const categories = Array.isArray(s['categories'])
    ? s['categories'].filter((c) => typeof c === 'string' && CATEGORIES.includes(c)).map(String)
    : DEFAULTS.categories;
  return {
    view: s['view'] === 'weekend' || s['view'] === 'tomorrow' ? s['view'] : 'tonight',
    minMins: clampInt(s['minMins'], 0, 1440, DEFAULTS.minMins),
    fromHour: clampInt(s['fromHour'], 0, 23, DEFAULTS.fromHour),
    toHour: clampInt(s['toHour'], 1, 24, DEFAULTS.toHour),
    categories,
    laps: s['laps'] === true,
  };
}

/** @param {Settings} settings */
export function saveSettings(settings) {
  if (settings.fromHour >= settings.toHour) throw new Error('window must end after it starts');
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

/** @returns {Parities} */
export function loadParities() {
  const stored = readJson(PARITY_KEY);
  /** @type {Parities} */
  const parities = {};
  if (stored === null || typeof stored !== 'object') return parities;
  for (const [name, value] of Object.entries(stored).slice(0, MAX_PARITIES)) {
    if (value === 'even' || value === 'odd') parities[name] = value;
  }
  return parities;
}

/**
 * Flips one series between even and odd hours and stores it.
 * @param {Parities} parities
 * @param {string} name
 * @returns {Parities}
 */
export function flipParity(parities, name) {
  if (name === '') throw new Error('series name required');
  /** @type {Parities} */
  const next = { ...parities };
  next[name] = parities[name] === 'odd' ? 'even' : 'odd';
  if (Object.keys(next).length > MAX_PARITIES) throw new Error('too many stored parities');
  localStorage.setItem(PARITY_KEY, JSON.stringify(next));
  return next;
}
