# Import d’équipes dans l’Optimizer

Modèle pur d’import et conversions du siège, de la prépa RTA, du speed tuning et des recommandations.

Voir aussi : [feat-listes-equipes-et-sauvegarde.md](feat-listes-equipes-et-sauvegarde.md), [feat-listes-et-reservation.md](feat-listes-et-reservation.md).

## Modèle d’import

`src/lib/importEquipes.ts`, `src/lib/importSpeedTuneOptimizer.ts` et
`src/lib/importRecoOptimizer.ts` fournissent
les producteurs purs et le consommateur unique `consommerImportOptimizer`.
L’action commune `importerEquipe` de `useOptimizerState`, instancié dans
`App.tsx`, reçoit un producteur et reste utilisable sans écran monté.

Un `ImportOptimizer` propose un nom et un contenu de liste, des membres (sélecteur précis,
identité d’espèce `com2usId`, libellé et critères partiels), des équipes
(libellé, membres, leader facultatif et lead du jeu entier) et les
monstres ignorés avec leur raison. Les messages accompagnent les valeurs
qui ne peuvent pas être converties. Les critères partiels utilisent l’objet
`vitesse.minimum` pour une VIT minimum de fiche.

## F1 — Importer depuis l’Optimizer

Lorsque l’Optimizer est monté avec un compte, « Importer une équipe ou un
monstre avec ses runes » est toujours affiché près du sélecteur de liste,
dans la liste de travail au bureau (à droite de la liste et de la
recherche, sur leurs deux rangées, à 160 px de large), dans « Monstre & équipement » au téléphone, même lorsque
« Gérer mes listes » est replié. Sans membre résolvable dans aucune
source, le bouton est désactivé et son `title` en donne la raison.
Sans compte, l’écran vide existant remplace l’Optimizer et ne montre pas ce bouton.
La disponibilité se lit sur les sources de la fenêtre (une source non vide
mais inutilisable porte sa raison) ; aucun producteur ne tourne avant le
geste d’import. Les sources sont mémorisées sur leurs données et partagées
entre les deux formats.

Le bouton ouvre la fenêtre d’import commune
([feat-fenetre-import.md](../transverse/feat-fenetre-import.md)), en mode mixte, sur les
sources « Mes équipes », « Decks du jeu » (siège, arène, decks enregistrés, prépa RTA) et
« Recommandations », filtrée sur « Tous les contenus ». Les decks de siège créés dans la
page Siège y restent des decks du jeu, comme avant. On y coche une ou plusieurs équipes,
un bloc entier (un groupe de Mes équipes, toutes les défenses de siège, une
recommandation) par leur case, et des monstres un à un par leur portrait, les deux
ensemble dans un même import (décision de l’utilisateur). Deux actions, toujours (décision de
l’utilisateur) :

- « Ajouter à « liste active » » complète la liste active (désactivé, avec sa raison,
  quand il n’y en a pas) ;
- « Nouvelle liste » (action principale) crée une liste.

Une source sans membre résolvable reste affichée désactivée avec sa raison. Les
recommandations passent par `importerRecoOptimizer`, comme l’export du deck ; une équipe
de Mes équipes par `preparerExportEquipeOptimizer`, sans lien de retour (le lien ne naît
que de l’export depuis Mes équipes). Les producteurs ne tournent qu’au geste d’import ;
la disponibilité du bouton se lit sur les sources.
Échap ou la croix ferment la fenêtre.

L’action appelle le producteur sur les sources courantes, puis le
consommateur unique. Si aucun membre n’est accepté, elle rend le rapport
sans changer la liste, la sélection, les critères ni les résultats.
Tant que la revérification d’un compte réimporté est en attente, l’action
refuse avant le producteur et le dit au rapport, sans changer les listes,
la sélection, le propriétaire, les critères ni les résultats. L’état d’attente
est lu au moment du geste depuis `App.tsx`, même sans nouveau rendu ou avec
un compte arrivé par le dossier SW Exporter. L’import redevient possible
après la revérification. Un import de compte regroupé dans le même rendu
que la relecture du compte conservé est revérifié comme un réimport : la
relecture ne le masque pas, et l’attente se termine.
Sinon l’ajout vérifie l’identifiant sur l’état courant avant toute écriture,
y compris les cibles orphelines ou rejetées réservées par le consommateur.
Une collision rend un refus explicite au rapport, avec aucun monstre ni équipe
importé, sans changer liste, sélection, propriétaire, critères ou résultats.
La transformation rejouée par React sur un état d’entrée inattendu conserve
cet état sans lever d’exception. L’ajout accepté publie ensemble la nouvelle
liste active et toutes ses données ; l’action efface ensuite le propriétaire,
puis appelle `choisirMembre`
sur son premier membre. Ce choix restaure ses critères et efface les
résultats, progression, page, arrêt manuel et détail ouvert, sans lancer
de recherche. La réconciliation garde le propriétaire établi par le
geste ; la prochaine saisie écrit vers ce premier membre seulement.
Hors « Ajouter à la liste active » (ci-dessous, § Consommation), aucune liste existante n’est modifiée ; aucun point de sauvegarde ne l’est jamais.
Après acceptation, l’action commune ouvre l’Optimizer par la route
`#/outils/optimizer`. Un import vide, une collision ou une revérification
en attente rendent leur rapport sans navigation.
Le point d’entrée décide où rendre le rapport, indépendamment de la route.
Seule la fenêtre « Importer une équipe ou un monstre avec ses runes » de l’Optimizer garde son rapport
interne, sans seconde modale. Tous les autres points d’entrée (siège, RTA,
recommandations, speed tuning en page et ses deux modales) reçoivent la modale
portée par `App.tsx`, après acceptation comme après refus, même lorsque la
modale du speed tuning est ouverte au-dessus de l’Optimizer. `App.tsx` prépare
deux actions avec la même navigation : celle de la fenêtre et celle qui ouvre
le rapport global ; les parents relaient chacune à son point d’entrée.
La préparation lit aussi les écritures des listes en attente dans le même
geste React pour attribuer un identifiant libre. La publication ajoute seulement
la nouvelle liste, ses membres, identités, mémoires, équipes et contenu par une
mise à jour fonctionnelle de l’état courant. Une saisie mémorisée, une création,
une modification de liste ou une revérification précédant l’import dans le même
geste reste conservée ; aucun état existant n’est republié depuis un ancien rendu.

Le rapport se lit dans le pied de la fenêtre : nom de la liste,
nombre de monstres et d’équipes, membres ignorés et raisons, messages du
consommateur, dont les leads non appliqués. Un import refusé laisse la
fenêtre ouverte sur son rapport. Un import réussi la ferme, et le bouton « Importer une
équipe » affiche « ✓ Liste créée » (ou « ✓ Ajouté à la liste ») pendant deux secondes, aux deux formats,
sans changer de largeur (les libellés occupent la même case) ; au téléphone, « Gérer mes listes » se déplie et s’illumine un
instant avec la liste active. Le rapport complet se relit en rouvrant la
fenêtre. Il se conserve jusqu’au choix
suivant ou au démontage de l’écran. Un seul rapport appartient à l’écran :
passer du bureau au téléphone le conserve et permet de le relire en rouvrant
la fenêtre. Si toutes les sources deviennent inutilisables, le bouton reste
désactivé avec sa raison : le rapport déjà ouvert reste lisible, mais une fois
fermé il ne peut être rouvert avant le retour d’une source utilisable. Le rapport
reste conservé pendant cette indisponibilité.
Au bureau, le bouton termine la ligne de « Liste active » et « Contenu »,
à leur hauteur. Au
téléphone, il suit la recherche et le monstre choisi, au-dessus de « Gérer
mes listes », hors de son dépliement, sur toute la largeur ; un import qui
crée une liste déplie « Gérer mes listes » pour la montrer. La ligne du monstre
choisi garde sa hauteur lorsqu’elle est vide ; un nom long reste sur une
ligne, tronqué avec son texte complet en `title`, pour que le premier import
ne déplace pas l’ancre. La fenêtre et son rapport sortent du flux.

## F4 — Exporter depuis le siège

« Exporter vers l'Optimizer » appelle la même action que l’import interne :
toutes les défenses depuis la page Défense, une défense ou une offense depuis
sa carte, repliée comme dépliée. Le filtre de recherche du siège ne réduit pas
l’export de la page. Les producteurs de siège et le consommateur sont communs.
Un clic crée la liste, choisit le premier membre, restaure ses critères puis
ouvre l’Optimizer. Les données existantes et le point de sauvegarde restent intacts.

Sans compte chargé (Box et inventaire de runes vides), ou sans monstre
importable selon le producteur, le contrôle reste affiché, désactivé avec
la raison en `title`. La disponibilité utilise les sources du compte et se
recalcule à leur changement ; le geste rappelle le producteur sur les sources
courantes. Un refus de revérification, une collision ou un import devenu vide
gardent la page et ses contrôles en place.
Le rapport de l’export est une modale portée par `App.tsx`, lisible au bureau
et au téléphone après la navigation comme après un refus : comptes, membres
ignorés et messages. La croix, Échap ou le clic extérieur le ferment.
Son ouverture sort du flux et ne déplace aucun bouton de siège.

## Exporter la prépa RTA et un deck recommandé

La page « Ma prépa » propose « Exporter vers l'Optimizer » dans sa barre
d’actions au bureau et dans « Options » au téléphone. Elle transmet toute
la prépa avec ses vitesses à `importerPrepaRtaOptimizer`, indépendamment
des sections et des filtres affichés : liste Arène, sans équipe ni lead.

Chaque deck recommandé propose la même action dans sa ligne, repliée ou
dépliée, dans les deux vues (Défenses et Decks) de la page. Un clic transmet uniquement
ce deck à `importerRecoOptimizer` : liste Guilde, équipe, minimums, premier
runage, propriétés d’artéfact et lead du slot 0. Les exemplaires suivent
la confrontation commune décrite dans la conversion du deck recommandé.

Ces actions réutilisent `importerEquipe` avec navigation et la modale du
rapport portée par `App.tsx`. Sans compte (Box et runes vides) ou sans membre
importable, elles restent présentes, désactivées avec leur raison en `title`.
Leur disponibilité se dérive du producteur sur les sources courantes ; au
geste, l’action rappelle ce même producteur. Un refus garde la route et
les contrôles en place ; le rapport sort du flux dans les deux formats.

## Conversions du siège et de la prépa RTA

`importerDefensesSiegeOptimizer` propose « Défenses de siège » et une équipe
par défense. `importerOffenseSiegeOptimizer` reçoit l’identifiant d’un deck
et propose « Offense de siège ». Les sélecteurs restent ceux des slots de
leur source, même sans rune équipée ; aucun exemplaire Box ne les remplace.
Le slot 0 désigne le leader et fournit son `leaderSkill`, jamais le nombre
`SiegeTeam.lead`. Le lead conserve sa portée et son élément, y compris
s’il est inactif en Guilde ou sans effet calculé. Le contenu de liste est `guilde`.
Un slot vide n’est pas un monstre ignoré ; une espèce inconnue, une identité
inutilisable ou un exemplaire sans équipement résolvable est signalé.

Seul l’import du compte pose un équipement sur un slot de siège ou une
entrée de la prépa RTA. Un monstre placé à la main n’en a pas : il se résout
comme un monstre non possédé, aux stats de base 6★ niveau max de son espèce,
sans rune ni artéfact, sous le sélecteur de sa source
(`resolveExclusionEntry`, `src/lib/optimizerExclusion.ts`). Une équipe
composée à la main s’exporte donc entière, et ses monstres paraissent dans la
liste de l’Optimizer. « Sans équipement résolvable » ne désigne plus que le
slot dont le monstre est inconnu ; un monstre créé de toutes pièces, sans
identité d’espèce, reste ignoré pour son identité.

`importerPrepaRtaOptimizer` propose « Prépa RTA », prend toutes les entrées
et leurs sélecteurs RTA, sans aucune équipe ni lead importé. Les sections
ne filtrent pas la prépa. Son contenu de liste est `rta`, même sans équipe.
Le consommateur dédoublonne par sélecteur,
jamais par espèce : deux slots d’une même espèce restent deux membres.

Pour RTA et chaque slot de siège, la vitesse saisie est `runeSpeed` :
elle contient déjà le bonus Swift à plat. La VIT minimum de fiche importée
est `monster.stats.speed + runeSpeed`, sans lead, compétence d’invocateur,
buff, tick cible ou gain de passif. Source de cette convention :
`src/lib/speedTuneDeck.ts`, `deckPourSpeedTune` ; la fiche est distincte de
la vitesse de combat. Une vitesse absente ne pose aucun minimum ; une
vitesse ou une base non finie, négative ou absente ne se convertit pas et
le rapport le dit. Aucun set ni équipement porté n’est imposé comme critère.

## F3 — Conversion du speed tuning

`importerSpeedTuneOptimizer` reçoit les lignes, le lead de « Ton équipe »,
les sources du compte et, facultativement, le `DeckInitial` de la modale.
Il propose une liste « Speed tuning » de contenu `guilde` et une équipe
« Ton équipe ». Toutes les lignes du camp allié sont prises, même masquées ;
les adversaires ne sont pas exportés. Une ligne sans monstre résolu ou sans
vitesse saisie valide est ignorée et comptée avec sa raison. Zéro est une
vitesse saisie. Après filtrage, 0 membre ne crée rien ; 1 ou plus de 6 membres
restent sans équipe. Le rapport nomme le lead du camp appliqué à personne.

Le minimum `vitesse.minimum` est la VIT de fiche :
`ligne.monster.stats.speed + ligne.runeSpeed`. La saisie contient déjà Swift
à plat, arrondi au supérieur, comme `computeStats` ; ni totem, lead, buff,
gain de passif ni fenêtre de l’analyse n’entrent dans ce minimum. Une ligne
Swift sélectionne seulement `['swift']` (quatre pièces, deux libres).
Sinon, aucun set n’est sélectionné et le rapport demande d’en choisir un.
« Effet aug. VIT » positif pose le verrou `{ code: 206, min: valeurSaisie }`
sur le cumul de la paire d’artéfacts. Une valeur nulle ou zéro ne pose aucun
verrou ; une valeur invalide n’est pas importée et le rapport le dit.

Ce minimum et ce verrou ne servent que **sans plan de speed tune** : quand
l’export pose un plan sur l’équipe (au moins deux membres, ordre voulu complet),
chaque membre d’une ligne visible reçoit à la place la
[contrainte de speed tune](feat-contrainte-speed-tune.md), et le minimum et le
verrou ne reviennent qu’au détachement ; le membre d’une ligne masquée garde
le minimum et le verrou. Sans plan, la VIT minimum **ne garantit
pas l’ordre des tours** : un build peut dépasser le minimum, changer
d’amplification ou différer en Swift. Exemple chiffré avec base 101,
lead 0 et totem 15 % : 100 points plats de runes avec Swift donnent une saisie
126 et une fiche 227. `combatSpeed` donne 242, car il retire les 26 points
Swift plats puis arrondit une seule fois 40 % de la base (41 points).
Sans Swift, 126 points plats donnent la même fiche 227 mais un combat à 243
(totem arrondi à 16). L’écart est **un point**, malgré un même minimum de fiche.

Un deck d’origine d’**arène** n’est pas un deck de siège : il n’est pas
cherché, et chaque ligne suit la règle sans deck (exemplaire de la Box) ; un
deck de l’**arène dimensionnelle** fait ignorer toutes les lignes
(`deckDimensionnel`) — voir ../speed-tuning/feat-export-optimizer.md.

Avec un deck d’origine de siège, chaque espèce retrouve le premier slot disponible
de ce deck ; les slots sont consommés dans leur ordre pour les copies d’une
même espèce. Le slot 0 désigne le leader s’il est retenu. Le lead importé est
toutefois celui du camp actuel, avec portée et élément, même s’il a été changé.
Un deck introuvable ou un slot sans équipement résolvable fait ignorer la ligne,
sans la remplacer silencieusement par une copie Box. Une ligne ajoutée qui ne
correspond à aucun slot disponible utilise la règle sans deck et le rapport
le signale. En page, sans deck d’origine, `retrouverDeckCompositionOptimizer`
cherche la composition exacte du camp allié actuel, hors ordre mais avec le
nombre de copies de chaque espèce. Toutes les lignes alliées comptent avant
filtrage des vitesses ; les adversaires sont exclus. Une identité non résolue
empêche de retrouver un deck. Le premier deck convient : défenses dans leur
ordre, puis offenses dans leur ordre. Ses slots fournissent les exemplaires
et son slot 0 le leader ; un slot sans équipement résolvable est ignoré,
sans remplacement Box. La page ne conserve aucune provenance dans ses lignes.
Sans composition retrouvée, le premier exemplaire résolvable est choisi dans
l’ordre Box, RTA, défense, offense, même sans rune. `unowned` ne sert que si
l’espèce est absente de ces quatre sources.

Le producteur garde le lead sur l’équipe ; ses effets par élément sont dérivés
par `leadEffectifMembreOptimizer`, puis l’écran les écrit dans le lead
personnel de chaque membre. Voir
feat-listes-equipes-et-sauvegarde.md § Lead effectif d’un membre.

## F3b — Conversion d’un deck recommandé

`importerRecoOptimizer` reçoit un `RecoDeck` et les sources du compte. Il
propose une liste de contenu `guilde`, nommée comme le deck (« Deck recommandé »
si le nom est vide), et une équipe. Le slot 0 de la recommandation désigne
le leader et fournit son `leaderSkill` entier, avec sa portée et son élément ;
le leader n’est pas déduit de l’ordre du deck réel. Un slot vide ne compte
pas comme ignoré. Un monstre inconnu ou une identité inutilisable est
ignoré avec sa raison. Après filtrage, 0 membre ne crée rien ; 1 ou plus de
6 membres restent sans équipe, avec le lead de la source nommé comme non
appliqué à quiconque. Le producteur n’écrit aucun lead dans les critères
personnels.

La fonction commune `retrouverDeckCompositionOptimizer` appelle `matchDeck`
avec `contexteConfrontationReco`, le constructeur que l’écran des
recommandations utilise aussi : tous les builds, défenses et offenses,
réserve 6★ de la Box. Elle reprend la meilleure équipe selon les critères,
la première en cas d’égalité. Si cette équipe est une offense, les espèces
retrouvent ses slots, copies consommées dans l’ordre des slots. Sans offense
retenue, ou pour une occurrence qui n’a plus de slot distinct dans cette
offense, le repli choisit le premier exemplaire résolvable dans l’ordre
offense, Box, RTA, défense, même sans rune, en excluant les sélecteurs déjà pris.
Le repli faute de slot est dit au rapport. La confrontation garde le dernier
build résolvable par espèce dans une équipe ; l’import garde une occurrence
par slot distinct. Quand le sélecteur importé diffère de celui jugé par la
confrontation, y compris si elle retenait une défense, le rapport le dit.
`unowned` ne sert que si l’espèce est absente de toutes les sources ; un
sélecteur non possédé déjà pris ne se réutilise pas non plus.
Une collaboration et sa version SW (`jumeauCollab`) sont la même espèce, comme
pour la confrontation : un Werner possédé sert le Satoru Gojo du deck, dans
l’offense retenue comme au repli, et le membre prend l’identité du monstre
possédé. `unowned` ne sert que si aucune des deux faces n’est possédée.
Une espèce possédée sans équipement résolvable est ignorée, jamais déclarée
non possédée ; des copies épuisées sont ignorées avec raison. Un slot existant
mais sans équipement résolvable du deck retenu n’est pas remplacé par la Box.

L'**ordre de tour** du slot devient le rang du membre, et le raccourci « Tick
rapide » ou « Tick lent » allumé sur sa VIT devient son tick (`tickAtteint`, le même
calcul que l'écran des recommandations, lead du deck compris ; aucun pour un runage
tout en Swift). Sur une liste existante, un membre déjà là prend le rang importé et
garde son propre tick ([feat-ordre-et-tick.md](feat-ordre-et-tick.md)).

Les minimums strictement positifs de `RecoSlot.stats` sont des **totaux de
fiche**, comme dans `recoMatch.ts` : aucune base soustraite. La VIT passe par
`vitesse.minimum`, les sept autres statistiques par `minStats`. Une valeur
non finie ou une statistique inconnue n’est pas importée et figure au rapport.
RES et Précision peuvent compter les auras dans l’Optimizer selon son réglage,
alors que la confrontation juge la fiche seule ; le rapport dit cet écart.
Seul `setOptions[0]` est importé, répétitions comprises, y compris 4+2,
2+2+2 et 4 seul. Un premier runage vide laisse le membre sans set et le dit ;
les autres possibilités ne le remplacent pas. Un set inconnu, le joker
Intangible demandé ou une combinaison de plus de six pièces ne se convertit pas.

Les propriétés d’artéfact deviennent des `LigneVerrouillee` : minimum **0,1
pour le code 218**, **1 pour tous les autres codes reconnus**, anciennes
lignes comprises. Ces seuils incluent les anciennes valeurs ; ils ne se
déduisent pas des minima de tirage actuels. Le code et la sorte sont vérifiés
par `isArtifactSub` puis `artifactSubKinds` avant conversion ; une principale,
un code inconnu ou une sorte impossible n’est pas importé et le rapport le dit.
Chaque code commun est importé une seule fois sur le cumul de la paire.
Demandé sur une seule sorte, le rapport nomme cette sorte et explique que
le verrou porte sur le cumul : un code commun peut être porté
par l’une ou l’autre pièce. Un code propre conserve la seule sorte compatible
avec le jeu ; le rapport la nomme, sans inventer une compatibilité.
Demandé sur les deux pièces, **une seule présence sur la paire suffit** à
l’import, et le rapport le précise : un build peut satisfaire le verrou
importé tout en échouant à la recommandation, qui exige la présence par sorte.

## Consommation dans une nouvelle liste ou la liste active

Le consommateur reçoit le stockage, la liste active, l’import, les sources
actuelles du compte et un identifiant proposé par l’appelant. Il rend le
nouveau stockage, la nouvelle liste active et un rapport, sans effet de bord.
Le nom et les identifiants sont suffixés en cas de collision ; les identifiants
occupés par des mémoires, des équipes, des contenus de liste ou des rejets sont aussi réservés.
Pour l’identifiant de la nouvelle liste, les identités réservent aussi leur
`listId`, même seules après une ancienne suppression de liste, ainsi que les
rejets d’identité dont le `listId` reste lisible. Ces données restent intactes ;
le nouveau membre reçoit une identité de son espèce dans la liste suffixée,
sans reprendre une identité orpheline ni réactiver un rejet.
Un rejet d’identité sans `listId` lisible reste conservé tel quel et ne réserve
aucun identifiant de liste ; sa clé brute ne sert jamais à déduire cette cible.
Un import sans membre accepté ne crée rien et conserve la liste active,
avec un message explicite. Un contenu d’import inconnu est refusé explicitement,
sans modifier le stockage. Le contenu accepté est ajouté à `listContents` pour
la nouvelle liste seulement, même sans équipe.

Chaque sélecteur est résolu et son espèce vérifiée avant écriture. Un doublon
garde la première occurrence ; une identité différente ou un sélecteur
introuvable est ignoré avec sa raison. Chaque mémoire acceptée est construite
par `completerCriteresImport` sur la base complète de l’exemplaire actuel,
jamais sur des critères affichés ou une mémoire d’une autre liste. L’écriture
utilise `enregistrerMemoireMembre` et conserve l’identité d’espèce. Des critères
refusés n’ajoutent pas le membre. RTA et siège suivent leur sélecteur : une
autre copie de la même espèce dans la même entrée reçoit les critères ;
le remplacement de copie n’est pas détectable.

Avec une **cible** (`consommerImportOptimizer(…, cible)`, le geste « Ajouter à la
liste active »), l’import complète cette liste au lieu d’en créer une : son nom, son
contenu, ses membres et ses builds validés restent. Une cible disparue refuse l’import
(« Import refusé : la liste visée n’existe plus. »). Un exemplaire déjà dans la liste est ignoré avec sa
raison (« Déjà dans la liste. »), mais garde sa place dans l’équipe importée ; un build
proposé dont une pièce est déjà réservée par un build validé de la liste n’est pas
validé, comme entre deux builds de l’import. Le rapport porte alors `listeCompletee` au
lieu de `listeCreee` ; `useOptimizerLists.completerParImport` publie les ajouts.

Sans cible, seule une nouvelle liste et ses membres, mémoires, équipes et contenu sont ajoutés.
Aucune liste existante, mémoire existante, équipe existante, valeur rejetée,
contenu existant ou build validé n’est remplacé ni supprimé. Les producteurs du
siège, de la prépa RTA et des recommandations ne valident aucun build : aucune rune
ni paire d’artéfacts n’est réservée.

Seul l’export d’une équipe de « Mes équipes »
([feat-equipes.md](../compte/feat-equipes.md)) propose des builds à valider
(`buildsAValider`) : les 6 runes, la paire et la relique enregistrées d’un membre
accepté. Ils se valident dans la nouvelle liste, dans leur ordre ; une rune ou un
artéfact **présent** déjà pris par un build précédent de la proposition refuse le
build suivant, et le rapport le dit. Une pièce absente de l’inventaire reste dans
le build comme manquante, sans réservation. Le rapport donne les identifiants des
équipes créées (`equipesCreeesIds`), qui fixent le lien de retour, et pour chacune sa
place dans la proposition (`equipesCreeesIndices`) : un groupe de Mes équipes, exporté
en une liste, y retrouve chacune de ses équipes.

## Équipes et leads après filtrage

Les équipes sont créées par `equipeApresFiltrageOptimizer`, après le filtrage
des membres : 2 à 6 membres distincts, chacun dans une équipe au plus.
Avec 0, 1 ou plus de 6 membres, aucune équipe n’est créée ; les membres
acceptés restent dans la nouvelle liste. Le rapport nomme l’équipe et le
lead de la source non appliqué, même si aucun membre ne reste. Un leader
écarté n’est pas remplacé automatiquement.

Le producteur ne copie jamais le lead d’une source dans les critères
personnels de ses membres. Sans équipe, ils gardent donc leur base complète
complétée seulement par les critères importés. Dans une équipe, le lead
effectif est dérivé par `leadEffectifMembreOptimizer`, selon le contenu de sa
liste et l’élément du membre, puis écrit comme lead personnel de chaque membre
par la synchronisation de l’écran. Un lead conservé mais sans effet calculé
porte son motif dans le rapport.
