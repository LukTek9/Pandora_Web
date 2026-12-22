// Ciel : heure, atmosphère, nuages en panorama amorti, géante gazeuse à anneaux, étoiles.
import * as THREE from 'three';
import { Fn, instanceIndex, storageTexture, uniform, texture, texture3D } from 'three/tsl';
import { G, T, wf, lib } from './gpu.js';
import { E, I, setE, eAttr } from './common.js';

const PW = 4096, PH = 1024, SLICES = 64;
const RAY = [5.0e-6, 12.2e-6, 27e-6], MIE = 9e-6, HR = 8500, HM = 1700, RP = 5.2e6, RA = 5.27e6;
export const GIANT_R = 0.205; // rayon apparent (rad)
export const giantDir = new THREE.Vector3(Math.cos(0.62) * Math.cos(-0.9), Math.sin(0.62), Math.cos(0.62) * Math.sin(-0.9)).normalize();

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
fn stars(d: vec3<f32>) -> vec3<f32> {
  var c = vec3f(0.0); let q = d * 210.0; let i = floor(q); let f = fract(q) - 0.5; let h = h2i(vec2i(i32(i.x) * 512 + i32(i.y), i32(i.z)), 9u);
  if (h > 0.965) { let o = vec3f(h1(h * 91.0), h1(h * 47.0), h1(h * 23.0)) * 0.5 - 0.25; let k = exp(-dot(f - o, f - o) * 130.0) * pow(h1(h * 7.7), 5.0) * 7.0; c += k * mix(vec3f(1.0, 0.75, 0.5), vec3f(0.6, 0.8, 1.0), h1(h * 311.0)); }
  let band = exp(-pow(dot(d, normalize(vec3f(0.5, 0.45, -0.74))) * 3.4, 2.0)); let n = fb(vec2f(d.x * 6.0 + d.y * 3.0, d.z * 6.0 - d.y * 5.0), 5);
  return c * (0.5 + band) + band * smoothstep(0.35, 0.8, n) * vec3f(0.05, 0.07, 0.085);
}
// Géante gazeuse : bandes cisaillées ocre et jade, tempêtes, terminateur, anneaux
fn giant(d: vec3<f32>, g: vec3<f32>, sun: vec3<f32>, R: f32) -> vec4<f32> {
  let up = normalize(vec3f(0.32, 0.9, 0.2)); let X = normalize(cross(up, g)); let Y = cross(g, X); let dz = dot(d, g); if (dz < 0.6) { return vec4f(0.0); }
  let p = vec2f(dot(d, X), dot(d, Y)) / (dz * tan(R)); let r2 = dot(p, p); var c = vec3f(0.0); var a = 0.0;
  let ax = normalize(vec3f(0.18, 0.93, 0.32)); let toS = normalize(vec3f(dot(sun, X), dot(sun, Y), -dot(sun, g)));
  let fw = 0.004;
  if (r2 < 1.0) {
    let n = vec3f(p, sqrt(1.0 - r2)); let lat = asin(clamp(dot(n, ax), -1.0, 1.0)); let e1 = normalize(cross(ax, vec3f(0.0, 0.0, 1.0))); let e2 = cross(ax, e1); let lon = atan2(dot(n, e2), dot(n, e1));
    let w = fb(vec2f(lon * 3.0 + lat * 5.0, lat * 13.0), 4) - 0.5; let l2 = lat + w * 0.055 + 0.014 * sin(lon * 11.0 + lat * 40.0);
    let b1 = fb(vec2f(l2 * 9.0, 3.1), 3); let b2 = fb(vec2f(l2 * 34.0 + w * 2.0, lon * 0.7), 3);
    c = mix(vec3f(0.63, 0.40, 0.19), vec3f(0.88, 0.76, 0.52), smoothstep(0.3, 0.7, b1)); c = mix(c, vec3f(0.24, 0.47, 0.38), smoothstep(0.5, 0.72, fb(vec2f(l2 * 6.0 + 9.0, 7.7), 2)) * 0.85); c *= 0.72 + 0.55 * b2;
    let sp = vec2f(lon - 0.5, (lat + 0.33) * 2.1); let sd = length(sp); c = mix(c, vec3f(0.75, 0.28, 0.13) * (0.7 + 0.5 * vn(vec2f(sd * 40.0, atan2(sp.y, sp.x) * 2.0))), smoothstep(0.24, 0.16, sd) * 0.8);
    let nl = dot(n, toS); let lit = smoothstep(-0.12, 0.35, nl) * (0.35 + 0.65 * max(nl, 0.0)); c = c * lit * pow(n.z, 0.35) + vec3f(0.02, 0.05, 0.05) * pow(1.0 - n.z, 3.0) * smoothstep(-0.4, 0.3, nl);
    a = smoothstep(1.0, 1.0 - fw * 3.0, sqrt(r2));
    let ringLat = dot(n, ax); let sh = dot(toS, ax); if (abs(sh) > 0.02) { let t = -ringLat / sh; if (t > 0.0) { let h = n + toS * t; let rr = length(h); c *= 1.0 - 0.6 * smoothstep(1.35, 1.42, rr) * smoothstep(2.3, 2.2, rr) * vn(vec2f(rr * 26.0, 0.0)); } }
  }
  if (abs(ax.z) > 0.01) { // plan des anneaux
    let z = -(p.x * ax.x + p.y * ax.y) / ax.z; let q = vec3f(p, z); let rr = length(q);
    if (rr > 1.3 && rr < 2.35 && (r2 > 1.0 || z > 0.0)) {
      let dn = (0.25 + 0.75 * vn(vec2f(rr * 17.0, 1.0))) * (0.55 + 0.45 * vn(vec2f(rr * 46.0, 5.0))) * smoothstep(1.3, 1.42, rr) * smoothstep(2.35, 2.2, rr) * (1.0 - 0.9 * smoothstep(0.025, 0.012, abs(rr - 1.93)));
      let sp2 = q - toS * dot(q, toS); let inSh = select(1.0, smoothstep(0.96, 1.03, length(sp2)), dot(q, toS) < 0.0); let rc = mix(vec3f(0.72, 0.62, 0.46), vec3f(0.45, 0.58, 0.52), vn(vec2f(rr * 9.0, 2.0))) * 0.75 * inSh;
      let ra = dn * 0.85; c = mix(c, rc, ra * select(1.0, 0.9, r2 < 1.0)); a = max(a, ra);
    }
  }
  return vec4f(c, a);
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
    var col = A[0] + atmo(d, g, vec3f(0.055, 0.075, 0.07) * nightK, 1e9)[0]; var tr = A[1];
    let vo = (*e)[39].y; if (vo > 0.0 && d.y > -0.05) { let w = d.xz / (d.y + 0.12); let q = vec3f(w * 0.09 + ct * 0.0004, 0.4); let nv = textureSampleLevel(n3, n3_s, q, 0.0).z * 0.6 + textureSampleLevel(n3, n3_s, q * 2.7, 0.0).z * 0.4; let v1 = sat(vo * (0.72 + 0.7 * nv)); let sg = sat(dot(d, S)); let lv = SC.y * atmoT(max(S.y, 0.0), 0.0).y * vec3f(0.95, 1.0, 1.06) * 0.17 * max(S.y + 0.04, 0.0) * (0.72 + 0.35 * nv + 0.35 * d.y + 1.6 * pow(sg, 6.0) * (1.0 - 0.5 * vo) + 5.0 * pow(sg, 60.0) * (1.0 - vo)); col = mix(col, lv + col * 0.3, v1); tr *= 1.0 - v1; }
    // nuages : couche entre 1300 et 2700 m
    let cov = (*e)[39].x; let t0 = 1300.0 / max(d.y, 0.02); let t1 = min(2700.0 / max(d.y, 0.02), t0 + 9000.0); var T1 = 1.0; var C = vec3f(0.0);
    if (d.y > 0.02) {
      let n = 56; let st = (t1 - t0) / f32(n); var t = t0 + st * fract(h2i(vec2i(px), 3u) + seq * 0.618); let mu = dot(d, S); let hg = 0.0796 * (0.75 * 0.75 / pow(1.0625 + 0.25 - 1.0 * mu * 1.0 + 0.0, 1.5) + 0.35 * 1.9 * pow(sat(mu), 40.0) * 6.0 + 0.55);
      let keyC = SC * (1.0 - 0.9 * vo) * atmoT(S.y, 1500.0) + vec3f(0.05, 0.07, 0.065) * nightK * 0.6; let L = select(g, S, S.y > -0.04); let aC = (*e)[29].xyz * 0.95 + (*e)[30].xyz * 0.35;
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
    const st = sunTrans(sy), up = [0, 0, 0], hz = [0, 0, 0], sun = [s.x, s.y, s.z], g = [giantDir.x, giantDir.y, giantDir.z], EG = [0.055 * night, 0.075 * night, 0.07 * night];
    const add = (o, d, w) => { const c = atmo(d, sun, E0), c2 = night > 0.001 ? atmo(d, g, EG) : [0, 0, 0]; for (let k = 0; k < 3; k++) o[k] += (c[k] + c2[k]) * w; };
    add(up, [0, 1, 0], 0.4); for (let k = 0; k < 4; k++) { const t = k * 1.5708 + 0.4; add(up, [Math.cos(t) * 0.7, 0.714, Math.sin(t) * 0.7], 0.15); add(hz, [Math.cos(t) * 0.97, 0.243, Math.sin(t) * 0.97], 0.25); }
    for (let k = 0; k < 3; k++) { const c = E0[1] * st[1] * [0.95, 1, 1.06][k] * 0.17 * Math.max(0, sy + 0.04); up[k] += (c + up[k] * 0.3 - up[k]) * vo; hz[k] += (c * 0.8 + hz[k] * 0.3 - hz[k]) * vo; } // voile : le soleil passe dans le ciel
    const day = THREE.MathUtils.smoothstep(sy, -0.03, 0.05), key = day > 0.02 ? s : giantDir, amb = 1.5, nf = [0.0028 * night, 0.0058 * night, 0.0088 * night];
    const kc = day > 0.02 ? st.map((t, k) => E0[k] * t * 0.86 * day * (1 - 0.93 * vo)) : [0.080 * night, 0.108 * night, 0.125 * night];
    setE(I.SUND, s.x, s.y, s.z, night); setE(I.SUNC, ...E0, 1); setE(I.KEYD, key.x, key.y, key.z, day); setE(I.KEYC, ...kc, 1);
    setE(I.AUP, ...up.map((c, k) => c * amb + nf[k]), 1); setE(I.AHZ, ...hz.map((c, k) => c * amb * 0.8 + nf[k]), 1);
    const ky = Math.max(0, key.y); setE(I.ADN, ...[0.11, 0.115, 0.06].map((r, k) => r * (kc[k] * ky * 0.32 + (up[k] + hz[k]) * 0.6) + nf[k] * 0.3), 1);
    setE(I.GIANT, giantDir.x, giantDir.y, giantDir.z, GIANT_R);
    const l = 0.21 * (kc[0] * (0.25 + ky) + up[0] * 3) + 0.72 * (kc[1] * (0.25 + ky) + up[1] * 3) + 0.07 * (kc[2] * (0.25 + ky) + up[2] * 3);
    state.exposure = 1.05 * Math.pow(Math.max(l, 0.0009), -0.8) * 2.45; state.exposure *= (1 - 0.4 * night) * (1 - 0.42 * Math.exp(-(((sy - 0.02) / 0.10) ** 2))); state.night = night; state.key = key.clone();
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
  let P = skyCol(e, d, pa, pa_s, pb, k); let S = (*e)[27]; let g = (*e)[35]; let G1 = giant(d, g.xyz, S.xyz, g.w);
  var sp = stars(d) * 0.13 * S.w; let sd = dot(d, S.xyz); sp += vec3f(1.0, 0.9, 0.75) * smoothstep(0.99994, 0.99997, sd) * 900.0 * atmoT(max(S.y, 0.0), 0.0);
  sp = mix(sp, G1.xyz * mix(1.5, 0.26, S.w), G1.w); return P.xyz + sp * P.w;
}
`);
