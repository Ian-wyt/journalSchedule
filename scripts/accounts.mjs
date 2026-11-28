import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { derivePasswordHash } from '../server/auth.mjs';

export async function accountFor(username, role, password) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(username ?? '')) throw new Error('帳號須使用 1–64 個英數字、點、底線或連字號。');
  if (!['owner', 'viewer'].includes(role)) throw new Error('角色須為 owner 或 viewer。');
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) throw new Error('密碼長度須介於 12 與 128 個字元。');
  const salt = randomBytes(16).toString('base64url');
  return { username, role, salt, hash: await derivePasswordHash(password, salt) };
}

async function readPassword() {
  if (!process.stdin.isTTY) {
    let input = '';
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) input += chunk;
    return input.replace(/\r?\n$/, '');
  }
  process.stderr.write('密碼（輸入時隱藏）\n');
  process.stdin.setEncoding('utf8');
  process.stdin.setRawMode(true);
  let input = '';
  try {
    for await (const chunk of process.stdin) {
      for (const character of chunk) {
        if (character === '\u0003') throw new Error('已取消密碼輸入。');
        if (character === '\r' || character === '\n') return input;
        if (character === '\b' || character === '\u007f') input = Array.from(input).slice(0, -1).join('');
        else if (character >= ' ') input += character;
      }
    }
    return input;
  } finally {
    process.stdin.setRawMode(false);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , username, role, mode] = process.argv;
  if (mode && mode !== '--generate') throw new Error('使用方式為 npm run account:hash -- <帳號> <owner|viewer> [--generate]');
  const password = mode === '--generate' ? randomBytes(24).toString('base64url') : await readPassword();
  const account = await accountFor(username, role, password);
  if (mode === '--generate') process.stderr.write(`產生的密碼（請存入密碼管理器）\n${password}\n`);
  process.stdout.write(`${JSON.stringify(account)}\n`);
}
