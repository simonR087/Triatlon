// Bike fitting from video: coloured-sticker detection, tracking, joint angles, quality checks
// and conservative recommendations. Pure functions without DOM, deterministic, no AI.
// Runs in the browser (window.FitCore) and in node (module.exports) for tests.
(function (root) {
  'use strict';
  const R2D = 180 / Math.PI, D2R = Math.PI / 180;
  const sq = (x) => x * x;
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
  const median = (a) => { if (!a.length) return NaN; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
  const std = (a) => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + sq(x - m), 0) / (a.length - 1)); };
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  // included angle at b between a and c, degrees
  const angleAt = (a, b, c) => {
    const ux = a.x - b.x, uy = a.y - b.y, vx = c.x - b.x, vy = c.y - b.y;
    const n = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    return n ? Math.acos(clamp((ux * vx + uy * vy) / n, -1, 1)) * R2D : NaN;
  };

  // ---------- colour ----------
  function hsv(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) {
      if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
      h *= 60; if (h < 0) h += 360;
    }
    return [h, mx ? d / mx : 0, mx / 255];
  }
  const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
  const DEF_COLOR = { hue: 120, tol: 22, sMin: 0.45, vMin: 0.3 };

  // Find blobs of the sticker colour. img = {data (RGBA), width, height}.
  function detectBlobs(img, color, opts = {}) {
    const c = Object.assign({}, DEF_COLOR, color || {});
    const W = img.width, H = img.height, d = img.data, N = W * H;
    const mask = new Uint8Array(N);
    for (let i = 0, p = 0; i < N; i++, p += 4) {
      const [h, s, v] = hsv(d[p], d[p + 1], d[p + 2]);
      if (s >= c.sMin && v >= c.vMin && hueDist(h, c.hue) <= c.tol) mask[i] = 1;
    }
    const minA = opts.minArea || Math.max(5, Math.round(N * 0.000012));
    const maxA = opts.maxArea || Math.round(N * 0.01);
    const blobs = [], stack = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      if (mask[i] !== 1) continue;
      let sp = 0, area = 0, sx = 0, sy = 0, x0 = W, x1 = 0, y0 = H, y1 = 0;
      stack[sp++] = i; mask[i] = 2;
      while (sp) {
        const j = stack[--sp], x = j % W, y = (j - x) / W;
        area++; sx += x; sy += y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && mask[j - 1] === 1) { mask[j - 1] = 2; stack[sp++] = j - 1; }
        if (x < W - 1 && mask[j + 1] === 1) { mask[j + 1] = 2; stack[sp++] = j + 1; }
        if (y > 0 && mask[j - W] === 1) { mask[j - W] = 2; stack[sp++] = j - W; }
        if (y < H - 1 && mask[j + W] === 1) { mask[j + W] = 2; stack[sp++] = j + W; }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      const fill = area / (bw * bh), aspect = Math.max(bw, bh) / Math.min(bw, bh);
      if (area < minA || area > maxA || fill < 0.3 || aspect > 4.5) continue;
      blobs.push({ x: sx / area + 0.5, y: sy / area + 0.5, a: area });
    }
    return blobs;
  }

  // Guess the sticker colour from one frame: the strongly saturated hue that gives 4–16 roundish blobs.
  function guessColor(img, opts = {}) {
    const d = img.data, N = img.width * img.height, bins = new Array(36).fill(0);
    for (let i = 0, p = 0; i < N; i += 2, p += 8) {
      const [h, s, v] = hsv(d[p], d[p + 1], d[p + 2]);
      if (s >= 0.55 && v >= 0.35) bins[Math.floor(h / 10) % 36]++;
    }
    const order = bins.map((n, i) => [n, i]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 8);
    let best = null;
    const want = opts.expect || 9;
    for (const [, i] of order) {
      const hue = i * 10 + 5, bl = detectBlobs(img, { hue, tol: 22 });
      if (bl.length < 4 || bl.length > 18) continue;
      const score = Math.abs(bl.length - want) - (hueDist(hue, 25) > 30 ? 1 : 0); // prefer non-skin hues
      if (!best || score < best.score) best = { hue, tol: 22, score, n: bl.length };
    }
    return best;
  }
  function colorAt(img, x, y) {
    const W = img.width, H = img.height, hs = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = clamp(Math.round(x) + dx, 0, W - 1), yy = clamp(Math.round(y) + dy, 0, H - 1), p = (yy * W + xx) * 4;
      const [h, s, v] = hsv(img.data[p], img.data[p + 1], img.data[p + 2]);
      if (s >= 0.35 && v >= 0.25) hs.push(h);
    }
    if (hs.length < 5) return null;
    // circular mean of hue
    const sx = mean(hs.map((h) => Math.cos(h * D2R))), sy = mean(hs.map((h) => Math.sin(h * D2R)));
    return { hue: (Math.atan2(sy, sx) * R2D + 360) % 360, tol: 20 };
  }

  // ---------- tracking ----------
  // frames: [{t, blobs}] → tracks [{id, pts: Array(nFrames) of {x,y}|null}]
  function buildTracks(frames, opts = {}) {
    const n = frames.length, gate = opts.gate || 14, maxGap = opts.maxGap || 4, maxStep = opts.maxStep || 45;
    const tracks = [];
    for (let f = 0; f < n; f++) {
      const bl = frames[f].blobs || [];
      const act = tracks.filter((t) => f - t.lastF <= maxGap);
      const pairs = [];
      for (const t of act) {
        // constant-acceleration prediction (circular pedal motion is predicted much better than with velocity only)
        const g = f - t.lastF, px = t.last.x + t.vx * g + 0.5 * t.ax * g * g, py = t.last.y + t.vy * g + 0.5 * t.ay * g * g;
        const lim = t.n < 3 ? maxStep * g : gate * (0.6 + 0.4 * g) + 0.8 * Math.hypot(t.vx, t.vy) * g;
        bl.forEach((b, j) => { const dd = Math.hypot(b.x - px, b.y - py); if (dd <= lim) pairs.push([dd, t, j]); });
      }
      pairs.sort((a, b) => a[0] - b[0]);
      const usedT = new Set(), usedB = new Set();
      for (const [, t, j] of pairs) {
        if (usedT.has(t) || usedB.has(j)) continue;
        usedT.add(t); usedB.add(j);
        const b = bl[j], g = f - t.lastF;
        const vx = (b.x - t.last.x) / g, vy = (b.y - t.last.y) / g;
        if (t.n >= 2) { t.ax = 0.7 * (vx - t.vx) / g; t.ay = 0.7 * (vy - t.vy) / g; }
        t.vx = vx; t.vy = vy;
        t.last = { x: b.x, y: b.y }; t.lastF = f; t.pts[f] = { x: b.x, y: b.y, a: b.a }; t.n++;
      }
      bl.forEach((b, j) => {
        if (usedB.has(j)) return;
        const t = { id: tracks.length, pts: new Array(n).fill(null), last: { x: b.x, y: b.y }, lastF: f, vx: 0, vy: 0, ax: 0, ay: 0, n: 1 };
        t.pts[f] = { x: b.x, y: b.y, a: b.a }; t.first = f; tracks.push(t);
      });
    }
    return mergeFragments(tracks, opts);
  }
  // Join pieces of a slow marker that was hidden for a while (e.g. the elbow while the knee passes over it).
  function mergeFragments(tracks, opts = {}) {
    const md = opts.mergeDist || 10, mg = opts.mergeGap || 60;
    const ts = [...tracks].sort((a, b) => a.first - b.first), dead = new Set();
    for (const A of ts) {
      if (dead.has(A)) continue;
      let changed = true;
      while (changed) {
        changed = false;
        const pa = A.pts.filter(Boolean).slice(-6);
        if (pa.length < 3) break;
        const sp = Math.hypot(pa[pa.length - 1].x - pa[0].x, pa[pa.length - 1].y - pa[0].y) / (pa.length - 1);
        if (sp > 2) break;
        let best = null;
        for (const B of ts) {
          if (B === A || dead.has(B) || B.first <= A.lastF || B.first - A.lastF > mg) continue;
          const d = Math.hypot(B.pts[B.first].x - A.last.x, B.pts[B.first].y - A.last.y);
          if (d < md && (!best || B.first < best.first)) best = B;
        }
        if (best) { best.pts.forEach((p, i) => { if (p) A.pts[i] = p; }); A.last = best.last; A.lastF = best.lastF; A.n += best.n; dead.add(best); changed = true; }
      }
    }
    return tracks.filter((t) => !dead.has(t));
  }

  // ---------- small numeric helpers ----------
  function solve(A, b) { // Gaussian elimination with partial pivoting
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) { if (r === c) continue; const k = M[r][c] / M[c][c]; for (let k2 = c; k2 <= n; k2++) M[r][k2] -= k * M[c][k2]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  function lsq(rows, ys) {
    const m = rows[0].length, A = Array.from({ length: m }, () => new Array(m).fill(0)), b = new Array(m).fill(0);
    rows.forEach((r, i) => { for (let a = 0; a < m; a++) { b[a] += r[a] * ys[i]; for (let c = 0; c < m; c++) A[a][c] += r[a] * r[c]; } });
    return solve(A, b);
  }
  function fitCircle(pts) { // Kåsa fit
    const mx = mean(pts.map((p) => p.x)), my = mean(pts.map((p) => p.y));
    const s = lsq(pts.map((p) => [p.x - mx, p.y - my, 1]), pts.map((p) => sq(p.x - mx) + sq(p.y - my)));
    if (!s) return null;
    const cx = s[0] / 2 + mx, cy = s[1] / 2 + my, r = Math.sqrt(s[2] + sq(s[0] / 2) + sq(s[1] / 2));
    const res = Math.sqrt(mean(pts.map((p) => sq(Math.hypot(p.x - cx, p.y - cy) - r))));
    return { x: cx, y: cy, r, res };
  }
  function fitEllipseRatio(pts) { // conic fit a x² + b xy + c y² + d x + e y = 1 (centred, scaled)
    const mx = mean(pts.map((p) => p.x)), my = mean(pts.map((p) => p.y));
    const sc = Math.sqrt(mean(pts.map((p) => sq(p.x - mx) + sq(p.y - my)))) || 1;
    const s = lsq(pts.map((p) => { const x = (p.x - mx) / sc, y = (p.y - my) / sc; return [x * x, x * y, y * y, x, y]; }), pts.map(() => 1));
    if (!s) return null;
    const [a, b, c] = s, tr = a + c, det = a * c - b * b / 4;
    if (det <= 0) return null;
    const disc = Math.sqrt(Math.max(0, tr * tr / 4 - det)), l1 = tr / 2 + disc, l2 = tr / 2 - disc;
    // minor axis direction = eigenvector of the larger eigenvalue
    let ex = b / 2, ey = l1 - a; if (Math.hypot(ex, ey) < 1e-9) { ex = l1 - c; ey = b / 2; } if (Math.hypot(ex, ey) < 1e-9) { ex = 1; ey = 0; }
    const en = Math.hypot(ex, ey);
    return { ratio: Math.sqrt(l2 / l1), minor: { x: ex / en, y: ey / en } }; // minor/major axis ratio
  }
  const HARM = 4;
  const fBasis = (th) => { const r = [1]; for (let k = 1; k <= HARM; k++) r.push(Math.cos(k * th * D2R), Math.sin(k * th * D2R)); return r; };
  function fourier(ths, ys) {
    if (ths.length < 2 * HARM + 6) return null;
    const c = lsq(ths.map(fBasis), ys);
    if (!c) return null;
    const ev = (th) => fBasis(th).reduce((s, b, i) => s + b * c[i], 0);
    const res = std(ys.map((y, i) => y - ev(ths[i])));
    let mn = Infinity, mx = -Infinity, thMin = 0, thMax = 0;
    for (let th = 0; th < 360; th += 0.5) { const v = ev(th); if (v < mn) { mn = v; thMin = th; } if (v > mx) { mx = v; thMax = th; } }
    return { ev, res, min: mn, max: mx, thMin, thMax };
  }

  // ---------- side view ----------
  const SIDE_LABELS = ['hip', 'knee', 'ankle', 'pedal', 'shoulder', 'elbow', 'wrist', 'axleF', 'axleR'];
  const LABEL_CS = { hip: 'kyčel', knee: 'koleno', ankle: 'kotník', pedal: 'pedál', shoulder: 'rameno', elbow: 'loket', wrist: 'zápěstí', axleF: 'přední osa', axleR: 'zadní osa', kneeL: 'levé koleno', kneeR: 'pravé koleno', ankleL: 'levý kotník', ankleR: 'pravý kotník' };
  const cover = (t) => t.pts.filter(Boolean).length / t.pts.length;
  const ptsOf = (t) => t.pts.filter(Boolean);
  function pairCV(a, b) {
    const ds = [];
    for (let i = 0; i < a.pts.length; i++) if (a.pts[i] && b.pts[i]) ds.push(dist(a.pts[i], b.pts[i]));
    if (ds.length < 8) return { cv: Infinity, m: NaN, n: ds.length };
    const m = mean(ds); return { cv: std(ds) / m, m, n: ds.length };
  }
  const tmean = (t) => { const p = ptsOf(t); return { x: mean(p.map((q) => q.x)), y: mean(p.map((q) => q.y)) }; };
  const tspread = (t) => { const p = ptsOf(t); return Math.hypot(std(p.map((q) => q.x)), std(p.map((q) => q.y))); };

  // Assign anatomical labels to tracks by motion and constant segment lengths.
  function labelSide(tracks, frames) {
    const long = tracks.filter((t) => cover(t) >= 0.4);
    const out = { labels: {}, notes: [] };
    // pedal: best circle with a full turn
    let pedal = null, circ = null; const circles = [];
    for (const t of tracks.filter((x) => cover(x) >= 0.1)) {
      const p = ptsOf(t); if (p.length < 15) continue;
      const c = fitCircle(p); if (!c || c.r < 8) continue;
      const angs = new Set(p.map((q) => Math.floor(((Math.atan2(q.y - c.y, q.x - c.x) * R2D) + 360) % 360 / 30)));
      if (angs.size < 8) continue;
      if (c.res / c.r < 0.08) circles.push({ t, c });
    }
    // the ankle also draws a near-circle of the same size, but its centre sits higher than the crank centre
    if (circles.length) {
      const maxR = Math.max(...circles.map((x) => x.c.r));
      const big = circles.filter((x) => x.c.r >= 0.6 * maxR);
      const low = big.reduce((a, b) => (b.c.y > a.c.y ? b : a));
      pedal = low.t; circ = low.c;
    }
    if (!pedal) { out.notes.push('no_pedal'); return out; }
    // rebuild the pedal from every frame's blob on that circle (the fastest marker fragments most easily)
    const cs = circleSeries(frames, circ);
    if (cs.filter(Boolean).length > ptsOf(pedal).length) {
      const t = { id: tracks.length, pts: cs, n: cs.filter(Boolean).length }; tracks.push(t); pedal = t;
      const c2 = fitCircle(ptsOf(t)); if (c2) circ = c2;
    }
    out.labels.pedal = pedal.id; const R = circ.r, BB = { x: circ.x, y: circ.y };
    out.bb = BB; out.r = R;
    const rest = long.filter((t) => t !== pedal);
    // axles: two static markers, either side of the crank, about the crank height
    const stat = rest.filter((t) => tspread(t) < 0.08 * R && Math.abs(tmean(t).y - BB.y) < 1.5 * R);
    let ax = null;
    for (let i = 0; i < stat.length; i++) for (let j = i + 1; j < stat.length; j++) {
      const a = tmean(stat[i]), b = tmean(stat[j]);
      if ((a.x - BB.x) * (b.x - BB.x) >= 0 || Math.abs(a.x - b.x) < 3.5 * R) continue;
      const sc = Math.abs(a.y - b.y) / Math.abs(a.x - b.x);
      if (sc < 0.15 && (!ax || sc < ax.sc)) ax = { i: stat[i], j: stat[j], sc };
    }
    const body = rest.filter((t) => !ax || (t !== ax.i && t !== ax.j));
    // ankle: rigid with the pedal, close to it
    let ankle = null, ankleCV = Infinity;
    for (const t of body) { const q = pairCV(t, pedal); if (q.m > 0.25 * R && q.m < 1.3 * R && q.cv < 0.15 && q.cv < ankleCV) { ankle = t; ankleCV = q.cv; } }
    if (!ankle) { out.notes.push('no_ankle'); return out; }
    // knee: constant shank length
    let knee = null, kneeCV = Infinity;
    for (const t of body) { if (t === ankle) continue; const q = pairCV(t, ankle); if (q.m > 1.6 * R && q.m < 4 * R && q.cv < 0.08 && tmean(t).y < tmean(ankle).y && q.cv < kneeCV) { knee = t; kneeCV = q.cv; } }
    if (!knee) { out.notes.push('no_knee'); return out; }
    let hip = null, hipCV = Infinity;
    for (const t of body) { if (t === ankle || t === knee) continue; const q = pairCV(t, knee); if (q.m > 1.6 * R && q.m < 4 * R && q.cv < 0.08 && tspread(t) < 0.5 * R && tmean(t).y < tmean(knee).y + 0.3 * R && q.cv < hipCV) { hip = t; hipCV = q.cv; } }
    if (!hip) { out.notes.push('no_hip'); return out; }
    Object.assign(out.labels, { ankle: ankle.id, knee: knee.id, hip: hip.id });
    // forward = direction the pedal moves at the top of the stroke (image y grows downwards)
    let fdx = 0;
    for (let i = 1; i < pedal.pts.length; i++) { const a = pedal.pts[i - 1], b = pedal.pts[i]; if (a && b && b.y < BB.y - 0.6 * R && a.y < BB.y - 0.6 * R) fdx += b.x - a.x; }
    const fwd = fdx >= 0 ? 1 : -1; out.fwd = fwd;
    if (ax) { const a = tmean(ax.i); const front = (a.x - BB.x) * fwd > 0 ? ax.i : ax.j; out.labels.axleF = front.id; out.labels.axleR = (front === ax.i ? ax.j : ax.i).id; }
    // upper body: best permutation by constant arm lengths and plausible order
    const up = body.filter((t) => t !== ankle && t !== knee && t !== hip && tmean(t).y < BB.y - 1.2 * R).sort((a, b) => cover(b) - cover(a)).slice(0, 8);
    const hm = tmean(hip);
    let best = null;
    for (const s of up) for (const e of up) for (const w of up) {
      if (s === e || e === w || s === w) continue;
      const sm = tmean(s), em = tmean(e), wm = tmean(w);
      if (sm.y > hm.y - 0.15 * R) continue; // shoulder above hip (TT torso can be nearly flat)
      if ((wm.x - sm.x) * fwd <= 0) continue; // hands ahead of shoulder
      const a = pairCV(hip, s), b = pairCV(s, e), c = pairCV(e, w);
      if (a.m < 2.2 * R || a.m > 5 * R || b.m < 0.9 * R || b.m > 2.6 * R || c.m < 0.8 * R || c.m > 2.4 * R) continue;
      const score = a.cv + b.cv + c.cv;
      if (score < 0.25 && (!best || score < best.score)) best = { score, s, e, w };
    }
    if (best) Object.assign(out.labels, { shoulder: best.s.id, elbow: best.e.id, wrist: best.w.id });
    else out.notes.push('no_upper');
    return out;
  }

  // Per frame, the blob lying on the crank circle, continuing the rotation.
  function circleSeries(frames, c) {
    const tol = Math.max(2.5, 0.08 * c.r), out = new Array(frames.length).fill(null);
    let prevA = null, prevF = -1, w = null;
    frames.forEach((fr, f) => {
      const cand = (fr.blobs || []).filter((b) => Math.abs(Math.hypot(b.x - c.x, b.y - c.y) - c.r) < tol);
      if (!cand.length) return;
      let pick = cand[0];
      if (cand.length > 1 && prevA != null && w != null) {
        const exp = prevA + w * (f - prevF);
        const dA = (b) => { let d = Math.atan2(b.y - c.y, b.x - c.x) - exp; d = ((d + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return Math.abs(d); };
        pick = cand.reduce((a, b) => (dA(b) < dA(a) ? b : a));
      } else if (cand.length > 1) pick = cand.reduce((a, b) => (Math.abs(Math.hypot(b.x - c.x, b.y - c.y) - c.r) < Math.abs(Math.hypot(a.x - c.x, a.y - c.y) - c.r) ? b : a));
      const a = Math.atan2(pick.y - c.y, pick.x - c.x);
      if (prevA != null && f - prevF <= 3) { let d = a - prevA; d = ((d + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; const wi = d / (f - prevF); w = w == null ? wi : 0.7 * w + 0.3 * wi; }
      prevA = a; prevF = f; out[f] = { x: pick.x, y: pick.y, a: pick.a };
    });
    return out;
  }

  // Re-track with fixed identities (seeded from labelled tracks), tolerant to short gaps.
  function relabelSeries(frames, tracks, labels) {
    const n = frames.length, series = {};
    const byId = Object.fromEntries(tracks.map((t) => [t.id, t]));
    const keys = Object.keys(labels).filter((k) => byId[labels[k]]);
    keys.forEach((k) => (series[k] = byId[labels[k]].pts.slice()));
    // fill gaps where an unassigned blob sits right where the label is expected
    for (let f = 0; f < n; f++) {
      const taken = new Set(keys.map((k) => series[k][f]).filter(Boolean).map((p) => p.x + ',' + p.y));
      for (const k of keys) {
        if (series[k][f]) continue;
        let a = null, b = null; // nearest known before and after
        for (let g = f - 1; g >= Math.max(0, f - 3); g--) if (series[k][g]) { a = { f: g, p: series[k][g] }; break; }
        for (let g = f + 1; g <= Math.min(n - 1, f + 3); g++) if (series[k][g]) { b = { f: g, p: series[k][g] }; break; }
        if (!a || !b) continue;
        const r = (f - a.f) / (b.f - a.f), ex = { x: a.p.x + (b.p.x - a.p.x) * r, y: a.p.y + (b.p.y - a.p.y) * r };
        const lim = 0.35 * dist(a.p, b.p) + 6;
        let bestB = null, bd = Infinity;
        for (const bl of frames[f].blobs || []) { if (taken.has(bl.x + ',' + bl.y)) continue; const dd = dist(bl, ex); if (dd < lim && dd < bd) { bd = dd; bestB = bl; } }
        if (bestB) { series[k][f] = { x: bestB.x, y: bestB.y, a: bestB.a }; taken.add(bestB.x + ',' + bestB.y); }
      }
    }
    return series;
  }

  // Joint angles and positions from labelled series. series[label][frame] = {x,y}|null (image px).
  function analyzeSide(series, frames, opt = {}) {
    const crank = opt.crankMm || 172.5, n = frames.length;
    const q = { problems: [], warnings: [] }, m = {};
    // a blob much bigger than usual for that sticker is two stickers touching: its centre is wrong
    const s3 = {};
    for (const k of Object.keys(series)) {
      const ar = series[k].filter((p) => p && p.a).map((p) => p.a), ma = median(ar);
      s3[k] = series[k].map((p) => (p && p.a && ma && p.a > 1.5 * ma ? null : p));
    }
    series = s3;
    const need = ['hip', 'knee', 'ankle', 'pedal'];
    for (const k of need) if (!series[k]) { q.problems.push('missing_' + k); }
    if (q.problems.length) return { quality: q, metrics: m };
    const ped = series.pedal.filter(Boolean);
    if (ped.length < 20) { q.problems.push('gaps_pedal'); return { quality: q, metrics: m }; }
    const el = fitEllipseRatio(ped), ratio = el ? el.ratio : null;
    q.ellipse = ratio;
    if (ratio == null || ratio < 0.94) q.problems.push('camera_angle'); else if (ratio < 0.97) q.warnings.push('camera_angle_slight');
    // undo a slight camera turn: stretch along the ellipse's minor axis so the crank path is a circle again
    if (ratio && ratio >= 0.9 && ratio < 0.998) {
      const k = 1 / ratio, mn = el.minor, c0 = { x: mean(ped.map((p) => p.x)), y: mean(ped.map((p) => p.y)) };
      const fix = (p) => { if (!p) return p; const dx = p.x - c0.x, dy = p.y - c0.y, d = dx * mn.x + dy * mn.y; return { x: p.x + (k - 1) * d * mn.x, y: p.y + (k - 1) * d * mn.y }; };
      const s2 = {}; for (const key of Object.keys(series)) s2[key] = series[key].map(fix); series = s2;
    }
    const circ = fitCircle(series.pedal.filter(Boolean));
    const R = circ.r; const BB = { x: circ.x, y: circ.y };
    q.crankPx = R;
    if (R < 22) q.problems.push('too_small'); else if (R < 35) q.warnings.push('small');
    const mmPx = crank / R;
    // reference axes: forward along the axle line (or image horizontal), up perpendicular
    let fdx = 0;
    for (let i = 1; i < n; i++) { const a = series.pedal[i - 1], b = series.pedal[i]; if (a && b && a.y < BB.y - 0.6 * R && b.y < BB.y - 0.6 * R) fdx += b.x - a.x; }
    const fwd = fdx >= 0 ? 1 : -1;
    let u = { x: fwd, y: 0 }, hasAxles = false;
    if (series.axleF && series.axleR) {
      const F = series.axleF.filter(Boolean), Rr = series.axleR.filter(Boolean);
      if (F.length > 5 && Rr.length > 5) {
        const fm = { x: median(F.map((p) => p.x)), y: median(F.map((p) => p.y)) }, rm = { x: median(Rr.map((p) => p.x)), y: median(Rr.map((p) => p.y)) };
        const L = dist(fm, rm); u = { x: (fm.x - rm.x) / L, y: (fm.y - rm.y) / L }; hasAxles = true;
        m.wheelbaseMm = L * mmPx; m.frameTilt = Math.atan2(-(fm.y - rm.y), Math.abs(fm.x - rm.x)) * R2D;
        if (u.x * fwd < 0) { q.problems.push('axles_order'); }
      }
    }
    if (!hasAxles) q.warnings.push('no_axles');
    const v = { x: u.y, y: -u.x }; if (v.y > 0) { v.x = -v.x; v.y = -v.y; } // up in image is -y
    const toB = (p) => p && { x: ((p.x - BB.x) * u.x + (p.y - BB.y) * u.y) * mmPx, y: ((p.x - BB.x) * v.x + (p.y - BB.y) * v.y) * mmPx };
    const B = {}; for (const k of Object.keys(series)) B[k] = series[k].map(toB);
    // crank angle: 0 = top, 90 = forward horizontal, 180 = bottom
    const th = B.pedal.map((p) => (p ? (Math.atan2(p.x, p.y) * R2D + 360) % 360 : null));
    // revolutions
    let turns = 0, prev = null, back = 0, stroke = new Array(n).fill(null), si = 0;
    for (let i = 0; i < n; i++) {
      if (th[i] == null) continue;
      if (prev != null) { let d = th[i] - prev; if (d < -180) d += 360; if (d > 180) d -= 360; if (d < 0) back++; turns += d; if (prev > 300 && th[i] < 60) si++; }
      stroke[i] = si; prev = th[i];
    }
    const dur = (frames[n - 1].t - frames[0].t) || 1;
    m.strokes = Math.floor(turns / 360); m.cadence = turns / 360 / dur * 60;
    if (back > n * 0.15) q.problems.push('direction');
    if (m.strokes < 5) q.problems.push('few_strokes'); else if (m.strokes < 8) q.warnings.push('few_strokes_soft');
    // coverage of the needed markers
    const cov = (k) => (series[k] ? series[k].filter(Boolean).length / n : 0);
    q.coverage = Object.fromEntries(Object.keys(series).map((k) => [k, Math.round(cov(k) * 100) / 100]));
    for (const k of need) if (cov(k) < 0.6) q.problems.push('gaps_' + k);
    // segment lengths stay constant if markers are right
    const segCV = (a, b) => { const ds = []; for (let i = 0; i < n; i++) if (B[a][i] && B[b][i]) ds.push(dist(B[a][i], B[b][i])); return { cv: std(ds) / mean(ds), m: mean(ds) }; };
    const thigh = segCV('hip', 'knee'), shank = segCV('knee', 'ankle');
    m.thighMm = thigh.m; m.shankMm = shank.m; q.segCV = Math.max(thigh.cv, shank.cv);
    if (q.segCV > 0.07) q.problems.push('markers_slip'); else if (q.segCV > 0.045) q.warnings.push('markers_slip_soft');
    if (thigh.m < 250 || thigh.m > 650 || shank.m < 250 || shank.m > 650) q.problems.push('scale');
    // knee flexion over the crank cycle
    const kTh = [], kV = [], kS = [], hTh = [], hV = [];
    for (let i = 0; i < n; i++) {
      if (th[i] == null || !B.hip[i] || !B.knee[i] || !B.ankle[i]) continue;
      kTh.push(th[i]); kV.push(180 - angleAt(B.hip[i], B.knee[i], B.ankle[i])); kS.push(stroke[i]);
      if (B.shoulder && B.shoulder[i]) { hTh.push(th[i]); hV.push(angleAt(B.shoulder[i], B.hip[i], B.knee[i])); }
    }
    const kf = fourier(kTh, kV);
    if (!kf) { q.problems.push('few_samples'); return { quality: q, metrics: m }; }
    m.kneeExt = kf.min; m.kneeExtAt = kf.thMin; m.kneeFlexTop = kf.max; m.kneeNoise = kf.res;
    // per-stroke knee extension (residual around the global minimum)
    const per = {};
    kTh.forEach((t, i) => { let d = Math.abs(t - kf.thMin); if (d > 180) d = 360 - d; if (d <= 45) (per[kS[i]] = per[kS[i]] || []).push(kV[i] - kf.ev(t)); });
    const sv = Object.values(per).filter((a) => a.length >= 2).map((a) => kf.min + mean(a));
    m.kneeExtStrokes = sv.length; m.kneeExtSpread = std(sv);
    if (sv.length < 4) q.warnings.push('few_bottom');
    if (m.kneeExtSpread > 4) q.problems.push('unsteady'); else if (m.kneeExtSpread > 2.5) q.warnings.push('unsteady_soft');
    // knee forward of pedal spindle at 3 o'clock
    const dTh = [], dV = [];
    for (let i = 0; i < n; i++) if (th[i] != null && B.knee[i]) { dTh.push(th[i]); dV.push(B.knee[i].x - B.pedal[i].x); }
    const df = fourier(dTh, dV); if (df) m.kneeOverPedal = df.ev(90);
    // hip: vertical bounce per stroke, drift over the clip, setback behind the crank
    const hy = {}, hx = [], ht = [];
    for (let i = 0; i < n; i++) if (B.hip[i]) { (hy[stroke[i]] = hy[stroke[i]] || []).push(B.hip[i].y); hx.push(B.hip[i].x); ht.push(frames[i].t); }
    m.hipBounce = median(Object.values(hy).filter((a) => a.length >= 6).map((a) => Math.max(...a) - Math.min(...a)));
    if (ht.length > 10) { const c = lsq(ht.map((t) => [1, t]), hx); if (c) m.hipDrift = c[1] * dur; }
    m.hipBehindBB = -mean(hx); m.hipHeight = mean(B.hip.filter(Boolean).map((p) => p.y));
    m.seatAngle = Math.atan2(m.hipHeight, -m.hipBehindBB) * R2D; // effective seat-tube angle from horizontal (forward)
    // ankle position at full extension (for the saddle-height model)
    const aTh = [], aX = [], aY = [], hX = [], hY = [];
    for (let i = 0; i < n; i++) if (th[i] != null && B.ankle[i] && B.hip[i]) { aTh.push(th[i]); aX.push(B.ankle[i].x); aY.push(B.ankle[i].y); hX.push(B.hip[i].x); hY.push(B.hip[i].y); }
    const fx = fourier(aTh, aX), fy = fourier(aTh, aY), gx = fourier(aTh, hX), gy = fourier(aTh, hY);
    if (fx && fy && gx && gy) { m.ankleAtExt = { x: fx.ev(kf.thMin), y: fy.ev(kf.thMin) }; m.hipAtExt = { x: gx.ev(kf.thMin), y: gy.ev(kf.thMin) }; }
    // upper body
    if (B.shoulder && B.elbow && B.wrist) {
      const tor = [], sh = [], el = [], sb = [];
      for (let i = 0; i < n; i++) {
        const H = B.hip[i], Sx = B.shoulder[i], E = B.elbow[i], Wr = B.wrist[i];
        if (H && Sx) { tor.push(Math.atan2(Sx.y - H.y, Sx.x - H.x) * R2D); sb.push(Sx.y); }
        if (H && Sx && E) sh.push(angleAt(H, Sx, E));
        if (Sx && E && Wr) el.push(angleAt(Sx, E, Wr));
      }
      if (tor.length > 10) { m.torso = mean(tor); m.torsoSd = std(tor); m.shoulderBounce = Math.max(...sb) - Math.min(...sb) > 0 ? 2 * std(sb) * 1.4 : 0; }
      if (sh.length > 10) m.shoulderAng = mean(sh);
      if (el.length > 10) { m.elbowInc = mean(el); m.elbowFlex = 180 - m.elbowInc; }
      if (hV.length > 2 * HARM + 6) { const hf = fourier(hTh, hV); if (hf) m.hipClosed = hf.min; }
      const cu = Math.min(cov('shoulder'), cov('elbow'), cov('wrist'));
      if (cu < 0.5) { q.warnings.push('upper_gaps'); }
      const arm = segCV('shoulder', 'elbow'), fa = segCV('elbow', 'wrist');
      if (Math.max(arm.cv, fa.cv) > 0.08) q.warnings.push('upper_slip');
    } else q.warnings.push('no_upper');
    q.hasAxles = hasAxles; q.mmPx = mmPx; q.fwd = fwd;
    return { quality: q, metrics: m };
  }

  // Saddle change (mm along the seat line, + = up) that moves knee flexion at full extension to target.
  function saddleForKnee(m, targetFlex) {
    if (!m.ankleAtExt || !m.hipAtExt || !m.thighMm || !m.shankMm) return null;
    const L1 = m.thighMm, L2 = m.shankMm, inc = (180 - targetFlex) * D2R;
    const dt = Math.sqrt(L1 * L1 + L2 * L2 - 2 * L1 * L2 * Math.cos(inc));
    const H = m.hipAtExt, A = m.ankleAtExt, len = Math.hypot(H.x, H.y), s = { x: H.x / len, y: H.y / len }; // seat line through the crank centre
    const w = { x: H.x - A.x, y: H.y - A.y }, b = w.x * s.x + w.y * s.y, c = w.x * w.x + w.y * w.y - dt * dt, disc = b * b - c;
    if (disc < 0) return null;
    const r1 = -b + Math.sqrt(disc), r2 = -b - Math.sqrt(disc);
    return Math.abs(r1) < Math.abs(r2) ? r1 : r2;
  }

  // ---------- front view ----------
  function labelFront(tracks) {
    const long = tracks.filter((t) => cover(t) >= 0.4);
    const moving = long.filter((t) => { const p = ptsOf(t); return std(p.map((q) => q.y)) > 3; });
    if (moving.length < 2) return { labels: {}, notes: ['front_few'] };
    const xs = moving.map((t) => tmean(t).x), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    const out = { labels: {}, notes: [] };
    for (const [side, sel] of [['L', (t) => tmean(t).x < mid], ['R', (t) => tmean(t).x >= mid]]) {
      const g = moving.filter(sel).sort((a, b) => tmean(a).y - tmean(b).y);
      if (g.length >= 2) { out.labels['knee' + side] = g[0].id; out.labels['ankle' + side] = g[g.length - 1].id; }
      else if (g.length === 1) out.labels['knee' + side] = g[0].id;
    }
    return out;
  }
  function analyzeFront(series, frames, opt = {}) {
    const crank = opt.crankMm || 172.5, q = { problems: [], warnings: [] }, m = { legs: {} };
    // video left is rider's right when the camera faces the rider
    for (const side of ['L', 'R']) {
      const K = series['knee' + side], A = series['ankle' + side];
      if (!K) continue;
      const ky = K.filter(Boolean).map((p) => p.y);
      if (ky.length < 30) continue;
      // strokes from knee height: split at local maxima of y (knee lowest)
      const mid = (Math.max(...ky) + Math.min(...ky)) / 2, seg = []; let cur = [], above = null;
      K.forEach((p) => { if (!p) return; const a = p.y < mid; if (above === false && a && cur.length) { seg.push(cur); cur = []; } above = a; cur.push(p); });
      const segs = seg.filter((s) => s.length >= 6);
      let scale = null;
      if (A) { const ay = []; const segA = []; let c2 = [], ab = null; A.forEach((p, i) => { if (!p || !K[i]) return; const a = K[i].y < mid; if (ab === false && a && c2.length) { segA.push(c2); c2 = []; } ab = a; c2.push(p.y); }); segA.filter((s) => s.length >= 6).forEach((s) => ay.push(Math.max(...s) - Math.min(...s))); if (ay.length >= 3) scale = (2 * crank) / median(ay); }
      const lat = segs.map((s) => Math.max(...s.map((p) => p.x)) - Math.min(...s.map((p) => p.x)));
      const leg = { strokes: segs.length, latPx: median(lat), latSd: std(lat) };
      if (scale) { leg.latMm = leg.latPx * scale; leg.scaled = true; }
      // where is the knee at the top compared with the bottom of the stroke (inward = towards the other leg)
      const top = [], bot = [];
      segs.forEach((s) => { const sorted = [...s].sort((a, b) => a.y - b.y); top.push(sorted[0].x); bot.push(sorted[sorted.length - 1].x); });
      leg.topShiftPx = median(top) - median(bot);
      m.legs[side] = leg;
    }
    if (!Object.keys(m.legs).length) q.problems.push('front_none');
    for (const [s, l] of Object.entries(m.legs)) if (l.strokes < 5) q.warnings.push('front_few_' + s);
    return { quality: q, metrics: m };
  }

  // ---------- recommendations ----------
  const TARGETS = {
    kneeExt: [33, 43], // knee flexion at full extension, dynamic video (static 25–35° ≈ +8° when pedalling)
    hipClosed: { road: 45, tt: 40 },
    torso: { road: { comfort: [43, 56], sport: [35, 47], race: [27, 39] }, tt: { comfort: [18, 30], sport: [13, 25], race: [8, 20] } },
    shoulder: { road: [78, 102], tt: [80, 100] },
    elbowFlexRoad: [10, 40],
    elbowIncTT: [85, 120],
    kneeOverPedal: { road: [-55, 25], tt: [-30, 55] },
  };
  const PAIN = {
    kneeFront: { l: 'koleno zepředu', hint: 'Bolest kolena zepředu se u kola často dává do souvislosti s nízko nebo moc vpředu posazeným sedlem.' },
    kneeBack: { l: 'koleno zezadu', hint: 'Bolest v zákolení se u kola často dává do souvislosti s vysokým nebo moc vzadu posazeným sedlem.' },
    kneeSide: { l: 'koleno z boku', hint: 'Bolest kolena z boku často souvisí s natočením kufrů nebo s tím, jak koleno uhýbá do strany (ukáže pohled zepředu).' },
    back: { l: 'záda (bedra)', hint: 'Bederní záda často zlobí při moc dlouhém nebo nízkém posedu, nebo při vysokém sedle, kvůli kterému se pánev kolébá.' },
    neck: { l: 'krk a ramena', hint: 'Krk a ramena často zlobí, když jsou řídítka moc daleko nebo nízko.' },
    hands: { l: 'dlaně (brnění)', hint: 'Brnění dlaní často souvisí s velkou vahou na rukou (nízká nebo daleká řídítka, sedlo sklopené dopředu) nebo s propnutými lokty.' },
    seat: { l: 'sedací partie', hint: 'Otlaky nebo necitlivost v sedu často souvisí s výškou a sklonem sedla nebo s tvarem sedla. Sklon ani tvar sedla z videa změřit neumíme.' },
    feet: { l: 'chodidla (brnění)', hint: 'Brnění chodidel často souvisí s botami, vložkami nebo polohou kufrů. Z videa to posoudit neumíme.' },
  };
  const fmt = (x, d = 0) => (x == null || isNaN(x) ? '–' : (Math.round(x * 10 ** d) / 10 ** d).toFixed(d).replace('.', ','));
  const PROBLEM_TEXT = {
    camera_angle: 'Kamera nestojí kolmo na kolo (dráha pedálu je místo kruhu elipsa). Postav ji přesně z boku, objektiv ve výšce středu kola.',
    too_small: 'Kolo je na videu moc malé. Postav kameru blíž (2–3 m) nebo trochu přibliž, aby kolo zabíralo skoro celou šířku záběru.',
    direction: 'Na videu se nedá spolehlivě sledovat pedál (někde se ztrácí nebo přeskakuje). Zkus víc světla nebo 60 snímků za sekundu.',
    few_strokes: 'Na videu je málo celých otáček. Natoč aspoň 20 sekund plynulého šlapání.',
    markers_slip: 'Vzdálenosti mezi nálepkami na noze se během šlapání mění víc, než by měly. Nálepky asi nesedí na kloubech nebo se plete jejich pořadí. Zkontroluj přiřazení bodů nebo nálepky přelep.',
    scale: 'Délky stehna a lýtka vycházejí nesmyslně. Zkontroluj délku kliky a jestli je nálepka pedálu přesně na ose pedálu.',
    unsteady: 'Natažení kolena se mezi otáčkami liší o víc než 4°. Šlapeš nerovnoměrně, nebo se nálepky špatně sledují. Natoč video při klidném, stálém šlapání.',
    few_samples: 'Z videa se nepodařilo získat dost měření.',
    axles_order: 'Osy kol vycházejí obráceně. Zkontroluj přiřazení přední a zadní osy.',
  };
  const WARN_TEXT = {
    camera_angle_slight: 'Kamera není úplně kolmo. Výsledky berou větší rezervu.',
    small: 'Kolo je na videu menší, přesnost je o něco nižší.',
    no_axles: 'Bez nálepek na osách kol nevím, jestli kolo stojí vodorovně. Úhel trupu a poloha kolena jsou jen orientační.',
    few_strokes_soft: 'Otáček je málo. Pro přesnější výsledek natoč delší video.',
    markers_slip_soft: 'Nálepky na noze se trochu posouvají, přesnost je nižší.',
    unsteady_soft: 'Natažení kolena se mezi otáčkami trochu liší. Doporučení berou větší rezervu.',
    few_bottom: 'Spodní poloha pedálu je zachycená jen v málo otáčkách.',
    upper_gaps: 'Nálepky na horní polovině těla se často ztrácejí.',
    upper_slip: 'Nálepky na paži se posouvají, údaje o rukou jsou orientační.',
    no_upper: 'Bez nálepek na rameni, lokti a zápěstí neumím posoudit řídítka.',
  };
  const gapText = (k) => 'Nálepka „' + (LABEL_CS[k.replace('gaps_', '').replace('missing_', '')] || k) + '“ se na videu často ztrácí.';

  // profile: {bike:'road'|'tt', style:'comfort'|'sport'|'race', pains:[], saddleMm}
  function recommend(side, front, profile) {
    const p = Object.assign({ bike: 'road', style: 'sport', pains: [] }, profile || {});
    const out = { canJudge: true, blockers: [], notes: [], items: [], primary: null, posture: [], pains: [] };
    const add = (it) => out.items.push(it);
    if (side) {
      const q = side.quality, m = side.metrics;
      for (const pr of q.problems) out.blockers.push(PROBLEM_TEXT[pr] || gapText(pr));
      for (const w of q.warnings) if (WARN_TEXT[w]) out.notes.push(WARN_TEXT[w]);
      if (q.problems.length) out.canJudge = false;
      if (out.canJudge) {
        const margin = Math.max(1, m.kneeExtSpread || 0) + (q.warnings.includes('camera_angle_slight') ? 1 : 0);
        const [lo, hi] = TARGETS.kneeExt, k = m.kneeExt;
        // 1) saddle height
        let saddle = { area: 'saddle', title: 'Výška sedla', value: `natažení kolena dole ${fmt(k)}° ohnutí (cíl ${lo}–${hi}°)` };
        if (k < lo - margin || k > hi + margin) {
          const up = k > hi; // too bent at the bottom → saddle too low → raise
          const target = up ? hi - 2 : lo + 2, total = saddleForKnee(m, target);
          const tot = total == null ? null : Math.abs(total);
          const step = tot == null ? 4 : clamp(Math.round(tot), 3, 5);
          saddle = Object.assign(saddle, {
            level: 'change', dir: up ? 'up' : 'down', totalMm: tot, stepMm: step,
            text: `Noha je dole ${up ? 'hodně pokrčená' : 'skoro propnutá'}. ${up ? 'Zvedni' : 'Sniž'} sedlo o ${step} mm${tot && tot > step + 1 ? ` (celkem to vychází zhruba na ${fmt(Math.max(step, tot * 0.8))}–${fmt(tot * 1.2)} mm, ale po krocích)` : ''}, 1–2 týdny tak jezdi a natoč nové video.`,
          });
          if (!up && m.hipBounce > 20) saddle.text += ' Sedí s tím i to, že se pánev v sedle kolébá nahoru a dolů.';
        } else if (k < lo || k > hi) {
          saddle = Object.assign(saddle, { level: 'edge', text: `Jsi na hraně rozsahu, ale v rámci přesnosti měření. Měnit bych to nechal, pokud tě nic nebolí. Kdyby ano, zkus ${k > hi ? 'zvednout' : 'snížit'} sedlo o 3 mm.` });
        } else saddle = Object.assign(saddle, { level: 'ok', text: 'Výška sedla vychází dobře.' });
        add(saddle);
        if (m.kneeFlexTop > 118) out.notes.push(`Koleno je nahoře hodně ohnuté (${fmt(m.kneeFlexTop)}°). Pokud tě tlačí koleno nebo kyčel, pomůže spíš kratší klika než změna sedla. To je ale až další krok.`);
        // 2) saddle fore-aft
        if (m.kneeOverPedal != null) {
          const [a, b] = TARGETS.kneeOverPedal[p.bike], v = m.kneeOverPedal, rough = !q.hasAxles;
          const it = { area: 'setback', title: 'Sedlo dopředu / dozadu', value: `koleno ${v >= 0 ? 'před' : 'za'} osou pedálu o ${fmt(Math.abs(v))} mm (vodorovná klika vpředu)` };
          const seatCos = Math.cos((m.seatAngle || 73) * D2R);
          if (!rough && (v > b + 10 || v < a - 10)) {
            const back = v > b; const comp = Math.max(1, Math.round(5 * seatCos));
            Object.assign(it, { level: 'consider', dir: back ? 'back' : 'forward', text: `Koleno je ${back ? 'dost vpředu' : 'dost vzadu'}. Zvaž posun sedla ${back ? 'dozadu' : 'dopředu'} o 5 mm a zároveň ho ${back ? 'sniž' : 'zvedni'} asi o ${comp} mm, aby výška zůstala stejná. Tohle je slabší pravidlo než výška sedla, takže to dělej jen když máš potíže, a až po výšce sedla.` });
          } else Object.assign(it, { level: 'ok', text: rough ? 'Bez os kol jen orientačně: poloha kolena nevypadá extrémně.' : 'Poloha sedla dopředu a dozadu vypadá v normálu.' });
          add(it);
        }
        // 3) cockpit
        if (m.torso != null) {
          const [tlo, thi] = TARGETS.torso[p.bike][p.style] || TARGETS.torso[p.bike].sport;
          const [slo, shi] = TARGETS.shoulder[p.bike];
          const rough = !q.hasAxles, pos = p.bike === 'tt' ? 'opěrky loktů' : 'řídítka';
          const it = { area: 'cockpit', title: p.bike === 'tt' ? 'Nástavce a opěrky' : 'Řídítka a představec', value: `trup ${fmt(m.torso)}° (cíl ${tlo}–${thi}°), rameno ${fmt(m.shoulderAng)}° (cíl ${slo}–${shi}°)${m.hipClosed != null ? `, kyčel nahoře ${fmt(m.hipClosed)}°` : ''}` };
          const tips = [];
          const hipLim = TARGETS.hipClosed[p.bike];
          if (m.shoulderAng < slo - 3) tips.push(p.bike === 'tt' ? 'posunout opěrky o 10 mm dopředu (nebo delší nástavce)' : 'delší představec o 10 mm');
          if (m.shoulderAng > shi + 3) tips.push(p.bike === 'tt' ? 'posunout opěrky o 10 mm dozadu' : 'kratší představec o 10 mm');
          if (m.torso < tlo - 3 || (m.hipClosed != null && m.hipClosed < hipLim)) tips.push(`zvednout ${pos} o 5–10 mm (podložka)`);
          if (m.torso > thi + 5 && !(m.hipClosed != null && m.hipClosed < hipLim + 5)) tips.push(`můžeš zkusit snížit ${pos} o 5 mm, ale jen když chceš rychlejší posed a nic tě nebolí`);
          if (!tips.length) Object.assign(it, { level: 'ok', text: p.bike === 'tt' ? 'Poloha na nástavcích vychází v rozumném rozsahu.' : 'Délka a výška řídítek vychází v rozumném rozsahu.' });
          else Object.assign(it, { level: rough ? 'consider' : 'change', text: 'Zvaž: ' + tips.join('; ') + '. Vždy jen jednu z těchto změn a až po vyřešení sedla.' + (rough ? ' (Bez os kol je to jen orientační.)' : '') });
          if (m.hipClosed != null && m.hipClosed < hipLim) it.text += ` Kyčel je nahoře hodně zavřená (${fmt(m.hipClosed)}°), to bere sílu a tlačí na bedra.`;
          add(it);
        }
        // posture
        if (p.bike === 'road' && m.elbowFlex != null && m.elbowFlex < TARGETS.elbowFlexRoad[0]) out.posture.push('Lokty máš skoro propnuté. Nech je lehce pokrčené, rázy pak netlačí do ramen a dlaní.');
        if (p.bike === 'road' && m.elbowFlex != null && m.elbowFlex > 50) out.posture.push('Lokty jsou hodně pokrčené. Jestli to není schválně, můžou být řídítka moc blízko.');
        if (p.bike === 'tt' && m.elbowInc != null && (m.elbowInc < TARGETS.elbowIncTT[0] || m.elbowInc > TARGETS.elbowIncTT[1])) out.posture.push(`Úhel v lokti na nástavcích je ${fmt(m.elbowInc)}°. Obvykle bývá 85–120°, lokty by měly být zhruba pod rameny.`);
        if (m.hipBounce > 20 && k >= lo) out.posture.push('Pánev se při šlapání houpe nahoru a dolů. Zkus zpevnit střed těla a šlapat plynuleji. Když to nepomůže, bývá to znak vysokého sedla.');
        if (m.hipDrift != null && Math.abs(m.hipDrift) > 20) out.posture.push(m.hipDrift > 0 ? 'Během videa se posouváš po sedle dopředu na špičku. To často znamená, že je sedlo vysoko, daleko nebo sklopené dopředu.' : 'Během videa se posouváš po sedle dozadu. To často znamená nízké nebo moc předsunuté sedlo.');
        if (m.torsoSd > 3) out.posture.push('Trup se při šlapání hodně pohupuje. Zkus uvolnit ramena a držet trup v klidu.');
        // single primary change: saddle height first, then cockpit, then setback
        const order = ['saddle', 'cockpit', 'setback'];
        for (const a of order) { const it = out.items.find((x) => x.area === a && x.level === 'change'); if (it) { out.primary = it; break; } }
        if (!out.primary) for (const a of order) { const it = out.items.find((x) => x.area === a && x.level === 'consider'); if (it) { out.primary = it; break; } }
      }
    } else { out.canJudge = false; out.blockers.push('Chybí video z boku. Bez něj nic nedoporučím.'); }
    // front view (only hints, never equipment numbers)
    if (front) {
      for (const pr of front.quality.problems) out.notes.push(pr === 'front_none' ? 'Z videa zepředu se nepodařilo najít kolena.' : pr);
      for (const [s, l] of Object.entries(front.metrics.legs || {})) {
        const name = s === 'L' ? 'koleno vlevo na videu' : 'koleno vpravo na videu';
        if (l.strokes < 5) { out.notes.push(`U ${name.replace('koleno', 'kolena')} je málo otáček na posouzení.`); continue; }
        if (!l.scaled) { out.notes.push(`U ${name.replace('koleno', 'kolena')} chybí nálepka na kotníku, nevím měřítko.`); continue; }
        const mm = l.latMm;
        if (mm > 25) out.posture.push(`${name[0].toUpperCase() + name.slice(1)} se při šlapání hýbe do strany asi o ${fmt(mm)} mm. Zkontroluj natočení kufrů a vložky do bot. Když k tomu koleno bolí, je to důvod zajít za fittera.`);
        else if (mm > 15) out.notes.push(`${name[0].toUpperCase() + name.slice(1)} se hýbe do strany asi o ${fmt(mm)} mm. To je ještě běžné.`);
      }
      const L = front.metrics.legs.L, Rr = front.metrics.legs.R;
      if (L && Rr && L.scaled && Rr.scaled && Math.abs(L.latMm - Rr.latMm) > 15) out.notes.push('Kolena se pohybují každé jinak (rozdíl přes 15 mm). Asymetrie je běžná, ale při bolesti jen jedné strany ji ber vážně.');
    }
    // pain hints
    for (const k of p.pains || []) if (PAIN[k]) {
      let h = PAIN[k].hint;
      const sd = out.items.find((x) => x.area === 'saddle');
      if (sd && sd.level === 'change' && ((k === 'kneeFront' && sd.dir === 'up') || (k === 'kneeBack' && sd.dir === 'down'))) h += ' To sedí s tím, co ukázalo měření.';
      out.pains.push({ k, l: PAIN[k].l, text: h });
    }
    if ((p.pains || []).length) out.pains.push({ k: 'pro', l: 'Důležité', text: 'Když bolest trvá déle než pár dní, je ostrá, nebo se zhoršuje, nenech to jen na aplikaci a zajdi za fyzioterapeutem nebo profesionálním fitterem.' });
    return out;
  }

  // Full pipeline for already decoded frames: [{t, blobs}].
  function runSide(frames, opt = {}) {
    const tracks = buildTracks(frames, opt);
    const lab = opt.labels ? { labels: opt.labels, notes: [] } : labelSide(tracks, frames);
    const series = relabelSeries(frames, tracks, lab.labels);
    return Object.assign(analyzeSide(series, frames, opt), { labels: lab.labels, labelNotes: lab.notes, tracks, series });
  }
  function runFront(frames, opt = {}) {
    const tracks = buildTracks(frames, opt);
    const lab = opt.labels ? { labels: opt.labels, notes: [] } : labelFront(tracks);
    const series = relabelSeries(frames, tracks, lab.labels);
    return Object.assign(analyzeFront(series, frames, opt), { labels: lab.labels, labelNotes: lab.notes, tracks, series });
  }
  // Manual measurements: lists of clicked points (image px) per frame kind.
  function analyzeManual(man, opt = {}) {
    const m = {}, q = { problems: [], warnings: [], manual: true };
    const bd = (man.bottom || []).filter((x) => x.hip && x.knee && x.ankle).map((x) => 180 - angleAt(x.hip, x.knee, x.ankle));
    if (bd.length < 3) q.problems.push('manual_bottom');
    else { m.kneeExt = mean(bd); m.kneeExtSpread = std(bd); if (m.kneeExtSpread > 4) q.problems.push('unsteady'); else if (m.kneeExtSpread > 2.5) q.warnings.push('unsteady_soft'); }
    const tp = man.top && man.top.hip && man.top.knee && man.top.ankle ? man.top : null;
    if (tp) { m.kneeFlexTop = 180 - angleAt(tp.hip, tp.knee, tp.ankle); if (tp.shoulder) m.hipClosed = angleAt(tp.shoulder, tp.hip, tp.knee); }
    const u = man.upper;
    if (u && u.hip && u.shoulder && u.elbow && u.wrist) {
      let ux = 1, uy = 0, has = false;
      const fwd = Math.sign(u.wrist.x - u.hip.x) || 1;
      if (u.axleF && u.axleR) { const L = dist(u.axleF, u.axleR); ux = (u.axleF.x - u.axleR.x) / L; uy = (u.axleF.y - u.axleR.y) / L; has = true; } else { ux = fwd; }
      const vx = uy, vy = -ux, sgn = vy > 0 ? -1 : 1;
      const tb = (p) => ({ x: p.x * ux + p.y * uy, y: sgn * (p.x * vx + p.y * vy) });
      const H = tb(u.hip), Sx = tb(u.shoulder);
      m.torso = Math.atan2(Sx.y - H.y, Sx.x - H.x) * R2D;
      m.shoulderAng = angleAt(u.hip, u.shoulder, u.elbow); m.elbowInc = angleAt(u.shoulder, u.elbow, u.wrist); m.elbowFlex = 180 - m.elbowInc;
      q.hasAxles = has; if (!has) q.warnings.push('no_axles');
    } else q.warnings.push('no_upper');
    const k3 = man.three;
    if (k3 && k3.knee && k3.pedal && k3.bb) {
      const r = dist(k3.pedal, k3.bb), mmPx = (opt.crankMm || 172.5) / r, fwd = Math.sign(k3.pedal.x - k3.bb.x) || 1;
      m.kneeOverPedal = (k3.knee.x - k3.pedal.x) * fwd * mmPx;
      q.hasAxles = q.hasAxles || false;
    }
    // without a crank-circle we cannot model the saddle change: use a simple ratio (≈ 1° per 2.5 mm)
    return { quality: q, metrics: m };
  }

  const api = { hsv, detectBlobs, guessColor, colorAt, buildTracks, labelSide, labelFront, relabelSeries, analyzeSide, analyzeFront, analyzeManual, saddleForKnee, recommend, runSide, runFront, fitCircle, fitEllipseRatio, fourier, angleAt, TARGETS, PAIN, LABEL_CS, SIDE_LABELS, PROBLEM_TEXT, WARN_TEXT, fmt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FitCore = api;
})(typeof window !== 'undefined' ? window : globalThis);

