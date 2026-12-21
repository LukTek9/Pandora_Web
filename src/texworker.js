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
  const S = 1024, n = 18, A = new Uint8Array(S * S * 4 * n), B = new Uint8Array(S * S * 4 * n), img = {}, R = rng(42);
  await Promise.all(Object.keys(SPR).map(async (k) => { img[k] = await load(k + '.webp'); }));
  // écorces : tuilables, opaques
  for (let i = 0; i < 4; i++) {
    const [c, r, h] = await Promise.all(['_c.jpg', '_n.jpg', '_h.jpg'].map((e) => load('b' + i + e))), crop = (m) => { const [, x] = canvas(S); x.drawImage(m, 0, 0, m.width, m.width, 0, 0, S, S); return x.getImageData(0, 0, S, S).data; };
    const pc = crop(c), pn = crop(r), ph = crop(h), o = i * S * S * 4;
    for (let k = 0; k < pc.length; k += 4) { const ao = 0.35 + 0.65 * ph[k + 1] / 255; for (let e = 0; e < 3; e++) A[o + k + e] = pc[k + e] * ao; A[o + k + 3] = 255; B[o + k] = pn[k]; B[o + k + 1] = pn[k + 1]; B[o + k + 2] = pn[k + 2]; }
  }
  const layer = (i, draw, rough = 150, dead = false) => {
    const [cC, c] = canvas(S), [, g] = canvas(S), [, b] = canvas(S), [, nn] = canvas(S); nn.fillStyle = 'rgb(128,128,0)'; nn.fillRect(0, 0, S, S); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); b.fillStyle = 'rgb(128,128,0)'; b.fillRect(0, 0, S, S);
    // feuille : couleur + relief simplifié (gouttière de part et d'autre de la nervure)
    // chaque feuille est préparée une fois par nuance : le filtre par dessin coûtait des dizaines de secondes
    const cache = new Map(), sprite = (set, k, len, shade) => {
      const s = SPR[set][k % SPR[set].length], q = Math.round(shade * 10), z = Math.min(1, (len * 1.5) / (s[4] ? s[2] : s[3])), key = [set, k % SPR[set].length, q, Math.round(z * 8)].join(); let v = cache.get(key); if (v) return v;
      const w = Math.ceil(s[2] * z), h = Math.ceil(s[3] * z), mk = (f) => { const o = new OffscreenCanvas(w, h), x = o.getContext('2d', { willReadFrequently: true }); x.filter = f; x.drawImage(img[set], s[0], s[1], s[2], s[3], 0, 0, w, h); return o; }; v = [mk(`brightness(${q / 10})`), mk('brightness(0.08)')];
      for (let e = 0; e < 9; e++) { const o = mk('none'), x = o.getContext('2d', { willReadFrequently: true }), a = e * 2.4, m = 26 + 9 * e; x.filter = 'none'; x.globalCompositeOperation = 'source-in'; x.fillStyle = `rgb(${128 + Math.cos(a) * m * 0.9 | 0},${128 + Math.sin(a) * m * 0.9 | 0},0)`; x.fillRect(0, 0, w, h); v.push(o); } cache.set(key, v); return v;
    };
    const leaf = (set, k, x, y, len, ang, shade = 1, sx = 1) => {
      const s = SPR[set][k % SPR[set].length], rot = (s[4] * Math.PI) / 180, z = len / (s[4] ? s[2] : s[3]), w = s[2] * z, h = s[3] * z, dx = s[4] === 90 ? -w : s[4] === -90 ? 0 : -w / 2, dy = s[4] ? -h / 2 : -h, [im, dk] = sprite(set, k, len, shade);
      const put = (m, ox, oy, al, c) => { c.save(); c.globalAlpha = al; c.translate(x + ox, y + oy); c.rotate(ang); c.scale(sx, 1); c.rotate(rot); c.drawImage(m, dx, dy, w, h); c.restore(); }, o = Math.min(5, len * 0.05);
      c.globalCompositeOperation = 'source-atop'; put(dk, o * 0.4, o, 0.4, c); put(dk, 0, o * 1.8, 0.22, c); c.globalCompositeOperation = 'source-over'; put(im, 0, 0, 1, c); put(sprite(set, k, len, shade)[2 + ((R() * 9) | 0)], 0, 0, 1, nn); // chaque feuille a sa propre inclinaison
    };
    const twig = (x0, y0, x1, y1, w) => { c.strokeStyle = '#4a3a24'; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2 + (R() - 0.5) * 40, (y0 + y1) / 2, x1, y1); c.stroke(); };
    draw({ c, g, leaf, twig, R });
    const px = c.getImageData(0, 0, S, S).data, pg = g.getImageData(0, 0, S, S).data, pm = nn.getImageData(0, 0, S, S).data, o = i * S * S * 4;
    // saigne la couleur sous l'alpha pour éviter les liserés
    const sm = 64, [m2, x2] = canvas(sm); x2.drawImage(cC, 0, 0, sm, sm); const [, x3] = canvas(S); let aR = 0, aG = 0, aB = 0, aN = 0; const q = x2.getImageData(0, 0, sm, sm).data;
    for (let k = 0; k < q.length; k += 4) { const a = q[k + 3]; aR += q[k] * a; aG += q[k + 1] * a; aB += q[k + 2] * a; aN += a; } aR /= aN; aG /= aN; aB /= aN; void m2; void x3;
    if (dead) { const v = rng(5); void v; for (let k = 0; k < px.length; k += 4) { const l = (px[k] + px[k + 1] + px[k + 2]) / 3, h = (pm[k] - 128) / 90; px[k] = Math.min(255, l * (0.98 + 0.22 * h)); px[k + 1] = l * (0.76 + 0.08 * h); px[k + 2] = l * (0.53 - 0.06 * h); } aR = 70; aG = 54; aB = 38; }
    const lum = (k) => (px[k] + px[k + 1] * 2 + px[k + 2]) / 4;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const k = (y * S + x) * 4, a = px[k + 3], t = a / 255; A[o + k] = px[k] * t + aR * (1 - t); A[o + k + 1] = px[k + 1] * t + aG * (1 - t); A[o + k + 2] = px[k + 2] * t + aB * (1 - t); A[o + k + 3] = a < 90 ? a * 0.6 : a;
      const l = lum(k), dx = x < S - 2 ? lum(k + 8) - l : 0, dy = y < S - 2 ? lum(k + S * 8) - l : 0;
      B[o + k] = Math.max(0, Math.min(255, pm[k] - dx * 1.6)); B[o + k + 1] = Math.max(0, Math.min(255, pm[k + 1] + dy * 1.6)); B[o + k + 2] = rough; B[o + k + 3] = pg[k];
    }
  };
  // rameau : tige centrale (bas -> haut), feuilles alternes sur ramilles
  // trois ordres de ramification : tige, ramilles, brindilles ; feuilles de taille réelle, donc nombreuses
  const branch = (set, { len = 50, n: cnt = 17, wid = 420, sub = 4, m = 4, open = 0.95, droop = 0.12, dark = 0.5 }) => ({ leaf, twig, R }) => {
    const bend = (x, y, a, l) => [x + Math.sin(a) * l, y - Math.cos(a) * l + droop * l * Math.abs(Math.sin(a))];
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < cnt; i++) {
      const t = (i + 0.3 + 0.5 * R()) / cnt, y0 = 1015 - t * 900, side = (i + pass) & 1 ? 1 : -1, L = wid * Math.pow(Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.78)), 0.7) * (0.7 + 0.45 * R()), a0 = side * (open + (R() - 0.5) * 0.5) * (1 - 0.35 * t), k0 = pass ? 0.78 : dark;
      if (R() < 0.20) continue; const [x1, y1] = bend(512, y0, a0, L); twig(512, y0, x1, y1, 3.2);
      for (let b = 0; b <= sub; b++) {
        const u = 0.18 + 0.82 * (b / sub), bx = 512 + (x1 - 512) * u, by = y0 + (y1 - y0) * u, s2 = b & 1 ? 1 : -1, a1 = b === sub ? a0 : a0 + s2 * (0.65 + 0.4 * R()), l2 = L * (0.42 - 0.2 * u) * (0.7 + 0.6 * R()) + len * 0.5, [ex, ey] = bend(bx, by, a1, l2); twig(bx, by, ex, ey, 1.6);
        for (let j = 0; j <= m; j++) { const w = (j + 0.4) / (m + 0.4), end = j === m; leaf(set, (R() * 9) | 0, bx + (ex - bx) * w, by + (ey - by) * w, len * (0.62 + 0.6 * R()), a1 + (end ? 0 : (j & 1 ? 1 : -1) * (0.75 + 0.5 * R())) + (R() - 0.5) * 0.5, k0 + 0.34 * R(), 0.6 + 0.4 * R()); }
      }
    }
    twig(512, 1024, 512, 90, 7); for (let i = 0; i < 7; i++) leaf(set, i, 512, 100 + i * 24, len, (i & 1 ? 1 : -1) * 0.5 * (i / 3), 0.9);
  };
  layer(4, branch('LeafSet024', { len: 48, n: 14 }), 140);
  layer(5, branch('LeafSet022', { len: 58, n: 13, m: 5, open: 0.8 }), 120);
  layer(6, branch('LeafSet018', { len: 52, n: 13, wid: 430 }), 110);
  layer(7, ({ leaf, R }) => { for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283 * 2.4, l = 470 - i * 10; leaf('LeafSet026', (R() * 6) | 0, 512, 512, l * (0.8 + 0.25 * R()), a, 0.62 + i * 0.016); } }, 150); // rosette
  layer(8, ({ leaf, twig, R }) => { // fronde deux fois divisée
    for (let p = 0; p < 2; p++) for (let i = 0; i < 27; i++) { const t = (i + 0.5 * p) / 27, y = 990 - t * 960, L = 470 * Math.pow(Math.sin(Math.PI * (0.16 + 0.83 * t)), 0.8) * (1 - t * 0.28);
      for (const s of [-1, 1]) { if (R() < 0.04) continue; const a = s * (1.28 - t * 0.5 + (R() - 0.5) * 0.08), l = L * (0.9 + 0.15 * R()), x1 = 512 + Math.sin(a) * l, y1 = y - Math.cos(a) * l + l * 0.10; twig(512, y, x1, y1, 2.2); const m = Math.max(4, Math.round(l / 24)), k = 0.62 + 0.25 * p + 0.2 * R(); for (let j = 1; j <= m; j++) { const u = j / m, w = (33 - 21 * u) * (0.85 + 0.3 * R()) * (0.6 + 0.5 * (1 - t)); for (const q of j === m ? [0] : [-1, 1]) leaf('LeafSet022', (R() * 5) | 0, 512 + (x1 - 512) * u, y + (y1 - y) * u, w + 8, a + q * (0.95 + 0.25 * R()), k - 0.12 + 0.2 * R(), 0.8); } } }
    twig(512, 1024, 512, 20, 9); }, 150);
  layer(9, ({ c, g, R }) => { // membrane d'éventail : v = rayon (bas = pivot), u = angle
    const gr = c.createLinearGradient(0, 1024, 0, 0); gr.addColorStop(0, '#66662f'); gr.addColorStop(0.35, '#566d36'); gr.addColorStop(0.78, '#5d7440'); gr.addColorStop(0.92, '#7d7440'); gr.addColorStop(1, '#6b4f30'); c.fillStyle = gr;
    // limbe fendu en lanières effilées, une par pli
    const NP = 24, wp = 1024 / NP, cut = Array.from({ length: NP + 1 }, (_, i) => i % 2 ? 330 + R() * 180 : 420 + R() * 260); c.beginPath(); c.moveTo(0, 1024); c.lineTo(0, cut[0]); for (let i = 0; i < NP; i++) { const x = i * wp, tip = 14 + R() * R() * 190, xm = x + wp * (0.35 + 0.3 * R()); c.quadraticCurveTo(x + 5, tip + 190, xm, tip); c.quadraticCurveTo(x + wp - 5, tip + 190, x + wp, cut[i + 1]); } c.lineTo(1024, 1024); c.fill(); c.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 2600; i++) { const x = R() * 1024, y = 60 + R() * 960; c.fillStyle = R() < 0.5 ? 'rgba(20,40,14,.10)' : 'rgba(190,200,110,.07)'; c.fillRect(x, y, 1.5 + R() * 3, 20 + R() * 90); }
    for (let i = 0; i < 260; i++) { const x = R() * 1024, y = R() * R() * 900 + 30, r = 3 + R() * R() * 46; c.fillStyle = R() < 0.6 ? 'rgba(92,70,34,.16)' : 'rgba(150,150,70,.10)'; c.beginPath(); c.ellipse(x, y, r * 0.5, r * 1.6, 0, 0, 7); c.fill(); }
    for (let i = 0; i < 420; i++) { const x = R() * 1024, y = 40 + R() * 960, l = 10 + R() * 30; c.strokeStyle = 'rgba(30,44,18,.16)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + l, y - l * 0.7); c.stroke(); }
    c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 26; i++) { const x = R() * 1024, y = R() * 90, w = 3 + R() * 9; c.beginPath(); c.moveTo(x - w, -5); c.lineTo(x + (R() - 0.5) * 10, y + 40 + R() * 170); c.lineTo(x + w, -5); c.fill(); } for (let i = 0; i < 22; i++) { c.beginPath(); c.ellipse(R() * 1024, 80 + R() * 520, 3 + R() * 7, 5 + R() * 14, 0, 0, 7); c.fill(); } c.globalCompositeOperation = 'source-atop';
    for (let i = 0; i <= 32; i++) { const x = i * 32, m = i % 4 === 0; c.strokeStyle = m ? 'rgba(176,180,104,.45)' : 'rgba(170,180,100,.35)'; c.lineWidth = m ? 5 : 2; c.beginPath(); c.moveTo(x, 1024); c.lineTo(x + (R() - 0.5) * 6, 40); c.stroke(); if (m) { const q = g.createLinearGradient(0, 1024, 0, 0); q.addColorStop(0, '#111'); q.addColorStop(0.5, '#222'); q.addColorStop(0.93, '#999'); g.strokeStyle = q; g.lineWidth = 5; g.beginPath(); g.moveTo(x, 1024); g.lineTo(x, 40); g.stroke(); } }
    for (let k = 0; k < 60; k++) { const x = ((k * 7) % 32) * 32 + 16, y = 110 + R() * 620, r = 3 + R() * 7; g.fillStyle = '#777'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  }, 120);
  layer(10, ({ leaf }) => leaf('LeafSet025', 4, 512, 1000, 980, 0, 0.9), 110);
  layer(11, ({ c, R }) => { c.fillStyle = '#55702f'; c.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 900; i++) { c.fillStyle = R() < 0.5 ? 'rgba(30,50,12,.18)' : 'rgba(175,190,95,.16)'; c.fillRect(R() * 1024, 0, 1 + R() * 7, 1024); } const q = c.createLinearGradient(0, 0, 0, 1024); q.addColorStop(0, 'rgba(178,168,92,.55)'); q.addColorStop(0.35, 'rgba(120,140,60,0)'); q.addColorStop(1, 'rgba(24,34,12,.75)'); c.fillStyle = q; c.fillRect(0, 0, 1024, 1024); }, 150);
  layer(12, ({ c, g, R }) => { c.fillStyle = '#6a7440'; c.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 500; i++) { c.fillStyle = R() < 0.5 ? 'rgba(40,46,20,.16)' : 'rgba(200,196,130,.14)'; c.fillRect(R() * 1024, 0, 2 + R() * 9, 1024); } for (let y = 64; y < 1024; y += 128) { c.fillStyle = 'rgba(50,40,24,.75)'; c.fillRect(0, y, 1024, 9); c.fillStyle = 'rgba(214,206,150,.5)'; c.fillRect(0, y + 9, 1024, 7); const q = g.createLinearGradient(0, y - 34, 0, y + 6); q.addColorStop(0, '#000'); q.addColorStop(0.7, '#fff'); q.addColorStop(1, '#000'); g.fillStyle = q; g.fillRect(0, y - 34, 1024, 40); } }, 120);
  layer(13, ({ c, g, R }) => { const q = c.createLinearGradient(0, 0, 0, 1024); q.addColorStop(0, '#a5533f'); q.addColorStop(0.5, '#a9785a'); q.addColorStop(1, '#4d5b34'); c.fillStyle = q; c.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 700; i++) { const x = R() * 1024, y = R() * 1024, r = 2 + R() * R() * 26, l = R() < 0.4; for (const o of [0, 1024, -1024]) { c.fillStyle = l ? 'rgba(232,206,160,.35)' : 'rgba(70,24,24,.22)'; c.beginPath(); c.ellipse(x + o, y, r, r * 1.5, 0, 0, 7); c.fill(); } if (l && y < 720) { g.fillStyle = `rgba(255,255,255,${0.25 + 0.6 * R()})`; g.beginPath(); g.ellipse(x, y, r * 0.55, r * 0.8, 0, 0, 7); g.fill(); } } }, 80);
  layer(14, ({ leaf, R }) => { for (let i = 0; i < 60; i++) { const a = R() * 6.283, d = Math.sqrt(R()) * 370; leaf('LeafSet023', i, 512 + Math.cos(a) * d, 512 + Math.sin(a) * d, 130 + 70 * R(), a + 1.57 + (R() - 0.5), 0.5 + 0.5 * (i / 60)); } }, 110); // tapis
  layer(15, ({ leaf, twig, R }) => { for (let j = 0; j < 13; j++) { const x = 50 + j * 76 + 30 * R(), l = 300 + 720 * R(), dr = (R() - 0.5) * 40, n = Math.round(l / 9); twig(x, 0, x + dr, l, 5); twig(x + 3, 0, x + dr * 0.6 + 6, l * 0.8, 4); for (let i = 0; i < n; i++) { const u = i / n; if (R() < 0.12) continue; leaf('LeafSet022', (R() * 5) | 0, x + dr * u, u * l, (34 + 24 * R()) * (1 - 0.4 * u), Math.PI + (i & 1 ? 1 : -1) * (0.35 + R() * 1.0), 0.45 + 0.5 * R(), 0.6 + 0.5 * R()); } } }, 140); // rideau de lianes
  layer(16, ({ leaf, twig, R }) => { const S4 = ['LeafSet024', 'LeafSet018', 'LeafSet022', 'LeafSet025']; for (let i = 0; i < 420; i++) { const a = R() * 6.283, d = Math.pow(R(), 0.62) * 480 * (0.68 + 0.32 * Math.sin(a * 3 + 2) * Math.sin(a * 2)), e = 1 - d / 640; if (i % 14 === 0) { const b = R() * 6.283, l = 60 + 150 * R(), x = 512 + Math.cos(a) * d * 0.8, y = 512 + Math.sin(a) * d * 0.8; twig(x, y, x + Math.cos(b) * l, y + Math.sin(b) * l, 3 + 6 * R()); } leaf(S4[(R() * 4) | 0], (R() * 9) | 0, 512 + Math.cos(a) * d, 512 + Math.sin(a) * d, 40 + 55 * R() * e + 10, R() * 6.283, 0.45 + 0.75 * R(), 0.45 + 0.6 * R()); } }, 170, true); // litière
  layer(17, ({ leaf, twig, R }) => { for (let i = 0; i < 120; i++) { const a = R() * 6.283, d = Math.sqrt(R()) * 420 * (0.62 + 0.38 * Math.sin(a * 3 + 1) * Math.sin(a * 2 + 0.5)), x = 512 + Math.cos(a) * d, y = 512 + Math.sin(a) * d, b = a + (R() - 0.5) * 2, l = 70 + 90 * R(), n = 9; twig(x, y, x + Math.sin(b) * l, y - Math.cos(b) * l, 2); for (let j = 0; j <= n; j++) { const u = j / n; leaf(i % 5 ? 'LeafSet018' : 'LeafSet024', (R() * 9) | 0, x + Math.sin(b) * l * u, y - Math.cos(b) * l * u, 24 + 22 * R(), b + (j === n ? 0 : (j & 1 ? 1 : -1) * (0.9 + 0.5 * R())), 0.45 + 0.5 * R() + 0.0016 * i, 0.7 + 0.4 * R()); } } }, 130); // herbes basses à petites feuilles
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
