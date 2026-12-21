# État du chantier (à relire après une interruption)

Phase en cours : bibliothèque de flore fabriquée hors ligne (Python + Blender), un seul lieu témoin en forêt de jour.

## Fait
- `tools/blender/fetch_models.py` : 38 modèles Poly Haven dans `scratch/mod` (matière des feuilles, écorces, roches).
- `tools/blender/leaf_atlas.py` : planches de feuilles `scratch/lib/leafA_*`, `leafB_*`, `leaves.json`.
- `tools/blender/bark.py` : six écorces 2K `scratch/lib/bark_*`.
- `tools/blender/flora_gen.py` : rameaux, 5 espèces d'arbres x 6 variantes, 11 familles de sous-bois, dans `scratch/lib/flora.npz`.
- `tools/blender/common.py`, `flora_gen_mesh.py` : matériaux Blender, maillage du bois.

## À faire, dans l'ordre
1. Cuire les rameaux en cartes, écrire la bibliothèque dans `assets/`, la charger dans `src/flora.js`.
2. Roches et bois mort (scans avec LOD), sol du sous-bois, collets de troncs.
3. Référence Cycles de la même vue, critique neuf sur ce lieu seul.
4. Défauts francs du tour 3 (`docs/REALISME.md`, point 1).
5. Autres biomes, nuit, îles, eau, faune, mains ; boucle de critique complète ; son.

## Commandes
- Python : `scratch/venv/Scripts/python` ; Blender : `C:\Users\enaf9\Tools\blender\blender-5.3.1-windows-x64\blender.exe -b --factory-startup --python <script> -- <arguments>`.
- Serveur : `node serve.mjs 3123`. Captures : `scratch/round.mjs` (profil `scratch/prof2`, `CLEAR=1` si le générateur ou les planches changent).
- Vérifications : `npm test`, `node tools/marche.mjs 55`, `node tools/bench.mjs`.

## Pièges
- Pas de commentaire `//` au milieu d'une ligne WGSL : image noire.
- `rocky` (JS) et `rockD`/`rockM` (WGSL) doivent rester accordés.
- Les `.blend` téléchargés s'ouvrent sans script (`--disable-autoexec`).
