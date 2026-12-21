// Invariants de la carte : node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, sampler, F, N } from '../src/gen/world.js';

const w = generate(7), h = sampler(w.H, F), wat = sampler(w.W, F), { riv } = w;

test('une rivière ne remonte jamais', () => {
  for (let a = 0; a < riv.n; a++) if (riv.down[a] >= 0) assert.ok(riv.L[a] >= riv.L[riv.down[a]] - 1e-4, `nœud ${a} : ${riv.L[a]} -> ${riv.L[riv.down[a]]}`);
});

test("tout cours d'eau finit dans la mer", () => {
  const ok = new Uint8Array(riv.n);
  for (let a = 0; a < riv.n; a++) {
    const path = []; let b = a;
    while (!ok[b]) { path.push(b); assert.ok(path.length <= riv.n, 'boucle'); if (riv.down[b] < 0) break; b = riv.down[b]; }
    if (!ok[b]) assert.ok(riv.L[b] < 1.5 && Math.min(h(riv.X[b], riv.Z[b]), h(riv.X[b] + 8, riv.Z[b]), h(riv.X[b] - 8, riv.Z[b]), h(riv.X[b], riv.Z[b] + 8), h(riv.X[b], riv.Z[b] - 8)) < 0.6, `terminus ${b} niveau ${riv.L[b]} sol ${h(riv.X[b], riv.Z[b])}`);
    for (const p of path) ok[p] = 1;
  }
});

test("le lit est sous l'eau et l'eau suit la pente", () => {
  let wet = 0, c = 0;
  for (let a = 0; a < riv.n; a++) { if (riv.down[a] < 0) continue; c++; if (wat(riv.X[a], riv.Z[a]) > h(riv.X[a], riv.Z[a])) wet++; }
  assert.ok(wet / c > 0.97, `lit mouillé à ${((wet / c) * 100).toFixed(1)} %`);
});

test('les lacs sont plats', () => {
  assert.ok(w.lakes.length >= 3);
  for (const l of w.lakes) assert.ok(l.level > 0 && l.deep > 2);
  // Toute eau calme hors rivière est exactement à 0 (mer) ou au niveau d'un lac.
  const levels = new Set([0, ...w.lakes.map((l) => l.level)]), node = new Set();
  for (let a = 0; a < riv.n; a++) if (!riv.lake[a]) for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) node.add((Math.round((riv.Z[a] + 2046) / 4) + dz) * N + Math.round((riv.X[a] + 2046) / 4) + dx);
  let bad = 0, all = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (node.has(y * N + x)) continue; const k = (y * 4 + 2) * F + x * 4 + 2;
    if (w.H[k] < w.W[k]) { all++; if (!levels.has(w.W[k])) bad++; }
  }
  assert.equal(bad, 0, `${bad}/${all} cellules hors niveau`);
});

test("pas de plante terrestre sous l'eau", () => {
  for (let i = 0; i < w.trees.length; i += 8) if (w.trees[i + 5] !== 2) assert.ok(h(w.trees[i], w.trees[i + 2]) > wat(w.trees[i], w.trees[i + 2]), `arbre ${i / 8}`);
});

test('les sept biomes existent', () => { w.areas.forEach((a, i) => assert.ok(a > 0.05, `biome ${i} : ${a} km²`)); });
