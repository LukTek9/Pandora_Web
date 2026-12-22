// Chaîne d'image : occlusion, ciel, brume volumétrique, TAA, bloom, étalonnage.
import * as THREE from 'three';
import { Fn, uniform, storage, sampler as samplerOf } from 'three/tsl';
import { G, fragCoord, T, wf, rt, lib } from './gpu.js';

lib(/* wgsl */`
fn linZ(d: f32) -> f32 { return 0.12 / max(d, 1.2e-6); }
fn hgp(mu: f32, g: f32) -> f32 { return 0.0796 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5); }
fn fogTint(e: Env, d: vec3<f32>) -> vec3<f32> { return (*e)[30].xyz * 0.92 + (*e)[26].xyz * (hgp(dot(d, (*e)[25].xyz), 0.62) * 0.22 + 0.012); }
fn ycc(c: vec3<f32>) -> vec3<f32> { return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0.0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25))); }
fn rgbc(c: vec3<f32>) -> vec3<f32> { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
`);

export function makeTargets(W, H) {
  const HF = THREE.HalfFloatType, w2 = W >> 1, h2 = H >> 1;
  const R0 = new THREE.RenderTarget(W, H, { count: 2, type: HF, format: THREE.RGBAFormat, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); R0.depthTexture = new THREE.DepthTexture(W, H, THREE.FloatType); R0.textures[1].format = THREE.RGFormat; T('tVel', R0.textures[1]);
  const R1 = rt(W, H, HF, THREE.RGBAFormat, true), AO = rt(w2, h2, HF), FOG = rt(w2, h2), COMP = rt(W, H), HIST = [rt(W, H), rt(W, H)];
  T('tC0', R0.texture); T('tD0', R0.depthTexture); T('tC1', R1.texture); T('tD1', R1.depthTexture); T('tAO', AO.texture); T('tFog', FOG.texture); T('tComp', COMP.texture); T('tHist', HIST[0].texture); T('tFinal', HIST[1].texture);
  return { R0, R1, AO, FOG, COMP, HIST, w2, h2 };
}

export function makePost(renderer, { R0, R1, AO, FOG, COMP, HIST, w2, h2 }) {
  const fc = fragCoord, quad = (node, o = {}) => { const m = new THREE.NodeMaterial(); m.fragmentNode = node; m.depthTest = m.depthWrite = false; Object.assign(m, o); const q = new THREE.QuadMesh(m); return (target) => { renderer.setRenderTarget(target); q.render(renderer); }; };

  const ao = quad(wf(/* wgsl */`fn aoFS(fc: vec4<f32>, tD0: texture_depth_2d, tSky: texture_2d<f32>, tFar: texture_2d<f32>, tFar_s: sampler, tH: texture_2d<f32>, tHor: texture_2d<f32>, tHor_s: sampler, prb: ptr<storage, array<vec4<f32>>, read>, e: ptr<storage, array<vec4<f32>>, read>) -> vec4<f32> {
    let px = vec2i(fc.xy) * 2; let d = textureLoad(tD0, px, 0); if (d <= 0.0) { return vec4f(1.0, 1.0, 1.0, 1e5); }
    let P = wpos(e, vec2f(px) + 0.5, d); let z = linZ(d);
    let r1 = wpos(e, vec2f(px) + vec2f(2.5, 0.5), textureLoad(tD0, px + vec2i(2, 0), 0)) - P; let r2 = P - wpos(e, vec2f(px) + vec2f(-1.5, 0.5), textureLoad(tD0, px - vec2i(2, 0), 0));
    let u1 = wpos(e, vec2f(px) + vec2f(0.5, 2.5), textureLoad(tD0, px + vec2i(0, 2), 0)) - P; let u2 = P - wpos(e, vec2f(px) + vec2f(0.5, -1.5), textureLoad(tD0, px - vec2i(0, 2), 0));
    let N = normalize(cross(select(r2, r1, dot(r1, r1) < dot(r2, r2)), select(u2, u1, dot(u1, u1) < dot(u2, u2)))) * -1.0; let V = normalize((*e)[24].xyz - P); let Nn = N * sign(dot(N, V));
    // lumière indirecte à grande échelle : ciel vu dans 4 des 12 directions, tournées d'un pixel à l'autre (arbres : cartes de profondeur, une cime laissant passer un quart du ciel par ses trouées ; relief : horizon) ; le reste vient des sondes
    let K = (*e)[26].xyz; let cam = (*e)[24].xyz; let frm = (*e)[36].z; let st = (u32(fc.x) + 2u * u32(fc.y) + u32(frm)) % 3u; let P2 = P + Nn * 0.45 + V * 0.1; let fs = textureSampleLevel(tFar, tFar_s, muv(P.xz), 0.0); let cn = fs.z * smoothstep(fs.w + 1.0, fs.w - 13.0, P.y); let nk = smoothstep(98.0, 80.0, distance(P, cam)); var gi = vec3f(0.0); var hq = vec2u(u32(fc.x), u32(fc.y)) * 1664525u + 1013904223u; hq.x += hq.y * 1664525u; hq.y += hq.x * 1664525u; hq ^= hq >> vec2u(16u); hq.x += hq.y * 1664525u; hq.y += hq.x * 1664525u; hq ^= hq >> vec2u(16u); let jr = fract(vec2f(hq & vec2u(65535u)) / 65536.0 + frm * vec2f(0.7549, 0.5698)) * 3.0 - 1.5;
    for (var i = 0u; i < 4u; i++) { let k = i * 3u + st; let D = skyDir(e, k); let w = sat(dot(Nn, D)); let r = skyT(tSky, e, P2, k, jr); if (w > 0.0) { gi += amb(e, D) * (w * 0.45 * horV(tHor, tHor_s, P2, k) * mix(mix(1.0, 0.36, cn), select(0.26 * smoothstep(0.6, 3.5, r.x), 1.0, r.x < 0.6), r.y * nk)); } }
    let pf = smoothstep(62.0, 52.0, max(abs(P.x - cam.x), abs(P.z - cam.z))); let fq = textureSampleLevel(tFar, tFar_s, muv(P.xz + Nn.xz * 24.0), 0.0); // au-delà des sondes : sol d'en face, au soleil ou non
    let bf = vec3f(0.13, 0.115, 0.052) * (K * max((*e)[25].y, 0.0) * smoothstep(-1.5, 5.0, hAt(tH, P.xz + Nn.xz * 24.0) - fq.x) / PI + (*e)[29].xyz * 0.7) * (0.62 - 0.5 * Nn.y) * mix(1.0, 0.3, cn);
    var bo = mix(bf, prE(prb, e, P + Nn * 0.7, Nn, hAt(tH, P.xz)).xyz, pf); bo = mix(vec3f(lum(bo)) * vec3f(1.06, 1.0, 0.80), bo, 0.45); // les sondes n'ont que deux teintes, sol et feuilles : le vrai rebond est plus neutre
    var rt = clamp((gi + bo) / max(amb(e, Nn), vec3f(1e-5)), vec3f(0.0), vec3f(6.0));
    let rad = 0.7 + z * 0.012; let rp = min(rad / z * (*e)[32].y * 0.75, 180.0); if (rp < 3.0) { return vec4f(rt, z); }
    let fr = (*e)[36].z; let rn = ign(fc.xy, fr); let rn2 = ign(fc.yx + 31.0, fr); var occ = 0.0;
    for (var s = 0; s < 3; s++) { let a = (f32(s) + rn) * PI / 3.0; let dir = vec2f(cos(a), sin(a)); var hz = vec2f(-1.0);
      for (var k = 0; k < 4; k++) { let t = pow((f32(k) + rn2) / 4.0, 1.6) * rp + 2.0; for (var g = 0; g < 2; g++) { let q = vec2f(px) + 0.5 + dir * t * select(-1.0, 1.0, g == 1); let qd = textureLoad(tD0, vec2i(clamp(q, vec2f(0.0), (*e)[32].xy - 1.0)), 0); let v = wpos(e, q, qd) - P; let l = length(v); let c = dot(v / l, V) * sat(1.0 - (l - rad) / rad) - sat((l - rad) / rad); hz[g] = max(hz[g], c); } }
      let T1 = normalize(cross(cross(V, wpos(e, vec2f(px) + 0.5 + dir * 9.0, d) - P), V)); let pn = Nn - cross(V, T1) * dot(Nn, cross(V, T1)); let ln = max(length(pn), 1e-3); let ga = sign(dot(pn, T1)) * acos(clamp(dot(pn / ln, V), -1.0, 1.0));
      let h1a = ga + clamp(acos(clamp(hz.y, -1.0, 1.0)) - ga, -PI * 0.5, PI * 0.5); let h0a = ga + clamp(-acos(clamp(hz.x, -1.0, 1.0)) - ga, -PI * 0.5, PI * 0.5); let cg = cos(ga); let sg = sin(ga);
      occ += ln * 0.25 * ((-cos(2.0 * h1a - ga) + cg + 2.0 * h1a * sg) + (-cos(2.0 * h0a - ga) + cg + 2.0 * h0a * sg)); }
    let oc = pow(clamp(occ / 3.0, 0.0, 1.0), mix(1.0, 1.45, lum(gi) / (lum(gi + bo) + 1e-5)));
    return vec4f(rt * max(oc, ((oc * 0.484 - 1.276) * oc + 1.79) * oc), z); // rebonds entre surfaces proches (Jimenez 2016, albédo 0,4) : un creux n'est jamais noir
  }`)({ fc }));

  // Opaque + occlusion + ciel -> base sur laquelle l'eau est dessinée
  const sky = quad(wf(/* wgsl */`fn skyFS(fc: vec4<f32>, tC0: texture_2d<f32>, tD0: texture_depth_2d, tAO: texture_2d<f32>, e: ptr<storage, array<vec4<f32>>, read>, tPanoA: texture_2d<f32>, tPanoA_s: sampler, tPanoB: texture_2d<f32>, uPanoK: f32) -> vec4<f32> {
    let px = vec2i(fc.xy); let d = textureLoad(tD0, px, 0);
    if (d <= 0.0) { let P = wpos(e, fc.xy, 1e-6); let v = normalize(P - (*e)[24].xyz); return vec4f(skyFull(e, vec3f(v.x, max(v.y, 0.0), v.z), tPanoA, tPanoA_s, tPanoB, uPanoK), 1.0); }
    let c = textureLoad(tC0, px, 0); let z = linZ(d); var s = vec3f(0.0); var w = 1e-4; let b = px / 2; let mx = vec2i(textureDimensions(tAO)) - 1;
    for (var i = 0; i < 9; i++) { let o = vec2i(i % 3 - 1, i / 3 - 1); let t = textureLoad(tAO, clamp(b + o, vec2i(0), mx), 0); let k = exp(-abs(t.w - z) / z * 40.0); s += t.xyz * k; w += k; }
    let a = s / w; return vec4f(c.xyz * mix(vec3f(1.0), a, sat(c.w)), 1.0);
  }`)({ fc }));

  const fog = quad(wf(/* wgsl */`fn fogFS(fc: vec4<f32>, tD0: texture_depth_2d, tD1: texture_depth_2d, e: ptr<storage, array<vec4<f32>>, read>, tFar: texture_2d<f32>, tFar_s: sampler, tS1: texture_depth_2d, tSoil: texture_2d<f32>, tN3: texture_3d<f32>, tN3_s: sampler, tBioA: texture_2d<f32>, tSky: texture_2d<f32>) -> vec4<f32> {
    let px = vec2i(fc.xy) * 2; let d = max(textureLoad(tD0, px, 0), textureLoad(tD1, px, 0)); let cam = (*e)[24].xyz; var P = wpos(e, vec2f(px) + 1.0, max(d, 1e-6)); let dir = normalize(P - cam);
    var dist = distance(P, cam); if (d <= 0.0) { dist = min(14000.0, 700.0 / max(dir.y, 0.03)); } let K = (*e)[26].xyz; let L = (*e)[25].xyz; let F = (*e)[37]; let mu = dot(dir, L); let ph = hgp(mu, 0.7) * 0.75 + hgp(mu, 0.2) * 0.25; let AH = (*e)[30].xyz; let time = (*e)[24].w;
    var T1 = 1.0; var S = vec3f(0.0);
    if ((*e)[57].x > 0.5) { return vec4f(0.0, 0.0, 0.0, 1.0); }
    let tm = min(dist, 620.0); let n = 22; let j = ign(fc.xy, (*e)[36].z); var t0 = 0.0; let SM = eM(e, 20u); let sr = (*e)[38].y;
    for (var i = 0; i < n; i++) {
      let t1 = tm * pow((f32(i) + 1.0) / f32(n), 2.0); let dt = t1 - t0; let t = t0 + dt * j; t0 = t1; let p = cam + dir * t; let uv = muv(p.xz);
      let fs = textureSampleLevel(tFar, tFar_s, uv, 0.0); let so = textureSampleLevel(tSoil, tFar_s, uv, 0.0); let gy = fs.w; let hg = max(0.0, p.y - max(0.0, gy - 26.0 * fs.z));
      let nn = textureSampleLevel(tN3, tN3_s, vec3f(p.x + time * 1.4, p.y * 1.6, p.z + time * 0.5) / 95.0, 0.0).z;
      let mist = F.y * exp(-max(0.0, p.y - so.z * 0.0 - gy * 0.0) / 60.0) * smoothstep(0.35, 0.8, so.x) * exp(-hg / 16.0) * smoothstep(0.38, 0.72, nn);
      let be = F.x * exp(-max(p.y, 0.0) / 260.0) + mist + F.z * fs.z * exp(-hg / 34.0) * (0.35 + 0.9 * nn);
      var s = smoothstep(-2.0, 4.0, p.y - fs.x); if (s > 0.0) { if (t < sr * 0.9) { let q = SM * vec4f(p, 1.0); let u = vec2i(vec2f(q.x * 0.5 + 0.5, 0.5 - q.y * 0.5) * vec2f(textureDimensions(tS1))); s *= step(textureLoad(tS1, u, 0), q.z + 0.0004); } else { s *= smoothstep(-5.0, 3.0, p.y - fs.y); } }
      let sk = skyT(tSky, e, p, u32(i * 7 + i32(j * 12.0)) % 12u, vec2f(0.0)); let av = mix(mix(1.0, 0.4, fs.z), select(0.08, 1.0, sk.x < 0.6), sk.y);
      let a = 1.0 - exp(-be * dt); S += T1 * a * (K * s * ph * 1.25 + AH * mix(vec3f(1.0), vec3f(0.97, 1.0, 0.90), fs.z) * 0.62 * av); T1 *= 1.0 - a;
    }
    if (dist > tm) { let L2 = dist - tm; let y0 = max(0.0, cam.y + dir.y * tm); let dy = dir.y / 260.0; let q = select(L2, (1.0 - exp(-clamp(dy * L2, -20.0, 40.0))) / dy, abs(dy) > 1e-6); let a = 1.0 - exp(-F.x * exp(-y0 / 260.0) * max(q, 0.0)); S += T1 * a * fogTint(e, dir); T1 *= 1.0 - a; }
    return vec4f(S, T1);
  }`)({ fc }));

  const comp = quad(wf(/* wgsl */`fn compFS(fc: vec4<f32>, tC1: texture_2d<f32>, tD0: texture_depth_2d, tD1: texture_depth_2d, tFog: texture_2d<f32>, e: ptr<storage, array<vec4<f32>>, read>) -> vec4<f32> {
    let px = vec2i(fc.xy); let c = textureLoad(tC1, px, 0).xyz; let d = max(textureLoad(tD0, px, 0), textureLoad(tD1, px, 0)); let z = linZ(d); let b = (px - 1) / 2; let mx = vec2i(textureDimensions(tFog)) - 1; var s = vec4f(0.0); var w = 1e-5; let f = (vec2f(px) - 0.5) * 0.5 - vec2f(b);
    for (var i = 0; i < 4; i++) { let o = vec2i(i & 1, i >> 1); let q = clamp(b + o, vec2i(0), mx); let qz = linZ(max(textureLoad(tD0, q * 2, 0), textureLoad(tD1, q * 2, 0))); let bw = mix(1.0 - f.x, f.x, f32(o.x)) * mix(1.0 - f.y, f.y, f32(o.y)); let k = (bw + 0.02) * exp(-abs(qz - z) / z * 12.0) + 1e-5; s += textureLoad(tFog, q, 0) * k; w += k; }
    s /= w; var r = c * s.w + s.xyz; let W = (*e)[57];
    if (W.x > 0.5) { let P = wpos(e, fc.xy, max(d, 1e-5)); let cam = (*e)[24].xyz; let dist = min(distance(P, cam), 120.0); let v = normalize(P - cam); let ab = exp(-vec3f(0.20, 0.058, 0.048) * dist * W.z); let up = exp(-max(0.0, W.y - cam.y) * 0.09); r = r * ab + (1.0 - ab) * vec3f(0.05, 0.30, 0.29) * (((*e)[29].xyz * 1.4 + (*e)[26].xyz * (0.05 + 0.25 * hgp(dot(v, (*e)[25].xyz), 0.6)))) * up * (0.95 + 0.75 * v.y); }
    return vec4f(max(r, vec3f(0.0)), z);
  }`)({ fc }));

  // Exposition automatique : moyenne logarithmique pondérée au centre, correction partielle, adaptation en une seconde environ
  const xpA = new THREE.StorageBufferAttribute(new Float32Array(8), 4), xpW = storage(xpA, 'vec4', 2); G.xp = storage(xpA, 'vec4', 2).toReadOnly(); G.uReset = uniform(1);
  const expoF = wf(/* wgsl */`fn expoCS(o: ptr<storage, array<vec4<f32>>, read_write>, tComp: texture_2d<f32>, e: ptr<storage, array<vec4<f32>>, read>, uReset: f32) -> void {
    let sz = vec2f(textureDimensions(tComp)); let bs = (*e)[36].w; let nt = (*e)[27].w; var s = 0.0; var w = 0.0; var rb = 0.0; var rg = 0.0; let j = vec2f(ign(vec2f(3.0), (*e)[36].z), ign(vec2f(9.0, 5.0), (*e)[36].z));
    for (var i = 0; i < 1296; i++) { let u = (vec2f(f32(i % 48), f32(i / 48)) + j) / vec2f(48.0, 27.0); let c3 = textureLoad(tComp, vec2i(u * sz), 0).xyz; let c = lum(c3) * bs; let q = u - vec2f(0.5, 0.55); let k = exp(-dot(q, q) * 5.0); s += k * log2(clamp(c, 0.001, 6.0)); w += k; rb += k * log2(clamp((c3.z + 1e-6) / (c3.x + 1e-6), 0.25, 4.0)); rg += k * log2(clamp((c3.y + 1e-6) / (sqrt(c3.x * c3.z) + 1e-6), 0.25, 4.0)); }
    let g = bs * pow(clamp(mix(0.135, 0.15, nt) / exp2(s / w), 0.4, 40.0), 0.86 * (1.0 - 0.6 * nt)); let p = (*o)[0].x; (*o)[0] = vec4f(select(p * pow(g / p, 1.0 - exp(-(*e)[58].y * 1.6)), g, uReset > 0.5 || p <= 0.0), 0.0, 0.0, 0.0);
    // balance des blancs partielle, sur les axes bleu-jaune et vert-magenta, comme un appareil photo réglé sur automatique
    let wb = clamp((rb / w + 0.25) * 0.30, -0.12, 0.34) * (1.0 - nt); let gb = clamp((rg / w - 0.08) * 0.22, 0.0, 0.10) * (1.0 - nt); let ow = (*o)[1].xy; (*o)[1] = vec4f(select(mix(ow, vec2f(wb, gb), 1.0 - exp(-(*e)[58].y * 1.2)), vec2f(wb, gb), uReset > 0.5), 0.0, 0.0); }`);
  const expo = Fn(() => { expoF({ o: xpW }); })().compute(1);

  const taaNode = wf(/* wgsl */`fn taaFS(fc: vec4<f32>, tComp: texture_2d<f32>, tComp_s: sampler, tHist: texture_2d<f32>, tHist_s: sampler, tVel: texture_2d<f32>, tD0: texture_depth_2d, tD1: texture_depth_2d, xp: ptr<storage, array<vec4<f32>>, read>, e: ptr<storage, array<vec4<f32>>, read>, uReset: f32) -> vec4<f32> {
    let px = vec2i(fc.xy); let R = (*e)[32]; let mx = vec2i(R.xy) - 1; let wb = (*xp)[1].xy; let ex = (*xp)[0].x * vec3f(exp2(wb.x), exp2(-wb.y), exp2(-wb.x)); var m1 = vec3f(0.0); var m2 = vec3f(0.0); var cur = vec3f(0.0); var ws = 0.0; var bd = -1.0; var bp = px; var lo = vec3f(1e9); var hi = vec3f(-1e9); let J = (*e)[36].xy;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let q = clamp(px + vec2i(x, y), vec2i(0), mx); var c = textureLoad(tComp, q, 0).xyz * ex; c = c / (1.0 + lum(c)); let k = ycc(c); m1 += k; m2 += k * k; lo = min(lo, k); hi = max(hi, k); let o = vec2f(f32(x), f32(y)) - J; let w = exp(-dot(o, o) * 2.1); cur += k * w; ws += w; let d = max(textureLoad(tD0, q, 0), textureLoad(tD1, q, 0)); if (d > bd) { bd = d; bp = q; } } }
    cur /= ws; m1 /= 9.0; let sg = sqrt(max(m2 / 9.0 - m1 * m1, vec3f(0.0)));
    let P = wpos(e, vec2f(bp) + 0.5, max(bd, 1e-7)); let h = eM(e, 8u) * vec4f(P, 1.0); let h0 = eM(e, 12u) * vec4f(P, 1.0); let mv = (h.xy / h.w - h0.xy / h0.w) * vec2f(0.5, -0.5) + textureLoad(tVel, bp, 0).xy; let uv = fc.xy * R.zw + mv;
    if (uReset > 0.5 || h.w <= 0.0 || any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(rgbc(cur), 0.0); }
    // Catmull-Rom 5 lectures
    let sp = uv * R.xy; let t1 = floor(sp - 0.5) + 0.5; let f = sp - t1; let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f); let w12 = w1 + w2; let p0 = (t1 - 1.0) * R.zw; let p3 = (t1 + 2.0) * R.zw; let p12 = (t1 + w2 / w12) * R.zw;
    var H = textureSampleLevel(tHist, tHist_s, vec2f(p12.x, p0.y), 0.0).xyz * w12.x * w0.y + textureSampleLevel(tHist, tHist_s, vec2f(p0.x, p12.y), 0.0).xyz * w0.x * w12.y + textureSampleLevel(tHist, tHist_s, p12, 0.0).xyz * w12.x * w12.y + textureSampleLevel(tHist, tHist_s, vec2f(p3.x, p12.y), 0.0).xyz * w3.x * w12.y + textureSampleLevel(tHist, tHist_s, vec2f(p12.x, p3.y), 0.0).xyz * w12.x * w3.y;
    H /= w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y; var hy = ycc(max(H, vec3f(0.0)));
    let vel = length(mv * R.xy); let gm = mix(1.35, 0.9, sat(vel * 0.12)); let a = max(m1 - sg * gm, lo); let b = min(m1 + sg * gm, hi); let ce = (a + b) * 0.5; let ex2 = (b - a) * 0.5 + 1e-4; let dv = hy - ce; let k = max(abs(dv.x / ex2.x), max(abs(dv.y / ex2.y), abs(dv.z / ex2.z))); if (k > 1.0) { hy = ce + dv / k; }
    let eau = textureLoad(tD1, px, 0) > textureLoad(tD0, px, 0); let al = select(mix(0.07, 0.14, sat(vel * 0.05)), 0.20, eau); /* l'eau change sans vecteur de mouvement : mémoire courte */ let bv = clamp(round(mv * R.xy * min(1.0, 0.0042 / max((*e)[58].y, 1e-4)) * 0.5), vec2f(-22.0), vec2f(22.0)) + 22.0; return vec4f(rgbc(mix(hy, cur, al)), bv.x * 45.0 + bv.y + 1.0);
  }`);
  const taa = quad(taaNode({ fc }));

  // Bloom : 6 niveaux. La mesure faite sur l'image finale évite que le ciel n'éblouisse tout.
  const chain = []; for (let i = 0, w = w2, h = h2; i < 6; i++, w >>= 1, h >>= 1) chain.push(rt(w, h));
  const downSrc = wf(/* wgsl */`fn dnFS(fc: vec4<f32>, tx: texture_2d<f32>, sm: sampler, first: f32) -> vec4<f32> {
    let sz = vec2f(textureDimensions(tx)); let uv = fc.xy * 2.0 / sz; let t = 1.0 / sz; var s = vec3f(0.0); var w = 0.0;
    for (var i = 0; i < 13; i++) { let o = array<vec2<f32>, 13>(vec2f(0.0), vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(1.0, 1.0), vec2f(-2.0, 0.0), vec2f(2.0, 0.0), vec2f(0.0, -2.0), vec2f(0.0, 2.0), vec2f(-2.0, -2.0), vec2f(2.0, -2.0), vec2f(-2.0, 2.0), vec2f(2.0, 2.0))[i]; var c = textureSampleLevel(tx, sm, uv + o * t, 0.0).xyz; var k = select(select(0.03125, 0.0625, i < 9), 0.125, i < 5);
      if (first > 0.5) { c = c / max(1.0 - lum(c), 0.012); c *= smoothstep(0.75, 2.2, lum(c)); k /= 1.0 + lum(c) * 0.25; } s += c * k; w += k; }
    return vec4f(s / w, 1.0); }`);
  const upSrc = wf(/* wgsl */`fn upFS(fc: vec4<f32>, tx: texture_2d<f32>, sm: sampler) -> vec4<f32> { let t = 1.0 / vec2f(textureDimensions(tx)); let uv = fc.xy * 0.5 * t; var s = vec3f(0.0); for (var i = 0; i < 9; i++) { let o = vec2f(f32(i % 3 - 1), f32(i / 3 - 1)); s += textureSampleLevel(tx, sm, uv + o * t, 0.0).xyz * (2.0 - abs(o.x)) * (2.0 - abs(o.y)); } return vec4f(s / 16.0 * 0.85, 1.0); }`);
  const tex = (t) => { const k = 'tB' + chain.indexOf(t); return G[k] ?? T(k, t.texture); };
  const dn = chain.map((c, i) => { const s = i ? tex(chain[i - 1]) : G.tFinal; return quad(downSrc({ fc, tx: s, sm: samplerOf(s), first: uniform(i ? 0 : 1) })); });
  const up = chain.slice(1).map((c) => { const s = tex(c); return quad(upSrc({ fc, tx: s, sm: samplerOf(s) }), { blending: THREE.AdditiveBlending, transparent: true }); });
  T('tBloom', chain[0].texture);

  // Exposition locale : grille bilatérale 64 x 36 x 12 de la luminance, un pas par diaphragme ; elle rapproche le soleil et l'ombre sans aplatir le détail ni laisser de halo
  const LOC = rt(768, 36), loc = quad(wf(/* wgsl */`fn locFS(fc: vec4<f32>, tFinal: texture_2d<f32>) -> vec4<f32> {
    let sz = vec2f(textureDimensions(tFinal)); let z = floor(fc.x / 64.0); let u = vec2f(fc.x - z * 64.0, fc.y); var s = 0.0; var w = 0.0; let lz = z - 6.5;
    for (var i = 0; i < 81; i++) { let o = (vec2f(f32(i % 9), f32(i / 9)) - 4.0) * 0.375; let q = clamp((u + o) / vec2f(64.0, 36.0), vec2f(0.0), vec2f(0.9999)); let c = lum(textureLoad(tFinal, vec2i(q * sz), 0).xyz); let l = clamp(log2(c / max(1.0 - c, 0.012) + 1e-4), -7.0, 5.0); let d = l - lz; let k = exp(-d * d * 0.45 - dot(o, o) * 0.55) + 1e-6; s += k * l; w += k; }
    return vec4f(s / w, w, 0.0, 1.0); }`)({ fc }));
  T('tLoc', LOC.texture);

  const final = quad(wf(/* wgsl */`fn finFS(fc: vec4<f32>, tFinal: texture_2d<f32>, tBloom: texture_2d<f32>, tBloom_s: sampler, tLoc: texture_2d<f32>, e: ptr<storage, array<vec4<f32>>, read>) -> vec4<f32> {
    let px = vec2i(fc.xy); let R = (*e)[32]; let mx = vec2i(R.xy) - 1; let uv = fc.xy * R.zw; let c4 = textureLoad(tFinal, px, 0); let c = c4.xyz;
    let n = textureLoad(tFinal, max(px - vec2i(0, 1), vec2i(0)), 0).xyz; let s = textureLoad(tFinal, min(px + vec2i(0, 1), mx), 0).xyz; let w = textureLoad(tFinal, max(px - vec2i(1, 0), vec2i(0)), 0).xyz; let o = textureLoad(tFinal, min(px + vec2i(1, 0), mx), 0).xyz;
    let mn = min(c, min(min(n, s), min(w, o))); let mxx = max(c, max(max(n, s), max(w, o))); let am = sqrt(sat(min(mn.y, 1.0 - mxx.y) / max(mxx.y, 1e-4))); let sk = -am * 0.16; var k = max((c + (n + s + w + o) * sk) / (1.0 + 4.0 * sk), vec3f(0.0));
    // flou de mouvement d'une pose au 1/240 s ; déplacement rangé dans l'alpha par la passe temporelle, par pas de 2 pixels
    { let q = round(c4.w) - 1.0; if (q >= 0.0) { let bx = floor(q / 45.0); let bl = (vec2f(bx, q - bx * 45.0) - 22.0) * 2.0; if (dot(bl, bl) > 5.0) { var a = vec3f(0.0); let j = ign(fc.xy, (*e)[36].z) - 0.5; for (var i = 0; i < 8; i++) { a += textureLoad(tFinal, clamp(px + vec2i(round(bl * ((f32(i) + 0.5 + j) / 8.0 - 0.5))), vec2i(0), mx), 0).xyz; } k = a / 8.0; } } }
    k = k / max(1.0 - lum(k), 0.012);
    { let l = clamp(log2(lum(k) + 1e-4), -7.0, 5.0); let z = clamp(l + 6.5, 0.0, 10.999); let g = clamp(uv * vec2f(64.0, 36.0) - 0.5, vec2f(0.0), vec2f(62.999, 34.999)); let g0 = vec2i(g); let f = g - vec2f(g0); var a = 0.0; var b = 0.0;
      for (var i = 0; i < 8; i++) { let o = vec3i(i & 1, (i >> 1) & 1, i >> 2); let t = textureLoad(tLoc, vec2i(g0.x + o.x + (i32(z) + o.z) * 64, g0.y + o.y), 0).xy; let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1) * select(1.0 - fract(z), fract(z), o.z == 1) * (t.y + 1e-4); a += w * t.x; b += w; }
      let B = a / b; let d = B + 2.6; k *= exp2(-d * select(0.20, 0.26, d > 0.0) * (1.0 - 0.8 * (*e)[27].w)); }
    k += textureSampleLevel(tBloom, tBloom_s, uv, 0.0).xyz * mix(0.05, 0.08, (*e)[27].w);
    // réponse d'un capteur : les verts purs tirent vers l'olive
    { let gd = max(0.0, k.y - max(k.x, k.z)); k += vec3f(0.46, -0.05, 0.03) * gd * (1.0 - 0.7 * (*e)[27].w); }
    // mélange des canaux d'un vrai capteur : ni ombre turquoise, ni feuille jaune fluo
    { let l = lum(k); let dy = 1.0 - (*e)[27].w; let cool = sat(max(0.0, min(k.y, k.z) - k.x) / (l + 1e-4) * 2.2) * smoothstep(0.42, 0.14, l) * dy; k = mix(k, l * vec3f(0.985, 1.0, 1.03), 0.62 * cool); let yg = max(0.0, min(k.x, k.y) - k.z); k = mix(k, vec3f(l), 0.16 * dy * smoothstep(0.45, 0.85, yg / (l + 1e-4))); k.z += 0.07 * yg * dy; }
    // courbe filmique douce : pied légèrement appuyé, épaule longue, saturation préservée
    // la nuit, l'œil perd les couleurs
    let lk = lum(k); k = mix(k, lk * vec3f(0.82, 1.0, 1.13), (*e)[27].w * 0.80 * smoothstep(0.9, 0.08, lk)); let x = k * 0.80; var t = (x * (2.51 * x + mix(0.13, 0.17, (*e)[27].w))) / (x * (2.52 * x + 0.80) + 0.18); t = sat3(t); let L = lum(t); t = sat3(mix(vec3f(L), t, mix(0.92, 1.34, smoothstep(0.0, 0.10, L)) - 0.40 * smoothstep(0.60, 1.0, L)));
    t = select(1.055 * pow(t, vec3f(1.0 / 2.4)) - 0.055, t * 12.92, t < vec3f(0.0031308)); /* bruit de capteur : discret le jour, plus présent dans les ombres et la nuit */ let gn = (h2i(vec2i(fc.xy), u32((*e)[36].z) & 63u) + h2i(vec2i(fc.xy) + 4099, u32((*e)[36].z) & 63u) - 1.0) * mix(0.010, 0.022, (*e)[27].w) * (1.0 - 0.6 * L); t += gn; let gr = (ign(fc.xy, (*e)[36].z) + ign(fc.yx + 17.0, (*e)[36].z) - 1.0) / 255.0; return vec4f(t + gr, 1.0);
  }`)({ fc }));

  let ping = 0;
  return {
    R0, R1, sky, ao: () => ao(AO), base: () => sky(R1), fog: () => fog(FOG), comp: () => comp(COMP),
    resolve() {
      renderer.compute(expo); const src = HIST[ping], dst = HIST[1 - ping]; G.tHist.value = src.texture; taa(dst); G.uReset.value = 0; G.tFinal.value = dst.texture; ping = 1 - ping;
      loc(LOC); dn.forEach((p, i) => p(chain[i])); renderer.autoClear = false; for (let i = up.length - 1; i >= 0; i--) up[i](chain[i]); renderer.autoClear = true;
    },
    final: (target = null) => final(target),
  };
}
lib(`fn sat3(c: vec3<f32>) -> vec3<f32> { return clamp(c, vec3f(0.0), vec3f(1.0)); }`);
