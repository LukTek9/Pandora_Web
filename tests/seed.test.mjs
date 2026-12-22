import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generate } from '../src/gen/world.js';

const hash = (a) => createHash('sha1').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex');
test('même graine = même carte, autre graine = autre île', () => {
  const w = generate(7), b = generate(7), c = generate(8);
  for (const k of ['H', 'W', 'flow', 'bioA', 'bioB', 'trees']) assert.equal(hash(b[k]), hash(w[k]), k);
  assert.notEqual(hash(c.H), hash(w.H));
});

test('WGSL : ni pointeur storage ni texture de stockage en argument', async () => {
  const { globals } = await import('../src/wgsl.js');
  const r = globals(`alias Env = ptr<storage, array<vec4<f32>>, read>;
fn eM(e: Env, i: u32) -> vec4<f32> { return e[i] + e[i + 1u]; } // e, commentaire (
fn nb(k: u32, a: ptr<storage, array<atomic<u32>>, read_write>) -> u32 { return atomicAdd(&a[k], 1u) + arrayLength(a); }
fn ecrit(i: u32, o: texture_storage_2d<rgba16float, write>, k: f32) { let c = vec2u(i); textureStore(o, c, vec4f(k)); }
fn relais(o: texture_storage_2d<rgba16float, write>) { ecrit(1u, o, 2.0); }
fn deux(e: Env, x: f32) -> vec4<f32> { return eM(e, u32(x)) * eM(e, 0u); }
@vertex fn main(@builtin(vertex_index) v: u32) -> @builtin(position) vec4<f32> { ecrit(v, T1, 1.0); relais(T2); let n = nb(v, &C.value) + nb(1u, &D.value); return deux(&A.value, f32(n)) + eM(&B.value, 2u); }`);
  assert.ok(!/ptr\s*<\s*storage/.test(r)); for (const s of ['A.value[i]', 'B.value[i]', '&C.value[k]', '&D.value[k]', 'arrayLength(&D.value)', 'deux(f32(n))', 'eM_g2(2u)', 'ecrit(v, 1.0)', 'textureStore(T1, c', 'textureStore(T2, c', 'relais()']) assert.ok(r.includes(s), s + '\n' + r);
});

test('départ : place dégagée, cap opposé au mur d\'arbres', async () => {
  const { depart } = await import('../src/gen/world.js'), o = []; for (let i = 0; i < 60; i++) o.push(-8 - (i % 5) * 4, 0, (i - 30) * 3, 1, 0, 1, 0, 0);
  const [x, z, a] = depart([0, 0], o, () => 0, () => -5); let m = 1e9; for (let i = 0; i < o.length; i += 8) m = Math.min(m, Math.hypot(o[i] - x, o[i + 2] - z));
  assert.ok(m > 10 && -Math.sin(a) > -0.1, `${x} ${z} ${a} ${m}`);
});
