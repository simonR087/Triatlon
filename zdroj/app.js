// Page logic: hash router, questionnaire, plan views, zones, race, adjustments, food tab.
// Everything stays in this browser (localStorage). No network calls.
{
  const G = window.TriGen, F = G.fmt;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const KEY = 'tp:v1', NKEY = 'tp:jidlo:v1';
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };
  const pad = (n) => String(n).padStart(2, '0');
  const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const { addD, dowOf, mondayOf, diffD } = G.date;
  const DOWS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
  const DOWL = ['pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota', 'neděle'];
  const todayOf = (iso) => { const d = new Date(iso); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const dShort = (s) => { const [, m, d] = s.split('-').map(Number); return d + '. ' + m + '.'; };
  const dLong = (s) => { const [y, m, d] = s.split('-').map(Number); return d + '. ' + m + '. ' + y; };
  const SP = {
    swim: { l: 'Plavání', d: 'sw' }, bike: { l: 'Kolo', d: 'bk' }, run: { l: 'Běh', d: 'rn' },
    brick: { l: 'Kolo + běh', d: 'bk' }, strength: { l: 'Posilování', d: 'st' }, race: { l: 'Závod', d: 'rn' },
  };
  const PH_CLASS = { prep: 'ph-prep', base: 'ph-base', build: 'ph-build', peak: 'ph-peak', taper: 'ph-taper', race: 'ph-race' };
  const ico = (n, c) => `<svg class="ic${c ? ' ' + c : ''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const spIco = (sp) => (sp === 'brick' ? ico('bike') + ico('run') : ico({ swim: 'swim', bike: 'bike', run: 'run', strength: 'strength', race: 'race' }[sp] || 'dot'));
  // "1 h 30 min" -> numbers in <b> (shown big), units stay small
  const numHtml = (t) => String(t).split(/(\d(?:[\d\u00a0\u202f\u2009 ,.:]*\d)?)/).map((x, i) => (i % 2 ? `<b>${esc(x)}</b>` : esc(x))).join('');
  const pad2 = (n) => String(n).padStart(2, '0');
  // "3 h 30 min" -> "3<small>h</small>30<small>min</small>" (inside a big number)
  const unitHtml = (t) => String(t).split(/(\d(?:[\d\u00a0\u202f\u2009 ,.:]*\d)?)/).map((x, i) => (i % 2 ? esc(x) : x.trim() ? `<small>${esc(x.trim())}</small>` : '')).join('');
  // photos are embedded once in <template id="photo-store"> and copied where a screen needs them
  const photoEl = (id) => { const tpl = document.getElementById('photo-store'); return id && tpl ? tpl.content.querySelector(`[data-photo="${id}"]`) : null; };
  // each slot names its favourite picture first, then stand-ins; the first one embedded is used
  const pickPhoto = (...ids) => ids.find((id) => photoEl(id)) || null;
  const photoHtml = (id, still) => { const el = photoEl(id); if (!el) return ''; return still ? el.innerHTML.replace('class="photo drift"', 'class="photo"') : el.innerHTML; };
  const creditHtml = (id, cls = 'cr') => { const el = photoEl(id); return el ? `<span class="${cls}">${esc(el.dataset.credit)}</span>` : ''; };
  // a cover: the picture, a dark gradient and the content on top of it
  const cover = (id, inner, cls) => `<section class="cover ${cls || ''}">${photoHtml(id)}<div class="cover-in">${inner}</div>${creditHtml(id)}</section>`;
  const SPORT_PHOTO = { swim: ['swim', 'hero'], bike: ['bike', 'aero'], brick: ['aero', 'bike'], run: ['run'], race: ['finish', 'hero'] };
  const sportPhoto = (sp) => pickPhoto(...(SPORT_PHOTO[sp] || []));
  function tabHead(ids, title, lead) {
    const id = ids ? pickPhoto(...[].concat(ids)) : null;
    const inner = `<h1>${title}</h1>${lead ? `<p>${lead}</p>` : ''}`;
    return id ? cover(id, inner, 'tab-cover') : `<div class="tab-h">${inner}</div>`;
  }

  // Time fields (mm:ss, h:mm:ss): a phone's number pad has no colon, so the colons are put in as you
  // type the digits ("720" -> "7:20", "14930" -> "1:49:30"); a dot, comma or space works too.
  function fmtTime(v) {
    const d = v.replace(/\D/g, '').replace(/^0+(?=\d{3})/, '').slice(0, 6);
    if (d.length < 3) return d;
    return d.length <= 4 ? d.slice(0, -2) + ':' + d.slice(-2) : d.slice(0, -4) + ':' + d.slice(-4, -2) + ':' + d.slice(-2);
  }
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || !el.hasAttribute('data-time')) return;
    if (e.inputType && e.inputType.startsWith('delete')) return; // backspace stays as typed
    const f = fmtTime(el.value);
    if (f !== el.value) el.value = f;
  });

  let S = store.get(KEY);
  if (!S || typeof S !== 'object' || !S.profile) S = null;
  let PLAN = null, curWeek = null;
  function rebuild() {
    PLAN = null;
    if (!S) return;
    try { PLAN = G.build(S.profile, S.events || []); } catch (e) { PLAN = { error: e.message }; }
    applyMoves();
  }
  function save() { if (S) store.set(KEY, S); }
  rebuild();

  function toast(msg) {
    $$('.toast').forEach((x) => x.remove());
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  // ---------- small render helpers ----------
  const sessDur = (s) => {
    if (s.sport === 'swim') return F.meters(s.m) + ' · ' + F.dur(s.durMin);
    if (s.sport === 'brick' && s.runMin && s.type === 'brick') return F.dur(s.bikeMin) + ' + ' + s.runMin + ' min běh';
    if (s.sport === 'run' && s.km) return F.dur(s.durMin) + ' · ~' + F.num(s.km, 1) + ' km';
    if (s.sport === 'race') return '~' + F.hms(PLAN.race.total);
    return F.dur(s.durMin);
  };
  const mainText = (s) => { if (s.exercises) { const t = s.exercises.map((e) => e.name.replace(/ s (jednoručkou|jednoručkami|činkou|gumou|osou.*)$/, '')).join(' · '); return t.length > 120 ? t.slice(0, 117) + '…' : t; } const m = (s.steps || []).find((x) => x.kind === 'main'); const t = m ? m.text : s.why || ''; return t.length > 120 ? t.slice(0, 117) + '…' : t; };
  const status = (s) => (S && S.status && S.status[s.id]) || null;
  // duration: the first part big ("1 h 30 min"), the rest under it ("~11,6 km", "+ 20 min běh")
  const durHtml = (s) => {
    const t = sessDur(s), i = t.indexOf(' · '), j = t.indexOf(' + ');
    const [big, sub] = j > 0 ? [t.slice(0, j), '+ ' + t.slice(j + 3)] : i > 0 ? [t.slice(0, i), t.slice(i + 3)] : [t, ''];
    return numHtml(big) + (sub ? `<span class="sub">${esc(sub)}</span>` : '');
  };
  function sessMarks(s, st) {
    const rr = st && st.res;
    return (st && st.s === 'done' ? `<span class="badge b-ok">${ico('check', 'xs')}hotovo</span>` : '') + (rr && rr.feel ? `<span class="badge b-muted">${FEEL_L[rr.feel]}</span>` : '') + (s.hard && s.sport !== 'race' ? '<span class="badge b-hard">klíčový</span>' : '') + (s.strLight ? '<span class="badge b-muted">lehčí</span>' : '') + (s.test ? '<span class="badge b-muted">test</span>' : '') + (s.status === 'sick' ? '<span class="badge b-muted">nemoc</span>' : s.status === 'missed' ? '<span class="badge b-muted">vynecháno</span>' : '') + (s.movedFrom ? `<span class="badge b-moved" title="Přesunuto z ${DOWL[dowOf(s.movedFrom)]}">${ico('swap', 'xs')}z ${DOWS[dowOf(s.movedFrom)].toLowerCase()}</span>` : '');
  }
  function sessBtn(s) {
    const st = status(s);
    const cls = ['sess', 'c-' + s.sport, st && st.s === 'done' ? 'done' : '', st && st.s === 'skip' ? 'skip' : '', s.status !== 'planned' ? 'sick' : '', s.movedFrom ? 'moved' : ''].filter(Boolean).join(' ');
    const ph = s.phase2 ? `<span class="ph">${s.phase2 === 'am' ? '1. fáze' : '2. fáze'}</span>` : '';
    return `<button type="button" class="${cls}" data-sess="${esc(s.id)}"><span class="si">${spIco(s.sport)}</span><span><span class="t">${ph}${esc(s.title)}</span><span class="mks">${sessMarks(s, st)}</span><span class="s">${esc(mainText(s))}</span></span><span class="r">${durHtml(s)}</span></button>`;
  }
  const findSess = (id) => { for (const w of PLAN.weeks) for (const s of w.sessions.concat(w.extras)) if (s.id === id) return { s, w }; return null; };

  // ---------- router ----------
  const APP_ROUTES = ['plan', 'prehled', 'zony', 'zavod', 'upravy', 'jidlo', 'fit'];
  // on a phone these three live behind "Více" in the tab bar
  const MORE_ROUTES = ['zavod', 'upravy', 'fit'];
  const raceLabel = () => (S && S.profile && S.profile.mode === 'open' ? 'Odhad výkonu' : 'Závod');
  function route() {
    if (location.hash.startsWith('#prenos=')) xferFromHash();
    $$('a[href="#zavod"]').forEach((a) => { if (a.closest('.dlg')) return; const l = $('.tl', a); (l || a).textContent = raceLabel(); });
    let h = location.hash.slice(1);
    const known = ['uvod', 'dotaznik', ...APP_ROUTES];
    if (!known.includes(h)) h = S ? 'plan' : 'uvod';
    if (APP_ROUTES.includes(h) && h !== 'jidlo' && h !== 'fit' && !S) h = 'uvod';
    document.body.dataset.view = APP_ROUTES.includes(h) ? 'app' : h;
    $('#v-uvod').hidden = h !== 'uvod';
    $('#v-dotaznik').hidden = h !== 'dotaznik';
    $('#v-app').hidden = !APP_ROUTES.includes(h);
    $$('[data-need-plan]').forEach((e) => (e.hidden = !S));
    $('#nav-cta').textContent = S ? 'Nový plán' : 'Vytvořit plán';
    $$('.nav a, #tabs a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + h));
    $$('#tabs a').forEach((a) => { if (a.getAttribute('aria-current') !== null) a.setAttribute('aria-current', 'page'); });
    $$('#tabs a').forEach((a) => { if (!S && a.getAttribute('href') !== '#jidlo' && a.getAttribute('href') !== '#fit') a.hidden = true; else a.hidden = false; });
    $('#tabs').classList.toggle('no-plan', !S);
    $('#tab-more').classList.toggle('on', !!S && MORE_ROUTES.includes(h));
    $('#side-edit').hidden = !S;
    if (APP_ROUTES.includes(h)) sideRace();
    if (h === 'uvod') renderLanding();
    else if (h === 'dotaznik') wizOpen();
    else renderApp(h);
    document.title = { uvod: 'Triatlonový plán na míru', dotaznik: 'Dotazník – Triatlonový plán', plan: 'Můj týden – Triatlonový plán', prehled: 'Celý plán – Triatlonový plán', zony: 'Zóny – Triatlonový plán', zavod: 'Závod – Triatlonový plán', upravy: 'Úpravy – Triatlonový plán', jidlo: 'Jídlo – Triatlonový plán', fit: 'Fitting – Triatlonový plán' }[h];
  }
  window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });

  // the race (or the end of the block) in the sidebar; on a phone only the countdown shows in the top bar
  function sideRace() {
    const box = $('#side-race');
    if (!S || !PLAN || PLAN.error) { box.innerHTML = S ? '' : '<a class="btn btn-signal btn-sm" href="#dotaznik">Vytvořit plán</a>'; return; }
    const sm = PLAN.summary, pr = S.profile, D = G.DIST[pr.dist], n = diffD(todayStr(), sm.raceDate);
    const days = (x) => (x === 1 ? 'den' : x >= 2 && x <= 4 ? 'dny' : 'dní');
    box.innerHTML = sm.open
      ? `<p class="cap">Blok ${sm.blockNo || 1} končí za</p><b>${Math.max(0, n)}<small>${days(Math.max(0, n))}</small></b><span>${esc(D ? D.short : '')} · ${PLAN.weeks.length} týdnů</span>`
      : `<p class="cap">Do závodu</p><b>${n >= 0 ? n : '–'}<small>${n >= 0 ? days(n) : ''}</small></b><span>${esc(pr.raceName || (D ? D.label : ''))} · ${dShort(pr.raceDate)}</span>`;
  }
  // phone tab bar: "Více" opens a sheet with the remaining tabs and the questionnaire
  $('#tab-more').addEventListener('click', () => {
    const h = location.hash.slice(1) || 'plan';
    const L = (S ? [['zavod', 'race', raceLabel()], ['fit', 'fit', 'Fitting'], ['upravy', 'adjust', 'Úpravy'], ['dotaznik', 'edit', 'Upravit odpovědi']] : [['dotaznik', 'plus', 'Vytvořit plán'], ['fit', 'fit', 'Fitting']]).concat([['uvod', 'home', 'Úvodní stránka']]);
    dialog(`<div class="dlg-head"><h2>Další</h2><button class="ibtn" data-close aria-label="Zavřít">${ico('close')}</button></div>
      <nav class="more-list" aria-label="Další záložky">${L.map(([k, i, l]) => `<a href="#${k}" data-close${k === h ? ' aria-current="page"' : ''}>${ico(i)}${esc(l)}</a>`).join('')}<button type="button" data-close data-xf="${S || store.get(NKEY) || Object.keys(store.get(FKEY) || {}).length ? 'send' : 'load'}">${ico('xfer')}Přenos dat</button></nav>`);
  });

  // ---------- landing ----------
  let landingDone = false;
  function renderLanding() {
    if (landingDone) return;
    landingDone = true;
    const rows = Object.entries(G.DIST).map(([k, D]) => {
      const sw = D.swimM / 100 * 120, bk = D.bikeKm / 30 * 3600, rn = D.runKm * 330, tot = sw + bk + rn;
      const pc = (x) => Math.round((x / tot) * 100);
      return `<tr><td>${esc(D.label)}${k === 'half' ? ' <span class="muted small">(„půlka“)</span>' : ''}<div class="racebar" aria-hidden="true"><div class="sw" style="width:${pc(sw)}%"></div><div class="bk" style="width:${pc(bk)}%"></div><div class="rn" style="width:${pc(rn)}%"></div></div><span class="small muted">${pc(sw)} / ${pc(bk)} / ${pc(rn)} %</span></td>
        <td>${F.meters(D.swimM)} · ${D.bikeKm} km · ${F.num(D.runKm, 1)} km</td><td>${D.ideal}+ týdnů<br><span class="small muted">aspoň ${D.minDays} dny týdně</span></td><td class="r" data-l="vrchol týdně">${F.num(D.peak[0], 1)}–${F.num(D.peak[2], 1)} h</td></tr>`;
    }).join('');
    // photos: the start behind the title, swim / bike / run side by side, the finish near the end
    const hero = pickPhoto('hero');
    if (hero) { $('#ph-hero').outerHTML = photoHtml(hero).replace('<figure ', '<figure id="ph-hero" '); $('#hero-cr').textContent = photoEl(hero).dataset.credit; $('#hero-cr').hidden = false; }
    const fin = pickPhoto('finish', 'run');
    if (fin) $('#ph-band').innerHTML = `${photoHtml(fin)}<div class="band-in"><div class="wrap"><p class="big">Do cíle s&nbsp;plánem, který počítá s&nbsp;prací i&nbsp;únavou</p><a class="btn btn-signal btn-lg" href="#dotaznik">Vytvořit plán</a></div></div>${creditHtml(fin)}`;
    const TRIO = [['swim', 'Plavání', 'Tempo na 100 m z testu 400 + 200 m'], ['bike', 'Kolo', 'Watty z FTP, nebo tep a pocit'], ['run', 'Běh', 'Tempa z posledního závodu nebo testu']];
    const trio = TRIO.map(([k, l, d]) => [k === 'bike' ? pickPhoto('bike', 'aero') : pickPhoto(k), l, d]).filter(([k]) => k);
    if (trio.length === 3) {
      $('#ph-trio .trio').innerHTML = trio.map(([k, l, d], i) => `<figure class="tri-f">${photoHtml(k, true)}<figcaption><i>0${i + 1}</i><b>${l}</b><span>${d}</span></figcaption></figure>`).join('');
      $('#ph-trio').hidden = false;
    }
    $('#dist-cards').innerHTML = `<table class="dist-table"><thead><tr><th class="cap">Trať</th><th class="cap">Plavání · kolo · běh</th><th class="cap">Příprava</th><th class="cap" style="text-align:right">Vrchol týdně</th></tr></thead><tbody>${rows}</tbody></table>`;
    // live example from the generator
    try {
      const ex = G.build({ dist: 'olympic', startDate: '2027-01-04', raceDate: '2027-06-13', triExp: '1', swimSkill: '400-1500', swimKm: 3, bikeH: 3, runKm: 20, longRideH: 1.5, longRunKm: 10, longSwimM: 1200, css: { t400: '7:40', t200: '3:40' }, ftp: 210, runPerf: { distM: 10000, timeS: '50:00', monthsAgo: 0 }, days: [1, 2, 3, 4, 5, 6], longBikeDay: 5, longRunDay: 6, hoursMax: 9, weightKg: 75, strength: true }, []);
      const w = ex.weeks.find((x) => x.phase === 'build' && !x.isDeload) || ex.weeks[6];
      $('#pv-title').textContent = `Týden ${w.index + 1} · ${w.phaseLabel}`;
      $('#pv-chip').textContent = 'Olympijský triatlon';
      $('#pv-week').innerHTML = [0, 1, 2, 3, 4, 5, 6].map((d) => {
        const ss = w.sessions.filter((s) => s.dow === d);
        return `<div class="pv-day${ss.length ? '' : ' rest'}"><b>${DOWS[d]}</b><span>${ss.length ? ss.map((s) => `<span class="pv-s">${spIco(s.sport)}${esc(s.title)}</span>`).join('') : '<span class="pv-s">Volno</span>'}</span><span class="pv-r">${ss.map((s) => (s.sport === 'swim' ? F.meters(s.m) : F.dur(s.durMin))).join('<br>')}</span></div>`;
      }).join('');
      $('#pv-note').textContent = 'Skutečný výstup algoritmu pro triatlonistu s 1 sezónou a asi 6 h tréninku týdně.';
    } catch (e) { $('#pv-week').textContent = ''; }
  }


  // Date fields: three selects (day, month, year) instead of the native picker, which
  // does not open in some embedded/sandboxed views. The original input stays (hidden) and
  // keeps the ISO value, so the rest of the code reads and writes .value as before.
  const MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
  const VAL = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  function enhanceDates(root) {
    for (const inp of $$('input[type=date]', root)) {
      const y0 = +todayStr().slice(0, 4);
      const box = document.createElement('span');
      box.className = 'datesel';
      box.innerHTML = `<select aria-label="Den"><option value="">den</option>${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${i + 1}.</option>`).join('')}</select><select aria-label="Měsíc"><option value="">měsíc</option>${MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select><select aria-label="Rok">${[y0 - 1, y0, y0 + 1, y0 + 2].map((y) => `<option value="${y}">${y}</option>`).join('')}</select>`;
      const [sd, sm, sy] = $$('select', box);
      const label = inp.id && root.querySelector(`label[for="${inp.id}"]`);
      inp.type = 'hidden';
      inp.after(box);
      if (label) label.htmlFor = '';
      if (label) label.addEventListener('click', () => sd.focus());
      const sync = () => {
        const v = VAL.get.call(inp);
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
        if (m) { sy.value = String(+m[1]); sm.value = String(+m[2]); sd.value = String(+m[3]); if (sy.value !== String(+m[1])) { sy.insertAdjacentHTML('beforeend', `<option value="${+m[1]}">${+m[1]}</option>`); sy.value = String(+m[1]); } }
        else { sd.value = ''; sm.value = ''; }
      };
      Object.defineProperty(inp, 'value', { configurable: true, get() { return VAL.get.call(inp); }, set(v) { VAL.set.call(inp, v); sync(); } });
      const onSel = () => {
        let v = '';
        if (sd.value && sm.value && sy.value) {
          const last = new Date(Date.UTC(+sy.value, +sm.value, 0)).getUTCDate();
          if (+sd.value > last) sd.value = String(last);
          v = sy.value + '-' + pad(sm.value) + '-' + pad(sd.value);
        }
        VAL.set.call(inp, v);
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      };
      [sd, sm, sy].forEach((x) => x.addEventListener('change', onSel));
      sync();
    }
  }

  // ---------- questionnaire ----------
  const HQ = ['Řekl ti někdy lékař, že máš onemocnění srdce nebo vysoký krevní tlak?', 'Cítíš při námaze bolest, tlak nebo svírání na hrudi?', 'Stalo se ti v posledním roce, že jsi omdlel(a) nebo ztratil(a) rovnováhu kvůli závrati?', 'Máš potíže s klouby, kostmi nebo svaly, které by se mohly tréninkem zhoršit?', 'Užíváš pravidelně léky na srdce, tlak, cukrovku nebo jiné chronické onemocnění?', 'Jsi těhotná nebo méně než 6 měsíců po porodu?', 'Víš o jiném zdravotním důvodu, proč bys neměl(a) začít s pravidelným tréninkem?'];
  let wizStep = 1, wizInit = false;
  const W = (id) => document.getElementById(id);
  function daysBox(name) { return [0, 1, 2, 3, 4, 5, 6].map((d) => `<label class="opt"><input type="checkbox" name="${name}" value="${d}"><span>${DOWS[d]}</span></label>`).join(''); }

  // lab results (lactate / gas exchange test): same fields in the questionnaire and in the Zones tab
  const LAB_F = [['runLt1Hr', 'Běh – tep na 1. prahu (LT1)', 'number', 'např. 150'], ['runLt1Pace', 'Běh – tempo na LT1 (min/km)', 'text', 'např. 5:20'],
    ['runLt2Hr', 'Běh – tep na 2. prahu (LT2)', 'number', 'např. 172'], ['runLt2Pace', 'Běh – tempo na LT2 (min/km)', 'text', 'např. 4:25'],
    ['bikeLt1Hr', 'Kolo – tep na LT1', 'number', 'např. 142'], ['bikeLt1W', 'Kolo – výkon na LT1 (W)', 'number', 'např. 190'],
    ['bikeLt2Hr', 'Kolo – tep na LT2', 'number', 'např. 165'], ['bikeLt2W', 'Kolo – výkon na LT2 (W)', 'number', 'např. 260']];
  function labHtml(pfx, lab) {
    lab = lab || {};
    return `<div class="lab-grid">${LAB_F.map(([k, l, t, ph]) => `<div class="field"><label for="${pfx}${k}">${l}</label><input id="${pfx}${k}" data-lab="${k}" type="${t}" ${t === 'text' ? 'inputmode="numeric" data-time' : 'min="40" max="600"'} placeholder="${ph}" value="${esc(lab[k] || '')}"></div>`).join('')}</div>
      <p class="small muted">Stačí vyplnit, co z protokolu máš. LT1 bývá v protokolu jako aerobní práh (kolem 2 mmol/l laktátu), LT2 jako anaerobní práh (kolem 4 mmol/l). Výkon na LT2 nahradí FTP, tempo na LT2 prahové tempo běhu a z tepů se spočítají tepové zóny pro každý sport zvlášť.</p>`;
  }
  function labRead(root) {
    const o = {};
    $$('[data-lab]', root).forEach((i) => { const v = i.value.trim(); if (v) o[i.dataset.lab] = i.type === 'number' ? +v : v; });
    return Object.keys(o).length ? o : null;
  }
  function labCheck(lab, maxHr) {
    if (!lab) return '';
    const pt = G.parseTime;
    for (const sp of ['run', 'bike']) { const a = +lab[sp + 'Lt1Hr'], b = +lab[sp + 'Lt2Hr']; if (a && b && a >= b) return 'Tep na LT1 musí být nižší než na LT2.'; if (b && maxHr && b >= maxHr) return 'Tep na LT2 musí být nižší než maximální tep.'; }
    for (const k of ['runLt1Pace', 'runLt2Pace']) if (lab[k] && !(pt(lab[k]) >= 170 && pt(lab[k]) <= 900)) return 'Tempo zadej jako min:s na km, třeba 4:25.';
    if (lab.runLt1Pace && lab.runLt2Pace && pt(lab.runLt1Pace) <= pt(lab.runLt2Pace)) return 'Tempo na LT1 musí být pomalejší než na LT2.';
    if (lab.bikeLt1W && lab.bikeLt2W && +lab.bikeLt1W >= +lab.bikeLt2W) return 'Výkon na LT1 musí být nižší než na LT2.';
    if (lab.bikeLt2W && !(+lab.bikeLt2W >= 60 && +lab.bikeLt2W <= 500)) return 'Výkon na LT2 zadej mezi 60 a 500 W.';
    return '';
  }

  function wizSetup() {
    if (wizInit) return;
    wizInit = true;
    $('#hq').innerHTML = HQ.map((q, i) => `<div class="yn"><span class="yn-q">${q}</span><span class="seg" role="radiogroup" aria-label="${esc(q)}"><label><input type="radio" name="h${i}" value="no"><span>Ne</span></label><label><input type="radio" name="h${i}" value="yes"><span>Ano</span></label></span></div>`).join('');
    $$('[data-days]').forEach((b) => (b.innerHTML = daysBox(b.dataset.days)));
    enhanceDates($('#wiz'));
    $('#lab-wiz').innerHTML = labHtml('w-', null);
    $('#dist-opts').innerHTML = Object.entries(G.DIST).map(([k, D]) => `<label class="opt"><input type="radio" name="dist" value="${k}"><span>${esc(D.short)}<small>${F.meters(D.swimM)} / ${D.bikeKm} / ${F.num(D.runKm, 1)} km</small></span></label>`).join('');
    const opt = (v, l) => `<option value="${v}">${l}</option>`;
    $('#longBikeDay').innerHTML = DOWL.map((l, i) => opt(i, l)).join('');
    $('#longRunDay').innerHTML = DOWL.map((l, i) => opt(i, l)).join('');
    $('#hoursMax').innerHTML = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 25, 28, 30].map((h) => opt(h, h + ' h')).join('');
    const t = todayStr(), m0 = mondayOf(t);
    const starts = [dowOf(t) <= 2 ? m0 : null, addD(m0, 7), addD(m0, 14)].filter(Boolean);
    $('#startDate').innerHTML = starts.map((d, i) => opt(d, (d === m0 ? 'tento týden' : i === 0 || d === addD(m0, 7) ? 'příští týden' : 'za dva týdny') + ' (od pondělí ' + dShort(d) + ')')).join('');
    const f = $('#wiz');
    f.addEventListener('input', wizLive);
    f.addEventListener('change', wizLive);
    $('#all-no').addEventListener('click', () => { HQ.forEach((_, i) => { const r = f.querySelector(`input[name=h${i}][value=no]`); r.checked = true; }); wizLive(); });
    $('#w-back').addEventListener('click', () => wizGo(wizStep - 1));
    f.addEventListener('submit', (e) => { e.preventDefault(); if (!wizValidate(wizStep)) return; if (wizStep < 5) wizGo(wizStep + 1); else wizFinish(); });
    $('#suggest-date').addEventListener('click', () => {
      const d = f.querySelector('input[name=dist]:checked');
      const k = d ? d.value : 'olympic';
      const weeks = G.DIST[k].ideal + 3;
      W('raceDate').value = addD($('#startDate').value, 7 * weeks - 1);
      wizLive();
    });
  }
  function wizFill(pr) {
    const f = $('#wiz');
    const setv = (id, v) => { if (W(id) && v != null) W(id).value = v; };
    const radio = (n, v) => { const r = f.querySelector(`input[name=${n}][value="${v}"]`); if (r) r.checked = true; };
    setv('age', pr.age); setv('sex', pr.sex); radio('injury', pr.injury || 'none');
    HQ.forEach((_, i) => radio('h' + i, (pr.healthAns || [])[i] || 'no'));
    if (pr.healthFlag) W('health-ack').checked = true;
    radio('triExp', pr.triExp); radio('swimSkill', pr.swimSkill);
    ['swimKm', 'bikeH', 'runKm', 'currentH', 'longSwimM', 'longRideH', 'longRunKm', 'ftp', 'maxHr', 'lthr', 'weightKg', 'raceDate', 'raceName', 'course', 'targetTime'].forEach((k) => setv(k, pr[k]));
    if (pr.css) { setv('t400', pr.css.t400); setv('t200', pr.css.t200); }
    radio('power', pr.power ? '1' : '0');
    if (pr.runPerf) { setv('runDist', String(pr.runPerf.distM)); setv('runTime', pr.runPerf.timeS); setv('runAgo', pr.runPerf.monthsAgo); }
    radio('dist', pr.dist);
    const sd = $('#startDate');
    if (pr.startDate && ![...sd.options].some((o) => o.value === pr.startDate)) sd.insertAdjacentHTML('afterbegin', `<option value="${pr.startDate}">původní začátek (${dShort(pr.startDate)})</option>`);
    setv('startDate', pr.startDate);
    for (const n of ['days', 'poolDays', 'doubleDays']) f.querySelectorAll(`input[name=${n}]`).forEach((c) => (c.checked = (pr[n] || []).includes(+c.value)));
    radio('mode', pr.mode === 'open' ? 'open' : 'race'); $$('#lab-wiz [data-lab]').forEach((i) => (i.value = (pr.lab || {})[i.dataset.lab] || '')); if (pr.lab) $('#lab-det').open = true; setv('blockWeeks', pr.blockWeeks);
    setv('longBikeDay', pr.longBikeDay); setv('longRunDay', pr.longRunDay); setv('hoursMax', pr.hoursMax);
    W('trainer').checked = !!pr.trainer; setv('strengthN', String(pr.strengthN != null ? pr.strengthN : pr.strength === false ? 0 : 2)); setv('strEquip', pr.strEquip || 'none'); setv('strExp', pr.strExp || 'new'); W('doubles').checked = !!pr.doubles;
  }
  function wizOpen() {
    wizSetup();
    const f = $('#wiz');
    if (S && S.profile) wizFill(S.profile);
    else if (!f.dataset.filled) {
      f.dataset.filled = '1';
      [1, 2, 3, 4, 5, 6].forEach((d) => (f.querySelector(`input[name=days][value="${d}"]`).checked = true));
      W('longBikeDay').value = 5; W('longRunDay').value = 6; W('hoursMax').value = 8;
    }
    wizGo(1);
    wizLive();
  }
  // the photo beside the questionnaire changes with the step
  const WIZ_SIDE = [null, [['hero', 'swim'], 'Bezpečnost'], [['swim', 'hero'], 'Kde jsi teď'], [['aero', 'bike'], 'Výkonnost'], [['finish', 'hero'], 'Cíl'], [['run', 'bike'], 'Tvůj týden']];
  function wizGo(n) {
    wizStep = Math.max(1, Math.min(5, n));
    const [ids, lbl] = WIZ_SIDE[wizStep], ph = pickPhoto(...ids);
    $('#wiz-ph').innerHTML = ph ? photoHtml(ph) : '';
    $('#wiz-n').textContent = pad2(wizStep); $('#wiz-l').textContent = lbl;
    $$('#wiz .step').forEach((s) => (s.hidden = +s.dataset.step !== wizStep));
    $$('#wiz .progress i').forEach((i, k) => { i.classList.toggle('on', k < wizStep); i.classList.toggle('cur', k === wizStep - 1); });
    $('#w-back').hidden = wizStep === 1;
    $('#w-next').textContent = wizStep === 5 ? (S ? 'Přepočítat plán' : 'Vytvořit plán') : 'Pokračovat';
    $('#w-next').className = 'btn btn-lg ' + (wizStep === 5 ? 'btn-signal' : 'btn-primary');
    $('#w-back').className = 'btn btn-lg btn-ghost';
    window.scrollTo(0, 0);
  }
  const num = (id) => { const v = W(id).value.trim().replace(',', '.'); return v === '' ? null : +v; };
  function wizRead() {
    const f = $('#wiz');
    const r = (n) => { const x = f.querySelector(`input[name=${n}]:checked`); return x ? x.value : null; };
    const days = (n) => $$(`input[name=${n}]:checked`, f).map((c) => +c.value);
    const healthAns = HQ.map((_, i) => r('h' + i));
    const t400 = W('t400').value.trim(), t200 = W('t200').value.trim();
    const rd = W('runDist').value, rt = W('runTime').value.trim();
    return {
      v: 1, age: W('age').value, sex: W('sex').value, healthAns, healthFlag: healthAns.includes('yes'), injury: r('injury') || 'none',
      triExp: r('triExp') || 'none', swimSkill: r('swimSkill') || 'lt400',
      swimKm: num('swimKm') ?? 0, bikeH: num('bikeH') ?? 0, runKm: num('runKm') ?? 0, currentH: num('currentH'), longSwimM: num('longSwimM'), longRideH: num('longRideH'), longRunKm: num('longRunKm'),
      css: t400 && t200 ? { t400, t200 } : null, ftp: num('ftp'), power: r('power') === '1',
      runPerf: rd && rt ? { distM: +rd, timeS: rt, monthsAgo: +W('runAgo').value } : null,
      maxHr: num('maxHr'), lthr: num('lthr'), weightKg: num('weightKg'), lab: labRead($('#lab-wiz')),
      mode: r('mode') === 'open' ? 'open' : 'race', blockWeeks: +W('blockWeeks').value || 8,
      dist: r('dist'), raceDate: W('raceDate').value, raceName: W('raceName').value.trim().slice(0, 60), startDate: $('#startDate').value, course: W('course').value, targetTime: W('targetTime').value.trim(),
      days: days('days'), poolDays: days('poolDays'), doubleDays: days('doubleDays'), longBikeDay: +W('longBikeDay').value, longRunDay: +W('longRunDay').value, hoursMax: +W('hoursMax').value,
      trainer: W('trainer').checked, strengthN: +W('strengthN').value, strEquip: W('strEquip').value, strExp: W('strExp').value, doubles: W('doubles').checked,
    };
  }
  function wizLive() {
    const p = wizRead();
    W('u18').hidden = p.age !== 'u18';
    W('health-warn').hidden = !(p.healthFlag || p.injury === 'current');
    W('dbl-days').hidden = !p.doubles;
    W('str-more').hidden = !p.strengthN;
    // performance estimate
    const est = [];
    const pt = G.parseTime;
    if (p.css) { const a = pt(p.css.t400), b = pt(p.css.t200); if (a && b && a > b) est.push(`Plavecké prahové tempo (CSS) ${F.mmss((a - b) / 2)}/100 m`); else est.push('Čas na 400 m musí být delší než na 200 m.'); }
    if (p.ftp) est.push(`Kolo: zóna 2 kolem ${Math.round(p.ftp * 0.56)}–${Math.round(p.ftp * 0.75)} W`);
    if (p.runPerf && pt(p.runPerf.timeS)) { const T = G.runThreshold(p.runPerf.distM, pt(p.runPerf.timeS)); est.push(`Běh: prahové tempo asi ${F.mmss(T)}/km, lehký běh ${F.mmss(T * 1.15)}–${F.mmss(T * 1.29)}/km`); }
    W('perf-est').hidden = !est.length; W('perf-est').innerHTML = est.map((x) => `<p>${esc(x)}</p>`).join('');
    // timeline
    // race vs open mode: show the right fields
    const isOpen = p.mode === 'open';
    $$('[data-race-only]', $('#wiz')).forEach((x) => (x.hidden = isOpen));
    W('block-field').hidden = !isOpen; W('open-note').hidden = !isOpen;
    W('dist-lbl').textContent = isOpen ? 'Na jakou trať se chceš postupně chystat? (podle ní se rozloží čas mezi sporty)' : 'Trať';
    if (isOpen) {
      W('timeline').hidden = false;
      W('timeline').innerHTML = `<p><strong>Blok ${p.blockWeeks} týdnů</strong> od ${dLong(p.startDate)} do ${dLong(addD(p.startDate, 7 * p.blockWeeks - 1))}. Poslední týden je lehčí, s testy.</p>`;
    } else if (p.raceDate && p.startDate && p.raceDate > p.startDate) {
      const wk = Math.floor(diffD(p.startDate, mondayOf(p.raceDate)) / 7) + 1;
      const D = G.DIST[p.dist];
      W('timeline').hidden = false;
      W('timeline').innerHTML = `<p><strong>${wk} týdnů</strong> do závodu (${dLong(p.raceDate)}).${D ? ` Na ${esc(D.label.toLowerCase())} doporučujeme aspoň ${D.ideal} týdnů, když začínáš z menšího objemu.` : ''}</p>`;
    } else W('timeline').hidden = true;
    // doubles note + summary on the last step
    let P = null;
    try { if (p.dist && (p.raceDate || p.mode === 'open')) P = G.params(p); } catch (e) { P = null; }
    W('dbl-note').textContent = !P ? '' : P.level === 'adv' ? (p.hoursMax >= 7 ? 'Podle tvých odpovědí jsi pokročilý – dvoufázové dny můžeš zapnout.' : 'Na dvoufázové dny potřebuješ aspoň 7 h týdně.') : `Podle tvých odpovědí vycházíš jako „${G.LEVEL_LABEL[P.level].toLowerCase()}“ – dvoufázové dny plán zatím nepřidá, i když je zapneš.`;
    if (wizStep === 5 && P && p.days.length) {
      let pl = null;
      try { pl = G.build(p, []); } catch (e) { pl = null; }
      if (pl) {
        const crit = pl.warnings.filter((w) => w.level === 'critical');
        W('sum').hidden = false;
        W('sum').className = 'callout ' + (crit.length ? 'callout-critical' : 'callout-ok');
        W('sum').innerHTML = crit.length ? `<p><strong>${esc(crit[0].title)}</strong></p><p>${esc(crit[0].text)}</p><p class="small">Plán i tak uložíme a ukážeme ti, co s tím.</p>` : `<p><strong>${esc(pl.summary.levelLabel)} · ${pl.summary.weeks} týdnů · vrchol kolem ${F.num(Math.max(...pl.weeks.map((w) => w.load)), 1)} h týdně</strong></p><p class="small">Odhad závodního času podle současné výkonnosti: ${F.hms(pl.race.total)}${pl.summary.doubles ? ' · s dvoufázovými dny' : ''}.</p>`;
      }
    } else W('sum').hidden = true;
  }
  function wizValidate(step) {
    const p = wizRead();
    const errs = [];
    if (step === 1) {
      if (p.age === 'u18') errs.push('Plán je určený jen dospělým.');
      if (p.healthAns.some((x) => !x)) errs.push('Odpověz prosím na všechny zdravotní otázky.');
      if ((p.healthFlag || p.injury === 'current') && !W('health-ack').checked) errs.push('Potvrď prosím, že se poradíš s lékařem.');
    }
    if (step === 2) {
      for (const [k, max, l] of [['swimKm', 40, 'Plavání'], ['bikeH', 30, 'Kolo'], ['runKm', 200, 'Běh'], ['currentH', 35, 'Hodiny týdně']]) if (p[k] < 0 || p[k] > max) errs.push(`${l}: zadej číslo mezi 0 a ${max}.`);
      if (p.longRunKm != null && p.runKm > 0 && p.longRunKm > p.runKm * 1.01 && p.runKm > 0) errs.push('Nejdelší běh nemůže být delší než celý týden běhu.');
      if (p.longRideH != null && p.bikeH > 0 && p.longRideH > p.bikeH * 1.01) errs.push('Nejdelší jízda nemůže být delší než celý týden na kole.');
    }
    if (step === 3) {
      if (p.css) { const a = G.parseTime(p.css.t400), b = G.parseTime(p.css.t200); if (!a || !b || a <= b) errs.push('Zkontroluj časy plavání (mm:ss), 400 m musí být pomalejší než 200 m.'); else { const css = (a - b) / 2; if (css < 55 || css > 240) errs.push('Časy plavání vypadají nepravděpodobně – zkontroluj je.'); } }
      if ((W('t400').value.trim() || W('t200').value.trim()) && !p.css) errs.push('Pro výpočet plaveckých temp vyplň oba časy, nebo nech obě pole prázdná.');
      if (p.ftp != null && (p.ftp < 60 || p.ftp > 500)) errs.push('FTP zadej ve wattech (60–500).');
      if (W('runDist').value && !p.runPerf) errs.push('Doplň čas běžeckého závodu.');
      if (p.runPerf) { const t = G.parseTime(p.runPerf.timeS); const pace = t / (p.runPerf.distM / 1000); if (!t || pace < 160 || pace > 720) errs.push('Čas běhu vypadá nepravděpodobně – zadej ho jako mm:ss nebo h:mm:ss.'); }
      if (p.lthr && p.maxHr && p.lthr >= p.maxHr) errs.push('Prahový tep musí být nižší než maximální.');
      if (labCheck(p.lab, p.maxHr)) errs.push(labCheck(p.lab, p.maxHr));
    }
    if (step === 4) {
      if (!p.dist) errs.push('Vyber trať.');
      if (p.mode === 'open') { /* no race date */ } else if (!p.raceDate) errs.push('Zadej datum závodu (nebo si ho nech navrhnout).');
      else if (p.raceDate < addD(p.startDate, 7)) errs.push('Závod musí být aspoň týden po začátku plánu.');
      else if (diffD(p.startDate, p.raceDate) > 7 * 60) errs.push('Závod je moc daleko – plán počítá nejvýš 60 týdnů dopředu.');
      if (p.targetTime && !G.parseTime(p.targetTime)) errs.push('Cílový čas zadej jako h:mm:ss.');
    }
    if (step === 5) {
      if (p.days.length < 3) errs.push('Vyber aspoň 3 dny, kdy můžeš trénovat.');
      if (p.longBikeDay === p.longRunDay) errs.push('Dlouhé kolo a dlouhý běh dej na různé dny.');
      if (!p.days.includes(p.longBikeDay) || !p.days.includes(p.longRunDay)) errs.push('Dny pro dlouhé tréninky musí být mezi dny, kdy můžeš trénovat.');
    }
    const box = $(`[data-error="${step}"]`);
    box.textContent = errs.join(' ');
    if (errs.length) box.scrollIntoView({ block: 'center' });
    return !errs.length;
  }
  function wizFinish() {
    const p = wizRead();
    const keep = S && S.profile && S.profile.startDate === p.startDate;
    S = { profile: p, events: keep ? S.events || [] : [], status: keep ? S.status || {} : {}, created: S && S.created ? S.created : new Date().toISOString() };
    save(); rebuild(); curWeek = null;
    location.hash = '#plan';
    toast(keep ? 'Plán přepočítán' : 'Plán je připravený');
  }

  // ---------- app views ----------
  function renderApp(h) {
    const body = $('#app-body');
    if (h === 'jidlo') { renderFood(body); return; }
    if (h === 'fit') { body.innerHTML = tabHead(['aero', 'bike'], 'Fitting', 'Natoč se na kole z boku a zepředu. Úhly se změří jen v tomto prohlížeči.') + '<div id="fit-root"></div>'; window.FitUI.render($('#fit-root')); return; }
    if (!PLAN || PLAN.error) { body.innerHTML = `<div class="tab-h"><h1>Plán se nepodařilo spočítat</h1><p>${esc(PLAN && PLAN.error)}</p></div><a class="btn btn-primary" href="#dotaznik">Upravit odpovědi</a>`; return; }
    if (PLAN.summary.blocked && h !== 'upravy') { renderBlocked(body); return; }
    ({ plan: renderWeek, prehled: renderOverview, zony: renderZones, zavod: renderRace, upravy: renderAdjust })[h](body);
  }

  function renderBlocked(body) {
    const crit = PLAN.warnings.filter((w) => w.level === 'critical'), sg = PLAN.suggest || {};
    const D = G.DIST[S.profile.dist];
    body.innerHTML = `<div class="stack" style="padding-top:28px"><h1>Tenhle plán by nebyl bezpečný</h1>
      <p class="lead">${S.profile.mode === 'open' ? 'S těmihle odpověďmi plán bezpečně sestavit nejde.' : `Na ${esc(D.label.toLowerCase())} ${dLong(S.profile.raceDate)} se podle tvých odpovědí bezpečně připravit nestihneš. Radši ti to řekneme teď než v půlce závodu.`}</p>
      ${crit.map((w) => `<div class="callout callout-critical"><p><strong>${esc(w.title)}</strong></p><p>${esc(w.text)}</p></div>`).join('')}
      <h3>Co doporučujeme</h3>
      <div class="row">
        ${sg.laterDate ? `<button class="btn btn-primary" data-fix="date" data-v="${sg.laterDate}">Posunout závod na ${dLong(sg.laterDate)} nebo později</button>` : ''}
        ${(sg.shorter || []).map((k) => `<button class="btn ${sg.laterDate ? 'btn-ghost' : 'btn-primary'}" data-fix="dist" data-v="${k}">${esc(G.DIST[k].label)} ve stejném termínu</button>`).join('')}
        <a class="btn btn-ghost" href="#dotaznik">Upravit odpovědi</a>
      </div>
      ${!sg.laterDate && !(sg.shorter || []).length ? '<p class="muted">Zkus přidat dny nebo hodiny v týdnu, případně zvol kratší trať a pozdější termín.</p>' : ''}
      <p class="small muted">Plán zůstane zablokovaný, dokud se zadání nezmění. Bezpečnost je přednější než termín.</p></div>`;
    $$('[data-fix]', body).forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.fix === 'date') S.profile.raceDate = b.dataset.v; else S.profile.dist = b.dataset.v;
      save(); rebuild(); route(); toast('Plán přepočítán');
    }));
  }

  function weekIndexForToday() {
    const t = todayStr();
    const i = PLAN.weeks.findIndex((w) => t >= w.monday && t <= addD(w.monday, 6));
    if (i >= 0) return i;
    return t < PLAN.weeks[0].monday ? 0 : PLAN.weeks.length - 1;
  }
  function warningsBox() {
    const ws = PLAN.warnings.filter((w) => w.level !== 'critical');
    if (!ws.length) return '';
    const dismissed = S.dismissed || [];
    const show = ws.filter((w) => !dismissed.includes(w.code));
    if (!show.length) return '';
    // only the headline shows; the explanation opens on tap (less text on the screen)
    return `<div class="notes">${show.map((w) => `<details class="callout note callout-${w.level === 'warn' ? 'warn' : 'info'}"><summary>${esc(w.title)}</summary><p class="small">${esc(w.text)}</p><button class="linkbtn small" data-dismiss="${esc(w.code)}">Skrýt</button></details>`).join('')}</div>`;
  }
  function bindCommon(body) {
    $$('[data-dismiss]', body).forEach((b) => b.addEventListener('click', () => { S.dismissed = [...(S.dismissed || []), b.dataset.dismiss]; save(); route(); }));
    $$('[data-sess]', body).forEach((b) => b.addEventListener('click', () => openSession(b.dataset.sess)));
    $$('[data-stretch]', body).forEach((b) => b.addEventListener('click', () => openStretch(b.dataset.stretch)));
  }

  function renderWeek(body) {
    if (curWeek == null || curWeek >= PLAN.weeks.length) curWeek = weekIndexForToday();
    const w = PLAN.weeks[curWeek], t = todayStr();
    const mine = w.sessions.concat(w.extras).filter((y) => y.sport !== 'race' && y.status === 'planned');
    const done = mine.filter((y) => status(y) && status(y).s === 'done').length;
    const keyN = mine.filter((y) => y.hard).length;
    const todays = PLAN.weeks.flatMap((x) => x.sessions.concat(x.extras)).filter((y) => y.date === t);
    const by = w.bySport, tot = by.swim + by.bike + by.run || 1;
    const badges = [w.focus ? `<span class="badge">víc ${FOCUS_L[w.focus]}</span>` : '', w.isDeload ? '<span class="badge b-deload">odlehčovací týden</span>' : '', w.isTaper ? '<span class="badge b-taper">ladění formy</span>' : '', w.isRace ? '<span class="badge b-race">závodní týden</span>' : '', w.isReturn ? '<span class="badge">návrat po pauze</span>' : '', w.doubleDays.length ? `<span class="badge b-dbl">${w.doubleDays.length}× dvoufázový den</span>` : ''].join('');
    const isNow = curWeek === weekIndexForToday() && t >= PLAN.summary.startDate;
    const clashes = weekClashes(w);
    const canPlan = addD(w.monday, 6) >= t && !w.isRace && mine.some((x) => x.date >= t);
    const moved = mine.some((x) => x.movedFrom) || mine.some((x) => (status(x) || {}).auto);
    body.innerHTML = `<section class="wk">
        <div class="wk-top">
          <p class="kicker grow"><span class="slash">${esc(w.phaseLabel)}</span> · <span class="nw">${dShort(w.monday)} – ${dShort(addD(w.monday, 6))}</span></p>
          <div class="weeknav no-print"><button class="ibtn" id="wprev" ${curWeek === 0 ? 'disabled' : ''} aria-label="Předchozí týden">${ico('prev')}</button><button class="btn btn-ghost btn-sm" id="wnow">Dnes</button><button class="ibtn" id="wnext" ${curWeek === PLAN.weeks.length - 1 ? 'disabled' : ''} aria-label="Další týden">${ico('next')}</button></div>
        </div>
        <h1 class="wk-title">Týden ${pad2(curWeek + 1)}<span class="of">/${pad2(PLAN.weeks.length)}</span></h1>
        ${badges ? `<div class="wk-meta">${badges}</div>` : ''}
        <div class="wk-stats">
          <div class="score"><div>
            <div><b>${keyN}</b><span>${keyN === 1 ? 'klíčový trénink' : keyN >= 2 && keyN <= 4 ? 'klíčové tréninky' : 'klíčových tréninků'}</span></div>
            <div><b>${F.num(w.load, 1)}<small>h</small></b><span>tento týden</span></div>
            <div><b>${done}<small>/${mine.length}</small></b><span>hotovo</span></div>
          </div></div>
          <div><div class="split" aria-hidden="true"><i class="sw" style="width:${(by.swim / tot) * 100}%"></i><i class="bk" style="width:${(by.bike / tot) * 100}%"></i><i class="rn" style="width:${(by.run / tot) * 100}%"></i></div>
          <div class="legend"><span><i class="dot sw"></i>Plavání <b>${F.dur(by.swim)}</b>${w.swimM ? ' · ' + F.meters(w.swimM) : ''}</span><span><i class="dot bk"></i>Kolo <b>${F.dur(by.bike)}</b></span><span><i class="dot rn"></i>Běh <b>${F.dur(by.run)}</b>${w.runKm ? ' · ~' + F.num(w.runKm, 0) + ' km' : ''}</span>${w.extras.length ? `<span>${ico('strength', 'xs')}Posilování ${w.extras.length}× · ${F.dur(w.extras.reduce((a, x) => a + x.durMin, 0))}</span>` : ''}</div></div>
        </div>
      </section>
      ${isNow ? bibBox(t, todays) : ''}
      ${syncNote()}
      ${warningsBox()}
      ${clashes.length ? `<div class="notes">${clashes.map((c) => `<div class="callout callout-warn"><p class="small">${esc(c)}</p></div>`).join('')}</div>` : ''}
      <div class="days">${[0, 1, 2, 3, 4, 5, 6].map((d) => {
        const date = addD(w.monday, d);
        const ss = w.sessions.filter((x) => x.dow === d && x.date === date), ex = w.extras.filter((x) => x.date === date);
        const before = date < S.profile.startDate || date > PLAN.summary.raceDate;
        return `<div class="day${date === t ? ' today' : ''}${date < t ? ' past' : ''}"><div class="d"><b>${DOWS[d]}</b>${dShort(date)}${date === t ? '<em>Dnes</em>' : ''}</div><div class="day-b">${ss.length || ex.length ? ss.concat(ex).map(sessBtn).join('') : `<div class="rest">${ico('rest')}${before ? '' : 'Volno'}</div>`}${before ? '' : stretchBtn(date)}</div></div>`;
      }).join('')}</div>
      ${canPlan || moved ? `<div class="wk-actions no-print">${canPlan ? `<button class="btn btn-ghost btn-sm" data-replan>${ico('cal')}Přeplánovat týden</button>` : ''}${moved ? `<button class="btn btn-ghost btn-sm" data-unplan>${ico('undo')}Původní rozvrh</button>` : ''}</div>` : ''}
      <div class="wk-more">${nextBlockBox(w, t)}${focusBox(w, t)}${feelBox(w, t)}</div>
      ${w.doubleDays.length ? `<details class="callout callout-info" style="margin-top:22px"><summary><strong>Pravidla pro dvoufázové dny</strong></summary><ul class="small" style="margin:8px 0 0">
        <li>Mezi fázemi aspoň 6 hodin, klíčový trénink vždy jako první.</li><li>Druhá fáze jen lehce a krátce. Když jsi ráno unavený(á), vynech ji – nic se nestane.</li>
        <li>Do 30–60 minut po první fázi sacharidy a 20–30 g bílkovin.</li><li>Den po dvoufázovém dni žádná intenzita na kole ani v běhu.</li><li>Před dlouhým tréninkem je druhou fází nejvýš lehké plavání.</li>
        ${w.plannedH >= 20 ? '<li>Při 20+ hodinách týdně můžou jít dvoufázové dny po sobě. Lehký den dostane krátké roztočení na kole, po dlouhém běhu může být lehké plavání.</li>' : w.plannedH >= 15 ? '<li>Při 15+ hodinách týdně můžou jít dva dvoufázové dny po sobě, tři nikdy.</li>' : ''}</ul></details>` : ''}
      ${w.isDeload ? '<div class="callout callout-info" style="margin-top:22px"><p class="small"><strong>Odlehčovací týden.</strong> Méně objemu, aby tělo vstřebalo předchozí týdny. Netrénuj „navíc“ – forma roste právě teď.</p></div>' : ''}`;
    bindCommon(body);
    $('#wprev').addEventListener('click', () => { curWeek--; renderWeek(body); });
    $('#wnext').addEventListener('click', () => { curWeek++; renderWeek(body); });
    $('#wnow').addEventListener('click', () => { curWeek = weekIndexForToday(); renderWeek(body); });
    $$('[data-replan]', body).forEach((b) => b.addEventListener('click', () => openReplan(w)));
    $$('[data-unplan]', body).forEach((b) => b.addEventListener('click', () => { resetWeek(w); save(); rebuild(); renderWeek(body); toast('Týden je zase podle plánu'); }));
    $$('[data-nextblock]', body).forEach((b) => b.addEventListener('click', startNextBlock));
    $$('[data-focus]', body).forEach((b) => b.addEventListener('click', () => {
      const sp = b.dataset.focus;
      S.events = (S.events || []).filter((e) => !(e.type === 'focus' && +e.week === w.index));
      if (sp) S.events.push({ type: 'focus', week: w.index, sport: sp });
      save(); rebuild(); renderWeek(body);
      toast(sp ? `Týden ${w.index + 1}: víc ${FOCUS_L[sp]}` : `Týden ${w.index + 1}: vyrovnaně`);
    }));
    $$('[data-feel]', body).forEach((b) => b.addEventListener('click', () => {
      const v = +b.dataset.feel;
      S.events = (S.events || []).filter((e) => !(e.type === 'feel' && +e.week === w.index));
      S.events.push({ type: 'feel', week: w.index, v });
      save(); rebuild(); renderWeek(body);
      toast(v > 0 ? 'Díky! Další týdny trochu přidáme.' : v < 0 ? 'Díky! Další týden ubereme.' : 'Díky! Pokračujeme podle plánu.');
    }));
  }

  // today (only in the current week): a photo of today's main sport with the sessions on top of it
  function bibBox(t, todays) {
    const key = todays.some((x) => x.hard && x.sport !== 'race' && x.status === 'planned');
    const main = todays.find((x) => x.status === 'planned' && x.sport !== 'strength');
    const ph = main ? sportPhoto(main.sport) : null;
    const rows = todays.map((s) => `<button type="button" class="bib-s${(status(s) || {}).s === 'done' ? ' done' : ''}" data-sess="${esc(s.id)}"><span class="bib-t">${spIco(s.sport)}<span>${esc(s.title)}</span></span><span class="bib-d">${esc(mainText(s))}${(status(s) || {}).s === 'done' ? ` <span class="badge b-ok">${ico('check', 'xs')}hotovo</span>` : ''}</span><span class="bib-n">${durHtml(s)}</span></button>`).join('');
    return `<section class="bib${ph ? ' has-ph' : ''}" aria-label="Dnes">${ph ? photoHtml(ph) : ''}<div class="bib-in"><div class="bib-h"><span class="cap tag">Dnes · ${DOWL[dowOf(t)]} ${dShort(t)}</span>${key ? '<span class="cap key">Klíčový trénink</span>' : ''}</div>
      ${rows || '<p class="rest-t">Volno</p><p class="small" style="margin:0">Odpočinek je součást tréninku – spánek, jídlo, procházka.</p>'}${stretchBtn(t)}</div>${ph ? creditHtml(ph) : ''}</section>`;
  }

  // open mode: continue with the next block (from the last week of a block on)
  function nextBlockBox(w, t) {
    if (!PLAN.summary.open || !PLAN.next) return '';
    const last = PLAN.weeks[PLAN.weeks.length - 1];
    if (w.index !== last.index || t < last.monday) return '';
    const n = PLAN.next;
    return `<section class="sect no-print"><h2>Blok ${PLAN.summary.blockNo} končí – navaž dalším</h2>
      <p class="small muted">Nejdřív zadej výsledky testů z tohoto týdne. Další blok začne kolem ${F.num(n.currentH, 1)} h týdně a vezme v potaz, jak se ti trénovalo.</p>
      <button class="btn btn-signal" data-nextblock>Vytvořit další blok</button></section>`;
  }
  function startNextBlock() {
    if (!PLAN || !PLAN.next) return;
    const n = PLAN.next, mon = mondayOf(todayStr());
    S.profile = { ...S.profile, currentH: n.currentH, longRunKm: n.longRunKm, longRideH: n.longRideH, longSwimM: n.longSwimM, blockNo: n.blockNo, startDate: n.startDate > mon ? n.startDate : mon };
    S.events = []; // feedback of the old block is already in its numbers; checked sessions stay (they are keyed by date)
    S.moves = {};
    save(); rebuild(); curWeek = null; location.hash = '#plan'; route(); toast(`Blok ${n.blockNo} je připravený`);
  }

  // focus week: a bit more of one sport, same total time; only for weeks that have not ended yet
  const FOCUS_L = { swim: 'plavání', bike: 'kola', run: 'běhu' };
  function focusBox(w, t) {
    if (addD(w.monday, 6) < t || w.isRace || w.isTaper || w.isReturn || w.status !== 'normal') return '';
    const cur = (S.events || []).find((e) => e.type === 'focus' && +e.week === w.index);
    const v = cur ? cur.sport : '';
    const b = (sp, l) => `<button class="btn btn-sm ${v === sp ? 'btn-primary' : 'btn-ghost'}" data-focus="${sp}" aria-pressed="${v === sp ? 'true' : 'false'}">${l}</button>`;
    return `<section class="sect no-print"><h2>Zaměření týdne</h2>
      <p class="small muted">Víc jedné disciplíny při stejném celkovém čase. Dlouhé tréninky zůstanou.</p>
      <div class="choice">${b('', 'Vyrovnaně')}${b('swim', 'Víc plavání')}${b('bike', 'Víc kola')}${b('run', 'Víc běhu')}</div>${w.focusNoRoom ? '<p class="small" style="margin:10px 0 0"><strong>Tenhle týden už se víc nevejde.</strong> Zkus jiný týden nebo jiný sport.</p>' : ''}</section>`;
  }

  // weekly feedback: shown once the week has started; changes only the weeks after it
  function feelBox(w, t) {
    if (w.monday > t || w.isRace || w.isTaper || (w.index >= PLAN.weeks.length - 1 && !PLAN.summary.open)) return '';
    const cur = (S.events || []).find((e) => e.type === 'feel' && +e.week === w.index);
    const on = (v) => cur && +cur.v === v;
    const b = (v, l) => `<button class="btn btn-sm ${on(v) ? 'btn-primary' : 'btn-ghost'}" data-feel="${v}" aria-pressed="${on(v) ? 'true' : 'false'}">${l}</button>`;
    return `<section class="sect no-print"><h2>Jak se ti trénovalo?</h2>
      <p class="small muted">Ovlivní jen další týdny. S rezervou: strop +5 % (nejvýš +20 %). Je toho moc: další týden −10 %.</p>
      ${(() => { const g = weekSignals(w); if (!g.n) return ''; const m = g.warn >= 2 ? 'Podle tvých zápisů toho bylo tento týden hodně (několik tréninků těžších, než měly být). Zvaž „Je toho moc“.' : g.strong >= 2 && !g.warn ? 'Podle tvých zápisů jsi klíčové tréninky zvládal(a) s rezervou. Můžeš zvolit „S rezervou“.' : `Zapsáno ${g.n} ${g.n === 1 ? 'trénink' : g.n < 5 ? 'tréninky' : 'tréninků'}, nic neobvyklého.`; return `<p class="small"><strong>Ze zápisů:</strong> ${esc(m)}</p>`; })()}
      <div class="choice">${b(1, 'S rezervou')}${b(0, 'Akorát')}${b(-1, 'Je toho moc')}</div></section>`;
  }

  // ---------- moving sessions: an overlay on the generated plan (the generator is not touched) ----------
  // S.moves = { sessionId: 'YYYY-MM-DD' }. Ids stay the same, so ticks, logs and notes move with the session.
  // A session moves only within its own week; sessions that do not fit a replanned week are marked as skipped (auto).
  function applyMoves() {
    if (!PLAN || PLAN.error || !PLAN.weeks || !S) return;
    const mv = S.moves || {}, ids = new Set();
    for (const w of PLAN.weeks) {
      const end = addD(w.monday, 6), lo = S.profile.startDate, hi = PLAN.summary.raceDate;
      for (const s of w.sessions.concat(w.extras)) {
        ids.add(s.id);
        const to = mv[s.id];
        if (!to || to === s.date || to < w.monday || to > end || to < lo || to > hi || s.sport === 'race' || s.status !== 'planned') continue;
        s.movedFrom = s.date; s.date = to; s.dow = dowOf(to);
      }
      const ord = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.phase2 === 'pm') - (b.phase2 === 'pm'));
      w.sessions.sort(ord); w.extras.sort(ord);
      // a split day that lost one of its halves is an ordinary day again
      for (const s of w.sessions) if (s.phase2 && !w.sessions.some((x) => x !== s && x.date === s.date && x.sport !== 'strength')) s.phase2 = null;
      w.doubleDays = w.doubleDays.filter((d) => w.sessions.filter((x) => x.date === d).length > 1);
    }
    for (const id of Object.keys(mv)) if (!ids.has(id)) delete mv[id];
  }
  const endurance = (x) => x.sport !== 'strength' && x.sport !== 'race';
  const big = (x) => !!(x.hard || x.long || x.sport === 'race');
  // dates a session of week w may go to
  function moveRange(w) {
    const lo = [w.monday, S.profile.startDate].sort()[1], hi = [addD(w.monday, 6), PLAN.summary.raceDate].sort()[0];
    return [0, 1, 2, 3, 4, 5, 6].map((d) => addD(w.monday, d)).filter((d) => d >= lo && d <= hi);
  }
  // what the athlete should hear about the week after moves (only clashes a move made)
  function weekClashes(w) {
    const out = [], live = (x) => x.status === 'planned' && (status(x) || {}).s !== 'skip';
    const on = (date) => w.sessions.filter((x) => x.date === date && live(x) && endurance(x));
    for (let d = 0; d < 7; d++) {
      const date = addD(w.monday, d), xs = on(date), ys = d < 6 ? on(addD(date, 1)) : [];
      if (xs.length > 1 && xs.some((x) => x.movedFrom)) out.push(xs.filter(big).length > 1 ? `${DOWL[d][0].toUpperCase() + DOWL[d].slice(1)}: dva náročné tréninky v jeden den. Jeden z nich radši přesuň.` : `${DOWL[d][0].toUpperCase() + DOWL[d].slice(1)}: dva tréninky v jeden den. Dej mezi ně aspoň 6 hodin a náročnější jako první.`);
      if (xs.some((x) => x.hard) && ys.some((x) => x.hard) && xs.concat(ys).some((x) => x.hard && x.movedFrom)) out.push(`${DOWS[d]} a ${DOWS[d + 1].toLowerCase()}: dva klíčové tréninky po sobě. Radši mezi ně dej lehčí den.`);
    }
    return out;
  }
  // the best other day for one session: free days first, no hard neighbours for a key session, near the original day
  function bestDay(s, w) {
    const t = todayStr(), orig = s.movedFrom || s.date;
    const live = (x) => x !== s && x.status === 'planned' && (status(x) || {}).s !== 'skip';
    const at = (date) => w.sessions.concat(w.extras).filter((x) => live(x) && x.date === date);
    let best = null, bs = Infinity;
    for (const date of moveRange(w)) {
      if (date === s.date || date < t) continue;
      const here = at(date), end = here.filter(endurance);
      let sc = Math.abs(diffD(orig, date)) * 0.8;
      if (s.sport === 'strength') { if (here.some((x) => x.sport === 'strength')) continue; sc += end.filter(big).length * 3; }
      else {
        if (end.length >= 2 || (big(s) && end.some(big))) continue;
        sc += end.length * 10 + (end.some((x) => x.sport === s.sport) ? 4 : 0);
        if (s.hard && [-1, 1].some((k) => at(addD(date, k)).some((x) => x.hard))) sc += 7;
      }
      if (!(S.profile.days || []).includes(dowOf(date))) sc += 3;
      if (sc < bs) { bs = sc; best = date; }
    }
    return best;
  }
  function setMove(s, to) {
    S.moves = S.moves || {};
    const orig = s.movedFrom || s.date;
    if (!to || to === orig) delete S.moves[s.id]; else S.moves[s.id] = to;
  }
  function resetWeek(w) {
    for (const s of w.sessions.concat(w.extras)) {
      if (S.moves) delete S.moves[s.id];
      if (S.status && S.status[s.id] && S.status[s.id].auto) delete S.status[s.id];
    }
  }
  // fit the week to the days the athlete has, changing as little as possible: sessions on a day that stays
  // available keep it; sessions from the other days go where they fit best, key and long ones first (they may
  // push an easier session to another day). Never three endurance sessions or two big ones on a day.
  function replanWeek(w, avail) {
    const t = todayStr(), all = w.sessions.concat(w.extras);
    const movable = (x) => x.status === 'planned' && x.sport !== 'race' && !((status(x) || {}).s && !(status(x) || {}).auto) && (x.movedFrom || x.date) >= t && x.date >= t;
    const fixed = all.filter((x) => !movable(x) && x.status === 'planned' && (status(x) || {}).s !== 'skip');
    const mov = all.filter(movable);
    const days = moveRange(w).filter((d) => d >= t && avail.includes(dowOf(d)));
    const pri = (x) => (x.sport === 'strength' ? 3 : x.long ? 0 : x.hard || x.test || x.sport === 'brick' ? 1 : 2);
    mov.sort((a, b) => pri(a) - pri(b) || ((a.movedFrom || a.date) < (b.movedFrom || b.date) ? -1 : 1));
    const place = {}, dropped = [];
    for (const x of mov) if (days.includes(x.date)) place[x.id] = x.date;
    const at = (date) => fixed.filter((x) => x.date === date).concat(mov.filter((x) => place[x.id] === date));
    const fits = (x, date) => {
      const here = at(date).filter((y) => y !== x), end = here.filter(endurance);
      return x.sport === 'strength' ? !here.some((y) => y.sport === 'strength') : !(end.length >= 2 || (big(x) && end.some(big)));
    };
    const cost = (x, date) => {
      const here = at(date).filter((y) => y !== x), end = here.filter(endurance);
      let sc = Math.abs(diffD(x.movedFrom || x.date, date)) * 0.8;
      if (x.sport === 'strength') return sc + end.filter(big).length * 3 + end.length;
      sc += end.length * 10 + (end.some((y) => y.sport === x.sport) ? 4 : 0);
      if (x.hard && [-1, 1].some((k) => at(addD(date, k)).some((y) => y.hard))) sc += 7;
      return sc;
    };
    const bestFor = (x) => days.filter((d) => fits(x, d)).sort((a, b) => cost(x, a) - cost(x, b))[0] || null;
    for (const x of mov.filter((y) => !place[y.id])) {
      const best = bestFor(x);
      if (best) { place[x.id] = best; continue; }
      // a key or long session takes the nearest day of an easier one; that one moves on or is dropped
      let done = false;
      if (pri(x) < 2) {
        for (const date of [...days].sort((a, b) => Math.abs(diffD(x.date, a)) - Math.abs(diffD(x.date, b)))) {
          for (const v of mov.filter((y) => place[y.id] === date && pri(y) === 2)) {
            delete place[v.id];
            if (!fits(x, date)) { place[v.id] = date; continue; }
            place[x.id] = date;
            const alt = bestFor(v);
            if (alt) place[v.id] = alt; else dropped.push(v);
            done = true; break;
          }
          if (done) break;
        }
      }
      if (!done) dropped.push(x);
    }
    return { place, dropped, days, mov, fixed };
  }
  function applyReplan(w, R) {
    S.status = S.status || {};
    for (const x of R.mov) {
      if (S.status[x.id] && S.status[x.id].auto) delete S.status[x.id];
      setMove(x, R.place[x.id] || null); // a session that does not fit stays on its own day, marked as skipped
    }
    for (const x of R.dropped) S.status[x.id] = { s: 'skip', auto: 1, at: new Date().toISOString() };
  }
  // dialog: which days can you train this week? + swap two days
  function openReplan(w) {
    const t = todayStr(), range = moveRange(w).filter((d) => d >= t);
    const has = (d) => w.sessions.concat(w.extras).some((x) => x.date === d && x.status === 'planned');
    let avail = range.filter((d) => has(d) || (S.profile.days || []).includes(dowOf(d))).map(dowOf);
    const draw = () => {
      const R = replanWeek(w, avail);
      const byDay = (date) => R.fixed.filter((x) => x.date === date).map((x) => [x, false]).concat(R.mov.filter((x) => R.place[x.id] === date).map((x) => [x, x.date !== date]));
      const list = [0, 1, 2, 3, 4, 5, 6].map((d) => addD(w.monday, d)).map((date) => {
        const xs = byDay(date);
        return `<div class="mv-r${xs.length ? '' : ' off'}"><b>${DOWS[dowOf(date)]}</b><div>${xs.length ? xs.map(([x, nw]) => `<div class="mv-x${nw ? ' new' : ''}">${spIco(x.sport)}${esc(x.title)}</div>`).join('') : (avail.includes(dowOf(date)) && date >= t ? 'volno' : '–')}</div></div>`;
      }).join('');
      $('#rp-plan').innerHTML = list + (R.dropped.length ? `<div class="callout callout-warn mv-drop"><p class="small"><strong>Nevejde se:</strong> ${R.dropped.map((x) => esc(x.title)).join(', ')}. Tyhle tréninky se označí jako vynechané.</p></div>` : '');
      $$('#rp-days button').forEach((b) => b.setAttribute('aria-pressed', String(avail.includes(+b.dataset.d))));
      return R;
    };
    const opt = range.map((d) => `<option value="${d}">${DOWL[dowOf(d)]} ${dShort(d)}</option>`).join('');
    const root = dialog(`<div class="dlg-head"><div><p class="cap">Týden ${w.index + 1} · ${dShort(w.monday)} – ${dShort(addD(w.monday, 6))}</p><h2>Přeplánovat týden</h2></div><button class="ibtn" data-close aria-label="Zavřít">${ico('close')}</button></div>
      <p class="small muted" style="margin:0">Kdy tento týden můžeš? Klíčové a dlouhé tréninky dostanou přednost, dva náročné dny po sobě plán nedá.</p>
      <div class="mv-days avail" id="rp-days">${[0, 1, 2, 3, 4, 5, 6].map((d) => { const date = addD(w.monday, d); return `<button type="button" data-d="${d}" aria-pressed="false" ${range.includes(date) ? '' : 'disabled'}><b>${DOWS[d]}</b><span>${dShort(date)}</span></button>`; }).join('')}</div>
      <div class="mv-plan" id="rp-plan"></div>
      <div class="row" style="margin-top:14px"><button class="btn btn-primary" id="rp-go">Použít</button><button class="btn btn-ghost" data-close>Zrušit</button></div>
      ${range.length > 1 ? `<div class="dlg-sec"><p class="cap">${ico('swap', 'xs')}Prohodit dva dny</p><div class="field-row" style="margin-top:6px"><div class="field"><label for="sw-a">Den</label><select id="sw-a">${opt}</select></div><div class="field"><label for="sw-b">za den</label><select id="sw-b">${opt}</select></div></div><button class="btn btn-ghost btn-sm" id="sw-go">Prohodit</button></div>` : ''}`);
    let R = draw();
    $$('#rp-days button', root).forEach((b) => b.addEventListener('click', () => { const d = +b.dataset.d; avail = avail.includes(d) ? avail.filter((x) => x !== d) : [...avail, d]; R = draw(); }));
    $('#rp-go', root).addEventListener('click', () => { applyReplan(w, R); save(); rebuild(); closeDlg(); curWeek = w.index; route(); toast(R.dropped.length ? `Přeplánováno, ${R.dropped.length}× vynecháno` : 'Týden přeplánován'); });
    if ($('#sw-b', root)) $('#sw-b', root).selectedIndex = Math.min(1, range.length - 1);
    if ($('#sw-go', root)) $('#sw-go', root).addEventListener('click', () => {
      const a = $('#sw-a', root).value, b = $('#sw-b', root).value;
      if (a === b) return toast('Vyber dva různé dny');
      const mv = (x) => x.status === 'planned' && x.sport !== 'race' && !(status(x) || {}).s;
      const xs = w.sessions.concat(w.extras).filter(mv);
      const A = xs.filter((x) => x.date === a), B = xs.filter((x) => x.date === b);
      A.forEach((x) => setMove(x, b)); B.forEach((x) => setMove(x, a));
      save(); rebuild(); closeDlg(); curWeek = w.index; route(); toast(`Prohozeno: ${DOWL[dowOf(a)]} a ${DOWL[dowOf(b)]}`);
    });
  }

  // ---------- how the session went: log + plain-language reading (no automatic plan change, only hints) ----------
  const FEEL_L = { great: 'Výborně', good: 'Dobře', meh: 'Tak napůl', bad: 'Špatně' };
  const VS_L = { slower: 'Pomaleji', plan: 'Podle plánu', faster: 'Rychleji' };
  function resSport(s) { return s.sport === 'brick' ? 'bike' : s.sport; }
  function resAssess(s, r) {
    if (!r) return [];
    const out = [], sp = resSport(s), Z = PLAN.zones || {}, easy = !s.hard && !s.test;
    const hrZ = Z.hr && Z.hr[sp === 'swim' ? 'none' : sp];
    if (r.min && s.durMin && r.min < s.durMin * 0.75) out.push(['info', `Trénink byl kratší než plán (${r.min} z ${s.durMin} min). Jednou nevadí, jen to nedoháněj další den.`]);
    if (easy && r.hr && hrZ && hrZ.Z2 && r.hr > hrZ.Z2[1] + 3) out.push(['warn', `Průměrný tep ${r.hr} je nad zónou 2 (do ${Math.round(hrZ.Z2[1])}). Lehké tréninky mají být opravdu lehké, příště zpomal.`]);
    if (easy && sp === 'run' && r.pace && Z.run && Z.run.Z2 && r.pace < Z.run.Z2[0] - 10) out.push(['warn', `Tempo ${F.mmss(r.pace)}/km je rychlejší než lehké tempo (${F.mmss(Z.run.Z2[0])}–${F.mmss(Z.run.Z2[1])}/km). Pomalejší lehké běhy ti dovolí lépe odběhat ty klíčové.`]);
    if (easy && sp === 'bike' && r.watts && Z.bike && Z.bike.ftp && r.watts > Z.bike.ftp * Z.bike.Z2[1] + 5) out.push(['warn', `Průměr ${r.watts} W je nad zónou 2 (do ${Math.round(Z.bike.ftp * Z.bike.Z2[1])} W). Příště jeď volněji.`]);
    const mx = S.profile && +S.profile.maxHr;
    if (mx && r.hrMax && r.hrMax > mx + 2) out.push(['info', `Naměřil(a) jsi ${r.hrMax} tepů, víc než tvůj zadaný maximální tep (${mx}). Pokud měření sedí, uprav maximum v záložce Zóny, zóny se zpřesní.`]);
    const tough = (r.rpe || 0) >= 8 || r.feel === 'bad';
    if (easy && tough) out.push(['warn', 'Na lehký trénink to bylo hodně náročné. Když se to opakuje, je to znamení únavy: dej si víc spánku nebo den volna navíc a v týdnu klikni na „Je toho moc“.']);
    if (s.hard && (r.vs === 'slower' || tough)) out.push(['info', 'Klíčový trénink nešel podle plánu. Jednou se to stane každému. Když se to stane dvakrát po sobě, ber to jako signál ubrat.']);
    if (s.hard && r.vs === 'faster' && (r.rpe ? r.rpe <= 7 : true) && (r.feel === 'great' || r.feel === 'good')) out.push(['ok', 'Zvládl(a) jsi to rychleji a s rezervou. Když se to opakuje, udělej test v záložce Zóny, ať se tempa a watty posunou.']);
    if (!out.length && (r.feel || r.vs || r.hr || r.rpe)) out.push(['ok', 'Odpovídá plánu. Tak dál.']);
    return out;
  }
  // signals from the logged sessions of a week, used for the weekly hint
  function weekSignals(w) {
    let warn = 0, strong = 0, n = 0;
    for (const s of w.sessions) {
      const st = status(s), r = st && st.res;
      if (!r) continue;
      n++;
      const a = resAssess(s, { ...r, rpe: st.rpe });
      if (a.some((x) => x[0] === 'warn') || (s.hard && (r.vs === 'slower' || r.feel === 'bad'))) warn++;
      if (a.some((x) => x[0] === 'ok' && /rezervou/.test(x[1]))) strong++;
    }
    return { warn, strong, n };
  }
  function resForm(s, st) {
    const r = st.res || {}, sp = resSport(s);
    const v = (x) => (x == null ? '' : esc(x));
    const distL = sp === 'swim' ? 'Vzdálenost (m)' : 'Vzdálenost (km)';
    const speedField = sp === 'run' ? `<div class="field"><label for="r-pace">Průměrné tempo <span class="hint">(min/km)</span></label><input id="r-pace" type="text" inputmode="numeric" data-time placeholder="5:30" value="${r.pace ? F.mmss(r.pace) : ''}"></div>`
      : sp === 'bike' ? `<div class="field"><label for="r-w">Průměrný výkon <span class="hint">(W, když máš)</span></label><input id="r-w" type="number" min="30" max="700" value="${v(r.watts)}"></div>`
      : '';
    const seg = (name, L, cur) => `<div class="resseg" role="group">${Object.entries(L).map(([k, l]) => `<button type="button" class="chipbtn" data-${name}="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>`;
    return `<div class="card res-card" style="box-shadow:none;margin-top:14px"><h3 style="margin:0 0 8px">Jak to šlo?</h3>
      <div class="field"><span class="lbl">Tempo nebo výkon proti plánu</span>${seg('vs', VS_L, r.vs)}</div>
      <div class="field"><span class="lbl">Jak ses cítil(a)?</span>${seg('feel', FEEL_L, r.feel)}</div>
      <div class="field-row"><div class="field"><label for="r-min">Skutečná doba <span class="hint">(min)</span></label><input id="r-min" type="number" min="1" max="900" placeholder="${s.durMin || ''}" value="${v(r.min)}"></div>
        <div class="field"><label for="r-dist">${distL}</label><input id="r-dist" type="number" min="0" step="${sp === 'swim' ? 50 : 0.1}" value="${v(r.dist)}"></div></div>
      <div class="field-row">${speedField}<div class="field"><label for="r-hr">Průměrný tep <span class="hint">(když měříš)</span></label><input id="r-hr" type="number" min="60" max="220" value="${v(r.hr)}"></div>
        <div class="field"><label for="r-hrmax">Max. tep</label><input id="r-hrmax" type="number" min="60" max="230" value="${v(r.hrMax)}"></div></div>
      <div id="res-out">${resOut(s, r, st)}</div></div>`;
  }
  function resOut(s, r, st) {
    const sp = resSport(s), bits = [];
    if (r.min && r.dist) {
      if (sp === 'run' && !r.pace) bits.push(`tempo ${F.mmss((r.min * 60) / r.dist)}/km`);
      if (sp === 'bike') bits.push(`rychlost ${F.num(r.dist / (r.min / 60), 1)} km/h`);
      if (sp === 'swim') bits.push(`${F.mmss((r.min * 60) / (r.dist / 100))}/100 m`);
    }
    const a = resAssess(s, { ...r, rpe: st && st.rpe });
    return (bits.length ? `<p class="small muted" style="margin:6px 0">Vychází to na ${bits.join(', ')}.</p>` : '') +
      a.map(([k, t]) => `<div class="callout callout-${k === 'warn' ? 'warn' : k === 'ok' ? 'ok' : 'info'}" style="margin-top:8px"><p class="small">${esc(t)}</p></div>`).join('');
  }
  function resWire(s, root) {
    const get = () => {
      S.status = S.status || {};
      const st = (S.status[s.id] = S.status[s.id] || { at: new Date().toISOString() });
      st.res = st.res || {};
      return st;
    };
    const num = (id, lo, hi) => { const el = $(id, root); if (!el) return undefined; const x = parseFloat(String(el.value).replace(',', '.')); return x >= lo && x <= hi ? x : null; };
    const read = () => {
      const st = get(), r = st.res;
      r.min = num('#r-min', 1, 900); r.dist = num('#r-dist', 0.01, 20000); r.hr = num('#r-hr', 60, 220); r.hrMax = num('#r-hrmax', 60, 230);
      if ($('#r-w', root)) r.watts = num('#r-w', 30, 700);
      if ($('#r-pace', root)) { const t = G.parseTime($('#r-pace', root).value.trim()); r.pace = t && t >= 120 && t <= 1200 ? t : null; }
      for (const k of Object.keys(r)) if (r[k] == null) delete r[k];
      // logging a result means the session happened
      if (!st.s && Object.keys(r).length) st.s = 'done';
      save();
      $('#res-out', root).innerHTML = resOut(s, r, st);
    };
    $$('.res-card input', root).forEach((i) => i.addEventListener('change', read));
    for (const name of ['vs', 'feel']) $$(`[data-${name}]`, root).forEach((b) => b.addEventListener('click', () => {
      const st = get(), val = b.dataset[name];
      st.res[name] = st.res[name] === val ? undefined : val;
      if (st.res[name] === undefined) delete st.res[name];
      $$(`[data-${name}]`, root).forEach((x) => x.setAttribute('aria-pressed', String(st.res[name] === x.dataset[name])));
      read();
    }));
  }

  // ---------- session dialog ----------
  let lastFocus = null;
  function closeDlg() { stopStTimer(); $('#dlg-root').innerHTML = ''; document.removeEventListener('keydown', escKey); if (lastFocus) lastFocus.focus(); }
  const escKey = (e) => { if (e.key === 'Escape') closeDlg(); };
  function dialog(html, color) {
    lastFocus = document.activeElement;
    $('#dlg-root').innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><div class="dlg-box ${color || ''}">${html}</div></div>`;
    const root = $('#dlg-root .dlg');
    root.addEventListener('click', (e) => { if (e.target === root) closeDlg(); });
    $$('[data-close]', root).forEach((b) => b.addEventListener('click', closeDlg));
    document.addEventListener('keydown', escKey);
    const f = root.querySelector('button, input, select');
    if (f) f.focus();
    return root;
  }

  // ---------- strength: exercise figures (own stick-figure drawings, side view, start → end) ----------
  // pose: h head, s shoulder, p hip, k/f knee/foot, e/w elbow/hand; k2 f2 e2 w2 = the other (lighter) limbs; a = band anchor
  const POSES = {
    squat: [{ h: [60, 20], s: [60, 31], p: [60, 58], k: [61, 79], f: [60, 100], e: [57, 44], w: [65, 40] },
      { h: [70, 38], s: [63, 47], p: [42, 72], k: [66, 73], f: [60, 100], e: [70, 58], w: [76, 52] }],
    hinge: [{ h: [60, 20], s: [60, 31], p: [60, 58], k: [61, 79], f: [60, 100], e: [61, 46], w: [62, 60] },
      { h: [92, 44], s: [81, 49], p: [48, 58], k: [55, 79], f: [56, 100], e: [80, 64], w: [79, 78] }],
    lunge: [{ h: [60, 20], s: [60, 31], p: [60, 58], k: [61, 79], f: [60, 100], e: [59, 46], w: [60, 60] },
      { h: [59, 30], s: [57, 41], p: [55, 68], k: [74, 78], f: [73, 100], k2: [42, 95], f2: [26, 100], e: [57, 55], w: [58, 68] }],
    bridge: [{ h: [12, 90], s: [24, 94], p: [52, 96], k: [72, 76], f: [80, 100], e: [36, 98], w: [48, 99] },
      { h: [12, 90], s: [24, 94], p: [50, 83], k: [74, 72], f: [80, 100], e: [36, 98], w: [48, 99] }],
    row: [{ h: [58, 20], s: [58, 31], p: [58, 58], k: [59, 79], f: [58, 100], e: [70, 37], w: [83, 39], a: [118, 39] },
      { h: [58, 20], s: [58, 31], p: [58, 58], k: [59, 79], f: [58, 100], e: [46, 41], w: [60, 41], a: [118, 41] }],
    rowbent: [{ h: [89, 46], s: [79, 51], p: [46, 53], k: [48, 78], f: [45, 100], e2: [84, 66], w2: [86, 80], e: [79, 65], w: [79, 79] },
      { h: [89, 46], s: [79, 51], p: [46, 53], k: [48, 78], f: [45, 100], e2: [84, 66], w2: [86, 80], e: [66, 44], w: [70, 58] }],
    rowseat: [{ h: [48, 50], s: [46, 61], p: [40, 92], k: [62, 82], f: [82, 92], e: [60, 68], w: [74, 72], a: [118, 80] },
      { h: [44, 50], s: [42, 61], p: [40, 92], k: [62, 82], f: [82, 92], e: [28, 72], w: [44, 73], a: [118, 80] }],
    pushup: [{ h: [90, 52], s: [80, 58], p: [47, 78], k: [30, 88], f: [14, 98], e: [80, 78], w: [80, 98] },
      { h: [90, 84], s: [79, 88], p: [46, 93], k: [30, 96], f: [14, 98], e: [68, 82], w: [80, 98] }],
    press: [{ h: [12, 90], s: [24, 94], p: [54, 96], k: [70, 80], f: [80, 100], e: [27, 76], w: [27, 60] },
      { h: [12, 90], s: [24, 94], p: [54, 96], k: [70, 80], f: [80, 100], e: [34, 97], w: [29, 80] }],
    plank: [{ h: [93, 63], s: [80, 72], p: [48, 85], k: [31, 91], f: [14, 98], e: [80, 98], w: [95, 98] }],
    sideplank: [{ h: [92, 56], s: [80, 68], p: [48, 83], k: [31, 91], f: [14, 98], e: [80, 98], w: [95, 98], e2: [66, 74], w2: [54, 80] }],
    deadbug: [{ h: [12, 90], s: [24, 94], p: [56, 96], k: [57, 76], f: [73, 76], k2: [57, 76], f2: [73, 76], e: [26, 78], w: [27, 61], e2: [26, 78], w2: [27, 61] },
      { h: [12, 90], s: [24, 94], p: [56, 96], k: [57, 76], f: [73, 76], k2: [76, 92], f2: [97, 90], e: [26, 78], w: [27, 61], e2: [13, 84], w2: [2, 79] }],
    birddog: [{ h: [91, 66], s: [80, 72], p: [46, 72], k: [46, 98], f: [24, 98], e: [80, 86], w: [80, 98], k2: [46, 98], f2: [24, 98], e2: [80, 86], w2: [80, 98] },
      { h: [91, 66], s: [80, 72], p: [46, 72], k: [46, 98], f: [24, 98], e: [80, 86], w: [80, 98], k2: [27, 72], f2: [6, 71], e2: [95, 68], w2: [110, 65] }],
    pallof: [{ h: [58, 20], s: [58, 31], p: [58, 58], k: [59, 79], f: [58, 100], e: [64, 45], w: [68, 38], a: [2, 38] },
      { h: [58, 20], s: [58, 31], p: [58, 58], k: [59, 79], f: [58, 100], e: [74, 36], w: [88, 37], a: [2, 37] }],
    ytw: [{ h: [92, 92], s: [80, 95], p: [46, 96], k: [28, 97], f: [10, 98], e: [86, 98], w: [98, 99] },
      { h: [92, 90], s: [80, 94], p: [46, 96], k: [28, 97], f: [10, 98], e: [92, 86], w: [104, 79] }],
    calf: [{ h: [60, 15], s: [60, 26], p: [60, 51], k: [61, 70], f: [60, 88], t: [70, 90], e: [59, 40], w: [60, 53], step: 1 },
      { h: [62, 9], s: [62, 20], p: [62, 45], k: [63, 64], f: [64, 82], t: [70, 90], e: [61, 34], w: [62, 47], step: 1 }],
  };
  const FIG_OF = { 'db-row': 'rowbent', 'cable-row': 'rowseat' };
  function exFig(key) {
    const E = G.STR_EX[key];
    const poses = POSES[FIG_OF[key] || E.fig];
    if (!poses) return '';
    const L = (a, b, cl) => (a && b ? `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"${cl ? ` class="${cl}"` : ''}/>` : '');
    const prop = (P) => {
      if (E.kind === 'band' || (E.kind === 'kg' && E.unit === 'stack')) return P.a ? `<line class="band" x1="${P.w[0]}" y1="${P.w[1]}" x2="${P.a[0]}" y2="${P.a[1]}"/>` : `<line class="band" x1="${P.w[0]}" y1="${P.w[1]}" x2="${P.f[0] + 4}" y2="${P.f[1]}"/>`;
      if (E.kind !== 'kg') return '';
      if (E.unit === 'bar') { const c = key === 'back-squat' ? [P.s[0] - 8, P.s[1] + 2] : P.w; return `<circle class="plate" cx="${c[0]}" cy="${c[1]}" r="9"/>`; }
      if (key === 'hip-thrust') return `<rect class="db" x="${P.p[0] - 7}" y="${P.p[1] - 9}" width="14" height="6" rx="2"/>`;
      return `<rect class="db" x="${P.w[0] - 6}" y="${P.w[1] - 3}" width="12" height="6" rx="2"/>`;
    };
    const one = (P, dx) => `<g transform="translate(${dx} 0)">${P.step ? '<rect class="bench" x="40" y="90" width="40" height="10"/>' : ''}
      ${L(P.s, P.e2, 'far')}${L(P.e2, P.w2, 'far')}${L(P.p, P.k2 || P.k, 'far')}${L(P.k2 || P.k, P.f2 || P.f, 'far')}
      <line x1="${P.s[0]}" y1="${P.s[1]}" x2="${P.p[0]}" y2="${P.p[1]}"/>${L(P.p, P.k)}${L(P.k, P.f)}${L(P.f, P.t)}${L(P.s, P.e)}${L(P.e, P.w)}
      <circle cx="${P.h[0]}" cy="${P.h[1]}" r="7" class="head"/>${prop(P)}</g>`;
    const two = poses.length > 1;
    return `<svg class="exfig${two ? '' : ' one'}" viewBox="0 0 ${two ? 250 : 120} 104" role="img" aria-label="${esc(E.name)}: ${two ? 'výchozí a koncová poloha' : 'poloha'}">
      <line class="floor" x1="0" y1="100.5" x2="${two ? 250 : 120}" y2="100.5"/>${one(poses[0], 0)}${two ? `<path class="arr" d="M118 30 h12 m-4 -4 l4 4 l-4 4"/>${one(poses[1], 130)}` : ''}</svg>`;
  }

  window.TriFig = exFig; // used by the figure gallery test

  // ---------- stretching after each day (10–15 min, by the day's sports and what feels sore) ----------
  // areas: neck = krk a ramena, back = záda, hips = kyčle a hýždě, thigh = stehna a kolena, calf = lýtka a achilovky, foot = chodidla
  const SORE = [['neck', 'Krk a ramena'], ['back', 'Záda'], ['hips', 'Kyčle a hýždě'], ['thigh', 'Stehna a kolena'], ['calf', 'Lýtka a achilovky'], ['foot', 'Chodidla']];
  const SPORT_AREAS = { run: ['calf', 'thigh', 'hips', 'foot'], bike: ['hips', 'thigh', 'back', 'neck'], swim: ['neck', 'back'], brick: ['calf', 'thigh', 'hips', 'back'], strength: ['hips', 'thigh', 'back'], race: ['calf', 'thigh', 'hips', 'back', 'neck'] };
  // pos orders the routine: standing first, then kneeling, then on the floor, breathing last
  const STRETCH = {
    'calf-wall': { name: 'Lýtko a achilovka u zdi', areas: ['calf', 'foot'], sec: 40, side: true, pos: 1, cues: ['Ruce o zeď, zadní noha natažená, pata na zemi.', 'Boky posuň ke zdi, až ucítíš tah v lýtku.', 'Na konci pokrč zadní koleno – protáhneš i achilovku.'] },
    'quad-stand': { name: 'Přední stehno ve stoje', areas: ['thigh', 'hips'], sec: 40, side: true, pos: 1, cues: ['Chyť nárt a přitáhni patu k hýždi, klidně se druhou rukou opři.', 'Kolena u sebe, pánev mírně podsaď.', 'Nezakláněj se v bedrech.'] },
    'chest-wall': { name: 'Hrudník a rameno o zárubeň', areas: ['neck', 'back'], sec: 40, side: true, pos: 1, cues: ['Předloktí opři o zárubeň nebo zeď, loket ve výšce ramene.', 'Malým krokem vpřed otoč hrudník od ruky.', 'Rameno drž dole u těla, ne u ucha.'] },
    'shoulder-cross': { name: 'Rameno přes hrudník', areas: ['neck'], sec: 30, side: true, pos: 1, cues: ['Natažená paže přes hrudník.', 'Druhou rukou ji jemně přitáhni nad loktem.', 'Ramena dole, hlava rovně.'] },
    'neck-side': { name: 'Krk do strany', areas: ['neck'], sec: 30, side: true, pos: 1, cues: ['Sedni nebo stůj rovně, ramena spusť dolů.', 'Ucho pomalu k rameni, rameno se nezvedá.', 'Jen do mírného tahu, rukou netlač.'] },
    'hip-flexor': { name: 'Přední strana kyčle v kleku', areas: ['hips', 'back', 'thigh'], sec: 40, side: true, pos: 2, kneel: true, cues: ['Klek na jedno koleno (podlož si ho), druhá noha vpředu.', 'Podsaď pánev a posuň boky vpřed, trup zůstává rovně.', 'Tah má být vpředu na kyčli zadní nohy, ne v bedrech.'] },
    'cat-cow': { name: 'Kočka a kráva', areas: ['back', 'neck'], sec: 50, side: false, pos: 2, kneel: true, reps: 'pomalu 8–10×', cues: ['Na všech čtyřech, ruce pod rameny, kolena pod boky.', 'S výdechem vyhrb záda a bradu k hrudníku.', 'S nádechem prohni záda a podívej se mírně vpřed.'] },
    child: { name: 'Dětská pozice', areas: ['back', 'neck', 'hips'], sec: 50, side: false, pos: 2, kneel: true, cues: ['Z kleku si sedni na paty, kolena mírně od sebe.', 'Trup polož na stehna, paže natáhni před sebe.', 'Klidně dýchej do zad, ramena povol.'] },
    'toes-kneel': { name: 'Chodidla v sedu na patách', areas: ['foot', 'calf'], sec: 30, side: false, pos: 2, kneel: true, cues: ['Klekni si, prsty nohou podvrať pod sebe.', 'Pomalu si sedni na paty, tah ucítíš v chodidlech.', 'Když je to moc, opři se rukama a ulev.'] },
    'ham-lying': { name: 'Zadní stehno vleže', areas: ['thigh', 'back'], sec: 40, side: true, pos: 3, cues: ['Leh na zádech, jednu nohu zvedni a chyť pod kolenem (nebo ručníkem za chodidlo).', 'Nohu jemně natahuj ke stropu, druhá zůstává na zemi.', 'Bedra drž na podložce.'] },
    figure4: { name: 'Hýždě vleže („čtyřka“)', areas: ['hips', 'back'], sec: 40, side: true, pos: 3, cues: ['Leh na zádech, kotník jedné nohy polož přes koleno druhé.', 'Spodní nohu přitáhni k hrudníku, chyť ji za stehnem.', 'Horní koleno jemně tlač od sebe.'] },
    butterfly: { name: 'Motýlek v sedu', areas: ['hips', 'thigh'], sec: 40, side: false, pos: 3, cues: ['Sed, chodidla k sobě, kolena do stran.', 'Záda rovně, předkloň se z kyčlí.', 'Lokty můžou kolena jemně tlačit dolů.'] },
    twist: { name: 'Rotace páteře vleže', areas: ['back', 'hips'], sec: 30, side: true, pos: 3, cues: ['Leh na zádech, kolena pokrčená, paže do stran.', 'Obě kolena pomalu polož na jednu stranu.', 'Ramena zůstávají na zemi, dýchej.'] },
    breathe: { name: 'Dýchání vleže', areas: [], sec: 60, side: false, pos: 4, cues: ['Leh na zádech, kolena pokrčená, ruce na břiše.', 'Nádech nosem do břicha na 4 doby, výdech na 6 dob.', 'Na konci se pomalu posaď.'] },
  };
  // own stick-figure drawings: b = middle of the spine (curved back), wall / chair = props
  const ST_POSES = {
    'calf-wall': [{ h: [92, 27], s: [85, 36], p: [62, 58], k: [49, 79], f: [36, 100], k2: [80, 78], f2: [80, 100], e: [96, 40], w: [106, 36], wall: 108 }],
    'quad-stand': [{ h: [60, 20], s: [60, 31], p: [60, 58], k: [59, 80], f: [46, 64], k2: [61, 79], f2: [60, 100], e: [52, 46], w: [46, 62], e2: [70, 44], w2: [78, 50] }],
    'chest-wall': [{ h: [62, 20], s: [61, 31], p: [60, 58], k: [66, 79], f: [70, 100], k2: [55, 79], f2: [51, 100], e: [44, 31], w: [40, 18], wall: 38 }],
    'shoulder-cross': [{ h: [60, 20], s: [60, 31], p: [60, 58], k: [61, 79], f: [60, 100], e: [70, 36], w: [82, 37], e2: [66, 46], w2: [72, 38] }],
    'neck-side': [{ h: [66, 23], s: [60, 33], p: [60, 60], k: [61, 80], f: [60, 100], e: [59, 47], w: [60, 61], e2: [70, 14], w2: [66, 12] }],
    'hip-flexor': [{ h: [57, 27], s: [56, 38], p: [52, 66], k: [38, 98], f: [16, 98], k2: [76, 70], f2: [76, 100], e: [48, 52], w: [52, 63] }],
    'cat-cow': [{ h: [88, 82], s: [80, 72], b: [63, 58], p: [46, 72], k: [46, 98], f: [24, 98], e: [80, 86], w: [80, 98] },
      { h: [93, 62], s: [80, 72], b: [63, 80], p: [46, 72], k: [46, 98], f: [24, 98], e: [80, 86], w: [80, 98] }],
    child: [{ h: [87, 91], s: [76, 90], b: [58, 76], p: [40, 86], k: [62, 98], f: [36, 98], e2: [92, 98], w2: [110, 98] }],
    'toes-kneel': [{ h: [47, 41], s: [46, 52], p: [44, 80], k: [66, 98], f: [42, 96], e: [54, 66], w: [62, 78] }],
    'ham-lying': [{ h: [12, 90], s: [24, 94], p: [56, 96], k: [62, 72], f: [68, 48], k2: [76, 97], f2: [96, 98], e: [40, 80], w: [62, 70] }],
    figure4: [{ h: [12, 90], s: [24, 94], p: [54, 96], k: [58, 74], f: [74, 70], k2: [72, 66], f2: [86, 76], e: [36, 84], w: [56, 74] }],
    butterfly: [{ h: [54, 54], s: [50, 64], p: [38, 94], k: [62, 86], f: [56, 98], e: [58, 76], w: [58, 92] }],
    twist: [{ h: [12, 90], s: [24, 94], p: [54, 96], k: [72, 84], f: [86, 98], k2: [74, 90], f2: [90, 99], e: [30, 98], w: [42, 99] }],
    breathe: [{ h: [12, 90], s: [24, 94], p: [56, 96], k: [72, 76], f: [80, 100], e: [36, 92], w: [44, 90] }],
  };
  function stFig(key) {
    const poses = ST_POSES[key], E = STRETCH[key];
    const L = (a, b, cl) => (a && b ? `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"${cl ? ` class="${cl}"` : ''}/>` : '');
    const one = (P, dx) => `<g transform="translate(${dx} 0)">${P.wall ? `<rect class="bench" x="${P.wall}" y="4" width="6" height="96"/>` : ''}
      ${L(P.s, P.e2, 'far')}${L(P.e2, P.w2, 'far')}${P.k2 ? L(P.p, P.k2, 'far') + L(P.k2, P.f2, 'far') : ''}
      ${P.b ? `<path d="M${P.s[0]} ${P.s[1]} Q${2 * P.b[0] - (P.s[0] + P.p[0]) / 2} ${2 * P.b[1] - (P.s[1] + P.p[1]) / 2} ${P.p[0]} ${P.p[1]}"/>` : L(P.s, P.p)}${L(P.p, P.k)}${L(P.k, P.f)}${L(P.s, P.e)}${L(P.e, P.w)}
      <circle cx="${P.h[0]}" cy="${P.h[1]}" r="7" class="head"/></g>`;
    const two = poses.length > 1;
    return `<svg class="exfig${two ? '' : ' one'}" viewBox="0 0 ${two ? 250 : 120} 104" role="img" aria-label="${esc(E.name)}">
      <line class="floor" x1="0" y1="100.5" x2="${two ? 250 : 120}" y2="100.5"/>${one(poses[0], 0)}${two ? `<path class="arr" d="M118 30 h12 m-4 -4 l4 4 l-4 4"/>${one(poses[1], 130)}` : ''}</svg>`;
  }
  window.TriStFig = stFig; // used by the figure gallery test
  const daySports = (date) => [...new Set(PLAN.weeks.flatMap((w) => w.sessions.concat(w.extras)).filter((x) => x.date === date && x.status === 'planned').map((x) => x.sport))];
  // routine: the day's sports and the sore areas decide; 10–15 min including short changes between stretches
  function stretchRoutine(date) {
    const sports = daySports(date), sore = new Set(S.sore || []);
    const hit = {};
    for (const sp of sports) for (const a of SPORT_AREAS[sp] || []) hit[a] = (hit[a] || 0) + 1;
    const rest = !sports.length;
    const score = (k) => {
      const E = STRETCH[k];
      if (k === 'breathe') return -1;
      let v = rest ? 1 : 0;
      for (const a of E.areas) v += (hit[a] ? 2 : 0) + (sore.has(a) ? 4 : 0);
      if (sore.has('thigh') && E.kneel) v -= 3; // sore knees: fewer kneeling positions
      return v;
    };
    const secOf = (k) => { const E = STRETCH[k]; return sore.size && E.areas.some((a) => sore.has(a)) ? E.sec + 10 : E.sec; };
    const len = (k) => secOf(k) * (STRETCH[k].side ? 2 : 1) + 10;
    const keys = Object.keys(STRETCH).filter((k) => k !== 'breathe').sort((a, b) => score(b) - score(a) || STRETCH[a].pos - STRETCH[b].pos);
    const pick = [], max = 15 * 60 - len('breathe');
    let tot = 0;
    // keep it simple: at most 8 stretches plus breathing, about 10–13 min
    for (const k of keys) { if (pick.length >= 8 || tot + len(k) > max) continue; if ((score(k) <= 0 || tot >= 12 * 60) && tot >= 10 * 60 - len('breathe')) continue; pick.push(k); tot += len(k); }
    pick.push('breathe'); tot += len('breathe');
    pick.sort((a, b) => STRETCH[a].pos - STRETCH[b].pos);
    return { keys: pick, sec: tot, items: pick.map((k) => ({ key: k, ...STRETCH[k], sec: secOf(k), soreHit: STRETCH[k].areas.some((a) => sore.has(a)) })) };
  }
  const stMin = (date) => Math.round(stretchRoutine(date).sec / 60);
  function stretchBtn(date) {
    const done = (S.stretch || {})[date];
    const tr = daySports(date).length;
    return `<button type="button" class="stretch-btn${done ? ' done' : ''}" data-stretch="${esc(date)}">${ico('stretch')}<span class="st-l">Protažení <b>${stMin(date)} min</b></span>${done ? ico('check') : ''}</button>`;
  }
  let stTimer = null;
  function stopStTimer() { if (stTimer) { clearInterval(stTimer.iv); stTimer = null; } }
  function openStretch(date) {
    stopStTimer();
    const R = stretchRoutine(date), sore = new Set(S.sore || []), sports = daySports(date);
    const sl = { swim: 'plavání', bike: 'kolo', run: 'běh', brick: 'kolo + běh', strength: 'posilování', race: 'závod' };
    const root = dialog(`<div class="dlg-head"><div><p class="cap" style="margin:0">${DOWL[dowOf(date)]} ${dLong(date)}</p><h2>Protažení · ${Math.round(R.sec / 60)} min</h2>
        <p class="small muted" style="margin:0">${sports.length ? 'Sestavené podle dnešního tréninku: ' + esc(sports.map((x) => sl[x] || x).join(', ')) : 'Den volna: celé tělo, v klidu.'}${sore.size ? ' + co tě bolí nebo je ztuhlé.' : ''}</p></div>
        <button class="ibtn" data-close aria-label="Zavřít">${ico('close')}</button></div>
      <div class="field" style="margin-top:12px"><span class="lbl">Co tě bolí nebo je ztuhlé? <span class="hint">(sestava se přizpůsobí)</span></span>
        <div class="chips">${SORE.map(([k, l]) => `<button type="button" class="chipbtn" data-sore="${k}" aria-pressed="${sore.has(k)}">${l}</button>`).join('')}</div></div>
      ${sore.size ? '<div class="callout callout-warn"><p class="small">Bolavé místo protahuj jen jemně, do mírného tahu, nikdy do bolesti. Ostrá bolest, brnění nebo bolest, která se zhoršuje, znamená cvik vynechat. Když bolest trvá déle, poraď se s fyzioterapeutem nebo lékařem.</p></div>' : ''}
      <div id="st-timer" class="st-timer" hidden></div>
      <button class="btn btn-primary" id="st-start" style="margin:10px 0 4px">${ico('play')}Spustit časovač</button>
      <div class="exlist">${R.items.map((e, i) => `<details class="ex"${i === 0 ? ' open' : ''}><summary><span class="exn">${esc(e.name)}${e.soreHit ? ' <span class="badge b-muted">jemně</span>' : ''}</span><span class="num exd">${e.reps ? esc(e.reps) + ' · ' : ''}${e.sec} s${e.side ? ' na stranu' : ''}</span></summary>
          ${stFig(e.key)}<ul class="cues">${e.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></details>`).join('')}</div>
      <p class="small muted">Protahuj do mírného tahu, dýchej klidně a nehoupej se.</p>
      <div class="row" style="margin-top:10px"><button class="btn ${(S.stretch || {})[date] ? 'btn-primary' : 'btn-ghost'}" id="st-done">${(S.stretch || {})[date] ? ico('check') + 'Hotovo' : 'Označit jako hotové'}</button></div>`, 'c-strength');
    $$('[data-sore]', root).forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.sore, cur = new Set(S.sore || []);
      cur.has(k) ? cur.delete(k) : cur.add(k);
      S.sore = [...cur]; save(); openStretch(date);
    }));
    const markDone = (v) => { S.stretch = S.stretch || {}; if (v) S.stretch[date] = 1; else delete S.stretch[date]; save(); };
    $('#st-done', root).addEventListener('click', () => { markDone(!(S.stretch || {})[date]); stopStTimer(); closeDlg(); route(); });
    $('#st-start', root).addEventListener('click', () => startStTimer(R, date, root));
  }
  // timer: 5 s to get ready, then each stretch (each side), 8 s between them, short beep and vibration on every change
  function startStTimer(R, date, root) {
    stopStTimer();
    let ac = null;
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; }
    const beep = (f, ms) => {
      if (navigator.vibrate) try { navigator.vibrate(ms); } catch (e) { /* not supported */ }
      if (!ac) return;
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = f; g.gain.value = 0.12; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + ms / 1000);
    };
    const steps = [];
    R.items.forEach((e, i) => {
      steps.push({ kind: 'prep', sec: i === 0 ? 5 : 8, e });
      if (e.side) { steps.push({ kind: 'go', sec: e.sec, e, side: 'První strana' }); steps.push({ kind: 'go', sec: e.sec, e, side: 'Druhá strana', sw: true }); }
      else steps.push({ kind: 'go', sec: e.sec, e });
    });
    const box = $('#st-timer', root);
    box.hidden = false; $('#st-start', root).hidden = true;
    const T = (stTimer = { i: 0, left: steps[0].sec, paused: false, iv: 0 });
    const draw = () => {
      const st = steps[T.i], n = R.items.indexOf(st.e) + 1;
      box.innerHTML = `<p class="small muted" style="margin:0">Cvik ${n} z ${R.items.length}${st.side ? ' · ' + st.side : ''}</p>
        <h3 style="margin:2px 0">${st.kind === 'prep' ? 'Připrav se: ' : ''}${esc(st.e.name)}</h3>
        ${stFig(st.e.key)}
        <div class="st-count num" aria-live="polite">${T.left}</div>
        <div class="st-bar"><i style="width:${(100 * (st.sec - T.left)) / st.sec}%"></i></div>
        <div class="row" style="justify-content:center;margin-top:8px"><button class="btn btn-ghost btn-sm" id="st-pause">${T.paused ? 'Pokračovat' : 'Pauza'}</button><button class="btn btn-ghost btn-sm" id="st-next">Další</button><button class="btn btn-ghost btn-sm" id="st-stop">Konec</button></div>`;
      $('#st-pause', box).onclick = () => { T.paused = !T.paused; draw(); };
      $('#st-next', box).onclick = () => advance();
      $('#st-stop', box).onclick = () => { stopStTimer(); box.hidden = true; $('#st-start', root).hidden = false; };
    };
    const finish = () => {
      stopStTimer(); beep(660, 500);
      S.stretch = S.stretch || {}; S.stretch[date] = 1; save();
      box.innerHTML = '<h3 style="margin:0">Hotovo, dobrá práce.</h3><p class="small muted">Protažení je označené jako hotové.</p>';
      const d = $('#st-done', root); if (d) { d.innerHTML = ico('check') + 'Hotovo'; d.className = 'btn btn-primary'; }
    };
    const advance = () => {
      T.i++;
      if (T.i >= steps.length) return finish();
      T.left = steps[T.i].sec;
      beep(steps[T.i].kind === 'go' ? 880 : 520, steps[T.i].sw ? 120 : 200);
      draw();
    };
    T.iv = setInterval(() => {
      if (!document.body.contains(box)) return stopStTimer();
      if (T.paused) return;
      T.left--;
      if (T.left <= 0) advance(); else { const c = $('.st-count', box), b = $('.st-bar i', box), st = steps[T.i]; if (c) c.textContent = T.left; if (b) b.style.width = (100 * (st.sec - T.left)) / st.sec + '%'; }
    }, 1000);
    beep(520, 150);
    draw();
    box.scrollIntoView({ block: 'nearest' });
  }

  // ---------- strength: what weight to use next (from what the athlete logged) ----------
  const STR_UNIT = { db: 'kg v každé ruce', db1: 'kg', bar: 'kg celkem s osou', stack: 'kg na stroji' };
  const STR_STEP = { db: 2, db1: 2, bar: 2.5, stack: 5 };
  function strNext(e) {
    const E = G.STR_EX[e.key];
    const log = ((S.strLog || {})[e.key] || []).filter((x) => x.kg > 0);
    const last = log[log.length - 1];
    if (!last || !e.load) return null;
    const st = STR_STEP[E.unit], r = (v) => Math.min(E.max, Math.max(E.unit === 'bar' ? 20 : st, Math.round(v / st) * st));
    const kg = last.f === 'easy' ? r(last.kg + st) : last.f === 'hard' ? r(last.kg * 0.9) : last.kg;
    return { kg, last };
  }
  function strBlock(s) {
    const lg = (S.strLog || {});
    const today = (k) => (lg[k] || []).find((x) => x.date === s.date) || {};
    const fmtKg = (v) => String(v).replace('.', ',');
    const wu = (s.steps || []).filter((x) => x.kind === 'wu' || x.kind === 'cd');
    return `<p class="small muted" style="margin:10px 0 0">${esc(wu[0] ? wu[0].text : '')}</p>
      <div class="exlist">${s.exercises.map((e) => {
        const E = G.STR_EX[e.key], nx = strNext(e), t = today(e.key);
        const load = e.load ? (nx ? `Příště zkus <strong>${fmtKg(nx.kg)} ${STR_UNIT[e.load.unit]}</strong> <span class="muted">(minule ${fmtKg(nx.last.kg)} kg, ${{ easy: 'lehce', ok: 'akorát', hard: 'těžko' }[nx.last.f] || '–'})</span>`
          : `Začni na <strong>${e.load.lo === e.load.hi ? fmtKg(e.load.lo) : fmtKg(e.load.lo) + '–' + fmtKg(e.load.hi)} ${STR_UNIT[e.load.unit]}</strong> <span class="muted">(odhad, uprav podle pocitu)</span>`)
          : E.kind === 'band' ? 'Gumu vyber tak, aby poslední opakování šla ztěžka, ale čistě.' : E.kind === 'bw' ? 'Když je to lehké, zpomal spouštění na 3–4 s nebo přidej opakování.' : '';
        return `<details class="ex"><summary><span class="exn">${esc(e.name)}</span><span class="num exd">${e.sets}× ${esc(e.reps)}${e.rir != null ? ` · ${e.rir} v záloze` : ''}</span></summary>
          ${exFig(e.key)}
          <ul class="cues">${e.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
          ${load ? `<p class="small">${load}</p>` : ''}
          ${e.load ? `<div class="field-row exlog"><div class="field"><label for="kg-${e.key}">Použitá váha (kg)</label><input id="kg-${e.key}" data-kg="${e.key}" type="number" inputmode="decimal" min="0" max="300" step="0.5" value="${t.kg || ''}"></div>
            <div class="field"><label for="fe-${e.key}">Jak to šlo?</label><select id="fe-${e.key}" data-fe="${e.key}"><option value="">–</option><option value="easy"${t.f === 'easy' ? ' selected' : ''}>Lehce, zbylo víc</option><option value="ok"${t.f === 'ok' ? ' selected' : ''}>Akorát</option><option value="hard"${t.f === 'hard' ? ' selected' : ''}>Těžko, technika se lámala</option></select></div></div>` : ''}
        </details>`;
      }).join('')}</div>
      <p class="small muted">${esc(wu[1] ? wu[1].text : '')}</p>
      <div class="callout callout-info"><p class="small"><strong>Jak volit váhu:</strong> „2 v záloze“ znamená, že na konci série bys zvládl(a) ještě 2 opakování s čistou technikou. Kila jsou jen odhad na začátek podle tvé váhy a zkušenosti. Rozhoduje pocit a technika, ne číslo. Když něco bolí (ne jen pálí svaly), cvik vynech.</p></div>`;
  }
  function strWire(s, root) {
    const put = (k) => {
      S.strLog = S.strLog || {};
      const arr = (S.strLog[k] = (S.strLog[k] || []).filter((x) => x.date !== s.date));
      const kg = parseFloat(String($(`[data-kg="${k}"]`, root).value).replace(',', '.')), f = $(`[data-fe="${k}"]`, root).value;
      if (kg > 0 && kg <= 300) arr.push({ date: s.date, kg, f });
      arr.sort((a, b) => (a.date < b.date ? -1 : 1));
      if (arr.length > 12) arr.splice(0, arr.length - 12);
      save();
    };
    $$('[data-kg]', root).forEach((i) => i.addEventListener('change', () => put(i.dataset.kg)));
    $$('[data-fe]', root).forEach((i) => i.addEventListener('change', () => put(i.dataset.fe)));
  }

  // "another day" block in the session dialog: the week's days with what is already on them
  function moveBox(s, w, st) {
    if (s.status !== 'planned' || s.sport === 'race' || !PLAN.summary || PLAN.summary.blocked) return '';
    const range = moveRange(w);
    if (range.length < 2) return '';
    const rec = st.s ? null : bestDay(s, w), orig = s.movedFrom || s.date;
    const on = (date) => w.sessions.concat(w.extras).filter((x) => x !== s && x.date === date && x.status === 'planned');
    return `<div class="dlg-sec no-print"><p class="cap">${ico('swap', 'xs')}Jiný den</p>
      <div class="mv-days">${[0, 1, 2, 3, 4, 5, 6].map((d) => { const date = addD(w.monday, d); return `<button type="button" data-mvto="${date}" aria-pressed="${date === s.date}" class="${date === rec ? 'rec' : ''}" ${range.includes(date) ? '' : 'disabled'} aria-label="${DOWL[d]} ${dShort(date)}${date === rec ? ', doporučeno' : ''}"><b>${DOWS[d]}</b><span>${dShort(date)}</span><i>${on(date).slice(0, 3).map((x) => spIco(x.sport)).join('')}</i></button>`; }).join('')}</div>
      <p class="small muted mv-hint">${rec ? `Nejlíp se hodí ${DOWL[dowOf(rec)]} ${dShort(rec)} (zvýrazněný den).` : ''}${s.movedFrom ? ` Původně ${DOWL[dowOf(orig)]} ${dShort(orig)} · <button class="linkbtn" data-mvto="${orig}">Vrátit</button>` : ''}</p></div>`;
  }

  function openSession(id) {
    const hit = findSess(id);
    if (!hit) return;
    const { s } = hit, st = status(s) || {};
    const past = s.date <= todayStr();
    const testForm = s.test === 'swim' ? `<div class="field-row"><div class="field"><label for="tr1">Čas 400 m</label><input id="tr1" type="text" inputmode="numeric" data-time placeholder="mm:ss"></div><div class="field"><label for="tr2">Čas 200 m</label><input id="tr2" type="text" inputmode="numeric" data-time placeholder="mm:ss"></div></div>`
      : s.test === 'bike' ? `<div class="field-row"><div class="field"><label for="tr1">Průměrný výkon za 20 min (W)</label><input id="tr1" type="number" min="60" max="600"></div></div>`
      : s.test === 'run' ? `<div class="field-row"><div class="field"><label for="tr1">Vzdálenost za 30 min (m)</label><input id="tr1" type="number" min="3000" max="12000"></div><div class="field"><label for="tr2">Průměrný tep posledních 20 min <span class="hint">(volitelné)</span></label><input id="tr2" type="number" min="100" max="215"></div></div>` : '';
    const ph = s.sport !== 'strength' ? sportPhoto(s.sport) : null;
    const root = dialog(`${ph ? `<div class="dlg-ph">${photoHtml(ph, true)}</div>` : ''}<div class="dlg-head"><div><p class="kicker">${DOWL[s.dow]} ${dLong(s.date)}${s.phase2 ? ' · ' + (s.phase2 === 'am' ? '1. fáze (ráno)' : '2. fáze (odpoledne/večer, aspoň 6 h po první)') : ''}</p><h2>${esc(s.title)}</h2>
        <div class="row"><span class="chip">${spIco(s.sport)}${esc(SP[s.sport].l)}</span><span class="chip num">${esc(sessDur(s))}</span>${s.hard && s.sport !== 'race' ? '<span class="badge b-hard">klíčový trénink</span>' : ''}</div></div>
        <button class="ibtn" data-close aria-label="Zavřít">${ico('close')}</button></div>
      <p style="margin-top:12px">${esc(s.why || '')}</p>${s.strWhy ? `<div class="callout ${s.strLight ? 'callout-info' : 'callout-ok'}"><p class="small">${esc(s.strWhy)}</p></div>` : ''}
      ${s.exercises ? strBlock(s) : ''}<ol class="steps"${s.exercises ? ' hidden' : ''}>${(s.steps || []).map((x) => `<li class="${x.kind === 'main' || x.kind === 'drill' ? 'main' : x.kind}"><span class="k">${{ wu: 'Rozcvičení', main: 'Hlavní část', drill: 'Technika', cd: 'Vyklidnění', rec: 'Pauza', t: 'Přechod', note: 'Tip' }[x.kind] || ''}</span>${esc(x.text)}</li>`).join('')}</ol>
      ${s.fuel ? `<div class="callout callout-info"><p class="small"><strong>Jídlo a pití:</strong> ${esc(s.fuel)}</p></div>` : ''}
      ${s.sport === 'race' ? '<p style="margin-top:12px"><a href="#zavod" data-close>Celý závodní plán, rozložení sil a jídlo na trati →</a></p>' : ''}
      ${s.test ? `<div class="dlg-sec"><h3>Výsledek testu</h3>${testForm}<button class="btn btn-primary btn-sm" id="tsave">Uložit a přepočítat zóny</button><p class="error" id="terr"></p></div>` : ''}
      ${s.status === 'planned' && s.sport !== 'race' ? `<div class="row" style="margin-top:16px">
        <button class="btn ${st.s === 'done' ? 'btn-primary' : 'btn-ghost'}" data-st="done" ${past ? '' : 'disabled title="Odškrtnout jde až v den tréninku"'}>${ico('check')}Hotovo</button>
        <button class="btn ${st.s === 'skip' ? 'btn-primary' : 'btn-ghost'}" data-st="skip" ${past ? '' : 'disabled'}>Vynecháno</button>
        ${st.s ? '<button class="linkbtn" data-st="">Zrušit označení</button>' : ''}</div>
        ${past ? `<div class="field-row" style="margin-top:10px"><div class="field"><label for="rpe">Jak těžké to bylo? <span class="hint">(1–10)</span></label><select id="rpe"><option value="">–</option>${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option ${st.rpe == n ? 'selected' : ''}>${n}</option>`).join('')}</select></div><div class="field"><label for="snote">Poznámka</label><input id="snote" type="text" maxlength="200" value="${esc(st.note || '')}"></div></div>${['swim', 'bike', 'run', 'brick'].includes(s.sport) ? resForm(s, st) : ''}` : ''}` : ''}
      ${st.rpe >= 9 && !s.hard ? '<div class="callout callout-warn"><p class="small">Lehký trénink ti přišel hodně těžký. Když se to opakuje, zpomal nebo si dej den volna navíc.</p></div>' : ''}
      ${moveBox(s, hit.w, st)}`, 'c-' + s.sport);
    $$('[data-mvto]', root).forEach((b) => b.addEventListener('click', () => {
      const to = b.dataset.mvto, from = s.date;
      if (to === from) return;
      setMove(s, to); save(); rebuild(); closeDlg(); curWeek = hit.w.index; route();
      toast(to === (s.movedFrom || from) ? 'Vráceno na původní den' : `Přesunuto na ${DOWL[dowOf(to)]} ${dShort(to)}`);
    }));
    $$('[data-st]', root).forEach((b) => b.addEventListener('click', () => {
      S.status = S.status || {};
      const prev = S.status[s.id] || {};
      if (!b.dataset.st) delete S.status[s.id];
      else S.status[s.id] = { ...prev, s: b.dataset.st, at: prev.at || new Date().toISOString() };
      save(); closeDlg(); route();
    }));
    const keepMeta = () => { if (!S.status || !S.status[s.id]) { S.status = S.status || {}; S.status[s.id] = { at: new Date().toISOString() }; } S.status[s.id].rpe = $('#rpe').value ? +$('#rpe').value : null; S.status[s.id].note = $('#snote').value.slice(0, 200); save(); if ($('#res-out')) $('#res-out').innerHTML = resOut(s, S.status[s.id].res || {}, S.status[s.id]); };
    if (s.exercises) strWire(s, root);
    if ($('.res-card', root)) resWire(s, root);
    if ($('#rpe', root)) { $('#rpe', root).addEventListener('change', keepMeta); $('#snote', root).addEventListener('change', keepMeta); }
    if ($('#tsave', root)) $('#tsave', root).addEventListener('click', () => {
      const a = $('#tr1').value.trim(), b = $('#tr2') ? $('#tr2').value.trim() : '';
      const err = (m) => ($('#terr').textContent = m);
      const pr = S.profile;
      if (s.test === 'swim') { const x = G.parseTime(a), y = G.parseTime(b); if (!x || !y || x <= y) return err('Zadej oba časy jako mm:ss, 400 m pomalejší než 200 m.'); pr.css = { t400: a, t200: b }; }
      if (s.test === 'bike') { const v = +a; if (!(v >= 60 && v <= 600)) return err('Zadej průměrné watty.'); pr.ftp = Math.round(v * 0.95); pr.power = true; }
      if (s.test === 'run') { const m = +a; if (!(m >= 3000 && m <= 12000)) return err('Zadej vzdálenost v metrech.'); pr.runPerf = { distM: m, timeS: 1800, monthsAgo: 0 }; if (+b >= 100 && +b <= 215) pr.lthr = +b; }
      S.status = S.status || {}; S.status[s.id] = { ...(S.status[s.id] || {}), s: 'done', at: new Date().toISOString() };
      save(); rebuild(); closeDlg(); route(); toast('Zóny přepočítány podle testu');
    });
  }

  // ---------- overview ----------
  function renderOverview(body) {
    const Wk = PLAN.weeks, mx = Math.max(...Wk.map((w) => w.bySport.swim + w.bySport.bike + w.bySport.run), 1);
    const longOf = (w, f) => { const s = w.sessions.find(f); return s; };
    const lr = (w) => longOf(w, (s) => s.long && s.sport !== 'run'), ln = (w) => longOf(w, (s) => s.long && s.sport === 'run');
    const maxRide = Math.max(0, ...Wk.map((w) => (lr(w) ? lr(w).bikeMin || lr(w).durMin : 0)));
    const maxRun = Math.max(0, ...Wk.map((w) => (ln(w) ? ln(w).durMin : 0)));
    const maxSwim = Math.max(0, ...Wk.flatMap((w) => w.sessions.filter((s) => s.sport === 'swim').map((s) => s.m)));
    const cur = weekIndexForToday();
    const phases = [...new Set(Wk.map((w) => w.phase))];
    const t = todayStr(), sm = PLAN.summary;
    const past = Wk.flatMap((x) => x.sessions.concat(x.extras).filter((y) => y.sport !== 'race' && y.status === 'planned' && y.date <= t));
    const doneAll = past.filter((y) => (status(y) || {}).s === 'done').length;
    const segs = [];
    for (const w of Wk) { const l = segs[segs.length - 1]; if (l && l.p === w.phase) l.n++; else segs.push({ p: w.phase, n: 1 }); }
    const head = `<p class="kicker">${esc(sm.distLabel)}${S.profile.raceName ? ' · ' + esc(S.profile.raceName) : ''} · ${esc(sm.levelLabel)}${sm.conservative ? ' · opatrný plán' : ''}</p><h1 style="margin-top:8px">Celý plán</h1><p>${dLong(sm.startDate)} – ${dLong(sm.raceDate)}</p>`;
    const ph = pickPhoto('bike', 'aero');
    body.innerHTML = `${ph ? cover(ph, head, 'tab-cover') : `<div class="tab-h">${head}</div>`}
      <section>
        <div class="score wrap6"><div>
          <div><b>${Wk.length}</b><span>${sm.open ? `týdnů v bloku ${sm.blockNo}` : 'týdnů'}</span></div>
          <div><b>${unitHtml(F.num(Math.max(...Wk.map((w) => w.load)), 1) + ' h')}</b><span>nejnáročnější týden</span></div>
          <div><b>${unitHtml(F.dur(maxRide))}</b><span>nejdelší kolo</span></div>
          <div><b>${unitHtml(F.dur(maxRun))}</b><span>nejdelší běh</span></div>
          <div><b>${unitHtml(F.meters(maxSwim))}</b><span>nejdelší plavání</span></div>
          <div><b>${past.length ? unitHtml(Math.round((doneAll / past.length) * 100) + ' %') : '–'}</b><span>splněno zatím</span></div>
        </div></div>
      </section>
      ${warningsBox()}
      <div style="margin-top:26px">
        <div class="chart" role="img" aria-label="Týdenní objem tréninku po týdnech">${Wk.map((w, i) => { const b = w.bySport; return `<div class="col${i === cur ? ' cur' : ''}${w.isDeload ? ' dl' : ''}" data-week="${i}" title="Týden ${i + 1}: ${F.num(w.load, 1)} h"><i class="sw" style="height:${(b.swim / mx) * 100}%"></i><i class="bk" style="height:${(b.bike / mx) * 100}%"></i><i class="rn" style="height:${(b.run / mx) * 100}%"></i></div>`; }).join('')}</div>
        <div class="phband" aria-hidden="true">${segs.map((g) => `<span style="--n:${g.n}" title="${esc(G.PHASE_LABEL[g.p])}">${esc(G.PHASE_LABEL[g.p])}</span>`).join('')}</div>
        <div class="legend" style="margin-top:14px"><span><i class="dot sw"></i>plavání</span><span><i class="dot bk"></i>kolo</span><span><i class="dot rn"></i>běh</span><span><i class="dot" style="background:var(--volt);box-shadow:inset 0 0 0 1px var(--ink)"></i>tento týden</span><span>šrafovaně = odlehčovací týden</span></div>
      </div>
      <div class="scroll" style="margin-top:26px"><table class="weeklist"><thead><tr><th>Týden</th><th>Fáze</th><th>Objem</th><th>Dlouhé kolo</th><th>Dlouhý běh</th><th>Klíčové tréninky</th></tr></thead><tbody>
      ${Wk.map((w, i) => { const a = lr(w), b = ln(w); return `<tr data-week="${i}" class="${i === cur ? 'cur' : ''}"><td><b class="big">${pad2(i + 1)}</b><span class="muted small">${dShort(w.monday)}</span></td><td>${esc(w.phaseLabel)}${w.isDeload ? '<br><span class="badge b-deload">odlehčení</span>' : ''}${w.isReturn ? '<br><span class="badge">návrat</span>' : ''}</td><td class="num">${F.num(w.load, 1)} h</td><td class="num">${a ? F.dur(a.bikeMin || a.durMin) + (a.runMin ? ' + ' + a.runMin + ' min běh' : '') : '–'}</td><td class="num">${b ? F.dur(b.durMin) : '–'}</td><td class="small">${w.sessions.filter((s) => s.hard).map((s) => esc(s.title)).join(', ') || '–'}${w.doubleDays.length ? `<br><span class="badge b-dbl">${w.doubleDays.length}× 2 fáze</span>` : ''}</td></tr>`; }).join('')}
      </tbody></table></div>
      <p class="small muted" style="margin-top:12px">Stejné odpovědi dají vždy stejný plán. Objem roste nejvýš asi o ${sm.conservative ? '7' : '10'} % týdně, po ${sm.conservative || ['50-59', '60+'].includes(S.profile.age) ? 'dvou' : 'třech'} náročnějších týdnech přichází odlehčovací.</p>`;
    bindCommon(body);
    $$('[data-week]', body).forEach((e) => e.addEventListener('click', () => { curWeek = +e.dataset.week; location.hash = '#plan'; }));
  }

  // ---------- zones ----------
  function renderZones(body) {
    const Z = PLAN.zones, pr = S.profile, P = PLAN.params;
    const hr = (sport, z) => { if (!Z.hr) return '–'; const r = Z.hr[sport][z]; return r ? (r[0] ? Math.round(r[0]) + '–' : 'do ') + Math.round(r[1]) : '–'; };
    const DESC = { Z1: 'Regenerace', Z2: 'Vytrvalost', Z3: 'Tempo', SS: 'Pod prahem', Z4: 'Práh', Z5: 'VO₂ / ostré úseky' };
    const RPE = { Z1: '2–3', Z2: '3–4', Z3: '5–6', SS: '6–7', Z4: '7–8', Z5: '8–9' };
    const zc = (z) => `<span class="zchip z${z === 'SS' ? 'ss' : z.slice(1)}">${z}</span>`;
    const zHead = (sp, label, ph) => (ph ? `<div class="z-ph">${photoHtml(ph, true)}<h2>${ico(sp)}${label}</h2></div>` : `<div class="zcol-b" style="padding-bottom:0"><h2>${ico(sp)}${label}</h2></div>`);
    const swimRows = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'].map((z) => `<tr><td class="zn">${zc(z)}${DESC[z]}</td><td class="num">${Z.swim.css ? F.mmss(Z.swim[z][0]) + '–' + F.mmss(Z.swim[z][1]) : '–'}</td><td>${RPE[z]}</td></tr>`).join('');
    const bikeRows = ['Z1', 'Z2', 'Z3', 'SS', 'Z4', 'Z5'].map((z) => `<tr><td class="zn">${zc(z)}${DESC[z]}</td><td class="num">${Z.bike.ftp ? (Z.bike[z][0] ? Math.round(Z.bike.ftp * Z.bike[z][0]) + '–' : 'do ') + Math.round(Z.bike.ftp * Z.bike[z][1]) + ' W' : '–'}</td><td class="num">${hr('bike', z === 'SS' ? 'Z3' : z)}</td><td>${RPE[z]}</td></tr>`).join('');
    const runRows = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'].map((z) => `<tr><td class="zn">${zc(z)}${DESC[z]}</td><td class="num">${z === 'Z1' ? 'nad ' + F.mmss(Z.run.Z1[0]) : F.mmss(Z.run[z][0]) + '–' + F.mmss(Z.run[z][1])}</td><td class="num">${hr('run', z)}</td><td>${RPE[z]}</td></tr>`).join('');
    // heart-rate ruler for running: zone widths in proportion, threshold marked
    const ruler = (() => {
      const H = Z.hr && Z.hr.run;
      if (!H || !H.Z5) return '';
      const lt = (pr.lab && +pr.lab.runLt2Hr) || +pr.lthr || null, top = Math.max(+pr.maxHr || 0, H.Z5[1]);
      const lo = Math.floor((H.Z2[0] - 25) / 5) * 5, span = top - lo;
      const edges = [lo, H.Z2[0], H.Z3[0], H.Z4[0], H.Z5[0], H.Z5[1]].map(Math.round);
      const x = (v) => ((v - lo) / span) * 100;
      return `<div class="hr-ruler" aria-label="Tepové zóny pro běh"><p class="cap">Tepové zóny pro běh · tepů za minutu</p><div class="hr-bar" style="margin-top:26px">${[1, 2, 3, 4, 5].map((k) => `<i class="z${k}" style="width:${x(edges[k]) - x(edges[k - 1])}%">Z${k}</i>`).join('')}${top > edges[5] ? `<i class="top" style="width:${100 - x(edges[5])}%"></i>` : ''}${lt ? `<span class="lt" style="left:${x(lt)}%"></span><span class="lt-l" style="left:${x(lt)}%">Práh ${Math.round(lt)}</span>` : ''}${top > edges[5] ? `<span class="mx">max ${Math.round(top)}</span>` : ''}</div>
        <div class="hr-ticks">${edges.map((v, i) => `<span style="left:${x(v)}%">${v}</span>`).join('')}</div></div>`;
    })();
    body.innerHTML = `${tabHead(null, 'Zóny', 'Tempa, watty a tepy pro tvoje tréninky. Po novém testu je přepiš dole a plán se přepočítá.')}
    <div class="zcols">
      <section class="zcol">${zHead('swim', 'Plavání', pickPhoto('swim', 'hero'))}<div class="zcol-b">
        ${Z.swim.css ? `<div class="zbig">${F.mmss(Z.swim.css)}<small>/100 m</small></div><p class="cap zl">Prahové tempo (CSS)</p>` : '<p class="small muted zl">Zatím bez testu – plav podle pocitu (RPE). Test CSS máš v prvním týdnu.</p>'}
        <div class="scroll"><table class="zt"><thead><tr><th>Zóna</th><th>Tempo /100 m</th><th>RPE</th></tr></thead><tbody>${swimRows}</tbody></table></div>
        <div class="ztest"><p class="cap">${ico('test', 'xs')}Nový test</p><div class="field-row"><div class="field"><label for="z400">400 m <span class="hint">mm:ss</span></label><input id="z400" type="text" inputmode="numeric" data-time placeholder="mm:ss" value="${esc(pr.css ? pr.css.t400 : '')}"></div><div class="field"><label for="z200">200 m <span class="hint">mm:ss</span></label><input id="z200" type="text" inputmode="numeric" data-time placeholder="mm:ss" value="${esc(pr.css ? pr.css.t200 : '')}"></div></div></div>
      </div></section>
      <section class="zcol">${zHead('bike', 'Kolo', pickPhoto('aero', 'bike'))}<div class="zcol-b">
        ${Z.bike.ftp ? `<div class="zbig">${Z.bike.ftp}<small>W</small>${pr.weightKg ? ` ${F.num(Z.bike.ftp / pr.weightKg, 1)}<small>W/kg</small>` : ''}</div><p class="cap zl">FTP${pr.lab && pr.lab.bikeLt2W ? ' – z laboratoře (výkon na LT2)' : ''}</p>` : '<p class="small muted zl">Bez FTP jezdi podle tepu nebo pocitu.</p>'}
        <div class="scroll"><table class="zt"><thead><tr><th>Zóna</th><th>Výkon</th><th>Tep</th><th>RPE</th></tr></thead><tbody>${bikeRows}</tbody></table></div>
        ${Z.hr ? '<p class="small muted" style="margin:8px 0 0">Tepové zóny na kole jsou o pár tepů níž než v běhu.</p>' : ''}
        <div class="ztest"><p class="cap">${ico('test', 'xs')}Nový test</p><div class="field-row"><div class="field"><label for="zftp">FTP <span class="hint">W</span></label><input id="zftp" type="number" min="60" max="500" value="${esc(pr.ftp || '')}"></div><div class="field"><label for="z20">nebo 20min test <span class="hint">průměr W</span></label><input id="z20" type="number" min="60" max="600"></div></div></div>
      </div></section>
      <section class="zcol">${zHead('run', 'Běh', pickPhoto('run'))}<div class="zcol-b">
        <div class="zbig">${F.mmss(Z.run.T)}<small>/km</small></div><p class="cap zl">Prahové tempo${pr.lab && pr.lab.runLt2Pace ? ' – z laboratoře (tempo na LT2)' : Z.run.tested ? '' : ' – odhad podle objemu, zpřesní ho test nebo závod'}</p>
        <div class="scroll"><table class="zt"><thead><tr><th>Zóna</th><th>Tempo /km</th><th>Tep</th><th>RPE</th></tr></thead><tbody>${runRows}</tbody></table></div>
        <div class="ztest"><p class="cap">${ico('test', 'xs')}Nový výsledek</p><div class="field-row"><div class="field"><label for="zrd">Trať</label><select id="zrd"><option value="">beze změny</option><option value="5000">5 km</option><option value="10000">10 km</option><option value="21097.5">půlmaraton</option><option value="t30">30min test (m)</option></select></div><div class="field"><label for="zrt">Čas nebo metry</label><input id="zrt" type="text" placeholder="mm:ss"></div></div></div>
      </div></section>
    </div>
    <section class="sect"><h2>${ico('heart')}Tep</h2>
      <div class="grid-2" style="align-items:start">
        <div><p class="small muted">${Z.hr ? (Z.hr.lab ? 'Tepové zóny z laboratorního testu (nejpřesnější).' : Z.hr.kind === 'lthr' ? 'Zóny z prahového tepu (přesnější).' : 'Zóny z maximálního tepu.') : 'Zadej prahový nebo maximální tep a přidáme tepové zóny.'} Prahový tep = průměr posledních 20 minut 30minutového testu na maximum.</p>
          <div class="field-row"><div class="field"><label for="zmax">Maximální tep</label><input id="zmax" type="number" min="120" max="230" value="${esc(pr.maxHr || '')}"></div><div class="field"><label for="zlt">Prahový tep (běh)</label><input id="zlt" type="number" min="100" max="215" value="${esc(pr.lthr || '')}"></div></div>
          <details id="zlab-det"${pr.lab ? ' open' : ''}><summary><strong>Výsledky z laboratoře</strong> <span class="hint">(laktátový nebo spiroergometrický test)</span></summary><div id="zlab" style="margin-top:10px">${labHtml('z-', pr.lab)}</div></details></div>
        <div>${ruler}</div>
      </div>
    </section>
    <div class="save-bar"><button class="btn btn-signal btn-lg" id="zsave">Uložit a přepočítat plán</button><span class="error" id="zerr"></span></div>`;
    $('#zsave').addEventListener('click', () => {
      const pr2 = JSON.parse(JSON.stringify(pr));
      const err = (m) => ($('#zerr').textContent = m);
      const a = $('#z400').value.trim(), b = $('#z200').value.trim();
      if (a || b) { const x = G.parseTime(a), y = G.parseTime(b); if (!x || !y || x <= y) return err('Plavání: zadej oba časy, 400 m pomalejší než 200 m.'); pr2.css = { t400: a, t200: b }; }
      const t20 = +$('#z20').value, ftp = +$('#zftp').value;
      if (t20) { if (t20 < 60 || t20 > 600) return err('Zkontroluj watty z testu.'); pr2.ftp = Math.round(t20 * 0.95); } else if ($('#zftp').value) { if (ftp < 60 || ftp > 500) return err('FTP mezi 60 a 500 W.'); pr2.ftp = ftp; } else pr2.ftp = null;
      const rd = $('#zrd').value, rt = $('#zrt').value.trim();
      if (rd) {
        if (rd === 't30') { const m = +rt; if (!(m >= 3000 && m <= 12000)) return err('30min test: zadej metry.'); pr2.runPerf = { distM: m, timeS: 1800, monthsAgo: 0 }; }
        else { const t = G.parseTime(rt); if (!t || t / (+rd / 1000) < 160 || t / (+rd / 1000) > 720) return err('Běh: zadej čas jako mm:ss nebo h:mm:ss.'); pr2.runPerf = { distM: +rd, timeS: rt, monthsAgo: 0 }; }
      }
      const mh = +$('#zmax').value, lt = +$('#zlt').value;
      pr2.maxHr = mh || null; pr2.lthr = lt || null;
      if (mh && lt && lt >= mh) return err('Prahový tep musí být nižší než maximální.');
      pr2.lab = labRead($('#zlab'));
      if (labCheck(pr2.lab, mh)) return err(labCheck(pr2.lab, mh));
      S.profile = pr2; save(); rebuild(); route(); toast('Zóny a plán přepočítány');
    });
  }

  // ---------- race ----------
  function renderRace(body) {
    const pr = S.profile, D = G.DIST[pr.dist];
    let P;
    try { P = G.params(pr); } catch (e) { body.textContent = ''; return; }
    const course = S.raceCourse || pr.course || 'rolling';
    const R = G.predict(P, course);
    const parts = [['sw', 'Plavání', R.swimS], ['tr', 'Depo 1', R.t1], ['bk', 'Kolo', R.bikeS], ['tr', 'Depo 2', R.t2], ['rn', 'Běh', R.runS]];
    const bikeH = R.bikeS / 3600, runH = R.runS / 3600;
    const cBike = R.carbs[1] ? [Math.round(R.carbs[0] * bikeH), Math.round(R.carbs[1] * bikeH)] : [0, 0];
    const cRun = R.carbs[1] ? [Math.round(R.carbs[0] * 0.7 * runH), Math.round(R.carbs[1] * 0.7 * runH)] : [0, 0];
    const tgtT = G.parseTime(pr.targetTime);
    const title = pr.mode === 'open' ? `Kdybys teď závodil(a): ${esc(D.label.toLowerCase())}` : `${esc(pr.raceName || D.label)} · ${dLong(pr.raceDate)}`;
    const verdict = tgtT ? ` · tvůj cíl ${F.hms(tgtT)}${tgtT < R.total * 0.95 ? ' – zatím ambiciózní' : tgtT > R.total * 1.05 ? ' – máš rezervu' : ' – sedí'}` : '';
    body.innerHTML = `${cover(pickPhoto('finish', 'hero'), `<h1 class="cap race-name">${title}</h1><div class="race-t">${F.hms(R.total)}</div><p class="race-sub">Odhad cílového času podle současné výkonnosti${verdict}</p>`, 'race-cover')}
      <div class="race-bar">
        <div><div class="racebar" role="img" aria-label="Rozložení času v závodě">${parts.map(([c, l, t]) => `<div class="${c}" style="width:${(t / R.total) * 100}%" title="${l} ${F.hms(t)}">${c === 'tr' ? '' : l}</div>`).join('')}</div></div>
        <div class="field"><label for="rcourse">Trať kola</label><select id="rcourse">${Object.entries(G.COURSE).map(([k, v]) => `<option value="${k}" ${k === course ? 'selected' : ''}>${v[1]}</option>`).join('')}</select></div>
      </div>
      <div class="score wrap4" style="margin-top:16px;--cell:140px"><div>
        <div><b>${F.hms(R.swimS)}</b><span>Plavání ${F.meters(D.swimM)} · ${F.mmss(R.swimPace)}/100&nbsp;m</span></div>
        <div><b>${F.hms(R.t1 + R.t2)}</b><span>Obě depa</span></div>
        <div><b>${F.hms(R.bikeS)}</b><span>Kolo ${D.bikeKm} km · ${F.num(R.bikeKmh, 1)} km/h${R.watts ? ' · ' + Math.round(R.watts) + '&nbsp;W' : ''}</span></div>
        <div><b>${F.hms(R.runS)}</b><span>Běh ${F.num(D.runKm, 1)} km · ${F.mmss(R.runPace)}/km</span></div>
      </div></div>
      <p class="small muted" style="margin-top:12px">Odhad počítá s neoprenem, bezvětřím a průměrnými depy. Po nových testech v záložce Zóny se zpřesní.</p>
    <div class="panels">
      <div class="card"><h2>Rozložení sil</h2>
        <ol class="steps c-swim"><li class="main"><span class="k">Plavání</span>Start v klidu z boku nebo zezadu, pokud nejsi silný plavec. Prvních 100–200 m rychleji, pak ${esc(G.tgt(P, 'swim', 'RP'))}. Orientace každých 6–8 temp.</li></ol>
        <ol class="steps c-bike"><li class="main"><span class="k">Kolo</span>${R.watts ? `Cíl ${Math.round(R.watts * 0.97)}–${Math.round(R.watts * 1.03)} W (${Math.round(R.bikeIF * 100)} % FTP). Do kopce nejvýš o 10–15 % víc, z kopce šlapej lehce dál.` : `Drž ${P.dist === 'full' || P.dist === 'half' ? 'zónu 2, horní hranici' : 'tempo kolem zóny 3–4'} – ${esc(G.tgt(P, 'bike', 'RP'))}.`} Prvních 10 minut lehčeji, ať se srovná tep po plavání.</li></ol>
        <ol class="steps c-run"><li class="main"><span class="k">Běh</span>První 2 km o 5–10 s/km pomaleji než ${F.mmss(R.runPace)}/km. ${P.dist === 'full' ? 'Na občerstvovačkách klidně choď 15–20 s – pomůže to víc, než to stojí.' : 'Druhá polovina podle sil.'}</li></ol>
      </div>
      <div class="card"><h2>Jídlo a pití na trati</h2>
        ${R.carbs[1] ? `<p>Během závodu <b>${R.carbs[0]}–${R.carbs[1]} g sacharidů za hodinu</b>, začni na kole po 15–20 minutách.</p>
        <ul><li>Kolo: celkem asi <b>${cBike[0]}–${cBike[1]} g</b> (např. ${Math.round(cBike[0] / 25)}–${Math.round(cBike[1] / 25)} gelů po 25 g, nebo část v láhvích se sportovním nápojem).</li><li>Běh: asi <b>${cRun[0]}–${cRun[1]} g</b> – gely, iontový nápoj nebo kola z občerstvovaček.</li><li>Pití 0,4–0,8 l za hodinu podle teploty, se solí (sportovní nápoj nebo tablety).</li></ul>` : '<p>Na sprint stačí dobrá snídaně 2–3 hodiny před startem, na kole pár doušků sportovního nápoje.</p>'}
        <p class="small muted">Všechno vyzkoušej na dlouhých trénincích – v den závodu nic nového. Hodnoty jsou obecná sportovní doporučení, ne individuální výživová rada.</p>
      </div>
      <div class="card"><h2>Závodní týden</h2>
        <ul class="small"><li>Poslední dva dny před závodem víc sacharidů (rýže, těstoviny, pečivo), méně vlákniny.</li><li>Den před závodem krátká aktivace a pak nohy nahoru.</li><li>Snídaně 2,5–3 h před startem: známé jídlo, hlavně sacharidy.</li><li>Projdi si depo: kudy vbíháš, kde máš kolo, kudy ven.</li></ul>
      </div>
      <div class="card"><h2>Co si sbalit</h2>
        <ul class="small"><li>Plavání: neopren, plavky/kombinéza, 2× brýle, čepice od pořadatele.</li><li>Depo 1: helma, brýle, tretry, startovní číslo na gumě, láhve, jídlo na kolo.</li><li>Depo 2: běžecké boty s rychlošněrováním, čepice, gely.</li><li>Pumpa, náhradní duše, montpáky, opalovací krém, vazelína.</li></ul>
      </div>
    </div>`;
    $('#rcourse').addEventListener('change', (e) => { S.raceCourse = e.target.value; save(); renderRace(body); });
  }

  // ---------- adjustments ----------
  function renderAdjust(body) {
    const evs = S.events || [];
    const t = todayStr();
    const weeks = PLAN.weeks || [];
    const moved = weeks.flatMap((w) => w.sessions.concat(w.extras).filter((s) => s.movedFrom || (status(s) || {}).auto));
    const blk = PLAN.summary.blocked ? 'disabled' : '';
    body.innerHTML = `${tabHead(null, 'Úpravy', 'Nemoc, dovolená, přesuny, kalendář a záloha.')}
    <section class="set-group"><h2>${ico('sick', 'xs')}Výpadek</h2><div class="grid-2">
      <div class="card"><h3>Nemoc nebo zranění</h3><p class="muted small">Dny nemoci se vyškrtnou a po návratu se objem postupně vrací. S horečkou nebo bolestí na hrudi nesportuj, při potížích se poraď s lékařem.</p>
        <div class="stack" style="gap:0"><div class="field"><label for="sfrom">Od</label><input type="date" id="sfrom" value="${t}"></div><div class="field"><label for="sto">Do</label><input type="date" id="sto" value="${t}"></div></div>
        <button class="btn btn-primary" id="addsick" ${blk}>Přidat nemoc</button></div>
      <div class="card"><h3>Vynechaný týden</h3><p class="muted small">Dovolená, práce, cokoli. Další týden začne lehčeji.</p>
        <div class="field"><label for="mweek">Týden</label><select id="mweek">${weeks.filter((w) => !w.isRace).map((w) => `<option value="${w.index}" ${t >= w.monday && t <= addD(w.monday, 6) ? 'selected' : ''}>Týden ${w.index + 1} (${dShort(w.monday)})</option>`).join('')}</select></div>
        <button class="btn btn-primary" id="addmiss" ${blk}>Označit jako vynechaný</button></div>
    </div></section>
    <section class="set-group"><h2>${ico('swap', 'xs')}Přesuny a změny</h2><div class="grid-2">
      <div class="card mv-list"><h3>Přesunuté tréninky</h3>${moved.length ? moved.map((s) => `<div class="food-row"><span class="grow">${spIco(s.sport)} <b>${esc(s.title)}</b><br><span class="small muted">${s.movedFrom ? `${DOWS[dowOf(s.movedFrom)]} ${dShort(s.movedFrom)} → ${DOWS[dowOf(s.date)]} ${dShort(s.date)}` : `${DOWS[dowOf(s.date)]} ${dShort(s.date)} · nevešlo se, vynecháno`}</span></span><button class="btn btn-ghost btn-sm" data-unmove="${esc(s.id)}">${ico('undo', 'xs')}Vrátit</button></div>`).join('') + `<button class="btn btn-ghost btn-sm" id="unmove-all" style="margin-top:12px">${ico('undo', 'xs')}Vrátit všechny přesuny</button>` : '<p class="muted small">Zatím nic. Trénink přesuneš v jeho detailu (Jiný den), celý týden tlačítkem Přeplánovat týden.</p>'}</div>
      <div class="card"><h3>Zadané změny</h3>${evs.length ? evs.map((e, i) => `<div class="food-row"><span class="grow">${e.type === 'sick' ? `Nemoc ${dShort(e.from)} – ${dShort(e.to)}` : e.type === 'feel' ? `Týden ${+e.week + 1}: ${+e.v > 0 ? 's rezervou' : +e.v < 0 ? 'bylo toho moc' : 'akorát'}` : e.type === 'focus' ? `Týden ${+e.week + 1}: víc ${FOCUS_L[e.sport] || ''}` : `Vynechaný týden ${+e.week + 1}`}</span><button class="btn btn-ghost btn-sm" data-delev="${i}">${ico('trash', 'xs')}Smazat</button></div>`).join('') : '<p class="muted small">Zatím nic.</p>'}</div>
    </div></section>
    <section class="set-group"><h2>${ico('cal', 'xs')}Plán a data</h2><div class="grid-2">
      <div class="card"><h3>Změnit zadání</h3><p class="muted small">Jiné dny, víc nebo míň času, jiný závod. Odškrtnuté tréninky zůstanou, pokud se nemění začátek plánu. Ruční přesuny se zruší.</p><a class="btn btn-ghost" href="#dotaznik">${ico('edit', 'xs')}Upravit odpovědi</a></div>
      <div class="card"><h3>Kalendář</h3><p class="muted small">Tréninky jako celodenní události (.ics) pro Google, Apple i Outlook kalendář.</p><div class="row"><button class="btn btn-ghost" id="ics-dl" hidden>${ico('down', 'xs')}Stáhnout .ics</button><button class="btn btn-ghost" id="ics-copy">${ico('copy', 'xs')}Kopírovat .ics</button></div></div>
      <div class="card"><h3>Přenos a záloha</h3><p class="muted small">Plán, tréninky, jídlo i fitting na jiné zařízení. Bez účtu.</p>
        <div class="row"><button class="btn btn-ghost" data-xf="send">${ico('xfer', 'xs')}Přenést na jiné zařízení</button><button class="btn btn-ghost" data-xf="load">${ico('in', 'xs')}Načíst z jiného</button></div>
        <p class="small muted" id="xf-last" style="margin-top:10px">${(store.get(SKEY) || {}).at ? 'Naposledy přeneseno ' + dShort(todayOf(store.get(SKEY).at)) : 'Zatím nezálohováno'}</p></div>
      <div class="card danger-zone"><h3>Smazat plán</h3><p class="muted small">Odstraní plán i odškrtnuté tréninky z tohoto prohlížeče. Jídelníček zůstane.</p><button class="btn btn-danger" id="wipe">${ico('trash', 'xs')}Smazat plán</button></div>
    </div></section>`;
    enhanceDates(body);
    const addEv = (e) => { S.events = [...(S.events || []), e]; save(); rebuild(); renderAdjust(body); toast('Plán přepočítán'); };
    $('#addsick').addEventListener('click', () => { const a = $('#sfrom').value, b = $('#sto').value; if (!a || !b || b < a) return toast('Zkontroluj data'); addEv({ type: 'sick', from: a, to: b }); });
    $('#addmiss').addEventListener('click', () => addEv({ type: 'missed', week: +$('#mweek').value }));
    $$('[data-delev]', body).forEach((b) => b.addEventListener('click', () => { S.events.splice(+b.dataset.delev, 1); save(); rebuild(); renderAdjust(body); }));
    const unmove = (id) => { if (S.moves) delete S.moves[id]; if (S.status && S.status[id] && S.status[id].auto) delete S.status[id]; };
    $$('[data-unmove]', body).forEach((b) => b.addEventListener('click', () => { unmove(b.dataset.unmove); save(); rebuild(); renderAdjust(body); toast('Vráceno na původní den'); }));
    if ($('#unmove-all', body)) $('#unmove-all', body).addEventListener('click', () => { moved.forEach((s) => unmove(s.id)); save(); rebuild(); renderAdjust(body); toast('Všechny přesuny vráceny'); });
    $('#ics-copy').addEventListener('click', () => copyText(ics(), 'Kalendář zkopírován – ulož ho jako soubor .ics'));
    downloads().then((dl) => {
      if (!dl) return;
      $('#ics-dl').hidden = false;
      $('#ics-dl').addEventListener('click', () => dl.save({ filename: 'triatlonovy-plan.ics', data: ics() }).catch(() => toast('Stažení se nepovedlo')));
    });
    $('#wipe').addEventListener('click', () => {
      const root = dialog(`<h2>Opravdu smazat plán?</h2><p>Odškrtnuté tréninky se smažou také. Jídelníček zůstane.</p><div class="row"><button class="btn btn-danger" id="wipe-yes">Smazat</button><button class="btn btn-ghost" data-close>Nechat</button></div>`, 'confirm');
      $('#wipe-yes', root).addEventListener('click', () => { store.del(KEY); S = null; PLAN = null; closeDlg(); location.hash = '#uvod'; route(); });
    });
  }
  let dlP = null;
  function downloads() {
    if (!dlP) dlP = (window.claude && typeof window.claude.use === 'function') ? Promise.resolve(window.claude.use('downloads')).catch(() => null) : Promise.resolve(null);
    return dlP;
  }
  function ics() {
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Triatlonovy plan//CS', 'CALSCALE:GREGORIAN'];
    const e = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const fold = (line) => { const out = []; while (line.length > 70) { out.push(line.slice(0, 70)); line = ' ' + line.slice(70); } out.push(line); return out.join('\r\n'); };
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    for (const w of PLAN.weeks) for (const s of w.sessions.concat(w.extras)) {
      if (s.status !== 'planned') continue;
      const d = s.date.replace(/-/g, ''), d2 = addD(s.date, 1).replace(/-/g, '');
      L.push('BEGIN:VEVENT', 'UID:' + s.id + '@triatlonovy-plan', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + d2,
        fold('SUMMARY:' + e((s.phase2 === 'am' ? '1/2 ' : s.phase2 === 'pm' ? '2/2 ' : '') + s.title + ' (' + sessDur(s) + ')')),
        fold('DESCRIPTION:' + e((s.steps || []).map((x) => '• ' + x.text).join('\n') + (s.fuel ? '\n' + s.fuel : ''))), 'TRANSP:TRANSPARENT', 'END:VEVENT');
    }
    L.push('END:VCALENDAR');
    return L.join('\r\n');
  }

  // =====================================================================
  // ===== Food tab ("Jídlo") – adapted from the running app for triathlon =====
  // Local-only log: targets from body data + the day's swim/bike/run, bundled food table,
  // carbohydrate needs scaled by training load, rule-based suggestions.
  // =====================================================================
  const NUTS = [
    { k: 'kcal', l: 'Kalorie', u: 'kcal', d: 0 }, { k: 'p', l: 'Bílkoviny', u: 'g', d: 0 }, { k: 'c', l: 'Sacharidy', u: 'g', d: 0 },
    { k: 'f', l: 'Tuky', u: 'g', d: 0 }, { k: 'fib', l: 'Vláknina', u: 'g', d: 0 }, { k: 'sug', l: 'Cukry', u: 'g', d: 0, info: true }, { k: 'salt', l: 'Sůl', u: 'g', d: 1, info: true },
  ];
  const MEALS = ['Snídaně', 'Svačina', 'Oběd', 'Svačina odpoledne', 'Večeře', 'Kolem tréninku'];
  const ACT = { sedentary: [1.2, 'Hlavně sedím (kancelář, studium)'], light: [1.35, 'Občas chodím, stojím'], active: [1.5, 'Fyzicky náročná práce'] };
  const NSKIP = /Sladkosti|Nápoje|Tuky a ořechy|gel|Iontový|Sportovní nápoj|Želé/;
  let nTab = 'den', nDay = null, nChart = 'kcal', nQuery = '', nMeal = 0;
  function nLoad() { const e = store.get(NKEY); return e && typeof e === 'object' ? { weights: [], inbody: [], log: {}, custom: [], prof: null, ...e } : { prof: null, weights: [], inbody: [], log: {}, custom: [] }; }
  function nSave(N) { store.set(NKEY, N); }
  const nf = (x, d = 0) => F.num(Number(x) || 0, d);
  const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function nFoods(N) {
    return [...N.custom.map((x) => ({ ...x, custom: true })), ...NF.map(([name, group, kcal, p, c, f, fib, sug, salt, portion, portionLabel, tags], i) => ({ id: 'f' + i, name, group, kcal, p, c, f, fib, sug, salt, portion, portionLabel, tags }))];
  }
  function nBody(N) {
    const pr = N.prof;
    const w = [...N.weights].sort((a, b) => (a.date < b.date ? -1 : 1)).pop();
    const ib = [...N.inbody].sort((a, b) => (a.date < b.date ? -1 : 1)).pop();
    const kg = (ib && (!w || ib.date >= w.date) ? ib.kg : w && w.kg) || pr.weight;
    const fat = (ib && ib.fatPct) ?? pr.fatPct ?? null;
    const lbm = fat != null ? kg * (1 - fat / 100) : null;
    const bmr = lbm != null ? 370 + 21.6 * lbm : 10 * kg + 6.25 * pr.height - 5 * pr.age + (pr.sex === 'f' ? -161 : 5);
    return { kg, fat, lbm, bmr };
  }
  // Weight-loss pace: 4 levels scaled by body (slimmer => slower), as in the running app.
  function nRates(b, pr) {
    const slim = [0.15, 0.25, 0.35, 0.45], heavy = [0.25, 0.5, 0.75, 1];
    const x = b.fat != null ? Math.min(1, Math.max(0, (b.kg * b.fat / 100 - 10) / 25)) : Math.min(1, Math.max(0, (b.kg / ((pr.height / 100) ** 2) - 21) / 14));
    return slim.map((s, i) => Math.round((s + (heavy[i] - s) * x) * 20) / 20);
  }
  // Training energy of one day from the triathlon plan (past days: only ticked sessions).
  function nTrain(date, kg) {
    const out = { kcal: 0, min: 0, items: [] };
    if (!PLAN || !PLAN.weeks) return out;
    const t = todayStr(), P = PLAN.params;
    for (const w of PLAN.weeks) for (const s of w.sessions.concat(w.extras)) {
      if (s.date !== date || s.status !== 'planned') continue;
      const st = status(s);
      if (date < t ? !(st && st.s === 'done') : st && st.s === 'skip') continue;
      let k = 0;
      const bike = (min, f) => (P.ftp ? (P.ftp * f * min * 60) / 1000 / 0.98 : kg * min * 0.11 * (f > 0.7 ? 1.2 : 1));
      const run = (min) => kg * ((min * 60) / (P.runT * 1.2));
      if (s.sport === 'swim') k = kg * s.durMin * 0.13;
      else if (s.sport === 'bike') k = bike(s.durMin, s.hard ? 0.75 : 0.62);
      else if (s.sport === 'run') k = run(s.durMin) * (s.type === 'runwalk' ? 0.85 : 1);
      else if (s.sport === 'brick') k = bike(s.bikeMin || s.durMin * 0.7, 0.62) + run(s.runMin || s.durMin * 0.3);
      else if (s.sport === 'strength') k = kg * s.durMin * 0.08;
      else if (s.sport === 'race') { const R = PLAN.race; k = kg * (R.swimS / 60) * 0.14 + bike(R.bikeS / 60, R.bikeIF) + kg * G.DIST[S.profile.dist].runKm; }
      k = Math.round(k);
      out.kcal += k; out.min += s.sport === 'strength' ? 0 : s.sport === 'race' ? PLAN.race.total / 60 : s.durMin;
      out.items.push({ title: s.title, kcal: k, done: st && st.s === 'done', min: s.durMin });
    }
    return out;
  }
  function nBase(N, date) {
    const pr = N.prof, b = nBody(N), everyday = b.bmr * (ACT[pr.activity] || ACT.light)[0], burn = nTrain(date, b.kg);
    const total = everyday + burn.kcal;
    const rate = nRates(b, pr)[(pr.level || 2) - 1];
    const raceDay = S && S.profile && S.profile.mode !== 'open' && !!S.profile.raceDate && date >= addD(S.profile.raceDate, -2) && date <= S.profile.raceDate;
    let delta = pr.goal === 'lose' ? -Math.min(rate * 1100, total * 0.3) : pr.goal === 'gain' ? Math.min(rate * 1100, total * 0.15) : 0;
    let why = '';
    if (pr.goal === 'lose' && raceDay) { delta = 0; why = 'Před závodem a v den závodu se nehubne.'; }
    else if (pr.goal === 'lose' && burn.min >= 150) { delta *= 0.5; why = 'Dlouhý trénink: deficit je dnes poloviční, ať máš z čeho regenerovat.'; }
    let kcal = Math.max(total + delta, b.bmr * 1.1, pr.sex === 'f' ? 1200 : 1500);
    // from 3 h of training a day protein and fibre step back a little so there is room for carbohydrates
    const longF = burn.min >= 240 ? 2 : burn.min >= 180 ? 1 : 0;
    const p0 = b.lbm != null ? b.lbm * 2.2 : b.kg * (pr.goal === 'lose' ? 2 : pr.goal === 'gain' ? 1.8 : 1.6);
    const p = Math.max(b.kg * 1.4, p0 * [1, 0.92, 0.85][longF]);
    // the more training, the bigger the carbohydrate share and the smaller the fat share (fat never below 0.8 g/kg)
    const fatPct = raceDay ? 0.2 : burn.min < 30 ? 0.3 : burn.min < 60 ? 0.28 : burn.min < 120 ? 0.25 : burn.min < 180 ? 0.22 : burn.min < 240 ? 0.21 : 0.2;
    const f = Math.max(b.kg * 0.8, (kcal * fatPct) / 9);
    // carbohydrate need grows with the day's training (g/kg), typical endurance-sport ranges
    const gkg = burn.min < 30 ? 3 : burn.min < 60 ? 4 : burn.min < 90 ? 5 : burn.min < 150 ? 6 : burn.min < 240 ? 7 : 8;
    const cNeed = b.kg * (raceDay ? 8 : gkg);
    let c = Math.max(b.kg * 2, (kcal - p * 4 - f * 9) / 4);
    if (c < cNeed) { c = cNeed; kcal = p * 4 + f * 9 + c * 4; why = why || 'Sacharidy navýšené podle dnešního tréninku.'; }
    return { kcal, p, c, f, fib: Math.max(25, (kcal / 1000) * [14, 11, 9][longF]), sug: null, salt: null, fatPct, cPct: (c * 4) / kcal, burn, everyday, delta, b, gkg: raceDay ? 8 : gkg, why, rate };
  }
  const nSum = (list) => { const o = { kcal: 0, p: 0, c: 0, f: 0, fib: 0, sug: 0, salt: 0 }; for (const e of list || []) for (const k in o) o[k] += e[k] || 0; return o; };
  // Targets flow a little: today's kcal shifts by -50 % of yesterday's deviation (max ±10 %), only if yesterday was logged.
  function nTarget(N, date) {
    const base = nBase(N, date), y = addD(date, -1), yl = N.log[y];
    let shift = 0;
    if (yl && yl.length) { const yb = nBase(N, y); shift = Math.max(-0.1 * base.kcal, Math.min(0.1 * base.kcal, -0.5 * (nSum(yl).kcal - yb.kcal))); }
    const k = (base.kcal + shift) / base.kcal;
    return { ...base, kcal: base.kcal + shift, c: base.c * (shift < 0 ? Math.max(k, base.c ? (base.b.kg * base.gkg * 0.9) / base.c : 1) : k), f: base.f * k, shift };
  }
  function nSuggest(N, date) {
    const tg = nTarget(N, date), eaten = nSum(N.log[date]);
    const rem = {}; for (const k of ['kcal', 'p', 'c', 'f', 'fib']) rem[k] = tg[k] - eaten[k];
    if (rem.kcal < 120) return { done: true, list: [] };
    const pre = date === todayStr() && tg.burn.items.some((x) => !x.done);
    const out = [];
    for (const fd of nFoods(N)) {
      if (!fd.custom && (!/snack|meal/.test(fd.tags || '') || NSKIP.test(fd.group + ' ' + fd.name))) continue;
      let g = fd.portion || 100, kc = (fd.kcal * g) / 100;
      if (kc > Math.min(rem.kcal * 1.05, 650)) { g = Math.round(((Math.min(rem.kcal, 650) * 0.95) / fd.kcal) * 100 / 5) * 5; if (g < (fd.portion || 100) * 0.5 || g < 15) continue; kc = (fd.kcal * g) / 100; }
      const v = (k) => (fd[k] * g) / 100;
      let sc = 0;
      for (const [k, wt] of [['p', pre ? 0.8 : 1.6], ['c', pre ? 1.8 : 1], ['fib', 0.5]]) sc += (wt * Math.min(v(k), Math.max(rem[k], 0))) / Math.max(tg[k], 1);
      for (const k of ['p', 'c', 'f']) sc -= (0.8 * Math.max(0, v(k) - Math.max(rem[k], 0))) / Math.max(tg[k], 1);
      if (tg.burn.min < 60) sc -= (0.3 * Math.max(0, v('sug') - 25)) / 30; // only nudges away from sweets on easy days
      if (pre) sc -= v('fib') / 30 + v('f') / 60; // before training: easy to digest
      sc += (0.25 * kc) / Math.max(rem.kcal, 1);
      const best = [['p', 'bílkovin'], ['c', 'sacharidů'], ['fib', 'vlákniny']].map(([k, l]) => [v(k) / Math.max(tg[k], 1), k, l]).sort((a, b) => b[0] - a[0])[0];
      out.push({ fd, g, kc, sc, why: `doplní ${nf(v(best[1]))} g ${best[2]}` });
    }
    out.sort((a, b) => b.sc - a.sc);
    const list = [], groups = new Set();
    for (const x of out) { if (groups.has(x.fd.group) && list.length < 4) continue; list.push(x); groups.add(x.fd.group); if (list.length >= 5) break; }
    return { done: false, list, pre, rem };
  }
  function nEntry(fd, g, meal) {
    const k = g / 100;
    return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: fd.name, grams: g, meal, kcal: fd.kcal * k, p: fd.p * k, c: fd.c * k, f: fd.f * k, fib: (fd.fib || 0) * k, sug: (fd.sug || 0) * k, salt: (fd.salt || 0) * k, at: new Date().toISOString() };
  }
  function renderFood(body) {
    const N = nLoad();
    if (!N.prof) return nSetup(body, N);
    if (!nDay) nDay = todayStr();
    const sub = [['den', 'Den'], ['grafy', 'Grafy'], ['telo', 'Tělo'], ['nastaveni', 'Nastavení']];
    body.innerHTML = `${tabHead(['aid', 'food'], 'Jídlo', 'Cíl energie a živin podle tréninku v plánu. Zapisuj, co sníš, návrhy doplní, co chybí.')}<div class="subtabs">${sub.map(([k, l]) => `<button class="chip" aria-pressed="${nTab === k}" data-ntab="${k}">${l}</button>`).join('')}</div><div id="nbody"></div>
      <p class="small muted" style="margin-top:16px">Hodnoty jsou přibližné (tabulkové průměry), nejde o lékařské ani výživové doporučení. Při zdravotních potížích nebo poruchách příjmu potravy se poraď s odborníkem.</p>`;
    $$('[data-ntab]', body).forEach((b) => b.addEventListener('click', () => { nTab = b.dataset.ntab; renderFood(body); }));
    const nb = $('#nbody', body);
    if (nTab === 'den') nDayView(nb, N, body);
    else if (nTab === 'grafy') nCharts(nb, N, body);
    else if (nTab === 'telo') nBodyView(nb, N, body);
    else nSetup(nb, N, body);
  }
  function nSetup(el, N, outer) {
    const pr = N.prof || { sex: (S && S.profile && S.profile.sex) || 'm', age: { '18-39': 30, '40-49': 45, '50-59': 55, '60+': 63 }[S && S.profile && S.profile.age] || 30, height: 178, weight: (S && S.profile && S.profile.weightKg) || 75, activity: 'light', goal: 'keep', level: 2, fatPct: null };
    const b = N.prof ? nBody(N) : { kg: pr.weight, fat: pr.fatPct };
    const rates = nRates({ kg: b.kg, fat: b.fat }, pr);
    el.innerHTML = `${outer ? '' : tabHead(['aid', 'food'], 'Jídlo', 'Cíl energie a živin podle tréninku v plánu.')}<div class="card" style="max-width:760px"><h2>${N.prof ? 'Nastavení' : 'Nejdřív pár údajů'}</h2><p class="muted small">Z těchto údajů a z tréninků v plánu spočítáme denní cíl energie a živin. Vše zůstává jen v tomto prohlížeči.</p>
      <div class="field-row">
        <div class="field"><label for="n-sex">Pohlaví</label><select id="n-sex"><option value="m" ${pr.sex === 'm' ? 'selected' : ''}>muž</option><option value="f" ${pr.sex === 'f' ? 'selected' : ''}>žena</option></select></div>
        <div class="field"><label for="n-age">Věk</label><input id="n-age" type="number" min="18" max="90" value="${esc(pr.age)}"></div>
        <div class="field"><label for="n-h">Výška (cm)</label><input id="n-h" type="number" min="130" max="215" value="${esc(pr.height)}"></div>
        <div class="field"><label for="n-w">Hmotnost (kg)</label><input id="n-w" type="number" min="35" max="200" step="0.1" value="${esc(N.prof ? nf(b.kg, 1).replace(',', '.') : pr.weight)}"></div>
        <div class="field"><label for="n-fat">Tělesný tuk % <span class="hint">(volitelné, např. z InBody)</span></label><input id="n-fat" type="number" min="3" max="60" step="0.1" value="${esc(pr.fatPct ?? '')}"></div>
      </div>
      <div class="field"><label for="n-act">Mimo trénink</label><select id="n-act">${Object.entries(ACT).map(([k, v]) => `<option value="${k}" ${pr.activity === k ? 'selected' : ''}>${v[1]}</option>`).join('')}</select></div>
      <div class="field"><span class="lbl">Cíl</span><div class="options">${[['lose', 'Zhubnout'], ['keep', 'Udržet'], ['gain', 'Přibrat']].map(([k, l]) => `<label class="opt"><input type="radio" name="n-goal" value="${k}" ${pr.goal === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
      <div class="field" id="n-lv"><span class="lbl">Tempo</span><div class="options">${rates.map((r, i) => `<label class="opt"><input type="radio" name="n-level" value="${i + 1}" ${+pr.level === i + 1 ? 'checked' : ''}><span>${['Pozvolna', 'Středně', 'Svižně', 'Rychle'][i]}<small>~${nf(r, 2)} kg týdně</small></span></label>`).join('')}</div><p class="small muted">Tempo je odvozené od tvé postavy a přepočítává se, jak se mění hmotnost. V den dlouhého tréninku je deficit poloviční, těsně před závodem žádný.</p></div>
      <button class="btn btn-primary" id="n-save">Uložit</button> <span class="error" id="n-err"></span></div>`;
    const lv = () => ($('#n-lv').hidden = el.querySelector('input[name=n-goal]:checked').value === 'keep');
    lv();
    $$('input[name=n-goal]', el).forEach((r) => r.addEventListener('change', lv));
    $('#n-save').addEventListener('click', () => {
      const v = (id) => +$(id).value;
      const np = { sex: $('#n-sex').value, age: v('#n-age'), height: v('#n-h'), weight: v('#n-w'), fatPct: $('#n-fat').value ? v('#n-fat') : null, activity: $('#n-act').value, goal: el.querySelector('input[name=n-goal]:checked').value, level: +(el.querySelector('input[name=n-level]:checked') || { value: 2 }).value };
      if (!(np.age >= 18 && np.age <= 90 && np.height >= 130 && np.height <= 215 && np.weight >= 35 && np.weight <= 200)) return ($('#n-err').textContent = 'Zkontroluj věk, výšku a hmotnost.');
      if (np.fatPct != null && !(np.fatPct >= 3 && np.fatPct <= 60)) return ($('#n-err').textContent = 'Tělesný tuk mezi 3 a 60 %.');
      const first = !N.prof;
      if (!N.prof || Math.abs(nBody(N).kg - np.weight) > 0.05) N.weights.push({ date: todayStr(), kg: np.weight });
      N.prof = np; nSave(N); nTab = 'den';
      renderFood(outer || el); if (!first) toast('Uloženo');
    });
  }
  function nBar(n, eaten, target, tg) {
    if (n.info) {
      const long = tg && tg.burn && tg.burn.min >= 90;
      const hint = n.k === 'salt' ? (long ? 'Při dlouhém tréninku a pocení sůl doplňuj (iontový nápoj, slané jídlo).' : 'Bez limitu – při pocení ji tělo potřebuje víc.')
        : long ? 'Cukry kolem tréninku (gely, nápoje, ovoce) jsou dnes v pořádku.' : 'Bez limitu – kolem tréninku jsou rychlé cukry užitečné.';
      return `<div class="nrow"><div class="nrow-h"><span><b>${n.l}</b> ${nf(eaten, n.d)} ${n.u}</span><span class="small muted">${hint}</span></div></div>`;
    }
    const pct = target > 0 ? (eaten / target) * 100 : 0;
    const over = n.cap ? eaten > target : pct > 110, low = !n.cap && pct < 90;
    const stTxt = n.cap ? (over ? 'nad limitem' : 'v limitu') : over ? 'nad cílem' : low ? `zbývá ${nf(target - eaten, n.d)} ${n.u}` : 'splněno';
    return `<div class="nrow"><div class="nrow-h"><span><b>${n.l}</b> ${nf(eaten, n.d)} / ${nf(target, n.d)} ${n.u}${n.cap ? ' max' : ''}</span><span class="small ${over ? '' : 'muted'}" style="${over ? 'color:var(--danger);font-weight:600' : ''}">${stTxt}</span></div><div class="track"><div class="fill ${over ? 'over' : low ? 'low' : ''}" style="width:${Math.min(100, pct)}%"></div></div></div>`;
  }
  function nDayView(el, N, outer) {
    const d = nDay, tg = nTarget(N, d), log = N.log[d] || [], eaten = nSum(log);
    const sug = nSuggest(N, d);
    const foods = nFoods(N);
    const q = norm(nQuery.trim());
    const hits = q ? foods.filter((x) => norm(x.name).includes(q) || norm(x.group).includes(q)).slice(0, 30) : [];
    const train = tg.burn.items;
    el.innerHTML = `<div class="card">
      <div class="row between" style="align-items:center"><button class="ibtn" id="nprev" aria-label="Předchozí den">${ico('prev')}</button><b class="cap" style="color:var(--ink);font-size:13px">${d === todayStr() ? 'Dnes · ' : ''}${DOWL[dowOf(d)]} ${dShort(d)}</b><button class="ibtn" id="nnext" aria-label="Další den">${ico('next')}</button></div>
      <div class="nut-big" style="margin-top:12px"><div><span class="cap">Cíl</span><b>${nf(tg.kcal)}</b><span class="small muted">kcal</span></div><div><span class="cap">Snědeno</span><b>${nf(eaten.kcal)}</b><span class="small muted">kcal</span></div><div><span class="cap">${tg.kcal - eaten.kcal >= 0 ? 'Zbývá' : 'Navíc'}</span><b>${nf(Math.abs(tg.kcal - eaten.kcal))}</b><span class="small muted">kcal</span></div></div>
      <p class="small muted" style="margin:10px 0 0">Běžný den ${nf(tg.everyday)} kcal + trénink ${nf(tg.burn.kcal)} kcal${train.length ? ' (' + train.map((x) => esc(x.title) + ' ' + x.kcal).join(', ') + ')' : ''}${tg.delta ? ` ${tg.delta < 0 ? '−' : '+'} ${nf(Math.abs(tg.delta))} kcal podle cíle` : ''}${tg.shift ? ` ${tg.shift < 0 ? '−' : '+'} ${nf(Math.abs(tg.shift))} kcal vyrovnání za včerejšek` : ''}.${tg.why ? ' ' + esc(tg.why) : ''}</p>
      ${NUTS.map((n) => nBar(n, eaten[n.k], tg[n.k], tg)).join('')}<p class="small muted" style="margin:8px 0 0" id="n-split">Poměr energie dnes: sacharidy ${Math.round(((tg.c * 4) / tg.kcal) * 100)} %, tuky ${Math.round(((tg.f * 9) / tg.kcal) * 100)} %, bílkoviny ${Math.round(((tg.p * 4) / tg.kcal) * 100)} %. Čím víc tréninku, tím víc sacharidů a méně tuků.</p>
      <p class="small muted" style="margin-top:10px">Sacharidy dnes aspoň ${nf(tg.gkg)} g na kg (${nf(tg.b.kg * tg.gkg)} g) – podle délky tréninku.</p>
    </div>
    ${train.length && d >= todayStr() ? `<div class="callout callout-info" style="margin-top:16px"><p><strong>Kolem tréninku</strong></p><p class="small">2–3 h před: hlavně sacharidy a málo vlákniny (pečivo s medem, rýže, banán). ${train.some((x) => x.min >= 75) ? 'Během dlouhého tréninku 30–90 g sacharidů za hodinu podle délky. ' : ''}Do hodiny po tréninku sacharidy + 20–30 g bílkovin (např. tvaroh s ovocem, kakao s rohlíkem).</p></div>` : ''}
    <div class="grid-2" style="margin-top:16px">
      <div class="card"><h2 style="font-size:1.2rem">Co jsi snědl(a)</h2>
        ${MEALS.map((m, i) => { const xs = log.filter((e) => e.meal === i); return xs.length ? `<p class="small muted" style="margin:10px 0 0"><b>${m}</b> · ${nf(nSum(xs).kcal)} kcal</p>${xs.map((e) => `<div class="food-row"><span class="grow">${esc(e.name)} <span class="muted small">${nf(e.grams)} g</span></span><span class="small num">${nf(e.kcal)} kcal</span><button class="ibtn" data-delf="${esc(e.id)}" aria-label="Smazat">${ico('close', 's')}</button></div>`).join('')}` : ''; }).join('') || '<p class="muted">Zatím nic.</p>'}
        <h3 style="margin-top:16px">Přidat jídlo</h3>
        <div class="field-row"><div class="field"><label for="nmeal">Kdy</label><select id="nmeal">${MEALS.map((m, i) => `<option value="${i}" ${i === nMeal ? 'selected' : ''}>${m}</option>`).join('')}</select></div><div class="field"><label for="nq">Hledat</label><input id="nq" type="search" placeholder="např. ovesné vločky" value="${esc(nQuery)}" autocomplete="off"></div></div>
        ${q ? `<div class="pick">${hits.length ? hits.map((x, i) => `<button type="button" data-pick="${i}"><span>${esc(x.name)} <span class="muted small">${esc(x.portionLabel || '')} ${x.portion ? x.portion + ' g' : ''}</span></span><span class="small muted num">${nf(x.kcal)} kcal/100 g</span></button>`).join('') : '<p class="muted" style="padding:10px">Nic nenalezeno – přidej vlastní potravinu níž.</p>'}</div>` : ''}
        <details style="margin-top:12px"><summary>Vlastní potravina z etikety</summary>
          <div class="field-row" style="margin-top:8px"><div class="field"><label for="cn">Název</label><input id="cn" type="text" maxlength="60"></div><div class="field"><label for="cp">Porce (g)</label><input id="cp" type="number" min="1" max="2000" value="100"></div></div>
          <div class="field-row">${[['ckcal', 'kcal'], ['cprot', 'bílkoviny'], ['ccarb', 'sacharidy'], ['cfat', 'tuky'], ['cfib', 'vláknina'], ['csug', 'cukry'], ['csalt', 'sůl']].map(([id, l]) => `<div class="field"><label for="${id}">${l} <span class="hint">/100 g</span></label><input id="${id}" type="number" min="0" max="900" step="0.1"></div>`).join('')}</div>
          <button class="btn btn-ghost btn-sm" id="csave">Uložit potravinu</button> <span class="error" id="cerr"></span></details>
      </div>
      <div class="card"><h2 style="font-size:1.2rem">Co dál sníst</h2>
        ${sug.done ? '<p class="muted">Na dnešek máš energie dost.</p>' : `<p class="small muted">${sug.pre ? 'Před tréninkem: lehce stravitelné, hlavně sacharidy.' : 'Návrhy, které nejlépe doplní, co ti dnes chybí.'}</p>${sug.list.map((x, i) => `<div class="food-row"><span class="grow">${esc(x.fd.name)} <span class="muted small">${nf(x.g)} g · ${esc(x.why)}</span></span><span class="small num">${nf(x.kc)} kcal</span><button class="btn btn-ghost btn-sm" data-sug="${i}">Přidat</button></div>`).join('')}`}
      </div>
    </div>`;
    $('#nprev').addEventListener('click', () => { nDay = addD(nDay, -1); renderFood(outer); });
    $('#nnext').addEventListener('click', () => { nDay = addD(nDay, 1); renderFood(outer); });
    $('#nmeal').addEventListener('change', (e) => (nMeal = +e.target.value));
    const qi = $('#nq');
    qi.addEventListener('input', () => { nQuery = qi.value; const pos = qi.selectionStart; renderFood(outer); const n = $('#nq'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } });
    const addEntry = (fd, g) => { N.log[d] = [...(N.log[d] || []), nEntry(fd, g, nMeal)]; nSave(N); nQuery = ''; renderFood(outer); toast('Přidáno'); };
    $$('[data-pick]', el).forEach((b) => b.addEventListener('click', () => {
      const fd = hits[+b.dataset.pick];
      const root = dialog(`<div class="dlg-head"><h2>${esc(fd.name)}</h2><button class="ibtn" data-close aria-label="Zavřít">${ico('close')}</button></div><p class="muted small">${nf(fd.kcal)} kcal · B ${nf(fd.p, 1)} · S ${nf(fd.c, 1)} · T ${nf(fd.f, 1)} g na 100 g</p><div class="field"><label for="pg">Množství (g)</label><input id="pg" type="number" min="1" max="3000" value="${fd.portion || 100}"></div><p class="small muted" id="pk"></p><button class="btn btn-primary" id="padd">Přidat</button>`);
      const upd = () => ($('#pk', root).textContent = nf((fd.kcal * (+$('#pg', root).value || 0)) / 100) + ' kcal');
      upd(); $('#pg', root).addEventListener('input', upd);
      $('#padd', root).addEventListener('click', () => { const g = +$('#pg', root).value; if (!(g > 0 && g <= 3000)) return; closeDlg(); addEntry(fd, g); });
    }));
    $$('[data-sug]', el).forEach((b) => b.addEventListener('click', () => { const x = sug.list[+b.dataset.sug]; addEntry(x.fd, x.g); }));
    $$('[data-delf]', el).forEach((b) => b.addEventListener('click', () => { N.log[d] = (N.log[d] || []).filter((e) => e.id !== b.dataset.delf); if (!N.log[d].length) delete N.log[d]; nSave(N); renderFood(outer); }));
    $('#csave').addEventListener('click', () => {
      const v = (id) => +$(id).value || 0;
      const name = $('#cn').value.trim();
      if (!name || !(v('#ckcal') > 0)) return ($('#cerr').textContent = 'Vyplň aspoň název a kcal.');
      N.custom.push({ id: 'c' + Date.now().toString(36), name, group: 'Vlastní', kcal: v('#ckcal'), p: v('#cprot'), c: v('#ccarb'), f: v('#cfat'), fib: v('#cfib'), sug: v('#csug'), salt: v('#csalt'), portion: v('#cp') || 100, portionLabel: 'porce', tags: 'meal,snack' });
      nSave(N); nQuery = name; renderFood(outer); toast('Potravina uložena');
    });
  }
  function nCharts(el, N, outer) {
    const days = Array.from({ length: 14 }, (_, i) => addD(todayStr(), i - 13));
    const n = NUTS.find((x) => x.k === nChart);
    const rows = days.map((d) => ({ d, e: N.log[d] && N.log[d].length ? nSum(N.log[d])[n.k] : null, t: n.info ? 0 : nTarget(N, d)[n.k] || 0 }));
    const mx = Math.max(...rows.map((r) => Math.max(r.e || 0, r.t)), 1) * 1.1;
    const logged = rows.filter((r) => r.e != null);
    const avg = logged.length ? logged.reduce((a, r) => a + r.e, 0) / logged.length : null;
    el.innerHTML = `<div class="card"><div class="row" style="margin-bottom:12px">${NUTS.map((x) => `<button class="chip" aria-pressed="${x.k === nChart}" data-nch="${x.k}">${x.l}</button>`).join('')}</div>
      <h2 style="font-size:1.2rem">${avg != null ? `${n.l}: průměr ${nf(avg, n.d)} ${n.u} za zapsané dny` : `${n.l}: zatím žádné zapsané dny`}</h2>
      <div class="hbars" role="img" aria-label="${n.l} za posledních 14 dní">${rows.map((r) => `<div class="b ${r.e == null ? 'empty' : (!n.info && r.e > r.t * 1.1) ? 'over' : ''}" style="height:${((r.e ?? 0) / mx) * 100}%" title="${dShort(r.d)}: ${r.e == null ? 'nezapsáno' : nf(r.e, n.d) + ' ' + n.u} ${n.info ? '' : ` / cíl ${nf(r.t, n.d)}`}">${n.info ? '' : `<span class="tg" style="bottom:${(r.t / mx) * 100 - ((r.e ?? 0) / mx) * 100}%"></span>`}</div>`).join('')}</div>
      <div class="hlabels">${rows.map((r) => `<span>${dShort(r.d).replace(/\s/g, '')}</span>`).join('')}</div>
      <p class="small muted" style="margin-top:8px">${n.info ? 'Sloupec = snědeno. Cukry a sůl nemají limit, triatlonista je kolem tréninku potřebuje.' : 'Sloupec = snědeno, čárkovaně = cíl dne (mění se s tréninkem).'} Šedé dny nejsou zapsané.</p></div>`;
    $$('[data-nch]', el).forEach((b) => b.addEventListener('click', () => { nChart = b.dataset.nch; renderFood(outer); }));
  }
  function nBodyView(el, N, outer) {
    const ws = [...N.weights].sort((a, b) => (a.date < b.date ? -1 : 1));
    const last = ws.slice(-20), mn = Math.min(...last.map((w) => w.kg)) - 1, mxk = Math.max(...last.map((w) => w.kg)) + 1;
    const b = nBody(N);
    el.innerHTML = `<div class="grid-2"><div class="card"><h2 style="font-size:1.2rem">Hmotnost</h2>
      <div class="kpis"><div class="kpi"><b>${nf(b.kg, 1)} kg</b><span>poslední záznam</span></div>${b.fat != null ? `<div class="kpi"><b>${nf(b.fat, 1)} %</b><span>tělesný tuk</span></div>` : ''}<div class="kpi"><b>${nf(b.bmr)} kcal</b><span>bazální metabolismus (odhad)</span></div></div>
      ${last.length > 1 ? `<div class="hbars" style="margin-top:14px" role="img" aria-label="Vývoj hmotnosti">${last.map((w) => `<div class="b" style="height:${((w.kg - mn) / (mxk - mn)) * 100}%" title="${dShort(w.date)}: ${nf(w.kg, 1)} kg"></div>`).join('')}</div><div class="hlabels">${last.map((w) => `<span>${dShort(w.date).replace(/\s/g, '')}</span>`).join('')}</div>` : ''}
      <div class="field-row" style="margin-top:14px"><div class="field"><label for="bw">Dnešní hmotnost (kg)</label><input id="bw" type="number" min="35" max="200" step="0.1"></div></div><button class="btn btn-primary btn-sm" id="bwsave">Zapsat</button></div>
      <div class="card"><h2 style="font-size:1.2rem">Měření složení těla</h2><p class="muted small">Např. z InBody. S tělesným tukem počítáme bazální metabolismus i bílkoviny přesněji (z tukuprosté hmoty).</p>
      <div class="field-row"><div class="field"><label for="ibkg">Hmotnost</label><input id="ibkg" type="number" min="35" max="200" step="0.1"></div><div class="field"><label for="ibfat">Tuk %</label><input id="ibfat" type="number" min="3" max="60" step="0.1"></div></div><button class="btn btn-ghost btn-sm" id="ibsave">Uložit měření</button>
      ${N.inbody.length ? `<p class="small muted" style="margin-top:10px">Poslední: ${N.inbody.slice(-3).map((x) => `${dShort(x.date)} ${nf(x.kg, 1)} kg / ${nf(x.fatPct, 1)} %`).join(' · ')}</p>` : ''}</div></div>`;
    $('#bwsave').addEventListener('click', () => { const v = +$('#bw').value; if (!(v >= 35 && v <= 200)) return toast('Zadej hmotnost v kg'); N.weights = N.weights.filter((w) => w.date !== todayStr()); N.weights.push({ date: todayStr(), kg: v }); nSave(N); renderFood(outer); toast('Zapsáno'); });
    $('#ibsave').addEventListener('click', () => { const k = +$('#ibkg').value, f = +$('#ibfat').value; if (!(k >= 35 && k <= 200 && f >= 3 && f <= 60)) return toast('Zkontroluj hodnoty'); N.inbody.push({ date: todayStr(), kg: k, fatPct: f }); nSave(N); renderFood(outer); toast('Uloženo'); });
  }

  // ---------- moving the data to another device (no account, no server) ----------
  // Everything the app keeps (plan, food diary, bike fit) goes into one payload. It travels as a file, as a
  // text code (deflate + base64url) or as a QR code of that code. A link carries the code after "#prenos=",
  // a part of the address that browsers never send to a server. Loading always asks before it replaces anything.
  const FKEY = 'tp:fit:v1', SKEY = 'tp:sync:v1';
  const doneCount = (P) => Object.values((P && P.status) || {}).filter((x) => x && x.s === 'done').length;
  const inTop = () => { try { return window.top === window.self; } catch (e) { return false; } };
  async function copyText(txt, msg) {
    try { await navigator.clipboard.writeText(txt); toast(msg); } catch (e) { dialog(`<div class="dlg-head"><h2>Zkopíruj ručně</h2><button class="ibtn" data-close aria-label="Zavřít">${ico('close')}</button></div><textarea rows="10" readonly>${esc(txt)}</textarea>`); }
  }
  function xferPayload(skip = {}) {
    const o = { app: 'triatlonovy-plan', v: 2, at: new Date().toISOString() };
    const N = store.get(NKEY), D = store.get(FKEY);
    if (S && !skip.plan) o.plan = S;
    if (N && typeof N === 'object' && !skip.food) o.food = N;
    if (D && typeof D === 'object' && Object.keys(D).length && !skip.fit) o.fit = D;
    return o;
  }
  const b64e = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const b64d = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
  const viaStream = (data, T) => new Response(new Blob([data]).stream().pipeThrough(T)).arrayBuffer();
  async function xferCode(o) {
    const json = JSON.stringify(o);
    if (window.CompressionStream) { try { return 'TP2.' + b64e(new Uint8Array(await viaStream(json, new CompressionStream('deflate-raw')))); } catch (e) { /* plain code below */ } }
    return 'TP2J.' + b64e(new TextEncoder().encode(json));
  }
  // a link only where this page has an address that another device can open too
  const xferLink = (code) => (/^https?:$/.test(location.protocol) && inTop() ? location.origin + location.pathname + location.search + '#prenos=' + code : null);
  // a code, a link with a code, or the JSON of a file (also the older backups: { app, v: 1, plan, food })
  async function xferRead(txt) {
    let t = String(txt || '').trim();
    const m = t.match(/#prenos=([A-Za-z0-9._-]+)/);
    if (m) t = m[1];
    const c = t.replace(/\s+/g, '').match(/^TP2(J?)\.([A-Za-z0-9_-]+)/);
    let o;
    if (c) {
      if (!c[1] && !window.DecompressionStream) throw new Error('old');
      const bytes = b64d(c[2]);
      o = JSON.parse(new TextDecoder().decode(c[1] ? bytes : await viaStream(bytes, new DecompressionStream('deflate-raw'))));
    } else o = JSON.parse(t);
    if (!o || o.app !== 'triatlonovy-plan') throw new Error('bad');
    const r = {};
    if (o.plan) { if (!o.plan.profile) throw new Error('bad'); G.build(o.plan.profile, o.plan.events || []); r.plan = o.plan; }
    if (o.food && typeof o.food === 'object') r.food = o.food;
    if (o.fit && typeof o.fit === 'object' && Object.keys(o.fit).length) r.fit = o.fit;
    if (!Object.keys(r).length) throw new Error('bad');
    return r;
  }
  function markSynced() { store.set(SKEY, { at: new Date().toISOString(), done: doneCount(S) }); $$('.sync-note').forEach((x) => x.remove()); }
  // a reminder in the week once some work is done and nothing has been copied out for a while
  function syncDue() {
    if (!S) return false;
    const k = store.get(SKEY) || {}, t = todayStr(), done = doneCount(S);
    if (k.later && k.later > t) return false;
    if (!k.at) return done >= 3;
    return done - (k.done || 0) >= 8 || (done > (k.done || 0) && diffD(todayOf(k.at), t) >= 30);
  }
  const syncNote = () => (syncDue() ? `<div class="sync-note" role="note">${ico('xfer', 'xs')}<span>Data máš jen v&nbsp;tomhle prohlížeči.</span><button type="button" class="linkbtn" data-xf="send">Zálohovat</button><button type="button" class="ibtn" data-sync-later aria-label="Teď ne">${ico('close', 'xs')}</button></div>` : '');

  async function openSend() {
    const full = xferPayload();
    if (!full.plan && !full.food && !full.fit) return openLoad();
    const code = await xferCode(full), link = xferLink(code);
    // the QR holds everything when it fits; if not, it leaves out the food diary, then the bike fit too
    let qr = null, left = [];
    for (const skip of [{}, { food: true }, { food: true, fit: true }]) {
      const o = skip.food ? xferPayload(skip) : full;
      const miss = [full.food && !o.food ? 'jídlo' : '', full.fit && !o.fit ? 'fitting' : ''].filter(Boolean);
      if (o !== full && (!miss.length || (!o.plan && !o.fit))) continue;
      const c = o === full ? code : await xferCode(o);
      qr = QR.encode(xferLink(c) || c);
      if (qr) { left = miss; break; }
    }
    const here = '<b>Načíst z&nbsp;jiného zařízení</b>';
    const what = ['plán a tréninky', full.food && 'jídlo', full.fit && 'fitting'].filter(Boolean);
    if (!full.plan) what.shift();
    const root = dialog(`<div class="dlg-head"><h2>Přenos na jiné zařízení</h2><button class="ibtn" data-close aria-label="Zavřít">${ico('close')}</button></div>
      <p class="muted small">${esc(what.join(', ').replace(/^./, (x) => x.toUpperCase()))}. Bez účtu, nic nejde přes server.</p>
      ${qr ? `<figure class="xf-qr"><div class="qr">${QR.svg(qr)}</div><figcaption class="small">${link ? 'Naskenuj druhým telefonem a otevři odkaz.' : `Naskenuj druhým telefonem, nebo si pošli kód či soubor. Tam pak dej ${here}.`}${left.length ? `<br><span class="muted">QR je bez: ${left.join(', ')}. To přenes kódem nebo souborem.</span>` : ''}</figcaption></figure>` : `<p class="small">Na QR kód je toho moc. Pošli si kód nebo soubor a na druhém zařízení dej ${here}.</p>`}
      <div class="row xf-acts"><button class="btn btn-primary" id="xf-copy">${ico('copy', 'xs')}${link ? 'Kopírovat odkaz' : 'Kopírovat kód'}</button>${navigator.share ? `<button class="btn btn-ghost" id="xf-share">${ico('share', 'xs')}Sdílet</button>` : ''}<button class="btn btn-ghost" id="xf-file" hidden>${ico('down', 'xs')}Uložit soubor</button></div>
      <button type="button" class="linkbtn small" data-xf="load">Načíst sem z jiného zařízení</button>`, 'xfer');
    root.dataset.code = link || code; // for the tests
    $('#xf-copy', root).addEventListener('click', () => { copyText(link || code, link ? 'Odkaz zkopírován' : 'Kód zkopírován'); markSynced(); });
    if ($('#xf-share', root)) $('#xf-share', root).addEventListener('click', () => navigator.share(link ? { title: 'Triatlonový plán', url: link } : { title: 'Triatlonový plán', text: code }).then(markSynced, () => {}));
    const file = 'triatlonovy-plan-' + todayStr() + '.json', json = JSON.stringify(full);
    downloads().then((dl) => {
      const b = $('#xf-file', root);
      if (!b || (!dl && !inTop())) return;
      b.hidden = false;
      b.addEventListener('click', async () => {
        try {
          if (dl) await dl.save({ filename: file, data: json });
          else {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = file;
            document.body.appendChild(a); a.click();
            setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
          }
          markSynced(); toast('Soubor uložen');
        } catch (e) { toast('Uložení se nepovedlo'); }
      });
    });
  }

  function openLoad() {
    const root = dialog(`<div class="dlg-head"><h2>Načíst z jiného zařízení</h2><button class="ibtn" data-close aria-label="Zavřít">${ico('close')}</button></div>
      <label class="lbl" for="xf-in">Kód nebo odkaz</label>
      <textarea id="xf-in" rows="4" placeholder="TP2.…" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
      <div class="row xf-acts"><button class="btn btn-primary" id="xf-read">Načíst</button><label class="btn btn-ghost" for="xf-pick">${ico('in', 'xs')}Vybrat soubor</label><input type="file" id="xf-pick" accept=".json,application/json,text/plain" hidden></div>
      <p class="error" id="xf-err" role="alert"></p>`, 'xfer');
    const fail = (e) => { $('#xf-err', root).textContent = e && e.message === 'old' ? 'Tenhle prohlížeč kód nerozbalí. Použij soubor, nebo prohlížeč aktualizuj.' : 'Tohle nevypadá jako kód ani záloha z téhle aplikace.'; };
    const go = (txt) => xferRead(txt).then(confirmLoad, fail);
    $('#xf-read', root).addEventListener('click', () => go($('#xf-in', root).value));
    $('#xf-pick', root).addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) f.text().then(go, fail); });
  }

  function confirmLoad(r) {
    const has = { plan: !!S, food: !!store.get(NKEY), fit: Object.keys(store.get(FKEY) || {}).length > 0 };
    const rows = [];
    if (r.plan) {
      const p = r.plan.profile, D = G.DIST[p.dist];
      rows.push(['plan', 'Plán', (p.mode === 'open' ? 'Otevřený blok' : (D ? D.label : 'Závod') + (p.raceDate ? ' ' + dShort(p.raceDate) : '')) + ' · hotovo ' + doneCount(r.plan)]);
    }
    if (r.food) { const n = Object.values(r.food.log || {}).filter((l) => l && l.length).length; rows.push(['food', 'Jídlo', n ? `${n} ${n === 1 ? 'den' : n < 5 ? 'dny' : 'dní'} záznamů` : 'nastavení']); }
    if (r.fit) { const n = (r.fit.sessions || []).length; rows.push(['fit', 'Fitting', n ? n + ' měření' : 'nastavení kola']); }
    const root = dialog(`<h2>Načíst tato data?</h2>
      <table class="xf-sum">${rows.map(([k, a, b]) => `<tr><th>${a}</th><td>${esc(b)}${has[k] ? '<br><span class="small muted">nahradí, co tu máš teď</span>' : ''}</td></tr>`).join('')}</table>
      <div class="row"><button class="btn btn-primary" id="xf-yes">Načíst</button><button class="btn btn-ghost" data-close>Zrušit</button></div>`, 'confirm');
    $('#xf-yes', root).addEventListener('click', () => {
      if (r.plan) { S = r.plan; curWeek = null; save(); }
      if (r.food) store.set(NKEY, r.food);
      if (r.fit) store.set(FKEY, r.fit);
      markSynced(); closeDlg(); rebuild();
      const h = r.plan ? '#plan' : r.food ? '#jidlo' : '#fit';
      if (location.hash === h) route(); else location.hash = h;
      toast('Data načtena');
    });
  }
  // a link with "#prenos=…": take the code out of the address first, then ask
  function xferFromHash() {
    if (!location.hash.startsWith('#prenos=')) return;
    const code = location.hash.slice(8);
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    xferRead(code).then(confirmLoad, () => toast('Odkaz na přenos je neplatný nebo neúplný'));
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-xf]');
    if (b) { e.preventDefault(); if (b.dataset.xf === 'load') openLoad(); else openSend(); return; }
    if (e.target.closest('[data-sync-later]')) { store.set(SKEY, { ...(store.get(SKEY) || {}), later: addD(todayStr(), 14) }); route(); }
  });

  // ---------- start ----------
  // Opening the app always starts on the usual page (plan or landing), not on the Fitting tab
  // that the viewer may have remembered from the last visit.
  if (location.hash === '#fit') { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; } }
  route();
}

