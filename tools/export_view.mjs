// Exporte une vue (instances, relief, lumière, caméra) pour tools/blender/ref.py : node tools/export_view.mjs <graine> <x,z,cap> <heure> <tangage> <dossier>
import puppeteer from 'puppeteer-core'; import { mkdirSync, writeFileSync } from 'node:fs';
const [, , seed, at, hour, pitch, dir] = process.argv; mkdirSync(dir, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: process.env.PROFILE, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--window-size=2560,1440'], defaultViewport: { width: 2560, height: 1440 } });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message)); await p.goto(`${process.env.URL ?? 'http://localhost:3123/'}?seed=${seed}&cache`); await p.waitForFunction('window.ready||window.failed', { timeout: 60000 });
const o = await p.evaluate(async ({ at, hour, pitch }) => {
  V.auto = false; const [x, z, yaw] = at.split(',').map(Number); V.setHour(+hour); V.player.teleport(x, z, yaw, +pitch); V.settle(20); const E = V.E, F = V.flora, out = { E: [...E], eye: V.player.eye.toArray(), quat: V.player.quat.toArray(), xp: 0 };
  for (let i = 60; i < 66; i++) E.set([0, 0, 0, 1e6], i * 4); (await import('/src/common.js')).eAttr.needsUpdate = true; F.cull(true); // sans élagage : tout le disque
  const ind = new Uint32Array(await V.renderer.getArrayBufferAsync(F.ind)), inst = new Float32Array(await V.renderer.getArrayBufferAsync(F.inst)); out.L = {};
  F.lists.forEach((l, i) => { if (!l.name || l.sh >= 0 || /^(tw|cd)_/.test(l.name)) return; const n = Math.min(ind[i * 5 + 1], l.cap), q = []; for (let k = 0; k < n; k++) q.push(...[...inst.subarray((l.base + k) * 8, (l.base + k) * 8 + 8)].map((v) => +v.toFixed(4))); if (n) out.L[l.name] = { cap: l.cap, n: ind[i * 5 + 1], q }; });
  const { sampler, F: SZ } = await import('/src/gen/world.js'), h = sampler(V.world.H, SZ), g = (s, n) => { const a = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a.push(+h(x + (i - n / 2) * s, z + (j - n / 2) * s).toFixed(3)); return { s, n, x: x - (n / 2) * s, z: z - (n / 2) * s, a }; }; out.near = g(0.4, 300); out.far = g(5, 200); return JSON.stringify(out);
}, { at, hour, pitch }); writeFileSync(`${dir}/vue.json`, o); console.log(o.length); await b.close();
