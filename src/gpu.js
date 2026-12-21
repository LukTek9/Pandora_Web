// Pont court entre TSL et WGSL brut : les paramètres non fournis viennent du registre G.
import * as THREE from 'three';
import { wgslFn, wgsl, uniform, renderGroup, sampler, samplerComparison, texture, storage, vec4, screenCoordinate, expression, outputStruct } from 'three/tsl';

export const G = {};
export const U = (name, value, type) => (G[name] = uniform(value, type).setGroup(renderGroup));
export const T = (name, tex) => { if (G[name]) G[name].value = tex; else G[name] = texture(tex); return G[name]; };
export const B = (name, attr, type, count) => (G[name] = storage(attr, type, count));

const libs = [];
export const lib = (src) => { const n = wgsl(src); libs.push(n); return n; };

export function wf(src) {
  const fn = wgslFn(src, libs.slice());
  const head = src.slice(src.indexOf('(') + 1), sig = head.slice(0, head.search(/\)\s*(->|\{)/));
  const names = []; let depth = 0, cur = '';
  for (const c of sig + ',') { if (c === '<') depth++; if (c === '>') depth--; if (c === ',' && !depth) { if (cur.trim()) names.push(cur.split(':')[0].trim()); cur = ''; } else cur += c; }
  return (args = {}) => {
    const p = {};
    for (const n of names) {
      let v = args[n];
      if (v === undefined) v = n.endsWith('_s') ? (args[n.slice(0, -2)] ? sampler(args[n.slice(0, -2)]) : sampler(G[n.slice(0, -2)])) : G[n];
      if (n.endsWith('_c')) v = samplerComparison(G[n.slice(0, -2)]);
      if (v === undefined) throw new Error('paramètre WGSL inconnu : ' + n + ' dans ' + src.slice(0, 60));
      p[n] = v;
    }
    return fn(p);
  };
}

// Sorties de la passe opaque : couleur, puis déplacement propre de la surface à l'écran (vent), que le TAA ajoute à celui de la caméra
export const out2 = (c, v = vec4(0)) => outputStruct(c, v);

// Position du fragment, profondeur comprise
export const fragCoord = vec4(screenCoordinate.xy, expression('fragCoord.z', 'float'), 1);

export const rt = (w, h, type = THREE.HalfFloatType, format = THREE.RGBAFormat, depth = false, filter = THREE.LinearFilter) => {
  const t = new THREE.RenderTarget(w, h, { type, format, depthBuffer: depth, minFilter: filter, magFilter: filter, generateMipmaps: false });
  if (depth) { t.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType); }
  return t;
};
