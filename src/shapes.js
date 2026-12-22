// Petites briques de géométrie : tubes à section variable, fusion, et matière des objets animés.
import * as THREE from 'three';
import { Fn, attribute, instanceIndex, storage, varyingProperty, modelWorldMatrix, vec4 } from 'three/tsl';
import { G, fragCoord, wf, out2 } from './gpu.js';

// Accumulateur : position, normale, uv, et 4 flottants libres par sommet
export class Mesher {
  constructor() { this.p = []; this.n = []; this.u = []; this.a = []; this.x = []; this.i = []; }
  get count() { return this.p.length / 3; }
  v(p, n, u, a, x = [0, 0, 0, 0]) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.u.push(u[0], u[1]); this.a.push(a[0], a[1], a[2], a[3]); this.x.push(x[0], x[1], x[2], x[3]); return this.count - 1; }
  free() { this.p = this.n = this.u = this.a = this.x = this.i = []; } // des centaines de Mo de tableaux JS : sans cela, le ramasse-miettes fige l'image
  tri(a, b, c) { this.i.push(a, b, c); }
  // Tube le long de pts [[x,y,z,r]...], seg côtés ; att(t, ang) -> 4 flottants ; bump(ang, t) multiplie le rayon
  tube(pts, seg, att, { bump, vScale = 1, uRep = 1, cap = false, ext } = {}) {
    const n = pts.length, V = (k) => new THREE.Vector3(pts[k][0], pts[k][1], pts[k][2]), start = this.count, T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), prev = new THREE.Vector3(1, 0, 0); let len = 0;
    for (let k = 0; k < n; k++) {
      T.subVectors(V(Math.min(n - 1, k + 1)), V(Math.max(0, k - 1))).normalize(); N.copy(prev).addScaledVector(T, -prev.dot(T)); if (N.lengthSq() < 1e-4) N.set(0, 0, 1).addScaledVector(T, -T.z); N.normalize(); prev.copy(N); B.crossVectors(T, N); if (k) len += V(k).distanceTo(V(k - 1));
      const t = k / (n - 1), dr = (pts[Math.min(n - 1, k + 1)][3] - pts[Math.max(0, k - 1)][3]) / Math.max(1e-4, V(Math.min(n - 1, k + 1)).distanceTo(V(Math.max(0, k - 1))));
      for (let s = 0; s <= seg; s++) { const g = (s / seg) * Math.PI * 2, c = Math.cos(g), d = Math.sin(g), r = pts[k][3] * (bump ? bump(g, t) : 1), nx = N.x * c + B.x * d, ny = N.y * c + B.y * d, nz = N.z * c + B.z * d, l = 1 / Math.hypot(1, dr); this.v([pts[k][0] + nx * r, pts[k][1] + ny * r, pts[k][2] + nz * r], [(nx - T.x * dr) * l, (ny - T.y * dr) * l, (nz - T.z * dr) * l], [(s / seg) * uRep, len * vScale], att(t, g), ext?.(t, g)); }
    }
    const R = seg + 1; for (let k = 0; k < n - 1; k++) for (let s = 0; s < seg; s++) { const a = start + k * R + s; this.i.push(a, a + 1, a + R, a + 1, a + R + 1, a + R); }
    if (cap) for (const [k, sg] of [[0, -1], [n - 1, 1]]) { T.subVectors(V(Math.min(n - 1, k + 1)), V(Math.max(0, k - 1))).normalize().multiplyScalar(sg); const c = this.v([pts[k][0] + T.x * pts[k][3] * 0.35, pts[k][1] + T.y * pts[k][3] * 0.35, pts[k][2] + T.z * pts[k][3] * 0.35], [T.x, T.y, T.z], [0.5, 0], att(k ? 1 : 0, 0), ext?.(k ? 1 : 0, 0)); for (let s = 0; s < seg; s++) { const a = start + k * R + s; if (sg > 0) this.i.push(c, a, a + 1); else this.i.push(c, a + 1, a); } }
    return this;
  }
  smoothNormals(from = 0) { // recalcule les normales des sommets ajoutés depuis `from`
    const n = this.n, p = this.p; for (let k = from * 3; k < n.length; k++) n[k] = 0;
    for (let k = 0; k < this.i.length; k += 3) { const [a, b, c] = [this.i[k] * 3, this.i[k + 1] * 3, this.i[k + 2] * 3]; if (a < from * 3) continue; const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { n[q] += x; n[q + 1] += y; n[q + 2] += z; } }
    for (let k = from * 3; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; }
    return this;
  }
  geometry(inst = false) {
    const g = inst ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(), f = (a, k) => new THREE.Float32BufferAttribute(a, k);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('a0', f(this.a, 4)); g.setAttribute('a1', f(this.x, 4)); g.setIndex(new THREE.BufferAttribute(this.count > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)); return g;
  }
}

// a0 = couleur linéaire + luminosité propre ; a1.x = rugosité, a1.y = plaque
export function solidMaterial() {
  const m = new THREE.NodeMaterial(), P = varyingProperty('vec3', 'sP'), Q = varyingProperty('vec3', 'sQ'), N = varyingProperty('vec3', 'sN'), A = varyingProperty('vec4', 'sA'), X = varyingProperty('vec4', 'sX');
  m.vertexNode = Fn(() => { const w = modelWorldMatrix.mul(vec4(attribute('position'), 1)).xyz.toVar(); P.assign(w); Q.assign(attribute('position')); N.assign(modelWorldMatrix.mul(vec4(attribute('normal'), 0)).xyz); A.assign(attribute('a0')); X.assign(attribute('a1')); return G.vp({ p: w }); })();
  m.fragmentNode = out2(G.solid({ p: P, q: Q, n: N, a: A, x: X, fc: fragCoord })); return m;
}
export function solidShadow(idx) { const m = new THREE.NodeMaterial(); m.vertexNode = G.svp[idx]({ p: modelWorldMatrix.mul(vec4(attribute('position'), 1)).xyz }); m.fragmentNode = vec4(1); m.side = THREE.DoubleSide; return m; }
export function initSolid() {
  G.svp = [16, 20, 144].map((k) => wf(`fn svp${k}(p: vec3<f32>, e: ptr<storage, array<vec4<f32>>, read>) -> vec4<f32> { return eM(e, ${k}u) * vec4f(p, 1.0); }`));
  G.solid = wf(/* wgsl */`fn solidFS(p: vec3<f32>, q: vec3<f32>, n: vec3<f32>, a: vec4<f32>, x: vec4<f32>, fc: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>, tS0: texture_depth_2d, tS0_c: sampler_comparison, tS1: texture_depth_2d, tS1_c: sampler_comparison, tFar: texture_2d<f32>, tFar_s: sampler) -> vec4<f32> {
    let cam = (*e)[24].xyz; let V = normalize(cam - p); let h = fb(q.xz * 26.0 + q.y * 19.0, 3); let h2 = fb(q.xy * 7.0 + q.z * 9.0, 3); var N = normalize(n + (vec3f(vn(q.yz * 70.0), vn(q.zx * 70.0), vn(q.xy * 70.0)) - 0.5) * 0.16 * (1.0 - x.y * 0.6)); if (dot(N, V) < -0.2) { N = -N; }
    let st = smoothstep(0.46, 0.60, fb(vec2f(q.x * 6.0 + q.z * 4.0, q.y * 21.0 + q.z * 15.0), 3)); let gr = vn(q.xy * 160.0 + q.z * 90.0); let alb = a.xyz * (0.60 + 0.5 * h2 + 0.2 * h) * mix(1.0, 0.62, st * (1.0 - 0.7 * x.y)) * (0.82 + 0.36 * gr); let sh = shadowAt(e, tS0, tS0_c, tS1, tS1_c, tFar, tFar_s, p, normalize(n), fc.xy); let cano = textureSampleLevel(tFar, tFar_s, muv(p.xz), 0.0).z;
    return shade(e, alb, N, V, x.x, 0.04, x.z, x.w, sh, vec3f(0.0)); }`);
}
// Avant-bras et mains du joueur : un maillage (tools/fauna_gen.py), deux instances, onze os chacune (0 avant-bras, 1 paume, 2-10 phalanges)
export function brasMain({ P, N, C, W, I }) {
  const g = new THREE.InstancedBufferGeometry(), at = attribute, set = (k, a, n, q) => g.setAttribute(k, new THREE.BufferAttribute(a, n, q)); set('position', P, 3); set('n0', N, 4, true); set('c0', C, 4, true); set('w0', W, 4, true); g.setIndex(new THREE.BufferAttribute(I, 1)); g.instanceCount = 2;
  const os = new THREE.StorageBufferAttribute(new Float32Array(2 * 11 * 12), 4), d = storage(os, 'vec4', 66).toReadOnly();
  const vs = wf(/* wgsl */`fn mainVS(p: vec3<f32>, n: vec4<f32>, w: vec4<f32>, ii: u32, d: ptr<storage, array<vec4<f32>>, read>) -> mat4x4<f32> { let k = u32(w.x * 255.0 + 0.5); let a = (ii * 11u + k / 16u) * 3u; let b = (ii * 11u + k % 16u) * 3u; let r0 = mix(d[a], d[b], w.y); let r1 = mix(d[a + 1u], d[b + 1u], w.y); let r2 = mix(d[a + 2u], d[b + 2u], w.y); let q = vec4f(p, 1.0); let m = vec4f(n.xyz, 0.0);
    return mat4x4<f32>(vec4f(dot(r0, q), dot(r1, q), dot(r2, q), 1.0), vec4f(dot(r0, m), dot(r1, m), dot(r2, m), 0.0), vec4f(p, w.z), vec4f(n.xyz, w.w)); }`);
  const fs = wf(/* wgsl */`fn peauFS(P: vec4<f32>, Nn: vec4<f32>, Q: vec4<f32>, M: vec4<f32>, c: vec4<f32>, fc: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>, tS0: texture_depth_2d, tS0_c: sampler_comparison, tS1: texture_depth_2d, tS1_c: sampler_comparison, tFar: texture_2d<f32>, tFar_s: sampler) -> vec4<f32> {
    let p = P.xyz; let q = Q.xyz; let V = normalize((*e)[24].xyz - p); var N = normalize(Nn.xyz); let on = step(0.9, c.w); let ec = sat(c.w * 2.0) * (1.0 - on); let pau = smoothstep(0.1, -0.5, M.z); let f = select(q.xz, q.yz, abs(M.x) > 0.7); let u = select(q.xy, f, abs(M.z) < 0.6);
    let cl = vn(u * vec2f(420.0, 300.0)); let gr = 1.0 - abs(vn(u * vec2f(610.0, 470.0) + cl) * 2.0 - 1.0); let g2 = 1.0 - abs(vn(vec2f(u.x + u.y, u.x - u.y) * 380.0 + 3.0) * 2.0 - 1.0); let pl = sin(q.y * 1150.0 + 3.0 * vn(q.xy * vec2f(190.0, 60.0)) + 2.0 * q.x * 160.0) * Q.w;
    var H = 0.00034 * max(gr, g2) * (1.0 - 0.75 * ec); H += 0.00042 * pl * (1.0 - on); H += 0.0005 * vn(u * 90.0) + ec * 0.0004 * vn(q.xy * vec2f(330.0, 40.0)) + on * (0.00012 * vn(vec2f(q.x * 900.0, q.y * 30.0)) - 0.0005 * vn(u * 90.0)) + pau * (1.0 - on) * 0.00016 * sin((q.x + 0.6 * q.y + 0.004 * vn(u * 120.0)) * 5200.0);
    let X = dpdx(p); let Y = dpdy(p); let r1 = cross(Y, N); let r2 = cross(N, X); let dt = dot(X, r1); N = normalize(abs(dt) * N - sign(dt) * (dpdx(H) * r1 + dpdy(H) * r2) * 1.0); if (dot(N, V) < -0.2) { N = -N; }
    var alb = pow(c.xyz, vec3f(2.2)); let mo = fb(u * 26.0, 3); alb *= mix(vec3f(0.78, 0.74, 0.72), vec3f(1.20, 1.16, 1.12), mo); alb *= 1.0 - 0.42 * smoothstep(0.72, 1.0, max(gr, g2)) * (1.0 - on) - 0.25 * smoothstep(0.2, -0.9, pl) * Q.w; let ta = vn(u * 150.0 + 9.0); alb *= 1.0 - 0.35 * smoothstep(0.78, 0.92, ta) * (1.0 - pau) * (1.0 - on); alb = mix(alb, vec3f(0.20, 0.145, 0.095), 0.30 * smoothstep(0.62, 0.80, fb(q.xy * 17.0 + 4.0, 3)) * (1.0 - on));
    let ro = mix(mix(0.50 + 0.14 * cl, 0.40, ec), 0.26 + 0.1 * vn(u * 200.0), on); let sh = shadowAt(e, tS0, tS0_c, tS1, tS1_c, tFar, tFar_s, p, normalize(Nn.xyz), fc.xy);
    let sss = vec3f(1.0, 0.45, 0.30) * 0.04 * (1.0 - ec) * (1.0 - on); return shade(e, alb * (1.0 + sss), N, V, ro, 0.035, mix(0.35, 1.0, M.w), 0.06 * (1.0 - ec), sh, vec3f(0.0)); }`);
  const arg = { p: at('position', 'vec3'), n: at('n0', 'vec4'), w: at('w0', 'vec4'), ii: instanceIndex, d }, m = new THREE.NodeMaterial(), v = ['P', 'N', 'Q', 'M', 'C'].map((k) => varyingProperty('vec4', 'b' + k)), s = new THREE.NodeMaterial();
  m.vertexNode = Fn(() => { const M = vs(arg).toVar(); for (let k = 0; k < 4; k++) v[k].assign(M.element(k)); v[4].assign(at('c0', 'vec4')); return G.vp({ p: M.element(0).xyz }); })(); m.fragmentNode = out2(fs({ P: v[0], Nn: v[1], Q: v[2], M: v[3], c: v[4], fc: fragCoord })); m.side = THREE.DoubleSide;
  s.vertexNode = Fn(() => G.svp[0]({ p: vs(arg).element(0).xyz }))(); s.fragmentNode = vec4(1); s.side = THREE.DoubleSide; const mk = (t) => { const o = new THREE.Mesh(g, t); o.frustumCulled = false; return o; };
  return { mesh: mk(m), shadow: mk(s), os, put(k, b, M) { const t = M.elements, a = os.array, o = (k * 11 + b) * 12; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) a[o + r * 4 + c] = t[c * 4 + r]; } };
}
export const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
