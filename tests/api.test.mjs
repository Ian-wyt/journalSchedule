import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../server/api.mjs';

const trip = {
  schemaVersion: 1, title: '示範行程', startDate: '2026-05-02', endDate: '2026-05-04',
  items: [{ id: 'walk', date: '2026-05-02', kind: 'activity', title: '散步', notes: '準備雨具' }],
};
const forecast = { today: '2026-05-02', days: [{ date: '2026-05-02', code: 0, high: 22, low: 13, rainChance: 0 }] };
const origin = 'https://journal.example.test';

function request(api, path, method = 'GET') {
  return api(new Request(origin + path, { method }));
}

test('訪客可以直接讀取行程及原有備忘錄，回應不帶登入 Cookie', async () => {
  const checklist = [{ id: 'proof', title: '確認文件', completed: true }];
  const api = createApi({ store: { read: async () => ({ ...trip, checklist, privateMetadata: 'not intended for display' }) } });
  const response = await request(api, '/api/trip');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex');
  assert.deepEqual(await response.json(), { trip: { ...trip, checklist } });
});

test('舊檔帶入五個備忘項目，已存在的空清單保持空白', async () => {
  let data = trip;
  const api = createApi({ store: { read: async () => data } });
  const original = await (await request(api, '/api/trip')).json();
  assert.deepEqual(original.trip.checklist.map(({ title }) => title), ['換日幣', '填VJW', '買旅遊險', '填寫外交部出國申請', '買E-Sim']);
  data = { ...trip, checklist: [] };
  assert.deepEqual((await (await request(api, '/api/trip')).json()).trip.checklist, []);
});

test('登入端點已移除，行程及天氣端點拒絕一切寫入', async () => {
  const api = createApi({
    store: { read: async () => assert.fail('method was rejected too late') },
    getWeather: async () => assert.fail('method triggered a weather fetch'),
  });
  for (const path of ['/api/login', '/api/logout', '/api/session']) {
    assert.equal((await request(api, path)).status, 404);
  }
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
    for (const path of ['/api/trip', '/api/weather']) {
      const response = await request(api, path, method);
      assert.equal(response.status, 405);
      assert.equal(response.headers.get('allow'), 'GET');
    }
  }
});

test('氣象可獨立讀取，供應商失敗時仍可查看行程', async () => {
  const locations = [];
  let getForecast = async () => forecast;
  const api = createApi({ store: { read: async () => trip }, getWeather: (location) => {
    locations.push(location);
    return getForecast();
  } });
  assert.deepEqual(await (await request(api, '/api/weather')).json(), forecast);
  assert.deepEqual(await (await request(api, '/api/weather?location=kawaguchiko')).json(), forecast);
  assert.equal((await request(api, '/api/weather?location=unknown')).status, 400);
  assert.deepEqual(locations, ['tokyo', 'kawaguchiko']);
  getForecast = async () => { throw new Error('upstream unavailable'); };
  const response = await request(api, '/api/weather');
  assert.equal(response.status, 502);
  assert.equal((await response.json()).code, 'weather_unavailable');
  assert.equal((await request(api, '/api/trip')).status, 200);
});
