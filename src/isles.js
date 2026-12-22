// Îles suspendues : larges dalles de pierre ponce claire, inclinées comme des cuestas. Bancs durs en corniche, dessous creusé d'alvéoles (tafoni).
import * as THREE from 'three';
import { Fn, attribute, varyingProperty, vec4 } from 'three/tsl';
import { G, T, fragCoord, wf, lib, out2 } from './gpu.js';
import { I, setE } from './common.js';
import { rng, makeNoise, clamp, smooth } from './gen/noise.js';
import { rockD } from './gen/world.js';

// alvéoles arrondies : gradient (xyz) et creux (w) de la cellule la plus proche
lib(/* wgsl */`
fn tafo(p: vec3<f32>) -> vec4<f32> { let i = vec3i(floor(p)); let f = fract(p); var m = 9.0; var g = vec3f(0.0); for (var z = -1; z < 2; z++) { for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let c = vec3i(x, y, z); let q = i.xy + c.xy + vec2i((i.z + z) * 37, (i.z + z) * 17); let r = vec3f(c) + 0.5 + 0.8 * (vec3f(h2i(q, 1u), h2i(q, 2u), h2i(q, 3u)) - 0.5) - f; let d = dot(r, r) / (0.35 + 0.9 * h2i(q, 4u)); if (d < m) { m = d; g = r; } } } } let k = smoothstep(0.34, 0.10, m); return vec4f(-g * 2.6 * smoothstep(0.40, 0.22, m) * smoothstep(0.02, 0.12, m), k); }
`);

export function makeIsles(world) {
  const { list } = world.isles, isles = [], plants = [], parts = [[], []];
  for (const L of list) {
    const R = rng(L.seed), nz = makeNoise(L.seed), big = L.r > 25;
    // cuesta : allongée le long de sa crête, haut front rocheux d'un côté, bord mince de l'autre, échancrures
    const ta = R() * 6.283, tl = 0.10 + 0.11 * R();
    const rim = (a) => { const c = Math.cos(a), s = Math.sin(a), u = Math.cos(a - ta) / 0.80, w = Math.sin(a - ta) / 1.12; return L.r / Math.hypot(u, w) * (1 - 0.22 * smooth(0.10, 0.34, nz.fbm(c * 2.4 + 40, s * 2.4, 2))) * (0.88 + 0.26 * nz.fbm(c * 1.2 + 5, s * 1.2, 3) + 0.10 * nz.fbm(c * 5, s * 5 + 9, 3)); };
    const RT = Array.from({ length: 721 }, (_, i) => rim((i % 720) / 720 * Math.PI * 2)), rimAt = (x, z) => { const f = ((Math.atan2(z, x) / (Math.PI * 2) + 1) % 1) * 720, i = Math.floor(f); return RT[i] + (RT[i + 1] - RT[i]) * (f - i); };
    // pendage de la dalle : dessus, bancs et dessous le suivent ; bancs durs en saillie, bancs tendres en retrait
    const tx = Math.cos(ta) * tl, tz = Math.sin(ta) * tl, edge = 2.5 + L.r * (0.15 + 0.07 * R()), belly = L.r * (0.17 + 0.09 * R()), bh = 1.5 + L.r * 0.035, up1 = (x, z) => (x * Math.cos(ta) + z * Math.sin(ta)) / L.r, ed = (a) => edge * (0.50 + 1.15 * Math.pow(0.5 + 0.5 * Math.cos(a - ta), 1.4) + 0.35 * nz.fbm(Math.cos(a) * 1.7 + 80, Math.sin(a) * 1.7, 2));
    const bed = (h) => { const i = Math.floor(h / bh), f = h / bh - i, v = (k) => ((Math.sin((k + L.seed % 97) * 127.1) * 43758.5453) % 1 + 1) % 1, q = v(i), p = v(i + 1), w = smooth(0.72, 0.98, f); return q * (1 - w) + p * w - 0.18 * Math.pow(2 * f - 1, 6); };
    // joints verticaux : chaque banc se casse en blocs, certains sont tombés
    const block = (h, a) => { const b = Math.floor(h / bh + 0.3), w = (2.2 + 0.03 * L.r) * (1 + 0.5 * (b % 3)), q = Math.floor(a * L.r / w + b * 0.37 + 0.25 * Math.sin(h * 1.3)), v = Math.sin(q * 91.7 + b * 47.3 + L.seed % 97) * 43758.5453, u = v - Math.floor(v); return (u < 0.22 ? -1.6 : (u - 0.6) * 0.9) * (0.6 + 0.012 * L.r); };
    const cell = (x, z, s) => { x /= s; z /= s; const X = Math.floor(x), Z = Math.floor(z); let m = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const h = Math.sin((X + i) * 127.1 + (Z + j) * 311.7 + (L.seed % 97)) * 43758.5453, g = Math.sin((X + i) * 269.5 + (Z + j) * 183.3 + (L.seed % 97)) * 43758.5453, dx = X + i + 0.5 + 0.42 * (h - Math.floor(h) - 0.5) * 2 - x, dz = Z + j + 0.5 + 0.42 * (g - Math.floor(g) - 0.5) * 2 - z; m = Math.min(m, dx * dx + dz * dz); } return Math.max(0, 1 - m / 0.36); };
    const topH = (x, z) => { const d = Math.hypot(x, z) / rimAt(x, z); return L.y + x * tx + z * tz + (nz.fbm(x / 26 + 7, z / 26, 4) * 0.055 * L.r + nz.fbm(x / 6, z / 6 + 3, 2) * 0.3) * (1 - 0.6 * d) + L.r * 0.06 * smooth(-0.07, 0.07, up1(x, z) - 0.18 + 0.22 * nz.fbm(x / (L.r * 0.4) + 21, z / (L.r * 0.4), 2)) + L.r * 0.03 * (1 - d * d) - 0.7 * smooth(0.93, 1, d) ** 2; };
    isles.push({ x: L.x, z: L.z, r: L.r * 1.45, rimAt, topH });
    for (let lv = 0; lv < 2; lv++) {
      const st = (big ? 0.7 : 0.45) * (lv ? 3 : 1), nt = Math.ceil(L.r * 6.283 / st), n1 = Math.ceil(L.r / (st * 1.6)), nw = Math.ceil(edge * 1.25 / st), n2 = nw + Math.ceil(L.r / (st * 1.15)), rows = n1 + n2 + 1, W = nt + 1, P = new Float32Array(rows * W * 3), Q = new Float32Array(rows * W * 3), A = new Float32Array(rows * W * 4), Ns = new Float32Array(rows * W * 3), id = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i <= nt; i++) {
        const a = (i % nt) / nt * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), Rr = rimAt(c, s), k = (j * W + i) * 3, up = j <= n1; let x, y, z, v = 0, al = 0;
        if (up) { const d = j / n1; x = c * Rr * d; z = s * Rr * d; y = topH(x, z); } else {
          // tranche : bancs horizontaux au pendage près ; puis dessous : ventre peu profond, creusé d'alvéoles de deux tailles
          const t = j - n1, X = c * Rr, Z = s * Rr, rimY = topH(X, Z); v = t / n2;
          if (t <= nw) { const h = (t / nw) * ed(a), o = (bed(h + 0.6 * nz.fbm(X / 14, Z / 14 + 30, 2)) - 0.62) * (0.8 + 0.045 * L.r) * smooth(0, 0.12, t / nw) + 0.5 * nz.fbm(X / 5 + h * 0.2, Z / 5 - h * 0.13, 3) + block(h, a) * smooth(0, 0.1, t / nw), d = (Rr + o - 0.10 * L.r * Math.pow(t / nw, 3)) / Rr; x = X * d; z = Z * d; y = rimY - h; al = 0; }
          else { const d = 0.9 * (1 - (t - nw) / (n2 - nw)); x = X * d; z = Z * d; const kk = smooth(0.9, 0.7, d), m = smooth(0.30, 0.62, 0.5 + 0.8 * nz.fbm(x / (L.r * 0.5) + 60, z / (L.r * 0.5), 2)), w1 = nz.fbm(x / 7, z / 7 + 11, 2) * 2.2, c1 = cell(x + w1, z - w1, 3 + L.r * 0.20), c2 = cell(x - w1 * 0.4, z + w1 * 0.4, 1.4 + L.r * 0.055);
            al = Math.max(Math.sqrt(c1) * m, 0.6 * Math.sqrt(c2) * (1 - 0.5 * m)); y = L.y + x * tx + z * tz + (rimY - L.y - X * tx - Z * tz) * d - (edge + (ed(a) - edge) * d / 0.9) - belly * (1 - (d / 0.9) ** 2) * (1 + 0.8 * up1(x, z)) * (0.8 + 0.5 * nz.fbm(x / (L.r * 0.7) + 9, z / (L.r * 0.7), 2)) + kk * (Math.sqrt(c1) * m * (1.5 + L.r * 0.075) + Math.sqrt(c2) * (0.5 + L.r * 0.018)); }
        }
        P[k] = x + L.x; P[k + 1] = y; P[k + 2] = z + L.z; const q = (j * W + i) * 4; A[q] = nz.noise(x / 15, z / 15) * 0.5 + 0.5; A[q + 1] = v; A[q + 2] = up ? 1 : 0; A[q + 3] = al;
      }
      for (let j = 0; j < rows - 1; j++) for (let i = 0; i < nt; i++) { const a = j * W + i; id.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
      const norm = () => { Ns.fill(0); for (let t = 0; t < id.length; t += 3) { const [a, b, c] = [id[t] * 3, id[t + 1] * 3, id[t + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx; for (const k of [a, b, c]) { Ns[k] += X; Ns[k + 1] += Y; Ns[k + 2] += Z; } }
        for (let j = 0; j < rows; j++) { const a = j * W * 3, b = (j * W + nt) * 3; for (let c = 0; c < 3; c++) Ns[a + c] = Ns[b + c] = Ns[a + c] + Ns[b + c]; if (j === 0 || j === rows - 1) { let s = [0, 0, 0]; for (let i = 0; i < W; i++) for (let c = 0; c < 3; c++) s[c] += Ns[a + i * 3 + c]; for (let i = 0; i < W; i++) for (let c = 0; c < 3; c++) Ns[a + i * 3 + c] = s[c]; } }
        for (let k = 0; k < Ns.length; k += 3) { const l = Math.hypot(Ns[k], Ns[k + 1], Ns[k + 2]) || 1; Ns[k] /= l; Ns[k + 1] /= l; Ns[k + 2] /= l; } };
      norm(); if (Ns[1] < 0) { for (let t = 0; t < id.length; t += 3) [id[t + 1], id[t + 2]] = [id[t + 2], id[t + 1]]; norm(); }
      Q.set(P); // relief de roche, le même que celui des falaises
      for (let j = n1 + 1; j < rows; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 3, f = smooth(0, 3, (j - n1) * st), d = rockD(Q[k], Q[k + 1], Q[k + 2]) * 0.32 * f, q = (j * W + i) * 4; for (let c = 0; c < 3; c++) P[k + c] += Ns[k + c] * d; A[q + 3] = clamp(1 + 0.5 * d - 0.55 * A[q + 3], 0.3, 1.05) * (1 - 0.3 * smooth(0.2, 0.7, A[q + 1])); }
      for (let q = 0; q < (n1 + 1) * W; q++) A[q * 4 + 3] = 1; norm(); parts[lv].push({ P, Q, A, Ns, id });
      if (lv) continue;
      // arbres et plantes du dessus ; débords au bord, pans de roche sur les flancs
      const put = (x, z, sp, sc, v, dy = 0) => plants.push([L.x + x, topH(x, z) - 0.08 + dy, L.z + z, sc, R() * 6.283, sp, R(), v]), area = Math.PI * L.r * L.r;
      for (let t = 0; t < area / 5; t++) { const a = R() * 6.283, d = Math.sqrt(R()) * 0.97, r = rim(a) * d, x = Math.cos(a) * r, z = Math.sin(a) * r, h = R(), g = 0.5 + 0.5 * nz.fbm(x / 14 + 60, z / 14, 2);
        // lande de plein vent : herbe rase, buissons bas, rares arbres courts loin du bord
        if (h < 0.010 * g && L.r > 20 && d < 0.6) put(x, z, 1, 0.34 + 0.22 * R(), R() < 0.5 ? 0 : 1, -0.2); else if (h < 0.05 * g && d < 0.8) put(x, z, 3 + (R() < 0.5), 0.35 + 0.35 * R(), R() < 0.5 ? 0 : 1, -0.1); else if (h < 0.42 * g || (d > 0.9 && h < 0.5)) put(x, z, 9, 0.35 + 0.6 * R(), Math.floor(R() * 6)); else if (h < 0.5) put(x, z, 7, 0.6 + 0.8 * R(), R() < 0.5 ? 0 : 1); else if (h > 0.985) put(x, z, 8, 0.6 + 1.4 * R(), Math.floor(R() * 6), -0.3); }
    }
  }
  const top = (x, z, y = 1e9) => { // hauteur du dessus sous (x, z), si l'on n'est pas en dessous
    for (const o of isles) { const dx = x - o.x, dz = z - o.z; if (dx * dx + dz * dz > o.r * o.r) continue; if (Math.hypot(dx, dz) < o.rimAt(dx, dz)) { const h = o.topH(dx, dz); if (y > h - 1.3) return h; } } return -1e4;
  };
  // carte des dessus, pour le couvre-sol calculé sur GPU
  const IS = 1024, span = 900, map = new Float32Array(IS * IS).fill(-1e4), F0 = world.isles; for (let j = 0; j < IS; j++) for (let i = 0; i < IS; i++) { const x = F0.x + ((i + 0.5) / IS - 0.5) * span, z = F0.z + ((j + 0.5) / IS - 0.5) * span; map[j * IS + i] = top(x, z); }
  const tx = new THREE.DataTexture(map, IS, IS, THREE.RedFormat, THREE.FloatType); tx.needsUpdate = true; T('tIsl', tx); setE(I.ISLE, F0.x, F0.z, span, 0);
  if (!list.length) return { meshes: [], shadow: [[], [], []], top, plants };
  const geo = (ps) => { const g = new THREE.BufferGeometry(), cat = (k, n) => { const o = new Float32Array(ps.reduce((s, p) => s + p[k].length, 0)); let q = 0; for (const p of ps) { o.set(p[k], q); q += p[k].length; } return new THREE.BufferAttribute(o, n); }, id = new Uint32Array(ps.reduce((s, p) => s + p.id.length, 0)); let q = 0, b = 0; for (const p of ps) { for (const i of p.id) id[q++] = i + b; b += p.P.length / 3; }
    g.setAttribute('position', cat('P', 3)); g.setAttribute('normal', cat('Ns', 3)); g.setAttribute('q0', cat('Q', 3)); g.setAttribute('a0', cat('A', 4)); g.setIndex(new THREE.BufferAttribute(id, 1)); return g; };

  const mat = new THREE.NodeMaterial(), P = varyingProperty('vec3', 'oP'), N = varyingProperty('vec3', 'oN'), A = varyingProperty('vec4', 'oA'), Q = varyingProperty('vec3', 'oQ');
  mat.vertexNode = Fn(() => { P.assign(attribute('position')); N.assign(attribute('normal')); A.assign(attribute('a0')); Q.assign(attribute('q0')); return G.vp({ p: attribute('position') }); })();
  mat.fragmentNode = out2(wf(/* wgsl */`fn isleFS(p: vec3<f32>, n: vec3<f32>, a: vec4<f32>, q0: vec3<f32>, fc: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>, tGA: texture_2d_array<f32>, tGA_s: sampler, tGB: texture_2d_array<f32>, tS0: texture_depth_2d, tS0_c: sampler_comparison, tS1: texture_depth_2d, tS1_c: sampler_comparison, tFar: texture_2d<f32>, tFar_s: sampler) -> vec4<f32> {
    let dx = dpdx(p); let dy = dpdy(p); let cam = (*e)[24].xyz; let dist = distance(cam, p); let V = (cam - p) / dist; var N = normalize(n); let near = smoothstep(45.0, 170.0, dist); let n1 = fb(p.xz * 0.11 + p.y * 0.09, 4); let n2 = fb(p.xz * 0.9 + p.y * 0.7 + 40.0, 3);
    let side = smoothstep(0.80, 0.62, N.y + (n1 - 0.5) * 0.5 + (n2 - 0.5) * 0.25); let fine = smoothstep(120.0, 30.0, dist) * side;
    if (fine > 0.0) { let T0 = normalize(cross(N, vec3f(0.31, 0.0, 0.95))); let B0 = cross(N, T0); let de = clamp(dist * 0.006, 0.05, 0.5); let r0 = rockD(q0); let gr = (T0 * (rockD(q0 + T0 * de) - r0) + B0 * (rockD(q0 + B0 * de) - r0)) / de; N = normalize(N - (gr - N * dot(gr, N)) * 0.55 * fine); }
    let moist = sat(0.75 - a.y * 0.9 + (n1 - 0.5) * 0.9 + N.y * 0.35); let mossy = smoothstep(0.55, 0.85, moist + (n2 - 0.5) * 0.5) * side;
    var M = matAt(tGA, tGB, tGA_s, 7, 7.5, p, N, dx, dy, near);
    if (mossy > 0.02) { let m = matAt(tGA, tGB, tGA_s, 9, 4.6, p, N, dx, dy, near); let k = smoothstep(0.25, 0.75, mossy + (m.h - M.h) * 0.35); M = Mat(mix(M.a, m.a, k), mix(M.h, m.h, k), mix(M.n, m.n, k), mix(M.r, m.r, k), mix(M.o, m.o, k)); }
    if (side < 0.98) { let m = matAt(tGA, tGB, tGA_s, 2, 2.1, p, N, dx, dy, near); let k = smoothstep(0.35, 0.65, 1.0 - side + (m.h - M.h) * 0.3); M = Mat(mix(M.a, m.a, k), mix(M.h, m.h, k), mix(M.n, m.n, k), mix(M.r, m.r, k), mix(M.o, m.o, k)); }
    let hs = (p.y + (n1 - 0.5) * 3.0) * 0.9; let st = vn(vec2f(hs * 0.42, 3.0)) * 0.5 + vn(vec2f(hs * 1.7, 9.0)) * 0.3 + vn(vec2f(hs * 5.1, 21.0)) * 0.2; let lu = dot(M.a, vec3f(0.3, 0.5, 0.2));
    // ponce : crème à gris perle, bancs plus roux, suie d'humidité sous les corniches, alvéoles serrées dans les bancs tendres
    var pon = mix(vec3f(0.42, 0.395, 0.345), vec3f(0.60, 0.58, 0.525), smoothstep(0.25, 0.7, st)) * mix(1.0, clamp(lu * 5.0, 0.45, 1.5), 0.7); pon = mix(pon, pon * vec3f(1.0, 0.86, 0.70), smoothstep(0.58, 0.80, vn(vec2f(hs * 0.9 + 4.0, 50.0))) * 0.5);
    let dr = smoothstep(0.46, 0.80, vn(vec2f(p.x * 0.7 - p.z * 0.6, p.y * 0.05 + 5.0)) * 0.6 + vn(vec2f(p.x * 2.9 + p.z * 2.3, p.y * 0.11)) * 0.4); pon *= mix(vec3f(1.0), vec3f(0.36, 0.36, 0.33), dr * smoothstep(-0.75, 0.1, N.y) * 0.75);
    var pit = vec4f(0.0); if (fine > 0.0) { pit = tafo((p + (n2 - 0.5) * 0.5) * vec3f(1.0, 1.35, 1.0) / 0.42); let big = tafo((p + 7.0 + (n2 - 0.5) * 0.9) * vec3f(1.0, 1.25, 1.0) / 1.55); let gp = smoothstep(0.52, 0.66, vn(p.xz * 0.21 + p.y * 0.3)); pit = mix(pit * vec4f(vec3f(0.6), 0.8), big, smoothstep(0.35, 0.65, gp)); let soft = smoothstep(0.55, 0.38, st + (n2 - 0.5) * 0.7) * smoothstep(0.30, 0.55, vn(p.xz * 0.33 - p.y * 0.4 + 31.0)) * fine * (1.0 - mossy); N = normalize(N - (pit.xyz - N * dot(pit.xyz, N)) * soft * 0.9); pon *= mix(1.0, 0.70, pit.w * soft); }
    var alb = mix(M.a * (0.82 + 0.4 * n1), pon, side * (1.0 - 0.8 * mossy));
    let soil = smoothstep(0.10, 0.0, a.y + (n2 - 0.5) * 0.06) * side; alb = mix(alb, vec3f(0.060, 0.040, 0.024) * (0.5 + M.h), soil * 0.75);
    alb *= mix(1.0, 0.75, 1.0 - side) * mix(vec3f(1.0), vec3f(0.82, 0.96, 1.30), sat(-N.y * 1.3) * side); // vu d'en haut, le sol lointain renvoie une lumière voilée de bleu, pas l'ocre des sous-bois N = normalize(N + M.n * 1.15); 
    var sh = 1.0; let sp = (*e)[38]; if (dist < sp.y * 0.9) { let an = ign(fc.xy, (*e)[36].z) * 6.283; sh = pcf(tS1, tS1_c, eM(e, 20u), p + n * 0.25, 0.0008, 8, an); if (dist < sp.x * 0.9) { sh *= pcf(tS0, tS0_c, eM(e, 16u), p + n * 0.06, 0.0011, 8, an); } } else { sh = mix(0.25, 1.0, a.w * smoothstep(-0.05, 0.15, dot(n, (*e)[25].xyz))) * smoothstep(1.0, 0.5, a.y); }
    return shade(e, alb, N, V, M.r, 0.04, M.o * a.w, 0.0, sh, vec3f(0.0)); }`)({ p: P, n: N, a: A, q0: Q, fc: fragCoord }));
  const mesh = (g, mt) => { const o = new THREE.Mesh(g, mt); o.frustumCulled = false; return o; }, sm = (k) => { const m = new THREE.NodeMaterial(); m.vertexNode = G.svp[k]({ p: attribute('position') }); m.fragmentNode = vec4(1); m.side = THREE.DoubleSide; return m; };
  const gs = geo(parts[1]); return { meshes: [mesh(geo(parts[0]), mat)], shadow: [0, 1, 2].map((k) => [mesh(gs, sm(k))]), top, plants };
}
