import { mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const appUrl = new URL(process.env.TRIP_APP_URL ?? '');
if (appUrl.protocol !== 'https:' || appUrl.pathname !== '/' || appUrl.username || appUrl.password || appUrl.search || appUrl.hash) {
  throw new Error('TRIP_APP_URL 須為完整的 HTTPS 應用首頁網址。');
}

const project = await realpath(new URL('../', import.meta.url));
const template = await readFile(join(project, 'pages', 'index.html'), 'utf8');
const placeholder = '__TRIP_APP_URL__';
if (template.split(placeholder).length !== 2) throw new Error('公開入口需要一個應用網址。');
const output = join(project, 'dist-pages');
const existingOutput = await realpath(output).catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (existingOutput && existingOutput !== output) throw new Error('發布目錄必須位於專案內。');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await writeFile(join(output, 'index.html'), template.replace(placeholder, appUrl.href));
