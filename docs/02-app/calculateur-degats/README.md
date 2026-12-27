# Calculateur de dégâts — le calcul

Voir aussi : [../degats-reels/](../degats-reels/README.md), [../optimizer/](../optimizer/README.md).

Un monstre en frappe un autre : combien de dégâts, et le coup tue-t-il ? Le
calcul vit dans [calculateurDegats.ts](../../../src/lib/calculateurDegats.ts),
vérifié par [tests/calculateur-degats.test.ts](../../../tests/calculateur-degats.test.ts).
Il n'a pas encore d'écran.

Dans ce dossier :

- cette page : les combattants, le défenseur au combat, les boucliers, le
  verdict ;
- [feat-reductions-subies.md](feat-reductions-subies.md) : ce que le défenseur
  oppose aux dégâts au-delà de ses PV et de sa DEF (lignes d'artéfact de dégâts
  reçus, Ténacité, passifs de réduction), où cela entre dans l'équation, et ce
  qui reste hors du calcul.

## Le changement touche…

| Le changement touche… | Lire |
| --- | --- |
| `src/lib/calculateurDegats.ts` (combattants, défenseur au combat, boucliers, verdict) | cette page |
| `src/lib/reductionsSubies.ts`, `DamageSetup.enemyReductionPct`, `DamageSetup.enemyCritDmgRecuPct`, `defenseOpposee` | [feat-reductions-subies.md](feat-reductions-subies.md) |
| les dégâts eux-mêmes, un passif offensif, un effet d'équipe | [../degats-reels/](../degats-reels/README.md) |
| ce que la fiche d'un monstre apporte au calcul, `src/lib/contexteDegats.ts` | [../degats-reels/README.md](../degats-reels/README.md#le-changement-touche) |

## Une seule source avec l'Optimizer

Le calculateur ne porte aucune formule de dégâts. Il enchaîne les fonctions
de l'objectif « Dégâts réels » :

- les dégâts sont `computeTotalDamage`, appelé par `degatsDuContexte`
  ([contexteDegats.ts](../../../src/lib/contexteDegats.ts)) sur le contexte que
  l'Optimizer construit lui aussi (`modificateursDuMonstre`,
  `contexteDegatsSansArtefacts`). Le test compare ce nombre à la note
  `objectiveScore` de l'Optimizer sur chaque sort calculable du corpus ;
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

Ce que le défenseur oppose aux dégâts au-delà de ses stats (lignes d'artéfact
de dégâts reçus, propriété Ténacité, passif de réduction de dégâts) est
rassemblé par `defenseOpposee`, part par part, et écrit par
`reglageContreLeDefenseur` dans deux champs du réglage de l'attaquant :
[feat-reductions-subies.md](feat-reductions-subies.md).

## Boucliers et verdict

- **Set Shield** (`bouclierDesSets`) : 15 % des PV de **base** du porteur par
  set, posé sur chaque allié ; les sets d'un même porteur et ceux de plusieurs
  porteurs s'additionnent. ⚠️ C'est une **hypothèse**, ni relevée en jeu ni
  citée : le jeu écrit « Bouclier 3 tours (15% PV) », et la règle retenue est
  que la valeur se compte sur les PV de base du monstre qui porte le set. Un
  bouclier venu d'un sort s'ajoute en points.
- **Verdict** (`issueDuCoup`) : le bouclier encaisse d'abord, le reste entame
  les PV actuels (PV max × PV restants), et le coup tue quand il atteint ces
  PV. `calculerAffrontement` le rend pour le coup normal et pour le coup
  critique.

La variance des dégâts, le coup écrasant et le coup maladroit restent hors du
modèle, comme pour l'objectif « Dégâts réels ».
