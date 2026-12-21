// Surface d'eau unique (mer, lacs, rivières) : hauteur et vitesse lues dans les cartes, réfraction, reflets écran, écume.
import * as THREE from 'three';
import { Fn, attribute, instanceIndex, varyingProperty, vec4 } from 'three/tsl';
import { G, fragCoord, wf, lib } from './gpu.js';

lib(/* wgsl */`
fn seaK(w: f32) -> f32 { return smoothstep(0.35, 0.02, w); }
fn swell(p: vec2<f32>, t: f32) -> vec3<f32> { // hauteur et pente
  var h = 0.0; var g = vec2f(0.0); let D = array<vec4<f32>, 5>(vec4f(0.83, 0.56, 0.085, 0.34), vec4f(0.99, 0.12, 0.145, 0.17), vec4f(0.35, 0.94, 0.21, 0.10), vec4f(0.90, -0.43, 0.33, 0.055), vec4f(0.55, 0.83, 0.55, 0.03));
  for (var i = 0; i < 5; i++) { let d = D[i]; let a = dot(d.xy, p) * d.z - t * sqrt(4.2 * d.z); let s = sin(a); h += d.w * (s + 0.25 * (s * s)); g += d.xy * d.z * d.w * cos(a) * (1.0 + 0.5 * s); } return vec3f(h, g);
}
`);

export function makeWater(renderer, terrain) {
  const mesh = terrain.water, m = new THREE.NodeMaterial(), vP = varyingProperty('vec3', 'vWP');
  const surf = wf(/* wgsl */`fn waterY(p: vec2<f32>, tW: texture_2d<f32>, tH: texture_2d<f32>, e: ptr<storage, array<vec4<f32>>, read>) -> f32 {
    let w = hAt(tW, p); let g = hAt(tH, p); let k = seaK(w) * smoothstep(0.0, 6.0, w - g) * smoothstep(1800.0, 700.0, distance(p, (*e)[24].xz)); return w + select(0.0, swell(p, (*e)[24].w).x * k, k > 0.0); }`);
  m.vertexNode = Fn(() => { const xz = G.gridPos({ gp: attribute('gp', 'vec2'), nd: terrain.wnodes.element(instanceIndex) }).toVar(); vP.assign(vec4(xz.x, surf({ p: xz }), xz.y, 1).xyz); return G.vp({ p: vP }); })();
  m.fragmentNode = wf(/* wgsl */`fn waterFS(p: vec3<f32>, fc: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>, tW: texture_2d<f32>, tH: texture_2d<f32>, tFlow: texture_2d<f32>, tBioA: texture_2d<f32>, tBioA_s: sampler, tC0: texture_2d<f32>, tC0_s: sampler, tD0: texture_depth_2d, tWave: texture_2d<f32>, tWave_s: sampler, tRip: texture_2d<f32>, tRip_s: sampler,
    tPanoA: texture_2d<f32>, tPanoA_s: sampler, tPanoB: texture_2d<f32>, uPanoK: f32, tFar: texture_2d<f32>, tFar_s: sampler, tS0: texture_depth_2d, tS0_c: sampler_comparison, tS1: texture_depth_2d, tS1_c: sampler_comparison) -> vec4<f32> {
    let px = vec2i(fc.xy); let d0 = textureLoad(tD0, px, 0); let cam = (*e)[24].xyz; let t = (*e)[24].w; let R = (*e)[32]; let dist = distance(p, cam); let V = (cam - p) / dist; let dxw = dpdx(p); let dyw = dpdy(p);
    let g = hAt(tH, p.xz); let w = hAt(tW, p.xz); if (d0 > fc.z || g > w + 0.25) { discard; }
    let uv = muv(p.xz); let fl = textureSampleLevel(tFlow, tBioA_s, uv, 0.0); let bio = textureSampleLevel(tBioA, tBioA_s, uv, 0.0); let dep = max(w - g, 0.0);
    var vel = (fl.xy * 2.0 - 1.0 - 0.0039) * 6.0; let sp = length(vel); let riv = smoothstep(0.1, 0.4, sp); let sea = seaK(w) * (1.0 - riv); let face = normalize(cross(dyw, dxw)); let steep = smoothstep(0.75, 0.35, abs(face.y)) * (1.0 - sea);
    // rides : deux phases déplacées par le courant, ou vent sur l'eau calme
    let ph = fract(t * 0.4 + vn(p.xz * 0.25)); let ph2 = fract(ph + 0.5); let k = abs(ph * 2.0 - 1.0); let dr = select(vec2f(0.18, 0.11), vel * 0.7, riv > 0.01) ; let sc = mix(0.085, 0.24, riv);
    let dU = dxw.xz * sc; let dV = dyw.xz * sc; let qa = (p.xz - dr * ph * 2.5) * sc; let qb = (p.xz - dr * ph2 * 2.5) * sc + 0.37; let r1 = mix(textureSampleGrad(tWave, tWave_s, qa, dU, dV), textureSampleGrad(tWave, tWave_s, qb, dU, dV), k).xyz * 2.0 - 1.0;
    let qc = (p.xz + (*e)[33].xy * t * 0.35) * 0.031; let r2 = textureSampleGrad(tWave, tWave_s, qc, dxw.xz * 0.031, dyw.xz * 0.031).xyz * 2.0 - 1.0; let gust = 0.35 + 0.9 * fb(p.xz * 0.012 - (*e)[33].xy * t * 0.03, 2);
    let am = mix(1.0, 0.45, smoothstep(250.0, 2200.0, dist)) * mix(mix(0.075, 0.16, sea) * gust, 0.10 + 0.15 * smoothstep(0.5, 4.0, sp), riv); var sl = (r1.xy * 0.8 + r2.xy * (0.35 + sea * 0.6)) * am;
    if (sea > 0.0) { sl += swell(p.xz, t).yz * smoothstep(0.0, 6.0, dep) * sea; }
    let tr = torus(p.xz, (*e)[34].xz, 40.0); if (tr.z > 0.0) { let o = 1.0 / ${512}.0; let a = textureSampleLevel(tRip, tRip_s, tr.xy, 0.0).x; let hx = textureSampleLevel(tRip, tRip_s, tr.xy + vec2f(o, 0.0), 0.0).x - a; let hz = textureSampleLevel(tRip, tRip_s, tr.xy + vec2f(0.0, o), 0.0).x - a; sl += vec2f(hx, hz) * 6.0 * tr.z; }
    let base = select(vec3f(0.0, 1.0, 0.0), face * sign(face.y + 1e-5), abs(face.y) < 0.985 && sea < 0.5); let up = V.y > 0.0 || (*e)[57].x < 0.5; var N = normalize(base + vec3f(-sl.x, 0.0, -sl.y)); let Nv = select(-N, N, dot(N, V) > 0.0);
    // réfraction : fond déplacé, rejeté s'il est devant la surface
    let su = fc.xy * R.zw; let zS = linZ(fc.z); let off = (eM(e, 0u) * vec4f(N.x, 0.0, N.z, 0.0)).xy * vec2f(1.0, -1.0) * 0.16 * min(dep, 1.5) / max(zS, 1.2); var ru = clamp(su + off, vec2f(0.001), vec2f(0.999)); var rd = textureLoad(tD0, vec2i(ru * R.xy), 0); if (rd > fc.z) { ru = su; rd = d0; }
    let bot = wpos(e, ru * R.xy, max(rd, 1e-5)); let th = min(distance(bot, p), 60.0); let murk = bio.y * (1.0 - sea * 0.5); let sig = mix(mix(vec3f(0.34, 0.115, 0.13), vec3f(0.30, 0.070, 0.052), sea), vec3f(0.75, 0.55, 0.85), murk) ; let ab = exp(-sig * th * 1.15);
    let sh = shadowAt(e, tS0, tS0_c, tS1, tS1_c, tFar, tFar_s, p, vec3f(0.0, 1.0, 0.0), fc.xy); let cano = textureSampleLevel(tFar, tFar_s, uv, 0.0).z; let K = (*e)[26].xyz * sh; let L = (*e)[25].xyz; let A1 = amb(e, vec3f(0.0, 1.0, 0.0)) * mix(1.0, 0.45, cano);
    let scat = mix(mix(vec3f(0.012, 0.042, 0.036), vec3f(0.006, 0.060, 0.070), sea), vec3f(0.050, 0.052, 0.022), murk) * (K * max(L.y, 0.0) * 0.55 + A1 * 1.1); var body = textureSampleLevel(tC0, tC0_s, ru, 0.0).xyz * ab + scat * (1.0 - ab);
    let F = 0.02 + 0.98 * pow(1.0 - sat(dot(Nv, V)), 5.0); var rough = mix(0.05, 0.16, smoothstep(40.0, 900.0, dist));
    // reflets : marche dans la profondeur de l'image, sinon ciel masqué par la canopée
    var Rr = reflect(-V, Nv); Rr.y = abs(Rr.y) + 0.004; Rr = normalize(Rr); let sk = mix(textureSampleLevel(tPanoA, tPanoA_s, panoUV(Rr), 0.0), textureSampleLevel(tPanoB, tPanoA_s, panoUV(Rr), 0.0), uPanoK); let G1 = giant(Rr, (*e)[35].xyz, (*e)[27].xyz, (*e)[35].w); var refl = sk.xyz + G1.xyz * G1.w * sk.w * mix(1.7, 0.42, (*e)[27].w);
    refl = mix(refl, amb(e, vec3f(0.0, 1.0, 0.0)) * vec3f(0.05, 0.07, 0.03) * 1.6, cano * (1.0 - sea) * 0.8);
    if (dist < 900.0 && F > 0.025 && V.y > 0.0) { let mxT = min(12.0 + dist * 1.6, 420.0); var s = 0.0; let j = ign(fc.xy, (*e)[36].z); let n = 22;
      for (var i = 0; i < n; i++) { let s1 = mxT * pow((f32(i) + j + 0.35) / f32(n), 1.9); let q = p + Rr * s1; let c = eM(e, 0u) * vec4f(q, 1.0); if (c.w <= 0.0) { break; } let u = vec2f(c.x / c.w * 0.5 + 0.5, 0.5 - c.y / c.w * 0.5); if (any(u < vec2f(0.0)) || any(u > vec2f(1.0))) { break; }
        let zd = linZ(textureLoad(tD0, vec2i(u * R.xy), 0)); let df = c.w - zd; if (df > 0.0 && df < (s1 - s) * 1.6 + 0.35) { var lo = s; var hi = s1; var hu2 = u; for (var b = 0; b < 4; b++) { let md = (lo + hi) * 0.5; let c2 = eM(e, 0u) * vec4f(p + Rr * md, 1.0); hu2 = vec2f(c2.x / c2.w * 0.5 + 0.5, 0.5 - c2.y / c2.w * 0.5); if (c2.w > linZ(textureLoad(tD0, vec2i(hu2 * R.xy), 0))) { hi = md; } else { lo = md; } }
          let ed = min(hu2, 1.0 - hu2); let f = smoothstep(0.0, 0.09, ed.x) * smoothstep(0.0, 0.06, ed.y); refl = mix(refl, textureSampleLevel(tC0, tC0_s, hu2, 0.0).xyz, f); break; } s = s1; } }
    var c = mix(body, refl, F); c += K * ggx(Nv, V, L, max(rough, 0.09), 0.02) * 0.9;
    // écume : rapides, chutes, ressac
    let n1 = mix(textureSampleGrad(tWave, tWave_s, qa * 2.3, dU * 2.3, dV * 2.3).z, textureSampleGrad(tWave, tWave_s, qb * 2.3, dU * 2.3, dV * 2.3).z, k); let fy = textureSampleLevel(tWave, tWave_s, vec2f(p.x + p.z, p.y * 0.16 + t * 0.95) * vec2f(0.22, 0.5), 0.0).z; let fy2 = textureSampleLevel(tWave, tWave_s, vec2f(p.x - p.z, p.y * 0.3 + t * 1.5) * vec2f(0.6, 0.5), 0.0).z;
    var fo = smoothstep(0.62, 0.86, n1 + fl.z * 0.42 + riv * 0.05 * smoothstep(0.35, 0.05, dep)) * (0.18 * riv + fl.z); fo = max(fo, steep * smoothstep(0.32, 0.75, fy * 0.6 + fy2 * 0.55));
    let sw = 0.5 + 0.5 * sin(t * 0.62 + vn(p.xz * 0.05) * 6.0); let gs = length(vec2f(hAt(tH, p.xz + vec2f(3.0, 0.0)) - hAt(tH, p.xz - vec2f(3.0, 0.0)), hAt(tH, p.xz + vec2f(0.0, 3.0)) - hAt(tH, p.xz - vec2f(0.0, 3.0)))) / 6.0; let sd = max(dep, 0.13 * dep / (gs + 0.004)) + (0.5 - n1) * 0.7; fo = max(fo, sea * (smoothstep(0.16 + 0.34 * sw, 0.0, sd) * 0.9 + smoothstep(0.1, 0.0, abs(sd - 0.75 - 0.7 * sw)) * 0.30 * smoothstep(0.5, 0.7, n1)));
    c = mix(c, vec3f(0.86, 0.90, 0.88) * (K * (0.35 + 0.65 * max(L.y, 0.0)) / PI + A1 * 0.9), sat(fo) * 0.92);
    c += vec3f(0.04, 0.55, 0.62) * (*e)[27].w * 0.030 * touchWave(e, p.xz, 0.0) * (0.3 + n1); c += vec3f(0.03, 0.6, 0.7) * (*e)[27].w * sea * smoothstep(0.3, 0.9, fo) * 0.022; // plancton
    if (V.y < 0.0 && (*e)[57].x > 0.5) { let ct = sat(dot(Nv, V)); let win = smoothstep(0.64, 0.70, ct); c = mix(vec3f(0.02, 0.10, 0.10) * A1, (sk.xyz * 0.0 + textureSampleLevel(tC0, tC0_s, ru, 0.0).xyz + amb(e, vec3f(0.0, 1.0, 0.0)) * 0.5), win); }
    let shore = select(smoothstep(0.0, 0.07, th * abs(V.y) + dep), 1.0, steep > 0.2); if (dist > 2500.0) { let hv = normalize(vec3f(-V.x, 0.0, -V.z)); c = mix(c, mix(textureSampleLevel(tPanoA, tPanoA_s, panoUV(hv), 0.0), textureSampleLevel(tPanoB, tPanoA_s, panoUV(hv), 0.0), uPanoK).xyz, smoothstep(2500.0, 7800.0, dist)); }
    return vec4f(mix(textureLoad(tC0, px, 0).xyz, c, max(shore, sat(fo) * 0.6)), 1.0);
  }`)({ p: vP, fc: fragCoord });
  m.side = THREE.DoubleSide; mesh.material = m;
  return { mesh };
}
