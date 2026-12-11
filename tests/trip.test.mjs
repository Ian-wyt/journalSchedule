import assert from 'node:assert/strict';
import test from 'node:test';
import { displayTrip, validateTrip } from '../shared/trip.mjs';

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

test('the published itinerary preserves Google Maps links for items and their options', () => {
  const item = {
    ...sample.items[1],
    mapUrl: 'https://maps.app.goo.gl/example',
    options: ['一般選項', { title: '分店', mapUrl: 'https://www.google.com/maps/search/?api=1&query=example' }],
  };
  assert.deepEqual(displayTrip({ ...sample, items: [item] }).items, [item]);
});

test('map links reject other sites, non-HTTPS URLs, and non-map Google URLs', () => {
  for (const mapUrl of [
    'javascript:alert(1)',
    'http://maps.app.goo.gl/example',
    'https://maps.app.goo.gl.example.com/location',
    'https://user:password@maps.app.goo.gl/example',
    'https://www.google.com/url?q=https://example.com',
  ]) {
    const item = sample.items[1];
    assert.throws(() => validateTrip({ ...sample, items: [{ ...item, mapUrl }] }), { status: 400 });
    const options = [{ title: '分店', mapUrl }];
    assert.throws(() => validateTrip({ ...sample, items: [{ ...item, options }] }), { status: 400 });
  }
});

test('publishes supplement groups and place notes, while older trips can omit them', () => {
  const place = { title: '書店', notes: '在二樓', mapUrl: 'https://maps.app.goo.gl/bookshop' };
  const supplements = [{ id: 'shopping', title: '購物', places: [place] }];
  const item = { ...sample.items[1], options: [place] };
  const trip = displayTrip({ ...sample, items: [item], supplements });
  assert.deepEqual(trip.supplements, supplements);
  assert.deepEqual(trip.items, [item]);
  assert.equal(displayTrip(sample).supplements, undefined);
});

test('rejects invalid supplemental places and repeated groups', () => {
  const group = { id: 'shopping', title: '購物', places: ['書店'] };
  assert.throws(() => validateTrip({ ...sample, supplements: [group, group] }), { status: 400 });
  assert.throws(() => validateTrip({ ...sample, supplements: [{ ...group, places: [] }] }), { status: 400 });
  const places = [{ title: '書店', mapUrl: 'https://example.com/bookshop' }];
  assert.throws(() => validateTrip({ ...sample, supplements: [{ ...group, places }] }), { status: 400 });
});
