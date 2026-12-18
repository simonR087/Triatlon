// Browser test of the time fields on a phone: the number pad has no colon, so typing digits only
// must give mm:ss / h:mm:ss, and every time field must ask for the number pad.
//   node e2e-time.js
const { chromium, BASE, checker, open, fillWizard } = require('./testlib.js');

(async () => {
  const T = checker('e2e-time');
  const browser = await chromium.launch();
  const { ctx, page, errors } = await open(browser, { vp: 'mobile' });
  await page.goto(BASE + '#dotaznik');
  await page.waitForSelector('#t400', { state: 'attached' });
  const type = async (sel, keys) => {
    await page.evaluate((s) => { const el = document.querySelector(s); el.value = ''; }, sel);
    await page.locator(sel).pressSequentially(keys, { delay: 5 });
    return page.locator(sel).inputValue();
  };
  // the fields are on a later wizard step: show them all for the typing test
  await page.evaluate(() => document.querySelectorAll('[data-step]').forEach((s) => { s.hidden = false; }));
  for (const [sel, keys, want] of [['#t400', '720', '7:20'], ['#t200', '0330', '3:30'], ['#runTime', '4930', '49:30'],
    ['#runTime', '14930', '1:49:30'], ['#t400', '7.20', '7:20'], ['#t400', '7:20', '7:20'], ['#targetTime', '54500', '5:45:00']]) {
    const got = await type(sel, keys);
    T.ok(got === want, `${sel}: typing "${keys}" gave "${got}", expected "${want}"`);
  }
  // backspace keeps what is left
  await page.locator('#t400').focus(); await page.locator('#t400').press('End'); await page.locator('#t400').press('Backspace');
  const bs = await page.locator('#t400').inputValue();
  T.ok(bs === '7:2', `backspace should just delete one character, got "${bs}"`);
  for (const id of ['t400', 't200', 'runTime', 'targetTime'])
    T.ok(await page.locator('#' + id).getAttribute('inputmode') === 'numeric', `#${id} should open the number pad`);

  // the whole wizard still works with digits typed this way, and the Zones tab fields behave the same
  await fillWizard(page);
  await page.goto(BASE + '#zony'); await page.waitForSelector('#z400');
  for (const id of ['z400', 'z200']) {
    T.ok(await page.locator('#' + id).getAttribute('inputmode') === 'numeric', `#${id} should open the number pad`);
    await page.locator('#' + id).fill('');
    await page.locator('#' + id).pressSequentially(id === 'z400' ? '715' : '325', { delay: 5 });
  }
  T.ok(await page.locator('#z400').inputValue() === '7:15' && await page.locator('#z200').inputValue() === '3:25', 'Zones swim test should get colons');
  for (const e of errors) T.fail(e);
  await ctx.close(); await browser.close();
  T.done();
})().catch((e) => { console.error(e); process.exit(1); });
