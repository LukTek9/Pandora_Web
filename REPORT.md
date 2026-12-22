# Velunor : état du projet (2026-12-22)

Île procédurale de 4 × 4 km, explorée à la première personne, en three.js r188 (WebGPU), rendue en 2560 × 1440.

## Lancer

```
npm start
```

Puis ouvrir `http://localhost:3000/` dans Chrome ou Edge récent. WebGPU est obligatoire. Il faut Node.js ; aucun paquet à installer pour jouer. Le chargement prend environ 24 s sur le PC de test, à chaque ouverture (mesure de la première livraison, non refaite).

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
| M | couper ou remettre le son |
| F | images par seconde |

## Contenu

- **Relief et eau** : érosion et drainage calculés sur toute la carte. Les rivières descendent toujours et finissent dans la mer. Lacs, cascades, ressac.
- **Biomes** : forêt, mangrove, ripisylve, prairie, hautes terres, côte, îles suspendues. Ils dépendent de l'humidité, de l'altitude et de la pente.
- **Flore** : arbres, éventails, fougères, roseaux, buissons, fleurs, herbe, lianes.
- **Réactions au joueur** : l'herbe se couche, les bulbes lâchent des spores, le sol garde des empreintes, l'eau forme des ronds.
- **Faune** : troupeaux de brouteurs à toison qui paissent et fuient, sabots posés sur le sol, grands voiliers, bancs de poissons, lucioles.
- **Son** : synthétisé, sans fichier audio. Vent, feuillage, torrent et mer selon la distance, insectes, voix, pas selon le sol, plongée assourdie.
- **Ciel** : cycle jour et nuit, nuages volumétriques, lune avec phase, arche de débris traversée par l'ombre de la planète, étoiles.

## Architecture

| Fichier | Rôle |
|---|---|
| `src/gen/` | génération de l'île : fonctions pures, exécutées dans un worker et testées sous Node |
| `src/main.js` | démarrage, ordre des passes, un seul encodeur GPU par image |
| `src/terrain.js`, `src/water.js` | terrain et eau par quadtree CDLOD, matières PBR |
| `src/flora.js`, `src/plants.js` | formes des plantes ; tri sur le GPU, niveaux de détail, imposteurs |
| `src/fauna.js`, `src/player.js` | animaux, joueur, collisions |
| `src/interact.js` | traces, ronds dans l'eau, spores |
| `src/sound.js` | ambiance sonore (Web Audio) |
| `src/probes.js` | lumière indirecte par sondes |
| `assets/flore`, `tools/blender/` | bibliothèque de plantes et de roches (147 Mo) et scripts qui la fabriquent |
| `src/isles.js` | îles suspendues |
| `src/sky.js`, `src/post.js` | ciel, ombres du relief, occlusion, brume, TAA, bloom, étalonnage |
| `src/texworker.js` | décodage des textures |
| `tools/` | captures (`shot`), mesure (`bench`), vérification en mouvement (`marche`), carte (`map`) |

## Performances mesurées

Ryzen 7 7800X3D, Radeon RX 9070 XT, Chrome sans fenêtre, 2560 × 1440, sans synchronisation verticale, graine 55, marche en cercle pendant environ 6 s par vue, 22 décembre 2026.

| Vue | Moyenne (images/s) | 1 % bas (images/s) | Pire image (ms) |
|---|---|---|---|
| Forêt | 117 | 71 à 75 | 16 |
| Mangrove | 131 | 72 à 73 | 15 |
| Ripisylve | 111 | 62 à 79 | 37 |
| Prairie | 127 | 70 à 71 | 15 |
| Hautes terres | 114 | 72 à 73 | 15 |
| Côte | 128 | 70 à 72 | 15 |
| Îles suspendues | 124 à 128 | 51 à 72 | 43 |
| Vue aérienne | 127 | 70 à 72 | 15 |

- Deux séries de mesures, aucun autre programme n'occupant la carte graphique juste avant et après.
- Moyenne sous 120 dans trois vues sur huit (forêt, ripisylve, hautes terres). 1 % bas entre 51 et 79 : l'objectif de 120 n'est pas tenu à chaque image.
- Les mesures suivantes datent de la première livraison et n'ont pas été refaites.
- Course de 45 s depuis le point de départ : 8 620 images, dont 7 de plus de 11 ms ; la pire dure 17 ms. Cause : le ramasse-miettes de Chrome, qui libère les objets WebGPU.
- Une vue bouchée par du feuillage tout proche a coûté 8,3 ms par image (mesure faite avant le regroupement des passes, non refaite).
- Non mesuré : de nuit, sur une autre carte graphique, dans une fenêtre visible.

## Photoréalisme : non atteint

Douze critiques neufs ont comparé des rendus à de vraies photos. Tous ont reconnu tous les rendus, avec 90 à 99 % de confiance. Les trois derniers n'ont montré aucun progrès dans le verdict : le travail est arrêté sur ce point. Ce qui trahit encore l'image : berges et parois étirées ou en pointes, sol vert trop propre sous l'herbe, animaux sans muscles lisibles, écume en nappes, quelques troncs suspendus devant les berges, modèles répétés, nuit trop lisible. Détail dans `docs/REALISME.md`.

## Vérifications

- `npm test` : 9 tests sur 9 (graine reproductible, rivières, lacs, plantes, biomes).
- `tools/marche.mjs`, graines 55 et 12, 22 contrôles sur 22 : huit touches de direction, course, saut, touche T, environ 50 m de marche dans chaque biome sans passer sous le sol ni dans un tronc, nage, plongée, remontée, console sans erreur.
- `tools/son.mjs` : niveaux, bandes, pas, plongée, démarrage au clic et touche M contrôlés par calcul. Personne ne l'a encore écouté.
- `tools/naga.mjs` : 126 modules de nuanceur acceptés par le compilateur de Firefox. Firefox lui-même : corrigé, à confirmer par l'utilisateur.
- `renders/` : chaque biome de jour et de nuit, vues aériennes, cascade, lac, crépuscule, troupeau, poissons, empreintes, et deux vues de la graine 12.

Pour relancer ces outils : `npm install`, `node serve.mjs 3123`, puis `node tools/bench.mjs` ou `node tools/marche.mjs`.

## Navigateurs

- Chrome : fonctionne, essayé par l'utilisateur.
- Firefox 162 : corrigé, à confirmer. Son validateur WGSL (naga) refuse en argument de fonction les pointeurs `storage` et l'écriture dans les textures de stockage ; `src/wgsl.js` les remplace par les variables globales avant compilation, dans tous les navigateurs. Le 22 décembre 2026, les 120 nuanceurs passent naga 29.0.1 (`node tools/naga.mjs`, paquet Python `wgpu` 0.33.0). La version de naga de Firefox peut différer, et ce contrôle ne couvre pas la création des pipelines ni les limites du navigateur. Pas vu dans un vrai Firefox.
- Écran noir d'une quinzaine de secondes au démarrage, possible dans tout navigateur : l'horodatage de la première image pouvait précéder l'horloge du jeu, et le pas de temps négatif faisait diverger la balance des blancs. Corrigé ; reproduit puis vérifié dans Chrome sans fenêtre.
- Accélération graphique désactivée, nuanceur refusé, périphérique perdu ou chargement immobile depuis 30 s : un panneau l'indique, avec copie des erreurs et rechargement (`src/diag.js`). Tous vérifiés dans Chrome, sauf la perte du périphérique.

## Défauts restants

- Le réalisme n'atteint pas celui d'une photo : les couronnes d'arbres se répètent, la roche des hautes terres est uniforme, la plage est assez nue.
- La végétation basse n'apparaît que près du joueur.
- Les changements de niveau de détail se font par tramage, visible si l'on regarde de près.
- Une plaque d'écume trop blanche apparaît au sommet de certaines cascades.
- Les ronds dans l'eau sont calculés, mais peu visibles sur les captures.
- Au loin, les éventails sont un peu pâles.
- Aucune prise en charge des manettes ni des écrans tactiles.
- Le chargement est refait à chaque ouverture ; `?cache` garde le monde dans le navigateur, mais cette option sert au développement.
