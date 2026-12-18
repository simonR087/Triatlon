// Browser test of moving sessions (for people whose week depends on work):
// one session to another day, a whole week re-planned around the free days, two days swapped,
// undo of each, the list in Úpravy, the calendar export and that everything survives a reload.
//   node e2e-moves.js
const { chromium, BASE, checker, open, fillWizard } = require('./testlib.js');

const rows = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.days .day')].map((d) => [
  d.querySelector('.d b').textContent.trim(),
  [...d.querySelectorAll('.sess')].map((s) => ({ id: s.dataset.sess, t: s.querySelector('.t').textContent.trim(), moved: s.classList.contains('moved'), skip: s.classList.contains('skip'), done: s.classList.contains('done') })),
])));
const state = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('tp:v1')));

(async () => {
  const T = checker('e2e-moves');
  const browser = await chromium.launch();
  const { ctx, page, errors } = await open(browser, { vp: 'mobile' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE.startsWith('file:') ? undefined : new URL(BASE).origin }).catch(() => {});
  await fillWizard(page); // plan starts Monday 21. 12. 2026
  await ctx.clock.setSystemTime(new Date('2026-12-22T09:00:00')); // Tuesday of week 1
  await page.reload();
  await page.waitForSelector('.days .day');
  const orig = await rows(page);
  const DAYS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
  T.ok(DAYS.every((d) => orig[d]), 'week should list all 7 days');
  T.ok(await page.locator('.bib').count() === 1, 'today block (bib) missing on the current week');

  // 1) one session to another day, from its detail
  const wed = orig['St'][0];
  await page.locator(`.sess[data-sess="${wed.id}"]`).click();
  await page.locator('.mv-days button[data-mvto="2026-12-24"]').click();
  await page.waitForTimeout(150);
  let r = await rows(page);
  const moved = r['Čt'].find((x) => x.id === wed.id);
  T.ok(moved && moved.moved, 'moved session should be on Thursday and marked');
  T.ok(!r['St'].some((x) => x.id === wed.id), 'moved session should leave Wednesday');
  T.ok(/z st/i.test(await page.locator(`.sess[data-sess="${wed.id}"] .b-moved`).innerText()), 'badge should say where it came from');
  let S = await state(page);
  T.ok(S.moves && S.moves[wed.id] === '2026-12-24', 'move should be saved');

  // the calendar export follows the move
  const ics = await page.evaluate(async () => { location.hash = '#upravy'; await new Promise((r) => setTimeout(r, 150)); document.getElementById('ics-copy').click(); await new Promise((r) => setTimeout(r, 150)); return navigator.clipboard.readText().catch(() => ''); });
  if (ics) {
    const ev = ics.split('BEGIN:VEVENT').find((e) => e.includes('UID:' + wed.id + '@'));
    T.ok(ev && ev.includes('DTSTART;VALUE=DATE:20261224'), 'calendar export should use the new date');
  } else T.fail('could not read the calendar export from the clipboard');
  T.ok(/St 23\. 12\. → Čt 24\. 12\./.test(await page.locator('#v-app').innerText()), 'Úpravy should list the move');

  // survives a reload
  await page.goto(BASE + '#plan');
  await page.reload();
  r = await rows(page);
  T.ok(r['Čt'].some((x) => x.id === wed.id && x.moved), 'move should survive a reload');

  // back to the original day from the detail ("Vrátit")
  await page.locator(`.sess[data-sess="${wed.id}"]`).click();
  await page.locator('.mv-hint [data-mvto="2026-12-23"]').click();
  await page.waitForTimeout(150);
  r = await rows(page);
  T.ok(r['St'].some((x) => x.id === wed.id && !x.moved), '"Vrátit" should put it back on Wednesday');
  S = await state(page);
  T.ok(!S.moves || !S.moves[wed.id], 'a session back on its day should not keep a move');

  // 2) re-plan the week: with every day still free nothing moves; then Wednesday and Friday are taken by work
  await page.click('[data-replan]');
  T.ok(await page.locator('#rp-plan .mv-x').count() > 0, 'the re-plan preview should list the week');
  T.ok(await page.locator('#rp-plan .mv-x.new').count() === 0, 'with every day still free, re-planning should propose no moves');
  for (const d of [2, 4]) { const b = page.locator(`#rp-days button[data-d="${d}"]`); if ((await b.getAttribute('aria-pressed')) === 'true') await b.click(); }
  T.ok(await page.locator('#rp-days button[data-d="0"]').isDisabled(), 'days before today cannot be chosen');
  T.ok(await page.locator('#rp-plan .mv-x.new').count() > 0, 'sessions from the busy days should move');
  await page.click('#rp-go');
  await page.waitForTimeout(150);
  r = await rows(page);
  const live = (xs) => xs.filter((x) => !x.skip);
  // what was on a day that stays free keeps its day, unless a long or key session needed it
  for (const d of ['Út', 'Čt', 'So', 'Ne']) for (const x of orig[d]) {
    const now = Object.entries(r).find(([, xs]) => xs.some((y) => y.id === x.id));
    T.ok(now && (now[0] === d || !/Posilování/.test(x.t)), `${x.t} should stay on ${d} (now ${now && now[0]})`);
  }
  T.ok(live(r['St']).length === 0 && live(r['Pá']).length === 0, 'nothing should stay on the busy days');
  const all = Object.values(r).flat();
  T.ok(all.length === Object.values(orig).flat().length, 're-planning must not lose sessions (dropped ones stay, marked skipped)');
  S = await state(page);
  const plan = await page.evaluate(() => window.TriGen && true);
  T.ok(plan, 'generator still on the page');
  for (const [d, xs] of Object.entries(r)) {
    const endu = live(xs).filter((x) => !/Posilování/.test(x.t));
    T.ok(endu.length <= 2, `${d}: at most two endurance sessions after re-planning (has ${endu.length})`);
  }
  const autoSkips = Object.values(S.status || {}).filter((v) => v.auto).length;
  T.ok(all.filter((x) => x.skip).length === autoSkips, 'dropped sessions are marked as skipped (auto)');

  // undo the whole week
  await page.click('[data-unplan]');
  await page.waitForTimeout(150);
  r = await rows(page);
  T.ok(JSON.stringify(r) === JSON.stringify(orig), '"Původní rozvrh" should restore the generated week');

  // 3) swap Saturday and Sunday
  await page.click('[data-replan]');
  await page.selectOption('#sw-a', '2026-12-26');
  await page.selectOption('#sw-b', '2026-12-27');
  await page.click('#sw-go');
  await page.waitForTimeout(150);
  r = await rows(page);
  T.ok(JSON.stringify(r['So'].map((x) => x.id).sort()) === JSON.stringify(orig['Ne'].map((x) => x.id).sort()), 'Sunday sessions should now be on Saturday');
  T.ok(JSON.stringify(r['Ne'].map((x) => x.id).sort()) === JSON.stringify(orig['So'].map((x) => x.id).sort()), 'Saturday sessions should now be on Sunday');

  // 4) Úpravy: undo all moves at once
  await page.goto(BASE + '#upravy');
  T.ok(await page.locator('[data-unmove]').count() >= 2, 'Úpravy should list each moved session');
  await page.click('#unmove-all');
  await page.goto(BASE + '#plan');
  r = await rows(page);
  T.ok(JSON.stringify(r) === JSON.stringify(orig), '"Vrátit všechny přesuny" should restore the week');

  // 5) a later week has no "today" block and its moves stay inside that week
  await page.click('#wnext');
  T.ok(await page.locator('.bib').count() === 0, 'no today block on a future week');
  await page.locator('.sess').first().click();
  const dates = await page.locator('.mv-days button[data-mvto]').evaluateAll((bs) => bs.map((b) => b.dataset.mvto));
  T.ok(dates.length === 7 && dates[0] === '2026-12-28' && dates[6] === '2027-01-03', 'move targets are the days of that week');
  await page.keyboard.press('Escape');

  for (const e of errors) T.fail(e);
  await browser.close();
  T.done();
})().catch((e) => { console.error(e); process.exit(1); });
