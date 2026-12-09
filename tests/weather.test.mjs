import assert from 'node:assert/strict';
import test from 'node:test';
import { createWeather } from '../shared/weather.mjs';

const start = Date.parse('2026-05-01T15:30:00Z');
const forecast = {
  timezone: 'Asia/Tokyo',
  daily: {
    time: ['2026-05-02', '2026-05-03', '2026-05-04'],
    weather_code: [0, 61, null],
    temperature_2m_max: [23.6, 17.1, null],
    temperature_2m_min: [14.2, 10, null],
    precipitation_probability_max: [0, 80, null],
  },
};

test('東京日期與每日預報對齊，零降水與未提供欄位各自保留', async () => {
  const getWeather = createWeather({
    now: () => start,
    fetchImpl: async (url) => {
      assert.equal(url.origin, 'https://api.open-meteo.com');
      assert.equal(url.searchParams.get('latitude'), '35.6762');
      assert.equal(url.searchParams.get('longitude'), '139.6503');
      assert.equal(url.searchParams.get('timezone'), 'Asia/Tokyo');
      assert.equal(url.searchParams.get('forecast_days'), '16');
      assert.equal(url.searchParams.has('start_date'), false);
      return Response.json(forecast);
    },
  });

  const weather = await getWeather();
  assert.equal(weather.today, '2026-05-02');
  assert.deepEqual(weather.days, [
    { date: '2026-05-02', code: 0, high: 23.6, low: 14.2, rainChance: 0 },
    { date: '2026-05-03', code: 61, high: 17.1, low: 10, rainChance: 80 },
  ]);
});

test('預報在短時間內重用，期限後更新，且跨東京午夜不沿用上一日', async () => {
  let now = start;
  let calls = 0;
  const getWeather = createWeather({
    now: () => now, ttlMs: 30 * 60_000,
    fetchImpl: async () => { calls++; return Response.json(forecast); },
  });
  await getWeather();
  now += 60_000;
  await getWeather();
  assert.equal(calls, 1);
  now = Date.parse('2026-05-02T14:59:00Z');
  await getWeather();
  assert.equal(calls, 2);
  now += 60_000;
  const refreshed = await getWeather();
  assert.equal(calls, 3);
  assert.equal(refreshed.today, '2026-05-03');
  assert.equal(refreshed.days[0].date, '2026-05-03');
});

test('目的地預報使用當地座標，並各自保存快取', async () => {
  const calls = [];
  const getWeather = createWeather({ now: () => start, fetchImpl: async (url) => {
    const point = [url.searchParams.get('latitude'), url.searchParams.get('longitude')];
    calls.push(point);
    return Response.json(forecast);
  } });
  await getWeather();
  await getWeather('kawaguchiko');
  await getWeather('kamakura');
  await getWeather('kawaguchiko');
  await assert.rejects(getWeather('unknown'), /location/i);
  assert.deepEqual(calls, [['35.6762', '139.6503'], ['35.4983', '138.7686'], ['35.3192', '139.5467']]);
});

test('供應商錯誤不冒充空預報，也不阻止下一次重試', async () => {
  let calls = 0;
  const getWeather = createWeather({ now: () => start, fetchImpl: async () => {
    calls++;
    if (calls === 1) return new Response(null, { status: 503 });
    if (calls === 2) return Response.json({ timezone: 'UTC', daily: {} });
    return Response.json(forecast);
  } });
  await assert.rejects(getWeather());
  await assert.rejects(getWeather());
  assert.equal((await getWeather()).days.length, 2);
});

test('在 Worker 相容的手動重新導向模式下拒絕跳到其他位置', async () => {
  let requests = 0;
  const getWeather = createWeather({ now: () => start, fetchImpl: async (_url, options) => {
    requests++;
    assert.equal(options.redirect, 'manual');
    return new Response(null, { status: 302, headers: { Location: 'https://example.test/' } });
  } });
  await assert.rejects(getWeather(), /provider is unavailable/);
  assert.equal(requests, 1);
});
