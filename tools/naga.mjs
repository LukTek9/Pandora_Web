// Contrôle Firefox : relève dans Chrome tous les nuanceurs du jeu, puis les valide avec naga (tools/naga.py).
// node tools/naga.mjs [dossier de relevé]   (serveur sur 3123 ; paquet Python wgpu dans scratch/venv)
import puppeteer from 'puppeteer-core';
import { rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const dir = process.argv[2] ?? 'scratch/wgsl'; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage(); let errors = 0;
p.on('console', (m) => { if (m.type() === 'error' && errors++ < 8) console.log('console', m.text().slice(0, 500)); }); p.on('pageerror', (e) => { errors++; console.log('pageerror', e.message); });
await p.evaluateOnNewDocument(() => {
  window.codes = []; const f = GPUDevice.prototype.createShaderModule, r = GPUAdapter.prototype.requestDevice;
  GPUDevice.prototype.createShaderModule = function (d) { codes.push(d.code); return f.call(this, d); };
  GPUAdapter.prototype.requestDevice = function (d) { return r.call(this, { ...d, requiredFeatures: [...(d?.requiredFeatures ?? [])].filter((x) => x !== 'subgroups') }); }; // absent de Firefox
});
await p.goto(`${process.env.URL ?? 'http://localhost:3123/'}?seed=55`); await p.waitForFunction('window.ready||window.failed', { timeout: 200000 }); await new Promise((r) => setTimeout(r, 4000));
const codes = await p.evaluate('codes'), failed = await p.evaluate('window.failed'); await b.close();
codes.forEach((s, i) => writeFileSync(`${dir}/${String(i).padStart(3, '0')}.wgsl`, s)); console.log('Chrome :', codes.length, 'modules,', errors, 'erreurs', failed ?? '');
const r = spawnSync(process.env.PYTHON ?? 'scratch/venv/Scripts/python', ['tools/naga.py', dir], { stdio: 'inherit' }); process.exit(r.status || errors || failed ? 1 : 0);
