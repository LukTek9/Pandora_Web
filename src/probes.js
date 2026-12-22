// Lumière indirecte : horizon du relief dans 12 directions (calculé une fois), puis 64 x 64 x 8 sondes autour du joueur
// (une tous les 2 m, étagées au-dessus du sol) qui relancent leurs rayons par huitièmes. Chaque sonde lit ses voisines :
// les rebonds s'enchaînent d'une image à l'autre, et suivent l'heure du jour sans rien figer.
import * as THREE from 'three';
import { Fn, instanceIndex, storage, storageTexture, uniform } from 'three/tsl';
import { G, T, lib, wf } from './gpu.js';

const N = 64, NL = 8, CELL = 2, SL = 8, HN = 1024;
export const PR = 'ptr<storage, array<vec4<f32>>, read>';

lib(/* wgsl */`
fn skD(k: u32) -> vec3<f32> { let y = 0.10 + 0.9 * (f32(k) + 0.5) / 12.0; let a = f32(k) * 2.39996; let h = sqrt(1.0 - y * y); return vec3f(h * cos(a), y, h * sin(a)); }
// 1 si le relief laisse passer la direction k depuis p
fn horV(t: texture_2d<f32>, s: sampler, p: vec3<f32>, k: u32) -> f32 { let q = clamp(muv(p.xz), vec2f(0.0005), vec2f(0.9995)) * 0.5 + vec2f(f32((k / 4u) & 1u), f32(k / 8u)) * 0.5; let v = textureSampleLevel(t, s, q, 0.0)[k % 4u]; return smoothstep(v - 0.8, v + 0.8, p.y); }
fn prH(l: f32) -> f32 { return 0.5 + 0.7 * l + 0.5 * l * l; }
fn prL(y: f32) -> f32 { return clamp(sqrt(0.49 + 2.0 * max(y - 0.5, 0.0)) - 0.7, 0.0, ${NL - 1}.0); }
fn prI(c: vec2<i32>, l: i32) -> u32 { let q = vec2u(c & vec2i(${N - 1})); return (u32(l) * ${N * N}u + q.y * ${N}u + q.x) * 2u; }
// lumière renvoyée par le sol et les feuillages, reçue en p par une surface tournée vers n (divisée par pi) ; a = part de ciel vue
fn prE(b: ${PR}, e: Env, p: vec3<f32>, n: vec3<f32>, y0: f32) -> vec4<f32> {
  let o = floor((*e)[24].xz / ${CELL}.0) - ${N / 2}.0; let g = clamp(p.xz / ${CELL}.0 - 0.5 - o, vec2f(0.0), vec2f(${N - 1}.0 - 0.001)); let i = floor(g); let f = g - i; let l = prL(p.y - y0); let l0 = min(floor(l), ${NL - 2}.0); let fl = l - l0; var A = vec4f(0.0); var D = vec3f(0.0);
  for (var k = 0; k < 8; k++) { let c = vec3i(k & 1, (k >> 1) & 1, k >> 2); let w = select(1.0 - f.x, f.x, c.x == 1) * select(1.0 - f.y, f.y, c.y == 1) * select(1.0 - fl, fl, c.z == 1); let j = prI(vec2i(i + o) + c.xy, i32(l0) + c.z); let a = (*b)[j]; A += a * w; D += (*b)[j + 1u].xyz * w; }
  return vec4f(A.xyz * max(0.0, 1.0 + dot(n, D) / max(lum(A.xyz), 1e-6)), A.w);
}
`);

export function makeProbes(renderer) {
  const hor = new THREE.StorageTexture(HN * 2, HN * 2); hor.type = THREE.HalfFloatType; hor.format = THREE.RGBAFormat; hor.minFilter = hor.magFilter = THREE.LinearFilter; hor.generateMipmaps = false; T('tHor', hor);
  const uRow = uniform(0, 'uint'), HR = 64, horC = Fn(() => { wf(/* wgsl */`fn horCS(i: u32, row: u32, o: texture_storage_2d<rgba16float, write>, tH: texture_2d<f32>) -> void {
    let c = vec2u(i % ${HN * 2}u, i / ${HN * 2}u + row * ${HR}u); let m = c / ${HN}u; let b = m.x + m.y * 2u; if (b > 2u) { return; } let p = (vec2f(c % ${HN}u) + 0.5) * ${4096 / HN}.0; var a = vec4f(-99.0);
    for (var k = 0u; k < 4u; k++) { let D = skD(b * 4u + k); let hl = length(D.xz); let d = D.xz / hl; let tn = D.y / hl; var t = 5.0; for (var j = 0; j < 40; j++) { let q = vec2i(p + d * t); if (any(q < vec2i(0)) || any(q > vec2i(4095))) { break; } a[k] = max(a[k], textureLoad(tH, q, 0).x - t * tn); t += 3.0 + t * 0.09; } }
    textureStore(o, c, a); }`)({ i: instanceIndex, row: uRow, o: storageTexture(hor) }); })().compute(HN * 2 * HR);
  for (let i = 0; i < (HN * 2) / HR; i++) { uRow.value = i; renderer.compute(horC); }

  const pa = new THREE.StorageBufferAttribute(new Float32Array(N * N * NL * 8), 4), W = storage(pa, 'vec4', N * N * NL * 2); G.prb = storage(pa, 'vec4', N * N * NL * 2).toReadOnly();
  const uSl = uniform(0, 'uint'), uOld = uniform(new THREE.Vector4(1e6, 1e6, 0, 0)); let sl = 0, last = [1e6, 1e6], cyc = last, boost = 0;
  const node = Fn(() => { wf(/* wgsl */`fn prbCS(i: u32, sl: u32, old: vec4<f32>, o: ptr<storage, array<vec4<f32>>, read_write>, e: ptr<storage, array<vec4<f32>>, read>, tH: texture_2d<f32>, tHor: texture_2d<f32>, tHor_s: sampler, tSky: texture_2d<f32>, tS1: texture_depth_2d, tS1_c: sampler_comparison, tFar: texture_2d<f32>, tFar_s: sampler) -> void {
    let id = i * ${SL}u + (sl + i / ${N / SL}u * 3u) % ${SL}u; let u = vec3u(id % ${N}u, (id / ${N}u) % ${N}u, id / ${N * N}u); let cam = (*e)[24].xyz; let C0 = vec2i(floor(cam.xz / ${CELL}.0)) - ${N / 2}; let cl = C0 + ((vec2i(u.xy) - C0) & vec2i(${N - 1}));
    let xz = (vec2f(cl) + 0.5) * ${CELL}.0; let gy = hAt(tH, xz); let P = vec3f(xz.x, gy + prH(f32(u.z)), xz.y); let L = (*e)[25].xyz; let K = (*e)[26].xyz; let up = (*e)[29].xyz; let fr = (*e)[36].z; let jr = vec2f(fract(fr * 0.7549 + f32(id) * 0.618), fract(fr * 0.5698 + f32(id) * 0.377)) * 4.0 - 2.0;
    var A = vec3f(0.0); var D = vec3f(0.0); var vs = 0.0;
    for (var k = 0u; k < 20u; k++) { let low = k >= 12u; var d = skD(min(k, 11u)); if (low) { let y = -(f32(k - 12u) + 0.5) / 8.0; let a = f32(k) * 2.39996 + fr * 0.37; let h = sqrt(1.0 - y * y); d = vec3f(h * cos(a), y, h * sin(a)); }
      let w = select(0.0375, 0.0625, low); var Q = P; var gnd = low; var rho = vec3f(0.0);
      if (low) { var t = 0.6; for (var j = 0; j < 9; j++) { Q = P + d * t; if (Q.y < hAt(tH, Q.xz) + 0.1) { break; } t *= 1.7; } }
      else { let r = skyT(tSky, e, P, k, jr); if (r.x < 0.6) { if (horV(tHor, tHor_s, P, k) > 0.5) { vs += 0.15 * d.y; continue; } gnd = true; Q = P + d * 24.0; } else { Q = P + d * r.x; } }
      let fs = textureSampleLevel(tFar, tFar_s, muv(Q.xz), 0.0); let S = eM(e, 20u) * vec4f(Q + L * select(1.6, 0.6, gnd), 1.0); var lit = smoothstep(-1.5, 5.0, Q.y + select(0.0, 1.0, low) - fs.x); if (all(abs(S.xy) < vec2f(0.98))) { lit *= textureSampleCompareLevel(tS1, tS1_c, vec2f(S.x * 0.5 + 0.5, 0.5 - S.y * 0.5), S.z); }
      let qc = clamp(vec2i(floor(Q.xz / ${CELL}.0)), C0, C0 + ${N - 1}); let I = o[prI(qc, i32(prL(Q.y - hAt(tH, Q.xz)) + 0.5))]; let rec = max(I.xyz, vec3f(0.0)) + up * I.w;
      let R = select(vec3f(LEAF) * (K * lit * 0.16 + rec), vec3f(GRND) * (K * lit * max(L.y, 0.0) / PI + rec), gnd); A += R * w; D += d * (lum(R) * w * 2.0); }
    let j = prI(cl, i32(u.z)); let oc = vec2f(cl) - old.xy; let a = select(old.z, 1.0, any(oc < vec2f(0.0)) || any(oc > vec2f(${N - 1}.0))); o[j] = mix(o[j], vec4f(A, vs), a); o[j + 1u] = mix(o[j + 1u], vec4f(D, 0.0), a);
  }`.replace('LEAF', '0.13, 0.15, 0.045').replace('GRND', '0.13, 0.115, 0.052'))({ i: instanceIndex, sl: uSl, old: uOld, o: W }); })().compute((N * N * NL) / SL);
  return {
    jump() { boost = 30; last = cyc = [1e6, 1e6]; }, // téléportation : huit tranches par image, le temps que les cartes d'ombre et de ciel arrivent
    update(cam) {
      const w = [Math.floor(cam.x / CELL) - N / 2, Math.floor(cam.z / CELL) - N / 2];
      for (let i = boost ? SL : 1; i--;) { uSl.value = sl; uOld.value.set(last[0], last[1], boost ? 0.5 : 0.12, 0); renderer.compute(node); if (sl === 0) { last = cyc; cyc = w; } sl = (sl + 1) % SL; }
      if (boost) boost--;
    },
  };
}
