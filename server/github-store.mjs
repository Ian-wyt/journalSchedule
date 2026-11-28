import { Buffer } from 'node:buffer';
import { createPrivateKey, sign } from 'node:crypto';
import { validateTrip } from '../shared/trip.mjs';

const github = 'https://api.github.com';
const maxFileBytes = 1024 * 1024;
const isBlobSha = (value) => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);

function githubFailure(action, status) {
  return new Error(`GitHub ${action} failed (HTTP ${status}).`);
}

function versionConflict() {
  return Object.assign(new Error('The expected GitHub blob has changed.'), {
    status: 409, code: 'version_conflict',
  });
}

function installationJwt(appId, key) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'RS256', typ: 'JWT' });
  const claims = encode({ iss: String(appId), iat: now - 60, exp: now + 9 * 60 });
  const payload = `${header}.${claims}`;
  const signature = sign('RSA-SHA256', Buffer.from(payload), key).toString('base64url');
  return `${payload}.${signature}`;
}

export function createGitHubStore({ owner, repo, branch, path, appId, installationId, privateKey }, fetchImpl = globalThis.fetch) {
  const segments = typeof path === 'string' ? path.split('/') : [];
  if (typeof owner !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(owner) ||
      typeof repo !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(repo) || repo === '.' || repo === '..' ||
      typeof branch !== 'string' || !branch || branch.startsWith('refs/') || /[\s\p{Cc}]/u.test(branch) ||
      !segments.length || segments.some((part) => !part || part === '.' || part === '..' || /[\\\p{Cc}]/u.test(part)) ||
      !['number', 'string'].includes(typeof appId) || !/^[A-Za-z0-9]+$/.test(String(appId)) ||
      !/^[1-9][0-9]*$/.test(String(installationId)) ||
      typeof privateKey !== 'string' || !privateKey || typeof fetchImpl !== 'function') {
    throw new TypeError('Invalid GitHub store configuration.');
  }
  const key = createPrivateKey(privateKey.replace(/\\n/g, '\n'));
  if (key.asymmetricKeyType !== 'rsa') throw new TypeError('The GitHub App private key must be RSA.');

  const fileUrl = `${github}/repos/${owner}/${repo}/contents/${segments.map(encodeURIComponent).join('/')}`;
  const readUrl = new URL(fileUrl);
  readUrl.searchParams.set('ref', `refs/heads/${branch}`);
  const tokenUrl = `${github}/app/installations/${installationId}/access_tokens`;
  let cachedToken;

  function githubRequest(url, method, token, body) {
    return fetchImpl(url, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2026-03-10',
        'User-Agent': 'journal-schedule',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
  }

  async function installationToken() {
    if (cachedToken?.expiresAt > Date.now() + 60_000) return cachedToken;

    const response = await githubRequest(tokenUrl, 'POST', installationJwt(appId, key), {
      repositories: [repo],
      permissions: { contents: 'write' },
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw githubFailure('installation authentication', response.status);
    }
    const { token, expires_at } = await response.json();
    const expiresAt = Date.parse(expires_at);
    if (typeof token !== 'string' || !token || !(expiresAt > Date.now())) {
      throw new Error('Invalid GitHub installation token response.');
    }
    // Workers share the token data across requests. Each refresh uses its own request context.
    return (cachedToken = { token, expiresAt });
  }

  async function contentsRequest(url, method, body) {
    const credential = await installationToken();
    const response = await githubRequest(url, method, credential.token, body);
    if (response.status !== 401) return response;

    await response.body?.cancel();
    if (cachedToken === credential) cachedToken = undefined;
    const refreshed = await installationToken();
    return githubRequest(url, method, refreshed.token, body);
  }

  async function read() {
    const response = await contentsRequest(readUrl.href, 'GET');
    if (!response.ok) {
      await response.body?.cancel();
      throw githubFailure('trip read', response.status);
    }
    const { type, sha, encoding, content } = await response.json();
    if (type !== 'file' || !isBlobSha(sha) || encoding !== 'base64' || typeof content !== 'string') {
      throw new Error('Invalid GitHub trip file response.');
    }

    const encoded = content.replace(/[\r\n]/g, '');
    const bytes = Buffer.from(encoded, 'base64');
    if (bytes.length > maxFileBytes || bytes.toString('base64') !== encoded) {
      throw new Error('Invalid GitHub trip file content.');
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { trip: validateTrip(JSON.parse(text)), version: sha };
  }

  async function save(trip, expectedVersion) {
    if (!isBlobSha(expectedVersion)) throw new TypeError('Expected a GitHub blob SHA.');

    const validated = validateTrip(trip);
    const bytes = Buffer.from(`${JSON.stringify(validated, null, 2)}\n`, 'utf8');
    if (bytes.length > maxFileBytes) throw new Error('The trip exceeds GitHub’s 1 MiB content limit for this store.');
    const response = await contentsRequest(fileUrl, 'PUT', {
      message: 'Update trip itinerary',
      content: bytes.toString('base64'),
      sha: expectedVersion,
      branch,
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      if (response.status === 409 || (response.status === 422 && (await read()).version !== expectedVersion)) {
        throw versionConflict();
      }
      throw githubFailure('trip update', response.status);
    }

    const { content } = await response.json();
    if (!isBlobSha(content?.sha)) throw new Error('Invalid GitHub trip update response.');
    return { trip: validated, version: content.sha };
  }

  return { read, save };
}
