// Faune : troupeaux cuirassés, planeurs en vol groupé, bancs de poissons, lucioles.
// Comportement sur CPU (errer, se grouper, fuir le joueur), animation dans le nuanceur de sommets.
import * as THREE from 'three';
import { Fn, attribute, instanceIndex, storage, varyingProperty, vec4 } from 'three/tsl';
import { G, fragCoord, wf, out2 } from './gpu.js';
import { E, I } from './common.js';
import { Mesher, lin } from './shapes.js';
import { rng, clamp, lerp, smooth } from './gen/noise.js';

const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], TAU = Math.PI * 2;
const X = (r = 0.6, p = 0, ao = 1, tr = 0) => [r, p, ao, tr];
// uv = (partie, position le long de la partie) : 0 corps, 1-4 pattes, 5 cou, 6 queue, 7 aile, 8 poisson
const mark = (m, from, part, f) => { for (let i = from; i < m.count; i++) { m.u[i * 2] = part; m.u[i * 2 + 1] = f(m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]); } };

function shell(m, z0, z1, r, ang, cy, col, edge, n = 14, h = 5) { // plaque arquée débordant sur la suivante
  const st = m.count; for (let j = 0; j <= h; j++) for (let i = 0; i <= n; i++) { const u = (i / n) * 2 - 1, v = j / h, a = u * ang, rr = r * (0.94 + 0.13 * v) * (1 + 0.035 * Math.cos(u * 11)) * (1 + 0.06 * Math.exp(-u * u * 30)), z = lerp(z0, z1, v) + 0.16 * u * u; m.v([Math.sin(a) * rr * 1.05, cy + Math.cos(a) * rr * 0.92, z], [0, 1, 0], [0, 0], [...mix3(col, edge, smooth(0.55, 1, v) * 0.7 + 0.2 * Math.abs(Math.sin(u * 9))), v > 0.85 ? 0.8 : 0], X(0.42, 1, 0.6 + 0.4 * v)); }
  const R = n + 1; for (let j = 0; j < h; j++) for (let i = 0; i < n; i++) { const a = st + j * R + i; m.i.push(a, a + R, a + 1, a + 1, a + R, a + R + 1); } m.smoothNormals(st);
}
function grazer() {
  const m = new Mesher(), SK = lin('#6d5540'), BE = lin('#a58a66'), PL = lin('#3d5148'), ED = lin('#a08a4e'), HO = lin('#2c2722');
  m.tube([[0, 1.32, 1.45, 0.30], [0, 1.42, 1.1, 0.58], [0, 1.48, 0.5, 0.76], [0, 1.50, -0.2, 0.78], [0, 1.50, -0.8, 0.64], [0, 1.52, -1.2, 0.40]], 22, (t, g) => [...mix3(SK, BE, smooth(0.1, 0.9, -Math.sin(g))), 0], { cap: true, ext: () => X(0.75) }); mark(m, 0, 0, () => 0);
  let s = m.count; for (let k = 0; k < 7; k++) shell(m, -1.12 + k * 0.36, -0.62 + k * 0.36, 0.90 * Math.sin(0.75 + k * 0.32) + 0.06, 1.45, 1.50 - 0.02 * k, PL, ED); mark(m, s, 0, () => 0);
  for (let l = 0; l < 4; l++) { s = m.count; const sx = l & 1 ? 1 : -1, z = l < 2 ? -0.78 : 0.86; m.tube([[sx * 0.46, 1.42, z, 0.24], [sx * 0.52, 1.1, z + 0.04, 0.22], [sx * 0.54, 0.72, z + (l < 2 ? 0.06 : -0.08), 0.15], [sx * 0.54, 0.34, z, 0.115], [sx * 0.54, 0.12, z - 0.02, 0.14], [sx * 0.54, 0.0, z - 0.03, 0.18]], 12, (t) => [...mix3(SK, HO, smooth(0.6, 1, t)), 0], { cap: true, ext: (t) => X(0.7, 0, 1 - 0.3 * (1 - t)) }); for (let k = 0; k < 2; k++) m.tube([[sx * 0.55, 0.98 - k * 0.3, z - 0.05, 0.21 - k * 0.05], [sx * 0.57, 0.80 - k * 0.3, z - 0.07, 0.225 - k * 0.05]], 10, () => [...PL, 0], { ext: () => X(0.45, 1) }); mark(m, s, 1 + l, (x, y) => y); }
  s = m.count; const nk = [[0, 1.52, -1.0, 0.42], [0, 1.66, -1.4, 0.30], [0, 1.86, -1.75, 0.225], [0, 2.02, -2.05, 0.20], [0, 2.08, -2.25, 0.215], [0, 2.04, -2.5, 0.19], [0, 1.96, -2.72, 0.14], [0, 1.90, -2.84, 0.10]];
  m.tube(nk, 16, (t, g) => [...mix3(mix3(SK, BE, smooth(0.2, 0.9, -Math.sin(g))), HO, smooth(0.86, 1, t)), 0], { cap: true, bump: (g, t) => 1 + 0.22 * smooth(0.6, 0.8, t) * Math.abs(Math.cos(g)), ext: () => X(0.7) });
  for (const sx of [-1, 1]) { m.tube([[sx * 0.17, 2.13, -2.36, 0.045], [sx * 0.21, 2.14, -2.38, 0.05], [sx * 0.232, 2.14, -2.39, 0.02]], 9, () => [0.008, 0.008, 0.006, 0], { cap: true, ext: () => X(0.12, 1) }); m.tube([[sx * 0.12, 2.22, -2.18, 0.05], [sx * 0.32, 2.36, -1.98, 0.075], [sx * 0.46, 2.40, -1.72, 0.03]], 8, (t) => [...mix3(PL, ED, t), t > 0.6 ? 1 : 0], { cap: true, bump: (g) => 0.45 + 0.7 * Math.abs(Math.cos(g)), ext: () => X(0.5, 1, 1, 0.3) }); }
  for (let k = 0; k < 4; k++) m.tube([[0, 1.74 + k * 0.10, -1.30 - k * 0.2, 0.25 - k * 0.012], [0, 1.80 + k * 0.10, -1.24 - k * 0.2, 0.27 - k * 0.012]], 14, () => [...PL, 0.15], { ext: () => X(0.45, 1) });
  mark(m, s, 5, (x, y, z) => clamp((-z - 1.0) / 1.2)); s = m.count; m.tube([[0, 1.34, 1.35, 0.24], [0, 1.22, 1.75, 0.15], [0, 1.02, 2.15, 0.10], [0, 0.88, 2.5, 0.10], [0, 0.82, 2.72, 0.05]], 12, (t) => [...mix3(SK, PL, t), t > 0.75 ? 1 : 0], { cap: true, ext: () => X(0.6) }); mark(m, s, 6, (x, y, z) => clamp((z - 1.35) / 1.4)); return m;
}
function glider() {
  const m = new Mesher(), T = lin('#33475a'), T2 = lin('#7d6a3c'), B = lin('#93a6a4'), n = 28, h = 12;
  for (const side of [1, -1]) { const st = m.count; for (let j = 0; j <= h; j++) for (let i = 0; i <= n; i++) { const u = (i / n) * 2 - 1, v = j / h, a = Math.abs(u), le = -0.95 + 1.25 * Math.pow(a, 1.35), te = 0.85 - 0.35 * Math.pow(a, 0.7) + 0.05 * Math.cos(u * 26), z = lerp(le, Math.max(te, le + 0.02), v), th = 0.26 * Math.pow(1 - a, 2.2) * Math.sin(Math.PI * Math.pow(v, 0.7)) + 0.004, sp = Math.max(0, Math.sin(u * 17) * Math.sin(v * 9)); m.v([u * 2.7, side * th, z], [0, side, 0], [7, a], side > 0 ? [...mix3(T, T2, smooth(0.55, 0.95, v) * 0.7 + 0.3 * sp), sp > 0.75 ? 0.7 : 0] : [...mix3(B, T, a * 0.5), sp > 0.6 ? 1 : 0], X(0.38, 0.6, side > 0 ? 1 : 0.8, 0.22 * a)); }
    const R = n + 1; for (let j = 0; j < h; j++) for (let i = 0; i < n; i++) { const a = st + j * R + i; if (side > 0) m.i.push(a, a + R, a + 1, a + 1, a + R, a + R + 1); else m.i.push(a, a + 1, a + R, a + 1, a + R + 1, a + R); } m.smoothNormals(st); }
  let s = m.count; for (const x of [-1, 1]) m.tube([[x * 0.18, 0, -0.85, 0.07], [x * 0.26, -0.03, -1.15, 0.055], [x * 0.20, -0.08, -1.40, 0.02]], 8, () => [...T, 0], { cap: true, ext: () => X(0.45) }); mark(m, s, 0, () => 0);
  s = m.count; m.tube([[0, 0.02, 0.7, 0.09], [0, 0.02, 1.4, 0.045], [0, 0, 2.4, 0.022], [0, 0, 3.3, 0.012]], 8, (t) => [...mix3(T, T2, t), t > 0.8 ? 1 : 0], { ext: () => X(0.5) }); for (const x of [-1, 1]) { const q = m.count; for (const [a, b] of [[0, 2.6], [0.34, 3.2], [0, 3.35]]) m.v([x * a, 0.01, b], [0, 1, 0], [0, 0], [...T2, 0.5], X(0.5, 0, 1, 0.6)); m.i.push(q, q + 1, q + 2); } mark(m, s, 6, (x, y, z) => clamp((z - 0.7) / 2.6)); return m;
}
function fish() {
  const m = new Mesher(), A = lin('#2f5a56'), B = lin('#c8b46a'), S = lin('#d8d6c0'); m.tube([[0, 0, -0.27, 0.012], [0, 0.004, -0.22, 0.036], [0, 0.008, -0.12, 0.062], [0, 0.006, 0.0, 0.064], [0, 0.002, 0.12, 0.040], [0, 0, 0.22, 0.016]], 12, (t, g) => [...mix3(Math.sin(g) > 0.1 ? A : S, B, Math.abs(Math.sin(t * 22)) > 0.8 ? 0.7 : 0), Math.abs(Math.sin(g)) < 0.25 && t > 0.2 ? 0.7 : 0], { cap: true, bump: (g) => 0.55 + 0.6 * Math.abs(Math.sin(g)), ext: () => X(0.25, 1) });
  const fin = (a) => { const q = m.count; for (const [y, z] of a) m.v([0, y, z], [1, 0.2, 0], [0, 0], [...B, 0.4], X(0.4, 0, 1, 0.7)); for (let i = 1; i < a.length - 1; i++) m.i.push(q, q + i, q + i + 1); }; fin([[0, 0.20], [0.10, 0.36], [0.02, 0.31], [-0.10, 0.36]]); fin([[0.05, -0.08], [0.13, 0.02], [0.11, 0.10], [0.03, 0.10]]); fin([[-0.05, -0.02], [-0.11, 0.08], [-0.03, 0.10]]); mark(m, 0, 8, (x, y, z) => z); return m;
}

export function makeFauna(renderer, world, hAt, wAt) {
  const R = rng((world.seed ?? 7) * 13 + 5), H = [], FL = [], SC = [], N = 1024;
  const cell = (A, c, x, z) => A[(clamp(((z + 2048) / 4) | 0, 0, N - 1) * N + clamp(((x + 2048) / 4) | 0, 0, N - 1)) * 4 + c] / 255, slope = (x, z) => Math.hypot(hAt(x + 2, z) - hAt(x - 2, z), hAt(x, z + 2) - hAt(x, z - 2)) / 4;
  const dry = (x, z) => hAt(x, z) - wAt(x, z) > 0.25 && Math.abs(x) < 2000 && Math.abs(z) < 2000, okG = (x, z) => dry(x, z) && slope(x, z) < 0.62;
  // --- troupeaux : prairies et rives
  const herd = (x, z, n) => { const h = { x, z, tx: x, tz: z, t: 0, fear: 0, m: [] }; for (let i = 0; i < n; i++) { const a = R() * TAU, r = 3 + R() * 11, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; h.m.push({ x: px, z: pz, y: hAt(px, pz), a: R() * TAU, v: 0, ph: R() * TAU, gz: 0, gt: R() * 6, s: i < 2 ? 1.12 : i > n - 3 ? 0.55 + R() * 0.15 : 0.85 + R() * 0.2, ox: Math.cos(a) * r, oz: Math.sin(a) * r, p: 0, tint: R() }); } H.push(h); };
  const P = world.pois; for (const [k, dx, dz] of [['prairie', 24, -30], ['ripisylve', 40, 26], ['foret', -46, 30], ['iles', 40, 40], ['cote', 60, 60]]) if (P[k]) for (let t = 0; t < 60; t++) { const a = R() * TAU, r = Math.hypot(dx, dz) + t * 2, x = P[k][0] + (t ? Math.cos(a) * r : dx), z = P[k][1] + (t ? Math.sin(a) * r : dz); if (okG(x, z)) { herd(x, z, 7); break; } }
  for (let t = 0; t < 6000 && H.length < 20; t++) { const x = (R() - 0.5) * 3600, z = (R() - 0.5) * 3600; if (cell(world.bioA, 3, x, z) + cell(world.bioA, 2, x, z) * 0.7 > 0.55 && okG(x, z) && slope(x, z) < 0.3 && H.every((h) => Math.hypot(h.x - x, h.z - z) > 260)) herd(x, z, 5 + ((R() * 4) | 0)); }
  // --- planeurs
  for (let f = 0; f < 7; f++) { const a = R() * TAU, d = f < 3 ? 160 + 90 * f : 500 + R() * 900, L = { x: Math.cos(a) * d, y: 120, z: Math.sin(a) * d, a: R() * TAU, r: 0, t: R() * 99, m: [], near: f < 3 }; for (let i = 0; i < 7; i++) { const w = Math.ceil(i / 2), sd = i & 1 ? 1 : -1; L.m.push({ x: L.x, y: L.y, z: L.z, a: 0, r: 0, p: 0, ox: sd * w * 5.2 + R() * 2, oy: (R() - 0.5) * 5, oz: w * 5 + R() * 3, ph: R() * TAU, s: 0.75 + R() * 0.5, fl: R() * 9, tint: R(), vx: 0, vy: 0, vz: 0 }); } FL.push(L); }
  // --- bancs de poissons
  const school = (x, z) => { const lv = wAt(x, z), dp = lv - hAt(x, z), s = { x, z, hx: x, hz: z, lv, a: R() * TAU, m: [], sx: 0, sz: 0, t: R() * 50 }; for (let i = 0; i < 26; i++) s.m.push({ r: 0.4 + R() * 2.4, a: R() * TAU, w: (0.45 + R() * 0.35) * (R() < 0.9 ? 1 : -1), h: 0.3 + R() * 0.55, s: 0.7 + R() * 0.9, ph: R() * TAU, tint: R(), x, z, y: lv - dp / 2, ya: 0 }); SC.push(s); };
  for (let t = 0; t < 30000 && SC.length < 26; t++) { const x = (R() - 0.5) * 3900, z = (R() - 0.5) * 3900, w = wAt(x, z), dp = w - hAt(x, z); if (dp < 1.5 || dp > 9 || (w < 0.05 && SC.length % 2)) continue; if (SC.every((s) => Math.hypot(s.x - x, s.z - z) > 90)) school(x, z); }

  // --- rendu : une géométrie instanciée par famille
  const vs = wf(/* wgsl */`fn faunaVS(p0: vec3<f32>, n0: vec3<f32>, pt: vec2<f32>, ii: u32, d: ptr<storage, array<vec4<f32>>, read>) -> mat4x4<f32> {
    let A = d[ii * 3u]; let B = d[ii * 3u + 1u]; let C = d[ii * 3u + 2u]; var p = p0; var n = n0; let ph = B.w; let k = i32(pt.x + 0.5); let am = C.x; let t = (ph);
    if (k >= 1 && k <= 4) { // pattes : trot diagonal, genou plié pendant le lancer
      let o = select(PI, 0.0, k == 1 || k == 4); let s = sin(ph + o); let c = cos(ph + o); let an = s * 0.55 * am; let hy = 1.36; let hz = select(0.86, -0.78, k < 3); var q = p - vec3f(0.0, hy, hz); let lift = max(c, 0.0) * am; let kn = smoothstep(-0.45, -1.0, q.y); q.z += kn * lift * 0.34; q.y += kn * lift * 0.26; let cs = cos(an); let sn = sin(an); q = vec3f(q.x, q.y * cs - q.z * sn, q.y * sn + q.z * cs); p = q + vec3f(0.0, hy, hz); }
    else if (k == 5) { let w = smoothstep(0.0, 1.0, pt.y); let an = -C.y * 1.18 * w + sin(ph * 2.0) * 0.05 * am; let q = p - vec3f(0.0, 1.55, -1.05); let cs = cos(an); let sn = sin(an); p = vec3f(q.x + sin(ph * 0.31 + A.x) * 0.25 * w * (1.0 - C.y), q.y * cs - q.z * sn, q.y * sn + q.z * cs) + vec3f(0.0, 1.55, -1.05); n = vec3f(n.x, n.y * cs - n.z * sn, n.y * sn + n.z * cs); p.y -= C.y * w * 0.42; }
    else if (k == 6) { p.x += sin(ph * 0.7 - pt.y * 2.0) * pt.y * pt.y * 0.35; p.y += sin(ph - 1.6 - pt.y * 2.4) * pt.y * 0.16; }
    else if (k == 7) { let a = pt.y; let s = sin(ph - a * 1.5); p.y += s * a * a * 1.05 * am + 0.18 * a * a; p.x *= 1.0 - 0.13 * abs(s) * a * am; n = normalize(n + vec3f(-sign(p.x) * cos(ph - a * 1.5 + 1.5) * 0.0 - sign(p.x) * s * a * 0.8 * am, 0.0, 0.0)); }
    else if (k == 8) { let w = 0.25 + smoothstep(-0.2, 0.35, pt.y); let s = sin(ph - pt.y * 9.0) * 0.045 * w * am; p.x += s; n = normalize(n + vec3f(0.0, 0.0, -cos(ph - pt.y * 9.0) * 0.4 * w * am)); }
    if (k < 6) { p.y += abs(sin(ph)) * 0.05 * am; }
    let cr = cos(B.z); let sr = sin(B.z); p = vec3f(p.x * cr - p.y * sr, p.x * sr + p.y * cr, p.z); n = vec3f(n.x * cr - n.y * sr, n.x * sr + n.y * cr, n.z); let cp = cos(B.y); let sp = sin(B.y); p = vec3f(p.x, p.y * cp - p.z * sp, p.y * sp + p.z * cp); n = vec3f(n.x, n.y * cp - n.z * sp, n.y * sp + n.z * cp);
    return mat4x4<f32>(vec4f(A.xyz + yaw3(p, B.x) * A.w, C.z), vec4f(yaw3(n, B.x), 0.0), vec4f(p0, 0.0), vec4f(0.0)); }`);
  const at = attribute, family = (m, cap, shadow) => {
    const a = new THREE.StorageBufferAttribute(new Float32Array(cap * 12), 4), d = storage(a, 'vec4', cap * 3).toReadOnly(), g = m.geometry(true); g.instanceCount = 0; const mat = new THREE.NodeMaterial(), P = varyingProperty('vec4', 'aP'), Q = varyingProperty('vec4', 'aQ'), Nn = varyingProperty('vec4', 'aN'), A = varyingProperty('vec4', 'aA'), Xx = varyingProperty('vec4', 'aX'), arg = { p0: at('position', 'vec3'), n0: at('normal', 'vec3'), pt: at('uv', 'vec2'), ii: instanceIndex, d };
    mat.vertexNode = Fn(() => { const M = vs(arg).toVar(); P.assign(M.element(0)); Nn.assign(M.element(1)); Q.assign(M.element(2)); const c = at('a0', 'vec4'); A.assign(vec4(c.xyz.mul(M.element(0).w.mul(0.5).add(0.75)), c.w)); Xx.assign(at('a1', 'vec4')); return G.vp({ p: M.element(0).xyz }); })();
    mat.fragmentNode = out2(G.solid({ p: P.xyz, q: Q.xyz, n: Nn.xyz, a: A, x: Xx, fc: fragCoord })); mat.side = THREE.DoubleSide; const o = new THREE.Mesh(g, mat); o.frustumCulled = false; let s = null; if (shadow) { const sm = new THREE.NodeMaterial(); sm.vertexNode = Fn(() => G.svp[0]({ p: vs(arg).element(0).xyz }))(); sm.fragmentNode = vec4(1); sm.side = THREE.DoubleSide; s = new THREE.Mesh(g, sm); s.frustumCulled = false; }
    return { mesh: o, shadow: s, a, g, n: 0, begin() { this.n = 0; }, put(x, y, z, s2, ya, p, r, ph, am, gz, ti) { if (this.n < cap) a.array.set([x, y, z, s2, ya, p, r, ph, am, gz, ti, 0], this.n++ * 12); }, end() { g.instanceCount = this.n; o.visible = this.n > 0; if (s) s.visible = o.visible; a.needsUpdate = true; } };
  };
  const fG = family(grazer(), 160, true), fL = family(glider(), 60, true), fF = family(fish(), 700, false);

  // --- lucioles : éclairs brefs et chauds, au ras de l'herbe et des berges ; grille torique, entièrement sur GPU
  const NG = 2304, quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]); quad.instanceCount = NG;
  const gm = new THREE.NodeMaterial(), vA = varyingProperty('vec4', 'gA'), vC = varyingProperty('vec4', 'gC'); gm.transparent = true; gm.blending = THREE.AdditiveBlending; gm.depthWrite = gm.depthTest = false;
  const sw = wf(/* wgsl */`fn swarmVS(c: vec2<f32>, ii: u32, e: ptr<storage, array<vec4<f32>>, read>, tH: texture_2d<f32>, tW: texture_2d<f32>, tBioA: texture_2d<f32>, tBioA_s: sampler) -> mat4x4<f32> {
    let cam = (*e)[24].xyz; let t = (*e)[24].w; let CS = 2.1; let ij = vec2i(i32(ii) % 48, i32(ii) / 48) - 24 + vec2i(floor(cam.xz / CS)); let g = vec2f(floor(vec2f(ij) / 5.0)); let r = vec3f(h2i(ij, 301u), h2i(ij, 302u), h2i(ij, 303u)); let gr = h2i(vec2i(g), 304u); let c0 = (vec2f(ij) + r.xy) * CS;
    let w = vec2f(sin(t * 0.31 + r.z * 40.0) + 0.6 * sin(t * 0.83 + r.x * 30.0), cos(t * 0.27 + r.y * 50.0) + 0.6 * cos(t * 0.71 + r.z * 20.0)) * 1.3; var p = mix(c0, (g * 5.0 + 2.5) * CS, 0.35 * gr) + w; let pl = (*e)[34].xz; let d = p - pl; let l = max(length(d), 0.01); p += d / l * 2.4 * exp(-l * 0.55);
    let gy = max(hAt(tH, p), hAt(tW, p)); let b = textureSampleLevel(tBioA, tBioA_s, muv(p), 0.0); let y = gy + 0.30 + 1.3 * r.z * r.z + 0.25 * sin(t * 0.9 + r.x * 60.0); let P = vec3f(p.x, y, p.y); let f = normalize(P - cam); let rt = normalize(cross(f, vec3f(0.0, 1.0, 0.0))); let up = cross(rt, f); let z = distance(P, cam);
    let nt = (*e)[27].w; let on = step(0.80 - 0.22 * sat(b.y + b.z + b.w * 0.5), gr) * step(r.x, 0.30) * smoothstep(48.0, 36.0, z) * smoothstep(0.6, 1.6, z) * smoothstep(0.05, 0.35, nt); let ph = fract(t * (0.16 + 0.05 * r.z) + r.y); let pu = smoothstep(0.0, 0.02, ph) * smoothstep(0.13, 0.04, ph); let s = max(0.022, z * 0.0016) * on;
    return mat4x4<f32>(vec4f(P + (rt * c.x + up * c.y) * s, 1.0), vec4f(c, pu * on, nt), vec4f(mix(vec3f(0.85, 0.95, 0.22), vec3f(1.0, 0.78, 0.25), r.z), 0.0), vec4f(0.0)); }`);
  gm.vertexNode = Fn(() => { const M = sw({ c: at('position', 'vec3').xy, ii: instanceIndex }).toVar(); vA.assign(M.element(1)); vC.assign(M.element(2)); return G.vp({ p: M.element(0).xyz }); })();
  gm.fragmentNode = wf(/* wgsl */`fn swarmFS(a: vec4<f32>, c: vec4<f32>, fc: vec4<f32>, tD0: texture_depth_2d, e: ptr<storage, array<vec4<f32>>, read>) -> vec4<f32> { if (textureLoad(tD0, vec2i(fc.xy), 0) > fc.z) { return vec4f(0.0); } let r = dot(a.xy, a.xy); let k = (exp(-r * 22.0) + 0.10 * exp(-r * 4.0)) * smoothstep(1.0, 0.7, r) * a.z; return vec4f(c.xyz * k * 0.75 * a.w + (*e)[29].xyz * k * 0.25 * (1.0 - a.w), 1.0); }`)({ a: vA, c: vC, fc: fragCoord });
  const glow = new THREE.Mesh(quad, gm); glow.frustumCulled = false;

  const turn = (a, b, k) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + clamp(d, -k, k); }, pl = E.subarray(I.PLANES * 4), vis = (x, y, z, r) => { for (let i = 0; i < 20; i += 4) if (pl[i] * x + pl[i + 1] * y + pl[i + 2] * z + pl[i + 3] < -r) return false; return true; };
  return {
    meshes: [fG.mesh, fL.mesh, fF.mesh], shadow: [fG.shadow, fL.shadow], glows: [glow], herds: H, flocks: FL, schools: SC,
    update(dt, time, p) {
      const px = p.eye.x, pz = p.eye.z, py = p.eye.y, walk = !p.fly; fG.begin(); fL.begin(); fF.begin();
      for (const h of H) {
        const hd = Math.hypot(h.x - px, h.z - pz); if (hd > 900) continue; h.t -= dt; h.fear = Math.max(0, h.fear - dt);
        if (h.t < 0) { h.t = 14 + Math.random() * 22; for (let i = 0; i < 12; i++) { const a = Math.random() * TAU, r = 12 + Math.random() * 26, x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r; if (okG(x, z)) { h.tx = x; h.tz = z; break; } } }
        const dx = h.tx - h.x, dz = h.tz - h.z, d = Math.hypot(dx, dz); if (d > 1) { const v = (h.fear > 0 ? 6 : 0.8) * dt; h.x += (dx / d) * v; h.z += (dz / d) * v; }
        for (const m of h.m) {
          const ex = m.x - px, ez = m.z - pz, ed = Math.hypot(ex, ez); if (walk && ed < 13 && Math.abs(m.y - py) < 9) { if (h.fear <= 0) { h.tx = h.x + (ex / ed) * 55; h.tz = h.z + (ez / ed) * 55; h.t = 9; } h.fear = 5; }
          let gx = h.x + m.ox - m.x, gz = h.z + m.oz - m.z; if (h.fear > 0 && ed < 40) { gx += (ex / ed) * 26; gz += (ez / ed) * 26; } for (const o of h.m) if (o !== m) { const ax = m.x - o.x, az = m.z - o.z, q = ax * ax + az * az; if (q < 12 && q > 1e-3) { gx += (ax / q) * 9; gz += (az / q) * 9; } }
          const gd = Math.hypot(gx, gz); m.gt -= dt; const go = h.fear > 0 || (gd > 3.5 && m.gt < 0) || m.v > 0.4 && gd > 1.2; if (!go && m.gt < 0 && gd < 2) m.gt = 4 + Math.random() * 8;
          const vt = h.fear > 0 ? 7.2 : go ? 1.1 : 0, ta = Math.atan2(gx, -gz); let a = ta; if (vt) for (let i = 0; i < 7; i++) { const o = ((i + 1) >> 1) * (i & 1 ? 0.5 : -0.5), nx = m.x + Math.sin(ta + o) * 3, nz = m.z - Math.cos(ta + o) * 3; if (okG(nx, nz)) { a = ta + o; break; } if (i === 6) a = m.a + 1; }
          m.a = turn(m.a, vt ? a : m.a, dt * (h.fear > 0 ? 3 : 0.9)); m.v += (vt - m.v) * Math.min(1, dt * 2.2); const nx = m.x + Math.sin(m.a) * m.v * dt, nz = m.z - Math.cos(m.a) * m.v * dt; if (dry(nx, nz)) { m.x = nx; m.z = nz; } else m.v *= 0.8; const y = hAt(m.x, m.z); m.y += (y - m.y) * Math.min(1, dt * 12);
          m.ph += dt * (m.v * 1.9 / m.s + 0.35); m.gz += ((vt || h.fear > 0 ? 0 : 0.5 + 0.5 * Math.sign(Math.sin(time * 0.13 + m.tint * 40))) - m.gz) * Math.min(1, dt * 1.4); const f = 1.1 * m.s, tp = Math.atan2(hAt(m.x + Math.sin(m.a) * f, m.z - Math.cos(m.a) * f) - hAt(m.x - Math.sin(m.a) * f, m.z + Math.cos(m.a) * f), 2 * f); m.p += (tp - m.p) * Math.min(1, dt * 6);
          if (ed < 32 || vis(m.x, m.y + 1.3, m.z, 3)) fG.put(m.x, m.y - 0.03, m.z, m.s, m.a, m.p, 0, m.ph, clamp(m.v / 1.6, 0, 1.35), m.gz, m.tint);
        }
      }
      for (const L of FL) {
        L.t += dt; const lx = L.near ? px : 0, lz = L.near ? pz : 0, R0 = L.near ? 190 : 900, tx = lx + Math.cos(L.t * 0.021 * (L.near ? 2 : 1) + L.m[0].ph) * R0 - L.x, tz = lz + Math.sin(L.t * 0.027 * (L.near ? 2 : 1) + L.m[0].ph * 2) * R0 - L.z, a0 = L.a; L.a = turn(L.a, Math.atan2(tx, -tz), dt * 0.32); L.r += (clamp((L.a - a0) / dt, -1, 1) * 1.6 - L.r) * Math.min(1, dt); const v = 10.5; L.x += Math.sin(L.a) * v * dt; L.z -= Math.cos(L.a) * v * dt;
        const gy = Math.max(hAt(L.x, L.z), hAt(L.x + Math.sin(L.a) * 50, L.z - Math.cos(L.a) * 50), 0) + 46 + 9 * Math.sin(L.t * 0.11), oy = L.y; L.y += clamp(gy - L.y, -4, 5) * dt * 0.8; const c = Math.cos(L.a), s = Math.sin(L.a);
        for (const m of L.m) { const gx = L.x + m.ox * c - m.oz * s, gz = L.z + m.ox * s + m.oz * c, k = Math.min(1, dt * 0.9); let ty = L.y + m.oy; const d = Math.hypot(m.x - px, m.y - py, m.z - pz); if (walk && d < 16) ty += 14; m.x += Math.sin(L.a) * v * dt + (gx - m.x) * k; m.z -= Math.cos(L.a) * v * dt - (gz - m.z) * k; m.y += (ty - m.y) * k; m.fl -= dt; if (m.fl < -3 - m.tint * 4) m.fl = 3 + m.tint * 3; m.ph += dt * (m.fl > 0 ? 3.1 : 0.9); const am = m.fl > 0 ? 1 : 0.22; m.r += (am - m.r) * Math.min(1, dt * 1.5); if (d < 1500 && vis(m.x, m.y, m.z, 5)) fL.put(m.x, m.y, m.z, m.s * 1.3, L.a, clamp((L.y - oy) / Math.max(dt, 1e-3) / v, -0.4, 0.4), -L.r * 0.6, m.ph, m.r, 0, m.tint); }
      }
      for (const s of SC) {
        if (Math.hypot(s.hx - px, s.hz - pz) > 170) continue; s.t += dt; let tx = s.hx + Math.cos(s.t * 0.09) * 7, tz = s.hz + Math.sin(s.t * 0.13) * 7; const ex = s.x - px, ez = s.z - pz, ed = Math.hypot(ex, ez); let sp = 0.8; if (walk && ed < 7) { tx = s.x + (ex / ed) * 12; tz = s.z + (ez / ed) * 12; sp = 4.2; }
        const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz) || 1, nx = s.x + (dx / d) * Math.min(d, sp * dt), nz = s.z + (dz / d) * Math.min(d, sp * dt); if (wAt(nx, nz) - hAt(nx, nz) > 1.1) { s.x = nx; s.z = nz; }
        for (const m of s.m) { m.a += m.w * dt * (sp > 1 ? 2.4 : 1); const x = s.x + Math.cos(m.a) * m.r * 1.6, z = s.z + Math.sin(m.a) * m.r, k = Math.min(1, dt * 2.2), ox = m.x, oz = m.z; m.x += (x - m.x) * k; m.z += (z - m.z) * k; const w = wAt(m.x, m.z), g = hAt(m.x, m.z), dp = w - g; if (dp < 0.35) continue; m.y += (lerp(g + 0.2, w - 0.18, m.h) - m.y) * k; const vx = m.x - ox, vz = m.z - oz, v = Math.hypot(vx, vz) / Math.max(dt, 1e-3); if (v > 0.05) m.ya = turn(m.ya, Math.atan2(vx, -vz), dt * 6); m.ph += dt * (3 + v * 7); if (vis(m.x, m.y, m.z, 0.6)) fF.put(m.x, m.y, m.z, m.s, m.ya, 0, 0, m.ph, 1, 0, m.tint); }
      }
      fG.end(); fL.end(); fF.end();
    },
  };
}
