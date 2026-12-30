# Mon compte — Tri des artéfacts (`#/compte/artefacts/tri`)

Partie de [Mon compte](README.md). Quels artéfacts **garder**, lesquels **voir**, lesquels
**vendre**, pour n'importe quel compte, d'après son stock, ses monstres et ce qu'il joue, sans aucun
réglage. Calcul pur dans [triArtefacts.ts](../../../src/lib/triArtefacts.ts) (testé par
`tri-artefacts`), vue [ArtifactsTri.tsx](../../../src/components/account/ArtifactsTri.tsx), choix du
joueur dans [useChoixTri.ts](../../../src/hooks/useChoixTri.ts).

Le but : ne garder que les meilleurs, autant que ce qui est joué, sans réserve. Les seuils viennent
du stock : une **échelle** garde les N meilleurs artéfacts d'une propriété, et la valeur du N-ième
**est** le seuil du compte.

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
- **Autres rôles** : une principale qui ne convient pas au rôle, ou qui contredit une ligne
  proportionnelle seule, coûte 5 points (`PENALITE_PRINCIPALE`) ; un type d'artéfact qui exclut le
  rôle compte pour 60 %.
- Une ligne restée à son proc initial compte pour moitié.

### 2. Le potentiel

Une pièce **jamais convertie** (hors intangible) est comparée sur ce qu'elle peut devenir : chaque
ligne est remplacée tour à tour par chaque propriété possible, à **25 % du plafond**
(`PART_CONVERSION`, médiane mesurée sur 314 conversions réelles, sans amélioration). Le potentiel est
la meilleure cohérence obtenue. Il sert à la médiane des groupes, au départage, au choix des lignes
utiles, à « qui peut s'en servir » et au multi-coups. Les rangs et les échelles comparent les valeurs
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

**Toutes les stats comptent**, et une stat moins jouée en garde moins. Elle est « moins jouée » sous
3 pièces jouées sur tout le compte (`JOUEES_POUR_LE_MINIMUM`), ou, avec la référence, absente de la
table. Les élémentaires gardent leur profondeur fixe. Entre deux conversions aussi cohérentes, la
propriété la plus jouée est proposée.

### 4. Les échelles

Une par sorte, cible (attribut ou type), principale et propriété. Un intangible concourt dans tous
les groupes de sa sorte.

- **Profondeur** : `max(3, compte joué)` par cible et propriété (`MINIMUM_ECHELLE`), sans réserve,
  partagée entre les principales selon leur part des porteurs (au moins 1 chacune).
- **Stats moins jouées** : `max(1, compte joué)` par cible, une seule échelle toutes principales
  confondues (`MINIMUM_PEU_JOUEE`).
- **Élémentaires** (dégâts infligés à un élément ou reçus de lui) : les 5 meilleurs par attribut du
  porteur et par propriété, toutes principales confondues (`PROFONDEUR_ELEMENTAIRE`).
- **Plancher** : seules les lignes à la moitié du plafond au moins entrent (`PLANCHER_ECHELLE`). Si
  aucune ne l'atteint, les 3 meilleures restent possibles.
- **Meilleurs du compte** : les 3 meilleurs de chaque propriété et principale, toutes cibles
  confondues (`MEILLEURS_DU_COMPTE`), hors élémentaires et intangibles. Stat moins jouée : un seul,
  toutes principales confondues (`MEILLEURS_PEU_JOUEE`).

### 5. Le verdict, dans l'ordre

1. **Intangible** : gardé, jamais vendu.
2. **Échelle ou meilleur du compte** : gardé.
3. **Quad** (quatre améliorations sur une ligne) : gardé.
4. **Multi-coups** : deux lignes proportionnelles (la seconde pouvant venir d'une conversion quand la
   première est solide), et moins de pièces du même groupe font mieux sur toutes que
   `max(4, multi-coups joués)` (`MINIMUM_MULTI`) : gardé.
5. **À vendre** si : 6 pièces du même groupe le battent sur toutes ses lignes améliorées
   (`BATTU_PAR`) ; ou moins de deux lignes solides vont ensemble ; ou son potentiel est sous la
   médiane de son groupe (sorte, cible, principale) ; ou aucun monstre ne se sert de deux lignes.
6. Sinon **à voir**, avec jusqu'à trois monstres qui peuvent s'en servir, la box d'abord.

Une ligne « solide » est améliorée, convertie, ou à mi-plafond. La règle « aucun monstre » attend
l'index des compétences.

### 6. Les rattrapages

- Vendue, jamais convertie, avec une ligne proportionnelle montée (2 améliorations ou mi-plafond) et
  une autre ligne à céder : **gardée** (« À roll »).
- Vendue, pas au +15, deux lignes d'un même rôle : **à voir**.
- Non gardée, à la valeur du seuil d'une échelle sur une ligne forte sans y avoir de place : **à
  voir** (« Ex æquo »).

## Le rang de chaque ligne

Comme dans le jeu : la place de la ligne parmi les artéfacts de même sorte, même attribut ou type et
**même principale** qui ont la propriété, lignes élémentaires comprises. Des ex æquo partagent leur
rang ; un intangible se classe dans toute sa sorte. Ce n'est pas la place dans l'échelle quand
celle-ci confond les principales (élémentaires, stats moins jouées) : la raison « ligne la plus
montée » donne alors le rang de l'échelle et le dit (« toutes principales confondues »).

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
- Au bout de chaque ligne de la tuile : « 4e / 16 », en gras dans les cinq premiers ; le groupe en
  entier au survol et pour un lecteur d'écran.
- Au pied de la tuile : verdict, emplacement (« Dans une équipe », « Dans un preset RTA », « Porté »),
  cohérence et rôle (« N % une fois roll » si le potentiel est plus haut), la raison en une phrase, qui
  annonce le roll quand c'est lui qui décide.

## Choix à confirmer

- 5 élémentaires par attribut du porteur.
- Principales comparées séparément, sauf pour les élémentaires.
- À égalité, la pièce convertie passe devant.
- Table de référence mise à l'échelle du nombre de monstres 6★.
- **À vérifier en jeu** : une pièce déjà convertie peut-elle l'être à nouveau ? Le tri suppose que non.

## Limites

- « Ce qui est joué » vient des équipes et presets de l'export et de l'app, pas d'un historique de
  combats.
- Un artéfact pas encore monté est jugé sur ce qu'il porte aujourd'hui.
- La référence et la part d'une conversion sont mesurées, pas déduites : à confirmer sur d'autres
  comptes.
