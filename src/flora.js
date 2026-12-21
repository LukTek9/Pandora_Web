// Flore : tri et niveaux de détail sur le GPU, dessin indirect, imposteurs, réactions au joueur.
import * as THREE from 'three';
import { Fn, attribute, instanceIndex, storage, uniform, varyingProperty, vec4, uint } from 'three/tsl';
import { G, T, fragCoord, wf, lib } from './gpu.js';
import { buildPlant, buildRock, cover, HT } from './plants.js';
import { hash2, clamp } from './gen/noise.js';

const FR = 5, CELL = 256, AW = 4, AH = 3; // atlas : 5 × 5 vues par arbre, 4 × 3 arbres

lib(/* wgsl */`
struct FL { p: vec3<f32>, n: vec3<f32> };
// Déformations propres à la plante, avant placement : k.x repli de l'éventail, k.y dégonflage du bulbe
fn floraLocal(p: vec3<f32>, n: vec3<f32>, uv: vec2<f32>, a0: vec4<f32>, a1: vec4<f32>, k: vec2<f32>) -> FL {
  if (a1.z > 2.5 && a1.z < 3.5) {
    let s0 = vec3f(cos(a1.x), 0.0, sin(a1.x)); let sd = normalize(s0 - n * dot(s0, n)); let pn = cross(n, sd); let sp = mix(1.22, 0.09, k.x); let an = a1.w * sp; let d = n * cos(an) + sd * sin(an);
    let r = (1.0 - uv.y) * a0.w; let q = p + d * r + pn * a1.y * r * mix(0.045, 0.085, k.x) + pn * r * r * 0.10 / a0.w - vec3f(0.0, (0.30 + 0.16 * sin(a1.w * 19.0 + a1.x * 5.0)) * r * r / a0.w * (1.0 - k.x), 0.0); return FL(q, normalize(pn + d * 0.35)); }
  if (a1.z > 4.5 && a1.z < 5.5) { return FL(p - vec3f(n.x, n.y * 0.5, n.z) * a1.w * 0.5 * k.y, n); }
  return FL(p, n);
}
// chaque arbre penche et s'étire à sa façon
fn leanV(q: vec3<f32>, sd: f32) -> vec3<f32> { let a = sd * 251.3; let y = q.y * (0.84 + 0.36 * fract(sd * 31.7)); return vec3f(q.x + y * 0.085 * cos(a) * fract(sd * 17.3), y, q.z + y * 0.085 * sin(a) * fract(sd * 17.3)); }
fn octE(d0: vec3<f32>) -> vec2<f32> { let d = d0 / (abs(d0.x) + abs(d0.y) + abs(d0.z)); return vec2f(d.x + d.z, d.x - d.z) * 0.5 + 0.5; }
fn octD(u: vec2<f32>) -> vec3<f32> { let p = u * 2.0 - 1.0; let x = (p.x + p.y) * 0.5; let z = (p.x - p.y) * 0.5; return normalize(vec3f(x, 1.0 - abs(x) - abs(z), z)); }
fn frameB(d: vec3<f32>) -> mat3x3<f32> { var r = vec3f(d.z, 0.0, -d.x); if (dot(r, r) < 1e-4) { r = vec3f(1.0, 0.0, 0.0); } r = normalize(r); return mat3x3<f32>(r, cross(d, r), d); }
fn yaw3(v: vec3<f32>, a: f32) -> vec3<f32> { let c = cos(a); let s = sin(a); return vec3f(v.x * c - v.z * s, v.y, v.x * s + v.z * c); }
fn inFr(e: Env, p: vec3<f32>, r: f32) -> bool { for (var i = 60u; i < 65u; i++) { let q = (*e)[i]; if (dot(q.xyz, p) + q.w < -r) { return false; } } return true; }
fn inSh(e: Env, i: u32, p: vec3<f32>, r: f32, R: f32) -> bool { let q = eM(e, i) * vec4f(p, 1.0); return abs(q.x) < 1.0 + r / R && abs(q.y) < 1.0 + r / R; }
fn canoAt(t: texture_2d<f32>, s: sampler, p: vec3<f32>) -> f32 { let v = textureSampleLevel(t, s, muv(p.xz), 0.0); return v.z * smoothstep(v.w + 1.0, v.w - 13.0, p.y); }
`);

export function makeFlora(renderer, world, isles, hAt, wAt) {
  // ---------------------------------------------------------------- listes de dessin
  const lists = []; let base = 0; const addList = (m, cap, mat, sh = -1) => { const l = { m, cap, base, id: lists.length, mat, sh }; base += cap; lists.push(l); return l.id; };
  const KN = 21, kd = new Float32Array(KN * 3 * 4), stat = [], extent = (m) => { let r = 0, y0 = 1e9, y1 = -1e9; for (let i = 0, j = 0; i < m.p.length; i += 3, j += 4) { // éventails : sommets déployés par le nuanceur, même calcul que floraLocal
    let [x, y, z] = [m.p[i], m.p[i + 1], m.p[i + 2]]; if (m.x[j + 2] === 3) { const n = [m.n[i], m.n[i + 1], m.n[i + 2]], s = [Math.cos(m.x[j]), 0, Math.sin(m.x[j])], q = s[0] * n[0] + s[2] * n[2], t = s.map((c, a) => c - n[a] * q), l = Math.hypot(...t), an = m.x[j + 3] * 1.22, R = (1 - m.u[(i / 3) * 2 + 1]) * m.a[j + 3], d = n.map((c, a) => c * Math.cos(an) + (t[a] / l) * Math.sin(an)); x += d[0] * R; y += d[1] * R; z += d[2] * R; }
    r = Math.max(r, Math.hypot(x, z)); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return [r, y0, y1]; };
  const imp = []; const impList = addList(null, 30000, 'imp');
  for (let sp = 0; sp < 8; sp++) for (let v = 0; v < 2; v++) {
    const k = sp * 2 + v, m0 = buildPlant(sp, v, 0), m1 = buildPlant(sp, v, 1), tree = sp < 6, [r, , y1] = extent(m0), H = tree ? y1 + 1 : 2, rad = tree ? r + 0.5 : 2;
    const l0 = addList(m0, 900, 'fl'), l1 = addList(m1, 4200, 'fl'), s0 = addList(tree ? m1 : m0, 400, 'fl', 0), s1 = tree ? addList(m1, 1800, 'fl', 1) : -1;
    const d0 = tree ? [64, 42, 36, 42, 30, 42][sp] : 24, d1 = tree ? [225, 145, 120, 135, 95, 135][sp] : 110; if (tree) imp.push({ m: m0, r: rad, H });
    kd.set([l0, l1, tree ? impList : -1, s0, d0, d1, tree ? 5200 : d1, H, rad, s1, k, 0], k * 12);
  }
  for (let v = 0; v < 5; v++) { const k = 16 + v, m0 = buildRock(v, 13), m1 = buildRock(v, 5), l0 = addList(m0, 300, 'rk'), l1 = addList(m1, 2500, 'rk'), s0 = addList(m1, 300, 'rk', 0), s1 = addList(m1, 1200, 'rk', 1); kd.set([l0, l1, -1, s0, 14, 330, 330, 1, 1.4, s1, k, 0], k * 12); }

  // ---------------------------------------------------------------- objets fixes : arbres, rochers, bulbes, éventails
  const push = (x, y, z, s, a, sp, t, v) => stat.push(x, y, z, s, a, sp, t, v), tr = world.trees, rk = world.rocks;
  for (let i = 0; i < tr.length; i += 8) push(...tr.subarray(i, i + 8)); for (let i = 0; i < rk.length; i += 8) push(rk[i], rk[i + 1] - rk[i + 3] * 0.12, rk[i + 2], rk[i + 3], rk[i + 4], 8, rk[i + 6], rk[i + 5]);
  const bulbs = new Map(), step = 5.2, K = Math.floor(4096 / step), N = 1024, A = world.bioA, Bb = world.bioB, sd = world.seed ?? 7, cellK = (x, z) => (Math.floor(x / 8) + 4096) * 8192 + Math.floor(z / 8) + 4096;
  for (let b = 0; b < K; b++) for (let a = 0; a < K; a++) {
    const h3 = hash2(a, b, sd + 23), q = (clamp((b * step / 4) | 0, 0, N - 1) * N + clamp((a * step / 4) | 0, 0, N - 1)) * 4, fo = A[q] / 255, we = A[q + 1] / 255, ri = A[q + 2] / 255, me = A[q + 3] / 255, il = Bb[q + 2] / 255;
    const cl = 0.5 + 0.5 * Math.sin(a * 0.21 + 3 * Math.sin(b * 0.13)) * Math.cos(b * 0.17), pb = (fo * 0.07 + ri * 0.10 + il * 0.09 + we * 0.03) * cl * 1.6, pf = (fo * 0.11 + ri * 0.16 + me * 0.010 + il * 0.10) * (1.3 - cl); if (h3 > pb + pf) continue;
    const x = (a + hash2(a, b, sd + 21)) * step - 2048, z = (b + hash2(a, b, sd + 22)) * step - 2048, y = hAt(x, z); if (y - wAt(x, z) < 0.12 || Math.hypot(hAt(x + 1, z) - hAt(x - 1, z), hAt(x, z + 1) - hAt(x, z - 1)) > 1.3) continue;
    const r = hash2(a, b, sd + 24), r2 = hash2(a, b, sd + 25), isB = h3 < pb, s = isB ? 0.8 + r * 0.7 : 0.75 + r * 0.95; push(x, y, z, s, r2 * 6.283, isB ? 6 : 7, (r2 * 7.7) % 1, r < 0.5 ? 0 : 1);
    if (isB) { const c = cellK(x, z); if (!bulbs.has(c)) bulbs.set(c, []); bulbs.get(c).push({ x, y, z, s, t: -99 }); }
  }
  for (const s of isles.plants ?? []) push(...s);
  const NS = stat.length / 8, stA = new THREE.StorageBufferAttribute(new Float32Array(stat), 4);

  // ---------------------------------------------------------------- couvre-sol : grilles toriques autour de la caméra
  // [maille, rayon, liste, liste d'ombre, hauteur, début de fondu proche]
  const cv = (m, cap) => addList(m, cap, 'fl'), COV = [];
  const layer = (f, cell, R, cap, h, near = 0, shadow = 0) => { const m = f(); COV.push({ cell, R, h, near, l: cv(m, cap), s: shadow ? addList(m, shadow, 'fl', 0) : -1, n: Math.ceil((2 * R) / cell / 8) * 8 }); };
  layer(cover.grass0, 0.225, 21, 24000, 0.8); layer(cover.grass1, 0.55, 88, 36000, 0.8, 17); layer(cover.fern, 1.25, 85, 7000, 1.2, 0, 900); layer(cover.leaves, 0.85, 42, 5000, 0.9, 0, 1200); layer(cover.reed, 0.95, 130, 9000, 3.2, 0, 700); layer(cover.bush, 2.9, 200, 7000, 1.6, 0, 300); layer(cover.flower, 0.8, 55, 5000, 0.8);
  const pebM = buildRock(1, 2); COV.push({ cell: 0.62, R: 42, h: 0.4, near: 0, l: addList(pebM, 7000, 'rk'), s: -1, n: Math.ceil(84 / 0.62 / 8) * 8 });
  layer(cover.litter, 0.72, 46, 11000, 0.3); layer(cover.herb, 0.60, 52, 14000, 0.4); layer(cover.dead, 3.3, 80, 1500, 0.8, 0, 200);
  const stM = buildRock(3, 4); COV.push({ cell: 2.4, R: 110, h: 0.8, near: 0, l: addList(stM, 4000, 'rk'), s: addList(stM, 500, 'rk', 0), n: Math.ceil(220 / 2.4 / 8) * 8 });

  // ---------------------------------------------------------------- tampons
  const NL = lists.length, ind = new THREE.IndirectStorageBufferAttribute(new Uint32Array(NL * 5), 5), inst = new THREE.StorageBufferAttribute(new Float32Array(base * 8), 4), caps = new THREE.StorageBufferAttribute(new Uint32Array(NL), 1); lists.forEach((l, i) => { caps.array[i] = l.cap; ind.array.set([l.m ? l.m.i.length : 6, 0, 0, 0, l.base], i * 5); });
  const sInd = storage(ind, 'uint', NL * 5).toAtomic(), wInst = storage(inst, 'vec4', base * 2), rInst = storage(inst, 'vec4', base * 2).toReadOnly(), rStat = storage(stA, 'vec4', NS * 2).toReadOnly(), rCap = storage(caps, 'uint', NL).toReadOnly(), rKd = storage(new THREE.StorageBufferAttribute(kd, 4), 'vec4', KN * 3).toReadOnly();
  const AT = 'ptr<storage, array<atomic<u32>>, read_write>', args = { ind: sInd, cap: rCap };
  lib(/* wgsl */`fn putI(ind: ${AT}, cap: ptr<storage, array<u32>, read>, o: ptr<storage, array<vec4<f32>>, read_write>, l: i32, a: vec4<f32>, b: vec4<f32>) { let n = atomicAdd(&(*ind)[u32(l) * 5u + 1u], 1u); if (n < (*cap)[l]) { let k = (atomicLoad(&(*ind)[u32(l) * 5u + 4u]) + n) * 2u; (*o)[k] = a; (*o)[k + 1u] = b; } }`);
  const reset = wf(`fn rstCS(i: u32, ind: ${AT}) -> void { atomicStore(&ind[i * 5u + 1u], 0u); }`), clampC = wf(`fn clpCS(i: u32, ind: ${AT}, cap: ptr<storage, array<u32>, read>) -> void { atomicMin(&ind[i * 5u + 1u], cap[i]); }`);
  const cReset = Fn(() => { reset({ i: instanceIndex, ...args }); })().compute(NL), cClamp = Fn(() => { clampC({ i: instanceIndex, ...args }); })().compute(NL), uS1 = uniform(1);
  const statCS = wf(/* wgsl */`fn statCS(i: u32, st: ptr<storage, array<vec4<f32>>, read>, kd: ptr<storage, array<vec4<f32>>, read>, ind: ${AT}, cap: ptr<storage, array<u32>, read>, o: ptr<storage, array<vec4<f32>>, read_write>, e: ptr<storage, array<vec4<f32>>, read>, s1: f32) -> void {
    let a = st[i * 2u]; let b = st[i * 2u + 1u]; let k = u32(b.y) * 2u + u32(b.w); let p0 = kd[k * 3u]; let p1 = kd[k * 3u + 1u]; let p2 = kd[k * 3u + 2u]; let s = a.w; let c = a.xyz + vec3f(0.0, p1.w * 0.5 * s, 0.0); let r = (length(vec2f(p2.x, p1.w * 0.5)) + 0.4) * s; let d = distance(c, (*e)[24].xyz);
    if (d > p1.z * s * 1.12 + r) { return; } let sd = fract(b.x * 7.31 + a.x); let q = vec4f(b.x, b.z, 1.0, sd);
    if (d < 70.0 && inSh(e, 16u, c, r, (*e)[38].x)) { putI(ind, cap, o, i32(p0.w), a, q); } if (s1 > 0.5 && p2.y >= 0.0 && inSh(e, 20u, c, r, (*e)[38].y)) { putI(ind, cap, o, i32(p2.y), a, q); }
    if (!inFr(e, c, r)) { return; } let d0 = p1.x * s; let w0 = d0 * 0.07; let d1 = p1.y * s; let w1 = d1 * 0.07; let f0 = 1.0 - sat((d - d0) / w0); let f1 = 1.0 - sat((d - d1) / w1);
    if (f0 > 0.0) { putI(ind, cap, o, i32(p0.x), a, vec4f(q.xy, f0, sd)); } if (f0 < 1.0 && f1 > 0.0) { putI(ind, cap, o, i32(p0.y), a, vec4f(q.xy, select(-f0, f1, f0 <= 0.0), sd)); }
    if (p0.z >= 0.0 && f1 < 1.0) { putI(ind, cap, o, i32(p0.z), a, vec4f(b.x, p2.z + b.z * 0.99, select(-f1, 1.0, f1 <= 0.0), sd)); } }`);
  const cStat = Fn(() => { statCS({ i: instanceIndex, st: rStat, kd: rKd, o: wInst, s1: uS1, ...args }); })().compute(NS);

  const dens = [
    'let pt = fb(p * 0.09, 3); de = (A.w * 1.25 + A.x * 0.26 * smoothstep(0.35, 0.6, pt) + A.z * 0.85 + A.y * 0.12 + B.x * 0.35 * smoothstep(0.25, 0.5, S.x) + B.z * 0.3 + B.y * 0.55 * smoothstep(2.2, 3.6, y) * smoothstep(0.35, 0.55, pt)) * smoothstep(0.95, 0.62, sl) * step(0.10, hw) * (0.95 + 0.6 * pt); s = (0.62 + 0.62 * r1) * mix(0.62, 1.25, pt) * mix(1.0, 0.72, A.x); tint = sat(B.w * 0.30 + (pt - 0.5) * 1.1 + (r2 - 0.5) * 0.3);',
    null,
    'let pt = fb(p * 0.05 + 7.0, 3); de = (A.x * 0.80 + A.z * 0.65 + A.y * 0.10 + B.x * 0.05) * smoothstep(0.38, 0.62, pt) * smoothstep(0.75, 0.5, sl) * step(0.2, hw); s = 0.6 + 0.85 * r1 * r1 + 0.25 * pt; tint = r2;',
    'let pt = fb(p * 0.07 + 31.0, 3); de = (A.x * 0.75 + A.z * 0.6 + A.y * 0.2) * smoothstep(0.62, 0.40, pt) * smoothstep(0.8, 0.5, sl) * step(0.15, hw); s = 0.6 + 0.7 * r1; tint = r2;',
    'let pt = fb(p * 0.045 + 3.0, 3); de = (A.y * 0.75 + A.z * 0.55 * smoothstep(1.2, 0.2, hw) + smoothstep(0.6, 0.9, S.x) * smoothstep(0.7, 0.0, abs(hw)) * 0.35 * (1.0 - B.y)) * smoothstep(0.47, 0.60, pt) * step(-0.75, hw) * step(hw, 1.6) * smoothstep(0.4, 0.2, sl) * (1.0 - fl.w * step(hw, -0.3)); s = 0.72 + 0.5 * r1; tint = r2;',
    'let pt = fb(p * 0.03 + 17.0, 3); de = (A.w * 0.10 + A.z * 0.40 + A.x * 0.36 + B.x * 0.30 * smoothstep(0.2, 0.45, S.x) + B.y * 0.22 * smoothstep(2.0, 3.6, y) + B.z * 0.2) * smoothstep(0.42, 0.65, pt) * smoothstep(1.0, 0.7, sl) * step(0.3, hw); s = 0.35 + 1.35 * r1 * r1; tint = r2;',
    'let pt = fb(p * 0.035 + 57.0, 3); de = (A.w * 0.55 + B.z * 0.4 + A.z * 0.25 + B.x * 0.08 + A.x * 0.08) * smoothstep(0.52, 0.68, pt) * smoothstep(0.6, 0.4, sl) * step(0.2, hw); s = 0.7 + 0.6 * r1; tint = fract(floor(fb(p * 0.011, 2) * 9.0) * 0.37 + r2 * 0.16);',
    'let pt = fb(p * 0.12 + 5.0, 3); de = (fl.w * smoothstep(1.6, 0.2, hw) * 0.7 + B.x * 0.30 * smoothstep(0.4, 0.7, pt) + B.y * (0.008 + 0.5 * smoothstep(0.55, 0.75, pt) * smoothstep(2.4, 0.8, hw)) + S.y * 0.0 + A.x * 0.015) * smoothstep(1.1, 0.6, sl) * step(-1.6, hw); s = 0.05 + 0.26 * r1 * r1 * r1; tint = r2; yo = -0.2 * s;',
    'let pt = fb(p * 0.10 + 71.0, 3); de = (smoothstep(0.12, 0.45, A.x) * 1.3 + A.z * 0.85 + A.y * 0.45 + B.z * 0.25) * smoothstep(0.12, 0.40, pt) * smoothstep(1.0, 0.7, sl) * step(0.08, hw); s = 0.55 + 1.0 * r1; tint = r2;',
    'let pt = fb(p * 0.13 + 23.0, 3); de = (A.x * 0.95 + A.z * 1.1 + A.w * 0.12 + A.y * 0.40 + B.z * 0.4 + B.x * 0.25 + B.y * 0.10 * smoothstep(2.0, 3.6, y)) * smoothstep(0.26, 0.62, pt) * smoothstep(0.75, 0.5, sl) * step(0.10, hw); s = 0.40 + 1.25 * r1 * r1; tint = r2;',
    'de = (A.x * 0.42 + A.z * 0.34 + A.y * 0.25 + A.w * 0.05 + B.y * 0.10) * smoothstep(0.7, 0.4, sl) * step(0.05, hw); s = 0.35 + 1.1 * r1 * r1; tint = r2;',
    'let pt = fb(p * 0.05 + 91.0, 3); de = (B.x * 0.75 * smoothstep(0.35, 0.6, pt) + fl.w * 0.45 + A.x * 0.10 + A.z * 0.16 + A.w * 0.05 + B.y * 0.16 * smoothstep(0.45, 0.7, pt) + smoothstep(0.5, 0.9, sl) * 0.35 * (1.0 - B.y)) * smoothstep(1.4, 1.0, sl) * step(-0.8, hw); s = 0.10 + 0.55 * r1 * r1; tint = r2; yo = -0.28 * s;',
  ]; dens[1] = dens[0];
  const cCov = COV.map((c, k) => { const f = wf(/* wgsl */`fn covCS${k}(i: u32, tH: texture_2d<f32>, tW: texture_2d<f32>, tNrm: texture_2d<f32>, tBioA: texture_2d<f32>, tBioA_s: sampler, tBioB: texture_2d<f32>, tSoil: texture_2d<f32>, tFlow: texture_2d<f32>, tIsl: texture_2d<f32>, ind: ${AT}, cap: ptr<storage, array<u32>, read>, o: ptr<storage, array<vec4<f32>>, read_write>, e: ptr<storage, array<vec4<f32>>, read>) -> void {
    let cam = (*e)[24].xyz; let n = ${c.n}; let ij = vec2i(i32(i) % n, i32(i) / n) - n / 2 + vec2i(floor(cam.xz / ${c.cell.toFixed(3)})); let p = (vec2f(ij) + vec2f(h2i(ij, ${k * 5 + 1}u), h2i(ij, ${k * 5 + 2}u))) * ${c.cell.toFixed(3)};
    let d2 = distance(p, cam.xz); if (d2 > ${c.R.toFixed(1)} || max(abs(p.x), abs(p.y)) > 2040.0) { return; } let shade0 = ${c.s >= 0 ? 'd2 < 34.0' : 'false'};
    if (!shade0 && d2 > 4.0) { let f = vec2f((*e)[64].x, (*e)[64].z); if (dot(f, p - cam.xz) < -3.0 && abs((*e)[64].y) < 0.8) { return; } }
    var y = hAt(tH, p); var hw = y - hAt(tW, p); var isl = false; let iq = (p - (*e)[56].xy) / (*e)[56].z + 0.5; if (all(iq > vec2f(0.0)) && all(iq < vec2f(1.0))) { let ty = textureLoad(tIsl, vec2i(iq * 1024.0), 0).x; if (ty > y && cam.y > ty - 9.0) { y = ty; hw = 6.0; isl = true; } } var c = vec3f(p.x, y + ${(c.h / 2).toFixed(2)}, p.y); let d = distance(c, cam); if (d > ${c.R.toFixed(1)}) { return; } let vis = inFr(e, c, ${(c.h * 0.9 + 0.3).toFixed(2)}); if (!vis && !shade0) { return; }
    let uv = muv(p); var A = textureSampleLevel(tBioA, tBioA_s, uv, 0.0); var B = textureSampleLevel(tBioB, tBioA_s, uv, 0.0); if (isl) { A = vec4f(0.45, 0.0, 0.1, 0.75); B = vec4f(0.0); } let S = textureSampleLevel(tSoil, tBioA_s, uv, 0.0); let fl = textureSampleLevel(tFlow, tBioA_s, uv, 0.0); let N = nrmDec(textureLoad(tNrm, vec2i(uv * 4096.0), 0)); let sl = select(sqrt(max(0.0, 1.0 - N.y * N.y)) / N.y, 0.0, isl);
    let r1 = h2i(ij, ${k * 5 + 3}u); let r2 = h2i(ij, ${k * 5 + 4}u); let r3 = h2i(ij, ${k * 5 + 5}u); var de = 0.0; var s = 1.0; var tint = 0.0; var yo = 0.0; ${dens[k]}
    if (r3 > de) { return; } let R = ${c.R.toFixed(1)}; s *= mix(1.0, smoothstep(R, R * 0.78, d), 0.85) * mix(0.55, 1.0, smoothstep(0.0, 0.25, de - r3)); let a = vec4f(p.x, y + yo, p.y, s); var f = 1.0;
    ${c.near ? `f = -(1.0 - sat((d - ${c.near.toFixed(1)}) / 4.0)); if (f <= -1.0) { return; } if (f == 0.0) { f = 1.0; }` : k === 0 ? 'f = 1.0 - sat((d - 17.0) / 4.0); if (f <= 0.0) { return; }' : 'f = max(0.02, sat((R - d) / (R * 0.12)));'}
    let b = vec4f(r2 * 43.0, tint, f, fract(r1 * 91.7)); if (vis) { putI(ind, cap, o, ${c.l}, a, b); } ${c.s >= 0 ? `if (shade0 && inSh(e, 16u, c, 1.5, (*e)[38].x)) { putI(ind, cap, o, ${c.s}, a, vec4f(b.xy, 1.0, b.w)); }` : ''}
  }`); return Fn(() => { f({ i: instanceIndex, o: wInst, ...args }); })().compute(c.n * c.n); });

  // ---------------------------------------------------------------- nuanceurs
  const at = (n, t) => attribute(n, t), geoArgs = { p: at('position', 'vec3'), n: at('normal', 'vec3'), uv: at('uv', 'vec2'), a0: at('a0', 'vec4'), a1: at('a1', 'vec4') };
  const vtx = wf(/* wgsl */`fn floraVS(p: vec3<f32>, n: vec3<f32>, uv: vec2<f32>, a0: vec4<f32>, a1: vec4<f32>, ii: u32, inst: ptr<storage, array<vec4<f32>>, read>, e: ptr<storage, array<vec4<f32>>, read>, tTrail: texture_2d<f32>, tTrail_s: sampler, tH: texture_2d<f32>) -> mat4x4<f32> {
    let A = inst[ii * 2u]; let B = inst[ii * 2u + 1u]; let s = A.w; let pl = (*e)[34].xyz; let t = (*e)[24].w; let md = a1.z; let dp = length((pl - A.xyz) * vec3f(1.0, 0.4, 1.0)); let isF = md > 2.5 && md < 3.5;
    let k = vec2f(select(0.0, smoothstep(2.9, 1.2, dp / (a0.w * s + 0.5)), isF), smoothstep(2.6, 1.1, dp)); let L = floraLocal(p, n, uv, a0, a1, k); let sd = B.w * 6.283;
    let w = wind(e, A.xz, sd + select(a1.x, 0.0, isF)); var h = max(L.p.y, 0.0) * s; var q = yaw3(L.p, B.x) * s; if (md < 0.5 || isF || md == 5.0) { q = leanV(q, B.w); } let nn = normalize(yaw3(L.n, B.x));
    var off = w.xy * a0.y * s * select(1.0, 0.8, isF); let fp = a1.x + sd + dot(q.xz, vec2f(1.7, 1.3)); let fa = select(a1.y, 0.012 * (1.0 - uv.y), isF) * w.z * s; let fl = vec3f(sin(t * 4.3 + fp), 0.7 * sin(t * 5.7 + fp * 1.7), cos(t * 3.9 + fp)) * fa;
    var y = q.y; if (md > 0.5 && !isF && md != 5.0) { let tr = torus(A.xz, pl.xz, 64.0); let tk = textureSampleLevel(tTrail, tTrail_s, tr.xy, 0.0); let pr = tk.x * tr.z * select(1.0, 0.45, md == 4.0); off += tk.zw * tr.z * h * 0.95 * select(1.0, 0.6, md == 4.0); y = q.y * (1.0 - 0.74 * pr); }
    if (md > 6.5) { let g = hAt(tH, A.xz + q.xz); if (abs(hAt(tH, A.xz) - A.y) < 0.4) { y += g - A.y; } } y -= dot(off, off) / max(2.0 * h, 0.4); let W = vec3f(A.x + q.x + off.x, A.y + y, A.z + q.z + off.y) + fl;
    var g = 0.0; let nt = (*e)[27].w; if (isF) { g = (0.16 + 0.10 * sin(t * 0.6 + sd)) * nt + touchWave(e, A.xz, B.w * 0.8) * 0.8 + k.x * 0.5; } else if (md == 4.0) { g = 0.05 * nt + touchWave(e, A.xz, B.w * 1.2 - p.y * 0.4) * 2.0; } else if (md == 5.0) { g = (0.45 + 0.2 * sin(t * 0.9 + sd)) * nt * (1.0 - 0.7 * k.y); } else if (md == 6.0) { g = (0.10 + 0.05 * sin(t + sd)) * nt + 0.6 * touchWave(e, A.xz, B.w); }
    let ao = select(a0.w, 0.45 + 0.55 * smoothstep(0.0, 0.7, 1.0 - uv.y), isF);
    return mat4x4<f32>(vec4f(W, B.z), vec4f(nn, B.y), vec4f(uv, a0.x, a0.z), vec4f(ao, g, B.w, md)); }`);
  const mk = (sh) => { // sh : -1 couleur, 0/1 cascade
    const m = new THREE.NodeMaterial(), P = varyingProperty('vec4', 'fP'), N = varyingProperty('vec4', 'fN'), Uv = varyingProperty('vec4', 'fU'), X = varyingProperty('vec4', 'fX'); m.side = THREE.DoubleSide;
    m.vertexNode = Fn(() => { const M = vtx({ ...geoArgs, ii: instanceIndex, inst: rInst }).toVar(); P.assign(M.element(0)); N.assign(M.element(1)); Uv.assign(M.element(2)); X.assign(M.element(3)); return (sh < 0 ? G.vp : G.svp[sh])({ p: M.element(0).xyz }); })();
    m.fragmentNode = sh < 0 ? fsF({ a: P, n: N, u: Uv, x: X, fc: fragCoord }) : fsS({ u: Uv }); return m;
  };
  const fsS = wf(/* wgsl */`fn floraSh(u: vec4<f32>, tFA: texture_2d_array<f32>, tFA_s: sampler) -> vec4<f32> { if (u.w > 0.5 && textureSampleBias(tFA, tFA_s, u.xy, i32(u.z + 0.5), -0.7).w < 0.4) { discard; } return vec4f(1.0); }`);
  const fsF = wf(/* wgsl */`fn floraFS(a: vec4<f32>, n: vec4<f32>, u: vec4<f32>, x: vec4<f32>, fc: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>, tFA: texture_2d_array<f32>, tFA_s: sampler, tFB: texture_2d_array<f32>, tFar: texture_2d<f32>, tFar_s: sampler, tS0: texture_depth_2d, tS0_c: sampler_comparison, tS1: texture_depth_2d, tS1_c: sampler_comparison) -> vec4<f32> {
    let p = a.xyz; let l = i32(u.z + 0.5); let dx = dpdx(u.xy); let dy = dpdy(u.xy); let px = dpdx(p); let py = dpdy(p); let g = ign(fc.xy, (*e)[36].z); if (select(g >= a.w, g < -a.w, a.w < 0.0)) { discard; }
    let uo = u.xy + select(vec2f(0.0), vec2f(3.7, 5.3) * x.z, l < 4); let t = textureSampleGrad(tFA, tFA_s, uo, l, dx * 0.7, dy * 0.7); let leaf = u.w; var ed = 1.0; if (leaf > 0.5 && x.w < 0.5 && l != 15) { let q = cross(px, py); ed = smoothstep(0.10, 0.55, abs(dot(q, (*e)[24].xyz - p)) / max(length(q) * distance((*e)[24].xyz, p), 1e-9)); } let lod = max(0.0, log2(max(length(dx), length(dy)) * 717.0)); if (leaf > 0.5 && t.w * ed * (1.0 + lod * select(0.10, 0.06, l == 15)) < 0.42 + (g - 0.5) * 0.25) { discard; }
    let b = textureSampleGrad(tFB, tFA_s, uo, l, dx * 0.7, dy * 0.7); let cam = (*e)[24].xyz; let dist = distance(cam, p); let V = (cam - p) / dist; let md = x.w; var N = normalize(n.xyz); let fan = md > 2.5 && md < 3.5;
    if (fan) { var fnm = normalize(cross(px, py)); fnm *= sign(dot(fnm, V)); N = normalize(mix(fnm, N * sign(dot(N, V)), 0.25)); } else if (((md > 1.5 && md < 2.5) || md > 6.5) && dot(N, V) < 0.0) { N = normalize(N - 1.2 * dot(N, V) * V); }
    let T1 = px * dy.y - py * dx.y; let T2 = py * dx.x - px * dy.x; let iv = inverseSqrt(max(max(dot(T1, T1), dot(T2, T2)), 1e-12)); let bn = b.xy * 2.0 - 1.0; N = normalize(N + (T1 * bn.x + T2 * bn.y) * iv * select(0.9, 0.6, leaf > 0.1));
    var alb = t.xyz; let ti = n.w; var rough = b.z; var tr = leaf * 0.9;
    if (l == 11 && md > 0.5) { alb = mix(alb * vec3f(0.62, 0.86, 0.42), vec3f(lum(alb)) * vec3f(1.55, 1.30, 0.62), ti * 0.85); alb *= mix(vec3f(0.55, 0.62, 0.5), vec3f(1.12), x.x); }
    else if (leaf > 0.5) { alb *= mix(vec3f(0.60, 0.70, 0.46), vec3f(1.0, 0.86, 0.60), ti) * (0.60 + 0.70 * fract(x.z * 7.3)) * mix(vec3f(1.0), vec3f(1.22, 0.98, 0.80), smoothstep(0.55, 1.0, fract(x.z * 23.1))); if (l > 15) { alb *= select(vec3f(0.62, 0.70, 0.62), vec3f(1.10, 0.98, 0.94) * (0.7 + 0.6 * fract(x.z * 11.7)), l == 16); tr = select(0.55, 0.12, l == 16); } if (md == 6.0) { let c = floor(ti * 4.0); alb = lum(t.xyz) * select(select(select(vec3f(1.6, 3.4, 4.6), vec3f(5.4, 3.0, 0.8), c == 1.0), vec3f(4.2, 1.5, 4.6), c == 2.0), vec3f(5.0, 1.5, 1.1), c == 0.0) * 1.1; tr = 0.6; } }
    else if (l < 4) { let mo = smoothstep(0.1, 0.8, N.y * 0.6 + 0.35 * fb(p.xz * 1.3 + p.y * 0.8, 3) + 0.55 * smoothstep(5.0, 0.0, p.y - textureSampleLevel(tFar, tFar_s, muv(p.xz), 0.0).w + 30.0) * 0.0 + 0.1); alb = mix(alb * 0.85, vec3f(0.045, 0.075, 0.018) * (0.6 + 0.8 * t.y), mo * 0.55); rough = 0.85; }
    let cano = canoAt(tFar, tFar_s, p); alb *= mix(vec3f(1.0), vec3f(1.06, 1.0, 0.76), cano); let ao = x.x * mix(1.0, 0.62, cano); let sh = shadowAt(e, tS0, tS0_c, tS1, tS1_c, tFar, tFar_s, p, normalize(n.xyz) * 0.6, fc.xy); let nt = (*e)[27].w;
    var gc = vec3f(0.10, 0.85, 0.70); if (md == 4.0) { gc = vec3f(0.30, 0.95, 0.42); } else if (md == 5.0) { gc = vec3f(1.0, 0.50, 0.14); } else if (md == 6.0) { gc = alb * 1.6; }
    let em = gc * select(b.w, 1.0, md == 6.0) * x.y * mix(0.10, 0.13, nt); return shade(e, alb, N, V, max(rough, 0.28), 0.035, ao, tr, sh, em); }`);
  const fsR = wf(/* wgsl */`fn rockFS(a: vec4<f32>, n: vec4<f32>, x: vec4<f32>, fc: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>, tGA: texture_2d_array<f32>, tGA_s: sampler, tGB: texture_2d_array<f32>, tFar: texture_2d<f32>, tFar_s: sampler, tSoil: texture_2d<f32>, tBioB: texture_2d<f32>, tW: texture_2d<f32>, tS0: texture_depth_2d, tS0_c: sampler_comparison, tS1: texture_depth_2d, tS1_c: sampler_comparison) -> vec4<f32> {
    let p = a.xyz; let dx = dpdx(p); let dy = dpdy(p); let g = ign(fc.xy, (*e)[36].z); if (select(g >= a.w, g < -a.w, a.w < 0.0)) { discard; } var N = normalize(n.xyz); let cam = (*e)[24].xyz; let dist = distance(cam, p); let V = (cam - p) / dist; let so = textureSampleLevel(tSoil, tFar_s, muv(p.xz), 0.0); let bi = textureSampleLevel(tBioB, tFar_s, muv(p.xz), 0.0);
    let dk = bi.z + bi.y > 0.5; let near = smoothstep(45.0, 170.0, dist); var M = matAt(tGA, tGB, tGA_s, select(7, 8, dk), 3.4, p, N, dx, dy, near); let mo = smoothstep(0.55, 0.85, so.x * 0.8 + N.y * 0.35 + (fb(p.xz * 1.1, 3) - 0.5) * 0.7) * (1.0 - bi.y);
    if (mo > 0.02) { let m = matAt(tGA, tGB, tGA_s, 9, 2.6, p, N, dx, dy, near); M = Mat(mix(M.a, m.a, mo), M.h, mix(M.n, m.n, mo), mix(M.r, m.r, mo), mix(M.o, m.o, mo)); }
    var alb = M.a * (0.75 + 0.5 * n.w) * mix(vec3f(1.0), vec3f(1.9, 1.75, 1.5), bi.y); let wt = smoothstep(0.35, 0.0, p.y - hAt(tW, p.xz)); alb *= mix(1.0, 0.45, wt); let rough = mix(M.r, 0.2, wt * 0.8); N = normalize(N + M.n * 1.1); let sh = shadowAt(e, tS0, tS0_c, tS1, tS1_c, tFar, tFar_s, p, normalize(n.xyz), fc.xy); return shade(e, alb, N, V, rough, 0.04, x.x * M.o * mix(1.0, 0.62, canoAt(tFar, tFar_s, p)), 0.0, sh, vec3f(0.0)); }`);
  const mkR = () => { const m = new THREE.NodeMaterial(), P = varyingProperty('vec4', 'fP'), N = varyingProperty('vec4', 'fN'), X = varyingProperty('vec4', 'fX'); m.vertexNode = Fn(() => { const M = vtx({ ...geoArgs, ii: instanceIndex, inst: rInst }).toVar(); P.assign(M.element(0)); N.assign(M.element(1)); X.assign(M.element(3)); return G.vp({ p: M.element(0).xyz }); })(); m.fragmentNode = fsR({ a: P, n: N, x: X, fc: fragCoord }); return m; };
  const mkRS = (sh) => { const m = new THREE.NodeMaterial(); m.vertexNode = Fn(() => { const M = vtx({ ...geoArgs, ii: instanceIndex, inst: rInst }).toVar(); return G.svp[sh]({ p: M.element(0).xyz }); })(); m.fragmentNode = vec4(1); return m; };

  // ---------------------------------------------------------------- imposteurs
  const atlas = [0, 1].map(() => { const t = new THREE.RenderTarget(FR * CELL * AW, FR * CELL * AH, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); t.texture.anisotropy = 4; return t; }); T('tIA', atlas[0].texture); T('tIB', atlas[1].texture);
  const idata = new THREE.StorageBufferAttribute(new Float32Array(imp.flatMap((i) => [i.r, i.H / 2 + 0.3, i.H / 2 - 0.3, 0])), 4), rI = storage(idata, 'vec4', imp.length).toReadOnly();
  const capV = wf(/* wgsl */`fn capVS(p: vec3<f32>, n: vec3<f32>, uv: vec2<f32>, a0: vec4<f32>, a1: vec4<f32>, ii: u32, k: u32, im: ptr<storage, array<vec4<f32>>, read>) -> mat4x4<f32> { let L = floraLocal(p, n, uv, a0, a1, vec2f(0.0)); let c = im[k]; let f = vec2f(f32(ii % ${FR}u), f32(ii / ${FR}u)); let d = octD(f / ${FR - 1}.0); let B = frameB(d); let q = L.p - vec3f(0.0, c.z, 0.0); let ey = c.y * length(d.xz) + c.x * abs(d.y);
    let u = vec2f(dot(q, B[0]) / c.x, dot(q, B[1]) / ey); let g = vec2f(f32(k % ${AW}u), f32(k / ${AW}u)) * ${FR}.0 + f + 0.5 + u * vec2f(0.5, -0.5) * 0.98; let r = c.x + c.y; return mat4x4<f32>(vec4f(g.x / ${FR * AW}.0 * 2.0 - 1.0, 1.0 - g.y / ${FR * AH}.0 * 2.0, 0.5 + 0.5 * dot(q, d) / r, 1.0), vec4f(L.n, select(a0.w, 0.45 + 0.55 * smoothstep(0.0, 0.7, 1.0 - uv.y), a1.z > 2.5)), vec4f(uv, a0.x, a0.z), vec4f(u, a1.z, 0.0)); }`);
  const capF = (o) => wf(/* wgsl */`fn capFS${o}(n: vec4<f32>, u: vec4<f32>, x: vec4<f32>, tFA: texture_2d_array<f32>, tFA_s: sampler, tFB: texture_2d_array<f32>) -> vec4<f32> { let t = textureSampleBias(tFA, tFA_s, u.xy, i32(u.z + 0.5), -0.5); let b = textureSample(tFB, tFA_s, u.xy, i32(u.z + 0.5)); if (any(abs(x.xy) > vec2f(0.985)) || (u.w > 0.5 && t.w < select(0.4, 0.66, u.z > 14.5 && u.z < 15.5))) { discard; } var c = t.xyz; if (u.w < 0.5) { c *= 0.8; } if (x.z > 2.5 && x.z < 3.5) { c *= vec3f(0.75, 0.62, 0.34); } ${o ? 'return vec4f(normalize(n.xyz) * 0.5 + 0.5, n.w * 0.5 + select(0.0, 0.5, u.w > 0.5));' : 'return vec4f(sqrt(c), 1.0);'} }`);
  const old = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()).clone(), dummy = new THREE.PerspectiveCamera();
  for (let o = 0; o < 2; o++) { const sc = new THREE.Scene(), F1 = capF(o); imp.forEach((it, k) => { const g = it.m.geometry(true); g.instanceCount = FR * FR; const m = new THREE.NodeMaterial(), N = varyingProperty('vec4', 'cN'), Uv = varyingProperty('vec4', 'cU'), X = varyingProperty('vec4', 'cX'); m.side = THREE.DoubleSide; m.vertexNode = Fn(() => { const M = capV({ ...geoArgs, ii: instanceIndex, k: uint(k), im: rI }).toVar(); N.assign(M.element(1)); Uv.assign(M.element(2)); X.assign(M.element(3)); return M.element(0); })(); m.fragmentNode = F1({ n: N, u: Uv, x: X }); const q = new THREE.Mesh(g, m); q.frustumCulled = false; sc.add(q); }); renderer.setRenderTarget(atlas[o]); renderer.render(sc, dummy); } renderer.setRenderTarget(old); void cc;

  const impV = wf(/* wgsl */`fn impVS(c0: vec2<f32>, ii: u32, inst: ptr<storage, array<vec4<f32>>, read>, im: ptr<storage, array<vec4<f32>>, read>, e: ptr<storage, array<vec4<f32>>, read>) -> mat4x4<f32> { let A = inst[ii * 2u]; let B = inst[ii * 2u + 1u]; let k = u32(B.y); let c = im[k]; let s = A.w; let o = A.xyz + vec3f(0.0, c.z * s, 0.0); let cam = (*e)[24].xyz; let d = normalize(cam - o); let F = frameB(d); let ey = c.y * length(d.xz) + c.x * abs(d.y);
    let v = (F[0] * c0.x * c.x * 1.12 + F[1] * c0.y * ey * 1.10) * s; let P = A.xyz + leanV(vec3f(v.x, v.y + c.z * s, v.z), B.w); return mat4x4<f32>(vec4f(P, B.z), vec4f(yaw3(v, -B.x) / s, B.x), vec4f(yaw3(cam - o, -B.x) / s, B.y), vec4f(s, B.w, A.y, 0.0)); }`);
  const impF = wf(/* wgsl */`fn impFS(a: vec4<f32>, l: vec4<f32>, c: vec4<f32>, x: vec4<f32>, fc: vec4<f32>, im: ptr<storage, array<vec4<f32>>, read>, tIA: texture_2d<f32>, tIA_s: sampler, tIB: texture_2d<f32>, e: ptr<storage, array<vec4<f32>>, read>, tFar: texture_2d<f32>, tFar_s: sampler, tS0: texture_depth_2d, tS0_c: sampler_comparison, tS1: texture_depth_2d, tS1_c: sampler_comparison) -> vec4<f32> {
    let g = ign(fc.xy, (*e)[36].z); if (select(g >= a.w, g < -a.w, a.w < 0.0)) { discard; } let k = u32(c.w + 0.0001); let ti = fract(c.w); let K = im[k]; let d = normalize(vec3f(c.x, max(c.y, 0.02 * length(c.xz)), c.z)); let gu = octE(d) * ${FR - 1}.0; let r1 = ign(fc.yx + 13.0, (*e)[36].z); let r2 = ign(fc.xy + 71.0, (*e)[36].z + 9.0); let f = min(floor(gu + vec2f(r1, r2)), vec2f(${FR - 1}.0)); let fd = octD(f / ${FR - 1}.0); let F = frameB(fd);
    let ray = l.xyz - c.xyz; let h = c.xyz - ray * (dot(c.xyz, fd) / dot(ray, fd)); let ey = K.y * length(fd.xz) + K.x * abs(fd.y); let u = vec2f(dot(h, F[0]) / K.x, dot(h, F[1]) / ey); if (any(abs(u) > vec2f(0.97))) { discard; }
    let at = (vec2f(f32(k % ${AW}u), f32(k / ${AW}u)) * ${FR}.0 + f + 0.5 + u * vec2f(0.5, -0.5) * 0.98) / vec2f(${FR * AW}.0, ${FR * AH}.0); let cam = (*e)[24].xyz; let dist = distance(cam, a.xyz); let lod = clamp(log2(${CELL}.0 / max(2.0 * K.x * x.x * (*e)[32].y * 0.741 / dist, 1.0)) - 0.35, 0.0, 4.5);
    let t = textureSampleLevel(tIA, tIA_s, at, lod); if (t.w * (1.0 + lod * 0.13) < 0.40 + (r1 - 0.5) * 0.35) { discard; } let b = textureSampleLevel(tIB, tIA_s, at, lod); var alb = t.xyz / t.w; alb *= alb; let ab = b.w / t.w; let leaf = step(0.5, ab); let ao = sat((ab - 0.5 * leaf) * 2.0); let N = normalize(yaw3(b.xyz / t.w * 2.0 - 1.0, l.w)); let V = (cam - a.xyz) / dist;
    alb *= mix(vec3f(1.0), mix(vec3f(0.56, 0.74, 0.62), vec3f(0.98, 0.88, 0.70), ti) * (0.60 + 0.70 * fract(x.y * 7.3)) * mix(vec3f(1.0), vec3f(1.22, 0.98, 0.80), smoothstep(0.55, 1.0, fract(x.y * 23.1))), leaf); let p = a.xyz + V * K.x * x.x * 0.35; let sh = shadowAt(e, tS0, tS0_c, tS1, tS1_c, tFar, tFar_s, p, N * 0.6, fc.xy); return shade(e, alb, N, V, 0.6, 0.03, ao * mix(1.0, 0.62, canoAt(tFar, tFar_s, a.xyz)), leaf * 0.9, sh, vec3f(0.0)); }`);
  const mkI = () => { const m = new THREE.NodeMaterial(), P = varyingProperty('vec4', 'iP'), L = varyingProperty('vec4', 'iL'), C = varyingProperty('vec4', 'iC'), X = varyingProperty('vec4', 'iX'); m.side = THREE.DoubleSide; m.vertexNode = Fn(() => { const M = impV({ c0: at('position', 'vec3').xy, ii: instanceIndex, inst: rInst, im: rI }).toVar(); P.assign(M.element(0)); L.assign(M.element(1)); C.assign(M.element(2)); X.assign(M.element(3)); return G.vp({ p: M.element(0).xyz }); })(); m.fragmentNode = impF({ a: P, l: L, c: C, x: X, fc: fragCoord, im: rI }); return m; };

  // ---------------------------------------------------------------- maillages
  const mats = { fl: mk(-1), rk: mkR() }, shm = { fl: [mk(0), mk(1)], rk: [mkRS(0), mkRS(1)] }, meshes = [], shadow = [[], []], geo = new Map();
  for (const l of lists) {
    let g; if (!l.m) { g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); }
    else { let s = geo.get(l.m); if (!s) geo.set(l.m, (s = l.m.geometry())); g = new THREE.BufferGeometry(); for (const k in s.attributes) g.setAttribute(k, s.attributes[k]); g.setIndex(s.index); }
    g.setIndirect(ind, l.id * 20); const o = new THREE.Mesh(g, l.mat === 'imp' ? mkI() : l.sh < 0 ? mats[l.mat] : shm[l.mat][l.sh]); o.frustumCulled = false; (l.sh < 0 ? meshes : shadow[l.sh]).push(o);
  }
  meshes.push(meshes.shift()); // imposteurs en dernier
  for (const l of lists) { l.m?.free(); l.m = null; } for (const i of imp) i.m = null; stat.length = 0;
  const all = [cReset, cStat, ...cCov, cClamp];
  return {
    meshes, shadow, count: NS, lists, ind, treesMax: HT, bulbs,
    cull(s1 = true) { uS1.value = s1 ? 1 : 0; renderer.compute(all); },
    // Bulbes : libèrent leurs spores quand on les frôle
    touch(pl, time, inter) { if (pl.fly) return; const p = pl.pos; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) for (const b of bulbs.get(cellK(p.x + u * 8, p.z + v * 8)) ?? []) if (time - b.t > 7 && Math.hypot(b.x - p.x, b.z - p.z) < 1.7 && Math.abs(b.y - p.y) < 2) { b.t = time; inter.burst(b.x, b.y + b.s, b.z, 70); } },
  };
}
