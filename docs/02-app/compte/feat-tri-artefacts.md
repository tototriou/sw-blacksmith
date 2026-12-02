# Mon compte — Tri des artéfacts (`#/compte/artefacts/tri`)

Partie de [Mon compte](README.md). Quels artéfacts **garder**, lesquels **regarder**, lesquels
**vendre** — pour n'importe quel compte, d'après son stock. Calcul pur dans
[triArtefacts.ts](../../../src/lib/triArtefacts.ts) (testé par `tri-artefacts`), vue
[ArtifactsTri.tsx](../../../src/components/account/ArtifactsTri.tsx).

## Le principe

⚠️ **Rien n'est réglé pour un compte.** Les seuils viennent du stock : une **échelle** garde les N
meilleurs artéfacts d'une propriété, et la valeur du N-ième **est** le seuil du compte (« ≥ 22 % » de
réduction sur un gros compte, « ≥ 18 % » sur un petit). Les monstres ne pèsent qu'un peu : combien de
5★ naturels du jeu peuvent porter la pièce.

Un artéfact est jugé, dans l'ordre :

1. **Intangible** : gardé, c'est le joker du stock (il se pose sur n'importe quel monstre).
2. **Une échelle** : il est parmi les meilleurs de son attribut ou de son type sur une propriété.
   Gardé — la profondeur. Un **quad** (les quatre améliorations d'un Légendaire sur la même ligne)
   aussi, même peu cohérent (`AMELIORATIONS_QUAD`).
3. **Multi-coups** : au moins deux lignes de dégâts proportionnels (PV, ATQ, DEF, VIT), et moins de
   douze pièces du même groupe font mieux sur toutes à la fois. Gardé : la RTA demande d'en équiper
   beaucoup.
4. **À vendre** quand six pièces du même groupe le battent sur toutes ses lignes améliorées à la
   fois ; quand **sa ligne la plus montée** (le plus de procs) n'est pas parmi les meilleures et que
   ses autres lignes ne servent pas le même monstre ; ou quand ses lignes sont moins cohérentes que
   le milieu de son groupe.
5. Le reste est **à voir** : cohérent, sans être parmi les meilleurs d'une propriété.

⚠️ **Une pièce utilisée n'est jamais à vendre** : portée par un monstre, ou dans un preset RTA. Celle
que le tri jetterait passe **à voir**, en tête de liste, avec sa raison de vente (« Porté par un
monstre, à vendre sinon. … », « Dans un preset RTA, à vendre sinon. … ») : le joueur la remplace
avant de la vendre, et « à vendre » ne contient que du stock qui dort.

- Les pièces **portées** viennent de la box importée (`artefactsPortes`) : seul un 6★ porte un
  artéfact.
- Celles des **presets RTA** (`world_arena_artifact_equip_list`, lu par `parseArtefactsRta`) peuvent
  dormir dans l'inventaire. Conservées avec le compte (`artefactsRta`, facultatif) : un compte
  enregistré avant ce champ ne protège que les pièces portées, jusqu'au prochain import.
- Sur un compte réel, en profondeur normale : 100 pièces que le tri vendrait sont utilisées (voir
  « Mesuré ») ; un preset RTA seul en protège une quinzaine.

Chaque artéfact montre son verdict, **sa raison en une phrase**, sa cohérence et **le rang de chaque
ligne**.

## Le rang de chaque ligne

Sa place parmi les artéfacts de même sorte et même attribut ou type qui portent la propriété, toutes
principales confondues, intangibles compris : « dégâts proportionnels à la DEF 8 % · 15e/30 », quatorze
font mieux. La ligne **la plus montée** (le plus de procs ; à égalité, la mieux classée) est en gras :
c'est elle qui fait la pièce, et c'est d'elle que parle le verdict quand aucune échelle ne la retient.
Exemple relevé : soins S3 +15 % à trois procs, 15e sur 52, quand le compte en garde 6 à partir de
20 % — à vendre, même avec un crit à deux procs à côté, qui ne sert pas le même monstre.

## Les échelles

- **Une par sorte, attribut ou type, principale et propriété** : « dégâts reçus de l'Eau, sur les
  artéfacts de Feu en PV », « soins de la compétence 3, sur les artéfacts de type Support en DEF ».
  Un intangible y concourt dans tous les groupes de sa sorte. Le rang d'une ligne se compte de même.
- ⚠️ **Une principale différente, ce sont d'autres artéfacts** : un ATQ et un PV ne vont pas au même
  monstre, ils ne se disputent pas les mêmes places. **La profondeur se partage** entre les
  principales, selon la part de chacune parmi les pièces de la cible qui portent la propriété : elle
  dit combien de monstres le compte équipe, toutes principales confondues. Entière pour chaque
  principale, elle triplait (91 % du stock d'un compte réel gardé). Chaque principale garde au moins
  ses trois meilleures. Les trois meilleurs du compte se comptent aussi par principale.
- ⚠️ **Leur profondeur est la même pour tous les comptes** : combien de pièces de la propriété un
  compte doit pouvoir équiper à la fois, par attribut ou par type — un artéfact ne se porte que sur
  un monstre. Un compte qui débute remplit la même profondeur avec des pièces moins bonnes : c'est
  son **seuil** qui baisse, pas sa profondeur.
- **Calibrée sur ce qu'un compte avancé joue** : ses défenses et attaques de siège, ses presets RTA
  et ses decks de Cairos (335 artéfacts distincts), rapportés à une cible (÷ 5 attributs, ÷ 4
  types), arrondis au-dessus. L'ordre : le **multi-coups**, puis le **nuker**, puis
  l'**élémentaire**.

  | Propriétés | Jouées par cible | Profondeur |
  | --- | --- | --- |
  | dégâts proportionnels aux PV, à l'ATQ, à la VIT | 10 à 12 | 12 |
  | précision S2 | 11 | 11 |
  | dégâts crit S2 ; précision S3 | 9 | 9 |
  | dégâts proportionnels à la DEF ; dégâts crit mono-cible | 7 à 8 | 8 |
  | dégâts crit S1, de la 1re attaque, selon les PV d'en face | 6 à 7 | 7 |
  | dégâts reçus d'un élément, infligés à un élément | 4,4 à 7 | 6 |
  | dégâts crit S3/S4 ; soins S1, S3 ; précision S1 ; effet d'augmentation de VIT ; renforcement ATQ/DEF ; vol de vie | 5 à 6 | 6 |
  | dégâts crit S3 ; dégâts crit reçus ; contre-attaque et attaque conjointe | 4 à 5 | 5 |
  | soins S2 | 3,3 | 4 |
  | bombe ; dégâts crit S4 | 0,3 à 2,8 | 3 |
  | renforcement ATQ seul, DEF seul ; contre-attaque seule, attaque conjointe seule ; résurrection ; selon les PV perdus ; les autres | < 1 | 2 |

- **Un peu les monstres** (`demandeParCible`) : la profondeur suit les 5★ naturels jouables de la
  cible face à la moyenne de sa sorte, en racine carrée, bornée de 0,75 à 1,25. Les éléments sont
  presque à égalité ; le type Attaque garde plus que le type Défense.
- **La profondeur choisie** (Serrée ×0,6, Normale ×1, Large ×1,5) : le seul réglage, retenu par l'app.
- ⚠️ **Au moins trois par échelle** (`MINIMUM_ECHELLE`), quelle que soit la profondeur choisie : le
  top 3 de chaque propriété, par attribut ou par type.
- ⚠️ **Des ex æquo se départagent par la cohérence**, le score ne pesant qu'un peu (90 % cohérence,
  10 % score ramené au meilleur du compte, `POIDS_SCORE_DEPARTAGE`). Celle qui perd le dit : « Ex
  æquo : 4 artéfacts ont Dgts de bombe +13 %, et celui-ci est moins cohérent que ceux qui sont
  gardés » — plutôt qu'un « pas parmi les meilleures » qui la contredit. Seulement sur une ligne
  forte : à son proc de départ, une valeur est partagée par des dizaines de pièces. 51 pièces d'un
  compte réel concernées.
- Cas relevé : quatre bombes à 13 % sur le type Support, trois en ATQ et une en PV. Principales
  mélangées, la PV perdait le départage et partait en vente ; par principale, c'est la meilleure
  bombe PV du type Support, gardée.
- ⚠️ **Une ligne n'entre dans une échelle qu'à la moitié de son plafond** (`PLANCHER_ECHELLE` : 15 %
  de réduction, 12,5 % de dégâts élémentaires). Sans ce plancher, une propriété peu portée gardait
  presque tous ses porteurs, même à deux procs : 75 % du stock restait gardé.
- ⚠️ **Les trois meilleurs du compte sur chaque propriété se gardent toujours**, toutes cibles
  confondues (`MEILLEURS_DU_COMPTE`), même quand leur attribut ou type a déjà mieux.
- ⚠️ **Le top 3 de chaque propriété se garde toujours**, par attribut ou type : sous le plancher
  (les pièces qui la portent le mieux), et même quand leur principale la contredit. Le meilleur
  DEF prop d'un compte réel, 16 % sur une principale PV, partait sinon en vente — avec 21 autres
  meilleurs de leur cible.

## La cohérence

Les lignes qui servent **le même rôle**, chacune rapportée à son plafond (`ARTIFACT_SUB_MAX`), en % sur
l'échelle de l'efficience (100 % : excellent ; quatre lignes au plafond, toutes améliorées : 250 %).

- ⚠️ **Huit rôles, pas trois familles** : multi-coups, nuker, bruiser (multi-coups sur PV ou DEF, qui
  encaisse aussi), tank, soigneur, débuffeur, buffeur, poseur de bombes. Soins, dégâts proportionnels, dégâts crit et effet de buff d'ATQ servent chacun
  « un monstre », jamais le même : un artéfact qui les porte n'a aucune cohérence.
- ⚠️ **Le multi-coups est cohérent par lui-même** : les quatre lignes proportionnelles (PV, ATQ, DEF,
  VIT) vont dans le même accumulateur de dégâts bruts, ajoutés à chaque coup, quelle que soit la
  principale ([feat-artefacts-et-degats-bruts.md](../degats-reels/feat-artefacts-et-degats-bruts.md)).
  Deux lignes ou plus se cumulent ; la principale qui en nourrit une (PV avec PV prop) ajoute 10 %.
  Le crit et les dégâts élémentaires n'en sont pas : ils ne touchent pas les dégâts bruts.
- ⚠️ **Les lignes de dégâts servent tout monstre qui frappe, bruiser compris** : crits de
  compétence, crit mono-cible, dégâts proportionnels à l'ATQ. Cas relevé : crit S3/4, ATQ prop,
  crit S1, crit mono-cible sur une principale PV — un artéfact de bruiser, ses quatre lignes comptent.
- ⚠️ **Le poseur de bombes** : dégâts de bombe, précision S2 et S3. La bombe est un effet nuisible
  posé par la S2 ou la S3 — aucun monstre ne la pose en S1 : la précision S1 n'en est pas. Ses dégâts
  suivent l'ATQ de qui la pose, d'où la principale ATQ attendue.
- ⚠️ **Soins et précision d'une compétence vont ensemble** : un support qui soigne et pose des effets
  (Arella : soins S3 et précision S3) porte un artéfact de support cohérent.
- ⚠️ **Une principale qui ne va pas avec les lignes coûte 5 points** (`PENALITE_PRINCIPALE`), et
  ses lignes comptent quand même : ATQ sur un tank, ou une ligne proportionnelle **seule** que la
  principale contredit (DEF prop seule sur une principale ATQ). Dès deux lignes proportionnelles,
  rien n'est contredit ; la VIT ne l'est jamais. Le survol du rang de la ligne le dit.
- **Un type qui exclut le rôle** compte pour 60 % (un nuker porte un artéfact d'Attaque, presque
  jamais un de Support).
- **Une ligne restée à son proc initial compte pour moitié** : des procs bas ne font pas une pièce.
- Une ligne améliorée au moins une fois, ou déjà à mi-plafond, compte comme utile.

⚠️ **C'est le seul endroit où des propriétés s'additionnent**, et seulement entre lignes du même
rôle : deux propriétés n'ont pas d'échelle commune ([feat-calcul-artefacts.md](feat-calcul-artefacts.md)).
Le seuil « peu cohérent » est celui du compte : la cohérence médiane du groupe (sorte, cible,
principale).

## La vue

- Les trois verdicts comptés, et leur part du stock ; la profondeur (`Segmented`) et ce que fait le tri.
- La liste d'un verdict à la fois (`Segmented`, retenu) : **à vendre** du moins cohérent au plus
  cohérent ; **à voir** les pièces utilisées que le tri jetterait d'abord, puis du moins cohérent ;
  **à garder** du meilleur score. Soixante par page.
- Chaque tuile est celle de la Liste : au bout de chaque ligne, son rang (la plus montée en gras ; au
  survol d'une ligne contredite, la pénalité) ; au pied, le verdict, la raison et la cohérence avec
  son rôle.

## Mesuré

Sur un inventaire réel de 2 160 artéfacts, dont 583 portés et 196 dans un preset RTA, en un peu plus
de 0,1 s. Entre parenthèses, les pièces utilisées que le tri vendrait sinon, comptées dans « à voir » :

| Profondeur | À garder | À voir | À vendre |
| --- | --- | --- | --- |
| Serrée | 1 638 | 310 (109) | 212 |
| Normale | 1 693 | 283 (100) | 184 |
| Large | 1 799 | 231 (85) | 130 |

Seuils du compte, en profondeur normale, selon l'attribut ou le type et la principale : réductions
de l'Eau ≥ 16 à 22 %, dégâts proportionnels à la VIT ≥ 103 à 137, soins S3 du type Support ≥ 17 à
20 %, précision S2 du type Support ≥ 19 à 21 %.

## Limites

- **Aucune donnée d'usage** (RTA, PvE) : la profondeur suit le nombre de 5★ naturels, pas ce qui se
  joue.
- Un artéfact **pas encore monté** est jugé sur ce qu'il porte aujourd'hui.
- Les profondeurs sont calibrées sur **un seul** compte avancé : à confirmer sur d'autres
  compositions (un compte surtout PvE, par exemple).
