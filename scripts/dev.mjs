import { randomBytes } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApi } from '../server/api.mjs';
import { accountFor } from './accounts.mjs';
import { createFileStore } from './file-store.mjs';
import { importSchedule } from './import-schedule.mjs';

const argumentsList = process.argv.slice(2);
const fixtureMode = argumentsList.includes('--fixture');
const portIndex = argumentsList.indexOf('--port');
const port = portIndex === -1 ? 5173 : Number(argumentsList[portIndex + 1]);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('請提供有效的埠號。');

let dataFile = resolve('.local/itinerary.json');
if (fixtureMode) {
  dataFile = join(await mkdtemp(join(tmpdir(), 'trip-journal-preview-')), 'fixture.json');
  const fixture = await readFile('tests/fixtures/synthetic-schedule.md', 'utf8');
  await writeFile(dataFile, JSON.stringify(importSchedule(fixture, 2026)));
} else {
  try {
    await access(dataFile);
  } catch {
    throw new Error('找不到本機行程。請先執行 npm run import:schedule，或用 node scripts/dev.mjs --fixture 預覽。');
  }
}

const accounts = await Promise.all([
  accountFor('owner', 'owner', 'local-owner-demo'),
  accountFor('companion', 'viewer', 'local-viewer-demo'),
]);
const api = createApi({
  store: createFileStore(dataFile), accountsJson: JSON.stringify(accounts),
  sessionSecret: randomBytes(48).toString('base64url'),
  rateLimit: async () => true, secureCookies: false,
});
const origin = `http://127.0.0.1:${port}`;
const server = createHttpServer(async (request, response) => {
  if (!request.url.startsWith('/api/')) {
    vite.middlewares(request, response);
    return;
  }
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 65536) {
        response.writeHead(413).end();
        return;
      }
      chunks.push(chunk);
    }
    const headers = Object.entries(request.headers).flatMap(([key, value]) =>
      (Array.isArray(value) ? value : [value]).filter(Boolean).map((entry) => [key, entry]));
    const result = await api(new Request(`${origin}${request.url}`, {
      method: request.method, headers, body: size ? Buffer.concat(chunks) : undefined,
    }));
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  } catch (error) {
    console.error(error.message);
    response.writeHead(500, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ code: 'local_error', message: '本機伺服器暫時無法處理請求。' }));
  }
});
const vite = await createViteServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
server.listen(port, '127.0.0.1', () => console.log(`東京旅行手帳 ${origin}`));
