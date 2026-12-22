// Ciel : heure, atmosphère, nuages en panorama amorti, lune, arche de débris, étoiles.
import * as THREE from 'three';
import { Fn, instanceIndex, storageTexture, uniform, texture, texture3D } from 'three/tsl';
import { G, T, wf, lib } from './gpu.js';
import { E, I, setE, eAttr } from './common.js';

const PW = 4096, PH = 1024, SLICES = 64;
const RAY = [5.0e-6, 12.2e-6, 27e-6], MIE = 9e-6, HR = 8500, HM = 1700, RP = 5.2e6, RA = 5.27e6;
const LUNE_R = 0.0105; // rayon apparent (rad)
const luneDir = new THREE.Vector3(0, 1, 0);

// Même intégrale côté JS (couleur ambiante) et côté WGSL (panorama).
function atmo(dir, sun, E0) {
  const o = [0, RP + 60, 0], hit = (d) => { const b = o[1] * d[1], c = o[1] * o[1] - RA * RA, q = b * b - c; return -b + Math.sqrt(q); };
  const n = 14, L = hit(dir), out = [0, 0, 0]; let dr = 0, dm = 0; const mu = dir[0] * sun[0] + dir[1] * sun[1] + dir[2] * sun[2];
  const pr = 0.0597 * (1 + mu * mu), pm = 0.0398 * Math.pow(1 + 0.5625 - 1.5 * mu, -1.5) * (1 - 0.5625) * 2;
  let t0 = 0;
  for (let i = 0; i < n; i++) {
    const t1 = L * Math.pow((i + 1) / n, 2.2), dt = t1 - t0, t = (t0 + t1) / 2; t0 = t1;
    const p = [dir[0] * t, o[1] + dir[1] * t, dir[2] * t], r = Math.hypot(...p), h = Math.max(0, r - RP), a = Math.exp(-h / HR) * dt, b = Math.exp(-h / HM) * dt; dr += a; dm += b;
    const c = (p[0] * sun[0] + p[1] * sun[1] + p[2] * sun[2]) / r, ch = chap(c), oz = ozo(c), sr = HR * Math.exp(-h / HR) * ch, sm = HM * Math.exp(-h / HM) * ch;
    for (let k = 0; k < 3; k++) { const tr = Math.exp(-(RAY[k] * (dr + sr) + MIE * 1.1 * (dm + sm) + OZO[k] * oz)); out[k] += E0[k] * tr * (RAY[k] * a * (pr + 0.040) + MIE * b * (pm + 0.02)); }
  }
  return out;
}
const chap = (c) => { const x = Math.max(c, -0.2), z = (Math.acos(Math.max(x, 0)) * 180) / Math.PI; return Math.min(60, 1 / Math.max(0.016, x + 0.15 * Math.pow(93.885 - z, -1.253))) * (x < 0 ? Math.exp(-x * 26) : 1); };
// ozone : absorbe surtout le vert ; sans lui le couchant tire au jaune-vert
const OZO = [0.0098, 0.0282, 0.0013], ozo = (c) => 1 / Math.sqrt(Math.max(c, 0) ** 2 + 0.0078);
const sunTrans = (y) => { const ch = chap(y); return RAY.map((k, i) => Math.exp(-(k * HR * ch + MIE * 1.1 * HM * ch + OZO[i] * ozo(y)))); };

lib(/* wgsl */`
const RAY = vec3f(5.0e-6, 12.2e-6, 27e-6); const MIE = 9e-6; const HR = 8500.0; const HM = 1700.0; const RP = 5.2e6; const RA = 5.27e6;
fn chapm(c: f32) -> f32 { let x = max(c, -0.2); let z = degrees(acos(max(x, 0.0))); return min(60.0, 1.0 / max(0.016, x + 0.15 * pow(93.885 - z, -1.253))) * select(1.0, exp(-x * 26.0), x < 0.0); }
fn atmoT(y: f32, h: f32) -> vec3<f32> { let c = chapm(y); return exp(-(RAY * HR * exp(-h / HR) * c + MIE * 1.1 * HM * exp(-h / HM) * c + vec3f(0.0098, 0.0282, 0.0013) / sqrt(max(y, 0.0) * max(y, 0.0) + 0.0078))); }
fn atmo(d0: vec3<f32>, sun: vec3<f32>, E0: vec3<f32>, tmax: f32) -> array<vec3<f32>, 2> {
  let d = normalize(vec3f(d0.x, max(d0.y, 0.004), d0.z)); let oy = RP + 60.0; let b = oy * d.y; let L = min(tmax, -b + sqrt(b * b - oy * oy + RA * RA));
  let mu = dot(d, sun); let pr = 0.0597 * (1.0 + mu * mu); let pm = 0.0398 * pow(1.5625 - 1.5 * mu, -1.5) * 0.875; var o = vec3f(0.0); var dr = 0.0; var dm = 0.0; var t0 = 0.0;
  for (var i = 0; i < 14; i++) {
    let t1 = L * pow(f32(i + 1) / 14.0, 2.2); let dt = t1 - t0; let t = (t0 + t1) * 0.5; t0 = t1; let p = vec3f(0.0, oy, 0.0) + d * t; let r = length(p); let h = max(0.0, r - RP);
    let a = exp(-h / HR) * dt; let m = exp(-h / HM) * dt; dr += a; dm += m;
    o += E0 * exp(-(RAY * dr + MIE * 1.1 * dm)) * atmoT(dot(p, sun) / r, h) * (RAY * a * (pr + 0.040) + MIE * m * (pm + 0.02));
  }
  return array<vec3<f32>, 2>(o, exp(-(RAY * dr + MIE * 1.1 * dm)));
}
fn panoDir(uv: vec2<f32>) -> vec3<f32> { let a = uv.x * 2.0 * PI; let el = uv.y * uv.y * PI * 0.5; return vec3f(cos(el) * cos(a), sin(el), cos(el) * sin(a)); }
fn panoUV(d: vec3<f32>) -> vec2<f32> { let a = atan2(d.z, d.x) / (2.0 * PI); return vec2f(fract(a), clamp(sqrt(asin(clamp(d.y, 0.0, 1.0)) / (PI * 0.5)), 0.003, 0.997)); }
fn starL(d: vec3<f32>, m: f32, s: u32, cut: f32, w: f32) -> vec3<f32> { // une couche d'étoiles : peu de brillantes, beaucoup de faibles
  let q = d * m; let i = floor(q); let f = fract(q) - 0.5; let c = vec2i(i32(i.x) * 1024 + i32(i.y), i32(i.z)); let h = h2i(c, s); if (h < cut) { return vec3f(0.0); }
  let o = vec3f(h2i(c, s + 1u), h2i(c, s + 2u), h2i(c, s + 3u)) * 0.6 - 0.3; let v = f - o; let r2 = dot(v, v) - pow(dot(v, d), 2.0); let mg = h2i(c, s + 4u); let k = exp(-r2 * w) * min(9.0, 0.10 / pow(1.0 - mg * 0.995, 1.1));
  return k * mix(vec3f(1.0, 0.80, 0.62), vec3f(0.74, 0.86, 1.0), smoothstep(0.1, 0.7, h2i(c, s + 5u)));
}
fn stars(d: vec3<f32>) -> vec3<f32> {
  let ax = normalize(vec3f(0.55, 0.42, -0.72)); let lt = dot(d, ax); let gx = normalize(cross(ax, vec3f(0.0, 1.0, 0.0))); let gc = vec2f(atan2(dot(d, cross(ax, gx)), dot(d, gx)), lt); let n = fb(gc * 5.0 + 20.0, 5); let n2 = fb(gc * vec2f(11.0, 17.0) + 31.0, 5);
  let band = exp(-pow(lt * 4.2 + (n - 0.5) * 0.9, 2.0)); let dust = smoothstep(0.42, 0.66, n2 * 0.6 + n * 0.4 + 0.30 * exp(-pow(lt * 13.0 + (n - 0.5) * 2.4, 2.0)));
  let c = starL(d, 190.0, 9u, 0.975, 170.0) * 1.6 + starL(d, 330.0, 21u, 0.95 - 0.10 * band, 95.0) * 0.45;
  return c * (1.0 - 0.6 * dust * band) + band * (0.35 + 0.9 * n) * (1.0 - 0.85 * dust) * vec3f(0.030, 0.029, 0.029);
}
// Petite lune grise : mers sombres, cratères, relief au terminateur ; phase donnée par le soleil
fn lune(d: vec3<f32>, g: vec3<f32>, sun: vec3<f32>, R: f32) -> vec4<f32> {
  if (dot(d, g) < cos(R * 1.1)) { return vec4f(0.0); }
  let X = normalize(cross(vec3f(0.31, 0.9, 0.3), g)); let Y = cross(g, X); let p = vec2f(dot(d, X), dot(d, Y)) / sin(R); let r2 = dot(p, p); if (r2 > 1.0) { return vec4f(0.0); }
  var n = vec3f(p, sqrt(1.0 - r2)); let toS = normalize(vec3f(dot(sun, X), dot(sun, Y), -dot(sun, g))); let q = n.xy / (0.6 + 0.4 * n.z);
  var al = mix(0.50, 1.0, smoothstep(0.40, 0.58, fb(q * 1.7 + 4.0, 4))) * (0.8 + 0.4 * fb(q * 9.0, 3)); var t = vec2f(0.0);
  for (var k = 0; k < 3; k++) { let m = 3.0 * pow(2.1, f32(k)); let u = q * m + f32(k) * 7.3; let i = floor(u); for (var v = 0; v < 4; v++) { let c = i + vec2f(f32(v & 1), f32(v >> 1)) - step(fract(u), vec2f(0.5)); let ci = vec2i(c); let o = u - c - vec2f(h2i(ci, 71u), h2i(ci, 72u)); let rr = 0.12 + 0.24 * h2i(ci, 73u); let l = length(o) / rr; t += o / rr * smoothstep(1.35, 1.0, l) * smoothstep(0.35, 0.9, l) * 0.55; al *= 1.0 + 0.22 * smoothstep(1.7, 1.0, l) * smoothstep(0.7, 1.0, l); } }
  n = normalize(n + vec3f(t, 0.0)); let nl = max(dot(n, toS), 0.0);
  return vec4f(vec3f(1.0, 0.97, 0.92) * al * pow(nl, 0.6) + vec3f(0.004, 0.005, 0.006), smoothstep(1.0, 0.93, sqrt(r2)));
}
// Arche de débris : anneau mince vu depuis le sol, à trente degrés de latitude ; l'ombre de Velunor y ouvre une brèche qui glisse au fil de la nuit
fn arche(d: vec3<f32>, sun: vec3<f32>) -> vec4<f32> {
  let ax = normalize(vec3f(0.12, 0.55, 0.83)); let dn = dot(d, ax); if (dn > -0.02) { return vec4f(0.0); }
  let q = vec3f(0.0, 1.0, 0.0) - d * (ax.y / dn); let r = length(q); if (r < 1.62 || r > 2.02) { return vec4f(0.0); }
  let a = atan2(dot(q, vec3f(1.0, 0.0, 0.0)), dot(q, normalize(cross(ax, vec3f(1.0, 0.0, 0.0)))));
  var o = 0.62 * smoothstep(1.68, 1.70, r) * smoothstep(1.775, 1.755, r) * (0.55 + 0.45 * vn(vec2f(r * 210.0, 1.0))) + 0.34 * smoothstep(1.79, 1.80, r) * smoothstep(1.90, 1.87, r) * (0.4 + 0.6 * vn(vec2f(r * 120.0, 5.0))) + 0.05 * smoothstep(1.62, 1.70, r) * smoothstep(2.02, 1.9, r);
  o *= 0.80 + 0.40 * fb(vec2f(a * 9.0, r * 60.0), 3); let gz = h2i(vec2i(vec2f(a * 900.0, r * 900.0)), 61u); o *= 0.86 + 0.28 * gz;
  let s = dot(q, sun); let k = select(1.0, smoothstep(0.985, 1.05, length(q - sun * s)), s < 0.0);
  return vec4f(mix(vec3f(0.66, 0.58, 0.49), vec3f(0.60, 0.62, 0.64), vn(vec2f(r * 40.0, 2.0))) * k * 0.55, o);
}
`);

export function makeSky(renderer, seed = 7) {
  // Bruit 3D tuilable pour les nuages (Perlin-Worley)
  const n3 = new THREE.Storage3DTexture(128, 128, 128); n3.format = THREE.RGBAFormat; n3.type = THREE.UnsignedByteType; n3.minFilter = n3.magFilter = THREE.LinearFilter; n3.wrapS = n3.wrapT = n3.wrapR = THREE.RepeatWrapping; n3.generateMipmaps = false; G.tN3 = texture3D(n3);
  const mk3 = wf(/* wgsl */`fn mkNoise3(i: u32, o: texture_storage_3d<rgba8unorm, write>) -> void {
    let c = vec3u(i % 128u, (i / 128u) % 128u, i / 16384u); let p = vec3f(c) / 128.0;
    textureStore(o, c, vec4f(sat(wor(p, 4.0) * 0.625 + wor(p, 8.0) * 0.25 + wor(p, 16.0) * 0.125), wor(p, 10.0) * 0.6 + wor(p, 20.0) * 0.4, per(p, 4.0) * 0.5 + per(p, 8.0) * 0.3 + per(p, 16.0) * 0.2, 1.0));
  }`);
  renderer.compute(Fn(() => { mk3({ i: instanceIndex, o: storageTexture(n3) }); })().compute(128 * 128 * 128));

  const pano = [0, 1, 2].map(() => { const t = new THREE.StorageTexture(PW, PH); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; });
  T('tPanoA', pano[0]); T('tPanoB', pano[1]); G.uPanoK = uniform(0); const uSlice = uniform(0, 'uint'), uCT = uniform(0), uSeq = uniform(0), uKeep = uniform(0), pn = texture(pano[1]);
  const cloudCS = wf(/* wgsl */`fn panoCS(i: u32, sl: u32, ct: f32, e: ptr<storage, array<vec4<f32>>, read>, o: texture_storage_2d<rgba16float, write>, n3: texture_3d<f32>, n3_s: sampler, old: texture_2d<f32>, seq: f32, keep: f32) -> void {
    let k = i * ${SLICES}u + ((sl * 29u + (i / ${PW / SLICES}u) * 7u) % ${SLICES}u); let px = vec2u(k % ${PW}u, k / ${PW}u); let d = panoDir((vec2f(px) + fract(vec2f(0.5) + seq * vec2f(0.7549, 0.5698))) / vec2f(${PW}.0, ${PH}.0));
    let S = (*e)[27].xyz; let SC = (*e)[28].xyz; let A = atmo(d, S, SC, 1e9); let g = (*e)[35].xyz; let nightK = (*e)[27].w;
    var col = A[0] + atmo(d, g, vec3f(0.024, 0.028, 0.034) * nightK, 1e9)[0]; var tr = A[1];
    let vo = (*e)[39].y; if (vo > 0.0 && d.y > -0.05) { let w = d.xz / (d.y + 0.12); let q = vec3f(w * 0.09 + ct * 0.0004, 0.4); let nv = textureSampleLevel(n3, n3_s, q, 0.0).z * 0.6 + textureSampleLevel(n3, n3_s, q * 2.7, 0.0).z * 0.4; let v1 = sat(vo * (0.72 + 0.7 * nv)); let sg = sat(dot(d, S)); let lv = SC.y * atmoT(max(S.y, 0.0), 0.0).y * vec3f(0.95, 1.0, 1.06) * 0.17 * max(S.y + 0.04, 0.0) * (0.72 + 0.35 * nv + 0.35 * d.y + 1.6 * pow(sg, 6.0) * (1.0 - 0.5 * vo) + 5.0 * pow(sg, 60.0) * (1.0 - vo)) + vec3f(0.0035, 0.0040, 0.0048) * nightK * (0.4 + max(g.y, 0.0) + 1.5 * pow(sat(dot(d, g)), 8.0)) * (0.7 + 0.4 * nv); col = mix(col, lv + col * 0.3, v1); tr *= 1.0 - v1; }
    // nuages : couche entre 1300 et 2700 m
    let cov = (*e)[39].x; let t0 = 1300.0 / max(d.y, 0.02); let t1 = min(2700.0 / max(d.y, 0.02), t0 + 9000.0); var T1 = 1.0; var C = vec3f(0.0);
    if (d.y > 0.02) {
      let n = 56; let st = (t1 - t0) / f32(n); var t = t0 + st * fract(h2i(vec2i(px), 3u) + seq * 0.618); let mu = dot(d, S); let hg = 0.0796 * (0.75 * 0.75 / pow(1.0625 + 0.25 - 1.0 * mu * 1.0 + 0.0, 1.5) + 0.35 * 1.9 * pow(sat(mu), 40.0) * 6.0 + 0.55);
      let keyC = SC * (1.0 - 0.9 * vo) * atmoT(S.y, 1500.0) + vec3f(0.050, 0.052, 0.055) * nightK * 0.45; let L = select(g, S, S.y > -0.04); let aC = (*e)[29].xyz * 0.95 + (*e)[30].xyz * 0.35;
      for (var j = 0; j < n; j++) {
        let p = d * t; let h = (p.y - 1300.0) / 1400.0; let dn = cloudD(n3, n3_s, p, h, cov, ct);
        if (dn > 0.002) { var od = 0.0; for (var q = 1; q < 6; q++) { let s = p + L * (45.0 * f32(q * q) * 0.55); od += cloudD(n3, n3_s, s, (s.y - 1300.0) / 1400.0, cov, ct) * 45.0 * f32(q) * 0.75; }
          let li = max(exp(-od * 0.055), exp(-od * 0.012) * 0.28); let a = 1.0 - exp(-dn * st * 0.05); let c = keyC * li * hg * 3.6 + aC * (0.45 + 0.55 * sat(h)) * 0.50; C += T1 * a * c; T1 *= 1.0 - a; if (T1 < 0.01) { break; } }
        t += st;
      }
      let ap = exp(-t0 * 0.00006); C *= ap; T1 = mix(1.0, T1, ap); C = mix(C, C + col * (1.0 - T1) * (1.0 - ap), 1.0);
    }
    textureStore(o, px, mix(vec4f(col * T1 + C, lum(tr) * T1), textureLoad(old, px, 0), keep));
  }`);
  const passes = pano.map((t) => Fn(() => { cloudCS({ i: instanceIndex, sl: uSlice, ct: uCT, o: storageTexture(t), n3: G.tN3, old: pn, seq: uSeq, keep: uKeep }); })().compute((PW * PH) / SLICES));

  let write = 2, a = 0, b = 1, slice = 0, ct = 0; const u = uSlice;
  const state = { hour: 10, target: 10, speed: 24 / (20 * 60), t: 0, voile: null }; // un jour en 20 min ; voile : null = temps qu'il fait, sinon 0 (soleil franc) à 1 (ciel couvert)
  const v3 = new THREE.Vector3();
  state.sunAt = (h) => { const t = ((h - 6) / 24) * Math.PI * 2; return v3.set(Math.cos(t) * 0.92, Math.sin(t) * 0.9 + 0.02, 0.42 - 0.1 * Math.sin(t)).normalize(); };
  state.update = (dt, time) => {
    state.hour = (state.hour + state.speed * dt) % 24; state.t += state.speed * dt; const vo = state.voile ?? THREE.MathUtils.smoothstep(0.62 * Math.sin(state.t * 0.61 + seed * 1.7) + 0.5 * Math.sin(state.t * 0.23 + seed), 0.0, 0.85) * 0.95; state.vo = E[I.CLOUD * 4 + 1] = vo;
    const s = state.sunAt(state.hour), sy = s.y, night = THREE.MathUtils.smoothstep(-sy, -0.02, 0.17), E0 = [21, 19.6, 18];
    const st = sunTrans(sy), up = [0, 0, 0], hz = [0, 0, 0], sun = [s.x, s.y, s.z], mt = ((state.hour + 7) % 24) / 14 * Math.PI; // la lune se lève à 17 h et se couche à 7 h
    luneDir.set(Math.cos(mt) * 0.92, Math.sin(mt) * 0.86 + 0.03, 0.30).normalize(); const ml = night * THREE.MathUtils.smoothstep(luneDir.y, 0.0, 0.25), g = [luneDir.x, luneDir.y, luneDir.z], EG = [0.024 * ml, 0.028 * ml, 0.034 * ml];
    const add = (o, d, w) => { const c = atmo(d, sun, E0), c2 = night > 0.001 ? atmo(d, g, EG) : [0, 0, 0]; for (let k = 0; k < 3; k++) o[k] += (c[k] + c2[k]) * w; };
    add(up, [0, 1, 0], 0.4); for (let k = 0; k < 4; k++) { const t = k * 1.5708 + 0.4; add(up, [Math.cos(t) * 0.7, 0.714, Math.sin(t) * 0.7], 0.15); add(hz, [Math.cos(t) * 0.97, 0.243, Math.sin(t) * 0.97], 0.25); }
    for (let k = 0; k < 3; k++) { const c = E0[1] * st[1] * [0.95, 1, 1.06][k] * 0.17 * Math.max(0, sy + 0.04) + [0.0035, 0.0040, 0.0048][k] * night * (0.4 + Math.max(0, g[1])); up[k] += (c + up[k] * 0.3 - up[k]) * vo; hz[k] += (c * 0.8 + hz[k] * 0.3 - hz[k]) * vo; } // voile : le soleil passe dans le ciel
    const day = THREE.MathUtils.smoothstep(sy, -0.03, 0.05), key = day > 0.02 ? s : luneDir, amb = 1.5, nf = [0.0058 * night, 0.0070 * night, 0.0090 * night];
    const kc = day > 0.02 ? st.map((t, k) => E0[k] * t * 0.86 * day * (1 - 0.93 * vo)) : [0.098 * ml * (1 - 0.8 * vo), 0.106 * ml * (1 - 0.8 * vo), 0.120 * ml * (1 - 0.8 * vo)];
    setE(I.SUND, s.x, s.y, s.z, night); setE(I.SUNC, ...E0, 1); setE(I.KEYD, key.x, key.y, key.z, day); setE(I.KEYC, ...kc, 1);
    setE(I.AUP, ...up.map((c, k) => c * amb + nf[k]), 1); setE(I.AHZ, ...hz.map((c, k) => c * amb * 0.8 + nf[k]), 1);
    const ky = Math.max(0, key.y); setE(I.ADN, ...[0.11, 0.115, 0.06].map((r, k) => r * (kc[k] * ky * 0.32 + (up[k] + hz[k]) * 0.6) + nf[k] * 0.3), 1);
    setE(I.LUNE, luneDir.x, luneDir.y, luneDir.z, LUNE_R);
    const l = 0.21 * (kc[0] * (0.25 + ky) + up[0] * 3) + 0.72 * (kc[1] * (0.25 + ky) + up[1] * 3) + 0.07 * (kc[2] * (0.25 + ky) + up[2] * 3);
    state.exposure = 1.05 * Math.pow(Math.max(l, 0.0009), -0.8) * 2.45; state.exposure *= (1 - 0.57 * night) * (1 - 0.42 * Math.exp(-(((sy - 0.02) / 0.10) ** 2))); state.night = night; state.key = key.clone();
    // panorama : une tranche par image, puis échange avec fondu
    eAttr.needsUpdate = true; ct = time; u.value = slice; if (slice === 0) { uCT.value = ct; uSeq.value = (uSeq.value + 1) % 64; pn.value = pano[b]; }
    renderer.compute(passes[write]);
    G.uPanoK.value = Math.min(1, (slice + 1) / SLICES); G.tPanoA.value = pano[a]; G.tPanoB.value = pano[b];
    if (++slice === SLICES) { slice = 0; const old = a; a = b; b = write; write = old; }
  };
  state.settle = (time) => { slice = 0; for (let i = 0; i < SLICES * 8; i++) { uKeep.value = i < SLICES ? 0 : 0.7; state.update(0, time); } };
  return state;
}

lib(/* wgsl */`
fn h3(p: vec3<f32>, m: f32) -> vec3<f32> { let q = vec3u(vec3i(((p % m) + m) % m)); let a = hu(q.x + hu(q.y + hu(q.z + u32(m) * 131u))); return vec3f(f32(a & 1023u), f32((a >> 10u) & 1023u), f32((a >> 20u) & 1023u)) / 1023.0; }
fn wor(p: vec3<f32>, m: f32) -> f32 { let q = p * m; let i = floor(q); let f = fract(q); var d = 1.0; for (var z = -1; z < 2; z++) { for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let o = vec3f(f32(x), f32(y), f32(z)); let r = o + h3(i + o, m) - f; d = min(d, dot(r, r)); } } } return 1.0 - sqrt(d); }
fn per(p: vec3<f32>, m: f32) -> f32 { let q = p * m; let i = floor(q); let f = fract(q); let u = f * f * (3.0 - 2.0 * f); var s = 0.0; for (var k = 0; k < 8; k++) { let o = vec3f(f32(k & 1), f32((k >> 1) & 1), f32((k >> 2) & 1)); let w = mix(1.0 - u, u, o); s += w.x * w.y * w.z * dot(h3(i + o, m) * 2.0 - 1.0, f - o); } return s * 0.9 + 0.5; }
fn cloudD(t: texture_3d<f32>, s: sampler, p: vec3<f32>, h: f32, cov: f32, ct: f32) -> f32 {
  if (h < 0.0 || h > 1.0) { return 0.0; }
  let w = p.xz + vec2f(ct * 7.0, ct * 3.0) + h * 260.0; let c2 = textureSampleLevel(t, s, vec3f(w / 14000.0, 0.31), 0.0).z; let ty = textureSampleLevel(t, s, vec3f(w / 23000.0, 0.77), 0.0).z;
  let base = textureSampleLevel(t, s, vec3f(w.x, p.y * 1.4, w.y) / 3300.0, 0.0); let top = mix(0.35, 1.0, smoothstep(0.4, 0.62, ty));
  let prof = smoothstep(0.0, 0.1, h) * smoothstep(top, top * 0.35, h); var d = (base.x * 0.62 + base.z * 0.38) * prof - (1.0 - cov) - (0.52 - c2) * 1.1; if (d <= 0.0) { return 0.0; }
  let det = textureSampleLevel(t, s, vec3f(w.x + ct * 4.0, p.y, w.y) / 760.0, 0.0).y; d -= (1.0 - det) * 0.2 * (1.0 - sat(d * 2.0)); return sat(d * 2.6);
}
fn skyCol(e: Env, d: vec3<f32>, pa: texture_2d<f32>, pa_s: sampler, pb: texture_2d<f32>, k: f32) -> vec4<f32> { let u = panoUV(d); return mix(textureSampleLevel(pa, pa_s, u, 0.0), textureSampleLevel(pb, pa_s, u, 0.0), k); }
fn skyFull(e: Env, d: vec3<f32>, pa: texture_2d<f32>, pa_s: sampler, pb: texture_2d<f32>, k: f32) -> vec3<f32> {
  let P = skyCol(e, d, pa, pa_s, pb, k); let S = (*e)[27]; let g = (*e)[35]; let G1 = lune(d, g.xyz, S.xyz, g.w); let A1 = arche(d, S.xyz);
  var sp = stars(d) * 0.11 * S.w * smoothstep(0.01, 0.30, d.y); sp = mix(sp, A1.xyz * mix(0.25, 0.075, S.w), A1.w * mix(0.10, 1.0, S.w)); let sd = dot(d, S.xyz); sp += vec3f(1.0, 0.9, 0.75) * smoothstep(0.99994, 0.99997, sd) * 900.0 * atmoT(max(S.y, 0.0), 0.0);
  sp = mix(sp, G1.xyz * mix(2.2, 0.75, S.w), G1.w); return P.xyz + sp * P.w * mix(1.0, smoothstep(0.35, 0.95, P.w), S.w);
}
`);
