# État du chantier (à relire après une interruption)

Phase en cours : bibliothèque de flore et de roches fabriquée hors ligne (Python + Blender) ; critique sur un seul lieu témoin, la forêt de jour (graine 55, `-875.19,556.15,0.90`).

## Fait
- Feuilles, écorces, rameaux, 6 espèces d'arbres x 6 variantes, jeunes arbres, sous-bois : `tools/blender/` vers `assets/flore`.
- Ramification par ordres, charpentières, branches, rameaux (`grow` dans `flora_gen.py`), cartes cuites, imposteurs, 3 niveaux de détail.
- Relevés (Poly Haven) avec niveaux de détail : roches, troncs, souches, débris, pans de falaise (`scans.py`).
- Image : balance des blancs automatique sur deux axes, courbe et exposition calées sur 12 photos de forêt (`scratch/stat.py`).
- Îles en blocs érodés continus (`src/isles.js`) ; dix écorces, contreforts et racines ; soleil voilé selon la météo (`sky.voile` : null, ou 0 à 1 pour forcer).
- Roche en grands blocs fracturés (`rockF` dans `src/terrain.js`, copie `rockD` dans `src/gen/world.js`), détail fin par photos ; noirs et saturation calés sur les photos ; écorce sans motif répété.
- Litière plus dense et fondue dans l'humus ; joints de roche irréguliers (blocs voisins soudés).
- Bois mort, chicots, houppiers ajourés, litière fragmentée.
- Dix critiques du lieu témoin, toutes les images reconnues à chaque fois. Détail dans `docs/REALISME.md`.

- Lot navigateur : WGSL réécrit sans pointeur `storage` ni texture de stockage en argument (`src/wgsl.js`), 120 modules acceptés par naga 29, panneau d'erreurs (`src/diag.js`). Firefox : corrigé, à confirmer par l'utilisateur.

- Départ : place et cap dégagés autour de la ripisylve (`depart` dans `src/gen/world.js`), vu sur neuf graines.

- Falaises sans appareil de briques, écume ajourée, étalonnage calé sur des photos (`src/post.js`), pieds de troncs courts avec nœuds.
- Référence Cycles (`tools/blender/ref.py`), sondes de lumière indirecte et horizon du relief (`src/probes.js`), écarts mesurés dans `docs/REALISME.md`. Vignette retirée ; bruit de capteur léger.

- Contacts et usure : carte des pieds, feuilles abîmées, frondes mortes, chaume, racines enterrées. Critiques 8, 9 et 10 : 21/21 reconnues.
- Son synthétisé (`src/sound.js`, touche M), contrôlé par `node tools/son.mjs 55` (niveaux et bandes ; jamais écouté par une oreille).

**Suite décidée le 22 décembre 2026** : îles, eau, nuit, faune, mains, puis défauts du départ de la graine 12, critique neuf, défauts du critique 10, vitesse. Un commit par sujet. Tout doit rester propre à Velunor.

- Îles : dalles de pierre ponce claire, inclinées, à bancs en corniche et dessous alvéolé (tafoni). Les anciens blocs à racines de pierre ressemblaient trop à une œuvre connue.
- Eau : teintes naturelles, chutes en filets, embruns légers, fond immergé sans reflet.
- Nuit : planète géante, sol et plantes luisants, ondes au passage et repli des éventails supprimés (trop proches d'une œuvre connue). À la place : petite lune avec phase (17 h à 7 h), arche de débris coupée par l'ombre de Velunor, étoiles et voie lactée, rares lucioles jaunes, ressac à peine luisant (`src/sky.js`, `src/fauna.js`).
- Faune : brouteurs à toison et à mufle tombant (inspirés du tapir et du saïga), grands voiliers, poissons. Corps fabriqués par `python tools/fauna_gen.py assets` (champ de distance maillé), pattes à deux os posées sur le sol, seize couches de pelage à moins de 16 m (`src/fauna.js`). Les anciennes bêtes cuirassées et les planeurs sont retirés.
- Mains : avant-bras et main sculptés par le même outil (trois doigts dont un pouce, ongles, jointures, tendons, veines, écailles en quinconce), onze os par bras, peau à pores et plis (`brasMain` dans `src/shapes.js`, pose dans `src/player.js`). Jambes et torse restent des tubes.
- Départ de la graine 12 : ombres débouchées (cimes laissant passer un quart du ciel, rebonds dans les creux, écorce moins sombre, exposition locale plus forte dans l'ombre) ; herbe dont chaque brin tourne, s'allonge et jaunit à part, en nappes hautes et rases.

## À faire, dans l'ordre
1. Fait : critique 11 (21/21 reconnues), puis eau, roche, contacts, pelage et nuit repris (voir `docs/REALISME.md`). Îles refaites en cuestas (front haut, bord mince, échancrures, terrasse), jamais imbriquées ; pans de falaise à la teinte de la paroi.
2. Défauts du critique 10 : parois (étirement, marches), rameaux fins dans les houppiers et arbustes, sol plus dense, branches et racines moins tubulaires, ombres bouchées ; arc strié dans le ciel (vue `-899,570,5.5`, 15 h), taches orangées et pointillés sur la roche.
3. Critique 12 ; arrêt après trois critiques sans progrès.
4. Nettoyage (`buildRock`, éventails inutilisés dans `src/plants.js`), tests, mesures au repos, `REPORT.md`.

## Commandes
- Python : `scratch/venv/Scripts/python` ; Blender : `C:\Users\enaf9\Tools\blender\blender-5.3.1-windows-x64\blender.exe -b --factory-startup --disable-autoexec --python <script> -- <arguments>`.
- Bibliothèque : `leaf_atlas.py scratch/mod scratch/acg scratch/lib`, `-I bark.py scratch/dl2k scratch/mod scratch/lib`, `flora_gen.py scratch/lib`, Blender `bake_cards.py -- scratch/lib`, Blender `scans.py -- scratch/mod scratch/lib`, `pack_flora.py scratch/lib assets/flore [--sans-textures] [--sans-releves]`.
- Serveur : `node serve.mjs 3123`. Vues étalon, planche et statistiques : `bash scratch/std.sh scratch/<dossier>` (`CLEAR=1` devant si le générateur ou les planches changent).
- Lot pour le critique : captures dans `scratch/<dossier>/brut`, puis `scratch/packw.py <dossier> <graine> <n photos>`.
- Vérifications : `npm test`, `node tools/marche.mjs 55`, `node tools/bench.mjs 55`, `node tools/son.mjs 55`, `node tools/naga.mjs` après tout changement de nuanceur.

## Pièges
- Pas de commentaire `//` au milieu d'une ligne WGSL : image noire.
- FPS à mesurer machine au repos seulement (vérifier qu’aucun jeu ne tourne). Le 21 décembre 2026, après la roche fracturée : moyenne 121, 1 % bas 55 à 79 ; plus lents : ripisylve 106, hautes-terres 107, forêt 117.
- `rocky` (JS) et `rockD`/`rockM` (WGSL) doivent rester accordés.
- Les `.blend` téléchargés s'ouvrent sans script (`--disable-autoexec`).
- Pans de falaise (espèce 12) : la teinte de l'instance porte l'angle de basculement.
