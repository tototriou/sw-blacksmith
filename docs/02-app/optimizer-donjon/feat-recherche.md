# Optimizer de donjon — la recherche des builds de l'équipe

Trouver, pour cinq monstres à la fois, les builds qui tiennent les objectifs
du scénario. Code : [recherche.ts](../../../src/lib/donjon/recherche.ts) et le
jeu de vitesses ([vitesses.ts](../../../src/lib/donjon/vitesses.ts)). Vérifié
par [tests/donjon-recherche.test.ts](../../../tests/donjon-recherche.test.ts)
et [tests/donjon-equipe.test.ts](../../../tests/donjon-equipe.test.ts).

Le juge est le combat simulé ([feat-combat.md](feat-combat.md)), lu par le
verdict du scénario ([feat-scenario.md](feat-scenario.md)).

## Le but : l'équipe qui tient, pas le meilleur build de chacun

Règle donnée par l'utilisateur : l'outil ne cherche pas l'un après l'autre le
meilleur build de chaque monstre, mais ceux qui permettent d'atteindre
l'objectif. Un monstre peut devoir renoncer à son meilleur build pour laisser
ses runes à un autre, et des dégâts intermédiaires sur un boss pèsent autant
que le coup final.

La recherche tient en deux temps :

1. **une première passe**, un monstre après l'autre, chacun noté sur le coup
   qui compte pour l'objectif le plus en retard ;
2. **des relances**, tant qu'un objectif échoue, chacune gardée seulement si
   la note de l'équipe monte : un tour de plus par la vitesse, des sets Fight,
   des partages et des échanges de runes entre les monstres.

⚠️ **C'est une heuristique, pas une exploration conjointe des cinq builds.**
Le moteur note un ou deux coups par recherche, un échange donne tout ou rien,
un partage ne redistribue que les runes de deux monstres à la fois, et les
relances sont bornées dans le temps : une répartition qui tiendrait tout peut
lui échapper. Ce qui en est mesuré : [Ce qui est vérifié](#ce-qui-est-vérifié).

## Rien du moteur n'est réécrit

| Pièce | Source |
| --- | --- |
| les runes d'un monstre | la recherche de l'Optimizer menée au bout (`meilleursBuilds`), notée « Dégâts réels » sur un coup du monstre |
| sa paire d'artéfacts | `meilleuresPairesArtefacts` ([artifactOptim.ts](../../../src/lib/artifactOptim.ts)), avec les paramètres de la fiche (`parametresArtefactsFiche`) |
| sa relique | `bestRelicForBuild` ([relicOptim.ts](../../../src/lib/relicOptim.ts)) |
| le réglage du coup noté | `reglageDuCoup` ([combat.ts](../../../src/lib/donjon/combat.ts)), le même que celui de la simulation |

`meilleursBuilds` suit le chemin de l'écran au-delà du plafond, sur un seul
fil : la note vient du contexte de résultat (`noteDuLancement`), les candidats
sont versés à la sélection (`SelectionDesMeilleurs`), et son seuil remonte à
l'appariement (`SeuilDeNote`), qui saute les paires incapables de le dépasser.
Sans ce seuil, un inventaire de plusieurs milliers de runes ne se parcourt pas
dans le temps laissé. ⚠️ La construction des demi-builds est celle de
`searchBuildsSteps` (la rétention seule), pas le tri des demi-builds utiles de
l'écran, qui passe par ses Workers
([../../03-developpeur/optimizer/](../../03-developpeur/optimizer/README.md)).

## Le jeu de vitesses

Il est cherché avant les builds (`planDeVitesses`), parce qu'aucun monstre ne
peut le trouver seul : pour que le quatrième rejoue sans être coupé, ce sont
les trois premiers qu'il faut accélérer.

Un jeu de vitesses tient quand le combat simulé ne laisse aucun tour d'ennemi
interdit jusqu'à l'échéance de chaque vague (`toursEnnemisInterdits`) ; seul
l'ordre des tours y est lu, pas les kills. Les vitesses essayées sont les
seuils qui changent cet ordre (`seuilsDeVitesse`) : la vitesse la plus basse
qui remplit la barre à chaque tick, du 4e au 14e, et un point de plus que
chaque ennemi. Chaque allié reste entre sa vitesse sans rune et ce que des
runes peuvent y ajouter, dans les bornes que le joueur pose sur sa vitesse, et
n'est jamais plus rapide que celui qui joue avant lui.

Trois temps, du moins cher au plus cher en combats simulés : le jeu le plus
lent, s'il tient déjà ; sinon la descente depuis le jeu le plus rapide, chaque
allié baissant d'un seuil tant que le scénario tient ; sinon un parcours par
coût croissant, borné. Sans jeu trouvé, la recherche demande seulement à
chacun d'être plus rapide que les ennemis qui ne doivent pas jouer
(`vitesseMinimaleDuScenario`), et l'écran le dit.

## La première passe

Les monstres passent dans l'ordre `ordreDePassage` : les porteurs d'une
échéance d'abord, puis les autres dans l'ordre de jeu. Les runes et les
artéfacts retenus pour un monstre sont retirés aux suivants.

### Le coup noté

Le combat figé joué avec les builds du moment dit quels coups comptent pour
quels objectifs, et dans quel état sont leurs cibles (`lireCombat`). Le moteur
note pour chaque monstre deux coups au plus (`coupsClesDe`) :

- celui qui compte pour l'objectif le plus en retard où il inflige des dégâts à
  temps : un objectif manqué d'abord, puis la marge la plus courte. Dans cette
  vague, c'est le coup du tour d'échéance s'il le porte, sinon son coup le plus
  fort sur l'ennemi qui décide de la marge ;
- celui d'une échéance qu'il porte, qui reste à tenir même quand un autre
  objectif presse plus.

Sans coup porté à temps, son plus gros coup du combat ; sans sort de dégâts, la
recherche se fait à l'efficience.

### Deux hypothèses par coup

Chaque coup est cherché deux fois, et le combat départage : le coup est
critique, et le build doit alors porter 100 % de taux crit au combat ; ou il ne
l'est pas, et rien n'est demandé au taux crit. Chercher le coup critique sans
imposer le taux rendrait des builds de dégâts critiques qui ne critiquent pas.
Le temps du monstre (`budgetMs`) se partage entre ses hypothèses.

### Les conditions envoyées au moteur

- la vitesse du jeu de vitesses, convertie en total de la fiche (ce que le
  combat ajoute, tour de vitesse et lead, est retranché) ;
- l'ordre de jeu : pas plus lent qu'un monstre déjà fixé qui joue après lui,
  pas plus rapide qu'un qui joue avant ;
- les conditions du joueur ([ci-dessous](#les-conditions-du-joueur)).

Quand aucun build ne les tient, elles tombent par étages, et le bilan du
monstre le dit à l'écran : d'abord les conditions de vitesse tirées du
scénario et de l'ordre de jeu (`vitesseLevee`), puis les minimums et maximums
du joueur (`conditionsLevees`) ; ses sets restent. Toujours sans build, le
monstre garde de son équipement ce qu'aucun autre n'a pris (`sansBuild`).

### Le juge

Les `rejoues` meilleurs builds à la note du moteur (24) sont rejoués dans le
combat, et le meilleur à la note de l'équipe est gardé ; à note égale, celui qui
prend le moins de runes aux autres, puis celui qui tue le plus large. En mode
aléatoire, ce verdict est moins cher que celui de l'écran (`issuesParBuild`,
`tiragesParBuild`).

Les artéfacts et la relique sont ensuite choisis sur ce build : les meilleures
paires à une note rapide (la somme des dégâts de ses coups du combat figé,
chacun rapporté aux PV de sa cible, un coup qui presse pesant plus), puis
départagées par le combat.

## Les relances

Tant qu'un objectif échoue, dans cet ordre. L'état de la recherche est repris
tel quel quand une relance ne fait pas monter la note de l'équipe.

1. **Un tour de plus par la vitesse.** Chaque monstre essaie le premier seuil
   qui lui donne un tour utile de plus (`paliersDeTours`) sans passer devant
   celui qui joue avant lui.
2. **Des sets Fight** (option « Essayer des sets Fight si un objectif
   échoue »), sur chaque monstre à son tour, du plus petit porteur de dégâts
   au plus gros : autant que les sets du joueur en laissent la place, puis un
   seul.
3. **Un partage** (`partager`). Deux monstres se répartissent autrement les
   runes qu'ils portent : pour chaque paire de monstres, chaque sous-ensemble
   d'emplacements change de porteur (63 essais par paire). Rien n'entre ni ne
   sort de l'équipe, et seul le combat juge, sans recherche de runes. Un essai
   tient les sets demandés de chacun (`setsTenus`), les minimums et maximums
   de son bilan, et l'ordre de jeu.
4. **Des échanges.** Un monstre qui porte des dégâts d'un objectif manqué
   (`demandeursDEchange`) est cherché de nouveau en pouvant prendre les pièces
   des autres ; ceux à qui il en prend sont cherchés à leur tour dans ce qui
   reste, et renoncent ainsi à leur meilleur build si l'équipe y gagne. Un
   candidat est jugé comme un troc : le monstre volé reçoit en retour la rune
   que le demandeur portait à cet emplacement. Sans cela la rune compterait
   deux fois dans le combat, et le build qui dépouille le plus les autres
   paraîtrait le meilleur.
5. **Un second partage**, si les échanges ont changé l'équipe.

Les relances s'arrêtent quand tous les objectifs sont tenus, ou quand leur
temps est écoulé (`tempsRelancesMs`, 3 minutes) : aucune ne commence passé ce
délai, et le résultat se dit écourté. Une recherche qui rendrait moins bien que
l'équipement porté le rend tel quel (`porteGarde`).

## Les conditions du joueur

Règle donnée par l'utilisateur : le joueur peut imposer des sets à un monstre
(Fight, Will, Shield, Rage…) et des stats mini et maxi. `ContraintesMembre`
les porte, comme dans l'Optimizer : une entrée de `sets` par activation, des
minimums et maximums sur les totaux de la fiche. Les sets Fight que la
recherche ajoute viennent en plus de ceux du joueur.

## La relique

Règle donnée par l'utilisateur : une relique ne se cherche que si elle sert
les dégâts du monstre. `reliquesUtiles` garde celles dont :

- la stat principale (PV, ATQ ou DEF) est une de celles que lisent ses sorts
  de dégâts (`statsDeReliqueDe`) ; ou
- la propriété unique augmente les dégâts infligés, ou augmente une de ces
  stats.

Une relique s'équipe sur plusieurs monstres à la fois : elle n'est pas
réservée, et deux reliques de mêmes valeurs n'en font qu'une. La relique est
choisie à la note rapide avant la recherche de runes, puis de nouveau sur le
build retenu, où elle n'est gardée que si le combat ne dit pas moins bien.

## Le résultat

`ResultatRecherche` porte un build par monstre, le verdict du scénario avec ces
builds et avec l'équipement porté, le jeu de vitesses visé, et ce que les
relances ont fait (sets Fight posés, échanges et partages retenus, recherche
écourtée). Le bilan de chaque monstre (`BilanMembre`) dit le coup noté, les
conditions envoyées au moteur, ce qui a été levé, et combien de ses runes la
première passe donnait à un autre.

## Ce qui est vérifié

Deux différentiels comparent la recherche à une énumération complète, sur le
compte de test :

- **un monstre** : le meilleur build de la recherche contre l'énumération de
  tous ses builds, sur 8 cas ;
- **deux monstres** : la recherche contre l'énumération de toutes les
  répartitions de runes entre eux (1 728 par cas), sur 12 cas serrés, où les PV
  de l'ennemi valent 99,5 % puis 97 % des dégâts de la meilleure répartition.
  La recherche tient l'objectif dans les 12 ; sans ses relances, la passe
  monstre après monstre n'en tient que 4.

⚠️ Ce sont des mesures sur de petits jeux de runes, pas une garantie : à
l'échelle d'un compte, aucune référence n'énumère l'espace.

Mesuré sur un export de compte réel non suivi (4 400 runes, 2 500 artéfacts),
10 s par monstre, équipe de l'exemple (Frodon, Julie, Prilea, Luna, Deborah),
mode aléatoire, 2 000 combats tirés :

| Donjon | Objectifs | Durée | Probabilité, équipement porté | Probabilité, builds trouvés |
| --- | --- | --- | --- | --- |
| Géant | ceux d'office, et Julie finit les vagues 1 et 3 à son premier tour | 148 s | 0 % | 87 % |
| Dragon | ceux d'office | 108 s | 0 % | 36 % |

La première passe prend vingt à vingt-cinq secondes ; le reste va aux relances.
Pendant la recherche, un candidat est jugé sur 100 combats tirés : deux
recherches voisines peuvent rendre des probabilités qui diffèrent de quelques
points.
