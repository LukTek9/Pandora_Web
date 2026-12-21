// Géométries procédurales de la flore et des rochers.
// a0 = couche de texture, souplesse (m), feuille (0/1), occlusion ; a1 = phase, frémissement, mode, extra.
// Modes : 0 arbre, 1 herbe, 2 feuillage bas, 3 éventail plissé (a0.w = rayon, a1 = azimut, pli, 3, angle), 4 roseau, 5 bulbe, 6 fleur.
import * as THREE from 'three';
import { Mesher } from './shapes.js';
import { rng, clamp, lerp, smooth, makeNoise } from './gen/noise.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), arr = (v) => [v.x, v.y, v.z];

// Carte de feuillage : part de o vers d, longueur L, largeur W, plan de normale n, pliée le long de la tige et retombante.
function card(m, o, d, n, L, W, layer, { seg = 2, droop = 0.18, fold = 0.16, bend = 0.3, flut = 0.05, mode = 0, center, crad = 1, phase = 0, ao0 = 0, flat = false, flipV = false } = {}) {
  const D = d.clone().normalize(), N = n.clone().addScaledVector(D, -n.dot(D)).normalize(), S = V().crossVectors(D, N), st = m.count, across = flat ? 1 : 2;
  for (let j = 0; j <= seg; j++) {
    const t = j / seg, c = o.clone().addScaledVector(D, L * t).addScaledVector(UP, -droop * L * t * t);
    for (let i = 0; i <= across; i++) {
      const u = i / across, p = c.clone().addScaledVector(S, (u - 0.5) * W).addScaledVector(N, across === 2 && i === 1 ? fold * W * 0.5 : 0), nn = N.clone().addScaledVector(S, (u - 0.5) * 1.1); let ao = 1;
      if (center) { const q = p.clone().sub(center), r = q.length() / crad; nn.multiplyScalar(0.45).add(q.normalize()).addScaledVector(UP, 0.35); ao = lerp(0.16, 1, smooth(0.2, 1.0, r)) * lerp(0.55, 1, smooth(-0.7, 0.6, q.y)); }
      nn.normalize(); m.v(arr(p), arr(nn), [u, flipV ? t : 1 - t], [layer, bend * (0.8 + 0.5 * t), 1, Math.max(ao0, ao)], [phase, flut * (0.3 + t), mode, 0]);
    }
  }
  const R = across + 1; for (let j = 0; j < seg; j++) for (let i = 0; i < across; i++) { const a = st + j * R + i; m.i.push(a, a + 1, a + R, a + 1, a + R + 1, a + R); }
}

// Éventail plissé : le sommet est calculé dans le nuanceur, pour pouvoir se replier.
function fan(m, piv, dir, az, R, n, seg, bend) {
  const st = m.count, w = n * 2, D = arr(dir.clone().normalize());
  for (let j = 0; j <= seg; j++) for (let i = 0; i <= w; i++) { const r = Math.pow(j / seg, 0.8); m.v(arr(piv), D, [i / w, 1 - r], [9, bend, 1, R], [az, i & 1 ? 1 : -1, 3, (i / w) * 2 - 1]); }
  for (let j = 0; j < seg; j++) for (let i = 0; i < w; i++) { const a = st + j * (w + 1) + i; if (j) m.i.push(a, a + 1, a + w + 1); m.i.push(a + 1, a + w + 2, a + w + 1); }
}

const trunkAtt = (layer, H, b = 0.35, ao = 1) => (y) => [layer, b * Math.pow(clamp(y / H), 1.6), 0, ao];
function limb(m, pts, seg, layer, H, { b = 0.35, bump, v = 0.35, rep = 1, ao } = {}) {
  const ys = pts.map((p) => p[1]), at = trunkAtt(layer, H, b); m.tube(pts, seg, (t) => { const k = t * (ys.length - 1), i = Math.min(ys.length - 2, k | 0), a = at(lerp(ys[i], ys[i + 1], k - i)); if (ao) a[3] = ao(t); return a; }, { bump: bump ?? (seg > 5 ? (g, t) => 1 + 0.08 * Math.sin(g * 2 + t * 9) + 0.05 * Math.sin(g * 3 - t * 17) : undefined), vScale: v, uRep: rep, ext: () => [0, 0, 0, 0] });
}
// Courbe de o vers e, avec flèche s vers le haut et bruit
function curve(o, e, r0, r1, n, sag, R0, wob = 0.06) {
  const R = rng((R0() * 1e9) | 0), a1 = R() * 6.3, a2 = R() * 6.3, a3 = R() * 6.3, fq = 2.5 + R() * 3;
  const L = o.distanceTo(e), out = []; for (let i = 0; i <= n; i++) { const t = i / n, p = o.clone().lerp(e, t).addScaledVector(UP, sag * L * 4 * t * (1 - t) * 0.5), w = wob * L * Math.sin(Math.PI * t); out.push([p.x + Math.sin(t * fq * 1.7 + a1) * w * 0.6, p.y + Math.sin(t * fq + a2) * w * 0.3, p.z + Math.sin(t * fq * 1.4 + a3) * w * 0.6, lerp(r0, r1, Math.pow(t, 0.8)) * (1 + 0.45 * Math.exp(-t * 12))]); } return out; // collet élargi à la fourche
}
const at = (p) => V(p[0], p[1], p[2]), rdir = (R, up = 0) => { const a = R() * 6.283, y = up + (R() - 0.5) * 0.9; return V(Math.cos(a), y, Math.sin(a)).normalize(); };

// Bouquet de cartes autour d'un bout de branche
function tuft(m, R, p, dir, k, L, W, layer, center, crad, lod, H, o = {}) {
  const keep = lod ? 0.30 : 1, big = lod ? 1.12 : 0.66; k = Math.round(k * 3.0); // rameaux petits et nombreux, en tous sens
  for (let i = 0; i < k; i++) { const d = dir.clone().multiplyScalar(0.55).add(rdir(R, o.up ?? 0.15).multiplyScalar(1.25)).normalize(), n = V((R() - 0.5) * 3, 0.15 + R(), (R() - 0.5) * 3), s = 0.65 + 0.7 * R(), f = R(), ph = R() * 6; if (f > keep) continue;
    card(m, p.clone().addScaledVector(d, (R() * 0.75 - 0.3) * L).add(V((R() - 0.5) * L * 0.5, (R() - 0.5) * L * 0.4, (R() - 0.5) * L * 0.5)), d, n, L * s * big, W * s * big, layer, { seg: lod ? 1 : 2, droop: (o.droop ?? 0.2) + 0.25 * (ph / 6), fold: 0.1 + 0.35 * s - 0.2, bend: 0.35 * Math.pow(p.y / H, 1.3) + 0.05, flut: 0.07, center, crad, phase: ph, flat: !!lod }); }
}

// ---------------------------------------------------------------- arbres
const HT = [40, 17, 13, 12, 8, 15];
function giant(m, R, v, lod) { // fût à contreforts, étages de plateaux feuillus, rideaux de lianes
  const H = 40, seg = lod ? 7 : 20, th = v ? 21 : 25, lx = (R() - 0.5) * 3, lz = (R() - 0.5) * 3, nb = v ? 5 : 6, ph = R() * 6, tr = [];
  for (let i = 0, n = lod ? 7 : 14; i <= n; i++) { const t = i / n, y = -1.2 + t * (th + 1.2); tr.push([lx * t * t + 0.35 * Math.sin(t * 5 + ph), y, lz * t * t + 0.35 * Math.cos(t * 4 + ph), 1.15 * (1 - 0.42 * t - 0.36 * smooth(0.72, 1, t)) + 0.35 * Math.exp(-Math.max(0, y) / 2.2)]); }
  limb(m, tr, seg, v ? 2 : 0, H, { v: 0.16, rep: 3, ao: (t) => lerp(0.55, 1, smooth(0, 0.12, t)), bump: (g, t) => { const y = t * (th + 1.2); return 1 + 2.1 * Math.pow(Math.max(0, Math.cos((g * nb) / 2 + ph)), 6) * Math.exp(-y / 2.6) + 0.10 * Math.sin(g * 3 + y * 0.35) + 0.05 * Math.sin(g * 7 - y * 0.6); } });
  const top = at(tr.at(-1)), pads = v ? 6 : 7;
  for (let b = 0; b < pads; b++) {
    const a = (b / pads) * 6.283 + R() * 0.7, rr = b === 0 ? 1.2 : 4.6 + R() * 3.6, lv = b === 0 ? 1 : R(), e = V(top.x + Math.cos(a) * rr, lerp(th + 1.5, H - 3.5, lv), top.z + Math.sin(a) * rr), from = tr[Math.max(3, tr.length - 1 - Math.round((b / pads) * (lod ? 2 : 5)))], c = curve(at(from), e, Math.min(0.42, from[3] * 0.62), 0.12, lod ? 4 : 10, -0.10 + R() * 0.1, R, 0.13);
    limb(m, c, lod ? 5 : 9, v ? 2 : 0, H, { v: 0.3 });
    const cen = e.clone().addScaledVector(UP, -1.6), cr = 4.6; // plateau
    for (let k = 0; k < 7; k++) { const aa = (k / 7) * 6.283 + R(), q = 1.0 + R() * 2.7, p = e.clone().add(V(Math.cos(aa) * q, 0.1 + (R() * 1.9 - 0.35) * Math.sqrt(1.15 - (q / 4) * (q / 4)) - q * 0.16, Math.sin(aa) * q)); const o = c[Math.max(1, Math.round((c.length - 1) * (0.55 + 0.45 * R())))], tw = curve(at(o), p, Math.min(0.13, o[3] * 0.7), 0.02, 5, 0.1, R, 0.14); if (!lod) limb(m, tw, 5, v ? 2 : 0, H, { v: 0.5 }); tuft(m, R, p, V(Math.cos(aa), 0.15, Math.sin(aa)), 9, 2.5, 2.0, v ? 5 : 4, cen, cr, lod, H, { droop: 0.24 }); }
    if (R() < 0.75) for (let k = 0; k < 2; k++) { const aa = R() * 6.283, p = e.clone().add(V(Math.cos(aa) * 2, -0.2, Math.sin(aa) * 2)), L = 4 + R() * 7, lp = R() * 6; if (!lod || k === 0) card(m, p, V(0.02, -1, 0.03), V(Math.cos(aa), 0, Math.sin(aa)), L, 2.4, 15, { seg: 3, droop: 0, bend: 0.3, flut: 0.10, center: cen, crad: 5, phase: lp, flat: true, flipV: true }); }
  }
}
function parasol(m, R, v, lod) { // disque mince porté par des rayons
  const H = 17, h0 = v ? 8.5 : 10.5, lean = V((R() - 0.5) * 3.2, h0, (R() - 0.5) * 3.2), tr = curve(V(0, -0.6, 0), lean, 0.52, 0.15, lod ? 6 : 14, 0, R, 0.10), rays = v ? 6 : 8, rad = v ? 6.2 : 7.4;
  limb(m, tr, lod ? 6 : 14, 1, H, { v: 0.3, rep: 2, bump: (g, t) => 1 + 0.5 * Math.pow(Math.max(0, Math.cos(g * 2)), 3) * Math.exp(-t * 9) + 0.13 * Math.sin(g * 2 + t * 9) }); const top = at(tr.at(-1)), cen = V(top.x, H - 5.5, top.z);
  for (let b = 0; b < rays; b++) { const a = (b / rays) * 6.283 + R() * 0.4, e = V(top.x + Math.cos(a) * rad * 0.72, H - 2.1 + R() * 0.7, top.z + Math.sin(a) * rad * 0.72), fr = tr[tr.length - 1 - Math.round((b % 4) * (lod ? 0.5 : 1.2))], c = curve(at(fr), e, Math.min(0.17, fr[3] * 0.75), 0.045, lod ? 3 : 8, -0.16, R, 0.10); limb(m, c, lod ? 4 : 7, 1, H, { v: 0.5 });
    for (let k = 0; k < 7; k++) { const t = 0.35 + R() * 0.75, aa = a + (R() - 0.5) * 1.1, p = V(top.x + Math.cos(aa) * rad * t, H - 2.0 - 1.7 * t * t + (R() - 0.35) * 1.7, top.z + Math.sin(aa) * rad * t); const tw = curve(at(c[Math.max(1, Math.round((c.length - 1) * (0.4 + 0.6 * R())))]), p, 0.055, 0.012, 4, 0.05, R, 0.12); if (!lod) limb(m, tw, 4, 1, H, { v: 0.6 }); tuft(m, R, p, V(Math.cos(aa), 0.05, Math.sin(aa)), 6, 1.7, 1.35, 6, cen, 7, lod, H, { up: 0.05, droop: 0.12 }); } }
}
function stilt(m, R, v, lod) { // échasses arquées, houppier rond
  const H = 13, jx = (R() - 0.5) * 1.6, jz = (R() - 0.5) * 1.6, j = V(jx, 3.1, jz), roots = v ? 8 : 11;
  for (let i = 0; i < roots; i++) { const a = (i / roots) * 6.283 + R() * 0.5, r = 1.5 + R() * 2.3, s = j.clone().add(V(0, -1.1 + R() * 1.8, 0)), e = V(jx + Math.cos(a) * r, -1.6, jz + Math.sin(a) * r), pts = []; for (let k = 0, n = lod ? 4 : 12; k <= n; k++) { const t = k / n; pts.push([lerp(s.x, e.x, Math.pow(t, 0.62)), lerp(s.y, e.y, Math.pow(t, 1.9)), lerp(s.z, e.z, Math.pow(t, 0.62)), lerp(0.13, 0.055, t)]); } limb(m, pts, lod ? 3 : 7, 1, H, { v: 0.6, ao: () => 0.75 }); }
  const top = V(jx + (R() - 0.5) * 2, 8.2, jz + (R() - 0.5) * 2), tr = curve(j.clone().add(V(0, -0.9, 0)), top, 0.36, 0.18, lod ? 3 : 6, 0, R, 0.12); limb(m, tr, lod ? 5 : 10, 1, H, { v: 0.4, rep: 1 }); const cen = V(top.x, 8.4, top.z);
  for (let b = 0; b < 8; b++) { const a = b * 2.4 + R() * 0.5, el = -0.15 + (b / 8) * 1.4, r = 3.6, e = V(cen.x + Math.cos(a) * Math.cos(el) * r, cen.y + Math.sin(el) * r * 0.9, cen.z + Math.sin(a) * Math.cos(el) * r); limb(m, curve(at(tr[Math.max(1, tr.length - 2 - (b & 1))]), e, 0.12, 0.04, lod ? 2 : 4, 0.05, R), lod ? 3 : 6, 1, H, { v: 0.6 });
    for (let k = 0; k < 5; k++) tuft(m, R, e.clone().add(V((R() - 0.5) * 2.6, (R() - 0.5) * 1.8, (R() - 0.5) * 2.6)), V(Math.cos(a), 0.3, Math.sin(a)), 5, 1.75, 1.35, 5, cen, 5, lod, H); }
}
function fanTree(m, R, v, lod) { // hampe segmentée, éventails plissés en quinconce
  const H = 12, n = v ? 8 : 11, tr = []; for (let i = 0; i <= (lod ? 5 : 16); i++) { const t = i / (lod ? 5 : 16); tr.push([0.5 * Math.sin(t * 2.2) * (v ? 1.6 : 0.6), -0.5 + t * (v ? 7.6 : 9.6), 0.3 * Math.sin(t * 3 + 1), lerp(0.24, 0.10, t)]); }
  limb(m, tr, lod ? 6 : 12, 3, H, { v: 0.7, bump: (g, t) => 1 + 0.16 * Math.pow(Math.abs(Math.sin(t * 24)), 5) + 0.7 * Math.exp(-t * 16) });
  for (let i = 0; i < n; i++) { const t = 0.36 + 0.64 * (i / (n - 1)), k = tr[Math.round(t * (tr.length - 1))], a = i * 3.14159 + (R() - 0.5) * 1.1 + i * 0.35, out = V(Math.cos(a), 0, Math.sin(a)), top = i === n - 1, el = lerp(0.25, 1.15, t) + R() * 0.2, d = top ? V(0.1, 1, 0) : out.clone().multiplyScalar(Math.cos(el)).add(V(0, Math.sin(el), 0)), p0 = at(k), p1 = p0.clone().addScaledVector(d, 0.9 + R() * 0.7); limb(m, curve(p0, p1, 0.07, 0.045, lod ? 1 : 4, -0.1, R), lod ? 3 : 6, 3, H, { v: 0.7 }); fan(m, p1, d, a + 1.5708 + (R() - 0.5) * 0.5, lerp(3.3, 2.1, t) * (0.9 + 0.25 * R()), lod ? 5 : 12, lod ? 2 : 7, 0.16 + 0.2 * t); }
}
function twisted(m, R, v, lod) { // couché par le vent, houppes serrées
  const H = 8, tr = [], n = lod ? 6 : 20, dx = 1; for (let i = 0; i <= n; i++) { const t = i / n; tr.push([dx * (2.6 * t * t + 0.5 * Math.sin(t * 7)), -0.5 + t * (v ? 4.2 : 5.2), 0.55 * Math.sin(t * 6 + v * 2), lerp(0.36, 0.13, t)]); }
  limb(m, tr, lod ? 6 : 14, 2, H, { v: 0.45, rep: 2, bump: (g, t) => 1 + 0.22 * Math.sin(g * 3 + t * 14) + 0.5 * Math.pow(Math.max(0, Math.cos(g * 2.5)), 3) * Math.exp(-t * 8) });
  for (let b = 0; b < (v ? 6 : 8); b++) { const f = tr[Math.round(lerp(0.45, 1, b / 7) * n)] ?? tr.at(-1), a = b * 2.2 + R(), e = at(f).add(V(Math.cos(a) * 1.7 + 0.9, 0.7 + R() * 1.4, Math.sin(a) * 1.9)); limb(m, curve(at(f), e, 0.11, 0.035, lod ? 2 : 5, -0.08, R, 0.2), lod ? 3 : 6, 2, H, { v: 0.7 }); const cen = e.clone().add(V(0, -0.5, 0));
    for (let k = 0; k < 4; k++) tuft(m, R, e.clone().add(V((R() - 0.5) * 1.3, (R() - 0.3) * 0.5, (R() - 0.5) * 1.3)), V(0.5, 0.4, 0), 6, 0.95, 0.75, 4, cen, 1.7, lod, H, { droop: 0.08 }); }
}
function palm(m, R, v, lod) { // stipe courbe, couronne de grandes feuilles palmées
  const H = 15, top = V(v ? 3.4 : 1.2, v ? 9.5 : 12, (R() - 0.5) * 2), tr = curve(V(0, -0.6, 0), top, 0.32, 0.17, lod ? 5 : 18, v ? -0.10 : 0.04, R, 0); limb(m, tr, lod ? 6 : 12, 3, H, { b: 0.7, v: 0.5, bump: (g, t) => 1 + 0.10 * Math.pow(Math.abs(Math.sin(t * 44)), 3) + 0.7 * Math.exp(-t * 18) }); const n = v ? 13 : 17, cen = top.clone().add(V(0, -0.8, 0));
  for (let i = 0; i < n; i++) { const a = i * 2.39996, el = lerp(1.25, -0.55, i / n) + (R() - 0.5) * 0.2, d = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), e = top.clone().addScaledVector(d, 1.3 + R() * 0.5).add(V(0, 0.15, 0)); limb(m, curve(top, e, 0.05, 0.028, lod ? 1 : 3, 0.12, R, 0), lod ? 3 : 5, 3, H, { b: 0.7, v: 0.6 }); const L = 2.7 + R() * 0.7; card(m, e.clone().addScaledVector(d, -0.05), d.clone().add(V(0, -0.15, 0)), UP.clone().addScaledVector(d, -0.4), L, L * 0.98, v ? 8 : 10, { seg: lod ? 2 : 6, droop: 0.42, fold: 0.22, bend: 0.75, flut: 0.12, center: cen, crad: 2.6, phase: R() * 6 }); }
}

// ---------------------------------------------------------------- plantes basses
function bulb(m, R, v, lod) { // tiges courtes portant des outres à spores
  const n = v ? 3 : 2, sg = lod ? 8 : 18; card(m, V(0, 0.05, 0.75), V(0, 0, -1), UP, 1.5, 1.5, 7, { seg: 2, droop: 0, fold: -0.2, bend: 0.01, flut: 0, mode: 2, ao0: 0.8 });
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + R(), h = 0.55 + R() * 0.65, o = V(Math.cos(a) * 0.1, -0.1, Math.sin(a) * 0.1), e = V(Math.cos(a) * 0.36, h, Math.sin(a) * 0.36); m.tube(curve(o, e, 0.045, 0.03, 5, 0.15, R, 0), 7, () => [12, 0.05, 0, 0.8], { vScale: 1, ext: () => [0, 0, 0, 0] });
    const r = 0.17 + R() * 0.10, pts = [], K = lod ? 6 : 12; for (let k = 0; k <= K; k++) { const t = k / K, w = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.8) * (1 - 0.25 * t); pts.push([e.x, e.y - 0.03 + t * r * 2.7, e.z, Math.max(0.012, r * w)]); } let kk = 0; m.tube(pts, sg, (t) => [13, 0.06, 0.35, lerp(0.6, 1, t)], { vScale: 0, bump: (g) => 1 + 0.05 * Math.cos(g * 6), ext: () => [0, 0, 5, 0] }); void kk; for (let q = m.count - (K + 1) * (sg + 1), k = 0; k <= K; k++) for (let s = 0; s <= sg; s++, q++) { m.u[q * 2] *= 1; m.u[q * 2 + 1] = 1 - k / K; m.x[q * 4 + 3] = pts[k][3]; } }
}
function smallFan(m, R, v, lod) { const n = v ? 5 : 7; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + R() * 0.6, el = 0.75 + R() * 0.55, d = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), p = d.clone().multiplyScalar(0.35 + R() * 0.3).add(V(0, -0.05, 0)); m.tube(curve(V(0, -0.1, 0), p, 0.03, 0.02, 2, 0, R, 0), 5, () => [12, 0.03, 0, 0.7], { ext: () => [0, 0, 0, 0] }); fan(m, p, d, a + 1.5708, (v ? 1.45 : 1.05) * (0.8 + 0.4 * R()), lod ? 4 : 12, lod ? 2 : 6, 0.10); } }

function blade(m, R, x, z, h, w, a, lean, seg, layer, mode, bend) {
  const c = Math.cos(a), s = Math.sin(a), st = m.count, ph = R() * 6, tw = (R() - 0.5) * 0.8;
  for (let j = 0; j <= seg; j++) { const t = j / seg, l = lean * h * t * t, y = h * (t - 0.28 * lean * t * t), ww = w * (1 - Math.pow(t, 1.7)) * 0.5, c2 = Math.cos(a + tw * t), s2 = Math.sin(a + tw * t), n = [s * 0.55, 0.8, -c * 0.55]; const X = x - s * l, Z = z + c * l, A = [layer, bend * t * t, 1, 0.28 + 0.72 * Math.pow(t, 0.7)], E = [ph, 0.02 * t, mode, 0]; if (j < seg) { m.v([X - c2 * ww, y - 0.04, Z - s2 * ww], [n[0] - c * 0.4, n[1], n[2] - s * 0.4], [0.1, 1 - t], A, E); m.v([X + c2 * ww, y - 0.04, Z + s2 * ww], [n[0] + c * 0.4, n[1], n[2] + s * 0.4], [0.9, 1 - t], A, E); } else m.v([X, y - 0.04, Z], n, [0.5, 0.02], A, E); }
  for (let j = 0; j < seg - 1; j++) { const q = st + j * 2; m.i.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } const q = st + (seg - 1) * 2; m.i.push(q, q + 1, q + 2);
}
const build = (f) => { const m = new Mesher(); f(m); return m; };
export const cover = {
  grass0: () => build((m) => { const R = rng(3); for (let i = 0; i < 24; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 0.30; blade(m, R, Math.cos(a) * r, Math.sin(a) * r, 0.20 + 0.56 * R() * R() + 0.12 * R(), 0.009 + 0.009 * R(), R() * 6.283, 0.25 + 0.95 * R(), 4, 11, 1, 0.20); } }),
  grass1: () => build((m) => { const R = rng(4); for (let i = 0; i < 15; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 0.5; blade(m, R, Math.cos(a) * r, Math.sin(a) * r, 0.40 + 0.42 * R(), 0.026 + 0.018 * R(), R() * 6.283, 0.25 + 0.6 * R(), 2, 11, 1, 0.20); } }),
  fern: () => build((m) => { const R = rng(5); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + R() * 0.5, el = 0.55 + R() * 0.6, d = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), L = 0.95 + R() * 0.5; card(m, V(0, -0.03, 0), d, UP, L, L * 0.62, 8, { seg: 5, droop: 0.55, fold: 0.14, bend: 0.14, flut: 0.025, mode: 2, phase: R() * 6, center: V(0, -0.5, 0), crad: 1.3 }); } }),
  leaves: () => build((m) => { const R = rng(6); for (let i = 0; i < 4; i++) { const a = R() * 6.283, r = 0.15 + R() * 0.25; card(m, V(Math.cos(a) * r, 0.08 + R() * 0.16, Math.sin(a) * r), V(Math.cos(a), 0.15, Math.sin(a)), UP, 0.8, 0.8, 14, { seg: 2, droop: 0.1, fold: 0.15, bend: 0.03, flut: 0.012, mode: 2, phase: R() * 6, ao0: 0.55 }); } for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + R(), el = 0.7 + R() * 0.4, d = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), e = d.clone().multiplyScalar(0.3 + R() * 0.3); card(m, V(0, 0, 0), d, UP, e.length() + 0.01, 0.007, 11, { seg: 1, droop: 0, bend: 0.02, mode: 2, flat: true, ao0: 0.4 }); card(m, e, V(d.x, 0.1 + R() * 0.3, d.z), UP.clone().add(V(R() - 0.5, 0, R() - 0.5)), 0.24 + 0.16 * R(), 0.22 + 0.14 * R(), 10, { seg: 3, droop: 0.5, fold: 0.2, bend: 0.07, flut: 0.02, mode: 2, phase: R() * 6, ao0: 0.8 }); } }),
  reed: () => build((m) => { const R = rng(7); for (let i = 0; i < 8; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 0.42, h = 1.7 + R() * 1.5, ph = R() * 6, la = R() * 6.283, le = 0.10 + R() * 0.2, x = Math.cos(a) * r, z = Math.sin(a) * r, pts = []; for (let k = 0; k <= 5; k++) { const t = k / 5; pts.push([x + Math.cos(la) * le * h * t * t, -0.3 + (h + 0.3) * t, z + Math.sin(la) * le * h * t * t, 0.017 * (1 - 0.6 * t)]); } m.tube(pts, 5, (t) => [12, 0.42 * t * t, 0.35, 0.4 + 0.6 * t], { vScale: 0.55, ext: (t) => [ph, 0.01 * t, 4, 0] }); if (i < 6) blade(m, R, x, z, h * 0.8, 0.045, R() * 6.283, 0.5 + R() * 0.4, 5, 11, 4, 0.35); } }),
  bush: () => build((m) => { const R = rng(8), c = V(0, 0.35, 0); for (let i = 0; i < 26; i++) { const d = rdir(R, 0.55), p = d.clone().multiplyScalar(0.2 + R() * 0.45); card(m, p, d, V(R() - 0.5, 1, R() - 0.5), 0.85 + R() * 0.5, 0.75, i % 3 ? 4 : 6, { seg: 2, droop: 0.2, bend: 0.07, flut: 0.03, mode: 2, phase: R() * 6, center: c, crad: 1.3 }); } for (let i = 0; i < 7; i++) { const d = rdir(R, 0.8); limb(m, curve(V(0, -0.2, 0), d.multiplyScalar(0.9), 0.03, 0.01, 3, 0, R), 4, 2, 2, { v: 1, b: 0.05 }); } }),
  // au ras du sol (mode 7 : épouse le relief) : litière, herbes basses, bois mort
  litter: () => build((m) => { const R = rng(11); for (let i = 0; i < 3; i++) { const a = R() * 6.283, d = V(Math.cos(a), 0, Math.sin(a)), n = V((R() - 0.5) * 0.12, 1, (R() - 0.5) * 0.12), L = 1.0 + 0.35 * R(); card(m, V((R() - 0.5) * 0.4, 0.015 + 0.022 * i, (R() - 0.5) * 0.4).addScaledVector(d, -L / 2), d, n, L, L, 16, { seg: 4, droop: 0, fold: 0.03 * i, bend: 0, flut: 0, mode: 7, ao0: 0.6 + 0.2 * i }); } for (let i = 0; i < 5; i++) { const a = R() * 6.283, d = V(Math.cos(a), 0.3, Math.sin(a)); card(m, V((R() - 0.5) * 0.9, 0.02, (R() - 0.5) * 0.9), d, V(R() - 0.5, 1, R() - 0.5), 0.3, 0.3, 16, { seg: 2, droop: 0.4, fold: 0.3, bend: 0, flut: 0.002, mode: 7, ao0: 0.9 }); } }),
  herb: () => build((m) => { const R = rng(12); for (let i = 0; i < 6; i++) { const a = R() * 6.283, d = V(Math.cos(a), 0.05 + 0.18 * R(), Math.sin(a)), n = V((R() - 0.5) * 0.7, 1, (R() - 0.5) * 0.7), L = 0.65 + 0.35 * R(); card(m, V((R() - 0.5) * 0.5, 0.03 + 0.035 * i, (R() - 0.5) * 0.5).addScaledVector(d, -L / 2), d, n, L, L, 17, { seg: 3, droop: 0.10, fold: 0.12, bend: 0.03, flut: 0.006, mode: 7, phase: R() * 6, ao0: 0.45 + 0.09 * i }); } }),
  dead: () => build((m) => { const R = rng(13), ex = { vScale: 0.7, ext: () => [0, 0, 7, 0] }, A = () => [2, 0, 0, 0.75], c = curve(V(-1.1, 0.03, 0), V(1.0, 0.07, 0.25), 0.055, 0.016, 9, 0.02, R, 0.10); m.tube(c, 7, A, { ...ex, bump: (g, t) => 1 + 0.18 * Math.sin(g * 2 + t * 20) }); for (let i = 0; i < 5; i++) { const o = at(c[2 + i]), s = i & 1 ? 1 : -1; m.tube(curve(o, o.clone().add(V(0.25 + 0.4 * R(), 0.02 + 0.22 * R(), s * (0.25 + 0.5 * R()))), 0.02, 0.005, 5, 0.05, R, 0.16), 4, A, ex); } }),
  flower: () => build((m) => { const R = rng(9); for (let i = 0; i < 5; i++) { const a = R() * 6.283, r = R() * 0.25, h = 0.35 + R() * 0.4, x = Math.cos(a) * r, z = Math.sin(a) * r; blade(m, R, x, z, h, 0.012, R() * 6.283, 0.1, 2, 11, 1, 0.16); const s = 0.13 + R() * 0.08, n = V((R() - 0.5) * 0.9, 1, (R() - 0.5) * 0.9).normalize(), d = V(1, 0, 0).addScaledVector(n, -n.x).normalize(); card(m, V(x, h - 0.06, z).addScaledVector(d, -s / 2), d, n, s, s, 7, { seg: 2, droop: 0, fold: -0.35, bend: 0.16, mode: 6, phase: 0, ao0: 1 }); } }),
};
const TREE = [giant, parasol, stilt, fanTree, twisted, palm, bulb, smallFan];
export const buildPlant = (sp, v, lod) => build((m) => TREE[sp](m, rng(100 + sp * 7 + v), v, lod));

// ---------------------------------------------------------------- rochers : sphère déformée, clivée par des plans
export function buildRock(seed, detail) {
  const R = rng(500 + seed), nz = makeNoise(77 + seed), g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position, m = new Mesher(), map = new Map(), planes = []; for (let i = 0; i < 15; i++) { const d = rdir(R, 0.1); planes.push([d, 0.50 + R() * 0.40]); } const sc = V(1.0 + R() * 0.35, 0.62 + R() * 0.3, 0.85 + R() * 0.3);
  for (let i = 0; i < P.count; i++) { const p = V().fromBufferAttribute(P, i), k = p.toArray().map((x) => x.toFixed(4)).join(); let id = map.get(k); if (id === undefined) { const d = p.clone().normalize(); let r = 1; for (const [n, o] of planes) { const c = d.dot(n); if (c > 0.05) r = Math.min(r, o / c + 0.035 * nz.fbm(d.x * 4 + o * 9, d.z * 4 + d.y * 3, 3)); } r += 0.07 * nz.fbm(d.x * 2.2 + d.y * 1.7, d.z * 2.2 - d.y, 4) + 0.02 * nz.fbm(d.x * 9 + d.y * 7, d.z * 9 - d.y * 5, 3); const q = d.multiplyScalar(r).multiply(sc); id = m.v(arr(q), [0, 1, 0], [0, 0], [0, 0, 0, clamp(0.45 + 0.6 * smooth(-0.35, 0.35, q.y))]); map.set(k, id); } m.i.push(id); }
  return m.smoothNormals();
}
export { HT };
