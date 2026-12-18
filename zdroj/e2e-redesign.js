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
      T.ok(await page.evaluate(() => document.fonts.check('700 16px "Mona Sans"')), `${tag}: Mona Sans font not available`);
      T.ok(await page.evaluate(() => getComputedStyle(document.body).fontFamily.includes('Mona Sans')), `${tag}: body does not use Mona Sans`);
      T.ok(await page.locator('#pv-week .pv-day').count() === 7, `${tag}: landing preview week is not filled`);
      T.ok(await page.locator('.dist-table tbody tr').count() === 4, `${tag}: distance table should have 4 rows`);
      await check('landing');
      // photos: whichever are embedded must decode, carry alt text and be credited with a licence link
      const store = await page.evaluate(() => { const t = document.getElementById('photo-store'); return t ? [...t.content.querySelectorAll('[data-photo]')].map((d) => d.dataset.photo) : []; });
      const has = (...ids) => ids.some((id) => store.includes(id));
      if (has('hero')) {
        T.ok(await page.locator('#ph-hero img').count() === 1, `${tag}: landing hero has no photo`);
        const moving = await page.evaluate(() => getComputedStyle(document.querySelector('#ph-hero img')).animationName);
        T.ok(moving && moving !== 'none', `${tag}: photo does not move`);
      }
      if (has('finish', 'run')) T.ok(await page.locator('#ph-band img').count() === 1, `${tag}: landing photo band is empty`);
      T.ok((await page.locator('#ph-trio .tri-f').count()) === (has('swim') && has('bike', 'aero') && has('run') ? 3 : 0), `${tag}: discipline photos shown incompletely`);
      // a real photo has its own licence link; generated pictures share one line per model with its licence
      const creds = await page.evaluate(() => [...(document.getElementById('photo-store')?.content.querySelectorAll('[data-photo]') || [])].map((d) => d.dataset.credit));
      const realN = creds.filter((c) => c.startsWith('Foto:')).length, madeN = creds.length - realN;
      const credited = await page.locator('.site-footer .credits a[rel~="license"]').count();
      T.ok(credited >= realN + (madeN ? 1 : 0) && credited <= store.length, `${tag}: ${store.length} photos (${madeN} generated) but ${credited} licence links in the footer`);
      if (madeN) T.ok(/vygenerovan/.test(await page.locator('.site-footer .credits').innerText()), `${tag}: footer does not say the pictures are generated`);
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

      // wizard: a photo panel beside the questions on a wide screen
      await page.goto(BASE + '#dotaznik');
      await page.waitForSelector('#wiz .step[data-step="1"]:not([hidden])');
      if (vp === 'desktop' && has('hero', 'swim')) T.ok(await page.locator('#wiz-ph img').isVisible(), `${tag}: wizard photo panel is empty`);
      await check('wizard');
      await page.goto(BASE + '#uvod');
      await fillWizard(page);
      for (const r of ROUTES) {
        await page.goto(BASE + '#' + r);
        await page.waitForTimeout(150);
        T.ok(await page.locator('#v-app').isVisible(), `${tag} #${r}: app view hidden`);
        T.ok((await page.locator('#tabs a[aria-current="page"]').getAttribute('href')) === '#' + r, `${tag} #${r}: tab not marked as current`);
        await check('#' + r);
        // tab heads borrow a photo: Jídlo the aid station, Fitting the aero close-up, Závod the finish
        const want = { prehled: has('bike', 'aero'), zony: has('swim', 'hero', 'aero', 'bike', 'run'), jidlo: has('aid', 'food'), fit: has('aero', 'bike'), zavod: has('finish', 'hero') }[r];
        if (want !== undefined) T.ok((await page.locator('#app-body .photo img').count()) > 0 === want, `${tag} #${r}: photo ${want ? 'missing' : 'unexpected'}`);
        for (const m of await photoProblems()) T.fail(`${tag} #${r}: ${m}`);
      }

      // navigation: every tab can be reached – on a desktop from the sidebar, on a phone from the tab bar or "Více"
      await page.goto(BASE + '#plan');
      if (vp === 'desktop') {
        for (const r of ROUTES) T.ok(await page.locator(`#tabs a[href="#${r}"]`).isVisible(), `${tag}: sidebar has no visible link to #${r}`);
        T.ok(/\d/.test(await page.locator('#side-race b').innerText()), `${tag}: sidebar countdown missing`);
        T.ok(await page.locator('#side-edit').isVisible(), `${tag}: "Upravit odpovědi" missing in the sidebar`);
      } else {
        const inBar = [];
        for (const r of ROUTES) if (await page.locator(`#tabs a[href="#${r}"]`).isVisible()) inBar.push(r);
        T.ok(inBar.length === 4, `${tag}: tab bar should show 4 tabs, shows ${inBar.join(', ')}`);
        await page.click('#tab-more');
        T.ok(await page.locator('.dlg .more-list').isVisible(), `${tag}: "Více" sheet did not open`);
        await check('"Více" sheet');
        const inMore = await page.locator('.dlg .more-list a').evaluateAll((as) => as.map((a) => a.getAttribute('href').slice(1)));
        for (const r of ROUTES.filter((x) => !inBar.includes(x)).concat(['dotaznik', 'uvod'])) T.ok(inMore.includes(r), `${tag}: "Více" has no link to #${r}`);
        await page.click('.dlg .more-list a[href="#upravy"]');
        await page.waitForTimeout(150);
        T.ok((await page.evaluate(() => location.hash)) === '#upravy' && (await page.locator('.dlg').count()) === 0, `${tag}: "Více" → Úpravy did not navigate and close`);
        T.ok(await page.locator('#tab-more.on').count() === 1, `${tag}: "Více" not marked while on a tab behind it`);
      }
      // deleting the plan asks first, in a small dialog; "Nechat" keeps everything
      await page.goto(BASE + '#upravy');
      await page.click('#wipe');
      T.ok(await page.locator('.dlg-box.confirm').isVisible(), `${tag}: delete confirmation did not open`);
      await check('delete confirmation');
      await page.click('.dlg-box.confirm [data-close]');
      T.ok(await page.locator('.dlg').count() === 0 && (await page.evaluate(() => !!localStorage.getItem('tp:v1'))), `${tag}: "Nechat" should keep the plan`);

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
