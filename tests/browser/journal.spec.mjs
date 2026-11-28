import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, unlink, rmdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { expect, test } from '@playwright/test';

async function login(page, username, password) {
  await page.goto('/');
  await page.getByLabel('帳號').fill(username);
  await page.getByLabel('密碼').fill(password);
  await page.getByRole('button', { name: '登入', exact: true }).click();
  await expect(page.getByRole('heading', { name: '每日行程' })).toBeVisible();
}

test('訪客須登入，旅伴只能查看行程與航班', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '登入旅行手帳' })).toBeVisible();
  expect((await page.request.get('/api/trip')).status()).toBe(401);
  if (existsSync('schedule.md')) expect((await page.request.get('/schedule.md')).status()).toBe(403);
  await login(page, 'companion', 'local-viewer-demo');
  await expect(page.getByRole('heading', { name: '航班摘要' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'EX101' })).toBeVisible();
  await expect(page.getByRole('button', { name: '新增項目' })).toHaveCount(0);
  const forbidden = await page.request.patch('/api/trip', {
    headers: { Origin: new URL(page.url()).origin },
    data: { expectedVersion: 'old', operation: { type: 'delete', id: 'flight-outbound' } },
  });
  expect(forbidden.status()).toBe(403);
  await page.getByRole('button', { name: '登出' }).click();
  await expect(page.getByRole('heading', { name: '登入旅行手帳' })).toBeVisible();
  expect((await page.request.get('/api/trip')).status()).toBe(401);
});

test('本機預覽也禁止透過靜態檔路徑讀取私有資料', async ({ request }) => {
  await mkdir('.local', { recursive: true });
  const folder = await mkdtemp(join('.local', 'privacy-test-'));
  const file = join(folder, 'private-test.json');
  await writeFile(file, '{"title":"synthetic private test"}');
  try {
    const response = await request.get(`/.local/${basename(folder)}/private-test.json`);
    expect(response.status()).toBe(403);
  } finally {
    await unlink(file);
    await rmdir(folder);
  }
});

test('擁有者可以管理一般行程，旅伴重新整理就能看見更新', async ({ browser, page }) => {
  const origin = 'http://127.0.0.1:4174';
  const viewerContext = await browser.newContext({ baseURL: origin });
  const viewer = await viewerContext.newPage();
  try {
    await login(page, 'owner', 'local-owner-demo');
    await login(viewer, 'companion', 'local-viewer-demo');
    await expect(page.getByRole('button', { name: '編輯 去程航班' })).toHaveCount(0);

    await page.getByRole('button', { name: '新增項目', exact: true }).click();
    await page.getByLabel('項目名稱').fill('河畔咖啡');
    await page.getByRole('button', { name: '儲存項目' }).click();
    await expect(page.getByText('河畔咖啡', { exact: true })).toBeVisible();
    await viewer.reload();
    await expect(viewer.getByText('河畔咖啡', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: '編輯 河畔咖啡' }).click();
    await page.getByLabel('項目名稱').fill('河畔散步');
    await page.getByRole('button', { name: '儲存項目' }).click();
    await expect(page.getByText('河畔散步', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: '刪除 河畔散步' }).click();
    await page.getByRole('button', { name: '取消', exact: true }).click();
    await expect(page.getByText('河畔散步', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '刪除 河畔散步' }).click();
    await page.getByRole('button', { name: '確認刪除' }).click();
    await expect(page.getByText('河畔散步', { exact: true })).toHaveCount(0);

    const snapshot = await (await page.request.get('/api/trip')).json();
    const flightAttempt = await page.request.patch('/api/trip', {
      headers: { Origin: origin },
      data: { expectedVersion: snapshot.version, operation: { type: 'delete', id: 'flight-outbound' } },
    });
    expect(flightAttempt.status()).toBe(403);
    await expect(page.getByRole('heading', { name: 'EX101' })).toBeVisible();
  } finally {
    await viewerContext.close();
  }
});

test('手機及平板能操作日期導航並讀取長備註', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'companion', 'local-viewer-demo');
  await page.getByRole('button', { name: '後一天' }).click();
  await expect(page.getByText('車站 -> 轉搭電車 -> 公園南門', { exact: true })).toBeVisible();
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const viewport = await page.evaluate(() => ({ width: innerWidth, documentWidth: document.documentElement.scrollWidth }));
    expect(viewport.documentWidth).toBeLessThanOrEqual(viewport.width);
    await expect(page.getByText('車站 -> 轉搭電車 -> 公園南門', { exact: true })).toBeVisible();
  }
});

test('每日天氣跟著日期切換，預報未發布的日期保留行程', async ({ page }) => {
  const days = Array.from({ length: 16 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 3, 18 + index)).toISOString().slice(0, 10),
    ...(index === 15 ? { code: 61, high: 18, low: 12, rainChance: 80 } : { code: 0, high: 24, low: 15, rainChance: 0 }),
  }));
  await page.route('**/api/weather', (route) => route.fulfill({ json: {
    today: '2026-04-18', days,
  } }));
  await login(page, 'companion', 'local-viewer-demo');
  const weather = page.getByRole('region', { name: '東京氣象' });
  await expect(weather.getByText('晴朗')).toBeVisible();
  await expect(weather.getByText('0%', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '後一天' }).click();
  await expect(weather.getByText('小雨')).toBeVisible();
  await expect(weather.getByText('80%', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '後一天' }).click();
  await expect(weather.getByText('預報尚未發布')).toBeVisible();
  await expect(page.getByText('買明信片', { exact: true })).toBeVisible();
});

test('頁面持續開啟時，進入預報範圍的日期會自動更新', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-04-16T23:50:00+09:00') });
  let attempts = 0;
  await page.route('**/api/weather', (route) => route.fulfill({ json: ++attempts === 1
    ? { today: '2026-04-16', days: [] }
    : { today: '2026-04-17', days: [{ date: '2026-05-02', code: 0, high: 24, low: 15, rainChance: 0 }] },
  }));
  await login(page, 'companion', 'local-viewer-demo');
  const weather = page.getByRole('region', { name: '東京氣象' });
  await expect(weather.getByText('預報尚未發布')).toBeVisible();
  let navigations = 0;
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) navigations++; });
  await page.clock.fastForward(31 * 60_000);
  await expect(weather.getByText('晴朗')).toBeVisible();
  expect(navigations).toBe(0);
});

test('天氣服務失敗時仍可切換行程，重試後可看到預報', async ({ page }) => {
  let attempts = 0;
  await page.route('**/api/weather', (route) => {
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 502, json: { code: 'weather_unavailable' } })
      : route.fulfill({ json: { today: '2026-05-03', days: [
        { date: '2026-05-03', code: 61, high: 18, low: 12, rainChance: 80 },
      ] } });
  });
  await login(page, 'companion', 'local-viewer-demo');
  const weather = page.getByRole('region', { name: '東京氣象' });
  await expect(weather.getByText('暫時無法取得預報')).toBeVisible();
  await page.getByRole('button', { name: '後一天' }).click();
  await expect(page.getByText('車站 -> 轉搭電車 -> 公園南門', { exact: true })).toBeVisible();
  await weather.getByRole('button', { name: '重試' }).click();
  await expect(weather.getByText('小雨')).toBeVisible();
});
