// Îles suspendues : blocs de roche érodés, dessus continu et végétal, dessous en racines de pierre.
import * as THREE from 'three';
import { Fn, attribute, varyingProperty, vec4 } from 'three/tsl';
import { G, T, fragCoord, wf, out2 } from './gpu.js';
import { I, setE } from './common.js';
import { rng, makeNoise, clamp, smooth } from './gen/noise.js';
import { rockD } from './gen/world.js';

export function makeIsles(world) {
  const { list } = world.isles, isles = [], plants = [], parts = [[], []];
  for (const L of list) {
    const R = rng(L.seed), nz = makeNoise(L.seed), big = L.r > 25;
    const rim = (a) => { const c = Math.cos(a), s = Math.sin(a); return L.r * (0.88 + 0.26 * nz.fbm(c * 1.2 + 5, s * 1.2, 3) + 0.10 * nz.fbm(c * 5, s * 5 + 9, 3)); };
    const RT = Array.from({ length: 721 }, (_, i) => rim((i % 720) / 720 * Math.PI * 2)), rimAt = (x, z) => { const f = ((Math.atan2(z, x) / (Math.PI * 2) + 1) % 1) * 720, i = Math.floor(f); return RT[i] + (RT[i + 1] - RT[i]) * (f - i); };
    // dessus : relief doux, bord qui s'affaisse
    const topH = (x, z) => { const d = Math.hypot(x, z) / rimAt(x, z); return L.y + (nz.fbm(x / 26 + 7, z / 26, 4) * 0.075 * L.r + nz.fbm(x / 6, z / 6 + 3, 2) * 0.35) * (1 - 0.4 * d) + L.r * 0.05 * (1 - d * d) - 1.6 * smooth(0.86, 1, d) ** 2; };
    isles.push({ x: L.x, z: L.z, r: L.r * 1.3, rimAt, topH });
    for (let lv = 0; lv < 2; lv++) {
      const st = (big ? 0.85 : 0.6) * (lv ? 3 : 1), nt = Math.ceil(L.r * 6.283 / st), n1 = Math.ceil(L.r / (st * 1.6)), n2 = Math.ceil(L.depth * 1.35 / st), rows = n1 + n2 + 1, W = nt + 1, P = new Float32Array(rows * W * 3), Q = new Float32Array(rows * W * 3), A = new Float32Array(rows * W * 4), Ns = new Float32Array(rows * W * 3), id = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i <= nt; i++) {
        const a = (i % nt) / nt * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), Rr = rimAt(c, s), k = (j * W + i) * 3, up = j <= n1; let x, y, z, v = 0;
        if (up) { const d = j / n1; x = c * Rr * d; z = s * Rr * d; y = topH(x, z); } else {
          // paroi puis dessous : le rayon se resserre, plusieurs culots descendent plus bas que les autres
          v = (j - n1) / n2; const d = Math.max(0, 1 + 0.05 * Math.sin(Math.min(1, v * 5) * Math.PI) - Math.pow(v, 1.7) * 1.0), X = c * Rr * Math.min(d, 1), Z = s * Rr * Math.min(d, 1);
          const lump = 0.42 + 0.95 * smooth(0.28, 0.8, 0.5 + 0.75 * nz.fbm(X / (L.r * 0.42) + 40, Z / (L.r * 0.42), 3)) + 0.18 * nz.fbm(X / 4.5, Z / 4.5 + 20, 2), rimY = topH(c * Rr, s * Rr); x = c * Rr * d; z = s * Rr * d; y = rimY - L.depth * (0.30 * Math.min(1, v / 0.35) + (1 - (1 - v) ** 1.5) * 0.85 * lump);
        }
        P[k] = x + L.x; P[k + 1] = y; P[k + 2] = z + L.z; const q = (j * W + i) * 4; A[q] = nz.noise(x / 15, z / 15) * 0.5 + 0.5; A[q + 1] = v; A[q + 2] = up ? 1 : 0;
      }
      for (let j = 0; j < rows - 1; j++) for (let i = 0; i < nt; i++) { const a = j * W + i; id.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
      const norm = () => { Ns.fill(0); for (let t = 0; t < id.length; t += 3) { const [a, b, c] = [id[t] * 3, id[t + 1] * 3, id[t + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx; for (const k of [a, b, c]) { Ns[k] += X; Ns[k + 1] += Y; Ns[k + 2] += Z; } }
        for (let j = 0; j < rows; j++) { const a = j * W * 3, b = (j * W + nt) * 3; for (let c = 0; c < 3; c++) Ns[a + c] = Ns[b + c] = Ns[a + c] + Ns[b + c]; if (j === 0 || j === rows - 1) { let s = [0, 0, 0]; for (let i = 0; i < W; i++) for (let c = 0; c < 3; c++) s[c] += Ns[a + i * 3 + c]; for (let i = 0; i < W; i++) for (let c = 0; c < 3; c++) Ns[a + i * 3 + c] = s[c]; } }
        for (let k = 0; k < Ns.length; k += 3) { const l = Math.hypot(Ns[k], Ns[k + 1], Ns[k + 2]) || 1; Ns[k] /= l; Ns[k + 1] /= l; Ns[k + 2] /= l; } };
      norm(); if (Ns[1] < 0) { for (let t = 0; t < id.length; t += 3) [id[t + 1], id[t + 2]] = [id[t + 2], id[t + 1]]; norm(); }
      Q.set(P); // relief de roche, le même que celui des falaises
      for (let j = n1 + 1; j < rows; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 3, f = smooth(0, 3, (j - n1) * st), d = rockD(Q[k], Q[k + 1], Q[k + 2]) * 1.15 * f; for (let c = 0; c < 3; c++) P[k + c] += Ns[k + c] * d; A[(j * W + i) * 4 + 3] = clamp(1 + 0.45 * d, 0.45, 1.05) * (1 - 0.35 * smooth(0.1, 0.8, A[(j * W + i) * 4 + 1])); }
      for (let q = 0; q < (n1 + 1) * W; q++) A[q * 4 + 3] = 1; norm(); parts[lv].push({ P, Q, A, Ns, id });
      if (lv) continue;
      // arbres et plantes du dessus ; débords au bord, pans de roche sur les flancs
      const put = (x, z, sp, sc, v, dy = 0) => plants.push([L.x + x, topH(x, z) - 0.08 + dy, L.z + z, sc, R() * 6.283, sp, R(), v]), area = Math.PI * L.r * L.r;
      for (let t = 0; t < area / 5; t++) { const a = R() * 6.283, d = Math.sqrt(R()) * 0.97, r = rim(a) * d, x = Math.cos(a) * r, z = Math.sin(a) * r, h = R(), g = 0.5 + 0.5 * nz.fbm(x / 14 + 60, z / 14, 2);
        if (h < 0.030 * g && L.r > 20 && d < 0.7) put(x, z, 1, 0.55 + 0.45 * R(), R() < 0.5 ? 0 : 1, -0.2); else if (h < 0.10 * g && d < 0.86) put(x, z, 3 + (R() < 0.5), 0.5 + 0.5 * R(), R() < 0.5 ? 0 : 1, -0.1); else if (h < 0.42 * g || (d > 0.9 && h < 0.5)) put(x, z, 9, 0.35 + 0.6 * R(), Math.floor(R() * 6)); else if (h < 0.55) put(x, z, 7, 0.7 + R(), R() < 0.5 ? 0 : 1); else if (h > 0.985) put(x, z, 8, 0.6 + 1.4 * R(), Math.floor(R() * 6), -0.3); }
      for (let t = 0; t < L.r * 0.5; t++) { // pans relevés, dressés contre la paroi
        const j = n1 + 2 + Math.floor(R() * n2 * 0.42), i = Math.floor(R() * nt), k = (j * W + i) * 3, nx = Ns[k], ny = Ns[k + 1], nz2 = Ns[k + 2], h = Math.hypot(nx, nz2); if (h < 0.5) continue; const v = R() < 0.5 ? 0 : 1;
        plants.push([P[k], P[k + 1], P[k + 2], (0.7 + 1.1 * R()) * (big ? 1.25 : 0.8), Math.atan2(-nx, nz2) + (R() - 0.5) * 0.5, 12, Math.atan2(h, ny) - [0.95, 1.33][v], v]); }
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
    if (side < 0.98) { let m = matAt(tGA, tGB, tGA_s, select(2, 0, n1 > 0.5), 2.1, p, N, dx, dy, near); let k = smoothstep(0.35, 0.65, 1.0 - side + (m.h - M.h) * 0.3); M = Mat(mix(M.a, m.a, k), mix(M.h, m.h, k), mix(M.n, m.n, k), mix(M.r, m.r, k), mix(M.o, m.o, k)); }
    var alb = M.a * (0.82 + 0.4 * n1); let hs = p.y + (n1 - 0.5) * 7.0 + p.x * 0.07 - p.z * 0.045; let st = vn(vec2f(hs * 0.42, 3.0)) * 0.5 + vn(vec2f(hs * 1.7, 9.0)) * 0.3 + vn(vec2f(hs * 5.1, 21.0)) * 0.2;
    alb *= mix(vec3f(1.0), mix(vec3f(1.08, 0.98, 0.86), vec3f(0.90, 0.98, 1.05), vn(vec2f(hs * 0.21, 40.0))) * (0.45 + 1.1 * smoothstep(0.2, 0.8, st)), side * (1.0 - 0.5 * mossy));
    let dr = smoothstep(0.50, 0.80, vn(vec2f(p.x * 0.9 - p.z * 0.7, p.y * 0.07 + 5.0)) * 0.65 + vn(vec2f(p.x * 2.9 + p.z * 2.3, p.y * 0.13)) * 0.35); alb *= mix(vec3f(1.0), vec3f(0.80, 0.82, 0.74) * mix(1.0, 0.42, dr), side);
    let soil = smoothstep(0.10, 0.0, a.y + (n2 - 0.5) * 0.06) * side; alb = mix(alb, vec3f(0.060, 0.040, 0.024) * (0.5 + M.h), soil * 0.75);
    alb *= mix(1.0, 0.75, 1.0 - side); N = normalize(N + M.n * 1.15); let nt = (*e)[27].w; let ve = smoothstep(0.035, 0.0, abs(fb(p.xz * 0.5 + p.y * 0.33, 3) - 0.5)) * side * (1.0 - a.w * 0.6); let em = vec3f(0.12, 0.80, 0.62) * ve * 0.05 * nt;
    var sh = 1.0; let sp = (*e)[38]; if (dist < sp.y * 0.9) { let an = ign(fc.xy, (*e)[36].z) * 6.283; sh = pcf(tS1, tS1_c, eM(e, 20u), p + n * 0.25, 0.0008, 8, an); if (dist < sp.x * 0.9) { sh *= pcf(tS0, tS0_c, eM(e, 16u), p + n * 0.06, 0.0011, 8, an); } } else { sh = mix(0.25, 1.0, a.w * smoothstep(-0.05, 0.15, dot(n, (*e)[25].xyz))) * smoothstep(1.0, 0.5, a.y); }
    return shade(e, alb, N, V, M.r, 0.04, M.o * a.w, 0.0, sh, em); }`)({ p: P, n: N, a: A, q0: Q, fc: fragCoord }));
  const mesh = (g, mt) => { const o = new THREE.Mesh(g, mt); o.frustumCulled = false; return o; }, sm = (k) => { const m = new THREE.NodeMaterial(); m.vertexNode = G.svp[k]({ p: attribute('position') }); m.fragmentNode = vec4(1); m.side = THREE.DoubleSide; return m; };
  const gs = geo(parts[1]); return { meshes: [mesh(geo(parts[0]), mat)], shadow: [0, 1, 2].map((k) => [mesh(gs, sm(k))]), top, plants };
}
