"""Outils Blender partagés : lecture de flora.npz, matériaux, maillages."""
import json, math, os
import bpy
import numpy as np


def reset(engine='CYCLES', w=1024, h=1024, spp=64):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = engine; sc.render.resolution_x, sc.render.resolution_y = w, h
    if engine == 'CYCLES':
        pr = bpy.context.preferences.addons['cycles'].preferences
        for t in ('HIP', 'OPTIX', 'CUDA'):
            try:
                pr.compute_device_type = t; pr.get_devices()
                if any(d.type == t for d in pr.devices):
                    for d in pr.devices: d.use = d.type == t
                    sc.cycles.device = 'GPU'; break
            except TypeError: pass
        sc.cycles.samples = spp; sc.cycles.use_denoising = False; sc.cycles.transparent_max_bounces = 64
    sc.world = bpy.data.worlds.new('W'); return sc


def image(path, srgb=True):
    im = bpy.data.images.load(os.path.abspath(path), check_existing=True); im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'; return im


def mesh(name, V, I, mats=(), slot=None):
    """V : sommets à 12 valeurs (position, normale, uv, couche, feuille, souplesse, occlusion), axe Y vers le haut."""
    me = bpy.data.meshes.new(name); n, t = len(V), len(I) // 3
    me.vertices.add(n); me.loops.add(t * 3); me.polygons.add(t); P = np.c_[V[:, 0], -V[:, 2], V[:, 1]]; me.vertices.foreach_set('co', P.astype('f4').ravel())
    me.loops.foreach_set('vertex_index', I.astype('i4')); me.polygons.foreach_set('loop_start', np.arange(t, dtype='i4') * 3); me.polygons.foreach_set('loop_total', np.full(t, 3, 'i4'))
    uv = me.uv_layers.new(name='uv'); uv.data.foreach_set('uv', np.c_[V[I, 6], 1 - V[I, 7]].astype('f4').ravel())
    for m in mats: me.materials.append(m)
    if slot is not None: me.polygons.foreach_set('material_index', slot.astype('i4'))
    me.polygons.foreach_set('use_smooth', np.ones(t, bool)); me.update(); me.validate()
    N = np.c_[V[:, 3], -V[:, 5], V[:, 4]]; me.normals_split_custom_set_from_vertices(N.astype('f4')); return me


def add(me, name=None, M=None):
    o = bpy.data.objects.new(name or me.name, me); bpy.context.scene.collection.objects.link(o)
    if M is not None: o.matrix_world = M
    return o


class Nodes:
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.t.nodes.clear()
    def n(s, type, **k):
        q = s.t.nodes.new('ShaderNode' + type)
        for a, v in k.items(): setattr(q, a, v)
        return q
    def l(s, a, b): s.t.links.new(a, b)
    def math(s, op, a, b=None):
        q = s.n('Math', operation=op)
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: s.l(v, q.inputs[i])
        return q.outputs[0]


def leaf_material(D, k, mode='pbr', gain=1.0):
    """mode pbr : feuille translucide ; color, normal, data : valeurs brutes pour la cuisson."""
    N = Nodes(f'{mode}{k}'); a = N.n('TexImage', image=image(f'{D}/leafA_{k}.png')); b = N.n('TexImage', image=image(f'{D}/leafB_{k}.png', False)); sep = N.n('SeparateColor'); N.l(b.outputs[0], sep.inputs[0]); cut = N.math('GREATER_THAN', a.outputs[1], 0.45)
    cmb = N.n('CombineColor'); N.l(sep.outputs[0], cmb.inputs[0]); N.l(sep.outputs[1], cmb.inputs[1]); cmb.inputs[2].default_value = 1; nm = N.n('NormalMap', uv_map='uv'); N.l(cmb.outputs[0], nm.inputs['Color'])
    if mode == 'pbr':
        d = N.n('BsdfPrincipled'); N.l(a.outputs[0], d.inputs['Base Color']); N.l(sep.outputs[2], d.inputs['Roughness']); N.l(nm.outputs[0], d.inputs['Normal']); d.inputs['Specular IOR Level'].default_value = 0.4
        tr = N.n('BsdfTranslucent'); mx = N.n('MixRGB', blend_type='MULTIPLY'); mx.inputs[0].default_value = 1; N.l(a.outputs[0], mx.inputs[1]); mx.inputs[2].default_value = (1.5, 1.6, 0.6, 1); N.l(mx.outputs[0], tr.inputs[0]); ms = N.n('MixShader'); ms.inputs[0].default_value = 0.42; N.l(d.outputs[0], ms.inputs[1]); N.l(tr.outputs[0], ms.inputs[2]); surf = ms.outputs[0]
    else: surf = raw(N, mode, a, b, sep, nm)
    tp = N.n('BsdfTransparent'); mix = N.n('MixShader'); N.l(cut, mix.inputs[0]); N.l(tp.outputs[0], mix.inputs[1]); N.l(surf, mix.inputs[2]); o = N.n('OutputMaterial'); N.l(mix.outputs[0], o.inputs[0]); return N.m


def raw(N, mode, a, b, sep, nm):
    e = N.n('Emission')
    if mode == 'color': N.l(a.outputs[0], e.inputs[0])
    elif mode == 'normal':  # normale tournée vers l'observateur, dans le repère de la caméra (X, Z monde -> x, y)
        g = N.n('NewGeometry'); s = N.n('SeparateXYZ'); N.l(nm.outputs[0], s.inputs[0]); fl = N.math('SUBTRACT', N.math('MULTIPLY', N.math('LESS_THAN', s.outputs[1], 0.0), 2.0), 1.0)
        cb = N.n('CombineColor')
        for i, q in enumerate((s.outputs[0], s.outputs[2])): N.l(N.math('ADD', N.math('MULTIPLY', N.math('MULTIPLY', q, fl), 0.5), 0.5), cb.inputs[i])
        N.l(cb.outputs[0], e.inputs[0])
    else:
        ao = N.n('AmbientOcclusion', samples=16); ao.inputs['Distance'].default_value = 0.25; cb = N.n('CombineColor')
        if sep: N.l(sep.outputs[2], cb.inputs[0]); N.l(b.outputs[1], cb.inputs[1])
        else: cb.inputs[0].default_value = 0.85; cb.inputs[1].default_value = 0.0
        N.l(ao.outputs[1], cb.inputs[2]); N.l(cb.outputs[0], e.inputs[0])
    return e.outputs[0]


def bark_material(D, f, mode='pbr', name=''):
    """f : préfixe des textures d'écorce (couleur, normale + rugosité)."""
    N = Nodes(f'{mode}bark{name}'); a = N.n('TexImage', image=image(f + '_c.png')); b = N.n('TexImage', image=image(f + '_n.png', False)); sep = N.n('SeparateColor'); N.l(b.outputs[0], sep.inputs[0]); cmb = N.n('CombineColor'); N.l(sep.outputs[0], cmb.inputs[0]); N.l(sep.outputs[1], cmb.inputs[1]); cmb.inputs[2].default_value = 1; nm = N.n('NormalMap', uv_map='uv'); N.l(cmb.outputs[0], nm.inputs['Color'])
    if mode == 'pbr': d = N.n('BsdfPrincipled'); N.l(a.outputs[0], d.inputs['Base Color']); N.l(sep.outputs[2], d.inputs['Roughness']); N.l(nm.outputs[0], d.inputs['Normal']); s = d.outputs[0]
    else: s = raw(N, mode, a, b, None, nm)
    o = N.n('OutputMaterial'); N.l(s, o.inputs[0]); return N.m


def expand(V, I, T):
    """Rameau (V, I) recopié selon les lignes T (position 3, direction 3, face 3, échelle, ...) d'un arbre."""
    n = len(T); y = T[:, 3:6] / np.linalg.norm(T[:, 3:6], axis=1, keepdims=True); z = T[:, 6:9]; z = z - y * (z * y).sum(1, keepdims=True); z /= np.linalg.norm(z, axis=1, keepdims=True); x = np.cross(y, z)
    R = np.stack([x, y, z], 1); P = np.einsum('vk,tkc->tvc', V[:, :3], R) * T[:, None, 9:10] + T[:, None, :3]; N = np.einsum('vk,tkc->tvc', V[:, 3:6], R)
    O = np.concatenate([P, N, np.broadcast_to(V[None, :, 6:], (n, len(V), 6))], 2).reshape(-1, 12); return O, (I[None] + np.arange(n)[:, None] * len(V)).ravel()
