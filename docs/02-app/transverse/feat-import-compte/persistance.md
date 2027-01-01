# Import de compte — persistance optionnelle du compte

Partie de [Import d'un compte SWEX](README.md).

## Persistance optionnelle du compte — [accountStore.ts](src/lib/accountStore.ts)

Stockage **IndexedDB**, pour rendre le ré-import facultatif. Déclenché par le
réglage **« Garder mes données »** ([usePersistence.ts](src/hooks/usePersistence.ts)),
dans les réglages (bloc « Mes données ») — un seul réglage pour toute l'app, le
compte compris.

### ⚠️ Pourquoi pas `localStorage`

1. **Ça ne rentre pas.** Quota ~5 Mo par origine, souvent compté en UTF-16. Le
   modèle utile d'un gros compte pèse **2,2 Mo** (box 0,73 + runes 0,91 +
   artéfacts 0,53), soit ~4,4 Mo de quota. L'export brut fait 5 à 8 Mo.
2. **Le danger n'est pas de perdre le compte, c'est de perdre le reste.** Prépa
   RTA, équipes, recommandations, catégories et monstres perso partagent ce même
   budget — et ceux-là sont **écrits à la main**, irremplaçables. Le compte se
   réimporte en deux secondes. Un `QuotaExceededError` doit rester impossible.
3. `localStorage` est **synchrone** : sérialiser 2 Mo bloque le thread principal.

IndexedDB n'a aucun de ces défauts, et son **structured clone** évite le
`JSON.stringify` à l'écriture comme le re-parse à la lecture.

### Ce qu'on stocke

Une base `swblacksmith`, un store `account`, **une clé fixe** `current` :
`{ schema, savedAt, wizardId?, box, runes, artifacts, relics, crafts, usedRuneIds, relicUsageById, runeMarkerLabels, arenaDecks?, decksEnregistres?, artefactsRta? }`.

- ⚠️ **Une base nommée `sw-forge` est reprise.**
  À la première ouverture, `reprendreAncienneBase` recopie son compte dans la
  base courante, le RELIT, puis la supprime — avant toute opération de la
  file, sinon la première lecture rendrait « aucun compte ». Un compte déjà
  présent dans la base courante fait foi. Copie impossible : la base
  `sw-forge` reste, reprise au lancement suivant. ⚠️ `indexedDB.open` créerait
  une base absente : la création est annulée (`oldVersion === 0`), aucune base
  `sw-forge` vide n'apparaît.

- ⚠️ **La sortie des extracteurs (`BoxMonster[]`), jamais l'état affiché
  (`BoxItem[]`).** Un `BoxItem` embarque l'objet `Monster` complet : ça duplique
  ~0,25 Mo, mais surtout ça **fige** la résolution `com2usId → Monster`. Le jour
  où `monsters.json` gagne un monstre, un compte enregistré resterait aveugle.
  En gardant la sortie brute, on re-mappe à chaque démarrage avec les données du
  jour.
- ⚠️ **Un seul compte, celui affiché.** Les JSON d'autres joueurs importés
  dans la comparaison restent en mémoire, comme les courbes partagées. Au
  bureau, les comptes quittés attendent hors de cette base
  ([feat-travail-par-compte.md](../feat-travail-par-compte.md)).
- ⚠️ **`wizardId` est facultatif**, comme le nom du compte : il reconnaît le
  compte après un rechargement. Jamais affiché.
- ⚠️ **`usedRuneIds` est stocké, pas recalculé.** Les decks ne vivent que dans
  l'**export brut**, qu'on ne conserve jamais (5 à 8 Mo) : sans cette liste, le
  filtre « Runes utilisées » s'éteindrait à chaque rechargement d'un compte
  conservé. Quelques milliers d'entiers, négligeable à côté des runes. Elle est
  rangée **par périmètre** (un tableau par clé) : une liste plate est rejetée à
  la lecture.
- ⚠️ **`runeMarkerLabels` aussi** : `markers` ne vit que dans l'export brut. Le
  marqueur de chaque rune, lui, voyage dans `runes` (`RuneDetail.marker`).
- ⚠️ **`arenaDecks` est facultatif**, sans incrément du schéma : les decks
  d'arène (`parseArenaDecks`), sources de « Mes équipes ». Un compte conservé
  avant ce champ se relit sans eux, et la page dit de réimporter pour les lire ;
  l'incrément aurait rejeté tous les comptes conservés pour une source d'import.
- ⚠️ **`decksEnregistres` aussi**, pour la même raison : les decks enregistrés du
  jeu (`parseDecksEnregistres`, [decks-enregistres.md](decks-enregistres.md)),
  sources de « Mes équipes ». Mal formé, il est oublié, pas le compte.
- ⚠️ **`artefactsRta` aussi** : les artéfacts des presets RTA (`parseArtefactsRta`),
  que le [tri des artéfacts](../../compte/feat-tri-artefacts.md) ne propose jamais
  à la vente. Absent, seules les pièces portées sont protégées, et le tri demande de réimporter.
- `schema` (`ACCOUNT_SCHEMA`, **7**) est à **incrémenter dès qu'un extracteur
  produit un champ de plus** : un enregistrement d'un autre schéma est ignoré à
  la lecture, et l'app invite à réimporter — sinon elle afficherait des
  chiffres incomplets en silence. Le 7 porte l'inventaire de reliques
  (`relics`, `relicUsageById`), les marqueurs de runes et les runes utilisées
  par périmètre (voir [compte/](../../compte/)).
- ⚠️ Un enregistrement au schéma 7 mais incomplet est rejeté par la
  **validation** des champs, pas par le numéro — vérifié dans
  `tests/stockage.test.ts`.
- `exportedAt` est la date **de l'export** (`tvalue`), pas de l'enregistrement —
  voir « Âge du compte » plus bas. `savedAt` ne sert qu'au diagnostic.

### Concurrence

Ce sont les **premières écritures asynchrones** de l'app. Toutes les opérations
passent par une **file sérielle** : elles s'exécutent dans l'ordre où
l'utilisateur les a déclenchées (le parse étant synchrone, cet ordre est celui
des clics). Deux conséquences voulues :

- deux imports coup sur coup → **le dernier gagne**, quel que soit l'ordre
  d'achèvement des transactions ;
- une purge déclenchée après un import → **l'effacement tient**. Une écriture en
  retard ne doit jamais ressusciter un compte que l'utilisateur vient d'effacer :
  une action explicite annulée par un effet de bord invisible, c'est le pire cas.

### Dans l'application de bureau : gardé d'office

⚠️ **Décision de l'utilisateur** : au bureau, tout est gardé d'office. Rien n'est demandé à
l'import ni à la première équipe, et les Paramètres n'ont pas d'interrupteur « Garder mes données »
(`conservationDOffice`). L'app est installée sur la machine de l'utilisateur : tout perdre à chaque
fermeture (travail, compte, connexion à Discord) surprend plus que le garder.

- **« Tout supprimer » est le seul moyen d'effacer**, sur un ordinateur partagé par exemple. Sa
  confirmation nomme aussi la connexion à Discord, qui part avec le reste.

- **Un refus reste un refus** (`etatDepuisStockage`, `parDefaut`) : le défaut ne vaut que sans choix
  enregistré. Qui l'avait refusé garde l'interrupteur et la question à l'import, jusqu'à ce qu'il
  accepte. ⚠️ L'interrupteur réactivé reste en place jusqu'à la prochaine ouverture des
  Paramètres : un clic ne déplace pas ce qu'on vient de cliquer.
- **Le site et l'application Android ne changent pas** : rien n'y est conservé sans accord.

### La question est POSÉE, pas planquée dans un réglage

> ⚠️ **Le réglage vaut pour TOUTE l'app**, pas seulement pour le compte : prépa
> RTA, siège, recommandations, catégories, monstres perso. Voir
> « Un seul interrupteur pour toute l'app », plus bas.
>
> ⚠️ **Trois états : oui / non / jamais demandé.** Un booléen à `false` par défaut
> confondrait « a refusé » et « n'a jamais été consulté » : on importerait, on
> rechargerait, et **le compte aurait disparu alors que la prépa RTA et le
> siège sont toujours là**.

La question est donc posée **à la fin du premier import**
([Dialogs.tsx](src/ui/Dialogs.tsx) → `KeepAccountDialog`),
quand l'utilisateur vient de voir ses données arriver.

Trois éléments du texte à ne jamais retirer :

1. **La recommandation** — « sans ça, tu perds ton travail en fermant l'onglet ».
   Sans elle on répond au hasard : rien ne dit ce qu'on perd en refusant. Le même
   mot figure sur le bouton et dans le `hint` du réglage ⚙, pour que les deux
   endroits disent la même chose.
2. **« dans ton navigateur »** — c'est l'objection immédiate (« mes données
   partent où ? »), la réponse doit être dans la fenêtre, pas ailleurs.
3. **« tu pourras changer d'avis »** — sans ça la question devient un engagement,
   et on répond non par prudence.

⚠️ **Fermer sans répondre n'enregistre rien** — on redemandera plutôt que
d'interpréter un silence.

### ⚠️ La question revient à CHAQUE import — au moins une fois par session

Sauf si l'utilisateur coche **« Ne plus me montrer pendant cette session »**. Un
choix pris une fois pour toutes vieillit mal : on accepte la conservation chez
soi, puis on ouvre le site sur le poste d'un ami sans que rien ne le rappelle.
Reposer la question au dépôt du fichier, c'est la reposer là où le contexte a pu
changer.

⚠️ **La case vit en mémoire, jamais sur le disque.** Elle évite d'être
resollicité quand on enchaîne plusieurs fichiers d'affilée ; elle ne fait pas
taire la question pour toujours. Au rechargement suivant, elle est reposée — la
garantie tenue est « **au moins une fois par session** ». Elle s'applique aux
**deux** réponses.

> ⚠️ **Refuser alors qu'on conservait déjà efface l'existant** — prépa RTA,
> équipes, recommandations, compte. La fenêtre revenant à chaque import, un clic
> machinal coûterait des mois de travail : une confirmation s'interpose, dont le
> défaut est **de ne rien perdre** (« Annuler = continuer à conserver »).

Le réglage ⚙ reste le point de changement d'avis :

- **Activation** : enregistre immédiatement le compte déjà en mémoire (sinon il
  faudrait réimporter le même fichier pour rien) et appelle
  `requestPersistence()` **dans le clic**.
- **Désactivation** : **efface** tout de suite. Un réglage décoché qui laisserait
  le compte sur le disque serait un mensonge.
- Stockage indisponible → l'interrupteur est **grisé**, il dit pourquoi, et la
  question n'est pas posée à l'import.

### Cycle de vie dans [App.tsx](src/App.tsx)

| Moment | Ce qui se passe |
|---|---|
| Démarrage | Si le réglage est actif : `loadAccount()`, puis **re-mapping** `com2usId → Monster` |
| Import | Affichage d'abord, puis `saveAccount()` **sans attendre** |
| ⚙ « Tout supprimer » | `clearAccount()` **attendu** avant le `location.reload()` |
| Décochage du réglage | `clearAccount()` |

Trois pièges, tous traités :

- ⚠️ **Attendre les données de monstres avant de relire.** La box stockée n'est
  qu'une liste de `com2usId` : sans l'index, elle ressort **vide et sans erreur**.
- ⚠️ **Un import manuel pendant la relecture doit gagner.** L'utilisateur qui
  dépose un fichier ne doit pas le voir remplacé par le compte de la veille,
  arrivé une demi-seconde plus tard (`importedManuallyRef`).
- ⚠️ **L'écriture ne bloque pas l'affichage.** `saveAccount` est lancé après les
  `setState` et sans `await` : 2 Mo ne doivent pas retarder l'apparition du
  compte. Un échec laisse l'import parfaitement utilisable pour la session — on
  ne casse pas l'usage courant pour un problème de confort.

L'état **`accountHydrating`** est propagé à l'accueil (`accountLoaded` a
**trois** valeurs : `oui` / `non` / `chargement`) et à « Mon compte ».

### Âge du compte — [AccountFreshness.tsx](src/components/AccountFreshness.tsx)

⚠️ **Complément indispensable de la persistance**, pas une décoration. Un compte
conservé ne se voit pas arriver : sans date affichée, on travaillerait sur des
runes d'il y a trois semaines sans le savoir. Un compte qu'on vient de déposer
n'a pas ce problème.

> ### ⚠️ La date de l'EXPORT, jamais celle de l'import
>
> `tvalue` (heure serveur au moment de l'export SWEX), via
> `parseAccountExportDate`. **Pas** `Date.now()` à l'import : réimporter un
> fichier de trois semaines afficherait « aujourd'hui » sur des données périmées,
> soit exactement le mensonge que cette ligne existe pour empêcher.
>
> Vérifié sur des exports réels : `tvalue` colle à la seconde près à la création
> du fichier, et reste bien antérieur à sa date de modification quand il a été
> recopié. Ne pas confondre avec `tvaluelocal`, décalé de l'heure du serveur.
>
> Garde-fou : toute valeur hors [2014, demain] est rejetée (`null`) — un champ
> absent ou dans une autre unité afficherait sinon une date absurde.

- « **Compte exporté le 9 août** » ; l'année n'apparaît que si ce n'est pas
  l'année courante (sinon elle alourdit une ligne qu'on lit en passant).
- Au-delà de **14 jours**, la ligne passe en orange et invite à réexporter :
  l'ordre de grandeur où un joueur actif a refait ses runes.
- Affiché dans le **menu ⚙**, juste sous le réglage « Garder mes données » : c'est
  là qu'on se pose la question de la fraîcheur, et ça n'encombre aucune page.
- Vaut aussi pour un compte **simplement en mémoire** : c'est l'âge des DONNÉES
  qu'on annonce, pas celui de l'enregistrement.

### Repli

Toute erreur (navigation privée, stockage bloqué, base corrompue, quota atteint)
se résout en `null` ou `false`, **jamais en exception** : l'app retombe sur le
comportement mémoire. Safari efface le stockage écrit par script après ~7 jours
sans visite — c'est un cas **normal**, pas une erreur à signaler.
`requestPersistence()` limite l'éviction et s'appelle **dans un geste
utilisateur**, où les navigateurs accordent plus volontiers.

## Un seul interrupteur pour toute l'app — [usePersistence.ts](src/hooks/usePersistence.ts)

Prépa RTA, équipes de siège, recommandations, catégories, monstres perso **et**
compte importé sont conservés **si et seulement si** l'utilisateur l'a accepté — au bureau, tant
qu'il ne l'a pas refusé.
Rien n'est envoyé à un serveur. Aucune authentification.

- ⚠️ **Un seul régime de mémoire.** Si les équipes survivaient au
  rechargement et pas le compte, on reviendrait avec ses équipes mais sans ses
  runes, sans explication. Deux régimes dans le même outil, c'est un bug de
  conception.
- ⚠️ **Aucun hook de données n'appelle `localStorage.setItem` directement** :
  tout passe par `saveLocal`. C'est ce qui garantit qu'un refus vaut pour l'app
  entière, et qu'un futur état persistant n'ouvrira pas une fuite.
- **`saveLocalDiffere` regroupe les écritures** d'une valeur lourde (les recommandations) : 300 ms
  après le dernier changement, 2 s au plus après le premier. ⚠️ Ce qui attend s'écrit avant toute
  lecture (`lireTravail`) et quand la page se ferme ou se masque ; « Tout supprimer » l'annule,
  sinon le rechargement le ressusciterait.
- **Exception** : les **réglages** restent écrits, par leur propre hook — choix
  de conservation, mesure de score, langue, thème, thème clair, overcap, adversaire de référence,
  builds les plus rapides, forme des résultats de l'Optimizer (cartes ou
  tableau), « Discord activé » et salons favoris des recommandations
  ([synchronisation-discord.md](../../siege/feat-recommandations/synchronisation-discord.md)),
  recommandations masquées ([rendu-de-la-page.md](../../siege/feat-recommandations/rendu-de-la-page.md)). Ce
  ne sont pas les données de l'utilisateur, et le refus lui-même doit être
  mémorisé pour ne pas reposer la question.
- ⚠️ **Un hook de données relit son état par `lireTravail`**, au démarrage
  comme ailleurs : le **miroir** (la dernière valeur écrite par `saveLocal`,
  en mémoire, conservation acceptée OU refusée) d'abord, le disque ensuite.
  Une session chargée sans conservation n'existe que dans le miroir
  ([feat-sauvegarde-session.md](../feat-sauvegarde-session.md), « Charger »).
  Le miroir repart vide à chaque lancement ; les tests qui simulent un
  lancement le vident aussi (`viderMiroir`).
- ⚠️ **Toute clé de réglage est déclarée dans `CLES_DE_REGLAGE`.** Une clé qui
  n'y figure pas est une donnée : à elle seule elle vaudrait consentement, et
  un refus ou « Tout supprimer » l'effacerait.
- ⚠️ **Utilisateur déjà installé** : des données déjà présentes sur le disque
  valent **consentement** (`etatDepuisStockage`). Sans cette reprise, la mise à
  jour retirerait en silence une conservation dont il dispose depuis toujours.
  Un réglage seul ne vaut pas consentement.

### Stockage plein

`localStorage` tient environ 5 Mo pour toute l'app. Au-delà, le navigateur refuse l'écriture : la
valeur d'avant reste sur le disque, la nouvelle n'est que dans le miroir et serait perdue à la
fermeture.

- `saveLocal` reconnaît ce refus (`estErreurDeQuota`) et retient la clé ; `useStockagePlein` est
  vrai tant qu'une clé attend. Une écriture réussie de la même clé, son oubli ou une purge l'en
  retire.
- `App.tsx` affiche alors une notification d'alerte, qui reste jusqu'à la croix. ⚠️ **Une seule fois
  par lancement** : près du plafond, chaque frappe est un refus.
- ⚠️ Un stockage **bloqué** (navigation privée) n'est pas un stockage plein : rien ne s'affiche, le
  réglage est déjà grisé.

## « Tout supprimer » — `clearAllData` dans [App.tsx](src/App.tsx)

Le bouton est la dernière ligne du bloc « Mes données » des Paramètres, section Compte et données
([compte-et-parametres.md](../feat-navigation/compte-et-parametres.md)). Il
ouvre une confirmation dont le défaut est « Annuler », puis recharge la page.

Ce qui part :

- **toutes les clés de données de `localStorage`** : prépa RTA, équipes de
  siège, recommandations, catégories, monstres perso, listes de l'Optimizer, choix du Tri des
  artéfacts ;
- ⚠️ **les clés des deux autres préfixes aussi** (`sw-forge…`, `sky-arena…`) : une clé
  que la migration n'a pas pu renommer reste une donnée de l'utilisateur ;
- **le travail en mémoire**, y compris ce qui n'a jamais été écrit sur le
  disque (`purgeDonneesConservees` de
  [usePersistence.ts](src/hooks/usePersistence.ts)) ;
- **le compte importé**, en IndexedDB (`clearAccount()`, attendu avant le
  rechargement) ;
- **les équipes de « Mes équipes »**, dans leur propre base IndexedDB
  (`viderEquipes()`, attendu avec le compte) ;
- dans l'**application de bureau**, la **session en cours** est oubliée : l'app
  repart vide, et un Ctrl+S réécrirait le fichier avec ce vide. La
  **connexion à Discord** aussi (`discord.json`), comme toute donnée gardée
  avec « Garder mes données ». Et l'**invocateur suivi** par SW Exporter est
  lâché, sinon son export reviendrait au rechargement ;
- dans l'application de bureau, le **travail rangé des autres comptes**
  ([feat-travail-par-compte.md](../feat-travail-par-compte.md)).

Ce qui reste :

- dans l'application de bureau, le **dossier de SW Exporter** choisi ;
- les **réglages** (`CLES_DE_REGLAGE`) : choix de conservation, mesure de
  score, langue, thème, thème clair, overcap, adversaire de référence, builds les plus rapides,
  objectifs du compte, recommandations masquées ;
- les **fichiers** : sessions de l'application de bureau, exports.

## Migration des clés d'un autre préfixe — [migrationStockage.ts](src/lib/migrationStockage.ts)

Toutes les clés portent le préfixe `swblacksmith-`. Un stockage peut en
contenir sous deux autres préfixes, `sw-forge-…` et `sky-arena-…` : elles sont
renommées au lancement.

- Le module — **premier import de `main.tsx`**, avant tout module qui lit le
  stockage — recopie chaque `sw-forge-…` / `sky-arena-…` sous
  `swblacksmith-…`, RELIT la copie, puis efface l'ancienne.
- Une nouvelle clé déjà présente fait foi.
- **Quota plein** : l'ancienne place est libérée avant de réécrire ; en cas
  d'échec, l'ancienne valeur est remise, intacte, et reprise au lancement
  suivant.
- Le script de thème d'`index.html`, qui passe avant, lit l'ancienne clé en
  repli (le thème clair, lui, n'a de clé que sous le préfixe `swblacksmith-`).
- ⚠️ Toute nouvelle clé prend le préfixe `swblacksmith-` ; un test refuse un
  littéral d'un autre préfixe hors du module de migration.
- ⚠️ Le stockage d'un navigateur est lié à l'**adresse** du site : un
  changement de domaine ne se migre pas, il passe par les exports.
