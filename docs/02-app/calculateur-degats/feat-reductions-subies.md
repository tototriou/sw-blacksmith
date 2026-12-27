# Calculateur de dégâts — les réductions du défenseur

Voir aussi : [README.md](README.md),
[../degats-reels/feat-formules-et-combat.md](../degats-reels/feat-formules-et-combat.md#léquation-de-référence-swcalc).

Ce que le défenseur oppose aux dégâts au-delà de ses PV et de sa DEF : les
lignes d'artéfact de dégâts reçus, la propriété Ténacité de sa relique et son
passif de réduction de dégâts. Trois fichiers se partagent le sujet :

- [reductionsSubies.ts](../../../src/lib/reductionsSubies.ts) dit **combien et
  quand** : les lignes d'artéfact, la table des passifs, le coup qui les
  ignore. Aucune formule ;
- [damage.ts](../../../src/lib/damage.ts) dit **où** ces pourcentages entrent
  dans l'équation : deux champs de `DamageSetup`, lus par `termesDuReglage` ;
- [calculateurDegats.ts](../../../src/lib/calculateurDegats.ts) les rassemble
  pour un coup (`defenseOpposee`) et les écrit dans le réglage de l'attaquant
  (`reglageContreLeDefenseur`).

Vérifié par [tests/reductions-subies.test.ts](../../../tests/reductions-subies.test.ts).

## Dans l'équation

L'équation de référence est celle de
[swcalc.cz/game-mechanics](https://swcalc.cz/game-mechanics) :

```
Dégâts = (Mult × Crit × DMG% × FacteurDéf × Variance + Additionnel) × Réductions
Réductions = (Artefact + Passif − Mirinae/Marque) × Multiplicatif₁ × …
Crit = 1 + Skillups + CDrune + CDarti + CDbonus − CDtaken
```

| Champ de `DamageSetup` | Ce qu'il porte | Où il entre |
| --- | --- | --- |
| `enemyReductionPct` | % de dégâts reçus en moins : lignes d'artéfact 305 à 309, Ténacité, passif de réduction | dans la somme de `Réductions`, avec la Marque et Mirinae |
| `enemyCritDmgRecuPct` | points de « Dgts CRIT reçus » en moins : ligne d'artéfact 214 | retranchés du terme Crit (`CDtaken`) ; sans effet sur un coup non critique |

- **Une somme, pas un second facteur.** La Marque (+25 %) contre un passif de
  35 % donne × 0,90, et non × 1,25 × 0,65 = × 0,8125.
- **Le terme ne descend pas sous zéro** : des réductions cumulées au-delà de
  100 % annulent les dégâts, avec ou sans Mirinae.
- **Absents ou à zéro, les deux champs ne changent rien** : le calcul rend le
  même nombre, au dernier bit. L'Optimizer ne les écrit pas et n'a pas de
  contrôle pour eux ; une recette qui les porte les garde (ils sont validés par
  `parseOptimizerRecipe` et classés « contexte »), et la ligne de commande les
  annonce dans son résumé.
- **Un sort à plusieurs coups qui suit les PV restants de la cible** (Weakness
  Shot, Death Penalty…) perd un peu plus que le terme : réduit, chaque coup
  retire moins de PV, donc le suivant trouve la cible plus haute.

⚠️ **Cité de swcalc, pas mesuré en jeu.** Deux points en dépendent :

- la réduction s'additionne à la Marque. Un relevé qui tranche : le même coup
  sur Xing Zhe, avec puis sans Marque. Rapport de 1,38 (0,90 / 0,65) si elle
  s'additionne, de 1,25 si elle se multiplie ;
- la réduction s'applique aussi aux **bombes** et aux **dégâts bruts** (le
  bucket Additionnel), parce que l'équation multiplie `(… + Additionnel)` par
  `Réductions`. Mirinae, du même terme, a pourtant été mesurée sans effet sur
  les deux. Si un passif de réduction ne les touchait pas non plus, une bombe
  sur un passif de 35 % sortirait × 1 au lieu de × 0,65.

## Ce que le défenseur oppose à un coup

`defenseOpposee` rend chaque part, puis leur somme :

| Part | Source | Règle |
| --- | --- | --- |
| Lignes d'artéfact 305 à 309 | `lignesDefensives` | « Réd. des dgts reçus du Feu / de l'Eau / du Vent / de la Lum. / des Tén. » : seule compte la ligne de l'élément de l'**attaquant** ; sans élément d'attaquant, aucune |
| Ligne d'artéfact 214 | `lignesDefensives` | « Dgts CRIT reçus » : toujours, en points de Dgts CRIT |
| Ténacité | `apportExclusive(...).reductionPct` | la propriété unique de la relique, sur les stats du défenseur |
| Passif | `passifDeReductionRetenu` | celui qui retire le plus parmi les passifs du défenseur ; une réduction saisie (`reductionSaisiePct` : celle que pose un allié, ou un passif que le calcul ne lit pas) concourt avec lui, la plus forte seule compte |

- Les passifs de réduction ne se cumulent pas : seul le plus fort s'applique
  (swcalc, qui range parmi eux ceux que posent les alliés, comme Darion et
  Dias).
- Un passif qui suit les PV du défenseur est jugé sur ses PV **avant** le sort,
  pour tous les coups du sort.

### Le coup qui ignore les réductions

`coupIgnoreLesReductions` dit si le coup « ignore tous les effets bénéfiques
qui réduisent les dégâts reçus » : le sort choisi le dit (effet `Ignore Damage
Reduction` de la donnée, compétences auxiliaires comprises), ou un passif du
monstre le dit de toutes ses attaques (Lava Armor d'Iron, Sharp Intuition
d'Übel, Giant Killer d'Irren). La donnée ne porte pas l'effet pour Surprise
Visit de Julien et de Guillaume, dont le texte le dit : ils sont ajoutés par
identifiant.

⚠️ **Hypothèse** : un tel coup ignore le passif de réduction et la réduction
saisie, et laisse les lignes d'artéfact et la Ténacité. Le texte du jeu ne dit
pas ce que ces « effets » recouvrent, et rien n'est relevé. S'il ignorait aussi
l'équipement, le défenseur n'opposerait plus rien à ce coup.

## Les passifs lus

La table `REDUCTIONS_SUBIES_PAR_ID_CONNUS` range les passifs par identifiant de
compétence. Chaque valeur et chaque condition vient du **texte du jeu**, cité
en commentaire, jamais d'un champ de la donnée : la règle « passif, sur soi,
quantité non nulle, sans note » désigne 14 compétences, dont 5 seulement
réduisent bien les dégâts sans condition (elle prend Mi Ying ou Elise, et
manque Grego et Ragdoll).

| Règle | Passifs |
| --- | --- |
| Toujours | Ragion 15 %, Gruda 25 %, Grego 50 %, Ragdoll 10 %, Xing Zhe 35 %, Molly 15 %, Momo 30 % |
| Face à un élément d'attaquant | Shamann (Ténèbres, 50 %, éveil et second éveil), Dias (Lumière, 50 %), Kernodon (Vent, 50 %) |
| Sous un seuil de PV | Kuhn et Kugo (sous 50 % : 40 %), Allen (sous 30 % : 50 % ; second éveil : à 30 % ou moins), Jin Kazama Eau et Kai Eau (à 23,5 % ou moins : 50 %) |
| En proportion des PV restants | Byungchul : 30 % à pleins PV, en ligne droite jusqu'à 0 % à 0 PV |

⚠️ **Byungchul** : le texte du jeu dit seulement que les dégâts reçus baissent
« selon ses PV actuels ». L'échelle retenue est une règle donnée par
l'utilisateur le 2026-12-27, sans relevé en jeu.

## Ce qui reste hors du calcul

Une réduction que porte la fiche et que le calcul ne lit pas n'est jamais
ignorée en silence : `reductionsDuMonstre` la rend avec sa raison, pour que
l'écran le dise.

| Raison | Ce qu'elle recouvre | Exemples |
| --- | --- | --- |
| `allies` | elle protège les alliés du porteur, pas le porteur | Darion, Kiel, Himmel ; la part « autres alliés » de Dias |
| `etat` | elle dépend d'un état du combat que les deux fiches ne disent pas | Elise, Dr. Albert, Jessica, Amber ; l'attaquant provoqué d'Allen (second éveil) |
| `courbe` | sa valeur suit une échelle que le jeu n'écrit pas | Trevor, Stark, Fermion, Crawler, Geralt |
| `comparaison` | elle compare une stat des deux monstres, sans qu'on sache laquelle le jeu lit | Misty (VIT), Feng Yan (DEF), Mi Ying (ATQ) |
| `texte` | le texte du jeu ne dit pas qui elle protège | Ermeda |
| `coupMortel` | le porteur survit à un coup qui devait le tuer : c'est le verdict qui n'en tient pas compte | Theomars, Gamir, Garo, les Beast Riders, Fern |
| `autre` | elle n'est pas un pourcentage des dégâts | Groggo et Laika (plafond par coup), Camilla (coup critique divisé par deux), Figaro, Frieren |
| `nonClasse` | une compétence que la donnée marque « Decrease Damage » et que personne n'a lue | aucune : le test le refuse |

- **La part marquée par la donnée est complète** : le test balaie tout le
  corpus et refuse une compétence « Decrease Damage » absente des deux tables.
- **La part relevée dans le seul texte ne l'est pas** : une réduction que la
  donnée ne marque pas (Kiel, Groggo, Laika, Amber…) n'entre dans la table que
  parce que quelqu'un l'a lue.
- Le bucket **multiplicatif** de `Réductions` (renvoi de dégâts, Camilla) n'est
  pas modélisé.
