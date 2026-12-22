// Surface d'eau unique (mer, lacs, rivières) : hauteur et vitesse lues dans les cartes, réfraction, reflets écran, écume.
import * as THREE from 'three';
import { Fn, attribute, instanceIndex, storage, varyingProperty, vec4 } from 'three/tsl';
import { G, fragCoord, wf, lib } from './gpu.js';

lib(/* wgsl */`
fn seaK(w: f32) -> f32 { return smoothstep(0.35, 0.02, w); }
fn swell(p: vec2<f32>, t: f32) -> vec3<f32> { // hauteur et pente
  var h = 0.0; var g = vec2f(0.0); let D = array<vec4<f32>, 5>(vec4f(0.83, 0.56, 0.085, 0.34), vec4f(0.99, 0.12, 0.145, 0.17), vec4f(0.35, 0.94, 0.21, 0.10), vec4f(0.90, -0.43, 0.33, 0.055), vec4f(0.55, 0.83, 0.55, 0.03));
  for (var i = 0; i < 5; i++) { let d = D[i]; let a = dot(d.xy, p) * d.z - t * sqrt(4.2 * d.z); let s = sin(a); h += d.w * (s + 0.25 * (s * s)); g += d.xy * d.z * d.w * cos(a) * (1.0 + 0.5 * s); } return vec3f(h, g);
}
// Déferlantes : deux trains de vagues avancent vers la profondeur nulle ; x = hauteur, y = écume fraîche puis dissoute
fn brk(dep: f32, p: vec2<f32>, t: f32) -> vec2<f32> {
  var h = 0.0; var f = 0.0; if (dep > 3.2) { return vec2f(0.0); } let o = vn(p * 0.017) * 1.7 + vn(p * 0.07) * 0.25;
  for (var i = 0; i < 2; i++) { let ph = fract(t / 9.0 + f32(i) * 0.5 + o); let x = dep - 1.9 * pow(1.0 - ph, 1.25) + 0.05; let A = smoothstep(0.0, 0.4, ph) * smoothstep(1.0, 0.86, ph); h += A * 0.34 * exp(-x * x * select(5.0, 34.0, x < 0.0)); f = max(f, smoothstep(0.30, 0.55, ph) * smoothstep(1.0, 0.9, ph) * select(exp(-x * 2.4), exp(-x * x * 160.0), x < 0.0)); }
  return vec2f(h, f);
}
// Réseau de bulles : distance au bord de la cellule la plus proche (0 sur le fil d'écume)
fn bulles(q: vec2<f32>) -> f32 { let i = vec2i(floor(q)); let f = fract(q); var a = 9.0; var b = 9.0;
  for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let o = vec2i(x, y); let r = vec2f(o) + vec2f(h2i(i + o, 71u), h2i(i + o, 72u)) - f; let d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) { b = d; } } } return sqrt(b) - sqrt(a); }
`);

export function makeWater(renderer, terrain, world) {
  const mesh = terrain.water, m = new THREE.NodeMaterial(), vP = varyingProperty('vec3', 'vWP');
  const surf = wf(/* wgsl */`fn waterY(p: vec2<f32>, tW: texture_2d<f32>, tH: texture_2d<f32>, e: ptr<storage, array<vec4<f32>>, read>) -> f32 {
    let w = hAt(tW, p); let g = hAt(tH, p); let k = seaK(w) * smoothstep(0.0, 6.0, w - g) * smoothstep(1800.0, 700.0, distance(p, (*e)[24].xz)); return w + select(0.0, swell(p, (*e)[24].w).x * k, k > 0.0) + seaK(w) * brk(max(w - g, 0.0), p, (*e)[24].w).x; }`);
  m.vertexNode = Fn(() => { const xz = G.gridPos({ gp: attribute('gp', 'vec2'), nd: terrain.wnodes.element(instanceIndex) }).toVar(); vP.assign(vec4(xz.x, surf({ p: xz }), xz.y, 1).xyz); return G.vp({ p: vP }); })();
  m.fragmentNode = wf(/* wgsl */`fn waterFS(p: vec3<f32>, fc: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>, tW: texture_2d<f32>, tH: texture_2d<f32>, tFlow: texture_2d<f32>, tBioA: texture_2d<f32>, tBioA_s: sampler, tC0: texture_2d<f32>, tC0_s: sampler, tD0: texture_depth_2d, tWave: texture_2d<f32>, tWave_s: sampler, tRip: texture_2d<f32>, tRip_s: sampler,
    tPanoA: texture_2d<f32>, tPanoA_s: sampler, tPanoB: texture_2d<f32>, uPanoK: f32, tFar: texture_2d<f32>, tFar_s: sampler, tS0: texture_depth_2d, tS0_c: sampler_comparison, tS1: texture_depth_2d, tS1_c: sampler_comparison) -> vec4<f32> {
    let px = vec2i(fc.xy); let d0 = textureLoad(tD0, px, 0); let cam = (*e)[24].xyz; let t = (*e)[24].w; let R = (*e)[32]; let dist = distance(p, cam); let V = (cam - p) / dist; let dxw = dpdx(p); let dyw = dpdy(p);
    let g = hAt(tH, p.xz); let w = hAt(tW, p.xz); if (d0 > fc.z || g > w + 0.25) { discard; }
    let uv = muv(p.xz); let fl = textureSampleLevel(tFlow, tBioA_s, uv, 0.0); let bio = textureSampleLevel(tBioA, tBioA_s, uv, 0.0); let dep = max(w - g, 0.0);
    var vel = (fl.xy * 2.0 - 1.0 - 0.0039) * 6.0; let sp = length(vel); let riv = smoothstep(0.1, 0.4, sp); let sea = seaK(w) * (1.0 - riv); let face = normalize(cross(dyw, dxw)); let steep = smoothstep(0.75, 0.35, abs(face.y)) * (1.0 - sea);
    if (abs(face.y) < 0.7 && fl.w < 0.30) { discard; } // saut de niveau à sec, hors du lit
    // rides : deux phases déplacées par le courant, ou vent sur l'eau calme
    let ph = fract(t * 0.4 + vn(p.xz * 0.25)); let ph2 = fract(ph + 0.5); let k = abs(ph * 2.0 - 1.0); let dr = select(vec2f(0.18, 0.11), vel * 0.7, riv > 0.01) ; let sc = mix(0.085, 0.24, riv);
    let dU = dxw.xz * sc; let dV = dyw.xz * sc; let qa = (p.xz - dr * ph * 2.5) * sc; let qb = (p.xz - dr * ph2 * 2.5) * sc + 0.37; let r1 = mix(textureSampleGrad(tWave, tWave_s, qa, dU, dV), textureSampleGrad(tWave, tWave_s, qb, dU, dV), k).xyz * 2.0 - 1.0;
    let qc = (p.xz + (*e)[33].xy * t * 0.35) * 0.031; let r2 = textureSampleGrad(tWave, tWave_s, qc, dxw.xz * 0.031, dyw.xz * 0.031).xyz * 2.0 - 1.0; let gust = 0.35 + 0.9 * fb(p.xz * 0.012 - (*e)[33].xy * t * 0.03, 2);
    let am = mix(1.0, 0.45, smoothstep(250.0, 2200.0, dist)) * mix(mix(0.075, 0.16, sea) * gust, 0.10 + 0.15 * smoothstep(0.5, 4.0, sp), riv); let r3 = textureSampleGrad(tWave, tWave_s, qa * 4.3 + 0.21, dU * 4.3, dV * 4.3).xy * 2.0 - 1.0; var sl = (r1.xy * 0.8 + r3 * 0.55 * smoothstep(60.0, 12.0, dist) + r2.xy * (0.35 + sea * 0.6)) * am;
    if (sea > 0.0) { sl += swell(p.xz, t).yz * smoothstep(0.0, 6.0, dep) * sea; }
    let tr = torus(p.xz, (*e)[34].xz, 40.0); if (tr.z > 0.0) { let o = 1.0 / ${512}.0; let a = textureSampleLevel(tRip, tRip_s, tr.xy, 0.0).x; let hx = textureSampleLevel(tRip, tRip_s, tr.xy + vec2f(o, 0.0), 0.0).x - a; let hz = textureSampleLevel(tRip, tRip_s, tr.xy + vec2f(0.0, o), 0.0).x - a; sl += vec2f(hx, hz) * 6.0 * tr.z; }
    { let jr = vec2f(ign(fc.xy, (*e)[36].z), ign(fc.yx + 31.7, (*e)[36].z + 9.0)) - 0.5; sl += jr * mix(0.004, 0.03, smoothstep(6.0, 60.0, dist)); }
    let gg = vec2f(hAt(tH, p.xz + vec2f(3.0, 0.0)) - hAt(tH, p.xz - vec2f(3.0, 0.0)), hAt(tH, p.xz + vec2f(0.0, 3.0)) - hAt(tH, p.xz - vec2f(0.0, 3.0))) / 6.0; if (sea > 0.0 && dep < 3.0) { sl -= gg * clamp((brk(dep + 0.05, p.xz, t).x - brk(dep - 0.05, p.xz, t).x) * 10.0, -1.5, 2.5) * sea; } // rides plus fines que le pixel
    var base = vec3f(0.0, 1.0, 0.0); if (sea < 0.5) { // pente lue dans la carte : la normale du triangle dessinait des facettes ; elle ne sert que dans les chutes
      let gw = vec2f(hAt(tW, p.xz + vec2f(2.0, 0.0)) - hAt(tW, p.xz - vec2f(2.0, 0.0)), hAt(tW, p.xz + vec2f(0.0, 2.0)) - hAt(tW, p.xz - vec2f(0.0, 2.0))) * 0.25; base = normalize(mix(vec3f(-gw.x, 1.0, -gw.y) / max(1.0, length(gw) * 2.0), face * sign(face.y + 1e-5), steep)); }
     let up = V.y > 0.0 || (*e)[57].x < 0.5; var N = normalize(base + vec3f(-sl.x, 0.0, -sl.y)); let Nv = select(-N, N, dot(N, V) > 0.0);
    // réfraction : fond déplacé, rejeté s'il est devant la surface
    let su = fc.xy * R.zw; let zS = linZ(fc.z); let off = (eM(e, 0u) * vec4f(N.x, 0.0, N.z, 0.0)).xy * vec2f(1.0, -1.0) * 0.16 * min(dep, 1.5) / max(zS, 1.2); var ru = clamp(su + off, vec2f(0.001), vec2f(0.999)); var rd = textureLoad(tD0, vec2i(ru * R.xy), 0); if (rd > fc.z) { ru = su; rd = d0; }
    let bot = wpos(e, ru * R.xy, max(rd, 1e-5)); let th = min(distance(bot, p), 60.0); let murk = bio.y * (1.0 - sea * 0.5); let sig = mix(mix(vec3f(0.34, 0.115, 0.13), vec3f(0.30, 0.070, 0.052), sea), vec3f(0.62, 0.70, 1.15), murk * (0.55 + 0.7 * fb(p.xz * 0.035 + 9.0, 3))) ; let ab = exp(-sig * th * 1.15);
    let sh = shadowAt(e, tS0, tS0_c, tS1, tS1_c, tFar, tFar_s, p, vec3f(0.0, 1.0, 0.0), fc.xy); let cano = textureSampleLevel(tFar, tFar_s, uv, 0.0).z; let K = (*e)[26].xyz * mix(sh, 0.55, 0.6 * (1.0 - murk) * (1.0 - steep)); let L = (*e)[25].xyz; let A1 = amb(e, vec3f(0.0, 1.0, 0.0)) * mix(1.0, 0.45, cano);
    let scat = mix(mix(vec3f(0.012, 0.042, 0.036), vec3f(0.006, 0.060, 0.070), sea), vec3f(0.034, 0.033, 0.020), murk) * (K * max(L.y, 0.0) * 0.55 + A1 * 1.1); var body = textureSampleLevel(tC0, tC0_s, ru, 0.0).xyz * ab + scat * (1.0 - ab);
    let F = 0.02 + 0.98 * pow(1.0 - sat(dot(Nv, V)), 5.0); var rough = mix(0.05, 0.16, smoothstep(40.0, 900.0, dist));
    // reflets : marche dans la profondeur de l'image, sinon ciel masqué par la canopée
    var Rr = reflect(-V, Nv); Rr.y = abs(Rr.y) + 0.004; Rr = normalize(Rr); var sk = vec4f(0.0); let sprd = mix(0.04, 0.17, smoothstep(8.0, 160.0, dist)) * (0.35 + 0.65 * sea); for (var q = 0; q < 5; q++) { let a = f32(q) * 2.4; var Rq = reflect(-V, normalize(Nv + vec3f(cos(a), 0.0, sin(a)) * sprd * sqrt(f32(q) * 0.25))); Rq.y = abs(Rq.y) + 0.004; let uq = panoUV(normalize(Rq)); sk += mix(textureSampleLevel(tPanoA, tPanoA_s, uq, 0.0), textureSampleLevel(tPanoB, tPanoA_s, uq, 0.0), uPanoK) * 0.2; } let G1 = arche(Rr, (*e)[27].xyz); var refl = sk.xyz + G1.xyz * G1.w * sk.w * 0.16 * (*e)[27].w;
    refl = mix(refl, amb(e, vec3f(0.0, 1.0, 0.0)) * vec3f(0.05, 0.07, 0.03) * 1.6, cano * (1.0 - sea) * 0.8); refl = mix(refl, A1 * 0.35, steep); // une nappe qui tombe ne renvoie pas d'image nette
    if (dist < 900.0 && F > 0.025 && V.y > 0.0) { let mxT = min(12.0 + dist * 1.6, 420.0); var s = 0.0; let j = ign(fc.xy, (*e)[36].z); let n = 22;
      for (var i = 0; i < n; i++) { let s1 = mxT * pow((f32(i) + j + 0.35) / f32(n), 1.9); let q = p + Rr * s1; let c = eM(e, 0u) * vec4f(q, 1.0); if (c.w <= 0.0) { break; } let u = vec2f(c.x / c.w * 0.5 + 0.5, 0.5 - c.y / c.w * 0.5); if (any(u < vec2f(0.0)) || any(u > vec2f(1.0))) { break; }
        let zd = linZ(textureLoad(tD0, vec2i(u * R.xy), 0)); let df = c.w - zd; if (df > 0.0 && df < (s1 - s) * 1.6 + 0.35) { var lo = s; var hi = s1; var hu2 = u; for (var b = 0; b < 4; b++) { let md = (lo + hi) * 0.5; let c2 = eM(e, 0u) * vec4f(p + Rr * md, 1.0); hu2 = vec2f(c2.x / c2.w * 0.5 + 0.5, 0.5 - c2.y / c2.w * 0.5); if (c2.w > linZ(textureLoad(tD0, vec2i(hu2 * R.xy), 0))) { hi = md; } else { lo = md; } }
          let ed = min(hu2, 1.0 - hu2); let f = smoothstep(0.0, 0.09, ed.x) * smoothstep(0.0, 0.06, ed.y) * smoothstep(0.0, 0.07, V.y); refl = mix(refl, textureSampleLevel(tC0, tC0_s, hu2, 0.0).xyz, f); break; } s = s1; } }
    var c = mix(body, refl, F); c += (*e)[26].xyz * sh * ggx(Nv, V, L, max(rough, 0.15), 0.02) * 0.8;
    // écume : rapides, chutes, ressac
    let n1 = mix(textureSampleGrad(tWave, tWave_s, qa * 2.3, dU * 2.3, dV * 2.3).z, textureSampleGrad(tWave, tWave_s, qb * 2.3, dU * 2.3, dV * 2.3).z, k);
    let n2 = mix(textureSampleGrad(tWave, tWave_s, qa * 7.1 + 0.37, dU * 7.1, dV * 7.1).z, textureSampleGrad(tWave, tWave_s, qb * 7.1 + 0.37, dU * 7.1, dV * 7.1).z, k); let lace = n1 * 0.62 + n2 * 0.38; var fo = smoothstep(0.60, 0.92, lace + fl.z * 0.20 + riv * 0.05 * smoothstep(0.35, 0.05, dep)) * (0.18 * riv + fl.z * 0.85); let fw = smoothstep(0.35, 0.65, face.x * face.x / (face.x * face.x + face.z * face.z + 1e-4)); let fz = (fb(vec2f(p.x + p.z, p.y * 0.5 + t * 1.6), 3) - 0.5) * 0.9; let stk = mix(fb(vec2f((p.x + fz) * 2.6, p.y * 0.30 + t * 1.55), 4), fb(vec2f((p.z + fz) * 2.6, p.y * 0.30 + t * 1.55), 4), fw); let stk2 = mix(fb(vec2f(p.x * 9.0, p.y * 0.55 + t * 2.6), 3), fb(vec2f(p.z * 9.0, p.y * 0.55 + t * 2.6), 3), fw); fo = mix(fo, smoothstep(0.40, 0.92, stk * 0.72 + stk2 * 0.42) * 0.85, steep); let tk = mix(0.42, 1.0, smoothstep(0.30, 0.95, mix(lace, stk * 0.5 + stk2 * 0.6, steep))); // mousse mince : l'eau transparaît
    if (sea > 0.0 && dep < 3.2) { let fr = brk(dep, p.xz, t).y; let q = p.xz + (vec2f(fb(p.xz * 0.8 + t * 0.07, 2), fb(p.xz * 0.8 - t * 0.06 + 40.0, 2)) - 0.5) * 1.1; let nr = smoothstep(45.0, 15.0, dist); let fine = fb(q * 3.1 + 7.0, 3); let trou = bulles(q * 1.7 + (fine - 0.5) * 0.9) * 0.62 + mix(0.32, bulles(q * 6.3), nr) * 0.38; let pat = mix(1.0 - trou * 1.25 + (fine - 0.5) * 0.35, 0.72, smoothstep(60.0, 260.0, dist)); // mousse dense au front, dentelle derrière
      let edge = smoothstep(0.10, 0.0, dep + (fine - 0.6) * 0.10) * 0.45 * smoothstep(0.35, 0.65, vn(p.xz * 0.9 + 3.0)); fo = max(fo, sea * max(smoothstep(1.02 - fr, 1.30 - fr * 0.9, pat) * (0.45 + 0.55 * fr), edge * pat)); if (nr > 0.0) { fo *= 1.0 - 0.30 * nr * smoothstep(0.10, 0.45, bulles(q * 26.0)); } }
    c = mix(c, vec3f(0.74, 0.79, 0.78) * tk * ((*e)[26].xyz * sh * (0.35 + 0.65 * max(L.y, 0.0)) / PI + A1 * 0.9), sat(fo) * 0.92);
    c += vec3f(0.03, 0.6, 0.7) * (*e)[27].w * sea * smoothstep(0.55, 1.0, fo) * smoothstep(0.5, 0.8, n1) * 0.0004; // plancton
    if (V.y < 0.0 && (*e)[57].x > 0.5) { let ct = sat(dot(Nv, V)); let win = smoothstep(0.64, 0.70, ct); c = mix(vec3f(0.03, 0.17, 0.17) * (A1 * 1.4 + K * 0.10), (sk.xyz * 0.0 + textureSampleLevel(tC0, tC0_s, ru, 0.0).xyz + amb(e, vec3f(0.0, 1.0, 0.0)) * 0.5), win); }
    let fall = smoothstep(0.02, 0.45, dep + (stk - 0.5) * 0.7); let shore = mix(smoothstep(0.0, 0.07, th * abs(V.y) + dep), fall, smoothstep(0.1, 0.4, steep)); if (dist > 2500.0) { let hv = normalize(vec3f(-V.x, 0.0, -V.z)); c = mix(c, mix(textureSampleLevel(tPanoA, tPanoA_s, panoUV(hv), 0.0), textureSampleLevel(tPanoB, tPanoA_s, panoUV(hv), 0.0), uPanoK).xyz, smoothstep(2500.0, 7800.0, dist)); }
    return vec4f(mix(textureLoad(tC0, px, 0).xyz, c, max(shore, sat(fo) * 0.6 * mix(1.0, fall, steep))), 1.0);
  }`)({ p: vP, fc: fragCoord });
  m.side = THREE.DoubleSide; mesh.material = m;

  // Embruns au pied des chutes : bouffées douces, éclairées par le ciel
  const { riv } = world, pts = []; for (let a = 0; a < riv.n; a++) { const d = riv.down[a]; if (d < 0) continue; const h = riv.L[a] - riv.L[d]; if (h < 2.2) continue; for (let k = 0; k < 9; k++) pts.push(riv.X[d], riv.L[d], riv.Z[d], h, Math.random(), Math.random(), Math.random(), Math.min(4, riv.W[a])); }
  const nP = Math.max(1, pts.length / 8), pn = storage(new THREE.StorageBufferAttribute(new Float32Array(pts.length ? pts : 8), 4), 'vec4', nP * 2).toReadOnly(), q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]); q.instanceCount = pts.length / 8;
  const mm = new THREE.NodeMaterial(), vA = varyingProperty('vec4', 'mA'), vB = varyingProperty('vec4', 'mB'); mm.transparent = true; mm.depthWrite = mm.depthTest = false; mm.side = THREE.DoubleSide;
  const mv = wf(/* wgsl */`fn mistVS(c: vec2<f32>, ii: u32, d: ptr<storage, array<vec4<f32>>, read>, e: ptr<storage, array<vec4<f32>>, read>) -> mat4x4<f32> { let A = d[ii * 2u]; let B = d[ii * 2u + 1u]; let t = (*e)[24].w; let cam = (*e)[24].xyz; let ph = fract(t * (0.10 + 0.07 * B.x) + B.y); let an = B.z * 6.283; let P = A.xyz + vec3f(cos(an) * (0.4 + 1.6 * ph) * B.w * 0.5, 0.15 + ph * (0.5 + 0.35 * A.w), sin(an) * (0.4 + 1.6 * ph) * B.w * 0.5) + vec3f((*e)[33].x, 0.0, (*e)[33].y) * ph * 1.2;
    let s = (0.6 + 1.5 * ph) * (0.5 + 0.16 * A.w); let f = normalize(P - cam); let r = normalize(cross(f, vec3f(0.0, 1.0, 0.0))); let u = cross(r, f); let z = distance(P, cam); return mat4x4<f32>(vec4f(P + (r * c.x + u * c.y) * s, 1.0), vec4f(c, B.x * 37.0, sin(ph * PI) * smoothstep(2.0, 11.0, z) * smoothstep(420.0, 260.0, z)), vec4f(0.0), vec4f(0.0)); }`);
  mm.vertexNode = Fn(() => { const M = mv({ c: attribute('position', 'vec3').xy, ii: instanceIndex, d: pn }).toVar(); vA.assign(M.element(0)); vB.assign(M.element(1)); return G.vp({ p: M.element(0).xyz }); })();
  mm.fragmentNode = wf(/* wgsl */`fn mistFS(a: vec4<f32>, b: vec4<f32>, fc: vec4<f32>, tD0: texture_depth_2d, e: ptr<storage, array<vec4<f32>>, read>, tFar: texture_2d<f32>, tFar_s: sampler) -> vec4<f32> { let zd = linZ(textureLoad(tD0, vec2i(fc.xy), 0)); let z = linZ(fc.z); let soft = sat((zd - z) * 1.2); if (soft <= 0.0) { return vec4f(0.0); } let r = length(b.xy); let n = fb(b.xy * 1.7 + b.z + vec2f(0.0, -(*e)[24].w * 0.25), 4); let k = smoothstep(1.0, 0.0, r + (n - 0.42) * 1.9) * b.w * soft * 0.26 * smoothstep(1.0, 0.75, r);
    let sh = farShadow(tFar, tFar_s, a.xyz, 0.0); let mu = dot(normalize(a.xyz - (*e)[24].xyz), (*e)[25].xyz); return vec4f((*e)[29].xyz * 0.8 + (*e)[26].xyz * sh * (0.10 + 0.5 * hgp(mu, 0.5)), k); }`)({ a: vA, b: vB, fc: fragCoord });
  const mist = new THREE.Mesh(q, mm); mist.frustumCulled = false;
  return { mesh, mist };
}
