// Bibliothèque de flore (assets/flore, fabriquée par tools/blender) : textures, maillages quantifiés, tables de rameaux.
import * as THREE from 'three';
import { T } from './gpu.js';

const DIR = new URL('../assets/flore/', import.meta.url), ok = async (u) => { const r = await fetch(new URL(u, DIR)); if (!r.ok) throw new Error(`Flore : ${u} (${r.status})`); return r; };

// Planches envoyées couche par couche à la carte graphique, sans passer par un canevas (qui perdrait la couleur sous l'alpha nul)
async function layers(renderer, p, n, srgb, on) {
  const dev = renderer.backend.device, S = 2048, lv = 12, F = srgb ? 'rgba8unorm-srgb' : 'rgba8unorm';
  const g = dev.createTexture({ size: [S, S, n], format: F, mipLevelCount: lv, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
  await Promise.all(Array.from({ length: n }, async (_, k) => { const b = await createImageBitmap(await (await ok(`${p}${k}.avif`)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); dev.queue.copyExternalImageToTexture({ source: b }, { texture: g, origin: [0, 0, k], premultipliedAlpha: false }, [S, S]); b.close(); on(); }));
  // réductions pondérées par la couverture, qui garde sa part de texels opaques d'un niveau à l'autre
  const m = dev.createShaderModule({ code: `@group(0) @binding(0) var t: texture_2d<f32>; @vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32(i & 1u), f32(i >> 1u)) * 4.0 - 1.0, 0.0, 1.0); }
    @fragment fn f(@builtin(position) p: vec4f) -> @location(0) vec4f { let q = vec2i(p.xy) * 2; var c = vec4f(0.0); var w = 0.0; for (var i = 0; i < 4; i++) { let s = textureLoad(t, q + vec2i(i & 1, i >> 1), 0); let k = ${srgb ? 's.a + 0.004' : '1.0'}; c += vec4f(s.rgb * k, s.a); w += k; } return vec4f(c.rgb / w, c.a / 4.0); }` });
  const pipe = dev.createRenderPipeline({ layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format: F }] } }), enc = dev.createCommandEncoder(), view = (l, k) => g.createView({ dimension: '2d', baseMipLevel: l, mipLevelCount: 1, baseArrayLayer: k, arrayLayerCount: 1 });
  for (let k = 0; k < n; k++) for (let l = 1; l < lv; l++) { const q = enc.beginRenderPass({ colorAttachments: [{ view: view(l, k), loadOp: 'clear', storeOp: 'store' }] }); q.setPipeline(pipe); q.setBindGroup(0, dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: view(l - 1, k) }] })); q.draw(3); q.end(); }
  dev.queue.submit([enc.finish()]);
  const t = new THREE.ExternalTexture(g); t.isArrayTexture = true; t.image = { width: S, height: S, depth: n }; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.generateMipmaps = false; return t;
}

export async function loadFlore(renderer, on = () => {}) {
  const man = await (await ok('flore.json')).json(); let n = 0; const tick = () => on(++n / (man.n * 2 + 1));
  const [bin, A, B] = await Promise.all([ok('flore.bin.gz').then((r) => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()).then((b) => { tick(); return b; }), layers(renderer, 'a', man.n, true, tick), layers(renderer, 'b', man.n, false, tick)]);
  if (bin.byteLength !== man.size) throw new Error('Flore : bibliothèque incomplète'); T('tLA', A); T('tLB', B);
  const memo = new Map(), geometry = (name) => { let g = memo.get(name); if (g) return g; const m = man.m[name]; if (!m) throw new Error('Flore : maillage inconnu ' + name); let o = m.v; const at = (C, A, k, norm) => { const a = new A(new C(bin, o, m.n * k), k, norm); o += m.n * k * C.BYTES_PER_ELEMENT; return a; };
    g = new THREE.BufferGeometry(); g.setAttribute('position', at(Float32Array, THREE.BufferAttribute, 3)); g.setAttribute('normal', at(Int8Array, THREE.BufferAttribute, 4, true)); g.setAttribute('uv', at(Float16Array, THREE.BufferAttribute, 2)); g.setAttribute('a0', at(Uint8Array, THREE.BufferAttribute, 4, true)); g.setIndex(new THREE.BufferAttribute(new (m.s ? Uint16Array : Uint32Array)(bin, m.i, m.k), 1)); memo.set(name, g); return g; };
  // table unique des rameaux : 3 vec4 chacun
  const keys = Object.keys(man.tw), tot = keys.reduce((s, k) => s + man.tw[k].n, 0), tab = new Float32Array(tot * 12), first = {}; let c = 0; for (const k of keys) { const q = man.tw[k]; tab.set(new Float32Array(bin, q.o, q.n * 12), c * 12); first[k] = [c, q.n]; c += q.n; }
  return { geometry, twig: (n) => man.tw[n]?.k, bounds: (n) => man.m[n].b, count: (n) => man.m[n].k, twigs: tab, first, max: Math.max(...keys.map((k) => man.tw[k].n)), layers: man.n, leaf: man.nl + 7 };
}
