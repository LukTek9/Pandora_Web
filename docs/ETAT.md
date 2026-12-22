# État du chantier (à relire après une interruption)

Phase en cours : bibliothèque de flore et de roches fabriquée hors ligne (Python + Blender) ; critique sur un seul lieu témoin, la forêt de jour (graine 55, `-875.19,556.15,0.90`).

## Fait
- Feuilles, écorces, rameaux, 6 espèces d'arbres x 6 variantes, jeunes arbres, sous-bois : `tools/blender/` vers `assets/flore`.
- Ramification par ordres, charpentières, branches, rameaux (`grow` dans `flora_gen.py`), cartes cuites, imposteurs, 3 niveaux de détail.
- Relevés (Poly Haven) avec niveaux de détail : roches, troncs, souches, débris, pans de falaise (`scans.py`).
- Image : balance des blancs automatique sur deux axes, courbe et exposition calées sur 12 photos de forêt (`scratch/stat.py`).
- Îles en blocs érodés continus (`src/isles.js`) ; dix écorces, contreforts et racines ; soleil voilé selon la météo (`sky.voile` : null, ou 0 à 1 pour forcer).
- Roche en blocs fracturés à deux échelles (`rockF` dans `src/terrain.js`, copie `rockD` dans `src/gen/world.js`), éclats de près (`rockE`) ; noirs et saturation calés sur les photos ; écorce sans motif répété.
- Litière plus dense et fondue dans l'humus ; joints de roche irréguliers (blocs voisins soudés).
- Roche à facettes et joints fins ; bois mort, chicots, houppiers ajourés, litière fragmentée.
- Sept critiques du lieu témoin, toutes les images reconnues à chaque fois. Détail dans `docs/REALISME.md`.

- Lot navigateur : WGSL réécrit sans pointeur `storage` ni texture de stockage en argument (`src/wgsl.js`), 120 modules acceptés par naga 29, panneau d'erreurs (`src/diag.js`). Firefox : corrigé, à confirmer par l'utilisateur.

- Départ : place et cap dégagés autour de la ripisylve (`depart` dans `src/gen/world.js`), vu sur neuf graines.

- Falaises sans appareil de briques, écume ajourée, étalonnage calé sur des photos (`src/post.js`), pieds de troncs courts avec nœuds.

## À faire, dans l'ordre
1. Référence Cycles du lieu témoin, même caméra et même soleil (`tools/blender/ref.py`) ; écarts mesurés dans `docs/REALISME.md`.
2. Lumière indirecte : l'ambiante `amb()` (`src/common.js`) est un dégradé de trois couleurs, sans rebond local. Sondes autour du joueur et sous le couvert, mises à jour peu à peu ; reflets locaux pour l'eau et la roche mouillée.
3. Contacts et usure : humidité, mousse, terre au pied des troncs et des roches, dépôts dans les creux.
4. Fissures de falaise encore trop régulières (graine 12, départ, à droite).
5. Critique neuf avant et après la lumière indirecte, mêmes vues ; vitesse remesurée.
6. Bord des îles, eau, nuit, faune, mains ; boucle de critique complète ; son (Web Audio, touche muet).
7. Nettoyage (`buildRock`, éventails inutilisés dans `src/plants.js`), tests, mesures, `REPORT.md`.

## Commandes
- Python : `scratch/venv/Scripts/python` ; Blender : `C:\Users\enaf9\Tools\blender\blender-5.3.1-windows-x64\blender.exe -b --factory-startup --disable-autoexec --python <script> -- <arguments>`.
- Bibliothèque : `leaf_atlas.py scratch/mod scratch/acg scratch/lib`, `-I bark.py scratch/dl2k scratch/mod scratch/lib`, `flora_gen.py scratch/lib`, Blender `bake_cards.py -- scratch/lib`, Blender `scans.py -- scratch/mod scratch/lib`, `pack_flora.py scratch/lib assets/flore [--sans-textures] [--sans-releves]`.
- Serveur : `node serve.mjs 3123`. Vues étalon, planche et statistiques : `bash scratch/std.sh scratch/<dossier>` (`CLEAR=1` devant si le générateur ou les planches changent).
- Lot pour le critique : captures dans `scratch/<dossier>/brut`, puis `scratch/packw.py <dossier> <graine> <n photos>`.
- Vérifications : `npm test`, `node tools/marche.mjs 55`, `node tools/bench.mjs 55`, `node tools/naga.mjs` après tout changement de nuanceur.

## Pièges
- Pas de commentaire `//` au milieu d'une ligne WGSL : image noire.
- FPS à mesurer machine au repos seulement (vérifier qu’aucun jeu ne tourne). Le 21 décembre 2026, après la roche fracturée : moyenne 121, 1 % bas 55 à 79 ; plus lents : ripisylve 106, hautes-terres 107, forêt 117.
- `rocky` (JS) et `rockD`/`rockM` (WGSL) doivent rester accordés.
- Les `.blend` téléchargés s'ouvrent sans script (`--disable-autoexec`).
- Pans de falaise (espèce 12) : la teinte de l'instance porte l'angle de basculement.
