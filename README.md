# 東京旅行手帳

用 Vue 3 查看東京行程與航班。旅伴用預先配置的帳號登入，擁有者可管理一般日程。航班在每日行程和摘要中均為唯讀。

## 本機預覽

需要 Node.js 22.12+。

```powershell
npm ci
node scripts/dev.mjs --fixture
```

開啟 `http://127.0.0.1:5173`。虛構行程的擁有者帳號是 `owner`，密碼是 `local-owner-demo`。旅伴帳號是 `companion`，密碼是 `local-viewer-demo`。這兩組帳密僅限綁定本機的開發伺服器。

使用自己的行程時，把原稿留在工作目錄的 `schedule.md`，執行 `npm run import:schedule` 及 `npm run dev`。匯入工具預設使用 2026 年，可用 `node scripts/import-schedule.mjs schedule.md .local/itinerary.json 2026` 指定年份。工具會保護已存在的 JSON，避免覆蓋編輯過的檔案。

```powershell
npm test
npm run test:browser
npm run build
npm run deploy:dry-run
```

瀏覽器驗收使用電腦上的 Google Chrome。測試使用獨立的虛構 JSON。

## 正式部署

1. 建立公開程式碼儲存庫與獨立的 Private 資料儲存庫。確認資料儲存庫的預設分支為 `main`，將真實 JSON 放在這個分支的 `itinerary.json`。
2. 建立私有 GitHub App，設定 repository **Contents** 為 **Read and write**，安裝時只選資料儲存庫。備妥 App ID、Installation ID 與 PEM 格式的私鑰。
3. 建立只允許 `main` 部署的 GitHub Actions `production` Environment，填入下表的設定。Cloudflare API Token 需要具備部署 Worker 的權限，並限制在指定帳號。
4. 執行 `Deploy trip application` Workflow。將得到的 Worker HTTPS 首頁網址設為公開程式庫的 Actions 變數 `TRIP_APP_URL`。
5. 在公開程式庫 Settings → Pages 選擇 **GitHub Actions**，執行 `Publish share entrance` Workflow。用無痕視窗開 Pages 網址，驗證登入後可查看、唯讀帳號無法編輯。

| 位置 | 名稱 | 內容 |
| --- | --- | --- |
| Environment Secret | `TRIP_ACCOUNTS` | 所有帳號設定的 JSON 陣列 |
| Environment Secret | `TRIP_SESSION_SECRET` | 密碼產生器輸出的隨機工作階段簽章金鑰，至少 32 位元組 |
| Environment Secret | `TRIP_GITHUB_PRIVATE_KEY` | GitHub App 的 PEM 私鑰 |
| Environment Secret | `CLOUDFLARE_API_TOKEN` | Cloudflare 部署權杖 |
| Environment Variable | `CLOUDFLARE_ACCOUNT_ID` | 目標 Cloudflare 帳號 ID |
| Environment Variable | `TRIP_GITHUB_APP_ID` | GitHub App ID |
| Environment Variable | `TRIP_GITHUB_INSTALLATION_ID` | 安裝於私有資料庫的 Installation ID |
| Environment Variable | `TRIP_DATA_OWNER` | 私有資料儲存庫擁有者 |
| Environment Variable | `TRIP_DATA_REPO` | 私有資料儲存庫名稱 |

使用 `node scripts/accounts.mjs <帳號> <owner|viewer>` 在本機隱藏輸入密碼並取得一筆帳號設定。附加 `--generate` 可產生隨機密碼，請在本機終端操作並將密碼存入密碼管理器。把一個擁有者帳號及所需的唯讀帳號資料組成 JSON 陣列後，加入 `TRIP_ACCOUNTS`。修改或停用帳號後重跑 Worker 部署流程。流程成功後，相關舊工作階段即失效。

公開測試只使用虛構行程。私人行程的每次儲存會在資料儲存庫留下 JSON 版本，可由擁有者查看或還原。

照片來自 mos design 的淺草街景。 [照片來源](https://unsplash.com/photos/a-night-scene-of-a-street-with-a-pagoda-in-the-background-QzqgMgfVxmE) · [Unsplash 授權](https://unsplash.com/license)
