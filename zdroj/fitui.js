// Bike-fit tab („Fitting“): videos stay in this browser, frames are read locally, only numbers are saved.
// Uses window.FitCore for detection, tracking, angles and advice. No network calls.
(function () {
  const FC = window.FitCore;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const f0 = (x, d = 0) => FC.fmt(x, d);
  const KEY = 'tp:fit:v1';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } };
  const save = (D) => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { /* ignore */ } };
  const today = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const toast = (m) => { $$('.toast').forEach((x) => x.remove()); const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); };

  const PAIN_KEYS = Object.keys(FC.PAIN);
  const POS = { road: [['hoods', 'na páčkách'], ['drops', 'dole v hácích'], ['tops', 'nahoře na řídítkách']], tt: [['aero', 'na nástavcích'], ['base', 'na základně řídítek']] };
  const NOTE_TEXT = {
    no_pedal: 'Nenašel jsem nálepku na pedálu. Musí být na vnější straně kliky přímo na ose pedálu a celou otáčku vidět.',
    no_ankle: 'Nenašel jsem nálepku na kotníku (zevní kotník, kostní hrbol).',
    no_knee: 'Nenašel jsem nálepku na koleni (zevní strana kolena, uprostřed kloubu).',
    no_hip: 'Nenašel jsem nálepku na kyčli (kostní hrbol na boku stehna pod pánví).',
    no_upper: 'Nenašel jsem rameno, loket a zápěstí. Řídítka tedy neposoudím. Zkontroluj, jestli jsou nálepky vidět a jestli jsi celý v záběru.',
    front_few: 'Ze záběru zepředu se nepodařilo najít kolena.',
  };
  const EXTRA_PROBLEMS = { manual_bottom: 'Pro ruční měření potřebuju aspoň 3 snímky se spodní polohou pedálu.', gaps_pedal: 'Nálepka na pedálu se často ztrácí.' };
  const probText = (p) => FC.PROBLEM_TEXT[p] || EXTRA_PROBLEMS[p] || ('Nálepka „' + (FC.LABEL_CS[p.replace(/^(gaps|missing)_/, '')] || p) + '“ se na videu často ztrácí nebo chybí.');

  // ---------- state of the current (unsaved) measurement ----------
  let sub = 'nove';
  let vids = []; // {id, kind:'side'|'front', pos, url, name, res, frames, img0, scale, color, manual, err}
  let vidSeq = 1;

  function render(body) {
    const D = load();
    const tabs = [['nove', 'Nové měření'], ['historie', 'Historie'], ['navod', 'Jak natáčet']];
    body.innerHTML = `<div class="subtabs">${tabs.map(([k, l]) => `<button class="chip" aria-pressed="${sub === k}" data-fsub="${k}">${l}</button>`).join('')}</div><div id="fbody"></div>
      <p class="small muted" style="margin-top:16px">Videa se nikam neposílají ani neukládají, zpracují se jen v tomto prohlížeči. Uloží se jen naměřené úhly. Fitting z videa je orientační pomůcka, ne lékařská rada. Když tě něco bolí, poraď se s fyzioterapeutem nebo profesionálním fitterem.</p>`;
    $$('[data-fsub]', body).forEach((b) => b.addEventListener('click', () => { sub = b.dataset.fsub; render(body); }));
    const fb = $('#fbody', body);
    if (sub === 'navod') guide(fb);
    else if (sub === 'historie') history(fb, D, body);
    else if (!D.prof) profile(fb, D, body);
    else measure(fb, D, body);
  }

  // ---------- guide ----------
  function guide(el) {
    el.innerHTML = `<div class="card" style="max-width:820px"><h2>Jak natočit video pro fitting</h2>
      <div id="fit-anim"></div>
      <h3>1. Nálepky</h3>
      <p>Kup si výrazné kulaté samolepky o průměru 15–20 mm, nejlíp <strong>neonově zelené nebo růžové</strong>. Oranžové a červené splývají s kůží. Nalep je na stranu, která je ke kameře, na kůži nebo na přiléhavé oblečení:</p>
      <div class="fit-guide">${figure()}<ol class="small">
        <li><strong>Kyčel</strong> – kostní hrbol na boku stehna, kousek pod pánví (nahmatáš ho, když hýbeš nohou).</li>
        <li><strong>Koleno</strong> – zevní strana kolena, uprostřed kloubu.</li>
        <li><strong>Kotník</strong> – zevní kotník, kostní hrbol.</li>
        <li><strong>Pedál</strong> – vnější strana kliky přesně na ose pedálu.</li>
        <li><strong>Rameno</strong> – kostní hrbol na vrcholu ramene.</li>
        <li><strong>Loket</strong> – zevní hrbol lokte.</li>
        <li><strong>Zápěstí</strong> – kostní hrbol na straně malíčku.</li>
        <li><strong>Osy kol</strong> – na střed přední a zadní osy (podle nich poznám, jestli kolo stojí rovně).</li>
      </ol></div>
      <p class="small muted">Jinde v záběru by neměla být žádná věc stejné barvy. Pro pohled zepředu dej nálepky doprostřed obou čéšek a doprostřed přední strany obou kotníků.</p>
      <h3>2. Kamera</h3>
      <ul class="small">
        <li>Přesně z boku, kolmo na kolo, 2,5–3 m daleko. Když to jde, trochu přibliž (2×), zkreslení bude menší.</li>
        <li>Na šířku, objektiv vodorovně ve výšce zhruba mezi osou pedálů a sedlem. Celé kolo a celý ty v záběru s malým okrajem.</li>
        <li>60 snímků za sekundu, když to telefon umí. Hodně světla, žádné okno za tebou.</li>
        <li>Kolo na trenažéru vodorovně (přední kolo podlož, pokud je zadní zvednuté).</li>
      </ul>
      <h3>3. Jízda</h3>
      <ul class="small">
        <li>10 minut se rozjeď, pak natoč 30 sekund klidného šlapání v obvyklém tempu (kadence 80–95).</li>
        <li>Ruce tam, kde je máš nejčastěji (na páčkách, na časovce na nástavcích). Nedívej se do kamery, nevstávej.</li>
        <li>Video můžeš natočit i z dalších poloh (třeba dole v hácích) a zepředu, přidáš je jako další videa.</li>
      </ul>
      <h3>Jak přesné to je</h3>
      <p class="small">Měření z jedné kamery má chybu zhruba 2–3°. Nálepka na kůži se trochu posouvá a tělo není úplně v jedné rovině s kolem. Proto aplikace radí jen malé kroky (sedlo 3–5 mm, představec 10 mm), vždy jednu změnu naráz, a když je video špatné, raději neřekne nic.</p></div>`;
    guideAnim($('#fit-anim', el));
  }
  // ---------- animated how-to (SVG, drawn from the same leg geometry as the analysis tests) ----------
  const ANIM_SCENES = [
    { t: 'Nálepky na tělo a kolo', s: 'Neonově zelené nebo růžové kolečko 15–20 mm, na stranu ke kameře.' },
    { t: 'Kamera přesně z boku', s: 'Kolmo na kolo, 2,5–3 m daleko. Ne šikmo zepředu ani zezadu.' },
    { t: 'Záběr na šířku', s: 'Celé kolo i ty s malým okrajem. Objektiv vodorovně, ve výšce mezi pedály a sedlem. 60 snímků/s.' },
    { t: 'Natáčej 30 sekund', s: '10 minut se rozjeď, pak klidně šlapej v obvyklém tempu (kadence 80–95), ruce tam, kde je máš nejčastěji.' },
    { t: 'Zepředu (volitelné)', s: 'Kamera před kolem ve výšce kolen. Nálepky doprostřed čéšek a na přední stranu kotníků.' },
  ];
  const STICKERS = [['hip', 'kyčel', 'hrbol na boku stehna'], ['knee', 'koleno', 'zevní strana kloubu'], ['ankle', 'kotník', 'zevní kotník'], ['pedal', 'pedál', 'klika na ose pedálu'], ['shoulder', 'rameno', 'vrchol ramene'], ['elbow', 'loket', 'zevní hrbol'], ['wrist', 'zápěstí', 'strana malíčku'], ['axleR', 'zadní osa', ''], ['axleF', 'přední osa', '']];
  // rider fits a box: px per mm k, centre (cx, cy) → crank centre position
  const fitBB = (k, cx, cy) => [cx - 90 * k, cy + 480 * k];
  function labelSpots(p) { // labels in two columns beside the drawing, ordered by height, never overlapping
    const L = ['shoulder', 'hip', 'ankle', 'axleR'], R = ['elbow', 'wrist', 'knee', 'pedal', 'axleF'], out = {};
    for (const [keys, x] of [[L, 128], [R, 500]]) {
      const ys = keys.map((kk) => [kk, p[kk].y]).sort((a, b) => a[1] - b[1]);
      let last = -1e9; ys.forEach(([kk, y]) => { const yy = Math.min(342, Math.max(last + 36, y, 18)); out[kk] = [x, yy]; last = yy; });
    }
    return out;
  }
  function ik2(a, b, L1, L2, sgn) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.min(Math.hypot(dx, dy), L1 + L2 - 0.01), an = Math.atan2(dy, dx);
    const A = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
    return { x: a.x + L1 * Math.cos(an + sgn * A), y: a.y + L1 * Math.sin(an + sgn * A) };
  }
  // rider pose in SVG px; th = crank angle in degrees (0 = top), BB at (bx, by), k = px per mm
  function riderPose(th, bx, by, k) {
    const P = (x, y) => ({ x: bx + x * k, y: by - y * k });
    const r = 172.5, a = th * Math.PI / 180, pd = P(r * Math.sin(a), r * Math.cos(a));
    const fa = (12 + 10 * Math.sin(a - Math.PI / 2)) * Math.PI / 180;
    const an = { x: pd.x + (-55 * Math.cos(fa) - 85 * Math.sin(fa)) * k, y: pd.y - (-55 * Math.sin(fa) + 85 * Math.cos(fa)) * k };
    const hip = P(-190, 722), sh = P(-190 + 560 * Math.cos(0.7), 722 + 560 * Math.sin(0.7)), wr = P(600, 660);
    const kn = ik2(hip, an, 450 * k, 445 * k, -1), e1 = ik2(sh, wr, 300 * k, 290 * k, 1), e2 = ik2(sh, wr, 300 * k, 290 * k, -1), el = e1.y > e2.y ? e1 : e2;
    const toe = { x: pd.x + 95 * k * Math.cos(fa), y: pd.y + 95 * k * Math.sin(fa) * -1 + 10 * k };
    return { hip, knee: kn, ankle: an, pedal: pd, shoulder: sh, elbow: el, wrist: wr, toe, axleR: P(-410, 65), axleF: P(590, 65), bb: P(0, 0), saddle: P(-205, 690), bar: P(615, 650), head: P(-190 + 560 * Math.cos(0.7) + 90, 722 + 560 * Math.sin(0.7) + 120) };
  }
  function bikeSvg(p, k) {
    const L = (a, b, w = 4) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke-width="${w}"/>`, wr = 335 * k;
    return `<g class="fa-bike" fill="none" stroke-linecap="round"><circle cx="${p.axleR.x}" cy="${p.axleR.y}" r="${wr}" stroke-width="3"/><circle cx="${p.axleF.x}" cy="${p.axleF.y}" r="${wr}" stroke-width="3"/>
      ${L(p.axleR, p.bb)}${L(p.bb, p.saddle)}${L(p.axleR, p.saddle, 3)}${L(p.saddle, { x: p.bar.x - 18 * k, y: p.bar.y + 40 * k })}${L(p.bb, { x: p.bar.x - 18 * k, y: p.bar.y + 40 * k })}${L({ x: p.bar.x - 18 * k, y: p.bar.y + 40 * k }, p.axleF)}${L({ x: p.bar.x - 18 * k, y: p.bar.y + 40 * k }, p.bar, 3)}
      <path d="M${p.saddle.x - 26 * k * 4} ${p.saddle.y - 2} h${60 * k * 4}" stroke-width="6"/><circle cx="${p.bb.x}" cy="${p.bb.y}" r="${95 * k}" stroke-width="2"/>
      <path d="M${p.axleR.x - 40} ${p.axleR.y + wr + 2} L${p.axleR.x} ${p.axleR.y} L${p.axleR.x + 40} ${p.axleR.y + wr + 2}" stroke-width="3" class="fa-trainer"/><rect x="${p.axleF.x - 26}" y="${p.axleF.y + wr}" width="52" height="8" rx="3" class="fa-trainer-f" stroke="none"/></g>`;
  }
  function riderSvg(p, k) {
    const L = (a, b, w) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke-width="${w}"/>`;
    return `<g class="fa-rider" stroke-linecap="round" fill="none">${L(p.hip, p.shoulder, 14)}${L(p.shoulder, p.elbow, 8)}${L(p.elbow, p.wrist, 7)}${L(p.hip, p.knee, 12)}${L(p.knee, p.ankle, 9)}${L(p.ankle, p.toe, 6)}<circle cx="${p.head.x}" cy="${p.head.y}" r="${105 * k}" class="fa-head" stroke="none"/></g>
      <line x1="${p.bb.x}" y1="${p.bb.y}" x2="${p.pedal.x}" y2="${p.pedal.y}" stroke-width="5" class="fa-crank" stroke-linecap="round"/>`;
  }
  const dot = (q, on, pulse) => `<g opacity="${on}"><circle cx="${q.x}" cy="${q.y}" r="${pulse ? 7 + 5 * pulse : 6.5}" class="fa-dot"/><circle cx="${q.x}" cy="${q.y}" r="${pulse ? 14 + 10 * pulse : 0}" class="fa-ring" opacity="${pulse ? 1 - pulse : 0}"/></g>`;
  function guideAnim(box) {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let sc = 0, t0 = performance.now(), playing = !reduce, raf = 0;
    const DUR = [9000, 7000, 6500, 7000, 6500];
    box.innerHTML = `<div class="fa"><svg viewBox="0 0 640 360" role="img" aria-label="Animovaný návod, jak natočit video a kam nalepit nálepky"><g id="fa-g"></g></svg>
      <div class="fa-cap"><strong id="fa-t"></strong><span class="small" id="fa-s"></span></div>
      <div class="fa-ctl"><button class="btn btn-ghost btn-sm" id="fa-prev" aria-label="Předchozí krok"><svg class="ic" aria-hidden="true"><use href="#i-prev"/></svg></button><span class="fa-dots">${ANIM_SCENES.map((x, i) => `<button class="fa-d" data-sc="${i}" aria-label="Krok ${i + 1}: ${x.t}"></button>`).join('')}</span><button class="btn btn-ghost btn-sm" id="fa-next" aria-label="Další krok"><svg class="ic" aria-hidden="true"><use href="#i-next"/></svg></button><button class="btn btn-ghost btn-sm" id="fa-play"></button></div></div>`;
    const g = $('#fa-g', box);
    const go = (i) => { sc = (i + ANIM_SCENES.length) % ANIM_SCENES.length; t0 = performance.now(); caption(); if (!playing) frame(performance.now()); };
    const caption = () => { $('#fa-t', box).textContent = `${sc + 1}/${ANIM_SCENES.length} · ${ANIM_SCENES[sc].t}`; $('#fa-s', box).textContent = ANIM_SCENES[sc].s; $$('.fa-d', box).forEach((d, i) => d.setAttribute('aria-current', i === sc)); $('#fa-play', box).textContent = playing ? 'Pauza' : 'Přehrát'; };
    $('#fa-prev', box).addEventListener('click', () => go(sc - 1));
    $('#fa-next', box).addEventListener('click', () => go(sc + 1));
    $$('.fa-d', box).forEach((d) => d.addEventListener('click', () => go(+d.dataset.sc)));
    $('#fa-play', box).addEventListener('click', () => { playing = !playing; t0 = performance.now(); caption(); if (playing) loop(); });
    function sceneStickers(e) {
      const th = playing ? (e / 1000 * 85 / 60 * 360) % 360 : 100, [bx, by] = fitBB(0.19, 320, 182), p = riderPose(th, bx, by, 0.19), spots = labelSpots(riderPose(100, bx, by, 0.19));
      const per = 750, shown = reduce || !playing ? STICKERS.length : Math.floor(e / per) + 1, cur = Math.floor(e / per), ph = (e % per) / per;
      let s = bikeSvg(p, 0.19) + riderSvg(p, 0.19);
      STICKERS.forEach(([key, name, hint], i) => {
        if (i >= shown) return;
        const q = p[key], [lx, ly] = spots[key], right = lx > 320;
        s += `<line x1="${q.x}" y1="${q.y}" x2="${lx + (right ? -6 : 6)}" y2="${ly - 4}" class="fa-lead"/>${dot(q, 1, i === cur && playing && !reduce ? ph : 0)}
          <text x="${lx}" y="${ly}" text-anchor="${right ? 'start' : 'end'}" class="fa-lbl">${i + 1}. ${name}</text>${hint ? `<text x="${lx}" y="${ly + 14}" text-anchor="${right ? 'start' : 'end'}" class="fa-hint">${hint}</text>` : ''}`;
      });
      return s;
    }
    function sceneTop(e) { // seen from above: bike, rider, camera swinging from wrong to right
      const ph = playing ? (e % 7000) / 7000 : 1, ang = ph < 0.35 ? 28 : ph < 0.55 ? 28 * (1 - (ph - 0.35) / 0.2) : 0, ok = ang < 1;
      const cx = 320, cy = 300;
      return `<text x="20" y="28" class="fa-hint">pohled shora</text>
        <rect x="170" y="112" width="300" height="12" rx="6" class="fa-topbike"/><rect x="290" y="104" width="70" height="28" rx="12" class="fa-toprider"/><circle cx="335" cy="118" r="11" class="fa-head"/>
        <rect x="160" y="96" width="320" height="44" rx="8" class="fa-mat"/>
        <line x1="${cx}" y1="140" x2="${cx}" y2="${cy - 18}" class="fa-dim"/><text x="${cx + 10}" y="215" class="fa-lbl">2,5–3 m</text>
        <path d="M${cx} 140 h14 v14 h-14" class="fa-lead" opacity="${ok ? 1 : 0}"/>
        <g transform="rotate(${ang} ${cx} ${cy})"><path d="M${cx} ${cy} L${cx - 150} ${cy - 210} L${cx + 150} ${cy - 210} Z" class="fa-cone ${ok ? 'ok' : 'bad'}"/><rect x="${cx - 22}" y="${cy - 10}" width="44" height="24" rx="5" class="fa-cam"/><circle cx="${cx}" cy="${cy - 10}" r="6" class="fa-lens"/></g>
        <text x="${cx}" y="350" text-anchor="middle" class="fa-big ${ok ? 'ok' : 'bad'}">${ok ? '✓ kolmo na kolo' : '✗ šikmo – úhly by vyšly špatně'}</text>`;
    }
    function scenePhone(e) { // the phone screen, landscape, with the whole bike in frame
      const th = playing ? (e / 1000 * 85 / 60 * 360) % 360 : 100, k2 = 0.12, [bx, by] = fitBB(k2, 320, 178), p = riderPose(th, bx, by, k2);
      const tilt = playing ? Math.max(0, 6 - e / 400) : 0;
      return `<g transform="rotate(${tilt} 320 180)"><rect x="80" y="40" width="480" height="270" rx="26" class="fa-phone"/><rect x="104" y="56" width="432" height="238" rx="10" class="fa-screen"/>
        <rect x="140" y="72" width="360" height="206" rx="4" class="fa-safe"/>${bikeSvg(p, k2)}${riderSvg(p, k2)}
        <text x="116" y="80" class="fa-rec">● REC 60 fps</text><line x1="290" y1="286" x2="350" y2="286" class="fa-level ${tilt < 0.5 ? 'ok' : 'bad'}"/></g>
        <text x="320" y="340" text-anchor="middle" class="fa-big ${tilt < 0.5 ? 'ok' : 'bad'}">${tilt < 0.5 ? '✓ na šířku, rovně, celé kolo v záběru' : 'srovnej telefon do roviny'}</text>`;
    }
    function sceneRide(e) {
      const th = playing ? (e / 1000 * 88 / 60 * 360) % 360 : 100, [bx, by] = fitBB(0.2, 330, 182), p = riderPose(th, bx, by, 0.2);
      const sec = playing ? Math.min(30, Math.floor(e / 6500 * 30)) : 30;
      let s = bikeSvg(p, 0.2) + riderSvg(p, 0.2);
      STICKERS.forEach(([key]) => { s += dot(p[key], 1, 0); });
      return s + `<rect x="24" y="20" width="150" height="54" rx="10" class="fa-timer"/><text x="44" y="56" class="fa-time">● 0:${String(sec).padStart(2, '0')}</text>
        <text x="616" y="40" text-anchor="end" class="fa-lbl">kadence 80–95</text><text x="616" y="58" text-anchor="end" class="fa-hint">nevstávej, nedívej se do kamery</text>`;
    }
    function sceneFront(e) { // front view: legs going up and down, stickers on kneecaps and ankles
      const a = playing ? (e / 1000 * 85 / 60) * 2 * Math.PI : 1.2;
      const leg = (x, ph) => { const up = Math.cos(a + ph), ky = 178 - 26 * up, ay = 262 - 38 * up, kx = x + (x < 320 ? -3 : 3) * (1 - up); return `<line x1="${x}" y1="108" x2="${kx}" y2="${ky}" stroke-width="22" class="fa-limb"/><line x1="${kx}" y1="${ky}" x2="${x}" y2="${ay}" stroke-width="16" class="fa-limb"/><rect x="${x - 12}" y="${ay + 6}" width="24" height="14" rx="5" class="fa-shoe"/>${dot({ x: kx, y: ky }, 1, 0)}${dot({ x, y: ay - 8 }, 1, 0)}`; };
      const kL = 178 - 26 * Math.cos(a), aL = 254 - 38 * Math.cos(a);
      return `<line x1="216" y1="${kL - 4}" x2="276" y2="${kL}" class="fa-lead"/><line x1="216" y1="254" x2="278" y2="${aL}" class="fa-lead"/><rect x="296" y="200" width="48" height="140" rx="10" class="fa-topbike"/><rect x="236" y="84" width="168" height="36" rx="16" class="fa-toprider"/><rect x="250" y="20" width="140" height="80" rx="34" class="fa-toprider"/><circle cx="320" cy="14" r="22" class="fa-head"/>
        <line x1="190" y1="70" x2="450" y2="70" stroke-width="7" class="fa-limb"/>${leg(286, 0)}${leg(354, Math.PI)}
        <text x="210" y="182" text-anchor="end" class="fa-lbl">čéška</text><text x="210" y="258" text-anchor="end" class="fa-lbl">přední strana kotníku</text><text x="440" y="340" class="fa-hint">kamera ve výšce kolen, uprostřed</text>`;
    }
    const SC = [sceneStickers, sceneTop, scenePhone, sceneRide, sceneFront];
    function frame(now) {
      let e = now - t0;
      if (playing && e > DUR[sc]) { sc = (sc + 1) % SC.length; t0 = now; e = 0; caption(); }
      g.innerHTML = SC[sc](e);
    }
    function loop() { cancelAnimationFrame(raf); const step = (now) => { if (!box.isConnected) return; frame(now); if (playing) raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step); }
    caption(); frame(performance.now()); if (playing) loop();
  }

  function figure() { // simple rider outline with numbered points
    const P = { hip: [70, 70], knee: [118, 98], ankle: [104, 150], pedal: [112, 160], shoulder: [128, 40], elbow: [150, 70], wrist: [178, 74], aR: [30, 160], aF: [210, 160] };
    const L = (a, b) => `<line x1="${P[a][0]}" y1="${P[a][1]}" x2="${P[b][0]}" y2="${P[b][1]}"/>`;
    const n = [['hip', 1], ['knee', 2], ['ankle', 3], ['pedal', 4], ['shoulder', 5], ['elbow', 6], ['wrist', 7], ['aR', 8], ['aF', 8]];
    return `<svg viewBox="0 0 240 190" class="fit-fig" role="img" aria-label="Kam nalepit nálepky"><g fill="none" stroke="currentColor" stroke-width="2" opacity=".45"><circle cx="30" cy="160" r="26"/><circle cx="210" cy="160" r="26"/><circle cx="96" cy="160" r="16"/><path d="M30 160 L96 160 L66 82 M96 160 L180 92 L210 160 M66 82 L180 92 M56 72 L86 72 M176 74 L196 74"/></g>
      <g stroke="currentColor" stroke-width="4" stroke-linecap="round">${L('hip', 'knee')}${L('knee', 'ankle')}${L('hip', 'shoulder')}${L('shoulder', 'elbow')}${L('elbow', 'wrist')}<circle cx="138" cy="24" r="11" fill="none" stroke-width="3"/></g>
      ${n.map(([k, i]) => `<g><circle cx="${P[k][0]}" cy="${P[k][1]}" r="7" fill="#22c55e"/><text x="${P[k][0]}" y="${P[k][1] + 3.5}" text-anchor="middle" font-size="9" font-weight="700" fill="#052e16">${i}</text></g>`).join('')}</svg>`;
  }

  // ---------- profile ----------
  function profile(el, D, outer) {
    const p = D.prof || { bike: 'road', style: 'sport', crankMm: 172.5, saddleMm: '', heightCm: '', pains: [] };
    el.innerHTML = `<div class="card" style="max-width:760px"><h2>${D.prof ? 'Kolo a potíže' : 'Nejdřív pár otázek'}</h2>
      <p class="muted small">Podle toho vyberu cílové úhly. Měř a nastavuj vždy jen jedno kolo.</p>
      <div class="field"><span class="lbl">Kolo</span><div class="options">${[['road', 'Silniční'], ['tt', 'Časovka / triatlon']].map(([k, l]) => `<label class="opt"><input type="radio" name="f-bike" value="${k}" ${p.bike === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
      <div class="field"><span class="lbl">Jaký posed chceš</span><div class="options">${[['comfort', 'Pohodlný', 'dlouhé jízdy, záda na prvním místě'], ['sport', 'Sportovní', 'běžný trénink'], ['race', 'Závodní', 'nízko a rychle, jsi ohebný']].map(([k, l, s]) => `<label class="opt"><input type="radio" name="f-style" value="${k}" ${p.style === k ? 'checked' : ''}><span>${l}<small>${s}</small></span></label>`).join('')}</div></div>
      <div class="field-row">
        <div class="field"><label for="f-crank">Délka kliky (mm)</label><select id="f-crank">${[160, 162.5, 165, 167.5, 170, 172.5, 175, 177.5].map((v) => `<option value="${v}" ${+p.crankMm === v ? 'selected' : ''}>${String(v).replace('.', ',')}</option>`).join('')}</select><span class="hint">Je vyražená na vnitřní straně kliky. Podle ní měřím vzdálenosti v mm.</span></div>
        <div class="field"><label for="f-saddle">Výška sedla teď (mm, volitelné)</label><input id="f-saddle" type="number" min="500" max="1000" value="${esc(p.saddleMm)}"><span class="hint">Od středu osy pedálů po horní plochu sedla, podél trubky.</span></div>
      </div>
      <div class="field"><span class="lbl">Bolí tě něco na kole?</span><div class="options">${PAIN_KEYS.map((k) => `<label class="opt"><input type="checkbox" name="f-pain" value="${k}" ${(p.pains || []).includes(k) ? 'checked' : ''}><span>${esc(FC.PAIN[k].l)}</span></label>`).join('')}</div></div>
      <button class="btn btn-primary" id="f-save">Uložit a pokračovat</button></div>`;
    $('#f-save', el).addEventListener('click', () => {
      D.prof = { bike: $('input[name=f-bike]:checked', el).value, style: $('input[name=f-style]:checked', el).value, crankMm: +$('#f-crank', el).value, saddleMm: +$('#f-saddle', el).value || '', pains: $$('input[name=f-pain]:checked', el).map((x) => x.value) };
      save(D); render(outer);
    });
  }

  // ---------- measurement ----------
  function measure(el, D, outer) {
    const p = D.prof;
    const sides = vids.filter((v) => v.kind === 'side'), fronts = vids.filter((v) => v.kind === 'front');
    el.innerHTML = `<div class="card"><div class="between"><div><h2 style="margin:0">Nové měření</h2><p class="small muted" style="margin:4px 0 0">${p.bike === 'tt' ? 'Časovka / triatlon' : 'Silniční kolo'} · ${{ comfort: 'pohodlný', sport: 'sportovní', race: 'závodní' }[p.style]} posed · klika ${f0(p.crankMm, p.crankMm % 1 ? 1 : 0)} mm</p></div><button class="btn btn-ghost btn-sm" id="f-prof">Změnit kolo a potíže</button></div>
      <p class="small" style="margin:12px 0 0">Nahraj video z boku (povinné) a když chceš, i zepředu. Před natáčením si přečti <button class="linkbtn" id="f-howto">jak natáčet</button>.</p>
      <div class="row" style="margin-top:12px;gap:8px">
        <label class="btn btn-primary btn-sm fit-file">+ Video z boku<input type="file" accept="video/*" data-add="side" hidden></label>
        <label class="btn btn-ghost btn-sm fit-file">+ Video zepředu<input type="file" accept="video/*" data-add="front" hidden></label>
      </div></div>
      <div id="f-vids">${vids.map((v) => vidCard(v, p)).join('')}</div>
      <div id="f-result"></div>`;
    $('#f-prof', el).addEventListener('click', () => profile(el, D, outer));
    $('#f-howto', el).addEventListener('click', () => { sub = 'navod'; render(outer); });
    $$('[data-add]', el).forEach((inp) => inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const v = { id: vidSeq++, kind: inp.dataset.add, pos: inp.dataset.add === 'side' ? POS[p.bike][0][0] : null, url: URL.createObjectURL(f), name: f.name, start: 2, len: 15 };
      vids.push(v); measure(el, D, outer);
    }));
    vids.forEach((v) => wireVid(v, el, D, outer));
    showResult($('#f-result', el), D, outer);
  }

  function vidCard(v, p) {
    const title = v.kind === 'side' ? 'Z boku' : 'Zepředu';
    const posSel = v.kind === 'side' ? `<div class="field" style="margin:0"><label for="pos-${v.id}">Ruce na videu</label><select id="pos-${v.id}" data-pos="${v.id}">${POS[p.bike].map(([k, l]) => `<option value="${k}" ${v.pos === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : '';
    return `<div class="card fit-vid" data-vid="${v.id}"><div class="between"><h3 style="margin:0">${title} <span class="small muted">${esc(v.name)}</span></h3><button class="btn btn-ghost btn-sm" data-del="${v.id}">Odebrat</button></div>
      <div class="fit-stage"><video src="${v.url}" muted playsinline preload="auto" data-v="${v.id}"></video><canvas data-c="${v.id}"></canvas></div>
      <div class="field-row" style="align-items:end">${posSel}
        <div class="field" style="margin:0"><label for="st-${v.id}">Začátek úseku (s)</label><input id="st-${v.id}" type="number" min="0" step="1" value="${v.start}" data-start="${v.id}"></div>
        <div class="field" style="margin:0"><label for="ln-${v.id}">Délka (s)</label><select id="ln-${v.id}" data-len="${v.id}">${[10, 15, 20, 30].map((s) => `<option value="${s}" ${v.len === s ? 'selected' : ''}>${s} s</option>`).join('')}</select></div>
      </div>
      <div class="row" style="gap:8px;margin-top:10px"><button class="btn btn-primary btn-sm" data-run="${v.id}">${v.res ? 'Analyzovat znovu' : 'Analyzovat'}</button>${v.kind === 'side' ? `<button class="btn btn-ghost btn-sm" data-man="${v.id}">Označit body ručně</button>` : ''}<span class="small muted" data-msg="${v.id}">${v.err ? esc(v.err) : v.res ? vidSummary(v) : ''}</span></div>
      <div class="fit-prog" data-prog="${v.id}" hidden><div></div></div>
      <div data-fix="${v.id}"></div></div>`;
  }
  const vidSummary = (v) => {
    if (v.manual) return 'Ruční měření.';
    const r = v.res; if (!r) return '';
    const n = Object.keys(r.labels || {}).length;
    return `Nalezeno ${n} bodů${r.metrics && r.metrics.strokes ? `, ${r.metrics.strokes} otáček, kadence ${f0(r.metrics.cadence)}` : ''}.`;
  };

  function wireVid(v, el, D, outer) {
    const card = $(`[data-vid="${v.id}"]`, el), video = $('video', card), cv = $('canvas', card);
    video.addEventListener('loadedmetadata', () => {
      if (video.videoHeight > video.videoWidth && v.kind === 'side') v.err = 'Video je na výšku. Kolo bude malé, příště natáčej na šířku.';
      if (video.duration < v.start + 6) { v.start = Math.max(0, Math.floor(video.duration - Math.min(v.len, video.duration))); $(`[data-start="${v.id}"]`, card).value = v.start; }
      try { video.currentTime = Math.min(v.start, video.duration / 2); } catch (e) { /* ignore */ }
      if (v.res) drawOverlay(v, card);
    });
    video.addEventListener('error', () => { v.err = 'Tohle video prohlížeč neumí přehrát. Zkus ho natočit ve formátu „nejkompatibilnější“ (H.264) nebo v jiném prohlížeči.'; $(`[data-msg="${v.id}"]`, card).textContent = v.err; });
    $(`[data-del="${v.id}"]`, card).addEventListener('click', () => { URL.revokeObjectURL(v.url); vids = vids.filter((x) => x !== v); measure(el, D, outer); });
    const ps = $(`[data-pos="${v.id}"]`, card); if (ps) ps.addEventListener('change', () => { v.pos = ps.value; showResult($('#f-result', el), D, outer); });
    $(`[data-start="${v.id}"]`, card).addEventListener('change', (e) => { v.start = Math.max(0, +e.target.value || 0); });
    $(`[data-len="${v.id}"]`, card).addEventListener('change', (e) => { v.len = +e.target.value; });
    $(`[data-run="${v.id}"]`, card).addEventListener('click', () => analyse(v, card, D, el, outer));
    const mb = $(`[data-man="${v.id}"]`, card); if (mb) mb.addEventListener('click', () => manualMode(v, card, D, el, outer));
    cv.addEventListener('click', (e) => { if (v.onClick) v.onClick(canvasPt(e, cv, v)); });
    if (v.res && !v.manual) fixPanel(v, card, D, el, outer);
  }
  const canvasPt = (e, cv, v) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * cv.width / (v.scale || 1), y: (e.clientY - r.top) / r.height * cv.height / (v.scale || 1) }; };

  // read frames: seek through the chosen part of the video, find sticker blobs in each frame
  function seek(video, t) {
    return new Promise((res) => {
      let done = false; const fin = () => { if (!done) { done = true; res(); } };
      video.addEventListener('seeked', fin, { once: true }); setTimeout(fin, 1500);
      video.currentTime = t;
    });
  }
  async function analyse(v, card, D, el, outer) {
    const video = $('video', card), msg = $(`[data-msg="${v.id}"]`, card), prog = $(`[data-prog="${v.id}"]`, card);
    if (!video.videoWidth) { msg.textContent = 'Video se ještě načítá, zkus to za chvilku.'; return; }
    const W = Math.min(960, video.videoWidth), sc = W / video.videoWidth, H = Math.round(video.videoHeight * sc);
    const work = document.createElement('canvas'); work.width = W; work.height = H;
    const ctx = work.getContext('2d', { willReadFrequently: true });
    const t0 = Math.min(v.start, Math.max(0, video.duration - 4)), t1 = Math.min(video.duration - 0.05, t0 + v.len), step = 1 / 30;
    await seek(video, t0); ctx.drawImage(video, 0, 0, W, H);
    let img0 = ctx.getImageData(0, 0, W, H);
    let color = v.color || D.color || null;
    if (!color || FC.detectBlobs(img0, color).length < (v.kind === 'side' ? 5 : 3)) color = FC.guessColor(img0, { expect: v.kind === 'side' ? 9 : 4 });
    if (!color) {
      msg.textContent = 'Nenašel jsem barevné nálepky. Klepni na obrázku na jednu z nich.';
      drawFrame(card, img0, sc, v);
      v.onClick = (pt) => { const c = FC.colorAt(img0, pt.x * sc, pt.y * sc); if (!c) { msg.textContent = 'Tady barvu nepoznám, klepni přesně doprostřed nálepky.'; return; } v.color = c; v.onClick = null; analyse(v, card, D, el, outer); };
      return;
    }
    v.color = color; D.color = { hue: color.hue, tol: color.tol }; save(D);
    prog.hidden = false; msg.textContent = 'Čtu snímky…'; $(`[data-run="${v.id}"]`, card).disabled = true;
    const frames = [];
    const total = Math.max(1, Math.round((t1 - t0) / step));
    let prevKey = null;
    for (let i = 0; i <= total; i++) {
      const t = t0 + (i + 0.5) * step; if (t > t1) break; // aim at the middle of a frame, not its edge
      await seek(video, t); ctx.drawImage(video, 0, 0, W, H);
      const im = ctx.getImageData(0, 0, W, H);
      if (i === 0) img0 = im;
      const blobs = FC.detectBlobs(im, color), key = blobs.map((b) => b.x.toFixed(1) + ',' + b.y.toFixed(1)).join(' ');
      if (key === prevKey) continue; // the browser showed the same frame again
      prevKey = key;
      frames.push({ t, blobs });
      if (i % 5 === 0) $('div', prog).style.width = Math.round((i / total) * 100) + '%';
    }
    prog.hidden = true; $(`[data-run="${v.id}"]`, card).disabled = false;
    // blob coordinates back to the video's own pixels
    for (const f of frames) f.blobs.forEach((b) => { b.x /= sc; b.y /= sc; b.a /= sc * sc; });
    v.frames = frames; v.img0 = img0; v.scale = sc; v.manual = null; v.labels = null;
    window.__fitLast = v; // for the browser test
    runAnalysis(v, D);
    measure(el, D, outer);
  }
  function runAnalysis(v, D) {
    const opt = { crankMm: D.prof.crankMm, gate: 14 / v.scale, maxStep: 45 / v.scale, mergeDist: 10 / v.scale };
    if (v.labels) opt.labels = v.labels;
    try { v.res = v.kind === 'side' ? FC.runSide(v.frames, opt) : FC.runFront(v.frames, opt); v.err = null; }
    catch (e) { v.res = null; v.err = 'Analýza se nepovedla: ' + e.message; }
  }

  function drawFrame(card, img, sc, v) {
    const cv = $('canvas', card), video = $('video', card);
    cv.width = img.width; cv.height = img.height;
    cv.getContext('2d').putImageData(img, 0, 0);
    video.hidden = true; cv.hidden = false;
    v.scale = sc;
  }
  const LBL_COLORS = { hip: '#f97316', knee: '#ef4444', ankle: '#a855f7', pedal: '#0ea5e9', shoulder: '#eab308', elbow: '#14b8a6', wrist: '#3b82f6', axleF: '#64748b', axleR: '#64748b', kneeL: '#ef4444', kneeR: '#f97316', ankleL: '#a855f7', ankleR: '#0ea5e9' };
  function drawOverlay(v, card) {
    if (!v.img0) return;
    drawFrame(card, v.img0, v.scale, v);
    const cv = $('canvas', card), g = cv.getContext('2d'), s = v.scale, res = v.res;
    g.lineWidth = 2; g.font = `${Math.max(12, Math.round(cv.width / 60))}px system-ui, sans-serif`;
    if (res && res.series) {
      for (const [k, ser] of Object.entries(res.series)) {
        g.strokeStyle = LBL_COLORS[k] || '#fff'; g.globalAlpha = 0.55; g.beginPath(); let on = false;
        ser.forEach((p) => { if (!p) { on = false; return; } if (on) g.lineTo(p.x * s, p.y * s); else { g.moveTo(p.x * s, p.y * s); on = true; } });
        g.stroke(); g.globalAlpha = 1;
      }
      const f0p = (k) => res.series[k].find(Boolean);
      const seg = (a, b) => { const p = f0p(a), q = f0p(b); if (!p || !q) return; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(p.x * s, p.y * s); g.lineTo(q.x * s, q.y * s); g.stroke(); };
      if (v.kind === 'side') [['hip', 'knee'], ['knee', 'ankle'], ['hip', 'shoulder'], ['shoulder', 'elbow'], ['elbow', 'wrist']].forEach(([a, b]) => res.series[a] && res.series[b] && seg(a, b));
      for (const k of Object.keys(res.series)) {
        const p = f0p(k); if (!p) continue;
        g.fillStyle = LBL_COLORS[k] || '#fff'; g.beginPath(); g.arc(p.x * s, p.y * s, 6, 0, 7); g.fill();
        const t = FC.LABEL_CS[k] || k; g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(t, p.x * s + 9, p.y * s - 8); g.fillStyle = '#fff'; g.fillText(t, p.x * s + 9, p.y * s - 8);
      }
    }
    if (v.manual) drawManual(v, card);
  }

  // let the user re-assign a label: pick the label, then click the sticker (nearest track at the first frame)
  function fixPanel(v, card, D, el, outer) {
    const box = $(`[data-fix="${v.id}"]`, card), res = v.res;
    if (!res) return;
    const keys = v.kind === 'side' ? FC.SIDE_LABELS : ['kneeL', 'ankleL', 'kneeR', 'ankleR'];
    const notes = (res.labelNotes || []).map((n) => NOTE_TEXT[n]).filter(Boolean);
    box.innerHTML = `${notes.length ? `<div class="callout callout-warn small" style="margin-top:10px">${notes.map(esc).join('<br>')}</div>` : ''}
      <details class="fit-fix" ${notes.length ? 'open' : ''}><summary class="small">Sedí popisky bodů na obrázku? Když ne, oprav je</summary>
      <p class="small muted">Vyber bod a pak klepni na obrázku na správnou nálepku. Pak dej Přepočítat.</p>
      <div class="row" style="gap:6px">${keys.map((k) => `<button class="chip" data-lab="${k}" aria-pressed="false">${esc(FC.LABEL_CS[k])}${res.labels && res.labels[k] != null ? '' : ' ×'}</button>`).join('')}</div>
      <div class="row" style="gap:8px;margin-top:8px"><button class="btn btn-primary btn-sm" data-recalc>Přepočítat</button><span class="small muted" data-fixmsg></span></div></details>`;
    let pick = null;
    $$('[data-lab]', box).forEach((b) => b.addEventListener('click', () => { pick = b.dataset.lab; $$('[data-lab]', box).forEach((x) => x.setAttribute('aria-pressed', x === b)); $('[data-fixmsg]', box).textContent = 'Teď klepni na nálepku: ' + FC.LABEL_CS[pick]; }));
    v.onClick = (pt) => {
      if (!pick || !res.tracks) return;
      // track closest to the click, at the first frame where it is visible
      let best = null, bd = Infinity;
      for (const t of res.tracks) { const p = t.pts.find(Boolean); if (!p) continue; const d = Math.hypot(p.x - pt.x, p.y - pt.y); if (d < bd) { bd = d; best = t; } }
      if (!best || bd > 40 / v.scale) { $('[data-fixmsg]', box).textContent = 'Tam žádnou nálepku nevidím, klepni přesněji.'; return; }
      v.labels = Object.assign({}, res.labels);
      for (const k of Object.keys(v.labels)) if (v.labels[k] === best.id) delete v.labels[k];
      v.labels[pick] = best.id; res.labels = v.labels;
      $('[data-fixmsg]', box).textContent = FC.LABEL_CS[pick] + ' přiřazeno. Můžeš opravit další bod, nebo dej Přepočítat.';
    };
    $('[data-recalc]', box).addEventListener('click', () => { if (v.labels) { runAnalysis(v, D); measure(el, D, outer); } });
  }

  // ---------- manual marking ----------
  const MAN_STEPS = [
    { k: 'bottom', n: 3, pts: ['hip', 'knee', 'ankle'], t: 'Najdi snímek, kde je pedál úplně dole a noha nejvíc natažená. Klikni postupně na kyčel, koleno a kotník.', rep: 'Udělej to na 3 různých otáčkách.' },
    { k: 'three', n: 1, pts: ['knee', 'pedal', 'bb'], t: 'Najdi snímek, kde je klika vodorovně vpředu (3 hodiny). Klikni na koleno, osu pedálu a střed převodníku.', opt: true },
    { k: 'upper', n: 1, pts: ['hip', 'shoulder', 'elbow', 'wrist', 'axleF', 'axleR'], t: 'Libovolný snímek: klikni na kyčel, rameno, loket, zápěstí, přední osu a zadní osu kola. Osy můžeš přeskočit.', opt: true, skipFrom: 4 },
    { k: 'top', n: 1, pts: ['hip', 'knee', 'ankle', 'shoulder'], t: 'Najdi snímek, kde je pedál nahoře. Klikni na kyčel, koleno, kotník a rameno.', opt: true },
  ];
  const MAN_CS = Object.assign({}, FC.LABEL_CS, { bb: 'střed převodníku' });
  function manualMode(v, card, D, el, outer) {
    const video = $('video', card), cv = $('canvas', card), box = $(`[data-fix="${v.id}"]`, card);
    if (!video.videoWidth) return;
    v.manual = { bottom: [], three: null, upper: null, top: null }; v.res = null; v.scale = Math.min(960, video.videoWidth) / video.videoWidth;
    let si = 0, rep = 0, cur = {}, pi = 0;
    const W = Math.round(video.videoWidth * v.scale), H = Math.round(video.videoHeight * v.scale);
    const grab = () => { cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.drawImage(video, 0, 0, W, H); v.img0 = g.getImageData(0, 0, W, H); video.hidden = true; cv.hidden = false; drawManual(v, card, cur); };
    const ui = () => {
      const st = MAN_STEPS[si];
      if (!st) { finish(); return; }
      box.innerHTML = `<div class="callout callout-info small" style="margin-top:10px"><strong>Krok ${si + 1}/${MAN_STEPS.length}${st.n > 1 ? ` · ${rep + 1}/${st.n}` : ''}:</strong> ${esc(st.t)} ${st.rep ? esc(st.rep) : ''}<br>Teď klikni: <strong>${esc(MAN_CS[st.pts[pi]])}</strong></div>
        <div class="row" style="gap:6px;margin-top:8px"><button class="btn btn-ghost btn-sm" data-fr="-30">−1 s</button><button class="btn btn-ghost btn-sm" data-fr="-1">‹ snímek</button><button class="btn btn-ghost btn-sm" data-fr="1">snímek ›</button><button class="btn btn-ghost btn-sm" data-fr="30">+1 s</button>
        <button class="btn btn-ghost btn-sm" data-undo>Zpět</button>${st.opt ? `<button class="btn btn-ghost btn-sm" data-skip>${st.skipFrom && pi >= st.skipFrom ? 'Přeskočit osy' : 'Přeskočit krok'}</button>` : ''}<button class="btn btn-ghost btn-sm" data-endman>Ukončit</button></div>`;
      $$('[data-fr]', box).forEach((b) => b.addEventListener('click', async () => { await seek(video, Math.max(0, Math.min(video.duration - 0.03, video.currentTime + (+b.dataset.fr) / 30))); cur = {}; pi = 0; grab(); ui(); }));
      $('[data-undo]', box).addEventListener('click', () => { if (pi > 0) { pi--; delete cur[st.pts[pi]]; drawManual(v, card, cur); ui(); } });
      const sk = $('[data-skip]', box); if (sk) sk.addEventListener('click', () => { if (st.skipFrom && pi >= st.skipFrom) v.manual[st.k] = Object.assign({}, cur); next(); });
      $('[data-endman]', box).addEventListener('click', finish);
    };
    const next = () => { cur = {}; pi = 0; rep = 0; si++; ui(); };
    v.onClick = (pt) => {
      const st = MAN_STEPS[si]; if (!st) return;
      cur[st.pts[pi]] = pt; pi++; drawManual(v, card, cur);
      if (pi >= st.pts.length) {
        if (st.k === 'bottom') { v.manual.bottom.push(cur); rep++; cur = {}; pi = 0; if (rep >= st.n) next(); else ui(); }
        else { v.manual[st.k] = cur; next(); }
      } else ui();
    };
    const finish = () => {
      v.onClick = null;
      v.res = FC.analyzeManual(v.manual, { crankMm: D.prof.crankMm }); v.res.labels = {}; v.res.labelNotes = [];
      measure(el, D, outer);
    };
    grab(); ui();
  }
  function drawManual(v, card, cur) {
    const cv = $('canvas', card), g = cv.getContext('2d'), s = v.scale;
    if (v.img0) g.putImageData(v.img0, 0, 0);
    const dot = (p, c, t) => { g.fillStyle = c; g.beginPath(); g.arc(p.x * s, p.y * s, 5, 0, 7); g.fill(); if (t) { g.font = '13px system-ui'; g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(t, p.x * s + 8, p.y * s - 6); g.fillStyle = '#fff'; g.fillText(t, p.x * s + 8, p.y * s - 6); } };
    for (const [k, p] of Object.entries(cur || {})) dot(p, LBL_COLORS[k] || '#22c55e', MAN_CS[k]);
  }

  // ---------- results ----------
  function pickSide() { // prefer the usual hand position: hoods on a road bike, aero on a TT bike
    const s = vids.filter((v) => v.kind === 'side' && v.res);
    return s.find((v) => v.pos === 'hoods' || v.pos === 'aero') || s[0] || null;
  }
  function showResult(el, D, outer) {
    const sv = pickSide(), fv = vids.find((v) => v.kind === 'front' && v.res);
    if (!sv && !fv) { el.innerHTML = ''; return; }
    const p = D.prof;
    const rec = FC.recommend(sv ? sv.res : null, fv ? fv.res : null, p);
    const m = sv && sv.res ? sv.res.metrics : {};
    const T = FC.TARGETS, tt = p.bike === 'tt';
    const tor = T.torso[p.bike][p.style];
    const rows = [
      ['Ohnutí kolena dole (natažení)', m.kneeExt, `${T.kneeExt[0]}–${T.kneeExt[1]}°`, '°', m.kneeExtSpread != null ? `± ${f0(m.kneeExtSpread, 1)}° mezi otáčkami` : ''],
      ['Ohnutí kolena nahoře', m.kneeFlexTop, 'do ~118°', '°'],
      ['Úhel v kyčli nahoře (nejvíc zavřená)', m.hipClosed, `aspoň ${T.hipClosed[p.bike]}°`, '°'],
      ['Koleno vůči ose pedálu (klika vpředu)', m.kneeOverPedal, `${T.kneeOverPedal[p.bike][0]} až +${T.kneeOverPedal[p.bike][1]} mm`, ' mm', 'plus = koleno před osou'],
      ['Sklon trupu', m.torso, `${tor[0]}–${tor[1]}°`, '°'],
      ['Úhel v rameni', m.shoulderAng, `${T.shoulder[p.bike][0]}–${T.shoulder[p.bike][1]}°`, '°'],
      tt ? ['Úhel v lokti', m.elbowInc, `${T.elbowIncTT[0]}–${T.elbowIncTT[1]}°`, '°'] : ['Pokrčení loktů', m.elbowFlex, `${T.elbowFlexRoad[0]}–${T.elbowFlexRoad[1]}°`, '°'],
      ['Houpání pánve nahoru a dolů', m.hipBounce, 'do ~20 mm', ' mm'],
    ].filter((r) => r[1] != null && !isNaN(r[1]));
    const lvl = { change: ['b-hard', 'Změnit'], consider: ['b-taper', 'Zvážit'], edge: ['b-muted', 'Na hraně'], ok: ['b-ok', 'V pořádku'] };
    el.innerHTML = `<div class="card"><h2>Výsledek</h2>
      ${sv ? `<p class="small muted">Z videa z boku (${esc((POS[p.bike].find((x) => x[0] === sv.pos) || [, ''])[1])})${sv.manual ? ', ruční měření' : ''}${fv ? ' a zepředu' : ''}.</p>` : ''}
      ${rec.blockers.length ? `<div class="callout callout-critical"><strong>Z tohohle videa to spolehlivě posoudit nejde.</strong><ul class="small" style="margin:6px 0 0">${rec.blockers.map((b) => `<li>${esc(b)}</li>`).join('')}</ul><p class="small" style="margin:6px 0 0">Oprav to a natoč nové video. Do té doby nic neměň.</p></div>` : ''}
      ${rec.primary ? `<div class="callout callout-info"><strong>Co udělat teď: ${esc(rec.primary.title)}</strong><p style="margin:4px 0 0">${esc(rec.primary.text)}</p></div>` : rec.canJudge ? '<div class="callout callout-ok"><strong>Nastavení vypadá dobře.</strong> Nic měnit nemusíš. Zaměř se na posaz níž, pokud tam něco je.</div>' : ''}
      ${rec.items.length ? `<div class="fit-items">${rec.items.map((it) => `<div class="fit-item"><div class="between"><strong>${esc(it.title)}</strong><span class="badge ${rec.primary && it !== rec.primary && it.level === 'change' ? 'b-muted' : lvl[it.level][0]}">${rec.primary && it !== rec.primary && it.level === 'change' ? 'Až potom' : lvl[it.level][1]}</span></div><div class="small muted">${esc(it.value)}</div>${it === rec.primary ? '' : `<p class="small" style="margin:4px 0 0">${esc(it.text)}</p>`}</div>`).join('')}</div>` : ''}
      ${rec.posture.length ? `<h3 style="margin-top:16px">Posaz</h3><ul class="small">${rec.posture.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${rec.pains.length ? `<h3 style="margin-top:16px">K tomu, co tě bolí</h3><ul class="small">${rec.pains.map((x) => `<li><strong>${esc(x.l)}:</strong> ${esc(x.text)}</li>`).join('')}</ul>` : ''}
      ${rec.notes.length ? `<details style="margin-top:10px"><summary class="small">Poznámky k přesnosti (${rec.notes.length})</summary><ul class="small">${rec.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
      ${rows.length ? `<details style="margin-top:10px" ${rec.canJudge ? '' : 'open'}><summary class="small">Naměřené hodnoty</summary><div class="scroll"><table class="fit-table small"><thead><tr><th>Měření</th><th>Ty</th><th>Obvyklý rozsah</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r[0])}${r[4] ? `<br><span class="muted">${esc(r[4])}</span>` : ''}</td><td class="num">${f0(r[1])}${r[3]}</td><td class="num">${esc(r[2])}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
      <p class="small muted" style="margin-top:10px">Vždy měň jen jednu věc, 1–2 týdny tak jezdi a natoč nové video. Rozsahy jsou obvyklé hodnoty z literatury a fittingové praxe, ne pravidla pro každého.</p>
      <div class="row" style="gap:8px"><button class="btn btn-primary" id="f-store">Uložit do historie</button></div></div>`;
    $('#f-store', el).addEventListener('click', () => {
      const ses = { id: Date.now(), date: today(), bike: p.bike, style: p.style, pos: sv ? sv.pos : null, manual: !!(sv && sv.manual), metrics: m, canJudge: rec.canJudge, primary: rec.primary ? { title: rec.primary.title, text: rec.primary.text } : null, saddleMm: p.saddleMm || null, front: fv ? fv.res.metrics : null };
      D.sessions = [ses, ...(D.sessions || [])].slice(0, 40); save(D); toast('Měření uloženo');
    });
  }

  // ---------- history ----------
  function history(el, D, outer) {
    const S = D.sessions || [];
    if (!S.length) { el.innerHTML = '<div class="card"><h2>Historie</h2><p class="muted">Zatím žádné uložené měření. Po analýze videa dej „Uložit do historie“, ať můžeš porovnat před a po.</p></div>'; return; }
    const d = (a, b, k, u, dec = 0) => (a[k] == null ? '–' : f0(a[k], dec) + u + (b && b[k] != null ? ` <span class="muted">(${a[k] - b[k] >= 0 ? '+' : ''}${f0(a[k] - b[k], dec)})</span>` : ''));
    el.innerHTML = `<div class="card"><h2>Historie</h2><div class="scroll"><table class="fit-table small"><thead><tr><th>Datum</th><th>Koleno dole</th><th>Kyčel nahoře</th><th>Trup</th><th>Rameno</th><th>Doporučení</th><th></th></tr></thead><tbody>
      ${S.map((s, i) => { const prev = S[i + 1] && S[i + 1].bike === s.bike ? S[i + 1].metrics : null, m = s.metrics || {}; const [y, mo, da] = s.date.split('-'); return `<tr><td>${+da}. ${+mo}. ${y}<br><span class="muted">${s.bike === 'tt' ? 'časovka' : 'silnice'}${s.manual ? ', ručně' : ''}</span></td><td class="num">${d(m, prev, 'kneeExt', '°')}</td><td class="num">${d(m, prev, 'hipClosed', '°')}</td><td class="num">${d(m, prev, 'torso', '°')}</td><td class="num">${d(m, prev, 'shoulderAng', '°')}</td><td>${s.primary ? esc(s.primary.title) : s.canJudge ? 'nic neměnit' : 'video nešlo posoudit'}</td><td><button class="linkbtn" data-delses="${s.id}">smazat</button></td></tr>`; }).join('')}
      </tbody></table></div><p class="small muted">V závorce je změna proti předchozímu měření na stejném kole.</p></div>`;
    $$('[data-delses]', el).forEach((b) => b.addEventListener('click', () => { D.sessions = S.filter((s) => String(s.id) !== b.dataset.delses); save(D); history(el, D, outer); }));
  }

  window.FitUI = { render };
})();

