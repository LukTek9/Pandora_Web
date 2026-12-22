// Génération de l'île : fonctions pures, utilisées par le worker et par les tests Node.
import { makeNoise, rng, hash2, clamp, lerp, smooth } from './noise.js';
import { SIZE, N, M, F, DX, DY, DL, drainage, hydrology, deltas, findLakes, rivers, carve } from './hydro.js';
export { SIZE, N, M, F };

function upsample2(src, n) { // B-spline cubique, facteur 2, centres de cellules alignés
  const m = n * 2, tmp = new Float32Array(n * m), out = new Float32Array(m * m);
  const w = (t) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
  const W = [w(0.75), w(0.25)], c = (i) => (i < 0 ? 0 : i >= n ? n - 1 : i);
  for (let x = 0; x < m; x++) {
    const k = x & 1, b = (x >> 1) - (k ? 0 : 1), [a0, a1, a2, a3] = W[k], i0 = c(b - 1), i1 = c(b), i2 = c(b + 1), i3 = c(b + 2);
    for (let y = 0; y < n; y++) { const r = y * n; tmp[y * m + x] = a0 * src[r + i0] + a1 * src[r + i1] + a2 * src[r + i2] + a3 * src[r + i3]; }
  }
  for (let y = 0; y < m; y++) {
    const k = y & 1, b = (y >> 1) - (k ? 0 : 1), [a0, a1, a2, a3] = W[k], r0 = c(b - 1) * m, r1 = c(b) * m, r2 = c(b + 1) * m, r3 = c(b + 2) * m, o = y * m;
    for (let x = 0; x < m; x++) out[o + x] = a0 * tmp[r0 + x] + a1 * tmp[r1 + x] + a2 * tmp[r2 + x] + a3 * tmp[r3 + x];
  }
  return out;
}

function downsample2(src, n) {
  const m = n >> 1, o = new Float32Array(m * m);
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const i = y * 2 * n + x * 2; o[y * m + x] = (src[i] + src[i + 1] + src[i + n] + src[i + n + 1]) / 4; }
  return o;
}

export function blur(src, n, r, passes = 2) {
  let a = src; const b = new Float32Array(n * n);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < n; y++) { let s = 0; const o = y * n; for (let k = -r; k <= r; k++) s += a[o + clamp(k, 0, n - 1)]; for (let x = 0; x < n; x++) { b[o + x] = s / (2 * r + 1); s += a[o + Math.min(n - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
    const c = new Float32Array(n * n);
    for (let x = 0; x < n; x++) { let s = 0; for (let k = -r; k <= r; k++) s += b[clamp(k, 0, n - 1) * n + x]; for (let y = 0; y < n; y++) { c[y * n + x] = s / (2 * r + 1); s += b[Math.min(n - 1, y + r + 1) * n + x] - b[Math.max(0, y - r) * n + x]; } }
    a = c;
  }
  return a;
}

export function generate(seed = 7, progress = () => {}) {
  seed = seed | 0;
  const T0 = Date.now(), R = rng(seed * 7919 + 13), nz = makeNoise(seed * 31 + 5), nz2 = makeNoise(seed * 131 + 77);
  const times = {}, mark = (name) => { times[name] = Date.now() - T0; };

  // --- 1. Soulèvement : silhouette de l'île et chaîne principale
  const ang = R() * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang), curve = (R() - 0.5) * 1.1, ox = (R() - 0.5) * 0.16, oy = (R() - 0.5) * 0.16;
  const rangeOff = (R() - 0.5) * 0.3;
  const hardness = (x, z, h) => { // bancs durs et tendres, plissés
    const f = nz2.fbm(x / 900, z / 900, 3) * 90 + (x * ca + z * sa) * 0.03;
    const s = (h + f) / 46, t = s - Math.floor(s);
    return smooth(0.0, 0.12, t) * (1 - smooth(0.42, 0.6, t));
  };
  const fields = (n) => {
    const U = new Float32Array(n * n), sea = new Float32Array(n * n), c = SIZE / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * c - SIZE / 2, z = (j + 0.5) * c - SIZE / 2, px = x / 2048 - ox, pz = z / 2048 - oy;
      const wx = nz.fbm(px * 1.7 + 3, pz * 1.7, 5) * 0.34, wz = nz.fbm(px * 1.7 - 7, pz * 1.7 + 11, 5) * 0.34;
      const qx = px + wx, qz = pz + wz, u = qx * ca + qz * sa, v = -qx * sa + qz * ca;
      const d = Math.hypot(u * 0.92, v * 1.18), edge = Math.hypot(x, z) / 2048;
      const coast = 0.74 - d - 0.22 * Math.max(0, nz.fbm(px * 2.6 + 40, pz * 2.6, 4)) - 2.2 * Math.max(0, edge - 0.84);
      const spine = v - rangeOff - curve * u * u - 0.13 * nz.fbm(u * 3 + 50, 7.7, 3), w = 0.17 + 0.09 * nz.noise(u * 2 + 9, 3);
      const range = Math.exp(-(spine * spine) / (w * w)) * smooth(0.75, 0.3, Math.abs(u)) * (0.55 + 0.6 * nz.ridged(qx * 1.6, qz * 1.6, 3));
      const hills = 0.05 + 0.2 * smooth(-0.1, 0.6, nz.fbm(qx * 2.4 + 20, qz * 2.4 - 6, 4));
      const plate = 0.34 * smooth(0.12, 0.34, nz.fbm(px * 1.3 - 31, pz * 1.3 + 8, 2)); // plateaux
      U[j * n + i] = coast > 0 ? smooth(0, 0.16, coast) * (range + hills + plate) + 0.012 : 0;
      sea[j * n + i] = coast; // > 0 : terre
    }
    return { U, sea };
  };

  // --- 2. Incision fluviale implicite (stream power), du grossier au fin
  let h = null, done = 0;
  const plan = [[256, 60, 1.0, 0.06], [512, 22, 0.7, 0.25], [1024, 9, 0.5, 1]], tot = plan.reduce((s, p) => s + p[1] * p[3], 0);
  for (const [n, iters, dt, cost] of plan) {
    const { U, sea } = fields(n), dx = SIZE / n, Tn = n * n, area = new Float32Array(Tn);
    if (!h) { h = new Float32Array(Tn); for (let i = 0; i < Tn; i++) h[i] = sea[i] > 0 ? 1 + U[i] * 60 + 4 * hash2(i, 3, seed) : -2; }
    else h = upsample2(h, n >> 1);
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < Tn; i++) { if (sea[i] <= 0) h[i] = Math.min(h[i], -0.5); else if (h[i] < 0.3) h[i] = 0.3; }
      const D = drainage(h, n, seed + it);
      area.fill(dx * dx);
      for (let k = Tn - 1; k >= D.nSea; k--) { const i = D.order[k]; area[D.rcv[i]] += area[i]; }
      for (let k = D.nSea; k < Tn; k++) {
        const i = D.order[k], r = D.rcv[i], x = i % n, y = (i / n) | 0;
        const d = (x !== r % n && y !== ((r / n) | 0) ? Math.SQRT2 : 1) * dx, hr = Math.max(h[r], 0);
        const hd = hardness((x + 0.5) * dx - 2048, (y + 0.5) * dx - 2048, h[i]);
        const f = ((1.35 - 0.95 * hd) * dt * Math.pow(area[i], 0.45)) / d;
        const v = (h[i] + dt * U[i] * 62 + f * hr) / (1 + f), lim = hr + d * (0.62 + 1.5 * hd * hd); // angle de repos selon la dureté
        h[i] = v > lim ? lim : v;
      }
      done += cost; progress(0.02 + 0.33 * (done / tot), 'Soulèvement et incision des vallées');
    }
    if (n === N) for (let i = 0; i < Tn; i++) if (sea[i] <= 0) h[i] = Math.max(-70, -1.2 - 26 * Math.pow(-sea[i] * 4, 1.2) + 1.5 * nz.noise((i % n) / 25, ((i / n) | 0) / 25)); // plateau marin
  }
  mark('incision');

  digBasins(h, seed, R, nz); // --- 3. Cuvettes de lacs

  // --- 4. Détail à 2 m : microrelief, gouttelettes, talus
  let H = upsample2(h, N);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const k = j * M + i, a = H[k]; if (a < -3) continue;
    const x = i * 2 - 2047, z = j * 2 - 2047, s = i > 0 && j > 0 ? Math.hypot(a - H[k - 1], a - H[k - M]) / 2 : 0;
    const v = a + smooth(-3, 6, a) * (0.7 + 6 * smooth(0.1, 0.9, s)) * nz2.fbm(x / 62, z / 62, 5, 0.52);
    H[k] = v + smooth(0.35, 1.0, s) * (hardness(x, z, v) - 0.5) * 5; // corniches
  }
  const wear = new Float32Array(M * M); // < 0 érodé, > 0 déposé
  droplets(H, wear, M, R, 420000, (p) => progress(0.38 + 0.22 * p, 'Érosion hydraulique'));
  talus(H, wear, M, 6, hardness);
  mark('erosion');

  // --- 5. Hydrologie
  progress(0.62, 'Réseau hydrographique');
  h = downsample2(H, M);
  const rain = rainfall(h, R), mouths = deltas(H, hydrology(h, rain, seed), nz);
  h = downsample2(H, M);
  const hyd = hydrology(h, rain, seed), lakes = findLakes(H, h, hyd, upsample2);
  mark('hydro'); progress(0.7, 'Rivières, chutes et berges');
  const riv = rivers(hyd, lakes, hardness, nz, seed, mouths);
  H = upsample2(H, M);
  const water = carve(H, riv, lakes, nz2); fracture(H, water.W, nz2);
  mark('rivieres'); progress(0.82, 'Humidité et biomes');

  // --- 6. Climat, sols, biomes, forêts
  const h1 = downsample2(downsample2(H, F), M), isles = pickIsles(h1, riv, R);
  const eco = ecology(h1, water, riv, hyd, rain, downsample2(wear, M), isles, mouths, nz);
  mark('biomes'); progress(0.9, 'Forêts');
  const world = { seed, H, W: water.W, flow: water.flow, ...eco, isles, riv, lakes: lakes.list, mouths, times };
  Object.assign(world, plantTrees(world, nz));
  world.pois = pickPois(world);
  mark('arbres'); progress(0.96, 'Transfert');
  return world;
}

// Roche : gradins de strates et fissures, là où la pente est forte et loin de l'eau.
function fracture(H, W, nz) {
  const src = H.slice();
  for (let y = 3; y < F - 3; y++) for (let x = 3; x < F - 3; x++) {
    const k = y * F + x, a = src[k]; if (a - W[k] < 0.8 || a < 1) continue;
    const s = Math.hypot(src[k + 3] - src[k - 3], src[k + 3 * F] - src[k - 3 * F]) / 6; if (s < 0.5) continue;
    const m = smooth(0.5, 1.0, s) * smooth(0.8, 3.5, a - W[k]), b = nz.fbm(x / 47, y / 47, 3), T = 5.2, t = a / T + b * 1.7, f = t - Math.floor(t), t2 = a / 1.7 + b * 3 + 0.4 * nz.noise(x / 9, y / 9), f2 = t2 - Math.floor(t2);
    const n1 = Math.abs(nz.noise(x / 8.5 + 40, y / 8.5)), n2 = Math.abs(nz.noise(x / 3.7, y / 3.7 + 90)), join = 1 - smooth(0, 0.16, n1), j2 = 1 - smooth(0, 0.2, n2);
    const dry = Math.abs(a - W[k] - 2) < 0.01, v = a + m * ((smooth(0.18, 0.62, f) - f) * T * 0.55 + (smooth(0.2, 0.7, f2) - f2) * 0.75 - join * 1.25 - j2 * 0.35);
    H[k] = dry ? v : Math.max(v, W[k] + 0.6); if (dry) W[k] = Math.max(0, v - 2);
  }
}

function digBasins(h, seed, R, nz) { // surcreusement sur des replats bien alimentés
  const D = drainage(h, N, seed), area = new Float32Array(N * N).fill(16), sm = blur(h, N, 10), cand = [], lakes = [];
  for (let k = N * N - 1; k >= D.nSea; k--) { const i = D.order[k]; area[D.rcv[i]] += area[i]; }
  for (let j = 40; j < N - 40; j += 6) for (let i = 40; i < N - 40; i += 6) {
    let b = -1, ba = 0; for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) { const k = (j + y) * N + i + x; if (area[k] > ba) { ba = area[k]; b = k; } }
    if (b < 0 || h[b] < 14 || ba < 6e4 || ba > 3e6) continue;
    const bx = b % N, by = (b / N) | 0, g = Math.hypot(sm[b + 8] - sm[b - 8], sm[b + 8 * N] - sm[b - 8 * N]) / 64;
    cand.push([g - 0.035 * Math.log10(ba) + 0.05 * hash2(bx, by, seed), bx, by, ba]);
  }
  cand.sort((a, b) => a[0] - b[0]);
  for (const [, bx, by, ba] of cand) {
    if (lakes.length >= 7) break;
    if (lakes.some((l) => Math.hypot(l[0] - bx, l[1] - by) < 110)) continue;
    const r = (8 + 11 * R()) * (0.8 + 0.25 * Math.log10(ba / 6e4)); lakes.push([bx, by]);
    const base = h[by * N + bx], R2 = Math.ceil(r * 1.9), th = R() * 3.14, ct = Math.cos(th), st = Math.sin(th);
    for (let y = -R2; y <= R2; y++) for (let x = -R2; x <= R2; x++) {
      const k = (by + y) * N + bx + x; if (k < 0 || k >= N * N) continue;
      const d = Math.hypot((x * ct + y * st) / 1.35, -x * st + y * ct) / r + 0.35 * nz.fbm((bx + x) / 14, (by + y) / 14, 3), bowl = base - 9 * (1 - d * d * 0.9) * (r / 14);
      if (d < 1.05 && h[k] > bowl) h[k] = lerp(bowl, h[k], smooth(0.8, 1.05, d));
    }
  }
}

function droplets(H, wear, n, R, count, cb) {
  const BR = 3, bw = [], bo = []; let bs = 0;
  for (let y = -BR; y <= BR; y++) for (let x = -BR; x <= BR; x++) { const w = Math.max(0, BR - Math.hypot(x, y)); if (w > 0) { bw.push(w); bo.push(y * n + x); bs += w; } }
  for (let i = 0; i < bw.length; i++) bw[i] /= bs;
  for (let d = 0; d < count; d++) {
    if (d % 40000 === 0) cb(d / count);
    let x = 4 + R() * (n - 9), y = 4 + R() * (n - 9), dx = 0, dy = 0, v = 1, w = 1, s = 0;
    if (H[(y | 0) * n + (x | 0)] < 1) continue;
    for (let l = 0; l < 56; l++) {
      const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, k = iy * n + ix, a = H[k], b = H[k + 1], c = H[k + n], e = H[k + n + 1];
      const gx = (b - a) * (1 - fy) + (e - c) * fy, gy = (c - a) * (1 - fx) + (e - b) * fx, h0 = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy;
      dx = dx * 0.08 - gx * 0.92; dy = dy * 0.08 - gy * 0.92;
      const m = Math.hypot(dx, dy); if (m < 1e-5) break; dx /= m; dy /= m; x += dx; y += dy;
      if (x < 4 || y < 4 || x > n - 5 || y > n - 5) break;
      const jx = x | 0, jy = y | 0, gx2 = x - jx, gy2 = y - jy, q = jy * n + jx;
      const h1 = (H[q] * (1 - gx2) + H[q + 1] * gx2) * (1 - gy2) + (H[q + n] * (1 - gx2) + H[q + n + 1] * gx2) * gy2, dh = h1 - h0;
      const cap = Math.max(-dh * 0.5, 0.01) * v * w * 3.2;
      if (s > cap || dh > 0) {
        const dep = dh > 0 ? Math.min(dh, s) : (s - cap) * 0.22; s -= dep;
        H[k] += dep * (1 - fx) * (1 - fy); H[k + 1] += dep * fx * (1 - fy); H[k + n] += dep * (1 - fx) * fy; H[k + n + 1] += dep * fx * fy; wear[k] += dep;
      } else {
        const er = Math.min((cap - s) * 0.26, -dh);
        for (let i = 0; i < bw.length; i++) { const p = k + bo[i], z = er * bw[i]; H[p] -= z; wear[p] -= z; }
        s += er;
      }
      v = Math.min(6, Math.sqrt(Math.max(0, v * v - dh * 3))); w *= 0.975;
      if (h1 < 0) break;
    }
  }
}

function talus(H, wear, n, iters, hardness) {
  for (let it = 0; it < iters; it++) for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const k = y * n + x, a = H[k]; if (a < -2) continue;
    let best = 0, bj = -1;
    for (let d = 0; d < 8; d++) { const j = k + DY[d] * n + DX[d], s = (a - H[j]) / (DL[d] * 2); if (s > best) { best = s; bj = j; } }
    if (best < 0.75) continue;
    const lim = 0.75 + 1.9 * hardness(x * 2 - 2047, y * 2 - 2047, a);
    if (best > lim) { const t = Math.min(1.5, (best - lim) * 0.5); H[k] -= t; H[bj] += t; wear[k] -= t * 0.5; wear[bj] += t; }
  }
}

function rainfall(h, R) { // pluie orographique : l'air marin se vide en montant
  const n = 256, s = new Float32Array(n * n), dir = (R() * 4) | 0, out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) s[y * n + x] = Math.max(0, h[(y * 4 + 2) * N + x * 4 + 2]);
  const sm = blur(s, n, 4);
  for (let a = 0; a < n; a++) {
    let m = 1, prev = 0;
    for (let t = 0; t < n; t++) {
      const b = dir & 1 ? n - 1 - t : t, k = dir & 2 ? b * n + a : a * n + b, e = sm[k];
      if (e < 0.5) m = Math.min(1, m + 0.03);
      const r = m * (0.004 + 0.0028 * Math.max(0, e - prev)); m = Math.max(0.12, m - r * 0.75); out[k] = r * 60 + m * 0.35; prev = e;
    }
  }
  const b = blur(out, n, 6); let mean = 0, c = 0;
  for (let i = 0; i < n * n; i++) if (s[i] > 0) { mean += b[i]; c++; }
  for (let i = 0; i < n * n; i++) b[i] = clamp(b[i] / (mean / c), 0.3, 2.2);
  return upsample2(upsample2(b, 256), 512);
}

function pickIsles(h, riv, R) { // champ d'îles suspendues : au-dessus d'un ravin à mi-altitude
  let best = -1e9, bx = 0, bz = 0; const sm = blur(h, N, 14), list = [];
  for (let a = 0; a < riv.n; a += 7) {
    const x = riv.X[a], z = riv.Z[a], i = clamp(Math.round((x + 2046) / 4), 60, N - 61), j = clamp(Math.round((z + 2046) / 4), 60, N - 61), k = j * N + i;
    const g = Math.hypot(sm[k + 40] - sm[k - 40], sm[k + 40 * N] - sm[k - 40 * N]) / 320;
    const sc = -Math.abs(sm[k] - 110) * 0.012 - g * 4 + (sm[k] - h[k]) * 0.03 - Math.hypot(x, z) * 0.0005; if (sc > best) { best = sc; bx = x; bz = z; }
  }
  for (let t = 0; t < 600 && list.length < 19; t++) {
    const big = list.length < 5, r = big ? 34 + R() * 34 : 9 + R() * 20, a = R() * 6.283, d = Math.sqrt(R()) * 330, x = bx + Math.cos(a) * d, z = bz + Math.sin(a) * d;
    if (list.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r + r) * 0.95)) continue;
    const i = clamp(((x + 2048) / 4) | 0, 12, N - 13), j = clamp(((z + 2048) / 4) | 0, 12, N - 13); let g = 0;
    for (let v = -8; v <= 8; v += 4) for (let u = -8; u <= 8; u += 4) g = Math.max(g, h[(j + v) * N + i + u]);
    if (g < 1) continue;
    const L = { x, z, r, y: g + r * 1.75 + 22 + R() * (big ? 70 : 95), seed: (R() * 1e6) | 0 };
    // deux îles proches en plan doivent s'étager franchement, sinon leurs roches se traversent
    if (!list.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r + r) * 1.3 && Math.abs(o.y - L.y) < 10 + 0.95 * Math.max(o.r, r))) list.push(L);
  }
  return { x: bx, z: bz, r: 360, list };
}

// Transformée de distance en deux passes (4 m, diagonales), avec transport de la source.
function distances(d, onCopy) {
  const relax = (i, j, c) => { if (d[j] + c < d[i]) { d[i] = d[j] + c; onCopy?.(i, j); } };
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; relax(i, i - 1, 4); relax(i, i - N, 4); relax(i, i - N - 1, 5.66); relax(i, i - N + 1, 5.66); }
  for (let y = N - 2; y > 0; y--) for (let x = N - 2; x > 0; x--) { const i = y * N + x; relax(i, i + 1, 4); relax(i, i + N, 4); relax(i, i + N + 1, 5.66); relax(i, i + N - 1, 5.66); }
}

function ecology(h, water, riv, hyd, rain, wear, isles, mouths, nz) {
  const T = N * N, bioA = new Uint8Array(T * 4), bioB = new Uint8Array(T * 4), soil = new Uint8Array(T * 4), area = new Float64Array(7);
  const lvl = new Float32Array(T), wd = new Float32Array(T).fill(1e6), src = new Uint8Array(T), seaD = new Float32Array(T).fill(1e6); // src : 1 rivière, 2 lac, 3 mer
  for (let i = 0; i < T; i++) {
    const k = (((i / N) | 0) * 4 + 2) * F + (i % N) * 4 + 2, w = water.W[k]; if (h[i] >= w) continue;
    wd[i] = 0; lvl[i] = w; src[i] = water.riverDist[k] < 3 ? 1 : w > 0.01 ? 2 : 3; if (src[i] === 3) seaD[i] = 0;
  }
  for (let a = 0; a < riv.n; a++) {
    if (riv.lake[a]) continue; const k = clamp(Math.round((riv.Z[a] + 2046) / 4), 0, N - 1) * N + clamp(Math.round((riv.X[a] + 2046) / 4), 0, N - 1);
    if (src[k] !== 3) { wd[k] = 0; lvl[k] = riv.L[a]; src[k] = 1; }
  }
  distances(wd, (i, j) => { lvl[i] = lvl[j]; src[i] = src[j]; }); distances(seaD);
  const sm = blur(h, N, 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, c = clamp(y, 1, N - 2) * N + clamp(x, 1, N - 2), px = x * 4 - 2046, pz = y * 4 - 2046;
    const slope = Math.hypot(h[c + 1] - h[c - 1], h[c + N] - h[c - N]) / 8, sslope = Math.hypot(sm[c + 1] - sm[c - 1], sm[c + N] - sm[c - N]) / 8;
    const e = h[i], hab = Math.max(0, e - lvl[i]), d = wd[i], j1 = nz.fbm(px / 130, pz / 130, 4), j2 = nz.fbm(px / 45 + 30, pz / 45, 3);
    const table = Math.exp(-hab / 5) * Math.exp(-d / 90);           // nappe proche
    const cold = smooth(110, 420, e + j1 * 40);                     // altitude
    const twi = clamp(Math.log(Math.max(16, hyd.Q[i]) / (0.05 + slope)) / 14 - 0.25);
    const moist = clamp(rain[i] * 0.42 + table * 0.65 + twi * 0.35 - smooth(0.4, 1.3, slope) * 0.4 + j2 * 0.12);
    const steep = smooth(0.62, 1.05, sslope + j2 * 0.12), flat = 1 - smooth(0.08, 0.25, sslope);
    let coast = smooth(7 + j2 * 3, 2, e) * smooth(110, 40, seaD[i] + j1 * 40), wet = flat * smooth(2.4, 0.7, hab + j2 * 0.8) * smooth(100, 40, d) * smooth(0.45, 0.65, moist) * (e < 6 ? 1 : 0.8);
    let nearMouth = 0; for (const m of mouths) nearMouth = Math.max(nearMouth, smooth(m.r * 1.15, m.r * 0.6, Math.hypot(px - m.x, pz - m.z)));
    wet = Math.max(wet * (1 - coast), nearMouth * smooth(2.6, 1.2, e)); coast *= 1 - wet; // mangrove sur vase de delta, sinon plage
    const rip = (src[i] === 1 ? smooth(34 + j1 * 14, 12, d) * smooth(8, 3, hab) * (1 - steep) : src[i] === 2 ? 0.7 * smooth(26, 8, d) * smooth(5, 2, hab) : 0) * (1 - wet) * (1 - coast);
    const rest = (1 - wet) * (1 - coast) * (1 - rip), high = clamp(Math.max(steep, cold)) * rest;
    const wood = smooth(0.33, 0.5, moist + j1 * 0.14), forest = wood * (rest - high), meadow = (1 - wood) * (rest - high);
    const isle = smooth(isles.r + 40, isles.r - 60, Math.hypot(px - isles.x, pz - isles.z) + j1 * 60), dry = smooth(0.42, 0.22, moist) * (1 - wet) * (1 - coast), q = i * 4;
    bioA[q] = forest * 255; bioA[q + 1] = wet * 255; bioA[q + 2] = rip * 255; bioA[q + 3] = meadow * 255;
    bioB[q] = high * 255; bioB[q + 1] = coast * 255; bioB[q + 2] = isle * 255; bioB[q + 3] = dry * 255;
    soil[q] = moist * 255; soil[q + 1] = clamp(128 + wear[i] * 55, 0, 255); soil[q + 2] = clamp(hab * 12, 0, 255); soil[q + 3] = clamp(d * 2, 0, 255);
    if (e > 0) { const w = [forest, wet, rip, meadow, high, coast]; let b = 0; for (let t = 1; t < 6; t++) if (w[t] > w[b]) b = t; area[isle > 0.5 ? 6 : b]++; }
  }
  return { bioA, bioB, soil, areas: Array.from(area, (a) => (a * 16) / 1e6) };
}

// ---------------------------------------------------------------- échantillonnage bilinéaire (partagé avec le client)
export function sampler(A, n) {
  const s = n / SIZE;
  return (x, z) => {
    const u = clamp((x + SIZE / 2) * s - 0.5, 0, n - 1.001), v = clamp((z + SIZE / 2) * s - 0.5, 0, n - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * n + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + n] * (1 - a) + A[k + n + 1] * a) * b;
  };
}

// Relief fin de la roche : copie exacte de rockD et rockM (src/terrain.js), pour que le joueur marche sur ce qu'il voit
const hu = (h) => { h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); return (h ^ (h >>> 16)) >>> 0; }, fr = (x) => x - Math.floor(x), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const h2i = (x, y) => hu(Math.imul(x, 73856093) ^ hu((Math.imul(y, 19349663) + 83492791) | 0)) / 4294967296;
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = ss(0, 1, x - i), v = ss(0, 1, y - j); return (h2i(i, j) * (1 - u) + h2i(i + 1, j) * u) * (1 - v) + (h2i(i, j + 1) * (1 - u) + h2i(i + 1, j + 1) * u) * v; };
const fb3 = (x, y) => { let s = 0; for (let a = 0.5, i = 0; i < 3; i++, a /= 2) { s += a * vn(x, y); [x, y] = [x * 1.62 - y * 1.17 + 11.3, x * 1.17 + y * 1.62 + 11.3]; } return s / 0.875; };
const rockB = (x, y, bed, w) => { const kx = bed * 57, ky = bed * 113, gb = bed >> 2, gx = gb * 57, gy = gb * 113; x += h2i(gx, gy) * 3; y += h2i(gx + 7, gy + 7) * 3; [x, y] = [x + 0.14 * Math.sin(y * 1.7 + gb) + 0.22 * Math.sin(y * 0.71 + x * 0.4 + 2) + 0.26 * Math.sin(x * 1.9 + gb * 2.1), y + 0.14 * Math.sin(x * 1.7 + gb) + 0.22 * Math.sin(x * 0.71 + y * 0.4 + 2) + 0.26 * Math.sin(y * 1.9 + gb * 2.1)]; const i = Math.floor(x) + kx, j = Math.floor(y) + ky, f = fr(x), g = fr(y), u = ss(0.5 - w, 0.5 + w, f), v = ss(0.5 - w, 0.5 + w, g), t = (f - g) * 0.85, h = (m, n) => { const a = h2i(i + m, j + n); return Math.floor(a * 2.4) * 0.5 + (a - 0.5) * t; }, A = h(0, 0), B = h(1, 0), C = h(0, 1), D = h(1, 1);
  return [(A * (1 - u) + B * u) * (1 - v) + (C * (1 - u) + D * u) * v, Math.max(0, (1 - Math.abs(f - 0.5) / w) * Math.min(1, 1.4 * Math.abs((A - B) * (1 - v) + (C - D) * v)), (1 - Math.abs(g - 0.5) / w) * Math.min(1, 1.4 * Math.abs((A - C) * (1 - u) + (B - D) * u)))]; };
const rockJ = (x, y, z, w) => { x += 0.16 * Math.sin(x * 2.1) + 0.45 * Math.sin(x * 0.77); const b = Math.floor(x), f = fr(x), u = ss(0.5 - w, 0.5 + w, f), p = rockB(y, z, b, w), q = rockB(y, z, b + 1, w); return [p[0] * (1 - u) + q[0] * u, Math.max(p[1] * (1 - u) + q[1] * u, (1 - Math.abs(f - 0.5) / w) * Math.min(1, 1.4 * Math.abs(p[0] - q[0])))]; };
export function rockD(x, y, z) {
  const u = x + y * 0.62, v = z - y * 0.71, a = fb3(u * 0.15, v * 0.15), c1 = (vn(u * 1.7 + 3, v * 1.7 + 3) - 0.5) * 0.17, c2 = (vn(u * 2.6 + 31, v * 2.6 + 31) - 0.5) * 0.13, j = [x * 0.09 + y * 0.57 - z * 0.06 + a * 1.1 + c1, x * 0.30 + y * 0.04 + z * 0.17 + a * 0.8 + c2, z * 0.37 - x * 0.20 - y * 0.09 - a * 0.7 + c1 - c2];
  const m = 0.12 + 0.88 * ss(0.40, 0.80, vn(u * 0.06 + 5, v * 0.06 + 5)), b = rockJ(...j, 0.10 + 0.24 * ss(0.30, 0.66, vn(u * 0.13 + 17, v * 0.13 + 17)));
  return (a - 0.5) * 1.5 + (b[0] - 0.5) * 1.6 * m - b[1] * b[1] * 0.16 * m;
}
export const rocky = (hAt) => (x, z) => { const h = hAt(x, z), gx = (hAt(x + 1.5, z) - hAt(x - 1.5, z)) / 3, gz = (hAt(x, z + 1.5) - hAt(x, z - 1.5)) / 3, l = Math.sqrt(1 + gx * gx + gz * gz), k = ss(0.19, 0.33, 1 - 1 / l); return k > 0 ? h + rockD(x, h, z) * k * 0.8 * Math.min(l, 2) : h; };

// Espèces : 0 géant, 1 parasol, 2 palétuvier, 3 éventail, 4 tors, 5 palme.
// trees : 8 flottants par arbre = x, y, z, échelle, angle, espèce, teinte, variante
const HGT = [40, 17, 13, 12, 8, 15], RAD = [9, 8, 6, 4.5, 3.5, 4.5];
function plantTrees(w, nz) {
  const hAt = sampler(w.H, F), wAt = sampler(w.W, F), out = [], rocks = [], canopy = new Float32Array(N * N), step = 4.6, K = Math.floor(SIZE / step), A = w.bioA, B = w.bioB, sd = w.seed;
  for (let b = 0; b < K; b++) for (let a = 0; a < K; a++) {
    const x = (a + hash2(a, b, sd + 1)) * step - 2048, z = (b + hash2(a, b, sd + 2)) * step - 2048, y = hAt(x, z); if (y < -1.6) continue;
    const r3 = hash2(a, b, sd + 3), r4 = hash2(a, b, sd + 4), r5 = hash2(a, b, sd + 5), dep = wAt(x, z) - y;
    const q = (clamp(((z + 2048) / 4) | 0, 0, N - 1) * N + clamp(((x + 2048) / 4) | 0, 0, N - 1)) * 4;
    const fo = A[q] / 255, we = A[q + 1] / 255, ri = A[q + 2] / 255, me = A[q + 3] / 255, hi = B[q] / 255, co = B[q + 1] / 255, il = B[q + 2] / 255;
    const sl = Math.hypot(hAt(x + 1.5, z) - hAt(x - 1.5, z), hAt(x, z + 1.5) - hAt(x, z - 1.5)) / 3, gap = smooth(0.3, 0.55, 0.5 + 0.5 * nz.fbm(x / 60, z / 60, 3));
    const put = (s, sp) => out.push(x, y - 0.15 - Math.min(sl, 1) * 0.4, z, s, r5 * 6.283, sp, (r5 * 7.13) % 1, (r5 * 3.71) % 1 < 0.5 ? 0 : 1);
    if (dep > -0.15) { if (we > 0.35 && dep < 0.9 && r3 < we * 0.2 * gap) put(0.65 + 0.7 * r4, 2); continue; } // eau : palétuviers seulement
    if (sl > 0.95) { if (r3 < 0.012 && sl < 1.6) rocks.push(x, y, z, 0.8 + 3.4 * r4 * r4, r5 * 6.283, (r5 * 5) | 0, r4, 0); continue; }
    const pG = fo * 0.17 * (0.55 + 0.6 * gap) * (1 - 0.6 * il) + ri * 0.05;
    const P = [pG, me * 0.032 * gap * gap + fo * 0.045 + hi * 0.004, we * 0.16 * gap, ri * 0.17 + fo * 0.07 + we * 0.03, hi * 0.05 * smooth(0.8, 0.3, sl) * gap + me * 0.004, co * 0.055 * smooth(1.2, 2.4, y) * gap];
    let sp = -1, t = r3; for (let i = 0; i < 6; i++) { t -= P[i]; if (t < 0) { sp = i; break; } }
    if (sp < 0) { if (r5 < hi * 0.035 + co * 0.006 + ri * 0.012 + il * 0.012 + me * 0.002) rocks.push(x, y, z, 0.5 + 2.8 * r4 ** 3, r3 * 6.283, (r3 * 5) | 0, r4, 0); continue; }
    if (sp === 0) { // géants : compétition entre voisins
      let ok = true; const me9 = hash2(a, b, sd + 9);
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if ((u || v) && hash2(a + u, b + v, sd + 3) < pG && hash2(a + u, b + v, sd + 9) > me9) ok = false;
      if (!ok) continue;
    }
    put(0.72 + 0.55 * r4, sp);
  }
  for (let i = 0; i < out.length; i += 8) { // hauteur de canopée, pour l'ombre lointaine et la pénombre
    const sp = out[i + 5], R = (RAD[sp] * out[i + 3]) / 4, cx = (out[i] + 2048) / 4 - 0.5, cz = (out[i + 2] + 2048) / 4 - 0.5, H = HGT[sp] * out[i + 3] * 0.82;
    for (let v = Math.max(0, Math.ceil(cz - R)); v <= Math.min(N - 1, cz + R); v++) for (let u = Math.max(0, Math.ceil(cx - R)); u <= Math.min(N - 1, cx + R); u++) {
      const d = Math.hypot(u - cx, v - cz) / R, k = v * N + u; if (d < 1) canopy[k] = Math.max(canopy[k], H * Math.sqrt(1 - d * d * 0.8));
    }
  }
  return { trees: new Float32Array(out), rocks: new Float32Array(rocks), canopy };
}

function pickPois(w) { // un point représentatif par biome, au sec, pour l'apparition et les captures
  const hAt = sampler(w.H, F), wAt = sampler(w.W, F), out = {};
  [['foret', w.bioA, 0], ['mangrove', w.bioA, 1], ['ripisylve', w.bioA, 2], ['prairie', w.bioA, 3], ['hautes-terres', w.bioB, 0], ['cote', w.bioB, 1], ['iles', w.bioB, 2]].forEach(([name, A, c], t) => {
    const f = new Float32Array(N * N); for (let i = 0; i < f.length; i++) f[i] = A[i * 4 + c] / 255;
    const s = blur(f, N, t === 2 || t === 5 ? 3 : 12, 1); let best = -1, b = 0;
    for (let y = 60; y < N - 60; y += 2) for (let x = 60; x < N - 60; x += 2) {
      const i = y * N + x; if (s[i] <= best || f[i] < 0.5) continue;
      const X = x * 4 - 2046, Z = y * 4 - 2046, sl = Math.hypot(hAt(X + 3, Z) - hAt(X - 3, Z), hAt(X, Z + 3) - hAt(X, Z - 3)) / 6;
      if (hAt(X, Z) > wAt(X, Z) + 0.1 && sl < 0.5) { best = s[i]; b = i; }
    }
    out[name] = [(b % N) * 4 - 2046, ((b / N) | 0) * 4 - 2046];
  });
  return out;
}
// Départ : autour d'un point, la place et le cap les plus dégagés. objs : 8 flottants par objet (x, y, z, échelle, angle, espèce, …) ; rend [x, z, cap]
const CROWN = [3, 6.5, 4.5, 5, 3.6, 3.2, 1.5, 2, 1.6, 2, 2, 1.6, 3];
export function depart([px, pz], objs, hAt, wAt, R = 60) {
  const near = []; for (let i = 0; i < objs.length; i += 8) if (Math.hypot(objs[i] - px, objs[i + 2] - pz) < R + 25) near.push([objs[i], objs[i + 2], (CROWN[objs[i + 5]] ?? 2) * objs[i + 3]]);
  let best = -1e9, out = [px, pz, 0.6];
  for (let z = pz - R; z <= pz + R; z += 3) for (let x = px - R; x <= px + R; x += 3) {
    const h = hAt(x, z), d0 = Math.hypot(x - px, z - pz); if (d0 > R || h - wAt(x, z) < 0.35 || Math.hypot(hAt(x + 1.5, z) - hAt(x - 1.5, z), hAt(x, z + 1.5) - hAt(x, z - 1.5)) > 1.0) continue;
    const front = new Float32Array(16).fill(14); let all = 4;
    for (const [ox, oz, c] of near) { const dx = ox - x, dz = oz - z, d = Math.hypot(dx, dz) - c; if (d > 14) continue; all = Math.min(all, d); const w = 0.75 + Math.atan2(c, Math.max(d + c, 0.1)), a = Math.atan2(-dx, -dz); for (let k = 0; k < 16; k++) { const e = Math.abs(((a - k * Math.PI / 8) % 6.28319 + 9.42478) % 6.28319 - 3.14159); if (e < w) front[k] = Math.min(front[k], d); } }
    for (let k = 0; k < 16; k++) {
      const a = k * Math.PI / 8, sx = -Math.sin(a), sz = -Math.cos(a); let up = 0, eau = 0; for (const t of [4, 9, 16, 26, 40]) { const X = x + sx * t, Z = z + sz * t, g = hAt(X, Z); up = Math.max(up, (g - h - 1) / t); if (wAt(X, Z) > g + 0.1) eau = 1; }
      const v = front[k] + 2.5 * all - 25 * Math.max(0, up) + 3 * eau - 0.05 * d0; if (v > best) { best = v; out = [x, z, a]; }
    }
  }
  return out;
}
