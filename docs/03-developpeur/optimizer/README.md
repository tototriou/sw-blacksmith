# Optimizer — moteur et vérification

Le moteur de recherche de l'Optimizer, côté code ; le comportement de l'écran vit dans
[02-app/optimizer/](../../02-app/optimizer/README.md), et
[routage-par-tache.md](../../02-app/optimizer/routage-par-tache.md) dit quelles sections lire
selon ce qu'on touche. Avant un chantier Optimizer : le sommaire des
[invariants](invariants/README.md), puis les fichiers qu'il nomme.

## Le changement touche…

| Le changement touche… | Lire |
| --- | --- |
| quoi que ce soit du moteur | le sommaire des [invariants](invariants/README.md) d'abord, puis les fichiers qu'il nomme |
| `src/workers/runeBuildOptim.worker.ts`, `src/workers/prepareForSearch.ts`, `src/hooks/useBuildOptimSearch.ts`, l'enchaînement d'une recherche | [moteur/pipeline.md](moteur/pipeline.md) |
| l'énumération, les élagages, le pré-filtrage, les bornes de `src/lib/runeBuildOptim.ts` | [moteur/elagages.md](moteur/elagages.md) |
| `src/lib/rechercheRunes.ts`, `src/lib/constructionRapide.ts`, `src/lib/demiBuildsTypes.ts` | [moteur/pipeline.md](moteur/pipeline.md) |
| `src/lib/constructionTriee.ts`, `src/lib/demiBuildsUtiles.ts`, le tri des demi-builds utiles | [moteur/elagages.md](moteur/elagages.md) |
| `src/lib/retentionEmboitee.ts`, `src/lib/constructionEmboitee.ts`, les préréglages emboîtés | [moteur/elagages.md](moteur/elagages.md) |
| `src/lib/appariementRapide.ts`, `src/lib/validationRapide.ts`, le test rapide et la validation de l'appariement | [moteur/noyau-appariement.md](moteur/noyau-appariement.md) |
| `src/lib/seuilDeNote.ts`, le seuil de la sélection renvoyé à l'appariement | [moteur/pipeline.md](moteur/pipeline.md#le-seuil-de-la-sélection-renvoyé-à-lappariement), [moteur/noyau-appariement.md](moteur/noyau-appariement.md#le-seuil-de-la-sélection-une-clé-de-plus) |
| `src/lib/tableDeMajorants.ts`, la borne de note de « Dégâts réels » | [moteur/noyau-appariement.md](moteur/noyau-appariement.md#une-borne-par-table), [moteur/pipeline.md](moteur/pipeline.md#le-seuil-de-la-sélection-renvoyé-à-lappariement) |
| `src/lib/progressionEspace.ts`, l'avancement montré entre la construction et l'appariement | [moteur/pipeline.md](moteur/pipeline.md#choix-du-régime) |
| `src/lib/tranchesDeNote.ts`, le parcours des paires les mieux notées d'abord | [moteur/pipeline.md](moteur/pipeline.md#au-delà-du-plafond-les-paires-les-mieux-notées-dabord) |
| `src/workers/parallelPairing.ts`, `src/lib/appariementRapideParallele.ts`, `src/lib/travailleurAppariement.ts`, `src/workers/appariementRapide.worker.ts`, `src/workers/resolutionBody.ts`, `src/workers/resolutionDistante.ts` | [moteur/parallelisation.md](moteur/parallelisation.md) |
| `src/lib/contexteResultat.ts`, `src/lib/candidatsCompacts.ts`, `src/lib/selectionMeilleurs.ts`, `src/lib/classementCompact.ts`, `src/lib/cacheResolutionCompact.ts`, `src/lib/filtresResultats.ts`, `src/lib/colonnesResultats.ts`, `src/workers/classement.worker.ts`, `src/workers/classementDistant.ts` | [moteur/pipeline.md](moteur/pipeline.md), [moteur/optimiseur-artefacts.md](moteur/optimiseur-artefacts.md), [moteur/parallelisation.md](moteur/parallelisation.md) |
| `diagnoseFeasibility`, `rankBlockingConditions`, le « 0 résultat » | [moteur/diagnostics.md](moteur/diagnostics.md) |
| `src/lib/artifactQueue.ts`, `src/lib/artifactFiche.ts`, `src/lib/artifactEvaluation.ts`, la paire d'artéfacts d'un build | [moteur/artefacts.md](moteur/artefacts.md) |
| `src/lib/artifactOptim.ts`, l'éligibilité ou l'effet d'une ligne d'artéfact | [moteur/optimiseur-artefacts.md](moteur/optimiseur-artefacts.md) |
| `src/lib/relicOptim.ts`, `src/lib/relicQueue.ts`, `src/lib/relicExclusive.ts`, `src/lib/resolutionRapide.ts`, `src/lib/resolutionExhaustive.ts` | [moteur/reliques.md](moteur/reliques.md) |
| un contrôle de l'algorithme : oracle, différentiel, benchmark | [verification/README.md](verification/README.md) |
| `scripts/lib/diagnosticHarness.ts`, `scripts/diagnostic-harness.ts` | [harnais/mode-d-emploi.md](harnais/mode-d-emploi.md), [harnais/extensions.md](harnais/extensions.md) |
| un script de diagnostic de `scripts/`, le harnais sur les cas réels (`--cas`) | [harnais/scripts.md](harnais/scripts.md) |

## Documents

| Document | Contenu |
| --- | --- |
| [invariants/](invariants/README.md) | Les contraintes critiques de l'Optimizer, chacune avec sa source, un fichier par domaine ; le sommaire dit lesquels lire. |
| [moteur/](moteur/README.md) | Le moteur de recherche tel que le code l'exécute : le chemin d'une recherche, les élagages, la parallélisation, les diagnostics, les artéfacts, l'optimiseur d'artéfacts, les reliques. |
| [verification/README.md](verification/README.md) | Les contrôles qui couvrent l'algorithme de recherche : référence exhaustive, oracles, différentiels, benchmarks, validation sur un compte réel. |
| [harnais/](harnais/README.md) | Le harnais de diagnostic : son mode d'emploi, ses extensions, les cas réels connus et les scripts voisins. |

## Tenir les invariants

### Statut des fichiers

[invariants/](invariants/README.md) est un **index de contraintes critiques**,
pas une source normative. Chaque entrée : une contrainte, impérative ou
descriptive, qui dit ce qui doit rester vrai, suivie de
**`Source : fichier § section`** (référence durable ; un `fichier:ligne`
ne sert qu'au contrôle ponctuel). Un fichier par domaine ; au
démarrage d'un chantier, **les fichiers que le sommaire nomme se lisent en
entier, les autres non**. Leur longueur est un objectif de compacité, **jamais
une consigne de coupe** : une règle qui répond au critère y figure, quitte à en
resserrer la formulation.

Une règle va dans le fichier du domaine qu'on modifie quand on risque de la
casser, une seule fois. Un fichier ajouté ou renommé met à jour les deux tables
du sommaire et le [routage par tâche](../../02-app/optimizer/routage-par-tache.md).

Maintenance : **une règle normative modifiée se modifie dans sa source ET
dans `invariants/`, dans le même commit**. Aucun outil ne vérifie qu'une
`Source : fichier § section` vise encore un titre existant : qui renomme ou
déplace une section cherche son ancien intitulé dans `invariants/`
([../documentation.md](../documentation.md), « Renommer un titre »).

### Critère des invariants

Entre dans `invariants/` une règle qu'**un chantier qui l'ignore casse**,
y compris une règle de méthode dont l'oubli fausse une conclusion (mesure,
harnais) ; pas un résumé de ce qui est vrai, pas une raison. Une relecture
des sections d'état actuel cherche explicitement trois familles, souvent
formulées en description, sans en faire une liste fermée :

- **dérivé de** : une valeur se déduit d'autre chose, jamais saisie ni
  listée à la main ;
- **ordre fixe** : une séquence d'étapes dont l'ordre change le résultat ;
- **constante** : un seuil ou une valeur qui ne découle d'aucune règle plus
  générale et casserait silencieusement si on la changeait ailleurs.

Conduite :

- Se lisent **toutes** les sections d'état actuel touchées, pas seulement
  celles qui semblent candidates : un invariant est souvent une phrase
  perdue dans une description.
- **Aucun fichier d'un dossier `decisions`** n'est une source d'invariants : une
  décision se cite, elle ne se réextrait pas.
- Une règle connue d'un agent (mémoire, habitude) ne **prouve** jamais un
  invariant : elle n'entre que si elle est retrouvée dans une source
  normative du dépôt, avec son `Source : fichier § section`.
- Une règle ajoutée se compare aux `invariants/` existants, pour n'écrire
  que les absentes.
