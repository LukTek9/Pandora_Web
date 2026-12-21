# Recherche

Chaque point : ce que disent les sources, puis la décision prise pour l'île.

## 1. Relief naturel

- **Bruit seul.** Le fBm et ses variantes « ridged » donnent des bosses à toutes les échelles, mais aucune vallée connectée. Déformer les coordonnées par un autre bruit casse l'aspect régulier ([Quilez, domain warping](https://iquilezles.org/articles/warp/), [bruits dérivés](https://iquilezles.org/articles/morenoise/)).
  → Le bruit sert seulement à tracer la côte, l'axe de soulèvement et le microrelief.
- **Soulèvement + incision.** L'altitude évolue selon `dh/dt = U − K·Aᵐ·Sⁿ` : la roche monte, la rivière creuse d'autant plus que son bassin versant `A` et sa pente `S` sont grands. C'est ce qui produit crêtes ramifiées et vallées en arbre ([Cordonnier et al. 2016](https://hal.archives-ouvertes.fr/hal-01262376), [solutions analytiques, Tzathas et al. 2023](https://arxiv.org/abs/2210.14496)).
  → Cœur de la génération : résolution implicite (n = 1, m = 0,45) en remontant l'arbre de drainage, en trois résolutions (256², 512², 1024²) pour rester rapide.
- **Érosion hydraulique fine.** Le modèle de tuyaux virtuels convient au GPU ([Mei, Decaudin, Hu 2007](https://inria.hal.science/inria-00402079)) ; les gouttelettes conviennent au CPU et creusent des ravines nettes.
  → Gouttelettes dans le worker sur la grille 2048². La carte érosion/dépôt pilote ensuite les matières.
- **Érosion thermique, talus.** Au-delà d'un angle de repos, la matière tombe et forme un éboulis.
  → Limite de pente dépendante de la dureté de la roche, puis quelques passes de talus.
- **Strates.** Des bancs durs et tendres donnent corniches, gradins et cascades. Le basalte refroidi se fend en colonnes ([orgues](https://en.wikipedia.org/wiki/Columnar_jointing)).
  → `K` et l'angle de repos varient avec un champ de strates plissées. Les orgues basaltiques deviennent la signature des îles suspendues et de certains versants.

## 2. Hydrologie

- **Dépressions.** « Priority-flood » inonde la carte depuis la mer avec une file de priorité : on obtient à la fois le niveau de débordement de chaque cuvette et une direction d'écoulement sans impasse ([Barnes et al. 2014](https://arxiv.org/abs/1511.04463), [code de référence](https://github.com/r-barnes/Barnes2013-Depressions)).
  → Un lac est une cuvette remplie jusqu'à son seuil : plat et pourvu d'un exutoire par construction.
- **Débit et ordre.** Le débit suit l'accumulation du flux, pondérée par la pluie. L'[ordre de Strahler](https://en.wikipedia.org/wiki/Strahler_number) hiérarchise les cours d'eau.
- **Largeur.** Largeur, profondeur et vitesse sont des lois de puissance du débit ([Leopold et Maddock 1953](https://pubs.usgs.gov/publication/pp252)).
  → Largeur ∝ √débit (exposant usuel, approché). Méandres seulement là où la pente est faible.
- **Cascades et ravins.** Un banc dur retient l'amont : le profil devient une suite de marches.
  → Le profil en long est transformé en biefs et chutes, toujours sous le terrain d'origine : cela creuse des ravins, et l'eau ne remonte jamais.
- **Deltas.** À l'embouchure la pente s'annule et les sédiments se déposent.
  → Éventail plat de vase autour des grandes embouchures, support de la mangrove.

## 3. Effet de l'eau sur le milieu

- La distance à l'eau compte surtout parce qu'elle fixe la profondeur de la nappe ; la hauteur au-dessus du drainage, l'indice topographique d'humidité et la pente sont de bons prédicteurs, avec un poids variable selon les sites ([étude TWI, NASA](https://ntrs.nasa.gov/citations/20240011086), [ripisylve et sols](https://link.springer.com/article/10.1186/s13717-018-0140-x), [zone riveraine](https://en.wikipedia.org/wiki/Riparian_zone)).
  → Humidité du sol = pluie + proximité de la nappe (hauteur au-dessus du drainage) − pente.
- L'air qui monte se refroidit et pleut ; le versant opposé est sec ([soulèvement orographique](https://en.wikipedia.org/wiki/Orographic_lift)).
  → Balayage de la carte dans le sens du vent dominant : versant au vent humide, prairie sèche sous le vent.
- Biomes déduits de température, humidité, altitude, pente et hauteur au-dessus de l'eau. Le bruit ne fait que flouter les limites.

| Biome | Condition principale |
|---|---|
| Côte | moins de 6 m d'altitude, près de la mer |
| Zone humide / mangrove | plat, moins de 1,5 m au-dessus de l'eau |
| Ripisylve | moins de 7 m au-dessus d'une rivière, en bordure |
| Forêt dense | humide, tempéré, pente modérée |
| Prairie / plateau | plus sec ou venté, pente faible |
| Hautes terres | froid ou raide |
| Champ d'îles suspendues | plateau choisi au-dessus d'un ravin |

## 4. Lune luxuriante crédible

- **Faible gravité** : la gravité limite la hauteur des arbres, car elle s'ajoute aux frottements dans la colonne de sève ([environ 0,01 MPa par mètre](https://learninglink.oup.com/access/content/taiz-plant-physiology-6e-student-resources/taiz-plant-physiology-6e-essay-4-4-how-water-climbs-to-the-top-of-a-112-meter-tall-tree)). Par déduction (non sourcée) : arbres plus hauts, plus élancés, sauts longs, chutes d'eau plus lentes.
- **Étagement** : canopée, sous-étage, fougères, mousse. La lumière au sol vient par taches ; c'est elle qui fait la profondeur d'une forêt.
- **Atmosphère dense** : perspective aérienne marquée, rayons visibles, bleu qui gagne les lointains.
- **Bioluminescence** : sur Terre, surtout bleu-vert, et souvent déclenchée par contact ou mouvement ([synthèse](https://en.wikipedia.org/wiki/Bioluminescence)). → Lumière rare, localisée, liée à une fonction (alerte, spores, passage), jamais tout le décor allumé.
- **Originalité** : ciel ocre et jade à anneaux, orgues de basalte, éventails plissés, roseaux à signal, faune à carapace.

## 5. Techniques de rendu (three.js r188)

| Sujet | Constat | Décision |
|---|---|---|
| Moteur | [WebGPURenderer](https://github.com/mrdoob/three.js/releases) offre compute, dessin indirect, horodatage GPU et profondeur inversée. WebGL2 n'a ni compute ni indirect | WebGPU seul, TSL + WGSL |
| Terrain | [CDLOD](https://github.com/fstrugar/CDLOD) : quadtree, une seule grille instanciée, transition continue par morphing | CDLOD, un appel de dessin |
| Végétation | Le tri par CPU de centaines de milliers d'instances est trop lent | Tri par compute, dessin indirect, 2 maillages + imposteur, fondu tramé |
| Ombres | Trois cascades redessinent toute la forêt | 2 cascades proches ; au-delà, carte d'ombre du relief et de la canopée calculée par marche vers l'astre |
| Occlusion | [GTAO](https://www.activision.com/cdn/research/Practical_Real_Time_Strategies_for_Accurate_Indirect_Occlusion_NEW%20VERSION_COLOR.pdf) : bon rapport qualité/prix à demi-résolution | Demi-résolution, lissé par l'accumulation temporelle |
| Anticrénelage | MSAA cher et inefficace sur feuilles découpées | TAA : décalage sous-pixel, reprojection, bornage du voisinage |
| Ciel | [Hillaire 2020](https://sebh.github.io/publications/egsr2020.pdf) : le ciel varie lentement et se précalcule | Panorama atmosphère + nuages calculé par morceaux, réutilisé pour brume et reflets |
| Brume | Marche volumétrique à demi-résolution | Peu de pas, bruit bleu, carte d'ombre du relief |
| Eau | Réfraction par copie de l'image opaque ; reflets en espace écran | Une seule surface pour mer, lacs et rivières, vitesse lue dans une carte |

Textures : [Poly Haven](https://polyhaven.com/license) et [ambientCG](https://docs.ambientcg.com/license/), toutes deux CC0.

Nom « Velunor » : une recherche web du 2026-12-21 ne trouve aucune licence de ce nom. Ce n'est pas une recherche de marque.
