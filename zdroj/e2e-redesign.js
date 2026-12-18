// Browser test of the redesign: every screen in light and dark mode, on a phone and on a desktop.
// Checks: no script errors, nothing wider than the screen, icons resolve, controls have names,
// one h1 per screen, text contrast (WCAG AA), the embedded font is used, dialogs open and close.
//   node e2e-redesign.js        (builds nothing: run `python3 build.py` first)
const { chromium, BASE, checker, open, fillWizard, contrastAudit, screenChecks } = require('./testlib.js');

const ROUTES = ['plan', 'prehled', 'zony', 'zavod', 'upravy', 'jidlo', 'fit'];

(async () => {
  const T = checker('e2e-redesign');
  const browser = await chromium.launch();
  for (const scheme of ['light', 'dark']) {
    for (const vp of ['mobile', 'desktop']) {
      const tag = `${scheme}/${vp}`;
      const { ctx, page, errors } = await open(browser, { vp, scheme });
      const check = async (where) => {
        for (const m of await screenChecks(page)) T.fail(`${tag} ${where}: ${m}`);
        for (const m of await contrastAudit(page)) T.fail(`${tag} ${where}: contrast ${m}`);
      };
      await page.goto(BASE + '#uvod');
      await page.waitForSelector('#v-uvod:not([hidden])');
      T.ok(await page.evaluate(() => document.fonts.check('700 16px Archivo')), `${tag}: Archivo font not available`);
      T.ok(await page.evaluate(() => getComputedStyle(document.body).fontFamily.includes('Archivo')), `${tag}: body does not use Archivo`);
      T.ok(await page.locator('#pv-week .pv-day').count() === 7, `${tag}: landing preview week is not filled`);
      T.ok(await page.locator('.dist-table tbody tr').count() === 4, `${tag}: distance table should have 4 rows`);
      await check('landing');
      // photos: whichever are embedded must decode, carry alt text and be credited with a licence link
      const store = await page.evaluate(() => { const t = document.getElementById('photo-store'); return t ? [...t.content.querySelectorAll('[data-photo]')].map((d) => d.dataset.photo) : []; });
      const has = (...ids) => ids.some((id) => store.includes(id));
      if (has('hero')) {
        T.ok(await page.locator('#ph-band img').count() === 1, `${tag}: landing photo band is empty`);
        const moving = await page.evaluate(() => getComputedStyle(document.querySelector('#ph-band img')).animationName);
        T.ok(moving && moving !== 'none', `${tag}: photo does not move`);
      }
      T.ok((await page.locator('#ph-trio .tri-f').count()) === (has('swim') && has('bike') && has('run') ? 3 : 0), `${tag}: discipline photos shown incompletely`);
      const credited = await page.locator('.site-footer .credits a[rel~="license"]').count();
      T.ok(credited === store.length, `${tag}: ${store.length} photos but ${credited} licence links in the footer`);
      const photoProblems = async () => page.evaluate(async () => {
        const out = [];
        for (const img of document.querySelectorAll('.photo img')) {
          if (img.closest('[hidden]')) continue; // only the screen on view
          try { await img.decode(); } catch (e) { out.push('does not decode: ' + img.alt); }
          if (!img.alt.trim()) out.push('photo without alt text');
          else if (!img.naturalWidth) out.push('empty photo: ' + img.alt);
        }
        return out;
      });
      for (const m of await photoProblems()) T.fail(`${tag} landing: ${m}`);

      await fillWizard(page);
      for (const r of ROUTES) {
        await page.goto(BASE + '#' + r);
        await page.waitForTimeout(150);
        T.ok(await page.locator('#v-app').isVisible(), `${tag} #${r}: app view hidden`);
        T.ok((await page.locator('#tabs a[aria-current="page"]').getAttribute('href')) === '#' + r, `${tag} #${r}: tab not marked as current`);
        await check('#' + r);
        // tab heads borrow a photo: Jídlo the food photo, Fitting the bike, Závod the open-water start
        const want = { jidlo: has('food'), fit: has('fit', 'bike'), zavod: has('race', 'hero') }[r];
        if (want !== undefined) T.ok((await page.locator('#app-body .photo img').count()) > 0 === want, `${tag} #${r}: photo ${want ? 'missing' : 'unexpected'}`);
        for (const m of await photoProblems()) T.fail(`${tag} #${r}: ${m}`);
      }

      // week: open a session, then the stretch routine; both close with the close button / Escape
      await page.goto(BASE + '#plan');
      await page.locator('.sess').first().click();
      T.ok(await page.locator('.dlg-box').isVisible(), `${tag}: session dialog did not open`);
      T.ok(await page.locator('.dlg .mv-days button[data-mvto]').count() === 7, `${tag}: "Jiný den" should offer 7 days`);
      await check('session dialog');
      await page.locator('.dlg [data-close]').first().click();
      T.ok(await page.locator('.dlg').count() === 0, `${tag}: session dialog did not close`);
      await page.locator('[data-stretch]').first().click();
      T.ok(await page.locator('.dlg-box').isVisible(), `${tag}: stretch dialog did not open`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(100);
      T.ok(await page.locator('.dlg').count() === 0, `${tag}: Escape did not close the dialog`);
      await page.click('[data-replan]');
      T.ok(await page.locator('#rp-days button').count() === 7, `${tag}: replan dialog has no day buttons`);
      await check('replan dialog');
      await page.keyboard.press('Escape');

      // reduced motion: photos stand still
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(BASE + '#jidlo');
      const anim = await page.evaluate(() => { const i = document.querySelector('.photo img'); return i ? getComputedStyle(i).animationName : 'none'; });
      T.ok(anim === 'none', `${tag}: photos move although reduced motion is set`);

      for (const e of errors) T.fail(`${tag}: ${e}`);
      await ctx.close();
    }
  }
  await browser.close();
  T.done();
})().catch((e) => { console.error(e); process.exit(1); });
