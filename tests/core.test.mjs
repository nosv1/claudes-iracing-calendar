// Parser, cadence and session math. Real lines from the 2026 Season 4 schedule PDF.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCadence } from '../src/cadence.js';
import { cleanTrack, fillLengths, parseLength, parseSchedule } from '../src/parse.js';
import { practicePartners, sessionsIn, weekAt } from '../src/sessions.js';
import { shortName, windowFor } from '../src/view.js';
import { DEFAULTS } from '../src/settings.js';

test('repeating cadences', () => {
  assert.deepEqual(parseCadence('Races every 2 hours at :45 past'), { kind: 'repeat', everyMin: 120, offsetMin: 45, parity: null });
  assert.deepEqual(parseCadence('Races hourly at :15'), { kind: 'repeat', everyMin: 60, offsetMin: 15, parity: null });
  assert.deepEqual(parseCadence('Races every odd 2 hours on the hour'), { kind: 'repeat', everyMin: 120, offsetMin: 0, parity: 'odd' });
  assert.deepEqual(parseCadence('Races 45 past every 2 hours'), { kind: 'repeat', everyMin: 120, offsetMin: 45, parity: null });
  assert.deepEqual(parseCadence('Races at :15 and :45'), { kind: 'repeat', everyMin: 30, offsetMin: 15, parity: null });
  assert.deepEqual(parseCadence('Races every hour at half past'), { kind: 'repeat', everyMin: 60, offsetMin: 30, parity: null });
  assert.deepEqual(parseCadence('Open Qualifier every hour at :15 after - Race every hour at :45 after'),
    { kind: 'repeat', everyMin: 60, offsetMin: 45, parity: null });
  assert.deepEqual(parseCadence('4 Timeslots Per Week'), { kind: 'unknown' });
});

test('set-time cadences', () => {
  const tour = parseCadence('Races every other Saturday at 7, 18 GMT and Sunday at 14 GMT');
  assert.deepEqual(tour, { kind: 'set', everyOther: true, slots: [
    { day: 6, date: null, hour: 7, minute: 0 }, { day: 6, date: null, hour: 18, minute: 0 },
    { day: 0, date: null, hour: 14, minute: 0 }] });
  const et = parseCadence('Races on Thursday at 8pm ET');
  assert.deepEqual(et, { kind: 'set', everyOther: false, slots: [{ day: 5, date: null, hour: 1, minute: 0 }] });
  const runoffs = parseCadence('Races on 11/21 at 20 GMT and 11/22 at 7 GMT');
  assert.equal(runoffs.kind === 'set' && runoffs.slots[1]?.date, '11/22');
  const nurb = parseCadence('Races on Saturday at 7 & 17:00 GMT & Sunday at 0 & 13 GMT');
  assert.equal(nurb.kind === 'set' && nurb.slots.length, 4);
});

test('race lengths', () => {
  assert.deepEqual(parseLength(['Week 1 (2026-09-15) Silverstone   Rain possible, Rolling start, Local  40 mins']), { mins: 40, laps: null });
  assert.deepEqual(parseLength(['Week 1 (2026-09-26) Indianapolis   72F, Grid by       360', '   class   mins']), { mins: 360, laps: null });
  assert.deepEqual(parseLength(['Week 12 (2026-12-01) Volusia   Rolling start, H:8L', '  C:10L', '  F:30L']), { mins: null, laps: 30 });
  const blank = { mins: null, laps: null };
  const filled = fillLengths([
    { week: 1, start: '2026-09-15', track: 'A', length: blank },
    { week: 2, start: '2026-09-22', track: 'B', length: { mins: 12, laps: null } },
    { week: 3, start: '2026-09-29', track: 'C', length: blank },
  ]);
  assert.deepEqual(filled.map((w) => w.length.mins), [12, 12, 12]);
});

test('track names', () => {
  assert.equal(cleanTrack('Circuit de Spa-Francorchamps - Grand Prix Pits Rain possible, Rolling start, Local'),
    'Circuit de Spa-Francorchamps - Grand Prix Pits');
  assert.equal(cleanTrack('(2027-03-01 12:00 1x)                          Strict.'), '');
  assert.equal(cleanTrack('Prix                                           enforced cautions'), '');
  assert.equal(shortName('GT Sprint Series by Simucube - 2026 Season 4'), 'GT Sprint Series by Simucube');
  assert.equal(shortName('Super Late Model Tour - 2026 Season Fixed'), 'Super Late Model Tour');
});

const PDF_TEXT = [
  'Current iRacing Race Schedule',
  'SPORTS CAR . . . . . . . . 52',
  '    B Class Series (SPORTS CAR) . . . . . . . . 98',
  '        GT Sprint Series by Simucube - 2026 Season 4 . . . . . . . . 101',
  '        GT3 Challenge Fixed by Fanatec - 2026 Season 4 . . . . . . . . 104',
  '',
  'GT Sprint Series by Simucube - 2026 Season 4',
  '',
  'Ferrari 296 GT3, BMW M4 GT3',
  'EVO',
  'Class C 4.0 --> Pro/WC 4.0',
  'Races every 2 hours on the hour',
  '',
  'Min entries for official: 6 | Split at: 30 | Drops: 4',
  'Week 1 (2026-12-01) Road Atlanta - Full Course               Rain possible, Rolling start, Local  40 mins',
  'GT3 Challenge Fixed by Fanatec - 2026 Season 4',
  'BMW M4 GT3 EVO, Porsche 911 GT3 R (992)',
  'Class C 4.0 --> Pro/WC 4.0',
  'Races hourly at :15',
  'Min entries for official: 6',
  'Week 1 (2026-12-01) Road Atlanta - Full Course               Rain possible, Rolling start  30 mins',
].join('\n');

test('a schedule end to end: sessions and practice partners', () => {
  const all = parseSchedule(PDF_TEXT);
  assert.deepEqual(all.map((s) => s.name), ['GT Sprint Series by Simucube - 2026 Season 4', 'GT3 Challenge Fixed by Fanatec - 2026 Season 4']);
  const [sprint, fixed] = all;
  if (sprint === undefined || fixed === undefined) throw new Error('two series expected');
  assert.deepEqual(sprint.cars, ['Ferrari 296 GT3', 'BMW M4 GT3 EVO']);
  assert.equal(sprint.license, 'B');
  const window = { from: new Date('2026-12-02T01:00:00Z'), to: new Date('2026-12-02T05:00:00Z'), parity: () => /** @type {const} */ ('even') };
  assert.deepEqual(sessionsIn(sprint, window).map((s) => s.start.toISOString()), ['2026-12-02T02:00:00.000Z', '2026-12-02T04:00:00.000Z']);
  assert.equal(sessionsIn(fixed, window).length, 4);
  const week = weekAt(sprint, window.from);
  if (week === null) throw new Error('week expected');
  assert.deepEqual(practicePartners(sprint, week, { all, at: window.from }), [fixed]);
});

test('windows', () => {
  const tuesdayEvening = new Date(2026, 11, 1, 20, 0);
  const tonight = windowFor({ ...DEFAULTS, view: 'tonight' }, tuesdayEvening);
  assert.equal(tonight.to.getTime(), new Date(2026, 11, 2, 0, 0).getTime());
  const tomorrow = windowFor({ ...DEFAULTS, view: 'tomorrow' }, tuesdayEvening);
  assert.equal(tomorrow.from.getTime(), new Date(2026, 11, 2, 18, 0).getTime());
  assert.equal(tomorrow.to.getTime(), new Date(2026, 11, 3, 0, 0).getTime());
  const weekend = windowFor({ ...DEFAULTS, view: 'weekend' }, tuesdayEvening);
  assert.equal(weekend.from.getTime(), new Date(2026, 11, 4, 12, 0).getTime());
  assert.equal(weekend.to.getTime(), new Date(2026, 11, 7, 0, 0).getTime());
});
