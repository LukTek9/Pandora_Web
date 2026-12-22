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

## Tour 3 (graine 55)

**Verdict** : 29 images sur 29 bien classées (15 captures, 14 photos). Confiance sur les captures : 95 à 99 %, contre 98 à 99,5 % au tour 2. Les trois suites sont reconnues comme rendus. Une vue d'animal, tombée face à une paroi, a été écartée avant l'envoi : la faune n'a donc pas été jugée à ce tour.

Le critique juge le ciel et la lumière générale « proches du but ». La végétation, le contact au sol et l'écume ne le sont pas.

**Corrections : aucune encore.** Travail interrompu ici. À reprendre dans cet ordre :

1. Défauts francs : bord de terrain en escalier et texture en lamelles près des îles, feuille d'éventail détachée de sa tige, écume en festons triangulaires dans la mangrove, racines coupées à plat au-dessus des talus, tache d'ombre isolée en prairie.
2. Feuillage en touffes d'un seul ton, vert-jaune trop saturé.
3. Arbres trop semblables, pas de sous-étage ni d'arbres morts.
4. Écume en ruban : rouleau irrégulier, dentelle, traces sur le sable.
5. Plaques de matière au sol, collet des troncs sans terre ni litière.
6. Texture d'écorce étirée sur les contreforts, relief en pâte lissée.

**État de la boucle** : la condition de fin (deux critiques de suite trompés) n'est pas atteinte. La règle d'arrêt (trois tours sans progrès visible) ne l'est pas non plus.

## Lieu témoin : forêt de jour (graine 55)

Nouvelle méthode, après le tour 3 : la flore et les roches sont fabriquées hors ligne (Python, Blender, relevés CC0), et le critique ne juge qu'un seul lieu tant qu'il n'hésite pas. Le compteur « trois tours sans progrès visible » est reparti de zéro.

| Critique | Lot | Verdict | Confiance sur les rendus | Indices principaux |
|---|---|---|---|---|
| 1 | 16 images | 16/16 | 94 à 99 % | houppiers en boules opaques ; feuillage noir à contre-jour ; sol « saupoudré » ; modèles répétés |
| 2 | 16 images | 16/16 | 95 à 99 % | houppiers en plateaux ; lumière fausse dans les feuilles ; contacts au sol ; textures étirées ; soleil laiteux et rosé |
| 3 | 10 rendus, 9 photos | 19/19 | 94 à 99 % | feuillage en boules et en disques ; taches de soleil roses, ombres mauves ; écorce peinte sur un cône ; roche étirée en marches ; feuilles flottantes |
| 4 | 12 rendus, 9 photos | 21/21 | 95 à 99 % | feuillage cloné ; écorce étirée, floue et partout la même ; soleil délavé au sol ; roches molles ; litière posée, non accumulée ; troncs sans racines |
| 5 | 12 rendus, 9 photos | 21/21 | 93 à 99 % | racines « en corne » suspendues ; jeunes arbres en boules ou plateaux sur tige nue ; roche étirée sans fractures ; noirs délavés, peu d'ombre de contact ; litière semée |
| 6 | 12 rendus, 9 photos | 21/21 | 90 à 99 % | troncs trop gros pour leur houppier, branches droites sans ramilles intermédiaires ; roche en vannerie régulière, sans arête vive ; racines en tubes coupés ; feuilles mortes posées une à une ; objets fautifs isolés |
| 7 | 12 rendus, 9 photos | 21/21 | 92 à 99 % | roche en plis mous, fondue dans la litière ; herbe plantée dans la pierre ; houppiers et arbustes compacts, sans rameaux nus ni bois mort ; litière en grandes feuilles entières ; feuilles proches rigides ; écorce étirée au pied |
| 8 (avant les sondes, 42fd090) | 12 rendus, 9 photos | 21/21 | 93 à 99 % | roche étirée ou à facettes, fissures dessinées ; racines en poutres, plaque de roche fantôme ; vert acide contre noir, ombres turquoise ; végétation clonée et trop saine ; litière posée |
| 9 (après les sondes, 5acd6bd, mêmes vues) | 12 rendus, 9 photos | 21/21 | 90 à 98 % | « La lumière n'est plus le problème principal : c'est la matière » : feuillage trop propre et répété, roche, sous-bois clairsemé, bois mort géométrique |
| 10 (flore usée, chaume, racines enterrées ; vues inédites non triées) | 12 rendus, 9 photos | 21/21 | 93 à 99 % | parois étirées ou fondues, relief en marches ; feuillage en paquets sans rameaux fins ; sol trop propre entre les plantes ; branches et racines en tubes ; ombres bouchées |

Le critique 4 conclut qu'aucun rendu ne trompe un œil averti en pleine taille ; trois (vues f, i et g) pourraient passer en vignette.

**Corrigé entre les critiques 3 et 4** : litière et couvre-sol posés sur le relief affiché, jeunes arbres à cinq feuillages, balance des blancs sans dominante mauve, ressauts de roche adoucis.

**Corrigé après le critique 4** : six écorces relevées en plus, une par variante d'arbre (l'écorce étirée venait d'une planche de modèle, non raccordable) ; projection sur quatre plans ; contreforts arrondis et inégaux ; racines de surface. Îles refaites en blocs érodés continus, au lieu de prismes.

**Lumière et bois (avant le critique 5)** : la météo peut maintenant voiler le soleil (`state.voile` dans `src/sky.js` ; sinon elle varie avec la graine et l'heure du jeu), car les photos de forêt ont presque toutes une lumière douce. Troncs assombris et creusés, houppiers plus ajourés, feuillage recalé vers le jaune. Comparaison : `renders/temoin/4_ecorces_voile_avant_apres.jpg`. Reste visible à l'œil : taches de soleil encore dures par temps clair, grands pans de falaise lisses au fond.

Le critique 5 estime que deux vues (b et h) passent en vignette et une (d) en recadrage ; les textures sont jugées correctes, ce sont les formes qui trahissent.

**Corrigé après le critique 5** : racines couchées sur le relief ; jeunes arbres clairsemés aux bras presque horizontaux ; houppiers irréguliers ; noirs, tons moyens et saturation superposés à ceux des neuf photos ; roche découpée en blocs par des bancs et des joints, à deux échelles, sans coulures verticales marquées ; presque plus de plantes sur la roche nue ; motif d'écorce qui ne se répète plus. Comparaisons : `renders/temoin/5_racines_arbustes_noirs_avant_apres.jpg` et `6_roche_fracturee_avant_apres.jpg`. Coût : de 125 à 121 images par seconde en moyenne sur les huit lieux.

**Corrigé après le critique 7** : roche à facettes inclinées et joints fins, au lieu de plis ; joints absents sous la litière ; plus d'herbe sur la pierre visible ; intérieur des houppiers en rameaux nus, chicots et branches sèches sur les troncs, une variante d'arbuste presque sèche ; litière en petites feuilles et fragments, bois mort fin. Le critique cite les vues f et j comme les plus proches d'une photo ; elles pourraient tromper en vignette. Comparaison : `renders/temoin/8_bois_mort_litiere_avant_apres.jpg`. Vitesse (graine 55, 2560×1440, machine au repos) : moyenne 123 images par seconde sur les huit lieux, 1 % bas de 59 à 81 ; plus lents : hautes-terres 102, ripisylve 109, forêt 118.

**Bilan honnête après dix tours : aucun rendu n'a encore été pris pour une photo.** La confiance ne baisse presque plus (90 % au mieux au tour 9, 93 % au tour 10). Ce qui change est la nature des défauts : la lumière, l'exposition et les couleurs ne sont plus citées en premier ; restent la roche, la finesse du feuillage et la densité du sol. Limites du test : les critiques 8 et 9 ont signalé que leur contexte affichait des titres de commits, il n'est donc pas parfaitement aveugle ; plusieurs photos sont des vues de panoramas, plus douces que les rendus.

Vitesse après le tour 10 (graine 55, 2560×1440, moyenne / 1 % bas) : forêt 120/74, mangrove 134/66, ripisylve 114/74, prairie 129/72, hautes-terres 116/69, côte 134/71, îles 126/70, vue aérienne 130/69. Ripisylve et hautes-terres restent sous 120.

### Référence Cycles et lumière indirecte (avant le critique 8)

Le lieu témoin est exporté puis rendu dans Blender (Cycles, 64 échantillons, même caméra, même soleil, mêmes textures de feuilles et d'écorces ; `tools/export_view.mjs`, `tools/blender/ref.py`). Seule la lumière indirecte est comparée, sans la couleur des surfaces. Limite : dans Cycles, le sol n'a qu'une texture d'humus.

| Vue | Mesure | Jeu, avant | Jeu, sondes | Cycles |
|---|---|---|---|---|
| témoin, 13 h | luminance indirecte | 0,114 | 0,062 | 0,078 à 0,087 |
| témoin, 13 h | teinte R/G, B/G | 0,76 / 0,95 | 0,83 / 0,94 | 0,87 / 0,84 |
| témoin, 13 h | écart médian | +0,40 EV | -0,35 EV | |
| `-889,563,2.9`, 10 h | écart médian | non mesuré | -0,03 EV | |

Écarts trouvés :
- rebonds : un rebond unique existait déjà, mais l'indirect total était trop fort et mal réparti ; les pentes voisines ne cachaient pas le ciel, alors que le lieu est dans un ravin ;
- teinte des ombres : trop bleue ; dans l'image finale, R/G 0,74 à 0,78 contre 0,91 à 0,95 pour Cycles ;
- contacts et transmission des feuilles : non mesurés séparément.

**Fait** : grille de 64 × 64 × 8 sondes tous les 2 m autour du joueur, un huitième recalculé par image, plusieurs rebonds (`src/probes.js`) ; horizon du relief calculé une fois au chargement, pour toute graine et toute heure ; au-delà de 60 m, rebond du sol d'en face. Vignette et grain retirés. L'eau courante ne montre plus ses triangles.

**Roche** : le second réseau de joints et les éclats de près, tous deux calculés, se lisaient comme des rayures ou un pavage. Retirés ; le détail fin vient des photos de roche, seuls restent les grands blocs. Comparaison : `renders/temoin/9_sondes_roche_avant_apres.jpg`.

**Caméra et couchant** : flou de mouvement d'une pose au 1/240 s ; saturation réduite dans les noirs ; absorption par l'ozone ajoutée au ciel, ce qui supprime la dominante jaune-vert à 18 h.

Vitesse (graine 55, 2560×1440, avant l'ajout du flou et de l'ozone) : mangrove 136, ripisylve 115, prairie 131, hautes-terres 117, côte 132, îles 129, aérien 131 images par seconde ; 1 % bas de 57 à 75.

Reste visible : versants lointains à l'ombre encore bleutés ; tronc très proche encore un peu orangé.

## Critique 11 : îles, eau, nuit, faune, mains (graine 55)

21 images reconnues sur 21 (14 rendus, 7 photos), confiance de 92 à 99 % sur les rendus. Le plus hésitant : le lac de nuit (92 %). Les critiques 8, 9 et 10 avaient aussi tout reconnu. Limites : aucune photo du lot ne montre un animal, une main ou une île en l'air, et le contexte du critique affichait des titres de commits.

| Défaut signalé | Correction |
|---|---|
| Écume en pixels, reflets à facettes | écume en réseau de bulles, normale prise sur la carte de hauteur |
| Pierres et bois posés sans contact | enfoncés davantage, sable déposé au pied, bois couché suivant la pente |
| Roche étirée, fissures noires | joints de largeur variable, moins noirs ; sable sur la roche côtière |
| Pelage en veines de bois, oreille en disque, pattes en tubes | mèches courtes de sens inégal, oreille en cornet opaque, paupières, naseaux, jarrets |
| Nuit grise, étoiles devant les nuages | étoiles cachées par les nuages et éteintes à l'horizon, pose plus sombre, presque plus de couleur |
| Netteté sans caractère d'appareil | léger bruit de capteur, plus fort la nuit (retiré avant le critique 8, remis plus discret) |

Îles trop plates : refaites en cuestas, voir `18_…`. Non corrigé : feuillage en masses, répétition du sol, bout des doigts, bord des poissons. Comparaisons : `renders/temoin/16_…` et `17_…`.

## Critique 12 (graine 55, vues inédites)

Première version annulée : les rendus avaient été copiés en 1600×900 et les photos en 2560×1440, ce que le critique a remarqué. Le lot est refait à tailles égales (contrôle ajouté au script), avec un autre critique : 21 images reconnues sur 21 (14 rendus, 7 photos), confiance de 93 à 99 % sur les rendus.

**Arrêt** : les critiques 10, 11 et 12 ont tout reconnu, sans baisse de confiance. Aucun rendu n'a encore été pris pour une photo. La règle des trois tours sans progrès s'applique.

Défauts cités, dans l'ordre : terrain mou ou étiré (berges à pointes triangulaires, parois en coulures) ; herbe plantée sur un tapis vert sans litière ; animaux sans os ni muscles lisibles ; écume en nappe tramée ou en bandes ; troncs suspendus devant les berges, feuilles en l'air ; nuit trop débouchée ; modèles répétés ; blancs gris. Rendu le plus proche d'une photo : la rivière brumeuse `264.74,1357.55,1.1` à 15 h (93 %), trahie surtout par ses plantes à bulbes orange.

Déjà convaincant : nuages de jour, brume et contre-jour, reflet du soleil sur la mer, transparence de l'eau sur les galets, roche feuilletée, écorces proches, ombres de feuillage.
