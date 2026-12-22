"""Référence Cycles d'une vue exportée par tools/export_view.mjs, avec les maillages et planches de assets/flore.
blender -b --factory-startup --python tools/blender/ref.py -- <dossier de la vue> <planches png> <sol.jpg> <sortie.exr> [échantillons] [largeur] [indirect]
Avec « indirect » : écrit aussi <sortie>_ind.npy, lumière diffuse reçue hors soleil direct (ciel + rebonds du soleil) divisée par pi, sans l'albédo."""
import gzip, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import *
from mathutils import Matrix, Quaternion, Vector
a = sys.argv[sys.argv.index('--') + 1:]; D, PK, GR, OUT = a[:4]; spp = int(a[4]) if len(a) > 4 else 96; W = int(a[5]) if len(a) > 5 else 1600
V = json.load(open(D + '/vue.json')); E = np.array(V['E']).reshape(-1, 4); LIB = os.path.join(os.path.dirname(__file__), '../../assets/flore/'); man = json.load(open(LIB + 'flore.json')); BIN = gzip.open(LIB + 'flore.bin.gz').read()
sc = reset(w=W, h=W * 9 // 16, spp=spp); sc.cycles.use_denoising = True; sc.cycles.max_bounces = 10; sc.cycles.diffuse_bounces = 6; sc.cycles.transmission_bounces = 6


def lib(name):
    m = man['m'][name]; o, n = m['v'], m['n']; P = np.frombuffer(BIN, 'f4', n * 3, o).reshape(-1, 3); o += n * 12; N = np.frombuffer(BIN, 'i1', n * 4, o).reshape(-1, 4) / 127; o += n * 4; uv = np.frombuffer(BIN, 'f2', n * 2, o).reshape(-1, 2).astype('f4'); o += n * 4; A = np.frombuffer(BIN, 'u1', n * 4, o).reshape(-1, 4)
    I = np.frombuffer(BIN, 'u2' if m['s'] else 'u4', m['k'], m['i']).astype('i4'); return np.c_[P, N[:, :3], uv, A[:, 0], N[:, 3], A[:, 1] / 255 * 1.2, A[:, 2] / 255].astype('f4'), I


NB = man['nl'] + 7; MS = []
for k in range(man['n']):
    if k < NB: MS.append(leaf_material(PK, k))
    else:
        N = Nodes(f'ec{k}'); A = N.n('TexImage', image=image(f'{PK}/leafA_{k}.png')); B = N.n('TexImage', image=image(f'{PK}/leafB_{k}.png', False)); s = N.n('SeparateColor'); N.l(B.outputs[0], s.inputs[0]); c = N.n('CombineColor'); N.l(s.outputs[0], c.inputs[0]); N.l(s.outputs[1], c.inputs[1]); c.inputs[2].default_value = 1; nm = N.n('NormalMap', uv_map='uv'); N.l(c.outputs[0], nm.inputs['Color']); d = N.n('BsdfPrincipled'); N.l(A.outputs[0], d.inputs[0]); N.l(s.outputs[2], d.inputs['Roughness']); N.l(nm.outputs[0], d.inputs['Normal']); o = N.n('OutputMaterial'); N.l(d.outputs[0], o.inputs[0]); MS.append(N.m)
cache = {}


def full(name):
    """Maillage prêt à instancier ; un arbre de près reçoit ses vrais rameaux."""
    if name in cache: return cache[name]
    P, I = lib(name); Vs, Is, b = [P], [I], len(P); key = name[1:-2]
    if name[0] == 't' and name[1].isdigit() and name.endswith('_0') and key in man['tw']:
        q = man['tw'][key]; T = np.frombuffer(BIN, 'f4', q['n'] * 12, q['o']).reshape(-1, 12); kind = q['k']
        for v in range(4):
            tv, ti = lib(f'tw_{kind}_{v}'); t = T[np.floor(T[:, 10]) == v]
            if not len(t): continue
            Q = t[:, 4:8]; x, w = Q[:, None, :3], Q[:, None, 3:]; rot = lambda p: p + 2 * np.cross(x, np.cross(x, p) + w * p)
            R = np.repeat(tv[None], len(t), 0).copy(); R[..., :3] = rot(R[..., :3]) * t[:, None, 3:4] + t[:, None, :3]; R[..., 3:6] = rot(R[..., 3:6]); Vs.append(R.reshape(-1, 12)); Is.append((ti[None] + np.arange(len(t))[:, None] * len(tv)).ravel() + b); b += len(t) * len(tv)
    P, I = np.concatenate(Vs), np.concatenate(Is); cache[name] = mesh(name, P, I.astype('i4'), MS, P[I[::3], 8].astype(int)); return cache[name]


C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))); Ci = C.inverted(); cnt = 0; col = sc.collection; eye = np.array(V['eye'])
nr = V['near']; HN = np.array(nr['a']).reshape(nr['n'], nr['n'])
for name, l in V['L'].items():
    q = np.array(l['q']).reshape(-1, 8); z = q[:, 6]; q = q[np.where(z > 0, z >= 0.5, -z < 0.5)]; tree = name[0] == 't' and name[1].isdigit()
    if l['n'] > l['cap']: print('PLAFOND', name, l['n'], l['cap'])
    for r in q:
        x, y, zz, s, yaw, _, _, sd = r
        c_, s_ = math.cos(yaw), math.sin(yaw); M = Matrix(((c_, 0, -s_, 0), (0, 1, 0, 0), (s_, 0, c_, 0), (0, 0, 0, 1)))
        if tree:
            f = lambda k: (sd * k) % 1; an = sd * 251.3; hy = 0.84 + 0.36 * f(31.7); M = Matrix(((1, hy * 0.085 * math.cos(an) * f(17.3), 0, 0), (0, hy, 0, 0), (0, hy * 0.085 * math.sin(an) * f(17.3), 1, 0), (0, 0, 0, 1))) @ M
        o = bpy.data.objects.new(name, full(name)); o.matrix_world = Matrix.Translation(C @ Vector((x, y, zz))) @ C @ M @ Matrix.Scale(s, 4) @ Ci; col.objects.link(o); cnt += 1
print('OBJETS', cnt, len(cache), flush=True)


def ground(g, mat, hole=None):
    n, s = g['n'], g['s']; H = np.array(g['a']).reshape(n, n); X, Z = np.meshgrid(g['x'] + np.arange(n) * s, g['z'] + np.arange(n) * s); H = H - (0.4 if hole else 0); P = np.c_[X.ravel(), H.ravel(), Z.ravel()]; i = np.arange(n * n).reshape(n, n); q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 6)
    if hole: c = P[q[:, 0]]; q = q[~((np.abs(c[:, 0] - hole[0]) < hole[2]) & (np.abs(c[:, 2] - hole[1]) < hole[2]))]
    NN = np.dstack([-np.gradient(H, s, axis=1), np.ones_like(H), -np.gradient(H, s, axis=0)]).reshape(-1, 3); NN /= np.linalg.norm(NN, axis=1, keepdims=True); VV = np.c_[P, NN, P[:, 0] / 2.2, P[:, 2] / 2.2, np.zeros((len(P), 4))]; add(mesh('sol', VV, q.ravel().astype('i4'), [mat], np.zeros(len(q) * 2, 'i4')))


N = Nodes('sol'); t = N.n('TexImage', image=image(GR)); d = N.n('BsdfPrincipled'); N.l(t.outputs[0], d.inputs[0]); d.inputs['Roughness'].default_value = 0.95; o = N.n('OutputMaterial'); N.l(d.outputs[0], o.inputs[0])
ground(nr, N.m); half = nr['n'] * nr['s'] / 2; ground(V['far'], N.m, (nr['x'] + half, nr['z'] + half, half - 5))
w = sc.world; w.use_nodes = True; nt = w.node_tree; nt.nodes.clear(); g = nt.nodes.new('ShaderNodeTexCoord'); s = nt.nodes.new('ShaderNodeSeparateXYZ'); r = nt.nodes.new('ShaderNodeValToRGB'); bg = nt.nodes.new('ShaderNodeBackground'); ou = nt.nodes.new('ShaderNodeOutputWorld'); nt.links.new(g.outputs['Generated'], s.inputs[0]); nt.links.new(s.outputs[2], r.inputs[0]); nt.links.new(r.outputs[0], bg.inputs[0]); nt.links.new(bg.outputs[0], ou.inputs[0])
r.color_ramp.elements[0].color = (*E[30, :3], 1); r.color_ramp.elements[1].color = (*E[29, :3], 1)
L, K = E[25, :3], E[26, :3]; su = bpy.data.objects.new('soleil', bpy.data.lights.new('soleil', 'SUN')); m = float(K.max()); su.data.energy = m; su.data.color = K / m; su.data.angle = 0.0093; su.matrix_world = Vector((L[0], -L[2], L[1])).to_track_quat('Z', 'Y').to_matrix().to_4x4(); col.objects.link(su)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.sensor_fit = 'VERTICAL'; cam.data.angle = math.radians(68); cam.data.clip_start = 0.05; cam.data.clip_end = 3000; qx, qy, qz, qw = V['quat']; cam.matrix_world = Matrix.Translation(C @ Vector(V['eye'])) @ C @ Quaternion((qw, qx, qy, qz)).to_matrix().to_4x4(); col.objects.link(cam); sc.camera = cam
sc.view_settings.view_transform = 'Raw'


def shot(path, layers=False):
    s = sc.render.image_settings
    if layers: s.media_type = 'MULTI_LAYER_IMAGE'
    s.file_format = 'OPEN_EXR_MULTILAYER' if layers else 'OPEN_EXR'; s.color_depth = '32' if layers else '16'; sc.render.filepath = os.path.abspath(path); bpy.ops.render.render(write_still=True)
    import OpenImageIO as oiio
    f = oiio.ImageInput.open(sc.render.filepath); D = {}; k = 0
    while f.seek_subimage(k, 0):
        sp = f.spec(); q = np.asarray(f.read_image(k, 0, 0, sp.nchannels, 'float')).reshape(sp.height, sp.width, -1); D.update({n: q[..., i] for i, n in enumerate(sp.channelnames)}); k += 1
    f.close(); get = lambda end: np.dstack([next(v for n, v in D.items() if n.endswith(end + '.' + c)) for c in 'RGB'])
    return get if layers else np.dstack([D[c] for c in 'RGB'])


if len(a) > 6 and a[6] == 'indirect':
    vl = sc.view_layers[0]; vl.use_pass_diffuse_direct = vl.use_pass_diffuse_indirect = vl.use_pass_diffuse_color = True; sc.cycles.use_denoising = False
    bg.inputs[1].default_value = 0; g = shot(OUT[:-4] + '_soleil.exr', True); so = g('Diffuse Indirect'); al = g('Diffuse Color')
    bg.inputs[1].default_value = 1; su.hide_render = True; g = shot(OUT[:-4] + '_ciel.exr', True); ci = g('Diffuse Direct') + g('Diffuse Indirect')
    np.save(OUT[:-4] + '_ind.npy', np.stack([so, ci, al]).astype('f4'))
else: np.save(OUT[:-4] + '.npy', shot(OUT).astype('f2'))
