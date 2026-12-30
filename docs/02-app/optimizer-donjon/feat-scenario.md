# Optimizer de donjon — scénario, objectifs et verdict

Ce que le joueur attend d'un combat de donjon, et ce que la simulation en
dit : un objectif par vague, jugé sur un combat figé ou sur toutes les issues
que le hasard permet. Code : [scenario.ts](../../../src/lib/donjon/scenario.ts).
Vérifié par [tests/donjon-combat.test.ts](../../../tests/donjon-combat.test.ts)
et [tests/donjon-recherche.test.ts](../../../tests/donjon-recherche.test.ts).

Le combat lui-même : [feat-combat.md](feat-combat.md).

## L'objectif d'une vague

`ObjectifVague` porte deux choses :

- **une échéance**, facultative (`auPlusTard`) : la vague doit être finie au
  plus tard au n-ième tour de tel allié dans la vague. « Julie tue la vague à
  son premier tour » s'écrit ainsi ;
- **les tours d'ennemis tolérés** avant la fin de la vague (`sansTourEnnemi`) :
  aucun (`tous`), tous sauf celui de la cible d'office (`cible`), ou peu
  importe (`libre`).

L'objectif d'office (`objectifParDefaut`) : tout tuer sans qu'un ennemi joue ;
face au boss, le tuer avant qu'il joue.

## Les décisions du joueur

`Scenario.decisions` impose, tour par tour (`cleDuTour` : la vague, l'allié,
son n-ième tour dans la vague), un sort, une cible, ou la pose des effets. Un
sort imposé en recharge à ce tour est ignoré, comme une cible morte. Un champ
absent laisse l'IA décider.

## Deux modes

| | Scénario figé | Aléatoire |
| --- | --- | --- |
| Le sort, sans décision | le plus haut disponible | tiré à parts égales, sauf IA parfaite |
| La cible, sans décision ni cible d'équipe | la première de plus haute priorité | tirée parmi celles de plus haute priorité |
| Un effet nocif | raté, sauf si le joueur le dit posé | passe avec sa chance (taux, résistance, précision) |
| Un coup critique | à 100 % de taux crit au combat seulement | chaque coup, avec le taux crit du build |
| Le jet de dégâts | au plus bas | au plus bas |
| Le résultat | chaque objectif tenu ou manqué | la probabilité de tenir tous les objectifs |

Le scénario figé est volontairement prudent : il ne compte que ce qui est
certain. C'est aussi lui qui sert de repère à la recherche dans les deux modes
(`VerdictScenario.note`), parce que deux équipes s'y comparent sans bruit.

## Le jugement d'une vague

`jugerVague` lit une vague d'un combat face à son objectif :

- `finie` : sa cible d'office est morte, ou tous ses ennemis ;
- `dansLesTemps` : finie, et pas plus tard que l'échéance ;
- `sansTourEnnemi` : aucun tour d'ennemi que l'objectif interdit ;
- `atteint` : les deux à la fois ;
- `marge` : la **marge de kill**, lue au moment qui compte pour l'objectif.

### La marge de kill

Après chaque tour d'allié, la marge de la vague est, pour chaque ennemi à
abattre, la somme des dégâts reçus (non rognés à ses PV) rapportée à ses PV ; on
garde la plus faible. 1 ou plus : tout ce qui devait mourir est mort ; 0,8 : il
manquait un cinquième des PV de l'ennemi le moins entamé.

Elle se lit au tour d'échéance ; sans échéance, juste avant le premier tour
d'ennemi que l'objectif interdit (`rangDeLaMarge`) ; sinon à la fin de la
vague. Lue ainsi, elle monte avec les dégâts tant que l'objectif n'est pas
tenu : c'est ce qui laisse la recherche sentir un progrès avant le kill.

## La probabilité de réussite

En mode aléatoire, `evaluerScenario` calcule la probabilité de tenir tous les
objectifs, vague par vague (`probabilitesEnumerees`) :

1. d'une vague à la suivante il ne passe que les recharges de l'équipe. Pour
   chaque jeu de recharges avec lequel une vague peut commencer, toutes ses
   issues sont déroulées (`enumererIssues`), chacune pesée par sa probabilité ;
2. une issue est abandonnée dès que son objectif est perdu (`objectifPerdu`) :
   la suite ne dirait rien ;
3. les issues qui tiennent l'objectif mènent à la vague suivante, regroupées
   par jeu de recharges ;
4. la probabilité de réussite est la somme de celles qui tiennent la dernière
   vague.

C'est un calcul, pas un tirage : le même combat donne toujours le même nombre,
et il est exact pour le modèle (`VerdictScenario.exact`).

`enumererIssues` rejoue le déroulement autant de fois qu'il a d'issues, le
hasard suivant à chaque fois un chemin qu'il n'a pas encore pris. Avant de
commencer, `issuesEstimees` estime leur nombre sur quelques chemins pris au
hasard (estimateur de Knuth), pour ne pas lancer une énumération qui
n'aboutira pas.

⚠️ **Au-delà de `ISSUES_MAX` issues (6 000), toutes vagues confondues, la
probabilité est estimée** sur `TIRAGES_PAR_DEFAUT` combats tirés (2 000,
graine fixe : le même combat redonne le même nombre). Le verdict n'est alors
plus `exact`, et l'écran le dit (« environ …, estimée sur … combats tirés »).
Une équipe de cinq monstres dont plusieurs tirent leur sort, leur cible et
leurs coups critiques dépasse vite ce plafond : sur l'équipe du compte de test
dans le Géant, le verdict est estimé.

### Les parts par vague

`VerdictVague` porte des probabilités (0 ou 1 en scénario figé). En mode
aléatoire, une vague n'est commencée que si tous les objectifs d'avant sont
tenus : ses parts sont celles de la rotation jusqu'à elle, et `atteint` ne
monte jamais d'une vague à la suivante. L'écran l'écrit « … de tenir les
objectifs jusqu'ici ».

## La note d'un combat

`noteDuCombat` classe deux équipes. Chaque vague commencée compte pour 1 quand
son objectif est atteint avec une marge pleine (`MARGE_PLEINE`, 1,15 : au-delà,
tuer plus large ne vaut plus rien). En deçà elle monte avec la marge ; une
vague finie trop tard est plafonnée sous une vague tenue, et un tour d'ennemi
de trop coûte la moitié de la vague.

La recherche départage deux équipes par `noteDeRecherche`
([recherche.ts](../../../src/lib/donjon/recherche.ts)) : la probabilité de
réussite d'abord, puis cette note, puis les marges au-delà du kill.

## Le déroulé montré

`derouleDuScenario` rend le combat tour par tour : le combat figé, ou, en mode
aléatoire, un combat tiré, que l'écran présente comme un exemple parmi toutes
les issues, pas comme une moyenne.
