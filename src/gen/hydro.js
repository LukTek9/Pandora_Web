// Drainage, lacs, rivières : tout ce qui décide où va l'eau.
import { hash2, clamp, lerp, smooth } from './noise.js';

export const SIZE = 4096;      // mètres
export const N = 1024;         // grille d'hydrologie et de biomes (4 m)
export const M = 2048;         // grille d'érosion fine (2 m)
export const F = 4096;         // grille finale relief + eau (1 m)
export const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];
export const DL = DX.map((x, i) => Math.hypot(x, DY[i]));

// Priority-flood (Barnes et al. 2014) depuis la mer. L'ordre de sortie de la file est un ordre
// topologique : le receveur d'une cellule est toujours sorti avant elle.
export function drainage(h, n, seed = 1) {
  const T = n * n, fill = new Float32Array(T), order = new Int32Array(T), rcv = new Int32Array(T).fill(-1);
  const st = new Uint8Array(T); // 0 libre, 1 en file, 2 sorti
  const hk = new Float32Array(T + 1), hv = new Int32Array(T + 1);
  let hn = 0, cnt = 0;
  const push = (k, v) => { let i = ++hn; while (i > 1) { const p = i >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
  const pop = () => {
    const top = hv[1], k = hk[hn], v = hv[hn--]; let i = 1;
    for (;;) { let c = i << 1; if (c > hn) break; if (c < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; }
    hk[i] = k; hv[i] = v; return top;
  };
  // Mer = cellules sous 0 reliées au bord.
  const seaPush = (i) => { if (st[i] === 0) { st[i] = 2; fill[i] = Math.min(h[i], 0); order[cnt++] = i; } };
  for (let i = 0; i < n; i++) { seaPush(i); seaPush((n - 1) * n + i); seaPush(i * n); seaPush(i * n + n - 1); }
  for (let q = 0; q < cnt; q++) {
    const i = order[q], x = i % n, y = (i / n) | 0;
    for (let d = 0; d < 8; d++) {
      const a = x + DX[d], b = y + DY[d]; if (a < 0 || b < 0 || a >= n || b >= n) continue;
      const j = b * n + a; if (st[j] === 0 && h[j] <= 0) seaPush(j);
    }
  }
  const nSea = cnt;
  for (let k = 0; k < nSea; k++) {
    const i = order[k], x = i % n, y = (i / n) | 0;
    for (let d = 0; d < 8; d++) {
      const a = x + DX[d], b = y + DY[d]; if (a < 0 || b < 0 || a >= n || b >= n) continue;
      const j = b * n + a; if (st[j] === 0) { st[j] = 1; fill[j] = Math.max(h[j], 0); rcv[j] = i; push(fill[j], j); }
    }
  }
  while (hn) {
    const i = pop(); st[i] = 2; order[cnt++] = i;
    const x = i % n, y = (i / n) | 0;
    let best = 0, br = -1;
    for (let d = 0; d < 8; d++) {
      const a = x + DX[d], b = y + DY[d]; if (a < 0 || b < 0 || a >= n || b >= n) continue;
      const j = b * n + a;
      if (st[j] === 0) { st[j] = 1; fill[j] = h[j] > fill[i] ? h[j] : fill[i]; rcv[j] = i; push(fill[j], j); }
      else if (st[j] === 2 && fill[j] < fill[i]) {
        const s = ((fill[i] - Math.max(fill[j], 0)) / DL[d]) * (0.85 + 0.3 * hash2(i, d, seed)); // casse les alignements D8
        if (s > best) { best = s; br = j; }
      }
    }
    if (br >= 0) rcv[i] = br;
  }
  return { fill, order, rcv, nSea };
}

export function hydrology(h, rain, seed) {
  const D = drainage(h, N, seed), Q = new Float32Array(N * N), sea = new Uint8Array(N * N);
  for (let i = 0; i < Q.length; i++) Q[i] = 16 * rain[i];
  for (let k = N * N - 1; k >= D.nSea; k--) { const i = D.order[k]; Q[D.rcv[i]] += Q[i]; }
  for (let k = 0; k < D.nSea; k++) sea[D.order[k]] = 1;
  return { ...D, Q, sea };
}

const QMIN = 5.5e4; // bassin pondéré par la pluie à partir duquel un cours d'eau est permanent (m²)

// Éventails de vase aux grandes embouchures.
export function deltas(H, hyd, nz) {
  const m = [], out = [];
  for (let k = hyd.nSea; k < N * N; k++) { const i = hyd.order[k]; if (hyd.sea[hyd.rcv[i]] && hyd.Q[i] > 4e5) m.push(i); }
  m.sort((a, b) => hyd.Q[b] - hyd.Q[a]);
  for (const i of m) {
    const x = (i % N) * 4 - 2046, z = ((i / N) | 0) * 4 - 2046;
    if (out.length >= 4 || out.some((o) => Math.hypot(o.x - x, o.z - z) < 500)) continue;
    const r = clamp(80 + Math.sqrt(hyd.Q[i]) * 0.085, 110, 240); out.push({ x, z, r });
    const cx = (x + 2048) / 2, cz = (z + 2048) / 2, b = Math.ceil(r * 0.7);
    for (let j = -b; j <= b; j++) for (let t = -b; t <= b; t++) {
      const px = Math.round(cx + t), pz = Math.round(cz + j); if (px < 0 || pz < 0 || px >= M || pz >= M) continue;
      const k = pz * M + px, d = (Math.hypot(t, j) * 2) / r + 0.3 * nz.fbm(px / 40, pz / 40, 4); if (d > 1) continue;
      const fan = 0.95 - 1.5 * d + 1.1 * nz.fbm(px / 16, pz / 16, 4), w = smooth(1, 0.55, d) * smooth(16, 5, H[k]);
      H[k] = lerp(H[k], fan, w);
    }
  }
  return out;
}

// Les cuvettes profondes sont des lacs au niveau de leur seuil. Les autres sont comblées par les alluvions.
export function findLakes(H, h, hyd, upsample) {
  const id = new Int16Array(N * N), { fill, sea } = hyd, stack = [], pits = [], up = new Float32Array(N * N);
  for (let s = 0; s < N * N; s++) {
    if (id[s] || sea[s] || fill[s] - h[s] < 0.02) continue;
    const cells = [], level = fill[s]; stack.push(s); id[s] = -1; let deep = 0;
    while (stack.length) {
      const i = stack.pop(); cells.push(i); deep = Math.max(deep, level - h[i]);
      for (let d = 0; d < 8; d++) { const j = i + DY[d] * N + DX[d]; if (!id[j] && !sea[j] && fill[j] === level && level - h[j] > 0.02) { id[j] = -1; stack.push(j); } }
    }
    pits.push({ level, cells, deep });
  }
  const keep = pits.filter((p) => p.cells.length >= 130 && p.deep > 2.2 && p.level > 1.5).sort((a, b) => b.cells.length * b.deep - a.cells.length * a.deep).slice(0, 11), list = [];
  for (const p of pits) {
    const k = keep.indexOf(p);
    if (k < 0) { for (const i of p.cells) { id[i] = 0; up[i] = p.level - h[i]; h[i] = p.level; } continue; }
    let x = 0, z = 0; for (const i of p.cells) { x += (i % N) * 4 - 2046; z += ((i / N) | 0) * 4 - 2046; }
    list.push({ level: p.level, cells: p.cells.length, deep: p.deep, x: x / p.cells.length, z: z / p.cells.length }); for (const i of p.cells) id[i] = list.length;
  }
  const U = upsample(up, N); for (let i = 0; i < H.length; i++) H[i] += U[i];
  return { id, list };
}

// Graphe des cours d'eau : un nœud par cellule, relié vers l'aval. Niveau d'eau décroissant par construction.
export function rivers(hyd, lakes, hardness, nz, seed, mouths) {
  const { order, rcv, Q, fill, sea, nSea } = hyd, node = new Int32Array(N * N).fill(-1), cells = [];
  for (let k = nSea; k < N * N; k++) { const i = order[k]; if (Q[i] >= QMIN) { node[i] = cells.length; cells.push(i); } }
  let n = cells.length;
  const cap = n + 900, fa = () => new Float32Array(cap);
  const X = fa(), Z = fa(), L = fa(), W = fa(), S = fa(), fall = fa(), down = new Int32Array(cap).fill(-1), lake = new Int16Array(cap), ord = new Uint8Array(cap);
  const mainUp = new Int32Array(n).fill(-1);
  for (let a = 0; a < n; a++) {
    const c = cells[a]; down[a] = node[rcv[c]]; X[a] = (c % N) * 4 - 2046; Z[a] = ((c / N) | 0) * 4 - 2046; lake[a] = lakes.id[c];
    W[a] = clamp(1.6 + 0.0088 * Math.sqrt(Q[c]), 3.2, 26);
    if (down[a] >= 0 && (mainUp[down[a]] < 0 || Q[cells[mainUp[down[a]]]] < Q[c])) mainUp[down[a]] = a;
  }
  // Ordre de Strahler, de l'amont vers l'aval
  const m1 = new Uint8Array(n), c1 = new Uint8Array(n);
  for (let a = n - 1; a >= 0; a--) {
    ord[a] = m1[a] === 0 ? 1 : c1[a] > 1 ? m1[a] + 1 : m1[a]; const d = down[a];
    if (d >= 0) { if (ord[a] > m1[d]) { m1[d] = ord[a]; c1[d] = 1; } else if (ord[a] === m1[d]) c1[d]++; }
  }
  for (let a = 0; a < n; a++) { const d = down[a]; S[a] = d < 0 ? 0.01 : S[d] * 0.88 + ((fill[cells[a]] - fill[cells[d]]) / 4.8) * 0.12; }
  // Tracé : lissage le long du cours principal, puis méandres sur terrain plat (champ continu, confluences conservées)
  for (let it = 0; it < 10; it++) for (let a = 0; a < n; a++) {
    const d = down[a], u = mainUp[a]; if (d < 0 || u < 0) continue;
    X[a] += ((X[d] + X[u]) / 2 - X[a]) * 0.6; Z[a] += ((Z[d] + Z[u]) / 2 - Z[a]) * 0.6;
  }
  for (let a = 0; a < n; a++) {
    const f = (1 - smooth(0.01, 0.06, S[a])) * Math.min(1, W[a] / 9), lam = 95; if (f <= 0 || lake[a]) continue;
    const x = X[a], z = Z[a]; X[a] += f * 17 * nz.noise(x / lam + 91, z / lam); Z[a] += f * 17 * nz.noise(x / lam - 33, z / lam + 57);
  }
  // Profil en long : biefs et chutes. Toujours sous le terrain d'origine, donc incision.
  for (let a = 0; a < n; a++) {
    const d = down[a], c = cells[a], base = d < 0 ? 0 : L[d];
    if (lake[a]) { L[a] = Math.max(base, fill[c]); continue; }
    const target = Math.max(base, fill[c] - 0.25), rise = d < 0 ? 0 : Math.max(0, fill[c] - fill[cells[d]]);
    let v = base + Math.min(target - base, rise * 0.42 + 0.004);
    const jump = 3.5 + 20 * hash2(X[a] / 90, Z[a] / 90, seed) * (0.35 + 0.65 * hardness(X[a], Z[a], target));
    if (target - v > jump) { fall[a] = target - base; v = target; }
    L[a] = v;
  }
  // Bras de delta
  const first = n;
  for (const m of mouths) {
    let best = -1, bd = 1e9;
    for (let a = 0; a < first; a++) { const d = Math.abs(Math.hypot(X[a] - m.x, Z[a] - m.z) - m.r * 0.5); if (W[a] > 5 && L[a] < 3 && d < bd) { bd = d; best = a; } }
    if (best < 0) continue;
    let t = best; for (let k = 0; k < 14 && down[t] >= 0; k++) t = down[t];
    const dir = Math.atan2(Z[t] - Z[best], X[t] - X[best]);
    for (const off of [-0.75, 0.7]) {
      let x = X[best], z = Z[best], g = dir + off * 0.6; const start = n;
      for (let k = 0; k < 90 && n < cap; k++) {
        X[n] = x; Z[n] = z; W[n] = W[best] * 0.55; S[n] = 0.003; ord[n] = ord[best]; if (k) down[n - 1] = n; n++;
        const gx = clamp(Math.round((x + 2046) / 4), 1, N - 2), gz = clamp(Math.round((z + 2046) / 4), 1, N - 2); if (sea[gz * N + gx] && k > 6) break;
        g += (dir + off - g) * 0.1 + 0.35 * nz.noise(x / 30, z / 30); x += Math.cos(g) * 4; z += Math.sin(g) * 4;
      }
      for (let k = start; k < n; k++) L[k] = L[best] * (1 - (k - start) / Math.max(1, n - 1 - start)); // jusqu'au niveau de la mer
    }
  }
  const cut = (A) => A.slice(0, n);
  return { n, X: cut(X), Z: cut(Z), L: cut(L), W: cut(W), S: cut(S), down: cut(down), lake: cut(lake), order: cut(ord), fall: cut(fall) };
}

// Inscrit lacs et rivières dans le relief à 1 m et produit la carte du niveau d'eau.
export function carve(H, riv, lakes, nz) {
  const T = F * F, W = new Float32Array(T), flow = new Uint8Array(M * M * 4), best = new Float32Array(T).fill(1e9), lev = new Float32Array(T), LK = new Float32Array(T), bed = new Float32Array(T);
  for (let i = 0; i < M * M; i++) { flow[i * 4] = 128; flow[i * 4 + 1] = 128; }
  // Lacs : niveau étendu de 2 cellules, bord relevé au-dessus du niveau
  let lk = new Float32Array(N * N).fill(-1e3); const ring = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) if (lakes.id[i] > 0) lk[i] = lakes.list[lakes.id[i] - 1].level;
  for (let p = 1; p <= 2; p++) { const s = lk.slice(); for (let i = N; i < N * N - N; i++) if (s[i] < -900) for (let d = 0; d < 8; d++) { const j = i + DY[d] * N + DX[d]; if (s[j] > -900) { lk[i] = s[j]; ring[i] = p; } } }
  for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) {
    const c = (y >> 2) * N + (x >> 2); if (lk[c] < -900) continue;
    const k = y * F + x; LK[k] = lk[c];
    if (ring[c] === 2) H[k] = Math.max(H[k], lk[c] + 0.35); else if (ring[c] === 0) H[k] = Math.min(H[k], lk[c] + 0.6);
  }
  // Rivières : distance signée au bord du chenal, le segment le plus proche gagne
  for (let a = 0; a < riv.n; a++) {
    const b = riv.down[a]; if (b < 0 || (riv.lake[a] && riv.lake[b])) continue;
    const ax = riv.X[a] + 2047.5, az = riv.Z[a] + 2047.5, bx = riv.X[b] + 2047.5, bz = riv.Z[b] + 2047.5, ex = bx - ax, ez = bz - az, e2 = ex * ex + ez * ez + 1e-6;
    const rad = Math.max(riv.W[a], riv.W[b]) / 2 + 26, el = Math.sqrt(e2), isFall = riv.fall[a] > 0;
    const sl = Math.max(0, riv.L[a] - riv.L[b]) / el, spd = clamp(0.5 + 4.2 * Math.sqrt(sl), 0.4, 5), foam = 255 * smooth(0.05, 0.5, sl);
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - rad)), x1 = Math.min(F - 1, Math.ceil(Math.max(ax, bx) + rad)), z0 = Math.max(0, Math.floor(Math.min(az, bz) - rad)), z1 = Math.min(F - 1, Math.ceil(Math.max(az, bz) + rad));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const t = clamp(((x - ax) * ex + (z - az) * ez) / e2), d = Math.hypot(x - ax - ex * t, z - az - ez * t), w = lerp(riv.W[a], riv.W[b], t), s = d - w / 2, k = z * F + x;
      if (s > 26 || s >= best[k]) continue;
      best[k] = s; lev[k] = lerp(riv.L[a], riv.L[b], isFall ? smooth(0.5, 1, t) : t); bed[k] = s < 0 ? 0.42 * Math.pow(w, 0.72) * (1 - ((2 * d) / w) ** 2) : 0;
      if (s < 3 && !(x & 1) && !(z & 1)) {
        const q = ((z >> 1) * M + (x >> 1)) * 4, v = spd * (1 - 0.6 * clamp((d / w) * 2) ** 2);
        flow[q] = 128 + clamp(((ex / el) * v) / 6, -1, 1) * 127; flow[q + 1] = 128 + clamp(((ez / el) * v) / 6, -1, 1) * 127; flow[q + 2] = foam; flow[q + 3] = 255;
      }
    }
  }
  for (let z = 0; z < F; z++) for (let x = 0; x < F; x++) {
    const k = z * F + x, s = best[k];
    if (s < 40) {
      const l = lev[k]; let g = H[k];
      if (s < 0) g = clamp(g, l - 0.3 - bed[k] * 1.6, l - 0.18 - bed[k]);
      else {
        const rough = nz.noise(x / 7, z / 7), wall = 0.9 + 1.3 * (0.5 + 0.5 * nz.noise(x / 60, z / 60)), lo = l + 0.12 + 0.13 * Math.min(s, 4) + 0.1 * rough * Math.min(1, s), hi = lo + Math.max(0, s - 1.2 - 1.5 * rough) * wall;
        const loB = s < 4 ? lo : lo - (s - 4) * 0.7;
        if (g > hi) g = hi; if (g < loB && LK[k] === 0) g = loB; // digue naturelle
      }
      H[k] = g;
    }
    W[k] = s < 3 ? (LK[k] !== 0 && Math.abs(LK[k] - lev[k]) < 0.5 ? LK[k] : lev[k]) : LK[k] !== 0 ? LK[k] : Math.max(0, H[k] - 2);
  }
  // Digues : un lac entaillé par une berge de rivière garde son bord, avec un talus vers l'aval
  const q = [];
  for (let z = 3; z < F - 3; z++) for (let x = 3; x < F - 3; x++) {
    const k = z * F + x; if (LK[k] === 0 || best[k] < 3 || H[k] > W[k]) continue;
    for (const j of [k - 3, k + 3, k - 3 * F, k + 3 * F]) if (W[j] < W[k] - 0.4 && H[j] < W[k]) { H[k] = W[k] + 0.35; q.push(k); break; }
  }
  while (q.length) { const k = q.pop(); for (const j of [k - 1, k + 1, k - F, k + F]) { const v = H[k] - 0.75; if (H[j] >= v || best[j] < 2 || H[j] < W[j] && Math.abs(W[j] - LK[k]) < 0.4) continue; const dry = W[j] < H[j]; H[j] = v; if (dry && best[j] >= 3 && LK[j] === 0) W[j] = Math.max(0, v - 2); q.push(j); } }
  return { W, flow, riverDist: best };
}
