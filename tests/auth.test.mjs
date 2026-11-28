import assert from 'node:assert/strict';
import test from 'node:test';
import { createAuth, derivePasswordHash, parseAccounts } from '../server/auth.mjs';

const owner = {
  username: 'owner',
  role: 'owner',
  salt: 'c3ludGhldGljIG93bmVyIHNhbHQ',
  hash: 'KK_sM4jU9271jjOhA87OXiQ8dEcYiXtLKX2KTnqQKsE',
};
const sessionSecret = 'synthetic-only session signing fixture';
const publicOwner = { username: 'owner', role: 'owner' };

function auth(accounts = [owner], options = {}) {
  return createAuth({
    accountsJson: JSON.stringify(accounts),
    sessionSecret,
    ...options,
  });
}

test('the provisioning helper derives the native 100,000-round SHA-256 verifier', async () => {
  assert.equal(await derivePasswordHash('fake-owner-pass', owner.salt), owner.hash);
  await assert.rejects(derivePasswordHash('fake-owner-pass', 'not+base64'), TypeError);
});

test('deployment can validate account configuration before creating the API', () => {
  assert.doesNotThrow(() => parseAccounts(JSON.stringify([owner])));
  assert.throws(() => parseAccounts(JSON.stringify([owner, owner])), /account/i);
  assert.throws(() => parseAccounts('{"accounts":[]}'), /account/i);
});

test('credentials are verified without exposing verifier fields', async () => {
  const sessions = auth();
  assert.deepEqual(await sessions.authenticate('owner', 'fake-owner-pass'), publicOwner);
  assert.equal(await sessions.authenticate('owner', 'incorrect'), null);
  assert.equal(await sessions.authenticate('unknown', 'fake-owner-pass'), null);
});

test('a signed cookie expires and rejects tampering or duplicate cookie names', (t) => {
  const sessions = auth();
  const now = 1_800_000_000_000;
  const time = t.mock.method(Date, 'now', () => now);
  const setCookie = sessions.sessionCookie('owner');
  const [cookie] = setCookie.split(';');
  const [name, value] = cookie.split('=');

  assert.match(setCookie, /^__Host-[^=]+=/);
  assert.match(setCookie, /; Path=\//);
  assert.match(setCookie, /; Secure/);
  assert.match(setCookie, /; HttpOnly/);
  assert.match(setCookie, /; SameSite=Lax/);
  assert.equal(/; Domain=/i.test(setCookie), false);
  assert.deepEqual(sessions.readSession(`other=1; ${cookie}`), publicOwner);
  const changed = value[0] === 'a' ? 'b' : 'a';
  assert.equal(sessions.readSession(`${name}=${changed}${value.slice(1)}`), null);
  assert.equal(sessions.readSession(`${cookie}; ${cookie}`), null);
  assert.match(sessions.clearCookie(), new RegExp(`^${name}=;`));
  assert.match(sessions.clearCookie(), /; Max-Age=0/);
  const age = Number(/; Max-Age=(\d+)/.exec(setCookie)[1]);
  assert.ok(age > 0);
  time.mock.mockImplementation(() => now + age * 1000);
  assert.equal(sessions.readSession(cookie), null);
});

test('owner removal, role changes, hash changes, salt changes and key rotation revoke old sessions', () => {
  const cookie = auth().sessionCookie('owner').split(';')[0];
  for (const accounts of [
    [],
    [{ ...owner, role: 'viewer' }],
    [{ ...owner, hash: 'SIqwl-t5lAIjnnRGmWyQh-VXDUTf5wVCPnF_3GmfcPo' }],
    [{ ...owner, salt: 'cm90YXRlZCBzeW50aGV0aWMgc2FsdA' }],
  ]) {
    assert.equal(auth(accounts).readSession(cookie), null);
  }
  assert.equal(auth([owner], { sessionSecret: 'different synthetic fixture signing key' }).readSession(cookie), null);
});

test('insecure development cookies work locally and invalid account configuration fails closed', () => {
  const sessions = auth([owner], { secureCookies: false });
  const cookie = sessions.sessionCookie('owner');
  assert.doesNotMatch(cookie, /^__Host-|; Secure/);
  assert.deepEqual(sessions.readSession(cookie.split(';')[0]), publicOwner);

  for (const accounts of [
    [owner, { ...owner, username: 'second-owner' }],
    [owner, { ...owner, role: 'viewer' }],
    [{ ...owner, role: 'admin' }],
    [{ ...owner, hash: 'AQ' }],
  ]) {
    assert.throws(() => auth(accounts), /account/i);
  }
  assert.throws(() => auth([owner], { accountsJson: undefined }), /account/i);
  assert.throws(() => auth([owner], { sessionSecret: '' }), /secret/i);
});
