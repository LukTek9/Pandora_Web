# Contrôle du photoréalisme

Un critique neuf reçoit à chaque tour un lot d'images 2560 × 1440 aux noms neutres : des captures du jeu et de vraies photos mélangées. Il ne voit ni code, ni explication, ni verdict précédent. Pour chaque image, il répond « photo » ou « rendu », avec sa confiance et ses indices.

- **Captures** : graine et points de vue tirés au hasard, différents à chaque tour. Le corps du joueur est masqué, car aucune photo du lot n'en montre un.
- **Photos** : recadrages de panoramas [Poly Haven](https://polyhaven.com/hdris) (CC0), même format et même champ de vision. Elles restent dans `scratch/`, hors du dépôt.
- **Fin** : deux critiques de suite ne distinguent plus les captures des photos. **Arrêt** : trois tours sans progrès visible.
- **Limite connue** : les photos recadrées sont un peu plus douces que les captures.

## Tour 1 (graine 21)

**Verdict** : 28 images sur 28 bien classées (15 captures, 13 photos), confiance 97 à 100 %. Les trois suites en mouvement sont reconnues comme rendus.

| Indice relevé, du plus au moins révélateur | Correction |
|---|---|
| Houppiers en plaques | feuillage à trois ordres de ramification, feuilles plus petites, chacune avec sa propre inclinaison ; rameaux plus petits, plus nombreux, en tous sens ; rameaux vus par la tranche effacés |
| Feuillage bleuté ou laiteux | reflet du ciel réduit sur les feuilles, cœur des couronnes assombri, teintes moins vertes |
| Sol nu | litière, herbes basses, bois mort et pierres en volume ; herbe plus dense ; sol assombri sous l'herbe |
| Ombres bouchées | courbe de tons moins dure |
| Branches partant d'un même point, bouts sciés | départs étagés, sections décroissantes |
| Roche lisse | relief fin ajouté aux pentes : bancs, ressauts, éclats |
| Eau en taches, écume en aplat | reflets étalés selon la distance, écume en dentelle, sable mouillé |
| Nuit trop verte | couleurs éteintes dans l'obscurité |
| Nuages striés, lianes en perles, fougères trouées | bruit remplacé, planches redessinées |

**FPS après corrections** (RX 9070 XT, 2560 × 1440, graine 21, 4 s par vue) : 157 à 213 images/s de moyenne, 1 % bas 89 à 122.

## Tour 2 (graine 34)

**Verdict** : 29 images sur 29 bien classées (16 captures, 13 photos), confiance 98 à 99,5 %. Les trois suites sont reconnues comme rendus. Images les plus proches d'une photo selon le critique : un sous-bois, une clairière à contre-jour près des îles, une lisière en forêt.

Avant ce tour, deux défauts nés du tour 1 ont été corrigés : la caméra pouvait entrer dans la roche, et la texture s'étirait sur les ressauts. Le sol du joueur suit maintenant le relief affiché.

| Indice relevé, du plus au moins révélateur | Correction |
|---|---|
| Éventails rigides, comme en carton | limbe fendu en lanières effilées et retombantes, plus de plis dans le maillage |
| Cimes en nappes plates | rameaux ajourés, bords moins remplis au loin |
| Sol en coussins posés | touffes aux contours irréguliers, tailles très variées, litière continue en forêt |
| Troncs et branches en tubes | sections irrégulières, fourches élargies, plus de segments |
| Écume en ruban, aucune vague | deux trains de vagues qui avancent, lèvent la surface et laissent une dentelle d'écume |
| Falaises lisses comme du tissu | strates de teinte et de densité variables |
| Mêmes modèles répétés | chaque arbre penche, s'étire et se teinte à sa façon ; écorce décalée d'un tronc à l'autre |
| Liseré bleuté sur les troncs | reflet rasant réduit sur les matières rugueuses |
| Trame de points sur l'eau, couture et étoiles doubles dans le ciel | reflet du ciel moyenné sur cinq directions, bruit sans raccord |
| Netteté égale partout, pas de grain | accentuation réduite, grain de capteur plus fort la nuit |

**FPS après corrections** (graine 55, mêmes conditions) : 156 à 217 images/s de moyenne, 1 % bas 90 à 120.
