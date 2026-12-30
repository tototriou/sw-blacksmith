# Calculateur de dégâts — les réductions du défenseur

Voir aussi : [README.md](README.md),
[../degats-reels/feat-formules-et-combat.md](../degats-reels/feat-formules-et-combat.md#léquation-de-référence-swcalc).

Ce que le défenseur oppose aux dégâts au-delà de ses PV et de sa DEF : les
lignes d'artéfact de dégâts reçus, la propriété Ténacité de sa relique, son
passif de réduction de dégâts, celui qu'un allié pose sur lui, le buff Renvoi
de dégâts, les passifs qui plafonnent, annulent ou divisent un coup ou lui
retirent son coup critique, et ceux qui augmentent les dégâts qu'il reçoit.
Trois fichiers se partagent le sujet :

- [reductionsSubies.ts](../../../src/lib/reductionsSubies.ts) dit **combien et
  quand** : les lignes d'artéfact, les tables des passifs, le sort qui ignore.
  Aucune formule ;
- [damage.ts](../../../src/lib/damage.ts) dit **où** ces valeurs entrent dans
  l'équation : quatre champs de `DamageSetup`, lus par `termesDuReglage` ;
- [calculateurDegats.ts](../../../src/lib/calculateurDegats.ts) les rassemble
  pour un coup (`defenseOpposee`), les écrit dans le réglage de l'attaquant
  (`reglageContreLeDefenseur`) et fait encaisser le sort au défenseur, coup
  après coup (`encaisser`, [README.md](README.md#le-sort-coup-par-coup)).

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
| `enemyReductionPct` | % de dégâts reçus en moins : lignes d'artéfact 305 à 309, Ténacité, passif de réduction (celui du défenseur, ou celui de son allié) | dans la somme de `Réductions`, avec la Marque et Mirinae |
| `enemyCritDmgRecuPct` | points de « Dgts CRIT reçus » en moins : ligne d'artéfact 214 | retranchés du terme Crit (`CDtaken`) ; sans effet sur un coup non critique |
| `enemyReductionFacteur` | le produit des réductions multiplicatives, entre 0 et 1 : buff Renvoi de dégâts (× 0,7). Le facteur de Camilla sur un coup critique (× 0,5) n'y est pas : il dépend du coup, et se pose à l'encaissement | un facteur à part, sur le total du coup |
| `enemyDmgRecuEnPlusPct` | % de dégâts reçus **en plus** par un passif du défenseur : Darion au second éveil (15 %), Sonora (30 %) | dans la somme de `Réductions`, du côté de la Marque (règle donnée par l'utilisateur pour Darion) |

- **Une somme, pas un second facteur.** La Marque (+25 %) contre un passif de
  35 % donne × 0,90, et non × 1,25 × 0,65 = × 0,8125.
- **Le terme ne descend pas sous zéro** : des réductions cumulées au-delà de
  100 % annulent les dégâts, avec ou sans Mirinae.
- **Les réductions multiplicatives se multiplient entre elles et avec la
  somme** : un passif de 35 % sous le buff Renvoi de dégâts donne
  × 0,65 × 0,7, et non × (1 − 0,35 − 0,30). Le facteur est borné entre 0 et 1 :
  il ne soigne ni ne majore.
- **Ce qu'un passif ajoute aux dégâts reçus entre dans la somme** : 15 % en
  plus contre 20 % posés par un allié donnent × 0,95. Une valeur négative ne
  réduit rien : une réduction a son propre champ.
- **Absents, à zéro ou à 1, les quatre champs ne changent rien** : le calcul
  rend le même nombre, au dernier bit. L'Optimizer ne les écrit pas et n'a pas
  de contrôle pour eux ; une recette qui les porte les garde (ils sont validés
  par `parseOptimizerRecipe` et classés « contexte »), et la ligne de commande
  les annonce dans son résumé.
- **Un sort à plusieurs coups qui suit les PV restants de la cible** (Weakness
  Shot, Death Penalty…) perd un peu plus que le terme : réduit, chaque coup
  retire moins de PV, donc le suivant trouve la cible plus haute.

Les réductions touchent aussi les **bombes** et les **dégâts bruts** (le bucket
Additionnel) : l'équation multiplie `(… + Additionnel)` par `Réductions`, et
c'est la règle donnée par l'utilisateur le 2026-12-27.

⚠️ **Cité de swcalc, pas mesuré en jeu** : la réduction s'additionne à la
Marque. Un relevé qui tranche : le même coup sur Xing Zhe, avec puis sans
Marque. Rapport de 1,38 (0,90 / 0,65) si elle s'additionne, de 1,25 si elle se
multiplie.

⚠️ **Règle donnée par l'utilisateur le 2026-12-27, pas mesurée en jeu** : ce
qu'un passif ajoute aux dégâts reçus (`enemyDmgRecuEnPlusPct`) entre dans la
même somme, comme la Marque. swcalc n'en dit rien. Un relevé qui le
vérifierait : le même coup sur Darion au second éveil, sans allié puis avec un
allié qui pose 20 % (Kiel, Himmel). Rapport de 0,826 (0,95 / 1,15) si les 15 %
s'additionnent, de 0,80 s'ils forment un facteur à part.

## Ce que le défenseur oppose à un coup

`defenseOpposee` rend chaque part pour une situation (`SituationDuCoup` :
l'élément de l'attaquant, les PV du défenseur avant le coup, les stats au
combat des deux monstres), puis la somme des trois premières :

| Part | Source | Règle |
| --- | --- | --- |
| Lignes d'artéfact 305 à 309 | `lignesDefensives` | « Réd. des dgts reçus du Feu / de l'Eau / du Vent / de la Lum. / des Tén. » : seule compte la ligne de l'élément de l'**attaquant** ; sans élément d'attaquant, aucune |
| Ténacité | `apportExclusive(...).reductionPct` | la propriété unique de la relique, sur les stats du défenseur |
| Passif | `passifDeReductionRetenu`, `reductionPourSesAllies` | celui qui retire le plus parmi les passifs du défenseur ; la réduction que pose l'allié choisi concourt avec lui, la plus forte seule compte |
| Ligne d'artéfact 214 | `lignesDefensives` | « Dgts CRIT reçus » : toujours, en points de Dgts CRIT |
| Buff Renvoi de dégâts | `RENVOI_REDUCTION_PCT` | 30 % de dégâts reçus en moins, en facteur (swcalc, cité) ; rien face à un sort qui ignore les effets de réduction |
| Coup critique réduit | `PROTECTIONS_PAR_ID_CONNUS` | le facteur d'un passif sur un coup critique reçu (Camilla), posé par `encaisser` sur chaque coup que le modèle dit critique : un sort toujours critique le reçoit aussi en coup normal, un coup aux dégâts fixes jamais |
| Hausse des dégâts reçus | `HAUSSES_SUBIES_PAR_ID_CONNUS` | ce qu'un passif du défenseur ajoute aux dégâts qu'il reçoit (Darion au second éveil, 15 % ; Sonora, 30 %) : `haussePct`, à part de la somme des réductions |
| Coup critique interdit | `PROTECTIONS_PAR_ID_CONNUS`, `critiqueInterditPar` | un passif du défenseur qui retire au sort son coup critique (Kinki ; Ciri et Rigna face à un attaquant plus lent) : `Affrontement.critiqueInterdit` |

Les passifs de réduction ne se cumulent pas : seul le plus fort s'applique
(swcalc). Le texte du jeu dit de chaque réduction posée par un allié qu'elle
« ne se cumule pas avec les autres réductions de dégâts » : elle est un passif
parmi les autres. `PartDuPassif` dit laquelle a compté (`passif`, ou
`parLAllie`).

## Les passifs lus

La table `REDUCTIONS_SUBIES_PAR_ID_CONNUS` range les passifs par identifiant de
compétence. Chaque valeur et chaque condition vient du **texte du jeu**, cité
en commentaire, jamais d'un champ de la donnée : la règle « passif, sur soi,
quantité non nulle, sans note » désigne 14 compétences, dont 5 seulement
réduisent bien les dégâts sans condition (elle prend Mi Ying ou Elise, et
manque Grego et Ragdoll).

| Règle (`RegleDeReduction`) | Passifs |
| --- | --- |
| `toujours` | Ragion 15 %, Gruda 25 %, Grego 50 %, Ragdoll 10 %, Xing Zhe 35 %, Molly 15 %, Momo 30 % |
| `elementAttaquant` : face à un élément d'attaquant | Shamann (Ténèbres, 50 %, éveil et second éveil), Dias (Lumière, 50 %), Kernodon (Vent, 50 %), Ermeda (Feu, 50 %), Helena (Eau, 50 %) |
| `pvSousSeuil` : sous un seuil de PV | Kuhn et Kugo (sous 50 % : 40 %), Allen (sous 30 % : 50 % ; second éveil : à 30 % ou moins), Jin Kazama Eau et Kai Eau (à 23,5 % ou moins : 50 %) |
| `selonPvRestants` : en proportion des PV restants | Byungchul : 30 % à pleins PV, en ligne droite jusqu'à 0 % à 0 PV |
| `statAttaquantPlusBasse` : face à un attaquant dont une stat est plus basse | Misty (VIT, 20 %), Feng Yan (DEF, 20 %), Mi Ying (ATQ, 40 %) |

Un passif se nomme comme dans le jeu, sans le suffixe « (Passive) » de la
donnée.

⚠️ **Règles données par l'utilisateur le 2026-12-27, sans relevé en jeu** :

- **Byungchul** : le texte du jeu dit seulement que les dégâts reçus baissent
  « selon ses PV actuels ». L'échelle est la sienne.
- **Misty, Feng Yan, Mi Ying** : le texte ne dit pas quelle stat le jeu
  compare. Ce sont les stats **au combat** des deux monstres (lead, buffs et
  passifs compris) : `attaquantAuCombat` et `defenseurAuCombat`.
- **Ermeda** : le texte ne dit pas qui est protégé. Elle l'est seule.
- **Helena** : son texte (« Reduces the damage dealt by Water attribute by
  50% ») est celui d'Ermeda, et la donnée ne porte aucun effet pour lui. Elle
  est protégée seule : choix par défaut accepté par l'utilisateur, sans relevé
  en jeu. L'autre lecture en ferait un allié à proposer dans la liste.
- **Kuhn, Kugo et Jin Kazama Eau** : leur seuil de PV est jugé avant chaque
  coup du sort, comme l'échelle de Byungchul. Kai Eau, version Summoners War
  de Jin Kazama, suit la même règle. Pour Allen, que la règle ne nomme pas,
  c'est une hypothèse : [README.md](README.md#le-sort-coup-par-coup).

## Les protections

Un passif de protection agit sur un coup sans être un pourcentage des dégâts.
`PROTECTIONS_PAR_ID_CONNUS` en lit quatre genres (`ProtectionDuPorteur`) :

| Genre | Passifs | Effet |
| --- | --- | --- |
| `plafondParCoup` | Groggo (20 %), Laika (24 %) | un coup ne retire pas plus que cette part des PV max du porteur |
| `coupMortelAnnule` | Garo | le premier coup qui devait tuer le porteur est annulé, les suivants frappent ; un coup qui [ignore les effets de survie](#le-coup-qui-ignore-les-effets-de-survie) n'est pas annulé |
| `critiqueReduit` | Camilla (× 0,5) | un coup critique reçu est multiplié par ce facteur |
| `critiqueInterdit` | Kinki (`toujours`) ; Ciri et Rigna (`attaquantPlusLent`) | le porteur ne reçoit pas de coup critique : le sort n'a plus qu'une issue |

Le plafond et l'annulation se jouent coup par coup :
[README.md](README.md#le-sort-coup-par-coup). ⚠️ Ce que « annulé » veut dire
pour un sort à plusieurs coups est une règle donnée par l'utilisateur le
2026-12-27 pour **Garo seul** : les autres survies à un coup mortel (Theomars,
Gamir, Fern…) ne sont pas la même mécanique, et restent hors du calcul (même
source). De même source : le plafond et la moitié de Camilla portent sur le
coup entier, sa part de dégâts supplémentaires comprise.

Le coup critique interdit se lit dans le seul texte du jeu, la donnée ne porte
aucun effet pour lui : « Critical Hits won't occur when being attacked or
attacking the enemy » (Kinki), « Critical Hits won't occur when you're
attacked by the enemy with a slower Attack Speed than you » (Ciri, Rigna).
`critiqueInterditPar` dit quel passif l'interdit pour ce sort, et
`calculerAffrontement` passe alors au modèle `monsterWide.critInterdit`, le
champ que l'Optimizer pose pour un attaquant qui ne fait pas de coup critique :
le coup critique rendu est le coup normal, et `calculDeLEtat` dit
`critPossible: false` avec le passif en cause (`critiqueInterdit`). Un sort qui
n'avait pas de coup critique (bombe, dégâts fixes) n'est imputé à aucun passif.

- ⚠️ **Hypothèse** : l'interdiction éteint aussi un coup critique que
  l'attaquant **force** (sort à coup critique garanti, Ciri plus rapide que sa
  cible), parce que le texte dit « won't occur ». Dans l'autre lecture, un tel
  coup resterait critique sur Kinki.
- ⚠️ **Hypothèse** : Ciri et Rigna comparent les vitesses **au combat** des
  deux monstres (lead, buffs et passifs compris), comme Misty, et « plus lent »
  est strict : à vitesse égale, le coup critique passe. Lue sur les vitesses
  hors combat, la règle changerait de côté sous un buff ou un malus de VIT.
- Rigna est la version Summoners War de Ciri : même groupe de compétences, même
  règle.

## L'allié qui réduit les dégâts

`REDUCTIONS_POUR_ALLIES_PAR_ID_CONNUS` range les passifs qui réduisent les
dégâts que reçoivent les **alliés** de leur porteur, sans autre condition que
l'élément de l'attaquant :

| Passif | Porteurs | Règle |
| --- | --- | --- |
| Resist Element | Priz | 25 % face à l'Eau, au Feu et au Vent |
| Knighthood | Darion | 20 % ; second éveil : 30 % |
| Control | Dias | 15 % |
| Himmel the Hero, Skyborne Knight | Himmel, Kiel | 20 % |
| Ally Cover, Safety Protocol | Fern, Ruhe | 10 % |

`reductionPourSesAllies` rend la réduction d'un monstre par son identifiant de
monstre : la table `PORTEURS_DE_REDUCTION_POUR_ALLIES_CONNUS` nomme les
porteurs, pour qu'aucune fiche de compétences ne soit chargée afin de remplir
une liste. Le test la compare au corpus.

- Ceux qui dépendent d'un état du combat (Nigong, Ludo, Euldong, Gideon…) n'y
  sont pas : ils restent hors du calcul.
- **Pour le porteur lui-même**, ces passifs ne comptent pas : sa fiche les
  signale `allies`. Priz ne se protège pas elle-même (« on the ally » :
  alliés seulement, règle donnée par l'utilisateur le 2026-12-27).
- **Darion à l'éveil simple n'est pas proposé** dans la liste des alliés de
  l'écran (même source) : la liste ne montre que les formes jouables, donc
  son second éveil.
- **Les passifs verrouillés du défenseur ne touchent pas l'allié** : son passif
  est le sien. Seule une
  [attaque qui n'active pas les passifs des ennemis](#lattaque-qui-nactive-pas-les-passifs-des-ennemis)
  l'éteint aussi.

## Le passif qui augmente les dégâts reçus

Knighthood, au second éveil de Darion, protège ses alliés « but increases the
damage you receive by 15% ». Burning Body, de Sonora, dit « Receives 30% more
damage but returns 30% of the incoming damage back to the attacker » : la
donnée ne porte aucun effet pour cette hausse, et le renvoi vers l'attaquant
n'est pas de ce calcul. `HAUSSES_SUBIES_PAR_ID_CONNUS` range ces passifs
par identifiant de compétence, avec leur pourcentage ; `reductionsDuMonstre`
les rend dans `hausses`, à côté de la réduction pour alliés que la même
compétence garde hors du calcul.

⚠️ **Hypothèse pour Sonora** : la règle donnée par l'utilisateur ne nomme que
Darion. Ses 30 % sont comptés de même, dans la somme : sous 20 % posés par un
allié, × 1,10 ; un facteur à part donnerait × 1,04.

- Quand ce monstre est le **défenseur**, `defenseOpposee` rend `haussePct` et
  `reglageContreLeDefenseur` l'écrit dans `enemyDmgRecuEnPlusPct`. Que ces
  dégâts en plus soient comptés, et qu'ils s'ajoutent dans la somme, sont
  deux règles données par l'utilisateur le 2026-12-27
  ([Dans l'équation](#dans-léquation)).
- Ce n'est pas un effet bénéfique : un **sort qui ignore** les effets de
  réduction la subit toujours.
- C'est un passif du défenseur : ses **passifs verrouillés** (Oubli)
  l'éteignent.

## Le sort qui ignore les effets de réduction

`coupIgnoreLesReductions` dit si le sort « ignore tous les effets bénéfiques
qui réduisent les dégâts reçus » : le sort choisi le dit (effet `Ignore Damage
Reduction` de la donnée, compétences auxiliaires comprises), ou un passif du
monstre le dit de toutes ses attaques (Lava Armor d'Iron, Sharp Intuition
d'Übel, Giant Killer d'Irren). La donnée ne porte pas l'effet pour Surprise
Visit de Julien et de Guillaume, dont le texte le dit : ils sont ajoutés par
identifiant.

Ce qu'un tel sort ignore est une règle donnée par l'utilisateur le
2026-12-27, sans relevé en jeu : les **boucliers**, l'**Invincibilité** (hors
de ce calcul), le **buff de DEF** du défenseur et son **buff Renvoi de
dégâts**. Les passifs de réduction, les lignes d'artéfact et la Ténacité
comptent toujours. `calculerAffrontement` l'applique : le sort passe les
boucliers, lit la DEF du défenseur sans son buff, et `defenseOpposee` lui rend
un facteur de Renvoi de dégâts de 1. Sous ce buff, un tel sort porte donc
1 / 0,7 fois plus qu'un sort ordinaire.

Le buff de DEF ignoré **reste posé** sur le défenseur : il ne hausse plus sa
DEF, mais un passif qui compte les effets bénéfiques de son porteur le compte
toujours (`reglageSansLeBuffDeDef`). Crane au second éveil garde donc les
25 % de DEF que Strange Reversible Reaction tire de ce buff. ⚠️ Choix par
défaut accepté par l'utilisateur le 2026-12-27, sans relevé en jeu : l'autre
lecture lui retire ces 25 % avec le buff.

## Le coup qui ignore les effets de survie

Le texte de certaines compétences dit que leur attaque « ignore tous les
effets qui résistent à la mort ». La donnée ne porte aucun effet pour cela :
`PASSE_LA_SURVIE_PAR_ID_CONNUS` les relève **dans le texte, par identifiant**,
sur tout le corpus, compétences auxiliaires comprises.

| Portée | Ce que la compétence fait passer | Compétences |
| --- | --- | --- |
| `sonCoup` | le coup qu'elle porte | Decimate (Grogen), Grim Scythe (Prom), Soul Crusher (Raki), Summary Conviction (Surtr), Piercing Dagger (Karl), Continuous Shot (les anges jumeaux en archer), Thunderclap and Flash Godlike Speed (Zenitsu Agatsuma), Divine Slash Ultimate (Qilin Slasher), Cosmic Breath (Luminaris), des sorts de boss ; le passif Final Strike (Benedict), pour **son attaque supplémentaire seule**, pas pour le sort qui la déclenche |
| `tousLesCoups` | toutes les attaques de son porteur à son tour | les passifs Soul Strike (Yuji Itadori Eau) et Soul Attack (Rick Eau) |

`coupsQuiPassentLaSurvie` rend, pour la fiche de l'attaquant, le test à poser
sur chaque coup : la compétence qui le porte (`CoupPorte.skillCom2usId`) dit
si lui passe. Un sort à plusieurs compétences se juge donc coup par coup :
sous Weakness Shot de Benedict, les quatre coups du sort peuvent être annulés,
celui de Final Strike non.

⚠️ **Choix par défaut accepté par l'utilisateur le 2026-12-27, sans relevé en
jeu** : ce qu'un tel coup ignore, dans ce calcul, est le coup mortel annulé de
Garo (`encaisser`). Les autres survies à un coup mortel restent hors du
calcul ; l'écran cesse seulement d'en avertir quand le coup qui tue les
ignore (`survieAuCoupMortel`).

La table se garde par un balayage : toute compétence dont le texte parle de
« resist death » ou de « death resistance » doit y être, sinon la
vérification échoue (`testReductionsSurvieIgnoree`).

## L'attaque qui n'active pas les passifs des ennemis

Le texte de quelques compétences dit que leur attaque « n'active pas les
passifs des ennemis ». `VERROUILLE_LES_PASSIFS_PAR_ID_CONNUS` les relève dans
le texte, par identifiant, sur tout le corpus, et `coupVerrouilleLesPassifs`
dit si le sort choisi en est :

| Portée | Compétences |
| --- | --- |
| `tousSesSorts` | le passif Fiery Path (Jaara, et le Phoenix Ténèbres non éveillé) : « When you attack on your turn, your attack does not activate the passive effects of all enemies » |
| `sonSort` | Final Touch (Hanwul), Air Assassination (Ezio Lumière), The Piercer (Ian), les explosions du Twisted Wraithlord (boss) : « passive skills of all enemies are not activated » |

Sous une telle attaque, `calculDeLEtat` verrouille les passifs sans que
l'interrupteur de l'écran y soit pour rien (`verrouDesPassifs: 'sort'`) : ni
les réductions du défenseur, ni ses protections, ni le passif qui augmente les
dégâts qu'il reçoit, ni ses stats acquises en combat, ni le passif de l'allié
choisi ne comptent. Les lignes d'artéfact, la Ténacité, les boucliers et le
buff Renvoi de dégâts ne sont pas des passifs : ils comptent toujours.

Ce que cela repose sur :

- **Règle donnée par l'utilisateur le 2026-12-27, sans relevé en jeu** :
  l'attaque de Jaara coupe aussi un passif permanent, comme la réduction de
  Xing Zhe.
- ⚠️ **Hypothèse** : les autres compétences de la table, que la règle ne
  nomme pas, font de même, parce que leur texte dit la même chose. Si leur
  attaque n'empêchait que les passifs qui se déclenchent, une réduction
  permanente compterait encore contre elles (35 % pour Xing Zhe).
- ⚠️ **Hypothèse**, lue dans le texte (« of all enemies ») : tous les passifs
  du défenseur sont concernés, et celui d'un allié du défenseur ne s'active
  pas non plus. L'autre lecture laisserait compter les 30 % de Darion.

L'effet Oubli que pose un sort ou un passif (Tesarion, Isis, Herne) n'est pas
dans cette table : c'est un effet posé sur la cible, que l'écran règle par
son interrupteur (`verrouDesPassifs: 'ecran'`), et qui ne touche pas l'allié.
Sous l'un ou l'autre verrou, une survie à un coup mortel ne joue plus :
l'écran n'en avertit pas.

## Ce qui reste hors du calcul

Une réduction que porte la fiche et que le calcul ne lit pas n'est jamais
ignorée en silence : `reductionsDuMonstre` la rend avec sa raison
(`RaisonHorsCalcul`), pour que l'écran le dise.

| Raison | Ce qu'elle recouvre | Exemples |
| --- | --- | --- |
| `allies` | elle protège les alliés du porteur, pas le porteur | Darion (éveil et second éveil), Kiel, Himmel, Priz ; la part « autres alliés » de Dias ; Nigong, Ludo, Euldong, Gideon |
| `etat` | elle dépend d'un état du combat que les deux fiches ne disent pas | Elise, Dr. Albert, Jessica, Amber ; l'attaquant provoqué d'Allen (second éveil) |
| `courbe` | sa valeur suit une échelle que le jeu n'écrit pas | Trevor, Stark, Robust, Fermion, Crawler, Geralt, Lars |
| `coupMortel` | le porteur survit à un coup qui devait le tuer : c'est le verdict qui n'en tient pas compte | Theomars, Gamir, les Beast Riders, Fern ; Miho au second éveil (« You won't get defeated with Critical Hit attacks »), Ongyouki, Julianne |
| `invincible` | le porteur devient invincible quand ses PV passent sous un seuil : le verdict d'un sort à plusieurs coups n'en tient pas compte | Halphas (sous 50 % de PV) |
| `bouclier` | son passif peut poser un bouclier sur lui : sa valeur se saisit dans « Autre bouclier » | Rina, Lushen, Varus au second éveil |
| `stat` | il hausse sa DEF ou ses PV max, et le modèle partagé ne lit pas cette hausse | Varus et Crane à l'éveil simple, Iron, Leona, Skogul, Kaki |
| `autre` | elle n'est pas un pourcentage des dégâts | Figaro, Frieren, Talc, Ryu, Satoru Gojo |
| `nonClasse` | une compétence que la donnée marque « Decrease Damage » et que personne n'a lue | aucune : le test le refuse |

- **La part marquée par la donnée est complète** : le test balaie tout le
  corpus et refuse une compétence « Decrease Damage » absente des tables
  (passifs lus, protections, hors calcul), qui ne se recouvrent pas.
- **La part que seul le texte signale se garde par un second balayage**
  (`testReductionsCorpusDuTexte`). La donnée ne marque ni Helena, ni Sonora, ni
  Kinki, ni Ciri, ni Miho : une expression régulière désigne donc chaque passif
  d'un monstre obtenable dont la description parle de dégâts reçus, de survie,
  de bouclier, d'invincibilité, de coup critique reçu ou d'une stat défensive.
  Le test refuse celui qui n'est ni dans une table de ce fichier, ni lu par
  `STATS_COMBAT_PAR_ID_CONNUS` de `damage.ts`, ni **lu et écarté** à la main
  dans le test, avec sa raison :

  | Écarté parce que | Ce qu'il fait |
  | --- | --- |
  | `offensif` | il parle des dégâts que son porteur inflige |
  | `riposte` | ce qu'il fait quand il est attaqué ne change pas les dégâts reçus : contre-attaque, dégâts renvoyés, effet posé sur l'attaquant |
  | `resurrection` | il revient après sa mort : le verdict « tue » reste vrai |
  | `chance` | il change la chance d'un coup critique ou d'un coup faible : l'écran montre le coup normal et le coup critique, pas leurs chances |
  | `allies` | il ne protège que ses alliés (bouclier, invincibilité, mort évitée), jamais lui |
  | `buff` | il pose ou amplifie un buff que l'écran sait régler |
  | `autre` | des dégâts hors d'un coup (dégâts continus) |

  ⚠️ Ce filet désigne ce qu'il faut **lire**, jamais comment le classer : un
  passif défensif que l'expression ne désigne pas reste invisible, comme celui
  d'un monstre non obtenable.
- **L'invincibilité de Halphas n'est pas modélisée** : l'écran en avertit sous
  le verdict quand un sort à plusieurs coups peut le tuer, parce qu'un coup
  suivant trouverait le défenseur invincible. Il n'avertit pas sous un sort
  qui ignore les effets de réduction (il passe l'invincibilité, règle donnée
  par l'utilisateur), ni sous un sort d'un seul coup.
- **Les passifs de stat non lus** (`stat`) pourraient l'être par
  `STATS_COMBAT_PAR_ID_CONNUS`, que l'Optimizer partage : ils sont laissés hors
  du calcul pour ne pas changer ses résultats dans ce chantier
  ([piste](../../05-feuille-de-route/pistes-degats-reels-stats.md#passifs-de-def-et-de-pv-max-non-lus)).
- Un passif peut être lu **et** garder une clause hors du calcul
  (`resteHorsCalcul`) : Dias (sa part pour les alliés), Allen au second éveil
  (l'attaquant provoqué).
- **Les passifs à échelle non écrite** (`courbe`) et **le bonus de dégâts que
  Byungchul tire de ses PV perdus** ne sont pas comptés, faute d'échelle :
  l'écran le dit, sur la fiche du défenseur pour les premiers, par l'étiquette
  « Calcul partiel » de ses deux sorts pour le second (à dire ainsi : décision
  de l'utilisateur du 2026-12-27,
  [../degats-reels/feat-formules-et-combat.md](../degats-reels/feat-formules-et-combat.md#calcul-partiel--létiquette-par-identifiant)).
