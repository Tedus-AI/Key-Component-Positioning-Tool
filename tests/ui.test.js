/* 畫面整合測試（headless Chromium）：node tests/ui.test.js
 * 用合成的缺角板子（tests/fixtures/notched-board.dxf，不需要公司圖面）走完整流程，兩種螢幕寬：
 *   ① 開一份假的 5G RRU 專案檔 → ② 載入 DXF → ③ 點 PCB 外框對位 → ④ 吸附絲印點第一顆 PA、Enter 採用同外形 → 拖框、復原 → ⑤ 結果
 * 預期（板子左下角在 (100, 50)、從散熱器側看）：PA 高度 252.1、橫向 34.25／94.75／155.25／215.75；FPGA 拖框中心高 90、橫 120。
 * SHOTS=<資料夾> 時存截圖。 */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const SAMPLE = path.join(__dirname, 'fixtures', 'notched-board.dxf');
const SHOTS = process.env.SHOTS || '';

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
      { _cid: 'c-pa', Component: 'GTRB-Final', Qty: 4, 'Height(mm)': 244, Pad_L: 20, Pad_W: 10, Board_Type: 'Copper Coin' },
      { _cid: 'c-cr', Component: 'Circulators', Qty: 4, 'Height(mm)': 289, Board_Type: 'Thermal Via' },
      { _cid: 'c-fl', Component: 'Cavity Filter', Qty: 1, 'Height(mm)': 0, Board_Type: 'None' },
    ],
    digital_data: [{ _cid: 'c-fp', Component: 'FPGA', Qty: 1, 'Height(mm)': 84, Board_Type: 'Thermal Via' }],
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
    ok(/mm/.test(info) && /206/.test(info), tag + ' dxf info: ' + info.slice(0, 80));
    const offLayers = await page.evaluate(() => Object.entries(window.KCP.S.slots.TOP.vis).filter(([, v]) => !v).map(([k]) => k).sort().join(','));
    ok(offLayers === 'Defpoints,PIN_TOP', tag + ' default-off layers: ' + offLayers);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, tag + '-2-drawing.png') });

    // ③ 對位：只剩「點 PCB 外框」與「點三個角」（「只看得到一條板邊」使用者決定移除）
    await page.click('[data-step="3"]');
    const modes = await page.$$eval('input[name=mode]', is => is.map(i => i.value).join(','));
    ok(modes === 'O,A', tag + ' calibration modes: ' + modes);
    await page.click('label.opt:has(input[value=hsk])');
    const cvBox = await page.locator('#cv').boundingBox();
    const S2 = async (x, y) => { const p = await page.evaluate(([x, y]) => window.KCP.toS(x, y), [x, y]); return [cvBox.x + p[0], cvBox.y + p[1]]; };
    for (const [x, y] of [[350, 120], [180, 51]]) { const p = await S2(x, y); await page.mouse.move(p[0], p[1]); await page.mouse.click(p[0], p[1]); await page.waitForTimeout(60); }
    const cal = await page.evaluate(() => { const c = window.KCP.S.slots.TOP.cal; return c && { W: c.measured.W, L: c.measured.L }; });
    ok(cal && Math.abs(cal.W - 250) < 0.01 && Math.abs(cal.L - 350) < 0.01, tag + ' calibrated from outline: ' + JSON.stringify(cal));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, tag + '-3-calib.png') });

    // ④ 定位
    await page.click('[data-step="4"]');
    await page.click('.row-h[data-row]');                    // 第一列＝GTRB-Final
    const pa = await S2(100 + 34.25 + 6, 50 + 252.1 + 2);
    await page.mouse.move(pa[0], pa[1]); await page.waitForTimeout(80);
    const tagTxt = await page.textContent('#tag');
    ok(/E-Pad 相符/.test(tagTxt), tag + ' outline size matches E-Pad: ' + tagTxt);
    await page.mouse.click(pa[0], pa[1]);
    await page.waitForFunction(() => window.KCP.S.cand);
    ok(await page.evaluate(() => window.KCP.S.cand.loops.length) === 3, tag + ' same-shape candidates = 3');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    const res = await page.evaluate(() => window.KCP.resultJson());
    const paRow = res.rows.find(r => r._cid === 'c-pa');
    ok(paRow && paRow.placed === 4 && near(paRow['Height(mm)'], 252.10) && !paRow.perInstance, tag + ' PA height 252.10: ' + (paRow && paRow['Height(mm)']));
    ok(paRow && paRow.posW.map(v => v.toFixed(2)).join(',') === '34.25,94.75,155.25,215.75', tag + ' PA lateral left→right: ' + (paRow && paRow.posW));
    const selName = await page.evaluate(() => window.KCP.S.rows.find(r => r.id === window.KCP.S.sel.row).name);
    ok(selName === 'Circulators', tag + ' auto-advanced to next row: ' + selName);
    // 拖框放一顆（FPGA 絲印 35 × 35，中心 (220, 140)）→ 先選 FPGA 那一列
    await page.click('.row-h:has-text("FPGA")');
    const c1 = await S2(200, 160), c2 = await S2(240, 120);
    await page.mouse.move(c1[0], c1[1]); await page.mouse.down(); await page.mouse.move(c2[0], c2[1], { steps: 5 }); await page.mouse.up();
    const fp = await page.evaluate(() => window.KCP.resultJson().rows.find(r => r._cid === 'c-fp'));
    ok(fp && fp.placed === 1 && near(fp['Height(mm)'], 90) && near(fp.posW[0], 120), tag + ' box placement: ' + JSON.stringify(fp && [fp['Height(mm)'], fp.posW]));
    await page.keyboard.press('Control+z');
    ok(await page.evaluate(() => !window.KCP.resultJson().rows.find(r => r._cid === 'c-fp')), tag + ' undo removes box pick');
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
