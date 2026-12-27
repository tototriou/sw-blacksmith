# Calculateur de dégâts (`#/outils/calculateur-degats`)

Voir aussi : [../degats-reels/](../degats-reels/README.md), [../optimizer/](../optimizer/README.md),
[../outils/](../outils/README.md).

Un monstre en frappe un autre : combien de dégâts, et le sort tue-t-il ?
L'outil est le troisième d'« Outils » ; il sert sans compte importé. Cette
page décrit le calcul, qui vit dans
[calculateurDegats.ts](../../../src/lib/calculateurDegats.ts), vérifié par
[tests/calculateur-degats.test.ts](../../../tests/calculateur-degats.test.ts).

Dans ce dossier :

- cette page : les combattants, le défenseur au combat, les boucliers, le sort
  encaissé coup par coup, la fourchette de variance, le verdict ;
- [feat-reductions-subies.md](feat-reductions-subies.md) : ce que le défenseur
  oppose aux dégâts au-delà de ses PV et de sa DEF (lignes d'artéfact de dégâts
  reçus, Ténacité, passifs de réduction et de protection, allié qui réduit les
  dégâts, buff Renvoi de dégâts), où cela entre dans l'équation, et ce qui
  reste hors du calcul ;
- [feat-fiches.md](feat-fiches.md) : la fiche de chacun des deux monstres
  (saisie ou build importé), l'état de l'écran, sa relecture depuis le
  stockage et son passage au calcul ;
- [feat-ecran.md](feat-ecran.md) : l'écran aux deux formats, ce qu'il montre du
  calcul et comment il le dit.

## Le changement touche…

| Le changement touche… | Lire |
| --- | --- |
| `src/lib/calculateurDegats.ts` (combattants, défenseur au combat, boucliers, sort coup par coup, variance, verdict) | cette page |
| `src/lib/calculateurFiche.ts` (fiches, état de l'écran, relecture, passage au calcul), `src/hooks/useCalculateurDegats.ts` | [feat-fiches.md](feat-fiches.md) |
| `src/lib/reductionsSubies.ts`, `DamageSetup.enemyReductionPct`, `DamageSetup.enemyCritDmgRecuPct`, `DamageSetup.enemyReductionFacteur`, `DamageSetup.enemyDmgRecuEnPlusPct`, `defenseOpposee` | [feat-reductions-subies.md](feat-reductions-subies.md) |
| `src/components/outils/calculateur/`, `src/lib/calculateurAffichage.ts` | [feat-ecran.md](feat-ecran.md) |
| les dégâts eux-mêmes, un passif offensif, un effet d'équipe | [../degats-reels/](../degats-reels/README.md) |
| ce que la fiche d'un monstre apporte au calcul, `src/lib/contexteDegats.ts` | [../degats-reels/README.md](../degats-reels/README.md#le-changement-touche) |

## Une seule source avec l'Optimizer

Le calculateur ne porte aucune formule de dégâts. Il enchaîne les fonctions
de l'objectif « Dégâts réels » :

- les dégâts sont `computeTotalDamage`, appelé par `degatsDuContexte` et
  `coupsDuContexte` ([contexteDegats.ts](../../../src/lib/contexteDegats.ts))
  sur le contexte que l'Optimizer construit lui aussi
  (`modificateursDuMonstre`, `contexteDegatsSansArtefacts`). Le test compare
  ce nombre à la note `objectiveScore` de l'Optimizer sur chaque sort
  calculable du corpus, et la somme des coups au total. Le calculateur ne
  remplace qu'une chose du modèle, par le relevé : les PV que la cible a avant
  chaque coup, qui sont ceux de son défenseur
  ([Le sort, coup par coup](#le-sort-coup-par-coup)) ;
- les stats de combat des deux monstres sont `statsDeCombat` : compétences
  d'invocateur, lead et sets d'aura dans un seul arrondi sur la base, puis les
  buffs ;
- la propriété unique de la relique est `apportExclusive` : Conquête dans les
  dégâts de l'attaquant, les points de PV et de DEF d'Origine et d'Éternité
  dans les stats du défenseur.

## Un combattant, d'un build ou d'une saisie

`Combattant` est ce qu'un monstre apporte au calcul : ses stats hors combat,
son élément, les sets d'aura et les sets Shield que portent ses runes, ses
artéfacts et sa relique.

- `combattantDuBuild` le tire d'un équipement (`GearSet`) : stats de
  `computeStats`, sets lus par `activeSets` (une rune Intangible complète un
  set).
- `combattantDeLaSaisie` le tire de nombres saisis : le bonus de chaque stat
  (le « + » de la fiche du jeu, stats principales des artéfacts et de la
  relique comprises), les sets d'aura et Shield, des lignes d'artéfact cumulées
  par code, la propriété unique de la relique. Lignes et propriété unique sont
  portées par des pièces synthétiques (identifiant 0, stat principale nulle),
  lues par les mêmes fonctions que les pièces d'un build.
- `saisieDuCombattant` rend la saisie qui décrit un combattant. Un import
  remplit donc la fiche de saisie : la fiche qui en sort calcule exactement
  comme le build importé, ce que le test vérifie en attaque et en défense.

## Le défenseur

Le défenseur est un monstre à part entière, pas trois totaux tapés.
`defenseurAuCombat` calcule ses PV, sa DEF, son ATQ et sa VIT de combat depuis
son `Combattant` et un réglage qui porte ce que **son** équipe lui apporte
(lead, compétences d'invocateur, sets d'aura de ses alliés, buff de DEF), avec
les hausses de stats de ses propres passifs. `reglageContreLeDefenseur` écrit
ces totaux, son élément et ses PV restants dans le réglage de l'attaquant, et
retire la saisie en parties de l'adversaire pour que rien ne les réécrive.

`EtatDuDefenseur` porte ce qui change d'un combat à l'autre : ses PV restants,
les boucliers posés sur lui, ses passifs de réduction et de protection, ceux
qui augmentent les dégâts qu'il reçoit, la réduction que pose un allié, le
buff Renvoi de dégâts. Ce qu'il oppose aux dégâts au-delà de ses stats est
rassemblé par `defenseOpposee`, part par part, et écrit par
`reglageContreLeDefenseur` dans quatre champs du réglage de l'attaquant :
[feat-reductions-subies.md](feat-reductions-subies.md).

`attaquantAuCombat` rend les stats de combat de l'attaquant, celles que son
sort lit : un passif du défenseur les compare aux siennes (Misty, Feng Yan,
Mi Ying).

## Boucliers

**Set Shield** (`bouclierDesSets`) : 15 % des PV de **base** du porteur par
set, posé sur chaque allié. C'est une règle donnée par l'utilisateur le
2026-12-26, sans relevé en jeu ; le jeu écrit « Bouclier 3 tours (15% PV) ».
⚠️ **Hypothèse**, ni relevée ni citée : les sets d'un même porteur et ceux de
plusieurs porteurs s'additionnent. Si le jeu ne gardait que le plus fort, deux
porteurs à 10 000 PV de base poseraient 1 500, et non 3 000. Un bouclier venu
d'un sort s'ajoute en points.

## Le sort, coup par coup

`calculerAffrontement` rend le sort de l'attaquant sur le défenseur, en coup
normal et en coup critique. Les dégâts de chaque coup sont ceux du modèle
(`coupsDuCombattant`) ; `encaisser` les fait recevoir au défenseur l'un après
l'autre :

| Étape | Règle |
| --- | --- |
| Les PV que lit le sort | ceux que le défenseur a **vraiment avant le coup**. Le modèle de dégâts creuse seul sa cible d'un coup à l'autre, sans rien savoir du bouclier, du plafond ni d'un coup annulé : `encaisser` lui redemande donc le sort avant chaque coup, avec les PV connus jusque-là (`pvAvant`, lus par `ReleveDesCoups`), et n'en prend que ce coup. Death Penalty sous un bouclier qui prend tout frappe trois fois une cible intacte ; le seuil de Final Strike se juge sur les PV qui restent vraiment |
| Le passif | jugé **avant chaque coup**, sur ces mêmes PV : la réduction de Byungchul baisse à mesure que le sort l'entame |
| Le coup critique | le facteur d'un passif sur un coup critique reçu (Camilla) se pose sur les coups que le modèle dit critiques (`CoupPorte.critique`), pas sur une colonne : un sort toujours critique (Byungchul, par son passif) le reçoit aussi en coup « normal », une bombe ne le reçoit jamais. Un défenseur qui ne reçoit pas de coup critique (Kinki ; Ciri et Rigna face à un attaquant plus lent) n'en laisse aucun au modèle : le sort n'a qu'une issue ([feat-reductions-subies.md](feat-reductions-subies.md#les-protections)) |
| Le plafond | un plafond par coup (Groggo, Laika) borne les dégâts du coup, avant le bouclier |
| Le bouclier | il encaisse d'abord (`issueDuCoup`) ; le reste entame les PV |
| L'annulation | le premier coup qui devait tuer est annulé quand un passif le dit (Garo) : il ne retire ni PV ni bouclier, et les coups suivants frappent. Un coup qui ignore les effets résistant à la mort (`CoupRecu.passeLaSurvie`) n'est pas annulé : il tue |

Un **coup** est ce que le défenseur reçoit en une fois (`CoupPorte`) : la part
du sort, et celle d'un passif de l'attaquant qui accompagne chaque coup du
sort (Winds and Clouds de Feng Yan et du Panda Warrior, `coupsDuSortActif`).
Le plafond, le coup annulé et le facteur du coup critique prennent ce coup en
entier. Un passif qui frappe **après** le sort (Final Strike) est un coup de
plus, qui dit quelle compétence le porte (`skillCom2usId`).

Le sort va jusqu'à son dernier coup même si le défenseur tombe avant : les
dégâts rendus sont ceux du sort entier. `IssueDuSort` porte le cumul et chaque
coup (`CoupRecu` : ses dégâts, la part du passif qui l'a réduit, s'il est
critique, la compétence qui le porte, s'il ignore les effets de survie, s'il a
été plafonné ou annulé).

Un sort qui « ignore les effets bénéfiques qui réduisent les dégâts reçus »
passe les boucliers et le buff Renvoi de dégâts, et lit la DEF du défenseur
sans son buff :
[feat-reductions-subies.md](feat-reductions-subies.md#le-sort-qui-ignore-les-effets-de-réduction).

⚠️ **Règles données par l'utilisateur le 2026-12-27, sans relevé en jeu** :

- la réduction de Byungchul est recalculée après chaque coup ;
- le passif à seuil de PV de Kuhn, de Kugo et de Jin Kazama Eau est jugé de
  même avant chaque coup : un seuil franchi au milieu du sort compte pour les
  coups suivants. La règle donnée pour Jin Kazama vaut pour Kai Eau, sa
  version Summoners War (`jumeauCollab`) ;
- le coup mortel de Garo est annulé, et un coup suivant qui peut le tuer est
  dit tel ; le coup annulé ne consomme pas le bouclier ;
- les autres survies à un coup mortel (Theomars, Gamir, Fern…) ne suivent pas
  la règle de Garo : elles restent hors du calcul ;
- le plafond de Groggo et de Laika prend le coup en entier, sa part de dégâts
  supplémentaires comprise, et se compte avant le bouclier ;
- la moitié que Camilla retire à un coup critique porte sur tout le coup, sa
  part de dégâts supplémentaires comprise.

⚠️ **Choix par défaut accepté par l'utilisateur le 2026-12-27, sans relevé en
jeu** : les dégâts supplémentaires de Winds and Clouds (Feng Yan) font partie
de chaque coup de son sort. Comptés comme des coups à part, ils passeraient
chacun sous un plafond que le coup entier dépasse, et la part qui suit un coup
annulé achèverait Garo.

⚠️ **De même source, sans relevé en jeu** : un coup qui « ignore les effets
qui résistent à la mort » (Summary Conviction de Surtr, Soul Crusher de Raki,
le coup de Final Strike de Benedict, toutes les attaques de Yuji Itadori Eau…)
tue Garo sans que son coup mortel soit annulé. Arrêté comme un autre coup, il
laisserait Garo en vie. La liste de ces coups :
[feat-reductions-subies.md](feat-reductions-subies.md#le-coup-qui-ignore-les-effets-de-survie).

⚠️ **Hypothèse**, que rien ne cite : le passif à seuil de PV d'Allen, que la
règle donnée ne nomme pas, la suit aussi. S'il se jugeait une fois, sur les PV
d'avant le sort, un sort à plusieurs coups qui fait franchir le seuil
porterait plus : les coups d'après le seuil ne perdraient pas leurs 50 %.

## Variance et verdict

Le calcul des dégâts rend la valeur **centrale** d'un coup. Le jeu tire pour
chaque coup un facteur de variance : entre 0,972 et 1,028 pour la part qui
suit une stat, entre 0,9765 et 1,0235 pour la part proportionnelle aux PV max,
appliqué avant les dégâts fixes ou supplémentaires (cité de
[swcalc.cz/game-mechanics](https://swcalc.cz/game-mechanics), « Random
Variance » ; aucun relevé propre à l'app).

`sortCalcule` fait encaisser le sort plusieurs fois. D'abord tous ses coups au
même tirage : à − 2,8 % (`VARIANCE_DEGATS_PCT`), au centre, puis à + 2,8 %.
C'est une enveloppe : rien n'y échappe à la variance, alors que les dégâts
ajoutés après elle n'y sont pas soumis et que la part aux PV max varie moins.

Ces trois tirages bornent le sort tant qu'un coup plus fort ne rend jamais un
autre coup plus faible. Deux règles le font : un seuil de PV franchi plus tôt
réduit les coups suivants (Kugo, Kuhn, Jin Kazama Eau, Allen), et un coup qui
tue est annulé (Garo). Le sort est donc encaissé aussi **en escalier** : les
coups d'avant un rang à un extrême, les suivants à l'autre, pour chaque rang
et dans les deux sens, soit deux tirages de plus par coup après le premier.

`CoupCalcule` porte l'issue au centre, la fourchette des dégâts (le plus bas et
le plus haut de tous ces tirages : des coups plus forts peuvent porter moins
au total) et un verdict à trois états :

| Verdict | Quand |
| --- | --- |
| `tue` | le sort tue à tous les tirages essayés |
| `incertain` | il tue à certains seulement |
| `survit` | il ne tue à aucun |

« Incertain » peut couvrir un sort que le jeu a déjà tranché, puisque
l'enveloppe est plus large que la variance réelle. ⚠️ « Tue » et « survit » ne
sont pas prouvés pour autant : les tirages essayés sont des extrêmes, et le
pire tirage peut tomber entre deux d'entre eux (un seuil franchi de justesse).

Mesure du 2026-12-27, par un script hors du dépôt : sept défenseurs à passif
(Garo, Kugo, Kuhn, Byungchul, Jin Kazama Eau, Allen au second éveil, Groggo),
chaque sort à plusieurs coups des attaquants 5 étoiles, les PV restants de 6 à
100 % par pas de 1,7, et chaque verdict « tue » ou « survit » confronté à 40
tirages au hasard, un facteur par coup. Avec les trois seuls tirages uniformes,
5 verdicts sur 211 766 étaient contredits : cinq « survit » que 3 à 28 % des
tirages démentaient, tous face à un seuil de PV franchi au milieu du sort.
Avec les tirages en escalier, ces cinq-là et un sixième passent à
« incertain », et aucun des 211 760 autres n'est contredit.

Le coup écrasant et le coup maladroit restent hors du modèle, comme pour
l'objectif « Dégâts réels ».
