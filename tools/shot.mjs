// Captures 2560 × 1440 sans fenêtre, GPU réel. node tools/shot.mjs <seed> <dossier> "nom|x,z,yaw,pitch,h|heure" ...
// x,z peut être un nom de biome ; h = hauteur au-dessus du sol (vide : à pied). Une seule génération pour toutes les vues.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const [, , seed, dir, ...views] = process.argv; mkdirSync(dir, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: process.env.PROFILE, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--window-size=2560,1440', '--disable-gpu-vsync', '--disable-frame-rate-limit'], defaultViewport: { width: 2560, height: 1440 } });
const p = await b.newPage(); let n = 0;
p.on('console', (m) => { if (!/^warn/.test(m.type()) && !/is invalid due|Invalid Command/.test(m.text()) && n++ < 8) console.log(m.type(), m.text().slice(0, +(process.env.LOG ?? 1200))); }); p.on('pageerror', (e) => { console.log('pageerror', e.message, e.stack ?? ''); process.exit(1); });
await p.goto(`${process.env.URL ?? 'http://localhost:3123/'}?seed=${seed}${process.env.Q ?? ''}`); const t = Date.now();
await p.waitForFunction('window.ready||window.failed', { timeout: 45000, polling: 200 }); console.log('prêt en', Date.now() - t, 'ms');
if (await p.evaluate('window.failed')) { console.log(await p.evaluate('window.failed')); await b.close(); process.exit(1); }
await p.addStyleTag({ content: '#keys,#load,#hud{display:none!important}' }); await p.evaluate('V.auto=false');
for (const v of views) {
  const [name, at, hour, ...rest] = v.split('|'), js = rest.join('|');
  const info = await p.evaluate(async (at, hour, js) => {
    const a = at.split(','); let x, z, r; if (V.world.pois[a[0]]) { [x, z] = V.world.pois[a[0]]; r = a.slice(1).map(Number); } else { x = +a[0]; z = +a[1]; r = a.slice(2).map(Number); }
    if (hour) V.setHour(+hour); V.player.teleport(x, z, r[0] || 0, r[1] || 0, r[2]); if (js) await eval(js); V.settle(40); await V.renderer.backend.device.queue.onSubmittedWorkDone(); return [x, z, V.player.eye.y.toFixed(1), V.terrain.stats()].join(' ');
  }, at, hour, js ?? '');
  await new Promise((r) => setTimeout(r, 120)); await p.screenshot({ path: `${dir}/${name}.jpg`, type: 'jpeg', quality: 90 }); console.log(name, info);
}
await b.close();
