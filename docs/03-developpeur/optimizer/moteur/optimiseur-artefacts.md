# Optimiseur d'artéfacts — éligibilité, lignes et moteur

Voir aussi : artefacts.md, ../../../02-app/optimizer/ (ecran/artefacts.md, ecran/meilleurs-artefacts-offensifs.md, ecran/sous-proprietes-verrouillees.md), ../invariants/README.md, ../../../02-app/degats-reels/ (feat-artefacts-et-degats-bruts.md, feat-artefacts-critique-et-element.md).

Code : `src/lib/artifactOptim.ts` (le moteur), `src/lib/artifacts.ts`
(éligibilité, plafonds des lignes), `src/lib/artifactFiche.ts` (paramètres
et évaluateurs construits pour l'écran et le CLI de l'Optimizer),
`scripts/artifact-search.ts` (script CLI). Ce fichier dit comment la
meilleure paire d'artéfacts est choisie pour un build donné. Quand ce choix
a lieu pendant une recherche de runes, et pourquoi la paire n'est pas figée
avant elle :
[artefacts.md § Le choix des artéfacts — un second problème, séparé](artefacts.md).
Ce que chaque ligne fait au calcul des dégâts lui-même : les fichiers de
`../../../02-app/degats-reels/` cités dans la section des lignes.

## Le build est fixe, les artéfacts se posent ensuite

- Le moteur ne cherche jamais runes et artéfacts ensemble : il reçoit un
  build figé et choisit la paire pour ce build. Un artéfact **amplifie** un
  build, il n'en déplace pas la cible : une ligne « Dgts supp. en prop. de
  DEF » récolte la DEF que le build possède déjà, elle ne justifie pas d'aller
  en chercher. Un monstre qui vise ATQ et Dgts CRIT sur son sort les vise
  avec ou sans cette ligne.
- D'où une règle de la recherche de runes : les lignes 218–221 n'entrent pas
  dans `damageRelevantStats`, qui oriente la rétention. Les y mettre ferait
  chercher de la DEF à un monstre qui n'en a que faire. ⚠️ La dominance des
  runes, élagage sûr, ne remplace en revanche jamais un set formable, dont
  ceux qui nourrissent ces lignes :
  [elagages.md § Élagages sûrs](elagages.md).
- Le cas où l'optimiseur sert le plus est un monstre dont l'objectif premier
  n'est **pas** les dégâts (tank, support) : son build est déjà figé par un
  autre objectif, et les lignes 218–221 convertissent ses PV, sa DEF ou sa
  VIT en dégâts. Poser les artéfacts après les runes y est le modèle exact,
  pas un compromis — d'où le bloc « Meilleurs artéfacts offensifs pour ce
  build », valable pour tous les objectifs
  ([optimiseur-artefacts.md § Deux usages : un build donné, ou les builds d'une recherche](optimiseur-artefacts.md)).
- Ne pas réunir runes et artéfacts en une recherche jointe : l'espace se
  multiplierait alors qu'un artéfact ne change pas les stats qu'un build
  doit viser.

## Éligibilité et contrainte de paire

- Un monstre porte au plus un artéfact de chaque sorte, et chacun doit lui
  correspondre : l'**Attribut** suit son élément, le **Type** son archétype
  (`artifactFitsMonster`, `eligibleArtifacts`). Règle du jeu, côté compte :
  [02-app/compte/feat-calcul-artefacts.md § 4 bis. Éligibilité — quel monstre peut porter quel artéfact](../../../02-app/compte/feat-calcul-artefacts.md#4-bis-éligibilité--quel-monstre-peut-porter-quel-artéfact).
- Un archétype absent ou `null` (monstre de matériau, liste de monstres
  antérieure au champ) n'est éligible à **aucun** artéfact de Type : ne rien
  proposer se voit, proposer une pièce inéquipable non.
- L'**intangible** est un joker : éligible dans les deux sortes et sur tout
  monstre, testé avant l'élément ou l'archétype, dont ses champs n'ont pas de
  sens. Mais **un seul** par monstre : `artifactPairAllowed` refuse la paire
  de deux intangibles. L'emplacement vide (`null`) est toujours permis.
- ⚠️ C'est la **seule** règle qui relie les deux emplacements, et elle rend
  faux le raccourci « filtrer chaque emplacement, puis prendre le meilleur de
  chaque côté » : chaque pièce peut être éligible et la paire interdite. Un
  choix glouton réparé après coup ne retombe pas non plus sur l'optimum. Cas
  écrit dans `tests/artefact-optim.test.ts` : un joker à 50 de chaque côté,
  le meilleur attribut ordinaire à 25 et le meilleur type ordinaire à 12 —
  garder le joker côté Type donne 75, l'inverse 62.
- `'equipped'` vérifie l'éligibilité quand même (`candidatsParSorte`) : une
  pièce portée qui ne correspond plus au monstre (donnée ancienne, import)
  laisse l'emplacement vide plutôt que de proposer une paire inéquipable.
- Ni meet-in-the-middle, ni compartiments, ni plafond de rétention : deux
  emplacements, une seule contrainte croisée, aucun bonus de set entre
  artéfacts. Une fois l'éligibilité appliquée, une double boucle exhaustive
  est exacte et reste peu coûteuse.

## Ce que chaque ligne fait pour le moteur

Libellés : `ARTIFACT_SUB` (effects.ts), ceux du jeu. Plafond d'une ligne sur
UNE pièce : `ARTIFACT_SUB_MAX` (artifacts.ts), le meilleur proc de la ligne
multiplié par cinq procs. Le calcul de dégâts ne lit que les codes que
`artifactDamageProfile` (damage.ts) range dans un `ArtifactDamageProfile` ;
tout autre code vaut 0 aux dégâts.

| Codes | Champ du profil | Effet au calcul | Détail |
| --- | --- | --- | --- |
| 218–221 | `brutPctPv`, `brutPctAtk`, `brutPctDef`, `brutPctVit` | dégâts BRUTS, ni critiques ni mitigés, à chaque coup, proportionnels à une stat du monstre | [02-app/degats-reels/feat-artefacts-et-degats-bruts.md § Dégâts supplémentaires proportionnels à une stat (218-221)](../../../02-app/degats-reels/feat-artefacts-et-degats-bruts.md#dégâts-supplémentaires-proportionnels-à-une-stat-218-221) |
| 204, 205, 206, 226 | `ampliAtkPct`, `ampliDefPct`, `ampliVitPct` | magnitude d'un buff ATQ, DEF ou VIT déjà actif ; 226 compte pour ATQ et DEF | [02-app/degats-reels/feat-artefacts-et-degats-bruts.md § Amplification de buff par artéfact — ATQ, DEF, VIT](../../../02-app/degats-reels/feat-artefacts-et-degats-bruts.md#amplification-de-buff-par-artéfact--atq-def-vit) |
| 222, 223 | `cdPointsPvCibleHauts`, `cdPointsPvCibleBas` | points de Dgts CRIT, interpolation linéaire pure sur les PV restants de la cible : 222 plein à 100 % des PV, 223 plein à 0 %, sans palier ni seuil | [02-app/degats-reels/feat-artefacts-critique-et-element.md § Dgts CRIT qui VARIENT d'un coup à l'autre (411, 222, 223)](../../../02-app/degats-reels/feat-artefacts-critique-et-element.md#dgts-crit-qui-varient-dun-coup-à-lautre-411-222-223) |
| 411 | `cdPointsPremiereAttaque` | points de Dgts CRIT sur le premier coup seulement | même section |
| 400–403, 410 | `cdPointsParSlot` | points de Dgts CRIT sur le sort du slot visé ; 410 compte en entier pour les slots 3 et 4 | [02-app/degats-reels/feat-artefacts-critique-et-element.md § Dgts CRIT conditionnels au SORT (400-403, 410, 224)](../../../02-app/degats-reels/feat-artefacts-critique-et-element.md#dgts-crit-conditionnels-au-sort-400-403-410-224) |
| 224 | `cdPointsMonoCible` | points de Dgts CRIT sur un sort, ou un groupe de coups, mono-cible | même section |
| 210 | `degatsBombePct` | majoration propre aux bombes | [02-app/degats-reels/feat-artefacts-critique-et-element.md § Dégâts de bombe (210)](../../../02-app/degats-reels/feat-artefacts-critique-et-element.md#dégâts-de-bombe-210) |
| 300–304 | `degatsElementPct` | dégâts infligés à un élément, selon l'élément visé | [optimiseur-artefacts.md § Focus élémentaire](optimiseur-artefacts.md) |
| 209, 225 | `degatsAttaqueConjointePct` | dégâts infligés en plus, dans le terme DMG%, sur une attaque conjointe seulement (`contexteAttaqueConjointe`) ; 0 sur tout autre sort | [02-app/degats-reels/feat-attaques-conjointes.md § Ce que change une attaque conjointe](../../../02-app/degats-reels/feat-attaques-conjointes.md#ce-que-change-une-attaque-conjointe) |

- **Hors modèle : 208** (contre-attaque). L'application ne modélise aucune
  contre-attaque : la ligne vaut 0 aux dégâts, et 225 ne compte que pour sa
  part d'attaque conjointe. Ne pas la présenter comme « à venir », ni lui
  inventer un déclencheur saisi à la main, entrée de plus pour une mécanique
  que le reste de l'outil ignore.
- **209 et 225 n'entrent dans le choix qu'à travers le calcul** : sur une
  attaque conjointe, la sonde de pertinence les trouve croissantes et la
  dominance les compare ; sur un sort non conjoint, elles ne bougent pas le
  score et ne pèsent sur rien. Le test différentiel
  `testAttaquesConjointesChoixArtefacts` (`tests/degats-attaques-conjointes.test.ts`)
  compare le choix à l'énumération exhaustive des paires dans les deux cas.
- **Ignorées : 203, 207, 211, 212, 213.** Sans fourchette de proc connue
  (absentes de `PROC`, artifacts.ts), elles n'ont ni plafond
  (`plafondLigne` rend 0, une ligne verrouillée ne peut donc pas les exiger)
  ni sonde de pertinence, et valent 0. Elles sont décrites comme des
  propriétés que le jeu ne fait plus obtenir ; aucun relevé ne l'atteste
  ici, et le code ne s'appuie que sur l'absence de fourchette. Côté compte :
  [02-app/compte/feat-calcul-artefacts.md](../../../02-app/compte/feat-calcul-artefacts.md),
  « Cinq propriétés n'ont PAS de plafond ».
- Les autres codes (200–202, 214–217, 305–309, 404–409) n'entrent pas dans le
  profil et valent 0 au score de dégâts ; ils gardent un plafond et restent
  verrouillables.
- Le moteur ne lit **jamais** cette table pour décider qu'une ligne compte :
  il le sonde contre le vrai calcul
  ([optimiseur-artefacts.md § Pré-filtrage exact — pertinence, obligation, dominance](optimiseur-artefacts.md)).
  Les termes de dégâts que ces lignes exigent (accumulateur brut par coup
  hors `horsCoup`, terme de Dgts CRIT affine sur les PV de la cible, premier
  coup distingué) sont décrits avec le calcul, dans les sections de
  `../../../02-app/degats-reels/` que cite le tableau.

## Focus élémentaire

- `DamageSetup.enemyElement` décrit la cible. Un élément visé : les lignes
  300–304 de cet élément comptent pleinement, et l'artéfact d'attribut se
  choisit largement sur elles. `null` (« Ignorer », le défaut) : elles valent
  0 (`artifactElementBonusPct`), et l'artéfact d'attribut se choisit sur ses
  autres lignes, typiquement 204 ou 226.
- C'est un paramètre du **calcul de dégâts**, pas de la recherche : il ne
  coûte rien au moteur. La sonde de pertinence le suit d'elle-même — une
  ligne d'un autre élément, ou toute ligne 300–304 quand l'élément est
  ignoré, ne fait pas bouger le score et n'est pas une dimension de la
  dominance.
- Porté par la recette (`OptimizerRecipe.damageSetup`), validé à l'import
  (`optimizerRecipe.ts`) ; `--element` au script CLI. Le contrôle est
  toujours affiché, il décrit l'adversaire :
  [02-app/degats-reels/feat-artefacts-critique-et-element.md § Dégâts infligés par élément (300-304) — et le choix de la cible](../../../02-app/degats-reels/feat-artefacts-critique-et-element.md#dégâts-infligés-par-élément-300-304--et-le-choix-de-la-cible).
- Ces lignes vivent dans le terme DMG% de la formule, la Marque dans les
  Réductions : les deux se multiplient, elles ne s'additionnent pas. Ni sur
  une bombe, ni sur le bucket Additionnel. Détail et provenance dans le même
  fichier de `../../../02-app/degats-reels/`.

## Le moteur — double boucle exhaustive

`chercherPaires` (artifactOptim.ts) choisit la paire ; les fonctions
voisines lisent la même vue des candidats. Aucune heuristique : le balayage
exhaustif est sa propre référence, et la justesse ne peut se perdre qu'à un
endroit — quels candidats entrent dans la boucle.

### Les candidats d'un emplacement

`candidatsParSorte(params, kind)` part du choix de principale de la sorte
(`principaleParSorte`, `ChoixPrincipale` ; une sorte absente vaut
`'libre'`) :

- `'equipped'` — la seule pièce portée (`equipes`), si elle est éligible,
  sinon l'emplacement vide ; rien n'est cherché ;
- `'libre'` — tous les artéfacts éligibles de la sorte ;
- `100`, `101`, `102` — les éligibles dont la principale est PV, ATQ ou DEF :
  un **filtre** de l'inventaire possédé, jamais une pièce fabriquée ; sans
  aucune, l'emplacement reste vide ;
- toujours, en tête, `null` : l'emplacement vide est une option, et la seule
  quand rien n'est éligible — sans elle, un monstre sans artéfact d'attribut
  éligible ne produirait aucune paire.

Il n'existe pas de choix « laisser vide » : imposer le vide pour une sorte
pendant que l'autre cherche ne correspond à rien en jeu. Désactiver
l'optimisation d'artéfacts ne veut pas dire « sans artéfact » : le monstre
garde les pièces qu'il porte (`'equipped'` des deux côtés, ci-dessous), et
seule la recherche de paires est sautée. Le sélecteur de l'écran (`ArtifactMainChoice`, mêmes valeurs) :
[02-app/optimizer/ecran/artefacts.md § Artéfacts](../../../02-app/optimizer/ecran/artefacts.md#artéfacts).

`parametresArtefactsFiche` (artifactFiche.ts) construit ces paramètres pour
l'écran, pour le CLI de l'Optimizer et pour le différentiel relique, en une
seule expression : il retire les artéfacts réservés par les autres builds
validés de la liste active ; il impose `'equipped'` des deux côtés quand
l'optimisation d'artéfacts est désactivée ; il vide les lignes verrouillées
sans optimisation ou quand les deux sortes sont figées (une seule paire
possible, qu'un verrou écarterait sans rechange) ; il fournit
`codesAmplification` et `maxStatsActifs`, et `sansDominance` quand le sort
noté (`sortDegats`, celui du profil de dégâts, quel que soit l'objectif) est
en exception à la règle R (§ Pré-filtrage exact ci-dessous).

`ArtifactDetail.id` porte l'identifiant com2us de la pièce : c'est ce qui
rend une paire mémorisable dans un build validé et ses pièces réservables.
Une pièce synthétique (la sonde de pertinence, la pièce supposée d'un
repli) porte l'identifiant `0`, que l'import donne aussi à une pièce sans
`rid` ; toute réservation ignore un identifiant non strictement positif,
pour ne jamais croire possédée une pièce qui ne l'est pas.

### Pré-filtrage exact — pertinence, obligation, dominance

La boucle parcourt les candidats de `candidatsPourRecherche` : la vue
complète de `candidatsParSorte`, élaguée par `preFiltrerCandidats`. N'est
écarté que ce qui ne peut pas gagner.

- **Pertinence** (`analyserPertinence`), recalculée à chaque `chercherPaires`
  contre le vrai `evaluer` : pour chaque code qui a un plafond, le score d'un
  artéfact synthétique de la sorte qui peut porter la ligne, ne portant que
  cette ligne à son plafond, est comparé au même artéfact sans ligne
  (principale ATQ à 0 des deux côtés). Le score monte : le code est
  `croissants` ; il baisse : `ambigus`. « Dgts CRIT Compétence 2 » ne compte
  donc pas quand on optimise le S3, 224 pas sur une attaque de zone, une
  ligne élémentaire pas contre un autre élément. Ne jamais remplacer la sonde
  par une table de codes : elle suivrait mal le modèle de dégâts au premier
  changement, sans que rien ne le signale.
- **Amplifications** : `codesAmplification` — `codesAmplificationActifs`
  (damage.ts), les codes 204, 205, 206 et 226 dont un buff renforcé est
  actif — entrent dans `croissants` sans sonde. Sondée seule, une
  amplification donne un écart nul, puisqu'elle n'agit qu'avec une ligne
  218–221 de la même stat ; classée non pertinente, elle serait éliminée
  alors qu'elle vaut des dégâts. Les ajouter ne peut que rendre la dominance
  plus stricte.
- **Obligation** : une ligne verrouillée que seule cette sorte peut servir,
  ou qui exige les deux pièces, écarte tout candidat sous son seuil, et
  l'emplacement vide avec eux. Le seuil n'est pas le minimum demandé : il en
  retranche ce que l'autre pièce peut apporter au mieux — rien pour une ligne
  réservée à une sorte, un plafond d'une pièce pour une ligne 200–299
  (`seuilsObligatoires`).
- **Dominance** : un candidat est écarté si un autre est au moins aussi bon
  sur toutes les dimensions et strictement meilleur sur une, ou identique et
  placé avant lui dans l'inventaire (un seul des ex æquo survit, jamais
  aucun). Les dimensions : les codes `croissants`, les codes verrouillés, et
  les trois principales PV, ATQ et DEF, retenues sans condition — un artéfact
  peut n'être là que pour un minimum de stat de la recherche de runes, que ce
  module ne connaît pas.
  - Un intangible n'élimine jamais un artéfact ordinaire : il traîne la
    contrainte de paire, et le substituer rendrait infaisable toute paire
    dont l'autre emplacement est intangible. L'inverse est sûr.
  - Un candidat qui porte un code `ambigus` n'est jamais comparé.
  - Sous un maximum actif sur la stat d'une principale (`maxStatsActifs`),
    deux candidats qui y diffèrent sont incomparables : « plus » n'y est plus
    « au moins aussi bon ». Retirer la principale du vecteur ne suffirait
    pas, le départage des ex æquo éliminerait l'un des deux.
  - Une sous-propriété de `codesIncomparables` suit la même règle : deux
    candidats qui y diffèrent ne se comparent pas. `parametresArtefactsFiche`
    y pose le 206 sous une contrainte de speed tune, où la pièce qui tient la
    zone peut être celle qui en porte le moins
    ([§ Lignes bornées](#lignes-bornées--la-contrainte-de-speed-tune)).
  - L'emplacement vide n'est jamais soumis à la dominance.
  - ⚠️ La dominance suppose la règle de jeu R (une principale ou une ligne
    plus grande ne baisse jamais la note). Sous `sansDominance` — le sort
    noté est dans `EXCEPTIONS_REGLE_R` (resolutionRapide.ts), la liste qui
    retire aussi la dominance des reliques ; aujourd'hui Ceres, Last Shot,
    dont le bonus s'éteint quand les PV propres montent — elle ne s'applique
    pas : seuls l'obligation et le parcours complet restent
    ([reliques.md § Dominance des reliques dans la résolution](reliques.md#dominance-des-reliques-dans-la-résolution)).

Les listes élaguées se mémoïsent d'un build à l'autre d'une même file
(`MemoPreFiltre`) :
[artefacts.md § Partage entre les builds d'une file](artefacts.md).

### La double boucle

- `chercherPaires(params, combien, memo)` : pour chaque candidat d'attribut
  et chaque candidat de type, la paire refusée par `artifactPairAllowed` est
  sautée, les autres sont notées par `evaluer`, seules celles qui respectent
  les lignes verrouillées (`paireRespecteLignes`) sont gardées, puis triées
  par score décroissant, tri stable (à score égal, l'ordre de l'inventaire).
  `meilleuresPairesArtefacts(params, combien)` en rend les paires ;
  `pairesParScore` rend le même ordre à la demande.
- Aucune paire ne tient les verrous : un tableau vide, jamais une paire qui
  viole l'exigence.
- `evaluer` est fourni par l'appelant, qui y **recalcule les stats** du
  monstre avec la paire : la principale d'un artéfact entre dans ses stats
  (`computeStats`), et un score qui l'ignorerait comparerait des paires sur
  des stats fausses. Le module reste ainsi sans logique de dégâts (seul le
  code `CODE_AMPLI_VIT` vient de damage.ts) et se teste sans contexte de
  combat.
- Ce que les tests verrouillent (`tests/artefact-optim.test.ts`) : un
  inventaire où les deux meilleurs scores sont inéligibles (un filtrage
  oublié les ferait gagner) ; une pièce portée devenue inéligible qui retombe
  sur le vide ; l'emplacement vide toujours candidat ; jamais deux
  intangibles ; le choix glouton battu ; le seuil d'obligation ; les
  doublons inertes.

### Lignes verrouillées

Le comportement à l'écran :
[02-app/optimizer/ecran/sous-proprietes-verrouillees.md § Sous-propriétés verrouillées](../../../02-app/optimizer/ecran/sous-proprietes-verrouillees.md#sous-propriétés-verrouillées).
Côté moteur :

- `LigneVerrouillee` (`code`, `min`) : un minimum **cumulé sur la paire**,
  une même ligne pouvant tomber sur les deux pièces. `paireRespecteLignes`
  compare avec une tolérance (`EPSILON_VALEUR`, 1e-6), parce que l'export
  porte des valeurs bruitées en virgule flottante.
- `plafondLigne` : le plafond d'une pièce, doublé pour les lignes 200–299
  que les deux sortes portent (`artifactSubKinds`), simple pour 300–309
  (attribut seul) et 400–411 (type seul), 0 sans fourchette.
- `budgetEmplacements` : une pièce porte quatre sous-propriétés
  (`MAX_ARTIFACT_SUBS`), en deux moitiés qui ne communiquent pas ; une ligne
  cumulable exigée au-delà du plafond d'une pièce consomme un emplacement de
  chaque côté. `impossible` ne prouve que le dépassement d'emplacements,
  jamais ce que l'inventaire contient.
- Rien ne passe : `meilleurCumulParLigne` rapporte, ligne par ligne, le
  meilleur cumul que l'inventaire atteint réellement, sur la vue complète,
  jamais sur les candidats élagués (qui le sous-estimeraient). Observé,
  jamais déduit ; un diagnostic, pas une preuve de faisabilité conjointe.
- `nombreDePaires` compte les paires que la boucle parcourt (après
  pré-filtrage, contrainte d'intangible comprise), `nombreDePairesRetenues`
  celles qui tiennent les verrous.
- **Coût des verrous** : avec `avecCoutDesVerrous`, le même balayage tient
  `meilleurSansVerrous`, le meilleur score toutes paires confondues ;
  `null` sans verrou ou sans la demande. L'écran le chiffre pour le seul
  build regardé, dans le bloc « Meilleurs artéfacts offensifs » : un coût
  SUR CE BUILD, jamais le contrefactuel d'une recherche sans verrou. ⚠️ Pour
  le chiffrer, l'élagage reçoit une liste de verrous vide : plus
  d'obligation, et les lignes verrouillées cessent d'être des dimensions de
  la dominance. Les `paires` d'un tel appel peuvent donc manquer la meilleure
  paire conforme quand une ligne verrouillée ne fait pas bouger le score ;
  l'écran n'en lit que `meilleurSansVerrous`.
- Ne pas tester les verrous avant `evaluer` pour économiser l'évaluation des
  paires qui les violent : `meilleurSansVerrous` se construit sur ces paires
  mêmes, et le coût affiché tomberait à `null` ou serait sous-estimé sans
  que rien n'échoue. La garde qui l'éviterait dédouble la boucle pour un
  gain nul sans verrou posé, où `paireRespecteLignes` rend vrai aussitôt.

### Lignes bornées — la contrainte de speed tune

La spec : [02-app/optimizer/feat-contrainte-speed-tune.md](../../../02-app/optimizer/feat-contrainte-speed-tune.md).
Côté moteur :

- `LigneBornee` (`code`, `plages`) : le cumul de la ligne sur la paire tombe
  dans l'une des plages, bornes incluses, avec la tolérance des verrous ;
  aucune plage, aucune paire. Ce n'est pas un verrou : une valeur plus
  faible peut la tenir et une plus forte la casser. Elle n'entre donc ni
  dans l'obligation ni dans les dimensions de la dominance, et son code doit
  être dans `codesIncomparables` — `lignesBorneesDe` lève sinon, jamais un
  repli : le préfiltre aurait pu jeter la seule pièce qui la tient.
- `ArtifactSearchParams.lignesBornees` est propre à UN build. Seule la double
  boucle la lit : `collecterPaires` (donc `chercherPaires`, `pairesParScore`
  et le calcul exhaustif), `meilleurePaireFaisable` et les formes réalisables
  de la confirmation (`calculerApportsRealisables`, resolutionRapide.ts).
  Elle se teste AVANT la note : ce n'est pas un verrou, le « meilleur sans
  verrous » ne compte que les paires qui la tiennent.
- `ArtifactSearchParams.speedTune` porte la contrainte du membre
  (`ContrainteSpeedTune`, contrainteSpeedTune.ts : la zone et les sets
  admis, en données seules), posée avec `codesIncomparables: [206]` par
  `parametresArtefactsFiche`, qui retire aussi le verrou du 206. Ce module ne
  la lit pas ; elle suit les paramètres de la fiche partout où ils vont,
  Workers de résolution compris.
- `entreeResolutionDuBuild` (relicQueue.ts) en tire les lignes bornées de
  chaque build (`lignesBorneesDuBuild`) : les classes de la zone dont un
  intervalle contient sa VIT de fiche, pour l'état de Swift de ses sets
  activés, et aucune plage si Volonté et Bouclier cassent la précondition des
  cumuls. Ni artéfact ni relique ne porte la VIT : la fiche se lit sur
  `computeStats` du build. Les mêmes plages rendent le même objet
  (`CachesResolution.bornesSpeedTune`), si bien que les mémoires de la file
  indexées par identité restent valides d'un build à l'autre ; les formes
  réalisables de la confirmation entrent ces lignes dans leur clé.
- La recherche de runes ne voit que l'enveloppe de VIT de fiche
  (`exigenceSousSpeedTune`) : un build dans l'enveloppe mais hors zone est
  trouvé, puis rejeté à la résolution comme un build sans paire conforme.
- **La précision par sort passe par le même mécanisme**
  ([02-app/optimizer/feat-precision-par-sort.md](../../../02-app/optimizer/feat-precision-par-sort.md)) :
  `entreeResolutionDuBuild` ajoute, pour chaque sort coché, une ligne bornée
  sur son code (407 à 409) de l'écart à combler à l'infini
  (`lignesPrecisionDuBuild`, sur la Précision jugée du build, auras
  comprises), mémorisée par écart (`CachesResolution.bornesPrecision`) ;
  `parametresArtefactsFiche` rend ces codes incomparables
  (`sortsPrecision`). Les runes n'en voient que le minimum relâché du
  meilleur bonus d'une pièce de type (`exigencePrecisionParSort`). Sous les
  deux contraintes à la fois, les lignes réunies forment un tableau neuf par
  build. Tests : `tests/precision-par-sort.test.ts`, même balayage brut.
- Ce que les tests verrouillent (`tests/resolution-speed-tune.test.ts`) :
  contre un balayage brut de la vue complète, même verdict et, hors régime
  `aucun`, même meilleure note ; chemin de l'app, calcul exhaustif et
  confirmation d'accord ; la paire retenue dans la zone ; des builds rejetés
  par la seule zone.

### Paire supposée et revérifications

- `paireRepresentative` : la paire que la recherche de runes suppose, la
  meilleure de `meilleuresPairesArtefacts` pour l'équipement affiché, sous
  les mêmes principales et les mêmes verrous. De vrais artéfacts avec leurs
  lignes, jamais une pièce sans sous-propriété, qui ferait calculer les
  dégâts sans aucune ligne d'effet quand « Comme équipé » les
  compte. Vide si aucune paire ne tient les verrous ; l'écran affiche alors
  le diagnostic de `meilleurCumulParLigne`.
- La paire finale, qui peut porter une autre principale que la paire
  supposée, est revérifiée par le filtre final de la file
  (`respecteConditionsPaireFixe`, `respecteConditionsAvecRelique`) :
  [artefacts.md](artefacts.md). `respecteMinimums`, qui ne juge que les
  minimums, n'a plus d'appelant hors des tests.
- `ampliVitMaxAtteignable` : la plus forte amplification de VIT (206) que la
  paire puisse atteindre, par `chercherPaires` avec un évaluateur qui somme
  le 206 des deux pièces — toutes les règles de la paire héritées
  (éligibilité, intangible, principale, verrous). Elle sert à convertir une
  vitesse finale visée en minimum de VIT runée
  (`vitTotalePourVitesseFinale`, damage.ts). Ne pas la recalculer par une
  boucle à côté : prendre le meilleur 206 de chaque sorte indépendamment
  ignore l'intangible et les verrous, et affiche un minimum trop bas.
  Ni elle ni `vitTotalePourVitesseFinale` n'ont d'appelant en production,
  seulement des tests : l'écran n'offre aucune condition de vitesse finale.
  Ne pas en réintroduire une, parce que la vitesse finale ne décide pas de
  l'ordre des tours, qui se joue tick par tick sur la vitesse de combat
  ([02-app/speed-tuning/ (feat-formule.md) § Formule (modèle partagé)](../../../02-app/speed-tuning/feat-formule.md)) :
  viser une vitesse finale ne garantit aucun speed tune.
- Les bornes d'apport par stat (`bornesArtefacts`) et le choix de la paire
  par build : [artefacts.md](artefacts.md).

## Le script CLI

`scripts/artifact-search.ts` : la meilleure paire pour le build qu'un
monstre d'un export de compte porte, sans recherche de runes.

```bash
npx esbuild scripts/artifact-search.ts --bundle --platform=node \
  --format=cjs --outfile=<dossier temporaire>/as.cjs && node <dossier temporaire>/as.cjs <export.json> <monstre> [options]
```

| Option | Effet | Absente |
| --- | --- | --- |
| `--sort=<slot>` | sort visé | le sort par défaut de l'écran (`defaultDamageSkill`) |
| `--element=fire\|water\|wind\|light\|dark` | élément visé | ignoré, les lignes 300–304 valent 0 |
| `--def=<n>` | DEF de l'adversaire | celle de `DEFAULT_DAMAGE_SETUP` |
| `--crit=crit\|normal` | mode critique ; `moyenne`, mode supprimé, est lu `crit` avec un avertissement, toute autre valeur arrête le script | celui de `DEFAULT_DAMAGE_SETUP` |
| `--attribut=`, `--type=` | `equipped`, `libre`, `100`, `101`, `102` ; `none` ne correspond à aucune principale et laisse l'emplacement vide | `libre` |
| `--top=<n>` | nombre de paires affichées | 5 |

- **L'inventaire** est celui de `parseAccountInventory` : la réserve ET les
  artéfacts équipés sur les unités, dédupliqués par identifiant. Ce n'est
  pas le seul champ `artifacts` de l'export.
- **Le score** : `computeStats` avec la paire, puis `computeTotalDamage` sur
  le sort retenu avec `artifactDamageProfile` de la paire ; les auras
  propres sont celles des runes portées, les mêmes pour toutes les paires.
- Le script ne pose ni ligne verrouillée ni `codesAmplification` ; les
  buffs de `DEFAULT_DAMAGE_SETUP` sont éteints, une amplification n'y vaut
  donc rien.
- Il affiche le sort, la cible, l'inventaire par sorte, `nombreDePaires`,
  les dégâts avec la paire portée, puis les meilleures paires avec leur gain
  sur elle et le temps de calcul. Un monstre sans archétype connu est
  signalé : aucun artéfact de type ne lui sera proposé.
- C'est le chemin de bout en bout du moteur sur une vraie donnée :
  éligibilité, contrainte de paire et lignes du modèle de dégâts ensemble ;
  `tests/artefact-optim.test.ts` les couvre sur des fixtures.

## Deux usages : un build donné, ou les builds d'une recherche

Une seule primitive, `chercherPaires`, sert deux entrées.

- **Sur un build donné**, sans recherche de runes : le bloc « Meilleurs
  artéfacts offensifs pour ce build », sur l'exemplaire affiché, pour tous
  les objectifs de recherche. Il note les paires avec ses propres
  évaluateurs (`evaluateursArtefactsFiche` : `brut`, les dégâts
  supplémentaires des lignes, et `reel`, les dégâts réels du sort), jamais
  avec `representatif`, qui suit le régime de l'objectif de recherche
  (`regimeArtefacts`) et ne note des dégâts que sous « Dégâts réels ». La
  paire proposée diverge donc de la paire supposée dès que
  l'objectif n'est pas les dégâts, et le libellé le dit (« offensifs »).
  L'écran : [02-app/optimizer/ecran/meilleurs-artefacts-offensifs.md § Deux crans : dégâts supplémentaires ou dégâts réels](../../../02-app/optimizer/ecran/meilleurs-artefacts-offensifs.md#deux-crans--dégâts-supplémentaires-ou-dégâts-réels).
- **Sur les builds d'une recherche** : le moteur de runes tourne inchangé
  avec la paire supposée, puis chaque build de la file reçoit sa propre
  paire (`resoudreEquipementDuBuild`) et le classement suit le score avec
  elle. Valide parce qu'un artéfact ne déplace pas la cible du build : les
  bons builds sont retenus par la recherche, seul l'ordre final bouge. Le
  nombre de builds vérifiés, la priorité de la page affichée et le régime de
  notation de la paire :
  [artefacts.md § Quand ce choix a lieu](artefacts.md).
- Le même sélecteur de principale sert les deux : sans optimisation
  d'artéfacts, l'écran impose « Comme équipé » des deux côtés ;
  avec, `'libre'` et les principales deviennent des filtres de candidats.
- Le Worker de classement possède la file et son cache compact. L'écran lui
  envoie sa vue (tri et son sens, mesure, page) et n'en reçoit que l'instantané de la
  page affichée ; aucune résolution n'y tourne. Pourquoi :
  [ADR](../../../04-decisions/adr/classement-dans-un-worker-dedie.md).

### Classement incrémental

#### Magasin compact et publications versionnées

`candidatsCompacts.ts` porte six colonnes d'identifiants et huit colonnes de
totaux en `Float64`, avec l'efficience reçue et huit gabarits communs.
L'ingestion vérifie chaque champ et `Object.is(bonus, total - base)` ; la
reconstruction fait cette même soustraction, sans nouvel arrondi. Les
identifiants bruts ne passent jamais en `Int32`, les valeurs en `Float32`.
Les doublons partagent l'équipement, jamais leur identité de ligne ni leurs
stats collectées.

**Groupes.** Les lignes aux six mêmes identifiants forment un groupe, que
porte sa première ligne (`grouperEtapes`). L'empreinte d'une ligne est la
somme de ses six identifiants brassés : elle ne dépend pas de leur ordre,
donc se calcule colonne par colonne, sans les trier. Ses bits bas donnent
la case de la table ; ses bits hauts, une étiquette rangée dans la case
au-dessus de l'adresse de la ligne. Deux lignes ne comparent leurs six
identifiants triés que sous la même étiquette. Les cases d'une grande
table ne sont presque jamais en cache : un lot de 128 lignes lit d'abord
toutes les siennes, lectures que le processeur mène de front puisqu'aucune
n'attend l'autre, puis se groupe. Chaque identifiant lu entre dans la table
des identifiants distincts, qui refuse ce qui n'est pas un entier sûr ; son
numéro se garde par ligne tant que la table ne dépasse pas 32 768
identifiants.

**Rangs de clés.** Ils suivent l'ordre des chaînes jointes exactes sans les
construire : les clés ont toutes six identifiants et la virgule précède les
chiffres, donc cet ordre est celui des six identifiants comparés un à un
par leur `String`. Chaque identifiant distinct reçoit son rang dans cet
ordre et son rang numérique, l'un au-dessus de l'autre dans un entier :
trier les six entiers d'une clé, par un réseau de douze échanges sans
branchement, range ses identifiants, et leurs bits bas sont alors ses six
chiffres. Un tri par base, du sixième chiffre au premier, range les chefs
(`rangerCles`) ; chaque passe, par dénombrement, porte avec la ligne les
chiffres que les suivantes liront (`passeParBase`), et un chiffre commun à
toutes les clés ne se trie pas. Au-delà de 32 768 identifiants distincts,
plus qu'aucun compte n'en porte, les rangs se cherchent identifiant par
identifiant et chaque passe lit son chiffre ligne par ligne. Chaque ligne
porte le rang de son groupe : le départage des notes égales le lit sans
passer par la première ligne du groupe. Les numéros gardés par ligne (douze
octets) se lâchent dès les chiffres posés : le tri des chefs, qui tient 32
octets par groupe à sa première passe, ne s'y ajoute pas.

Au scellé, le magasin se bâtit directement depuis les colonnes des blocs
reçus (`initialiserDepuisBlocs`), sans repasser par des objets. Hors
recherche, sur les 14 millions de lignes gardées d'une vraie recherche, il
prend 4 à 5 s : 1 s de recopie, 2 s de groupement, 1,5 s de rang des clés.
`testMagasinGroupesEtRangs` compare groupes, chaînes et rangs à leur
définition, des deux côtés de 32 768 identifiants.

`classementCompact.ts` conserve l'ordre dans un AVL en colonnes typées.
Une différence retire les anciennes clés, ingère les nouveaux équipements,
renote leurs seules lignes (doublons compris), puis les réinsère. Un
contexte ou critère différent invalide toutes les notes. Un rejet sort de
l'index sans supprimer la ligne. Les comptes de sous-arbre permettent une
sélection par rang sans balayage total. Initialisation : O(N log N) ;
différence : O(Δ log N), doublons compris ; page : O(log N + taille).

**Arbre bâti d'un coup.** Quand l'ordre de base est complet et que toutes
les lignes ont une note (ou aucune), le comparateur de l'arbre est un ordre
total : son parcours infixe est l'unique ordre trié, et un arbre équilibré
bâti depuis cet ordre (le milieu de chaque plage en racine,
`OrdreCompact.construireEtapes`) est celui que donneraient les insertions
une à une. La reconstruction complète (`reconstruireOrdreEtapes`) trie donc
les membres puis bâtit l'arbre. Les lignes non résolues gardent leur note
de base et n'ont pas de relique : prises dans l'ordre de base (notes
décroissantes), elles ne se départagent qu'à note égale, par clé puis
position (`departagerParCleEtapes`). Les notes égales s'y suivent : chaque
plage se départage à sa place, sur un nombre par ligne, le rang de sa clé
au-dessus de sa position dans la plage, trié dans le cache. Au-delà de
32 768 lignes de même note (une VIT entière, que des milliers de builds
partagent), les plages se rangent ensemble par deux tris par dénombrement
stables, en temps linéaire. Sur 14 millions de lignes en Efficience, dont
les plages vont jusqu'à 24 000 lignes, le départage prend 1,2 s, et 2,6 s
par les deux tris par dénombrement sur toutes les lignes
(`testDepartageParPlage`). Les lignes résolues se trient par le
comparateur, puis les deux suites fusionnent. Des notes présentes pour une
partie des lignes seulement, ou un ordre de base incomplet, gardent les
insertions une à une. Au million de builds, cela fait passer le classement
d'après la saturation de plus de dix secondes à quelques secondes
(`testScelleLineaire` borne les comparaisons à moins de 2 N).

Le cache propriétaire (`cacheResolutionCompact.ts`) garde aussi les stats,
indices de pièces et états en colonnes. Son journal identifie génération,
version et dernière écriture ; journal manqué ou incohérent impose un
recalcul complet. Aucune liste de changements n'est tenue pour l'écran : il
ne reçoit que les vingt équipements de sa page, relus à chaque publication.
Les inventaires sont immuables et propres à l'import photographié.

`CorpsClassement` appelle le même index et les mêmes notes que le CLI et le
harnais. Construction, notation, tri fini et insertion dans l'index offrent
des étapes ; Node les consomme jusqu'au bout, la coquille Worker cède la main
entre des tranches visées de 4 ms, par message de canal (`Relance`,
`cession.ts`). Une vue nouvelle abandonne le travail
précédent avant publication. Les non-finis gardent les tris natifs stables de
la référence, qui sont synchrones ; la cible de tranche ne les préempte pas.

**Ordre de base préparé au fil des blocs.** La note de base d'un candidat ne
lit que ses valeurs collectées et le contexte photographié, sans cache : elle
peut se calculer dès l'arrivée de son bloc sans changer de valeur. Pendant la
recherche, `CorpsClassement` note donc le reçu bloc par bloc (`avancerAuFil`),
pour le critère de la vue et pour l'objectif lancé (un seul quand la vue suit
le lancement), et range les notes en plages de 4 096 ordinaux triées de façon
stable, fusionnées comme un compteur binaire, la plus ancienne à gauche, la
gauche d'abord à égalité. Sous des notes finies, « note décroissante, puis
ordinal » est un préordre total : ces fusions donnent exactement le tri stable
du scellé, qui ne fait plus que les dernières fusions. Une note non finie ou
absente laisse l'ordre au tri du scellé, avec ses tris natifs ; une note qui
lève abandonne le travail au fil et le scellé recalcule tout. Changer de tri
ou de mesure pendant la recherche abandonne le critère quitté ; l'aperçu ne
reprend que les notes déjà prêtes. Au-delà du plafond, l'objectif lancé ne
se prépare pas ainsi : ses notes sont celles de la sélection
([pipeline.md § Au-delà du plafond, les meilleurs selon l'objectif](pipeline.md#au-delà-du-plafond-les-meilleurs-selon-lobjectif)).
Le travail au fil s'arrête au scellé et
disparaît quand la source est libérée ; un changement de vue ultérieur se
classe sur le magasin comme avant. À chaque notation de l'index, complète
ou par différence (un équipement retiré du cache), une ligne non résolue (aucune entrée de cache, donc ni paire, ni relique, ni
stats résolues) reprend sa note de base du même critère au lieu de la
recalculer ; seules les lignes résolues sont renotées.

**Ordre de base rangé par base.** Un ordre que les plages au fil des blocs
ne portent pas (au-delà du plafond, où les notes sont celles de la
sélection ; un tri ou une mesure choisis après le scellé) se range d'un
bloc. Sur des notes finies, c'est un tri par base
(`trierNotesParBaseEtapes`), sans une comparaison. La clé d'une note est
ses 64 bits, retournés pour que l'ordre
non signé des clés soit l'ordre décroissant des notes ; `-0` prend la clé de
`0`, que la soustraction des notes ne distingue pas. Le tri va du chiffre de
poids faible au chiffre de poids fort, six chiffres de 11, 11 et 10 bits par
mot de 32 bits : chaque passe, par dénombrement, est stable et porte la clé
avec l'ordinal, pour que la suivante lise ses chiffres à la suite. L'ordre
rendu est donc exactement celui du tri stable par fusion sous
`notes[b] - notes[a]`, que gardent les plages au fil des blocs. Un chiffre
commun à toutes les notes ne se trie pas. Le tri rend la main toutes les
4 096 lignes d'une passe, et `CompteOrdreDeBase.rangees` compte les lignes
qu'il a rangées. Hors recherche, sur les 14 millions de lignes gardées d'une
vraie recherche en Efficience, il prend 0,8 s là où la fusion en prenait 4 à
5 ; sur un million, 0,1 s au lieu de 0,3. Ne pas y faire passer une note non
finie : la soustraction de deux infinis n'ordonne rien, et la référence
garde pour elles ses tris natifs. `testTriDesNotesParBase` compare les deux
tris (64 bits au hasard, égalités, zéros des deux signes, notes qui ne
diffèrent que par un mot).

Cache vide : ordre de base inchangé. Cache non vide : note décroissante,
relique croissante (absente en dernier), clé lexicographique, puis position
dans l'ordre de base. Sans note calculable, seul le départage s'applique.
**Sens croissant** (`VueClassement.sens: 'asc'`, absent = décroissant) :
toutes les notes de la vue, de base, au fil des blocs et de l'index, sont
prises opposées (`noteDansLeSens`, `signeTri` de tri.ts), et les mêmes tris
décroissants stables rangent alors par note croissante : seul le comparateur
de note s'inverse ; relique, clé et position dans l'ordre de base de CETTE
vue départagent comme avant, et les égalités ne sont jamais renversées (pas
de `reverse()`). Le sens fait partie du critère : il nomme les notes
(`tri|mesure|sens`) et renote l'index comme un changement de tri. Le fond de
la file garde l'objectif lancé, décroissant ; une vue croissante a donc son
propre ordre de base.

**Bornes de la vue** (`VueClassement.bornes`, filtresResultats.ts). Chaque
ligne a une catégorie (`CATEGORIE_LIGNE`) : visible, masquée, indéterminée
(`NaN` sous une borne active), potentielle (non vérifiée), non vérifiée
masquée (échec démontré sur une colonne immuable) ou écartée. Elle se pose
à chaque notation de la ligne, complète ou par différence, et à chaque
changement de bornes ; une ligne non vérifiée n'est jugée que sur les
colonnes que la résolution ne change pas (`COLONNES_IMMUABLES`), avec la
valeur que la carte écrit (`valeurAffichee`). **L'arbre ne contient que les
visibles et les potentielles** : rang, page, comptes de sous-arbre, places
en attente et priorité de page portent donc sur la vue filtrée sans autre
code, et la file de fond, qui lit l'ordre de base et l'état des lignes, ne
voit pas les bornes. Les comptes par état et catégorie se tiennent à chaque
catégorisation, sans parcours. Changer de bornes ne renote rien : la
catégorie de chaque ligne est recalculée, O(N) prédicats, et seules les
lignes qui entrent dans la vue ou en sortent sont insérées ou retirées,
O(Δ log N) ; pendant une tâche, le classeur reprend la vue entière, comme
pour un tri. Le repli des non-finis trie toutes les lignes non écartées,
puis garde celles de la vue, et le cache vide restreint l'ordre de base à
la vue : la vue filtrée est toujours une sous-suite, dans le même ordre, de
la vue sans borne. Sans borne active, toute ligne non écartée est dans la
vue, comme avant.
`NaN`, infinis et identifiants de relique hors contrat prennent deux tris
natifs stables sur indices JavaScript, avec les expressions de la référence,
sans normalisation ni comparateur composite.

**Aperçu d'un geste de vue.** Un tri, un sens, une mesure ou des bornes
publient leur page avant l'ordre complet, dans la même tâche, mêmes
tranches et mêmes versions ; l'ordre de base, `rangBase` et l'arbre se
terminent ensuite. Ce que la page lit ne demande pas l'ordre complet : avec
une file, les seules confirmées de la vue (après un tri ou des bornes, la
page ne passe plus devant le fond) ; des comptes qui ne dépendent pas de
l'ordre ; le reste de la file, qui suit l'ordre du FOND (objectif lancé),
compté sur lui ; sans file, la tête de l'ordre de base restreint à la vue.
L'aperçu (`ClassementCompact.apercuEtapes`) juge la catégorie de chaque ligne
sous les bornes de la vue (reprises telles quelles quand ni bornes ni mesure
ne changent), note les seules confirmées et les range par le comparateur de
l'arbre, sauf la position dans l'ordre de base à venir, qu'il lit comme
« note de base décroissante, puis ordinal » : c'est le tri stable de ces
notes, et l'ordre au fil des blocs est ce même tri. Sans file, une
sélection des premières lignes de la vue sur les notes de base, sans trier
les autres. Des bornes seules reprennent les notes et l'ordre courants. Il
ne publie rien, et le geste attend la fin de sa tâche comme avant, dès que
l'équivalence n'est pas établie : note de base non finie, note de ligne
résolue non finie, note absente parmi des présentes (le comparateur n'est
plus symétrique, l'arbre dépend de l'ordre d'insertion), relique hors
contrat, cache que le journal ne relie pas au magasin par une seule
écriture, index en construction, page qui attend des non vérifiées
(priorité de page). Un geste arrivé pendant l'actualisation qui suit une
réponse du résolveur a son aperçu : le magasin rattrape d'abord les seuls
groupes de cette écriture (`rattraperIngestion`, contrôlés sur le journal
comme une actualisation consécutive), puis l'aperçu le lit ; l'index, en
retard sur ce cache, ne prête alors ni ses notes ni ses catégories, et
l'actualisation complète qui suit réingère le magasin à l'identique (il
reste lisible pendant cette passe) ; un index ainsi devancé par son magasin
ne fait jamais de différence. Un aperçu ne vaut que pour l'index et la clé de vue
(critère, sens, mesure, bornes) qui l'ont produit, quelle que soit la page ;
un nouveau geste l'efface avant de programmer sa tâche, la fin de tâche
aussi : aucune vue quittée ne repart. L'aperçu publié est exactement
l'instantané de fin de tâche (`tests/classement-apercu.test.ts`,
différentiel pas à pas contre le même corps sans tâche différée).

**Notes de base gardées.** Les notes et l'ordre de base d'un critère
(`tri|mesure|sens`) ne lisent que les candidats collectés et le contexte
photographié : `CorpsClassement` les garde par population, l'objectif lancé
(l'ordre du fond) et la vue courante toujours, avec les quatre derniers
critères quittés (~12 octets par candidat chacun). Quitter puis retrouver
l'objectif lancé, revenir à une colonne déjà triée, ne renote rien ;
inverser le sens prend les notes opposées (la note croissante est la note
décroissante × −1, `noteDansLeSens`) quand aucune n'est absente, et range
seulement. Une colonne de stat se note par lecture de sa colonne du
magasin (`totalDeLaStat`, le nombre que `statTotal` lit sur le candidat),
sans matérialiser de candidat, et une borne sur une stat se juge de même
(`valeurAfficheeDeStat`, la seule écriture de cette valeur). Une borne sur
l'Efficience lit les notes d'Efficience déjà calculées sur cette population
sous la mesure de la vue (temps mort ou tri), quand elles le sont et toutes
présentes : la mesure ne lit que les runes du build, que la résolution ne
change pas, et `valeurAfficheeDEfficience` (moyenne par rune, arrondie comme
l'affichage) est la seule écriture de sa valeur ; sinon, le candidat. À cache
inchangé, un changement de critère ne réingère plus le magasin ni ne rejuge
les catégories : seules les notes et l'arbre se refont.

**Temps mort.** Une fois la recherche scellée, Dégâts réels, PV effectifs
et Efficience (décroissants, sous la mesure de la vue) se notent à l'avance
quand rien d'autre n'attend (`avancerAuRepos`) : la tranche du Worker qui
reste après la tâche, la file et le travail au fil, au plus 1 ms. Ce sont
les seules colonnes chères à noter ; une stat se lit dans sa colonne. Mêmes
candidats collectés, même contexte photographié, sans cache : les notes que
la tâche d'un tri calculerait, gardées comme l'objectif lancé (~8 octets
par candidat chacune) ; une tâche qui a noté le critère entre-temps garde
les siennes, une note qui lève abandonne ce critère. Le tri d'une de ces
colonnes ne note alors plus rien avant sa page. Rien pendant la recherche,
ni tant que la file des notes travaille : le temps mort ne commence
qu'une fois qu'une pompe a trouvé la file des notes au repos (plus rien à
noter, aucune note en vol, aucune réponse retenue), et une réponse ou un
geste l'arrête jusqu'à la pompe suivante. Une réponse notée n'attend donc
jamais derrière une tranche de temps mort (`CorpsClassement.tranche`, la
boucle du Worker, menée sur une horloge virtuelle par
`tests/classement-temps-mort.test.ts`). La confirmation en fond, au plus
bas niveau ([pipeline.md § File de résolution](pipeline.md#file-de-résolution)),
ne le retient pas : sa réponse attend au plus une tranche de temps mort
(1 ms).

Une publication pour l'écran est l'instantané de sa page : comptes de
l'arbre, extraction des confirmées du rang demandé, places attendues, soit
O(log N + 20) ; aucun objet ni ordinal par ligne ne la traverse. Seule
exception, l'aperçu d'un geste sans file (`teteDeLApercu`) : il choisit les
premières lignes de la vue en parcourant toutes les lignes, d'un seul bloc,
soit O(N log k) pour k lignes jusqu'à la fin de la page. Seul
`classerEnLocal` (CLI, harnais, tests) lit la projection objet complète
(`CorpsClassement.projection`), une fois, à la fin de sa file. Le stockage
vivant n'est jamais transféré pour servir une vue.

Les appels génériques de `classementResolu` hors du contrat compact utilisent
un recalcul sur indices avec les mêmes formules. Les fonctions détectées
dans les données communes ou propres interdisent la réutilisation compacte.
Une fermeture mutée sans écriture journalisée et un contexte de l'API directe
muté sans changement d'identité restent hors garantie.

#### Référence objet des tests

`tests/oracle-classement.ts` conserve l'ancienne mémoire des notes par objet
candidat. Aucun code de production ne l'importe. `sortCandidates` et
`ordonnerParDepartage` définissent le recalcul complet : mêmes expressions,
même stabilité, mêmes égalités et non-finis. `candidatAvecSaPaire` garde sa
projection tant que base et réponse restent identiques.

Les `testClassementIncremental…` vérifient cette mémoire historique. Les
`testClassementCompact…` comparent publications, doublons, pages, notes,
non-finis, journaux manquants et travail par différence à l'oracle.
`testContexteResultatFige`, `testClassementDistantVersions`,
`testClassementDistantPanne` et `testClassementBranchementApp` ajoutent la
photographie immuable, les générations et vues dépassées, les ports réels,
le repli après perte du résolveur et la navigation pendant la recherche.
`verifierInstantane` (tests/classement-distant.test.ts) compare chaque
instantané publié à ce que l'écran calculait sur la projection complète
(comptes, page, cartes et valeurs) ; `testClassementInstantaneBorne` montre
qu'aucune publication ne porte de tableau de plus de vingt éléments, de 40 à
2 000 builds ; `testTriSansNouvelleResolution` et
`testToutVerifierPhotographie`, que tri, mesure et réglages ne résolvent rien ;
`testClassementCession…`, que les tranches cèdent par message de canal sans
affamer les messages reçus. Ces contrôles ne prouvent aucun gain de temps au
navigateur.
