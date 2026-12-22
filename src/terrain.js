// Terrain CDLOD (une grille instanciée) et matières PBR ; même quadtree pour la surface de l'eau.
import * as THREE from 'three';
import { Fn, attribute, instanceIndex, storage, varyingProperty, vec4, instanceIndex as cid, storageTexture, uniform } from 'three/tsl';
import { G, fragCoord, T, wf, lib, out2 } from './gpu.js';
import { E, I } from './common.js';

const MAXN = 1024, GRID = 64, RK = 4.4;

lib(/* wgsl */`
struct Mat { a: vec3<f32>, h: f32, n: vec3<f32>, r: f32, o: f32 };
fn gtex(tA: texture_2d_array<f32>, tB: texture_2d_array<f32>, s: sampler, l: i32, uv: vec2<f32>, dx: vec2<f32>, dy: vec2<f32>, far: f32) -> array<vec4<f32>, 2> {
  var fA = vec4f(0.0); var fB = vec4f(0.0);
  if (far > 0.0) { const M2 = mat2x2<f32>(0.115, 0.071, -0.071, 0.115); let u2 = M2 * uv; let gx = M2 * dx; let gy = M2 * dy; fA = textureSampleGrad(tA, s, u2, l, gx, gy); fB = textureSampleGrad(tB, s, u2, l, gx, gy);
    if (far >= 1.0) { return array<vec4<f32>, 2>(fA, fB); } }
  let k = vn(uv * 0.33 + f32(l) * 7.1) * 6.0; let i = floor(k); let f = fract(k); let oa = sin(vec2f(3.0, 7.0) * i) * 0.5; let ob = sin(vec2f(3.0, 7.0) * (i + 1.0)) * 0.5;
  let a = textureSampleGrad(tA, s, uv + oa, l, dx, dy); let b = textureSampleGrad(tA, s, uv + ob, l, dx, dy); let w = smoothstep(0.2, 0.8, f - 0.25 * (a.w - b.w));
  return array<vec4<f32>, 2>(mix(mix(a, b, w), fA, far), mix(mix(textureSampleGrad(tB, s, uv + oa, l, dx, dy), textureSampleGrad(tB, s, uv + ob, l, dx, dy), w), fB, far));
}
fn matAt(tA: texture_2d_array<f32>, tB: texture_2d_array<f32>, s: sampler, l: i32, sc: f32, p: vec3<f32>, N: vec3<f32>, dx: vec3<f32>, dy: vec3<f32>, near: f32) -> Mat {
  var w = pow(abs(N), vec3f(5.0)); w /= w.x + w.y + w.z; w = max(w - 0.12, vec3f(0.0)); w /= w.x + w.y + w.z; var c = vec4f(0.0); var n = vec3f(0.0); var r = vec2f(0.0);
  if (w.y > 0.0) { let q = gtex(tA, tB, s, l, p.xz / sc, dx.xz / sc, dy.xz / sc, near); let t = q[1].xy * 2.0 - 1.0; c += q[0] * w.y; r += q[1].zw * w.y; n += w.y * vec3f(t.x, 0.0, -t.y); }
  if (w.x > 0.0) { let q = gtex(tA, tB, s, l, vec2f(p.z, -p.y) / sc, vec2f(dx.z, -dx.y) / sc, vec2f(dy.z, -dy.y) / sc, near); let t = q[1].xy * 2.0 - 1.0; c += q[0] * w.x; r += q[1].zw * w.x; n += w.x * vec3f(0.0, t.y, t.x); }
  if (w.z > 0.0) { let q = gtex(tA, tB, s, l, vec2f(p.x, -p.y) / sc, vec2f(dx.x, -dx.y) / sc, vec2f(dy.x, -dy.y) / sc, near); let t = q[1].xy * 2.0 - 1.0; c += q[0] * w.z; r += q[1].zw * w.z; n += w.z * vec3f(t.x, t.y, 0.0); }
  const TI = array<vec4<f32>, 12>(vec4f(1.0, 1.0, 1.0, 1.0), vec4f(0.68, 0.88, 0.74, 0.95), vec4f(0.50, 0.62, 0.42, 0.85), vec4f(1.0), vec4f(0.9, 0.92, 0.95, 0.7), vec4f(1.05, 1.02, 0.96, 0.8), vec4f(0.85, 0.87, 0.9, 0.55), vec4f(0.66, 0.68, 0.70, 0.30), vec4f(0.9, 0.95, 1.0, 0.5), vec4f(0.80, 0.73, 0.60, 0.45), vec4f(0.38, 0.52, 0.27, 0.6), vec4f(1.0));
  let ti = TI[l]; return Mat(mix(vec3f(lum(c.xyz)), c.xyz, ti.w) * ti.xyz, c.w, n, r.x, r.y);
}
// Relief fin de la roche, absent de la carte de hauteur : blocs découpés par des bancs et deux familles de joints, à deux échelles
fn rockB(q0: vec2<f32>, bed: i32, w: f32) -> vec2<f32> { let k = vec2i(bed * 57, bed * 113); let gb = bed >> 2u; let kg = vec2i(gb * 57, gb * 113); let q1 = q0 + vec2f(h2i(kg, 1u), h2i(kg + 7, 1u)) * 3.0; let q = q1 + 0.14 * sin(q1.yx * 1.7 + f32(gb)) + 0.22 * sin(q1.yx * 0.71 + q1 * 0.4 + 2.0) + 0.26 * sin(q1 * 1.9 + f32(gb) * 2.1); let i = vec2i(floor(q)) + k; let f = fract(q); let u = smoothstep(vec2f(0.5 - w), vec2f(0.5 + w), f);
  let a = h2i(i, 1u); let b = h2i(i + vec2i(1, 0), 1u); let c = h2i(i + vec2i(0, 1), 1u); let d = h2i(i + vec2i(1, 1), 1u); let t = (f.x - f.y) * 0.85; let s = floor(vec4f(a, b, c, d) * 2.4) * 0.5 + (vec4f(a, b, c, d) - 0.5) * t;
  let g = max(vec2f(0.0), 1.0 - abs(f - 0.5) / w) * min(vec2f(1.0), 1.4 * abs(vec2f(mix(s.x - s.y, s.z - s.w, u.y), mix(s.x - s.z, s.y - s.w, u.x)))); return vec2f(mix(mix(s.x, s.y, u.x), mix(s.z, s.w, u.x), u.y), max(g.x, g.y)); } // deux blocs de même saillie se soudent : le joint disparaît
fn rockJ(j0: vec3<f32>, w: f32) -> vec2<f32> { let j = vec3f(j0.x + 0.16 * sin(j0.x * 2.1) + 0.45 * sin(j0.x * 0.77), j0.yz); let b = i32(floor(j.x)); let f = fract(j.x); let u = smoothstep(0.5 - w, 0.5 + w, f); let m = rockB(j.yz, b, w); let n = rockB(j.yz, b + 1, w); let r = mix(m, n, u); return vec2f(r.x, max(r.y, max(0.0, 1.0 - abs(f - 0.5) / w) * min(1.0, 1.4 * abs(m.x - n.x)))); }
// x : saillie, y : fissure, z : ton du bloc
fn rockF(p: vec3<f32>) -> vec3<f32> { let q = vec2f(p.x + p.y * 0.62, p.z - p.y * 0.71); let a = fb(q * 0.15, 3); let c1 = (vn(q * 1.7 + 3.0) - 0.5) * 0.17; let c2 = (vn(q * 2.6 + 31.0) - 0.5) * 0.13; let j = vec3f(p.x * 0.09 + p.y * 0.57 - p.z * 0.06 + a * 1.1 + c1, p.x * 0.30 + p.y * 0.04 + p.z * 0.17 + a * 0.8 + c2, p.z * 0.37 - p.x * 0.20 - p.y * 0.09 - a * 0.7 + c1 - c2);
  let m = 0.12 + 0.88 * smoothstep(0.40, 0.80, vn(q * 0.06 + 5.0)); let b = rockJ(j, 0.10 + 0.24 * smoothstep(0.30, 0.66, vn(q * 0.13 + 17.0))); // arêtes vives ou rongées selon l'endroit ; le détail fin vient des photos de roche : un second réseau de joints calculé se lisait comme des rayures
  return vec3f((a - 0.5) * 1.5 + (b.x - 0.5) * 1.6 * m - b.y * b.y * 0.16 * m, pow(b.y, 7.0) * m, mix(0.5, b.x * 0.65 + 0.175, m)); }
fn rockD(p: vec3<f32>) -> f32 { return rockF(p).x; }
fn rockM(ny: f32, d: f32) -> f32 { return smoothstep(0.19, 0.33, 1.0 - ny) * smoothstep(135.0, 95.0, d); }
// hauteur du sol affiché, relief de la roche compris
fn gndAt(tH: texture_2d<f32>, tNrm: texture_2d<f32>, p: vec2<f32>) -> f32 { let N = nrmDec(textureLoad(tNrm, vec2i(muv(p) * 4096.0), 0)); let k = rockM(N.y, 0.0) * 0.8; var y = hAt(tH, p); if (k > 0.0) { var d = 0.0; for (var i = 0; i < 2; i++) { let q = p - N.xz * d; y = hAt(tH, q); d = rockD(vec3f(q.x, y, q.y)) * k; } y += d * N.y; } return y; }
fn torus(p: vec2<f32>, c: vec2<f32>, sz: f32) -> vec3<f32> { let d = abs(p - c); return vec3f(fract(p / sz), smoothstep(sz * 0.5, sz * 0.42, max(d.x, d.y))); }
`);

export function makeTerrain(world) {
  const { bounds } = world, P = 128, attr = new THREE.StorageBufferAttribute(new Float32Array(MAXN * 4), 4), wAttr = new THREE.StorageBufferAttribute(new Float32Array(MAXN * 4), 4);
  // Pyramide de bornes
  const pyr = [bounds]; for (let n = P / 2; n >= 1; n >>= 1) { const s = pyr.at(-1), m = n * 2, o = new Float32Array(n * n * 3); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let lo = 1e9, hi = -1e9, w = 0; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = ((j * 2 + b) * m + i * 2 + a) * 3; lo = Math.min(lo, s[k]); hi = Math.max(hi, s[k + 1]); w = Math.max(w, s[k + 2]); } o.set([lo, hi, w], (j * n + i) * 3); } pyr.push(o); }
  const g = new THREE.BufferGeometry(), v = [], ix = [], R = GRID + 1;
  for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) v.push(i, j);
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const a = j * R + i; if ((i + j) & 1) ix.push(a, a + R, a + 1, a + 1, a + R, a + R + 1); else ix.push(a, a + R, a + R + 1, a, a + R + 1, a + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(R * R * 3), 3)); g.setAttribute('gp', new THREE.Float32BufferAttribute(v, 2)); g.setIndex(ix);

  const N1 = 1024, far = new THREE.StorageTexture(N1, N1); far.type = THREE.HalfFloatType; far.format = THREE.RGBAFormat; far.minFilter = far.magFilter = THREE.LinearFilter; far.generateMipmaps = false; T('tFar', far);
  const inst = () => { const o = new THREE.Mesh(new THREE.InstancedBufferGeometry().copy(g)); o.frustumCulled = false; return o; };
  const tM = inst(), wM = inst(), igT = tM.geometry, igW = wM.geometry;
  const nodes = storage(attr, 'vec4', MAXN).toReadOnly(), wnodes = storage(wAttr, 'vec4', MAXN).toReadOnly();

  const grid = wf(/* wgsl */`fn gridPos(gp: vec2<f32>, nd: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>) -> vec2<f32> {
    let st = nd.z / ${GRID}.0; let p = nd.xy + gp * st; let c = (*e)[24].xyz; let d = length(vec3f(p - c.xz, (*e)[58].x));
    let m = smoothstep(0.72, 0.95, d / (nd.z * ${RK})); return p - fract(gp * 0.5) * 2.0 * st * m; }`);
  G.gridPos = grid;
  const h2 = wf(`fn hNode(tH: texture_2d<f32>, tNrm: texture_2d<f32>, tNrm_s: sampler, p: vec2<f32>, e: ptr<storage, array<vec4<f32>>, read>) -> mat4x4<f32> { let q = vec3f(p.x, hAt(tH, p), p.y); let N = nrmDec(textureSampleLevel(tNrm, tNrm_s, muv(p), 0.0)); let k = rockM(N.y, distance(q, (*e)[24].xyz)) * 0.8; if (k <= 0.0) { return mat4x4<f32>(vec4f(q, 1.0), vec4f(0.0), vec4f(q, 0.0), vec4f(0.0)); }
    let d = rockF(q).x; return mat4x4<f32>(vec4f(q + N * d * k, 1.0), vec4f(0.0), vec4f(q, 0.0), vec4f(0.0)); }`);
  const mat = new THREE.NodeMaterial(), vP = varyingProperty('vec3', 'vP'), vG = varyingProperty('vec3', 'vG'), vQ = varyingProperty('vec3', 'vQ'); // vQ : point avant déplacement, d'où l'on relit le relief exact
  mat.vertexNode = Fn(() => { const xz = grid({ gp: attribute('gp', 'vec2'), nd: nodes.element(instanceIndex) }).toVar(); const M = h2({ p: xz }).toVar(); vP.assign(M.element(0).xyz); vG.assign(M.element(1).xyz); vQ.assign(M.element(2).xyz); return G.vp({ p: vP }); })();
  mat.fragmentNode = out2(wf(/* wgsl */`fn terrainFS(p: vec3<f32>, rg: vec3<f32>, q0: vec3<f32>, fc: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>, tNrm: texture_2d<f32>, tNrm_s: sampler, tBioA: texture_2d<f32>, tBioA_s: sampler, tBioB: texture_2d<f32>, tSoil: texture_2d<f32>, tFlow: texture_2d<f32>,
    tGA: texture_2d_array<f32>, tGB: texture_2d_array<f32>, tGA_s: sampler, tS0: texture_depth_2d, tS0_c: sampler_comparison, tS1: texture_depth_2d, tS1_c: sampler_comparison, tFar: texture_2d<f32>, tFar_s: sampler, tTrail: texture_2d<f32>, tTrail_s: sampler, tWave: texture_2d<f32>, tWave_s: sampler, tPied: texture_2d<f32>) -> vec4<f32> {
    let dx = dpdx(p); let dy = dpdy(p); let cam = (*e)[24].xyz; let dist = distance(cam, p); let V = (cam - p) / dist; let time = (*e)[24].w; let uv = muv(p.xz);
    let nm = textureSample(tNrm, tNrm_s, uv); var N = nrmDec(nm); let kr = smoothstep(0.19, 0.33, 1.0 - N.y) * smoothstep(1100.0, 700.0, dist) * 0.8; var rf = vec3f(0.0, 0.0, 0.5); if (kr > 0.0) { rf = rockF(q0); } let rk = rf.x * kr; let rkx = dpdx(rk); let rky = dpdy(rk); let qx = dpdx(q0); let qy = dpdy(q0); let cav = (nm.z - 0.5) * 2.0; let hw = (nm.w * 255.0 - 127.5) / 21.0;
    let n1 = fb(p.xz * 0.11, 4); let n2 = fb(p.xz * 0.9 + 40.0, 3); let nb = fb(p.xz * 0.012 + 9.0, 3); let wp = uv + (vec2f(n2, n1) - 0.5) * 0.0035;
    let A = textureSampleLevel(tBioA, tBioA_s, wp, 0.0); let B = textureSampleLevel(tBioB, tBioA_s, wp, 0.0); let S = textureSampleLevel(tSoil, tBioA_s, wp, 0.0); let fl = textureSampleLevel(tFlow, tBioA_s, uv, 0.0);
    var gr0 = rg; var Nt = N; var Ns = N; { let N0 = nrmDec(nm); let k0 = kr; if (k0 > 0.0) { let T0 = normalize(cross(N0, vec3f(0.0, 0.0, 1.0))); let B0 = cross(N0, T0); let de = clamp(dist * 0.004, 0.04, 1.4); if (dist < 40.0) { gr0 = (T0 * (rockF(q0 + T0 * de).x * k0 - rk) + B0 * (rockF(q0 + B0 * de).x * k0 - rk)) / de; } else { let r1 = cross(qy, N0); let r2 = cross(N0, qx); let dt = dot(qx, r1); gr0 = (r1 * rkx + r2 * rky) * sign(dt) / max(abs(dt), 1e-7); let gl = length(gr0); gr0 *= min(1.0, 2.5 / max(gl, 1e-4)); } Nt = normalize(N0 - gr0); Ns = Nt; let Ng = normalize(cross(dy, dx)); Nt = normalize(Nt + Ng * sign(dot(Ng, V)) * 2.6 * smoothstep(120.0, 60.0, dist)); } } // normale du relief déplacé : aucun sol meuble sur ses faces raides
    let sl = 1.0 - min(N.y, mix(N.y, Ns.y, 0.55 * smoothstep(0.35, 0.75, kr))); let nz = (n1 - 0.5) * 1.2 + (n2 - 0.5) * 0.7; let wear = (S.y - 0.5) * 2.0; let moist = S.x;
    let nf = fb(p.xz * 2.3 + p.y * 1.7, 4) - 0.5; let steep = smoothstep(0.19, 0.36, sl + nz * 0.10 + nf * 0.24 - wear * 0.05); let pd = textureSampleLevel(tPied, tFar_s, uv, 0.0).x; let pk = smoothstep(0.30, 0.95, pd + (n2 - 0.5) * 0.6); let rockK = smoothstep(0.24, 0.80, max(steep, B.x * smoothstep(0.08, 0.24, sl + nz * 0.16)) * (1.0 - 0.9 * pk)); // pas de roche à demi transparente dans la litière
    let river = fl.w * smoothstep(1.6 + nz, 0.1, hw) ; let sea = smoothstep(2.5, 0.0, p.y); let under = smoothstep(0.1, -0.3, hw); let soft = 1.0 - rockK;
    N = normalize(N - gr0 * 0.9);
    var w = array<f32, 12>();
    w[0] = A.x * soft * (0.95 + nz * 0.8); w[1] = (A.x * smoothstep(0.55, 0.9, moist + nz * 0.45) * 0.55 + A.z * 0.55 + B.z * 0.35) * soft; w[2] = (A.w * (1.0 - B.w) + A.z * 0.35 + B.x * 0.35 * smoothstep(0.35, 0.6, moist)) * soft * (0.9 + nz * 0.4);
    w[3] = (A.y * 1.1 + under * (1.0 - river) * (1.0 - sea) * 1.5) * soft; w[4] = river * 2.2 * (0.75 + nz) + sea * B.y * steep; w[5] = max(B.y * 1.4, under * sea * 2.0 * (1.0 - A.y)) * soft;
    w[6] = (B.x * 0.75 * (0.7 + nz) + smoothstep(0.1, 0.8, wear) * 0.5 * (B.x + B.w * 0.6) + B.w * smoothstep(0.45, 0.75, n1) * 0.4) * soft * (1.0 - sea);
    let mossy = smoothstep(0.42, 0.7, moist + nz * 0.25 + N.y * 0.25 - 0.1); w[8] = rockK * max(B.z, B.y) * 1.5; w[9] = rockK * mossy * 1.3 * (1.0 - B.y); w[7] = rockK * (1.0 - mossy) * 1.35 * (1.0 - max(B.z, B.y) * 0.8);
    w[10] = (A.w * B.w * 0.75 + B.x * 0.3 * (1.0 - moist)) * soft; w[11] = A.x * soft * (0.55 - nz * 0.9) * moist * 1.1 + A.y * 0.4 * (1.0 - under);
    w[0] += pk * soft * A.x * 0.7; w[11] += pk * soft * (A.x + A.z) * 0.6 * smoothstep(0.3, 0.6, moist + nz * 0.3); // au pied : litière et humus
    w[2] += w[1] * 0.6; w[11] += w[1] * 0.7; w[1] = 0.0;
    const SC = array<f32, 12>(2.1, 2.7, 2.0, 2.6, 1.7, 2.6, 2.4, 7.5, 6.5, 4.6, 2.2, 2.5);
    var id = vec3i(0); var bw = vec3f(-1.0);
    for (var i = 0; i < 12; i++) { let v = w[i]; if (v > bw.x) { bw = vec3f(v, bw.xy); id = vec3i(i, id.xy); } else if (v > bw.y) { bw = vec3f(bw.x, v, bw.y); id = vec3i(id.x, i, id.y); } else if (v > bw.z) { bw.z = v; id.z = i; } }
    bw = max(bw, vec3f(0.0)); bw /= bw.x + 1e-4;  let near = smoothstep(45.0, 170.0, dist);
    let m0 = matAt(tGA, tGB, tGA_s, id.x, SC[id.x], p, Nt, dx, dy, near); var M = m0;
    if (bw.y > 0.12) {
      let m1 = matAt(tGA, tGB, tGA_s, id.y, SC[id.y], p, Nt, dx, dy, near); var m2 = m1; if (bw.z > 0.25) { m2 = matAt(tGA, tGB, tGA_s, id.z, SC[id.z], p, Nt, dx, dy, near); }
      var b = vec3f(m0.h * 0.9 + bw.x, m1.h * 0.9 + bw.y - 1.1 * smoothstep(0.30, 0.12, bw.y), select(-9.0, m2.h * 0.9 + bw.z - 1.1 * smoothstep(0.45, 0.25, bw.z), bw.z > 0.25)); /* une matière entre en fondu, sans bord net */ let mx = max(b.x, max(b.y, b.z)) - mix(0.14, 0.34, smoothstep(0.05, 0.35, min(rockK, 1.0 - rockK) * 2.0)); b = max(b - mx, vec3f(0.0)); b /= b.x + b.y + b.z;
      M = Mat(m0.a * b.x + m1.a * b.y + m2.a * b.z, m0.h * b.x + m1.h * b.y + m2.h * b.z, m0.n * b.x + m1.n * b.y + m2.n * b.z, dot(vec3f(m0.r, m1.r, m2.r), b), dot(vec3f(m0.o, m1.o, m2.o), b));
    }
    var alb = M.a; var rough = M.r; var ao = clamp(1.0 + rk * 0.35, 0.45, 1.1) * (1.0 - 0.38 * rf.y * kr) * mix(1.0, M.o, 0.85) * (0.82 + 0.18 * clamp(1.0 + cav * 1.6, 0.0, 1.2)) * (1.0 - 0.45 * smoothstep(0.55, 1.0, pd));
    alb *= 1.0 - 0.38 * pk * (1.0 - B.y); rough = mix(rough, rough * 0.8, pk * moist); // terre humide au pied
    alb *= 0.78 + 0.44 * nb + (n1 - 0.5) * 0.22; alb *= mix(vec3f(1.0), vec3f(0.80, 0.98, 0.72), (1.0 - 0.85 * A.x) * soft * smoothstep(0.35, 0.75, moist) * (1.0 - sea) * (1.0 - under));
    { let hs = p.y + (n1 - 0.5) * 7.0 + p.x * 0.07 - p.z * 0.045; let st = vn(vec2f(hs * 0.42, 3.0)) * 0.5 + vn(vec2f(hs * 1.7, 9.0)) * 0.3 + vn(vec2f(hs * 5.1, 21.0)) * 0.2; alb *= mix(vec3f(1.0), mix(vec3f(1.12, 0.98, 0.84), vec3f(0.90, 0.98, 1.06), vn(vec2f(hs * 0.21, 40.0))) * (0.76 + 0.48 * smoothstep(0.2, 0.8, st)) * (0.70 + 0.60 * rf.z) * (1.0 - 0.28 * rf.y * kr), rockK * (1.0 - 0.5 * mossy)); } // strates
    alb = mix(alb, vec3f(0.36, 0.28, 0.17) * (0.7 + 0.6 * M.h), rockK * B.y * 0.75 * smoothstep(0.42, 0.62, 0.5 + nf * 0.9 + (N.y - 0.75) * 0.7 + smoothstep(0.55, 0.95, steep) * -0.12)); // sable déposé sur les replats
    { let dr = smoothstep(0.52, 0.80, vn(vec2f(p.x * 0.9 - p.z * 0.7, p.y * 0.07 + 5.0)) * 0.65 + vn(vec2f(p.x * 2.9 + p.z * 2.3, p.y * 0.13)) * 0.35) * smoothstep(0.25, 0.6, sl); let li = smoothstep(0.60, 0.72, fb(p.xz * 0.9 + p.y * 0.8, 4)); // coulures sombres, lichens
      alb *= mix(vec3f(1.0), vec3f(0.98, 1.0, 0.90) * mix(1.0, 0.74, dr), rockK); alb = mix(alb, vec3f(0.155, 0.165, 0.120) * (0.6 + 0.8 * M.h), li * rockK * 0.45 * (1.0 - dr)); }
    alb = mix(alb, lum(alb) * vec3f(1.22, 1.0, 0.76), 0.75 * smoothstep(1.2, 1.6, alb.x / max(alb.y, 1e-3))); alb *= mix(mix(vec3f(1.0), vec3f(0.58, 0.48, 0.37), A.x), vec3f(0.72), rockK); alb = mix(alb, alb * vec3f(0.66, 0.74, 0.80), B.z * 0.55); // basalte bleuté sous les îles
    { let m = max(alb.x, max(alb.y, alb.z)); let st = (m - min(alb.x, min(alb.y, alb.z))) / max(m, 1e-4); alb = mix(vec3f(lum(alb)), alb, min(1.0, 0.52 / max(st, 1e-3))); } // aucun sol naturel n'est plus saturé
    // teinte de l'herbe au loin, là où les brins ne sont plus dessinés
    let gr = (A.w + A.z * 0.8 + A.x * 0.55 + A.y * 0.5) * soft * smoothstep(0.1, 0.5, hw); let gc = mix(mix(vec3f(0.052, 0.080, 0.028), vec3f(0.102, 0.112, 0.044), B.w * 0.6 + nz * 0.15) * (0.7 + 0.7 * n1), vec3f(0.020, 0.030, 0.011) * (0.5 + 1.3 * n2), smoothstep(0.25, 0.6, A.x + A.y * 0.5)); alb = mix(alb, gc, gr * 0.72 * smoothstep(35.0, 95.0, dist)); alb *= mix(vec3f(1.0), mix(vec3f(0.42, 0.50, 0.36), vec3f(0.78, 0.74, 0.64), A.x), sat(gr * 1.1) * smoothstep(95.0, 50.0, dist) * step(0.0, hw)); // sol à l'ombre des brins
    let wetF = max(smoothstep(0.55 + nz * 0.3 + sea * B.y * 0.7, 0.02 + sea * B.y * 0.35, hw), A.y * 0.55 * smoothstep(0.62, 0.4, M.h)); alb *= mix(1.0, 0.42, wetF); rough = mix(rough, 0.16, wetF * 0.8); rough = mix(rough, 1.0, smoothstep(0.0, -0.08, hw)); /* sous l'eau, le fond ne brille pas */
    N = normalize(N + M.n * (1.15 - 0.6 * under) * mix(1.0, 0.55, wetF));
    var em = vec3f(0.0); let nt = (*e)[27].w;
    let tr = torus(p.xz, (*e)[34].xz, 64.0); let tk = textureSampleLevel(tTrail, tTrail_s, tr.xy, 0.0); let mossK = (w[1] + w[11] + w[0] * 0.5 + w[2] * 0.4) * step(0.0, hw);
    let cell = smoothstep(0.35, 0.8, M.h) * (0.5 + 0.5 * vn(p.xz * 23.0)); alb *= 1.0 - 0.35 * tk.y * tr.z * step(0.0, hw);
    if (under > 0.0 && hw > -5.9) { let q = p.xz * 0.42; let c1 = textureSampleLevel(tWave, tWave_s, q + time * 0.045, 1.5).z; let c2 = textureSampleLevel(tWave, tWave_s, q * 1.3 - time * 0.053, 1.5).z; alb *= 1.0 + 0.75 * smoothstep(70.0, 25.0, dist) * under * pow(sat(1.0 - abs(c1 + c2 - 1.0) * 3.4), 5.0) * smoothstep(-6.0, -2.0, hw) * smoothstep(0.0, 0.8, -hw); }
    let sh = shadowAt(e, tS0, tS0_c, tS1, tS1_c, tFar, tFar_s, p, nrmDec(nm), fc.xy) * smoothstep(-0.12, 0.08, dot(nrmDec(nm), (*e)[25].xyz)); let cano = textureSampleLevel(tFar, tFar_s, uv, 0.0).z; alb *= mix(vec3f(1.0), vec3f(1.06, 0.97, 0.88), cano); alb *= mix(1.0, 0.38, sat(cano * 1.6) * soft * smoothstep(60.0, 220.0, dist));
    return shade(e, alb, N, V, rough, 0.04, ao, 0.0, sh, em);
  }`)({ p: vP, rg: vG, q0: vQ, fc: fragCoord }));
  tM.material = mat;

  // --- ombre lointaine : marche vers l'astre dans la carte de hauteur
  const uRow = uniform(0, 'uint'), rows = 32;
  const farCS = wf(/* wgsl */`fn farCS(i: u32, row: u32, o: texture_storage_2d<rgba16float, write>, tH: texture_2d<f32>, tCan: texture_2d<f32>, tCan_s: sampler, e: ptr<storage, array<vec4<f32>>, read>) -> void {
    let c = vec2u(i % ${N1}u, i / ${N1}u + row * ${rows}u); let p = (vec2f(c) + 0.5) * 4.0 - 2048.0; let L = (*e)[25].xyz; let hl = max(length(L.xz), 0.02); let d = L.xz / hl; let tn = max(L.y, 0.02) / hl; let h0 = hAt(tH, p);
    var a = -99.0; var b = -99.0; var t = 5.0; for (var k = 0; k < 44; k++) { let q = p + d * t; let h = hAt(tH, q) - t * tn; a = max(a, h); b = max(b, h + textureSampleLevel(tCan, tCan_s, muv(q), 0.0).x * 0.92); t += 3.0 + t * 0.105; }
    var cn = 0.0; for (var k = 0; k < 8; k++) { let q = p + vec2f(cos(f32(k) * 0.785), sin(f32(k) * 0.785)) * (3.0 + 5.0 * f32(k & 1)); cn += smoothstep(1.5, 14.0, textureSampleLevel(tCan, tCan_s, muv(q), 0.0).x); }
    let hc = textureSampleLevel(tCan, tCan_s, muv(p), 0.0).x; textureStore(o, c, vec4f(a, max(a, b), cn / 8.0, h0 + hc));
  }`);
  const farC = Fn(() => { farCS({ i: cid, row: uRow, o: storageTexture(far) }); })().compute(N1 * rows); let row = 0;

  const planes = E.subarray(I.PLANES * 4, I.PLANES * 4 + 24);
  const vis = (x0, y0, z0, x1, y1, z1) => { for (let i = 0; i < 24; i += 4) { const a = planes[i], b = planes[i + 1], c = planes[i + 2]; if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + planes[i + 3] < 0) return false; } return true; };
  let nt = 0, nw = 0, cx = 0, cy = 0, cz = 0;
  // chutes : la nappe d'eau garde une maille fine de plus loin
  const fine = (x, z, s) => { const h = s / 2; if (s <= 32) { if (nw < MAXN) wAttr.array.set([x, z, s, 0], nw++ * 4); return; } for (const [a, b] of [[x, z], [x + h, z], [x, z + h], [x + h, z + h]]) { const lv = Math.log2(h / 32), n = P >> lv, k = (Math.round((b + 2048) / h) * n + Math.round((a + 2048) / h)) * 3, q = pyr[lv]; if (q[k + 2] === 2) fine(a, b, h); else if (q[k + 2] && nw < MAXN) wAttr.array.set([a, b, h, 0], nw++ * 4); } };
  const visit = (x, z, s) => {
    let lo = -75, hi = 0, wet = 1; const lv = Math.log2(s / 32);
    if (s < 4096 && Math.abs(x + s / 2) < 2048 && Math.abs(z + s / 2) < 2048) { const n = P >> lv, k = (Math.round((z + 2048) / s) * n + Math.round((x + 2048) / s)) * 3, b = pyr[lv]; lo = b[k]; hi = b[k + 1]; wet = b[k + 2]; } else if (s >= 4096) hi = 700; // à cheval sur l'île et la mer
    if (!vis(x, lo - 1, z, x + s, Math.max(hi, wet ? 3 : -99) + 1, z + s)) return;
    const dx = Math.max(x - cx, 0, cx - x - s), dz = Math.max(z - cz, 0, cz - z - s), d = Math.hypot(dx, dz, cy);
    if (s > 32 && d < s * RK / 2) { const h = s / 2; visit(x, z, h); visit(x + h, z, h); visit(x, z + h, h); visit(x + h, z + h, h); return; }
    if (hi > -20 && nt < MAXN) attr.array.set([x, z, s, 0], nt++ * 4); if (wet === 2 && s > 32) fine(x, z, s); else if (wet && nw < MAXN) wAttr.array.set([x, z, s, 0], nw++ * 4);
  };
  return {
    mesh: tM, water: wM, wnodes,
    update(renderer, cam) {
      nt = nw = 0; cx = cam.x; cz = cam.z; cy = E[I.PCAM * 4]; visit(-8192, -8192, 16384); igT.instanceCount = nt; igW.instanceCount = nw; attr.needsUpdate = wAttr.needsUpdate = true;
      uRow.value = row; row = (row + 1) % (N1 / rows); renderer.compute(farC);
    },
    settle(renderer) { for (let i = 0; i < N1 / rows; i++) { uRow.value = i; renderer.compute(farC); } },
    stats: () => [nt, nw],
  };
}
