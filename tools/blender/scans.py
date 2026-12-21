"""Roches et bois mort : relevés Poly Haven ramenés à trois niveaux de détail, avec normales du relevé et occlusion.

blender -b --factory-startup --disable-autoexec --python tools/blender/scans.py -- <modèles (scratch/mod)> <dossier de travail>
Écrit scans.npz (maillages, 12 valeurs par sommet, axe Y vers le haut), scan_<k>.npy (couleur, normale, rugosité) et scans.json.
"""
import glob, json, os, sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

MOD, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
# nom, modèle, objets, triangles par niveau, rayon horizontal voulu (0 : taille réelle), carrelage (couche, case, côté)
SETS = [
    ('roc', 'boulder_01', ['boulder_01_LOD1'], (9000, 1600, 300), 1.0, (0, 0, 1)),
    ('roc', 'rock_moss_set_01', [f'rock_moss_set_01_rock0{i}' for i in range(1, 7)], (7000, 1500, 260), 1.0, (1, 0, 1)),
    ('roc', 'rock_moss_set_02', [f'rock_moss_set_02_rock{i:02d}' for i in range(7, 14)], (5000, 1200, 220), 1.0, (2, 0, 1)),
    ('tronc', 'dead_tree_trunk_02', ['dead_tree_trunk_02_LOD1'], (14000, 2600, 420), 0, (3, 0, 1)),
    ('tronc', 'dead_tree_trunk', ['dead_tree_trunk'], (9000, 1500, 220), 0, (4, 0, 1)),
    ('souche', 'tree_stump_01', ['tree_stump_01'], (9000, 1800, 300), 0, (5, 0, 1)),
    ('souche', 'tree_stump_02', ['tree_stump_02'], (9000, 1800, 300), 0, (6, 0, 1)),
    ('talus', 'root_cluster_01', ['root_cluster_01'], (16000, 3000, 500), 0, (7, 0, 1)),
    ('galet', 'rock_07', ['rock_07_LOD0'], (1400, 260, 60), 1.0, (8, 0, 2)),
    ('galet', 'rock_09', ['rock_09_LOD0'], (1400, 260, 60), 1.0, (8, 1, 2)),
    ('ecorce', 'bark_debris_01', [f'bark_debris_01_{c}_LOD0' for c in 'abcd'], (1100, 260, 60), 0, (8, 2, 2)),
    ('branche', 'dry_branches_medium_01', [f'dry_branches_medium_01_{c}' for c in 'abc'], (1400, 400, 90), 0, (8, 3, 2)),
    ('paroi', 'rock_face_01', ['rock_face_01'], (16000, 3200, 600), 0, (9, 0, 1)),
    ('paroi', 'rock_face_02', ['rock_face_02'], (16000, 3200, 600), 0, (10, 0, 1)),
]
rng = np.random.default_rng(3); u = rng.random((40, 2)); RAYS = np.c_[np.sqrt(u[:, :1]) * np.c_[np.cos(6.2832 * u[:, 1]), np.sin(6.2832 * u[:, 1])], np.sqrt(1 - u[:, 0])]
mesh, info, count, tiles = {}, {}, {}, {}


def pixels(path, side):
    im = bpy.data.images.load(path); im.colorspace_settings.name = 'Non-Color'; w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1, :, :3]
    k = w // side; return a.reshape(h // k, k, w // k, k, 3).mean((1, 3)) if k > 1 else a


def arrays(me):
    me.calc_loop_triangles(); n = len(me.loops); co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); no = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('normal', no)
    li = np.empty(n, 'i4'); me.loops.foreach_get('vertex_index', li); uv = np.empty(n * 2, 'f4'); me.uv_layers[0].data.foreach_get('uv', uv); tl = np.empty(len(me.loop_triangles) * 3, 'i4'); me.loop_triangles.foreach_get('loops', tl)
    return co.reshape(-1, 3), no.reshape(-1, 3), li, uv.reshape(-1, 2), tl


for kind, model, objs, tris, rad, (layer, cell, div) in SETS:
    d = f'{os.path.abspath(MOD)}/{model}'; bpy.ops.wm.open_mainfile(filepath=glob.glob(d + '/*.blend')[0], use_scripts=False, load_ui=False); S = 2048 // div
    tex = lambda q: pixels(glob.glob(f'{d}/textures/*_{q}_2k.*')[0], S); c, n, r = tex('diff'), tex('nor_gl'), tex('rough')[..., :1]; tiles.setdefault(layer, np.zeros((2048, 2048, 7), 'u1'))[cell // div * S:cell // div * S + S, cell % div * S:cell % div * S + S] = (np.clip(np.dstack([c, n, r]), 0, 1) * 255 + 0.5).astype('u1')
    for name in objs:
        o = bpy.data.objects[name]; src = o.data.copy(); src.transform(o.matrix_world.to_3x3().to_4x4()); co, no, *_ = arrays(src); lo, hi = co.min(0), co.max(0); mid = np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]); sc = 1 / (max(hi[0] - lo[0], hi[1] - lo[1]) / 2) if rad else 1.0
        kd = KDTree(len(co)); [kd.insert(p, i) for i, p in enumerate(co)]; kd.balance(); v = count.get(kind, 0); count[kind] = v + 1
        base = bpy.data.objects.new('tmp', src); bpy.context.scene.collection.objects.link(base); dg = bpy.context.evaluated_depsgraph_get(); src.calc_loop_triangles(); full = len(src.loop_triangles); bvh = None
        for q, t in enumerate(tris):
            base.modifiers.clear(); m = base.modifiers.new('d', 'DECIMATE'); m.ratio = min(1.0, t / full); m.use_collapse_triangulate = True; dg.update(); me = bpy.data.meshes.new_from_object(base.evaluated_get(dg)); P, _, li, uv, tl = arrays(me)
            N = np.array([no[kd.find(p)[1]] for p in P])
            if bvh is None: bvh = BVHTree.FromPolygons([Vector(p) for p in P], li[tl].reshape(-1, 3).tolist()); size = float((hi - lo).max())
            ao = np.empty(len(P))
            for i, (p, w) in enumerate(zip(P, N)):
                a = np.cross(w, (1, 0, 0) if abs(w[0]) < 0.8 else (0, 1, 0)); a /= np.linalg.norm(a); b = np.cross(w, a); D = RAYS @ np.stack([a, b, w]); h = 0.0; s = Vector(p + w * size * 0.004)
                for e in D:
                    if e[2] < 0 and s[2] + e[2] * size * 0.5 < lo[2]: h += 0.7; continue  # le sol cache aussi
                    if bvh.ray_cast(s, Vector(e), size * 0.5)[0] is not None: h += 1
                ao[i] = 1 - h / len(D)
            uq = np.c_[li, np.round(uv * 8192).astype('i4')]; _, first, inv = np.unique(uq, axis=0, return_index=True, return_inverse=True); vi = li[first]; X = (P[vi] - mid) * sc; W = N[vi]; T = uv[first]
            V = np.c_[X[:, 0], X[:, 2], -X[:, 1], W[:, 0], W[:, 2], -W[:, 1], (T[:, 0] + cell % div) / div, (1 - T[:, 1] + cell // div) / div, np.full(len(vi), layer), np.zeros(len(vi)), np.zeros(len(vi)), 0.25 + 0.75 * ao[vi] ** 0.8]
            mesh[f'{kind}_{v}_{q}_v'] = V.astype('f4'); mesh[f'{kind}_{v}_{q}_i'] = inv.ravel()[tl].astype('u4')
        info[f'{kind}_{v}'] = dict(model=model, dim=[round(float(x), 2) for x in (hi - lo) * sc]); print('RELEVE', kind, v, name, info[f'{kind}_{v}']['dim'], [len(mesh[f'{kind}_{v}_{q}_i']) // 3 for q in range(3)], flush=True); bpy.data.objects.remove(base)
np.savez(f'{OUT}/scans.npz', **mesh); [np.save(f'{OUT}/scan_{k}.npy', a) for k, a in tiles.items()]; json.dump(dict(n=len(tiles), m=info), open(f'{OUT}/scans.json', 'w'))
