# Optimizer de donjon (`#/outils/optimizer-donjon`)

Voir aussi : [../optimizer/](../optimizer/README.md),
[../calculateur-degats/](../calculateur-degats/README.md),
[../degats-reels/](../degats-reels/README.md),
[../speed-tuning/](../speed-tuning/README.md), [../outils/](../outils/README.md).

Une équipe de cinq monstres, un donjon, un objectif par vague : l'outil cherche
les builds des cinq monstres à la fois qui tiennent ces objectifs. C'est le
quatrième outil d'« Outils » ; il demande un compte importé, puisqu'il cherche
dans ses runes, ses artéfacts et ses reliques.

Il ne porte ni formule de dégâts, ni moteur de recherche : un coup vaut ce que
le Calculateur de dégâts en dit, une barre d'attaque monte comme au speed
tuning, et les runes d'un monstre viennent de la recherche de l'Optimizer. Ce
que l'outil ajoute : les vagues des donjons, le combat simulé tour par tour,
les objectifs et leur verdict, et la recherche d'équipe, qui choisit ce que
chaque monstre doit porter pour que l'équipe tienne.

Donjons suivis : « Castel du Géant · Abysses (Hard) » et « Antre du Dragon ·
Abysses (Hard) ».

Dans ce dossier :

- [feat-donnees.md](feat-donnees.md) : les vagues des donjons, d'où elles
  viennent, ce qui est curé à la main, comment ajouter un donjon ;
- [feat-combat.md](feat-combat.md) : le combat simulé (barres, recharges,
  choix du sort et de la cible, effets, dégâts, hasard), et ce que la fiche de
  compétences d'un monstre y apporte ;
- [feat-scenario.md](feat-scenario.md) : les objectifs d'une vague, le
  scénario figé et le scénario aléatoire, la probabilité de réussite, la marge
  de kill et la note d'un combat ;
- [feat-recherche.md](feat-recherche.md) : le jeu de vitesses, la recherche des
  builds de l'équipe (première passe, relances, partages et échanges de
  runes), les conditions du joueur, la relique, ce qui est vérifié et mesuré ;
- [feat-ecran.md](feat-ecran.md) : l'écran aux deux formats, son état gardé,
  le Worker.

## Le changement touche…

| Le changement touche… | Lire |
| --- | --- |
| `public/data/donjons.json`, `scripts/fetch-donjons.mjs`, `scripts/lib/vaguesDonjons.mjs`, `src/lib/donjon/donjons.ts` (donjons suivis, cible de chaque vague, rôle d'un ennemi) | [feat-donnees.md](feat-donnees.md) |
| `src/lib/donjon/kit.ts` (sorts et passifs lus dans la fiche, tables curées), `src/lib/donjon/niveauxSorts.ts` (le niveau des sorts d'un monstre), `src/lib/donjon/combat.ts` (tours, recharges, IA, effets, hasard), `DamageSetup.cibleBoss` | [feat-combat.md](feat-combat.md) |
| `src/lib/donjon/scenario.ts` (objectifs, verdict, probabilité, marge, note) | [feat-scenario.md](feat-scenario.md) |
| `src/lib/donjon/vitesses.ts`, `src/lib/donjon/recherche.ts` (coup noté, hypothèses, relances, partages, échanges, conditions, relique) | [feat-recherche.md](feat-recherche.md) |
| `src/components/outils/donjon/`, `src/lib/donjon/etat.ts`, `src/hooks/useOptimizerDonjon.ts`, `src/workers/optimizerDonjon.worker.ts` | [feat-ecran.md](feat-ecran.md) |
| les dégâts d'un coup, un passif offensif, un effet d'équipe | [../degats-reels/](../degats-reels/README.md) |
| ce qu'un ennemi oppose aux dégâts (passif de réduction, plafond par coup) | [../calculateur-degats/feat-reductions-subies.md](../calculateur-degats/feat-reductions-subies.md) |
| le moteur de recherche de runes lui-même | [../../03-developpeur/optimizer/](../../03-developpeur/optimizer/README.md) |

## Règles du jeu : ce qui est donné, ce qui est supposé

Aucune de ces règles ne vient d'un relevé en jeu. Le code, les libellés des
tests et ces pages disent pour chacune d'où elle vient.

**Données par l'utilisateur** (2026-12-27, et 2026-12-28 pour le niveau des
sorts) :

- à chaque nouvelle vague, toutes les recharges de l'équipe baissent d'un
  tour ;
- les effets bénéfiques et nocifs sont remis à zéro d'une vague à l'autre ;
- les barres d'attaque repartent de zéro à chaque vague ;
- la mort du mini-boss, ou du boss, finit la vague, les autres ennemis
  disparaissant avec lui ;
- à 100 % de PV, une Pierrette lance toujours son sort 3 (« IA parfaite »),
  pour les cinq éléments ;
- dès qu'un ennemi est à 30 % de PV ou moins, les monstres qui jouent ensuite
  lancent leur sort le plus haut disponible ;
- sinon, le sort est tiré à parts égales entre les sorts disponibles, sauf si
  le joueur en impose un, et la cible selon l'avantage d'élément ;
- par défaut l'équipe vise le mini-boss ou le boss de la vague, sauf si le
  joueur change ce réglage ;
- le passif de Frodon pose le buff d'ATQ au début de chacun de ses tours ;
- les sorts sont comptés améliorés au maximum, et le joueur peut en baisser
  un, pour retirer par exemple une réduction de recharge
  ([feat-combat.md](feat-combat.md#le-niveau-des-sorts)) ;
- une relique ne se cherche que si elle sert les dégâts du monstre
  ([feat-recherche.md](feat-recherche.md#la-relique)).

**Reprises du Calculateur de dégâts**, avec leurs propres réserves
([../calculateur-degats/](../calculateur-degats/README.md)) : ce que la fiche
d'un ennemi oppose aux dégâts, l'attaque qui n'active pas les passifs des
ennemis, le coup qui ignore les effets de survie.

**Lues dans le texte du jeu ou dans sa donnée**, sans relevé :

- Deborah amplifie de 15 % seulement, au lieu de 30 %, les baisses que reçoit
  un boss. L'outil ne tient pour boss que la cible de la dernière vague
  ([feat-combat.md](feat-combat.md#deborah-et-le-boss)) ;
- le sort 3 d'Eva n'a pas de recharge à 100 % de PV, où la simulation laisse
  l'équipe ;
- la baisse de DEF du sort 2 de Deborah dure 2 tours (la donnée en écrit 3,
  ceux du coup « GREAT ») ;
- un sort baissé d'un niveau perd la dernière amélioration de sa fiche : la
  donnée en porte une par niveau, dans l'ordre du jeu.

## Limites

L'écran les rappelle sous le résultat (« Ce que le calcul ne fait pas »).

- **Les sorts des ennemis ne sont pas simulés.** Leur barre monte et leur tour
  est relevé, pour dire qui joue avant qui, mais il ne porte rien : l'équipe
  reste à 100 % de PV et sans effet nocif. Un tour d'ennemi avant la fin d'une
  vague est un risque que le résultat signale sans le chiffrer.
- **L'avantage d'élément n'entre pas dans les dégâts** : ni coup écrasant, ni
  éraflure, ni le taux crit qu'il déplace. Il ne sert qu'au choix de la cible.
- **Les dégâts continus ne comptent pas**, ni les passifs que le modèle des
  dégâts réels ne connaît pas ; un sort dont il ne sait pas calculer les
  dégâts frappe pour zéro.
- **Des effets d'un sort, seuls comptent** la baisse de DEF, la Marque, le
  ralentissement, l'étourdissement, les buffs d'ATQ et de VIT et la barre
  d'attaque. Le reste ne compte pas : une réduction de recharge donnée aux
  alliés, un soin, un bouclier, le coup « GREAT » des forgeronnes, la barre
  qu'absorbe Sophia à 100 % de PV. Un effet tenté à chaque coup d'un sort ne
  l'est qu'une fois, et il part après les dégâts : sa chance de pose est
  sous-estimée, et les coups suivants du même sort n'en profitent pas.
- **Le jet de dégâts est compté au plus bas** (−2,8 %), pour qu'un ennemi
  compté mort le soit à coup sûr.
- **La recherche est une heuristique**, bornée dans le temps : une répartition
  de runes qui tiendrait tous les objectifs peut lui échapper
  ([feat-recherche.md](feat-recherche.md#ce-qui-est-vérifié)).
