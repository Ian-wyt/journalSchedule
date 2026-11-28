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
  expect([403, 404]).toContain((await page.request.get('/schedule.md')).status());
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
