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
