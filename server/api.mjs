import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { applyOperation, validateTrip } from '../shared/trip.mjs';
import { createAuth } from './auth.mjs';
import { createTokyoWeather } from './weather.mjs';

const maxBodyBytes = 64 * 1024;
const routes = new Map([
  ['/api/session', ['GET']],
  ['/api/login', ['POST']],
  ['/api/logout', ['POST']],
  ['/api/trip', ['GET', 'PATCH']],
  ['/api/weather', ['GET']],
]);

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: { ...headers, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}

function invalidRequest(message = 'Expected a JSON object.') {
  return new HttpError(400, 'invalid_request', message);
}

function versionConflict() {
  return new HttpError(409, 'version_conflict', 'The trip has changed. Reload it before saving.');
}

function requireSameOrigin(request, url, secureCookies) {
  const fetchSite = request.headers.get('sec-fetch-site');
  if (request.headers.get('origin') !== url.origin ||
      (fetchSite !== null && fetchSite !== 'same-origin') ||
      (secureCookies && url.protocol !== 'https:')) {
    throw new HttpError(403, 'forbidden', 'This request must come from the same origin.');
  }
}

async function readJson(request) {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json' || !request.body) throw invalidRequest();

  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBodyBytes) {
        await reader.cancel();
        throw invalidRequest('The request body is too large.');
      }
      text += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(text + decoder.decode());
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalidRequest();
    return body;
  } catch (error) {
    throw error instanceof HttpError ? error : invalidRequest();
  } finally {
    reader.releaseLock();
  }
}

function createLoginLimiter(rateLimit) {
  if (typeof rateLimit === 'function') return rateLimit;
  if (typeof rateLimit?.limit === 'function') {
    return async (key) => (await rateLimit.limit({ key })).success;
  }
  if (rateLimit !== undefined) throw new TypeError('Invalid login rate limiter.');

  const attempts = new Map();
  let resetAt = 0;
  let total = 0;
  return (key) => {
    const now = Date.now();
    if (now >= resetAt) {
      attempts.clear();
      total = 0;
      resetAt = now + 60_000;
    }
    const count = attempts.get(key) ?? 0;
    if (count >= 5 || total >= 30) return false;
    attempts.set(key, count + 1);
    total++;
    return true;
  };
}

function validatedSnapshot({ trip, version }) {
  if (typeof version !== 'string' || !version) throw new TypeError('Invalid store version.');
  return { trip: validateTrip(trip), version };
}

async function accessStore(action) {
  try {
    return validatedSnapshot(await action());
  } catch (error) {
    if (error?.status === 409 && ['conflict', 'version_conflict'].includes(error.code)) throw versionConflict();
    throw new HttpError(502, 'store_unavailable', 'Trip storage is temporarily unavailable.');
  }
}

function changeTrip(current, expectedVersion, operation) {
  const stale = current.version !== expectedVersion;
  const create = operation?.type === 'create';
  // Only a replay of an existing stable ID can succeed against a stale version.
  if (stale && (!create || !current.trip.items.some(({ id }) => id === operation.item?.id))) {
    throw versionConflict();
  }

  let nextTrip;
  try {
    nextTrip = applyOperation(current.trip, operation);
  } catch (error) {
    if (stale && error?.status === 409) throw versionConflict();
    if ([400, 403, 404, 409].includes(error?.status) && typeof error.code === 'string') {
      throw new HttpError(error.status, error.code, error.message);
    }
    throw error;
  }

  if (create && isDeepStrictEqual(nextTrip, current.trip)) return current.trip;
  if (stale) throw versionConflict();
  return validateTrip(nextTrip);
}

export function createApi({ store, accountsJson, sessionSecret, rateLimit, secureCookies = true, getWeather = createTokyoWeather() }) {
  const auth = createAuth({ accountsJson, sessionSecret, secureCookies });
  const allowLogin = createLoginLimiter(rateLimit);

  return async function api(request) {
    try {
      const url = new URL(request.url);
      const { pathname: path } = url;
      const methods = routes.get(path);
      if (!methods) throw new HttpError(404, 'not_found', 'API endpoint not found.');
      if (!methods.includes(request.method)) {
        return json({ code: 'method_not_allowed', message: 'Method not allowed.' }, 405, { Allow: methods.join(', ') });
      }

      if (request.method !== 'GET') requireSameOrigin(request, url, secureCookies);
      if (path === '/api/login') {
        const { username, password } = await readJson(request);
        if (typeof username !== 'string' || !username || username.length > 128 ||
            typeof password !== 'string' || !password || password.length > 1024) {
          throw invalidRequest('Enter a username and password.');
        }
        const key = `login:${createHash('sha256').update(username).digest('base64url')}`;
        if (await allowLogin(key) !== true) {
          throw new HttpError(429, 'rate_limited', 'Too many login attempts. Please try again later.');
        }
        const user = await auth.authenticate(username, password);
        if (!user) throw new HttpError(401, 'invalid_credentials', 'Invalid username or password.');
        return json({ user }, 200, { 'Set-Cookie': auth.sessionCookie(user.username) });
      }
      if (path === '/api/logout') {
        await readJson(request);
        return json({ user: null }, 200, { 'Set-Cookie': auth.clearCookie() });
      }

      const user = auth.readSession(request.headers.get('cookie'));
      if (path === '/api/session') return json({ user });
      if (!user) throw new HttpError(401, 'unauthenticated', 'Sign in to access the trip.');
      if (path === '/api/weather') {
        try {
          return json(await getWeather());
        } catch {
          throw new HttpError(502, 'weather_unavailable', 'Tokyo weather is temporarily unavailable.');
        }
      }
      if (request.method === 'GET') return json(await accessStore(() => store.read()));
      if (user.role !== 'owner') throw new HttpError(403, 'forbidden', 'Only the owner can edit the trip.');

      const { expectedVersion, operation } = await readJson(request);
      if (typeof expectedVersion !== 'string' || !expectedVersion ||
          !operation || typeof operation !== 'object' || Array.isArray(operation)) {
        throw invalidRequest('A version and trip operation are required.');
      }
      const current = await accessStore(() => store.read());
      const updated = changeTrip(current, expectedVersion, operation);
      if (updated === current.trip) return json(current);
      return json(await accessStore(() => store.save(updated, expectedVersion)));
    } catch (error) {
      const failure = error instanceof HttpError
        ? error
        : new HttpError(500, 'internal_error', 'The request could not be completed.');
      return json({ code: failure.code, message: failure.message }, failure.status);
    }
  };
}
