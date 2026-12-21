// Aperçu PNG de la carte : node tools/map.mjs <graine> <sortie.png>
import { generate, N, F } from '../src/gen/world.js';
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';
const seed = +(process.argv[2] ?? 7), out = process.argv[3] ?? 'scratch/map.png', t = Date.now();
const w = generate(seed), n = N, px = Buffer.alloc((n * 3 + 1) * n);
let mx = 0; for (let i = 0; i < w.H.length; i += 7) mx = Math.max(mx, w.H[i]);
console.log('graine', seed, 'ms', Date.now() - t, JSON.stringify(w.times), 'nœuds', w.riv.n, 'chutes', w.riv.fall.filter((f) => f > 0).length, 'lacs', w.lakes.length, 'arbres', w.trees.length / 8, 'rochers', w.rocks.length / 8, 'km²', w.areas.map((a) => a.toFixed(2)).join(' '), 'sommet', mx.toFixed(0), JSON.stringify(w.pois));
const COL = [[38, 82, 38], [70, 130, 100], [60, 160, 60], [160, 170, 80], [130, 120, 112], [220, 200, 150]];
for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
  const k = (y * 4 + 1) * F + x * 4 + 1, i = y * n + x, h = w.H[k]; let c, wet = false;
  for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { const q = (y * 4 + b) * F + x * 4 + a; if (w.H[q] < w.W[q]) wet = true; }
  if (wet) { const d = Math.min(1, (w.W[k] - h) / 25); c = h < 0 && w.W[k] === 0 ? [40 - 20 * d, 110 - 60 * d, 150 - 50 * d] : [40, 120, 230]; }
  else {
    const A = w.bioA, B = w.bioB, q = i * 4, v = [A[q], A[q + 1], A[q + 2], A[q + 3], B[q], B[q + 1]]; c = [0, 0, 0];
    v.forEach((t, j) => { for (let e = 0; e < 3; e++) c[e] += (COL[j][e] * t) / 255; }); if (B[q + 2] > 127) c[2] += 40;
    const gx = (w.H[k + 4] - w.H[k - 4]) / 8, gz = (w.H[k + 4 * F] - w.H[k - 4 * F]) / 8, s = Math.max(0.15, (0.75 + gx * 0.6 + gz * 0.6) / Math.hypot(1, gx, gz)); c = c.map((e) => e * s * 1.35);
  }
  px.set(c.map((e) => Math.max(0, Math.min(255, e))), y * (n * 3 + 1) + 1 + x * 3);
}
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, c]); };
const ih = Buffer.alloc(13); ih.writeUInt32BE(n); ih.writeUInt32BE(n, 4); ih[8] = 8; ih[9] = 2;
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(px)), chunk('IEND', Buffer.alloc(0))]));
