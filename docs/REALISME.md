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
