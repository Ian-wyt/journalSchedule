import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi, HttpError } from '../server/api.mjs';
import { createAuth } from '../server/auth.mjs';

const authOptions = {
  sessionSecret: 'synthetic-only API signing fixture',
  accountsJson: JSON.stringify([
    { username: 'owner', role: 'owner', salt: 'c3ludGhldGljIG93bmVyIHNhbHQ', hash: 'KK_sM4jU9271jjOhA87OXiQ8dEcYiXtLKX2KTnqQKsE' },
    { username: 'viewer', role: 'viewer', salt: 'c3ludGhldGljIHZpZXdlciBzYWx0', hash: 'SYlYo-urdgQe7KVxfKRVTeLBCFjWVxrmbPytY_MRCnI' },
  ]),
};
const auth = createAuth(authOptions);
const ownerCookie = auth.sessionCookie('owner').split(';')[0];
const viewerCookie = auth.sessionCookie('viewer').split(';')[0];
const origin = 'https://journal.example.test';
const flight = {
  id: 'flight-demo', date: '2026-05-02', kind: 'flight', title: 'Sample flight',
  flight: {
    direction: 'outbound', number: 'EX012', airline: 'Example Airlines',
    departure: { place: 'Demo Airport', time: '09:30', terminal: '1' },
    arrival: { place: 'Sample Airport', time: '12:30' },
  },
};
const meal = {
  id: 'dinner-demo', date: '2026-05-03', kind: 'meal', title: 'Sample dinner',
  time: '20:00', status: 'reservation-required', options: ['Demo Cafe', 'Sample Diner'],
};
const trip = {
  schemaVersion: 1, title: 'Sample trip', startDate: '2026-05-02', endDate: '2026-05-04',
  items: [flight, meal],
};
const create = {
  type: 'create',
  item: { id: 'coffee-demo', date: '2026-05-02', kind: 'meal', title: 'Example coffee', time: '' },
};

function fixture(overrides = {}) {
  let state = { trip: structuredClone(trip), version: 'v1' };
  const calls = { read: 0, save: 0 };
  const store = {
    async read() {
      calls.read++;
      return structuredClone(state);
    },
    async save(updated, expectedVersion) {
      calls.save++;
      if (state.version !== expectedVersion) {
        throw new HttpError(409, 'version_conflict', 'The trip has changed.');
      }
      state = { trip: structuredClone(updated), version: `v${calls.save + 1}` };
      return structuredClone(state);
    },
  };
  return {
    api: createApi({ store, ...authOptions, ...overrides }),
    store,
    calls,
  };
}

function request(api, path, { method = 'GET', body, cookie, headers } = {}) {
  const requestHeaders = new Headers(headers);
  if (cookie) requestHeaders.set('cookie', cookie);
  if (body !== undefined) {
    if (!requestHeaders.has('content-type')) requestHeaders.set('content-type', 'application/json');
    if (!requestHeaders.has('origin')) requestHeaders.set('origin', origin);
  }
  const encoded = typeof body === 'string' ? body : JSON.stringify(body);
  return api(new Request(origin + path, { method, headers: requestHeaders, body: encoded }));
}

function patch(api, operation, expectedVersion = 'v1', cookie = ownerCookie) {
  return request(api, '/api/trip', { method: 'PATCH', body: { expectedVersion, operation }, cookie });
}

async function bodyAt(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('content-type'), /^application\/json/);
  return response.json();
}

test('anonymous session is empty and direct trip reads never reach storage', async () => {
  const { api, calls } = fixture();
  assert.deepEqual(await bodyAt(await request(api, '/api/session'), 200), { user: null });
  const error = await bodyAt(await request(api, '/api/trip'), 401);
  assert.deepEqual(Object.keys(error).sort(), ['code', 'message']);
  await bodyAt(await patch(api, create, 'v1', ''), 401);
  assert.deepEqual(calls, { read: 0, save: 0 });
});

test('東京天氣只對已登入旅伴提供，且不需要讀取行程檔', async () => {
  const expected = { today: '2026-05-02', days: [{ date: '2026-05-02', code: 0, high: 22, low: 13, rainChance: 0 }] };
  let forecastCalls = 0;
  const { api, calls } = fixture({ getWeather: async () => { forecastCalls++; return expected; } });
  await bodyAt(await request(api, '/api/weather'), 401);
  assert.equal(forecastCalls, 0);
  assert.deepEqual(await bodyAt(await request(api, '/api/weather', { cookie: viewerCookie }), 200), expected);
  assert.equal(forecastCalls, 1);
  assert.equal(calls.read, 0);
});

test('天氣供應商失敗時回覆可重試的錯誤，行程仍可讀取', async () => {
  const { api } = fixture({ getWeather: async () => { throw new Error('upstream unavailable'); } });
  const unavailable = await bodyAt(await request(api, '/api/weather', { cookie: viewerCookie }), 502);
  assert.equal(unavailable.code, 'weather_unavailable');
  await bodyAt(await request(api, '/api/trip', { cookie: viewerCookie }), 200);
});

test('a viewer can sign in and read, while every write is rejected, and logout clears the cookie', async () => {
  const { api, calls } = fixture();
  const response = await request(api, '/api/login', {
    method: 'POST', body: { username: 'viewer', password: 'fake-viewer-pass' },
  });
  const viewer = { username: 'viewer', role: 'viewer' };
  assert.deepEqual(await bodyAt(response, 200), { user: viewer });
  const cookie = response.headers.get('set-cookie').split(';')[0];
  assert.deepEqual(await bodyAt(await request(api, '/api/session', { cookie }), 200), { user: viewer });
  assert.deepEqual(await bodyAt(await request(api, '/api/trip', { cookie }), 200), { trip, version: 'v1' });
  for (const operation of [create, { type: 'update', item: meal }, { type: 'delete', id: meal.id }]) {
    await bodyAt(await patch(api, operation, 'v1', cookie), 403);
  }
  assert.deepEqual(calls, { read: 1, save: 0 });

  const logout = await request(api, '/api/logout', { method: 'POST', body: {}, cookie });
  assert.deepEqual(await bodyAt(logout, 200), { user: null });
  assert.match(logout.headers.get('set-cookie'), /^__Host-[^=]+=;.*Max-Age=0/);
});

test('a changed deployment account list revokes old owner access', async () => {
  const account = JSON.parse(authOptions.accountsJson)[0];
  const variants = [
    [],
    [{ ...account, role: 'viewer' }],
    [{ ...account, hash: 'SIqwl-t5lAIjnnRGmWyQh-VXDUTf5wVCPnF_3GmfcPo' }],
  ];
  for (const accounts of variants) {
    const { api, calls } = fixture({ accountsJson: JSON.stringify(accounts) });
    assert.deepEqual(await bodyAt(await request(api, '/api/session', { cookie: ownerCookie }), 200), { user: null });
    await bodyAt(await patch(api, create), 401);
    assert.deepEqual(calls, { read: 0, save: 0 });
  }
});

test('failed login is generic and the injected limiter can deny attempts', async () => {
  let allow = true;
  const keys = [];
  const { api } = fixture({ rateLimit: {
    async limit({ key }) {
      keys.push(key);
      return { success: allow };
    },
  } });
  const login = (username, password) => request(api, '/api/login', { method: 'POST', body: { username, password } });
  const unknown = await bodyAt(await login('unknown', 'invalid'), 401);
  assert.deepEqual(await bodyAt(await login('owner', 'invalid'), 401), unknown);
  allow = false;
  const denied = await login('owner', 'fake-owner-pass');
  await bodyAt(denied, 429);
  assert.equal(denied.headers.get('set-cookie'), null);
  assert.equal(keys.length, 3);
  assert.equal(keys[1], keys[2]);
});

test('the default limiter bounds repeated login attempts per username', async () => {
  const { api } = fixture();
  const login = () => request(api, '/api/login', { method: 'POST', body: { username: 'owner', password: 'invalid' } });
  for (let attempt = 0; attempt < 5; attempt++) await bodyAt(await login(), 401);
  await bodyAt(await login(), 429);
});

test('wrapper limiter callbacks receive a stable string key and can deny login', async () => {
  const keys = [];
  const { api } = fixture({ rateLimit: async (key) => {
    keys.push(key);
    return false;
  } });
  const login = () => request(api, '/api/login', {
    method: 'POST', body: { username: 'owner', password: 'fake-owner-pass' },
  });
  await bodyAt(await login(), 429);
  await bodyAt(await login(), 429);
  assert.equal(typeof keys[0], 'string');
  assert.equal(keys[0], keys[1]);
});

test('every mutation requires an exact Origin and a JSON object body', async () => {
  const { api, calls } = fixture();
  for (const [path, method] of [['/api/login', 'POST'], ['/api/logout', 'POST'], ['/api/trip', 'PATCH']]) {
    for (const site of ['', 'null', 'https://sub.journal.example.test', origin + '.evil.test']) {
      await bodyAt(await request(api, path, { method, cookie: ownerCookie, body: {}, headers: { origin: site } }), 403);
    }
    await bodyAt(await request(api, path, { method, cookie: ownerCookie, headers: { 'content-type': 'application/json' } }), 403);
    await bodyAt(await request(api, path, { method, cookie: ownerCookie, body: {}, headers: { 'content-type': 'text/plain' } }), 400);
    for (const malformed of ['{', 'null', '[]', '']) {
      await bodyAt(await request(api, path, { method, cookie: ownerCookie, body: malformed }), 400);
    }
  }
  await bodyAt(await request(api, '/api/login', {
    method: 'POST', body: { username: 'owner', password: 'x'.repeat(70_000) },
  }), 400);
  assert.deepEqual(calls, { read: 0, save: 0 });
});

test('owner create, update and delete preserve order and are immediately visible to viewers', async () => {
  const { api, calls } = fixture();
  const created = await bodyAt(await patch(api, create), 200);
  assert.deepEqual(created.trip.items.map(({ id }) => id), [flight.id, meal.id, create.item.id]);
  assert.ok(!created.trip.items.at(-1).time);

  const item = { ...meal, date: trip.endDate, time: '19:30' };
  const updated = await bodyAt(await patch(api, { type: 'update', item }, created.version), 200);
  assert.deepEqual(updated.trip.items[1], item);
  assert.deepEqual(await bodyAt(await request(api, '/api/trip', { cookie: viewerCookie }), 200), updated);

  const deleted = await bodyAt(await patch(api, { type: 'delete', id: meal.id }, updated.version), 200);
  assert.deepEqual(deleted.trip.items.map(({ id }) => id), [flight.id, create.item.id]);
  assert.equal(calls.save, 3);
});

test('flight changes and dates outside the trip are rejected before save', async () => {
  const { api, calls } = fixture();
  for (const operation of [
    { type: 'create', item: { ...flight, id: 'flight-other' } },
    { type: 'update', item: { ...meal, id: flight.id } },
    { type: 'delete', id: flight.id },
  ]) {
    assert.equal((await bodyAt(await patch(api, operation), 403)).code, 'flight_read_only');
  }
  await bodyAt(await patch(api, { type: 'update', item: { ...meal, date: '2026-05-05' } }), 400);
  await bodyAt(await patch(api, create, null), 400);
  assert.equal(calls.save, 0);
});

test('stale updates and deletes, and creates with different data under the same ID, return 409', async () => {
  const { api, calls } = fixture();
  const current = await bodyAt(await patch(api, create), 200);
  for (const operation of [
    { type: 'update', item: { ...meal, title: 'Different dinner' } },
    { type: 'delete', id: meal.id },
    { ...create, item: { ...create.item, id: 'different-id' } },
  ]) {
    assert.equal((await bodyAt(await patch(api, operation), 409)).code, 'version_conflict');
  }
  const different = { ...create, item: { ...create.item, title: 'Different coffee' } };
  await bodyAt(await patch(api, different), 409);
  await bodyAt(await patch(api, different, current.version), 409);
  assert.equal(calls.save, 1);
});

test('a create whose response was lost can be retried by stable ID without another write', async () => {
  const inner = fixture();
  const api = createApi({ ...authOptions, store: {
    read: inner.store.read,
    async save(updated, version) {
      await inner.store.save(updated, version);
      throw new Error('private upstream failure detail');
    },
  } });
  const error = await bodyAt(await patch(api, create), 502);
  assert.deepEqual(error, { code: 'store_unavailable', message: 'Trip storage is temporarily unavailable.' });
  const retried = await bodyAt(await patch(api, create), 200);
  assert.equal(retried.version, 'v2');
  assert.equal(retried.trip.items.filter(({ id }) => id === create.item.id).length, 1);
  assert.deepEqual(await bodyAt(await patch(api, create, retried.version), 200), retried);
  assert.equal(inner.calls.save, 1);
});

test('a store-side compare-and-swap conflict surfaces as a version conflict', async () => {
  const { api } = fixture({ store: {
    async read() { return { trip, version: 'v1' }; },
    async save() {
      throw Object.assign(new Error('private upstream detail'), { status: 409, code: 'conflict' });
    },
  } });
  const body = await bodyAt(await patch(api, create), 409);
  assert.equal(body.code, 'version_conflict');
  assert.doesNotMatch(body.message, /private upstream detail/);
});
