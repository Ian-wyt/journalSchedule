import assert from 'node:assert/strict';
import test from 'node:test';
import { validateTrip } from '../shared/trip.mjs';

const sample = {
  schemaVersion: 1, title: '示範旅行', startDate: '2026-05-02', endDate: '2026-05-04',
  items: [
    { id: 'f1', date: '2026-05-02', kind: 'flight', title: '去程航班', flight: {direction:'outbound', number:'EX101', airline:'範例航空', departure:{place:'啟程機場',time:'09:10'}, arrival:{place:'目的機場',time:'12:20'}} },
    { id: 'visit', date: '2026-05-03', kind: 'activity', title: '逛公園' },
  ],
};

test('format checks reject impossible calendar dates', () => {
  assert.throws(() => validateTrip({ ...sample, startDate: '2026-04-31' }), { status: 400 });
});
