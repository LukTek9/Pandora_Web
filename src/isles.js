// Îles suspendues : faisceaux d'orgues basaltiques brisés, dessus herbeux, lianes pendantes.
import * as THREE from 'three';
import { Fn, attribute, varyingProperty, vec4 } from 'three/tsl';
import { G, T, fragCoord, wf, out2 } from './gpu.js';
import { I, setE } from './common.js';
import { Mesher } from './shapes.js';
import { rng, makeNoise, clamp, smooth } from './gen/noise.js';

export function makeIsles(world) {
  const { list } = world.isles, isles = [], plants = [], S3 = Math.sqrt(3);
  const near = [new Mesher(), new Mesher()]; // prismes fins, prismes simplifiés pour l'ombre
  for (const L of list) {
    const R = rng(L.seed), nz = makeNoise(L.seed), c = clamp(L.r / 17, 1.0, 2.6), n = Math.ceil(L.r / (c * 1.5)) + 1, cols = new Map(), O = { ...L, c, cols }; isles.push(O);
    const lob = (a) => 1 + 0.22 * nz.fbm(Math.cos(a) * 1.3 + 5, Math.sin(a) * 1.3, 3) + 0.10 * nz.noise(Math.cos(a) * 4, Math.sin(a) * 4 + 9);
    const c0 = near.map((m) => m.count), wx = (x, z) => [(nz.noise(x / (c * 2.3) + 31, z / (c * 2.3)) + nz.noise(x / (c * 7) + 3, z / (c * 7)) * 1.0) * c * 0.42, (nz.noise(x / (c * 2.3), z / (c * 2.3) + 57) + nz.noise(x / (c * 7), z / (c * 7) + 8) * 1.0) * c * 0.42]; // coins déplacés ensemble : orgues irrégulières, sans fente
    for (let q = -n; q <= n; q++) for (let r = -n; r <= n; r++) {
      const x = c * 1.5 * q, z = c * S3 * (r + q / 2), d = Math.hypot(x, z) / (L.r * lob(Math.atan2(z, x))); if (d > 1) continue;
      const e = 1 - d, h1 = R(), h2 = R(), step = Math.floor((nz.fbm(x / 13, z / 13, 2) * 0.5 + 0.5) * 5) * 0.55, top = L.y + step + (h1 - 0.5) * 0.28 * (d < 0.74 ? 0 : 1) - 2.6 * smooth(0.84, 1, d) * h2, dep = L.depth * Math.pow(e, 0.62) * (0.62 + 0.38 * (0.5 + 0.5 * nz.fbm(x / 9 + 40, z / 9, 3))) + 1.5 + h2 * c * 2.2;
      cols.set(q * 1000 + r, [top, top - dep, h1, d]);
    }
    for (const [k, [top, bot, h1, d]] of cols) {
      const q = Math.round(k / 1000), r = k - q * 1000, x = L.x + c * 1.5 * q, z = L.z + c * S3 * (r + q / 2), NB = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]], tint = [h1, d, 0, 0];
      const P = (i, s = 1) => { const a = (i * Math.PI) / 3; return [Math.cos(a) * c * s, Math.sin(a) * c * s]; };
      for (let lv = 0; lv < 2; lv++) {
        const m = near[lv], bv = lv || d < 0.74 ? 0 : 0.10; // chanfrein : accroche la lumière sur l'arête
        const cap = (y, up, tilt) => { const st = m.v([x, y + (up ? 0.03 : 0), z], [0, up ? 1 : -1, 0], [0.5, 0], [h1, d, up ? 1 : 0, up ? 1 : 0.35]); for (let i = 0; i < 6; i++) { const [a, b] = P(i, 1 - bv / c); m.v([x + a, y + tilt * a, z + b], [0, up ? 1 : -1, 0], [1, 0], [h1, d, up ? 1 : 0, up ? 1 : 0.35]); } for (let i = 0; i < 6; i++) up ? m.tri(st, st + 1 + ((i + 1) % 6), st + 1 + i) : m.tri(st, st + 1 + i, st + 1 + ((i + 1) % 6)); };
        cap(top, true, 0); cap(bot, false, (h1 - 0.5) * 1.1);
        for (let i = 0; i < 6; i++) { // faces visibles seulement : sous le voisin en haut, au-dessus de lui en bas
          const nb = cols.get((q + NB[i][0]) * 1000 + r + NB[i][1]), [ax, az] = P(i), [bx, bz] = P((i + 1) % 6), nx = (ax + bx) / 2, nzz = (az + bz) / 2, l = Math.hypot(nx, nzz), N = [nx / l, 0, nzz / l];
          const face = (y0, y1, a0, a1) => { if (y1 - y0 < 0.02) return; const ty = (yy, a) => yy === bot ? yy + (h1 - 0.5) * 1.1 * a : yy, s = m.count; m.v([x + ax, y1 - bv, z + az], N, [0, 0], [h1, d, 0, a1]); m.v([x + bx, y1 - bv, z + bz], N, [1, 0], [h1, d, 0, a1]); m.v([x + ax, ty(y0, ax), z + az], N, [0, 1], [h1, d, 0, a0]); m.v([x + bx, ty(y0, bx), z + bz], N, [1, 1], [h1, d, 0, a0]); m.i.push(s, s + 1, s + 2, s + 1, s + 3, s + 2);
            if (!lv) { const k1 = 1 - bv / c, s2 = m.count, N2 = [N[0] * 0.7, 0.7, N[2] * 0.7]; m.v([x + ax * k1, y1, z + az * k1], N2, [0, 0], [h1, d, 0.6, 1]); m.v([x + bx * k1, y1, z + bz * k1], N2, [1, 0], [h1, d, 0.6, 1]); m.v([x + ax, y1 - bv, z + az], N2, [0, 0], [h1, d, 0.6, a1]); m.v([x + bx, y1 - bv, z + bz], N2, [1, 0], [h1, d, 0.6, a1]); m.i.push(s2, s2 + 1, s2 + 2, s2 + 1, s2 + 3, s2 + 2); } };
          if (!nb) face(bot, top, 0.6, 1); else { if (nb[0] < top) face(Math.max(nb[0], bot), top, 0.45, 1); if (nb[1] > bot) face(bot, Math.min(nb[1], top), 0.6, 0.3); }
        }
      }
      void tint; const r1 = R(), r2 = R(), r3 = R(), jx = (R() - 0.5) * c, jz = (R() - 0.5) * c, s = 0.4 + 0.45 * r3; // végétation du dessus
      const put = (sp, sc) => plants.push([x + jx, top - 0.1, z + jz, sc, r2 * 6.283, sp, r3, r1 * 97 % 1 < 0.5 ? 0 : 1]); if (d < 0.8) { if (r1 < 0.022 * c && L.r > 20) put(0, s * 0.9); else if (r1 < 0.075 * c) put(1, s + 0.15); else if (r1 < 0.16 * c) put(4, s + 0.3); else if (r1 < 0.27 * c) put(3, s + 0.1); else if (r1 < 0.55) put(7, 0.8 + r3); else if (r1 < 0.62) put(6, 0.9 + r3 * 0.5); }
    }
    near.forEach((m, lv) => { for (let i = c0[lv] * 3; i < m.p.length; i += 3) { const [a, b] = wx(m.p[i], m.p[i + 2]); m.p[i] += a; m.p[i + 2] += b; } });
  }
  const top = (x, z, y = 1e9) => { // hauteur du dessus sous (x, z), si l'on n'est pas en dessous
    for (const L of isles) { const dx = x - L.x, dz = z - L.z; if (dx * dx + dz * dz > L.r * L.r * 2) continue; const qf = dx / (L.c * 1.5), rf = dz / (L.c * S3) - qf / 2; let q = Math.round(qf), r = Math.round(rf); const s = Math.round(-qf - rf), a = Math.abs(q - qf), b = Math.abs(r - rf), g = Math.abs(s + qf + rf); if (a > b && a > g) q = -r - s; else if (b > g) r = -q - s; const k = L.cols.get(q * 1000 + r); if (k && y > k[0] - 1.3) return k[0]; } return -1e4;
  };
  // carte des dessus, pour le couvre-sol calculé sur GPU
  const IS = 1024, span = 900, map = new Float32Array(IS * IS).fill(-1e4), F0 = world.isles; for (let j = 0; j < IS; j++) for (let i = 0; i < IS; i++) { const x = F0.x + ((i + 0.5) / IS - 0.5) * span, z = F0.z + ((j + 0.5) / IS - 0.5) * span; map[j * IS + i] = top(x, z); }
  const tx = new THREE.DataTexture(map, IS, IS, THREE.RedFormat, THREE.FloatType); tx.needsUpdate = true; T('tIsl', tx); setE(I.ISLE, F0.x, F0.z, span, 0);
  if (!list.length) return { meshes: [], shadow: [[], [], []], top, plants };

  const mat = new THREE.NodeMaterial(), P = varyingProperty('vec3', 'oP'), N = varyingProperty('vec3', 'oN'), A = varyingProperty('vec4', 'oA'), U = varyingProperty('vec2', 'oU');
  mat.vertexNode = Fn(() => { P.assign(attribute('position')); N.assign(attribute('normal')); A.assign(attribute('a0')); U.assign(attribute('uv')); return G.vp({ p: attribute('position') }); })();
  mat.fragmentNode = out2(wf(/* wgsl */`fn isleFS(p: vec3<f32>, n: vec3<f32>, a: vec4<f32>, u: vec2<f32>, fc: vec4<f32>, e: ptr<storage, array<vec4<f32>>, read>, tGA: texture_2d_array<f32>, tGA_s: sampler, tGB: texture_2d_array<f32>, tS0: texture_depth_2d, tS0_c: sampler_comparison, tS1: texture_depth_2d, tS1_c: sampler_comparison, tFar: texture_2d<f32>, tFar_s: sampler) -> vec4<f32> {
    let dx = dpdx(p); let dy = dpdy(p); let cam = (*e)[24].xyz; let dist = distance(cam, p); let V = (cam - p) / dist; var N = normalize(n); let near = smoothstep(45.0, 170.0, dist); let n1 = fb(p.xz * 0.35 + p.y * 0.21, 4);
    var M = matAt(tGA, tGB, tGA_s, 8, 4.4, p, N, dx, dy, near); let up = smoothstep(0.35, 0.75, a.z + (n1 - 0.5) * 0.7); let mo = max(up, smoothstep(0.56, 0.75, n1 + 0.15 * a.w + 0.1 * N.y) * 0.8);
    if (mo > 0.02) { let m = matAt(tGA, tGB, tGA_s, select(9, 2, up > 0.5), select(3.2, 2.2, up > 0.5), p, N, dx, dy, near); let k = smoothstep(0.3, 0.7, mo + (m.h - M.h) * 0.3); M = Mat(mix(M.a, m.a, k), mix(M.h, m.h, k), mix(M.n, m.n, k), mix(M.r, m.r, k), mix(M.o, m.o, k)); }
    var alb = M.a * (0.95 + 0.65 * a.x) * mix(1.0, 0.85 + 0.4 * n1, up); let joint = smoothstep(0.0, 0.06, min(u.x, 1.0 - u.x)); alb *= mix(0.35, 1.0, select(joint, 1.0, a.z > 0.5)); let rib = 0.88 + 0.12 * smoothstep(0.02, 0.09, abs(fract(p.y * 0.42 + a.x * 7.0) - 0.5)); alb *= select(rib, 1.0, a.z > 0.5);
    N = normalize(N + M.n * 1.0); let nt = (*e)[27].w; let ve = smoothstep(0.035, 0.0, abs(fb(p.xz * 0.5 + p.y * 0.33, 3) - 0.5)) * (1.0 - a.z) * (1.0 - a.w * 0.6); let em = vec3f(0.12, 0.80, 0.62) * ve * 0.05 * nt;
    var sh = 1.0; let sp = (*e)[38]; if (dist < sp.y * 0.9) { let an = ign(fc.xy, (*e)[36].z) * 6.283; sh = pcf(tS1, tS1_c, eM(e, 20u), p + n * 0.2, 0.0008, 8, an); if (dist < sp.x * 0.9) { sh *= pcf(tS0, tS0_c, eM(e, 16u), p + n * 0.04, 0.0011, 8, an); } } else { sh = mix(0.25, 1.0, a.w * step(0.0, dot(n, (*e)[25].xyz))); }
    return shade(e, alb, N, V, M.r, 0.04, M.o * a.w, 0.0, sh, em); }`)({ p: P, n: N, a: A, u: U, fc: fragCoord }));
  const mesh = (m, mt) => { const o = new THREE.Mesh(m.geometry(), mt); o.frustumCulled = false; return o; }, sm = (k) => { const m = new THREE.NodeMaterial(); m.vertexNode = G.svp[k]({ p: attribute('position') }); m.fragmentNode = vec4(1); return m; };
  const s0 = mesh(near[1], sm(0)), s1 = new THREE.Mesh(s0.geometry, sm(1)); s1.frustumCulled = false; const s2 = new THREE.Mesh(s0.geometry, sm(2)); s2.frustumCulled = false; s2.material.side = mat.side = s0.material.side = s1.material.side = THREE.DoubleSide;
  const meshes = [mesh(near[0], mat)]; near.forEach((m) => m.free());
  return { meshes, shadow: [[s0], [s1], [s2]], top, plants };
}
