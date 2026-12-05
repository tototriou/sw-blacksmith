# Recommandations — installer le bot sur un serveur Discord

Le guide d'un administrateur de serveur : le bot permet à une guilde de partager ses
recommandations de siège dans des salons, sans fichier à s'échanger. Le même guide est dans l'app,
en entier et avec captures, page **Bot Discord** (onglets Installation et Recommandations,
[bot-discord/](../../bot-discord/README.md)) ; en bref, page Recommandations : « Installer le bot
sur ton serveur », dans l'encart Discord ou à côté du compte connecté
([rendu-de-la-page.md](rendu-de-la-page.md#provenances-et-discord)), qui mène à la page.

## 1. Inviter le bot

« Inviter le bot » (dans le guide de l'app) ouvre l'invitation Discord ; sans ouvrir l'app, la même
invitation est à l'adresse <https://sw-blacksmith.vercel.app/api/discord/invitation>. Il faut le
droit **Gérer le serveur**. Le bot arrive **avec ses commandes** (`/speedtune` et les suivantes,
dans tout le serveur) et **sans aucun droit** : il ne voit que les salons où on l'ajoute. Un bot
invité sans ses commandes les obtient en étant réinvité, sans quitter le serveur.

⚠️ Ne lui donner **aucun rôle administrateur** : il verrait tous les salons. L'app le signale (un
triangle à côté du nom du serveur), sans rien bloquer.

## 2. Créer un salon par recommandation

Le nom du salon commence par **`blacksmith-reco`** (`blacksmith-reco-defenses`,
`blacksmith-reco-offs-g3`…). Un salon porte **une seule** recommandation
([ADR un-salon-une-reco](../../../04-decisions/adr/un-salon-une-reco.md)) ; pour plusieurs, plusieurs
salons.

## 3. Ajouter le bot au salon, avec quatre droits

Dans Discord : **Modifier le salon › Permissions › Permissions avancées**, le **+** à côté de
« Rôles/Membres », puis le bot. Lui accorder :

- **Voir le salon** ;
- **Voir les anciens messages** ;
- **Envoyer des messages** ;
- **Joindre des fichiers**.

Aucun autre droit n'est nécessaire. Un droit manquant se voit dans l'app : sans les deux premiers,
le salon n'apparaît pas ; sans les deux derniers, la publication échoue.

### Un salon pour les comptes rendus de siège

Un compte rendu de siège (Siège › Statistiques, [statistiques.md](../statistiques.md)) se
publie dans **n'importe quel salon de texte** où le membre écrit, sans nom imposé. Le bot y poste
un encadré, comme `/speedtune` ; il lui faut :

- **Voir le salon**, **Voir les anciens messages**, **Envoyer des messages** ;
- **Intégrer des liens** : sans lui, Discord n'affiche pas l'encadré (le salon n'est pas proposé) ;
- **Utiliser des émojis externes**, pour les icônes des monstres : sans lui, ils s'écrivent par
  leur nom.

La modération est celle de Discord : on ne publie que là où l'on peut écrire.

### Un salon pour les sièges

Les sièges relevés par le plugin SWEX se publient pour les membres qui ne l'ont pas
([statistiques.md](../statistiques.md) § « Les sièges sur Discord ») dans un salon dont le nom
commence par **`blacksmith-siege`** (`blacksmith-siege`, `blacksmith-siege-g2`…), avec les **quatre
droits** ci-dessus. Lit les sièges qui peut lire le salon ; publie qui peut y écrire.

- **Un seul message du bot par siège** : une version plus complète d'un siège remplace la
  précédente, que le bot supprime (ses propres messages : aucun droit de plus). Une version moins
  complète n'est pas postée.
- **Seuls les messages du bot comptent** : un fichier déposé à la main n'est pas un siège.
- L'app relit les **500 derniers messages** du salon : réservé aux sièges, il en garde des années.

## 4. Réserver le salon aux recommandations

Chaque publication de l'app est un nouveau message du bot, qui porte le fichier de la
recommandation ; les anciens restent. L'app ne relit que les **100 derniers messages** : une
discussion dans le salon finit par repousser la recommandation hors de portée.

Un membre peut aussi y déposer à la main le fichier exporté par l'app : le **plus récent fichier
valide** fait foi, qu'il vienne du bot ou d'un membre
([service-discord.md § Publier](service-discord.md#publier)).

## 5. Les membres se connectent

Chaque membre se connecte à Discord depuis la page Recommandations. Il voit les salons
`blacksmith-reco…` qu'il peut lire, et publie dans ceux où il peut écrire : **ce sont les droits du
salon qui décident**, relus à chaque requête.

**La modération se fait directement dans Discord** : l'app n'a aucun réglage de droits ; qui lit et
qui publie suit les permissions du salon.

- Effacer une recommandation se fait dans Discord, par qui en a le droit : le message effacé, la
  version précédente revient. Depuis l'app, un membre ne fait que se détacher du salon.
- Les publications de l'app sont des messages **du bot**, qui disent qui a publié :
  « Recommandation publiée par @membre », ou « modifiée par » pour une nouvelle version, sans
  notifier personne. Le nom du fichier (`recommandation-<son identifiant Discord>.json`) et sa
  description le redisent.
- Retirer à un membre l'accès au salon retire la recommandation de son app à la lecture suivante ;
  ses modifications non publiées restent sur son appareil.

Le détail de la synchronisation : [synchronisation-discord.md](synchronisation-discord.md).
