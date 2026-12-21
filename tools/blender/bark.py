"""Écorces CC0 (Poly Haven) : bark_<k>_c.png (couleur) et bark_<k>_n.png (normale XY, rugosité, hauteur).

python -I tools/blender/bark.py <dossier de téléchargement> <dossier des modèles> <sortie>
"""
import json, os, sys, urllib.request
from PIL import Image

TMP, _, OUT = sys.argv[1:4]
os.makedirs(TMP, exist_ok=True)
SRC = ['bark_brown_02', 'bark_willow', 'tree_bark_03', 'palm_tree_bark', 'bark_willow_02', 'japanese_camphor_bark', 'knotted_pine_bark', 'japanese_hackberry_bark', 'bark_platanus', 'japanese_zelkova_bark']
TON = {5: (0.72, 0.74, 0.70), 6: (1.25, 1.18, 1.20), 7: (0.92, 0.88, 0.95), 9: (0.78, 0.80, 0.80)}  # accord des teintes entre elles


def get(url, p):
    if not url.startswith(('https://api.polyhaven.com/', 'https://dl.polyhaven.org/')):
        raise ValueError(url)
    if not os.path.exists(p):
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=180) as r:
            data = r.read()
        with open(p, 'wb') as f:
            f.write(data)
    return p


def bounds(im):
    c, n, t = im.histogram(), im.width * im.height, 0; q = []
    for v, x in enumerate(c):
        t += x
        if (not q and t > 0.03 * n) or (len(q) == 1 and t > 0.97 * n):
            q.append(v)
    return q


for k, s in enumerate(SRC):
    J = json.load(open(get(f'https://api.polyhaven.com/files/{s}', os.path.join(TMP, s + '.json'))))
    im = lambda key, tag: Image.open(get(next(J[q]['2k']['png']['url'] for q in key if q in J), os.path.join(TMP, f'{s}_{tag}.png')))
    c, n, r, h = im(['Diffuse', 'diffuse'], 'c'), im(['nor_gl'], 'n'), im(['Rough', 'rough'], 'r'), im(['Displacement'], 'h')
    if h.mode.startswith('I'):
        h = h.point(lambda v: v / 256)
    lo, hi = bounds(h.convert('L')); h = h.convert('L').point(lambda q: max(0, min(255, int(20 + 215 * (q - lo) / max(1, hi - lo)))))  # hauteur étalée
    f = lambda i, m: i.convert(m).resize((2048, 2048))
    x, y, _ = f(n, 'RGB').split(); c = f(c, 'RGB'); c = Image.blend(c, c.convert('L').convert('RGB'), 0.4) if k in TON else c; c = Image.merge('RGB', [b.point(lambda q, g=g: min(255, int(q * g))) for b, g in zip(c.split(), TON.get(k, (1, 1, 1)))]); c.save(f'{OUT}/bark_{k}_c.png'); Image.merge('RGBA', (x, y, f(r, 'L'), f(h, 'L'))).save(f'{OUT}/bark_{k}_n.png'); print(k, s)
