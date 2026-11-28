# 東京旅行手帳 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**目標**　讓旅伴以預先配置的帳號查看同一份行程，讓擁有者從手機新增、編輯和刪除日程。

**架構**　GitHub Pages 提供公開分享入口。Cloudflare Worker 在同一個 HTTPS 網域提供 Vue 3 登入、行程和 API。Worker 以 GitHub App 讀寫獨立 Private 儲存庫內的行程 JSON。

**技術**　Vue 3、Vite 7、Node.js 22.12+、Wrangler 4、GitHub Actions、Node 測試與瀏覽器驗收。

**設計**　[東京旅行手帳設計](../specs/2026-11-28-journal-schedule-design.md)

## 共通限制

- 真實 `schedule.md` 與匯入後的 JSON 只保留於本機及私有資料儲存庫。公開 Git 歷史、測試資料、CI 輸出、前端與 Worker 靜態資產使用虛構資料。
- 行程以 JSON 檔案保存。Worker 每次讀取都驗證登入，每次寫入都驗證擁有者角色與客戶端看到的檔案版本。
- 帳號由 GitHub Actions `production` 的 `TRIP_ACCOUNTS` 管理。設定包含帳號、角色及個別加鹽的密碼雜湊。登入頁無註冊或自助重設密碼。
- 介面使用繁體中文、日系奶油色與咖啡色旅行手帳風格。手機優先，平板及桌面以日期導航和日程並列。
- 初始匯入暫依原稿星期推定為 2026 年，匯入工具顯式接收年份。一般日程可在旅期內換日，超過旅程日期時拒絕寫入。航班唯讀，包含擁有者在內的帳號都無法新增、修改或刪除航班。

## 驗證重點

- 原稿的未定時間、條件式備選與雙端航班時間要能完整匯入，之後的編輯須保留未動欄位。
- 密碼或角色異動後，原本有效的 Cookie 必須失效。未知帳號與錯誤密碼使用同一錯誤訊息。
- 旅伴直接請求所有異動操作都被拒絕。擁有者送出航班異動和匿名請求直接讀取行程也被拒絕。
- 雙分頁修改和成功回應途中遺失時，要保留已提交資料及當前草稿。重試同一新增最多產生一筆。
- 公開成品無真實日期、住宿及航班資料。手機要能讀完長轉乘說明與使用表單，登出後返回舊頁也只顯示登入。

## 1. 本機專案和格式化匯入

**檔案**　`.gitignore`、`package.json`、`shared/trip.mjs`、`scripts/import-schedule.mjs`、`tests/import.test.mjs`、`tests/fixtures/synthetic-schedule.md`。

**介面**　`importSchedule(markdown, year)` 產生 `Trip`，包含 `schemaVersion`、`title`、`startDate`、`endDate` 和按原稿順序排列的 `items`。每項含 `id`、`date`、`kind`、`title`，可選 `time`、`place`、`notes`、`status`、`options`，航班額外含出發及抵達的個別欄位。`validateTrip(trip)` 驗證整份資料。

- [ ] 建立專案專用 Git 儲存庫與忽略規則。用 `git check-ignore` 驗證 `schedule.md`、`.local/`、`.dev.vars` 及 `.env`，再加入專案檔。
- [ ] 先以虛構 Markdown 撰寫失敗的匯入測試，驗證未定時間、訂位標記、兩個餐廳選項、航班航廈和原有順序。
- [ ] 實作匯入與格式驗證。工具讀取本機檔，輸出至 `.local/itinerary.json`。用原稿私下核對每一天、航班與備註，公開測試只驗證虛構資料。
- [ ] 執行 `node --test tests/import.test.mjs`，確認測試通過後提交本步。

## 2. 網站登入與行程 API

**檔案**　`server/auth.mjs`、`server/api.mjs`、`server/github-store.mjs`、`scripts/accounts.mjs`、`tests/auth.test.mjs`、`tests/api.test.mjs`、`tests/github-store.test.mjs`。

**介面**　`POST /api/login` 接受 `{ username, password }`，`GET /api/session` 回傳目前角色，`POST /api/logout` 清除 Cookie。`GET /api/trip` 回傳 `{ trip, version }`。`PATCH /api/trip` 接受 `{ expectedVersion, operation }`，操作為 `create`、`update` 或 `delete`。儲存介面為 `read()` 及 `save(trip, expectedVersion)`。

- [ ] 以 BDD 情境名稱撰寫 API 測試並觀察失敗。覆蓋匿名讀取、錯誤登入、唯讀寫入、起訖日期、跨站寫入、移除帳號與輪替密碼、刪除、重複 ID 及版本衝突。
- [ ] 實作密碼驗證、登入嘗試限制、有效期限及簽章 Cookie。工作階段綁定當前帳號設定，Cookie 設 `Secure`、`HttpOnly`、`SameSite=Lax`。寫入檢查同源，受保護回應使用 `no-store`，設定缺失時拒絕存取。
- [ ] 實作行程更新及重試。伺服器保留未變更資料，驗證完整 JSON，以固定 ID 查核已完成的新增。對過期版本回傳衝突並保留既有資料。
- [ ] 用模擬 GitHub 回應驗證 `PUT` 使用讀取時取得的 blob SHA，並於成功回傳新 SHA。以 GitHub App 短效安裝憑證存取固定的分支及檔案，將 GitHub 衝突轉成 API 衝突。
- [ ] 執行 `npm test`，確認全部通過後提交本步。

## 3. Vue 3 行程與分享入口

**檔案**　`src/App.vue`、`src/components/`、`src/api.mjs`、`src/styles.css`、`index.html`、`vite.config.mjs`、`pages/index.html`、`public/images/`、`tests/browser/`。

- [ ] 加入公開入口與 Vue 登入頁。由 Worker 同源提供應用和 API。以合適的東京公開素材搭配奶油白、米色和淺藍，照片及頁面在未登入時只呈現通用內容。
- [ ] 建立行程頁的日期導航、單欄時間軸和航班摘要。摘要及每日行程讀同一筆航班資料，非固定時程顯示「時間未定」。提供載入、空白日及讀取錯誤狀態。
- [ ] 加入管理者日程表單、確認刪除、衝突草稿及同一 ID 的新增重試。網路失敗時保留已填內容，重新載入成功後提供明確處理方式。登出清除頁面中的行程與工作階段。
- [ ] 用本機測試服務執行瀏覽器驗收。檢查登入與唯讀視圖，管理者新增、修改、取消及確認刪除，旅伴重新整理看見新版。以手機、平板及桌面寬度檢查日期導航、長備註與可操作的表單。
- [ ] 執行 `npm test`、`npm run build` 及瀏覽器測試。確認成品只載入公開資產後提交本步。

## 4. 部署與端到端驗收

**檔案**　`wrangler.jsonc`、`.github/workflows/pages.yml`、`.github/workflows/worker.yml`、`README.md`。

- [ ] 建立 Pages 和 Worker 各自的部署流程。Pages 只發布分享入口，Worker 的正式流程限正式分支，以 `wrangler deploy --secrets-file` 同版部署必需的伺服器秘密。啟動前驗證配置，失敗時回報且無法將停用視為生效。
- [ ] 從本地清單及 `git ls-files` 驗證敏感資料未進公開 Git，再用 `gh` 建立或連結公開程式碼庫與獨立 Private 資料庫。為資料庫匯入 JSON，檢查 `visibility` 後才上傳真實資料。
- [ ] 設定只對私有資料庫授予 Contents 讀寫的 GitHub App、Cloudflare Worker 部署權限與正式帳號 Secret。若提供者憑證或帳號設定未就緒，完成乾跑並記錄具體缺項。
- [ ] 從實際 Pages 網址驗收訪客、唯讀和擁有者的完整操作。檢查資料與憑證未出現在公開入口、靜態資產和部署日誌，並確認修改行程只提交私有 JSON、旅伴重新整理即可讀取。以目前帳號配置重新部署舊程式，驗證停用帳號未恢復。
