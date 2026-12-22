# Velunor : état du projet (2026-12-21)

Île procédurale de 4 × 4 km, explorée à la première personne, en three.js r188 (WebGPU), rendue en 2560 × 1440.

## Lancer

```
npm start
```

Puis ouvrir `http://localhost:3000/` dans Chrome ou Edge récent. WebGPU est obligatoire. Il faut Node.js ; aucun paquet à installer pour jouer. Le chargement prend environ 24 s sur le PC de test, à chaque ouverture.

Adresse : `?seed=12` donne une autre île, `?hour=20` fixe l'heure, `?at=x,z,angle` fixe le départ.

## Touches

| Touche | Action |
|---|---|
| Souris | regarder (cliquer pour capturer) |
| ZQSD, WASD ou flèches | marcher, nager |
| Maj | courir |
| Espace | sauter, remonter à la surface |
| C ou Ctrl | s'accroupir, plonger |
| T, Maj+T | avancer ou reculer l'heure |
| H | afficher ou masquer l'aide |
| F | images par seconde |

## Contenu

- **Relief et eau** : érosion et drainage calculés sur toute la carte. Les rivières descendent toujours et finissent dans la mer. Lacs, cascades, ressac.
- **Biomes** : forêt, mangrove, ripisylve, prairie, hautes terres, côte, îles suspendues. Ils dépendent de l'humidité, de l'altitude et de la pente.
- **Flore** : arbres, éventails, fougères, roseaux, buissons, fleurs, herbe, lianes.
- **Réactions au joueur** : l'herbe se couche, les éventails se plient, les roseaux s'allument, les bulbes lâchent des spores, le sol garde des empreintes lumineuses la nuit, l'eau forme des ronds.
- **Faune** : troupeaux cuirassés qui fuient, planeurs, bancs de poissons, essaims lumineux.
- **Ciel** : cycle jour et nuit, nuages volumétriques, planète à anneaux.

## Architecture

| Fichier | Rôle |
|---|---|
| `src/gen/` | génération de l'île : fonctions pures, exécutées dans un worker et testées sous Node |
| `src/main.js` | démarrage, ordre des passes, un seul encodeur GPU par image |
| `src/terrain.js`, `src/water.js` | terrain et eau par quadtree CDLOD, matières PBR |
| `src/flora.js`, `src/plants.js` | formes des plantes ; tri sur le GPU, niveaux de détail, imposteurs |
| `src/fauna.js`, `src/player.js` | animaux, joueur, collisions |
| `src/interact.js` | traces, ronds dans l'eau, spores |
| `src/isles.js` | îles suspendues |
| `src/sky.js`, `src/post.js` | ciel, ombres du relief, occlusion, brume, TAA, bloom, étalonnage |
| `src/texworker.js` | décodage des textures |
| `tools/` | captures (`shot`), mesure (`bench`), vérification en mouvement (`marche`), carte (`map`) |

## Performances mesurées

Ryzen 7 7800X3D, Radeon RX 9070 XT, Chrome sans fenêtre, 2560 × 1440, sans synchronisation verticale, graine 7, 10 h, marche en cercle pendant 5 s par vue. GPU occupé à 0,1 % avant la mesure.

| Vue | Moyenne (images/s) | 1 % bas (images/s) | Pire image (ms) |
|---|---|---|---|
| Forêt | 193 | 111 | 10 |
| Mangrove | 211 | 115 | 10 |
| Ripisylve | 185 | 111 | 10 |
| Prairie | 218 | 106 | 17 |
| Hautes terres | 238 | 124 | 9 |
| Côte | 239 | 115 | 13 |
| Îles suspendues | 228 | 127 | 8 |
| Vue aérienne | 211 | 113 | 13 |

- Ces mesures datent de la première livraison. Depuis les corrections de réalisme : 156 à 217 images/s de moyenne et 1 % bas de 90 à 120 (graine 55). Le réalisme n'est pas validé : trois critiques sur trois reconnaissent tous les rendus. Détail et suite dans `docs/REALISME.md`.
- L'objectif de 120 images/s est tenu en moyenne partout. Le 1 % bas passe sous 120 dans six vues sur huit.
- Course de 45 s depuis le point de départ : 8 620 images, dont 7 de plus de 11 ms ; la pire dure 17 ms. Cause : le ramasse-miettes de Chrome, qui libère les objets WebGPU.
- Une vue bouchée par du feuillage tout proche a coûté 8,3 ms par image (mesure faite avant le regroupement des passes, non refaite).
- Non mesuré : de nuit, sur une autre carte graphique, dans une fenêtre visible.

## Vérifications

- `npm test` : 7 tests sur 7 (graine reproductible, rivières, lacs, plantes, biomes).
- `tools/marche.mjs`, graines 7 et 12, 22 contrôles sur 22 : huit touches de direction, course, saut, touche T, environ 50 m de marche dans chaque biome sans passer sous le sol ni dans un tronc, nage, plongée, remontée, console sans erreur.
- `renders/` : chaque biome de jour et de nuit, vues aériennes, cascade, lac, crépuscule, troupeau, poissons, empreintes, et deux vues de la graine 12.

Pour relancer ces outils : `npm install`, `node serve.mjs 3123`, puis `node tools/bench.mjs` ou `node tools/marche.mjs`.

## Navigateurs

- Chrome : fonctionne, essayé par l'utilisateur.
- Firefox 162 : corrigé, à confirmer. Son validateur WGSL (naga) refuse en argument de fonction les pointeurs `storage` et l'écriture dans les textures de stockage ; `src/wgsl.js` les remplace par les variables globales avant compilation, dans tous les navigateurs. Le 22 décembre 2026, les 120 nuanceurs passent naga 29.0.1 (`node tools/naga.mjs`, paquet Python `wgpu` 0.33.0). La version de naga de Firefox peut différer, et ce contrôle ne couvre pas la création des pipelines ni les limites du navigateur. Pas vu dans un vrai Firefox.
- Écran noir d'une quinzaine de secondes au démarrage, possible dans tout navigateur : l'horodatage de la première image pouvait précéder l'horloge du jeu, et le pas de temps négatif faisait diverger la balance des blancs. Corrigé ; reproduit puis vérifié dans Chrome sans fenêtre.
- Accélération graphique désactivée, nuanceur refusé, périphérique perdu ou chargement immobile depuis 30 s : un panneau l'indique, avec copie des erreurs et rechargement (`src/diag.js`). Tous vérifiés dans Chrome, sauf la perte du périphérique.

## Défauts restants

- Le réalisme n'atteint pas celui d'une photo : les couronnes d'arbres se répètent, la roche des hautes terres est uniforme, la plage est assez nue.
- Le bord des îles suspendues montre des dalles hexagonales nues ; la végétation basse n'apparaît que près du joueur.
- Les changements de niveau de détail se font par tramage, visible si l'on regarde de près.
- Une plaque d'écume trop blanche apparaît au sommet de certaines cascades.
- Les ronds dans l'eau sont calculés, mais peu visibles sur les captures.
- Au loin, les éventails sont un peu pâles.
- Aucun son. Aucune prise en charge des manettes ni des écrans tactiles.
- Le chargement est refait à chaque ouverture ; `?cache` garde le monde dans le navigateur, mais cette option sert au développement.
