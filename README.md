# 東京旅行手帳

用 Vue 3 製作的唯讀旅遊手帳。旅伴開啟分享網址後，可以直接查看每日行程、東京天氣、航班摘要與行前備忘錄。頁面以手機瀏覽為優先，也適用於平板與電腦。

[開啟東京旅行手帳](https://ian-wyt.github.io/journalSchedule/)

- **每日行程**　依日期查看活動、交通、餐飲與備註。每天顯示東京天氣，12/16、12/17 加上河口湖，12/18 加上鎌倉。
- **航班摘要**　查看去回程的航班、機場、航廈及起降時間。
- **備忘錄**　查看換日幣、填 VJW、買旅遊險、填寫外交部出國申請與買 E-Sim 等行前確認項目。

天氣採東京當地日期，訪客開啟網頁時會向 Open-Meteo 取得最新資料。超出 16 天預報範圍的日期顯示「預報尚未發布」。[Open-Meteo](https://open-meteo.com/en/docs)

## 本機開發

使用 Node.js 22.12 以上版本。以下指令以測試資料啟動網站，網址為 `http://127.0.0.1:5173`。

```powershell
npm ci
node scripts/dev.mjs --fixture
```

要在本機查看自己的行程，將 `schedule.md` 放在專案根目錄後執行 `npm run import:schedule`，再執行 `npm run dev`。匯入預設使用 2026 年，輸出為 `.local/itinerary.json`。更新既有資料時，可指定另一個輸出檔，確認內容後再合併既有的 `checklist` 備忘項目。

```powershell
npm test
npm run test:browser
npm run build:pages -- --fixture
```

瀏覽器測試使用本機的 Google Chrome。Pages 測試建置使用範例行程，輸出至 `dist-pages/`。

## GitHub Pages 發布

GitHub Pages 的來源設為 **GitHub Actions**。推送 `main` 或手動執行 `Deploy travel journal to Pages` 時，工作流程會以 `production` 環境的 `TRIP_PAGES_DATA_JSON` 建置 Vue 網站與行程快照。

更新行程時，先修改私有資料庫中的 `itinerary.json`。使用已登入且具備資料讀取與網站環境 Secret 寫入權限的 `gh`，同步新快照並重新發布。

```powershell
node scripts/sync-pages-data.mjs Ian-wyt/journalSchedule-data Ian-wyt/journalSchedule
gh workflow run pages.yml --ref main --repo Ian-wyt/journalSchedule
```

私有資料庫保留原始 JSON。發布成品包含網頁可見的行程快照，知道網址的訪客都可以讀取這些內容。
