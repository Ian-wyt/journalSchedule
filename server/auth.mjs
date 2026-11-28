import { Buffer } from 'node:buffer';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const iterations = 100_000;
const verifierBytes = 32;
const sessionSeconds = 24 * 60 * 60;
const dummySalt = Buffer.alloc(16).toString('base64url');
const dummyVerifier = Buffer.alloc(verifierBytes);

function decodeBase64url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const bytes = Buffer.from(value, 'base64url');
  return bytes.toString('base64url') === value ? bytes : null;
}

export async function derivePasswordHash(password, salt) {
  const saltBytes = decodeBase64url(salt);
  if (typeof password !== 'string' || !saltBytes) {
    throw new TypeError('Expected a password string and a base64url salt.');
  }

  const passwordBytes = Buffer.from(password, 'utf8');
  const key = await crypto.subtle.importKey('raw', passwordBytes, 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations },
    key,
    verifierBytes * 8,
  );
  return Buffer.from(bits).toString('base64url');
}

export function parseAccounts(accountsJson) {
  let rows;
  try {
    rows = JSON.parse(accountsJson);
  } catch {
    throw new TypeError('Invalid account configuration.');
  }
  if (!Array.isArray(rows)) throw new TypeError('Invalid account configuration.');

  const accounts = new Map();
  let ownerConfigured = false;
  for (const row of rows) {
    const { username, role, salt, hash } = row ?? {};
    const verifier = decodeBase64url(hash);
    if (typeof username !== 'string' || !username || username.length > 128 || username.trim() !== username ||
        accounts.has(username) || !['owner', 'viewer'].includes(role) ||
        (role === 'owner' && ownerConfigured) || !decodeBase64url(salt) ||
        verifier?.length !== verifierBytes) {
      throw new TypeError('Invalid account configuration.');
    }
    if (role === 'owner') ownerConfigured = true;
    accounts.set(username, {
      user: { username, role },
      salt,
      verifier,
      sessionBinding: JSON.stringify([username, role, salt, hash]),
    });
  }
  return accounts;
}

export function createAuth({ accountsJson, sessionSecret, secureCookies = true }) {
  if (typeof sessionSecret !== 'string' || Buffer.byteLength(sessionSecret) < 32) {
    throw new TypeError('The session secret must contain at least 32 bytes.');
  }
  const accounts = parseAccounts(accountsJson);
  const cookieName = secureCookies ? '__Host-journal_session' : 'journal_session';
  const attributes = `Path=/; HttpOnly; SameSite=Lax${secureCookies ? '; Secure' : ''}`;

  function signature(account, payload) {
    return createHmac('sha256', sessionSecret)
      .update('journal-session-v1.')
      .update(payload)
      .update('.')
      .update(account.sessionBinding)
      .digest();
  }

  return {
    async authenticate(username, password) {
      const account = accounts.get(username);
      const hash = await derivePasswordHash(password, account?.salt ?? dummySalt);
      const matches = timingSafeEqual(Buffer.from(hash, 'base64url'), account?.verifier ?? dummyVerifier);
      return matches && account ? { ...account.user } : null;
    },

    sessionCookie(username) {
      const account = accounts.get(username);
      const expires = Math.floor(Date.now() / 1000) + sessionSeconds;
      const nonce = randomBytes(16).toString('base64url');
      const payload = Buffer.from(JSON.stringify([username, expires, nonce])).toString('base64url');
      return `${cookieName}=${payload}.${signature(account, payload).toString('base64url')}; ${attributes}; Max-Age=${sessionSeconds}`;
    },

    readSession(cookieHeader) {
      const matches = (cookieHeader ?? '').split(';').map((part) => part.trim())
        .filter((part) => part.startsWith(`${cookieName}=`));
      if (matches.length !== 1 || matches[0].length > 2048) return null;

      const parts = matches[0].slice(cookieName.length + 1).split('.');
      if (parts.length !== 2) return null;
      const [payload, mac] = parts;
      const data = decodeBase64url(payload);
      const provided = decodeBase64url(mac);
      if (!data || provided?.length !== verifierBytes) return null;
      let claims;
      try {
        claims = JSON.parse(data.toString('utf8'));
      } catch {
        return null;
      }
      if (!Array.isArray(claims)) return null;
      const [username, expires] = claims;
      const account = accounts.get(username);
      if (!account || !Number.isSafeInteger(expires) || expires <= Math.floor(Date.now() / 1000) ||
          !timingSafeEqual(provided, signature(account, payload))) return null;
      return { ...account.user };
    },

    clearCookie() {
      return `${cookieName}=; ${attributes}; Max-Age=0`;
    },
  };
}
