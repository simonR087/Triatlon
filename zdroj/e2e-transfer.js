// Browser test of moving the data to another device without an account:
// the reminder in the week, the code (copy, paste, load), the QR code (read back by a real QR decoder when
// Python with zxing-cpp is there), the file (save, pick), a link with "#prenos=" on a served page, the older
// backup format, a broken code, and a big food diary that does not fit into the QR.
//   node e2e-transfer.js            (PYTHON=/path/to/python with zxing-cpp for the QR decode)
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');
const { chromium, BASE, checker, open, fillWizard } = require('./testlib.js');

const PY = process.env.PYTHON || 'python3';
const hasDecoder = (() => { try { execFileSync(PY, ['-I', '-c', 'import zxingcpp, PIL'], { stdio: 'ignore' }); return true; } catch (e) { return false; } })();
const decodeQr = (png) => execFileSync(PY, ['-I', '-c', 'import sys, zxingcpp; from PIL import Image; r = zxingcpp.read_barcodes(Image.open(sys.argv[1])); print(r[0].text if r else "")', png]).toString().trim();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-xfer-'));

const FOOD = { prof: null, weights: [{ date: '2026-12-10', kg: 76.4 }], inbody: [], custom: [], log: { '2026-12-17': [{ id: 'a1', name: 'Ovesné vločky', grams: 80, meal: 'snidane', kcal: 298.4, p: 10.6, c: 47.9, f: 5.6, fib: 8, sug: 1, salt: 0, at: '2026-12-17T07:10:00.000Z' }] } };
const FIT = { prof: { bike: 'road', style: 'endurance', crankMm: 172.5, saddleMm: 735, pains: [] }, sessions: [{ id: 1765000000000, date: '2026-12-01', bike: 'road', style: 'endurance', pos: null, manual: true, metrics: { kneeExt: 142, hip: 48 }, canJudge: true, primary: null, saddleMm: 735 }] };
const state = (page) => page.evaluate(() => ({ plan: JSON.parse(localStorage.getItem('tp:v1')), food: JSON.parse(localStorage.getItem('tp:jidlo:v1')), fit: JSON.parse(localStorage.getItem('tp:fit:v1')), sync: JSON.parse(localStorage.getItem('tp:sync:v1')) }));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// from Úpravy on a device that has a plan
async function loadCode(page, code) {
  await page.evaluate(() => { location.hash = '#upravy'; });
  await page.click('#app-body [data-xf="load"]');
  await page.fill('#xf-in', code);
  await page.click('#xf-read');
  await page.waitForSelector('#xf-yes');
}

(async () => {
  const T = checker('e2e-transfer');
  const browser = await chromium.launch();

  // ---------- device A: a plan with some work done, food and a bike fit ----------
  const A = await open(browser, { vp: 'mobile', dpr: 2 });
  await A.ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await fillWizard(A.page);
  T.ok(await A.page.locator('.sync-note').count() === 0, 'no reminder on a brand-new plan');
  await A.page.waitForSelector('.days .sess');
  const ids = await A.page.$$eval('.sess[data-sess]', (b) => b.map((x) => x.dataset.sess).slice(0, 4));
  await A.page.evaluate(({ ids, FOOD, FIT }) => {
    const S = JSON.parse(localStorage.getItem('tp:v1'));
    S.status = Object.fromEntries(ids.map((id) => [id, { s: 'done', at: '2026-12-17T18:00:00.000Z', rpe: 6, note: 'šlo to' }]));
    localStorage.setItem('tp:v1', JSON.stringify(S));
    localStorage.setItem('tp:jidlo:v1', JSON.stringify(FOOD));
    localStorage.setItem('tp:fit:v1', JSON.stringify(FIT));
  }, { ids, FOOD, FIT });
  await A.page.reload();
  await A.page.waitForSelector('.days .day');
  T.ok(await A.page.locator('.sync-note').count() === 1, 'reminder should show once work is done and nothing was backed up');

  // "Teď ne" hides it for two weeks
  await A.page.click('[data-sync-later]');
  T.ok(await A.page.locator('.sync-note').count() === 0, '"Teď ne" should hide the reminder');
  const later = (await state(A.page)).sync;
  T.ok(later && later.later === '2027-01-01', 'snooze should be saved for 14 days, got ' + JSON.stringify(later));
  await A.page.evaluate(() => localStorage.removeItem('tp:sync:v1'));
  await A.page.reload();
  await A.page.waitForSelector('.sync-note');

  // send dialog from the reminder
  await A.page.click('.sync-note [data-xf="send"]');
  await A.page.waitForSelector('.dlg #xf-copy');
  const code = await A.page.$eval('.dlg', (d) => d.dataset.code);
  T.ok(/^TP2\.[A-Za-z0-9_-]+$/.test(code), 'file:// page should give a compressed code, got ' + code.slice(0, 20));
  T.ok(await A.page.locator('.dlg .qr svg').count() === 1, 'QR code should show');
  T.ok(!/QR je bez/.test(await A.page.locator('.dlg').innerText()), 'small data should all fit into the QR');
  T.ok(await A.page.locator('.dlg #xf-file').isVisible(), 'file save should be offered on a top-level page');
  if (hasDecoder) {
    const png = path.join(tmp, 'qr-a.png');
    await A.page.locator('.dlg .qr').screenshot({ path: png });
    T.ok(decodeQr(png) === code, 'QR should read back as the code');
  } else console.log('  (QR decode skipped: no Python with zxing-cpp; set PYTHON=…)');
  await A.page.click('#xf-copy');
  const clip = await A.page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  T.ok(clip === code, 'copy should put the code on the clipboard');
  T.ok((await state(A.page)).sync && (await state(A.page)).sync.done === 4, 'copying should count as a backup');
  // file
  const [dl] = await Promise.all([A.page.waitForEvent('download'), A.page.click('#xf-file')]);
  const filePath = path.join(tmp, dl.suggestedFilename());
  await dl.saveAs(filePath);
  T.ok(/^triatlonovy-plan-2026-12-18\.json$/.test(dl.suggestedFilename()), 'file name, got ' + dl.suggestedFilename());
  const fileJson = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  T.ok(fileJson.app === 'triatlonovy-plan' && fileJson.v === 2 && fileJson.plan && fileJson.food && fileJson.fit, 'file should hold plan, food and fit');
  await A.page.keyboard.press('Escape');
  await A.page.goto(A.page.url().split('#')[0] + '#plan');
  T.ok(await A.page.locator('.sync-note').count() === 0, 'reminder should go away after a backup');
  const srcA = await state(A.page);
  T.ok(A.errors.length === 0, 'device A errors: ' + A.errors.join(' | '));

  // ---------- device B: a fresh browser loads the code from the landing page ----------
  const B = await open(browser, { vp: 'desktop' });
  await B.page.goto(BASE + '#uvod');
  T.ok(await B.page.locator('.hero [data-xf="load"]').isVisible(), 'landing page should offer loading from another device');
  await B.page.click('.hero [data-xf="load"]');
  await B.page.fill('#xf-in', 'TP2.tohlenenikod');
  await B.page.click('#xf-read');
  await B.page.waitForFunction(() => document.getElementById('xf-err').textContent.length > 0);
  T.ok(/nevypadá/.test(await B.page.textContent('#xf-err')), 'a broken code should say so');
  // a code pasted with line breaks (as messengers wrap it) still works
  await B.page.fill('#xf-in', code.replace(/(.{60})/g, '$1\n'));
  await B.page.click('#xf-read');
  await B.page.waitForSelector('#xf-yes');
  const sum = await B.page.locator('.xf-sum').innerText();
  T.ok(/Plán/.test(sum) && /hotovo 4/.test(sum) && /Jídlo/.test(sum) && /1 den/.test(sum) && /Fitting/.test(sum) && /1 měření/.test(sum), 'summary should list what comes: ' + sum.replace(/\s+/g, ' '));
  T.ok(!/nahradí/.test(sum), 'nothing to replace on an empty device');
  await B.page.click('#xf-yes');
  await B.page.waitForSelector('.days .day');
  const gotB = await state(B.page);
  T.ok(same(gotB.plan, srcA.plan) && same(gotB.food, srcA.food) && same(gotB.fit, srcA.fit), 'device B should hold exactly the data of device A');
  T.ok(await B.page.locator('.sess.done').count() >= 1, 'done sessions should show as done on device B');
  await B.page.evaluate(() => { location.hash = '#fit'; });
  await B.page.waitForTimeout(200);
  await B.page.evaluate(() => { location.hash = '#jidlo'; });
  await B.page.waitForTimeout(200);
  T.ok(B.errors.length === 0, 'device B errors: ' + B.errors.join(' | '));

  // ---------- device C: the file, then the older backup format, both over existing data ----------
  const C = await open(browser, { vp: 'mobile' });
  await fillWizard(C.page);
  await C.page.evaluate(() => { location.hash = '#upravy'; });
  await C.page.waitForSelector('#app-body [data-xf="load"]');
  await C.page.click('#app-body [data-xf="load"]');
  await C.page.setInputFiles('#xf-pick', filePath);
  await C.page.waitForSelector('#xf-yes');
  T.ok(/nahradí/.test(await C.page.locator('.xf-sum').innerText()), 'loading over a plan should say it replaces it');
  await C.page.click('#xf-yes');
  await C.page.waitForSelector('.days .day');
  const gotC = await state(C.page);
  T.ok(same(gotC.plan, srcA.plan) && same(gotC.fit, srcA.fit), 'file should load plan and fit');
  const v1 = JSON.stringify({ app: 'triatlonovy-plan', v: 1, plan: { ...srcA.plan, status: {} }, food: { ...FOOD, weights: [] } });
  await loadCode(C.page, v1);
  await C.page.click('#xf-yes');
  await C.page.waitForSelector('.days .day');
  const gotC1 = await state(C.page);
  T.ok(same(gotC1.plan.status, {}) && gotC1.food.weights.length === 0 && same(gotC1.fit, srcA.fit), 'old backup should load plan and food and leave the fit alone');
  // the Více sheet on a phone has the transfer too
  await C.page.click('#tab-more');
  await C.page.click('.more-list [data-xf]');
  await C.page.waitForSelector('.dlg #xf-copy');
  await C.page.keyboard.press('Escape');
  T.ok(C.errors.length === 0, 'device C errors: ' + C.errors.join(' | '));

  // ---------- a big food diary: the QR leaves it out, the code keeps it ----------
  const D = await open(browser, { vp: 'mobile', dpr: 2 });
  await fillWizard(D.page);
  await D.page.evaluate((FIT) => {
    let seed = 3;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const N = { prof: null, weights: [], inbody: [], custom: [], log: {} };
    for (let d = 1; d <= 40; d++) {
      N.log[new Date(Date.UTC(2026, 9, 20 + d)).toISOString().slice(0, 10)] = Array.from({ length: 8 }, (_, j) => ({ id: rnd().toString(36).slice(2, 12), name: 'Jídlo ' + j, grams: Math.round(rnd() * 300), meal: 'obed', kcal: rnd() * 600, p: rnd() * 40, c: rnd() * 90, f: rnd() * 30, fib: rnd() * 9, sug: rnd() * 20, salt: rnd(), at: new Date(1764000000000 + rnd() * 3e9).toISOString() }));
    }
    localStorage.setItem('tp:jidlo:v1', JSON.stringify(N));
    localStorage.setItem('tp:fit:v1', JSON.stringify(FIT));
  }, FIT);
  await D.page.evaluate(() => { location.hash = '#upravy'; });
  await D.page.waitForSelector('#app-body [data-xf="send"]');
  await D.page.click('#app-body [data-xf="send"]');
  await D.page.waitForSelector('.dlg #xf-copy');
  const bigText = await D.page.locator('.dlg').innerText();
  T.ok(/QR je bez: jídlo/.test(bigText), 'a big food diary should be left out of the QR and said so');
  const bigCode = await D.page.$eval('.dlg', (d) => d.dataset.code);
  const srcD = await state(D.page);
  if (hasDecoder) {
    const png = path.join(tmp, 'qr-d.png');
    await D.page.locator('.dlg .qr').screenshot({ path: png });
    const qrCode = decodeQr(png);
    T.ok(/^TP2\./.test(qrCode) && qrCode !== bigCode, 'big QR should read back as a smaller code');
    // load the QR code on device B (which has its own food): plan and fit come, B's food stays
    await loadCode(B.page, qrCode);
    const s2 = await B.page.locator('.xf-sum').innerText();
    T.ok(!/Jídlo/.test(s2) && /Fitting/.test(s2), 'QR without food should not list food: ' + s2.replace(/\s+/g, ' '));
    await B.page.click('#xf-yes');
    await B.page.waitForSelector('.days .day');
    const gotB2 = await state(B.page);
    T.ok(same(gotB2.plan, srcD.plan) && same(gotB2.food, srcA.food), 'QR import should bring the plan and keep the food that was there');
  }
  // the full code still carries all of the diary
  await loadCode(B.page, bigCode);
  await B.page.click('#xf-yes');
  await B.page.waitForSelector('.days .day');
  T.ok(same((await state(B.page)).food, srcD.food), 'the code should carry the whole food diary');
  T.ok(D.errors.length === 0, 'device D errors: ' + D.errors.join(' | '));

  // ---------- a served page: the link with "#prenos=" opens straight into the question ----------
  const html = fs.readFileSync(path.join(__dirname, '..', 'dist', 'index.html'));
  const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const E = await open(browser, { vp: 'mobile' });
  await E.page.goto(url + '#uvod');
  await E.page.evaluate(({ plan, food, fit }) => { localStorage.setItem('tp:v1', JSON.stringify(plan)); localStorage.setItem('tp:jidlo:v1', JSON.stringify(food)); localStorage.setItem('tp:fit:v1', JSON.stringify(fit)); }, srcA);
  await E.page.goto(url + '#upravy');
  await E.page.reload();
  await E.page.click('#app-body [data-xf="send"]');
  await E.page.waitForSelector('.dlg #xf-copy');
  const link = await E.page.$eval('.dlg', (d) => d.dataset.code);
  T.ok(link.startsWith(url + '#prenos=TP2.'), 'served page should give a link, got ' + link.slice(0, 60));
  T.ok(/Kopírovat odkaz/.test(await E.page.locator('#xf-copy').innerText()), 'button should say link');
  if (hasDecoder) {
    const png = path.join(tmp, 'qr-e.png');
    await E.page.locator('.dlg .qr').screenshot({ path: png });
    T.ok(decodeQr(png) === link, 'QR should read back as the link');
  }
  const F2 = await open(browser, { vp: 'mobile' });
  await F2.page.goto(link);
  await F2.page.waitForSelector('#xf-yes');
  T.ok(!F2.page.url().includes('prenos'), 'the code should be taken out of the address');
  await F2.page.click('#xf-yes');
  await F2.page.waitForSelector('.days .day');
  T.ok(same((await state(F2.page)).plan, srcA.plan), 'opening the link should load the plan');
  T.ok(E.errors.length === 0 && F2.errors.length === 0, 'served page errors: ' + E.errors.concat(F2.errors).join(' | '));
  server.close();

  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  T.done();
})().catch((e) => { console.error(e); process.exit(1); });
