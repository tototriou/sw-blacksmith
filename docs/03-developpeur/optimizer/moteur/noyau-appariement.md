# Noyau d'appariement sur tableaux typés

Voir aussi : pipeline.md, elagages.md, parallelisation.md, ../verification/README.md, ../invariants/README.md.

Ce que fait le noyau de l'appariement de production, `apparierRapide`
(`src/lib/appariementRapide.ts`), et pourquoi il rend exactement le résultat
de `pairBuckets` (`src/lib/runeBuildOptim.ts`), la référence. Il sert
l'appariement séquentiel (`apparier`, `src/lib/rechercheRunes.ts`) et chaque
Worker de l'appariement parallèle (`parcourirMorceau`). Sa place dans une
recherche : [pipeline.md § Appariement séquentiel](pipeline.md). Pourquoi
des seuils exacts sur tableaux typés, et ce qu'ils écartent :
[ADR](../../../04-decisions/adr/appariement-par-seuils-exacts.md).

## Ce qui change, ce qui ne change pas

Le noyau ne remplace que la boucle la plus intérieure de `pairBuckets`,
celle des combinaisons B. L'ordre des paires de compartiments
(`ordreDesCompartiments`, le même tas que `orderedCompartmentPairs`), les
prédicats de compartiment et de combinaison A (`satisfiesSets`, jokers,
`bucketPairFeasibleMin`, `comboAFeasible`, les fonctions mêmes) sont ceux
de `pairBuckets`. Il saute, sans les juger une à une, des paires qui
échoueraient SÛREMENT à `quickOk`, et rien d'autre : aucune heuristique de
plus. Seule exception, au-delà du plafond : les paires que la sélection des
meilleurs écarterait à coup sûr (§ Le seuil de la sélection, une clé de
plus).

Ce qui suit le test rapide — sets réels, stats, test conjoint sur
`artPossibles`, quasi-succès, collecte — a deux écritures, de même
résultat :

- la **validation typée** (`ValidationTypee`, `src/lib/validationRapide.ts`,
  appelée par `Collecteur.validerTypee`), prise dès que son contrat tient :
  les sets se comptent sur les indices de set des six runes (joker compris),
  les stats sont des sommes d'entiers exactes en `Float64` puis la même
  expression que `computeStats`, opérande par opérande, et le test conjoint
  suit la même suite d'opérations que `pairBuckets`, tentative par
  tentative, relique en « OU » du mode `recherche` comprise (`ecarts(a, f)`
  : la principale de la relique représentative `f` ajoutée à la somme
  entière des pourcentages avant le `ceil`, valeur entière exigée par le
  contrat) ; la sortie compacte écrit directement les totaux, les `StatRow`
  ne se construisent que pour l'adaptation objet ou un quasi-succès amélioré ;
- la **référence** (`Collecteur.valider`), copie conforme du bloc de
  `pairBuckets`, quand le contrat de la validation typée ne tient pas
  (une valeur sommée non entière ou non bornée : `ValidationTypee.motif`).

L'appariement séquentiel et chaque Worker du parallèle décident de la même
façon, sur le même pool ; le résultat dit lequel a servi
(`cheminValidation`, `motifValidation`).

Les demi-builds arrivent de la construction en colonnes
(`CompartimentType`, `src/lib/demiBuildsTypes.ts`), préréglages emboîtés
compris. `encoderCompartiments` en projette les seules colonnes utiles au
noyau : les trois identifiants (`Float64Array`, ceux du jeu dépassent
l'`Int32`), les valeurs plates par stat contrainte et les pourcentages des
seules contraintes PV/ATQ/DEF (`pasPct`, `indicesPct` : −1 pour les autres,
dont le calcul ignore le pourcentage). Les contributions passent en
`Int32Array` seulement après vérification du contrat. La moitié B porte
aussi `W`, son tri et sa permutation par compartiment, puis les bornes des
blocs de 64 de l'ordre d'origine et celles des blocs de 16 de l'ordre trié
de chaque stat (`m` bornes par bloc de 16, par stat triée et par sens :
`2 m² ⌈n / 16⌉` entiers par compartiment de `n` combinaisons B, quand
`W`, son tri et sa permutation en font `3 m n`). Score de rétention, stats non contraintes, comptes et potentiel
ne sont pas copiés vers les Workers d'appariement. Les tables de validation
se reconstruisent depuis les identifiants et le pool préparé, sans `HalfCombo`,
dans chaque Worker : une rune revient dans des centaines de demi-builds, et
`ValidationTypee` ne lit chaque rune distincte (même objet du pool) qu'une
fois — contrat, lignes par voie, indice de set, valeur —, puis chaque
demi-build rejoue les mêmes additions dans le même ordre ; les indices de set
s'attribuent dans l'ordre de première apparition, comme en lisant chaque
occurrence (`tests/validation-par-rune.test.ts`, contre la validation d'avant
gardée comme oracle).

## Une stat, un entier

Pour une stat contrainte de base `b`, la contribution d'une combinaison B se
réduit à un entier : `W = b × pct + 100 × flat` pour PV, ATQ et DEF, `W =
flat` pour les autres stats. Pour une combinaison A, le test rapide d'une
stat devient deux seuils, calculés une fois par ligne (`seuilsLigne`) : la
paire échoue au minimum si et seulement si `W ≤ L`, au maximum si et
seulement si `W > H`.

- Les seuils reprennent les termes MÊMES de `quickOk` : `guaranteedMin`,
  `relPctMax` et `artFlatMax` côté minimum ; `guaranteed`, `relPctMin` et
  `artFlatMin` côté maximum. L'aura RES/PRE externe, que `totalOf` ajoute
  déjà une fois, est lue (`totalOf(k, 0, 0) − b`), jamais rajoutée.
- Les équivalences sont celles de l'arrondi supérieur : `ceil(n / 100) < t`
  ⟺ `n ≤ 100 (t − 1)` et `ceil(n / 100) > t` ⟺ `n > 100 t`. Le minimum est
  pris par `ceil` et le maximum par `floor` AVANT toute soustraction : le
  total étant entier, `T < min` ⟺ `T ≤ ceil(min) − 1`.
- Une paire échoue à `quickOk` si et seulement si, pour UNE stat, `W ≤ L` ou
  `W > H` : l'ordre minimum puis maximum de `quickOk` ne change pas le
  verdict.

## Le contrat numérique

`verifierContrat`, avant toute paire, une fois par recherche : le Worker
principal le juge pour choisir le régime, et l'appariement reprend son motif
et son encodage (`analyserEspace`, `verifierEtEncoder` : chaque valeur est
écrite dans les `Int32Array` juste après sa vérification, dans la même
lecture des demi-builds ; `encoderCompartiments` lève hors contrat). Base, pourcentages et valeurs plates
des demi-builds, apports garantis, d'artéfacts et de relique, aura externe,
tous ENTIERS et bornés ; `|b × pct|` exact en `Float64` ; `W` dans un
`Int32` ; minimums et maximums finis. Sous ces conditions, l'expression
JavaScript de `quickOk` est l'arithmétique exacte et les équivalences
tiennent. Sinon, `apparierSansSauts` parcourt les colonnes en séquentiel,
sans conversion en entiers ni saut : mêmes prédicats, expressions de
`quickOk`, validation par `Collecteur.valider`, point de passage avant la
paire toutes les 500 paires et test du temps à chaque paire, comme
`pairBuckets`. Un traceur de diagnostic, que le noyau ne remplit pas, demande
`pairBuckets` lui-même avec l'adaptateur objet. Le motif est nommé.
Jamais de `Float32` pour juger `quickOk` ; la part de note du seuil de la
sélection, elle, tient en simple précision parce qu'elle est arrondie vers
le haut.

## Trois sauts

Tous fondés sur la même équivalence (`survivantsLigne`) :

1. **Une ligne entière** : pour chaque stat, deux dichotomies sur `W` trié
   comptent les combinaisons B dans `]L, H]` ; une stat à zéro écarte toute
   la ligne. Une borne infinie (stat sans minimum ou sans maximum) se passe
   de sa dichotomie : son rang est `0` ou `n`.
2. **Une dichotomie** sur la stat la plus sélective, quand elle laisse au
   plus un quart des combinaisons B : seules celles-là sont testées sur les
   autres stats, puis REMISES dans l'ordre d'origine avant d'être visitées.
   Leur intervalle se parcourt par blocs de 16 de l'ordre trié de cette
   stat : un bloc est sauté dès qu'une autre stat l'exclut tout entier
   (bornes `W` du bloc entier, qui couvrent aussi sa part dans l'intervalle).
3. **Un balayage par blocs** dans l'ordre d'origine sinon : un bloc de 64
   est sauté dès qu'une stat l'exclut tout entier (`max(W) ≤ L` ou
   `min(W) > H`), chaque combinaison restante est jugée par `L < W ≤ H`.

Les stats se testent dans l'ordre de leur sélectivité sur la ligne : nombre
croissant de combinaisons B dans `]L, H]` (à compte égal, dans l'ordre des
stats contraintes), la stat de la dichotomie n'étant plus testée sur celles
qu'elle a elle-même retenues. Le test est une conjonction sans effet de
bord : son ordre ne change que le nombre de comparaisons, jamais le verdict
ni l'ordre des survivants.

## Le seuil de la sélection, une clé de plus

Au-delà du plafond, quand le consommateur du flux a renvoyé le seuil de sa
sélection
([pipeline.md § Le seuil de la sélection, renvoyé à l'appariement](pipeline.md#le-seuil-de-la-sélection-renvoyé-à-lappariement)),
le noyau saute aussi les paires dont la note ne peut pas le dépasser
(`survivantsLigneSousSeuil`). C'est le seul saut qui ne porte pas sur
`quickOk` : une paire ainsi sautée aurait pu donner un build, que la
sélection aurait écarté.

La note se borne par deux parts, `note ≤ a[ga] + b[gb]`. Pour la ligne du
demi-build A `ga`, `Ln = seuilDeLigne(seuil, a[ga])` joue le rôle de `L` :
une combinaison B ne reste que si `b > Ln`. La part `b` est donc une clé de
plus, au seul minimum, et passe par les trois mêmes sauts :

1. **Une ligne entière** : `maxB ≤ Ln` pour le compartiment B, une seule
   comparaison, avant même les seuils des stats (`lignesSousSeuil`).
2. **Une dichotomie** : la note entre dans le choix de la clé la plus
   sélective. Si c'est elle, la fin de l'ordre trié de `b` se parcourt par
   blocs de 16, sautés dès qu'une stat exclut le bloc entier (`noteBlocMin`,
   `noteBlocMax`) ; si c'est une stat, ses blocs de 16 se sautent aussi
   quand leur plus grand `b` ne dépasse pas `Ln` (`triBlocMax`).
3. **Un balayage par blocs** de 64, sautés aussi sur leur plus grand `b`
   (`blocMax`).

Ces colonnes (`NotesDeSaut`, `construireNotesDeSaut`) se construisent au
premier seuil reçu, par compartiment B : `b` arrondi VERS LE HAUT en simple
précision (la borne reste une borne), son ordre trié par un tri par base sur
les bits des flottants, et les bornes par bloc. Une part non finie, un
objectif sans borne ou la validation de référence : aucune colonne, aucun
saut. Les survivants sortent par indice croissant, comme sans seuil : une
paire visitée l'est à la même place dans l'ordre.

### Une borne en produit

La note « PV effectifs » se borne par un produit de deux facteurs positifs,
`note ≤ (xA[ga] + xB[gb]) · (yA[ga] + yB[gb])`
([pipeline.md § Le seuil de la sélection, renvoyé à l'appariement](pipeline.md#le-seuil-de-la-sélection-renvoyé-à-lappariement)).
Le noyau garde sa clé unique par demi-build en deux temps :

1. **Une somme qui majore le produit.** Pour toute pente `λ > 0`,
   `x · y ≤ ((λ·x + y/λ) / 2)²` : les parts `a = λ·xA + yA/λ` et
   `b = λ·xB + yB/λ` passent par les trois sauts ci-dessus, la ligne au
   seuil `seuilDeLigne(seuilDeSomme(seuil), a[ga])`, où
   `seuilDeSomme(seuil) = 2·√seuil`. La pente est celle du rapport des plus
   grands facteurs (`penteDuProduit`), autour duquel se tiennent les
   meilleures notes ; l'égalité vaut quand `y / x = λ²`.
2. **Le produit lui-même, sur les survivants.** Chaque survivant de la ligne
   repasse à `seuilDeProduit(seuil)` (`survivantsAuDessusDuProduit`), avec
   les facteurs de B arrondis vers le haut en simple précision ; ceux qui
   restent gardent leur ordre. `pairesSousProduit` compte les paires que la
   somme laissait passer et que le produit écarte.

Un facteur négatif ou non fini refuse les colonnes, comme une part non
finie.

### Une retenue sur les survivants

Sous « Plafonner l'efficience », la clé reste la mesure brute, et chaque
survivant de la ligne perd ce que le plafond lui retire au moins
(`survivantsSousRetenue`, `NotesDeSaut.retenue`), avec les parts de B
arrondies vers le bas en simple précision ; ceux qui restent gardent leur
ordre. `pairesSousRetenue` compte les paires que la mesure brute laissait
passer et que la retenue écarte. D'où vient ce minorant :
[elagages.md § Plafonner l'efficience](elagages.md#plafonner-lefficience).
Un build validé dont la mesure ne dépasse pas `seuilDeProduit(seuil)` n'est
pas collecté (`Collecteur.viserObjectif`, `buildsSousNote`) ; il n'écrit
aucune colonne `note`, sa mesure étant celle de la colonne `efficience`.

### Une borne par table

La note « Dégâts réels » n'a pas de forme fermée : c'est le calcul de dégâts
du sort lancé. Elle se borne par ce calcul lui-même, `note ≤ D(x)`, où
chaque coordonnée `x_d = cst_d + a_d[ga] + b_d[gb]` majore une grandeur que
la note lit, et où `D` ne baisse jamais quand une coordonnée monte
([pipeline.md § Le seuil de la sélection, renvoyé à l'appariement](pipeline.md#le-seuil-de-la-sélection-renvoyé-à-lappariement)).
`D` coûte une note entière : elle se calcule une fois par Worker sur une
grille (`TableDeMajorants`, src/lib/tableDeMajorants.ts), et une paire lit
la valeur au point de grille qui domine ses coordonnées.

- **La grille.** Chaque axe est sondé seul, du bas au haut de sa plage. Un
  axe le long duquel `D` ne varie pas est tenu à son plus haut ; les autres
  se partagent le budget de la table (`budgetDeTable` : 250 000 notes au
  plus, deux par demi-build pour un petit espace), chacun selon sa part de
  la variation de `ln D`. Un axe dont toute la variation tient dans le pas
  commun est tenu lui aussi à son plus haut, le moins variable d'abord : la
  table garde les axes qui séparent le plus. Un axe entier (un nombre
  d'activations d'un set) a un point par valeur.
- **Le contrôle.** La table ne suppose pas que `D` croît : elle le contrôle
  le long de chaque axe, à la sonde puis sur la grille, et se refuse à la
  première baisse. La recherche continue alors sans saut.
- **La cellule d'une paire.** Les coordonnées de chaque demi-build sont
  tenues en unités de grille, celles de B arrondies vers le haut en simple
  précision. L'indice d'un axe continu est le point de grille au-dessus de
  la somme, celui d'un axe entier la partie entière de la somme, plafonnée.
- **Le coût.** Chaque Worker construit sa table à son premier seuil reçu, à
  une note par cellule : environ une seconde pour 250 000 cellules. Le
  budget suit la taille de l'espace pour qu'un petit espace ne paie pas
  plus qu'il ne gagne, et s'arrête à 250 000 : une table plus fine écarte
  plus de paires avant la note même du build, mais son coût se paie dans
  chaque Worker quand son gain se partage entre eux
  ([pistes-optimizer-vitesse.md § Une table de majorants pour tous les Workers](../../../05-feuille-de-route/pistes-optimizer-vitesse.md#une-table-de-majorants-pour-tous-les-workers)).

Le noyau lit la table en quatre temps, du moins cher au plus cher :

1. **Une clé de ligne en logarithme.** La clé du noyau est une somme : celle
   de la table est affine en les coordonnées de grille, `a[ga] + b[gb]`
   comparé à `seuilEnLog(seuil)` (`seuilDeLaCle`), et passe par les trois
   sauts de la note. Elle est ancrée à un seuil et ne vaut que de ce seuil à
   `PAS_DE_REANCRAGE` fois ce seuil (`cleARefaire`) : elle n'a à majorer
   `ln(valeurs)` que sur les cellules au-dessus de son ancrage, et seulement
   jusqu'au logarithme du haut de sa plage. Un palier de la note sous le
   seuil ne la relâche donc pas. Dès que le seuil sort de la plage, la clé
   se refait sur la même table (`notesDuSeuil`). Toute pente positive donne
   une clé valable : plusieurs sont essayées (pentes locales à deux portées,
   corde vers le haut de chaque axe, chaque axe seul, pentes de la clé
   précédente), et celle qui laisse passer le moins de paires d'un
   échantillon fixe est gardée (`TableDeMajorants.cle`).
2. **La table, sur les survivants.** Chaque survivant de la ligne relit sa
   cellule (`survivantsAuDessusDeLaTable`) et ne reste que si elle dépasse
   `seuilDeProduit(seuil)` ; ceux qui restent gardent leur ordre.
   `pairesSousTable` compte les paires que la clé laissait passer et que la
   table écarte.
3. **`quickOk` et la validation**, comme sans seuil.
4. **La note même du build.** La validation typée tient les totaux et les
   sets de la paire : elle calcule la note du build validé
   (`ValidationTypee.noteExacte`, `Collecteur.noterLesBuilds`), la même que
   `noteDuLancement` au bit près, et le collecteur ne garde pas un build
   dont elle ne dépasse pas `seuilDeProduit(seuil)`
   (`Collecteur.ecarterSousLeSeuil`, `buildsSousNote`).

Cette note ne tient pas à la table. Au-delà du plafond, en PV effectifs
comme en Dégâts réels, la validation typée la calcule pour chaque build
qu'elle retient dès qu'elle a ce que la note lit hors de la recherche, avant
tout seuil et que la borne soit tenue ou refusée : le collecteur l'écrit
dans la colonne `note` du bloc (`ecrireCandidat`), que lit la sélection
([pipeline.md § Au-delà du plafond, les meilleurs selon l'objectif](pipeline.md#au-delà-du-plafond-les-meilleurs-selon-lobjectif)).

Une seconde table, de `BUDGET_DE_PARCOURS` cellules, ne borne rien : sa clé
sans ancrage, faite une fois sur le fil du Worker de recherche, range les
demi-builds avant l'appariement
([pipeline.md § Au-delà du plafond, les paires les mieux notées d'abord](pipeline.md#au-delà-du-plafond-les-paires-les-mieux-notées-dabord)).
Elle demande soixante fois moins de notes que la table d'une borne à
250 000 cellules, et suffit à un ordre.

## Ordre, garde et comptes

La sortie de collecte est injectée : objets pour la référence et les outils,
colonnes Float64 pour les Workers. La validation typée écrit les totaux par
la même fonction que `lignes`, sans construire de `StatRow` par candidat.
Le chemin de repli adapte un seul objet temporaire. Les blocs, positions et
visites se coupent ensemble ; les pauses de transport n'ajoutent aucun
jugement ni saut. Les quasi-succès utilisent les mêmes objets et règles.

`Collecteur.considererTypee` coupe le calcul de distance dès que son maximum
de préfixe atteint la distance globale retenue, seulement si le quasi-succès
par condition ne peut pas s'améliorer. Le maximum ne redescend pas ; un NaN
ultérieur ne rendrait pas non plus la comparaison stricte vraie. L'égalité
garde donc le premier vu, y compris à zéro ou à l'infini. Chaque morceau
applique cette règle à son état local ; ses améliorations restent rejouées
dans l'ordre à la fusion.

`ValidationTypee.ecarts` applique la même preuve dès le calcul des manques :
après au moins deux échecs, ou un seul dont le slot existe déjà et dont le
manque n'est pas strictement meilleur, le maximum relatif du préfixe doit
atteindre la distance globale retenue. Ce maximum reprend les divisions
et le repli gauche-droite de `considererTypee`, NaN compris : un NaN dans
le préfixe interdit la coupure par `>=` ; un NaN ultérieur ne permettrait
aucune amélioration globale. `considererTypee` reçoit alors ce préfixe
non vide et rend sans rien modifier, avant toute matérialisation. Une
tentative qui peut améliorer un quasi-succès garde ses manques complets,
dans le même ordre. ⚠️ Le premier échec seul ne suffit pas : d'autres
échecs peuvent interdire le quasi-succès par condition ou changer sa distance.

Les limites d'`ecarts` lisent les tampons `slotDe`/`existe`/`meilleur` du
collecteur courant et sa distance globale à chaque tentative, après la
précédente, sans copie figée par paire. Chaque morceau utilise son état
local. Sans limites, le contrôle des manques complets parcourt la même
boucle jusqu'au bout ; le corps de référence non coupé ne vit que dans les
tests.

- **Ordre de visite** : celui de `pairBuckets`. Le quasi-succès « le premier
  vu » et les candidats gardés sous `maxCollected` sont donc les mêmes.
- **Garde de référence** : une paire qui franchit les seuils repasse par
  l'expression de `quickOk` sur les valeurs telles quelles
  (`quickOkReference`, mêmes termes sommés dans le même ordre). Le seul
  défaut possible du noyau est donc un saut à tort, et c'est ce que l'oracle
  cherche.
- **Comptes** : une paire sautée compte comme TRAITÉE ; `explored` porte les
  paires traitées, visitées et sautées, et vaut `totalPairCount` sur une
  recherche achevée.
- **Points de passage** : toutes les `CHECKPOINT_EVERY` paires traitées,
  sautées comprises, même quand une ligne entière est sautée. À celui de la
  paire `N`, les paires avant `N` sont jugées et `N` ne l'est pas,
  exactement comme dans `pairBuckets` : un arrêt à `explored = N` laisse le
  même état des deux côtés.
- **Filet de temps** : testé à chaque point de passage, toutes les
  `CHECKPOINT_EVERY` (500) paires TRAITÉES, visitées ou sautées. Le prochain
  contrôle vient du compteur entier de paires traitées, jamais d'une horloge
  plus grossière. Sur une recherche coupée par le temps, l'arrêt peut tomber
  jusqu'à `CHECKPOINT_EVERY − 1` (499) paires plus loin qu'avec `pairBuckets`,
  qui le teste à chaque paire ; la paire du point de passage n'est pas jugée.
  Une recherche peut aussi s'épuiser ou atteindre son plafond avant le
  contrôle suivant. Ce retard est borné en paires, pas en millisecondes.
  Dans un Worker (`parcourirMorceau`), le temps se teste aussi à l'entrée de
  chaque ligne ouverte ; les points de passage suivent la position GLOBALE
  du morceau. Une ligne entièrement sautée qui franchit un point de passage
  teste le temps ; les points franchis d'un seul saut partagent une lecture,
  avec coupure au premier si le filet a expiré. Un morceau coupé ainsi compte
  ses paires traitées jusqu'à ce point. Le coordinateur garde son contrôle
  avant de distribuer un morceau.

## Vérification

Les contrôles du flux compact (`tests/flux-candidats.test.ts`) comparent à
`pairBuckets` des candidats distincts avec conditions et quasi-succès, sous
coupe après plusieurs morceaux puis un bloc `suite`. Un vrai Worker attend
le retour d'un crédit après expiration du filet ; sa coupe est comparée à
la référence au même point logique, sans comparer deux recherches au même
instant réel. Une panne pendant un transfert `MessageChannel` doit encore
permettre de sceller exactement le préfixe reçu. Les tampons de vingt blocs
unitaires occupent exactement 2 400 octets, sans capacité cachée.

`testFluxCandidatsPageLente` utilise de vrais Workers Node et une page
simulée qui acquitte chaque bloc après huit tours de boucle. Il compte les
crédits retenus après fusion, ainsi que les blocs contigus reçus qui
attendraient une publication précédente : aucune attente liée à la page
dans ce scénario, sans mesure de temps. Il compare les 77 125 candidats,
les comptes, les quasi-succès et le motif à la référence séquentielle. Un
contrôle sans acquittement remplit les seize places de la fenêtre, vérifie
que le dix-septième bloc attend, puis que le scellement attend tous les
crédits. Les tampons partiels restent ajustés aux lignes.

`testFluxCandidatsReceptionOrdre` retient le lancement du morceau de tête
avec une barrière logique, pendant que le suivant tourne dans un vrai
Worker Node. Il compte les crédits encore attendus après réception : le
suivant doit livrer son bloc `suite` puis son bilan, crédités avant le
départ de la tête, sans attente liée à l'ordre. Le deuxième scénario remplit
de quatre blocs pleins la réception d'un producteur ; cette saturation
retient son crédit, puis la tête doit encore avancer et tout se drainer. Le
troisième fait rendre des bilans courts, tête retenue, sur des morceaux de
mille paires : le crédit n'est retenu qu'au seizième message, jamais au
quatrième bilan. Les candidats
distincts, les quasi-succès, les comptes et le motif sont comparés à
`pairBuckets` ; les octets des colonnes, positions et visites en attente
sont contrôlés contre la borne par Worker. Un arrêt demandé immédiatement
après réception du dernier bilan ne doit pas précéder sa fusion. Aucun
chronomètre n'intervient dans ces barrières ou ces compteurs.

`testFluxCandidatsArretApresPlafond` fait tomber le plafond dans le morceau
de tête et retient les morceaux du second Worker jusqu'à ce qu'il soit
arrêté : le coordinateur doit arrêter chaque Worker une fois, recevoir ces
morceaux rendus sans parcours (`arret`) et rendre le résultat du
séquentiel au même plafond. Sans cet arrêt, l'attente va jusqu'au délai de
garde.

Chaque appel parallèle explicite de ces tests a un délai de garde de
15 secondes, qui signale une erreur et ferme les Workers encore vivants ;
ce délai détecte un interblocage, il n'est pas un budget de performance.
Un lanceur muet vérifie aussi ce chemin d'expiration et son nettoyage.

`testConstructionColonnes` (`tests/construction-colonnes.test.ts`) compare
la construction et l'union en colonnes à `buildBuckets` et à l'union objet,
dans les quatre ordres, sur des pools déterministes et sous éviction. Il
compare aussi les candidats, le compte et le quasi-succès, sous plafond et
sans plafond, puis exerce les transferts (tampons détachés) et de vrais
Workers Node de construction et d'appariement. Les colonnes, candidats et
quasi-succès sont comparés valeur par valeur avec `Object.is`, qui distingue
`-0` de `0` et `NaN` de `null`. Un aller-retour de `-0` et les deux sens
d'appariement mixte (moitié objet / moitié typée) sont exercés.
Le cas de base ATQ fractionnaire porte sur une stat contrainte : il affirme
`chemin === 'actuel'` et le motif numérique, parcourt des paires, puis compare
le résultat à la référence objet. Les capacités négatives produisent aussi
le même résultat vide que la référence.

`tests/appariement-rapide.test.ts` (`testAppariementRapide`) :

- les seuils aux frontières, pour chaque forme de condition (minimum ou
  maximum, stat en pourcentage ou plate, aura RES/PRE externe comprise,
  seuil entier ou non), aux totaux `t − 1`, `t`, `t + 1` et sur tous les
  restes de l'arrondi ;
- paire par paire, sur de petits espaces (pools générés, dont six à relique
  portée et paire d'artéfacts figée, leurs apports non nuls sur une stat
  contrainte et pris par la validation typée ; profils synthétiques du
  harnais), qu'aucune paire qui passe `quickOk` n'est
  sautée, sur les trois chemins de saut, et que `visitées + sautées =
  traitées = totalPairCount` ;
- le résultat contre celui de `pairBuckets` sur les mêmes compartiments :
  non tronqué, sous petit plafond, arrêté à un nombre de paires donné, puis
  réparti en morceaux rendus dans le désordre.

`tests/seuil-de-note.test.ts`, sur les mêmes espaces relancés au-delà du
plafond, en Efficience et en Vitesse :

- `testSeuilDeNoteNoyau` : les colonnes de saut de la note (arrondi vers le
  haut, tri, refus d'une part sans borne) ; ligne par ligne, sur chaque
  chemin, les survivants sous seuil contre ceux de `survivantsLigne` filtrés
  par leur part de note, le seuil posé sur une part et juste dessous ; pour
  chaque build collecté, qu'il n'est pas sauté à un seuil égal à sa propre
  note (`noteDuLancement`) ;
- `testSeuilDeNoteRecherche` : les `plafond` meilleurs d'une recherche sous
  seuil (monté à chaque point de passage sur la note du dernier des
  `plafond` meilleurs reçus, ou posé d'avance sur celle de la recherche
  entière) contre ceux de la recherche entière, mêmes builds dans le même
  ordre, en séquentiel sur les trois chemins puis en morceaux rendus dans
  le désordre ; de même en PV effectifs, sur les espaces de
  `testSeuilDeNotePvEffectifs`, où le filtre du produit doit avoir écarté
  des paires ;
- `testSeuilDeNoteFils` : le chemin du CLI avec de vrais fils, en
  séquentiel et en parallèle, la sélection montant elle-même le seuil,
  pour les trois objectifs ; puis la sélection lisant la note en colonne,
  chaque bloc transmis relu contre `noteDuLancement` ;
- `testSeuilDeNotePvEffectifs` : la [borne en produit](#une-borne-en-produit)
  sur des espaces qui portent chaque terme de la note (bonus et auras de
  set de PV et de DEF, joker, auras externes, artéfacts, effet unique d'une
  relique portée ou cherchée, sur chaque assiette, auras propres
  comprises) : pour chaque build collecté, la borne n'est jamais sous sa
  note (`noteDuLancement`) et il n'est sauté ni par la somme ni par le
  produit à un seuil égal à sa note ; sur un cas où chaque `ceil` arrondit
  de presque un point, la borne tient à moins d'un dix-millième de la
  note ; les seuils de la somme et du produit et le filtre des survivants,
  sur des facteurs tirés ; chaque refus de la borne ; le champ
  `noteHorsRecherche` sur la demande que l'écran envoie ;
- `testColonneDeNote`, appelé par `testSeuilDeNotePvEffectifs` et par
  `testSeuilDeNoteDegatsReels` sur leurs espaces, dont un à borne refusée :
  la colonne `note` de chaque bloc collecté porte la note de
  `noteDuLancement` de chacun de ses builds, au bit près, en séquentiel
  comme par les morceaux d'un Worker ; sous un seuil posé d'avance entre deux
  notes, la collecte est exactement les builds dont la note le dépasse ;
  aucun bloc ne porte la colonne hors d'une recherche au-delà du plafond,
  sans `noteHorsRecherche`, ni en Efficience ou en Vitesse ; sans seuil, un
  build se collecte quelle que soit sa note.

`tests/seuil-de-note-degats-reels.test.ts`, pour la
[borne par table](#une-borne-par-table) :

- `testTableDeMajorants` : la table sur des fonctions croissantes écrites
  (produit de puissances, paliers, plateau, axes entiers), paire par paire :
  la borne n'est jamais sous la fonction, la table tient dans son budget,
  aucune clé n'écarte une paire dont la borne dépasse un seuil de sa plage,
  ancrée à six seuils et sans ancrage ; les axes tenus à leur plus haut
  (sans variation, puis les moins variables quand le budget manque) ; chaque
  refus (baisse vue à la sonde ou sur la grille, valeur non finie) ; le
  filtre des survivants d'une ligne contre la lecture de chaque cellule ;
- `testSeuilDeNoteDegatsReels` : sur des espaces qui portent ce que la note
  lit (sort selon l'ATQ, les PV, la DEF ou la VIT, paliers, critique selon
  la VIT, bonus selon le taux critique, auras externes et propres,
  artéfacts, effet unique d'une relique portée ou cherchée, sets demandés
  une ou deux fois, avec ou sans emplacement libre) : pour chaque build
  collecté, la borne n'est jamais sous sa note, il n'est sauté ni par la clé
  ni par la table à aucun seuil de la plage de la clé que sa note atteint,
  et la note que calcule l'appariement est celle de `noteDuLancement` au bit
  près ; les axes d'activations de la table sous des sets demandés ; la clé
  refaite quand le seuil sort de sa plage, sur toutes les paires de quatre
  espaces ; chaque refus de la borne, dont un sort en exception à la règle
  R ; le contexte de dégâts sur la demande que l'écran envoie ;
- `testSeuilDeNoteDegatsReelsRecherche` : sur les mêmes espaces, les
  `plafond` meilleurs d'une recherche sous seuil contre ceux de la recherche
  entière, en séquentiel puis en morceaux rendus dans le désordre ; la table
  doit avoir écarté des paires et la note exacte des builds ;
- `testSeuilDeNoteDegatsReelsFils` : le chemin du CLI avec de vrais fils,
  chaque Worker construisant sa table.

`tests/validation-rapide.test.ts` (`testValidationRapide`) compare la
validation typée à `activeSets`, `computeStats` et au test conjoint de
`pairBuckets` : sur des cas écrits, paire par paire sur des demi-builds
tirés, collecteur contre collecteur, puis l'appariement entier (séquentiel
et parallèle simulé) contre `pairBuckets`, contrat tenu ou non.
Les corps directs non coupés d'`ecarts` et de `considererTypee` sont figés
uniquement dans ce test ; chaque tentative du collecteur leur est comparée
(verdict, trois tampons complets sans coupure, préfixe exact sinon, état et
améliorations après chaque tentative). Des compteurs de lectures prouvent
la coupure et des cas écrits refusent l'arrêt au premier échec.
Les profils `fumee` et `complet-sensible` passent aussi
par le vrai harnais compact : candidats entiers dans l'ordre, comptes,
quasi-succès et complétude comparés à `pairBuckets`, puis petit plafond,
arrêt au même palier logique et fusion ordonnée de morceaux. Les frontières
incluent égalités, zéro, NaN, infinis, min+max sur la même stat, reliques
intermédiaires et auras actives ou non ; aucun temps n'est comparé.

`testAppariementHorloge`, dans `tests/appariement-rapide.test.ts`, simule
`Date.now()` : budget court, borne de 499 paires atteinte, nombre de lectures
aux points de passage et coupure d'un morceau décalé sur les positions
globales, candidats complets inchangés. Le contrôle d'une ligne entièrement
sautée est aussi exercé par `tests/appariement-parallele.test.ts`.

Sur les comptes réels, `scripts/banc-appariement-rapide.ts` compare le
chemin de production à `pairBuckets` ([parallelisation.md § Vérifier un changement](parallelisation.md#vérifier-un-changement)),
et `--controle-validation` y compare la validation typée à la référence,
paire par paire, sur tout l'espace.
