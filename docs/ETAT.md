# État du chantier (à relire après une interruption)

Phase en cours : bibliothèque de flore fabriquée hors ligne (Python + Blender), un seul lieu témoin en forêt de jour.

## Fait
- `tools/blender/fetch_models.py` : 38 modèles Poly Haven dans `scratch/mod` (matière des feuilles, écorces, roches).
- `tools/blender/leaf_atlas.py` : planches de feuilles `scratch/lib/leafA_*`, `leafB_*`, `leaves.json`.
- `tools/blender/bark.py` : six écorces 2K `scratch/lib/bark_*`.
- `tools/blender/flora_gen.py` : rameaux, 5 espèces d'arbres x 6 variantes, 11 familles de sous-bois, dans `scratch/lib/flora.npz`.
- `tools/blender/common.py`, `flora_gen_mesh.py` : matériaux Blender, maillage du bois.

- `tools/blender/bake_cards.py`, `pack_flora.py` : cartes cuites et bibliothèque `assets/flore` (69 Mo).
- `src/flore.js` (chargeur) et `src/flora.js` (3 niveaux de détail, rameaux instanciés sur les 128 arbres proches, imposteurs) : en place, vus en forêt de jour.

## À faire, dans l'ordre
1. Lumière du sous-bois (exposition, indirect), netteté, collets et racines.
2. Roches et bois mort (scans avec LOD), sol du sous-bois.
3. Référence Cycles de la même vue, critique neuf sur ce lieu seul.
4. Défauts francs du tour 3 (`docs/REALISME.md`, point 1).
5. Autres biomes, nuit, îles, eau, faune, mains ; boucle de critique complète ; son.

## Commandes
- Python : `scratch/venv/Scripts/python` ; Blender : `C:\Users\enaf9\Tools\blender\blender-5.3.1-windows-x64\blender.exe -b --factory-startup --python <script> -- <arguments>`.
- Serveur : `node serve.mjs 3123`. Captures : `scratch/round.mjs` (profil `scratch/prof2`, `CLEAR=1` si le générateur ou les planches changent).
- Vérifications : `npm test`, `node tools/marche.mjs 55`, `node tools/bench.mjs`.

- Bibliothèque : `leaf_atlas.py scratch/mod scratch/acg scratch/lib`, `-I bark.py scratch/dl2k scratch/mod scratch/lib`, `flora_gen.py scratch/lib`, Blender `bake_cards.py -- scratch/lib`, `pack_flora.py scratch/lib assets/flore [--sans-textures]`.

## Pièges
- Pas de commentaire `//` au milieu d'une ligne WGSL : image noire.
- `rocky` (JS) et `rockD`/`rockM` (WGSL) doivent rester accordés.
- Les `.blend` téléchargés s'ouvrent sans script (`--disable-autoexec`).
