// Generator regression test: the redesign must not change any plan.
// Builds plans for a fixed set of seeded random profiles and compares a hash of each plan
// with test-gen.snapshot.json (taken from the generator of the 15. 12. build).
// Also checks a few invariants that every plan has.
//   node test-gen.js            run the test
//   node test-gen.js --update   rewrite the snapshot (only after an intended generator change)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const G = require('./gen.js');

const SNAP = path.join(__dirname, 'test-gen.snapshot.json');
const N = 160;
const SEED = 20261218;

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function profile(r, i) {
  const pick = (xs) => xs[Math.floor(r() * xs.length)];
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const maybe = (p, v) => (r() < p ? v : null);
  const dist = pick(Object.keys(G.DIST));
  const mode = r() < 0.2 ? 'open' : 'race';
  const start = G.date.addD('2027-01-04', 7 * int(0, 20)); // a Monday
  const all = [0, 1, 2, 3, 4, 5, 6];
  const days = all.filter(() => r() < 0.75);
  while (days.length < 3) { const d = int(0, 6); if (!days.includes(d)) days.push(d); }
  days.sort((a, b) => a - b);
  const weeks = int(4, 34);
  const runDist = pick([5000, 10000, 21097.5]);
  return {
    v: 1, age: pick(['u18', '18-39', '40-49', '50-59', '60+']), sex: pick(['m', 'f']),
    healthAns: ['no', 'no', 'no', 'no', 'no', 'no', 'no'], healthFlag: false, injury: pick(['none', 'none', 'past', 'current']),
    triExp: pick(['none', '1', '2-4', '5+']), swimSkill: pick(['none', 'lt400', '400-1500', '1500+']),
    swimKm: int(0, 8), bikeH: int(0, 10), runKm: int(0, 60), currentH: int(2, 20),
    longSwimM: int(0, 40) * 100, longRideH: int(0, 12) / 2, longRunKm: int(0, 30),
    css: maybe(0.7, { t400: `${int(5, 10)}:${String(int(0, 59)).padStart(2, '0')}`, t200: `${int(2, 4)}:${String(int(30, 59)).padStart(2, '0')}` }),
    ftp: maybe(0.6, int(120, 350)), power: r() < 0.5,
    runPerf: maybe(0.6, { distM: runDist, timeS: runDist === 5000 ? `${int(17, 35)}:00` : runDist === 10000 ? `${int(36, 70)}:00` : `1:${int(20, 59)}:00`, monthsAgo: pick([0, 3, 6, 10]) }),
    maxHr: maybe(0.6, int(165, 205)), lthr: maybe(0.4, int(145, 185)), weightKg: int(48, 105), lab: null,
    mode, blockWeeks: pick([4, 8, 12]), dist, raceDate: G.date.addD(start, 7 * weeks + 6), raceName: '', startDate: start,
    course: pick(['flat', 'rolling', 'hilly']), targetTime: '',
    days, poolDays: days.filter(() => r() < 0.3), doubleDays: r() < 0.25 ? days.filter(() => r() < 0.3) : [],
    longBikeDay: pick(days), longRunDay: pick(days), hoursMax: pick([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 25, 28, 30]),
    trainer: r() < 0.3, strengthN: int(0, 2), strEquip: pick(['none', 'bands', 'dumbbells', 'gym']), strExp: pick(['new', 'some', 'regular']),
    doubles: r() < 0.3, _i: i,
  };
}

function events(r, p) {
  const ev = [];
  const n = Math.floor(r() * 4);
  for (let k = 0; k < n; k++) {
    const t = Math.floor(r() * 4), wk = Math.floor(r() * 10);
    if (t === 0) { const from = G.date.addD(p.startDate, Math.floor(r() * 50)); ev.push({ type: 'sick', from, to: G.date.addD(from, Math.floor(r() * 9)) }); }
    if (t === 1) ev.push({ type: 'missed', week: wk });
    if (t === 2) ev.push({ type: 'focus', week: wk, sport: ['swim', 'bike', 'run'][Math.floor(r() * 3)] });
    if (t === 3) ev.push({ type: 'feel', week: wk, v: [-1, 0, 1][Math.floor(r() * 3)] });
  }
  return ev;
}

function build(p, ev) {
  try { return { plan: G.build(p, ev) }; } catch (e) { return { error: String(e && e.message) }; }
}
const hash = (x) => crypto.createHash('sha1').update(JSON.stringify(x)).digest('hex');

const fails = [];
const hashes = [];
const r = rng(SEED);
let plans = 0;
for (let i = 0; i < N; i++) {
  const p = profile(r, i);
  delete p._i;
  const ev = events(r, p);
  const a = build(p, ev), b = build(p, ev);
  const h = hash(a);
  hashes.push(h);
  if (h !== hash(b)) fails.push(`#${i}: same input gave a different plan`);
  if (!a.plan || !a.plan.weeks) continue;
  plans++;
  const ids = new Set();
  a.plan.weeks.forEach((w, k) => {
    if (k > 0 && w.monday !== G.date.addD(a.plan.weeks[k - 1].monday, 7)) fails.push(`#${i}: week ${k} does not follow the previous one`);
    for (const s of w.sessions.concat(w.extras || [])) {
      if (ids.has(s.id)) fails.push(`#${i}: duplicate session id ${s.id}`);
      ids.add(s.id);
      if (s.date < w.monday || s.date > G.date.addD(w.monday, 6)) fails.push(`#${i}: session ${s.id} outside its week`);
    }
  });
}

if (process.argv.includes('--update')) {
  fs.writeFileSync(SNAP, JSON.stringify({ seed: SEED, count: N, note: 'sha1 of JSON.stringify({plan}|{error}) per seeded profile', hashes }, null, 0) + '\n');
  console.log(`snapshot written: ${N} profiles (${plans} plans)`);
} else {
  const snap = JSON.parse(fs.readFileSync(SNAP, 'utf8'));
  if (snap.seed !== SEED || snap.count !== N) fails.push('snapshot was made with other settings');
  hashes.forEach((h, i) => { if (snap.hashes[i] !== h) fails.push(`#${i}: plan differs from the snapshot`); });
}
if (fails.length) {
  console.log(`test-gen: ${fails.length} problem(s)\n` + fails.slice(0, 30).join('\n'));
  process.exit(1);
}
console.log(`test-gen: OK (${N} profiles, ${plans} plans, generator output unchanged)`);
