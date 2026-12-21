// Tampon d'environnement E (constantes par image) et bibliothèque WGSL commune.
import * as THREE from 'three';
import { storage } from 'three/tsl';
import { G, lib } from './gpu.js';

export const E = new Float32Array(4 * 152);
export const eAttr = new THREE.StorageBufferAttribute(E, 4);
G.e = storage(eAttr, 'vec4', 152).toReadOnly();
// Indices en vec4
export const I = { VP: 0, IVP: 4, PVP: 8, UVP: 12, SM0: 16, SM1: 20, CAM: 24, KEYD: 25, KEYC: 26, SUND: 27, SUNC: 28, AUP: 29, AHZ: 30, ADN: 31, RES: 32, WIND: 33, PLAYER: 34, GIANT: 35, JIT: 36, FOG: 37, SHP: 38, CLOUD: 39, EVT: 40, ISLE: 56, WATER: 57, PCAM: 58, FEET: 59, PLANES: 60, SKM: 96, SKC: 144 };
export const setE = (i, x, y, z, w) => { i *= 4; E[i] = x; E[i + 1] = y; E[i + 2] = z; E[i + 3] = w; };
export const setM = (i, m) => E.set(m.elements, i * 4);

lib(/* wgsl */`
alias Env = ptr<storage, array<vec4<f32>>, read>;
const PI = 3.14159265;
fn eM(e: Env, i: u32) -> mat4x4<f32> { return mat4x4<f32>((*e)[i], (*e)[i + 1u], (*e)[i + 2u], (*e)[i + 3u]); }
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn lum(c: vec3<f32>) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn hu(x: u32) -> u32 { var h = x; h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u; return h; }
fn h2i(p: vec2<i32>, s: u32) -> f32 { return f32(hu((u32(p.x) * 73856093u) ^ hu(u32(p.y) * 19349663u + s * 83492791u))) / 4294967296.0; }
fn h1(x: f32) -> f32 { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
fn ign(p: vec2<f32>, f: f32) -> f32 { let q = p + 5.588238 * (f % 64.0); return fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715)))); }
fn vn(p: vec2<f32>) -> f32 { let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); return mix(mix(h2i(i, 1u), h2i(i + vec2i(1, 0), 1u), u.x), mix(h2i(i + vec2i(0, 1), 1u), h2i(i + vec2i(1, 1), 1u), u.x), u.y); }
fn fb(p0: vec2<f32>, o: i32) -> f32 { var p = p0; var a = 0.5; var s = 0.0; for (var i = 0; i < o; i++) { s += a * vn(p); p = vec2f(p.x * 1.62 - p.y * 1.17, p.x * 1.17 + p.y * 1.62) + 11.3; a *= 0.5; } return s / (1.0 - pow(0.5, f32(o))); }
fn muv(p: vec2<f32>) -> vec2<f32> { return p / 4096.0 + 0.5; }
// Lecture bilinéaire d'une carte R32F de 4096 m à 1 m
fn hAt(t: texture_2d<f32>, p: vec2<f32>) -> f32 {
  let q = clamp(p + 2047.5, vec2f(0.0), vec2f(4094.999)); let i = vec2i(q); let f = fract(q);
  let a = textureLoad(t, i, 0).x; let b = textureLoad(t, i + vec2i(1, 0), 0).x; let c = textureLoad(t, i + vec2i(0, 1), 0).x; let d = textureLoad(t, i + vec2i(1, 1), 0).x;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
fn nrmDec(v: vec4<f32>) -> vec3<f32> { let q = (v.xy * 2.0 - 1.0) * abs(v.xy * 2.0 - 1.0); return normalize(vec3f(q.x, sqrt(max(0.02, 1.0 - dot(q, q))), q.y)); }
fn wpos(e: Env, fc: vec2<f32>, d: f32) -> vec3<f32> { let u = fc * (*e)[32].zw; let h = eM(e, 4u) * vec4f(u.x * 2.0 - 1.0, 1.0 - u.y * 2.0, max(d, 1e-7), 1.0); return h.xyz / h.w; }

// --- lumière
fn ggx(N: vec3<f32>, V: vec3<f32>, L: vec3<f32>, r: f32, f0: f32) -> f32 {
  let H = normalize(V + L); let a = max(r * r, 0.003); let a2 = a * a; let nh = sat(dot(N, H)); let nl = sat(dot(N, L)); let nv = max(dot(N, V), 0.05);
  let d = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0)); let k = a * 0.5; let g = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  return d * g * (f0 + (1.0 - f0) * pow(1.0 - sat(dot(V, H)), 5.0)) * nl;
}
// Visibilité du ciel : 12 cartes de profondeur, une par direction, rangées en 4 x 3 tuiles. x : 1 si le ciel est visible, sinon distance de l'obstacle ; y : 1 si le point est dans la carte
fn skyDir(e: Env, k: u32) -> vec3<f32> { let i = 96u + k * 4u; return normalize(vec3f((*e)[i].z, (*e)[i + 1u].z, (*e)[i + 2u].z)); }
fn skyT(t: texture_2d<f32>, e: Env, p: vec3<f32>, k: u32, j: vec2<f32>) -> vec2<f32> {
  let q = eM(e, 96u + k * 4u) * vec4f(p, 1.0); if (any(abs(q.xy) > vec2f(0.97)) || q.w < 0.5) { return vec2f(0.0, 0.0); }
  let c = vec2f(q.x * 0.5 + 0.5, 0.5 - q.y * 0.5) * 512.0 + j; let z = textureLoad(t, vec2i(clamp(c, vec2f(0.0), vec2f(511.0))) + vec2i(i32(k % 4u), i32(k / 4u)) * 512, 0).x; return vec2f(max(z - q.z, 0.0) * 520.0, 1.0);
}
fn amb(e: Env, N: vec3<f32>) -> vec3<f32> { let u = N.y; return mix((*e)[30].xyz, select((*e)[31].xyz, (*e)[29].xyz, u > 0.0), u * u * 0.75 + 0.1); }
// rgb = lumière sortante, a = part ambiante (pour n'appliquer l'occlusion écran qu'à elle)
fn shade(e: Env, alb: vec3<f32>, N: vec3<f32>, V: vec3<f32>, rough: f32, f0: f32, ao: f32, trans: f32, sh: f32, emis: vec3<f32>) -> vec4<f32> {
  let L = (*e)[25].xyz; let K = (*e)[26].xyz * sh; let nl = dot(N, L);
  let wrap = sat((nl + 0.25 * trans) / (1.0 + 0.25 * trans));
  let TT = alb * vec3f(0.44, 0.70, 0.18) * trans; let rf = 1.0 - 0.42 * trans; // feuille : 42 % de la lumière traverse, verdie
  var dir = alb * rf / PI * K * wrap; dir += TT * (sat(-nl) + 0.35 * pow(sat(dot(V, -normalize(L + N * 0.35))), 5.0)) * K / PI;
  dir += K * ggx(N, V, L, max(rough, 0.45 * trans), f0) * (1.0 - 0.55 * trans);
  let R = reflect(-V, N); let fr = f0 + (1.0 - f0) * pow(1.0 - sat(dot(N, V)), 5.0) * (1.0 - rough) * (1.0 - rough);
  let am = (alb * rf * amb(e, N) + amb(e, R) * fr * 0.9 * mix(1.0, 0.30 * ao, trans)) * ao + TT * amb(e, -N) * mix(ao, 1.0, 0.35) * 1.5;
  let c = dir + am + emis; return vec4f(c, sat(lum(am) / max(lum(c), 1e-5)));
}
// Ombre lointaine : hauteur sous laquelle un point est caché du soleil (x : relief, y : canopée)
fn farShadow(t: texture_2d<f32>, s: sampler, p: vec3<f32>, nearK: f32) -> f32 {
  let v = textureSampleLevel(t, s, muv(p.xz), 0.0); let a = smoothstep(-1.5, 5.0, p.y - v.x);
  let b = smoothstep(-7.0, 2.0, p.y - v.y); return a * mix(mix(0.2, 1.0, b), 1.0, nearK);
}
fn pcf(t: texture_depth_2d, s: sampler_comparison, m: mat4x4<f32>, p: vec3<f32>, r: f32, n: i32, ang: f32) -> f32 {
  let q = m * vec4f(p, 1.0); let uv = vec2f(q.x * 0.5 + 0.5, 0.5 - q.y * 0.5); var a = 0.0;
  for (var i = 0; i < n; i++) { let rr = sqrt((f32(i) + 0.5) / f32(n)) * r; let th = f32(i) * 2.39996 + ang; a += textureSampleCompareLevel(t, s, uv + vec2f(cos(th), sin(th)) * rr, q.z); }
  return a / f32(n);
}
fn shadowAt(e: Env, s0: texture_depth_2d, s0_s: sampler_comparison, s1: texture_depth_2d, s1_s: sampler_comparison, fs: texture_2d<f32>, fs_s: sampler, p: vec3<f32>, N: vec3<f32>, fc: vec2<f32>) -> f32 {
  let d = distance(p, (*e)[24].xyz); let sp = (*e)[38]; let ang = ign(fc, (*e)[36].z) * 6.2831; let k1 = smoothstep(sp.y * 0.95, sp.y * 0.75, d);
  var s = farShadow(fs, fs_s, p, k1); if (s < 0.003) { return s; }
  if (d < sp.x * 0.95) { let a = pcf(s0, s0_s, eM(e, 16u), p + N * 0.035, 0.0011, 8, ang); let b = smoothstep(sp.x * 0.8, sp.x * 0.95, d); s *= mix(a, 1.0, b); if (b > 0.0) { s *= mix(1.0, pcf(s1, s1_s, eM(e, 20u), p + N * 0.15, 0.0007, 6, ang), b); } }
  else if (d < sp.y * 0.95) { s *= mix(1.0, pcf(s1, s1_s, eM(e, 20u), p + N * 0.15, 0.0007, 6, ang), k1); }
  return s;
}
// Onde lumineuse déclenchée par un passage : anneaux qui s'éloignent en s'éteignant
fn touchWave(e: Env, p: vec2<f32>, lag: f32) -> f32 {
  var g = 0.0; let t = (*e)[24].w;
  for (var i = 40u; i < 56u; i++) { let q = (*e)[i]; let a = t - q.z; if (a < 0.0 || a > 7.0) { continue; } let d = distance(p, q.xy) + lag; let x = d - a * 4.2; g += q.w * exp(-x * x * select(0.9, 0.12, x < 0.0)) * exp(-a * 0.55); }
  return g;
}
var<private> gVel: vec3<f32>; // vitesse due au vent, laissée par le dernier sommet calculé
fn getVel() -> vec3<f32> { return gVel; }
fn windV(e: Env, w: vec3<f32>, bend: f32, fl: f32, fp: f32, ph: f32) { let t = (*e)[24].w; let W = (*e)[33]; let v = (W.xy * 0.85 * cos(t * 1.7 + ph) + vec2f(-W.y, W.x) * 0.69 * cos(t * 2.3 + ph * 1.7)) * w.z * bend; gVel = vec3f(v.x, 0.0, v.y) + vec3f(4.3 * cos(t * 4.3 + fp), 3.99 * cos(t * 5.7 + fp * 1.7), -3.9 * sin(t * 3.9 + fp)) * fl; }
fn wind(e: Env, p: vec2<f32>, ph: f32) -> vec3<f32> { // déplacement (x, z) et rafale
  let w = (*e)[33]; let t = (*e)[24].w; let g = fb(p * 0.02 - w.xy * t * 0.22, 2); let k = w.z * (0.35 + 1.3 * g);
  return vec3f(w.xy * k * (0.36 + 0.5 * sin(t * 1.7 + ph)) + vec2f(-w.y, w.x) * k * 0.3 * sin(t * 2.3 + ph * 1.7), k);
}
`);
