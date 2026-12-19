# Vérification — Reliques et artéfacts

Voir aussi : [index](README.md).

## Les contrôles, par nom de registre

| Nom dans `tests/index.ts` | Fichier | Ce qu'il contrôle |
| --- | --- | --- |
| `testDominanceReliqueCasMinimal`, `testDominanceReliqueCouverture`, `testDominanceReliqueRecherche`, `testDominanceReliqueTemoins`, `testDominanceReliqueWorkers`, `testDominanceReliqueDifferentiel`, `testDominanceReliqueDifferentielCible` | `tests/rune-optim-dominance-relique.test.ts` | un oracle noté : l'optimum de la dominance face à l'effet unique de la relique et aux lignes d'artéfact 218–221, paire tirée, différentiel ciblé |
| `testDominanceLignesQuatrePorteurs`, `testDominanceLignesJoker`, `testDominanceLignesLibre` | `tests/rune-optim-dominance-lignes.test.ts` | les cas fixes des lignes 218–221 : porteurs, joker, « Libre » |
| `testResolutionRapide`, `testResolutionRapideNaN` | `tests/resolution-rapide.test.ts` | la résolution rapide de l'équipement (`src/lib/resolutionRapide.ts`) et le point d'entrée de l'app (`resoudreEquipementDuBuild`, avec les formes de la file) contre le calcul exhaustif (`resoudreEquipementDuBuildExhaustif`), build par build, sans et avec diagnostic ; les notes NaN et leur repli |
| `testResolutionConfirmation` | `tests/resolution-rapide.test.ts` | la confirmation sans note (`confirmerEquipementDuBuild`) contre la résolution complète : même verdict, même résultat d'un build rejeté, mêmes erreurs, aucun appel à `evaluer` |
| `testResolutionDominanceReliques` | `tests/resolution-dominance-reliques.test.ts` | la dominance des reliques de la résolution rapide, au niveau build et par classe de paires (règle R et table des lecteurs, règles de jeu confirmées par l'utilisateur) : même résultat que sans dominance et qu'au niveau build seul, oracle paire par paire, départage, repli sur une dominante sans couple ; l'exception à la règle R sur le vrai profil de Ceres (Last Shot) : ni dominance des reliques ni dominance du préfiltre des artéfacts, résolution égale à la force brute (chaque relique × chaque paire), témoin à dominance du préfiltre forcée qui perd la meilleure note |
| `testDominanceLecteursCorpus` | `tests/dominance-lecteurs-corpus.test.ts` | la table des lecteurs de la note de « Dégâts réels » (`statsDuLanceurLuesParLaNote`, `src/lib/damage.ts`) sur chaque sort calculable du corpus, sous les deux réglages de `testMemoCombat` et chaque classe de paires (lignes 218-220, avec ou sans les autres lignes) : une stat déclarée inerte, augmentée seule, ne change pas la note au bit près ; témoin : la table vidée se fait prendre |
| `testMonotonieDegatsCorpus` | `tests/monotonie-degats-corpus.test.ts` | la règle R (confirmée par l'utilisateur, non relevée en jeu) sur chaque sort calculable des monstres de l'Optimizer (`formesJouables`), sous les deux réglages de `testMemoCombat` et trois jeux de stats de base : augmenter seul les PV, l'ATQ, la DEF, les dégâts infligés de relique ou une ligne du profil d'artéfacts ne baisse jamais la note, de quelques valeurs (un échantillon : un sort qui ne baisserait que sous un autre réglage n'est pas vu) ; les sorts qui baissent sont `EXCEPTIONS_REGLE_R` (Ceres, Last Shot), exclus de la dominance ; échoue si un sort hors liste baisse ou si un sort de la liste ne baisse plus ; la règle étendue dont dépend la borne de note de « Dégâts réels » (`ValidationTypee.bornesDeNote`) : chacun des huit totaux de stat et chaque nombre d'auras propres augmenté seul, sur six jeux de stats (les trois bases, nues puis avec ce que des runes ajoutent) et un troisième réglage (coup non critique, adversaire dont la VIT tombe dans la plage des jeux de stats) |
| `testMemoCombat` | `tests/memo-combat.test.ts` | le memo du calcul des dégâts réels d'un build (`MemoCombat`, `src/lib/damage.ts`) : les notes sans memo égales à une empreinte figée de l'ancien calcul, d'avant la préparation du réglage (le calcul sans memo partage le code des termes, il ne suffit pas de comparer à lui) ; `computeTotalDamage` avec et sans lui, au bit près, sur chaque sort calculable du corpus sous deux réglages (dont poses entre les coups, passifs allumés et critique forcé), paires de mêmes stats qui ne diffèrent que par une amplification de buff ; la même chose avec UNE préparation du réglage (`PreparationReglage`) partagée par tous les contextes du corpus, qui relit termes, découpes et sorts préparés, et avec la seule préparation passée sans memo de stats (les notes du classement) ; une recherche de trois builds et deux reliques chacun sur une préparation : au bit près, et plus aucun calcul du réglage après le premier build ; ses bornes ; sa mémoire gardée sous critique forcé avec poses entre les coups et avec un élément `undefined` |
| `testRelicOracle`, `testRelicOracleGroupesEffetUnique`, `testRelicOracleOptimumParScore` | `tests/relic-oracle.test.ts` | l'oracle de la dimension relique (`oracleSearch`, `scripts/lib/relicOracle.ts`) |
| `testReliqueOu` | `tests/relique-ou.test.ts` | la relique en « OU » du test conjoint (mode `recherche`) : les représentatives (`reliquesRepresentatives`) sur des inventaires écrits ; minimum et maximum sur la stat de la relique (une valeur du milieu, conforme pour la résolution) ; le quasi-succès relique par relique, et le faux positif de la borne par stat (fixture B) plus collecté ; le corpus à builds rejetés (`corpusAvecRejetes`) des tests de la résolution |
| `testTestConjointExact` | `tests/test-conjoint-exact.test.ts` | le test conjoint EXACT, maximums de PV/ATQ/DEF compris : le contre-exemple aux valeurs du jeu (un seul artéfact PV sous minimum et maximum de PV ; un maximum seul) en relique `recherche`, forcée, fixe et sans relique ; sur des pools tirés, chaque paire des compartiments collectée si et seulement si l'énumération brute (relique × vraie paire) la déclare conforme, production = référence, quasi-succès compris |
| `testRelicDifferentiel` | `tests/relic-differentiel.test.ts` | le différentiel de fidélité de la dimension relique : comparaison pure, puis orchestrateur contre `oracleSearch` si un export de compte est présent |

## Vérification — oracle noté, paire tirée et différentiel ciblé

Deux effets ne se voient qu'au score : l'effet unique de la relique, et
les lignes d'artéfact 218–221, qui ajoutent en « Dégâts réels » un
pourcentage des PV, de l'ATQ, de la DEF ou de la VIT de combat
(`ajoutArtefactBrut`) que `damageRelevantStats` exclut de l'objectif. Un set
qui les nourrit porte l'optimum sans servir l'objectif ; la dominance le
garde, comme tout set formable. Un oracle qui ne note pas reste d'accord
avec le moteur précisément là où les deux ont tort
(`tests/rune-optim-dominance-relique.test.ts:5-9`).

`testDominanceRelique…` (`tests/rune-optim-dominance-relique.test.ts`) :

- **La note est celle de la production, paire comprise.** L'oracle
  énumère le produit des six emplacements sans appeler `prepareSearch` ni
  aucune coupe, et note par `objectiveScore` avec les auras propres du
  build et l'effet unique de sa relique (`apportExclusive`) (`:5-16`). Un
  cas peut porter une paire fixe (`SearchParams.artifacts`) et un mode
  critique ; `verifier()` confronte, candidat par candidat, la note de
  l'oracle à `scoreDuCandidat` (`optionsDeClassement`) en relique fixe, et
  au score du couple retenu par la vraie résolution (`resoudreCandidat`,
  paire figée par `paireFixe`) en mode `recherche` (`:22-27`, `:286-300`,
  `:323-350`). La dominance a le droit de retirer un build valide, jamais
  l'optimum.
- **Différentiel aléatoire** (`testDominanceReliqueDifferentiel`, graines
  6400 à 6479) : paire (zéro à deux lignes 218–221) et mode critique,
  Critique ou Non critique, tirés après les autres tirages. Un clone par
  emplacement, au set tiré, exerce la dominance entre sets ; le test exige
  qu'au moins un scénario garde une rune que la dominance sans protection
  des sets formables (`apresDominanceSansProtection`, `:364`) retirerait
  (`:689`).
- **Différentiel ciblé** (`testDominanceReliqueDifferentielCible`, graines
  6500 à 6559) : chaque scénario est construit pour qu'un set porteur, que
  seul l'effet unique ou une ligne 218–221 rend utile, porte l'optimum. B* est l'optimum de l'oracle sur un bruit (sets neutres hors
  du combo) ; ses runes de `setPieces(porteur)` emplacements libres sont
  clonées au set porteur, avec un identifiant plus grand ; la tranche de la
  relique tombe entre les deux assiettes, ou la paire porte la ligne de la
  stat du porteur (`:770-790`). Pièges traités : la stat du porteur n'est
  jamais rendue utile par l'autre canal (un scénario « ligne » tourne sans
  relique, ou avec des reliques qui ne la protègent pas ; un scénario
  « effet unique » porte une paire dont aucune ligne ne lit la stat du
  porteur) ; deux graines sur trois tournent sans Intangible — avec elle,
  `setPieces − 1` clones et une Intangible, chaque emplacement libre ayant
  son set neutre propre. Blade fait partie du bruit des emplacements libres
  (`:860`).
  Le test compte, par cible, les scénarios où la protection des sets
  formables garde les clones (ils tombent sans elle,
  `apresDominanceSansProtection`) et où l'optimum les exige — les
  détecteurs — et en exige au moins un par cible (`:952`) : une dominance
  qui remplacerait un set formable par la rune d'un autre set doit faire
  échouer au moins un scénario (`:793`). Un scénario où une autre relique
  éligible rend le porteur inutile ne peut rien détecter : l'optimum n'y
  exige pas ses clones.

`testDominanceLignes…` (`tests/rune-optim-dominance-lignes.test.ts`) porte
les cas fixes des lignes 218–221 : Energy, Guard, Enhance ou Determination
face à un Will aux mêmes stats, qu'une dominance sans protection des sets
formables retirerait, optimum perdu (`:1-8`). Même oracle noté, paire comprise ; en « Libre », l'oracle énumère
lui-même toutes les paires équipables et prend la meilleure note de
l'équipement complet (`:13-21`). Cas : quatre porteurs avec un témoin et
une variante Intangible, un set formable seulement grâce au joker, la ligne
portée par une autre pièce que la représentative en « Libre ».
