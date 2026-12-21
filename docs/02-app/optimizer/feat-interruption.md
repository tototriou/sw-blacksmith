# Interruption — filet de temps, pré-filtrage et arrêt manuel

Trois façons dont une recherche s'arrête **avant** d'avoir tout exploré.
Le plafond de builds n'en est plus une : atteint, la recherche continue et
ne garde que les meilleurs selon l'objectif lancé (§ Plafond dépassé).

- **Filet de temps** — 10 minutes par défaut, pas un réglage direct : une
  garde-fou en cas de recherche anormalement longue. Le vrai moyen de
  reprendre la main **avant** reste le bouton « Arrêter ». Il ne se retire
  plus : l'ancien « Rechercher jusqu'à épuisement complet » est supprimé, les
  recherches les plus lourdes mesurées s'achevant en moins d'une minute
  (ecran/conditions-et-reglages.md § Réglages avancés).
- **« Profondeur de recherche »** (le pré-filtrage par emplacement) — les presets « Réglages avancés »
  (voir ecran/conditions-et-reglages.md § Réglages avancés) : plus le preset est
  large, plus le pool considéré par emplacement grandit, et plus la
  recherche peut prendre de temps. Valeurs
  (`SLOT_FILTER_PRESETS`, `runeBuildOptim.ts` — runes gardées par
  emplacement) : **Bas 40 · Moyen 80 (défaut) · Haut 150 · Extrême 300**,
  et, dans l'application de bureau, **« Exhaustif »**, qui part d'Extrême,
  dont les résultats restent affichés, puis passe directement au palier le
  plus large, qui vise une recherche sans élimination heuristique, en gardant
  Extrême s'il est coupé
  ([feat-profondeur-exhaustive.md](feat-profondeur-exhaustive.md)) : le filet
  de temps vaut alors pour l'ensemble des paliers.
- **Bouton « Arrêter »** — l'utilisateur reprend la main quand il l'estime
  suffisant. Pendant l'appariement, l'arrêt est **coopératif** : le
  moteur rend la main régulièrement et renvoie le **meilleur trouvé
  jusque-là** plutôt que de tout jeter. Pendant la construction des
  moitiés, avant qu'aucune paire n'ait été évaluée, il n'y a rien à
  rendre : les Workers enfants sont terminés et le résultat est vide,
  tronqué (voir ../../03-developpeur/optimizer/moteur/pipeline.md § Interruption).

Les cas de troncature se distinguent dans le message affiché : un arrêt
manuel dit « voici le meilleur trouvé jusque-là » (un choix assumé), le
filet de temps dit « resserre tes critères » (une limite subie).

## Plafond dépassé

Le plafond de builds est d'un million, et plus dans l'application de
bureau, selon la mémoire de la machine
([bureau/](../bureau/README.md#la-mémoire-de-la-machine)). Sous lui, tous
les builds trouvés sont gardés. Au-delà, la recherche continue jusqu'à
l'épuisement, le filet de temps ou « Arrêter », et le classement ne garde
que les meilleurs selon l'objectif lancé, autant que le plafond, notés comme
l'ordre de base (paire d'artéfacts représentative, avant vérification). Dès
que la recherche a trouvé plus que le plafond, et après elle, l'écran dit
« Plafond dépassé : seuls les N meilleurs builds selon l'objectif sont
gardés. Un autre tri ou une borne ne voit que ceux-là. »
(`AvisRechercheTronquee`, `data-plafond-depasse`), au-dessus de l'avis
d'arrêt quand la recherche a aussi été arrêtée ou coupée par le temps.
Après un arrêt sur la mémoire, seul l'avis de la mémoire s'affiche
([ADR](../../04-decisions/adr/plafond-de-builds.md),
../../03-developpeur/optimizer/moteur/pipeline.md § Au-delà du plafond, les meilleurs selon l'objectif).

La recherche atteint son terme sans construire tous les builds, quel que
soit l'objectif : dès que le classement tient ses N meilleurs,
elle saute ceux qui ne pourraient pas y entrer. Les builds gardés sont
exactement ceux d'une recherche qui les construirait tous. En Dégâts réels,
un sort dont les dégâts peuvent baisser quand une stat monte (Ceres, Last
Shot) fait exception : sa recherche construit tous les builds. L'avis ne dit
pas combien de builds valides existent : la recherche ne les compte pas
(../../03-developpeur/optimizer/moteur/pipeline.md § Le seuil de la sélection, renvoyé à l'appariement).

En PV effectifs et en Dégâts réels, une grande recherche examine d'abord les
combinaisons qui peuvent être les mieux notées : ses N meilleurs se
remplissent tôt, et elle saute d'autant plus. Arrêtée en route, elle a déjà
examiné la part la plus prometteuse. Quand plusieurs builds ont la note du
dernier gardé, ceux qui restent dépendent de l'ordre d'examen
(../../03-developpeur/optimizer/moteur/pipeline.md § Au-delà du plafond, les paires les mieux notées d'abord).

À la fin d'une recherche qui garde au moins 500 000 builds, la page montre
ses meilleurs builds vérifiés avant que le classement de tous les builds
soit fini : la recherche ne passe à « terminée » qu'avec lui, une seconde
plus tard pour un million de builds, une dizaine pour le plafond d'une
machine de bureau. Jusque-là, une page lointaine, un autre tri ou une borne
ne voient que les 3 000 meilleurs
(../../03-developpeur/optimizer/moteur/pipeline.md § Au scellé d'une grande sélection, ses meilleures lignes d'abord).

Un quatrième arrêt est subi : la **mémoire**. Si l'appareil refuse une
allocation pendant le classement des résultats, la recherche s'arrête si
elle collecte encore, le classement garde ce qu'il avait déjà classé, et le
message devient « Arrêt : mémoire — N builds gardés sur M trouvés. Resserre
tes critères pour un résultat complet. », à la place des deux autres. Rien
n'est retenté ; une nouvelle recherche repart entière (voir
limites-connues.md et
../../03-developpeur/optimizer/moteur/pipeline.md § Arrêt sur la mémoire du classeur).

Sur une grosse recherche (appariement parallèle, au-delà de 100 M de
combinaisons), les combinaisons arrivent au classement dans l'ordre où une
recherche sur un seul fil les aurait trouvées, et le message « Recherche
interrompue après examen de N combinaisons — resserre tes critères pour un
résultat exhaustif. »
(`src/components/outils/optimizer/AvisRechercheTronquee.tsx`) ne s'affiche
que si le filet de temps est écoulé. L'écran n'en lit
que le booléen `truncated`. Le
nombre de Workers suit la machine (la moitié de ses fils logiques, au plus
8) ; « Arrêter » cesse de leur confier du travail, interrompt celui en
cours (chaque Worker le lit entre deux tranches de 100 ms) et rend tout ce
qu'ils ont trouvé.

Une erreur de réception des candidats ou de validation de leur nombre final
termine la recherche et ses Workers, avec un état d'erreur visible. Une
nouvelle recherche peut être lancée et arrêtée normalement.

## Bouton « Arrêter » pendant le classement

La recherche finie (exploration épuisée, temps écoulé ou arrêt), ses
builds trouvés ne sont lisibles qu'une fois classés : le classeur scelle le
flux, puis range tous les builds (index des clés, notes, arbre du
classement) avant de publier le bilan
([moteur/pipeline.md](../../03-developpeur/optimizer/moteur/pipeline.md)).
Cette étape dure quelques secondes au-delà du million de builds. L'écran la
montre (phase `classement` : « Recherche terminée : N builds trouvés.
Classement en cours… ») dès que le Worker de recherche a rendu son résultat,
et « Arrêter » y est **grisé** : il n'y a plus de recherche à arrêter, et
interrompre le classement ne rendrait que moins de builds. Avant, l'écran
restait sur la dernière ligne de l'appariement et « Arrêter » paraissait ne
rien faire.

## Barre de progression

Poste des messages de progression **entre** les points de passage internes,
avec le nombre de combinaisons déjà examinées et déjà trouvées. ⚠️
**Approximatif par construction** : le moteur ne consomme pas ses budgets
internes à un rythme constant d'une recherche à l'autre, donc la barre peut
accélérer ou ralentir en cours de route plutôt que progresser régulièrement.

⚠️ Les messages du Worker sont **throttlés au temps écoulé** (au plus un
tous les 150 ms, `PROGRESS_THROTTLE_MS`), pour ne jamais inonder le fil
principal quand l'élagage va vite. Ne pas allonger ce délai pour accélérer
une grosse recherche : il ne ralentit rien, il borne le nombre de
`postMessage`, dont chacun clone les nouveaux candidats ; plus long, il
n'en économiserait que quelques-uns par seconde, pour une barre moins
vivante. Chaque message porte `explored`, `found`
et un `pct` approximatif. En appariement parallèle, `explored` est
l'avancement : les paires déjà parcourues par tous les Workers, y compris
les morceaux finis que la fusion, faite dans l'ordre, n'a pas encore
rejoints et ceux en cours ; sans lui, le compteur restait figé derrière un
morceau lent puis sautait d'un coup
([moteur/parallelisation.md § Orchestration et progression](../../03-developpeur/optimizer/moteur/parallelisation.md#orchestration-et-progression)).
Le résultat, lui, compte les paires traitées. `pct` est le plus avancé des trois budgets qui peuvent
chacun terminer la recherche — et les seuls qui existent (pas de plafond
de nœuds : une borne qui grandit en cours de route ferait RECULER la
barre) :

```
pct = max(explored / totalPairs, found / maxCollected, tempsÉcoulé / maxMs)
```

Le troisième terme vaut 0 quand `maxMs` n'est pas fini (un script de
diagnostic ; l'écran passe toujours ses 10 minutes), le deuxième quand le
plafond ne s'applique pas (l'écran, qui garde les meilleurs au-delà). Sous la barre : le compteur
`explored`/`totalPairs`/`found`, puis le message doré (point 12 de
ecran/lancer-la-recherche.md § Lancer la recherche) — et rien d'autre : un second chiffre
« espace de recherche à épuiser (au pire) » doublerait le dénominateur de
la ligne du dessus.

