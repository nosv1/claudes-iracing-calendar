// The page: loads data/season.json, draws the filters and the list of main events.
import { practicePartners } from './sessions.js';
import { CATEGORIES, flipParity, loadParities, loadSettings, saveSettings } from './settings.js';
import { cadenceLabel, isFixed, lengthLabel, pickSessions, shortName, windowFor } from './view.js';

/**
 * @typedef {import('./parse.js').Series} Series
 * @typedef {import('./sessions.js').Session} Session
 * @typedef {import('./settings.js').Settings} Settings
 * @typedef {import('./settings.js').Parities} Parities
 * @typedef {{ all: Series[], parsedAt: string, settings: Settings, parities: Parities }} State
 */

const FETCH_TIMEOUT_MS = 15000;
const MAX_DATA_BYTES = 8 * 1024 * 1024;
const MAX_CARS_SHOWN = 3;
const HOUR_MS = 3600000;
const CATEGORY_LABELS = new Map([
  ['SPORTS CAR', 'Sports car'], ['FORMULA CAR', 'Formula'], ['OVAL', 'Oval'],
  ['DIRT OVAL', 'Dirt oval'], ['DIRT ROAD', 'Dirt road'], ['UNRANKED', 'Unranked'],
]);

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className !== '') node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const node = document.getElementById(id);
  if (node === null) throw new Error(`page is missing #${id}`);
  return node;
}

/** @returns {Promise<{ series: Series[], parsedAt: string }>} */
async function loadSeason() {
  const response = await fetch('data/season.json', { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`season data: HTTP ${response.status}`);
  const text = await response.text();
  if (text.length > MAX_DATA_BYTES) throw new Error('season data too large');
  const data = /** @type {{ series?: unknown, parsedAt?: unknown }} */ (JSON.parse(text));
  if (!Array.isArray(data.series) || data.series.length === 0) throw new Error('season data has no series');
  return { series: /** @type {Series[]} */ (data.series), parsedAt: String(data.parsedAt ?? '') };
}

/**
 * @param {Date} date
 * @param {boolean} withDay
 * @returns {string}
 */
function timeLabel(date, withDay) {
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return withDay ? `${date.toLocaleDateString([], { weekday: 'short' })} ${time}` : time;
}

/**
 * The start time cell. A 2-hourly series whose hour the PDF didn't give gets a button to flip it.
 * @param {Session} session
 * @param {{ state: State, withDay: boolean, redraw: () => void }} ctx
 * @returns {HTMLElement}
 */
function timeCell(session, ctx) {
  const cell = el('div', 'time', timeLabel(session.start, ctx.withDay));
  if (!session.guess) return cell;
  const other = new Date(session.start.getTime() + HOUR_MS);
  const flip = el('button', 'guess', `or ${timeLabel(other, false)}?`);
  flip.title = 'The schedule says "every 2 hours" without the hour. Seen it start at the other time? Tap to switch.';
  flip.addEventListener('click', () => {
    ctx.state.parities = flipParity(ctx.state.parities, session.series.name);
    ctx.redraw();
  });
  cell.append(flip);
  return cell;
}

/**
 * @param {Session} session
 * @param {State} state
 * @returns {HTMLElement}
 */
function detailCell(session, state) {
  const { series, week } = session;
  const cell = el('div', 'detail');
  const title = el('div', 'title');
  title.append(el('span', `lic lic-${series.license}`, series.license), el('strong', '', shortName(series.name)));
  if (isFixed(series.name)) title.append(el('span', 'chip', 'Fixed'));
  if (series.team) title.append(el('span', 'chip', 'Team'));
  const cars = series.cars.length > MAX_CARS_SHOWN
    ? `${series.cars.slice(0, MAX_CARS_SHOWN).join(', ')} +${series.cars.length - MAX_CARS_SHOWN}` : series.cars.join(', ');
  cell.append(title, el('div', 'track', week.track === '' ? 'Track not readable in the PDF' : week.track),
    el('div', 'cars', cars), el('div', 'cadence', cadenceLabel(series)));
  const partners = practicePartners(series, week, { all: state.all, at: session.start });
  if (partners.length > 0) {
    const text = partners.map((p) => `${shortName(p.name)} (${cadenceLabel(p)})`).join(' · ');
    cell.append(el('div', 'practice', `Same combo this week: ${text}`));
  }
  return cell;
}

/**
 * @param {State} state
 * @param {() => void} redraw
 */
function drawList(state, redraw) {
  const list = byId('list');
  list.replaceChildren();
  const now = new Date();
  const sessions = pickSessions(state.all, { settings: state.settings, parities: state.parities, now });
  const range = windowFor(state.settings, now);
  byId('range').textContent = `${timeLabel(range.from, true)} – ${timeLabel(range.to, true)} · ${sessions.length} races`;
  if (sessions.length === 0) list.append(el('p', 'empty', 'Nothing fits. Lower the minimum length or widen the window.'));
  const withDay = state.settings.view === 'weekend';
  for (const session of sessions) {
    const row = el('article', 'row');
    row.append(timeCell(session, { state, withDay, redraw }), detailCell(session, state),
      el('div', 'length', lengthLabel(session.week.length)));
    list.append(row);
  }
}

/**
 * @param {string} id
 * @returns {HTMLInputElement}
 */
function input(id) {
  const node = byId(id);
  if (!(node instanceof HTMLInputElement)) throw new Error(`#${id} is not an input`);
  return node;
}

/**
 * Reads the filter controls into settings, saves them, redraws.
 * @param {State} state
 * @param {() => void} redraw
 */
function readControls(state, redraw) {
  const fromHour = Number(input('from-hour').value);
  const toHour = Number(input('to-hour').value);
  if (!(fromHour >= 0 && toHour <= 24 && fromHour < toHour)) {
    byId('range').textContent = 'The evening window must end after it starts.';
    return;
  }
  const categories = CATEGORIES.filter((c) => input(`cat-${c.replace(' ', '-')}`).checked);
  state.settings = { ...state.settings, minMins: Math.max(0, Number(input('min-mins').value) || 0),
    fromHour, toHour, categories, laps: input('laps').checked };
  saveSettings(state.settings);
  redraw();
}

/**
 * @param {State} state
 * @param {() => void} redraw
 */
function drawControls(state, redraw) {
  const s = state.settings;
  input('min-mins').value = String(s.minMins);
  input('from-hour').value = String(s.fromHour);
  input('to-hour').value = String(s.toHour);
  input('laps').checked = s.laps;
  const cats = byId('categories');
  cats.replaceChildren();
  for (const c of CATEGORIES) {
    const label = el('label', 'cat');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.id = `cat-${c.replace(' ', '-')}`;
    box.checked = s.categories.includes(c);
    label.append(box, ` ${CATEGORY_LABELS.get(c) ?? c}`);
    cats.append(label);
  }
  for (const id of ['min-mins', 'from-hour', 'to-hour', 'laps']) input(id).addEventListener('change', () => { readControls(state, redraw); });
  cats.addEventListener('change', () => { readControls(state, redraw); });
}

/**
 * @param {State} state
 * @param {() => void} redraw
 */
function drawTabs(state, redraw) {
  for (const view of /** @type {const} */ (['tonight', 'tomorrow', 'weekend'])) {
    const tab = byId(`tab-${view}`);
    tab.classList.toggle('on', state.settings.view === view);
    tab.onclick = () => {
      state.settings = { ...state.settings, view };
      saveSettings(state.settings);
      redraw();
    };
  }
  byId('window-hours').hidden = state.settings.view === 'weekend';
}

async function main() {
  const { series, parsedAt } = await loadSeason();
  /** @type {State} */
  const state = { all: series, parsedAt, settings: loadSettings(), parities: loadParities() };
  const redraw = () => {
    drawTabs(state, redraw);
    drawList(state, redraw);
  };
  drawControls(state, redraw);
  byId('source').textContent = `From iRacing's season schedule PDF, read ${parsedAt.slice(0, 10)}.`;
  redraw();
}

main().catch((/** @type {unknown} */ error) => {
  console.error(error);
  byId('list').replaceChildren(el('p', 'empty', `Couldn't load the schedule: ${String(error)}`));
});
