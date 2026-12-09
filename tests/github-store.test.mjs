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
const version = 'a'.repeat(40);

function file(value = trip) {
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
  assert.deepEqual(await store.read(), trip);
  assert.deepEqual(await store.read(), trip);
  assert.equal(calls.length, 3);

  const [mint, ...reads] = calls;
  assert.equal(mint.url.origin, 'https://api.github.com');
  assert.equal(mint.method, 'POST');
  assert.deepEqual(mint.body, { repositories: [config.repo], permissions: { contents: 'read' } });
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

test('a redirect from the configured repository is rejected without a second request', async () => {
  const { store, calls } = fixture(() => Response.redirect('https://elsewhere.example.test'));
  await assert.rejects(store.read(), /HTTP 302/);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].redirect, 'manual');
});

test('malformed GitHub reads are rejected and unsafe file targets are refused', async () => {
  for (const reply of [
    () => Response.json({ type: 'dir', sha: version }),
    () => file('not-a-blob-sha'),
    () => file({ title: 'incomplete trip' }),
    () => Response.json({ type: 'file', encoding: 'base64', sha: version, content: 'not base64!' }),
  ]) {
    await assert.rejects(fixture(reply).store.read());
  }
  for (const overrides of [{ path: '../trip.json' }, { path: 'data/../trip.json' }, { repo: '..' }]) {
    assert.throws(() => fixture(() => file(), overrides));
  }
});
