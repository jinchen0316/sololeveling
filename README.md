# 升級系統

把每天的運動、學習、睡眠記錄成經驗值的個人升級系統。

**網頁版：** https://jinchen0316.github.io/sololeveling/

紀錄只存在你的瀏覽器裡，不會上傳。換裝置或清除瀏覽資料前，請用右上角的「備份」下載。

## 兩個版本

| | 網頁版 | 本機版 |
|---|---|---|
| 執行 | GitHub Pages，不需要後端 | `./start-dashboard.ps1`（Python + Obsidian vault） |
| 功能 | 狀態、每日任務、稱號、技能職業、體質、商店、收藏室、傳送門 | 另有知識庫、語言、市場、AI 對話等 |
| 建置 | `npm run build:pages` | `npm run build` |

網頁版暫停的功能，原始檔都還在。要接回去，從 [`web/src/lib/features.ts`](web/src/lib/features.ts) 的說明開始。

推送到 `main` 後會自動部署網頁版。
