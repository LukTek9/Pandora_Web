"""Placement des rameaux, sans dépendance à Blender."""
import numpy as np


def axes(T):
    y = T[:, 3:6] / np.linalg.norm(T[:, 3:6], axis=1, keepdims=True); z = T[:, 6:9]; z = z - y * (z * y).sum(1, keepdims=True); z = z / np.linalg.norm(z, axis=1, keepdims=True); return np.stack([np.cross(y, z), y, z], 1)


def expand(V, I, T):
    """Rameau (V, I) recopié selon les lignes T (position 3, direction 3, face 3, échelle, ...) d'un arbre."""
    n = len(T); R = axes(T); P = np.einsum('vk,tkc->tvc', V[:, :3], R) * T[:, None, 9:10] + T[:, None, :3]; N = np.einsum('vk,tkc->tvc', V[:, 3:6], R)
    O = np.concatenate([P, N, np.broadcast_to(V[None, :, 6:], (n, len(V), 6))], 2).reshape(-1, 12); return O, (I[None] + np.arange(n)[:, None] * len(V)).ravel()


def frame(T):
    """Repère de chaque rameau en quaternion (x, y, z, w)."""
    from scipy.spatial.transform import Rotation
    return Rotation.from_matrix(np.swapaxes(axes(T), 1, 2)).as_quat()
