"""Corps des animaux : volumes anatomiques fondus (champ de distance), maillés par surface nets.
Écrit assets/faune.bin et assets/faune.json. Usage : python tools/fauna_gen.py assets
Repère : y vers le haut, tête vers -z, mètres. 24 octets par sommet : position 3xf32, normale 4xi8,
couleur sRGB + longueur de poil 4xu8, (partie, poids 1, poids 2, occlusion) 4xu8."""
import json, sys
import numpy as np

def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a * (1 - t) + b * t
def smin(a, b, k): h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def ell(p, c, r): q = (p - np.array(c)); r = np.array(r); k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1); return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
def cap(p, a, b, ra, rb):
    a, b = np.array(a, float), np.array(b, float); d = b - a; h = np.clip(((p - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(p - a - h[..., None] * d, axis=-1) - (ra + (rb - ra) * h)
def chain(p, pts, k=0.03):
    s = None
    for (a, b) in zip(pts, pts[1:]): c = cap(p, a[:3], b[:3], a[3], b[3]); s = c if s is None else smin(s, c, k)
    return s

def nets(f, lo, hi, h):
    """Surface nets : un sommet par cellule traversée, un quadrilatère par arête traversée."""
    ax = [np.arange(lo[i], hi[i] + h, h) for i in range(3)]; P = np.stack(np.meshgrid(*ax, indexing='ij'), -1).astype(np.float32); D = f(P)
    S = D < 0; n = np.array(D.shape) - 1; acc = np.zeros((*n, 3)); cnt = np.zeros(n)
    c = lambda A, o: A[o[0]:n[0] + o[0], o[1]:n[1] + o[1], o[2]:n[2] + o[2]]
    for x in range(3):
        for u in (0, 1):
            for v in (0, 1):
                o = np.zeros(3, int); o[(x + 1) % 3] = u; o[(x + 2) % 3] = v; e = o.copy(); e[x] = 1; a, b = c(D, o), c(D, e); m = c(S, o) != c(S, e); t = np.where(m, a / np.where(m, a - b, 1), 0)
                q = np.zeros((*n, 3)); q[...] = o; q[..., x] = t; acc += q * m[..., None]; cnt += m
    act = cnt > 0; idx = -np.ones(n, int); idx[act] = np.arange(act.sum()); V = (np.argwhere(act) + acc[act] / cnt[act][:, None]) * h + np.array([a[0] for a in ax]); F = []
    for x in range(3):
        y, z = (x + 1) % 3, (x + 2) % 3; sl = [slice(1, n[i]) for i in range(3)]; sl[x] = slice(0, n[x]); s2 = list(sl); s2[x] = slice(1, n[x] + 1); a = S[tuple(sl)]; b = S[tuple(s2)]
        for m, flip in ((a & ~b, False), (~a & b, True)):
            g = np.argwhere(m); g[:, [i for i in range(3) if i != x]] += 1; q = []
            for (u, v) in ((0, 0), (1, 0), (1, 1), (0, 1)): k = g.copy(); k[:, y] -= u; k[:, z] -= v; q.append(idx[k[:, 0], k[:, 1], k[:, 2]])
            q = np.stack(q, 1); q = q[:, ::-1] if flip else q; F += [q[:, [0, 1, 2]], q[:, [0, 2, 3]]]
    F = np.concatenate(F); e = h * 0.5; N = np.stack([f(V + e * np.eye(3)[i]) - f(V - e * np.eye(3)[i]) for i in range(3)], -1); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); bad = (fn * N[F[:, 0]]).sum(1) < 0; F[bad] = F[bad][:, ::-1]
    ao = sum(np.clip(f(V + N * d) / d, 0, 1) for d in (0.03, 0.08, 0.2)) / 3
    return V, N, F, ao

H = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)], float)
AV = [(.17, .98, -.40), (.175, .52, -.47), (.175, .10, -.42)]   # épaule, genou, pied avant
AR = [(.16, .96, .46), (.165, .47, .66), (.165, .10, .56)]     # hanche, jarret, pied arrière

def legs(p, j, rear):
    h, k, f = j; o = lambda a, r, d=(0, 0, 0): (a[0] + d[0], a[1] + d[1], a[2] + d[2], r)
    if rear:
        st = (.175, .70, .34); s = chain(p, [o(h, .13), (*st, .112), (.172, .575, .555, .064), o(k, .047), (f[0], .24, f[2] + .035, .030), o(f, .042)], .04)
        s = smin(s, cap(p, (k[0], k[1] + .03, k[2] + .025), (st[0], .74, .50), .022, .05), .05)  # tendon du jarret
    else: s = chain(p, [o(h, .115), (.177, .74, -.375, .088), (.175, .60, -.445, .050), o(k, .050), (k[0], .30, -.445, .030), o(f, .043)], .03); s = smin(s, ell(p, (k[0], k[1], k[2] - .012), (.046, .055, .045)), .03)
    s = smin(s, cap(p, (f[0], .10, f[2] + .05), (f[0], .07, f[2] + .055), .016, .012), .02)      # ergot
    for t in (-1, 1): s = smin(s, chain(p, [(f[0] + t * .014, .09, f[2] - .01, .036), (f[0] + t * .034, .035, f[2] - .045, .040), (f[0] + t * .042, .018, f[2] - .095, .024)], .01), .016)  # deux doigts larges
    return np.maximum(s, -p[..., 1])

def torso(p):
    s = ell(p, (0, 1.02, -.22), (.255, .33, .50)); s = smin(s, ell(p, (0, .94, .14), (.275, .30, .46)), .14); s = smin(s, ell(p, (0, 1.02, .50), (.215, .27, .30)), .12)
    s = smin(s, ell(p, (0, 1.27, -.36), (.085, .13, .32)), .14); s = smin(s, ell(p, (.13, 1.02, -.38), (.10, .24, .16)), .06); s = smin(s, ell(p, (.13, .95, .47), (.10, .25, .21)), .07)
    s = smin(s, ell(p, (0, .86, -.52), (.13, .17, .15)), .10); return s
def neck(p): return smin(chain(p, [(0, 1.10, -.52, .20), (0, 1.22, -.80, .145), (0, 1.33, -1.04, .110)], .08), chain(p, [(0, .98, -.60, .10), (0, 1.12, -.84, .075), (0, 1.25, -1.05, .07)], .05), .09)
def court(p): q = p.copy(); z = p[..., 2]; q[..., 2] = np.where(z < -1.2, -1.2 + (z + 1.2) * 1.28, z); return q  # museau raccourci
def head(p):
    p = court(p)
    s = ell(p, (0, 1.375, -1.13), (.095, .105, .125)); s = smin(s, chain(p, [(0, 1.355, -1.18, .080), (0, 1.29, -1.36, .063), (0, 1.235, -1.47, .058)], .04), .05)
    s = smin(s, chain(p, [(.03, 1.26, -1.14, .06), (.012, 1.20, -1.30, .042), (0, 1.15, -1.45, .034)], .03), .045)                       # mâchoire
    s = smin(s, chain(p, [(0, 1.255, -1.45, .056), (0, 1.20, -1.545, .052), (0, 1.125, -1.585, .046)], .03), .035)                       # mufle mobile, tombant
    s = smin(s, cap(p, (.060, 1.405, -1.13), (.052, 1.375, -1.27), .020, .012), .03); s = smin(s, ell(p, (.062, 1.31, -1.14), (.034, .055, .075)), .03)  # arcade, joue
    s = -smin(-s, ell(p, (.083, 1.368, -1.205), (.020, .017, .024)), .012)                                                               # orbite
    s = smin(s, cap(p, (.070, 1.392, -1.235), (.078, 1.396, -1.180), .010, .011), .012); s = smin(s, cap(p, (.074, 1.345, -1.225), (.079, 1.347, -1.185), .007, .007), .010)  # paupières
    s = smin(s, cap(p, (.022, 1.14, -1.605), (.036, 1.10, -1.60), .016, .012), .012); s = -smin(-s, ell(p, (.030, 1.112, -1.622), (.010, .022, .020)), .006)
    s = s + .0014 * np.sin((p[..., 2] * .6 + p[..., 1]) * 330) * smooth(-1.40, -1.50, p[..., 2])  # plis du mufle
    return -smin(-s, cap(p, (0, 1.168, -1.52), (.055, 1.185, -1.36), .004, .003), .010)  # naseaux, bouche
def tail(p): return chain(p, [(0, 1.12, .72, .055), (0, 1.02, .84, .034), (0, .84, .90, .024), (0, .70, .90, .018)], .03)
def body(p0):
    p = np.stack([np.abs(p0[..., 0]), p0[..., 1], p0[..., 2]], -1); s = smin(torso(p), neck(p), .10); s = smin(s, head(p), .05); s = smin(s, tail(p), .05); return smin(s, smin(legs(p, AV, 0), legs(p, AR, 1), .01), .055)

def paint(V, N, ao):
    p = np.stack([np.abs(V[:, 0]), V[:, 1], V[:, 2]], -1); y, z = p[:, 1], p[:, 2]; n = len(V); part, w1, w2 = np.zeros(n), np.zeros(n), np.zeros(n); zc = court(p)[:, 2]
    dl = np.stack([legs(p, AV, 0), legs(p, AR, 1)], -1); dt = np.minimum(np.minimum(torso(p), neck(p)), tail(p)); lg = np.clip(.5 + (dt - dl.min(1)) / .10, 0, 1) * smooth(1.12, .80, y); rear = dl.argmin(1)
    hd = (z < -.45) & (y > .80) & (lg < .5); part = np.where(hd, 5, part); w1 = np.where(hd, smooth(-.48, -1.0, z), w1); w2 = np.where(hd, smooth(-.98, -1.14, z), w2)
    tl = (z > .70) & (dl.min(1) > .05); part = np.where(tl, 6, part); w1 = np.where(tl, smooth(1.10, .70, y), w1)
    L = (lg > .02) & ~hd & ~tl; part = np.where(L, 1 + 2 * rear + (V[:, 0] > 0), part); w1 = np.where(L, lg, w1)
    up = N[:, 1]; c = mix(H('#76644f'), H('#473a2f'), smooth(.98, 1.28, y + up * .06)[:, None]); c = mix(c, H('#b5a78e'), smooth(.88, .72, y - up * .10)[:, None] * (np.abs(z) < .62)[:, None])
    c = mix(c, H('#5d4d3e'), (L * smooth(.85, .62, y))[:, None]); c = mix(c, H('#2b231e'), (L * smooth(.52, .30, y))[:, None]); c = mix(c, H('#5a4c3d'), (L * smooth(.24, .18, y) * smooth(.10, .15, y))[:, None])
    top = smooth(.105, .03, p[:, 0]) * smooth(.3, .8, up) * smooth(.30, -.20, z) * (y > 1.15); c = mix(c, H('#251a14'), top[:, None])
    f = hd * smooth(-.98, -1.08, z); c = mix(c, H('#84725c'), (f * smooth(.02, .08, p[:, 0]))[:, None]); c = mix(c, H('#4a382b'), (f * smooth(.055, .02, p[:, 0]) * smooth(0, .5, up))[:, None]); c = mix(c, H('#a89a82'), (f * smooth(1.25, 1.17, y) * smooth(-1.46, -1.38, zc))[:, None])
    eye = np.linalg.norm(p - np.array([.083, 1.368, -1.205]), axis=1); c = mix(c, H('#1d1613'), smooth(.042, .024, eye)[:, None]); mz = f * smooth(-1.46, -1.55, zc); c = mix(c, H('#3a312d'), mz[:, None])
    fur = np.full(n, .024) + .055 * top + .018 * smooth(1.0, .75, y) * (np.abs(z) < .6) * ~L; fur = np.where(hd, mix(.030, .009, smooth(-.80, -1.10, z)) + .050 * top, fur); fur = np.where(hd & (up < -.2) & (z > -1.05), fur + .035, fur)
    fur = np.where(L, mix(fur, .007, smooth(.80, .50, y)), fur); fur = np.where(tl, .03 + .05 * smooth(1.0, .75, y), fur); fur *= 1 - mz; fur *= smooth(.022, .05, eye); hoof = L & (y < .062); c[hoof] = H('#1a1613'); fur[y < .075] = 0
    return c, np.clip(fur / .1, 0, 1), part, w1, w2, ao

def pack(V, N, c, fur, part, w1, w2, ao):
    a = np.zeros(len(V), [('p', '<f4', 3), ('n', 'i1', 4), ('c', 'u1', 4), ('w', 'u1', 4)]); a['p'] = V; a['n'][:, :3] = np.round(N * 127); a['c'][:, :3] = np.clip(c, 0, 255); a['c'][:, 3] = np.round(fur * 255)
    a['w'] = np.stack([part, np.round(w1 * 255), np.round(w2 * 255), np.round(np.clip(ao, 0, 1) * 255)], -1); return a

def ball(c, r, col, part, w1, w2, m=10):
    th, ph = np.meshgrid(np.linspace(0, np.pi, m + 1), np.linspace(0, 2 * np.pi, 2 * m + 1), indexing='ij'); n = np.stack([np.sin(th) * np.cos(ph), np.cos(th), np.sin(th) * np.sin(ph)], -1).reshape(-1, 3); R = 2 * m + 1; i, j = np.meshgrid(np.arange(m), np.arange(2 * m), indexing='ij'); a = (i * R + j).ravel()
    F = np.concatenate([np.stack([a, a + 1, a + R], 1), np.stack([a + 1, a + R + 1, a + R], 1)]); k = len(n); return pack(n * r + np.array(c), n, np.tile(H(col), (k, 1)), np.zeros(k), np.full(k, part), np.full(k, w1), np.full(k, w2), np.ones(k)), F
def sheet(P, col, fur, part, w1, w2, thick=0, ao=1.0):
    """Grille (a, b, 3) de points -> surface à deux faces."""
    a, b = P.shape[:2]; du = np.gradient(P, axis=0); dv = np.gradient(P, axis=1); n = np.cross(du, dv); n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9; i, j = np.meshgrid(np.arange(a - 1), np.arange(b - 1), indexing='ij'); q = (i * b + j).ravel(); F = np.concatenate([np.stack([q, q + b, q + 1], 1), np.stack([q + 1, q + b, q + b + 1], 1)])
    k = a * b; e = lambda v: np.broadcast_to(v, (a, b)).reshape(-1).astype(float); C = np.broadcast_to(col, (a, b, 3)).reshape(-1, 3); return pack(P.reshape(-1, 3), n.reshape(-1, 3), C, e(fur), e(part), e(w1), e(w2), e(ao)), F
def join(L): o = 0; V, F = [], []; [(V.append(v), F.append(f + o), o := o + len(v)) for v, f in L]; return np.concatenate(V), np.concatenate(F)

def brouteur(h):
    V, N, F, ao = nets(body, (-.42, -.03, -1.72), (.42, 1.62, 1.02), h); out = [(pack(V, N, *paint(V, N, ao)), F)]
    for s in (-1, 1):
        out.append(ball((s * .0745, 1.368, -1.207), .0185, '#0b0807', 8, 1, 1, 10 if h < .03 else 4))
        u, v = np.meshgrid(np.linspace(0, 1, 9), np.linspace(-1, 1, 9), indexing='ij'); w = .041 * np.sin(np.pi * np.clip(u * .86 + .14, 0, 1)) ** .75; d = np.array([s * .80, .55, .22]); d /= np.linalg.norm(d); sd = np.array([s * .15, -.35, .92]); up = np.cross(d, sd) * s
        P = np.array([s * .068, 1.435, -1.075]) + d * (u * .215)[..., None] + sd * (w * v)[..., None] - up * (.050 * (1 - v * v) * np.sin(np.pi * u) ** .6)[..., None]; P = P + np.array([0, -1, 0]) * (.05 * u * u)[..., None]
        out.append(sheet(P, mix(H('#6b5648'), H('#43372d'), (np.abs(v) ** 3)[..., None]), .10, 9, 1, 1, ao=.75 + .25 * np.abs(v)))
    return join(out)

def oiseau(loin=False):
    """Grand voilier : corps fuselé, ailes longues à rémiges distinctes, queue courte en coin."""
    def b(p0):
        p = np.stack([np.abs(p0[..., 0]), p0[..., 1], p0[..., 2]], -1); s = smin(ell(p, (0, -.01, .02), (.105, .10, .36)), ell(p, (0, -.03, -.16), (.10, .095, .20)), .06); s = smin(s, chain(p, [(0, .01, -.30, .068), (0, .035, -.44, .048), (0, .05, -.54, .047)], .04), .05); s = smin(s, ell(p, (0, .055, -.57), (.041, .042, .062)), .02)
        s = smin(s, chain(p, [(0, .047, -.62, .021), (0, .042, -.72, .014), (0, .030, -.775, .009), (0, .012, -.785, .005)], .01), .012); return smin(s, cap(p, (.06, .03, -.13), (.17, .035, -.11), .045, .035), .04)
    V, N, F, ao = nets(b, (-.24, -.15, -.82), (.24, .15, .42), .035 if loin else .012); y, z = V[:, 1], V[:, 2]; c = mix(H('#e4dfd2'), H('#57504a'), smooth(-.01, .05, y + .02 * np.sin(z * 9))[:, None] * smooth(-.44, -.28, z)[:, None]); c = mix(c, H('#e9e3d4'), smooth(-.40, -.46, z)[:, None]); c = mix(c, H('#b98a4a'), smooth(-.615, -.63, z)[:, None]); c = mix(c, H('#2a2320'), smooth(-.755, -.77, z)[:, None])
    k = len(V); out = [(pack(V, N, c, np.zeros(k), np.zeros(k), np.zeros(k), np.zeros(k), ao), F)]; R = np.random.default_rng(4)
    for s in (-1, 1):
        out.append(ball((s * .036, .066, -.588), .0085, '#080605', 0, 0, 0, 5)); S, EL, W, T = [np.array(q, float) for q in ((.10, .03, -.13), (.60, .05, -.03), (1.12, .045, -.17), (1.36, .03, -.20))]
        g = np.linspace(0, 2 * np.pi, 9); L = [S, mix(S, EL, .5), EL, mix(EL, W, .5), W, T]; r = [.048, .042, .034, .028, .024, .008]; A = np.stack([q + np.stack([0 * g, np.sin(g) * a * .62, np.cos(g) * a * 1.5], -1) for q, a in zip(L, r)]); A[..., 0] *= s
        out.append(sheet(A if s > 0 else A[:, ::-1], mix(H('#d9d3c6'), H('#4a433e'), smooth(-.2, .4, np.sin(g))[None, :, None]), 0, 7, np.abs(A[..., 0]) / 2, 0))
        def pen(o, d, l, w, col, tip, dy, bend=.05, under=False):
            u, v = np.meshgrid(np.linspace(0, 1, 3 if loin else 7), np.linspace(-1, 1, 2 if loin else 4), indexing='ij'); d = d / np.linalg.norm(d); sd = np.cross(d, [0, 1, 0]); wd = w * np.where(u < .8, .72 + .35 * u, 1.0 * np.sqrt(np.clip((1 - u) / .2, 0, 1))) ; P = o + d * (u * l)[..., None] + sd * (v * wd)[..., None] + np.array([0, 1, 0]) * (dy - bend * l * u * u + .004 * v)[..., None]; P[..., 0] *= s
            out.append(sheet(P if s > 0 else P[:, ::-1], mix(H(col), H(tip), smooth(.55, .95, u)[..., None]) * (.93 + .14 * R.random()) * (1 - .18 * (np.abs(v) < .4))[..., None], 0, 7, np.clip(np.abs(P[..., 0]) / 2, 0, 1), u, ao=.55 + .45 * smooth(0, .4, u)))
        for lay, (cu, ct, dy) in enumerate((('#443d39', '#2a2522', .012), ('#cfc8ba', '#4c4540', -.006))):
            for i in range(11): t = i / 10; an = np.radians(mix(8, 84, t ** .85)); pen(mix(W, T, t), np.array([np.sin(an), 0, np.cos(an)]), mix(.34, .74, t) - .10 * smooth(.85, 1, t), .034, cu, ct, dy - .001 * i, .06)
            for i in range(19): t = i / 18; o = mix(S, EL, t / .47) if t < .47 else mix(EL, W, (t - .47) / .53); pen(o, np.array([.10 * t, 0, 1]), mix(.36, .31, t), .038, cu, '#d8d0c0' if lay == 0 else '#6a625b', dy + .0008 * (i % 2), .10)
            for q, (n, l) in enumerate(((9, .17),) if loin else ((26, .17), (30, .10))):
                for i in range(n): t = i / (n - 1); o = mix(S, EL, t / .40) if t < .40 else mix(EL, W, (t - .40) / .40) if t < .80 else mix(W, T, (t - .80) / .20); pen(o + [0, 0, -.01], np.array([.15 * t + .5 * smooth(.8, 1, t), 0, 1]), l, .030, ('#574e47', '#e6e0d3')[lay], ('#3b3431', '#c9c1b2')[lay], (dy + (.007 + .006 * q) * (1 if lay == 0 else -1)), .08)
    for lay in (0, 1):
        for i in range(12): t = i / 11 * 2 - 1; s = 1; u, v = np.meshgrid(np.linspace(0, 1, 6), np.linspace(-1, 1, 3), indexing='ij'); d = np.array([.34 * t, 0, 1]); d /= np.linalg.norm(d); l = .34 - .07 * abs(t); P = np.array([.03 * t, -.008 * lay + .012 - .008 * abs(t), .30]) + d * (u * l)[..., None] + np.cross(d, [0, 1, 0]) * (v * .026 * np.sqrt(np.clip((1.02 - u) / .35, 0, 1)))[..., None]; out.append(sheet(P, mix(H(('#4b433e', '#d6cfc1')[lay]), H('#2b2623'), smooth(.6, .9, u)[..., None]), 0, 6, u, 0))
    return join(out)

def poisson():
    def b(p0):
        p = np.stack([np.abs(p0[..., 0]), p0[..., 1], p0[..., 2]], -1); s = smin(ell(p, (0, .002, -.08), (.034, .062, .15)), ell(p, (0, .0, .06), (.020, .038, .16)), .03); return smin(s, ell(p, (0, -.004, -.20), (.020, .030, .06)), .03)
    V, N, F, ao = nets(b, (-.05, -.08, -.28), (.05, .08, .24), .0075); y, z = V[:, 1], V[:, 2]; c = mix(H('#c9cbbd'), H('#3f4a38'), smooth(-.005, .03, y)[:, None]); c = mix(c, H('#8c7a4a'), (smooth(.008, .0, np.abs(y - .006)) * .7)[:, None]); c = mix(c, H('#2f382c'), ((np.sin(z * 95 + np.sin(y * 70)) > .55) * smooth(-.015, .02, y) * .6)[:, None]); k = len(V)
    out = [(pack(V, N, c, np.zeros(k), np.full(k, 10), np.zeros(k), np.zeros(k), ao), F)]
    for s in (-1, 1): out.append(ball((s * .021, .012, -.195), .0075, '#0a0a08', 10, 0, 0, 5))
    def fin(root0, root1, tip0, tip1, col='#5b5a40'):
        u, v = np.meshgrid(np.linspace(0, 1, 5), np.linspace(0, 1, 5), indexing='ij'); a = mix(np.array(root0, float), np.array(root1, float), v[..., None]); t = mix(np.array(tip0, float), np.array(tip1, float), v[..., None]); out.append(sheet(mix(a, t, u[..., None]), H(col) * (1 - .3 * (np.arange(5) % 2))[None, :, None], 0, 10, 0, u))
    fin((0, .010, .20), (0, 0, .20), (0, .085, .32), (0, .005, .265)); fin((0, 0, .20), (0, -.010, .20), (0, .005, .265), (0, -.08, .315)); fin((0, .058, -.09), (0, .036, .06), (0, .105, -.02), (0, .062, .09)); fin((0, -.036, .03), (0, -.026, .12), (0, -.080, .075), (0, -.045, .14))
    for s in (-1, 1): fin((s * .030, -.012, -.13), (s * .030, -.028, -.125), (s * .075, -.030, -.055), (s * .050, -.055, -.065))
    return join(out)

# Avant-bras et main droite du joueur : poignet à l'origine, doigts vers -y, dos vers +z, pouce vers +x. Trois doigts.
DA = [(.030, -.172, .002), (.037, -.288, .003), (.040, -.372, -.001), (.041, -.432, -.008)]
DB = [(-.036, -.160, -.002), (-.047, -.266, -.002), (-.051, -.342, -.006), (-.053, -.396, -.013)]
DT = [(.032, -.040, -.010), (.079, -.108, -.022), (.108, -.182, -.028), (.121, -.238, -.034)]
RD = ((.0275, .0235, .0205, .0165), (.0265, .0225, .0195, .0155), (.0300, .0265, .0235, .0180))
def digit(p, J, r):
    s = None
    for i in range(3):
        a, b = np.array(J[i]), np.array(J[i + 1]); m = (a + b) / 2; c = chain(p, [(*a, r[i]), (*(m + [0, 0, -.0025]), (r[i] + r[i + 1]) / 2 * .955), (*b, r[i + 1])], .006); s = c if s is None else smin(s, c, .005)  # pulpe entre les plis
        if i: s = smin(s, ell(p, a + [0, 0, .004], (r[i] * 1.06, r[i] * .85, r[i] * .98)), .008)  # articulation
    t = np.array(J[3]); d = t - np.array(J[2]); d /= np.linalg.norm(d); return smin(s, ell(p, t - d * .012 + [0, 0, -.004], (r[3] * 1.08, .024, r[3] * .98)), .008)
def ongle(p, J, r):
    """Distance à la plaque de l'ongle : coquille bombée posée sur la dernière phalange."""
    t, d = np.array(J[3]), np.array(J[3]) - np.array(J[2]); d /= np.linalg.norm(d); x = np.cross(d, [0, 0, 1.]); x /= np.linalg.norm(x); z = np.cross(x, d); q = p - (t - d * .006); u, v, w = q @ x, q @ d, q @ z
    R = r * .98; bord = np.maximum(np.abs(u) / (R * .80) - 1, np.maximum(v - .0215 + 14 * u * u, -v - .017 + 9 * u * u) / .012) * .010; return np.maximum(np.abs(np.sqrt(u * u + (w + .003) ** 2) + np.clip(v, -.02, .03) * .05 - R) - .0013, bord)
def bras(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; q = np.stack([x, y, z / .84], -1)
    s = chain(q, [(0, .68, 0, .058), (0, .56, 0, .070), (0, .44, 0, .071), (0, .26, 0, .056), (0, .12, 0, .043), (0, .0, 0, .039)], .04); s = smin(s, ell(p, (.030, .48, -.012), (.040, .13, .045)), .03); s = smin(s, ell(p, (-.030, .45, -.018), (.036, .15, .042)), .03); s = smin(s, ell(p, (-.026, .018, .018), (.014, .020, .014)), .016)
    a = np.arctan2(x, z + .004); m = smooth(1.30, .95, np.abs(a) + .25 * smooth(.16, .05, y)) * smooth(.055, .085, y) * smooth(.66, .60, y); row = (.60 - y) / .062; h = 0
    for k in (0, 1):  # écailles cornées imbriquées, en quinconce
        c = a / .50 + .5 * k; cu = c - np.round(c); v = (row - k * .5 + 1.1 * cu * cu) % 1.0; h = np.maximum(h, (.0012 + .0062 * v ** .8) * smooth(1.0, .965, v) * smooth(.5, .40, np.abs(cu)))
    return s - h * m
def paume(p):
    q = np.stack([p[..., 0], p[..., 1], p[..., 2] / .74], -1); s = chain(q, [(.004, .03, 0, .040), (.010, -.03, 0, .042), (.026, -.10, 0, .038), (.030, -.165, 0, .034)], .03); s = smin(s, chain(q, [(-.006, -.02, 0, .040), (-.024, -.09, 0, .037), (-.034, -.155, 0, .033)], .03), .03)
    s = smin(s, ell(p, (.044, -.070, -.020), (.027, .052, .026)), .025); s = smin(s, ell(p, (-.036, -.075, -.017), (.022, .055, .020)), .022)
    for J, r in ((DA, .0045), (DB, .0042)):
        k = np.array(J[0]); s = smin(s, ell(p, k + [0, .004, .010], (.019, .020, .017)), .016); s = smin(s, chain(p, [(k[0] * .3, .02, .026, .004), (k[0] * .75, -.09, .0262, r), (k[0], -.150, .0245, r)], .01), .014)  # jointure, tendon
    s = smin(s, chain(p, [(-.022, -.02, .024, .0028), (-.008, -.07, .0275, .0030), (.004, -.12, .0268, .0026)], .01), .008); return smin(s, chain(p, [(.024, .01, .023, .0026), (.034, -.06, .0225, .0028), (.012, -.105, .0268, .0024)], .01), .008)  # veines
def doigts(p): return np.stack([digit(p, J, r) for J, r in zip((DA, DB, DT), RD)], -1)
def ongles(p): return np.stack([ongle(p, J, r[3]) for J, r in zip((DA, DB, DT), RD)], -1).min(-1)
def avant_bras(p):
    out = np.full(p.shape[:-1], .05, np.float32); y = p[..., 1]; g = y > -.06; o = np.full_like(out, 9.); o[g] = bras(p[g]); h = y < .09; q = p[h]; d = doigts(q); s = smin(paume(q), smin(d[..., 0], d[..., 1], .010), .016); s = smin(s, d[..., 2], .022); s = np.minimum(-smin(-s, ongles(q) - .0012, .001), ongles(q))
    w = np.full_like(out, 9.); w[h] = s; return smin(o, w, .025)
def main(h):
    V, N, F, ao = nets(avant_bras, (-.12, -.47, -.10), (.16, .70, .11), h); n = len(V); y = V[:, 1]; d = doigts(V); k = d.argmin(1); b0, b1, w = np.zeros(n), np.ones(n), smooth(.035, -.035, y); b0[y < -.04] = 1; w[y < -.04] = 0; pli = np.zeros(n)
    for j, (J, r) in enumerate(zip((DA, DB, DT), RD)):
        for i in range(3):
            a, b = np.array(J[i]), np.array(J[i + 1]); u = (b - a) / np.linalg.norm(b - a); s = (V - a) @ u; e = (.035 if j == 2 else .020) if i == 0 else .013; t = smooth(-e, e, s) * (1 if i else smooth(.022, .004, d[:, j])); g = (k == j) & (t > 0); b0[g] = 1 if i == 0 else 1 + 3 * j + i; b1[g] = 2 + 3 * j + i; w[g] = t[g]
            pli = np.maximum(pli, (k == j) * np.exp(-(s / (.016 if i else .013)) ** 2) * (d[:, j] < .006))  # plis de peau aux articulations
    ng = ongles(V) < .0009; back = smooth(-.3, .6, N[:, 2]); a = np.arctan2(V[:, 0], V[:, 2] + .004); ec = smooth(1.30, .95, np.abs(a) + .25 * smooth(.16, .05, y)) * smooth(.055, .085, y)
    c = mix(H('#a48974'), H('#7a604d'), back[:, None]); c = mix(c, H('#57402f'), (pli * .55 * back)[:, None]); c = mix(c, H('#664d3c'), (smooth(-.30, -.43, y) * .4)[:, None]); c = mix(c, H('#5a5245'), (ec * .92)[:, None]); c = c * (1 - .35 * (1 - ao))[:, None]; c[ng] = H('#8d7a68')
    part = b0 * 16 + b1; return pack(V, N, c, np.where(ng, 1, ec * .5) * .1, part, w, pli, ao), F

if __name__ == '__main__':
    out, meta, o = sys.argv[1], {}, 0
    with open(f'{out}/faune.bin', 'wb') as fh:
        for name, (V, F) in {'brouteur0': brouteur(.016), 'brouteur1': brouteur(.042), 'oiseau0': oiseau(), 'oiseau1': oiseau(True), 'poisson': poisson(), 'main': main(.0024)}.items():
            i = F.astype('<u4').tobytes(); fh.write(V.tobytes()); fh.write(i); meta[name] = [o, len(V), o + V.nbytes, F.size]; o += V.nbytes + len(i); print(name, len(V), 'sommets', len(F), 'triangles')
    json.dump(meta, open(f'{out}/faune.json', 'w'))
