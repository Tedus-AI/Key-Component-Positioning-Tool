/* 畫面整合測試：板子四角有螺絲孔閃避（合成 DXF，不需要公司圖面）：node tests/ui-outline.test.js
 *   [A] 圖層分組＋白話說明、預設開關、游標移到圖層上只亮那一層
 *   [B] 點 PCB 外框對位：點板框線 → 外接矩形 250 × 350 → 點 I/O 端那條邊
 *   [C] 吸附絲印外框點 PA、同外形 → 高度 252.1、橫向 34.25／94.75／155.25／215.75
 *   [D] 點三個角＋虛擬角：在被缺口吃掉的角原本的位置點，吸附到兩條板邊延伸的交點
 * SHOTS=<資料夾> 時存截圖。 */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..'), FIX = path.join(__dirname, 'fixtures', 'notched-board.dxf'), SHOTS = process.env.SHOTS || '';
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
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1536, height: 730 }, deviceScaleFactor: 1 });
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errs.push(m.text()); });
  await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.KCP);

  // ① 手動：PCB 350 × 250、Final PA × 4
  await page.fill('#pcb-L', '350'); await page.fill('#pcb-W', '250');
  await page.click('#add-row summary'); await page.fill('#add-name', 'Final PA'); await page.fill('#add-qty', '4'); await page.click('#add-btn');
  // ② DXF
  await page.click('[data-step="2"]'); await page.setInputFiles('#dxf-file', FIX);
  await page.waitForFunction(() => window.KCP.S.slots.TOP.prims);

  // [A] 圖層
  const groups = await page.$$eval('#layers li.lg', ls => ls.map(l => l.textContent.trim()));
  ok(groups[0] === '板框' && groups.includes('元件外框') && groups.includes('細節（線很多，預設關）') && groups.includes('輔助（預設關）'), '[A] layer groups in order: ' + groups.join(' / '));
  const labels = await page.$$eval('#layers li.ly .lt b', ls => ls.map(l => l.textContent));
  ok(labels.includes('絲印（TOP 面）') && labels.includes('焊盤／銅箔（TOP 面）') && labels.includes('螺絲'), '[A] friendly labels: ' + labels.join('、'));
  const vis = await page.evaluate(() => window.KCP.S.slots.TOP.vis);
  ok(vis.BG_OUTLINE && vis.PG_SILKSCREEN_TOP && !vis.PIN_TOP && !vis.Defpoints, '[A] defaults: ' + JSON.stringify(vis));
  await page.hover('#layers li.ly[data-ly="BG_OUTLINE"]');
  ok(await page.evaluate(() => window.KCP.S.solo) === 'BG_OUTLINE', '[A] hovering a layer solos it');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'o-2-layers.png') });
  await page.mouse.move(700, 400);
  ok(await page.evaluate(() => window.KCP.S.solo) == null, '[A] leaving the list clears solo');
  // 群組勾選：整組關掉、再開
  await page.click('#layers li.lg:has-text("元件外框") input');
  ok(await page.evaluate(() => !window.KCP.S.slots.TOP.vis.PG_SILKSCREEN_TOP), '[A] group checkbox turns the group off');
  await page.click('#layers li.lg:has-text("元件外框") input');

  // [B] 點 PCB 外框
  await page.click('[data-step="3"]');
  ok(await page.isChecked('input[name=mode][value=O]'), '[B] outline mode is the default');
  await page.click('label.opt:has(input[value=hsk])');
  const box = await page.locator('#cv').boundingBox();
  const S2 = async (x, y) => { const p = await page.evaluate(([x, y]) => window.KCP.toS(x, y), [x, y]); return [box.x + p[0], box.y + p[1]]; };
  let p = await S2(100, 260);                               // 左邊板框上（缺口以外）
  await page.mouse.move(p[0], p[1]); await page.waitForTimeout(60);
  ok(await page.evaluate(() => !!window.KCP.S.compHover), '[B] hover highlights the outline group');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'o-3a-outline-hover.png') });
  await page.mouse.click(p[0], p[1]);
  const oc = await page.evaluate(() => { const o = window.KCP.S.slots.TOP.cfg.oc; return o && { w: o.box.w, h: o.box.h, layer: o.layer }; });
  ok(oc && near(Math.min(oc.w, oc.h), 250, 0.01) && near(Math.max(oc.w, oc.h), 350, 0.01) && oc.layer === 'BG_OUTLINE', '[B] outline box 250 × 350: ' + JSON.stringify(oc));
  p = await S2(230, 53); await page.mouse.move(p[0], p[1]); await page.waitForTimeout(60);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'o-3b-io-edge.png') });
  await page.mouse.click(p[0], p[1]);
  const cal = await page.evaluate(() => { const c = window.KCP.S.slots.TOP.cal; return c && { W: c.measured.W, L: c.measured.L, ang: c.cornerInfo.ang, O: c.O }; });
  ok(cal && near(cal.W, 250, 0.01) && near(cal.L, 350, 0.01) && cal.ang < 0.01 && near(cal.O[0], 100, 0.01) && near(cal.O[1], 50, 0.01), '[B] calibrated from outline: ' + JSON.stringify(cal));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'o-3c-done.png') });
  // 對位完成後再點：不會重來（要按「重新點」）
  p = await S2(350, 260); await page.mouse.click(p[0], p[1]); await page.waitForTimeout(60);
  ok(await page.evaluate(() => { const c = window.KCP.S.slots.TOP; return !!c.cal && c.cfg.oc.io != null; }) && /重新點/.test(await page.textContent('#toast')), '[B] clicking after calibration keeps it and says how to redo');

  // [C] 定位 PA
  await page.click('[data-step="4"]');
  p = await S2(100 + 34.25 + 6, 50 + 252.1 + 2); await page.mouse.move(p[0], p[1]); await page.waitForTimeout(60);
  await page.mouse.click(p[0], p[1]); await page.waitForFunction(() => window.KCP.S.cand);
  await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  let row = await page.evaluate(() => window.KCP.resultJson().rows[0]);
  ok(row && row.placed === 4 && near(row['Height(mm)'], 252.1) && row.posW.map(v => v.toFixed(2)).join(',') === '34.25,94.75,155.25,215.75', '[C] PA positions: ' + JSON.stringify(row && { h: row['Height(mm)'], w: row.posW }));

  // [D] 三個角＋虛擬角
  await page.click('[data-step="3"]');
  await page.click('.seg label:has(input[value=A])');
  const tries = [[100.6, 50.7, 100, 50], [349.3, 50.6, 350, 50], [100.5, 399.4, 100, 400]];
  for (const [x, y, ex, ey] of tries) {
    p = await S2(x, y); await page.mouse.move(p[0], p[1]); await page.waitForTimeout(60);
    const sv = await page.evaluate(() => { const s = window.KCP.S.snapV; return s && { p: s.p, virt: !!s.virt }; });
    ok(sv && sv.virt && near(sv.p[0], ex, 1e-6) && near(sv.p[1], ey, 1e-6), `[D] virtual corner at (${ex},${ey}): ` + JSON.stringify(sv));
    if (SHOTS && ex === 100 && ey === 50) await page.screenshot({ path: path.join(SHOTS, 'o-3d-virtual-corner.png') });
    await page.mouse.click(p[0], p[1]);
  }
  const cal2 = await page.evaluate(() => { const c = window.KCP.S.slots.TOP.cal; return c && { L: c.measured.L, ang: c.cornerInfo.ang }; });
  ok(cal2 && near(cal2.L, 350, 1e-6) && cal2.ang < 1e-6, '[D] three virtual corners calibrate exactly: ' + JSON.stringify(cal2));
  row = await page.evaluate(() => window.KCP.resultJson().rows[0]);
  ok(near(row['Height(mm)'], 252.1) && row.posW[0].toFixed(2) === '34.25', '[D] picks recomputed with new calibration');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await browser.close(); server.close();
  console.log(`ui-outline: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); server.close(); process.exit(1); });
