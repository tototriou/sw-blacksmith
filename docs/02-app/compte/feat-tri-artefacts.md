# Mon compte — Tri des artéfacts (`#/compte/artefacts/tri`)

Partie de [Mon compte](README.md). Quels artéfacts **vendre** pour libérer un nombre de places, et
comment les vendre d'un coup en jeu. Calcul pur dans
[triArtefacts.ts](../../../src/lib/triArtefacts.ts) (testé par `tri-artefacts`), vue
[ArtifactsTri.tsx](../../../src/components/account/ArtifactsTri.tsx).

Un seul réglage : **les places à libérer** (100 au départ, retenu pour la session). Deux vues, sur le
même calcul :

- **« D'un coup, en jeu »** : huit règles à recopier dans les « Paramètres d'exclusion de la vente »
  du jeu, puis les pièces à retirer de la sélection.
- **« Pièce par pièce »** : autant d'artéfacts que de places, du moins utile au plus utile, chacun
  avec sa raison en une phrase. Soixante par page.

## Ce que vaut une pièce

⚠️ **Une pièce vaut ce que vaut son meilleur usage, une fois comptées celles qui font mieux.** Un
artéfact ne se porte que sur un monstre à la fois : le quinzième pour un même usage ne sert presque
jamais, même s'il est bon.

1. Les pièces se comparent dans leur **groupe** : même sorte, même attribut ou type, même principale.
   Un ATQ et un PV ne vont pas au même monstre.
2. Pour chaque **usage**, la note d'une pièce additionne les lignes qui le servent, chacune rapportée
   à son plafond (`ARTIFACT_SUB_MAX`) et pesée.
3. Sa valeur pour cet usage est sa note, réduite selon son rang :
   `note × exp(−(rang − 1) / profondeur)`. La profondeur dit combien de pièces un compte équipe à la
   fois pour cet usage, par groupe.
4. La valeur de la pièce est la plus haute de tous ses usages.

| Usage | Sorte | Lignes (poids) | Profondeur |
| --- | --- | --- | --- |
| multi-coups | les deux | dégâts proportionnels aux PV, à l'ATQ, à la DEF, à la VIT (1) | 6 |
| encaisser | attribut | dégâts reçus d'un élément (1), dégâts crit reçus (0,7), proportionnels aux PV (0,5) | 6 |
| faire des dégâts | attribut | dégâts infligés à un élément (1), crit mono-cible et selon les PV d'en face (0,8), proportionnels à l'ATQ (0,6), à la VIT (0,5) | 5 |
| dégâts d'une compétence | type | crit de cette compétence (1), les mêmes crits (0,8), 1re attaque (0,6), proportionnels à l'ATQ (0,6), à la VIT (0,5) | 3 |
| support d'une compétence | type | soins et précision de cette compétence (1), effet d'augmentation de VIT et dégâts crit reçus (0,5) | 3 |
| une propriété seule | la sienne | elle-même (1) | 3, ou 1 pour celles que presque aucun monstre ne cherche |

- ⚠️ **Les poids et les profondeurs sont des choix**, les mêmes pour tous les comptes. Ils ne viennent
  d'aucune donnée d'usage.
- ⚠️ **C'est un classement, pas une échelle de qualité** : deux propriétés n'ont pas d'échelle commune
  ([feat-calcul-artefacts.md](feat-calcul-artefacts.md)). La valeur ne s'affiche pas ; l'écran dit le
  rang.
- De deux jumelles, une seule garde la bonne place : l'autre passe au rang suivant.
- Un artéfact pas encore monté est jugé sur ce qu'il porte aujourd'hui.

## Ce qui n'est jamais proposé

- Une pièce **portée** : celles de la box importée (`artefactsPortes`) — seul un 6★ porte un artéfact.
- Une pièce d'un **preset RTA** (`world_arena_artifact_equip_list`, lu par `parseArtefactsRta`) : elle
  peut dormir dans l'inventaire. Un compte conservé sans ce champ le dit et demande de réimporter.
- Un **intangible** : il se pose sur n'importe quel monstre.

Les pièces portées et celles d'un preset comptent dans les rangs des autres. L'écran compte ce qu'il
écarte.

## Les règles d'exclusion du jeu

Le jeu garde un artéfact dès qu'il remplit **une** des règles, huit au plus (`REGLES_MAX`). Une règle
dit les attributs ou les types, des propriétés avec leur valeur minimale, et combien doivent y être.
Le jeu les applique à « Tout sélectionner » dans la gestion des artéfacts, et à la vente automatique.

`filtreDeVente` cherche celles qui gardent le plus de valeur :

1. Il essaie des règles courtes : chaque propriété seule, et quelques familles (dégâts proportionnels,
   dégâts reçus, dégâts infligés, crits, soins et précisions), à plusieurs valeurs minimales.
2. Il les prend une par une, celle qui rapporte le plus d'abord, avec les seuls attributs ou types où
   elle rapporte. Garder une pièce coûte une place : plus ce prix est haut, plus il en part.
3. Il finit au plus près du nombre demandé, en resserrant une valeur minimale ou une liste
   d'attributs là où les pièces lâchées valent le moins.

- ⚠️ **Jamais plus de pièces que demandé, sauf quand huit règles ne suffisent pas** à garder tout le
  reste : pour très peu de places, l'écran dit combien elles en laissent partir.
- **Les valeurs sont celles que le jeu fait saisir** : entières, au dixième pour les dégâts
  proportionnels aux PV.
- ⚠️ **À retirer de la sélection** (`aRetirer`) : les pièces rangées d'un preset RTA qu'aucune règle ne
  garde, les intangibles rangés, puis les vingt pièces les plus utiles que les règles lâchent sans
  qu'elles soient parmi les moins utiles.
- ⚠️ **Deux points du jeu ne sont pas vérifiés.** « Tout sélectionner » ignore les runes déjà montées ;
  rien ne dit s'il ignore aussi les artéfacts montés. Rien ne dit non plus si une règle d'attribut ou
  de type reconnaît un intangible. L'écran donne donc le nombre que la sélection du jeu doit atteindre,
  à comparer avant de vendre, et compte les intangibles comme non gardés.

## Limites

- **Aucune donnée d'usage** (RTA, siège, PvE), ni les monstres du compte : une box sans aucun monstre
  Ténèbres garde autant d'artéfacts Ténèbres.
- La qualité du tri n'est mesurée que sur des inventaires fabriqués, avec des besoins proches des
  usages ci-dessus.
