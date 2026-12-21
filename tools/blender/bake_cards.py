"""Cuit les rameaux et les arbustes en cartes orthographiques (couleur + alpha, normale, rugosité, translucidité).

blender -b --factory-startup --python tools/blender/bake_cards.py -- <dossier de travail>
Écrit cards/<n>_{color,normal,data}.png et cards.json (cadre de chaque carte, en mètres).
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

D = sys.argv[sys.argv.index('--') + 1]
S = 1024
Z = np.load(f'{D}/flora.npz'); NL = json.load(open(f'{D}/leaves.json'))['n']; os.makedirs(f'{D}/cards', exist_ok=True)
LIST = [f'twig_{k}_{v}' for k in ('pal', 'jac', 'per', 'wil', 'isl', 'ovl') for v in range(4)] + [f'plant_buisson_{v}' for v in range(4)]
sc = reset(w=S, h=S, spp=64); sc.render.film_transparent = True; sc.cycles.max_bounces = 0; sc.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'; sc.render.image_settings.color_mode = 'RGBA'
MAT = {m: [leaf_material(D, k, m) for k in range(NL)] + [bark_material(D, f'{D}/bark_{k}', m, str(k)) for k in range(6)] for m in ('color', 'normal', 'data')}
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.rotation_euler = (math.pi / 2, 0, 0); out = []
for n, name in enumerate(LIST):
    V, I = Z[name + '_v'], Z[name + '_i']; l = V[I[::3], 8].astype(int); me = mesh(name, V, I, MAT['color'], np.where(l < NL, l, l - 7)); o = add(me); lo, hi = V[:, :3].min(0), V[:, :3].max(0); lo[1] = max(lo[1], 0) if name[0] == 'p' else lo[1]
    s = float(max(hi[0] - lo[0], hi[1] - lo[1]) * 1.03); x, y = float(lo[0] + hi[0]) / 2, float(lo[1] + hi[1]) / 2; cam.location = (x, -20, y); cam.data.ortho_scale = s; cam.data.clip_end = 50; out.append(dict(n=name, x=x, y=y, s=s, b=[float(lo[0]), float(lo[1]), float(hi[0]), float(hi[1])], z=float(np.average(V[:, 2]))))
    for m in MAT:
        for i in range(len(me.materials)): me.materials[i] = MAT[m][i]
        sc.view_settings.view_transform = 'Standard' if m == 'color' else 'Raw'; sc.render.filepath = os.path.abspath(f'{D}/cards/{n}_{m}.png'); bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(o)
json.dump(out, open(f'{D}/cards.json', 'w'))
