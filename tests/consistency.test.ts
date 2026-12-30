import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importIcs } from '../src/lib/consistency/ics.ts';
import { due, mark, nag, groupStreak, level, finish, studied, lanes, addDays, challenge, streak, parseLine, occursOn, kept, weekStart, isDay, type State } from '../src/lib/consistency/core.ts';

const C = { x: 'Read 10 pages', from: '2027-01-01', since: '2027-01-01' };
const fill = (s: State, d: string) => { s[`done:${d}`] = 1; };
const run = (days: number[]) => {
  const s: State = { challenge: C };
  for (const n of days) fill(s, addDays('2027-01-01', n - 1));
  return s;
};

test('today open does not break the streak', () => {
  const r = streak(run([1, 2, 3]), '2027-01-04');
  assert.equal(r.current, 3);
  assert.equal(r.freezesLeft, 2);
});
test('two freezes a month, the third miss resets', () => {
  const r = streak(run([1, 2, 4, 6]), '2027-01-07');
  assert.deepEqual([r.current, r.freezesLeft], [4, 0]);
  const b = streak(run([1, 2, 4, 6, 8]), '2027-01-08');
  assert.deepEqual([b.current, b.best], [1, 4]);
});
test('freezes come back with the new month and are not wasted on a zero streak', () => {
  assert.equal(streak(run([1, 2, 4, 6]), '2027-02-01').freezesLeft, 2);
  assert.equal(streak({}, '2027-01-20').freezesLeft, 2);
});
test('nothing counts before the challenge starts, or without one', () => {
  const s: State = { 'done:2026-12-31': 1, 'done:2027-01-01': 1 };
  assert.equal(streak(s, '2027-01-02').current, 0);
  assert.equal(streak({ ...s, challenge: C }, '2027-01-02').current, 1);
  assert.equal(streak({ challenge: { ...C, from: '2027-12-30' }, 'done:2027-12-30': 1, 'done:2027-12-31': 1, 'done:2028-01-01': 1 }, '2028-01-01').current, 3); // attraversa l'anno
});
test('study does not replace the challenge', () => {
  assert.equal(kept({ challenge: C, 'study:2027-01-01': 60 }, '2027-01-01'), false);
});
test('classic: five things in turn, one more every round', () => {
  const s: State = { challenge: { ...C, p: 'classic' } };
  const on = (n: number) => challenge(s, addDays('2027-01-01', n));
  assert.deepEqual([0, 1, 2, 3, 4].map(on), ['1 push-up', '1 dip', '1 pull-up', '1 squat', '1 min of free activity']);
  assert.deepEqual([5, 6, 9].map(on), ['2 push-ups', '2 dips', '2 min of free activity']);
  assert.equal(on(-1), null);
  assert.equal(challenge({ challenge: C }, '2027-03-01'), 'Read 10 pages');
});
test('the fire: everyone or nobody, two shared saves a month, breaks do not count', () => {
  const D = (n: number) => addDays('2027-01-01', n - 1);
  const mate = (days: number[], away: [string, string?][] = [], from = 1) => ({ from: D(from), done: (d: string) => days.some((n) => D(n) === d), away });
  assert.deepEqual(groupStreak([mate([1, 2, 3]), mate([1, 2, 3])], D(3)), { current: 3, freezesLeft: 2 });
  assert.equal(groupStreak([mate([1, 2, 3]), mate([1, 2])], D(3)).current, 2); // oggi manca uno: non si perde nulla
  assert.deepEqual(groupStreak([mate([1, 2, 3, 4]), mate([1, 3, 4])], D(4)), { current: 3, freezesLeft: 1 });
  assert.equal(groupStreak([mate([1, 2, 3, 4, 5]), mate([1, 5])], D(5)).current, 1); // tre saltati: si riparte
  assert.equal(groupStreak([mate([1, 2, 3]), mate([1, 2, 3]), mate([1], [[D(2)]])], D(3)).current, 3); // in pausa
  assert.equal(groupStreak([mate([1, 2, 3])], D(3)).current, 0); // da soli non è un gruppo
  assert.equal(groupStreak([mate([1, 2, 3]), mate([3], [], 3)], D(3)).current, 1); // conta da quando si è in due
});
test('weekly entries respect start, end and skips', () => {
  const e = { d: '2027-01-04', k: 'event' as const, x: 'Lecture', w: true, until: '2027-03-29', skip: ['2027-01-18'], o: 1 };
  assert.equal(occursOn(e, '2027-01-11'), true);
  assert.equal(occursOn(e, '2027-01-12'), false);
  assert.equal(occursOn(e, '2027-01-18'), false);
  assert.equal(occursOn(e, '2026-12-28'), false);
  assert.equal(occursOn(e, '2027-03-29'), true); // attraversa il cambio dell'ora
  assert.equal(occursOn(e, '2027-04-05'), false);
});
test('parsing and dates', () => {
  assert.deepEqual(parseLine('9.15 Lecture'), { t: '09:15', x: 'Lecture' });
  assert.deepEqual(parseLine('30 pages of stats'), { x: '30 pages of stats' });
  assert.equal(weekStart('2027-01-03'), '2026-12-28');
  assert.equal(isDay('2027-02-30'), false);
});
test('a range sets the length', () => {
  assert.deepEqual(parseLine('9:15-11 Lecture'), { t: '09:15', n: 105, x: 'Lecture' });
  assert.deepEqual(parseLine('14:30 – 16:00 Lab'), { t: '14:30', n: 90, x: 'Lab' });
  assert.deepEqual(parseLine('18:00-17:00 Odd'), { t: '18:00', x: 'Odd' });
});
test('overlapping blocks sit side by side, separate ones use the full width', () => {
  assert.deepEqual(lanes([{ a: 0, b: 60 }, { a: 30, b: 90 }, { a: 60, b: 120 }, { a: 200, b: 260 }]),
    [{ lane: 0, of: 2 }, { lane: 1, of: 2 }, { lane: 0, of: 2 }, { lane: 0, of: 1 }]);
});

test('a study block takes the time it really took, and remembers the plan', () => {
  const e = { d: '2027-01-12', k: 'task' as const, x: 'Stats', t: '10:00', n: 120, o: 1 };
  const f = finish(e, 625, 85);
  assert.deepEqual([f.t, f.n, f.pl, f.r, f.s], ['10:25', 85, 120, 85, 1]);
  assert.equal(finish(f, 700, 30).pl, 120);
  assert.deepEqual([finish(e, 1420, 90).n, finish(e, 600, 2).n], [20, 5]);
  assert.equal(studied({ 'study:2027-01-12': 10 }, [f, { ...f, d: '2027-01-13' }], '2027-01-12'), 95);
});
test('a stopped block can be resumed: minutes add up, the pause does not count', () => {
  const e = { d: '2027-01-12', k: 'task' as const, x: 'Study', t: '10:00', n: 120, o: 1 };
  const one = finish(e, 605, 30); // 10:05, mezz'ora
  assert.deepEqual([one.t, one.n, one.r, one.pl, one.s], ['10:05', 30, 30, 120, 1]);
  const two = finish(one, 660, 20); // ripreso alle 11:00 per 20 minuti
  assert.deepEqual([two.t, two.n, two.r, two.pl], ['10:05', 75, 50, 120]);
});
test('reminders fire once in their window, for weekly entries and across midnight', () => {
  const e = { id: 'a', d: '2027-01-12', k: 'event' as const, x: 'Lab', t: '10:00', a: 10, o: 1 };
  const at = (m: number, x = {}, d = '2027-01-12') => due([{ ...e, ...x }], d, m).length;
  assert.deepEqual([at(587), at(588), at(590), at(604), at(605)], [0, 1, 1, 1, 0]);
  assert.equal(at(590, { s: 1 }), 0);
  assert.equal(at(590, { a: undefined }), 0);
  assert.equal(at(590, { w: true }, '2027-01-19'), 1);
  assert.equal(at(590, { w: true, skip: ['2027-01-19'] }, '2027-01-19'), 0);
  assert.equal(at(1435, { t: '00:05', d: '2027-01-13' }), 1); // il giorno prima, alle 23:55
  assert.match(due([{ ...e, a: 1440 }], '2027-01-11', 600)[0].body, /Tomorrow at 10:00/);
});
test('the star lights up on day one and grows at each level', () => {
  assert.deepEqual([0, 1, 6, 7, 30, 99, 100, 200, 365].map((n) => level(n).n), [0, 1, 1, 2, 3, 3, 4, 5, 6]);
  assert.equal(level(0).next!.at, 1);
  assert.equal(level(365).next, undefined);
});
const ics = (...events: string[]) => importIcs(['BEGIN:VCALENDAR', ...events.map((e) => `BEGIN:VEVENT\n${e}\nEND:VEVENT`), 'END:VCALENDAR'].join('\n').replace(/\n/g, '\r\n'));
const list = (r: ReturnType<typeof ics>) => Object.values(r.entries);
test('ics: time zones, folded lines, alarms and escapes', () => {
  const r = ics('UID:1\nDTSTART:20261212T080000Z\nDTEND:20261212T120000Z\nSUMMARY:Ena\n cthon\\, part 2\nLOCATION:Online\nBEGIN:VALARM\nDESCRIPTION:Reminder\nEND:VALARM');
  assert.deepEqual(list(r).map(({ o, ...e }) => e), [{ d: '2026-12-12', k: 'event', x: 'Enacthon, part 2', t: '09:00', n: 240, p: 'Online' }]);
  assert.equal(list(ics('UID:2\nDTSTART;TZID=America/New_York:20270701T100000\nDTEND;TZID=America/New_York:20270701T110000\nSUMMARY:Call'))[0].t, '16:00');
  assert.deepEqual(Object.keys(r.entries), Object.keys(ics('UID:1\nDTSTART:20261212T080000Z\nSUMMARY:x').entries));
});
test('ics: weekly series, all-day events, other repeats', () => {
  const w = list(ics('UID:3\nDTSTART;TZID=Europe/Rome:20270104T090000\nDTEND;TZID=Europe/Rome:20270104T110000\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270331T215959Z\nEXDATE;TZID=Europe/Rome:20270111T090000\nSUMMARY:Stats'));
  assert.deepEqual(w.map((e) => [e.d, e.until, e.w, e.skip]), [['2027-01-04', '2027-03-31', true, ['2027-01-11']], ['2027-01-06', '2027-03-31', true, undefined]]);
  const a = list(ics('UID:4\nDTSTART;VALUE=DATE:20270801\nDTEND;VALUE=DATE:20270804\nSUMMARY:Holiday'));
  assert.deepEqual(a.map((e) => [e.d, e.t]), [['2027-08-01', undefined], ['2027-08-02', undefined], ['2027-08-03', undefined]]);
  const f = list(ics('UID:5\nDTSTART;TZID=Europe/Rome:20270104T090000\nRRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3\nSUMMARY:Lab'));
  assert.deepEqual(f.map((e) => e.d), ['2027-01-04', '2027-01-18', '2027-02-01']);
  assert.equal(ics('UID:6\nDTSTART:20270104T090000Z\nRRULE:FREQ=MONTHLY;BYDAY=1MO\nSUMMARY:x').partial, 1);
});

test('the daily reminder: 23 hours after the last time, once a day, never when done', () => {
  const at = Date.parse('2027-01-10T20:00:00Z');
  const h = (n: number) => at + n * 36e5;
  const s: State = { challenge: C, 'done:2027-01-10': 1, doneAt: at };
  assert.equal(nag(s, '2027-01-11', h(22.9)), null);
  assert.equal(nag(s, '2027-01-11', h(23)), 0);
  assert.equal(nag(s, '2027-01-12', h(46.9)), 0);
  assert.equal(nag(s, '2027-01-12', h(47)), 1);
  assert.equal(nag(s, '2027-01-19', h(23 + 24 * 7)), null); // dopo una settimana non insiste
  assert.equal(nag({ ...s, 'done:2027-01-11': 1 }, '2027-01-11', h(23)), null);
  assert.equal(nag({ ...s, quiet: 1 }, '2027-01-11', h(23)), null);
  assert.equal(nag({ challenge: C }, '2027-01-11', h(23)), null);
  assert.deepEqual(mark('2027-01-11', false), { 'done:2027-01-11': null });
});
