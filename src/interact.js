// Traces du joueur : champ d'écrasement et d'empreintes, ronds dans l'eau, ondes lumineuses, spores.
import * as THREE from 'three';
import { Fn, instanceIndex, storageTexture, texture, uniform, attribute, storage, varyingProperty } from 'three/tsl';
import { G, fragCoord, T, lib, wf } from './gpu.js';
import { E, I } from './common.js';

const S = 512, ST = 1024, NP = 1536;
const stex = (S) => { const t = new THREE.StorageTexture(S, S); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; };

export function makeInteract(renderer) {
  const tr = [stex(ST), stex(ST)], rp = [stex(S), stex(S)]; T('tTrail', tr[0]); T('tRip', rp[0]);
  const uPrev = uniform(new THREE.Vector4()), uFoot = uniform(new THREE.Vector4()), uK = uniform(new THREE.Vector4()), uDrop = uniform(new THREE.Vector4()), uDir = uniform(new THREE.Vector4()), uDt = uniform(0);
  lib(/* wgsl */`fn foot3(q: vec2<f32>) -> f32 { // talon, plante et trois orteils ; q.y vers l'avant
    let h = smoothstep(1.25, 0.65, length((q + vec2f(0.0, 0.03)) / vec2f(0.10, 0.19))); let a = q.x - clamp(round(q.x / 0.085), -1.0, 1.0) * 0.085; return max(h, smoothstep(1.3, 0.6, length(vec2f(a / 0.036, (q.y - 0.26) / 0.085)))); }`);
  const trailCS = wf(/* wgsl */`fn trailCS(i: u32, src: texture_2d<f32>, o: texture_storage_2d<rgba16float, write>, e: ptr<storage, array<vec4<f32>>, read>, prev: vec4<f32>, foot: vec4<f32>, k: vec4<f32>, dir: vec4<f32>, dt: f32) -> void {
    let c = vec2u(i % ${ST}u, i / ${ST}u); let q = (vec2f(c) + 0.5) / ${ST}.0 * 64.0; let pl = (*e)[34].xz; let p = q + round((pl - q) / 64.0) * 64.0;
    var v = textureLoad(src, c, 0); if (any(abs(p - prev.xy) > vec2f(31.9))) { v = vec4f(0.0); }
    let a = exp(-dt * 0.32); v.x *= a; v.y *= exp(-dt * 0.45); v.z *= a; v.w *= a;
    let d = distance(p, pl); let w = smoothstep(1.15, 0.25, d) * k.x; if (w > v.x) { v.x = w; let push = (p - pl) / max(d, 0.05) * 0.6 + k.zw; v.z = push.x * w; v.w = push.y * w; }
    let f1 = p - foot.xy; let f2 = p - foot.zw; let g = max(foot3(vec2f(dot(f1, vec2f(-dir.y, dir.x)), dot(f1, dir.xy))) * dir.z, foot3(vec2f(dot(f2, vec2f(-dir.y, dir.x)), dot(f2, dir.xy))) * dir.w); v.y = max(v.y, g); textureStore(o, c, v); }`);
  const ripCS = wf(/* wgsl */`fn ripCS(i: u32, src: texture_2d<f32>, o: texture_storage_2d<rgba16float, write>, e: ptr<storage, array<vec4<f32>>, read>, prev: vec4<f32>, dr: vec4<f32>) -> void {
    let c = vec2i(i32(i % ${S}u), i32(i / ${S}u)); let q = (vec2f(c) + 0.5) / ${S}.0 * 40.0; let pl = (*e)[34].xz; let p = q + round((pl - q) / 40.0) * 40.0; let m = ${S - 1};
    let v = textureLoad(src, c, 0); let n = textureLoad(src, (c + vec2i(1, 0)) & vec2i(m), 0).x + textureLoad(src, (c - vec2i(1, 0)) & vec2i(m), 0).x + textureLoad(src, (c + vec2i(0, 1)) & vec2i(m), 0).x + textureLoad(src, (c - vec2i(0, 1)) & vec2i(m), 0).x;
    var h = (2.0 * v.x - v.y + 0.30 * (n - 4.0 * v.x)) * 0.988; let ed = max(abs(p.x - pl.x), abs(p.y - pl.y)); if (ed > 19.0) { h = 0.0; } let d = distance(p, dr.xy); h += dr.z * exp(-d * d * dr.w); textureStore(o, c, vec4f(clamp(h, -1.0, 1.0), v.x, 0.0, 0.0)); }`);
  const mk = (cs, t, S, extra) => [0, 1].map((k) => Fn(() => { cs({ i: instanceIndex, src: texture(t[k]), o: storageTexture(t[1 - k]), prev: uPrev, ...extra }); })().compute(S * S));
  const cT = mk(trailCS, tr, ST, { dir: uDir, foot: uFoot, k: uK, dt: uDt }), cR = mk(ripCS, rp, S, { dr: uDrop });

  // Spores : particules simulées sur CPU, peu nombreuses
  const pa = new THREE.StorageBufferAttribute(new Float32Array(NP * 4), 4), pv = new Float32Array(NP * 4); let head = 0;
  const quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]); quad.instanceCount = NP;
  const mat = new THREE.NodeMaterial(), vA = varyingProperty('vec4', 'vSp'); mat.transparent = true; mat.blending = THREE.AdditiveBlending; mat.depthWrite = false; mat.depthTest = false;
  const vs = wf(/* wgsl */`fn sporeVS(p: vec3<f32>, d: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>) -> vec4<f32> { let c = (*e)[24].xyz; let f = normalize(d.xyz - c); let r = normalize(cross(f, vec3f(0.0, 1.0, 0.0))); let u = cross(r, f); let z = distance(d.xyz, c); let s = max(0.028, z * 0.0011) * smoothstep(0.0, 0.25, d.w); return vec4f(d.xyz + (r * p.x + u * p.y) * s, s); }`);
  const pn = storage(pa, 'vec4', NP).toReadOnly();
  mat.vertexNode = Fn(() => { const d = pn.element(instanceIndex), w = vs({ p: attribute('position'), d }).toVar(); vA.assign(attribute('position').xy.toVec4 ? attribute('position').toVec4() : attribute('position')); vA.w.assign(d.w); return G.vp({ p: w.xyz }); })();
  mat.fragmentNode = wf(/* wgsl */`fn sporeFS(a: vec4<f32>, fc: vec4<f32>, tD0: texture_depth_2d, e: ptr<storage, array<vec4<f32>>, read>) -> vec4<f32> { if (textureLoad(tD0, vec2i(fc.xy), 0) > fc.z) { return vec4f(0.0); } let r = dot(a.xy, a.xy); let k = exp(-r * 4.0) * smoothstep(1.0, 0.6, r) * smoothstep(0.0, 1.2, a.w); let nt = (*e)[27].w; return vec4f((vec3f(0.95, 0.72, 0.30) * mix(1.6, 0.35, nt) + (*e)[30].xyz * 0.5) * k, 1.0); }`)({ a: vA, fc: fragCoord });
  const mesh = new THREE.Mesh(quad, mat); mesh.frustumCulled = false;

  let pingT = 0, pingR = 0, acc = 0, ev = 0, lastX = 1e9, lastZ = 1e9; const events = E.subarray(I.EVT * 4, I.EVT * 4 + 64); events.fill(-1e3);
  const api = {
    meshes: [mesh], time: 0, drops: [],
    excite(x, z, s = 1) { events.set([x, z, api.time, s], ev * 4); ev = (ev + 1) % 16; },
    burst(x, y, z, n = 60) { for (let i = 0; i < n; i++) { const k = head * 4, a = Math.random() * 6.283, u = Math.random(), v = 0.7 + Math.random() * 1.5; pa.array.set([x + Math.cos(a) * 0.1, y, z + Math.sin(a) * 0.1, 4 + Math.random() * 6], k); pv.set([Math.cos(a) * v * (0.3 + u), 1.0 + 1.9 * (1 - u) * Math.random(), Math.sin(a) * v * (0.3 + u), Math.random() * 6.283], k); head = (head + 1) % NP; } },
    drop(x, z, s, w = 14) { if (api.drops.length < 6) api.drops.push([x, z, s, w]); },
    update(dt, time, pl) {
      api.time = time; const e = pl.eye, sp = Math.hypot(pl.vel.x, pl.vel.z), ground = pl.grounded ? 1 : Math.max(0, 1 - pl.air * 1.2);
      uFoot.value.set(pl.feet[0].x, pl.feet[0].z, pl.feet[1].x, pl.feet[1].z); uK.value.set(pl.fly ? 0 : ground, pl.grounded && !pl.fly ? pl.contact : 0, sp > 0.2 ? pl.vel.x / sp : 0, sp > 0.2 ? pl.vel.z / sp : 0); uDt.value = dt; const on = pl.grounded && !pl.fly; uDir.value.set(-Math.sin(pl.yaw), -Math.cos(pl.yaw), on && pl.contact & 1 ? 1 : 0, on && pl.contact & 2 ? 1 : 0);
      renderer.compute(cT[pingT]); pingT = 1 - pingT; G.tTrail.value = tr[pingT];
      acc = Math.min(acc + dt, 1 / 20); while (acc >= 1 / 60) { acc -= 1 / 60; const d = api.drops.shift(); uDrop.value.set(...(d ?? [0, 0, 0, 1])); renderer.compute(cR[pingR]); pingR = 1 - pingR; } G.tRip.value = rp[pingR];
      uPrev.value.set(e.x, e.z, 0, 0);
      if (!pl.fly && pl.grounded && Math.hypot(e.x - lastX, e.z - lastZ) > 1.7) { api.excite(e.x, e.z, Math.min(1, 0.45 + sp * 0.08)); lastX = e.x; lastZ = e.z; }
      const A = pa.array; for (let k = 0; k < NP * 4; k += 4) if (A[k + 3] > 0) { A[k + 3] -= dt; const dr = Math.exp(-dt * 1.4), t = time * 0.8 + pv[k + 3]; pv[k] = pv[k] * dr + Math.sin(t) * dt * 0.35 + 0.12 * dt; pv[k + 1] = pv[k + 1] * dr - 0.05 * dt; pv[k + 2] = pv[k + 2] * dr + Math.cos(t * 1.3) * dt * 0.35; A[k] += pv[k] * dt; A[k + 1] += pv[k + 1] * dt; A[k + 2] += pv[k + 2] * dt; }
      pa.needsUpdate = true;
    },
  };
  return api;
}
