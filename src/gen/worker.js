import { generate, F } from './world.js';

const P = 128, C = F / P; // cellules de 32 m : bornes de hauteur et présence d'eau, pour le quadtree

onmessage = ({ data }) => {
  try {
    const w = generate(data.seed, (p, t) => postMessage({ p, t })), { H, W } = w;
    // Normales (racine signée), creux, hauteur au-dessus de l'eau
    const nrm = new Uint8Array(F * F * 4), enc = (v) => 127.5 + 127.5 * Math.sign(v) * Math.sqrt(Math.abs(v));
    for (let y = 0; y < F; y++) {
      const u = Math.max(0, y - 1) * F, d = Math.min(F - 1, y + 1) * F, r = y * F, u3 = Math.max(0, y - 4) * F, d3 = Math.min(F - 1, y + 4) * F;
      for (let x = 0; x < F; x++) {
        const a = Math.max(0, x - 1), b = Math.min(F - 1, x + 1), k = r + x, gx = (H[r + a] - H[r + b]) / 2, gz = (H[u + x] - H[d + x]) / 2, l = 1 / Math.sqrt(1 + gx * gx + gz * gz);
        const cav = (H[r + Math.max(0, x - 4)] + H[r + Math.min(F - 1, x + 4)] + H[u3 + x] + H[d3 + x]) / 4 - H[k], q = k * 4;
        nrm[q] = enc(gx * l); nrm[q + 1] = enc(gz * l); nrm[q + 2] = Math.max(0, Math.min(255, 128 - cav * 70)); nrm[q + 3] = Math.max(0, Math.min(255, 127.5 + (H[k] - W[k]) * 21));
      }
    }
    const bounds = new Float32Array(P * P * 3);
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) {
      let lo = 1e9, hi = -1e9, wet = 0; for (let y = 0; y <= C; y++) for (let x = 0; x <= C; x++) { const k = Math.min(F - 1, j * C + y) * F + Math.min(F - 1, i * C + x), h = H[k]; if (h < lo) lo = h; if (h > hi) hi = h; if (h < W[k]) { wet = Math.max(wet, 1); if (Math.abs(W[k] - W[Math.min(k + 2, F * F - 1)]) > 1.2 || Math.abs(W[k] - W[Math.min(k + 2 * F, F * F - 1)]) > 1.2) wet = 2; } }
      bounds.set([lo, hi, wet], (j * P + i) * 3);
    }
    w.nrm = nrm; w.bounds = bounds;
    const tr = [H, W, w.flow, w.bioA, w.bioB, w.soil, w.trees, w.rocks, w.canopy, nrm, bounds].map((a) => a.buffer);
    postMessage({ w }, tr);
  } catch (e) { postMessage({ error: String(e.stack || e) }); }
};
