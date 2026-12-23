# Ordre de tour et tick d'un monstre

Sur la carte d'un monstre de la liste, deux réglages facultatifs : son **rang**
dans l'ordre de tour de l'équipe, et le **tick** où il doit jouer. Seuls ou
ensemble, avec ou sans speed tune, ils orientent la recherche : elle ne propose
que des builds dont la vitesse les tient.

Voir aussi : [feat-contrainte-speed-tune.md](feat-contrainte-speed-tune.md) (l'ordre
avec les sorts et l'adversaire),
[feat-listes-equipes-et-sauvegarde.md](feat-listes-equipes-et-sauvegarde.md),
[feat-import-equipes.md](feat-import-equipes.md).

Fichiers : `src/lib/ordreEtTick.ts` (les règles : plages, ce qui ne tient pas,
écriture des réglages, calcul pur), `src/lib/toursOptimizer.ts` (les réglages et
les vitesses de toute une liste), `src/lib/exigenceTour.ts` (ce que la recherche
en reçoit), `src/hooks/useOrdreEtTick.ts` (l'assemblage et les gestes),
`src/components/outils/optimizer/RangEtTick.tsx` (les deux pastilles, la bande
d'équipe), `src/components/outils/optimizer/VitesseEncart.tsx` (l'encart des
conditions), `src/components/outils/optimizer/textesTour.ts` (toutes les phrases).

## Ce que chaque réglage veut dire

- **Tick N : exactement ce tick**, jamais « au moins » (décision de
  l'utilisateur). Tick 5 en siège : 286 à 357 en combat ; tick 6 : 239 à 285.
- **Rang** : les vitesses de combat suivent les rangs. Ni sorts, ni adversaire :
  un joueur peut vouloir son ordre sans se soucier d'être coupé. Un membre sans
  rang est libre. Le rang demande une équipe, le tick non.
- **Vitesse de combat** : base, runes, totem (15 %), lead de vitesse qui agit sur
  le membre, passif de vitesse **permanent**. Un boost ou un buff ne compte pas.
- ⚠️ **À vitesse égale, le monstre placé avant dans l'équipe joue avant** (règle
  du jeu donnée par l'utilisateur, celle du `placement` de `simuler`). Rang 1
  placé avant et validé à 287 au tick 5 : le rang 2 peut être à 287 ou 286.
  Rang 2 placé avant un rang 1 à 286 : il ne peut plus être au tick 5.

Rien n'est réglé par défaut : une liste sans réglage se comporte comme avant.

### Tick et contenu

| Contenu de liste | Par tick | Ticks proposés |
| --- | --- | --- |
| Guilde, Arène, Donjon, Autre | 7 % | 4 à 11 |
| Raid des mondes | 4,5 % | 5 à 13 |
| RTA | 1,5 % | 17 à 36 |

4,5 % vaut pour le **raid des mondes seul** ; le raid dimensionnel se range sous
« Donjon », à 7 % (décision de l'utilisateur). « Guilde » garde ce nom : il couvre
aussi le labyrinthe et la subjugation.

⚠️ Un tick se garde avec la taille de tick où il a été choisi. La liste passée dans
un contenu d'une autre taille le **met de côté**, le dit sur la carte, et le
retrouve si elle revient : « tick 5 » n'est pas la même vitesse en siège et en raid.

## Les vitesses cherchées

L'Optimizer cherche un monstre à la fois : ceux qui restent à chercher comptent
déjà. Pour un membre, chaque voisin de rang donne une borne :

- un **build validé** donne sa vraie vitesse ;
- un membre **sans build** au tick fixé compte au bout de son tick, et un membre
  rangé entre les deux garde sa place. Trois monstres au tick 5 : 286 chacun au
  minimum s'ils sont placés dans l'ordre des rangs ; 288, 287 et 286 s'ils sont
  placés à l'inverse ;
- un build validé **hors de son propre tick** ne borne personne : il est à refaire,
  son membre compte par son tick.

La plage cherchée est la partie commune au tick et à l'ordre.

### Dans la recherche

⚠️ **Le moteur ne change pas** : la plage de combat devient une plage de VIT de
fiche (`plageDeFicheCommune`), posée dans l'exigence avant tout le reste
(`exigenceDuTour`). L'estimation, les diagnostics et la recette exportée voient la
même VIT. Avec Rapidité facultative, l'arrondi des pourcentages peut décaler d'un
point : la plage est celle qui tient dans les deux cas, plus étroite d'un point au plus.

- « VIT min » n'est plus un champ dès que la plage a un bas ; il dit « Tick 5 » ou
  « Ordre ». La valeur saisie est gardée : elle compte si elle **relève** le minimum
  sans sortir de la plage, et l'encart propose alors de la retirer.
- « VIT max » reste libre pour resserrer. Sous le minimum, le champ passe en rouge et
  la recherche ne part pas ; de même pour « VIT min » au-dessus de ce qu'un ordre permet.
- Aucune vitesse possible, ou kit du monstre en chargement : la recherche ne part pas.

### Avec un speed tune

Attaché, le plan donne l'ordre : la carte montre ses rangs, qui se changent dans
« Speed tune », et son verdict les juge seul ; il n'y a jamais deux ordres. Le tick
**resserre la zone** du membre (`restreindreZone`), et les autres membres sans build
comptent dans la zone à une vitesse de leur tick (`autresAvecTicks`). Sans vitesse
commune, l'encart « Speed tune » le dit. Un membre détaché n'a pas de rang et garde
son tick. La place est alors celle des lignes de l'outil ; « Appliquer à l'équipe »
l'écrit aussi dans l'équipe.

## Écran

- **Carte** : le rang à gauche, le tick à droite, puis l'état du monstre sous eux :
  « Cherche 286 à 357 (+142 à +213) », « Validé, 290 en combat (+145) », ou ce qui ne
  tient pas, en rouge. Au bureau, les gestes tiennent sur la première ligne : une carte
  plus haute ferait passer l'exemplaire dans un onglet sur un écran de 730 px. Au
  téléphone, ils sont sur la seconde. ⚠️ **Toute vitesse de combat est suivie du bonus de runes du
  monstre entre parenthèses** (décision de l'utilisateur) : il change d'un monstre à
  l'autre, c'est lui qu'on lit en jeu.
- Choisir un rang déjà pris **échange** les deux monstres. Le menu numérote toute
  l'équipe ou retire tous les rangs ; celui du tick met « Tick rapide » (5) et « Tick
  lent » (6) en tête, et règle toute l'équipe d'un coup. Un réglage ne change jamais
  une carte de place.
- **Bande** sous les cartes : chaque problème en une phrase, avec sa correction en un
  geste quand il y en a une (« Kroa au tick 5 », « Échanger leurs rangs », « Placer X
  avant Y », « Retirer le tick de X ») ; sinon ce qui reste à chercher, puis « Ordre
  tenu, ticks atteints. » Elle prévient aussi quand les sorts font jouer un autre ordre
  que les vitesses, et quand le lead du plan n'est pas celui de l'équipe.
- **Encart** « Vitesse de X en combat », sous les conditions : la plage de chaque
  réglage, celle qui est cherchée, la VIT totale, d'où vient chaque borne, et si les
  runes disponibles ne peuvent pas l'atteindre.
- **Liste** : une équipe s'affiche dans l'ordre de placement. « Modifier l'équipe »
  change les places par un bouton posé **entre** deux monstres, qui les échange : il
  reste sous le pointeur.

### Un build qui casse un réglage

Valider un build passe par un contrôle, d'où qu'il vienne : la fiche, une carte de
résultat (une recherche lancée avant le réglage), les artéfacts. S'il casse un tick,
un ordre, le speed tune, ou ne laisse plus de vitesse à un autre membre, une
confirmation nomme chaque réglage ; son défaut est d'annuler. Un build **déjà** validé
qui ne tient plus est signalé, jamais retiré.

## Conservation et import

Rang et tick vivent sur le membre de liste (`OptimizerListMember.tour`) : stockage,
point de sauvegarde, session et réimport du compte les gardent, « Mes équipes » aussi,
dans les deux sens. Un membre qui quitte l'équipe perd son rang, les autres se
resserrent (`normaliserRangs`).

Un **deck recommandé** arrive réglé, qu'on l'importe depuis l'Optimizer ou qu'on
l'exporte depuis les recommandations : le rang est son ordre de tour, le tick celui du
raccourci allumé (« Tick rapide » ou « Tick lent »), la VIT demandée reste la VIT min.
Une équipe de la page Siège n'apporte pas de tick : ceux de cette page sont devinés, ce
serait une contrainte que personne n'a demandée.

## Limites

- L'ordre par les vitesses ignore les sorts : la bande prévient, l'outil de speed
  tuning vérifie.
- Une recherche qui simule des runes améliorées est jugée, à la validation, sur les
  runes telles qu'elles sont.
