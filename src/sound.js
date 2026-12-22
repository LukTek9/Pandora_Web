// Ambiance synthétisée (Web Audio, aucun fichier son) : vent, feuillage, eau selon la distance, faune, pas selon le sol, plongée.
// Démarre au premier geste, comme l'exigent les navigateurs. M : couper ou remettre.
const N = 1024, M = 2048, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2;

export function makeSound({ world, player, sky, hAt, wAt, rand = Math.random }) {
  let ctx = null, on = true, t = 0, scan = 0, next = 2, prev = 3, air = false, g = null, wasIn = 0; const m = {};
  const bio = (x, z) => { const i = (clamp(((z + 2048) / 4) | 0, 0, N - 1) * N + clamp(((x + 2048) / 4) | 0, 0, N - 1)) * 4, A = world.bioA, B = world.bioB; return { forest: A[i] / 255, wet: A[i + 1] / 255, rip: A[i + 2] / 255, meadow: A[i + 3] / 255, high: B[i] / 255, coast: B[i + 1] / 255 }; };

  // Ce que l'on entend de l'eau : 24 directions, distances croissantes. Courant vif = torrent, niveau de la mer = houle.
  function water(P, yaw) {
    const o = { river: 0, rl: 0, sea: 0, sl: 0 };
    for (let a = 0; a < 24; a++) for (const d of [2, 5, 10, 18, 30, 48, 75, 115]) {
      const an = (a / 24) * TAU, x = P.x + Math.sin(an) * d, z = P.z + Math.cos(an) * d; if (Math.abs(x) > 2040 || Math.abs(z) > 2040) continue;
      const w = wAt(x, z); if (w - hAt(x, z) < 0.03) continue;
      const dy = w - P.y, k = 1 / (24 * (1 + (d * d + dy * dy) / 90)), pan = Math.sin(an) * Math.cos(yaw) - Math.cos(an) * Math.sin(yaw); // composante vers la droite du regard
      if (w > 0.3) { const q = (clamp(((z + 2048) / 2) | 0, 0, M - 1) * M + clamp(((x + 2048) / 2) | 0, 0, M - 1)) * 4, v = Math.hypot(world.flow[q] - 128, world.flow[q + 1] - 128) / 127, e = k * (0.08 + 2.2 * v); o.river += e; o.rl += e * pan; } else { o.sea += k; o.sl += k * pan; }
    }
    return { river: clamp(Math.sqrt(o.river) * 0.9), rp: o.river ? clamp(o.rl / o.river, -0.9, 0.9) : 0, sea: clamp(Math.sqrt(o.sea) * 0.8), sp: o.sea ? clamp(o.sl / o.sea, -0.9, 0.9) : 0 };
  }

  const noise = (len, brown) => { const b = ctx.createBuffer(2, len * ctx.sampleRate, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let y = 0; for (let i = 0; i < d.length; i++) { const w = rand() * 2 - 1; d[i] = brown ? (y = (y + 0.02 * w) / 1.02) * 3.5 : w; } const f = 2048; for (let i = 0; i < f; i++) d[i] = lerp(d[d.length - f + i], d[i], i / f); } return b; };
  const loop = (buf, off = 0, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, off); return s; };
  const filt = (type, f, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const gain = (v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const chain = (...n) => { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n[n.length - 1]; };
  const to = (p, v, tc = 0.4) => p.setTargetAtTime(v, ctx.currentTime, tc);

  function start(c) {
    ctx = c; g = {}; const white = (g.white = noise(5)), brown = noise(7, true);
    g.under = filt('lowpass', 20000); g.vol = gain(on ? 0.9 : 0); const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 4; chain(g.under, lim, g.vol, ctx.destination);
    // écho du lieu : réponse impulsionnelle diffuse, plus sourde vers la fin
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.8, ctx.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let y = 0; for (let i = 0; i < d.length; i++) { const u = i / d.length, a = lerp(0.7, 0.06, u); y += a * (rand() * 2 - 1 - y); d[i] = y * Math.pow(1 - u, 3.2); } }
    g.rev = ctx.createConvolver(); g.rev.buffer = ir; g.wet = gain(0.5); chain(g.rev, g.wet, g.under);
    // vent : grondement, souffle à l'oreille, feuillage
    g.wf = filt('lowpass', 420); g.wg = gain(); chain(loop(brown), g.wf, g.wg, g.under);
    g.hf = filt('bandpass', 620, 1.1); g.hg = gain(); chain(loop(white, 1.3, 0.8), g.hf, g.hg, g.under);
    g.lf = filt('bandpass', 3400, 0.5); g.lg = gain(); chain(loop(white, 2.1), g.lf, filt('highpass', 1400), g.lg, g.under);
    // torrent : fond large et trois résonances qui glougloutent
    g.rg = gain(); g.rp = ctx.createStereoPanner(); chain(g.rg, g.rp, g.under); chain(loop(brown, 3), filt('bandpass', 480, 0.4), gain(0.9), g.rg); chain(loop(white, 0.7), filt('bandpass', 1500, 0.5), gain(0.12), g.rg);
    g.bub = [410, 760, 1250].map((f, i) => { const b = filt('bandpass', f, 7), a = gain(0.4); chain(loop(white, i * 1.1), b, a, g.rg); return { f, b, a }; });
    // houle : deux vagues déphasées
    g.sg = gain(); g.sp = ctx.createStereoPanner(); chain(g.sg, g.sp, g.under); g.sw = [0, 1].map((i) => { const f = filt('lowpass', 500), a = gain(0.2); chain(loop(i ? white : brown, i * 2, 0.9), f, a, g.sg); return { f, a }; });
    // insectes : porteuse aiguë hachée
    g.ig = gain(); g.ig.connect(g.under); g.ins = [[4150, 17, -0.6], [4620, 23, 0.5], [5300, 11, 0.1]].map(([f, r, p]) => { const o = ctx.createOscillator(), a = gain(0), l = ctx.createOscillator(), d = gain(0.02), s = ctx.createStereoPanner(); o.frequency.value = f; l.type = 'square'; l.frequency.value = r; s.pan.value = p; l.connect(d); d.connect(a.gain); chain(o, a, s, g.ig); o.start(); l.start(); return a; });
  }

  const env = (p, at, a, d, v) => { p.setValueAtTime(0.0001, at); p.exponentialRampToValueAtTime(v, at + a); p.exponentialRampToValueAtTime(0.0001, at + a + d); };
  // Une voix animale : suite de notes glissées, modulées en fréquence, plus sourdes et plus réverbérées avec la distance.
  function voice({ f, notes, len, gap, slide, mod, depth, vol }, far, pan) {
    const out = filt('lowpass', lerp(9000, 1400, far)), a = gain(1 - far * 0.75), w = gain(0.25 + far * 0.5), s = ctx.createStereoPanner(); s.pan.value = pan; chain(out, s); s.connect(a); s.connect(w); a.connect(g.under); w.connect(g.rev); let at = ctx.currentTime + 0.05;
    for (let i = 0; i < notes; i++) {
      const o = ctx.createOscillator(), e = gain(0), l = ctx.createOscillator(), d = gain(f * depth), b = f * (1 + (rand() - 0.5) * 0.12), L = len * (0.8 + rand() * 0.4);
      o.frequency.setValueAtTime(b, at); o.frequency.exponentialRampToValueAtTime(b * slide, at + L); l.frequency.value = mod; l.connect(d); d.connect(o.frequency); env(e.gain, at, L * 0.25, L * 0.75, vol); chain(o, e, out); o.start(at); l.start(at); o.stop(at + L + 0.05); l.stop(at + L + 0.05); at += L + gap * (0.7 + rand() * 0.6);
    }
  }
  const DAY = [{ f: 2300, notes: 5, len: 0.09, gap: 0.05, slide: 1.35, mod: 34, depth: 0.03, vol: 0.05 }, { f: 1500, notes: 3, len: 0.26, gap: 0.12, slide: 0.72, mod: 9, depth: 0.02, vol: 0.05 }, { f: 3400, notes: 9, len: 0.045, gap: 0.035, slide: 0.8, mod: 60, depth: 0.05, vol: 0.03 }, { f: 880, notes: 2, len: 0.5, gap: 0.3, slide: 1.18, mod: 6, depth: 0.012, vol: 0.05 }];
  const NIGHT = [{ f: 420, notes: 2, len: 0.55, gap: 0.35, slide: 0.86, mod: 5, depth: 0.015, vol: 0.07 }, { f: 1180, notes: 7, len: 0.07, gap: 0.09, slide: 1.1, mod: 48, depth: 0.12, vol: 0.035 }], SEA = { f: 1250, notes: 3, len: 0.34, gap: 0.16, slide: 0.66, mod: 27, depth: 0.05, vol: 0.05 }, HERD = { f: 118, notes: 1, len: 1.1, gap: 0, slide: 0.74, mod: 21, depth: 0.09, vol: 0.16 };

  const burst = (type, f, q, a, d, v, rate = 1) => { const s = ctx.createBufferSource(), b = filt(type, f, q), e = gain(0), at = ctx.currentTime; s.buffer = g.white; s.playbackRate.value = rate; env(e.gain, at, a, d, v); chain(s, b, e, g.under); s.start(at, rand() * 4); s.stop(at + a + d + 0.05); };
  function step(k, P, b) { // pas : choc sourd du talon, puis matière du sol
    const wd = wAt(P.x, P.z) - hAt(P.x, P.z), slope = Math.hypot(hAt(P.x + 1, P.z) - hAt(P.x - 1, P.z), hAt(P.x, P.z + 1) - hAt(P.x, P.z - 1)) / 2, v = 7 * k * (0.85 + rand() * 0.3); // le bruit filtré perd l'essentiel de son énergie
    if (wd > 0.04) { burst('bandpass', 900 + rand() * 500, 0.7, 0.012, 0.22, 0.2 * v); burst('bandpass', 2600, 1, 0.03, 0.16, 0.06 * v); return 'eau'; }
    burst('lowpass', 130, 0.8, 0.006, 0.09, 0.5 * v);
    if (slope > 0.75 || b.high > 0.6) { burst('bandpass', 2100 + rand() * 900, 1.4, 0.002, 0.045, 0.16 * v); return 'roche'; }
    if (b.coast > 0.5) { burst('bandpass', 1500, 0.5, 0.025, 0.13, 0.09 * v); return 'sable'; }
    if (b.wet > 0.4) { burst('bandpass', 420, 1.2, 0.02, 0.16, 0.24 * v, 0.7); return 'vase'; }
    if (b.meadow > 0.5) { burst('highpass', 2600, 0.5, 0.03, 0.12, 0.05 * v); return 'herbe'; }
    burst('bandpass', 3000, 0.6, 0.012, 0.09, 0.09 * v); for (let i = 0; i < 3; i++) burst('bandpass', 2500 + rand() * 3500, 3, 0.002 + rand() * 0.04, 0.02, 0.1 * v * rand()); return 'litière'; // feuilles sèches : craquements épars
  }

  function update(dt, herds = []) {
    if (!ctx || ctx.state === 'closed') return; const P = player.pos, b = bio(P.x, P.z); t += dt; scan -= dt;
    if (scan < 0) {
      scan = 0.2; const w = water(P, player.yaw), gust = clamp(0.45 + 0.3 * Math.sin(t * 0.31) + 0.2 * Math.sin(t * 0.83 + 1.7) + 0.12 * Math.sin(t * 1.9)), open = clamp(b.high + b.coast + b.meadow * 0.6 + P.y / 500), dive = player.eye.y < wAt(P.x, P.z) - 0.05, wood = clamp(b.forest + b.rip + b.wet * 0.7), nt = sky.night;
      to(g.wg.gain, (0.10 + 0.32 * open) * (0.4 + gust)); to(g.wf.frequency, 240 + 420 * gust * (0.5 + open)); to(g.hg.gain, 0.035 * open * gust * gust); to(g.hf.frequency, 480 + 420 * gust); to(g.lg.gain, (0.012 + 0.05 * wood) * gust * gust + 0.006 * b.meadow * gust);
      to(g.rg.gain, w.river * 0.85); to(g.rp.pan, w.rp); for (const q of g.bub) { to(q.b.frequency, q.f * (0.75 + rand() * 0.6), 0.08); to(q.a.gain, 0.15 + rand() * 0.6, 0.06); }
      to(g.sg.gain, w.sea * 0.8); to(g.sp.pan, w.sp); g.sw.forEach((s, i) => { const v = Math.pow(0.5 + 0.5 * Math.sin(t * (i ? 0.62 : 0.47) + i * 2.4), 2); to(s.a.gain, (i ? 0.16 : 0.9) * (0.15 + v), 0.3); to(s.f.frequency, 260 + 1500 * v, 0.3); });
      to(g.ig.gain, clamp(b.meadow + wood) * (0.12 + 0.88 * nt) * (P.y < 260 ? 1 : 0.2)); g.ins.forEach((a, i) => to(a.gain, 0.02 * clamp(Math.sin(t * (0.21 + 0.07 * i) + i * 2) * 2), 0.5));
      to(g.under.frequency, dive ? 380 : 20000, 0.08); Object.assign(m, w, { gust, dive, night: nt });
    }
    if ((next -= dt) < 0) { const nt = sky.night > 0.5, wood = clamp(b.forest + b.rip + b.wet + b.meadow * 0.5), far = rand(), pan = rand() * 1.8 - 0.9; next = (nt ? 5 : 2) + rand() * 7;
      const h = herds.find((q) => Math.hypot(q.x - P.x, q.z - P.z) < 120); if (h && rand() < 0.3) voice(HERD, clamp(Math.hypot(h.x - P.x, h.z - P.z) / 120), clamp(((h.x - P.x) * Math.cos(player.yaw) - (h.z - P.z) * Math.sin(player.yaw)) / 60, -0.9, 0.9)); else if (b.coast > 0.5 && !nt) voice(SEA, far, pan); else if (rand() < wood + 0.1) { const L = nt ? NIGHT : DAY; voice(L[(rand() * L.length) | 0], far, pan); } }
    // pas : front montant de l'appui de chaque pied ; réception de saut ; entrée dans l'eau
    const sp = Math.hypot(player.vel.x, player.vel.z); if (player.grounded && player.swim < 0.4) { if (air) step(1.5, P, b); else if (sp > 0.5 && (player.contact & ~prev)) m.sol = step(clamp(0.45 + sp * 0.07, 0, 1.1), P, b); }
    const inn = player.swim > 0.4 ? 1 : 0; if (inn && !wasIn) { burst('bandpass', 700, 0.5, 0.02, 0.6, 0.4); burst('highpass', 2200, 0.5, 0.05, 0.5, 0.1); } wasIn = inn; prev = player.contact; air = !player.grounded && player.air > 0.25;
  }
  const wake = () => { if (!ctx) { const C = window.AudioContext; if (!C) return; try { start(new C()); } catch { return; } } if (ctx.state === 'suspended') ctx.resume(); };
  return { start, update, wake, state: m, water, toggle() { on = !on; wake(); if (g) to(g.vol.gain, on ? 0.9 : 0, 0.05); return on; }, get on() { return on; }, get ctx() { return ctx; } };
}
