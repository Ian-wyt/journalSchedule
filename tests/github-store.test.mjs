import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import test from 'node:test';
import { createGitHubStore } from '../server/github-store.mjs';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const config = {
  owner: 'example-owner', repo: 'example-data', branch: 'trip/current',
  path: 'data/example trip.json', appId: '123', installationId: '456', privateKey,
};
const trip = {
  schemaVersion: 1, title: '示範旅行', startDate: '2026-05-02', endDate: '2026-05-04',
  items: [
    { id: 'sample-dinner', date: '2026-05-03', kind: 'meal', title: 'Demo dinner' },
    { id: 'sample-walk', date: '2026-05-02', kind: 'activity', title: 'Example walk' },
  ],
};
const versions = ['a'.repeat(40), 'b'.repeat(40), 'c'.repeat(40)];

function file(version = versions[0], value = trip) {
  return Response.json({
    type: 'file', encoding: 'base64', sha: version,
    content: Buffer.from(JSON.stringify(value), 'utf8').toString('base64').replace(/.{20}/g, '$&\n'),
  });
}

function fixture(contentReply, overrides = {}) {
  const calls = [];
  let minted = 0;
  const store = createGitHubStore({ ...config, ...overrides }, async (address, init) => {
    const url = new URL(address);
    const method = init.method ?? 'GET';
    const headers = new Headers(init.headers);
    const body = init.body === undefined ? undefined : JSON.parse(init.body);
    const call = { url, method, headers, body, redirect: init.redirect };
    calls.push(call);
    if (url.pathname === '/app/installations/456/access_tokens') {
      return Response.json({
        token: `synthetic-installation-token-${++minted}`,
        expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      }, { status: 201 });
    }
    return contentReply(call);
  });
  return { store, calls };
}

test('reads fixed private repo content using an RS256 GitHub App and scoped installation token', async () => {
  const { store, calls } = fixture(() => file());
  assert.deepEqual(await store.read(), { trip, version: versions[0] });
  assert.deepEqual(await store.read(), { trip, version: versions[0] });
  assert.equal(calls.length, 3);

  const [mint, ...reads] = calls;
  assert.equal(mint.url.origin, 'https://api.github.com');
  assert.equal(mint.method, 'POST');
  assert.deepEqual(mint.body, { repositories: [config.repo], permissions: { contents: 'write' } });
  const jwt = mint.headers.get('authorization').replace(/^Bearer /, '');
  const [header, payload, signature] = jwt.split('.');
  const jwtHeader = JSON.parse(Buffer.from(header, 'base64url'));
  const claims = JSON.parse(Buffer.from(payload, 'base64url'));
  const now = Math.floor(Date.now() / 1000);
  assert.equal(jwtHeader.alg, 'RS256');
  assert.equal(claims.iss, config.appId);
  assert.ok(claims.iat <= now && claims.iat >= now - 65);
  assert.ok(claims.exp > now && claims.exp <= now + 600);
  assert.equal(verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, 'base64url')), true);

  for (const read of reads) {
    assert.equal(read.url.origin, mint.url.origin);
    assert.equal(read.url.pathname, '/repos/example-owner/example-data/contents/data/example%20trip.json');
    assert.equal(read.url.searchParams.get('ref'), 'refs/heads/' + config.branch);
    assert.equal(read.headers.get('authorization'), 'Bearer synthetic-installation-token-1');
    assert.equal(read.redirect, 'manual');
  }
  assert.equal(mint.redirect, 'manual');
});

test('a save PUT uses the expected blob SHA and branch, and returns the new blob SHA', async () => {
  const updated = { ...trip, title: '更新示範' };
  const { store, calls } = fixture(({ method }) => {
    if (method === 'GET') return file();
    return Response.json({ content: { sha: versions[1] }, commit: { sha: versions[2] } });
  });

  const { version } = await store.read();
  assert.deepEqual(await store.save(updated, version), { trip: updated, version: versions[1] });
  const [,, write] = calls;
  assert.equal(write.method, 'PUT');
  assert.equal(write.url.pathname, calls[1].url.pathname);
  assert.equal(write.url.search, '');
  assert.equal(write.body.sha, version);
  assert.equal(write.body.branch, config.branch);
  assert.equal(write.headers.get('authorization'), 'Bearer synthetic-installation-token-1');
  assert.deepEqual(JSON.parse(Buffer.from(write.body.content, 'base64').toString('utf8')), updated);
  assert.ok(write.body.message);

  await assert.rejects(store.save(updated, undefined));
  await assert.rejects(store.save(updated, 'bogus'));
  assert.equal(calls.length, 3);
});

test('GitHub write conflicts preserve the current version without retrying the write', async () => {
  const { store, calls } = fixture(({ method }) => {
    if (method === 'GET') return file(versions[1]);
    return Response.json({ message: 'private error fixture' }, { status: 409 });
  });

  await assert.rejects(store.save(trip, versions[0]), { status: 409, code: 'version_conflict' });
  assert.equal(calls.filter(({ method }) => method === 'PUT').length, 1);
  assert.equal((await store.read()).version, versions[1]);
});

test('only one writer can replace a blob with the same expected version', async () => {
  let version = versions[0];
  let saved = trip;
  const { store } = fixture(({ method, body }) => {
    if (method === 'GET') return file(version, saved);
    if (body.sha !== version) return Response.json({}, { status: 409 });
    version = versions[1];
    saved = JSON.parse(Buffer.from(body.content, 'base64').toString('utf8'));
    return Response.json({ content: { sha: version } });
  });
  const original = await store.read();
  const results = await Promise.allSettled([
    store.save({ ...trip, title: 'First tab' }, original.version),
    store.save({ ...trip, title: 'Second tab' }, original.version),
  ]);
  const winners = results.filter(({ status }) => status === 'fulfilled');
  assert.equal(winners.length, 1);
  assert.deepEqual(await store.read(), winners[0].value);
  assert.equal(results.find(({ status }) => status === 'rejected').reason.code, 'version_conflict');
});

test('a rejected write maps to conflict only when a 422 is accompanied by a changed blob', async () => {
  for (const latest of [versions[0], versions[1]]) {
    const { store, calls } = fixture(({ method }) => method === 'PUT'
      ? Response.json({ message: 'private error fixture' }, { status: 422 })
      : file(latest));

    if (latest === versions[0]) {
      await assert.rejects(store.save(trip, versions[0]), (error) => error.status !== 409);
    } else {
      await assert.rejects(store.save(trip, versions[0]), { status: 409, code: 'version_conflict' });
    }
    assert.deepEqual(calls.map(({ method }) => method), ['POST', 'PUT', 'GET']);
  }
});

test('installation tokens refresh before expiry and once after a GitHub 401', async (t) => {
  let now = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => now);
  const { store, calls } = fixture(({ headers }) => {
    if (headers.get('authorization') === 'Bearer synthetic-installation-token-2') {
      return new Response(null, { status: 401 });
    }
    return file();
  });
  await store.read();
  now += 3_570_000;
  await store.read();
  await store.read();
  assert.deepEqual(calls.filter(({ method }) => method === 'GET').map(({ headers }) => headers.get('authorization')), [
    'Bearer synthetic-installation-token-1', 'Bearer synthetic-installation-token-2',
    'Bearer synthetic-installation-token-3', 'Bearer synthetic-installation-token-3',
  ]);
});

test('a lost write response leaves the result ambiguous and does not repeat the PUT', async () => {
  const { store, calls } = fixture(() => { throw new Error('lost synthetic response'); });
  await assert.rejects(store.save(trip, versions[0]));
  assert.deepEqual(calls.map(({ method }) => method), ['POST', 'PUT']);
});

test('a redirect from the configured repository is rejected without a second request', async () => {
  const { store, calls } = fixture(() => Response.redirect('https://elsewhere.example.test'));
  await assert.rejects(store.read(), /HTTP 302/);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].redirect, 'manual');
});

test('malformed GitHub reads are rejected and unsafe file targets are refused', async () => {
  for (const reply of [
    () => Response.json({ type: 'dir', sha: versions[0] }),
    () => file('not-a-blob-sha'),
    () => file(versions[0], { title: 'incomplete trip' }),
    () => Response.json({ type: 'file', encoding: 'base64', sha: versions[0], content: 'not base64!' }),
  ]) {
    await assert.rejects(fixture(reply).store.read());
  }
  for (const overrides of [{ path: '../trip.json' }, { path: 'data/../trip.json' }, { repo: '..' }]) {
    assert.throws(() => fixture(() => file(), overrides));
  }
});
