# 東京旅行手帳改版 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**目標**　移除東京照片並在每日行程顯示東京預報。

**架構**　Vue 3 維持現有角色與日期導航。加上受登入保護的 `/api/weather`，以固定東京座標查詢 Open-Meteo。GitHub Pages 入口仍可獨立建置。

**設計**　[無照片手帳與東京氣象](../specs/2026-11-28-journal-refresh-weather-design.md)

- [x] 以 API 測試確認訪客讀取遭拒、回傳的預報採東京日期，且缺值及供應商錯誤都有一致的表示。
- [x] 在 `server/weather.mjs` 實作固定查詢、欄位轉換和短時間快取。由 `server/api.mjs` 提供 `/api/weather`。
- [x] 用瀏覽器情境驗收切換有預報、超出範圍與暫時失敗的日期。以 Vue 天氣卡串接行程。
- [x] 更新分享入口、登入與行程的無照片風格。移除舊圖片素材與建置複製步驟。
- [x] 執行 Node 測試、Chrome 驗收、Pages 建置及 Worker 乾跑。檢查行動版與桌面畫面。
