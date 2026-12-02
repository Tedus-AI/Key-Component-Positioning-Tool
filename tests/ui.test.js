/* 畫面整合測試（headless Chromium）：node tests/ui.test.js
 * 用範例 DXF（PA-20250327-BOT-DXF.dxf，放在 repo 根目錄；沒有就跳過）走完整流程：
 *   ① 開一份假的 5G RRU 專案檔 → ② 載入 DXF → ③ 對位（只看得到遠端板邊：點 PA 區上緣兩角＋板內一點）
 *   → ④ 吸附 PA 外框點第一顆、Enter 採用同外形的另外 3 顆 → ⑤ 結果
 * 預期（使用者確認：PA 區最外框是 PCB 板邊、上緣＝遠端板邊；整塊 PCB 250 × 350）：
 *   PA 中心 y＝124.33、遠端板邊 y＝222.23 → 高度＝124.33 − (222.23 − 350)＝252.10
 *   從濾波器側看 → 橫向＝1906.17 − x：x＝1871.92／1811.42／1750.92／1690.42 → 34.25／94.75／155.25／215.75
 * SHOTS=<資料夾> 時存截圖。 */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const SAMPLE = process.env.SAMPLE || path.join(ROOT, 'PA-20250327-BOT-DXF.dxf');
const SHOTS = process.env.SHOTS || '';
if (!fs.existsSync(SAMPLE)) { console.log('skip: 找不到範例 DXF ' + SAMPLE); process.exit(0); }

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('✗ ' + m); } };
const near = (a, b, t = 0.05) => Math.abs(a - b) <= t;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'kcp-'));
  const projFile = path.join(tmp, 'RRU_Sample_2026-12-01.json');
  fs.writeFileSync(projFile, JSON.stringify({
    project_name: 'Sample-PA', global_params: { L_pcb: 350, W_pcb: 250 },
    rf_data: [
      { _cid: 'c-pa', Component: 'GTRB-Final', Qty: 4, 'Height(mm)': 244, Pad_L: 23.2, Pad_W: 10.4, Board_Type: 'Copper Coin' },
      { _cid: 'c-cr', Component: 'Circulators', Qty: 4, 'Height(mm)': 289, Board_Type: 'Thermal Via' },
      { _cid: 'c-fl', Component: 'Cavity Filter', Qty: 1, 'Height(mm)': 0, Board_Type: 'None' },
    ],
    digital_data: [{ _cid: 'c-dd', Component: '2GB_DDR', Qty: 2, 'Height(mm)': 80, Board_Type: 'None' }],
    layout3d: { posW: { 'c-pa': [40, 100, 160, 220] } },
  }));

  const browser = await chromium.launch();
  for (const [vw, vh] of [[1536, 730], [1920, 1080]]) {
    const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
    const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errs.push(m.text()); });
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.KCP);
    const tag = vw + 'x' + vh;

    // ① 專案檔
    await page.setInputFiles('#proj-file', projFile);
    await page.waitForFunction(() => window.KCP.S.rows.length === 4);
    ok(await page.inputValue('#pcb-L') === '350' && await page.inputValue('#pcb-W') === '250', tag + ' PCB size from project');
    const skip = await page.evaluate(() => window.KCP.S.rows.filter(r => r.skip).map(r => r.name));
    ok(skip.length === 1 && skip[0] === 'Cavity Filter', tag + ' cavity filter skipped: ' + skip);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, tag + '-1-source.png') });

    // ② DXF
    await page.click('[data-step="2"]');
    await page.setInputFiles('#dxf-file', SAMPLE);
    await page.waitForFunction(() => window.KCP.S.slots.TOP.prims, null, { timeout: 30000 });
    const info = await page.textContent('#dxf-info');
    ok(/未標單位/.test(info) && /1:1/.test(info), tag + ' unit note + dimension check: ' + info.slice(0, 120));
    const offLayers = await page.evaluate(() => Object.entries(window.KCP.S.slots.TOP.vis).filter(([, v]) => !v).map(([k]) => k).sort().join(','));
    ok(offLayers === '02___PRT_ALL_AXES,Defpoints,PG_SOLDERMASK_BOTTOM,PIN_BOTTOM', tag + ' default-off layers (axes, defpoints, soldermask, pads): ' + offLayers);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, tag + '-2-drawing.png') });

    // 框選放大到右邊有元件的 PA 區
    const cvBox = await page.locator('#cv').boundingBox();
    const S2 = async (x, y) => { const p = await page.evaluate(([x, y]) => window.KCP.toS(x, y), [x, y]); return [cvBox.x + p[0], cvBox.y + p[1]]; };
    await page.keyboard.press('z');
    let a = await S2(1640, 240), b = await S2(1940, 40);
    await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(b[0], b[1], { steps: 4 }); await page.mouse.up();
    const k = await page.evaluate(() => window.KCP.S.slots.TOP.view.k);
    ok(k > 1, tag + ' box zoom worked (k=' + k.toFixed(2) + ')');

    // ③ 對位：從濾波器側看、只看得到遠端板邊
    await page.click('[data-step="3"]');
    await page.click('label.opt:has(input[value=filter])');
    await page.click('.seg label:has(input[value=B])');
    await page.selectOption('#edge-sel', 'far');
    for (const [x, y] of [[1656.4, 222.0], [1905.9, 222.4], [1781, 124]]) {     // 故意點偏一點 → 前兩點要吸附到端點
      const p = await S2(x, y); await page.mouse.move(p[0], p[1]); await page.mouse.click(p[0], p[1]); await page.waitForTimeout(60);
    }
    const cal = await page.evaluate(() => { const c = window.KCP.S.slots.TOP.cal; return c && { s: c.s, W: c.measured.W, O: c.O, warns: c.warns }; });
    ok(cal && near(cal.s, 1, 1e-9) && near(cal.W, 250, 0.01), tag + ' calibrated: ' + JSON.stringify(cal));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, tag + '-3-calib.png') });

    // ④ 吸附 PA 外框
    await page.click('[data-step="4"]');
    await page.click('.row-h[data-row]');                    // 第一列＝GTRB-Final
    const pa = await S2(1690.42, 122);                        // PA 外框裡（不在中心孔上）
    await page.mouse.move(pa[0], pa[1]); await page.waitForTimeout(80);
    // 游標下最小的外框＝PA 本體絲印（19.8 × 9.4）；跟 PA 圖層的外框（23.2 × 10.4）同一個中心
    const hov = await page.evaluate(() => { const h = window.KCP.S.hover; return h && { w: h.w, h: h.h, cx: h.cx, cy: h.cy, layer: h.layer, n: window.KCP.S.hoverList.length }; });
    ok(hov && near(hov.cx, 1690.42) && near(hov.cy, 124.33) && hov.n >= 2, tag + ' hover snaps to PA body outline (center): ' + JSON.stringify(hov));
    await page.keyboard.press(']');
    const hov2 = await page.evaluate(() => { const h = window.KCP.S.hover; return h && { w: h.w, layer: h.layer }; });
    ok(hov2 && hov2.w > hov.w, tag + ' ] cycles to a larger outline: ' + JSON.stringify(hov2));
    await page.keyboard.press('[');
    const tagTxt = await page.textContent('#tag');
    ok(/E-Pad 相符/.test(tagTxt), tag + ' size matches E-Pad: ' + tagTxt);
    await page.mouse.click(pa[0], pa[1]);
    await page.waitForFunction(() => window.KCP.S.cand);
    const cand = await page.evaluate(() => window.KCP.S.cand.loops.length);
    ok(cand === 3, tag + ' same-shape candidates = 3: ' + cand);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    const res = await page.evaluate(() => window.KCP.resultJson());
    const paRow = res.rows.find(r => r._cid === 'c-pa');
    ok(paRow && paRow.placed === 4, tag + ' 4 PAs placed');
    ok(paRow && near(paRow['Height(mm)'], 252.10) && !paRow.perInstance, tag + ' PA height 252.10: ' + (paRow && paRow['Height(mm)']));
    ok(paRow && paRow.posW.map(v => v.toFixed(2)).join(',') === '34.25,94.75,155.25,215.75', tag + ' PA lateral left→right (filter-side view): ' + (paRow && paRow.posW));
    const sel = await page.evaluate(() => window.KCP.S.sel.row);
    const selName = await page.evaluate(id => window.KCP.S.rows.find(r => r.id === id).name, sel);
    ok(selName === 'Circulators', tag + ' auto-advanced to next row: ' + selName);

    // 拖框放一顆環形器（大圓）
    const c1 = await S2(1700, 190), c2 = await S2(1722, 168);
    await page.mouse.move(c1[0], c1[1]); await page.mouse.down({ button: 'left' }); await page.mouse.move(c2[0], c2[1], { steps: 5 }); await page.mouse.up();
    const cr = await page.evaluate(() => window.KCP.resultJson().rows.find(r => r._cid === 'c-cr'));
    ok(cr && cr.placed === 1 && near(cr['Height(mm)'], 179 + 127.77, 0.05), tag + ' box placement: ' + JSON.stringify(cr && cr['Height(mm)']));
    // 復原
    await page.keyboard.press('Control+z');
    ok(await page.evaluate(() => !window.KCP.resultJson().rows.find(r => r._cid === 'c-cr')), tag + ' undo removes box pick');
    if (SHOTS) { await page.mouse.move(pa[0] + 120, pa[1] + 6); await page.waitForTimeout(80); await page.screenshot({ path: path.join(SHOTS, tag + '-4-place.png') }); }

    // ⑤ 結果
    await page.click('[data-step="5"]');
    const tbl = await page.textContent('#results');
    ok(/252\.1/.test(tbl) && /\+8\.1/.test(tbl) && /\+0\.24/.test(tbl), tag + ' results table shows height, ΔH and ΔT');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, tag + '-5-results.png') });
    // 版面：側欄與畫布不重疊、沒有橫向捲動
    const lay = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, side: document.querySelector('#side').getBoundingClientRect().right, stage: document.querySelector('#stage').getBoundingClientRect().left }));
    ok(lay.sw <= lay.cw && lay.side <= lay.stage + 0.5, tag + ' layout: ' + JSON.stringify(lay));
    ok(!errs.length, tag + ' no page errors: ' + errs.join(' | '));
    await page.close();
  }
  await browser.close(); server.close();
  console.log(`ui: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); server.close(); process.exit(1); });
