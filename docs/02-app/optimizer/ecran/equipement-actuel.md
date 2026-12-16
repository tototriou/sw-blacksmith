# Équipement actuel

Ce document décrit « Exemplaire » : ses deux vues, la fiche d'équipement et
sa validation. Au bureau, la section
est dans la colonne « Monstre » ; au téléphone, dans « Monstre &
équipement ». Fichiers : [ExemplaireEtFiche.tsx](src/components/outils/optimizer/ExemplaireEtFiche.tsx),
[ExemplaireBureau.tsx](src/components/outils/optimizer/bureau/ExemplaireBureau.tsx),
[MonsterGear.tsx](src/components/MonsterGear.tsx).

## Regarder, jamais ajouter

⚠️ **« Exemplaire » ne sert qu'à regarder** (décision de l'utilisateur) :
aucune vue n'ajoute un monstre à la liste ni ne change ce qui est
optimisé — ni les critères, ni la relique et les artéfacts de la recherche,
ni les résultats affichés. On ajoute un monstre par la recherche ou par
« Importer une équipe ou un monstre avec ses runes », qui importe aussi un
monstre seul avec son runage
([recherche-du-monstre.md](recherche-du-monstre.md)). **Ce qui est
optimisé est le membre de la liste**, ou le monstre affiché quand il n'est
pas membre ([recherche-du-monstre.md](recherche-du-monstre.md#monstre-affiché-sans-être-membre)).

Deux équipements, à ne pas confondre :

- **l'équipement optimisé** — celui de l'exemplaire du membre, son build
  validé à la place de l'équipement porté quand il en a un. La relique et
  les artéfacts « comme équipés » de la recherche en viennent. La vue ne le
  change pas ;
- **l'équipement affiché** — celui de la fiche, selon la vue.
  Il sert la fiche, la référence de « Comparer »
  ([../feat-listes-et-reservation.md](../feat-listes-et-reservation.md)) et
  « Valider ce build ».

Dans `OptimizerSection`, `selected` résout l'équipement optimisé et
`selectionAffichee` l'équipement de la fiche. La construction des paramètres
de recherche et du contexte des résultats lit seulement le premier ; les
statistiques de référence, la comparaison et la validation de la fiche
lisent seulement le second. Les preuves aux deux formats sont dans
[optimizer-recherche.test.ts](../../../../tests/rendu/optimizer-recherche.test.ts).

## Vues

1. **Deux vues** : `Segmented` « Build d'origine » · « Build validé ».
   « Build validé » montre le build validé du membre dans la liste active ;
   « Build d'origine », l'équipement réellement porté par l'exemplaire du
   membre. « Build validé » est grisé, avec sa raison, tant que le membre
   n'a pas de build validé. La vue de départ est « Build validé » s'il
   existe, « Build d'origine » sinon. ⚠️ **La puce pressée est le seul
   signe de l'équipement affiché** (décision de l'utilisateur) : aucun
   texte au-dessus de la fiche ne le répète. Le bandeau au-dessus de la
   fiche ne paraît que si des runes ou des artéfacts du build validé ont
   quitté le compte (voir
   [../feat-listes-et-reservation.md](../feat-listes-et-reservation.md#monstre-non-possédé-et-auto-exemption)).
2. **Pas d'aperçu d'un autre exemplaire** : « Voir aussi » et ses puces
   Box / RTA / Défenses siège / Offenses siège ont été retirés (décision de
   l'utilisateur) ; regarder ou reprendre le runage d'un autre exemplaire
   passe par « Importer une équipe ou un monstre avec ses runes ».
3. **« Valider ce build »**, sous la fiche, valide l'**équipement
   affiché** : ses six runes, sa paire d'artéfacts et sa relique deviennent
   le build validé du membre et réservent ses runes dans la liste ; la vue
   passe alors à « Build validé ». Le bouton dit « Validé » quand l'équipement affiché est
   déjà le build validé, à l'identique, « Valider les artéfacts » quand
   seules ses runes le sont ; il exige six runes affichées. Sous lui, les
   runes déjà réservées par un autre membre de la liste sont nommées.

## La fiche

**Le composant `MonsterGear`, réutilisé tel quel** (pas réimplémenté), le
même qu'en RTA/Siège quand on clique un monstre : stats base/bonus,
artéfacts, roue de runes et relique de l'équipement affiché. L'exemplaire
du membre (`gearSource`, sa source ; `sourceSelector`, l'entrée
précise) vit dans `useOptimizerState` : il **reste choisi quand on change
de page**, et entre dans la sauvegarde de session
([transverse/ (sauvegarde de session)](../../transverse/)). Au montage,
l'écran le revérifie dès le premier rendu (`exemplaireAuMontage`,
[OptimizerSection.tsx](src/components/outils/OptimizerSection.tsx),
enregistré par un `useLayoutEffect`) : s'il ne se résout plus
(`resolveExclusionEntry` — compte réimporté, équipe de siège supprimée) ou
n'est pas de l'espèce choisie, il est remplacé par le **PREMIER exemplaire
Box** de l'espèce (`boxCandidates[0]`), source Box — la même règle qu'à
l'import d'une recette —, ou par `unownedSelectorIfNoneOwned` si la box
n'en compte aucun. La recherche suit sa propre règle : le prochain
exemplaire absent de la liste (voir
[recherche-du-monstre.md](recherche-du-monstre.md)). ⚠️ **Limite
connue** : ce choix d'exemplaire ne fait PAS partie de la recette exportée
(`OptimizerRecipe` ne porte que l'espèce, `monsterCom2usId`) — réimporter
une recette lancée sur un exemplaire RTA/siège retombe sur la box par
défaut.

Chacun de ses éléments reste **cliquable** pour ouvrir son détail complet
(`RuneDetailBox`/`ArtifactDetailBox`/`RelicDetailBox`, tous dans
[MonsterGear.tsx](src/components/MonsterGear.tsx)), affiché en **popover
flottant** ancré sur l'élément cliqué — même dispositif que les cartes de
résultat (`BuildCandidateCard`, voir resultats.md § Résultats), pas un bloc
qui pousserait le reste de la fiche vers le bas. Ce que l'outil part
optimiser, visible d'un coup d'œil avant de lancer quoi que ce soit. Les
résultats proposent leurs propres artéfacts et leur relique quand leur
optimisation est active, sans modifier l'équipement du compte (voir
../../../03-developpeur/optimizer/moteur/elagages.md § Algorithme (résumé
fonctionnel)).

- ⚠️ **Artéfacts : toujours 2 emplacements affichés** (Attribut puis
  Type), même si le monstre n'en porte qu'un seul ou aucun — un
  emplacement vide est montré grisé plutôt que simplement absent.
- ⚠️ **Relique : emplacement TOUJOURS affiché de la même façon**, même
  absente — grisé plutôt que simplement absent, comportement partagé avec
  RTA et Siège.
- ⚠️ **Artéfacts, roue et relique forment UN SEUL groupe insécable** dans
  `MonsterGear` (`flex-none`, aucun `flex-wrap` à l'intérieur) : trois
  items indépendants du conteneur `flex-wrap` parent laisseraient, dans une
  colonne étroite, la roue puis la relique passer seules à la ligne, la
  relique finissant hors du cadre visible. Groupés, ils se déplacent
  ensemble ou pas du tout.
- ⚠️ **L'encadré de stats bascule base+bonus ↔ total au clic**,
  comportement propre à `MonsterGear`, partagé avec RTA et Siège (voir
  [rta/feat-sections-runes.md](../../rta/feat-sections-runes.md)) ; Taux
  Crit, Dmg Crit, RES et Précision y restent toujours en total.

⚠️ **Affichée SOUS les vues, TOUJOURS** — vide (stats à zéro,
emplacements grisés, roue sans rune) tant qu'aucun monstre n'est choisi,
plutôt que de n'apparaître qu'au clic. C'est un `GearSet` NUL construit en
local (`EMPTY_GEAR`, [optimizer/constantes.ts](src/components/outils/optimizer/constantes.ts)),
pas une variante de `MonsterGear` : le composant partagé n'a besoin
d'aucune adaptation, `computeStats` sur une base à zéro renvoie déjà des
lignes à zéro, et `ArtifactSlots`/`RuneWheel` gèrent nativement un tableau
vide.

⚠️ **Au bureau, la fiche est dépliée à la façon des cartes de résultat**
(décision de l'utilisateur ; axe `carte` de `MonsterGear`, la disposition de
`BuildCandidateCard`) : le panneau de statistiques resserré à gauche ; à sa
droite, les artéfacts et la roue, la relique sous la roue ; ce groupe est
réduit, d'une échelle continue, pour tenir à côté du panneau dans les
366 px de contenu de la colonne « Monstre ». Le bandeau du build validé
incomplet, au-dessus, et « Valider ce build », dessous, prennent la largeur de
la section.

## Mesures de la fiche

Sous la fiche, au-dessus de « Valider ce build », un bloc
(`MesuresDeLaFiche.tsx`) écrit, comme les rangées d'une carte de résultat, la
**mesure moyenne** du runage affiché (« Efficience moyenne » ou « Score
moyen »), ses **PV effectifs** et ses **dégâts** avec la part des PV de la
cible (demande d'utilisateur : voir ces valeurs sans ouvrir « Comparer »).
La rangée des dégâts n'est écrite qu'avec un sort calculable. Le bloc n'existe
que quand les résultats sont **en cartes** (téléphone compris) : en tableau,
la ligne de la fiche du tableau porte les mêmes valeurs
([resultats.md](resultats.md), § Cartes ou tableau). ⚠️ **Ce sont les
références de « Comparer »** (`refMetric`, `refEhpResultat`,
`refDegatsResultat`, OptimizerSection.tsx) : notées dans le contexte de la
recherche affichée quand il y en a une, dans les réglages courants sinon,
pour que le bloc, l'écart d'une carte et la ligne du tableau disent le même
chiffre. La mesure suit le réglage Efficience/Score courant.
