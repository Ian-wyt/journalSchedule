import { writeFile } from 'node:fs/promises';
import { createGitHubStore } from '../server/github-store.mjs';

const required = [
  'TRIP_GITHUB_APP_ID', 'TRIP_GITHUB_INSTALLATION_ID',
  'TRIP_GITHUB_PRIVATE_KEY', 'TRIP_DATA_OWNER', 'TRIP_DATA_REPO',
];
const secrets = Object.fromEntries(required.map((key) => {
  const value = process.env[key];
  if (!value?.trim()) throw new Error(`缺少部署設定 ${key}`);
  return [key, value];
}));
try {
  createGitHubStore({
    owner: secrets.TRIP_DATA_OWNER, repo: secrets.TRIP_DATA_REPO, branch: 'main', path: 'itinerary.json',
    appId: secrets.TRIP_GITHUB_APP_ID, installationId: secrets.TRIP_GITHUB_INSTALLATION_ID,
    privateKey: secrets.TRIP_GITHUB_PRIVATE_KEY,
  });
} catch {
  throw new Error('GitHub App 私鑰或安裝設定無效。');
}
if (process.argv.length !== 3) throw new Error('請提供暫存秘密檔的路徑。');
await writeFile(process.argv[2], JSON.stringify(secrets), { mode: 0o600, flag: 'wx' });
