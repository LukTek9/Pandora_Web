// Faune : troupeaux de brouteurs à toison, grands voiliers, bancs de poissons, lucioles.
// Comportement sur CPU (errer, se grouper, fuir le joueur), animation dans le nuanceur de sommets.
import * as THREE from 'three';
import { Fn, attribute, float, instanceIndex, storage, uint, varyingProperty, vec4 } from 'three/tsl';
import { G, fragCoord, wf, out2 } from './gpu.js';
import { E, I } from './common.js';
import { rng, clamp, lerp } from './gen/noise.js';

const TAU = Math.PI * 2, SH = 16, PAS = [1.0, 2.5]; // couches de pelage ; longueur d'une foulée au pas et à la course (m)

// Corps produits par tools/fauna_gen.py ; 24 octets par sommet
export async function loadFaune() {
  const get = async (f) => { const r = await fetch(f); if (!r.ok) throw new Error(`${f} : ${r.status}`); return r; }, [meta, bin] = await Promise.all([get('assets/faune.json').then((r) => r.json()), get('assets/faune.bin').then((r) => r.arrayBuffer())]), out = {};
  for (const [k, [o, n, oi, ni]] of Object.entries(meta)) {
    const f = new Float32Array(bin, o, n * 6), b = new Uint8Array(bin, o, n * 24), P = new Float32Array(n * 3), N = new Int8Array(n * 4), C = new Uint8Array(n * 4), W = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) { if (c < 3) P[i * 3 + c] = f[i * 6 + c]; N[i * 4 + c] = b[i * 24 + 12 + c]; C[i * 4 + c] = b[i * 24 + 16 + c]; W[i * 4 + c] = b[i * 24 + 20 + c]; }
    out[k] = { P, N, C, W, I: new Uint32Array(bin, oi, ni) };
  }
  return out;
}

export function makeFauna(renderer, world, hAt, wAt, corps) {
  const R = rng((world.seed ?? 7) * 13 + 5), H = [], FL = [], SC = [], N = 1024;
  const cell = (A, c, x, z) => A[(clamp(((z + 2048) / 4) | 0, 0, N - 1) * N + clamp(((x + 2048) / 4) | 0, 0, N - 1)) * 4 + c] / 255, slope = (x, z) => Math.hypot(hAt(x + 2, z) - hAt(x - 2, z), hAt(x, z + 2) - hAt(x, z - 2)) / 4;
  const dry = (x, z) => hAt(x, z) - wAt(x, z) > 0.25 && Math.abs(x) < 2000 && Math.abs(z) < 2000, okG = (x, z) => dry(x, z) && slope(x, z) < 0.4 && !troncs.has(tk(x, z));
  const tk = (x, z) => Math.floor(x / 1.5) * 8192 + Math.floor(z / 1.5), troncs = new Set(); for (let i = 0; i < world.trees.length; i += 8) for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) troncs.add(tk(world.trees[i] + u * 0.8, world.trees[i + 2] + v * 0.8));
  // --- troupeaux : prairies et rives
  const herd = (x, z, n) => { const h = { x, z, tx: x, tz: z, t: 0, fear: 0, m: [] }; for (let i = 0; i < n; i++) { const a = R() * TAU, r = 3 + R() * 11, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; h.m.push({ x: px, z: pz, y: hAt(px, pz), a: R() * TAU, v: 0, ph: R() * TAU, gz: 0, gt: R() * 6, s: i < 2 ? 1.12 : i > n - 3 ? 0.55 + R() * 0.15 : 0.85 + R() * 0.2, ox: Math.cos(a) * r, oz: Math.sin(a) * r, p: 0, tint: R() }); } H.push(h); };
  const P = world.pois; for (const [k, dx, dz] of [['prairie', 24, -30], ['ripisylve', 40, 26], ['foret', -46, 30], ['iles', 40, 40], ['cote', 60, 60]]) if (P[k]) for (let t = 0; t < 60; t++) { const a = R() * TAU, r = Math.hypot(dx, dz) + t * 2, x = P[k][0] + (t ? Math.cos(a) * r : dx), z = P[k][1] + (t ? Math.sin(a) * r : dz); if (okG(x, z)) { herd(x, z, 7); break; } }
  for (let t = 0; t < 6000 && H.length < 20; t++) { const x = (R() - 0.5) * 3600, z = (R() - 0.5) * 3600; if (cell(world.bioA, 3, x, z) + cell(world.bioA, 2, x, z) * 0.7 > 0.55 && okG(x, z) && slope(x, z) < 0.3 && H.every((h) => Math.hypot(h.x - x, h.z - z) > 260)) herd(x, z, 5 + ((R() * 4) | 0)); }
  // --- planeurs
  for (let f = 0; f < 7; f++) { const a = R() * TAU, d = f < 3 ? 160 + 90 * f : 500 + R() * 900, L = { x: Math.cos(a) * d, y: 120, z: Math.sin(a) * d, a: R() * TAU, r: 0, t: R() * 99, m: [], near: f < 3 }; for (let i = 0; i < 7; i++) { const w = Math.ceil(i / 2), sd = i & 1 ? 1 : -1; L.m.push({ x: L.x, y: L.y, z: L.z, a: 0, r: 0, p: 0, ox: sd * w * 5.2 + R() * 2, oy: (R() - 0.5) * 5, oz: w * 5 + R() * 3, ph: R() * TAU, s: 0.75 + R() * 0.5, fl: R() * 9, tint: R(), vx: 0, vy: 0, vz: 0 }); } FL.push(L); }
  // --- bancs de poissons
  const school = (x, z) => { const lv = wAt(x, z), dp = lv - hAt(x, z), s = { x, z, hx: x, hz: z, lv, a: R() * TAU, m: [], sx: 0, sz: 0, t: R() * 50 }; for (let i = 0; i < 26; i++) s.m.push({ r: 0.4 + R() * 2.4, a: R() * TAU, w: (0.45 + R() * 0.35) * (R() < 0.9 ? 1 : -1), h: 0.3 + R() * 0.55, s: 0.7 + R() * 0.9, ph: R() * TAU, tint: R(), x, z, y: lv - dp / 2, ya: 0 }); SC.push(s); };
  for (let t = 0; t < 30000 && SC.length < 26; t++) { const x = (R() - 0.5) * 3900, z = (R() - 0.5) * 3900, w = wAt(x, z), dp = w - hAt(x, z); if (dp < 1.5 || dp > 9 || (w < 0.05 && SC.length % 2)) continue; if (SC.every((s) => Math.hypot(s.x - x, s.z - z) > 90)) school(x, z); }

  // --- rendu : une géométrie instanciée par famille. Parties : 0 corps, 1-4 pattes, 5 cou et tête, 6 queue, 7 aile, 8 œil, 9 oreille, 10 poisson
  const vs = wf(/* wgsl */`fn faunaVS(p1: vec3<f32>, n0: vec4<f32>, c0: vec4<f32>, w: vec4<f32>, ii: u32, h: f32, d: ptr<storage, array<vec4<f32>>, read>, e: ptr<storage, array<vec4<f32>>, read>, tH: texture_2d<f32>) -> mat4x4<f32> {
    let A = d[ii * 3u]; let B = d[ii * 3u + 1u]; let C = d[ii * 3u + 2u]; let k = i32(w.x * 255.0 + 0.5); let ph = B.w; let am = C.x; let run = C.w; let t = (*e)[24].w; let sd = C.z * 40.0; var n = n0.xyz;
    let lg = k >= 1 && k <= 4; let lf = c0.w * 0.1 * h; var cb = select(vec3f(0.0, -0.45, 0.9), vec3f(0.0, -1.0, 0.15), lg); cb -= n * dot(cb, n); var p = p1 + (n * (1.0 - 0.30 * h) + cb * h * 0.75) * lf; let by = -0.03 + (mix(0.012, 0.045, run) * cos(ph * 2.0) - 0.015) * am;
    if (lg) { // patte : le sabot suit le sol, l'articulation s'en déduit
      let rr = k > 2; var H = select(vec2f(0.98, -0.40), vec2f(0.96, 0.46), rr); let K0 = select(vec2f(0.52, -0.47), vec2f(0.47, 0.66), rr); let F0 = select(vec2f(0.10, -0.42), vec2f(0.10, 0.56), rr);
      let off = select(select(0.75, 0.25, k == 1), select(0.5, 0.0, k == 3), rr) + run * select(0.25, 0.0, rr); let u = fract(ph / 6.2831853 + off); let du = mix(0.64, 0.42, run); let st = mix(${PAS[0].toFixed(2)}, ${PAS[1].toFixed(2)}, run); let half = st * du * 0.5;
      let ts = sat((u - du) / (1.0 - du)); let sw = ts - sin(ts * 6.2831853) * 0.12; let fz = select(mix(half, -half, sw), (u / du - 0.5) * st * du, u < du) * mix(0.35, 1.0, am); let lift = sin(ts * PI) * mix(0.09, 0.20, run) * am;
      let cp = cos(B.y); let sp = sin(B.y); let wz = F0.y + fz; let W = A.xyz + yaw3(vec3f(p1.x, 0.0, wz * cp), B.x) * A.w; let gl = clamp((hAt(tH, W.xz) - A.y) / A.w, -0.45, 0.45); let Fw = vec2f(F0.x + lift + gl, wz * cp); var F = vec2f(Fw.x * cp + Fw.y * sp, Fw.y * cp - Fw.x * sp); F.x -= by; 
      let l1 = distance(H, K0); let l2 = distance(K0, F0); var dv = F - H; let D = clamp(length(dv), abs(l1 - l2) + 0.02, (l1 + l2) * 0.998); dv = normalize(dv) * D; F = H + dv; let ca = acos(clamp((l1 * l1 + D * D - l2 * l2) / (2.0 * l1 * D), -1.0, 1.0)); let th = atan2(dv.y, -dv.x) + select(-ca, ca, rr); let K = H + vec2f(-cos(th), sin(th)) * l1;
      let d1 = th - atan2(K0.y - H.y, H.x - K0.x); let d2 = atan2(F.y - K.y, K.x - F.x) - atan2(F0.y - K0.y, K0.x - F0.x); let d3 = d2 * 0.75 * sin(ts * PI) + B.y;
      let q0 = p.yz; let a = q0 - H; let U = H + vec2f(a.x * cos(d1) + a.y * sin(d1), a.y * cos(d1) - a.x * sin(d1)); let b = q0 - K0; let L = K + vec2f(b.x * cos(d2) + b.y * sin(d2), b.y * cos(d2) - b.x * sin(d2)); let c = q0 - F0; let Z = F + vec2f(c.x * cos(d3) + c.y * sin(d3), c.y * cos(d3) - c.x * sin(d3));
      let wl = smoothstep(K0.x + 0.08, K0.x - 0.08, p1.y); let wz2 = smoothstep(0.17, 0.10, p1.y); let q = mix(mix(mix(q0, U, w.y), L, wl), Z, wz2); let dn = mix(mix(d1 * w.y, d2, wl), d3, wz2); p = vec3f(p.x, q); n = vec3f(n.x, n.y * cos(dn) + n.z * sin(dn), n.z * cos(dn) - n.y * sin(dn)); }
    else if (k == 5 || k == 8 || k == 9) { // cou, puis tête
      if (k == 9) { let fl = pow(max(0.0, sin(t * 0.9 + sd + p1.x * 9.0)), 24.0) * sin(t * 21.0) * 0.35 + 0.12 * sin(t * 0.37 + sd * 3.0); let r = p.x - sign(p.x) * 0.07; p.z += abs(r) * fl; p.y -= abs(r) * abs(fl) * 0.4; }
      let gr = C.y; let a2 = (0.30 * (1.0 - gr) * (1.0 - 0.5 * run) + 0.7 * B.y - 0.42 * gr + 0.05 * sin(t * 0.8 + sd) * (1.0 - gr)) * w.z; let a1 = (1.17 * gr + 0.05 * sin(ph * 2.0 + 0.6) * am - 0.16 * run + 0.04 * sin(t * 0.5 + sd) - 0.05 * sin(t * 3.1 + sd) * gr * step(0.3, sin(t * 0.4 + sd))) * w.y; var q = p.yz - vec2f(1.35, -1.06); q = vec2f(q.x * cos(a2) + q.y * sin(a2), q.y * cos(a2) - q.x * sin(a2)) + vec2f(1.35, -1.06) - vec2f(1.08, -0.52); q = vec2f(q.x * cos(a1) + q.y * sin(a1), q.y * cos(a1) - q.x * sin(a1)); let an = a1 + a2; n = vec3f(n.x, n.y * cos(an) + n.z * sin(an), n.z * cos(an) - n.y * sin(an)); p = vec3f(p.x, q + vec2f(1.08, -0.52));
      let yw = (0.45 * sin(t * 0.23 + sd) * smoothstep(0.1, 0.6, sin(t * 0.11 + sd * 2.0)) * (1.0 - gr) * (1.0 - am) + 0.10 * sin(t * 0.31 + sd) * gr) * (w.y * 0.5 + w.z * 0.5); let z0 = p.z + 0.52; p = vec3f(p.x * cos(yw) + z0 * sin(yw), p.y, z0 * cos(yw) - p.x * sin(yw) - 0.52); n = vec3f(n.x * cos(yw) + n.z * sin(yw), n.y, n.z * cos(yw) - n.x * sin(yw)); }
    else if (k == 6) { p.x += (sin(t * 1.3 + sd) * 0.10 + sin(t * 5.0 + sd) * 0.10 * smoothstep(0.7, 1.0, sin(t * 0.5 + sd))) * w.y * w.y * step(p1.y, 1.2) * step(0.3, p1.y); }
    else if (k == 7) { // aile : épaule, puis poignet en retard d'un quart de battement
      let s = sign(p.x); let a = abs(p.x); let t2 = (0.42 * sin(ph - 1.2) * am - 0.10) * smoothstep(0.95, 1.30, a); let t1 = (0.50 * sin(ph) * am + 0.10) * smoothstep(0.05, 0.20, a); let up = max(0.0, cos(ph)) * am; var q = vec2f(a - 1.12, p.y); q = vec2f(q.x * cos(t2) - q.y * sin(t2), q.y * cos(t2) + q.x * sin(t2)) + vec2f(1.02, 0.0); q.x *= 1.0 - 0.12 * up; p.z += 0.14 * up * smoothstep(0.9, 1.9, a); let an = (t1 + t2) * s; p = vec3f(s * (0.10 + q.x * cos(t1) - q.y * sin(t1)), q.y * cos(t1) + q.x * sin(t1), p.z); n = vec3f(n.x * cos(an) - n.y * sin(an), n.y * cos(an) + n.x * sin(an), n.z); }
    else if (k == 10) { let wk = 0.25 + smoothstep(-0.2, 0.35, p1.z); let s = sin(ph - p1.z * 9.0) * 0.045 * wk * am; p.x += s; n = normalize(n + vec3f(0.0, 0.0, -cos(ph - p1.z * 9.0) * 0.4 * wk * am)); }
    if (k == 0 && c0.w > 0.02) { let br = 0.008 * sin(t * 1.7 + sd) * smoothstep(0.55, 0.0, abs(p1.z)); p.x *= 1.0 + br * 2.0; } if (lg || k == 5 || k == 8 || k == 9 || ((k == 0 || k == 6) && c0.w > 0.0)) { p.y += by; } else if (k < 8) { p.y -= 0.05 * sin(ph) * am; }
    let cr = cos(B.z); let sr = sin(B.z); p = vec3f(p.x * cr - p.y * sr, p.x * sr + p.y * cr, p.z); n = vec3f(n.x * cr - n.y * sr, n.x * sr + n.y * cr, n.z); let cp = cos(B.y); let sp = sin(B.y); p = vec3f(p.x, p.y * cp - p.z * sp, p.y * sp + p.z * cp); n = vec3f(n.x, n.y * cp - n.z * sp, n.y * sp + n.z * cp);
    return mat4x4<f32>(vec4f(A.xyz + yaw3(p, B.x) * A.w, C.z), vec4f(yaw3(n, B.x), A.w), vec4f(p1, h), vec4f(n0.xyz, 0.0)); }`);
  const src = (nm, coupe) => /* wgsl */`fn ${nm}(P: vec4<f32>, Nn: vec4<f32>, Q: vec4<f32>, M: vec4<f32>, c: vec4<f32>, w: vec4<f32>, fc: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>, tS0: texture_depth_2d, tS0_c: sampler_comparison, tS1: texture_depth_2d, tS1_c: sampler_comparison, tFar: texture_2d<f32>, tFar_s: sampler) -> vec4<f32> {
    let p = P.xyz; let q = Q.xyz; let h = Q.w; let m = normalize(M.xyz); let cam = (*e)[24].xyz; let dist = distance(cam, p); let V = (cam - p) / dist; let k = i32(w.x * 255.0 + 0.5); let fur = c.w * 0.1; let lg = (k >= 1 && k <= 4 && w.y > 0.5) || k == 6; var root = 1.0;
    ${coupe}
    var N = normalize(Nn.xyz); if (dot(N, V) < -0.15) { N = -N; } var alb = pow(c.xyz, vec3f(2.2)); let f = smoothstep(0.002, 0.012, fur); var rough = 0.62; var tr = 0.0; let ao = mix(0.35, 1.0, w.w) * root;
    let al = select(q.z, q.y, lg); let ac = select(mix(q.y + q.z * 0.35, q.x, smoothstep(0.5, 0.9, abs(m.y))), mix(q.z, q.x, smoothstep(0.5, 0.9, abs(m.z))), lg); let fd = smoothstep(9.0, 2.5, dist);
    if (k < 7 || k == 9) { let wa = (fb(vec2f(q.z * 9.0, q.y * 9.0), 2) - 0.5) * 0.10; let cl = fb(vec2f((ac + wa) * 62.0, (al + wa) * 21.0), 3); let me = floor(vec2f(ac * 34.0 + 0.6 * sin(al * 30.0), al * 13.0)); let an = (h2i(vec2i(me), 9u) - 0.5) * 0.9; let ah = ac + al * an * 0.35 + wa * 0.5; let ph2 = h2i(vec2i(floor(vec2f(ah * 420.0, 3.0))), 8u); /* mèches courtes, de sens et de longueur inégaux */ let hs = vn(vec2f(ah * 420.0, al * 74.0 + ph2 * 9.0)) * 0.6 + vn(vec2f(ah * 170.0 + 7.0, al * 46.0)) * 0.4; alb *= mix(1.0, (0.56 + 0.44 * cl) * mix(1.0, 0.72 + 0.56 * hs, fd), f); alb *= mix(vec3f(1.0), mix(vec3f(1.08, 0.98, 0.87), vec3f(0.82, 0.85, 0.89), P.w), 0.7 * f); N = normalize(N + (vec3f(hs, cl, 1.0 - hs) - 0.5) * 0.35 * f * mix(0.4, 1.0, fd));
      if (Nn.w < 0.75 && k < 5) { let u = vec2f(q.z * 8.5, q.y * 8.5 + 0.35 * sin(q.z * 5.0)); let i = floor(u); let o = u - i - 0.5 - (vec2f(h2i(vec2i(i), 5u), h2i(vec2i(i), 6u)) - 0.5) * 0.35; alb = mix(alb, vec3f(0.42, 0.36, 0.27), smoothstep(0.30, 0.20, length(o * vec2f(0.8, 1.2))) * smoothstep(0.80, 0.90, q.y) * smoothstep(1.32, 1.15, q.y) * 0.75); }
      let pores = vn(q.yz * 380.0) * vn(q.xy * 240.0); rough = mix(select(0.52, 0.55, q.y < 0.08), 0.85, f); alb *= mix(0.75 + 0.6 * pores, 1.0, f); alb += alb * f * pow(1.0 - sat(dot(N, V)), 3.0) * 0.4; N = normalize(N + (vec3f(vn(q.yz * 300.0 + 3.0), pores * 2.0, vn(q.zy * 260.0)) - 0.5) * 0.20 * (1.0 - f) * fd); if (k == 9) { tr = 0.0; let ro = step(0.0, dot(N, V)); alb *= mix(vec3f(1.0), vec3f(1.12, 0.92, 0.84), ro); } alb *= mix(1.0, 0.55, smoothstep(0.45, 0.05, q.y) * step(f32(k), 4.5) * fb(q.zy * 14.0, 3)); }
    else if (k == 8) { rough = 0.05; alb = vec3f(0.006, 0.004, 0.003); }
    else if (k == 7) { rough = 0.6; tr = 0.25 * w.z; alb *= 0.9 + 0.2 * vn(q.xz * vec2f(300.0, 40.0)); }
    else { let sc = abs(fract(q.z * 90.0 + 0.5 * floor(q.y * 90.0)) - 0.5); rough = 0.28; alb *= 0.8 + 0.5 * sc; tr = 0.4 * step(0.01, 1.0 - w.w); }
    let sh = shadowAt(e, tS0, tS0_c, tS1, tS1_c, tFar, tFar_s, p, normalize(Nn.xyz), fc.xy); return shade(e, alb, N, V, rough, 0.04, ao, tr, sh, vec3f(0.0)); }`;
  const fsB = wf(src('faunaFS', '')), fsP = wf(src('toisonFS', /* wgsl */`let g = q * 300.0; let i = vec3i(floor(g)); var o = g - floor(g) - 0.5; o -= m * dot(o, m); let id = vec2i(i.x * 733 + i.y, i.z * 919 + i.x); let hl = 0.45 + 0.55 * h2i(id, 3u); if (fur < 0.004 || h > hl || length(o) > 0.62 * (1.0 - 0.75 * h / hl)) { discard; } root = mix(0.42, 1.12, h) * (0.8 + 0.4 * h2i(id, 4u));`));
  const at = attribute, family = (corpsK, cap, shadow, toison) => {
    const B = corps[corpsK], a = new THREE.StorageBufferAttribute(new Float32Array(cap * 12), 4), d = storage(a, 'vec4', cap * 3).toReadOnly(), geo = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', posA); g.setAttribute('n0', nA); g.setAttribute('c0', cA); g.setAttribute('w0', wA); g.setIndex(iA); g.instanceCount = 0; return g; };
    const posA = new THREE.BufferAttribute(B.P, 3), nA = new THREE.BufferAttribute(B.N, 4, true), cA = new THREE.BufferAttribute(B.C, 4, true), wA = new THREE.BufferAttribute(B.W, 4, true), iA = new THREE.BufferAttribute(B.I, 1), arg = { p1: at('position', 'vec3'), n0: at('n0', 'vec4'), c0: at('c0', 'vec4'), w: at('w0', 'vec4'), d };
    const mat = (fs, ii, h) => { const m = new THREE.NodeMaterial(), v = ['P', 'N', 'Q', 'M', 'C', 'W'].map((k) => varyingProperty('vec4', 'a' + k)); m.vertexNode = Fn(() => { const M = vs({ ...arg, ii, h }).toVar(); for (let k = 0; k < 4; k++) v[k].assign(M.element(k)); v[4].assign(arg.c0); v[5].assign(arg.w); return G.vp({ p: M.element(0).xyz }); })(); m.fragmentNode = out2(fs({ P: v[0], Nn: v[1], Q: v[2], M: v[3], c: v[4], w: v[5], fc: fragCoord })); m.side = THREE.DoubleSide; return m; };
    const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o; }, g = geo(), o = mesh(g, mat(fsB, instanceIndex, float(0))); let s = null, f = null;
    if (shadow) { const sm = new THREE.NodeMaterial(); sm.vertexNode = Fn(() => G.svp[0]({ p: vs({ ...arg, ii: instanceIndex, h: float(0) }).element(0).xyz }))(); sm.fragmentNode = vec4(1); sm.side = THREE.DoubleSide; s = mesh(g, sm); }
    if (toison) { f = mesh(geo(), mat(fsP, instanceIndex.div(uint(SH)), float(instanceIndex.mod(uint(SH))).add(1).div(SH))); }
    return { mesh: o, shadow: s, toison: f, a, g, n: 0, begin() { this.n = 0; }, put(x, y, z, s2, ya, p, r, ph, am, gz, ti, run = 0) { if (this.n < cap) a.array.set([x, y, z, s2, ya, p, r, ph, am, gz, ti, run], this.n++ * 12); }, end() { g.instanceCount = this.n; o.visible = this.n > 0; if (s) s.visible = o.visible; if (f) { f.geometry.instanceCount = this.n * SH; f.visible = o.visible; } a.needsUpdate = true; } };
  };
  const fN = family('brouteur0', 12, true, true), fG = family('brouteur1', 160, true), fL = family('oiseau0', 60, true), fM = family('oiseau1', 60, false), fF = family('poisson', 700, false), F = [fN, fG, fL, fM, fF];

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
  const api = {
    pose: null, volPose: null, meshes: [...F.map((f) => f.mesh), fN.toison], shadow: [fN.shadow, fG.shadow, fL.shadow], glows: [glow], herds: H, flocks: FL, schools: SC,
    update(dt, time, p) {
      const px = p.eye.x, pz = p.eye.z, py = p.eye.y, walk = !p.fly; for (const f of F) f.begin();
      for (const h of H) {
        const hd = Math.hypot(h.x - px, h.z - pz); if (hd > 900) continue; h.t -= dt; h.fear = Math.max(0, h.fear - dt);
        if (h.t < 0) { h.t = 14 + Math.random() * 22; for (let i = 0; i < 12; i++) { const a = Math.random() * TAU, r = 12 + Math.random() * 26, x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r; if (okG(x, z)) { h.tx = x; h.tz = z; break; } } }
        const dx = h.tx - h.x, dz = h.tz - h.z, d = Math.hypot(dx, dz); if (d > 1) { const v = (h.fear > 0 ? 6 : 0.8) * dt; h.x += (dx / d) * v; h.z += (dz / d) * v; }
        for (const m of h.m) {
          const ex = m.x - px, ez = m.z - pz, ed = Math.hypot(ex, ez); if (walk && ed < 13 && Math.abs(m.y - py) < 9) { if (h.fear <= 0) { h.tx = h.x + (ex / ed) * 55; h.tz = h.z + (ez / ed) * 55; h.t = 9; } h.fear = 5; }
          let gx = h.x + m.ox - m.x, gz = h.z + m.oz - m.z; if (h.fear > 0 && ed < 40) { gx += (ex / ed) * 26; gz += (ez / ed) * 26; } for (const o of h.m) if (o !== m) { const ax = m.x - o.x, az = m.z - o.z, q = ax * ax + az * az; if (q < 12 && q > 1e-3) { gx += (ax / q) * 9; gz += (az / q) * 9; } }
          const gd = Math.hypot(gx, gz); m.gt -= dt; const go = h.fear > 0 || (gd > 3.5 && m.gt < 0) || m.v > 0.4 && gd > 1.2; if (!go && m.gt < 0 && gd < 2) m.gt = 4 + Math.random() * 8;
          const vt = h.fear > 0 ? 5.6 : go ? 0.9 : 0, ta = Math.atan2(gx, -gz); let a = ta; if (vt) for (let i = 0; i < 7; i++) { const o = ((i + 1) >> 1) * (i & 1 ? 0.5 : -0.5), nx = m.x + Math.sin(ta + o) * 3, nz = m.z - Math.cos(ta + o) * 3; if (okG(nx, nz)) { a = ta + o; break; } if (i === 6) a = m.a + 1; }
          m.a = turn(m.a, vt ? a : m.a, dt * (h.fear > 0 ? 3 : 0.9)); m.v += (vt - m.v) * Math.min(1, dt * 2.2); const nx = m.x + Math.sin(m.a) * m.v * dt, nz = m.z - Math.cos(m.a) * m.v * dt; if (dry(nx, nz)) { m.x = nx; m.z = nz; } else m.v *= 0.8; const y = hAt(m.x, m.z); m.y += (y - m.y) * Math.min(1, dt * 12);
          const run = clamp((m.v - 1.5) / 2.5, 0, 1); m.ph += (dt * m.v * TAU) / (m.s * lerp(PAS[0], PAS[1], run)); m.gz += ((vt || h.fear > 0 ? 0 : 0.5 + 0.5 * Math.sign(Math.sin(time * 0.13 + m.tint * 40))) - m.gz) * Math.min(1, dt * 1.4); const f = 0.5 * m.s, tp = Math.atan2(hAt(m.x + Math.sin(m.a) * f, m.z - Math.cos(m.a) * f) - hAt(m.x - Math.sin(m.a) * f, m.z + Math.cos(m.a) * f), 2 * f) * 0.95; m.p += (tp - m.p) * Math.min(1, dt * 6);
          const po = api.pose; if (po?.[0] === m) { m.gz = po[1]; m.v = po[2]; m.p = tp; m.x = po[3]; m.z = po[4]; } // pose imposée (captures)
          if (ed < 32 || vis(m.x, m.y + 1.3, m.z, 3)) (Math.hypot(ed, m.y - py) < 16 && fN.n < 12 ? fN : fG).put(m.x, m.y, m.z, m.s, m.a, m.p, 0, m.ph, clamp(m.v / 0.7, 0, 1), m.gz, m.tint, run);
        }
      }
      for (const L of FL) {
        L.t += dt; const lx = L.near ? px : 0, lz = L.near ? pz : 0, R0 = L.near ? 190 : 900, tx = lx + Math.cos(L.t * 0.021 * (L.near ? 2 : 1) + L.m[0].ph) * R0 - L.x, tz = lz + Math.sin(L.t * 0.027 * (L.near ? 2 : 1) + L.m[0].ph * 2) * R0 - L.z, a0 = L.a; L.a = turn(L.a, Math.atan2(tx, -tz), dt * 0.32); L.r += (clamp((L.a - a0) / dt, -1, 1) * 1.6 - L.r) * Math.min(1, dt); const v = 10.5; L.x += Math.sin(L.a) * v * dt; L.z -= Math.cos(L.a) * v * dt;
        const gy = Math.max(hAt(L.x, L.z), hAt(L.x + Math.sin(L.a) * 50, L.z - Math.cos(L.a) * 50), 0) + 46 + 9 * Math.sin(L.t * 0.11), oy = L.y; L.y += clamp(gy - L.y, -4, 5) * dt * 0.8; const c = Math.cos(L.a), s = Math.sin(L.a);
        if (api.volPose && L === FL[0]) { const m = L.m[0]; m.ph += dt * 3; fL.put(...api.volPose, 1, 0.9, 0.05, 0.15, m.ph, 1, 0, 0); continue; }
        for (const m of L.m) { const gx = L.x + m.ox * c - m.oz * s, gz = L.z + m.ox * s + m.oz * c, k = Math.min(1, dt * 0.9); let ty = L.y + m.oy; const d = Math.hypot(m.x - px, m.y - py, m.z - pz); if (walk && d < 16) ty += 14; m.x += Math.sin(L.a) * v * dt + (gx - m.x) * k; m.z -= Math.cos(L.a) * v * dt - (gz - m.z) * k; m.y += (ty - m.y) * k; m.fl -= dt; if (m.fl < -3 - m.tint * 4) m.fl = 3 + m.tint * 3; m.ph += dt * (m.fl > 0 ? 3.1 : 0.9); const am = m.fl > 0 ? 1 : 0.22; m.r += (am - m.r) * Math.min(1, dt * 1.5); if (d < 1500 && vis(m.x, m.y, m.z, 5)) (d < 70 ? fL : fM).put(m.x, m.y, m.z, m.s * 1.1, L.a, clamp((L.y - oy) / Math.max(dt, 1e-3) / v, -0.4, 0.4), -L.r * 0.6, m.ph, m.r, 0, m.tint); }
      }
      for (const s of SC) {
        if (Math.hypot(s.hx - px, s.hz - pz) > 170) continue; s.t += dt; let tx = s.hx + Math.cos(s.t * 0.09) * 7, tz = s.hz + Math.sin(s.t * 0.13) * 7; const ex = s.x - px, ez = s.z - pz, ed = Math.hypot(ex, ez); let sp = 0.8; if (walk && ed < 7) { tx = s.x + (ex / ed) * 12; tz = s.z + (ez / ed) * 12; sp = 4.2; }
        const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz) || 1, nx = s.x + (dx / d) * Math.min(d, sp * dt), nz = s.z + (dz / d) * Math.min(d, sp * dt); if (wAt(nx, nz) - hAt(nx, nz) > 1.1) { s.x = nx; s.z = nz; }
        for (const m of s.m) { m.a += m.w * dt * (sp > 1 ? 2.4 : 1); const x = s.x + Math.cos(m.a) * m.r * 1.6, z = s.z + Math.sin(m.a) * m.r, k = Math.min(1, dt * 2.2), ox = m.x, oz = m.z; m.x += (x - m.x) * k; m.z += (z - m.z) * k; const w = wAt(m.x, m.z), g = hAt(m.x, m.z), dp = w - g; if (dp < 0.35) continue; m.y += (lerp(g + 0.2, w - 0.18, m.h) - m.y) * k; const vx = m.x - ox, vz = m.z - oz, v = Math.hypot(vx, vz) / Math.max(dt, 1e-3); if (v > 0.05) m.ya = turn(m.ya, Math.atan2(vx, -vz), dt * 6); m.ph += dt * (3 + v * 7); if (vis(m.x, m.y, m.z, 0.6)) fF.put(m.x, m.y, m.z, m.s, m.ya, 0, 0, m.ph, 1, 0, m.tint); }
      }
      for (const f of F) f.end();
    },
  }; return api;
}
