"""Construit la flore de Velunor : rameaux feuille par feuille, squelettes d'arbres, plantes basses.

python tools/blender/flora_gen.py <dossier de travail>
Lit leaves.json, écrit flora.npz (rameaux et plantes en maillages, arbres en squelettes). Tout est tiré d'une graine fixe.
Sommet : position 3, normale 3, uv 2, couche, feuille (0/1), souplesse, occlusion.
"""
import json, math, os, sys
import numpy as np
from scipy.spatial import cKDTree

DIR = sys.argv[1]
LV = json.load(open(os.path.join(DIR, 'leaves.json')))
NL = LV['n']                     # couches de feuilles ; ensuite les rameaux cuits, puis les écorces
CARDS = 7                        # couches de rameaux cuits (2 x 2 par couche)
BARK = {'brun': 0, 'saule': 1, 'clair': 2, 'palme': 3, 'fendu': 4, 'gris': 5}
bark = lambda n: NL + CARDS + BARK[n]
UP = np.array([0.0, 1.0, 0.0])
A = lambda *v: np.array(v, float)
unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def rot(v, ax, a):
    ax = unit(ax)
    return v * math.cos(a) + np.cross(ax, v) * math.sin(a) + ax * np.dot(ax, v) * (1 - math.cos(a))


def rdir(R, up=0.0, k=0.9):
    a = R.random() * 6.283
    return unit(A(math.cos(a), up + (R.random() - 0.5) * k, math.sin(a)))


class Mesh:
    def __init__(s, lod=0):
        s.v, s.i, s.lod, s.c = [], [], lod, 0

    def tube(s, P, r, seg, layer, rep=1.0, vs=0.5, flex=None, ao=1.0, v0=0.0):
        P = np.asarray(P, float); r = np.broadcast_to(r, len(P))
        if s.lod:
            if r.max() < 0.003 * s.lod: return
            k = np.unique(np.r_[0:len(P):s.lod + 1, len(P) - 1]); P, r, flex, seg = P[k], r[k], None if flex is None else np.asarray(flex)[k], max(3, seg // (s.lod + 1))
        n = len(P); r = np.broadcast_to(r, n); st = len(s.v); T = unit(np.gradient(P, axis=0)); N = np.cross(T[0], UP if abs(T[0][1]) < 0.9 else A(1, 0, 0)); L = v0
        for k in range(n):
            N = unit(N - T[k] * N.dot(T[k])); B = np.cross(T[k], N)
            if k: L += np.linalg.norm(P[k] - P[k - 1])
            for j in range(seg + 1):
                g = j / seg * 2 * math.pi; q = N * math.cos(g) + B * math.sin(g)
                s.v.append([*(P[k] + q * r[k]), *q, j / seg * rep, L * vs, layer, 0, 0 if flex is None else flex[k], ao])
        for k in range(n - 1):
            for j in range(seg):
                a = st + k * (seg + 1) + j; s.i += [a, a + 1, a + seg + 1, a + 1, a + seg + 2, a + seg + 1]

    def leaf(s, fam, k, o, d, n, L, w=1.0, curl=0.5, fold=0.25, twist=0.0, seg=2, flex=(0, 0.02), ao=1.0, wave=0.0):
        """Limbe : part de o vers d, face n ; curl = angle total de retombée, fold = pli de la nervure."""
        s.c += 1
        if s.lod:  # niveau lointain : une feuille sur deux, plus large, moins de sommets
            if s.c % (s.lod + 1) and fam != 'fer': return
            L, w, seg = L * (1.0 if fam == 'fer' else 1.15 + 0.1 * s.lod), w * (1.0 if fam == 'fer' else 1.35 + 0.2 * s.lod), max(1, seg // (s.lod + 1))
        m = LV['f'][fam][k % len(LV['f'][fam])]; u0, v0, u1, v1 = m['r']; d = unit(d); n = unit(n - d * n.dot(d)); side = np.cross(d, n); st = len(s.v)
        if m['c']:  # feuille rayonnante : centre + couronne, bords retombants
            s.v.append([*o, *n, (u0 + u1) / 2, (v0 + v1) / 2, m['l'], 1, flex[0], ao]); K = 5 if s.lod else 7
            for ring, rr in ((1, 0.5), (2, 1.0)):
                for j in range(K):
                    g = j / K * 2 * math.pi; q = d * math.cos(g) + side * math.sin(g); h = -curl * 0.55 * rr * rr + 0.10 * math.sin(g * 3 + k) * rr; e = 1.06 * rr
                    s.v.append([*(o + (q * e + n * h) * L * 0.5), *unit(n + q * curl * rr), (u0 + u1) / 2 + math.sin(g) * e * (u1 - u0) / 2, (v0 + v1) / 2 - math.cos(g) * e * (v1 - v0) / 2, m['l'], 1, flex[0] + (flex[1] - flex[0]) * rr, ao])
            for j in range(K):
                a, b = st + 1 + j, st + 1 + (j + 1) % K; s.i += [st, b, a, a, b, a + K, b, b + K, a + K]
            return
        W = L * m['w'] * w; p = np.array(o, float); D, N2 = d, n
        for j in range(seg + 1):
            t = j / seg
            if j:
                a = -curl / seg; D = rot(D, side, a); N2 = rot(N2, side, a); p = p + D * L / seg
            S2 = rot(side, D, twist * t); Nn = rot(N2, D, twist * t); f = fold * math.sin(math.pi * min(1, 0.15 + t))
            for i in (-1, 0, 1):
                q = p + S2 * i * W / 2 * math.cos(f) + Nn * (abs(i) * W / 2 * math.sin(f) + wave * L * i * math.sin(t * 7 + k))
                s.v.append([*q, *unit(Nn - S2 * i * math.sin(f) * 0.9), (u0 + u1) / 2 + i * (u1 - u0) / 2, v1 + (v0 - v1) * t, m['l'], 1, flex[0] + (flex[1] - flex[0]) * t, ao])
        for j in range(seg):
            for i in range(2):
                a = st + j * 3 + i; s.i += [a, a + 1, a + 3, a + 1, a + 4, a + 3]

    def out(s):
        return np.array(s.v, np.float32).reshape(-1, 12), np.array(s.i, np.uint32)


# ------------------------------------------------------------------ rameaux : axe +y, face +z, longueur 1 = mètres réels
def bow(R, L, n=6, k=0.12, z=-0.10):
    a, b = (R.random(2) - 0.5) * 2 * k; t = np.linspace(0, 1, n)
    return np.c_[L * a * np.sin(t * 2.6) * t, L * t * (1 - 0.06 * t), L * (z * t * t + b * 0.4 * np.sin(t * 5))]


def twig(kind, v):
    R = np.random.default_rng(1000 + 37 * v + sum(map(ord, kind))); m = Mesh(); L = {'pal': 0.80, 'jac': 0.75, 'per': 0.62, 'wil': 0.62, 'isl': 0.85, 'ovl': 0.7}[kind]
    ax = bow(R, L); n = len(ax); lay = bark({'pal': 'gris', 'jac': 'fendu', 'per': 'saule', 'wil': 'gris', 'isl': 'saule', 'ovl': 'saule'}[kind]); fx = lambda t: 0.02 + 0.03 * t
    m.tube(ax, np.linspace(0.011, 0.004, n), 4, lay, vs=2, flex=fx(np.linspace(0, 1, n)))
    P = lambda t: np.array([np.interp(t, np.linspace(0, 1, n), ax[:, c]) for c in range(3)]); axes = [(P, 1.0, 0)]
    for b in range({'pal': 2, 'jac': 1, 'per': 5, 'wil': 4, 'isl': 3, 'ovl': 4}[kind]):  # brindilles secondaires
        t0 = 0.18 + 0.6 * R.random(); sd = 1 if b & 1 else -1; o = P(t0); l = L * (0.35 + 0.3 * R.random()) * (1.1 - 0.5 * t0); e = o + A(sd * l * 0.72, l * 0.68, (R.random() - 0.4) * l * 0.5); md = (o + e) / 2 + A(sd * 0.02, -0.03 * l, 0)
        q = np.array([o, md, e]); m.tube(q, [0.006, 0.0045, 0.003], 3, lay, vs=2, flex=[fx(t0), 0.05, 0.06]); axes.append((lambda t, q=q: np.array([np.interp(t, [0, 0.5, 1], q[:, c]) for c in range(3)]), l / L, 1))
    def stalk(o, e, r=0.0022):
        m.tube([o, (o + e) / 2 + A(0, 0.01, 0), e], [r * 1.3, r, r * 0.9], 3, lay, vs=2, flex=[0.04, 0.05, 0.06])
    N = 0
    for Q, k, sub in axes:
        cnt = {'pal': 7, 'jac': 7, 'per': 9, 'wil': 13, 'isl': 9, 'ovl': 11}[kind]; cnt = max(3, round(cnt * (1 if not sub else 0.62)))
        for i in range(cnt):
            t = (0.30 + 0.70 * (i + 0.5) / cnt) if not sub else (0.25 + 0.75 * (i + 0.6) / cnt); t = min(1, t); o = Q(t); tan = unit(Q(min(1, t + 0.05)) - Q(max(0, t - 0.05))); a = i * 2.4 + R.random() * 0.7; N += 1; j = R.integers(99)
            sd = 1 if i & 1 else -1; tip = t > 0.93
            if kind == 'pal':
                d = unit(tan * (0.5 + 0.9 * t) + A(math.cos(a), 0.0, 0.75 * math.sin(a) + 0.35)); pl = 0.14 + 0.16 * R.random(); e = o + d * pl + A(0, 0, -0.02); stalk(o, e, 0.003); nn = unit(A(0, 0.25, 1) + d * 0.7 + rdir(R) * 0.25); m.leaf('pal', j, e, unit(d + A(0, 0, -0.5)), nn, 0.36 + 0.16 * R.random(), curl=0.45 + 0.5 * R.random(), flex=(0.06, 0.085), ao=0.75 + 0.25 * t)
            elif kind == 'jac':
                d = unit(tan * (0.55 if not tip else 2) + A(sd * 1.0, 0, 0.15 + 0.5 * (R.random() - 0.3))); m.leaf('jac', j, o, d, unit(A(0, 0, 1) + rdir(R) * 0.35), 0.42 + 0.16 * R.random(), curl=0.5 + 0.5 * R.random(), fold=0.12, seg=3, flex=(0.045, 0.09), ao=0.8 + 0.2 * t)
            elif kind == 'isl':
                d = unit(tan * (0.6 if not tip else 3) + A(sd, 0, 0.1 + 0.4 * (R.random() - 0.3))); e = o + d * 0.02; stalk(o, e); m.leaf('isl', j, e, d, unit(A(0, 0.1, 1) + rdir(R) * 0.45), 0.19 + 0.08 * R.random(), curl=0.4 + 0.7 * R.random(), fold=0.28, twist=(R.random() - 0.5) * 0.6, flex=(0.05, 0.075), ao=0.8 + 0.2 * t)
            else:
                f = {'per': 'per', 'wil': 'wil', 'ovl': 'ovl'}[kind]; l = {'per': 0.125, 'wil': 0.15, 'ovl': 0.12}[kind] * (0.7 + 0.5 * R.random()); d = unit(tan * (0.7 + 0.8 * t) + A(math.cos(a), 0, 0.8 * math.sin(a) + 0.25)); m.leaf(f, j, o, d, unit(A(0, 0.3, 0.9) + d * 0.5 + rdir(R) * 0.5), l, curl=0.3 + 0.6 * R.random(), fold=0.3, twist=(R.random() - 0.5) * 0.8, seg=1 if kind != 'wil' else 2, flex=(0.045, 0.065), ao=0.8 + 0.2 * t)
    return m


# ------------------------------------------------------------------ arbres : ramification par ordres
def grow(R, base, nT, c, rad, G, D):
    """Ramification par ordres (charpentières, branches, rameaux) : chaque axe ondule, ploie sous son poids puis se redresse, et porte ses latéraux en alternance."""
    P = [np.array(p, float) for p, _ in base]; par = [q for _, q in base]; W = unit(R.normal(size=(6, 3))) * 2.6; F = R.random(6) * 6.283; occ = {}; vx = D * 1.25; todo = []; c, rad = np.array(c), np.array(rad)
    def env(p):  # 1 au contour irrégulier du houppier
        q = (p - c) / rad; return np.linalg.norm(q) / (0.90 + 0.44 * np.sin(unit(q) @ W.T + F).sum() / 6 ** 0.5)
    def side(g, az, an):
        a = unit(np.cross(g, UP) + 1e-6); return unit(g * math.cos(an) + rot(a, g, az) * math.sin(an))
    y0, y1 = G['y']; top = P[nT - 1][1]; ks = [k for k in range(nT) if y0 <= P[k][1] <= top - 0.2]; n1 = G['n']; az = R.random() * 6.283
    for i in range(n1):  # charpentières : basses et étalées, hautes et dressées ; longueurs très inégales
        f = min(0.999, max(0, (i + R.uniform(-0.6, 0.6)) / n1)); k = ks[int(f ** 0.85 * len(ks))]; az += 2.4 + R.uniform(-0.7, 0.7); el = G['el'][0] + (G['el'][1] - G['el'][0]) * f + R.uniform(-0.25, 0.25)
        todo.append((k, A(math.cos(az) * math.cos(el), math.sin(el), math.sin(az) * math.cos(el)), G['L'] * (1.05 - 0.55 * f) * R.uniform(0.45, 1.15), 1))
    for i in range(G.get('tete', 3)): az += 2.1 + R.uniform(-0.4, 0.4); el = R.uniform(0.75, 1.3); todo.append((nT - 1, A(math.cos(az) * math.cos(el), math.sin(el), math.sin(az) * math.cos(el)), G['L'] * R.uniform(0.5, 0.85), 1))
    while todo:
        k, g, L, o = todo.pop(0); n = max(2, int(L / D)); wf = R.uniform(0.6, 1.6, 2) * D * 2.2; wp = R.random(2) * 6.283; am = {1: 0.30, 2: 0.36, 3: 0.40}.get(o, 0.4) * G.get('tors', 1); gap = R.uniform(0.3, 1.0) * G['pas'][min(o, 3) - 1]; a = R.random() * 6.283
        for i in range(n):
            t = (i + 1) / n; b = unit(np.cross(g, UP) + 1e-6); g = unit(g + (b * math.cos(i * wf[0] + wp[0]) + np.cross(b, g) * math.sin(i * wf[1] + wp[1])) * am * 0.45 + R.normal(size=3) * 0.10 + UP * G['mont'] * (t - G['ploi']) * (0.5 if o > 1 else 1))
            q = P[k] + g * D; e = env(q)
            if e > 1 and (o > 1 or i > 3) and R.random() < 0.6: break
            v = tuple((q // vx).astype(int))
            if o > 1 and occ.get(v, 0) >= 3: break
            occ[v] = occ.get(v, 0) + 1; P.append(q); par.append(k); k = len(P) - 1; gap -= D
            if gap <= 0 and t > G['nu'][min(o, 3) - 1] and o < G['o']:
                gap = G['pas'][min(o, 3) - 1] * R.uniform(0.55, 1.6); a += math.pi + R.uniform(-0.9, 0.9); l = L * R.uniform(*G['rap']) * (1.15 - 0.6 * t); d = side(g, a, R.uniform(0.6, 1.15)); d = unit(d * A(1, G['plat'], 1) + UP * 0.10); todo.append((k, d, max(l, 2.2 * D), o + 1))
        else:
            if o < G['o']:
                for z in range(2): todo.append((k, side(g, a + z * math.pi, R.uniform(0.3, 0.65)), max(L * R.uniform(0.22, 0.4), 2 * D), o + 1))
    return np.array(P), np.array(par)


SPECIES = [  # rameau, écorce, exposant de la loi des sections, taille mini, échelle du rameau
    dict(tw='pal', bark='gris', e=2.25, r0=0.016, H=40), dict(tw='jac', bark='fendu', e=2.2, r0=0.011, H=17), dict(tw='per', bark='saule', e=2.3, r0=0.010, H=13),
    dict(tw='ovl', bark='clair', e=2.3, r0=0.010, H=12), dict(tw='wil', bark='brun', e=2.2, r0=0.009, H=8), None, dict(tw='isl', bark='saule', e=2.4, r0=0.007, H=5.5)]


def tree(sp, v):
    S = SPECIES[sp]; R = np.random.default_rng(9000 + sp * 100 + v); base = []
    def stem(fn, h0, h1, step, parent=-1):
        n = max(2, int((h1 - h0) / step)); s = len(base)
        for k in range(n + 1): base.append((fn(h0 + (h1 - h0) * k / n), parent if k == 0 else s + k - 1 if k else -1))
        return len(base) - 1
    ph = R.random(8) * 6.283; u = lambda a, b: a + (b - a) * R.random()
    if sp == 0:
        th = u(21, 26); lx, lz = u(-2.2, 2.2), u(-2.2, 2.2); wob = lambda y: A(lx * (y / 28) ** 2 + 0.30 * math.sin(y * 0.23 + ph[0]) + 0.05 * max(0, y - th) * math.sin(ph[4]), y, lz * (y / 28) ** 2 + 0.30 * math.cos(y * 0.19 + ph[1])); stem(wob, -1.0, th + 7, 0.5); c = wob(th)
        cc, cr = (c[0], th + 3.5, c[2]), (u(8.0, 10.5), u(9.0, 11.0), u(8.0, 10.5)); D = 0.44; r_tr = u(0.50, 0.68); G = dict(y=(th - u(4, 7), 0), n=int(u(11, 16)), el=(0.05, 0.9), L=10.5, tete=3, pas=(1.35, 1.0, 0.8), nu=(0.18, 0.12, 0.2), o=4, rap=(0.38, 0.72), mont=0.16, ploi=0.35, plat=0.6)
    elif sp == 1:
        th = u(4.0, 6.5); lx, lz = u(-1.6, 1.6), u(-1.6, 1.6); wob = lambda y: A(lx * (max(y, 0) / 7) ** 1.5 + 0.18 * math.sin(y * 0.7 + ph[0]), y, lz * (max(y, 0) / 7) ** 1.5 + 0.18 * math.cos(y * 0.6 + ph[1])); stem(wob, -0.8, th + u(0, 3.5), 0.35); c = wob(th)
        cc, cr = (c[0] + u(-0.8, 0.8), u(8.6, 9.8), c[2] + u(-0.8, 0.8)), (u(4.6, 6.2), u(4.0, 5.4), u(4.6, 6.2)); D = 0.30; r_tr = u(0.19, 0.28); G = dict(y=(th * u(0.55, 0.85), 0), n=int(u(9, 14)), el=(0.15, 1.0), L=5.2, tete=3, pas=(0.88, 0.68, 0.55), nu=(0.22, 0.15, 0.2), o=4, rap=(0.38, 0.72), mont=0.15, ploi=0.4, plat=0.65)
    elif sp in (2, 3):
        th = u(4.5, 6.5) if sp == 2 else u(2.6, 4.6); lx, lz = u(-1.2, 1.2), u(-1.2, 1.2); wob = lambda y: A(lx * (y / 6) + 0.15 * math.sin(y * 0.9 + ph[0]), y, lz * (y / 6) + 0.15 * math.cos(y * 0.8 + ph[1])); stem(wob, 2.2 if sp == 2 else -0.7, th + (1.5 if sp == 2 else u(2.0, 5.0)), 0.3); c = wob(th)
        cc, cr = (c[0] + u(-0.6, 0.6), u(7.6, 8.4) if sp == 2 else u(6.4, 7.6), c[2] + u(-0.6, 0.6)), (u(3.0, 4.2), u(2.6, 3.4) if sp == 2 else u(3.8, 5.0), u(3.0, 4.2)); D = 0.23; r_tr = u(0.16, 0.22) if sp == 2 else u(0.12, 0.18); G = dict(y=(th * u(0.55, 0.8), 0), n=int(u(9, 14)), el=(0.15, 1.0), L=3.7, tete=3, pas=(0.72, 0.58, 0.48), nu=(0.2, 0.15, 0.2), o=4, rap=(0.38, 0.70), mont=0.14, ploi=0.4, plat=0.65)
    elif sp == 4:
        th = u(1.8, 3.0); w = u(0.5, 1.1); wob = lambda y: A(w * 0.35 * y + 0.22 * math.sin(y * 1.7 + ph[0]), y, 0.25 * math.sin(y * 1.4 + ph[1])); stem(wob, -0.6, th, 0.2); c = wob(th)
        cc, cr = (c[0] + 0.6, th + u(1.0, 1.6), c[2]), (u(2.6, 3.5), u(1.8, 2.4), u(2.2, 3.0)); D = 0.17; r_tr = u(0.12, 0.17); G = dict(y=(th * 0.5, 0), n=int(u(6, 9)), el=(0.2, 0.9), L=2.8, tete=2, pas=(0.42, 0.32, 0.28), nu=(0.25, 0.15, 0.2), o=4, rap=(0.38, 0.72), mont=0.10, ploi=0.45, plat=0.6, tors=1.8)
    else:
        h = u(1.7, 5.2); wob = lambda y: A(0.16 * y * math.sin(ph[0]) + 0.06 * math.sin(y * 1.9 + ph[1]), y, 0.10 * y * math.cos(ph[0]) + 0.06 * math.cos(y * 1.6 + ph[2])); stem(wob, -0.3, h * 0.8, 0.2); c = wob(h * 0.6); cc, cr = (c[0], h * 0.62, c[2]), (h * 0.55, h * 0.55, h * 0.55); D = 0.12; r_tr = u(0.024, 0.040); G = dict(y=(h * u(0.15, 0.4), 0), n=int(u(6, 13)), el=(u(0.1, 0.5), u(0.6, 1.1)), L=h * u(0.28, 0.42), tete=2, pas=(0.66, 0.50, 0.38), nu=(0.3, 0.2, 0.2), o=3, rap=(0.30, 0.65), mont=u(-0.05, 0.12), ploi=0.4, plat=u(0.3, 0.8))
    nb0 = len(base)
    P, par = grow(R, base, nb0, cc, cr, G, D)
    n = len(P); ch = [[] for _ in range(n)]
    for k in range(n):
        if par[k] >= 0: ch[par[k]].append(k)
    r = np.zeros(n); e = S['e']; tips = np.array([len(c) == 0 for c in ch])
    for k in range(n - 1, -1, -1): r[k] = S['r0'] if tips[k] else sum(r[c] ** e for c in ch[k]) ** (1 / e)
    big = np.array([max(c, key=lambda q: r[q]) if c else k for k, c in enumerate(ch)]); rl = r / r.max(); lo_ = max(2, nb0 - 9)
    for it in range(3):  # adoucit les zigzags
        Q = P.copy(); k = np.arange(lo_, n); Q[k] = P[k] * 0.5 + (P[par[k]] + P[big[k]]) * 0.25; P = Q
    f = r_tr / max(r[0], 1e-6); r = r * np.interp(r / r.max(), [0, 0.15, 1], [1, min(1, f) ** 0.4 if f < 1 else f ** 0.4, f]); r = np.maximum(r, S['r0'] * 0.8)
    hgt = np.maximum(P[:, 1], 0); dist = np.zeros(n); limb = np.zeros(n)
    for k in range(1, n):
        if par[k] >= 0:
            dist[k] = dist[par[k]] + (0 if k < nb0 else np.linalg.norm(P[k] - P[par[k]])); limb[k] = limb[par[k]] if (k < nb0 or par[k] >= nb0) else (len(set(limb)) * 0.618) % 1
    flex = 0.35 * (hgt / S['H']) ** 1.6 + 0.035 * dist
    # occlusion : densité de feuillage en voxels, rayons vers le ciel
    tw = [k for k in range(nb0, n) if tips[k] or (r[k] < S['r0'] * 2.6 and R.random() < {0: 0.42, 1: 0.36, 2: 0.60, 3: 0.40, 4: 0.45, 6: 0.38}[sp])]; tw = np.array(tw); vx = {0: 0.9, 1: 0.7, 2: 0.55, 3: 0.55, 4: 0.4, 6: 0.35}[sp]; lo = P.min(0) - 3; hi = P.max(0) + 3; sh = np.ceil((hi - lo) / vx).astype(int) + 1; V = np.zeros(sh); np.add.at(V, tuple(((P[tw] - lo) / vx).astype(int).T), 1.0)
    dirs = unit(np.array([rot(rot(A(0, 1, 0), A(1, 0, 0), th), UP, ph_) for th, m in ((0.25, 4), (0.8, 7), (1.3, 9)) for ph_ in np.arange(m) / m * 6.283 + th])); wd = np.array([max(0.15, d[1]) for d in dirs]); dens = {0: 0.30, 1: 0.26, 2: 0.26, 3: 0.26, 4: 0.28, 6: 0.22}[sp]
    def light(Q):
        T = np.ones((len(Q), len(dirs)))
        for j, d in enumerate(dirs):
            od = np.zeros(len(Q))
            for s in np.arange(0.9, 9.5): c = ((Q + d * s * vx - lo) / vx).astype(int); ok = ((c >= 0) & (c < sh)).all(1); od[ok] += V[tuple(c[ok].T)]
            T[:, j] = np.exp(-dens * od)
        a = (T * wd).sum(1) / wd.sum(); b = unit((T[:, :, None] * wd[None, :, None] * dirs[None]).sum(1) + A(0, 1e-3, 0)); return a, b
    aoP, _ = light(P); aoP = np.clip(aoP, 0.05, 1)
    # rameaux : position, direction, face, échelle, modèle, occlusion, normale moyenne, souplesse, phase
    TW = []; cen = P[tw].mean(0); nu = {q for q in set(limb) if R.random() < {0: 0.18, 1: 0.24, 2: 0.14, 3: 0.24, 4: 0.20, 6: 0.90 if v == 5 else 0.22}[sp]}  # branches mortes ; la sixième variante d'arbuste est presque sèche
    aT, bT = light(P[tw])
    for a_, b_, k in zip(aT, bT, tw):
        g = unit(P[k] - P[par[k]]); m = 1 if tips[k] else 2 if R.random() < 0.3 else 1
        for q in range(m):
            sdv = rdir(R, 0.0, 1.0); d = unit(g * (1.0 if tips[k] else 0.35) + sdv * (0.35 if tips[k] else 0.95) + unit(P[k] - cen) * 0.30 + b_ * 0.45 + A(0, {0: 0.15, 1: -0.02, 2: 0.2, 3: 0.1, 4: 0.1, 6: 0.0}[sp], 0)); up = unit(b_ * 0.8 + UP * 0.9 + rdir(R) * 0.35)
            if limb[k] and limb[k] in nu and R.random() < 0.9: continue
            if R.random() < 0.92 * np.clip((0.34 - a_) / 0.24, 0, 1): continue  # cœur sombre du houppier : rameaux nus
            TW.append([*(P[k] - d * 0.05), *d, *up, u(0.75, 1.2) * (0.85 + 0.25 * a_) * {0: 1.35, 1: 1.25, 2: 1.0, 3: 1.0, 4: 0.8, 6: 0.55 if v in (3, 4) else 0.95}[sp], R.integers(4), max(0.05, a_), *b_, flex[k], limb[k]])
    TW = np.array(TW, np.float32)
    # branches : enchaînements du plus gros enfant ; point = position, rayon, occlusion, souplesse, phase
    chains, stack = [], [0]
    while stack:
        k = stack.pop(); c = [] if par[k] < 0 else [par[k]]; c.append(k)
        while ch[k]:
            o = sorted(ch[k], key=lambda q: -r[q]); stack += o[1:]; k = o[0]; c.append(k)
        chains.append(c)
    CH = []
    for c in chains:
        c = np.array(c); rr = r[c].copy()
        if par[c[0]] >= 0 or len(CH): rr[0] = min(rr[0], rr[1] * 1.7)  # collet de la fourche
        CH.append(np.c_[P[c], rr, aoP[c], flex[c], limb[c]].astype(np.float32))
    if sp in (0, 1, 3):  # chicots et branches sèches le long du fût, sous le houppier
        y1 = {0: th * 0.95, 1: th * 1.1, 3: th * 1.1}[sp]; az = u(0, 6.28)
        for i in range(R.integers(*{0: (12, 24), 1: (7, 15), 3: (6, 13)}[sp])):
            y = y1 * (0.12 + 0.88 * R.random() ** 0.6); az += 2.4 + u(-0.8, 0.8); L = {0: 2.6, 1: 1.7, 3: 1.2}[sp] * R.random() ** 1.6 + 0.12; el = u(-0.35, 0.6); g = A(math.cos(az) * math.cos(el), math.sin(el), math.sin(az) * math.cos(el)); q = [wob(y)]; rb = np.interp(y, CH[0][:, 1], CH[0][:, 3]); r1 = min(0.35 * rb, 0.005 + 0.011 * L); st = [(q[0], g, L + rb, r1, 0)]
            while st:
                o, g, l, r1, od = st.pop(); ns = max(3, int(l / 0.16)); q = [o]; b = rdir(R)
                for k in range(ns):
                    g = unit(g + rdir(R) * 0.20 + b * 0.05 - UP * 0.05); q.append(q[-1] + g * l / ns)
                    if od < 2 and k > ns * 0.35 and R.random() < 0.34: st.append((q[-1], unit(g + rdir(R) * 0.9), l * u(0.2, 0.5), r1 * 0.55, od + 1))
                q = np.array(q); s = len(q); CH.append(np.c_[q, np.linspace(r1, max(0.0025, r1 * 0.35), s), np.full(s, 0.6), np.full(s, 0.02) + 0.03 * np.linspace(0, l, s), np.full(s, u(0, 1))].astype(np.float32))
    if sp == 2:  # échasses ; le bas du tronc s'effile
        CH[0][:5, 3] *= (0.25, 0.55, 0.8, 0.93, 1)
        o = P[0]
        for i in range(R.integers(9, 14)):
            a = i * 2.4 + u(0, 0.5); rd = u(1.1, 3.0); y0 = u(2.2, 4.2); t = np.linspace(0, 1, 16); y = y0 - (y0 + 1.5) * t ** 1.8; q = np.c_[wob(y0)[0] + math.cos(a) * rd * t ** 0.62 + 0.05 * np.sin(t * 9 + i), y, wob(y0)[2] + math.sin(a) * rd * t ** 0.62 + 0.05 * np.cos(t * 8 + i)]; CH.append(np.c_[q, np.interp(t, [0, 0.1, 1], [0.10, 0.062, 0.040]) * u(0.8, 1.25), np.full(16, 0.55), np.zeros(16), np.zeros(16)].astype(np.float32))
    # pied : angle et rayon par anneau (contreforts arrondis, inégaux, répartis à pas constant le long du contour), puis racines qui courent au sol
    trunk = CH[0]; na = 128; hs = np.unique(np.r_[np.linspace(-0.8, 0.6, 8), np.linspace(0.6, 6.5, 22)]) if sp == 0 else np.linspace(-0.6, {1: 2.6, 2: 0, 3: 1.6, 4: 1.2, 6: 0.3}[sp], 18); ring = None
    if sp in (0, 1, 3, 4):
        nr = {0: R.integers(4, 8), 1: R.integers(4, 7), 3: 5, 4: 4}[sp]; ra = np.sort((np.arange(nr) / nr * 6.283 + R.normal(size=nr) * 0.30) % 6.283); amp = R.uniform(0.25, 1.35, nr) ** 1.2; hh = {0: 0.95, 1: 0.26, 3: 0.20, 4: 0.16}[sp] * R.uniform(0.55, 1.6, nr); reach = {0: 1.25, 1: 0.55, 3: 0.36, 4: 0.28}[sp]; ring = np.zeros((len(hs), na, 2), np.float32)
        fa = np.linspace(0, 2 * math.pi, 2400, endpoint=False); lk = [(k, R.integers(-3, 4), R.random() * 6.283, R.uniform(0.4, 1.0) * {0: 0.07, 1: 0.10, 3: 0.11, 4: 0.13}[sp] / k ** 0.8) for k in range(2, 13)]; wx = R.random(nr) * 6.283
        KN = [(R.random() * 6.283, u(0.1, hs[-1]), u(0.10, 0.28), u(0.10, 0.30), u(-0.05, 0.13)) for _ in range(R.integers(7, 15))]  # nœuds, loupes et creux : angle, hauteur, demi-largeurs, saillie
        # sommets par secteur : les crêtes gardent le même rang d'un anneau à l'autre
        i0 = np.round(ra / 6.283 * na).astype(int); cnt = np.diff(np.r_[i0, i0[0] + na]); dr = {0: 2.2, 1: 0.9, 3: 0.6, 4: 0.45}[sp]
        for i, y in enumerate(hs):
            base_r = np.interp(max(y, 0), trunk[:, 1], trunk[:, 3]); rr = np.zeros(len(fa)); tip = ra + 0.16 * np.sin(y * 1.3 + wx) * np.exp(-max(y, 0) / hh) * (1 if sp == 0 else 1.4)
            for a, am, h in zip(tip, amp, hh):
                d = np.abs((fa - a + math.pi) % (2 * math.pi) - math.pi); out = reach * am * math.exp(-max(y, -0.3) / h); w0 = 0.06 * base_r / max(out + base_r, 0.1); lat = 0.10 + 0.16 * base_r / max(out, 0.2); rr = np.maximum(rr, out / (1 + (np.maximum(d - w0, 0) / lat) ** 2)) if sp == 0 else rr + out * np.exp(-(d / 0.30) ** 2)
            rr = base_r + rr; rr *= 1 + sum(c * np.sin(fa * k + y * m * (1.0 if sp == 0 else 2.2) + p) for k, m, p, c in lk) * np.clip((hs[-1] - y) / 1.0, 0.35, 1)
            for a, h, wa, wh, s in KN: rr += base_r * s * np.exp(-(((fa - a + math.pi) % (2 * math.pi) - math.pi) / wa) ** 2 - ((y - h) / wh) ** 2)
            l = np.hypot(rr, np.gradient(rr, fa)); f3, l3 = np.r_[fa - 6.283185, fa, fa + 6.283185], np.cumsum(np.r_[l, l, l]) * (fa[1]); an = np.zeros(na); up = np.clip((y - hs[-1] + 1.5) / 1.5, 0, 1)
            for q in range(nr):
                a0, a1 = tip[q], tip[(q + 1) % nr] + (6.283185 if q == nr - 1 else 0); t = np.arange(cnt[q]) / cnt[q]; L0, L1 = np.interp([a0, a1], f3, l3); an[(i0[q] + np.arange(cnt[q])) % na] = np.interp(L0 + (L1 - L0) * t, l3, f3) * (1 - up) + (i0[q] + np.arange(cnt[q])) / na * 6.283185 * up
            ring[i] = np.c_[an, np.interp(an % 6.283185, fa, rr, period=6.283185)]
        for q in range(nr):  # racines de surface, enterrées par endroits, noueuses, parfois fourchues ; le nuanceur les couche sur le relief
            for fk in range(1 + (R.random() < 0.6)):
                Lr = dr * u(0.6, 1.5) * (0.5 + amp[q]); t = np.linspace(0, 1, 22); r0 = np.interp(0.1, trunk[:, 1], trunk[:, 3]) + reach * amp[q] * 0.45; a = ra[q] + (u(-0.7, 0.7) if fk else u(-0.15, 0.15)); s1, s2, p1, p2 = u(2.5, 5), u(6, 11), u(0, 6.28), u(0, 6.28); rd = r0 + Lr * t; th = a + (0.22 * np.sin(t * s1 + p1) + 0.07 * np.sin(t * s2 + p2)) * np.minimum(t * 4, 1)
                th0 = min(0.22 * trunk[2, 3] + 0.03, 0.17) * u(0.7, 1.2); w = (th0 * (1 - t) ** 0.7 + 0.012) * (1 + 0.14 * np.sin(t * 1.7 * s2 + p2) + 0.09 * np.sin(t * 7.3 * s1 + p1)); yy = w * (0.05 + 0.55 * np.sin(t * s2 + p1)) - 0.16 * t ** 2 + 0.12 * np.exp(-t * 9) * (sp == 0)
                CH.append(np.c_[trunk[2, 0] + np.cos(th) * rd, yy, trunk[2, 2] + np.sin(th) * rd, w, np.full(22, 0.5), np.zeros(22), np.zeros(22)].astype(np.float32))
    return dict(tw=TW, ch=CH, hs=hs.astype(np.float32), ring=ring, n=n)


# ------------------------------------------------------------------ sous-bois
def plant(kind, v, lod=0):
    R = np.random.default_rng(5000 + 53 * v + sum(map(ord, kind))); m = Mesh(lod); u = lambda a, b: a + (b - a) * R.random(); st = bark('saule'); G = lambda a, e: A(math.cos(a) * math.cos(e), math.sin(e), math.sin(a) * math.cos(e)); j = lambda: R.integers(99); O = A(0, -0.03, 0)
    def arc(o, a, e, L, drop, n=4):  # pétiole courbé
        P, d, p = [o], G(a, e), o
        for _ in range(n): p = p + d * L / n; d = unit(d + A(0, -drop / n, 0)); P.append(p)
        return np.array(P), d
    if kind in ('large', 'ronde'):  # rosettes à grandes feuilles
        n = R.integers(8, 13)
        for i in range(n):
            a = i * 2.4 + u(-0.3, 0.3); q = i / n; L = u(0.30, 0.55) * (1.1 - 0.5 * q); P, d = arc(O + A(u(-1, 1), 0, u(-1, 1)) * 0.05, a, 0.75 + 0.7 * q, L, 0.7); m.tube(P, np.linspace(0.006, 0.0035, 5), 4, st, vs=2, flex=np.linspace(0, 0.05, 5), ao=0.6); f = 'ant' if kind == 'large' else 'cal'
            m.leaf(f, j(), P[-1], unit(d + A(0, -0.35, 0)), unit(A(0, 1, 0) + rdir(R) * 0.25), u(0.34, 0.56) if kind == 'large' else u(0.20, 0.34), curl=u(0.5, 1.2), fold=0.18, seg=5, twist=u(-0.3, 0.3), flex=(0.05, 0.10), ao=0.55 + 0.45 * q, wave=0.006)
    elif kind == 'fougere':
        n = R.integers(10, 16)
        for i in range(n):
            a = i * 2.4 + u(-0.3, 0.3); q = i / n; P, d = arc(O, a, 0.7 + 0.6 * q, 0.10, 0.2, 2); m.tube(P, 0.004, 3, st, vs=2); m.leaf('fer', j(), P[-1], d, unit(A(0, 1, 0) + rdir(R) * 0.15), u(0.55, 1.05) * (1 - 0.35 * q), w=1.0, curl=u(1.0, 1.7), fold=0.20, twist=u(-0.35, 0.35), seg=6, flex=(0.0, 0.10), ao=0.6 + 0.4 * q)
        for i in range(R.integers(1, 6)):  # frondes de l'an passé, sèches, rabattues au sol
            a = u(0, 6.28); d = G(a, u(-0.12, 0.35)); m.leaf('fer', j(), O + A(0, u(0.05, 0.11), 0), d, unit(A(0, 1, 0) + rdir(R) * 0.35), u(0.45, 0.85), w=u(0.55, 0.85), curl=u(0.3, 0.9), fold=0.3, twist=u(-0.9, 0.9), seg=4, flex=(0, 0.02), ao=-0.6)
    elif kind == 'jeune':  # plantule à feuilles palmées
        h = u(0.5, 1.2); P = np.array([[0.06 * math.sin(3 * t + v) * t, h * t - 0.03, 0.06 * math.cos(2 * t + v) * t] for t in np.linspace(0, 1, 6)]); m.tube(P, np.linspace(0.010, 0.005, 6), 5, st, vs=2, flex=np.linspace(0, 0.06, 6)); n = R.integers(8, 13)
        for i in range(n):
            t = 0.35 + 0.65 * i / (n - 1); o = A(*(np.interp(t, np.linspace(0, 1, 6), P[:, c]) for c in range(3))); a = i * 2.4; Q, d = arc(o, a, 0.2 + 0.9 * t * t, u(0.12, 0.26) * (1.3 - 0.6 * t), 0.3, 3); m.tube(Q, 0.0025, 3, st, vs=2, flex=[0.05] * 4); m.leaf('pal', j(), Q[-1], unit(d + A(0, -0.3, 0)), unit(A(0, 1, 0) + d * 0.3 + rdir(R) * 0.2), u(0.26, 0.42) * (1.2 - 0.4 * t), curl=u(0.5, 1.0), flex=(0.06, 0.09), ao=0.6 + 0.4 * t)
    elif kind == 'trefles':
        for i in range(34):
            r = 0.30 * math.sqrt(R.random()); a = i * 2.4; h = u(0.04, 0.12) * (1.2 - r * 1.6); o = A(math.cos(a) * r, 0, math.sin(a) * r); e = o + A(u(-1, 1) * 0.02, h, u(-1, 1) * 0.02); m.tube([o + O, e], 0.0009, 3, st); m.leaf('sor', j(), e, G(R.random() * 6.28, 0), unit(A(0, 1, 0) + rdir(R) * 0.35), u(0.045, 0.08), curl=u(0.2, 0.7), flex=(0.02, 0.025), ao=0.6 + 0.4 * h / 0.12)
    elif kind == 'herbe':
        for i in range(46):
            r = 0.10 * math.sqrt(R.random()); a = R.random() * 6.283; o = A(math.cos(a) * r, -0.02, math.sin(a) * r); d = G(a + u(-0.7, 0.7), u(0.9, 1.45)); m.leaf('gra', j(), o, d, unit(A(0, 0.7, 0) - G(a, 0) * 0.5 + rdir(R) * 0.4), u(0.22, 0.62), w=1.0, curl=u(0.4, 1.7), fold=0.3, twist=u(-0.8, 0.8), seg=4, flex=(0, 0.13), ao=0.75)
        for i in range(R.integers(10, 26)):  # brins secs, cassés ou couchés, pris dans la touffe
            a = u(0, 6.28); o = G(a, 0) * 0.11 * R.random() + A(0, -0.01, 0); m.leaf('gra', j(), o, G(a + u(-0.9, 0.9), u(0.05, 1.1)), unit(A(0, 1, 0) + rdir(R) * 0.6), u(0.18, 0.55), w=u(0.5, 0.9), curl=u(0.2, 2.2), fold=0.4, twist=u(-1.2, 1.2), seg=3, flex=(0, 0.05), ao=-0.7)
    elif kind == 'rosette':
        n = R.integers(11, 18)
        for i in range(n): q = i / n; m.leaf('wee' if v % 2 else 'net', j(), O * 0.3, G(i * 2.4, 0.15 + 0.9 * q), unit(A(0, 1, 0) + rdir(R) * 0.2), u(0.10, 0.19) * (1.15 - 0.6 * q), curl=u(0.3, 0.9), fold=0.25, seg=3, flex=(0, 0.02), ao=0.6 + 0.4 * q)
    elif kind == 'tige':  # tiges dressées à feuilles opposées
        for s_ in range(R.integers(4, 7)):
            a0 = s_ * 2.4; h = u(0.3, 0.75); o = G(a0, 0) * u(0, 0.12); lean = G(a0, 0) * 0.25 * h; P = np.array([o + lean * t * t + A(0, h * t - 0.03, 0) for t in np.linspace(0, 1, 5)]); m.tube(P, np.linspace(0.0045, 0.002, 5), 4, st, vs=2, flex=np.linspace(0, 0.07, 5)); n = int(h / 0.075)
            for i in range(n):
                t = 0.18 + 0.82 * i / max(1, n - 1); p = o + lean * t * t + A(0, h * t - 0.03, 0)
                for k in (0, 1): m.leaf('net' if v % 2 else 'shr', j(), p, G(a0 + i * 1.57 + k * 3.14, 0.35 + 0.5 * t), unit(A(0, 1, 0) + rdir(R) * 0.2), u(0.08, 0.14) * (1.25 - 0.7 * t), curl=u(0.5, 1.0), fold=0.25, seg=2, flex=(0.07 * t, 0.07 * t + 0.02), ao=0.6 + 0.4 * t)
        for s_ in range(R.integers(1, 4)):  # tiges mortes, nues, penchées
            a0 = u(0, 6.28); h = u(0.25, 0.8); P, d = arc(G(a0 + 2, 0) * 0.08, a0, u(0.5, 1.4), h, u(0.1, 0.7), 5); m.tube(P, np.linspace(0.004, 0.0015, 6), 4, bark('gris'), vs=2, flex=np.linspace(0, 0.05, 6)); m.leaf('dry', j(), P[-2], unit(d + A(0, -1.2, 0)), rdir(R), u(0.05, 0.09), w=u(0.4, 0.8), curl=1.5, seg=2, flex=(0.05, 0.06), ao=-0.8)
    elif kind == 'chaume':  # enchevêtrement de tiges sèches, de frondes mortes et d'herbe couchée
        for i in range(R.integers(16, 30)):
            a = u(0, 6.28); o = G(u(0, 6.28), 0) * 0.55 * math.sqrt(R.random()); P, d = arc(o + A(0, u(0, 0.10), 0), a, u(-0.05, 0.25) if R.random() < 0.7 else u(0.4, 1.2), u(0.2, 0.95), u(0.1, 0.5), 5); P[1:-1] += R.normal(0, 0.012, (4, 3)); P[:, 1] = np.maximum(P[:, 1], 0.004); r0 = u(0.0012, 0.0042); m.tube(P, np.linspace(r0, r0 * 0.5, 6), 4, bark(['gris', 'brun', 'fendu'][R.integers(3)]), vs=2.5, flex=np.linspace(0, 0.02, 6), ao=0.75)
            if i % 3 == 0: m.leaf('fer', j(), P[1], unit(d + rdir(R) * 0.4), unit(A(0, 1, 0) + rdir(R) * 0.5), u(0.25, 0.6), w=u(0.5, 0.9), curl=u(0.2, 1.4), fold=0.4, twist=u(-1, 1), seg=3, flex=(0, 0.02), ao=-0.65)
        for i in range(30): m.leaf('gra', j(), G(u(0, 6.28), 0) * 0.6 * math.sqrt(R.random()) + A(0, 0.01, 0), G(u(0, 6.28), u(0.0, 0.5)), unit(A(0, 1, 0) + rdir(R) * 0.6), u(0.15, 0.5), w=u(0.4, 0.9), curl=u(0.2, 2.0), fold=0.4, twist=u(-1.2, 1.2), seg=3, flex=(0, 0.03), ao=-0.7)
    elif kind == 'litiere':  # feuilles mortes posées, recourbées, sur 1,3 m
        for i in range(84):
            f = ['dry', 'dry', 'dr2', 'dr3', 'dr4', 'dr5', 'dry'][R.integers(7)]; r = 0.75 * math.sqrt(R.random()); a = R.random() * 6.283; L = 0.028 + 0.115 * R.random() ** 1.8; c = u(-0.9, 1.3); m.leaf(f, j(), A(math.cos(a) * r, 0.006 + 0.018 * R.random(), math.sin(a) * r), G(R.random() * 6.283, u(-0.05, 0.25)), unit(A(0, 1, 0) + rdir(R) * 0.35), L, w=u(0.35, 1.1), curl=c, fold=u(-0.35, 0.5), twist=u(-0.5, 0.5), seg=3 if L > 0.07 else 1, flex=(0, 0), ao=0.8)
    elif kind == 'brindilles':  # bois mort tombé
        for i in range(R.integers(16, 26)):
            b = bark(['brun', 'gris', 'fendu'][R.integers(3)]); L = 0.10 + 0.85 * R.random() ** 1.7; a = R.random() * 6.283; o = G(R.random() * 6.283, 0) * 0.55 * R.random(); r0 = 0.0024 + 0.009 * L * R.random() + 0.006 * (i < 4); d = G(a, 0); s2 = A(-d[2], 0, d[0]); T = np.linspace(0, 1, 11); dv = np.cumsum(np.cumsum(R.normal(0, 0.016, 11)) + 0.5 * R.normal(0, 0.05, 11)); P = np.array([o + d * L * t + s2 * L * w + A(0, r0 + 0.03 * L * abs(math.sin(t * 4 + i)), 0) for t, w in zip(T, dv - dv[0])]); m.tube(P, (r0 * (1 - 0.6 * T)) * (1 + 0.22 * R.random(11)), 5, b, vs=2.5, ao=0.8)
            if L > 0.3:
                for q in (3, 5, 8): e = P[q] + (d + s2 * (1 if q & 1 else -1)) * L * 0.18 + A(0, 0.02, 0); m.tube([P[q], (P[q] + e) / 2, e], [r0 * 0.6, r0 * 0.45, r0 * 0.3], 4, b, vs=2.5, ao=0.8)
    elif kind == 'buisson':  # arbuste : tiges ligneuses garnies de feuilles
        n = R.integers(7, 11); f = 'per' if v % 2 else 'shr'
        for i in range(n):
            a = i * 2.4 + u(-0.6, 0.6); h = u(0.45, 1.6); bare = R.random() < 0.2; P, d = arc(O, a, u(0.6, 1.45), h, u(0.2, 0.9), 6); m.tube(P, np.linspace(0.011, 0.003, 7), 5, bark('fendu'), vs=2, flex=np.linspace(0, 0.08, 7), ao=0.5)
            for b in range(7):
                t = 0.25 + 0.75 * b / 6; o = A(*(np.interp(t, np.linspace(0, 1, 7), P[:, c]) for c in range(3))); Q, dd = arc(o, a + b * 2.4, u(0.1, 0.9), u(0.16, 0.34) * (1.2 - 0.6 * t), 0.2, 3); m.tube(Q, np.linspace(0.004, 0.0018, 4), 3, bark('fendu'), vs=2, flex=[0.07] * 4, ao=0.6)
                if bare or R.random() < 0.18: continue  # rameaux nus
                for k in range(8):
                    if R.random() < 0.22: continue
                    tt = 0.2 + 0.8 * k / 7; p = A(*(np.interp(tt, np.linspace(0, 1, 4), Q[:, c]) for c in range(3))); m.leaf(f, j(), p, unit(dd * (0.4 + 0.8 * tt) + rdir(R, 0.15)), unit(A(0, 1, 0) + rdir(R) * 0.6), u(0.035, 0.12), curl=u(0.2, 1.3), fold=0.3, seg=1, flex=(0.075, 0.09), ao=min(1, 0.35 + 0.65 * (p[1] / 1.2)) * (-1 if R.random() < 0.04 else 1))
    return m


def fernTree(v, lod=0):
    R = np.random.default_rng(7000 + v); m = Mesh(); u = lambda a, b: a + (b - a) * R.random(); G = lambda a, e: A(math.cos(a) * math.cos(e), math.sin(e), math.sin(a) * math.cos(e)); H = u(3.6, 9.0); lx, lz = u(-0.9, 0.9), u(-0.9, 0.9); t = np.linspace(0, 1, (16, 8, 5)[lod]); P = np.c_[lx * t ** 2 + 0.08 * np.sin(t * 7), t * (H + 0.5) - 0.5, lz * t ** 2 + 0.08 * np.cos(t * 6)]; fx = lambda y: 0.5 * (max(y, 0) / 12) ** 1.4
    m.tube(P, 0.11 + 0.10 * np.exp(-t * 7) + 0.02 * np.sin(t * 40) * (lod == 0), (14, 8, 5)[lod], bark('palme'), rep=2, vs=0.8, flex=[fx(y) for y in P[:, 1]], ao=0.7); top = P[-1]; n = R.integers(20, 28); f0 = fx(H)
    for i in range(n + 9):
        dead = i >= n; a = i * 2.4 + u(-0.15, 0.15); q = i / n; e = 1.25 - 1.35 * q + u(-0.1, 0.1) if not dead else u(-1.3, -0.8); L = u(2.1, 3.0) * (0.75 + 0.45 * math.sin(math.pi * min(1, q + 0.25))) if not dead else u(1.0, 1.9); o = top + A(0, -0.10 * q if not dead else -0.25, 0); d = G(a, e); p = o + d * 0.35
        if lod < 2: m.tube([o, p], [0.022, 0.014], 5 if lod == 0 else 3, bark('palme'), rep=1, vs=1, flex=[f0, f0 + 0.02])
        m.leaf('fer', R.integers(99), p, d, unit(UP + G(a, 0) * (0.2 if e > 0 else 0.9) + rdir(R) * 0.12), L, w=1.25 if not dead else 0.9, curl=u(0.9, 1.5) if not dead else u(0.2, 0.7), fold=0.22, twist=u(-0.35, 0.35), seg=(9, 5, 3)[lod], flex=(f0, f0 + 0.35), ao=(0.55 + 0.45 * (1 - q)) if not dead else -0.45)
    return m


PLANTS = {'large': 3, 'ronde': 3, 'fougere': 4, 'jeune': 3, 'trefles': 3, 'herbe': 4, 'rosette': 4, 'tige': 4, 'litiere': 4, 'brindilles': 4, 'buisson': 4, 'chaume': 4}

if __name__ == '__main__':
    out = {}; kinds = ['pal', 'jac', 'per', 'wil', 'isl', 'ovl']
    for v in range(6):
        for lod in range(3): a, i = fernTree(v, lod).out(); out[f'fern_{v}_{lod}_v'] = a; out[f'fern_{v}_{lod}_i'] = i
    for k, n in PLANTS.items():
        for v in range(n):
            for lod in (2, 1, 0): a, i = plant(k, v, lod).out(); q = f'plant_{k}_{v}' + (f'_l{lod}' if lod else ''); out[q + '_v'] = a; out[q + '_i'] = i
        print('plante', k, [len(out[f'plant_{k}_0{q}_i']) // 3 for q in ('', '_l1', '_l2')], 'triangles', flush=True)
    for k in kinds:
        for v in range(4):
            a, i = twig(k, v).out(); out[f'twig_{k}_{v}_v'] = a; out[f'twig_{k}_{v}_i'] = i
        print('rameau', k, len(a), 'sommets', len(i) // 3, 'triangles', flush=True)
    for sp, S in enumerate(SPECIES):
        if not S: continue
        for v in range(6):
            t = tree(sp, v); out[f'tree_{sp}_{v}_tw'] = t['tw']; out[f'tree_{sp}_{v}_ch'] = np.concatenate(t['ch']); out[f'tree_{sp}_{v}_cn'] = np.array([len(c) for c in t['ch']], np.uint32)
            if t['ring'] is not None: out[f'tree_{sp}_{v}_ring'] = t['ring']; out[f'tree_{sp}_{v}_hs'] = t['hs']
            print('arbre', sp, v, 'noeuds', t['n'], 'rameaux', len(t['tw']), 'branches', len(t['ch']), 'H', round(float(t['tw'][:, 1].max()), 1), 'R', round(float(np.hypot(t['tw'][:, 0], t['tw'][:, 2]).max()), 1), 'r pied', round(float(t['ch'][0][1, 3]), 2), flush=True)
    np.savez_compressed(os.path.join(DIR, 'flora.npz'), **out)
