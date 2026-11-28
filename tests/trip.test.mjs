import assert from 'node:assert/strict';
import test from 'node:test';
import { applyOperation, validateTrip } from '../shared/trip.mjs';

const sample = {
  schemaVersion: 1, title: '示範旅行', startDate: '2026-05-02', endDate: '2026-05-04',
  items: [
    { id: 'f1', date: '2026-05-02', kind: 'flight', title: '去程航班', flight: {direction:'outbound', number:'EX101', airline:'範例航空', departure:{place:'啟程機場',time:'09:10'}, arrival:{place:'目的機場',time:'12:20'}} },
    { id: 'visit', date: '2026-05-03', kind: 'activity', title: '逛公園' },
  ],
};

test('even the owner cannot add, modify, convert or remove flights', () => {
  const [flight, item] = sample.items;
  for (const operation of [
    { type: 'create', item: { ...flight, id: 'f2' } },
    { type: 'update', item: { ...flight, title: '航班變更' } },
    { type: 'update', item: { ...item, id: flight.id } },
    { type: 'update', item: { ...flight, id: item.id } },
    { type: 'delete', id: flight.id },
  ]) {
    assert.throws(() => applyOperation(sample, operation), { code: 'flight_read_only', status: 403 });
  }
});

test('a day item can move within the trip and a move beyond the trip is rejected', () => {
  const [, item] = sample.items;
  const moved = applyOperation(sample, { type: 'update', item: { ...item, date: '2026-05-04' } });
  assert.deepEqual(moved.items.map(({ date }) => date), ['2026-05-02', '2026-05-04']);
  assert.throws(() => applyOperation(sample, { type: 'update', item: { ...item, date: '2026-05-05' } }), { status: 400 });
  assert.equal(sample.items[1].date, '2026-05-03');
});

test('a replay of the identical creation preserves a single stable item', () => {
  const operation = { type: 'create', item: { id: 'coffee', date: '2026-05-02', kind: 'meal', title: '咖啡' } };
  const saved = applyOperation(sample, operation);
  assert.deepEqual(applyOperation(saved, operation), saved);
  assert.throws(() => applyOperation(saved, { ...operation, item: { ...operation.item, title: '晚餐' } }), { status: 409 });
});

test('format checks reject impossible calendar dates', () => {
  assert.throws(() => validateTrip({ ...sample, startDate: '2026-04-31' }), { status: 400 });
});
