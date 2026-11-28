import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const appUrl = new URL(process.env.TRIP_APP_URL ?? '');
if (appUrl.protocol !== 'https:' || appUrl.pathname !== '/' || appUrl.username || appUrl.password || appUrl.search || appUrl.hash) {
  throw new Error('TRIP_APP_URL 須為完整的 HTTPS 應用首頁網址。');
}

const template = await readFile('pages/index.html', 'utf8');
const placeholder = '__TRIP_APP_URL__';
if (template.split(placeholder).length !== 2) throw new Error('公開入口需要一個應用網址。');
const output = 'dist-pages';
await mkdir(`${output}/images`, { recursive: true });
await copyFile('public/images/tokyo.webp', `${output}/images/tokyo.webp`);
await writeFile(`${output}/index.html`, template.replace(placeholder, appUrl.href));
