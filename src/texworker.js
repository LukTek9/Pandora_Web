// Décode les textures CC0 et compose les planches de feuillage (tableaux de textures).
import { rng } from './gen/noise.js';

const base = new URL('../assets/tex/', import.meta.url).href;
const load = async (n) => createImageBitmap(await (await fetch(base + n)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
const canvas = (s) => { const c = new OffscreenCanvas(s, s), x = c.getContext('2d', { willReadFrequently: true }); return [c, x]; };
const pixels = (img, s) => { const [, x] = canvas(s); x.drawImage(img, 0, 0, s, s); return x.getImageData(0, 0, s, s).data; };

async function ground() {
  const S = 2048, n = 12, A = new Uint8Array(S * S * 4 * n), B = new Uint8Array(S * S * 4 * n);
  for (let i = 0; i < n; i++) {
    const id = 'g' + String(i).padStart(2, '0'), [c, r, h] = await Promise.all(['_c.jpg', '_n.jpg', '_h.jpg'].map((e) => load(id + e)));
    const pc = pixels(c, S), pn = pixels(r, S), ph = pixels(h, S), o = i * S * S * 4;
    // étale la hauteur sur toute la plage pour un mélange net
    let lo = 255, hi = 0; for (let k = 0; k < ph.length; k += 404) { lo = Math.min(lo, ph[k]); hi = Math.max(hi, ph[k]); } const f = 255 / Math.max(1, hi - lo);
    for (let k = 0; k < pc.length; k += 4) { A[o + k] = pc[k]; A[o + k + 1] = pc[k + 1]; A[o + k + 2] = pc[k + 2]; A[o + k + 3] = (ph[k] - lo) * f; B[o + k] = pn[k]; B[o + k + 1] = pn[k + 1]; B[o + k + 2] = pn[k + 2]; B[o + k + 3] = ph[k + 1]; }
    postMessage({ p: (i + 1) / n });
  }
  return { A, B, S, n };
}

// Découpe des feuilles : [x, y, l, h, angle pour pointer vers le haut]
const box = (xs, ys, r) => ys.flatMap(([y0, y1]) => xs.map(([x0, x1]) => [x0, y0, x1 - x0, y1 - y0, r]));
const SPR = {
  Leaf003: box([[30, 470], [530, 960]], [[100, 962]], 0),
  LeafSet018: box([[36, 315], [370, 630], [672, 990]], [[8, 488]], 0),
  LeafSet019: [[290, 70, 445, 205, 90], [80, 325, 835, 295, 90], [40, 655, 915, 345, 90]],
  LeafSet022: [[412, 35, 200, 445, 0], [753, 45, 182, 430, 0], [418, 550, 188, 440, 0], [725, 535, 205, 448, 0], [100, 30, 200, 440, 0]],
  LeafSet023: box([[10, 500], [520, 1020]], [[15, 315], [355, 672], [690, 1008]], -90),
  LeafSet024: box([[40, 305], [392, 630], [732, 975]], [[0, 332], [340, 675], [685, 1018]], 0),
  LeafSet025: box([[12, 320], [366, 668], [703, 1018]], [[5, 322], [345, 685], [690, 1008]], 0),
  LeafSet026: box([[14, 328], [352, 675], [690, 1015]], [[45, 202], [315, 470]], -90),
};

async function flora() {
  const S = 1024, n = 16, A = new Uint8Array(S * S * 4 * n), B = new Uint8Array(S * S * 4 * n), img = {}, R = rng(42);
  await Promise.all(Object.keys(SPR).map(async (k) => { img[k] = await load(k + '.webp'); }));
  // écorces : tuilables, opaques
  for (let i = 0; i < 4; i++) {
    const [c, r, h] = await Promise.all(['_c.jpg', '_n.jpg', '_h.jpg'].map((e) => load('b' + i + e))), crop = (m) => { const [, x] = canvas(S); x.drawImage(m, 0, 0, m.width, m.width, 0, 0, S, S); return x.getImageData(0, 0, S, S).data; };
    const pc = crop(c), pn = crop(r), ph = crop(h), o = i * S * S * 4;
    for (let k = 0; k < pc.length; k += 4) { const ao = 0.35 + 0.65 * ph[k + 1] / 255; for (let e = 0; e < 3; e++) A[o + k + e] = pc[k + e] * ao; A[o + k + 3] = 255; B[o + k] = pn[k]; B[o + k + 1] = pn[k + 1]; B[o + k + 2] = pn[k + 2]; }
  }
  const layer = (i, draw, rough = 150) => {
    const [cC, c] = canvas(S), [, g] = canvas(S), [, b] = canvas(S); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); b.fillStyle = 'rgb(128,128,0)'; b.fillRect(0, 0, S, S);
    // feuille : couleur + relief simplifié (gouttière de part et d'autre de la nervure)
    const leaf = (set, k, x, y, len, ang, shade = 1, sx = 1) => {
      const s = SPR[set][k % SPR[set].length], rot = (s[4] * Math.PI) / 180, L = s[4] ? s[2] : s[3], z = len / L; c.save(); c.translate(x, y); c.rotate(ang); c.scale(sx, 1); c.rotate(rot);
      const w = s[2] * z, h = s[3] * z; const dx = s[4] === 90 ? -w : s[4] === -90 ? 0 : -w / 2, dy = s[4] ? -h / 2 : -h;
      c.shadowColor = 'rgba(0,10,0,.55)'; c.shadowBlur = 9; c.shadowOffsetY = 5; c.filter = `brightness(${shade})`; c.drawImage(img[set], s[0], s[1], s[2], s[3], dx, dy, w, h); c.restore();
    };
    const twig = (x0, y0, x1, y1, w) => { c.strokeStyle = '#4a3a24'; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2 + (R() - 0.5) * 40, (y0 + y1) / 2, x1, y1); c.stroke(); };
    draw({ c, g, leaf, twig, R });
    const px = c.getImageData(0, 0, S, S).data, pg = g.getImageData(0, 0, S, S).data, o = i * S * S * 4;
    // saigne la couleur sous l'alpha pour éviter les liserés
    const sm = 64, [m2, x2] = canvas(sm); x2.drawImage(cC, 0, 0, sm, sm); const [, x3] = canvas(S); let aR = 0, aG = 0, aB = 0, aN = 0; const q = x2.getImageData(0, 0, sm, sm).data;
    for (let k = 0; k < q.length; k += 4) { const a = q[k + 3]; aR += q[k] * a; aG += q[k + 1] * a; aB += q[k + 2] * a; aN += a; } aR /= aN; aG /= aN; aB /= aN; void m2; void x3;
    const lum = (k) => (px[k] + px[k + 1] * 2 + px[k + 2]) / 4;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const k = (y * S + x) * 4, a = px[k + 3], t = a / 255; A[o + k] = px[k] * t + aR * (1 - t); A[o + k + 1] = px[k + 1] * t + aG * (1 - t); A[o + k + 2] = px[k + 2] * t + aB * (1 - t); A[o + k + 3] = a < 90 ? a * 0.6 : a;
      const l = lum(k), dx = x < S - 2 ? lum(k + 8) - l : 0, dy = y < S - 2 ? lum(k + S * 8) - l : 0;
      B[o + k] = Math.max(0, Math.min(255, 128 - dx * 1.6)); B[o + k + 1] = Math.max(0, Math.min(255, 128 + dy * 1.6)); B[o + k + 2] = rough; B[o + k + 3] = pg[k];
    }
  };
  // rameau : tige centrale (bas -> haut), feuilles alternes sur ramilles
  const branch = (set, { len = 200, n: cnt = 9, spread = 1.05, wid = 330, m = 4, jitter = 0.35, dark = 0.62 }) => ({ leaf, twig, R }) => {
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < cnt; i++) {
      const t = (i + 0.4) / cnt, y = 1000 - t * 860, side = i & 1 ? 1 : -1, w = wid * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.8)) * (0.8 + 0.4 * R()), x1 = 512 + side * w * (pass ? 1 : 0.82), y1 = y - 90 - 70 * R(), k0 = pass ? 0.85 : dark;
      twig(512, y, x1, y1, 4);
      for (let j = 0; j <= m; j++) { const u = (j + 0.6) / m, x = 512 + (x1 - 512) * Math.min(1, u), yy = y + (y1 - y) * Math.min(1, u); leaf(set, (R() * 9) | 0, x, yy, len * (0.7 + 0.5 * R()), side * spread * (0.45 + 0.7 * R()) + (R() - 0.5) * jitter * 2 + (j & 1 ? 0.9 : -0.5) * side, k0 + 0.3 * R()); }
    }
    twig(512, 1024, 512, 120, 10); for (let i = 0; i < 4; i++) leaf(set, i, 512, 190 + i * 40, len, (i - 1.5) * 0.5, 0.95);
  };
  layer(4, branch('LeafSet024', { len: 96, n: 15, m: 7, wid: 360 }), 140);
  layer(5, branch('LeafSet022', { len: 125, n: 13, spread: 0.8, m: 6, wid: 350 }), 110);
  layer(6, branch('LeafSet018', { len: 110, n: 13, m: 6, wid: 360 }), 90);
  layer(7, ({ leaf, R }) => { for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283 * 2.4, l = 470 - i * 10; leaf('LeafSet026', (R() * 6) | 0, 512, 512, l * (0.8 + 0.25 * R()), a, 0.62 + i * 0.016); } }, 150); // rosette
  layer(8, ({ leaf, twig, R }) => { twig(512, 1024, 512, 10, 12); for (let p = 0; p < 2; p++) for (let i = 0; i < 24; i++) { const t = i / 24, y = 985 - t * 950, l = 500 * Math.pow(Math.sin(Math.PI * (0.13 + 0.85 * t)), 0.75) * (1 - t * 0.25); for (const s of [-1, 1]) leaf('LeafSet019', 1 + (i & 1), 512, y, l * (0.92 + 0.12 * R()), s * (1.32 - t * 0.55), 1.15 + 0.25 * R(), 0.72); } }, 150); // fronde
  layer(9, ({ c, g, R }) => { // membrane d'éventail : v = rayon (bas = pivot), u = angle
    const gr = c.createLinearGradient(0, 1024, 0, 0); gr.addColorStop(0, '#5a6b2c'); gr.addColorStop(0.4, '#4f7a3c'); gr.addColorStop(0.8, '#3f7a55'); gr.addColorStop(1, '#8a6a3a'); c.fillStyle = gr;
    c.beginPath(); c.moveTo(0, 1024); for (let i = 0; i <= 64; i++) c.lineTo(i * 16, 26 + 20 * Math.abs(Math.sin(i * Math.PI / 4)) + 14 * R()); c.lineTo(1024, 1024); c.fill();
    for (let i = 0; i < 2600; i++) { const x = R() * 1024, y = 60 + R() * 960; c.fillStyle = R() < 0.5 ? 'rgba(20,40,14,.10)' : 'rgba(190,200,110,.07)'; c.fillRect(x, y, 1.5 + R() * 3, 20 + R() * 90); }
    for (let i = 0; i <= 32; i++) { const x = i * 32, m = i % 4 === 0; c.strokeStyle = m ? 'rgba(196,190,110,.75)' : 'rgba(170,180,100,.35)'; c.lineWidth = m ? 5 : 2; c.beginPath(); c.moveTo(x, 1024); c.lineTo(x + (R() - 0.5) * 6, 40); c.stroke(); if (m) { const q = g.createLinearGradient(0, 1024, 0, 0); q.addColorStop(0, '#111'); q.addColorStop(0.5, '#555'); q.addColorStop(0.93, '#fff'); g.strokeStyle = q; g.lineWidth = 5; g.beginPath(); g.moveTo(x, 1024); g.lineTo(x, 40); g.stroke(); } }
    for (let k = 0; k < 60; k++) { const x = ((k * 7) % 32) * 32 + 16, y = 110 + R() * 620, r = 3 + R() * 7; g.fillStyle = '#ddd'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); c.fillStyle = 'rgba(210,215,150,.6)'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
  }, 120);
  layer(10, ({ leaf }) => leaf('LeafSet025', 4, 512, 1000, 980, 0, 0.9), 110);
  layer(11, ({ c, R }) => { c.fillStyle = '#55702f'; c.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 900; i++) { c.fillStyle = R() < 0.5 ? 'rgba(30,50,12,.18)' : 'rgba(175,190,95,.16)'; c.fillRect(R() * 1024, 0, 1 + R() * 7, 1024); } const q = c.createLinearGradient(0, 0, 0, 1024); q.addColorStop(0, 'rgba(178,168,92,.55)'); q.addColorStop(0.35, 'rgba(120,140,60,0)'); q.addColorStop(1, 'rgba(24,34,12,.75)'); c.fillStyle = q; c.fillRect(0, 0, 1024, 1024); }, 150);
  layer(12, ({ c, g, R }) => { c.fillStyle = '#6a7440'; c.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 500; i++) { c.fillStyle = R() < 0.5 ? 'rgba(40,46,20,.16)' : 'rgba(200,196,130,.14)'; c.fillRect(R() * 1024, 0, 2 + R() * 9, 1024); } for (let y = 64; y < 1024; y += 128) { c.fillStyle = 'rgba(50,40,24,.75)'; c.fillRect(0, y, 1024, 9); c.fillStyle = 'rgba(214,206,150,.5)'; c.fillRect(0, y + 9, 1024, 7); const q = g.createLinearGradient(0, y - 34, 0, y + 6); q.addColorStop(0, '#000'); q.addColorStop(0.7, '#fff'); q.addColorStop(1, '#000'); g.fillStyle = q; g.fillRect(0, y - 34, 1024, 40); } }, 120);
  layer(13, ({ c, g, R }) => { const q = c.createLinearGradient(0, 0, 0, 1024); q.addColorStop(0, '#a5533f'); q.addColorStop(0.5, '#a9785a'); q.addColorStop(1, '#4d5b34'); c.fillStyle = q; c.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 700; i++) { const x = R() * 1024, y = R() * 1024, r = 2 + R() * R() * 26, l = R() < 0.4; for (const o of [0, 1024, -1024]) { c.fillStyle = l ? 'rgba(232,206,160,.35)' : 'rgba(70,24,24,.22)'; c.beginPath(); c.ellipse(x + o, y, r, r * 1.5, 0, 0, 7); c.fill(); } if (l && y < 720) { g.fillStyle = `rgba(255,255,255,${0.25 + 0.6 * R()})`; g.beginPath(); g.ellipse(x, y, r * 0.55, r * 0.8, 0, 0, 7); g.fill(); } } }, 80);
  layer(14, ({ leaf, R }) => { for (let i = 0; i < 60; i++) { const a = R() * 6.283, d = Math.sqrt(R()) * 370; leaf('LeafSet023', i, 512 + Math.cos(a) * d, 512 + Math.sin(a) * d, 130 + 70 * R(), a + 1.57 + (R() - 0.5), 0.5 + 0.5 * (i / 60)); } }, 110); // tapis
  layer(15, ({ leaf, twig, R }) => { for (let j = 0; j < 9; j++) { const x = 60 + j * 112 + 40 * R(), l = 420 + 600 * R(); twig(x, 0, x + 20, l, 5); for (let i = 0; i < 30; i++) { const y = (i / 30) * l; leaf('LeafSet024', (R() * 9) | 0, x + 10, y, 42 + 26 * R(), Math.PI + (i & 1 ? 1 : -1) * (0.5 + R() * 0.6), 0.6 + 0.4 * R()); } } }, 140); // rideau de lianes
  return { A, B, S, n };
}

// Vagues : spectre tuilable -> pente (xz) et hauteur
function waves() {
  const S = 512, out = new Uint8Array(S * S * 4), R = rng(9), W = [], h = new Float32Array(S * S), gx = new Float32Array(S * S), gz = new Float32Array(S * S);
  for (let i = 0; i < 90; i++) { const k = 2 + Math.pow(R(), 1.6) * 34, a = (R() - 0.5) * 2.6 + (R() < 0.12 ? 3.14 : 0); const kx = Math.round(Math.cos(a) * k), kz = Math.round(Math.sin(a) * k); if (kx || kz) W.push([kx, kz, R() * 6.283, Math.pow(Math.hypot(kx, kz), -1.35)]); }
  const cs = Float32Array.from({ length: 4096 }, (_, i) => Math.sin((i / 4096) * 2 * Math.PI));
  for (const [kx, kz, p, a] of W) { const ph = (p / 6.2832) * 4096; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const t = ((kx * x + kz * y) * 8 + ph) & 4095, i = y * S + x, s = cs[t], c = cs[(t + 1024) & 4095]; h[i] += a * s; gx[i] += a * kx * c; gz[i] += a * kz * c; } }
  let m = 0, mh = 0; for (let i = 0; i < h.length; i++) { m = Math.max(m, Math.abs(gx[i]), Math.abs(gz[i])); mh = Math.max(mh, Math.abs(h[i])); }
  for (let i = 0; i < h.length; i++) { out[i * 4] = 127.5 + (gx[i] / m) * 127; out[i * 4 + 1] = 127.5 + (gz[i] / m) * 127; out[i * 4 + 2] = 127.5 + (h[i] / mh) * 127; out[i * 4 + 3] = 255; }
  return { A: out, S };
}

onmessage = async () => {
  try {
    const w = waves(), f = await flora(), g = await ground();
    postMessage({ g, f, w }, [g.A.buffer, g.B.buffer, f.A.buffer, f.B.buffer, w.A.buffer]);
  } catch (e) { postMessage({ error: String(e.stack || e) }); }
};
