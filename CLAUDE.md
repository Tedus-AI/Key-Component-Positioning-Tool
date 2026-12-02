# Key-Component-Positioning-Tool（關鍵元件定位）— 開發須知

讀機構的 PCB 2D 圖（DXF；PDF、DWG 第二階段），對位後點出元件位置，換算成 5G RRU 的「元件相對高度」與 3D「橫向位置」。
完整規劃與使用者的決定都在 `docs/PLAN.md`（第 10 節＝決策紀錄）。被連結的工具：`Tedus-AI/5G-RRU-Quick-Volume-Evaluation-Tool`。

## ⚠️ 程式碼已經搬進 5G RRU（2026-12-02，使用者決定「外掛」）
- **正式版在 `Tedus-AI/5G-RRU-Quick-Volume-Evaluation-Tool` 的 `kcp/`**（`dxf.js`、`calib.js`、`kcp.js`、`kcp.css`），是 5G RRU 的「📐 機構圖定位」分頁；
  說明在 5G RRU 的 CLAUDE.md「📐 機構圖定位」一節。**之後改功能一律改 5G RRU 那邊**。
- 這個 repo 留著：規劃書（`docs/PLAN.md`，決策紀錄）＋獨立雛形（線上版照舊部署，當測試用）。`dxf.js`、`calib.js` 跟 5G RRU `kcp/` 的同名檔在搬家當下逐字相同，之後不再同步。

## 雛形（獨立版）的狀態
- 只讀檔：**不連資料庫、不寫回 5G RRU**。元件清單從 5G RRU「💾 匯出專案」的 .json 或 thermal_db.json 備份讀，結果可複製／CSV／JSON。
- 寫回共用資料庫（`thermal_db.json`）是下一階段；寫的時候一律遵守 5G RRU repo CLAUDE.md 的「共用資料庫寫入規則」
  （`updateDoc` 不用 `setDoc`、`version` 遞增、編輯鎖：同帳號持鎖時寫完不可 `releaseLock`），見 PLAN 第 5、6 節。

## 座標定義（改之前先看 PLAN 第 1 節）⚠️
- 元件相對高度 h ＝ 元件**中心**距 PCB **I/O 端板邊**（mm）。橫向 w ＝ 元件中心距 PCB **左緣**；
  左緣＝**從散熱器（鰭片）側看、I/O 端朝下時的左手邊**。機構圖多半從濾波器側（元件面）畫 → 圖上左右相反。
- 換算的單一事實來源是 `calib.js`（`solve`／`toPcb`／`toDrawing`／`rowSummary`），畫面與測試共用，不要在別處再寫一次。
- 「這張圖從哪一面看」、PCB 長寬**不給預設值**（使用者原則：沒填就擋，不偷用預設）。
- 一列多顆：`Height(mm)`＝最高那顆（溫度偏保守）；高度差 > 2 mm 另列每顆位置（給 5G RRU 3D）。編號一律由左到右。

## 對位方式（使用者回報：板子四個角有螺絲孔閃避，角上沒有線可以點 → 2026-12-02 改）
- **點 PCB 外框（預設、推薦）**：點一下板框線 → 同一圖層、端點相接（差 0.01 mm 內）的整組線＝外框（缺口、圓角都在裡面；
  碰到外框中段的隔牆是 T 字接、不會被併進來）→ 依最長直線段的方向取外接矩形 → 再點 I/O 端那條邊 → 用三個角走 `Calib.solve`。
  （`DXF.components`、`Calib.orientedBox`／`edgeAngle`／`nearestEdge`／`rectPts`）
- **點三個角**：角被缺口吃掉時，在角原本的位置點 → 吸附到**虛擬角**（兩條長直線延伸的交點；`DXF.virtualCorner`，夾角 > 58°、
  兩條線的端點都在交點 40 mm 內）。虛擬角優先於端點吸附。
- ~~只看得到一條板邊~~：**使用者決定移除**（2026-12-02：沒什麼用；正式圖面都有完整外框）。`Calib.solve` 只剩三個角（外框模式也走它）。
- 對位完成後點畫面**不會重來**（避免誤點），要按「重新點」；對位失敗時點了就重來。

## 圖層（使用者不是 Layout → 一律白話）
- `DXF.layerKind(name)`（規則表 `LAYER_RULES`）把圖層名稱翻成白話＋分組（板框／元件外框／機構／其他／輔助／細節）＋預設開關；
  TOP／BOTTOM 要整個字才算（`PHOTOPLOT` 裡的 TOP 不算）。看到新的命名方式就加一條規則，並補 `tests/ui-outline.test.js` [A]。
- 預設關：焊盤／銅箔、防焊、錫膏、鑽孔（線很多）、軸線、Defpoints、底片外框。游標移到圖層上 → 畫面只亮那一層（`S.solo`）。

## 檔案
| 檔案 | 內容 |
|---|---|
| `index.html`／`style.css`／`app.js` | 畫面（五步：元件來源 → 圖面 → 對位 → 定位 → 結果） |
| `dxf.js` | 自己寫的 ASCII DXF 讀取器（不用第三方套件）：解析、圖塊展開、把散的 LINE／ARC 接成封閉外框、同外形比對、標註驗證 |
| `calib.js` | 對位數學（純函式） |
| `tests/calib.unit.test.js` | 對位數學：4 種旋轉＋斜角 × 鏡像 × 點擊順序、缺角外框（`node tests/calib.unit.test.js`；CI 每次部署前跑） |
| `tests/ui.test.js` | headless 走完整流程，17 吋筆電與 24 吋兩種寬度（合成 DXF；`SHOTS=<資料夾>` 存截圖） |
| `tests/ui-outline.test.js` | 圖層白話與分組、點 PCB 外框對位、虛擬角（用合成 DXF，不需要公司圖面） |
| `tests/fixtures/make-notched-board.js` | 產生 `notched-board.dxf`：四角有螺絲孔閃避的 250 × 350 板子（合成資料，可以公開） |

## 部署與版本 ⚠️
- `.github/workflows/deploy-pages.yml`：push 到預設分支（或 main）就跑單元測試 → 戳版本號 → 部署到 GitHub Pages。
- 部署環境 `github-pages` 只允許 Settings → Environments → github-pages →「Deployment branches and tags」列出的分支
  （目前：`claude/awesome-mccarthy-toahlz`、`main`）。換別的分支部署要先加進去，否則工作會被擋下：
  「Branch … is not allowed to deploy to github-pages due to environment protection rules」（2026-12-01 踩過）。
  在 Claude 的雲端 session 裡無法重跑或手動觸發工作流程（403），只能靠 push 觸發。
- **只部署白名單裡的程式檔（`_site`）**。repo 是公開的；範例圖面（`*.dxf`／`*.dwg`）、資料庫備份**絕不可以**放進網站，
  也**不可以 commit**（`.gitignore` 已擋，`tests/fixtures/` 的合成圖面除外；2026-12-02 公司的範例圖已從 repo 移除）。
  新增程式檔時記得加進 workflow 的 `cp` 那一行，並在 `index.html` 掛 `?v=__APP_VERSION__`。
- 版本號由 CI 戳（`__APP_VERSION__` 佔位符，不要手改）；守衛寫成 `'__APP_' + 'VERSION__'`（拆字串，CI 的 sed 才不會換掉）。

## 畫面慣例
- 視覺與 5G RRU 同一套（Thermal Spectrum：頂端熱影像色帶、台達藍 `#0079c8`、深台達藍側欄 `#0d2a45`、等寬數字）。
- 遵守 5G RRU repo 的 `docs/UX-KNOWLEDGE-BASE.md`（紅色只給錯誤、文案與實際行為一致、每個 UI 改動 headless 驗證後才交付）。
- 有 `display` 的元件也要能被 `hidden` 藏起來（`style.css` 的 `[hidden]{display:none!important}`，曾經踩過）。
