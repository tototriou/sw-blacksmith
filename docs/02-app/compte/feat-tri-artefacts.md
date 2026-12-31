# Mon compte — Tri des artéfacts (`#/compte/artefacts/tri`)

Partie de [Mon compte](README.md). Quels artéfacts **garder**, lesquels **voir**, lesquels
**vendre**, pour n'importe quel compte, d'après son stock, ses monstres et ce qu'il joue, sans aucun
réglage. Calcul pur dans [triArtefacts.ts](../../../src/lib/triArtefacts.ts) (testé par
`tri-artefacts`), vue [ArtifactsTri.tsx](../../../src/components/account/ArtifactsTri.tsx), choix du
joueur dans [useChoixTri.ts](../../../src/hooks/useChoixTri.ts).

Le but : garder les 3 meilleurs de chaque propriété dont la ligne a 3 procs ou est convertie, puis
autant que ce qui est joué, sans réserve.
Les seuils viennent du stock : une **échelle** garde les meilleurs artéfacts d'une propriété, et la
valeur du dernier gardé **est** le seuil du compte.

## Entrées

`trierArtefacts(artifacts, { monstres, box, competences, utilises })` :

- `monstres` : tous les monstres du jeu ; `box` : ceux du compte ;
- `competences` : l'index des compétences, pour dire qui peut se servir d'une pièce ;
- `utilises` : les artéfacts des équipes (`equipe`), des presets RTA (`rta`) et portés (`portes`).

`equipe` et `rta` forment les pièces **jouées**. Aucune n'est protégée : l'équipement automatique en
pose beaucoup. `ou` dit seulement où est la pièce.

- **Équipes** (`artefactsDesEquipes`) : decks d'arène de l'export, decks enregistrés, sièges défense
  et offense, « Mes équipes ». Sans runes ni artéfacts réglés, un monstre joue ce que porte son
  exemplaire de la box (`unitId`). `App.tsx` rassemble les membres, `AccountPage` les traduit.
- **Presets RTA** (`parseArtefactsRta`) : conservés avec le compte (`artefactsRta`, facultatif). Un
  compte enregistré sans ce champ le dit et demande de réimporter.
- **Portés** (`artefactsPortes`) : la box importée ; seul un 6★ porte un artéfact.

## L'algorithme, étape par étape

### 1. La cohérence d'une pièce

Pour chaque rôle, la somme des lignes qui le servent, chacune rapportée à son plafond
(`ARTIFACT_SUB_MAX`), à l'échelle de l'efficience (100 % : excellent). La cohérence de la pièce est
celle de son meilleur rôle. C'est le seul endroit où des propriétés s'additionnent
([feat-calcul-artefacts.md](feat-calcul-artefacts.md)).

- **Rôles** (`ROLES_DE`) : multi-coups, nuker, bruiser, tank, soigneur, débuffeur, buffeur, poseur de
  bombes.
- **Multi-coups** : au moins deux lignes proportionnelles (PV, ATQ, DEF, VIT). Elles s'ajoutent à
  chaque coup ([feat-artefacts-et-degats-bruts.md](../degats-reels/feat-artefacts-et-degats-bruts.md)) ;
  la principale qui en nourrit une ajoute 10 %.
- **Infligés et reçus du même élément** : « dégâts infligés à X » et « reçus de X » font un artéfact
  pour se battre contre X ; chez le nuker, la ligne reçue compte alors comme utile.
- **Autres rôles** : une principale qui ne convient pas au rôle, ou qui contredit une ligne
  proportionnelle seule, coûte 5 points (`PENALITE_PRINCIPALE`) ; un type d'artéfact qui exclut le
  rôle compte pour 60 %.
- L'effet d'augmentation de VIT (206) ne sert le nuker qu'à côté d'une ligne de dégâts améliorée de
  ce rôle : seul, il ne fait pas un nuker.
- Une ligne sans amélioration compte pour moitié.

### 2. Le potentiel

Une pièce **jamais convertie** (hors intangible) est comparée sur ce qu'elle peut devenir.

- **On ne roll jamais une ligne qui a reçu une amélioration** : seule une ligne à 0 se remplace, celle
  qui sert le moins à cohérence égale. Toutes les lignes améliorées : aucun potentiel.
- **Ce qu'on cherche** (`CODES_AU_ROLL`) : les dégâts proportionnels (218 à 221) ; pour un nuker
  seulement, l'effet d'augmentation de VIT (206, pour jouer calé derrière un buff de VIT), les dégâts
  crit mono-cible (224), de compétence (400, 401, 410, 411), selon les PV d'en face (222, 223) et les
  dégâts infligés à un élément (300 à 304). Rien d'autre : hors nuker, seule une proportionnelle
  vient (multi-coups, ou bruiser et tank qu'elle sert) ; un rôle qu'aucune ne sert n'a pas de
  potentiel. À cohérence égale : proportionnels, puis VIT, puis le reste.

Chaque ligne remplaçable est remplacée tour à tour par chaque propriété cherchée, à **25 % du plafond**
(`PART_CONVERSION`, médiane mesurée sur 314 conversions réelles, sans amélioration). Le potentiel est
la meilleure cohérence obtenue. Il sert à la médiane des groupes, au départage, au choix des lignes
utiles, à « qui peut s'en servir » et au multi-coups.

**Une conversion ne change pas ce qu'est la pièce** : hors multi-coups, la ligne la plus montée (le
plus d'améliorations ; à égalité, au moins l'une d'elles) doit servir le rôle visé. Ici, une ligne de
dégâts de bombe ne sert que le poseur de bombes : une bombe à trois améliorations ne devient pas un
artéfact de nuker par un roll. Sans aucune amélioration, rien n'est exigé. Les rangs et les échelles comparent les valeurs
réelles.

**Départage des ex æquo** : potentiel (au point près), puis la pièce déjà convertie, puis le score.

### 3. Ce que le compte joue

Une ligne jouée compte si elle est montée ou convertie, sur une pièce dont au moins deux lignes
servent un même rôle : cela écarte l'équipement automatique. On compte par sorte, attribut ou type,
et propriété ; les multi-coups, par sorte, cible et principale.

**Compte sans équipes** : sous 30 pièces jouées (`PIECES_JOUEES_MINIMUM`), une table de référence
prend le relais (`REFERENCE_JOUEES`, pièces jouées par propriété sur un compte de 751 monstres 6★,
`REFERENCE_MULTI` pour les multi-coups), divisée entre les cibles (4 types au-delà du code 400, 9
sinon) et mise à l'échelle de la box (au plus 1 ; 1 sans box).

Entre deux conversions aussi cohérentes de la même famille, la propriété la plus jouée est proposée.

### 4. Les échelles

Une par sorte, cible (attribut ou type), principale et propriété. Les intangibles n'y prennent pas de
place : chacun est jugé contre les pièces du groupe, sans bouger leurs places ni leur seuil.

- **Top 3** (`PLACES_TOUJOURS`) : les 3 meilleurs de chaque propriété dans chaque groupe sont gardés,
  jouée ou non, élémentaire comprise, si la ligne a au moins 3 procs supplémentaires
  (`PROCS_DU_TOP`) ou est convertie. Les ex æquo de la 3e valeur en sont : sont du top 3 toutes les
  pièces que moins de 3 pièces du groupe dépassent strictement. Cette protection passe avant tout
  motif de vente. La raison : sur un lot de 180 artéfacts neufs, le joueur n'a gardé que des pièces
  avec une ligne à 3 procs.
- **Top 3 sans ces procs** : la pièce suit la règle des places ci-dessous, sans le plancher de 3 ;
  non gardée, sa carte le dit.
- **Les places**, au-delà du top 3 comme pour lui sans ses procs, viennent de ce qui est joué dans
  la cible, partagé entre les principales selon leur part des porteurs. Une ligne n'y a droit que si elle atteint la moitié de son plafond
  (`PLANCHER_ECHELLE`) et **75 % de la valeur de la 3e** (`PART_DE_LA_TROISIEME`).
- **Élémentaires** : en plus du top 3 par principale, une échelle commune aux trois principales, de
  5 places par attribut (`PROFONDEUR_ELEMENTAIRE`), aux mêmes conditions. Une élémentaire n'a pas de places
  jouées : sans ses procs, seule cette échelle commune la garde.

### 5. Le verdict, dans l'ordre

1. **Échelle** : gardé.
2. **Quad** (quatre améliorations sur une ligne) : gardé.
3. **Multi-coups**. Chaque groupe (sorte, cible, principale) est classé sur la somme des parts de
   plafond des lignes proportionnelles, plus 25 % pour la ligne qu'une conversion peut ajouter. Une
   pièce à une seule ligne ne concourt que jamais convertie et à la moitié du plafond. Les
   `max(4, ceil(1,5 × multi-coups joués du groupe))` premiers sont gardés (`MINIMUM_MULTI`,
   `FACTEUR_MULTI`). Au-delà, une pièce qui a **déjà deux lignes** est à vendre, sans rattrapage.
4. **À vendre** si : 6 pièces du même groupe le battent sur toutes ses lignes améliorées
   (`BATTU_PAR`) ; ou moins de deux lignes solides vont ensemble ; ou son potentiel est sous la
   médiane de son groupe ; ou aucun monstre ne se sert de deux lignes.
5. Sinon **à voir**, avec jusqu'à trois monstres qui peuvent s'en servir, la box d'abord.

Un **intangible** se pose sur n'importe quel monstre : il suit les mêmes règles dans chaque attribut
ou type de sa sorte, et prend le verdict du plus favorable. La raison et les rangs de sa carte sont
ceux de ce groupe, comptés contre les seules pièces normales. Il ne se convertit pas.

Une ligne « solide » est améliorée, convertie, ou à mi-plafond. La règle « aucun monstre » attend
l'index des compétences.

### 6. Les rattrapages

- Vendue, jamais convertie, avec une ligne proportionnelle à **la moitié de son plafond** au moins
  (`PART_A_CONVERTIR`) et une autre ligne sans amélioration à céder : **gardée** (« À roll »).
- Vendue, pas au +15, deux lignes d'un même rôle : **à voir**.
- Non gardée, à la valeur du seuil d'une échelle sur une ligne forte, faute de place (pas de procs) : **à
  voir** (ex æquo).

## Le rang de chaque ligne

Comme dans le jeu : la place de la ligne parmi les artéfacts de même sorte, même attribut ou type et
**même principale** qui ont la propriété, lignes élémentaires comprises. Des ex æquo partagent leur
rang ; un intangible se classe dans le groupe où il est jugé. Ce n'est pas la place dans l'échelle quand
celle-ci confond les principales (élémentaires) : le rang affiché est alors celui de l'échelle commune,
sans phrase qui le précise.

## Les cas limites, tranchés par le joueur

Une pièce « à voir » a les boutons **Garder** et **Vendre**, une pièce « à vendre » a **Garder**. Le
choix prime sur le calcul (« Ton choix ») et s'annule (« Annuler »). La carte reste à sa place : elle
ne change de liste qu'au changement de verdict ou de page ; les compteurs suivent tout de suite.

Les choix (`{ [id]: 'garder' | 'vendre' }`, clé `swblacksmith-tri-artefacts`) sont une donnée de
l'utilisateur : conservés avec son accord, effacés par la purge, inclus dans les sessions. Un choix
sur une pièce disparue est ignoré.

## La vue

- Les trois verdicts comptés, et leur part du stock.
- Une liste à la fois (`Segmented`, retenu, « à vendre » par défaut), 60 par page. **À vendre** : les
  pièces libres, puis les portées, puis celles d'une équipe ou du RTA, du moins utile au plus utile ;
  **à voir** : du moins cohérent ; **à garder** : du meilleur score.
- En tête, une phrase dit à quoi correspond le rang.
- Les lignes restent dans l'ordre de l'export, celui du jeu. Les procs comptent les améliorations,
  sans la valeur de départ (« sans proc »).
- Au bout de chaque ligne de la tuile : « 4e / 16 », en gras dans les cinq premiers ; le groupe en
  entier au survol et pour un lecteur d'écran.
- La ligne convertie porte l'étiquette « Roll » (« Rerolled »), en plus du nombre d'améliorations.
- Au pied de la tuile : verdict, emplacement (« Dans une équipe », « Dans un preset RTA », « Porté »),
  « Jamais roll » (« Never rerolled ») si aucune ligne n'est convertie,
  cohérence et rôle (« N % une fois roll » si le potentiel est plus haut). **Pas de phrase de raison** :
  la cohérence seule est dite sur la carte ; le verdict et la raison restent dans le calcul et les tests
  (`data-raison` porte le type de la première raison).

## Les ventes en direct

Application de bureau : l'interrupteur « Direct » est en tête de la rangée du sélecteur de verdict, à gauche (au doigt, sur sa propre ligne au-dessus)
([feat-swex-direct.md](../bureau/feat-swex-direct.md)). Activé, une pièce vendue en jeu :

- reste **à sa place** dans la liste ouverte, estompée, « Vendu », sans boutons, jusqu'au changement
  de verdict ou de page ; l'ordre affiché se fige jusque-là, verdicts, rangs et compteurs suivent ;
- compte dans « N vendus en direct », en tête, depuis l'ouverture de l'application. Il n'y a pas de
  liste « Vendus » : la pièce vendue reste dans la liste de son verdict, comme ci-dessus.

Un état mémorisé « vendus » (ancienne liste) retombe sur « vendre ».

Une vente est une disparition entre deux états successifs du même compte
([ventesDirect.ts](../../../src/lib/ventesDirect.ts)) : un import, l'activation, la coupure, une
nouvelle connexion ou un autre compte n'en marquent aucune. Une vente faite entre-temps n'est donc pas
comptée. Le moteur du plugin ne retire un artéfact que sur une vente (`SellArtifacts`). Une pièce de
retour dans le compte n'est plus vendue ; un autre compte efface la liste. « Direct » coupé, rien ne
s'affiche. Rien n'est enregistré.

## Choix à confirmer

- Multi-coups : facteur 1,5 sur ceux qui sont joués (environ 200 pièces sur le compte de test).
- Au-delà du 3e, 75 % de la valeur de la 3e.
- 5 élémentaires par attribut du porteur.
- À égalité, la pièce convertie passe devant.
- Table de référence mise à l'échelle du nombre de monstres 6★.
- **À vérifier en jeu** : une pièce déjà convertie peut-elle l'être à nouveau ? Le tri suppose que non.

## Limites

- « Ce qui est joué » vient des équipes et presets de l'export et de l'app, pas d'un historique de
  combats.
- Un artéfact pas encore monté est jugé sur ce qu'il porte aujourd'hui.
- La référence et la part d'une conversion sont mesurées, pas déduites : à confirmer sur d'autres
  comptes.

## Pistes

- Une liste des artéfacts qui gagneraient le plus à être roll (demandée par le joueur, pour plus tard).
