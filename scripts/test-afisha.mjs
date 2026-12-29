import assert from 'node:assert/strict';
import { dayInIngushetia, agenda, addDays, nextSlot, scheduleLabel, isListing } from '../src/lib/afisha.ts';
const friday = '2026-12-25';
assert.equal(dayInIngushetia(Date.parse('2026-12-24T21:01:00Z')), friday);
assert.equal(dayInIngushetia(Date.parse('2026-12-25T20:59:59Z')), friday);
assert.equal(addDays('2026-12-31', 1), '2027-01-01');
const weekly = {
  id: 'a'.repeat(32),
  title: 'Встреча',
  topic: 'Хадисы',
  speaker: 'Лектор',
  city: 'Назрань',
  place: 'Мечеть',
  address: '',
  description: '',
  photo: 'a'.repeat(64),
  start: '2026-12-24',
  until: '2027-01-01',
  days: [1, 3, 5],
  time: '17:00',
  date: '',
};
const once = { ...weekly, id: 'd'.repeat(32), days: [], date: friday, time: '10:15' };
assert.ok(isListing({ ...weekly, time: 'isha' }));
assert.ok(isListing(weekly) && isListing(once));
for (const x of [
  { time: '24:01' },
  { days: null },
  { photo: '../private' },
  { until: '2026-02-30' },
  { days: [9] },
])
  assert.equal(isListing({ ...weekly, ...x }), false);
assert.equal(nextSlot(weekly, friday), friday);
assert.equal(nextSlot(weekly, '2026-12-26'), '2026-12-28');
assert.equal(nextSlot(weekly, '2026-12-31'), null);
assert.equal(nextSlot(weekly, '2026-12-23'), null);
assert.equal(nextSlot(once, '2026-12-26'), null);
assert.equal(nextSlot({ ...once, until: friday }, friday), null);
assert.equal(agenda([weekly, once], friday, true)[0].event.id, once.id);
const later = { ...once, date: '2026-12-26' };
assert.equal(agenda([later, weekly], friday, true).length, 1);
assert.deepEqual(
  agenda([later, weekly], friday, false).map((x) => x.day),
  [friday, later.date],
);
assert.equal(scheduleLabel({...weekly, days:[5, 2, 1, 2, 3]}), 'Пн, Вт, Ср, Пт');
assert.equal(scheduleLabel({...weekly, days:[1, 2, 3, 4, 5, 6, 7]}), 'Ежедневно');
assert.match(scheduleLabel(weekly), /Пн.*Ср.*Пт/);
console.log('Afisha: dates, weekly/once, validation, visibility and ordering passed');

const simple = { ...once, speaker: '', topic: '', city: '', place: '', date: '', time: '', photo: '' };
assert.ok(isListing(simple));
assert.ok(!isListing({ ...simple, title: '  ' }));
assert.deepEqual(
  agenda([simple, weekly], friday, true).map((r) => r.event.id),
  [weekly.id],
);
assert.deepEqual(
  agenda([simple, weekly], friday, false).map((r) => r.day),
  [friday, ''],
);
assert.deepEqual(agenda([simple], simple.until, false), []);
assert.deepEqual(
  agenda([{ ...simple, date: friday }, weekly], friday, false).map((r) => r.event.id),
  [weekly.id, simple.id],
);
console.log('Afisha: title-only announcements, ordering and expiry passed');
