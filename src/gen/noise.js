// Bruit de gradient 2D à graine, et hachages déterministes.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

export function makeNoise(seed) {
  const r = rng(seed), P = new Uint8Array(512), GX = new Float32Array(256), GY = new Float32Array(256);
  for (let i = 0; i < 256; i++) { P[i] = i; const a = r() * Math.PI * 2; GX[i] = Math.cos(a); GY[i] = Math.sin(a); }
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0, t = P[i]; P[i] = P[j]; P[j] = t; }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  // Résultat dans [-1, 1] environ.
  const noise = (x, y) => {
    const xf = Math.floor(x), yf = Math.floor(y), X = xf & 255, Y = yf & 255, u = x - xf, v = y - yf;
    const a = P[P[X] + Y], b = P[P[X + 1] + Y], c = P[P[X] + ((Y + 1) & 255)], d = P[P[X + 1] + ((Y + 1) & 255)];
    const n00 = GX[a] * u + GY[a] * v, n10 = GX[b] * (u - 1) + GY[b] * v;
    const n01 = GX[c] * u + GY[c] * (v - 1), n11 = GX[d] * (u - 1) + GY[d] * (v - 1);
    const s = u * u * u * (u * (u * 6 - 15) + 10), t = v * v * v * (v * (v * 6 - 15) + 10);
    const p = n00 + (n10 - n00) * s, q = n01 + (n11 - n01) * s;
    return (p + (q - p) * t) * 1.5;
  };
  const fbm = (x, y, oct = 5, gain = 0.5, lac = 2.03) => {
    let a = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) {
      s += a * noise(x, y); n += a; a *= gain;
      const nx = x * lac * 0.8 - y * lac * 0.6 + 17.3; y = x * lac * 0.6 + y * lac * 0.8 - 9.1; x = nx;
    }
    return s / n;
  };
  const ridged = (x, y, oct = 5) => {
    let a = 1, s = 0, n = 0, w = 1;
    for (let i = 0; i < oct; i++) {
      let v = 1 - Math.abs(noise(x, y)); v *= v * w; w = Math.min(1, Math.max(0, v * 1.8));
      s += v * a; n += a; a *= 0.5;
      const nx = x * 1.64 - y * 1.23 + 5.2; y = x * 1.23 + y * 1.64 + 1.3; x = nx;
    }
    return s / n;
  };
  return { noise, fbm, ridged };
}

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
