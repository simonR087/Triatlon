// Triathlon plan generator. Pure, deterministic: same profile + events => same plan.
// No runtime AI, no network. Used by the page (window.TriGen) and by node tests (require).
(function (root) {
  'use strict';

  // ---------- date helpers (UTC date strings YYYY-MM-DD) ----------
  const DAY = 86400000;
  const iso = (d) => d.toISOString().slice(0, 10);
  const parse = (s) => new Date(s + 'T00:00:00Z');
  const addD = (s, n) => iso(new Date(parse(s).getTime() + n * DAY));
  const dowOf = (s) => (parse(s).getUTCDay() + 6) % 7; // 0 = Monday
  const mondayOf = (s) => addD(s, -dowOf(s));
  const diffD = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
  const r5 = (x) => Math.max(0, Math.round(x / 5) * 5);
  const r50 = (x) => Math.max(0, Math.round(x / 50) * 50);
  const r100 = (x) => Math.max(0, Math.round(x / 100) * 100);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const round1 = (x) => Math.round(x * 10) / 10;

  // ---------- distances ----------
  // Values are generic training heuristics (ranges commonly used in endurance coaching),
  // not copied from any published plan. peak/ride/run/swim are [beginner, intermediate, advanced].
  const DIST = {
    sprint: {
      label: 'Sprint', short: 'Sprint', swimM: 750, bikeKm: 20, runKm: 5,
      peak: [4.5, 6, 8], minPeak: 3, ride: [60, 75, 90], minRide: 45, run: [45, 55, 65], minRun: 35,
      swim: [1000, 1300, 1600], minSwim: 500, ideal: 10, taper: [0.8], raceWeekF: 0.5,
      share: { swim: 0.22, bike: 0.43, run: 0.35 }, maxH: 14, brickRunMax: 15, minDays: 3, recDays: 4,
      bikeIF: [0.85, 0.9, 0.93], runF: [1.06, 1.02, 1.0], swimOff: [8, 5, 3], t1: [180, 120, 90], t2: [120, 75, 60],
    },
    olympic: {
      label: 'Olympijský triatlon', short: 'Olympijský', swimM: 1500, bikeKm: 40, runKm: 10,
      peak: [6.5, 8.5, 11], minPeak: 4.5, ride: [120, 135, 150], minRide: 90, run: [70, 80, 90], minRun: 60,
      swim: [1800, 2200, 2600], minSwim: 1000, ideal: 14, taper: [0.75], raceWeekF: 0.45,
      share: { swim: 0.2, bike: 0.47, run: 0.33 }, maxH: 18, brickRunMax: 20, minDays: 4, recDays: 5,
      bikeIF: [0.78, 0.84, 0.88], runF: [1.1, 1.06, 1.04], swimOff: [10, 6, 4], t1: [210, 150, 100], t2: [150, 90, 70],
    },
    half: {
      label: 'Střední triatlon', short: 'Střední', swimM: 1900, bikeKm: 90, runKm: 21.1,
      peak: [9, 11, 13.5], minPeak: 6.5, ride: [195, 225, 255], minRide: 165, run: [100, 110, 120], minRun: 90,
      swim: [2500, 2900, 3300], minSwim: 1500, ideal: 18, taper: [0.85, 0.65], raceWeekF: 0.4,
      share: { swim: 0.17, bike: 0.52, run: 0.31 }, maxH: 25, brickRunMax: 30, minDays: 5, recDays: 6,
      bikeIF: [0.7, 0.75, 0.79], runF: [1.2, 1.13, 1.09], swimOff: [12, 8, 6], t1: [300, 210, 150], t2: [210, 120, 90],
    },
    full: {
      label: 'Dlouhý triatlon', short: 'Dlouhý', swimM: 3800, bikeKm: 180, runKm: 42.2,
      peak: [12, 15, 18], minPeak: 10, ride: [300, 330, 360], minRide: 270, run: [140, 150, 165], minRun: 120,
      swim: [3400, 3800, 4200], minSwim: 2500, ideal: 24, taper: [0.8, 0.65], raceWeekF: 0.35,
      share: { swim: 0.15, bike: 0.54, run: 0.31 }, maxH: 30, brickRunMax: 45, minDays: 5, recDays: 6,
      bikeIF: [0.63, 0.68, 0.72], runF: [1.35, 1.26, 1.2], swimOff: [14, 10, 8], t1: [420, 300, 210], t2: [300, 180, 120],
    },
  };
  const LEVELS = ['beg', 'int', 'adv'];
  const LEVEL_LABEL = { beg: 'Začátečník', int: 'Mírně pokročilý', adv: 'Pokročilý' };
  const PHASE_LABEL = { prep: 'Příprava', base: 'Základ', build: 'Rozvoj', peak: 'Specifická příprava', taper: 'Ladění formy', race: 'Závodní týden' };
  const DOW = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];

  // ---------- formatting ----------
  const mmss = (s) => { s = Math.round(s); const m = Math.floor(s / 60), x = s % 60; return m + ':' + String(x).padStart(2, '0'); };
  const hms = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0') : m + ':' + String(x).padStart(2, '0'); };
  const dur = (min) => { min = Math.round(min); if (min < 60) return min + ' min'; const h = Math.floor(min / 60), m = min % 60; return h + ' h' + (m ? ' ' + m + ' min' : ''); };
  const num = (x, d = 0) => String(Math.round(x * 10 ** d) / 10 ** d).replace('.', ',');
  const meters = (m) => (m >= 1000 ? num(m / 1000, m % 1000 ? (m % 100 ? 2 : 1) : 0) + ' km' : m + ' m');

  // ---------- performance helpers ----------
  function parseTime(t) {
    if (t == null || t === '') return null;
    if (typeof t === 'number') return t > 0 ? t : null;
    const p = String(t).trim().split(':').map((x) => x.trim());
    if (!p.length || p.some((x) => !/^\d+([.,]\d+)?$/.test(x))) return null;
    const n = p.map((x) => parseFloat(x.replace(',', '.')));
    let s = 0;
    for (const v of n) s = s * 60 + v;
    return s > 0 ? s : null;
  }
  // Riegel-style endurance exponent: time scales with distance^1.06.
  const riegel = (t1, d1, d2) => t1 * Math.pow(d2 / d1, 1.06);
  // Threshold pace ~ pace you can hold for about an hour.
  function runThreshold(distM, timeS) {
    const d1h = distM * Math.pow(3600 / timeS, 1 / 1.06);
    return 3600 / (d1h / 1000); // s per km
  }
  // Older results count less: add 1.5 % per month after the second month (max 12 %).
  const ageAdj = (monthsAgo) => 1 + clamp(((monthsAgo || 0) - 2) * 0.015, 0, 0.12);

  // ---------- zones ----------
  // lab values: heart rates 80–225, LT1 below LT2 below max; paces as mm:ss per km, watts 40–600
  function cleanLab(l, maxHr) {
    const o = {};
    if (!l || typeof l !== 'object') return o;
    const hr = (v) => (+v >= 80 && +v <= 225 ? +v : null), w = (v) => (+v >= 40 && +v <= 600 ? +v : null);
    const pace = (v) => { const t = parseTime(v); return t && t >= 170 && t <= 900 ? t : null; };
    for (const sp of ['run', 'bike']) {
      let a = hr(l[sp + 'Lt1Hr']), b = hr(l[sp + 'Lt2Hr']);
      if (a && b && a >= b) a = null;
      if (b && +maxHr && b >= +maxHr) b = null;
      if (a) o[sp + 'Lt1Hr'] = a;
      if (b) o[sp + 'Lt2Hr'] = b;
    }
    let p1 = pace(l.runLt1Pace), p2 = pace(l.runLt2Pace);
    if (p1 && p2 && p1 <= p2) p1 = null; // LT1 pace must be slower
    if (p1) o.runLt1Pace = p1;
    if (p2) o.runLt2Pace = p2;
    let w1 = w(l.bikeLt1W), w2 = w(l.bikeLt2W);
    if (w2 && (w2 < 60 || w2 > 500)) w2 = null;
    if (w1 && w2 && w1 >= w2) w1 = null;
    if (w1) o.bikeLt1W = w1;
    if (w2) o.bikeLt2W = w2;
    return o;
  }
  function labHr(a, b, max) {
    // 5 zones from the two measured thresholds: Z2 ends at LT1, Z4 sits around LT2
    if (a && b) return { Z1: [0, a - 12], Z2: [a - 12, a], Z3: [a + 1, b - 6], Z4: [b - 5, b + 1], Z5: [b + 2, max ? Math.max(b + 3, max - 1) : b + 10] };
    const L = b;
    return { Z1: [0, L * 0.85], Z2: [L * 0.85, L * 0.89], Z3: [L * 0.9, L * 0.94], Z4: [L * 0.95, L * 1.0], Z5: [L * 1.01, max ? Math.max(L * 1.02, max - 1) : L * 1.06] };
  }
  function zones(P) {
    const run = P.runT; // s/km threshold
    const z = {
      run: {
        tested: P.runTested, T: run,
        Z1: [run * 1.3, run * 1.45], Z2: [run * 1.15, run * 1.29], Z3: [run * 1.06, run * 1.12], Z4: [run * 0.99, run * 1.04], Z5: [run * 0.9, run * 0.96],
      },
      swim: P.css ? {
        tested: true, css: P.css,
        Z1: [P.css + 15, P.css + 22], Z2: [P.css + 7, P.css + 12], Z3: [P.css + 3, P.css + 6], Z4: [P.css - 1, P.css + 2], Z5: [P.css - 6, P.css - 3],
      } : { tested: false, css: null },
      bike: P.ftp ? {
        tested: true, ftp: P.ftp,
        Z1: [0, 0.55], Z2: [0.56, 0.75], Z3: [0.76, 0.87], SS: [0.88, 0.93], Z4: [0.94, 1.05], Z5: [1.06, 1.2],
      } : { tested: false, ftp: null },
      hr: null,
    };
    if (P.lthr) {
      const L = P.lthr, B = P.lthr - 6;
      z.hr = { kind: 'lthr', run: { Z1: [0, L * 0.85], Z2: [L * 0.85, L * 0.89], Z3: [L * 0.9, L * 0.94], Z4: [L * 0.95, L * 1.0], Z5: [L * 1.01, L * 1.06] },
        bike: { Z1: [0, B * 0.81], Z2: [B * 0.81, B * 0.89], Z3: [B * 0.9, B * 0.93], Z4: [B * 0.94, B * 1.0], Z5: [B * 1.0, B * 1.05] } };
    } else if (P.maxHr) {
      const M = P.maxHr, Mb = P.maxHr - 5;
      const mk = (m) => ({ Z1: [0, m * 0.68], Z2: [m * 0.68, m * 0.78], Z3: [m * 0.79, m * 0.85], Z4: [m * 0.86, m * 0.92], Z5: [m * 0.93, m * 0.98] });
      z.hr = { kind: 'max', run: mk(M), bike: mk(Mb) };
    }
    const lab = P.lab || {};
    for (const sp of ['run', 'bike']) {
      if (!lab[sp + 'Lt2Hr']) continue;
      z.hr = z.hr || { kind: 'lab' };
      z.hr[sp] = labHr(lab[sp + 'Lt1Hr'], lab[sp + 'Lt2Hr'], P.maxHr && (sp === 'run' ? P.maxHr : P.maxHr - 3));
      z.hr.lab = true;
    }
    // only one sport measured and nothing else: the other one is shifted (bike heart rate runs a few beats lower)
    const shift = (zz, d) => Object.fromEntries(Object.entries(zz).map(([k, [lo, hi]]) => [k, [lo ? lo + d : 0, hi + d]]));
    if (z.hr && !z.hr.run) z.hr.run = shift(z.hr.bike, 6);
    if (z.hr && !z.hr.bike) z.hr.bike = shift(z.hr.run, -6);
    // measured LT1 moves the top of the easy zone
    if (lab.runLt1Pace) { const a = lab.runLt1Pace; z.run.Z2 = [a, a * 1.12]; z.run.Z1 = [a * 1.13, a * 1.3]; z.run.lab = true; }
    if (lab.bikeLt1W && z.bike.ftp) {
      const f = Math.min(0.85, lab.bikeLt1W / z.bike.ftp);
      z.bike.Z2 = [Math.round(f * 80) / 100, Math.round(f * 100) / 100]; z.bike.Z1 = [0, Math.round(f * 80 - 1) / 100]; z.bike.Z3 = [Math.round(f * 100 + 1) / 100, 0.87]; z.bike.lab = true;
    }
    if (lab.bikeLt2W) z.bike.lab = true;
    if (lab.runLt2Pace) z.run.lab = true;
    return z;
  }
  const RPE = { Z1: 'RPE 2–3, úplně volně', Z2: 'RPE 3–4, zvládneš mluvit v celých větách', Z3: 'RPE 5–6, mluvíš jen v kratších větách', SS: 'RPE 6–7, soustředěně, ale pod kontrolou', Z4: 'RPE 7–8, jen pár slov', Z5: 'RPE 8–9, nemluvíš', RP: 'závodní úsilí', };

  function tgt(P, sport, zone) {
    const Z = P.zones;
    const out = [zone === 'RP' ? 'závodní tempo' : zone];
    if (sport === 'run') {
      if (zone === 'RP') out.push(mmss(P.race.runPace * 0.99) + '–' + mmss(P.race.runPace * 1.01) + '/km');
      else if (Z.run[zone]) out.push(mmss(Z.run[zone][0]) + '–' + mmss(Z.run[zone][1]) + '/km');
      const h = Z.hr && Z.hr.run[zone === 'RP' ? P.race.runHrZone : zone];
      if (h) out.push('tep ' + (h[0] ? Math.round(h[0]) + '–' : 'do ') + Math.round(h[1]));
    } else if (sport === 'bike') {
      const zz = zone === 'RP' ? [P.race.bikeIF - 0.02, P.race.bikeIF + 0.02] : Z.bike.ftp ? Z.bike[zone] : null;
      if (zz && Z.bike.ftp) out.push((zz[0] ? Math.round(Z.bike.ftp * zz[0]) + '–' : 'do ') + Math.round(Z.bike.ftp * zz[1]) + ' W');
      const hz = zone === 'SS' ? 'Z3' : zone === 'RP' ? P.race.bikeHrZone : zone;
      const h = Z.hr && Z.hr.bike[hz];
      if (h) out.push('tep ' + (h[0] ? Math.round(h[0]) + '–' : 'do ') + Math.round(h[1]));
      if (!Z.bike.ftp && !h) out.push(RPE[zone] || '');
    } else if (sport === 'swim') {
      if (zone === 'RP') { if (P.race.swimPace) out.push(mmss(P.race.swimPace) + '/100 m'); else out.push('závodní úsilí, rovnoměrně'); }
      else if (Z.swim.css && Z.swim[zone]) out.push(mmss(Z.swim[zone][0]) + '–' + mmss(Z.swim[zone][1]) + '/100 m');
      else out.push(RPE[zone] || '');
    }
    return out.filter(Boolean).join(' · ');
  }

  // ---------- race prediction ----------
  // Flat-course power -> speed (Newton iteration). CdA by level, rolling resistance 0.005, air 1.2 kg/m3.
  function bikeSpeed(watts, massKg, cda) {
    const g = 9.81, crr = 0.005, rho = 1.2, eff = 0.97, P = watts * eff;
    let v = 8;
    for (let i = 0; i < 40; i++) {
      const f = 0.5 * rho * cda * v ** 3 + crr * massKg * g * v - P;
      const d = 1.5 * rho * cda * v * v + crr * massKg * g;
      v = Math.max(1, v - f / d);
    }
    return v; // m/s
  }
  const COURSE = { flat: [1, 'rovinatá'], rolling: [0.94, 'zvlněná'], hilly: [0.86, 'kopcovitá'] };

  function predict(P, course) {
    const D = DIST[P.dist], li = P.li;
    const cf = (COURSE[course] || COURSE[P.course] || COURSE.rolling)[0];
    // swim
    const swimPace = P.css ? P.css + D.swimOff[li] : P.swimEasy - 4;
    const wetsuit = 0.97; // most age-group races in CZ are wetsuit-legal; shown as an assumption
    const swimS = (D.swimM / 100) * swimPace * wetsuit;
    // bike
    const IF = D.bikeIF[li] - (P.conservative ? 0.02 : 0);
    let bikeKmh, watts = null;
    if (P.ftp) {
      watts = P.ftp * IF;
      bikeKmh = bikeSpeed(watts, (P.weightKg || 75) + 9, [0.34, 0.3, 0.27][li]) * 3.6 * cf;
    } else {
      bikeKmh = [25, 29, 33][li] * cf - (P.dist === 'full' ? 2 : P.dist === 'half' ? 1 : 0);
    }
    const bikeS = (D.bikeKm / bikeKmh) * 3600;
    // run off the bike, slower than threshold by a distance-dependent factor
    const runPace = P.runT * D.runF[li] * (P.conservative ? 1.02 : 1) * (cf < 0.9 ? 1.02 : 1);
    const runS = D.runKm * runPace;
    const t1 = D.t1[li], t2 = D.t2[li];
    const total = swimS + t1 + bikeS + t2 + runS;
    const runHrZone = P.dist === 'full' || P.dist === 'half' ? 'Z2' : P.dist === 'olympic' ? 'Z3' : 'Z4';
    const bikeHrZone = P.dist === 'full' ? 'Z2' : P.dist === 'half' ? 'Z2' : 'Z3';
    // fueling guidance per hour (generic sports-nutrition ranges, rounded)
    const hours = total / 3600;
    const carbs = hours < 1.25 ? [0, 30] : hours < 2.5 ? [40, 60] : hours < 6 ? [60, 80] : [60, 90];
    return { swimPace, swimS, t1, bikeKmh, watts, bikeIF: IF, bikeS, t2, runPace, runS, total, runHrZone, bikeHrZone, carbs, wetsuitAssumed: true, course: course || P.course || 'rolling' };
  }

  // ---------- params ----------
  function params(pr) {
    const D = DIST[pr.dist];
    if (!D) throw new Error('unknown distance');
    const open = pr.mode === 'open';
    if ((!open && !pr.raceDate) || !pr.startDate) throw new Error('missing dates');
    const exp = { none: 0, '1': 1, '2-4': 2, '5+': 3 }[pr.triExp] ?? 0;
    const startDate = mondayOf(pr.startDate);
    // open mode: no race, a training block of 4, 8 or 12 weeks; its last Sunday stands in for the race date
    const blockWeeks = open ? ([4, 8, 12].includes(+pr.blockWeeks) ? +pr.blockWeeks : 8) : null;
    const raceDate = open ? addD(startDate, 7 * blockWeeks - 1) : pr.raceDate;
    if (!open && raceDate < addD(startDate, 7)) throw new Error('race too soon');
    if (!open && diffD(startDate, raceDate) > 7 * 60) throw new Error('race too far');
    // run threshold
    let runT, runTested = false;
    if (pr.runPerf && pr.runPerf.distM > 0 && parseTime(pr.runPerf.timeS)) {
      const t = parseTime(pr.runPerf.timeS) * ageAdj(pr.runPerf.monthsAgo);
      const pace = t / (pr.runPerf.distM / 1000);
      if (pace > 150 && pace < 900) { runT = runThreshold(pr.runPerf.distM, t); runTested = true; }
    }
    const runKm = Math.max(0, +pr.runKm || 0), bikeH = Math.max(0, +pr.bikeH || 0), swimKm = Math.max(0, +pr.swimKm || 0);
    // lab test (lactate / gas exchange): measured thresholds win over race results and estimates
    const lab = cleanLab(pr.lab, pr.maxHr);
    if (lab.runLt2Pace) { runT = lab.runLt2Pace; runTested = true; }
    if (!runT) runT = runKm >= 30 ? 285 : runKm >= 15 ? 320 : runKm >= 5 ? 355 : 390;
    runT = clamp(runT, 170, 600);
    const runEasy = runT * 1.22;
    // swim
    let css = null;
    if (pr.swimSkill === 'none') { /* a test result makes no sense before the athlete can swim crawl */ }
    else if (pr.css && parseTime(pr.css.t400) && parseTime(pr.css.t200)) {
      const a = parseTime(pr.css.t400), b = parseTime(pr.css.t200);
      if (a > b) { const v = (a - b) / 2; if (v > 55 && v < 240) css = v; }
    } else if (pr.css && parseTime(pr.css.pace100)) {
      const v = parseTime(pr.css.pace100); if (v > 55 && v < 240) css = v;
    }
    const skill = pr.swimSkill || 'lt400';
    const swimEasy = css ? css + 10 : { none: 200, lt400: 160, '400-1500': 132, '1500+': 112 }[skill];
    // FTP
    const ftp = lab.bikeLt2W || (pr.ftp && +pr.ftp >= 60 && +pr.ftp <= 500 ? +pr.ftp : null);
    // current hours
    const h0calc = (swimKm * 10 * swimEasy) / 3600 + bikeH + (runKm * runEasy) / 3600;
    // the athlete's own answer for total weekly hours wins over the estimate from km/hours per sport
    // (it may include strength or other training, but cannot be far above what the per-sport numbers say)
    const h0 = pr.currentH != null && pr.currentH !== '' && +pr.currentH > 0 ? clamp(+pr.currentH, 0, Math.min(35, Math.max(h0calc * 1.5, h0calc + 3))) : h0calc;
    const hrsLvl = h0 >= 10 ? 3 : h0 >= 7 ? 2 : h0 >= 4 ? 1 : 0;
    let level = (exp >= 2 && h0 >= 7) || (exp >= 3 && h0 >= 6) ? 'adv' : (exp >= 1 && h0 >= 4) || h0 >= 6 ? 'int' : 'beg';
    if (skill === 'none' && level === 'adv') level = 'int';
    const li = LEVELS.indexOf(level);
    const age = pr.age || '18-39';
    const health = !!pr.healthFlag;
    const conservative = pr.injury === 'current' || health || age === '60+' || !!pr.conservative;
    const loadRun = age === '50-59' || age === '60+' || conservative ? 2 : 3; // loading weeks before a deload
    const rate = conservative ? 0.07 : 0.1, abs = conservative ? 0.3 : 0.4;
    const hoursMax = clamp(+pr.hoursMax || 8, 2, 30);
    // peak: the usual range for the distance and level, but an athlete who already trains more
    // keeps (and slowly extends) their own volume, up to their weekly time and a sane ceiling per distance
    // open mode: no distance target; each block grows a little above what the athlete does now
    // (+5 % per 4 weeks of block, at least +0.5 h; conservative profiles 70 % of that)
    const blockGrow = open ? 0.05 * (([4, 8, 12].includes(+pr.blockWeeks) ? +pr.blockWeeks : 8) / 4) * (conservative ? 0.7 : 1) : 0;
    const peakT = open
      ? Math.min(hoursMax, D.maxH, Math.max(h0 * (1 + blockGrow), h0 + (conservative ? 0.35 : 0.5), 2))
      : Math.min(hoursMax, D.maxH, Math.max(D.peak[li] * (conservative ? 0.9 : 1), h0 * (conservative ? 1 : 1.1)));
    // longest recent sessions
    const longRide0 = pr.longRideH != null && pr.longRideH !== '' ? Math.max(0, +pr.longRideH * 60) : bikeH * 60 * 0.45;
    const longRun0 = pr.longRunKm != null && pr.longRunKm !== '' ? Math.max(0, (+pr.longRunKm * runEasy) / 60) : (runKm * 0.35 * runEasy) / 60;
    const longSwim0 = pr.longSwimM != null && pr.longSwimM !== '' ? Math.max(0, +pr.longSwimM) : Math.max(swimKm * 1000 * 0.45, { none: 50, lt400: 300, '400-1500': 800, '1500+': 1500 }[skill]);
    const runWalk = runKm < 6 && longRun0 < 25;
    const days = [...new Set((pr.days || []).map(Number).filter((d) => d >= 0 && d < 7))].sort();
    let longBikeDay = pr.longBikeDay != null && days.includes(+pr.longBikeDay) ? +pr.longBikeDay : days.includes(5) ? 5 : days[days.length - 2] ?? days[0];
    let longRunDay = pr.longRunDay != null && days.includes(+pr.longRunDay) && +pr.longRunDay !== longBikeDay ? +pr.longRunDay : days.includes(6) && longBikeDay !== 6 ? 6 : days.filter((d) => d !== longBikeDay).slice(-1)[0];
    const allowDoubles = level === 'adv' && !!pr.doubles && hoursMax >= 7;
    const P = {
      pr, D, dist: pr.dist, exp, level, li, startDate, raceDate, raceWeek: mondayOf(raceDate), open, blockWeeks, blockNo: Math.max(1, +pr.blockNo || 1),
      lab, runT, runTested, runEasy, css, swimEasy, skill, swimWeak: skill === 'none' || skill === 'lt400', ftp, powerAvail: !!pr.power || !!ftp,
      lthr: pr.lthr && +pr.lthr > 100 && +pr.lthr < 215 ? +pr.lthr : null, maxHr: pr.maxHr && +pr.maxHr > 120 && +pr.maxHr < 230 ? +pr.maxHr : null,
      weightKg: +pr.weightKg > 30 && +pr.weightKg < 200 ? +pr.weightKg : 75, h0, hrsLvl, age, conservative, health, injury: pr.injury || 'none',
      loadRun, rate, abs, hoursMax, peakT, longRide0, longRun0, longSwim0, runWalk, days, longBikeDay, longRunDay,
      doubleDays: allowDoubles ? [...new Set((pr.doubleDays || []).map(Number))].filter((d) => days.includes(d)) : [],
      allowDoubles, poolDays: (pr.poolDays || []).map(Number).filter((d) => days.includes(d)), trainer: !!pr.trainer, strengthN: [0, 1, 2].includes(+pr.strengthN) ? +pr.strengthN : pr.strength === false ? 0 : 2, strEquip: STR_EQUIP.includes(pr.strEquip) ? pr.strEquip : 'none', strExp: STR_EXP.includes(pr.strExp) ? pr.strExp : 'new',
      course: COURSE[pr.course] ? pr.course : 'rolling', targetTime: parseTime(pr.targetTime),
    };
    P.zones = zones(P);
    P.race = predict(P);
    return P;
  }

  // ---------- phase layout ----------
  function layout(N, D, open, blockNo) {
    if (open) {
      // a block: endurance first, then more quality; later blocks start with more quality
      const ph = new Array(N).fill('build');
      const nBase = blockNo > 1 ? Math.floor(N / 4) : Math.ceil(N / 2);
      for (let i = 0; i < nBase; i++) ph[i] = 'base';
      return { ph, taperF: [] };
    }
    const ph = new Array(N).fill('base');
    ph[N - 1] = 'race';
    const tap = Math.min(D.taper.length, Math.max(0, N - 2));
    for (let i = 0; i < tap; i++) ph[N - 2 - i] = 'taper';
    let M = N - 1 - tap;
    let prep = 0;
    if (M > D.ideal) { prep = M - D.ideal; M = D.ideal; }
    const peak = M >= 1 ? Math.max(1, Math.round(M * 0.25)) : 0;
    const build = Math.min(M - peak, Math.round(M * 0.35));
    const base = M - peak - build;
    let i = 0;
    for (let k = 0; k < prep; k++) ph[i++] = 'prep';
    for (let k = 0; k < base; k++) ph[i++] = 'base';
    for (let k = 0; k < build; k++) ph[i++] = 'build';
    for (let k = 0; k < peak; k++) ph[i++] = 'peak';
    return { ph, taperF: D.taper.slice(D.taper.length - tap) };
  }

  // ---------- events ----------
  function sickDaysIn(events, from, to) {
    const out = new Set();
    for (const e of events || []) {
      if (e.type !== 'sick' || !e.from) continue;
      const a = e.from > from ? e.from : from, b = (e.to || e.from) < to ? e.to || e.from : to;
      for (let d = a; d <= b; d = addD(d, 1)) out.add(d);
    }
    return out;
  }

  // ---------- volume curve ----------
  // Long sessions may take at most this share of the week's time, so the rest of the week stays sane.
  const CAP_RIDE = 0.45, CAP_RUN = 0.25, CAP_SWIM = 0.75;
  const swimShare = (P) => P.D.share.swim + (P.swimWeak ? 0.04 : 0);
  const swimMeters = (P, min) => ((min * 60) / P.swimEasy) * 100 / 1.15; // ~15 % of pool time is rest
  const swimCap = (P, H) => swimMeters(P, H * 60 * swimShare(P) * CAP_SWIM);
  function volumeCurve(P, events, N) {
    const D = P.D, li = P.li, { ph, taperF } = layout(N, D, P.open, P.blockNo);
    const W = [];
    const startH = clamp(P.h0 * (P.conservative ? 0.9 : 1), 1.5, P.peakT * (P.h0 > P.D.peak[P.li] ? 1 : 0.9));
    let peakMult = 1, hold = false, feelCap = null, lastH = null, lastDeload = false; // athlete feedback: 'easy' weeks raise the ceiling a little, 'too much' lowers it
    let lastNormal = null, loads = 0, peakH = 0;
    const volF = clamp(P.peakT / D.peak[li], 1, 1.25); // high-volume athletes ride and swim a bit longer (run stays capped)
    const tgtRide = Math.min(Math.max(D.ride[li], 360), D.ride[li] * (P.conservative ? 0.92 : 1) * volF), tgtRun = D.run[li] * (P.conservative ? 0.92 : 1), tgtSwim = D.swim[li] * volF;
    // open blocks (no race) keep long sessions in a general range: run up to 2 h, ride up to 4.5 h
    const tgtRideO = P.open ? Math.min(tgtRide, 270) : tgtRide, tgtRunO = P.open ? Math.min(tgtRun, 120) : Math.min(tgtRun, 165);
    const stepRide = li === 0 ? 15 : 20, stepRun = (li === 0 || P.runWalk ? 5 : 10) * (P.conservative ? 0.7 : 1), stepSwim = li === 2 ? 300 : 200;
    // progression state = longest done so far (planned)
    let pRide = Math.max(P.longRide0, 30), pRun = Math.max(P.longRun0, 15), pSwim = Math.max(P.longSwim0, 200);
    let maxRide = 0, maxRun = 0, maxSwim = 0, ret = 1, preBreak = null, brkRun = 0, brkMax = 0;
    let lastTrain = -1;
    for (let i = 0; i < N; i++) if (ph[i] !== 'taper' && ph[i] !== 'race') lastTrain = i;
    let ti = 0;
    for (let i = 0; i < N; i++) {
      const monday = addD(P.startDate, 7 * i);
      const sunday = addD(monday, 6);
      const sick = sickDaysIn(events, monday, sunday < P.raceDate ? sunday : addD(P.raceDate, -1));
      const missed = (events || []).some((e) => e.type === 'missed' && +e.week === i);
      const w = { index: i, monday, phase: ph[i], isDeload: false, isTaper: ph[i] === 'taper', isRace: ph[i] === 'race', isReturn: ret < 1, ret, sick: [...sick], missed };
      // phase ceiling rises a little every week inside a phase (no long flat stretches), up to the next phase's level
      const CAPF = { prep: 0.75, base: 0.85, build: 0.95, peak: 1, taper: 1, race: 1 }, NEXT = { prep: 'base', base: 'build', build: 'peak' };
      let capF = P.open ? 1 : CAPF[ph[i]], phProg = 0;
      if (NEXT[ph[i]] && !P.open) {
        let a = i, b = i;
        while (a > 0 && ph[a - 1] === ph[i]) a--;
        while (b < N - 1 && ph[b + 1] === ph[i]) b++;
        phProg = b > a ? (i - a) / (b - a + 1) : 0;
        capF += (CAPF[NEXT[ph[i]]] - capF) * phProg;
      }
      // weekly feedback from the previous week
      for (const e of events || []) if (e.type === 'feel' && +e.week === i - 1) {
        if (+e.v > 0) peakMult = Math.min(1.2, peakMult + 0.05);
        else if (+e.v < 0) { peakMult = Math.max(0.7, peakMult - 0.1); if (lastNormal != null) lastNormal *= 0.9; hold = true; if (!lastDeload) feelCap = lastH; }
      }
      const peakEff = Math.min(P.hoursMax, P.D.maxH, P.peakT * peakMult);
      // never force an athlete below what they already handle (prep/base caps), only up to the peak
      let cap = Math.min(peakEff, Math.max(peakEff * capF, Math.min(startH * Math.max(1, peakMult), peakEff)));
      // open block: the ceiling rises evenly over the whole block instead of being reached in week 3
      if (P.open) cap = Math.min(peakEff, Math.max(startH * Math.max(1, peakMult), startH + (peakEff - startH) * Math.min(1, (i + 1) / Math.max(1, N - 1))));
      if (w.isRace) {
        w.H = Math.max(1, peakH * D.raceWeekF) * Math.min(1, ret);
        w.ride = 0; w.run = 0; w.swim = 0;
      } else if (w.isTaper) {
        const f = taperF[ti++] * Math.min(1, ret + 0.1);
        w.H = peakH * f;
        w.ride = Math.min(maxRide * (f + 0.05), w.H * 60 * CAP_RIDE);
        w.run = Math.min(maxRun * f, w.H * 60 * CAP_RUN);
        w.swim = Math.min(maxSwim * Math.min(1, f + 0.1), swimCap(P, w.H));
        w.taperF = f;
      } else if (ret < 1) {
        const base = preBreak || startH;
        w.H = Math.min(base * ret, cap);
        w.ride = Math.min(pRide * ret, w.H * 60 * CAP_RIDE, tgtRideO);
        w.run = Math.min(pRun * ret, w.H * 60 * CAP_RUN, tgtRunO);
        w.swim = Math.min(pSwim * ret, tgtSwim, swimCap(P, w.H));
        lastNormal = w.H;
      } else {
        const wantDeload = (loads >= P.loadRun && i !== lastTrain && i > 0 && lastNormal != null && !(P.open && i === N - 2)) || (P.open && N >= 4 && i === N - 1 && lastNormal != null);
        if (wantDeload) {
          w.isDeload = true; loads = 0;
          w.H = lastNormal * 0.65;
          w.ride = Math.min(pRide * 0.7, tgtRideO * 0.8, w.H * 60 * CAP_RIDE); w.run = Math.min(pRun * 0.7, tgtRunO * 0.8, w.H * 60 * CAP_RUN); w.swim = Math.min(pSwim * 0.75, swimCap(P, w.H));
        } else {
          const grow = lastNormal == null ? startH : hold ? lastNormal : lastNormal + Math.max(lastNormal * P.rate, P.abs);
          hold = false;
          w.H = Math.min(cap, grow);
          if (lastNormal != null && w.H < lastNormal && lastNormal <= cap) w.H = lastNormal;
          // long sessions progress from the athlete's recent longest, capped by a share of the week
          const prepF = ph[i] === 'prep' ? 0.75 + 0.15 * phProg : 1;
          const nRide = Math.min(tgtRideO * prepF, lastNormal == null ? Math.max(pRide + stepRide * 0.5, 45) : pRide + stepRide);
          const nRun = Math.min(tgtRunO * prepF, lastNormal == null ? Math.max(pRun + stepRun * 0.5, 20) : pRun + stepRun);
          const nSwim = Math.min(tgtSwim, lastNormal == null ? Math.max(pSwim + 100, P.skill === 'none' ? 200 : 400) : pSwim + stepSwim);
          w.ride = Math.min(nRide, w.H * 60 * CAP_RIDE);
          w.run = Math.min(nRun, w.H * 60 * CAP_RUN);
          w.swim = Math.min(nSwim, swimCap(P, w.H));
          pRide = Math.max(pRide, w.ride); pRun = Math.max(pRun, w.run); pSwim = Math.max(pSwim, Math.min(w.swim, P.skill === 'none' ? 1500 : 9e9));
          lastNormal = w.H; loads++;
        }
      }
      // 'too much' last week: this week is not bigger than last week, whatever the curve says
      if (feelCap != null && !w.isRace && !w.isTaper && w.H > feelCap) {
        w.H = feelCap;
        w.ride = Math.min(w.ride, w.H * 60 * CAP_RIDE); w.run = Math.min(w.run, w.H * 60 * CAP_RUN); w.swim = Math.min(w.swim, swimCap(P, w.H));
        if (!w.isDeload && ret >= 1) lastNormal = w.H;
      }
      feelCap = null; lastH = w.H; lastDeload = w.isDeload;
      peakH = Math.max(peakH, w.isRace || w.isTaper ? 0 : w.H);
      if (!w.isRace) { maxRide = Math.max(maxRide, w.ride); maxRun = Math.max(maxRun, w.run); maxSwim = Math.max(maxSwim, w.swim); }
      // break handling: progression pauses; volume comes back gradually (+15 % of pre-break per week)
      const lost = missed ? 7 : sick.size;
      if (lost > 0 && !w.isRace) {
        if (ret >= 1) preBreak = lastNormal || startH;
        ret = missed && !sick.size ? 0.8 : lost <= 3 ? 0.85 : lost <= 7 ? 0.7 : lost <= 14 ? 0.6 : 0.5;
        // several break weeks in a row: start lower (each extra week −10 %, at least 40 %)
        brkRun++; brkMax = Math.max(brkMax, brkRun);
        if (brkRun > 1) ret = Math.max(0.4, Math.min(ret, 0.8 - 0.1 * (brkRun - 1)));
        loads = 0;
      } else if (ret < 1) {
        brkRun = 0;
        ret = Math.min(1, ret + 0.15);
        // back to normal progression, but never more than one normal step above the last return week
        if (ret >= 1) { lastNormal = Math.min(preBreak, w.H * (1 + P.rate)); preBreak = null; }
      }
      w.status = missed ? 'missed' : sick.size >= 7 ? 'sick' : 'normal';
      W.push(w);
    }
    return { W, peakH, maxRide, maxRun, maxSwim, startH, brkMax };
  }

  function feasible(P, N) {
    const c = volumeCurve(P, [], N), D = P.D;
    return { ok: c.peakH >= D.minPeak - 1e-6 && c.maxRide >= D.minRide - 1e-6 && c.maxRun >= D.minRun - 1e-6 && c.maxSwim >= D.minSwim - 1e-6, c };
  }

  // ---------- warnings ----------
  function warnings(P, N, curve) {
    const D = P.D, out = [];
    const add = (level, code, title, text) => out.push({ level, code, title, text });
    if (P.open) {
      if (P.days.length < 3) add('critical', 'days', 'Málo tréninkových dnů', 'Na trénink všech tří sportů potřebuješ aspoň 3 dny v týdnu.');
      if (P.injury === 'current') add('warn', 'injury', 'Teď tě něco bolí', 'Plán je opatrnější. Než začneš, nech si bolest zkontrolovat (lékař nebo fyzioterapeut). Když se bolest při tréninku zhorší, přestaň.');
      if (P.health) add('warn', 'health', 'Poraď se s lékařem', 'Na některou zdravotní otázku jsi odpověděl(a) ano. Plán je nastavený opatrněji.');
      if (P.skill === 'none') add('warn', 'swim-basic', 'Plavání je tvoje priorita', 'Plán přidává techniku a kratší úseky s pauzami. Pár lekcí s trenérem plavání ušetří měsíce.');
      if (P.runWalk) add('info', 'run-walk', 'Běh začíná s chůzí', 'Zatím běháš málo, proto první běhy střídají běh a chůzi. Šetří to šlachy a kosti, které si zvykají pomaleji než srdce.');
      if (!P.css || !P.ftp && P.powerAvail || !P.runTested) add('info', 'tests', 'Zóny zpřesní testy', 'Dokud nemáš výsledky testů, trénuj podle pocitu (RPE). Testy jsou přímo v plánu, výsledky můžeš kdykoli zadat i v záložce Zóny – tempa a watty se přepočítají.');
      return out;
    }
    if (P.hoursMax < D.minPeak) add('critical', 'hours', 'Na tuhle trať je málo času v týdnu', `Na ${D.label.toLowerCase()} potřebuješ ve vrcholu přípravy aspoň ${num(D.minPeak, 1)} h týdně. Zadal(a) jsi ${num(P.hoursMax, 1)} h.`);
    if (P.days.length < D.minDays) add('critical', 'days', 'Málo tréninkových dnů', `Na ${D.label.toLowerCase()} potřebuješ aspoň ${D.minDays} dny v týdnu, kdy můžeš trénovat.`);
    if (P.skill === 'none' && P.dist !== 'sprint' && N < 16) add('critical', 'swim-skill', 'Nejdřív se potřebuješ naučit plavat kraul', `Na ${D.swimM} m v otevřené vodě nestačí ${N} týdnů, když teď neuplaveš ani 200 m v kuse. Doporučujeme sprint nebo pozdější závod a pár lekcí s trenérem plavání.`);
    else if (P.skill === 'none') add('warn', 'swim-basic', 'Plavání je tvoje priorita', 'Plán přidává techniku a kratší úseky s pauzami. Na sprintu je v pořádku plavat i prsa. Pár lekcí s trenérem plavání ti ušetří spoustu času.');
    if (!out.some((w) => w.level === 'critical') && curve) {
      const miss = [];
      if (curve.peakH < D.minPeak - 1e-6) miss.push(`týdenní objem by stihl vyrůst jen na ${num(curve.peakH, 1)} h (potřeba ${num(D.minPeak, 1)} h)`);
      if (curve.maxRide < D.minRide - 1e-6) miss.push(`nejdelší kolo jen ${dur(r5(curve.maxRide))} (potřeba ${dur(D.minRide)})`);
      if (curve.maxRun < D.minRun - 1e-6) miss.push(`nejdelší běh jen ${dur(r5(curve.maxRun))} (potřeba ${dur(D.minRun)})`);
      if (curve.maxSwim < D.minSwim - 1e-6) miss.push(`nejdelší plavání jen ${meters(r100(curve.maxSwim))} (potřeba ${meters(D.minSwim)})`);
      if (miss.length) add('critical', 'time-short', 'Do závodu je málo času na bezpečnou přípravu', 'Při bezpečném tempu nárůstu (nejvýš asi o 10 % týdně) by ' + miss.join(', ') + '.');
    }
    if (P.days.length >= D.minDays && P.days.length < D.recDays) add('warn', 'days-few', 'Méně dnů, než je ideální', `Na tuhle trať doporučujeme ${D.recDays} tréninkových dnů. Plán to zvládne, ale tréninky budou delší.`);
    if (P.hoursMax < D.peak[P.li] && P.hoursMax >= D.minPeak) add('info', 'hours-capped', 'Objem je omezený tvým časem', `Pro tvoji úroveň by vrchol přípravy měl kolem ${num(D.peak[P.li], 1)} h týdně, plán se drží tvých ${num(P.hoursMax, 1)} h.`);
    if (P.injury === 'current') add('warn', 'injury', 'Teď tě něco bolí', 'Plán je opatrnější. Než začneš, nech si bolest zkontrolovat (lékař nebo fyzioterapeut). Když se bolest při tréninku zhorší, přestaň.');
    if (P.health) add('warn', 'health', 'Poraď se s lékařem', 'Na některou zdravotní otázku jsi odpověděl(a) ano. Plán je nastavený opatrněji.');
    if (P.exp === 0 && P.dist === 'full') add('warn', 'first-full', 'Dlouhý triatlon jako první závod', 'Doporučujeme si nejdřív vyzkoušet kratší triatlon (sprint nebo olympijský) – naučíš se depo, jídlo na trati a rozložení sil.');
    if (P.runWalk) add('info', 'run-walk', 'Běh začíná s chůzí', 'Zatím běháš málo, proto první běhy střídají běh a chůzi. Šetří to šlachy a kosti, které si zvykají pomaleji než srdce.');
    if (P.targetTime && P.race && P.targetTime < P.race.total * 0.95) add('info', 'target-ambitious', 'Cílový čas je ambiciózní', `Podle současné výkonnosti vychází odhad ${hms(P.race.total)}. Tréninková tempa počítáme z tvé současné výkonnosti, ne z cíle – po testech se odhad zpřesní.`);
    if (!P.css || !P.ftp && P.powerAvail || !P.runTested) add('info', 'tests', 'Zóny zpřesní testy', 'Dokud nemáš výsledky testů, trénuj podle pocitu (RPE). Testy jsou přímo v plánu, výsledky můžeš kdykoli zadat i v záložce Zóny – tempa a watty se přepočítají.');
    return out;
  }

  function suggestions(P, N) {
    const out = { laterDate: null, shorter: [] };
    const base = { ...P.pr };
    for (let n = N + 1; n <= 60; n++) {
      if (feasible(P, n).ok && !(P.skill === 'none' && P.dist !== 'sprint' && n < 16)) { out.laterDate = addD(P.startDate, 7 * (n - 1) + dowOf(P.raceDate)); break; }
    }
    for (const k of ['half', 'olympic', 'sprint']) {
      if (k === P.dist || Object.keys(DIST).indexOf(k) >= Object.keys(DIST).indexOf(P.dist)) continue;
      try {
        const Q = params({ ...base, dist: k });
        if (Q.hoursMax < Q.D.minPeak || Q.days.length < Q.D.minDays || (Q.skill === 'none' && k !== 'sprint' && N < 16)) continue;
        if (feasible(Q, N).ok) out.shorter.push(k);
      } catch (e) { /* ignore */ }
    }
    return out;
  }

  // ---------- workout builders ----------
  function step(kind, text, extra) { return Object.assign({ kind, text }, extra || {}); }

  // longest sensible single swim by skill (metres)
  const SWIM_MAX = { none: 1200, lt400: 1600, '400-1500': 3200, '1500+': 4500 };
  function swimWorkout(P, type, m, ctx) {
    const steps = [], weak = P.swimWeak;
    if (type === 'test') {
      steps.push(step('wu', '300 m volně + 4× 50 m stupňovaně', { m: 500 }));
      steps.push(step('main', '400 m na maximum, které vydržíš rovnoměrně – zapiš čas', { m: 400, test: 't400' }));
      steps.push(step('rec', '200 m velmi volně (nebo 5 min pauza)', { m: 200 }));
      steps.push(step('main', '200 m na maximum – zapiš čas', { m: 200, test: 't200' }));
      steps.push(step('cd', '200 m volně', { m: 200 }));
      return { title: 'Plavecký test (CSS)', why: 'Z časů na 400 a 200 m spočítáme tvoje prahové tempo (CSS) a z něj všechna plavecká tempa. Výsledek zadej přímo tady v detailu tréninku.', m: 1500, steps, hard: true, test: 'swim' };
    }
    const minM = weak ? 400 : type === 'css' || type === 'rp' ? 1000 : 700;
    m = Math.min(SWIM_MAX[P.skill] || 4500, Math.max(minM, r100(m)));
    const wu = weak ? 100 : m >= 2000 ? 400 : m >= 1200 ? 300 : 200;
    let cd = m >= 1500 ? 200 : 100;
    const drills = m >= 1500 ? 6 : 4;
    const drillTxt = 'technická cvičení (střídej: splývání s kopáním na boku, „zip“ – prsty po boku, dotyková ručka, jednoruč)';
    steps.push(step('wu', `${wu} m volně (${tgt(P, 'swim', 'Z1')})`, { m: wu }));
    let main = m - wu - cd, title, why, hard = false;
    // n repeats of rep metres that fit into `left`; the remainder goes to the cool-down
    const fit = (left, rep, minRep) => { while (rep > minRep && left < 2 * rep) rep = Math.max(minRep, rep / 2); const n = Math.max(1, Math.floor(left / rep)); return { n, rep }; };
    if (weak) {
      const d = Math.min(Math.floor(main / 2 / 25) * 25, drills * 50);
      steps.push(step('drill', `${d / 25}× 25 m ${drillTxt}, po každém pauza 20–30 s`, { m: d }));
      main -= d;
      const f = fit(main, 50, 25);
      steps.push(step('main', `${f.n}× ${f.rep} m kraul klidně, pauza 30 s (soustřeď se na výdech do vody a dlouhé tempo)`, { m: f.n * f.rep }));
      main -= f.n * f.rep;
      title = 'Plavání – technika a kraul'; why = 'Plavání je hlavně technika. Krátké úseky s pauzami ti pomůžou naučit se kraul bez křeče a zadýchání.';
    } else if (type === 'css' || type === 'rp') {
      hard = true;
      const dtx = type === 'css' ? drillTxt : '25 m orientace dopředu (zvedni oči každých 6 temp) + 25 m volně';
      steps.push(step('drill', `${drills}× 50 m ${dtx}, pauza 15 s`, { m: drills * 50 }));
      main -= drills * 50;
      if (type === 'css') {
        const f = fit(main, m >= 2500 ? 200 : 100, 100);
        steps.push(step('main', `${f.n}× ${f.rep} m prahově (${tgt(P, 'swim', 'Z4')}), pauza ${f.rep >= 200 ? 20 : 15} s`, { m: f.n * f.rep, zone: 'Z4' }));
        main -= f.n * f.rep;
        title = 'Plavání – prahové úseky'; why = 'Úseky kolem prahového tempa (CSS) zvedají rychlost, kterou vydržíš celý závod.';
      } else {
        const f = fit(main, P.dist === 'sprint' ? 200 : P.dist === 'olympic' ? 300 : 400, 100);
        steps.push(step('main', `${f.n}× ${f.rep} m závodním tempem (${tgt(P, 'swim', 'RP')}), pauza 20 s; prvních 50 m každého úseku rychleji jako po startu`, { m: f.n * f.rep, zone: 'RP' }));
        main -= f.n * f.rep;
        title = 'Plavání – závodní tempo'; why = 'Nacvičíš rychlý start, orientaci a rovnoměrné tempo jako v závodě.';
      }
    } else if (type === 'end') {
      const f = fit(main, m >= 3000 ? 1000 : m >= 2000 ? 500 : 300, 100);
      steps.push(step('main', `${f.n}× ${f.rep} m souvisle (${tgt(P, 'swim', 'Z2')}), pauza 30 s; poslední úsek s pull-buoyem nebo v neoprenu`, { m: f.n * f.rep, zone: 'Z2' }));
      main -= f.n * f.rep;
      title = 'Plavání – vytrvalost'; why = 'Delší souvislé úseky tě připraví na celou plaveckou část bez zastavení.';
    } else {
      const d = Math.min(Math.floor(main / 2 / 50) * 50, drills * 50);
      if (d > 0) steps.push(step('drill', `${d / 50}× 50 m ${drillTxt}, pauza 15 s`, { m: d }));
      main -= d;
      const f = fit(main, 100, 50);
      steps.push(step('main', `${f.n}× ${f.rep} m lehce (${tgt(P, 'swim', 'Z2')}), pauza 15 s; každý čtvrtý úsek dýchej na 3 a 5 temp`, { m: f.n * f.rep, zone: 'Z2' }));
      main -= f.n * f.rep;
      title = 'Plavání – technika'; why = 'Klidné plavání s cvičeními. Technika je v plavání nejlevnější zrychlení.';
    }
    cd += Math.max(0, main);
    steps.push(step('cd', `${cd} m volně, klidně znak nebo prsa`, { m: cd }));
    if (ctx && ctx.openWater) steps.push(step('note', 'Pokud můžeš, odplav tenhle trénink na otevřené vodě v neoprenu – vždy s doprovodem a bójkou.'));
    const total = steps.reduce((a, s) => a + (s.m || 0), 0);
    return { title, why, m: total, steps, hard };
  }

  function bikeWorkout(P, type, min, ctx) {
    min = Math.max(30, r5(min));
    const steps = [], indoor = ctx && ctx.indoor;
    const wu = min >= 75 ? 15 : 10, cd = 10;
    let body = min - wu - cd, title, why, hard = false;
    steps.push(step('wu', `${wu} min rozjetí (${tgt(P, 'bike', 'Z1')}), kadence 85–95`, { min: wu }));
    const reps = (work, rest, lo, hi) => clamp(Math.floor((body + rest) / (work + rest)), lo, hi);
    if (type === 'test') {
      steps.length = 0;
      steps.push(step('wu', '20 min rozjetí, z toho 3× 1 min svižně', { min: 20 }));
      steps.push(step('main', '5 min na maximum (vyčistí nohy před testem)', { min: 5 }));
      steps.push(step('rec', '10 min volně', { min: 10 }));
      steps.push(step('main', '20 min na maximum, které vydržíš rovnoměrně – zapiš průměrné watty (a tep)', { min: 20, test: 'ftp' }));
      steps.push(step('cd', '10 min volně', { min: 10 }));
      return { title: 'Cyklistický test (FTP)', why: 'Z průměrného výkonu za 20 minut odhadneme FTP (× 0,95) a z něj zóny. Nejlépe na trenažeru nebo na rovném úseku bez křižovatek.', min: 65, steps, hard: true, test: 'bike' };
    }
    if (type === 'tempo') {
      hard = true;
      const w = body >= 70 ? 20 : body >= 45 ? 15 : 10, n = reps(w, 5, 1, 4);
      steps.push(step('main', `${n}× ${w} min tempo (${tgt(P, 'bike', P.li ? 'SS' : 'Z3')}), mezi tím 5 min volně`, { min: n * w + (n - 1) * 5, zone: P.li ? 'SS' : 'Z3' }));
      body -= n * w + (n - 1) * 5;
      title = 'Kolo – tempo'; why = 'Delší úseky pod prahem budují vytrvalost na vyšší rychlosti.';
    } else if (type === 'thr') {
      hard = true;
      const w = P.li === 2 ? 10 : 8, n = reps(w, 4, 1, 5);
      steps.push(step('main', `${n}× ${w} min prahově (${tgt(P, 'bike', 'Z4')}), mezi tím 4 min volně`, { min: n * w + (n - 1) * 4, zone: 'Z4' }));
      body -= n * w + (n - 1) * 4;
      title = 'Kolo – prahové úseky'; why = 'Prahové úseky zvedají výkon, který udržíš dlouho – základ rychlého kola.';
    } else if (type === 'vo2') {
      hard = true;
      const n = reps(3, 3, 2, 6);
      steps.push(step('main', `${n}× 3 min ostře (${tgt(P, 'bike', 'Z5')}), mezi tím 3 min volně`, { min: n * 6 - 3, zone: 'Z5' }));
      body -= n * 6 - 3;
      title = 'Kolo – krátké intervaly'; why = 'Krátké ostré úseky pro sprint a olympijskou trať, kde se jede blízko prahu.';
    } else if (type === 'rp') {
      hard = true;
      const w = P.dist === 'full' ? 30 : P.dist === 'half' ? 20 : 12, n = reps(w, 5, 1, P.dist === 'full' ? 4 : 3);
      steps.push(step('main', `${n}× ${w} min závodním výkonem (${tgt(P, 'bike', 'RP')}), mezi tím 5 min volně; v aero pozici, pij a jez jako v závodě`, { min: n * w + (n - 1) * 5, zone: 'RP' }));
      body -= n * w + (n - 1) * 5;
      title = 'Kolo – závodní tempo'; why = 'Naučíš se, jak má závodní výkon „chutnat“, a nacvičíš pití a jídlo v aero pozici.';
    } else if (type === 'openers') {
      steps.push(step('main', `3× 1 min svižně (${tgt(P, 'bike', 'Z4')}), mezi tím 2 min volně`, { min: 8 }));
      body -= 8;
      title = 'Kolo – aktivace'; why = 'Krátké probuzení nohou před závodem. Neunav se.';
    } else if (type === 'long') {
      const rp = ctx && ctx.rpBlocks;
      if (rp) {
        const w = P.dist === 'full' ? 40 : 25, n = clamp(Math.floor((body * 0.45) / w), 1, 3);
        steps.push(step('main', `${dur(body - n * w)} vytrvalostně (${tgt(P, 'bike', 'Z2')}), do toho ${n}× ${w} min závodním výkonem (${tgt(P, 'bike', 'RP')}) ve druhé polovině`, { min: body, zone: 'Z2' }));
      } else steps.push(step('main', `${dur(body)} vytrvalostně (${tgt(P, 'bike', 'Z2')})`, { min: body, zone: 'Z2' }));
      body = 0;
      title = 'Dlouhé kolo'; why = 'Hlavní trénink týdne pro vytrvalost. Jeď klidně – tohle tempo máš vydržet celý závod.';
    } else {
      steps.push(step('main', `${dur(body)} vytrvalostně (${tgt(P, 'bike', 'Z2')}); každých 10 min 1 min vysoká kadence 100+`, { min: body, zone: 'Z2' }));
      body = 0;
      title = 'Kolo – vytrvalost'; why = 'Klidná jízda staví aerobní základ a šetří síly na klíčové tréninky.';
    }
    if (body > 0) steps.push(step('main', `${body} min volně (${tgt(P, 'bike', 'Z2')})`, { min: body, zone: 'Z2' }));
    steps.push(step('cd', `${cd} min vyjetí (${tgt(P, 'bike', 'Z1')})`, { min: cd }));
    if (indoor) steps.push(step('note', 'V zimě klidně na trenažeru – hodina na trenažeru je zhruba jako 1 h 15 min venku, nemusíš ji prodlužovat.'));
    return { title, why, min, steps, hard };
  }

  function runWorkout(P, type, min, ctx) {
    min = Math.max(15, r5(min));
    const steps = [];
    let title, why, hard = false;
    if (type === 'runwalk') {
      const wk = ctx ? ctx.week : 0, runSeg = Math.min(10, 2 + wk), walk = 1;
      const n = Math.max(3, Math.floor((min - 5) / (runSeg + walk)));
      steps.push(step('wu', '5 min svižná chůze', { min: 5 }));
      steps.push(step('main', `${n}× (${runSeg} min běh ${tgt(P, 'run', 'Z2')} + ${walk} min chůze)`, { min: n * (runSeg + walk), zone: 'Z2' }));
      return { title: 'Běh s chůzí', why: 'Střídání běhu a chůze dá šlachám a kostem čas zvyknout si na nárazy. Každý týden se běh prodlouží.', min: 5 + n * (runSeg + walk), steps, hard: false, km: (n * runSeg * 60) / P.zones.run.Z2[1] };
    }
    if (type === 'test') {
      steps.push(step('wu', '15 min výklus + 3× 20 s rovinka', { min: 15 }));
      steps.push(step('main', '30 min na maximum, které vydržíš rovnoměrně – zapiš vzdálenost (a průměrný tep posledních 20 min)', { min: 30, test: 'run' }));
      steps.push(step('cd', '10 min vyklusání', { min: 10 }));
      return { title: 'Běžecký test 30 min', why: 'Ze vzdálenosti za 30 minut spočítáme prahové tempo, z průměrného tepu posledních 20 minut prahový tep.', min: 55, steps, hard: true, test: 'run' };
    }
    const wu = min >= 50 ? 15 : 10, cd = min >= 45 ? 10 : 5;
    let body = min - wu - cd;
    const easyWu = () => steps.push(step('wu', `${wu} min výklus (${tgt(P, 'run', 'Z2')})`, { min: wu }));
    if (type === 'thr') {
      hard = true; easyWu();
      const w = P.li === 2 ? 8 : 6, n = clamp(Math.floor((body + 2) / (w + 2)), 1, 5);
      steps.push(step('main', `${n}× ${w} min prahově (${tgt(P, 'run', 'Z4')}), mezi tím 2 min klus`, { min: n * w + (n - 1) * 2, zone: 'Z4' }));
      body -= n * w + (n - 1) * 2;
      title = 'Běh – prahové úseky'; why = 'Prahové úseky zvedají tempo, které udržíš dlouho, a přitom moc neunaví.';
    } else if (type === 'int') {
      hard = true; easyWu();
      const n = clamp(Math.floor((body + 2) / 5), 2, 7);
      steps.push(step('main', `${n}× 3 min ostře (${tgt(P, 'run', 'Z5')}), mezi tím 2 min klus`, { min: n * 5 - 2, zone: 'Z5' }));
      body -= n * 5 - 2;
      title = 'Běh – intervaly'; why = 'Krátké rychlé úseky pro sprint a olympijskou trať.';
    } else if (type === 'rp') {
      hard = true; easyWu();
      const w = P.dist === 'full' || P.dist === 'half' ? 15 : 8, n = clamp(Math.floor((body + 3) / (w + 3)), 1, 4);
      steps.push(step('main', `${n}× ${w} min závodním tempem (${tgt(P, 'run', 'RP')}), mezi tím 3 min klus`, { min: n * w + (n - 1) * 3, zone: 'RP' }));
      body -= n * w + (n - 1) * 3;
      title = 'Běh – závodní tempo'; why = 'Závodní tempo po krocích: naučíš se ho trefit i s únavou.';
    } else if (type === 'openers') {
      easyWu();
      steps.push(step('main', `4× 1 min závodním tempem (${tgt(P, 'run', 'RP')}), mezi tím 1 min klus`, { min: 7 }));
      body -= 7;
      title = 'Běh – aktivace'; why = 'Krátké probuzení před závodem.';
    } else if (type === 'long') {
      steps.push(step('main', `${dur(min)} souvisle (${tgt(P, 'run', 'Z2')}); každých 30 min se napij${min >= 75 ? ', od 60. minuty něco sněz' : ''}`, { min, zone: 'Z2' }));
      return { title: 'Dlouhý běh', why: 'Vytrvalost a odolnost nohou. Tempo drž klidné, i když máš sílu na víc.', min, steps, hard: false, km: min * 60 / ((P.zones.run.Z2[0] + P.zones.run.Z2[1]) / 2) };
    } else {
      steps.push(step('main', `${dur(min)} lehce (${tgt(P, 'run', 'Z2')})` + (ctx && ctx.strides ? '; na konci 5× 20 s rovinka (svižně, uvolněně), mezi tím chůze' : ''), { min, zone: 'Z2' }));
      return { title: 'Běh – lehký', why: 'Lehký běh: objem bez velké únavy. Když nevíš, běž pomaleji.', min, steps, hard: false, km: min * 60 / ((P.zones.run.Z2[0] + P.zones.run.Z2[1]) / 2) };
    }
    if (body > 0) steps.push(step('main', `${body} min lehce (${tgt(P, 'run', 'Z2')})`, { min: body, zone: 'Z2' }));
    steps.push(step('cd', `${cd} min vyklusání`, { min: cd }));
    const km = min * 60 / (P.zones.run.T * 1.12);
    return { title, why, min, steps, hard, km };
  }

  // ---------- strength training ----------
  // Exercise choice by equipment and strength experience; load as a safe starting range (fraction of body
  // weight, rounded to real dumbbell / plate steps) plus reps in reserve. The app adjusts the next suggestion
  // from what the athlete logged (weight + how it felt).
  const STR_EQUIP = ['none', 'bands', 'dumbbells', 'gym'];
  const STR_EXP = ['new', 'some', 'regular'];
  // load: [lo, hi] fraction of body weight per exp level; unit: 'db' (per dumbbell), 'db1' (one dumbbell), 'bar', 'stack'
  const EX = {
    'bw-squat': { name: 'Dřep s vlastní vahou', fig: 'squat', kind: 'bw', cues: ['Chodidla na šířku ramen, špičky mírně ven.', 'Sedni dozadu a dolů, kolena jdou směrem nad špičky.', 'Záda rovná, celé chodidlo na zemi. Nahoru přes paty.'] },
    'band-squat': { name: 'Dřep s gumou', fig: 'squat', kind: 'band', cues: ['Stoupni si na gumu, konce drž u ramen.', 'Sedni dozadu a dolů, kolena nad špičky.', 'Nahoru plynule, nahoře zatni hýždě.'] },
    'goblet-squat': { name: 'Goblet dřep s činkou', fig: 'squat', kind: 'kg', unit: 'db1', load: [[0.12, 0.18], [0.2, 0.28], [0.28, 0.38]], max: 32, cues: ['Jednoručku nebo kettlebell drž svisle u hrudníku.', 'Sedni mezi kolena, lokty jdou dovnitř kolen.', 'Hrudník nahoru, záda rovná, paty na zemi.'] },
    'back-squat': { name: 'Dřep s osou na zádech', fig: 'squat', kind: 'kg', unit: 'bar', load: [[0.45, 0.6], [0.55, 0.75], [0.7, 0.95]], max: 140, cues: ['Osa na horní části zad, ne na krku. Cvič ve stojanu s jistícími tyčemi.', 'Nádech, zpevni břicho, sedni dolů pod kontrolou.', 'Kolena nad špičky, záda neutrální, nahoru přes celé chodidlo.'] },
    'sl-rdl-bw': { name: 'Jednonohý mrtvý tah bez zátěže', fig: 'hinge', kind: 'bw', cues: ['Stůj na jedné noze, koleno lehce pokrčené.', 'Předkloň se z kyčle, druhá noha jde dozadu jako páka.', 'Záda rovná, boky ve stejné výšce. Zpátky přes hýždě.'] },
    'band-rdl': { name: 'Mrtvý tah s gumou', fig: 'hinge', kind: 'band', cues: ['Guma pod chodidly, konce v rukou.', 'Zasuň boky dozadu, kolena jen lehce pokrčená, záda rovná.', 'Nahoru tahem z hýždí, nezakláněj se.'] },
    'db-rdl': { name: 'Rumunský mrtvý tah s jednoručkami', fig: 'hinge', kind: 'kg', unit: 'db', load: [[0.1, 0.14], [0.14, 0.2], [0.2, 0.28]], max: 40, cues: ['Činky drž před stehny, kolena lehce pokrčená.', 'Zasuň boky dozadu, činky jedou těsně podél nohou.', 'Jdi jen tak hluboko, dokud jsou záda rovná. Nahoru tahem z hýždí.'] },
    'bb-rdl': { name: 'Rumunský mrtvý tah s osou', fig: 'hinge', kind: 'kg', unit: 'bar', load: [[0.4, 0.5], [0.55, 0.75], [0.75, 1.0]], max: 160, cues: ['Osa v rukou na šířku ramen, kolena lehce pokrčená.', 'Boky dozadu, osa jede těsně po stehnech.', 'Záda rovná po celou dobu, nahoře nezakláněj.'] },
    'rev-lunge': { name: 'Výpad vzad', fig: 'lunge', kind: 'bw', cues: ['Krok dozadu, zadní koleno jde skoro k zemi.', 'Přední koleno nad kotníkem, trup vzpřímený.', 'Odraz přes patu přední nohy zpátky do stoje.'] },
    'db-rev-lunge': { name: 'Výpad vzad s jednoručkami', fig: 'lunge', kind: 'kg', unit: 'db', load: [[0.05, 0.08], [0.08, 0.12], [0.12, 0.18]], max: 30, cues: ['Činky drž podél těla.', 'Krok dozadu, zadní koleno skoro k zemi, trup vzpřímený.', 'Zpátky přes patu přední nohy.'] },
    'db-split-squat': { name: 'Bulharský dřep s jednoručkami', fig: 'lunge', kind: 'kg', unit: 'db', load: [[0.04, 0.06], [0.07, 0.11], [0.11, 0.16]], max: 30, cues: ['Zadní noha nártem na lavičce, přední asi o krok vpředu.', 'Klesni rovně dolů, přední koleno nad špičkou.', 'Většinu váhy nes na přední noze.'] },
    'sl-bridge': { name: 'Most na jedné noze', fig: 'bridge', kind: 'bw', cues: ['Leh na zádech, jedna noha pokrčená, druhá natažená.', 'Zvedni boky, až je tělo od ramen po koleno v jedné linii.', 'Nahoře na chvíli zatni hýždě, pánev nepadá do strany.'] },
    'hip-thrust': { name: 'Hip thrust s činkou', fig: 'bridge', kind: 'kg', unit: 'db1', load: [[0.15, 0.22], [0.22, 0.35], [0.35, 0.5]], max: 40, cues: ['Lopatky na lavičce, činka na pánvi (podlož ručníkem).', 'Zvedni boky do roviny, brada k hrudníku.', 'Nahoře zatni hýždě, nezakláněj se v bedrech.'] },
    'prone-ytw': { name: 'Y-T-W v lehu na břiše', fig: 'ytw', kind: 'bw', cues: ['Leh na břiše, čelo těsně nad zemí.', 'Zvedni paže do tvaru Y, pak T, pak W – vždy palce nahoru.', 'Stahuj lopatky k sobě a dolů, ne ramena k uším.'] },
    'band-row': { name: 'Přítah gumy', fig: 'row', kind: 'band', cues: ['Gumu uvaž ve výšce hrudníku, stůj vzpřímeně.', 'Přitáhni lokty k bokům, lopatky k sobě.', 'Pomalu zpátky, ramena dole.'] },
    'db-row': { name: 'Přítah jednoručky v předklonu', fig: 'row', kind: 'kg', unit: 'db1', load: [[0.12, 0.16], [0.16, 0.24], [0.24, 0.32]], max: 40, cues: ['Opři se rukou a kolenem o lavičku, záda rovná.', 'Přitáhni činku k boku, loket podél těla.', 'Pomalu dolů, rameno nepadá.'] },
    'cable-row': { name: 'Přítah kladky vsedě', fig: 'row', kind: 'kg', unit: 'stack', load: [[0.3, 0.4], [0.4, 0.55], [0.55, 0.7]], max: 120, cues: ['Seď vzpřímeně, kolena lehce pokrčená.', 'Přitáhni madlo k břichu, lopatky k sobě.', 'Zpátky pomalu, trup se nehoupe.'] },
    pushup: { name: 'Kliky', fig: 'pushup', kind: 'bw', cues: ['Ruce pod rameny, tělo v jedné linii (začátečníci na kolenou nebo o stůl).', 'Lokty šikmo dozadu, hrudník k zemi.', 'Zpevněné břicho, boky nepadají.'] },
    'db-floor-press': { name: 'Tlak s jednoručkami v lehu', fig: 'press', kind: 'kg', unit: 'db', load: [[0.08, 0.12], [0.12, 0.18], [0.18, 0.26]], max: 36, cues: ['Leh na zádech (nebo na lavičce), činky nad hrudníkem.', 'Spouštěj lokty šikmo dolů, až se nadloktí dotkne země.', 'Vytlač nahoru, lopatky stažené.'] },
    plank: { name: 'Plank na předloktích', fig: 'plank', kind: 'time', cues: ['Lokty pod rameny, tělo od hlavy po paty rovně.', 'Zatni břicho a hýždě, boky nepadají ani netrčí.', 'Klidně dýchej.'] },
    'side-plank': { name: 'Boční plank', fig: 'sideplank', kind: 'time', cues: ['Loket pod ramenem, nohy na sobě (snazší: spodní koleno na zemi).', 'Zvedni boky do roviny.', 'Hlava v prodloužení páteře.'] },
    deadbug: { name: 'Mrtvý brouk', fig: 'deadbug', kind: 'reps', cues: ['Leh na zádech, ruce ke stropu, kolena nad boky.', 'Pomalu natáhni opačnou ruku a nohu, bedra drž přitisknutá k zemi.', 'Vrať se a vystřídej strany.'] },
    'bird-dog': { name: 'Bird dog (ptakopes)', fig: 'birddog', kind: 'reps', cues: ['Na všech čtyřech, ruce pod rameny, kolena pod boky.', 'Natáhni opačnou ruku a nohu do roviny.', 'Pánev se nekroutí, vydrž 2 s a vystřídej.'] },
    pallof: { name: 'Pallof press', fig: 'pallof', kind: 'band', cues: ['Guma nebo kladka z boku ve výšce hrudníku.', 'Vytlač ruce před sebe a odolej tahu do strany.', 'Trup se neotáčí, vydrž 2 s, pomalu zpátky.'] },
    'calf-raise': { name: 'Výpony na jedné noze', fig: 'calf', kind: 'bw', cues: ['Stůj na jedné noze na schodu, pata přes hranu.', 'Pomalu dolů pod úroveň schodu, pak nahoru na špičku.', 'Drž se zábradlí kvůli rovnováze.'] },
    'db-calf-raise': { name: 'Výpony na jedné noze s jednoručkou', fig: 'calf', kind: 'kg', unit: 'db1', load: [[0.05, 0.08], [0.08, 0.12], [0.12, 0.2]], max: 32, cues: ['Činka v ruce na straně pracující nohy, druhou rukou se drž.', 'Pomalu dolů pod úroveň schodu, pak nahoru na špičku.', 'Plný rozsah, bez houpání.'] },
  };
  function strPick(eq, ex) {
    const e = STR_EQUIP.indexOf(eq), x = STR_EXP.indexOf(ex);
    const W = e >= 2; // dumbbells or gym
    return {
      A: [
        e === 0 ? 'bw-squat' : e === 1 ? 'band-squat' : eq === 'gym' && x === 2 ? 'back-squat' : 'goblet-squat',
        e === 0 ? 'sl-rdl-bw' : e === 1 ? 'band-rdl' : eq === 'gym' && x >= 1 ? 'bb-rdl' : 'db-rdl',
        e === 0 ? 'prone-ytw' : e === 1 ? 'band-row' : eq === 'gym' ? 'cable-row' : 'db-row',
        'plank',
        W && x >= 1 ? 'db-calf-raise' : 'calf-raise',
      ],
      B: [
        W ? (x >= 1 ? 'db-split-squat' : 'db-rev-lunge') : 'rev-lunge',
        W && x >= 1 ? 'hip-thrust' : 'sl-bridge',
        W ? 'db-floor-press' : 'pushup',
        'deadbug',
        e === 1 || eq === 'gym' ? 'pallof' : 'bird-dog',
        'side-plank',
      ],
    };
  }
  const SIDE = new Set(['rev-lunge', 'db-rev-lunge', 'db-split-squat', 'sl-bridge', 'sl-rdl-bw', 'db-row', 'pallof']);
  const STEP = { db: 2, db1: 2, bar: 2.5, stack: 5 };
  function strLoad(P, key, mult) {
    const E = EX[key];
    if (E.kind !== 'kg') return null;
    const x = Math.max(0, STR_EXP.indexOf(P.strExp) - (P.conservative ? 1 : 0));
    const st = STEP[E.unit], minW = E.unit === 'bar' ? 20 : st;
    const rnd = (v) => Math.min(E.max, Math.max(minW, Math.round(v / st) * st));
    const [a, b] = E.load[x];
    const lo = rnd(a * P.weightKg * mult), hi = Math.max(lo, rnd(b * P.weightKg * mult));
    return { lo, hi, unit: E.unit };
  }
  function strengthWorkout(P, w, nth, around) {
    const ex = P.strExp, x = STR_EXP.indexOf(ex);
    const ph = w.isTaper ? 'taper' : w.phase;
    const kindA = nth % 2 === 0;
    const list = strPick(P.strEquip, ex)[kindA ? 'A' : 'B'];
    // sets x reps and reps in reserve by phase: endurance-strength base, heavier build, maintenance near the race
    const S = ph === 'build' ? { sets: 3, reps: x === 0 ? '8–10' : '6–8', rir: x === 0 ? 3 : 2, mult: 1.1 }
      : ph === 'peak' ? { sets: 2, reps: '6', rir: 3, mult: 1.05 }
      : ph === 'taper' ? { sets: 2, reps: '5', rir: 4, mult: 0.85 }
      : { sets: x === 0 ? 2 : 3, reps: '10–12', rir: x === 0 ? 4 : 3, mult: 1 };
    let sets = S.sets, rir = S.rir + (P.conservative ? 1 : 0);
    if (w.isDeload) { sets = Math.max(1, sets - 1); rir += 1; }
    // adapt to the sessions around it: before a key or long session (or right after a long one) keep it lighter,
    // so the legs are fresh for the session that matters; on an easy stretch it can be a full session
    const A = around || {};
    const light = !!(A.nextKey || A.nextLong || A.prevLong || A.sameLong);
    let mLoad = w.isDeload ? 0.9 : 1;
    if (light) { sets = Math.max(w.isDeload ? 1 : 2, sets - 1); rir += 1; mLoad *= 0.9; }
    const exercises = list.map((k) => {
      const E = EX[k];
      let reps = S.reps, setsK = sets;
      if (E.kind === 'time') { reps = k === 'side-plank' ? (x === 0 ? '20 s na stranu' : '30 s na stranu') : x === 0 ? '20–30 s' : '30–45 s'; setsK = Math.min(sets, k === 'side-plank' ? 2 : 3); }
      else if (E.kind === 'reps') { reps = '8 na stranu'; setsK = Math.min(sets, 3); }
      else if (E.kind === 'bw' || E.kind === 'band') reps = ph === 'build' ? (['squat', 'lunge', 'bridge', 'hinge', 'pushup'].includes(E.fig) ? '10–12 (3 s dolů)' : '10–12') : ph === 'peak' || ph === 'taper' ? '8–10' : '12–15';
      if (k === 'calf-raise' || k === 'db-calf-raise') reps = ph === 'build' || ph === 'peak' ? '10–12 na nohu' : '12–15 na nohu';
      if (SIDE.has(k) && !/stranu|nohu/.test(reps)) reps += ' na stranu';
      return { key: k, name: E.name, fig: E.fig, kind: E.kind, sets: setsK, reps, rir: E.kind === 'time' || E.kind === 'reps' ? null : rir, load: strLoad(P, k, S.mult * mLoad), cues: E.cues };
    });
    const min = Math.min(45, 10 + exercises.reduce((a, e) => a + e.sets * (e.kind === 'kg' ? 2.2 : 1.3), 0));
    const unitTxt = { db: 'kg v každé ruce', db1: 'kg', bar: 'kg celkem s osou', stack: 'kg na stroji' };
    const line = (e) => `${e.name}: ${e.sets}× ${e.reps}${e.load ? `, orientačně ${e.load.lo === e.load.hi ? e.load.lo : e.load.lo + '–' + e.load.hi} ${unitTxt[e.load.unit]}` : ''}${e.rir != null ? `, ${e.rir} opakování v záloze` : ''}`;
    return {
      sport: 'strength', type: 'strength', title: `Posilování ${kindA ? 'A' : 'B'} – ${kindA ? 'dřep, tah, záda' : 'jednonož, hýždě, tlak'}`, strLight: light,
      strWhy: light ? (A.nextKey || A.nextLong ? `Lehčí verze: zítra tě čeká ${A.nextLong ? 'dlouhý trénink' : 'klíčový trénink'}, nohy mají přijít čerstvé. O sérii méně, víc opakování v záloze, nikde do vyčerpání.` : 'Lehčí verze: den po dlouhém tréninku. O sérii méně a víc opakování v záloze, ať se tělo stihne zotavit.') : A.sameKey ? 'Plná verze hned po klíčovém tréninku: těžký den zůstane těžký a lehké dny zůstanou lehké. Zítra je klidnější den.' : 'Plná verze: kolem jsou lehčí dny, takže si můžeš dovolit pořádnou práci. Pořád ale nikdy do selhání.',
      min: Math.round(min / 5) * 5, durMin: Math.round(min / 5) * 5, hard: false, exercises, strKind: kindA ? 'A' : 'B',
      why: 'Silné nohy, hýždě, trup a záda drží techniku i v únavě a snižují riziko přetížení. Váhu vol tak, aby ti na konci série zbývala uvedená opakování v záloze – číslo v kg je jen orientační start.',
      steps: [
        step('wu', '5 min rozehřátí (švihadlo, rotoped nebo svižná chůze) + 10 dřepů a 10 výpadů bez zátěže', { min: 5 }),
        ...exercises.map((e) => step('main', line(e), { min: 0 })),
        step('cd', '5 min protažení: kyčle, lýtka, hrudník a ramena', { min: 5 }),
      ],
    };
  }

  // ---------- weekly scheduling ----------
  function trainDaysFor(P, H) {
    // advanced athletes above 15 h a week may use all 7 days, the day after the long run is then recovery (easy swim only)
    const maxDays = P.level === 'beg' ? 5 : P.level === 'adv' && H >= 15 ? 7 : 6;
    let days = [...P.days];
    const dropPref = [(P.longRunDay + 1) % 7, 0, 4, 2, 3, 1, 5, 6];
    for (const d of dropPref) {
      if (days.length <= maxDays) break;
      if (d === P.longBikeDay || d === P.longRunDay) continue;
      days = days.filter((x) => x !== d);
    }
    return days;
  }
  const adj = (a, b) => Math.abs(a - b) === 1 || Math.abs(a - b) === 6;

  function maxDoubles(P, H, w) {
    if (!P.allowDoubles || w.isRace || w.isReturn || w.status !== 'normal') return 0;
    let n = H < 7 ? 0 : H < 9.5 ? 1 : H < 12.5 ? 2 : H < 16 ? 3 : H < 20 ? 4 : 6;
    if (w.isDeload || w.isTaper) n = Math.max(0, n - 1);
    if (w.isTaper && w.taperF < 0.7) n = 0;
    return n;
  }

  function hardPlan(P, w) {
    const ph = w.phase, li = P.li, short = P.dist === 'sprint' || P.dist === 'olympic';
    if (w.isRace) return [];
    if (w.isReturn && w.ret <= 0.85) return []; // first week(s) back: easy only
    if (w.sick && w.sick.length) return []; // a week with sick days has no intensity
    if (w.isDeload) return [{ sport: 'swim', type: 'css' }];
    if (w.isTaper) return [{ sport: 'bike', type: 'rp' }, { sport: 'run', type: 'rp' }].slice(0, li ? 2 : 1);
    if (ph === 'prep') return li ? [{ sport: 'swim', type: 'css' }, { sport: 'bike', type: 'tempo' }] : [{ sport: 'swim', type: 'css' }];
    if (ph === 'base') return li === 0 ? [{ sport: 'swim', type: 'css' }] : [{ sport: 'swim', type: 'css' }, { sport: 'bike', type: 'tempo' }];
    if (ph === 'build') return li === 0 ? [{ sport: 'swim', type: 'css' }, { sport: 'bike', type: 'thr' }] : [{ sport: 'bike', type: 'thr' }, { sport: 'run', type: 'thr' }, { sport: 'swim', type: 'css' }];
    // peak
    const bike = { sport: 'bike', type: short ? 'vo2' : 'rp' }, run = { sport: 'run', type: short ? 'int' : 'rp' };
    return li === 0 ? [bike, { sport: 'swim', type: 'rp' }] : [bike, run, { sport: 'swim', type: 'rp' }];
  }

  function buildWeek(P, w, ctx) {
    const D = P.D, li = P.li;
    const monday = w.monday;
    const dates = Array.from({ length: 7 }, (_, d) => addD(monday, d));
    const raceDow = w.isRace ? dowOf(P.raceDate) : 7;
    const sickSet = new Set(w.sick);
    let tdays = trainDaysFor(P, w.H || 0).filter((d) => d < raceDow || !w.isRace);
    const recDay = tdays.length === 7 ? (P.longRunDay + 1) % 7 : null;
    const sessions = [];
    const mk = (d, s, extra) => Object.assign({ date: dates[d], dow: d, status: sickSet.has(dates[d]) ? 'sick' : w.status === 'missed' ? 'missed' : 'planned' }, s, extra || {});
    if (w.isRace) return buildRaceWeek(P, w, dates, raceDow, mk);
    const H = w.H;
    const tot = H * 60;
    // sport shares
    const sh = { ...D.share };
    if (P.swimWeak) { sh.swim += 0.04; sh.bike -= 0.04; }
    if (P.runWalk && w.index < 8) { sh.run -= 0.05; sh.bike += 0.05; }
    // focus week: the athlete asked for a bit more of one sport; total time stays the same
    // (run gets the smallest shift: more running is the usual injury risk)
    const focus = w.focus && !w.isTaper && !w.isReturn && w.status === 'normal' && !(w.focus === 'run' && P.runWalk) ? w.focus : null;
    if (focus) {
      const add = focus === 'run' ? 0.03 : focus === 'swim' ? 0.06 : 0.08;
      const others = ['swim', 'bike', 'run'].filter((k) => k !== focus), rest = others.reduce((a, k) => a + sh[k], 0);
      for (const k of others) sh[k] -= (add * sh[k]) / rest;
      sh[focus] += add;
    }
    let swimT = tot * sh.swim, bikeT = tot * sh.bike, runT = tot * sh.run;
    // counts
    let nS = H < 4 ? 2 : H >= 13 && li === 2 ? 4 : 3;
    if (recDay != null) nS = Math.max(nS, 4);
    if (P.swimWeak && nS < 4 && H >= 4) nS++;
    let nB = H < 5 ? 2 : H < 11 ? 3 : H >= 20 && li === 2 ? 5 : 4;
    let nR = H < 5 ? 2 : H < 12 ? 3 : 4;
    if (li === 0) nR = Math.min(nR, 3);
    if (focus === 'swim' && H >= 4) nS = Math.min(nS + 1, 5);
    if (focus === 'bike' && H >= 4) nB++;
    // tests in the first weeks, retests in deload weeks
    const tests = [];
    if (w.index === 0 && !P.css && !P.swimWeak && w.status === 'normal') tests.push('swim');
    if (w.index === 1 && !P.ftp && P.powerAvail && w.status === 'normal') tests.push('bike');
    if (w.index === 1 && !P.runTested && !P.runWalk && li > 0 && w.status === 'normal') tests.push('run');
    if (P.open && w.isDeload && w.index === P.blockWeeks - 1 && w.index > 0 && w.status === 'normal') {
      for (const t of ['swim', 'bike', 'run']) if (!(t === 'swim' && P.swimWeak) && !(t === 'bike' && !P.powerAvail) && !(t === 'run' && (P.runWalk || li === 0))) tests.push(t);
    } else if (w.isDeload && li > 0 && w.status === 'normal' && w.index > 2) { const t = ['swim', 'bike', 'run'][ctx.deloadNo % 3]; if (!(t === 'swim' && P.swimWeak) && !(t === 'bike' && !P.powerAvail) && !(t === 'run' && P.runWalk)) tests.push(t); }
    const doublesMax = maxDoubles(P, H, w);
    // 20+ h mode (advanced only): doubles may follow each other and the easy day may get a short spin
    const elite = H >= 20 && li === 2;
    let dblCand = P.doubleDays.filter((d) => tdays.includes(d) && d !== P.longBikeDay && (d !== P.longRunDay || elite) && (d !== recDay || elite));
    const bigVol = H >= 15; // above 15 h a week double days may follow each other
    // with few days (and no doubles to spare) non-beginners get one easy swim as a 2nd session, so they keep two swims
    const swimExtra = li > 0 && doublesMax === 0 && tdays.length <= 5 && !w.isDeload && !w.isReturn && w.status === 'normal' && H >= 5 ? 1 : 0;
    const capacity = tdays.length + Math.min(doublesMax, bigVol ? dblCand.length : Math.ceil(dblCand.length / 2)) + swimExtra;
    while (nS + nB + nR > capacity) {
      if (nS > (swimExtra ? 2 : 3) && !P.swimWeak) nS--; else if (nR > 2 && nR >= nB) nR--; else if (nB > 2) nB--; else if (nS > (P.swimWeak ? 2 : 1) && nS >= nR) nS--; else if (nR > 1) nR--; else if (nB > 1) nB--; else if (nS > 1) nS--; else break;
    }
    // brick: run off the long ride in build/peak/taper (and short ones for advanced in base)
    const brickOn = !P.runWalk && (w.phase === 'build' || w.phase === 'peak' || (w.isTaper && w.taperF >= 0.7) || (w.phase === 'base' && li === 2)) && !(w.isReturn && w.ret < 0.85) && !w.isDeload;
    let brickRun = 0;
    if (brickOn) {
      const f = w.phase === 'peak' ? 1 : w.isTaper ? 0.4 : w.phase === 'build' ? 0.6 : 0.3;
      brickRun = clamp(r5(D.brickRunMax * f), 10, D.brickRunMax);
      brickRun = Math.min(brickRun, r5(tot * 0.07));
      if (brickRun < 10) brickRun = 0;
    }
    // durations: long sessions first (they come from the progression), the rest of the week shares what is left
    const longRide = r5(w.ride);
    const longRun = r5(w.run);
    let bikeRest = Math.max(0, bikeT - longRide), runRest = Math.max(0, runT - longRun - brickRun), swimRest = swimT;
    const free = Math.max(0, tot - longRide - longRun - brickRun);
    const sumRest = bikeRest + runRest + swimRest;
    if (sumRest > free && sumRest > 0) { const k = free / sumRest; bikeRest *= k; runRest *= k; swimRest *= k; }
    const minBike = 40, minRun = P.runWalk ? 20 : 25;
    while (nB > 1 && bikeRest / (nB - 1) < minBike) nB--;
    while (nR > 1 && runRest / (nR - 1) < minRun) nR--;
    const bikeEach = nB > 1 ? clamp(bikeRest / (nB - 1), minBike, (li === 2 ? (H >= 15 ? 150 : 120) : 90) * (focus === 'bike' ? 1.2 : 1)) : 0;
    const runEach = nR > 1 ? clamp(runRest / (nR - 1), minRun, (li === 2 ? (H >= 15 ? 90 : 75) : 60) + (focus === 'run' ? 10 : 0)) : 0;
    const swimMtot = swimMeters(P, swimRest);
    const swimLong = Math.min(w.swim, swimMtot * (nS <= 1 ? 1 : nS === 2 ? 0.6 : 0.45));
    const swimEach = nS > 1 ? (swimMtot - swimLong) / (nS - 1) : 0;
    // session list
    const hard = hardPlan(P, w).map((h) => ({ ...h }));
    for (const t of tests) {
      const i = hard.findIndex((h) => h.sport === t);
      if (i >= 0) hard.splice(i, 1);
      hard.unshift({ sport: t, type: 'test' });
    }
    const counts = { swim: nS, bike: nB - 1, run: nR - 1 }; // non-long sessions available for hard
    const hardList = hard.filter((h) => counts[h.sport] > 0 && (counts[h.sport]--, true));
    const items = [];
    const longRideIsRp = (w.phase === 'peak') && (P.dist === 'half' || P.dist === 'full') && li > 0;
    items.push({ key: 'lb', sport: brickRun ? 'brick' : 'bike', type: 'long', min: longRide, run: brickRun, long: true, rp: longRideIsRp });
    if (nR >= 1) items.push({ key: 'lr', sport: 'run', type: P.runWalk && w.index < 6 ? 'runwalk' : 'long', min: longRun, long: true });
    const hardBySport = { swim: hardList.filter((h) => h.sport === 'swim'), bike: hardList.filter((h) => h.sport === 'bike'), run: hardList.filter((h) => h.sport === 'run') };
    const longSwimIdx = Math.max(0, Array.from({ length: nS }, (_, i) => i).find((i) => !hardBySport.swim[i]) ?? 0);
    for (let i = 0; i < nS; i++) {
      const h = hardBySport.swim[i];
      const m = i === longSwimIdx ? (nS === 1 ? swimMtot : swimLong) : swimEach;
      items.push({ key: 's' + i, sport: 'swim', type: h ? h.type : i === longSwimIdx && (P.dist === 'half' || P.dist === 'full' || li === 2) && !P.swimWeak ? 'end' : 'tech', m: h && h.type === 'test' ? 1500 : m, hard: !!h });
    }
    for (let i = 0; i < nB - 1; i++) {
      const h = hardBySport.bike[i];
      items.push({ key: 'b' + i, sport: 'bike', type: h ? h.type : 'easy', min: h && h.type === 'test' ? 65 : h ? Math.min(Math.max(bikeEach, 60), w.isTaper ? 75 : H >= 15 ? 150 : 120) : bikeEach, hard: !!h });
    }
    for (let i = 0; i < nR - 1; i++) {
      const h = hardBySport.run[i];
      items.push({ key: 'r' + i, sport: 'run', type: h ? h.type : P.runWalk && w.index < 6 ? 'runwalk' : 'easy', min: h && h.type === 'test' ? 55 : h ? Math.min(Math.max(runEach, 40), w.isTaper ? 60 : H >= 15 ? 90 : 75) : runEach, hard: !!h, strides: !h && w.phase !== 'base' && w.phase !== 'prep' && i === 0 });
    }
    // ----- placement -----
    const day = {}; // dow -> [items]
    for (const d of tdays) day[d] = [];
    const lbDay = tdays.includes(P.longBikeDay) ? P.longBikeDay : tdays[tdays.length - 1];
    let lrDay = tdays.includes(P.longRunDay) && P.longRunDay !== lbDay ? P.longRunDay : tdays.filter((d) => d !== lbDay).slice(-1)[0];
    const place = (it, d, phase) => { day[d].push(Object.assign(it, { dow: d, phase2: phase || null })); };
    place(items[0], lbDay);
    const lr = items.find((x) => x.key === 'lr');
    if (lr && lrDay != null) place(lr, lrDay);
    const longDays = [lbDay, lrDay].filter((d) => d != null);
    // hard day selection: bike/run intensity never on consecutive days (also across the week boundary),
    // never on long days; swim intensity (no leg load) only needs a day without another hard session.
    const hardItems = items.filter((x) => x.hard);
    const legHard = hardItems.filter((x) => x.sport !== 'swim'), swimHard = hardItems.filter((x) => x.sport === 'swim');
    const cand = tdays.filter((d) => !longDays.includes(d) && d !== recDay);
    const pref = [2, 3, 2.5, 1.5, 1, 0.5, 0.5]; // Tue/Thu preferred
    const combos = (arr, k, start = 0, cur = [], out = []) => { if (cur.length === k) { out.push(cur.slice()); return out; } for (let i = start; i < arr.length; i++) { cur.push(arr[i]); combos(arr, k, i + 1, cur, out); cur.pop(); } return out; };
    let best = null;
    const legCand = cand.filter((d) => !(d === 0 && ctx.prevSunHard));
    for (let k = Math.min(legHard.length, legCand.length); k >= 0 && !best; k--) {
      let bestScore = -1e9;
      for (const c of combos(legCand, k)) {
        let ok = true;
        for (let i = 0; i < c.length && ok; i++) for (let j = i + 1; j < c.length; j++) if (adj(c[i], c[j])) { ok = false; break; }
        if (!ok) continue;
        for (const pm of permute(legHard.slice(0, k))) {
          let sc = c.reduce((a, d) => a + pref[d], 0);
          pm.forEach((it, i) => {
            const d = c[i];
            if (it.sport === 'run' && lrDay != null && adj(d, lrDay)) sc -= 6;
            if (it.sport === 'run' && adj(d, lbDay) && items[0].run >= 20) sc -= 2;
            if (it.sport === 'bike' && (d + 1) % 7 === lbDay) sc -= 1;
          });
          if (sc > bestScore) { bestScore = sc; best = { days: c, items: pm }; }
        }
      }
    }
    best = best || { days: [], items: [] };
    best.items.forEach((it, i) => place(it, best.days[i]));
    const hardDays = new Set(best.days);
    for (const it of swimHard) {
      let bd = null, bs = -1e9;
      for (const d of cand) {
        if (day[d].length) continue;
        if (P.poolDays.length && !P.poolDays.includes(d)) continue;
        const sc = pref[d] - (hardDays.has((d + 6) % 7) ? 0.5 : 0) - (hardDays.has((d + 1) % 7) ? 0.5 : 0);
        if (sc > bs) { bs = sc; bd = d; }
      }
      if (bd != null) { place(it, bd); hardDays.add(bd); }
    }
    for (const it of hardItems) if (it.dow == null) { it.hard = false; it.type = it.sport === 'swim' ? 'tech' : 'easy'; it.min = it.sport === 'bike' ? bikeEach : it.sport === 'run' ? runEach : it.min; if (it.sport === 'swim') it.m = swimEach; }
    const legHardDays = new Set(best.days);
    // easy sessions to free days
    // with double days, swims go last: an easy swim fits as a 2nd phase almost anywhere
    const ord = doublesMax > 0 && !P.poolDays.length ? { run: 0, bike: 1, swim: 2 } : { swim: 0, run: 1, bike: 2 };
    const rest = items.filter((x) => x.dow == null).sort((a, b) => ord[a.sport] - ord[b.sport]);
    const left = [];
    for (const it of rest) {
      let bd = null, bs = -1e9;
      for (const d of tdays) {
        if (day[d].length) continue;
        if (d === recDay && it.sport !== 'swim') continue;
        let sc = 0;
        if (it.sport === 'swim') { if (P.poolDays.length && !P.poolDays.includes(d)) continue; }
        const nb = [(d + 6) % 7, (d + 1) % 7];
        for (const n of nb) if (day[n] && day[n].some((x) => x.sport === it.sport || (x.sport === 'brick' && it.sport === 'run'))) sc -= 3;
        if (it.sport === 'run' && lrDay != null && (d === (lrDay + 1) % 7)) sc -= 2;
        if (it.sport === 'swim' && lrDay != null && d === (lrDay + 1) % 7) sc += 1; // recovery swim after the long run
        sc -= d * 0.01;
        if (sc > bs) { bs = sc; bd = d; }
      }
      if (bd == null) left.push(it); else place(it, bd);
    }
    // double days for advanced athletes
    let doubles = 0;
    const dblDays = [];
    for (const it of left.slice()) {
      if (doubles >= doublesMax) break;
      let bd = null, bs = -1e9;
      for (const d of dblCand) {
        const cur = day[d];
        if (cur.length !== 1) continue;
        if (cur[0].sport === it.sport || cur[0].sport === 'brick') continue;
        if (cur[0].long && !(elite && cur[0].sport === 'run' && it.sport === 'swim')) continue; // 20+ h: easy swim after the long run is fine
        if (P.longBikeDay === (d + 1) % 7 || P.longRunDay === (d + 1) % 7) { if (it.sport !== 'swim') continue; } // before a long day only an easy swim
        // at 20+ h an easy swim as 2nd phase does not count as a load double (any day may have one);
        // the adjacency rules below apply to doubles with a bike or run 2nd phase
        if (d === recDay && it.sport !== 'bike') continue; // easy day: only a short spin as 2nd phase
        const swimOnly = elite || (H >= 20 && it.sport === 'swim');
        const loadDbl = dblDays.filter((x) => !(H >= 20 && day[x].some((y) => y.phase2 === 'pm' && y.sport === 'swim')));
        if (!swimOnly) {
          if (!bigVol && loadDbl.some((x) => adj(x, d))) continue;
          // at most two adjacent doubles: d must not join or extend an existing pair
          if (bigVol && loadDbl.some((x) => adj(x, d) && loadDbl.some((y) => y !== x && adj(y, x)))) continue;
          if (bigVol && loadDbl.filter((x) => adj(x, d)).length >= 2) continue;
        }
        if (legHardDays.has((d + 1) % 7) && it.sport !== 'swim' && !(elite && it.sport === 'bike')) continue; // 20+ h: a short easy spin is fine // no leg intensity the day after a double day (an easy swim as 2nd phase is fine)
        let sc = -d * 0.01 + (cur[0].hard ? 0 : 1);
        if (it.sport === 'swim' && P.poolDays.length && !P.poolDays.includes(d)) continue;
        if (sc > bs) { bs = sc; bd = d; }
      }
      if (bd == null) continue;
      if (bd === 0 && ctx.prevSunHard) continue;
      const first = day[bd][0];
      const cap = it.sport === 'bike' ? (bd === recDay || legHardDays.has((bd + 1) % 7) ? 60 : elite ? 90 : 75) : 60; // second phase: easy and short
      if (it.sport === 'swim') it.m = Math.min(it.m, swimMeters(P, cap)); else it.min = Math.min(it.min, cap);
      it.hard = false; if (it.type !== 'tech' && it.type !== 'end') it.type = it.sport === 'swim' ? 'tech' : it.type === 'runwalk' ? 'runwalk' : 'easy';
      first.phase2 = 'am';
      place(it, bd, 'pm');
      dblDays.push(bd); doubles++;
      left.splice(left.indexOf(it), 1);
    }
    // whatever is left: fold into another session of the same sport (no extra day)
    // too few days for two swims: an easy swim may follow another easy session (not for beginners)
    if (li > 0 && swimExtra && !left.some((x) => x.sport === 'swim')) {
      // a bike or run did not fit: it takes the day of an easy lone swim, and that swim becomes the 2nd session
      const it = left.find((x) => (x.sport === 'run' || x.sport === 'bike') && !x.hard);
      const d = it && tdays.find((dd) => day[dd].length === 1 && day[dd][0].sport === 'swim' && !day[dd][0].hard);
      if (d != null) { const sw = day[d][0]; day[d] = []; sw.dow = null; place(it, d); left.splice(left.indexOf(it), 1, sw); }
    }
    if (swimExtra && items.filter((x) => x.dow != null && x.sport === 'swim').length < 2) {
      const sw = left.find((x) => x.sport === 'swim');
      const ok = (dd) => day[dd].length === 1 && day[dd][0].sport !== 'swim' && day[dd][0].sport !== 'brick' && !(day[dd][0].long && day[dd][0].sport === 'bike') && !(dd === 0 && ctx.prevSunHard);
      // prefer an easy day, then a key-session day (key session first, easy swim later), then the long run day
      const d = sw && (tdays.find((dd) => ok(dd) && !day[dd][0].hard && !day[dd][0].long) ?? tdays.find((dd) => ok(dd) && day[dd][0].hard && day[dd][0].type !== 'test') ?? tdays.find((dd) => ok(dd) && day[dd][0].long));
      if (d != null) {
        sw.hard = false; sw.type = 'tech'; sw.m = Math.min(Math.max(sw.m, swimMeters(P, 35)), swimMeters(P, 50));
        day[d][0].phase2 = 'am'; place(sw, d, 'pm'); dblDays.push(d); left.splice(left.indexOf(sw), 1);
      }
    }
    for (const it of left) {
      const host = items.find((x) => x.dow != null && x.sport === it.sport && !x.hard && !x.long && x.phase2 !== 'pm');
      if (host) { if (it.sport === 'swim') host.m = Math.min(host.m + it.m * 0.5, 4000); else host.min = Math.min(host.min + it.min * 0.5, it.sport === 'bike' ? 150 : 75); }
    }
    // ----- top-up: time lost to rounding, caps or missing slots goes to easy sessions (within their caps) -----
    {
      const placed = items.filter((x) => x.dow != null);
      const minOf = (x) => (x.sport === 'swim' ? (x.m * P.swimEasy * 1.15) / 6000 : (x.min || 0) + (x.run || 0));
      let deficit = tot - placed.reduce((a, x) => a + minOf(x), 0);
      const capOf0 = (x) => x.sport === 'bike' ? (x.phase2 === 'pm' ? (x.dow === recDay || legHardDays.has((x.dow + 1) % 7) ? 60 : elite ? 90 : 75) : x.hard ? 150 : H >= 15 && li === 2 ? 180 : li === 2 ? 120 : 90) : x.sport === 'run' ? (x.phase2 === 'pm' ? 60 : li === 2 ? 90 : 60) : swimMeters(P, x.phase2 === 'pm' ? 60 : H >= 15 && li === 2 ? 100 : 90);
      // focus week: the chosen sport (not run) may go 20 % over the usual cap and is topped up first
      const capOf = (x) => (focus && x.sport === focus && x.phase2 !== 'pm' ? (focus === 'run' ? capOf0(x) + 10 : capOf0(x) * 1.2) : capOf0(x));
      const grow = placed.filter((x) => (!x.hard || (H >= 15 && li === 2 && x.sport === 'bike' && x.phase2 !== 'pm')) && !x.long && x.type !== 'runwalk' && x.type !== 'test');
      if (focus) grow.sort((a, b) => (b.sport === focus) - (a.sport === focus));
      const added = { swim: 0, bike: 0, run: 0 }, room = { swim: swimT * 0.25, bike: bikeT * 0.25, run: runT * 0.25 };
      const swimCapM = (x) => Math.min(capOf(x), SWIM_MAX[P.skill] || 4500);
      let guard = 0;
      while (deficit > 10 && guard++ < 60) {
        let moved = false;
        for (const x of grow) {
          if (deficit <= 10) break;
          const sk = x.sport === 'brick' ? 'bike' : x.sport;
          if (added[sk] == null || added[sk] >= room[sk]) continue;
          if (x.sport === 'swim') { const add = Math.min(swimMeters(P, 10), swimCapM(x) - x.m); if (add > 50) { x.m += add; deficit -= 10; added.swim += 10; moved = true; } }
          else { const add = Math.min(10, capOf(x) - x.min); if (add >= 5) { x.min += add; deficit -= add; added[sk] += add; moved = true; } }
        }
        if (!moved) break;
      }
    }
    // no other run (or ride) of the week is longer than the long one
    {
      const lr = items.find((x) => x.dow != null && x.long && x.sport === 'run'), lb = items.find((x) => x.dow != null && x.long && (x.sport === 'bike' || x.sport === 'brick'));
      for (const x of items) {
        if (x.dow == null || x.long) continue;
        if (lr && x.sport === 'run' && x.min > Math.max(lr.min - 5, 30)) x.min = Math.max(lr.min - 5, 30);
        if (lb && x.sport === 'bike' && x.min > Math.max(lb.min - 10, 45)) x.min = Math.max(lb.min - 10, 45);
      }
    }
    // ----- materialise -----
    const indoor = P.trainer && ['11', '12', '01', '02', '03'].includes(monday.slice(5, 7));
    const openWater = (w.phase === 'peak' || w.isTaper) && ['05', '06', '07', '08', '09'].includes(monday.slice(5, 7));
    for (const d of tdays) {
      for (const it of day[d]) {
        let s;
        if (it.sport === 'swim') s = { sport: 'swim', type: it.type, ...swimWorkout(P, it.type, it.m, { openWater: openWater && it.type !== 'css' && it.type !== 'test' }) };
        else if (it.sport === 'bike') s = { sport: 'bike', type: it.type, ...bikeWorkout(P, it.type, it.min, { indoor, rpBlocks: it.rp }) };
        else if (it.sport === 'run') s = { sport: 'run', type: it.type, ...runWorkout(P, it.type, it.min, { week: w.index, strides: it.strides }) };
        else if (it.sport === 'brick') {
          const b = bikeWorkout(P, 'long', it.min, { indoor: false, rpBlocks: it.rp });
          const rpRun = w.phase === 'peak' || w.isTaper;
          const r = { min: it.run, steps: [step('main', `${it.run} min běh hned po kole (přezutí do 5 min): ${rpRun ? `první ${Math.min(15, it.run)} min závodním tempem (${tgt(P, 'run', 'RP')}), zbytek lehce` : `lehce (${tgt(P, 'run', 'Z2')}), soustřeď se na krátký rychlý krok`}`, { min: it.run, zone: rpRun ? 'RP' : 'Z2' })] };
          s = { sport: 'brick', type: 'brick', title: 'Dlouhé kolo + běh (brick)', why: 'Běh hned po kole naučí nohy přechod, který tě v závodě čeká. Nachystej si boty a pití předem jako v depu.', min: b.min + r.min, bikeMin: b.min, runMin: r.min, steps: [...b.steps, step('t', 'Přechod: rychle přezout, napít se'), ...r.steps], hard: false, km: (r.min * 60) / P.zones.run.Z2[1] };
        }
        s.long = !!it.long;
        if (it.phase2) s.phase2 = it.phase2;
        const m = s.sport === 'swim' ? Math.round((s.m * P.swimEasy * 1.15) / 6000) : s.min;
        s.durMin = s.sport === 'swim' ? Math.max(15, r5(m)) : s.min;
        if (s.durMin >= 75 && s.sport !== 'swim') s.fuel = s.durMin >= 150 ? 'Během tréninku 60–90 g sacharidů za hodinu a 0,5–0,8 l pití za hodinu.' : 'Od 60. minuty 30–60 g sacharidů za hodinu (gel, banán, iontový nápoj).';
        sessions.push(mk(d, s));
      }
    }
    // strength as an add-on (not counted as a session)
    const extras = [];
    if (P.strengthN && w.status === 'normal' && !w.isRace) {
      // 1-2x a week as chosen; one in peak and deload weeks, one in an early taper week, none later
      const nStr = Math.min(P.strengthN, w.isTaper ? (w.taperF >= 0.75 ? 1 : 0) : w.phase === 'peak' || w.isDeload ? 1 : 2);
      const free = tdays.filter((d) => !longDays.includes(d) && !hardDays.has(d) && (d + 1) % 7 !== lrDay && !(day[d] && day[d].length > 1) && d < raceDow);
      const pick = [];
      // what each day holds (final sessions), to place strength away from key days and set how hard it is
      const at = (d) => sessions.filter((x) => x.dow === ((d + 7) % 7) && x.status === 'planned');
      const keyAt = (d) => d >= 0 && d <= 6 && at(d).some((x) => x.hard && x.sport !== 'swim');
      const longAt = (d) => d >= 0 && d <= 6 && at(d).some((x) => x.long);
      const around = (d) => ({ nextKey: keyAt(d + 1), nextLong: longAt(d + 1), prevLong: longAt(d - 1) || (d === 0 && !!ctx.prevSunLong), sameKey: keyAt(d), sameLong: longAt(d) });
      const pen = (d) => { const a = around(d); return (a.nextKey || a.nextLong ? 2 : 0) + (a.prevLong ? 1 : 0); };
      for (const d of free.slice().sort((a, b) => pen(a) - pen(b) || ((day[a] || []).length - (day[b] || []).length) || a - b)) { if (pick.length >= nStr) break; if (pick.some((p) => adj(p, d))) continue; pick.push(d); }
      // not enough easy days: strength may follow an intensity session the same day (keeps easy days easy)
      const hardOk = tdays.filter((d) => !longDays.includes(d) && hardDays.has(d) && (d + 1) % 7 !== lrDay && !(day[d] && day[d].length > 1) && d < raceDow);
      for (const d of hardOk.slice().sort((a, b) => pen(a) - pen(b) || a - b)) { if (pick.length >= nStr) break; if (pick.some((p) => adj(p, d))) continue; pick.push(d); }
      // few training days (early weeks): use another of the athlete's available days
      const spare = P.days.filter((d) => !tdays.includes(d) && (d + 1) % 7 !== lrDay && d < raceDow);
      for (const d of spare.slice().sort((a, b) => pen(a) - pen(b) || a - b)) { if (pick.length >= nStr) break; if (pick.some((p) => adj(p, d))) continue; pick.push(d); }
      pick.sort((a, b) => a - b).forEach((d, i) => extras.push(mk(d, strengthWorkout(P, w, (ctx.strNo || 0) + i, around(d)))));
    }
    sessions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.phase2 === 'pm') - (b.phase2 === 'pm')));
    sessions.forEach((s, i) => (s.id = s.date + '-' + s.sport + (s.phase2 === 'pm' ? '-2' : '')));
    extras.forEach((s) => (s.id = s.date + '-str'));
    return { sessions, extras, doubleDays: dblDays.map((d) => dates[d]), focus };
  }

  function permute(a) {
    if (a.length <= 1) return [a.slice()];
    const out = [];
    a.forEach((x, i) => { for (const p of permute(a.slice(0, i).concat(a.slice(i + 1)))) out.push([x, ...p]); });
    return out;
  }

  function activation(P) {
    return {
      sport: 'brick', type: 'activation', title: 'Aktivace před závodem', min: 30, durMin: 30, hard: false,
      why: 'Krátký pohyb den před závodem: nohy se probudí, nervy uklidní. Zkontroluj kolo, ulož věci do depa podle pokynů pořadatele.',
      steps: [step('main', `20 min kolo volně, 3× 30 s závodním výkonem (${tgt(P, 'bike', 'RP')})`, { min: 20 }), step('main', '10 min klus, 3× 20 s rovinka', { min: 10 }), step('note', 'Pokud můžeš, 10–15 min plavání v místě závodu v neoprenu.')],
    };
  }

  function buildRaceWeek(P, w, dates, raceDow, mk) {
    const D = P.D, sessions = [];
    const tdays = trainDaysFor(P, 0).filter((d) => d < raceDow);
    const pre = raceDow - 1, pre2 = raceDow - 2;
    // openers early in the week, rest two days before, short activation the day before
    const plan = [];
    const early = tdays.filter((d) => d < pre2);
    const total = w.H * 60;
    const seq = [['swim', 'tech'], ['bike', 'openers'], ['run', 'openers']];
    early.slice(-3).forEach((d, i) => plan.push([d, ...seq[i]]));
    if (pre >= 0 && P.days.includes(pre)) plan.push([pre, 'act', 'act']);
    for (const [d, sport, type] of plan) {
      if (d === pre && sport === 'act') { sessions.push(mk(d, activation(P))); continue; }
      let s;
      const share = total / Math.max(1, plan.length);
      if (sport === 'swim') s = { sport, type: 'tech', ...swimWorkout(P, 'tech', clamp(swimMeters(P, share), 700, 1500), {}) };
      else if (sport === 'bike') s = { sport, type, ...bikeWorkout(P, type, clamp(share, 30, 60), {}) };
      else s = { sport, type, ...runWorkout(P, type, clamp(share * 0.8, 25, 35), {}) };
      s.hard = false;
      s.durMin = sport === 'swim' ? Math.max(15, r5((s.m * P.swimEasy * 1.15) / 6000)) : s.min;
      sessions.push(mk(d, s));
    }
    const R = P.race;
    sessions.push(mk(raceDow, {
      sport: 'race', type: 'race', title: (P.pr.raceName ? P.pr.raceName + ' – ' : '') + D.label, hard: true, durMin: Math.round(R.total / 60),
      why: 'Den D. Drž se plánu tempa – nejčastější chyba je příliš rychlé kolo.',
      race: true,
      steps: [
        step('main', `Plavání ${meters(D.swimM)}: první 100–200 m rychleji, pak ${tgt(P, 'swim', 'RP')}; orientuj se každých 6–8 temp`, { m: D.swimM }),
        step('t', `Depo 1: neopren dolů už cestou, helma zapnout dřív, než sáhneš na kolo`),
        step('main', `Kolo ${D.bikeKm} km: ${tgt(P, 'bike', 'RP')}${R.watts ? '' : ''}; prvních 10 min lehčeji, do kopce neprotlačuj`, { km: D.bikeKm }),
        step('t', 'Depo 2: kolo na stojan, helmu sundat až u stojanu'),
        step('main', `Běh ${num(D.runKm, 1)} km: první 2 km o 5–10 s/km pomaleji, pak ${tgt(P, 'run', 'RP')}`, { km: D.runKm }),
      ],
      fuel: R.carbs[1] ? `Během závodu ${R.carbs[0]}–${R.carbs[1]} g sacharidů za hodinu (začni na kole po 15–20 min), pij podle žízně a teploty. Nezkoušej nic nového – vše otestuj na tréninku.` : 'Na sprint stačí snídaně 2–3 h před startem a pár doušků na kole.',
    }));
    sessions.sort((a, b) => (a.date < b.date ? -1 : 1));
    sessions.forEach((s) => (s.id = s.date + '-' + s.sport));
    return { sessions, extras: [], doubleDays: [] };
  }

  // ---------- main ----------
  function build(pr, events) {
    const P = params(pr);
    events = (events || []).filter((e) => e && (e.type === 'sick' || e.type === 'missed' || e.type === 'feel' || e.type === 'focus'));
    const breaks = events.filter((e) => e.type === 'sick' || e.type === 'missed');
    const N = diffD(P.startDate, P.raceWeek) / 7 + 1;
    const curve = volumeCurve(P, events, N);
    const clean = events.length ? volumeCurve(P, [], N) : curve;
    const warns = warnings(P, N, clean);
    if (breaks.length && curve.brkMax >= 3)
      warns.push({ level: 'warn', code: 'long-break', title: 'Dlouhá pauza', text: `Vynechal(a) jsi ${curve.brkMax} týdny po sobě. Plán se vrací pomalu, od zhruba poloviny objemu. Zvaž, jestli závod nejet volněji, nebo nevybrat pozdější termín.` });
    if (breaks.length && !P.open) {
      const D = P.D;
      if (curve.maxRide < D.minRide || curve.maxRun < D.minRun || curve.peakH < D.minPeak)
        warns.push({ level: 'warn', code: 'after-break', title: 'Po pauze chybí čas', text: 'Po vynechaných dnech už plán nestihne dojít k ideálním dlouhým tréninkům. Zvaž kratší trať nebo jet závod volněji.' });
    }
    const crit = warns.filter((w) => w.level === 'critical');
    const summary = {
      dist: P.dist, distLabel: P.D.label, level: P.level, levelLabel: LEVEL_LABEL[P.level], weeks: N, startDate: P.startDate, raceDate: P.raceDate,
      conservative: P.conservative, doubles: P.allowDoubles, h0: round1(P.h0), peakTarget: round1(P.peakT), runWalk: P.runWalk,
      blocked: crit.length > 0, predicted: Math.round(P.race.total), open: P.open, blockWeeks: P.blockWeeks, blockNo: P.blockNo,
    };
    const plan = { v: 1, summary, warnings: warns, zones: P.zones, race: P.race, weeks: [], params: { css: P.css, ftp: P.ftp, runT: P.runT, lthr: P.lthr, maxHr: P.maxHr, lab: P.lab, weightKg: P.weightKg, longBikeDay: P.longBikeDay, longRunDay: P.longRunDay } };
    if (crit.length) { plan.suggest = suggestions(P, N); return plan; }
    let deloadNo = 0, strNo = 0;
    for (const w of curve.W) {
      const prev = plan.weeks[plan.weeks.length - 1];
      const prevSunHard = !!prev && prev.sessions.some((s) => s.dow === 6 && (s.hard || (s.phase2 === 'pm' && s.sport !== 'swim')));
      const fe = (events || []).filter((e) => e.type === 'focus' && +e.week === w.index && ['swim', 'bike', 'run'].includes(e.sport)).pop();
      if (fe && !w.isRace) w.focus = fe.sport;
      const prevSunLong = !!prev && prev.sessions.some((s) => s.dow === 6 && s.long && s.status === 'planned');
      let wk = buildWeek(P, w, { deloadNo, prevSunHard, strNo, prevSunLong });
      let noRoom = false;
      if (w.focus) {
        // a focus week must really give more of the chosen sport and never more in total; otherwise keep the normal week
        const ref = buildWeek(P, { ...w, focus: null }, { deloadNo, prevSunHard, strNo, prevSunLong });
        const sp = (x) => x.sessions.filter((s) => s.status === 'planned').reduce((a, s) => a + (s.sport === w.focus ? s.durMin || 0 : s.sport === 'brick' ? (w.focus === 'bike' ? s.bikeMin : w.focus === 'run' ? s.runMin : 0) || 0 : 0), 0);
        const tt = (x) => x.sessions.filter((s) => s.status === 'planned' && s.sport !== 'race').reduce((a, s) => a + (s.durMin || 0), 0);
        if (wk.focus && (sp(wk) < sp(ref) + 10 || tt(wk) > Math.max(tt(ref), w.H * 60) + 30 || (w.focus === 'run' && sp(wk) > sp(ref) * 1.15 + 10))) { wk = ref; noRoom = true; }
      }
      if (w.isDeload) deloadNo++;
      strNo += wk.extras.length;
      const load = (arr) => arr.reduce((a, s) => a + (s.status === 'planned' ? s.durMin || 0 : 0), 0) / 60;
      const planned = wk.sessions.filter((s) => s.sport !== 'race');
      const by = { swim: 0, bike: 0, run: 0 };
      let swimM = 0, runKm = 0;
      for (const s of planned) {
        if (s.status !== 'planned') continue;
        if (s.sport === 'brick') { by.bike += s.bikeMin || 0; by.run += s.runMin || 0; runKm += s.km || 0; }
        else if (by[s.sport] != null) by[s.sport] += s.durMin || 0;
        if (s.sport === 'swim') swimM += s.m || 0;
        if (s.sport === 'run') runKm += s.km || 0;
      }
      plan.weeks.push({
        index: w.index, monday: w.monday, phase: w.phase, phaseLabel: PHASE_LABEL[w.phase], isDeload: w.isDeload, isTaper: w.isTaper, isRace: w.isRace,
        isReturn: w.isReturn, status: w.status, focus: wk.focus || null, focusNoRoom: noRoom, plannedH: round1(w.H), load: round1(load(planned)), bySport: { swim: Math.round(by.swim), bike: Math.round(by.bike), run: Math.round(by.run) },
        swimM, runKm: round1(runKm), sessions: wk.sessions, extras: wk.extras, doubleDays: wk.doubleDays,
      });
    }
    // the two days before the race stay light, even when the race is early in the week
    const r1 = addD(P.raceDate, -1), r2 = addD(P.raceDate, -2), r3 = addD(P.raceDate, -3);
    for (const w of P.open ? [] : plan.weeks) {
      if (w.isRace) continue;
      const before = w.sessions.length;
      w.sessions = w.sessions.filter((s) => s.date !== r1 && s.date !== r2);
      w.extras = w.extras.filter((s) => s.date < r3);
      if (w.sessions.length !== before && P.days.includes(dowOf(r1)) && r1 >= w.monday && r1 <= addD(w.monday, 6)) {
        w.sessions.push({ date: r1, dow: dowOf(r1), status: 'planned', id: r1 + '-brick', ...activation(P) });
      }
      w.doubleDays = w.doubleDays.filter((d) => w.sessions.some((s) => s.date === d && s.phase2 === 'pm'));
      if (w.sessions.length !== before) w.load = round1(w.sessions.reduce((a, s) => a + (s.status === 'planned' ? s.durMin || 0 : 0), 0) / 60);
    }
    if (P.open) {
      const norm = plan.weeks.filter((w) => w.status === 'normal' && !w.isDeload);
      const all = plan.weeks.flatMap((w) => w.sessions.filter((x) => x.status === 'planned'));
      const lr = Math.max(0, ...all.filter((x) => x.long && x.sport === 'run').map((x) => x.km || 0));
      const lb = Math.max(0, ...all.filter((x) => x.long && (x.sport === 'bike' || x.sport === 'brick')).map((x) => x.bikeMin || x.durMin));
      const ls = Math.max(0, ...all.filter((x) => x.sport === 'swim').map((x) => x.m || 0));
      plan.next = { startDate: addD(P.startDate, 7 * plan.weeks.length), currentH: round1(norm.length ? norm[norm.length - 1].plannedH : P.h0), longRunKm: round1(Math.max(lr, +P.pr.longRunKm || 0)), longRideH: round1(Math.max(lb / 60, +P.pr.longRideH || 0)), longSwimM: Math.max(Math.round(ls / 100) * 100, +P.pr.longSwimM || 0), blockNo: P.blockNo + 1 };
    }
    // the time budget may not fit into the chosen days (each session has a sensible maximum)
    const gaps = plan.weeks.filter((w) => w.status === 'normal' && !w.isRace && !w.isTaper && !w.isDeload).map((w) => ({ p: w.plannedH, l: w.load }));
    const worst = { p: Math.max(0, ...gaps.map((g) => g.p)), l: Math.max(0, ...gaps.map((g) => g.l)) };
    if (worst.p - worst.l >= 1.5)
      plan.warnings.push({ level: 'info', code: 'slots', title: 'Do tvých dnů se nevejde všechno', text: `Podle tvých hodin by plán unesl až ${round1(worst.p).toString().replace('.', ',')} h týdně, ale do vybraných dnů se rozumně vejde jen asi ${round1(worst.l).toString().replace('.', ',')} h${P.allowDoubles ? '. Brzdí to pravidla pro regeneraci: dlouhé dny a lehký den jsou bez druhé fáze, dvoufázové dny s kolem nebo během jdou nejvýš dva po sobě a ne před dnem s intenzitou, a jednotlivé tréninky nenatahujeme donekonečna. Lehké plavání jako druhá fáze se vejde skoro vždy.' : ' (jednotlivé tréninky nenatahujeme donekonečna). Pokud chceš víc, přidej tréninkový nebo dvoufázový den (Úpravy → Změnit zadání).'}` });
    return plan;
  }

  const api = { STR_EX: EX, STR_EQUIP, STR_EXP, build, params, zones, predict, parseTime, runThreshold, DIST, LEVEL_LABEL, PHASE_LABEL, DOW, COURSE, fmt: { mmss, hms, dur, num, meters }, date: { addD, dowOf, mondayOf, diffD }, tgt, _volumeCurve: volumeCurve, _layout: layout };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TriGen = api;
})(typeof window !== 'undefined' ? window : globalThis);

