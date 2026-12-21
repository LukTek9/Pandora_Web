"""Écorces CC0 (Poly Haven) : bark_<k>_c.png (couleur) et bark_<k>_n.png (normale XY, rugosité, hauteur).

python -I tools/blender/bark.py <dossier de téléchargement> <dossier des modèles> <sortie>
"""
import json, os, sys, urllib.request
from PIL import Image

TMP, MOD, OUT = sys.argv[1:4]
os.makedirs(TMP, exist_ok=True)
SRC = ['bark_brown_02', 'bark_willow', 'tree_bark_03', 'palm_tree_bark', '@jacaranda_tree/jacaranda_tree_branches', '@island_tree_01/island_tree_01_branches']


def get(url, p):
    if not url.startswith(('https://api.polyhaven.com/', 'https://dl.polyhaven.org/')):
        raise ValueError(url)
    if not os.path.exists(p):
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=180) as r:
            data = r.read()
        with open(p, 'wb') as f:
            f.write(data)
    return p


for k, s in enumerate(SRC):
    if s[0] == '@':
        d, n = s[1:].split('/'); T = os.path.join(MOD, d, 'textures', n)
        c, n, r = (Image.open(f'{T}_{q}_2k.png') for q in ('diff', 'nor_gl', 'rough')); h = c.convert('L')
    else:
        J = json.load(open(get(f'https://api.polyhaven.com/files/{s}', os.path.join(TMP, s + '.json'))))
        im = lambda key, tag: Image.open(get(next(J[q]['2k']['png']['url'] for q in key if q in J), os.path.join(TMP, f'{s}_{tag}.png')))
        c, n, r, h = im(['Diffuse', 'diffuse'], 'c'), im(['nor_gl'], 'n'), im(['Rough', 'rough'], 'r'), im(['Displacement'], 'h')
        if h.mode.startswith('I'):
            h = h.point(lambda v: v / 256)
    f = lambda i, m: i.convert(m).resize((2048, 2048))
    x, y, _ = f(n, 'RGB').split(); f(c, 'RGB').save(f'{OUT}/bark_{k}_c.png'); Image.merge('RGBA', (x, y, f(r, 'L'), f(h, 'L'))).save(f'{OUT}/bark_{k}_n.png'); print(k, s)
