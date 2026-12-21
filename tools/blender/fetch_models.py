"""Télécharge des modèles CC0 de Poly Haven (blend + textures) dans un dossier de travail hors git.

python -I tools/blender/fetch_models.py <dossier> <résolution> <nom> [<nom>...]
Vérifie la somme MD5 annoncée par Poly Haven pour chaque fichier.
"""
import hashlib, json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

OUT, RES, NAMES = sys.argv[1], sys.argv[2], sys.argv[3:]


def read(url):
    if not url.startswith(('https://api.polyhaven.com/', 'https://dl.polyhaven.org/')):
        raise ValueError(url)
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=300) as r:
        return r.read()


def save(job):
    path, info = job
    if os.path.exists(path) and hashlib.md5(open(path, 'rb').read()).hexdigest() == info['md5']:
        return 0
    data = read(info['url'])
    if hashlib.md5(data).hexdigest() != info['md5']:
        raise ValueError('somme fausse : ' + path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(data)
    return len(data)


jobs = []
for n in NAMES:
    f = json.loads(read(f'https://api.polyhaven.com/files/{n}'))['blend'][RES]['blend']
    root = os.path.abspath(os.path.join(OUT, n))
    jobs.append((os.path.join(root, n + '.blend'), f))
    for rel, inc in f.get('include', {}).items():
        p = os.path.abspath(os.path.join(root, rel))
        if not p.startswith(root + os.sep):
            raise ValueError(rel)
        jobs.append((p, inc))
print(len(jobs), 'fichiers', round(sum(i['size'] for _, i in jobs) / 1e6), 'Mo', flush=True)
with ThreadPoolExecutor(8) as ex:
    print('reçu', round(sum(ex.map(save, jobs)) / 1e6), 'Mo')
