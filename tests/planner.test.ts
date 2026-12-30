import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Item } from '../src/lib/consistency/core.ts';
import { byHour, examOf, exams, findTime, insights, missed, parseAsk, subject } from '../src/lib/consistency/planner.ts';

const T = '2027-03-10'; // mercoledì
const e = (o: Partial<Item>): Item => ({ id: Math.random().toString(36).slice(2, 10), d: T, k: 'task', x: 'Study', o: 1, ...o });
const ask = (s: string) => parseAsk(s, T);

test('asking for hours before a deadline', () => {
  assert.deepEqual(ask('Statistics 6h by Friday'), { x: 'Statistics', min: 360, until: '2027-03-12' });
  assert.deepEqual(ask('Statistica 6 ore entro venerdì'), { x: 'Statistica', min: 360, until: '2027-03-12' });
  assert.deepEqual(ask('Statistics 1h30 before 24 march'), { x: 'Statistics', min: 90, until: '2027-03-23' });
  assert.deepEqual(ask('Economics 90 min'), { x: 'Economics', min: 90 });
  assert.deepEqual(ask('Economics by 15 mar 4 hours'), { x: 'Economics', min: 240, until: '2027-03-15' });
});
test('asking for one block, at a time', () => {
  assert.deepEqual(ask('Dentist tomorrow 15:30'), { x: 'Dentist', d: '2027-03-11', t: '15:30' });
  assert.deepEqual(ask('Lecture thu 9-11'), { x: 'Lecture', d: '2027-03-11', t: '09:00', n: 120 });
  assert.deepEqual(ask('Swim fri at 18 1h'), { x: 'Swim', d: '2027-03-12', t: '18:00', n: 60 });
  assert.deepEqual(ask('Call domani dalle 14:15 alle 15'), { x: 'Call', d: '2027-03-11', t: '14:15', n: 45 });
  assert.deepEqual(ask('Gym 2-3pm today'), { x: 'Gym', d: T, t: '14:00', n: 60 });
  assert.deepEqual(ask('Statistics exam 24/4'), { x: 'Statistics exam', d: '2027-04-24' });
});
test('ordinary words are left alone', () => {
  for (const s of ['Read chapter 5', 'Friday', 'Set theory', 'March through history', 'Problems 3-40', 'Pages 3-15', 'Buy 2 books', '6h']) assert.equal(ask(s).x, s, s);
  assert.deepEqual(ask('Exam 31/2'), { x: 'Exam 31/2' });
  assert.equal(ask('Exam 5 jan').d, '2028-01-05'); // già passato: è l'anno dopo
  assert.equal(ask('Run wednesday').d, '2027-03-17');
});
test('study time lands in free slots, spread over the days, never on top of anything', () => {
  const all = [e({ k: 'event', t: '09:00', n: 180 }), e({ k: 'event', d: '2027-03-08', t: '15:00', n: 120, w: true }), e({ d: '2027-03-11', k: 'event', t: '08:00', n: 700 })];
  const { slots, left } = findTime(all, 360, T, 10 * 60, '2027-03-12');
  assert.equal(left, 0);
  assert.equal(slots.reduce((s, x) => s + x.n, 0), 360);
  for (const [i, s] of slots.entries()) {
    assert.ok(s.a >= 480 && s.a + s.n <= 1260 && s.d >= T && s.d <= '2027-03-12');
    if (s.d === T) assert.ok(s.a >= 12 * 60 + 15, 'after the lecture, and not in the past');
    for (const o of slots.slice(i + 1)) assert.ok(o.d !== s.d || o.a >= s.a + s.n + 15);
  }
  assert.ok(slots.some((s) => s.d === '2027-03-12'));
});
test('when it does not fit, it says how much is left', () => {
  const { slots, left } = findTime([], 1200, T, 18 * 60, T);
  assert.ok(slots.length && left > 0 && slots.reduce((s, x) => s + x.n, 0) + left === 1200);
  assert.equal(findTime([], 60, T, 22 * 60, T).slots.length, 0);
});
test('it learns when you study best', () => {
  const all = Array.from({ length: 10 }, (_, i) => e({ d: `2027-02-${10 + i}`, t: '19:00', n: 90, r: 90 }));
  assert.equal(findTime(all, 90, T, 0, T).slots[0].a, 19 * 60);
  assert.equal(byHour(all)[19], 600);
});
test('missed blocks, exams, subjects', () => {
  const all = [e({ d: '2027-03-09', t: '10:00', n: 60, x: 'Lost' }), e({ d: '2027-03-09', t: '10:00', r: 50 }), e({ d: '2027-03-09', t: '10:00', s: 3 }), e({ t: '15:00' }),
    e({ k: 'event', d: '2027-03-20', x: 'Statistics exam' }), e({ k: 'event', d: '2027-03-01', x: 'Old exam' }), e({ d: '2027-03-02', t: '09:00', x: 'Statistics: chapter 4', r: 80, pl: 60 })];
  assert.deepEqual(missed(all, T, 600).map((x) => x.x), ['Lost']);
  assert.deepEqual(exams(all, T).map(({ x, days, min }) => [x, days, min]), [['Statistics exam', 10, 80]]);
  assert.deepEqual([subject('Statistics: ch 4'), subject('Chapter 5'), subject('5'), examOf('Esame di Statistica'), examOf('Exam')], ['Statistics', 'Chapter', '5', 'Statistica', '']);
});
test('insights: this week by subject, planned against real', () => {
  const all = [e({ d: '2027-03-08', t: '09:00', n: 120, r: 120, pl: 100, x: 'Stats: a' }), e({ d: '2027-03-09', t: '09:00', n: 60, r: 60, pl: 50, x: 'stats: b' }), e({ d: '2027-03-09', t: '14:00', n: 60, r: 60, pl: 50, x: 'Law 2' }), e({ d: '2027-03-02', t: '14:00', n: 30, r: 30 }), e({ d: '2027-03-05', t: '14:00', n: 30, r: 30 })];
  const i = insights(all, T, '2027-03-08');
  assert.deepEqual(i.subjects, [{ name: 'Stats', min: 180 }, { name: 'Law', min: 60 }]);
  assert.deepEqual([i.week, i.before, i.best, i.ratio], [240, 30, 9, 1.2]);
});
