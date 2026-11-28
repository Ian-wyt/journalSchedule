import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { importSchedule } from '../scripts/import-schedule.mjs';

const source = readFileSync(new URL('./fixtures/synthetic-schedule.md', import.meta.url), 'utf8');

test('the importer preserves ordered dates, undeclared times, options and reservation details', () => {
  const trip = importSchedule(source, 2026);
  assert.equal(trip.startDate, '2026-05-02');
  assert.equal(trip.endDate, '2026-05-04');
  const day = trip.items.filter(({ date }) => date === '2026-05-03');
  assert.deepEqual(day.map(({ title }) => title), ['出門時間', '午餐', '夜景餐館', '有空去展望台']);
  assert.equal(day[0].time, undefined);
  assert.equal(day[0].notes, '車站 -> 轉搭電車 -> 公園南門');
  assert.deepEqual(day[1].options, ['河畔食堂', '市場亭']);
  assert.equal(day[2].time, '20:00');
  assert.equal(day[2].status, 'reservation-required');
  assert.equal(day[3].status, 'optional');
});

test('the flight entries retain both local times, the source terminal and stable IDs', () => {
  const trip = importSchedule(source, 2026);
  const flights = trip.items.filter(({ kind }) => kind === 'flight');
  assert.deepEqual(flights.map(({ date, flight }) => [date, flight.direction, flight.number, flight.departure.time, flight.departure.terminal, flight.arrival.time]), [
    ['2026-05-02', 'outbound', 'EX101', '09:10', '第一航廈', '12:20'],
    ['2026-05-04', 'return', 'EX102', '17:25', '第二航廈', '19:40'],
  ]);
  assert.deepEqual(trip.items.map(({ id }) => id), importSchedule(source, 2026).items.map(({ id }) => id));
});
