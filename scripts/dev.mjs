import { createServer as createHttpServer } from 'node:http';
import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApi } from '../server/api.mjs';
import { createFileStore } from './file-store.mjs';
import { importSchedule } from './import-schedule.mjs';

const argumentsList = process.argv.slice(2);
const fixtureMode = argumentsList.includes('--fixture');
const portIndex = argumentsList.indexOf('--port');
const port = portIndex === -1 ? 5173 : Number(argumentsList[portIndex + 1]);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('請提供有效的埠號。');

let store;
if (fixtureMode) {
  const fixture = await readFile('tests/fixtures/synthetic-schedule.md', 'utf8');
  const trip = importSchedule(fixture, 2026);
  store = { read: async () => trip };
} else {
  const dataFile = resolve('.local/itinerary.json');
  try {
    await access(dataFile);
  } catch {
    throw new Error('找不到本機行程。請先執行 npm run import:schedule，或用 node scripts/dev.mjs --fixture 預覽。');
  }
  store = createFileStore(dataFile);
}

const api = createApi({ store });
const origin = `http://127.0.0.1:${port}`;
const server = createHttpServer(async (request, response) => {
  if (!request.url.startsWith('/api/')) {
    vite.middlewares(request, response);
    return;
  }
  try {
    request.resume();
    const result = await api(new Request(`${origin}${request.url}`, { method: request.method }));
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
