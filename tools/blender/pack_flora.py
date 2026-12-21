"""Empaquette la bibliothèque : textures AVIF et maillages quantifiés.

python tools/blender/pack_flora.py <dossier de travail> <sortie (assets/flore)>
Sommet, 24 octets, un bloc par attribut : position f32 x 3, normale i8 x 3 + feuille, uv f16 x 2, couche, souplesse / 1,2, occlusion, phase (u8).
"""
import gzip, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from common_np import expand, frame
from flora_gen_mesh import wood

D, OUT = sys.argv[1:3]
os.makedirs(OUT, exist_ok=True)
Z = np.load(f'{D}/flora.npz'); NL = json.load(open(f'{D}/leaves.json'))['n']; CD = json.load(open(f'{D}/cards.json')); CI = {c['n']: i for i, c in enumerate(CD)}; NB = NL + 7; NS = NB + 10; SC = json.load(open(f'{D}/scans.json'))
KIND = {0: ['pal', 'pal', 'isl', 'pal', 'isl', 'pal'], 1: ['jac', 'ovl', 'isl', 'ovl', 'jac', 'per'], 2: ['per'] * 6, 3: ['ovl', 'per', 'ovl', 'isl', 'ovl', 'wil'], 4: ['wil', 'wil', 'per', 'wil', 'ovl', 'wil'], 6: ['isl', 'ovl', 'per', 'pal', 'jac', 'isl']}; KN = ['pal', 'jac', 'per', 'wil', 'isl', 'ovl']; BK = {0: (4, 6, 2, 8, 4, 0), 1: (8, 4, 5, 6, 8, 4), 2: (1, 0, 1, 7, 1, 0), 3: (2, 9, 2, 7, 5, 2), 4: (0, 0, 4, 0, 8, 0), 6: (1, 7, 5, 1, 9, 7)}  # écorces, une par variante

if '--sans-textures' not in sys.argv:
    def save(k, a, b):
        for n, q in (('a', a), ('b', b)): Image.fromarray(q.astype('u1'), 'RGBA').save(f'{OUT}/{n}{k}.avif', quality=90, subsampling='4:4:4', speed=4)
        print('couche', k, flush=True)
    load = lambda p: np.array(Image.open(p).convert('RGBA'))
    for k in range(NL): save(k, load(f'{D}/leafA_{k}.png'), load(f'{D}/leafB_{k}.png'))
    for k in range(7):
        a, b = np.zeros((2, 2048, 2048, 4), np.float32)
        for v in range(4):
            i = k * 4 + v; c, n, d = (load(f'{D}/cards/{i}_{m}.png').astype(np.float32) for m in ('color', 'normal', 'data')); s = (slice(v // 2 * 1024, v // 2 * 1024 + 1024), slice(v % 2 * 1024, v % 2 * 1024 + 1024))
            j = nd.distance_transform_edt(c[..., 3] < 200, return_distances=False, return_indices=True); al = c[..., 3].copy(); c, n, d = (q[j[0], j[1]] for q in (c, n, d)); ao = np.clip(d[..., 2:3] / 255, 0, 1) ** 0.45 * 0.62 + 0.38
            a[s] = np.dstack([np.clip(c[..., :3] * ao, 0, 255), al]); b[s] = np.dstack([n[..., :2], d[..., 0], d[..., 1]])
        save(NL + k, a, b)
    for k in range(10):
        a, b = np.array(Image.open(f'{D}/bark_{k}_c.png').convert('RGB')), load(f'{D}/bark_{k}_n.png'); save(NB + k, np.dstack([a, np.full(a.shape[:2], 255, 'u1')]), np.dstack([b[..., :3], b[..., 3]]))

if '--sans-releves' not in sys.argv:
    for k in range(SC['n']):  # couleur ; normale, rugosité, creux (écart à la luminance locale)
        q = np.load(f'{D}/scan_{k}.npy'); c = q[..., :3].astype(np.float32); void = c.sum(2) < 6; j = nd.distance_transform_edt(void, return_distances=False, return_indices=True); q = q[j[0], j[1]]; g = q[..., :3].astype(np.float32).mean(2); h = np.clip(0.55 + 0.9 * (g / (nd.gaussian_filter(g, 9) + 4) - 1), 0, 1)
        Image.fromarray(np.dstack([q[..., :3], np.full(g.shape, 255, 'u1')]), 'RGBA').save(f'{OUT}/a{NS + k}.avif', quality=82, speed=4); Image.fromarray(np.dstack([q[..., 3:5], q[..., 6], (h * 255).astype('u1')]), 'RGBA').save(f'{OUT}/b{NS + k}.avif', quality=82, subsampling='4:4:4', speed=4); print('relevé', k, flush=True)

buf, off, man = [], 0, {'n': NS + SC['n'], 'nl': NL, 'm': {}, 'tw': {}, 'cards': []}


def put(a):
    global off
    b = a.tobytes(); b += b'\0' * (-len(b) % 4); buf.append(b); off += len(b); return off - len(b)


def pack(name, V, I, ph=None):
    V = np.asarray(V, np.float32); n = len(V); N = V[:, 3:6] / (np.linalg.norm(V[:, 3:6], axis=1, keepdims=True) + 1e-9); q = np.zeros(n, np.dtype([('p', '<f4', 3), ('n', 'i1', 4), ('u', '<f2', 2), ('a', 'u1', 4)])); q['p'] = V[:, :3]; q['n'][:, :3] = np.round(N * 127); q['n'][:, 3] = np.where(V[:, 9] > 0.5, 127, np.round(V[:, 9] * 127))
    wrap = V[:, 9] < 0.5; uv = V[:, 6:8].copy(); uv[wrap, 1] -= 0; q['u'] = uv; q['a'] = np.c_[V[:, 8], np.clip(V[:, 10] / 1.2, 0, 1) * 255, np.clip(np.abs(V[:, 11]), 0, 1) * 255, np.zeros(n) if ph is None else ph * 255].round()
    if (V[:, 11] < 0).any(): q['n'][V[:, 11] < 0, 3] = 64  # feuille morte
    I = np.asarray(I, np.uint32); small = n < 65536
    man['m'][name] = dict(v=put(np.concatenate([np.frombuffer(q[f].tobytes(), 'u1') for f in 'pnua'])), n=n, i=put(I.astype(np.uint16) if small else I), k=len(I), s=int(small), b=[round(float(np.hypot(V[:, 0], V[:, 2]).max()), 3), round(float(V[:, 1].min()), 3), round(float(V[:, 1].max()), 3)])


def card(name, fold=0.30, flat=False):
    """Carte pliée le long de la tige (deux ailes tombantes) ; aplatie au niveau lointain."""
    i = CI[name]; c = CD[i]; x0, y0, x1, y1 = c['b']; L = NL + i // 4; v = i % 4; uv = lambda x, y: (((x - c['x']) / c['s'] + 0.5 + v % 2) / 2, (0.5 - (y - c['y']) / c['s'] + v // 2) / 2)
    xs = (x0, x1) if flat else (x0, 0.0, x1); V, I = [], []
    for y in (y0, y1):
        for x in xs: V.append([x, y, c['z'] + (0 if flat else 0.10 - fold * abs(x)), 0 if flat else x * 0.8, 0.15, 1, *uv(x, y), L, 1, 0.02 + 0.04 * (y > y0), 0.92])
    w = len(xs)
    for k in range(w - 1): I += [k, k + 1, k + w, k + 1, k + w + 1, k + w]
    return np.array(V, np.float32), np.array(I, np.uint32)


for k in KN:
    for v in range(4): pack(f'tw_{k}_{v}', Z[f'twig_{k}_{v}_v'], Z[f'twig_{k}_{v}_i']); pack(f'cd_{k}_{v}', *card(f'twig_{k}_{v}'))
for sp, kd in KIND.items():
    for v in range(6):
        k = kd[v]; C, F = [card(f'twig_{k}_{w}') for w in range(4)], [card(f'twig_{k}_{w}', flat=True) for w in range(4)]
        T = Z[f'tree_{sp}_{v}_tw']; key = f'tree_{sp}_{v}_'; ring, hs = (Z[key + 'ring'], Z[key + 'hs']) if key + 'ring' in Z else (None, None)
        for lod in range(3):
            V, I = wood(Z[key + 'ch'], Z[key + 'cn'], ring, hs, NB + BK[sp][v], lod); W0 = len(I) // 3; P, J, b, ph = [V], [I], len(V), [np.zeros(len(V))]
            if lod:
                S = T.copy(); R = np.random.default_rng(v)
                if lod == 2: S = S[R.random(len(S)) < 0.42]; S[:, 9] *= 1.5
                for q in range(4):
                    s = S[S[:, 10] == q]; e, i = expand(*(C if lod == 1 else F)[q], s); nv = len(e) // max(1, len(s)); r = lambda c: np.repeat(s[:, c], nv, 0)
                    e[:, 3:6] = e[:, 3:6] * np.sign((e[:, 3:6] * r(slice(12, 15))).sum(1, keepdims=True) + 1e-6) * 0.7 + r(slice(12, 15)) * 0.55; e[:, 11] *= r(11); e[:, 10] += r(15); P.append(e); J.append(i + b); b += len(e); ph.append(r(16))
            V, I = np.concatenate(P), np.concatenate(J); pack(f't{sp}_{v}_{lod}', V, I, np.concatenate(ph) % 1)
        # table des rameaux : (position, échelle), quaternion, (occlusion, souplesse, modèle + phase, normale moyenne codée)
        X = frame(T); B = T[:, 12:15]; ob = B[:, [0, 2]] / np.abs(B).sum(1, keepdims=True); code = np.floor((ob[:, 0] * 0.5 + 0.5) * 255) * 256 + np.floor((ob[:, 1] * 0.5 + 0.5) * 255)
        man['tw'][f'{sp}_{v}'] = dict(o=put(np.c_[T[:, :3], T[:, 9], X, T[:, 11], T[:, 15], T[:, 10] + np.clip(T[:, 16] % 1, 0, 0.99), code].astype('<f4')), n=len(T), k=k)
    print('espèce', sp, [man['m'][f't{sp}_0_{q}']['k'] // 3 for q in range(3)], 'triangles, dont bois', W0, flush=True)
for v in range(6):
    for lod in range(3): pack(f't5_{v}_{lod}', Z[f'fern_{v}_{lod}_v'], Z[f'fern_{v}_{lod}_i'])
for n in sorted({q.rsplit('_', 1)[0] for q in Z.files if q.startswith('plant_')}): pack(n[6:], Z[n + '_v'], Z[n + '_i'])
Q = np.load(f'{D}/scans.npz')
for n in SC['m']:
    k, v = n.split('_'); v = int(v); k, v = ('pierre', v - 7) if k == 'roc' and v > 6 else (k, v)
    for q in range(3): V = Q[f'{n}_{q}_v'].copy(); V[:, 8] += NS; pack(f'{k}_{v}' + ('', '_l1', '_l2')[q], V, Q[f'{n}_{q}_i'])
man['size'] = off; raw = b''.join(buf)
with open(f'{OUT}/flore.bin.gz', 'wb') as f: f.write(gzip.compress(raw, 6, mtime=0))
json.dump(man, open(f'{OUT}/flore.json', 'w'), separators=(',', ':')); print(round(off / 1e6, 1), 'Mo,', round(os.path.getsize(f'{OUT}/flore.bin.gz') / 1e6, 1), 'Mo compressés')
