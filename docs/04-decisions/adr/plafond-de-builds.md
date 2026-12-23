# Plafond de builds : tous les builds trouvés jusqu'au million, les meilleurs au-delà

## Décision

Une recherche de runes garde **tous les builds valides qu'elle trouve**,
jusqu'à **un million** (`MAX_COLLECTED`) sur le site et le téléphone, et
jusqu'au **plafond de la machine** dans l'application de bureau (§ Au
bureau, selon la mémoire), en colonnes compactes dans le
Worker de classement. Sous ce plafond, aucun build n'est écarté pour la
place : jamais un top K, ni par critère ni global. Au-delà, la recherche
continue jusqu'à son terme et garde les meilleurs selon l'objectif lancé,
autant que le plafond (§ Au-delà du plafond, les meilleurs selon
l'objectif) ; l'écran le dit.

La mémoire n'est jamais devinée. Si l'appareil refuse une allocation au
classement, celui-ci s'arrête proprement, une seule fois par recherche :
il garde ce qu'il a déjà classé, cesse de vérifier en fond, arrête la
recherche si elle collecte encore, et l'écran annonce « Arrêt : mémoire »
avec le nombre de builds gardés sur le nombre trouvé. Rien n'est retenté.

### Au bureau, selon la mémoire

Décision de l'utilisateur (2026-12-15). L'application de bureau lit la
mémoire totale de la machine (`os.totalmem()`, bureau/memoire.ts), ce
qu'aucun navigateur ne permet : le plafond y vaut un quart de cette mémoire
divisé par 600 octets par build, au million inférieur, entre un million et
vingt millions (`plafondDeBuilds`, src/lib/plafondBuilds.ts) : 3 M pour
8 Go, 7 M pour 16 Go, 14 M pour 32 Go. Les 600 octets couvrent le pic d'un
build gardé : 443 au classeur avec « Vérifier toutes les combinaisons
trouvées », plus les 120 des blocs reçus jusqu'au scellé, arrondis pour la
croissance des colonnes. Le classeur reste dans son Worker : un Worker de
page de l'application alloue et remplit 8 Go de tableaux typés sans refus,
et le classeur tient 295 octets par build de 1 à 7 millions, linéaire
(mesures du 2026-12-15). Un plafond posé par l'appelant
(`SearchParams.maxCollected` : mesures, diagnostics) reste le sien.
L'arrêt sur la mémoire reste le filet.

### Au-delà du plafond, les meilleurs selon l'objectif

Demande de l’utilisateur (2026-12-15), partout : site, téléphone, bureau,
CLI. Le plafond atteint, la recherche ne s'arrête plus : elle va jusqu'à
l'épuisement de l'espace, le filet de temps ou « Arrêter », et garde les N
meilleurs builds vus (N = le plafond) selon la note de base de l'objectif
lancé, celle de l'ordre du fond (paire d'artéfacts représentative, avant
vérification). À note égale, le premier trouvé reste. Les N gardés sont
exactement les N premiers de tout ce qui a été trouvé dans cet ordre
(`SelectionDesMeilleurs`, src/lib/selectionMeilleurs.ts). La mémoire reste
celle du plafond, à un huitième près le temps d'un tri. L'écran annonce
« Plafond dépassé : seuls les N meilleurs builds selon l'objectif sont
gardés », pendant la recherche comme après. Les harnais, les mesures et
les scripts de diagnostic, qui ne tiennent pas cette sélection, s'arrêtent
au plafond comme avant. Mécanisme :
[pipeline.md § Au-delà du plafond, les meilleurs selon l'objectif](../../03-developpeur/optimizer/moteur/pipeline.md#au-delà-du-plafond-les-meilleurs-selon-lobjectif).

Aller au bout en validant chaque build ne tient pas à l'échelle : une
recherche qui trouve des centaines de millions de builds atteint le filet
de temps avant son terme, et rend alors les meilleurs de la part visitée,
pas ceux de la recherche. Demande de l'utilisateur (2026-12-18) : la
sélection renvoie donc à l'appariement la note de son dernier build gardé,
et l'appariement saute, sans les valider, les paires dont la note ne peut
pas la dépasser. Les N builds gardés restent exactement les mêmes, pour les
quatre objectifs : l'Efficience, la Vitesse et les PV effectifs, dont la
note se borne par moitié, et Dégâts réels, dont la note se borne par une
table du calcul de dégâts lui-même. Seul un sort dont les dégâts peuvent
baisser quand une stat monte valide tout. Le nombre de builds
valides de la recherche n'est pas compté, donc pas annoncé. Mécanisme :
[pipeline.md § Le seuil de la sélection, renvoyé à l'appariement](../../03-developpeur/optimizer/moteur/pipeline.md#le-seuil-de-la-sélection-renvoyé-à-lappariement).

La profondeur « Exhaustif » suit la même règle : quand elle a deux étapes, elles
partagent un seul classement et le plafond entier, et ce qu'elle trouve au-delà remplace
les moins bons, sans jamais l'arrêter
([feat-profondeur-exhaustive.md](../../02-app/optimizer/feat-profondeur-exhaustive.md)).

## Raisons

- **L'écran trie, filtre et vérifie après coup** : n'importe quelle
  colonne, des bornes posées après la recherche, « Vérifier toutes les
  combinaisons trouvées ». Ces gestes ne voient que les builds gardés. Un
  build hors d'un top K peut devenir le meilleur sous une borne resserrée
  après coup (un build à 3 000 d'ATQ, hors des 1 000 meilleurs en ATQ comme
  en VIT, passe en tête quand le minimum de VIT monte), ou une fois sa
  relique choisie quand la relique se cherche dans l'inventaire (classé
  sans relique au rang 1 001, il passe devant une fois résolu). Gardé, il
  se retrouve ; écarté, rien ne le rattrape.
- **Les recherches réelles dépassent les 100 000 builds** : une recette réelle de Kinki au
  préréglage Extrême, minimum de VIT relâché de 224 à 212, en trouve 838 480,
  sur une recherche complète. Le plafond de 100 000 coupait ces recherches
  dans l'ordre de collecte, pas dans celui d'un critère : les builds gardés
  n'étaient pas les meilleurs.
- **Le million tient en mémoire** : environ 295 octets par build gardé,
  comptés sur le vrai classeur, soit environ 281 Mio au million ; environ
  443 Mio avec « Vérifier toutes les combinaisons trouvées » (le résultat
  vérifié de chaque build) ; plus 114 Mio, le temps de construire le
  classement à la fin de la recherche. Chaque structure croît linéairement
  avec le nombre de builds.
- **Au-delà du plafond, les premiers trouvés n'étaient pas les meilleurs** :
  la recherche coupée au plafond gardait l'ordre de collecte, le même
  défaut que le plafond de 100 000. Les N meilleurs selon l'objectif lancé
  sont ce que l'écran montre en premier ; pour un autre tri ou une borne,
  les N premiers trouvés n'étaient pas meilleurs qu'eux.
- **La mémoire disponible ne se lit pas de façon fiable** dans un
  navigateur : une fenêtre étroite n'est pas un téléphone, et la largeur
  d'un écran ne dit rien de sa mémoire. Seul le refus d'une allocation est
  un signal sûr.

## Options écartées

- **Les 100 000 premiers trouvés** (ancien fonctionnement, remplacé) :
  coupait des recherches réelles bien avant leur fin, en gardant l'ordre de
  collecte plutôt que les meilleurs builds.
- **S'arrêter au plafond sur les N premiers trouvés** (ancien
  fonctionnement au-delà du plafond, remplacé) : l'ordre de collecte, pas
  celui de l'objectif.
- **Un top K par critère, seul** (possibilité écartée) : il perd les builds
  qu'un tri, une borne ou une relique résolue après coup feraient monter
  (raisons ci-dessus), alors que tout garder tient en mémoire.
- **Un plafond levé sans borne** (possibilité écartée) : la mémoire croît
  avec chaque build gardé, sans limite.
- **Un plafond choisi d'après l'appareil** (largeur d'écran, modèle)
  (possibilité écartée sur le site et le téléphone) : aucun de ces signaux
  ne dit la mémoire disponible. L'application de bureau, elle, lit la
  mémoire de la machine (§ Au bureau, selon la mémoire).

## Conséquences

- **Au-delà du plafond, un autre tri, une borne ou une relique résolue ne
  voient que les N gardés** : le build qu'une borne resserrée ferait monter
  (§ Raisons) n'est plus rattrapé s'il est hors des N meilleurs selon
  l'objectif. Resserrer les critères reste le moyen d'avoir tout.
- **Une recherche qui dépasse le plafond dure jusqu'à son terme** :
  l'épuisement, le filet de temps ou « Arrêter », plus le plafond.
- **Un onglet que le système ferme pour manque de mémoire n'a pas de
  reprise** : seul un refus d'allocation se rattrape.
- **Ce qui croît avec le nombre de builds doit rester linéaire** :
  l'index, la confirmation en fond, le cache des vérifiés, d'une recherche
  à l'autre comme dans une seule ; un test compte les octets au million.
- Le plafond et l'arrêt sur la mémoire dans la recherche :
  [pipeline.md § Arrêt sur la mémoire du classeur](../../03-developpeur/optimizer/moteur/pipeline.md#arrêt-sur-la-mémoire-du-classeur) ;
  ce que l'écran en dit : [limites-connues.md](../../02-app/optimizer/limites-connues.md).
