"""Étalonne une référence Cycles comme le moteur (mesure de lumière et courbe de src/post.js) : tone.py ref.npy sortie.jpg base"""
import sys
import numpy as np
from PIL import Image
c = np.load(sys.argv[1]).astype('f8'); base = float(sys.argv[3]); H, W = c.shape[:2]; lum = lambda q: q @ [0.2126, 0.7152, 0.0722]
v, u = np.mgrid[0:H, 0:W]; k = np.exp(-5 * (((u + .5) / W - .5) ** 2 + ((v + .5) / H - .55) ** 2)); s = (k * np.log2(np.clip(lum(c) * base, .004, 1.6))).sum() / k.sum(); g = base * np.clip(0.135 / 2 ** s, .5, 6) ** .8; print('exposition', base, '->', g, 'moyenne', 2 ** s)
x = c * g * .8; t = np.clip(x * (2.35 * x + .17) / (x * (2.28 * x + .8) + .16), 0, 1); Image.fromarray((np.where(t < .0031308, t * 12.92, 1.055 * t ** (1 / 2.4) - .055) * 255).astype('u1')).save(sys.argv[2], quality=92)
