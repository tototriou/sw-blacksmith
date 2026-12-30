# Calculateur de dégâts — les fiches et l'état de l'écran

Voir aussi : [README.md](README.md) (le calcul),
[feat-reductions-subies.md](feat-reductions-subies.md),
[feat-ecran.md](feat-ecran.md) (ce que l'écran en montre).

L'écran porte deux fiches, celle de l'attaquant et celle du défenseur, le
réglage de chacun et l'état du défenseur. Cet état, sa relecture depuis le
stockage et son passage au calcul vivent dans
[calculateurFiche.ts](../../../src/lib/calculateurFiche.ts), sans React,
vérifié par [tests/calculateur-fiche.test.ts](../../../tests/calculateur-fiche.test.ts).

## Une fiche, deux façons de la remplir

`FicheCalculateur` est la fiche d'un monstre : son espèce, ses stats de base,
sa saisie (`SaisieCombattant`, [README.md](README.md#un-combattant-dun-build-ou-dune-saisie))
et la source qui l'a remplie.

- **À la main** : `ficheDeLEspece` pose une fiche sans équipement, puis
  `avecStat`, `avecSets` et `avecSaisie` écrivent chaque valeur.
- **Par un build** : `ficheDuBuild` remplit la même fiche depuis un équipement
  (`GearSet`). La fiche calcule comme le build, et chaque valeur reste
  modifiable ensuite.

Le calcul ne lit que la fiche : il ne sait pas d'où elle vient. Une valeur
changée à la main détache la fiche de sa source (`source: null`).

**Stats de base.** Un build importé garde celles de son exemplaire
(`GearSet.base`), qui diffèrent de celles du bestiaire tant que le monstre
n'est pas au niveau maximum. Une fiche saisie prend celles du bestiaire
(`monsterBaseStats`). `baseDeLaFiche` rend celles que le calcul emploie.

## Ce que la fiche saisit

| Partie | Règle |
| --- | --- |
| Stats (`STATS_DE_LA_FICHE`) | attaquant : PV, ATQ, DEF, VIT, Tx crit, Dgts crit ; défenseur : PV, ATQ, DEF, VIT. PV, ATQ, DEF et VIT se saisissent en « + » des runes, les autres en total (`STATS_AVEC_BASE`, comme partout dans l'app). La base se lit, elle ne se saisit pas |
| Lead (`leadsProposes`) | celui des stats que la fiche saisit, donc que le calcul lit : six pour l'attaquant, quatre pour le défenseur. Il est gardé dans le réglage du monstre (`DamageSetup.leaderSkill`), comme dans l'Optimizer |
| Sets des runes (`setsDeLaFiche`) | Fight, Determination, Enhance (`SETS_AURA_DE_LA_FICHE`), et Shield pour le défenseur seul : trois sets au plus par monstre (`SETS_MAX_PAR_MONSTRE`), `setsMaxPour` borne chacun par les emplacements restants |
| Lignes d'artéfact | cumulées par code sur les deux pièces ; seules celles que le calcul lit pour ce rôle (`ligneLueParLeCalcul`) |
| Propriété unique de la relique | celles que le calcul lit pour ce rôle (`typesDeReliqueProposes`), et le niveau de la relique. Ni le pourcentage ni la tranche ne se saisissent |

**Les stats se lisent en parties.** Demande de l'utilisateur : les stats se
saisissent comme l'adversaire de la fenêtre « Dégâts réels » de l'Optimizer,
en colonnes Base, Runes, Lead, Invoc. et Total, et le lead se choisit au-dessus
d'elles. `detailDesStats` rend ces colonnes pour chaque stat de la fiche :

- **Base** : `baseDeLaFiche`. **Runes** : le « + » saisi, c'est-à-dire ce que
  les runes, la stat principale des artéfacts et celle de la relique ajoutent
  à la base.
- **Lead** et **Invoc.** : la part du lead du réglage et celle des compétences
  d'invocateur (`summonerSkillBonus`, élément compris), en pourcentage de la
  base.
- **Total** : la stat au début du combat **telle que le calcul la lit**
  (`statsDebutCombat`), et non une somme refaite pour l'écran. Le lead, les
  compétences d'invocateur et les sets d'aura (ceux de la fiche comme ceux des
  alliés) y entrent dans un seul arrondi au supérieur : la somme des quatre
  colonnes s'en écarte de moins d'un point tant qu'aucun set d'aura ne compte.
  Les buffs, les passifs et la propriété de la relique s'ajoutent ensuite, au
  calcul du coup.
- **Tx crit et Dgts crit** se lisent en points : le lead et les 25 points des
  compétences d'invocateur (50 en contenu de guilde) s'ajoutent au total saisi,
  comme le fait le calcul du coup.

Un lead que la fiche ne propose pas (Résistance, Précision, ou un lead de
critique sur un défenseur) n'a aucune ligne où compter : `detailDesStats` ne le
lit pas, et le calcul des dégâts non plus.

`ligneLueParLeCalcul` ne tient aucune table : elle demande au calcul. En
attaque, une ligne est lue si elle change le profil de dégâts des artéfacts
(`artifactDamageProfile`) ; en défense, si elle est une ligne de dégâts reçus
(`CODES_LIGNES_DEFENSIVES`) ou si elle amplifie un buff de stat. La Conquête
ne sert qu'à qui frappe, la Ténacité qu'à qui reçoit, la Régénération à aucun
des deux.

**La relique se décrit par sa propriété et son niveau.** Règle donnée par
l'utilisateur : la propriété fixe le pourcentage par tranche (1 % pour les
dégâts infligés et reçus, 2 % pour l'ATQ, la DEF et les PV), le niveau fixe la
tranche, qui change à +3, +6, +9, +12 et +15. `reliqueChoisie` pose donc la
propriété du jeu pour ce type (`relicUniqueAuNiveau`), au niveau +0 d'abord ;
changer de type garde le niveau. Les valeurs de l'échelle, celles qui sont
lues et les trois qui sont supposées :
[feat-calcul-runes.md](../compte/feat-calcul-runes.md#le-niveau-fixe-la-tranche-la-propriété-fixe-le-pourcentage).
Un build importé garde ce que sa pièce porte : la fiche retrouve son niveau
(`palierDeLaPropriete`), et n'en montre aucun si la pièce sort de l'échelle
connue.

Un build importé suit la même règle : `ficheDuBuild` ne garde que les lignes,
la propriété de relique et les sets que la fiche montre pour le rôle où il est
posé. Un set Accuracy ou Tolerance, ou le set Shield d'un attaquant, n'entre
pas dans la fiche : son compteur de sets dit ce qu'elle montre, et laisse les
emplacements restants à la saisie. La relecture du stockage fait de même. Une
ligne d'artéfact importée porte la valeur que le jeu affiche
(`valeurArtefactPropre`) : le cumul de deux pièces à 0,3 et 0,6 se lit 0,9, et
non 0,8999999999999999.

## L'état de l'écran

`EtatCalculateur` rassemble :

- les deux fiches ;
- `reglageAttaquant` : le réglage « Dégâts réels » de l'attaquant (son sort,
  les effets du combat, ce que son équipe lui apporte) ;
- `reglageDefenseur` : ce que l'équipe du défenseur lui apporte (lead, buffs,
  sets d'aura de ses alliés) et l'état de ses propres passifs ;
- l'état du défenseur : PV restants, alliés porteurs de sets Shield
  (`ALLIES_SHIELD_MAX`), bouclier en points, allié qui réduit les dégâts
  (`allieReducteur`), buff Renvoi de dégâts (`renvoiDeDegats`), passifs
  verrouillés (`passifDesactive`).

Les passifs verrouillés sont ceux de l'effet Oubli, dont le texte du jeu dit
« Passive skills will be locked » : ni les passifs de réduction et de
protection du défenseur, ni celui qui augmente les dégâts qu'il reçoit, ni ses
stats acquises en combat ne comptent. Le passif de l'allié compte toujours.
Une attaque dont le texte dit qu'elle n'active pas les passifs des ennemis
(Jaara) les verrouille d'elle-même, sans toucher à cet interrupteur, et
éteint aussi celui de l'allié :
[feat-reductions-subies.md](feat-reductions-subies.md#lattaque-qui-nactive-pas-les-passifs-des-ennemis).

L'allié qui réduit les dégâts est un monstre du bestiaire, gardé par son
`Monster.id`. `alliesReducteurs` rend ceux que l'écran propose : parmi les
formes jouables (`formesJouables`, celles de toute recherche de monstre), les
monstres dont le passif protège leurs alliés (`reductionPourSesAllies`). Un
monstre au second éveil y remplace sa forme éveillée, comme partout dans
l'app. `avecAllieReducteur` pose ou retire l'allié.

`avecAllieShield`, `sansAllieShield` et `avecSetsDeLAllie` tiennent la liste des
alliés porteurs de sets Shield : un allié entre avec un set, en garde de 1 à 3,
et la liste s'arrête à `ALLIES_SHIELD_MAX`.

`avecFiche` change une fiche. Quand l'espèce change, le réglage de ce monstre
perd ce qui désignait l'ancien (son sort, ses passifs, ses cumuls) et garde le
contexte du combat, comme dans l'Optimizer (`damageSetupApresChangementMonstre`).
`avecContenu` écrit le contenu du combat (compétences d'invocateur) dans les
deux réglages : il vaut pour les deux monstres.

## Relecture

`lireEtatCalculateur` relit l'état conservé avec méfiance : chaque partie
illisible repart de son défaut sans emporter les autres. Les deux réglages
passent par la validation d'une recette de l'Optimizer (`damageSetupLu`,
[optimizerRecipe.ts](../../../src/lib/optimizerRecipe.ts)) ; une ligne
d'artéfact sans plafond connu, une relique sans tranche et un allié sans
espèce sont écartés.

L'état est gardé sous la clé `swblacksmith-calculateur-degats-v1`
([useCalculateurDegats.ts](../../../src/hooks/useCalculateurDegats.ts)), par
`saveLocal` : il n'est conservé que si l'utilisateur a accepté la
conservation ([persistance.md](../transverse/feat-import-compte/persistance.md)).
Cette clé est de celles qu'emporte une sauvegarde de session (`CLES_SESSION`,
[feat-sauvegarde-session.md](../transverse/feat-sauvegarde-session.md)) : les
deux fiches et l'état du défenseur reviennent avec la session rechargée.
Le même fichier porte `useDetailMonstre`, qui charge la fiche de compétences
d'un monstre et dit si elle est encore en route (`chargement`).

## De l'état au calcul

`calculDeLEtat` reçoit l'état, les deux monstres avec leur fiche de
compétences, et une fonction qui rend un monstre du bestiaire par son
`Monster.id` : un allié porteur de sets Shield y prend ses PV de base, l'allié
qui réduit les dégâts son passif ; un allié inconnu ne compte pas. Il rend ce
qui manque (un monstre, un sort que le calcul sait lire, ou une fiche de
compétences encore en route), ou :

- `ficheDefenseurAbsente` : le défenseur n'a pas de fiche de compétences,
  aucun de ses passifs n'est lu, et l'écran le dit ;
- l'affrontement (`calculerAffrontement`) en coup normal et en coup critique ;
- le sort retenu (`resolveDamageSkill`) ;
- `critPossible` : le sort peut-il être critique sur ce défenseur ;
- `critiqueInterdit` : le passif du défenseur qui retire au sort son coup
  critique (Kinki, Ciri, Rigna), `null` quand le sort n'en avait pas ou que
  rien ne l'interdit ;
- `ignoreLesReductions` : le sort ignore-t-il les effets bénéfiques qui
  réduisent les dégâts (les boucliers, le buff de DEF et le buff Renvoi de
  dégâts) ;
- les réductions que porte la fiche du défenseur : passifs lus, protections,
  passifs qui augmentent les dégâts reçus, réductions hors calcul ;
- `reductionDeLAllie` : la réduction que l'allié choisi pose sur le défenseur.

Tout ce que le coup lit vient des producteurs de l'Optimizer : passifs de
l'attaquant (`modificateursDuMonstre`), contexte de dégâts
(`contexteDegatsSansArtefacts`). Les hausses de stats des passifs du défenseur
(`combatStats`) viennent de la même fonction, appelée sur sa fiche.

⚠️ **Les deux fiches de compétences comptent, et le calcul les attend.** Celle
du défenseur porte ses passifs de réduction : tant que l'une des deux se
charge (`MonstreDuCalcul.chargement`), `calculDeLEtat` rend
`manque: 'chargement'` au lieu d'un résultat sans ces passifs.
