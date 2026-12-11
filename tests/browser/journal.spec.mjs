import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, unlink, rmdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { expect, test } from '@playwright/test';

async function openJournal(page) {
  await page.goto('/');
  await expect(page.getByRole('tabpanel', { name: '每日行程' })).toBeVisible();
}

test('免登入開啟手帳，行程和備忘錄都只有查看操作', async ({ page }) => {
  await openJournal(page);
  await expect(page.getByRole('button', { name: /登入|登出|新增項目|編輯|刪除/ })).toHaveCount(0);
  await page.getByRole('tab', { name: '航班摘要' }).click();
  await expect(page.getByRole('heading', { name: 'EX101' })).toBeVisible();
  await page.getByRole('tab', { name: '備忘錄' }).click();
  await expect(page.getByRole('heading', { name: '換日幣' })).toBeVisible();
  await expect(page.getByRole('button', { name: /新增項目|編輯|刪除/ })).toHaveCount(0);
  expect((await page.request.get('/api/trip')).status()).toBe(200);
  expect((await page.request.patch('/api/trip', { data: { operation: { type: 'update' } } })).status()).toBe(405);
  expect((await page.request.post('/api/login')).status()).toBe(404);
  expect(await page.context().cookies()).toEqual([]);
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

test('手機及平板能操作日期導航並讀取長備註', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openJournal(page);
  await page.getByRole('button', { name: /5月3日/ }).click();
  await expect(page.getByText('車站 -> 轉搭電車 -> 公園南門', { exact: true })).toBeVisible();
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const viewport = await page.evaluate(() => ({ width: innerWidth, documentWidth: document.documentElement.scrollWidth }));
    expect(viewport.documentWidth).toBeLessThanOrEqual(viewport.width);
    await expect(page.getByText('車站 -> 轉搭電車 -> 公園南門', { exact: true })).toBeVisible();
  }
});

test('行程與個別備選地點的圖釘會開啟各自的 Google 地圖', async ({ page, context }) => {
  const parkMap = 'https://maps.app.goo.gl/park-example';
  const marketMap = 'https://maps.app.goo.gl/market-example';
  await context.route('https://maps.app.goo.gl/**', (route) => route.fulfill({ body: 'Google Maps test' }));
  await page.route('**/api/trip', async (route) => {
    const { trip } = await (await route.fetch()).json();
    const items = trip.items.map((item) => {
      if (item.title === '車站散步') return { ...item, mapUrl: parkMap };
      if (item.title === '午餐') return { ...item, options: ['河畔食堂', { title: '市場亭', mapUrl: marketMap, notes: '這間比較順路' }] };
      return item;
    });
    await route.fulfill({ json: { trip: { ...trip, items } } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await openJournal(page);

  for (const [title, url, day] of [['車站散步', parkMap, '5月2日'], ['市場亭', marketMap, '5月3日']]) {
    await page.getByRole('button', { name: new RegExp(day) }).click();
    const link = page.getByRole('link', { name: `在 Google 地圖開啟 ${title}`, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', url);
    const popupPromise = page.waitForEvent('popup');
    await link.click();
    const popup = await popupPromise;
    await expect(popup).toHaveURL(url);
    await popup.close();
  }
  await expect(page.getByText('河畔食堂', { exact: true })).toBeVisible();
  await expect(page.getByText('這間比較順路', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /在 Google 地圖開啟/ })).toHaveCount(1);
});

test('最後一天後可切換到補充店家，空的行前清單會隱藏', async ({ page }) => {
  const shopMap = 'https://maps.app.goo.gl/bookshop';
  await page.route('**/api/trip', async (route) => {
    const { trip } = await (await route.fetch()).json();
    const supplements = [{ id: 'shinjuku', title: '新宿逛街', places: [{ title: '新宿書店', mapUrl: shopMap }] }];
    await route.fulfill({ json: { trip: { ...trip, checklist: [], supplements } } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await openJournal(page);

  const dates = page.getByRole('navigation', { name: '行程日期' }).getByRole('button');
  await expect(dates.nth(2)).toHaveAccessibleName(/5月4日/);
  await expect(dates.last()).toHaveAccessibleName('補充');
  await expect(page.getByText('共 3 天')).toBeVisible();
  await expect(page.getByRole('tab', { name: '備忘錄' })).toHaveCount(0);
  await dates.last().click();
  await expect(dates.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: '新宿逛街' })).toBeVisible();
  await expect(page.getByRole('link', { name: '在 Google 地圖開啟 新宿書店' })).toHaveAttribute('href', shopMap);
  await expect(page.locator('.day-weather, .timeline')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await dates.nth(2).click();
  await expect(page.getByText('買明信片', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '新宿逛街' })).toHaveCount(0);
  const itinerary = page.getByRole('tab', { name: '每日行程' });
  await itinerary.focus();
  await page.keyboard.press('End');
  await expect(page.getByRole('tabpanel', { name: '航班摘要' })).toBeVisible();
});

test('每日天氣跟著日期切換，預報未發布的日期保留行程', async ({ page }) => {
  const days = Array.from({ length: 16 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 3, 18 + index)).toISOString().slice(0, 10),
    ...(index === 15 ? { code: 61, high: 18, low: 12, rainChance: 80 } : { code: 0, high: 24, low: 15, rainChance: 0 }),
  }));
  await page.route('**/api/weather', (route) => route.fulfill({ json: {
    today: '2026-04-18', days,
  } }));
  await openJournal(page);
  const weather = page.getByRole('region', { name: '東京', exact: true });
  await expect(weather.getByText('晴朗')).toBeVisible();
  await expect(weather.getByText('0%', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /5月3日/ }).click();
  await expect(weather.getByText('小雨')).toBeVisible();
  await expect(weather.getByText('80%', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /5月4日/ }).click();
  await expect(weather.getByText('預報尚未發布')).toBeVisible();
  await expect(page.getByText('買明信片', { exact: true })).toBeVisible();
});

test('指定日期顯示目的地預報，目的地讀取失敗時仍顯示東京預報', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/trip', async (route) => {
    const { trip } = await (await route.fetch()).json();
    await route.fulfill({ json: { trip: { ...trip, startDate: '2026-12-16', endDate: '2026-12-19', items: [] } } });
  });
  const today = '2026-12-16';
  await page.route('**/api/weather', (route) => route.fulfill({ json: {
    today, days: [{ date: today, code: 0, high: 13, low: 5, rainChance: 0 }],
  } }));
  await page.route('**/api/weather?location=kawaguchiko', (route) => route.fulfill({ json: {
    today, days: [today, '2026-12-17'].map((date) => ({ date, code: 71, high: 4, low: -3, rainChance: 80 })),
  } }));
  await page.route('**/api/weather?location=kamakura', (route) => route.fulfill({ status: 502 }));
  await openJournal(page);

  const tokyo = page.getByRole('region', { name: '東京', exact: true });
  const lake = page.getByRole('region', { name: '河口湖', exact: true });
  const kamakura = page.getByRole('region', { name: '鎌倉', exact: true });
  await expect(tokyo.getByText('晴朗')).toBeVisible();
  await expect(lake.getByText('降雪')).toBeVisible();
  await page.getByRole('button', { name: /12月17日/ }).click();
  await expect(lake.getByText('-3°C')).toBeVisible();
  await page.getByRole('button', { name: /12月18日/ }).click();
  await expect(lake).toHaveCount(0);
  await expect(kamakura.getByText('暫時無法取得預報')).toBeVisible();
  await expect(tokyo.getByText('預報尚未發布')).toBeVisible();
  await page.getByRole('button', { name: /12月19日/ }).click();
  await expect(page.locator('.day-weather')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('頁面持續開啟時，進入預報範圍的日期會自動更新', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-04-16T23:50:00+09:00') });
  let attempts = 0;
  await page.route('**/api/weather', (route) => route.fulfill({ json: ++attempts === 1
    ? { today: '2026-04-16', days: [] }
    : { today: '2026-04-17', days: [{ date: '2026-05-02', code: 0, high: 24, low: 15, rainChance: 0 }] },
  }));
  await openJournal(page);
  const weather = page.getByRole('region', { name: '東京', exact: true });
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
  await openJournal(page);
  const weather = page.getByRole('region', { name: '東京', exact: true });
  await expect(weather.getByText('暫時無法取得預報')).toBeVisible();
  await page.getByRole('button', { name: /5月3日/ }).click();
  await expect(page.getByText('車站 -> 轉搭電車 -> 公園南門', { exact: true })).toBeVisible();
  await weather.getByRole('button', { name: '重試' }).click();
  await expect(weather.getByText('小雨')).toBeVisible();
});

test('三個分頁只顯示所選內容，日期按鈕與頁面使用同一字型', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openJournal(page);
  const itinerary = page.getByRole('tab', { name: '每日行程' });
  await expect(page.getByText('東京旅行手帳', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /前一天|後一天/ })).toHaveCount(0);
  await page.getByRole('button', { name: /5月3日/ }).click();
  const font = (locator) => locator.evaluate((el) => getComputedStyle(el).fontFamily);
  expect(await font(itinerary)).toMatch(/^"?IBM Plex Sans JP/);
  expect(await font(page.getByRole('heading', { name: '每日行程' }))).toBe(await font(itinerary));
  expect(await font(page.getByRole('button', { name: /5月3日/ }))).toBe(await font(itinerary));

  await itinerary.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tabpanel', { name: '航班摘要' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '每日行程' })).toBeHidden();
  await page.keyboard.press('End');
  const checklist = page.getByRole('tabpanel', { name: '備忘錄' });
  await expect(checklist).toBeVisible();
  for (const title of ['換日幣', '填VJW', '買旅遊險', '填寫外交部出國申請', '買E-Sim']) {
    await expect(checklist.getByRole('heading', { name: title, exact: true })).toBeVisible();
  }
  await expect(checklist.getByText('未完成', { exact: true })).toHaveCount(5);
  await expect(checklist.getByRole('button', { name: '新增項目' })).toHaveCount(0);
  await itinerary.click();
  await expect(page.getByRole('button', { name: /5月3日/ })).toHaveAttribute('aria-pressed', 'true');
});
