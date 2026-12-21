// Petites briques de géométrie : tubes à section variable, fusion, et matière des objets animés.
import * as THREE from 'three';
import { Fn, attribute, varyingProperty, modelWorldMatrix, vec4 } from 'three/tsl';
import { G, fragCoord, wf } from './gpu.js';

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
  m.fragmentNode = G.solid({ p: P, q: Q, n: N, a: A, x: X, fc: fragCoord }); return m;
}
export function solidShadow(idx) { const m = new THREE.NodeMaterial(); m.vertexNode = G.svp[idx]({ p: modelWorldMatrix.mul(vec4(attribute('position'), 1)).xyz }); m.fragmentNode = vec4(1); m.side = THREE.DoubleSide; return m; }
export function initSolid() {
  G.svp = [16, 20].map((k) => wf(`fn svp${k}(p: vec3<f32>, e: ptr<storage, array<vec4<f32>>, read>) -> vec4<f32> { return eM(e, ${k}u) * vec4f(p, 1.0); }`));
  G.solid = wf(/* wgsl */`fn solidFS(p: vec3<f32>, q: vec3<f32>, n: vec3<f32>, a: vec4<f32>, x: vec4<f32>, fc: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>, tS0: texture_depth_2d, tS0_c: sampler_comparison, tS1: texture_depth_2d, tS1_c: sampler_comparison, tFar: texture_2d<f32>, tFar_s: sampler) -> vec4<f32> {
    let cam = (*e)[24].xyz; let V = normalize(cam - p); let h = fb(q.xz * 26.0 + q.y * 19.0, 3); let h2 = fb(q.xy * 7.0 + q.z * 9.0, 3); var N = normalize(n + (vec3f(vn(q.yz * 70.0), vn(q.zx * 70.0), vn(q.xy * 70.0)) - 0.5) * 0.16 * (1.0 - x.y * 0.6)); if (dot(N, V) < -0.2) { N = -N; }
    let st = smoothstep(0.46, 0.60, fb(vec2f(q.x * 6.0 + q.z * 4.0, q.y * 21.0 + q.z * 15.0), 3)); let gr = vn(q.xy * 160.0 + q.z * 90.0); let alb = a.xyz * (0.60 + 0.5 * h2 + 0.2 * h) * mix(1.0, 0.62, st * (1.0 - 0.7 * x.y)) * (0.82 + 0.36 * gr); let sh = shadowAt(e, tS0, tS0_c, tS1, tS1_c, tFar, tFar_s, p, normalize(n), fc.xy); let cano = textureSampleLevel(tFar, tFar_s, muv(p.xz), 0.0).z;
    return shade(e, alb, N, V, x.x, 0.04, x.z * mix(1.0, 0.45, cano), x.w, sh, vec3f(0.06, 0.75, 0.62) * a.w * (0.003 + 0.028 * (*e)[27].w)); }`);
}
export const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
