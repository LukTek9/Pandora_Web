// Mesure des images par seconde en 2560 × 1440, sans synchronisation verticale ni fenêtre.
// node tools/bench.mjs [graine] [secondes par vue] : marche en cercle dans chaque biome, à 10 h.
import puppeteer from 'puppeteer-core';
const [, , seed = '7', sec = '6', only] = process.argv;
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: process.env.PROFILE, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--window-size=2560,1440', '--disable-gpu-vsync', '--disable-frame-rate-limit'], defaultViewport: { width: 2560, height: 1440 } });
const p = await b.newPage(); p.on('pageerror', (e) => { console.log('pageerror', e.message); process.exit(1); });
await p.goto(`${process.env.URL ?? 'http://localhost:3123/'}?seed=${seed}${process.env.Q ?? ''}`); await p.waitForFunction('window.ready||window.failed', { timeout: 200000, polling: 200 });
const names = only ? only.split(',') : ['foret', 'mangrove', 'ripisylve', 'prairie', 'hautes-terres', 'cote', 'iles', 'aerien'], all = [];
for (const n of names) {
  const r = await p.evaluate(async (n, sec) => {
    V.auto = false; V.setHour(10); const P = V.world.pois[n]; if (P) V.player.teleport(P[0], P[1], 0.6, 0); else V.player.teleport(0, 1700, 0, -0.35, 420); V.settle(30); const q = V.renderer.backend.device.queue; await q.onSubmittedWorkDone();
    // cadence réelle : deux images en vol au plus, chaque fin d'image est datée
    const t = [], fl = []; let last = performance.now(), yaw = 0.6, cpu = 0; if (P) { V.player.keys.f = true; } const end = last + sec * 1000;
    while (performance.now() < end) { const dt = Math.min(0.05, (t.at(-1) ?? 8) / 1000); yaw += dt * 0.35; V.player.yaw = yaw; const c0 = performance.now(); V.draw(dt); cpu += performance.now() - c0; fl.push(q.onSubmittedWorkDone()); if (fl.length > 1) await fl.shift(); const now = performance.now(); t.push(now - last); last = now; }
    V.player.keys.f = false; await Promise.all(fl); return { t: t.slice(8), cpu: cpu / t.length };
  }, n, +sec);
  const s = r.t.slice().sort((a, c) => c - a), m = r.t.reduce((a, c) => a + c, 0) / r.t.length, k = Math.max(1, Math.round(s.length * 0.01)), w = s.slice(0, k).reduce((a, c) => a + c, 0) / k; all.push(...r.t);
  console.log(n.padEnd(14), 'moyenne', (1000 / m).toFixed(0).padStart(4), 'i/s   1 % bas', (1000 / w).toFixed(0).padStart(4), 'i/s   CPU', r.cpu.toFixed(2), 'ms   images', r.t.length, '  pires', s.slice(0, 5).map((x) => x.toFixed(0)).join('/'), 'ms');
}
if (process.env.GPU) { // coût GPU par passe, forêt
  console.log(await p.evaluate(async () => { const P = V.world.pois.foret; V.player.teleport(P[0], P[1], 0.6, 0); V.settle(20); const o = {}; for (let i = 0; i < 12; i++) { const r = await V.gpu(V.passes); for (const k in r) o[k] = (o[k] ?? 0) + r[k] / 12; } for (const k in o) o[k] = +o[k].toFixed(3); return JSON.stringify(o); }));
}
await b.close();
