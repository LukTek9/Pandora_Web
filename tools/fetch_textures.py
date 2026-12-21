"""Télécharge les textures CC0 (Poly Haven, ambientCG) et les range dans assets/tex.

python -I tools/fetch_textures.py <dossier temporaire>
c = couleur, n = normale XY + rugosité, h = hauteur + occlusion.
"""
import io, json, os, sys, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

TMP = sys.argv[1]
ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'tex')
GROUND = ['forest_leaves_03', 'rocky_terrain_02', 'leafy_grass', 'brown_mud_02', 'ganges_river_pebbles', 'coast_sand_01',
          'rocks_ground_02', 'rock_face_03', 'dark_rock_02', 'mossy_rock', 'withered_grass', 'brown_mud_leaves_01']
BARK = ['bark_brown_02', 'bark_willow', 'tree_bark_03', 'palm_tree_bark']
LEAF = ['LeafSet024', 'LeafSet026', 'LeafSet022', 'LeafSet023', 'Leaf003', 'LeafSet025', 'LeafSet019', 'LeafSet018']


def get(url, name):
    p = os.path.join(TMP, name)
    if not os.path.exists(p):
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=180) as r:
            data = r.read()
        with open(p, 'wb') as f:
            f.write(data)
    return p


def poly(job):
    name, res, out = job
    files = json.load(open(get(f'https://api.polyhaven.com/files/{name}', name + '.json')))
    pick = lambda *keys: next(files[k][res]['jpg']['url'] for k in keys if k in files)
    img = lambda url, tag: Image.open(get(url, f'{name}_{res}_{tag}.jpg'))
    col = img(pick('Diffuse', 'diffuse'), 'c').convert('RGB')
    nor = img(pick('nor_gl'), 'n').convert('RGB')
    arm = img(pick('arm'), 'a').convert('RGB') if 'arm' in files else None
    rough = arm.split()[1] if arm else img(pick('Rough', 'rough'), 'r').convert('L')
    ao = arm.split()[0] if arm else img(pick('AO'), 'ao').convert('L')
    dis = img(pick('Displacement'), 'd')
    if dis.mode.startswith('I'):
        dis = dis.point(lambda v: v / 256)
    dis = dis.convert('L')
    nx, ny, _ = nor.split()
    col.save(os.path.join(ROOT, out + '_c.jpg'), quality=88)
    Image.merge('RGB', (nx, ny, rough.resize(nor.size))).save(os.path.join(ROOT, out + '_n.jpg'), quality=88, subsampling=0)
    half = (nor.size[0] // 2, nor.size[1] // 2)
    d = dis.resize(half)
    Image.merge('RGB', (d, ao.resize(half), d)).save(os.path.join(ROOT, out + '_h.jpg'), quality=85, subsampling=0)
    return out, col.size


def leaf(name):
    z = zipfile.ZipFile(get(f'https://ambientcg.com/get?file={name}_1K-PNG.zip', name + '.zip'))
    find = lambda s: Image.open(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(s)))))
    col, op = find('Color.png').convert('RGB'), find('Opacity.png').convert('L')
    col.putalpha(op)
    col.save(os.path.join(ROOT, name + '.webp'), quality=90)
    return name, col.size


os.makedirs(TMP, exist_ok=True)
os.makedirs(ROOT, exist_ok=True)
jobs = [(n, '2k', f'g{i:02d}') for i, n in enumerate(GROUND)] + [(n, '1k', f'b{i}') for i, n in enumerate(BARK)]
with ThreadPoolExecutor(6) as ex:
    for r in ex.map(poly, jobs):
        print(*r)
    for r in ex.map(leaf, LEAF):
        print(*r)
