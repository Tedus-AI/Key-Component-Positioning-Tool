# Key-Component-Positioning-Tool（關鍵元件定位）— 開發須知

讀機構的 PCB 2D 圖（DXF；PDF、DWG 第二階段），對位後點出元件位置，換算成 5G RRU 的「元件相對高度」與 3D「橫向位置」。
完整規劃與使用者的決定都在 `docs/PLAN.md`（第 10 節＝決策紀錄）。被連結的工具：`Tedus-AI/5G-RRU-Quick-Volume-Evaluation-Tool`。

## 目前狀態：雛形
- 只讀檔：**不連資料庫、不寫回 5G RRU**。元件清單從 5G RRU「💾 匯出專案」的 .json 或 thermal_db.json 備份讀，結果可複製／CSV／JSON。
- 寫回共用資料庫（`thermal_db.json`）是下一階段；寫的時候一律遵守 5G RRU repo CLAUDE.md 的「共用資料庫寫入規則」
  （`updateDoc` 不用 `setDoc`、`version` 遞增、編輯鎖：同帳號持鎖時寫完不可 `releaseLock`），見 PLAN 第 5、6 節。

## 座標定義（改之前先看 PLAN 第 1 節）⚠️
- 元件相對高度 h ＝ 元件**中心**距 PCB **I/O 端板邊**（mm）。橫向 w ＝ 元件中心距 PCB **左緣**；
  左緣＝**從散熱器（鰭片）側看、I/O 端朝下時的左手邊**。機構圖多半從濾波器側（元件面）畫 → 圖上左右相反。
- 換算的單一事實來源是 `calib.js`（`solve`／`toPcb`／`toDrawing`／`rowSummary`），畫面與測試共用，不要在別處再寫一次。
- 「這張圖從哪一面看」、PCB 長寬**不給預設值**（使用者原則：沒填就擋，不偷用預設）。
- 一列多顆：`Height(mm)`＝最高那顆（溫度偏保守）；高度差 > 2 mm 另列每顆位置（給 5G RRU 3D）。編號一律由左到右。

## 檔案
| 檔案 | 內容 |
|---|---|
| `index.html`／`style.css`／`app.js` | 畫面（五步：元件來源 → 圖面 → 對位 → 定位 → 結果） |
| `dxf.js` | 自己寫的 ASCII DXF 讀取器（不用第三方套件）：解析、圖塊展開、把散的 LINE／ARC 接成封閉外框、同外形比對、標註驗證 |
| `calib.js` | 對位數學（純函式） |
| `tests/calib.unit.test.js` | 對位數學：4 種旋轉＋斜角 × 鏡像 × 點擊順序 × 兩種對位方式（`node tests/calib.unit.test.js`；CI 每次部署前跑） |
| `tests/ui.test.js` | headless 走完整流程（需要 repo 根目錄的範例 DXF；`SHOTS=<資料夾>` 存截圖） |

## 部署與版本 ⚠️
- `.github/workflows/deploy-pages.yml`：push 到預設分支（或 main）就跑單元測試 → 戳版本號 → 部署到 GitHub Pages。
- 部署環境 `github-pages` 只允許 Settings → Environments → github-pages →「Deployment branches and tags」列出的分支
  （目前：`claude/awesome-mccarthy-toahlz`、`main`）。換別的分支部署要先加進去，否則工作會被擋下：
  「Branch … is not allowed to deploy to github-pages due to environment protection rules」（2026-12-01 踩過）。
  在 Claude 的雲端 session 裡無法重跑或手動觸發工作流程（403），只能靠 push 觸發。
- **只部署白名單裡的程式檔（`_site`）**。repo 是公開的；範例圖面（`*.dxf`／`*.dwg`）、資料庫備份**絕不可以**放進網站。
  新增程式檔時記得加進 workflow 的 `cp` 那一行，並在 `index.html` 掛 `?v=__APP_VERSION__`。
- 版本號由 CI 戳（`__APP_VERSION__` 佔位符，不要手改）；守衛寫成 `'__APP_' + 'VERSION__'`（拆字串，CI 的 sed 才不會換掉）。

## 畫面慣例
- 視覺與 5G RRU 同一套（Thermal Spectrum：頂端熱影像色帶、台達藍 `#0079c8`、深台達藍側欄 `#0d2a45`、等寬數字）。
- 遵守 5G RRU repo 的 `docs/UX-KNOWLEDGE-BASE.md`（紅色只給錯誤、文案與實際行為一致、每個 UI 改動 headless 驗證後才交付）。
- 有 `display` 的元件也要能被 `hidden` 藏起來（`style.css` 的 `[hidden]{display:none!important}`，曾經踩過）。
