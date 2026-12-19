// Shared helpers for the browser tests (e2e-redesign.js, e2e-moves.js, e2e-time.js, e2e-transfer.js).
// Uses the Playwright that is installed globally; opens dist/index.html straight from disk.
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href;
const VIEWPORTS = {
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 860 } },
};
// a fixed "today" so the plan dates and the current week are the same on every run
const TODAY = '2026-12-18T10:00:00';

function checker(name) {
  const fails = [];
  return {
    ok(cond, msg) { if (!cond) fails.push(msg); return !!cond; },
    fail(msg) { fails.push(msg); },
    done() {
      if (fails.length) { console.log(`${name}: ${fails.length} problem(s)\n - ` + fails.slice(0, 60).join('\n - ')); process.exitCode = 1; }
      else console.log(`${name}: OK`);
    },
  };
}

async function open(browser, { vp = 'desktop', scheme = 'light', time = TODAY, dpr = 1 } = {}) {
  const ctx = await browser.newContext({ ...VIEWPORTS[vp], deviceScaleFactor: dpr, colorScheme: scheme, locale: 'cs-CZ', timezoneId: 'Europe/Prague' });
  await ctx.clock.install({ time: new Date(time) });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('page error: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console error: ' + m.text()); });
  return { ctx, page, errors };
}

// Same answers every time: olympic distance, 8 h a week, six training days.
async function fillWizard(page) {
  await page.goto(BASE + '#dotaznik');
  await page.waitForSelector('#wiz .step[data-step="1"]:not([hidden])');
  await page.click('#all-no');
  await page.click('#w-next');
  await page.locator('input[name=triExp][value="2-4"]').check({ force: true });
  await page.locator('input[name=swimSkill][value="400-1500"]').check({ force: true });
  for (const [id, v] of [['swimKm', '4'], ['bikeH', '4'], ['runKm', '25'], ['currentH', '8'], ['longSwimM', '2000'], ['longRideH', '2.5'], ['longRunKm', '14']]) await page.fill('#' + id, v);
  await page.click('#w-next');
  for (const [id, v] of [['t400', '7:20'], ['t200', '3:30'], ['ftp', '230'], ['maxHr', '188'], ['lthr', '170'], ['weightKg', '76']]) await page.fill('#' + id, v);
  await page.click('#w-next');
  await page.locator('#dist-opts input[value="olympic"]').check({ force: true });
  await page.click('#suggest-date');
  await page.click('#w-next');
  await page.click('#w-next');
  await page.waitForFunction(() => location.hash === '#plan');
}

// Contrast of visible text against the colour actually behind it (WCAG 2: 4.5:1, large text 3:1).
// Text on photos, hatching, disabled controls and hidden helpers is skipped.
async function contrastAudit(page) {
  return page.evaluate(() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const over = (top, bot) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + bot[i] * (1 - a)).concat(1); };
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    // a control may paint its face with an absolutely positioned ::before (the slanted buttons): that face is
    // what sits behind the text, so it counts as the element's top background layer
    const face = (e) => {
      const p = getComputedStyle(e, '::before');
      if (p.content === 'none' || p.content === 'normal' || p.position !== 'absolute') return null;
      const b = rgba(p.backgroundColor), r = e.getBoundingClientRect();
      return b[3] > 0 && parseFloat(p.width) >= r.width * 0.8 && parseFloat(p.height) >= r.height * 0.8 ? b : null;
    };
    const bgOf = (el) => {
      const chain = [];
      for (let e = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.backgroundImage !== 'none' || e.matches('.photo, figure, .hr-bar i.top')) return null;
        const f = face(e);
        if (f) { chain.push(f); if (f[3] >= 1) break; }
        const b = rgba(cs.backgroundColor);
        if (b[3] > 0) { chain.push(b); if (b[3] >= 1) break; }
      }
      let c = [255, 255, 255, 1];
      for (let i = chain.length - 1; i >= 0; i--) c = over(chain[i], c);
      return c;
    };
    const bad = [];
    const seen = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      const el = n.parentElement;
      if (!el || seen.has(el)) continue;
      seen.add(el);
      if (el.closest('[hidden], template, [aria-hidden="true"], svg, option, .sr-only, :disabled, [aria-disabled="true"]')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      const bg = bgOf(el);
      if (!bg) continue;
      let fg = rgba(cs.color);
      if (fg[3] < 1) fg = over(fg, bg);
      const size = parseFloat(cs.fontSize), weight = +cs.fontWeight || 400;
      const large = size >= 24 || (size >= 18.66 && weight >= 700);
      const need = large ? 3 : 4.5, got = ratio(fg, bg);
      if (got < need) bad.push(`${got.toFixed(2)} < ${need} "${n.nodeValue.trim().slice(0, 40)}" (${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''})`);
    }
    return bad;
  });
}

// Layout and markup checks that hold on every screen.
async function screenChecks(page) {
  return page.evaluate(() => {
    const out = [];
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw + 1) {
      const wide = [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > vw + 1 && r.width && !e.closest('.scroll, .tabs, .mv-days, [hidden]'); }).slice(0, 3).map((e) => e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]);
      if (wide.length) out.push(`page is wider than the screen (${document.documentElement.scrollWidth} > ${vw}): ${wide.join(', ')}`);
    }
    for (const u of document.querySelectorAll('use')) {
      const id = (u.getAttribute('href') || '').slice(1);
      if (!document.getElementById(id)) out.push('missing icon #' + id);
    }
    for (const b of document.querySelectorAll('button, a[href]')) {
      if (b.closest('[hidden], template') || !b.getClientRects().length) continue;
      const name = (b.getAttribute('aria-label') || b.textContent || b.title || '').trim();
      if (!name) out.push('control without a name: ' + b.outerHTML.slice(0, 80));
    }
    const h1 = [...document.querySelectorAll('h1')].filter((h) => h.getClientRects().length);
    if (h1.length !== 1) out.push(`expected one visible h1, found ${h1.length}`);
    return out;
  });
}

module.exports = { chromium, BASE, TODAY, VIEWPORTS, checker, open, fillWizard, contrastAudit, screenChecks };
