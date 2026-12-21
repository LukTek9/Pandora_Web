"""Maillage du bois (colonne « feuille » : 0 tronc, 0,1 branches et racines, dont l'écorce suit l'axe) d'un arbre à partir de son squelette (même calcul que src/trees.js)."""
import numpy as np

SEG = [lambda r: 20 if r > 0.4 else 14 if r > 0.15 else 9 if r > 0.05 else 5 if r > 0.02 else 4, lambda r: 12 if r > 0.4 else 8 if r > 0.15 else 5 if r > 0.05 else 3, lambda r: 7 if r > 0.4 else 5 if r > 0.15 else 3]
MINR = [0, 0.05, 0.13]  # part du rayon du tronc sous laquelle une branche est omise


def wood(ch, cn, ring, hs, layer, lod):
    V, I, b, s0 = [], [], 0, 0
    for ci, n in enumerate(cn):
        c = ch[s0:s0 + n]; s0 += n; r = c[:, 3]
        if n < 2 or (ci and r.max() < MINR[lod] * r0): continue
        if ci == 0: r0 = r[min(2, n - 1)]
        if lod: k = np.unique(np.r_[0:n:lod + 1, n - 1]); c = c[k]; n = len(c); r = c[:, 3]
        base = ci == 0 and ring is not None
        P = c[:, :3].astype(float); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
        seg = ring.shape[1] // (1, 2, 4)[lod] if base else SEG[lod](r[min(1, n - 1)])
        if base:  # pied à contreforts : anneaux de la grille, puis tronc
            hh = hs[::(1, 1, 2)[lod]]; up = P[P[:, 1] > hs[-1] + 0.3]; k0 = len(P) - len(up); y = np.r_[hh, up[:, 1]]; cols = np.array([np.interp(y, P[:, 1][:k0 + 1] if len(up) else P[:, 1], c[:k0 + 1, j] if len(up) else c[:, j]) for j in (0, 2, 3, 4, 5, 6)]).T
            cols[len(hh):] = np.c_[up[:, 0], up[:, 2], c[k0:, 3:7]]; P = np.c_[cols[:, 0], y, cols[:, 1]]; c = np.c_[P, cols[:, 2:]]; n = len(P); r = c[:, 3]; T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); T[:len(hh)] = (0, 1, 0)
        N = np.cross(T[0], (0, 1, 0) if abs(T[0][1]) < 0.9 else (0, 0, 1)); L = 0.0; ang = np.arange(seg + 1) / seg * 2 * np.pi; rows = []; rep = max(1, round(2 * np.pi * r[0] / 0.9)) if not base else 1; vs = rep / (2 * np.pi * max(r[0], 1e-3)) if not base else 0.4
        vs = min(vs, 3.0)
        for k in range(n):
            N = N - T[k] * N.dot(T[k]); N /= np.linalg.norm(N) + 1e-9
            if base and k == 0: N = np.array([1.0, 0, 0])
            B = np.cross(N, T[k]) if base else np.cross(T[k], N); L += np.linalg.norm(P[k] - P[k - 1]) if k else 0; q = np.cos(ang)[:, None] * N + np.sin(ang)[:, None] * B; rr = np.full(seg + 1, r[k])
            if base and k < len(hh):
                f = ring[::(1, 1, 2)[lod]][k][::(1, 2, 4)[lod]]; f = np.concatenate([f, f[:1]]); q = np.cos(f[:, :1]) * N + np.sin(f[:, :1]) * B; rr = f[:, 1]
            elif base:
                rr = r[k] * (1 + 0.05 * np.sin(ang * 3 + P[k][1] * 0.5) + 0.035 * np.sin(ang * 7 - P[k][1] * 0.9))
            rows.append(np.c_[P[k] + q * rr[:, None], q, ang / (2 * np.pi) * (rep if not base else max(1, round(2 * np.pi * np.interp(hs[-1], P[:, 1], r) * 0.4 * 2) / 2)), np.full(seg + 1, L * vs), np.full(seg + 1, layer), np.full(seg + 1, 0.1 if ci else 0.0), np.full(seg + 1, c[k, 5]), np.full(seg + 1, c[k, 4])])
        A = np.concatenate(rows); a = (np.arange(n - 1)[:, None] * (seg + 1) + np.arange(seg)).ravel(); F = np.stack([a, a + 1, a + seg + 1, a + 1, a + seg + 2, a + seg + 1], 1)
        if base: F = F[:, [0, 2, 1, 3, 5, 4]] 
        G = A[:, :3].reshape(n, seg + 1, 3)
        if base:  # normales du relief
            du = np.roll(G[:, :-1], -1, 1) - np.roll(G[:, :-1], 1, 1); dv = np.gradient(G, axis=0)[:, :-1]; nn = np.cross(du, dv); nn = np.concatenate([nn, nn[:, :1]], 1).reshape(-1, 3); nn *= np.sign((nn * A[:, 3:6]).sum(1, keepdims=True)) + 1e-9; A[:, 3:6] = nn / (np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9)
        V.append(A); I.append(F.ravel() + b); b += len(A)
    return np.concatenate(V).astype(np.float32), np.concatenate(I).astype(np.uint32)
