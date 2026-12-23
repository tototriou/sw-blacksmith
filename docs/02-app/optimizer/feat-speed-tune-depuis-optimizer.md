# Régler le speed tune depuis l'Optimizer

Une équipe de n'importe quelle liste ouvre l'outil de speed tuning en modale, prérempli avec son
plan ou ses membres. « Appliquer à l'équipe » remplace son plan sans créer de liste : la zone et
le verdict de chaque membre se recalculent. Le même geste corrige un plan mal réglé. L'analyse
est déjà lancée à l'ouverture, et la Rapidité cochée dans l'outil passe dans les sets recherchés.

Voir aussi : [feat-contrainte-speed-tune.md](feat-contrainte-speed-tune.md) (le plan, les liens,
la zone), [../speed-tuning/feat-export-optimizer.md](../speed-tuning/feat-export-optimizer.md)
(l'export qui crée une liste).

## Points d'entrée

- **Sur l'équipe** (tête de l'équipe, quel que soit le contenu de la liste, sans contenu compris) : un bouton
  « Speed tune » mis en avant, à l'icône de l'outil Speed tuning (l'icône seule au doigt, pour que le numéro de l'équipe tienne), sur la ligne de l'en-tête à côté de « Modifier l'équipe », nommé pour les lecteurs d'écran « Régler le speed tune » quand l'équipe n'a pas de
  plan, « Modifier le speed tune » quand elle en a un.
- **Dans l'encart « Speed tune »** d'un membre, **au téléphone seulement** : « Modifier le
  speed tune », à côté de « Détacher ». Il ouvre la modale de l'équipe du membre. Au téléphone,
  la liste des équipes est dans un autre panneau ; au bureau, elle est à côté et le bouton y
  ferait doublon.

## État de la modale

La modale travaille sur un **état à part**, jamais sur celui de la page Speed tuning : ouvrir,
régler puis fermer ne change rien à ce que la page contient. Ses clés portent le préfixe de
l'outil (`speedTune.optimizer.`) pour être remises à zéro avec lui au changement de compte, et
sont vidées à chaque ouverture : la modale repart toujours de l'équipe, jamais d'une ouverture
précédente.

### Préremplissage depuis le plan

L'équipe a un plan : chaque ligne du plan redevient une ligne de l'outil.

- Monstre (par son identifiant, dans le bestiaire), camp, vitesse de runes, Rapidité, sets,
  Effet aug. VIT, cumuls de passif, passif actif : ceux du plan, **recalculs compris** (ce que
  « Recalculer » ou « Restaurer » y a écrit).
- Les cases saisies des deux grilles reviennent comme saisies. Les cases automatiques sont
  celles de la **projection du plan** (`projecteur` : choix tels quels, `deviner: false`, saisies
  prioritaires, zéro compris), posées comme automatiques, puis l'analyse d'ouverture passe
  (section suivante). La projection attend les kits de **toutes** les lignes du plan, des
  deux camps ; d'ici là, la modale dit « lecture des kits ».
- Leads des deux camps, sorts, sorts du second tour, cibles et remplissages choisis, ordre voulu
  (rangé, donc figé) : ceux du plan. Une ligne sans sort choisi dans le plan reste sans choix :
  l'analyse d'ouverture lui donne celui de son kit. « Aucun sort » choisi à la main (chaîne vide)
  reste « aucun sort ».
- Un adversaire de référence revient **tel quel**, référence comprise (`ennemi:ref:<id>`, aux
  valeurs du plan). Réglé à la main dans l'outil, il est gardé comme tel dans le plan
  (`LignePlan.referenceReglee`) et revient en adversaire ordinaire, que l'analyse ne repose jamais.
- Une ligne dont le monstre manque au bestiaire ne peut pas revenir : la modale ne s'ouvre pas
  et dit lequel (appliquer sans lui supprimerait sa ligne du plan).

### Préremplissage sans plan

L'équipe n'a pas de plan : « Ton équipe » reçoit ses membres, dans l'ordre de l'équipe (deux
exemplaires du même monstre font deux lignes : `allie:<id>` puis `allie:<id>~2`), avec les
entrées de leur build validé exploitable, sinon de l'équipement porté (le même adaptateur que la
zone : vitesse de runes `fiche − base`, Rapidité des sets activés, sets, Effet aug. VIT de la
paire). Un membre sans équipement complet (moins de six runes) et sans build validé exploitable
arrive avec une vitesse de runes vide, à saisir, comme une ligne ajoutée à la main ; l'outil
refuse l'application tant qu'une vitesse de runes alliée manque (nouveau motif de refus,
« vitesse de runes de X à saisir » : le plan compterait sinon 0). Le camp adverse est vide ; l'analyse pose
l'adversaire de référence comme à l'ordinaire.

Le **contenu de la liste** donne le reste :

| Contenu de liste | Contenu de l'outil (par tick) | Leads de VIT comptés, en plus des leads généraux et d'élément |
| --- | --- | --- |
| Guilde | Siège · Arène (7 %) | guilde |
| Arène | Siège · Arène (7 %) | arène |
| RTA | RTA (1,5 %) | arène |
| Donjon | Siège · Arène (7 %) | donjon |
| Raid des mondes | Raid (4,5 %) | donjon |
| Autre, ou aucun | Siège · Arène (7 %) | aucun |

- Le tick est celui de `contenuDuTick`, le même que sur les cartes
  ([feat-ordre-et-tick.md](feat-ordre-et-tick.md)) ; les leads suivent
  `ACTIVITE_LEADS_OPTIMIZER`, comme le lead effectif d'un membre.
- ⚠️ L'outil applique la règle du siège : un lead d'arène ou de donjon actif dans la liste lui est
  remis sans sa zone (`leadVitessePourOutil`), sinon il le compterait pour 0. Un lead qui n'agit
  pas dans le contenu donne « Sans ».
- Un plan garde le contenu et le lead où il a été réglé, même si la liste change de contenu
  ensuite : ses vitesses en dépendent. Le contenu se change dans l'outil.

### L'analyse à l'ouverture

L'analyse part **toute seule**, une fois, dès que les kits de « Ton équipe » sont lus, avec ou sans
plan : le verdict est là sans cliquer « Analyser ». Avant elle, « Appliquer » attend (« lecture des
kits »).

Sur un plan, elle ne défait rien de ce qui a été réglé :

- les cases saisies gardent leur valeur à leur tick, zéro compris ;
- le camp d'en face reste celui du plan : une équipe déjà réglée retrouve son plateau, donc son
  verdict. Un adversaire supprimé avant « Appliquer », référence comprise, ne revient pas : c'est la
  façon de ne juger que l'ordre de l'équipe, sans se soucier de se faire cut ;
- l'ordre voulu et les sorts choisis restent ; un sort absent vient du kit.

Ensuite, l'outil se comporte comme la page après une analyse : changer un sort la relance,
« Relancer » repose l'adversaire de référence, et changer une vitesse ne relance rien. Rien n'est
écrit dans l'équipe avant « Appliquer ».

## Appliquer à l'équipe

Dans la modale ouverte depuis l'Optimizer, le bouton « Exporter vers l'Optimizer » devient
« Appliquer à l'équipe ». Il construit le plan par le même constructeur que l'export
(`planDepuisSpeedTune`) :

- **refus** (ordre vide ou incomplet, occurrences inversées, ligne en double (même uid), case de
  provenance inconnue, moins de deux alliés) : rien n'est écrit, la modale reste ouverte et dit
  la raison dans les mots du rapport d'export ;
- **verdict différent** : le verdict du plan construit n'est pas celui que l'outil affiche (une
  vitesse changée sans relancer l'analyse laisse des cases automatiques d'avant) : une
  confirmation le dit (« le verdict affiché n'est pas celui du plan : relance l'analyse ou
  applique quand même »), son défaut est d'annuler ;
- **kits en lecture** : « Appliquer » attend les kits de toutes les lignes de l'outil, une ligne
  ajoutée comprise (sans eux, le plan perdrait sorts et gains de passif) ; la modale dit « lecture
  des kits » ;
- **plan construit** : il remplace celui de l'équipe, et la modale se ferme.

Les liens se reconstruisent sur le nouveau plan :

- un lien existant est gardé, sélecteur et état (attaché ou détaché) compris, tant que sa ligne
  (même uid) existe dans le nouveau plan **et** que son membre est encore dans l'équipe ; le lien
  d'un membre retiré de l'équipe tombe ;
- chaque ligne alliée restée sans lien reçoit, dans l'ordre des lignes, le premier membre de
  l'équipe non encore lié dont le monstre (identifiant du bestiaire) est celui de la ligne, au plus
  un ; ce lien est attaché. Deux exemplaires du même monstre se partagent ainsi ses lignes
  (`allie:<id>`, `allie:<id>~2`) dans l'ordre de l'équipe ;
- les valeurs de repli suivent la ligne (`base + vitesse de runes`, son Effet aug. VIT), comme
  après « Recalculer » ;
- une ligne alliée sans membre reste figée faute de membre ;
- un membre sans ligne (son monstre retiré de « Ton équipe ») perd son lien : s'il était
  attaché, ses critères reçoivent ses valeurs de repli comme par « Détacher » : dans l'écran s'il
  est le membre affiché, sinon dans sa mémoire (la base complète des critères s'il n'en a pas
  encore) ; s'il était détaché, ses critères ne bougent pas.

La **Rapidité** cochée sur une ligne passe dans les sets recherchés de son membre, affiché ou non
(`setsAvecSwift`) : la zone suppose ses 25 %, une recherche sans elle viserait une vitesse que ses
sets ne donnent pas.

- Elle s'ajoute aux sets déjà choisis s'ils tiennent ensemble sur six runes ; sinon elle passe
  devant, et les autres restent dans leur ordre tant qu'ils tiennent (Violent + Volonté devient
  Rapidité + Volonté).
- Décochée, elle se retire des sets si le plan précédent la portait ; choisie à la main sans que le
  speed tune l'ait posée, elle reste.
- Un membre détaché garde ses sets, comme ses autres critères.

L'origine du plan (« Restaurer ») devient celle du nouveau plan : appliquer est un nouveau
réglage, pas un recalcul. Une ligne recalculée perd donc la valeur d'origine qu'elle gardait ;
quand le plan chargé en porte, la modale le dit au-dessus du bouton (« Appliquer remplace les
valeurs d'origine du speed tuning »). Les builds validés ne sont pas touchés ; le verdict et les
écarts se recalculent avec eux.

## Code

- `src/lib/speedTuneDepuisPlan.ts` : l'état rouvert (`etatDepuisPlan`, `etatDepuisMembres`,
  `ouvertureDeLEquipe`), le geste jugé (`jugerApplication`, `perdOrigine`), le plan appliqué
  (`appliquerPlanALEquipe`, `criteresAvecRepli`, `swiftAReporter`, `setsAvecSwift`). Tests : `tests/speed-tune-depuis-plan.test.ts`.
- `src/hooks/useSpeedTune.ts` : l'espace `speedTune.optimizer.`, le chargement et l'analyse à
  l'ouverture (`analyser({ respecterPlan })`) ;
  `src/components/outils/SpeedTuningSection.tsx` : « Appliquer à l'équipe » et sa confirmation.
  Rendu : `testRenduSpeedTuneAppliquer` (`tests/rendu/speed-tune.test.tsx`).
- `src/hooks/useSpeedTuneDepuisOptimizer.ts` : ouvrir, appliquer, poser les replis et la
  Rapidité ; monté par
  `OptimizerSection.tsx`, bouton dans `MonstresDeLaListe.tsx` et dans `SpeedTuneEncart.tsx`.
  Branchement aux deux formats : `tests/rendu/optimizer-speed-tune-outil-preuves.ts`.

## Limites

- Un seul plan par équipe ; la modale ne garde pas d'historique.
- L'adversaire de référence se pose dans tous les contenus, donjons et raids compris : le supprimer
  suffit pour ne juger que l'ordre de l'équipe.
