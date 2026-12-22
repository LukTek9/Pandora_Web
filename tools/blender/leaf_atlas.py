"""Compose la planche de feuilles à partir de textures CC0 (Poly Haven, ambientCG).

python tools/blender/leaf_atlas.py <dossier des modèles> <dossier ambientCG> <sortie>
Écrit leafA_<k>.png (couleur + découpe), leafB_<k>.png (normale XY, rugosité, translucidité) et leaves.json.
Chaque feuille est redressée : base en bas, pointe en haut. Coordonnées données pour une planche ramenée à 400 px.
"""
import glob, json, math, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

MOD, ACG, OUT = sys.argv[1:4]
S = 2048
# famille : [source, longueur en px, [(base x, y, pointe x, y, demi-largeur) ...]] ; « c » : feuille rayonnante (centre x, y, rayon)
F = {
    'pal': ['pachira_aquatica_01', 500, [('c', 114, 153, 137), ('c', 294, 124, 108), ('c', 113, 328, 146), ('c', 306, 297, 115)]],
    'isl': ['island_tree_01', 380, [(38, 163, 36, 8, 28), (110, 156, 105, 8, 35), (166, 143, 163, 10, 26), (238, 145, 234, 18, 26), (306, 164, 288, 14, 27), (36, 388, 34, 250, 36), (127, 392, 112, 232, 29), (199, 396, 199, 240, 30)]],
    'jac': ['jacaranda_tree', 700, [(64, 89, 396, 96, 92), (1, 197, 171, 208, 78), (399, 317, 98, 312, 86)]],
    'ovl': ['tree_small_02', 260, [(76, 44, 22, 36, 18), (76, 89, 12, 96, 24), (81, 148, 24, 146, 20), (76, 255, 14, 261, 22), (76, 309, 23, 312, 20), (104, 181, 166, 184, 24), (108, 236, 163, 233, 20), (106, 325, 174, 322, 22), (106, 376, 171, 375, 20), (222, 72, 271, 86, 19)]],
    'wil': ['shrub_02', 440, [(108, 336, 92, 126, 29), (230, 338, 225, 122, 21), (311, 324, 277, 168, 20), (372, 322, 338, 168, 18), (306, 158, 304, 12, 17)]],
    'per': ['periwinkle_plant', 330, [(127, 384, 243, 326, 26), (243, 386, 350, 325, 27), (221, 282, 297, 284, 21), (84, 58, 148, 66, 17), (236, 38, 300, 46, 16)]],
    'ant': ['anthurium_botany_01', 660, [(194, 64, 394, 56, 42), (24, 40, 181, 66, 33), (243, 116, 392, 146, 31), (98, 142, 256, 176, 34), (364, 378, 336, 168, 38), (274, 220, 8, 254, 48), (18, 356, 285, 346, 52)]],
    'cal': ['calathea_orbifolia_01', 520, [(494, 183, 490, 8, 78), (276, 176, 268, 6, 84), (94, 380, 90, 210, 78), (277, 373, 270, 206, 84)]],
    'fer': ['fern_02', 1000, [(170, 306, 148, 10, 30), (242, 196, 241, 10, 30), (318, 356, 309, 44, 26), (67, 378, 72, 46, 30), (228, 384, 226, 204, 24)]],
    'shr': ['shrub_01', 380, [(239, 146, 225, 6, 52), (132, 280, 134, 162, 56), (330, 278, 342, 156, 46), (330, 138, 320, 50, 30)]],
    'wee': ['weed_plant_02', 520, [(276, 58, 96, 40, 60), (292, 148, 107, 150, 28), (350, 206, 350, 64, 50), (270, 232, 58, 286, 60), (360, 346, 138, 384, 50)]],
    'sor': ['shrub_sorrel_01', 330, [('c', 79, 67, 82), ('c', 260, 78, 88), ('c', 82, 240, 84)]],
    'net': ['nettle_plant', 300, [(198, 330, 190, 248, 44), (246, 224, 218, 152, 34), (69, 156, 8, 138, 38)]],
    'gra': ['grass_medium_02', 1000, [(16, 382, 66, 8, 28), (95, 386, 118, 66, 34), (150, 288, 160, 94, 9), (188, 304, 240, 24, 34), (276, 356, 328, 70, 32), (320, 246, 338, 106, 10), (378, 392, 364, 12, 22), (112, 378, 310, 376, 9)]],
    'mos': ['moss_01', 300, [(46, 103, 45, 36, 20), (124, 218, 121, 25, 15), (199, 210, 187, 22, 16), (264, 184, 286, 66, 28), (355, 136, 354, 70, 20), (52, 334, 52, 258, 26), (133, 356, 132, 260, 30), (232, 355, 208, 250, 26), (326, 353, 302, 258, 30)]],

}
F['dry'] = ['@011', 330, [(71, 195, 76, 9, 41), (206, 200, 212, 9, 41), (331, 198, 321, 8, 42), (65, 372, 55, 235, 41), (202, 376, 193, 233, 37), (324, 380, 325, 232, 34)]]
F['dr2'] = ['@013', 330, [(148, 346, 148, 44, 18), (290, 344, 298, 50, 17), (366, 362, 368, 40, 18)]]
F['dr3'] = ['periwinkle_plant', 260, [(297, 78, 384, 80, 23), (170, 66, 243, 78, 19), (67, 276, 98, 176, 28)]]
F['dr4'] = ['shrub_01', 300, [(62, 362, 54, 236, 48)]]
F['dr5'] = ['weed_plant_02', 420, [(50, 10, 48, 232, 50)]]


def load(src):
    if src[0] == '@':
        g = lambda k: glob.glob(os.path.join(ACG, src[1:], '*_' + k + '.png'))[0]
        c, a, n, r = g('Color'), g('Opacity'), g('NormalGL'), g('Roughness')
    else:
        T = os.path.join(MOD, src, 'textures')
        g = lambda *ks: next(f for k in ks for f in sorted(glob.glob(os.path.join(T, '*' + k + '_2k.*'))) if not f.endswith('.exr') and not any(x in os.path.basename(f) for x in ('branch', 'bark', 'dry', 'trunk')))
        leaf = 'leaves_' if glob.glob(os.path.join(T, '*leaves_diff*')) else ''
        c, a, n, r = g(leaf + 'diff'), g(leaf + 'alpha', 'opacity'), g(leaf + 'nor_gl'), g(leaf + 'rough')
    im = lambda f, m: np.asarray(Image.open(f).convert(m).resize((S, S)), np.float32) / 255
    c, a, n, r = im(c, 'RGB'), im(a, 'L'), im(n, 'RGB'), im(r, 'L')
    i = nd.distance_transform_edt(a < 0.6, return_distances=False, return_indices=True)  # la couleur déborde de la découpe : pas de liseré
    return np.dstack([c[i[0], i[1]], a, n[i[0], i[1]][..., :2] * 2 - 1, r[i[0], i[1]]])


def cut(T, e, L, thin, ell):
    q = S / 400
    if e[0] == 'c':
        _, x, y, r = e; W = H = L; b, t, hw = (x, y + r), (x, y - r), r
    else:
        b, t, hw = e[:2], e[2:4], e[4]
        H = L; W = int(round(L * 2 * hw / math.dist(b, t)))
    b, t = np.array(b) * q, np.array(t) * q; up = (t - b) / H; rt = np.array([-up[1], up[0]])
    v, u = np.mgrid[0:H, 0:W]; P = b[:, None, None] + up[:, None, None] * (H - 0.5 - v) + rt[:, None, None] * (u + 0.5 - W / 2)
    out = np.dstack([nd.map_coordinates(T[..., k], [P[1], P[0]], order=1, mode='nearest') for k in range(T.shape[2])])
    al = out[..., 3] > 0.35  # retire les fils et morceaux voisins : ouverture, puis morceau le plus proche de l'axe
    out[..., 3] *= out[..., :3].max(2) > 0.03  # restes noirs des planches d'origine
    if e[0] == 'c':
        lab, k = nd.label(al); out[..., 3] *= nd.binary_dilation(lab == lab[H // 2 - 6:H // 2 + 7, W // 2 - 6:W // 2 + 7].max(), iterations=3)
    elif thin:
        lab, k = nd.label(nd.binary_dilation(al, iterations=2)); out[..., 3] *= lab == np.bincount(lab[lab > 0]).argmax()
    else:
        if ell:
            out[..., 3] *= np.abs(u + 0.5 - W / 2) < W * 0.47 * np.sin(np.pi * np.clip((v + 0.5) / H * 1.04, 0, 1)) ** 0.62 + (v > H * 0.86) * (np.abs(u + 0.5 - W / 2) < W * 0.06) * 99; al = out[..., 3] > 0.35
        core = nd.binary_opening(al, iterations=max(3, W // (12 if ell else 40))); lab, k = nd.label(core)
        if k:
            mid = lab[:, W // 2 - W // 8:W // 2 + W // 8 + 1]; ids = np.bincount(mid[mid > 0], minlength=k + 1); keep = nd.binary_dilation(lab == ids.argmax(), iterations=3 if ell else max(4, W // 30))
            stem = np.zeros_like(al); stem[int(H * 0.72):, W // 2 - W // 7:W // 2 + W // 7 + 1] = True
            out[..., 3] *= keep | (al & stem)
    ang = math.atan2(up[0], -up[1]); nx, ny = out[..., 4].copy(), out[..., 5].copy()  # normales tournées avec la feuille
    c, s = math.cos(ang), math.sin(ang); out[..., 4], out[..., 5] = nx * c - ny * s, nx * s + ny * c
    return out


def worn(t, R):
    """Feuille abîmée : trous et bords mangés cernés de brun, jaunissement par plages, taches, pointe sèche."""
    h, w = t.shape[:2]; t = t.copy(); m = t[..., 3] > 0.5; d = nd.distance_transform_edt(m); v, u = np.mgrid[0:h, 0:w]

    def z(s):
        g = nd.gaussian_filter(R.standard_normal((h, w)), s); return (g - g[m].mean()) / g[m].std()
    bite = (z(w * 0.07) + 1.3 * np.exp(-d / (w * 0.06)) > R.uniform(2.1, 2.7)) | (z(w * 0.028) > R.uniform(2.3, 3.0)); bite &= (np.abs(u - w / 2) > w * 0.035) & (v < h * 0.88)
    ring = np.exp(-nd.distance_transform_edt(~bite) / (w * 0.018)) if bite.any() else np.zeros((h, w)); lum = t[..., :3].mean(-1, keepdims=True)
    yel = np.clip(0.5 * z(w * 0.16) + R.uniform(-0.5, 0.7) + 0.5 * np.exp(-d / (w * 0.10)), 0, 1) * 0.75
    dry = np.clip((0.16 * R.uniform(0.3, 1.6) - v / h) * 14 + 0.6 * z(w * 0.05), 0, 1) * 0.9; spot = np.clip((z(w * 0.02) - 2.0) * 2, 0, 1) * 0.8
    for a, c in ((yel, (1.45, 1.28, 0.42)), (np.maximum(np.maximum(dry, spot), ring * 0.9), (0.95, 0.66, 0.38))):
        t[..., :3] = t[..., :3] * (1 - a[..., None]) + np.clip(lum * c, 0, 0.8) * a[..., None]
    t[..., 6] = np.clip(t[..., 6] + 0.25 * dry, 0, 1); t[..., 3] *= nd.gaussian_filter((~bite).astype(np.float32), 0.7); return t


# nombre de copies abîmées par famille, à taille réduite pour rester sur quatre planches
WEAR = {'pal': 2, 'isl': 4, 'ovl': 4, 'per': 3, 'ant': 4, 'cal': 2, 'shr': 2, 'wee': 2, 'sor': 2, 'net': 1, 'wil': 2}
tiles, src = [], {}
for fam, (s, L, E) in F.items():
    T = src.setdefault(s, None)
    if T is None:
        T = src[s] = load(s)
    for e in E:
        tiles.append((fam, e[0] == 'c', cut(T, e, L, fam in ('jac', 'fer', 'gra', 'mos', 'dr2'), fam == 'ovl')))
    own = [t for t in tiles if t[0] == fam]; R = np.random.default_rng(700 + len(tiles))
    for i in range(WEAR.get(fam, 0)):
        t = own[i % len(own)][2]; q = min(1.0, 340 / t.shape[0]); t = worn(t, R); tiles.append((fam, own[i % len(own)][1], np.dstack([nd.zoom(t[..., k], q, order=1) for k in range(7)]) if q < 1 else t))
    print(fam, [t[2].shape[:2] for t in tiles if t[0] == fam], flush=True)

# rangement par étagères, plus grandes d'abord
PAD, layers, meta = 8, [], {}
for i in sorted(range(len(tiles)), key=lambda i: (-tiles[i][2].shape[0], -tiles[i][2].shape[1])):
    fam, cen, t = tiles[i]; h, w = t.shape[0] + 2 * PAD, t.shape[1] + 2 * PAD
    for k in range(len(layers) + 1):
        if k == len(layers):
            layers.append({'sh': [], 'y': 0, 'im': np.zeros((S, S, 7), np.float32), 'a': np.zeros((S, S), bool)})
        Y = layers[k]; sh = next((q for q in Y['sh'] if q[1] >= h and q[1] < h * 1.45 and q[2] + w <= S), None)
        if not sh and Y['y'] + h <= S:
            sh = [Y['y'], h, 0]; Y['sh'].append(sh); Y['y'] += h
        if sh:
            x, y = sh[2] + PAD, sh[0] + PAD; sh[2] += w
            Y['im'][y:y + t.shape[0], x:x + t.shape[1]] = t; Y['a'][y - PAD:y + t.shape[0] + PAD, x - PAD:x + t.shape[1] + PAD] = True
            meta.setdefault(fam, []).append((i, dict(l=k, r=[x / S, y / S, (x + t.shape[1]) / S, (y + t.shape[0]) / S], c=int(cen), w=round(t.shape[1] / t.shape[0], 4))))
            break
for k, Y in enumerate(layers):
    im = Y['im']
    for fam, v in meta.items():  # retouches par famille : franges claires, herbe trop paille, litière trop vive
        for _, q in v:
            if q['l'] != k: continue
            x0, y0, x1, y1 = (round(c * S) for c in q['r']); t = im[y0:y1, x0:x1]
            if fam == 'ovl': t[..., 3] *= nd.binary_erosion(nd.binary_opening(t[..., 3] * (t[..., :3].max(-1) < 0.66) > 0.5, iterations=2), iterations=2)
            if fam == 'gra': t[..., :3] *= (0.62, 0.80, 0.36)
            if fam[0] == 'd': t[..., :3] = (t[..., :3] * 0.7 + t[..., :3].mean(-1, keepdims=True) * (0.33, 0.29, 0.24)) * 0.92
    m = im[..., 3] > 0.5; e = nd.binary_erosion(m, iterations=2); thick = nd.binary_dilation(e, iterations=3); i = nd.distance_transform_edt(~(e | (m & ~thick)), return_distances=False, return_indices=True); al = im[..., 3].copy(); im = im[i[0], i[1]]
    A = np.dstack([im[..., :3], al]); lin = np.power(im[..., :3], 2.2) @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    ref = nd.uniform_filter(lin, 65); tr = np.clip(0.62 * lin / (ref + 1e-4), 0.15, 1.0)  # nervures et taches : moins de lumière traverse
    B = np.dstack([im[..., 4] * 0.5 + 0.5, im[..., 5] * 0.5 + 0.5, im[..., 6], tr])
    for n, q in (('A', A), ('B', B)):
        Image.fromarray((np.clip(q, 0, 1) * 255 + 0.5).astype('u1'), 'RGBA').save(os.path.join(OUT, f'leaf{n}_{k}.png'))
json.dump({'n': len(layers), 'S': S, 'f': {f: [m for _, m in sorted(v, key=lambda z: z[0])] for f, v in meta.items()}}, open(os.path.join(OUT, 'leaves.json'), 'w'))
print(len(layers), 'planches', [Y['y'] for Y in layers])
