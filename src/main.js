// Velunor : démarrage, boucle d'image, interface.
import * as THREE from 'three';
import { G, T, wf, rt, fragCoord } from './gpu.js';
import { checkGPU, report, watchDevice, watchLoad } from './diag.js';
import { globals } from './wgsl.js';
import { E, eAttr, I, setE, setM } from './common.js';
import { makeSky } from './sky.js';
import { makeTerrain } from './terrain.js';
import { makePost, makeTargets } from './post.js';
import { makeProbes } from './probes.js';
import { makeWater } from './water.js';
import { makeInteract } from './interact.js';
import { makeFlora } from './flora.js';
import { loadFlore } from './flore.js';
import { makeFauna, loadFaune } from './fauna.js';
import { makePlayer } from './player.js';
import { makeIsles } from './isles.js';
import { initSolid } from './shapes.js';
import { sampler, rocky, depart, F } from './gen/world.js';
import { makeSound } from './sound.js';

const $ = (s) => document.querySelector(s), q = new URLSearchParams(location.search), seed = Number.isFinite(+q.get('seed')) && q.has('seed') ? +q.get('seed') : 7;
const W = 2560, H = 1440, NEAR = 0.12, FOV = 68;

function data(arr, w, h, fmt, type, o = {}) {
  const t = new THREE.DataTexture(arr, w, h, fmt, type); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = o.wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (o.mips) { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = o.aniso ?? 4; } t.needsUpdate = true; return t;
}
function array(arr, s, n, srgb, aniso = 8) {
  const t = new THREE.DataArrayTexture(arr, s, s, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}

// Développement : ?cache garde monde et textures dans IndexedDB entre deux chargements (vider avec ?cache=0).
async function cached(key, make) {
  if (!q.has('cache')) return make();
  const db = await new Promise((ok, ko) => { const r = indexedDB.open('velunor', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  const op = (mode, f) => new Promise((ok, ko) => { const t = db.transaction('s', mode), r = f(t.objectStore('s')); t.oncomplete = () => ok(r.result); t.onerror = () => ko(t.error); });
  const hit = q.get('cache') === '0' ? null : await op('readonly', (s) => s.get(key)); if (hit) return hit;
  const v = await make(); await op('readwrite', (s) => s.put(v, key)); return v;
}

async function boot() {
  await checkGPU();
  const prog = { world: 0, tex: 0, flore: 0, t: 'Préparation' }, show = () => { $('#bar i').style.width = `${(prog.world * 0.70 + prog.tex * 0.15 + prog.flore * 0.12) * 100}%`; $('#msg').textContent = prog.t; };
  const pct = (k) => `${Math.round(k * 100)} %`, loaded = watchLoad(() => (prog.world === 1 && prog.tex === 1 ? prog.t : `île ${pct(prog.world)} (${prog.t}), textures ${pct(prog.tex)}, bibliothèque de plantes ${pct(prog.flore)}`));
  const run = (url, msg, on) => new Promise((ok, ko) => { const w = new Worker(new URL(url, import.meta.url), { type: 'module' }); w.onmessage = ({ data: d }) => { if (d.error) ko(new Error(d.error)); else if (d.p !== undefined) on(d); else { ok(d); w.terminate(); } show(); }; w.onerror = (e) => ko(new Error(e.message)); w.postMessage(msg); });
  const pw = cached('w' + seed, () => run('./gen/worker.js', { seed }, (d) => { prog.world = d.p; prog.t = d.t; })), pt = cached('tex', () => run('./texworker.js', {}, (d) => { prog.tex = d.p; }));
  const canvas = $('#c'), renderer = new THREE.WebGPURenderer({ canvas, antialias: false, reversedDepthBuffer: true, powerPreference: 'high-performance', requiredLimits: { maxStorageBufferBindingSize: 268435456, maxBufferSize: 1073741824 } });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.sortObjects = false;
  await renderer.init(); watchDevice(renderer.backend.device, globals); renderer.setClearColor(0, 0);
  const [{ w: world }, tex, flore, corps] = await Promise.all([pw, pt, loadFlore(renderer, (k) => { prog.flore = k; show(); }), loadFaune()]); prog.t = 'Mise en place de la forêt'; prog.world = 1; prog.tex = 1; show(); await new Promise((r) => setTimeout(r, 30));

  // Cartes du monde
  const R = THREE.RedFormat, RGBA = THREE.RGBAFormat, U8 = THREE.UnsignedByteType, FL = THREE.FloatType;
  T('tH', data(world.H, F, F, R, FL)); T('tW', data(world.W, F, F, R, FL)); T('tNrm', data(world.nrm, F, F, RGBA, U8, { mips: true })); T('tCan', data(world.canopy, 1024, 1024, R, FL)); T('tPied', data(world.pied = new Uint8Array(8192 * 8192), 8192, 8192, R, U8)); // rempli par makeFlora
  T('tBioA', data(world.bioA, 1024, 1024, RGBA, U8)); T('tBioB', data(world.bioB, 1024, 1024, RGBA, U8)); T('tSoil', data(world.soil, 1024, 1024, RGBA, U8)); T('tFlow', data(world.flow, 2048, 2048, RGBA, U8));
  T('tGA', array(tex.g.A, tex.g.S, tex.g.n, true)); T('tGB', array(tex.g.B, tex.g.S, tex.g.n, false)); T('tFA', array(tex.f.A, tex.f.S, tex.f.n, true)); T('tFB', array(tex.f.B, tex.f.S, tex.f.n, false)); T('tWave', data(tex.w.A, tex.w.S, tex.w.S, RGBA, U8, { wrap: true, mips: true, aniso: 8 }));
  const S0 = rt(2048, 2048, U8, R, true, THREE.NearestFilter), S1 = rt(2048, 2048, U8, R, true, THREE.NearestFilter); for (const [k, s] of [['tS0', S0], ['tS1', S1]]) { const d = s.depthTexture; d.minFilter = d.magFilter = THREE.LinearFilter; d.compareFunction = THREE.GreaterEqualCompare; T(k, d); }
  const SV = rt(512, 512, U8, R, true, THREE.NearestFilter), SA = rt(2048, 1536, FL, R, false, THREE.NearestFilter); T('tSV', SV.depthTexture); T('tSky', SA.texture);
  G.vp = wf(`fn vpf(p: vec3<f32>, e: ptr<storage, array<vec4<f32>>, read>) -> vec4<f32> { return eM(e, 0u) * vec4f(p, 1.0); }`);

  initSolid();
  const hAt = sampler(world.H, F), wAt = sampler(world.W, F), cam = new THREE.PerspectiveCamera(FOV, W / H, NEAR, 1e4), dummy = new THREE.PerspectiveCamera();
  const targets = makeTargets(W, H), sky = makeSky(renderer, seed), inter = makeInteract(renderer), terrain = makeTerrain(world, hAt), isles = makeIsles(world);
  const flora = makeFlora(renderer, world, isles, hAt, wAt, flore), water = makeWater(renderer, terrain, world), probes = makeProbes(renderer), player = makePlayer(world, isles, rocky(hAt), wAt, inter, canvas, flora.solid, corps.main), fauna = makeFauna(renderer, world, hAt, wAt, corps), post = makePost(renderer, targets);
  const scene = new THREE.Scene(); scene.add(...flora.first, ...player.meshes, ...fauna.meshes, ...isles.meshes, ...flora.meshes, terrain.mesh);
  const scW = new THREE.Scene(); scW.add(water.mesh, water.mist, ...inter.meshes, ...fauna.glows);
  const sh0 = new THREE.Scene(), sh1 = new THREE.Scene(); sh0.add(...flora.shadow[0], ...isles.shadow[0], ...fauna.shadow, ...player.shadow); sh1.add(...flora.shadow[1], ...isles.shadow[1]);

  // Visibilité du ciel : profondeur vue depuis 12 directions, une carte refaite toutes les quatre images, 200 m de large
  const sh2 = new THREE.Scene(); sh2.add(...flora.shadow[2], ...isles.shadow[2]); let skyK = -1, skyLeft = 12, skyN = 0; const SD = new THREE.Vector3();
  const skyQ = (() => { const m = new THREE.NodeMaterial(); m.fragmentNode = wf(`fn svFS(fc: vec4<f32>, tSV: texture_depth_2d) -> vec4<f32> { return vec4f(textureLoad(tSV, vec2i(fc.xy) % 512, 0), 0.0, 0.0, 1.0); }`)({ fc: fragCoord }); m.depthTest = m.depthWrite = false; return new THREE.QuadMesh(m); })();
  const skyMap = () => { if (skyK < 0) return; renderer.setRenderTarget(SV); renderer.render(sh2, dummy); const x = (skyK % 4) * 512, y = ((skyK / 4) | 0) * 512; SA.viewport.set(x, y, 512, 512); SA.scissor.set(x, y, 512, 512); SA.scissorTest = true; renderer.autoClear = false; renderer.setRenderTarget(SA); skyQ.render(renderer); renderer.autoClear = true; };

  // --- constantes par image
  const P = new THREE.Matrix4(), V = new THREE.Matrix4(), VP = new THREE.Matrix4(), UVP = new THREE.Matrix4(), PVP = new THREE.Matrix4(), M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), ty = Math.tan((FOV * Math.PI) / 360), tx = (ty * W) / H;
  let frame = 0, time = 0, first = true; const ext = [30, 165], hal = (i, b) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = (i / b) | 0; } return r; };
  const shadowM = (idx, r, res, L = sky.key) => {
    X.set(L.z, 0, -L.x).normalize(); if (X.lengthSq() < 0.5) X.set(1, 0, 0); Y.crossVectors(L, X); const f = player.eye, tl = (2 * r) / res; let a = f.dot(X), b = f.dot(Y); const c = f.dot(L); a = Math.round(a / tl) * tl; b = Math.round(b / tl) * tl; const d = 260;
    M.set(X.x / r, X.y / r, X.z / r, -a / r, Y.x / r, Y.y / r, Y.z / r, -b / r, L.x / (2 * d), L.y / (2 * d), L.z / (2 * d), 0.5 - c / (2 * d), 0, 0, 0, 1); setM(idx, M);
  };
  const near0 = () => frame % 2 === 0 || jump, far1 = () => frame % 4 === 1 || jump; let jump = true; // ombres étalées : cascade proche une image sur deux, grande cascade et carte du ciel en alternance entre les deux
  function constants(dt) {
    const c = player.eye; cam.position.copy(c); cam.quaternion.copy(player.quat); cam.updateMatrixWorld(); V.copy(cam.matrixWorld).invert();
    const jx = hal((frame % 16) + 1, 2) - 0.5, jy = hal((frame % 16) + 1, 3) - 0.5;
    P.set(1 / tx, 0, 0, 0, 0, 1 / ty, 0, 0, 0, 0, 0, NEAR, 0, 0, -1, 0); UVP.multiplyMatrices(P, V); P.elements[8] = (-2 * jx) / W; P.elements[9] = (2 * jy) / H; VP.multiplyMatrices(P, V);
    if (first) { PVP.copy(UVP); first = false; }
    setM(I.VP, VP); setM(I.UVP, UVP); setM(I.PVP, PVP); PVP.copy(UVP); setM(I.IVP, M.copy(VP).invert()); if (near0()) shadowM(I.SM0, ext[0], 2048); if (far1()) shadowM(I.SM1, ext[1], 2048); if (jump) skyLeft = 12;
    skyK = -1; if (skyLeft > 0 || frame % 4 === 3) { skyK = (skyN++ % 12); skyLeft--; const y = 0.10 + (0.9 * (skyK + 0.5)) / 12, a = skyK * 2.39996, h = Math.sqrt(1 - y * y); shadowM(I.SKC, 100, 512, SD.set(h * Math.cos(a), y, h * Math.sin(a))); E.copyWithin((I.SKM + skyK * 4) * 4, I.SKC * 4, I.SKC * 4 + 16); }
    const e = UVP.elements, pl = (k, s, o) => { const a = e[3] * o + s * e[k], b = e[7] * o + s * e[k + 4], cc = e[11] * o + s * e[k + 8], d = e[15] * o + s * e[k + 12], l = Math.hypot(a, b, cc) || 1; return [a / l, b / l, cc / l, d / l]; };
    [pl(0, 1, 1), pl(0, -1, 1), pl(1, 1, 1), pl(1, -1, 1), pl(3, 0, 1), pl(3, 0, 1)].forEach((p, i) => setE(I.PLANES + i, ...p));
    setE(I.CAM, c.x, c.y, c.z, time); setE(I.PLAYER, player.pos.x, player.pos.y, player.pos.z, Math.hypot(player.vel.x, player.vel.z)); setE(I.RES, W, H, 1 / W, 1 / H); 
    setE(I.JIT, jx, jy, frame, sky.exposure); setE(I.SHP, ext[0], ext[1], 0, 0);
    const gust = 0.6 + 0.4 * Math.sin(time * 0.13); setE(I.WIND, 0.83, 0.56, gust, 0); setE(I.PCAM, Math.max(0, c.y - Math.max(hAt(c.x, c.z), wAt(c.x, c.z))), dt, 0, 0);
    const dawn = Math.exp(-Math.pow((sky.hour - 6.6) / 1.6, 2)); setE(I.FOG, 0.00026, 0.0008 + 0.0106 * dawn + 0.0012 * sky.night, 0.0012 + 0.004 * dawn, 0); setE(I.CLOUD, 0.53 + 0.06 * Math.sin(time * 0.004 + seed), sky.vo ?? 0, 0, 0);
    const wl = wAt(c.x, c.z), wet = wl > hAt(c.x, c.z); setE(I.WATER, wet && c.y < wl - 0.02 ? 1 : 0, wl, wl < 0.02 ? 0.75 : 1.5, 0);
    eAttr.needsUpdate = true;
  }

  // Une image = un seul encodeur et un seul envoi. three.js en crée un par passe (35 par image) ; leur nettoyage figeait
  // l'image 50 ms toutes les 13 s. Les écritures de tampons passent donc toutes avant l'image : une valeur par image.
  const dev = renderer.backend.device, newEnc = dev.createCommandEncoder.bind(dev), submit = dev.queue.submit.bind(dev.queue), DONE = {}; let enc = null, open = false;
  const pass = (k) => (d) => { const p = enc[k](d), end = p.end.bind(p); open = true; p.end = () => { open = false; end(); }; return p; };
  const shared = { finish: () => DONE, beginRenderPass: pass('beginRenderPass'), beginComputePass: pass('beginComputePass') }; for (const k of ['copyTextureToTexture', 'copyBufferToBuffer', 'copyBufferToTexture', 'copyTextureToBuffer', 'clearBuffer', 'resolveQuerySet']) shared[k] = (...a) => enc[k](...a);
  dev.createCommandEncoder = (d) => (enc && !open ? shared : newEnc(d)); // passe ouverte : mipmaps d'une texture qui arrive, envoyés à part
  dev.queue.submit = (l) => { const r = l.filter((x) => x !== DONE); if (r.length) submit(r); };
  function draw(dt) { enc = newEnc(); try { frameOf(dt); } finally { const e = enc; enc = null; submit([e.finish()]); } }

  function frameOf(dt) {
    time += dt; sky.update(dt, time); player.update(dt, time); constants(dt); inter.update(dt, time, player);
    terrain.update(renderer, player.eye); flora.cull(far1() || skyK >= 0); flora.touch(player, time, inter); fauna.update(dt, time, player);
    if (near0()) { renderer.setRenderTarget(S0); renderer.render(sh0, dummy); } if (far1()) { renderer.setRenderTarget(S1); renderer.render(sh1, dummy); } if (jump) probes.jump(); jump = false; skyMap(); probes.update(player.eye);
    renderer.setRenderTarget(post.R0); renderer.render(scene, dummy);
    post.ao(); post.base(); renderer.autoClear = false; renderer.setRenderTarget(post.R1); renderer.clearDepth(); renderer.render(scW, dummy); renderer.autoClear = true;
    post.fog(); post.comp(); post.resolve(); post.final(); renderer.setRenderTarget(null); frame++;
  }

  const passes = { sondes: () => probes.update(player.eye), calcul: () => { terrain.update(renderer, player.eye); flora.cull(true); }, ombre0: () => { renderer.setRenderTarget(S0); renderer.render(sh0, dummy); }, ciel12: () => { skyK = 0; skyMap(); }, ombre1: () => { renderer.setRenderTarget(S1); renderer.render(sh1, dummy); }, opaque: () => { renderer.setRenderTarget(post.R0); renderer.render(scene, dummy); }, ao: () => post.ao(), base: () => post.base(), eau: () => { renderer.autoClear = false; renderer.setRenderTarget(post.R1); renderer.clearDepth(); renderer.render(scW, dummy); renderer.autoClear = true; }, brume: () => post.fog(), comp: () => post.comp(), taa_bloom: () => post.resolve(), final: () => { post.final(); renderer.setRenderTarget(null); } };
  const setHour = (h) => { sky.hour = ((h % 24) + 24) % 24; };
  const spawn = q.has('at') ? q.get('at').split(',').map(Number) : depart(world.pois.ripisylve, flora.stat.array, hAt, wAt); player.teleport(spawn[0], spawn[1], spawn[2] ?? 0.6); if (q.has('hour')) setHour(+q.get('hour'));
  sky.settle(0); constants(0); terrain.settle(renderer);

  // Interface de mesure et de capture (tools/shot.mjs)
  window.V = { targets, post, world, player, sky, renderer, terrain, flora, fauna, inter, G, E, W, H, draw, passes, scene, isles, auto: true, setHour,
    settle(n = 40, dt = 1 / 60) { G.uReset.value = 1; const h = sky.speed; sky.speed = 0; sky.settle(time); jump = true; constants(0); terrain.settle(renderer); for (let i = 0; i < n; i++) draw(dt); sky.speed = h; },
    async gpu(fns) { const t = new THREE.GPUTimer(renderer); const out = {}; for (const [k, f] of Object.entries(fns)) { t.begin(); f(); const r = await t.end(); out[k] = r?.delta; } return out; } };
  for (let i = 0; i < 3; i++) draw(1 / 60);

  const sound = window.V.sound = makeSound({ world, player, sky, hAt, wAt }); for (const k of ['pointerdown', 'keydown']) addEventListener(k, (ev) => { if (ev.code !== 'KeyM') sound.wake(); });
  let last = performance.now(), acc = 0, n = 0; const hud = $('#hud'), aim = { v: null };
  addEventListener('keydown', (ev) => {
    if (ev.repeat && ev.code !== 'KeyT') return;
    if (ev.code === 'KeyT') aim.v = (aim.v ?? sky.hour) + (ev.shiftKey ? -1 : 1);
    if (ev.code === 'KeyH') $('#keys').classList.toggle('off'); if (ev.code === 'KeyF') hud.hidden = !hud.hidden; if (ev.code === 'KeyM') sound.toggle();
  });
  const loop = (now) => {
    requestAnimationFrame(loop); if (!window.V.auto) return;
    // l'horodatage de la première image peut précéder « last » : un pas négatif fait diverger l'exposition
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; acc += dt; n++;
    if (aim.v !== null) { const d = aim.v - sky.hour; if (Math.abs(d) < 0.02) aim.v = null; else { const s = Math.sign(d) * Math.min(Math.abs(d), dt * (0.6 + Math.abs(d) * 2)); if (sky.hour + s >= 24) aim.v -= 24; if (sky.hour + s < 0) aim.v += 24; setHour(sky.hour + s); } }
    draw(dt); sound.update(dt, fauna.herds); if (acc > 0.5) { if (!hud.hidden) hud.textContent = `${(n / acc).toFixed(0)} i/s\n${String(sky.hour | 0).padStart(2, '0')} h ${String(((sky.hour % 1) * 60) | 0).padStart(2, '0')}\ngraine ${seed}`; acc = n = 0; }
  };
  requestAnimationFrame(loop); window.ready = true; loaded();
  $('#load').classList.add('off'); $('#keys').classList.remove('off'); canvas.addEventListener('click', () => { canvas.requestPointerLock?.(); $('#keys').classList.add('off'); });
}
boot().catch((e) => { console.error(e.stack || e); $('#msg').textContent = e.message; report('Velunor ne peut pas démarrer', e.message); window.failed = String(e.stack || e); });
