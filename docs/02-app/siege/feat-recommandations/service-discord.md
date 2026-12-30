# Recommandations — le service Discord

Ce document décrit le service qui synchronise les recommandations avec les
salons Discord d'une guilde : ses routes, ce qu'il vérifie, ce qu'il garde en
cache et comment il se construit. Les décisions et leurs raisons :
[local-par-defaut.md](../../../04-decisions/adr/local-par-defaut.md) et
[un-salon-une-reco.md](../../../04-decisions/adr/un-salon-une-reco.md).

Fichiers :
- [api/discord.mjs](../../../../api/discord.mjs) — la fonction Vercel ; elle charge le service empaqueté.
- [api/_source/discord.ts](../../../../api/_source/discord.ts) — le point d'entrée : variables d'environnement, routeur créé une fois par instance.
- [routeur.ts](../../../../api/_source/service/routeur.ts) — les routes.
- [cache.ts](../../../../api/_source/service/cache.ts) — le cache en mémoire de l'instance.
- [categories.ts](../../../../api/_source/service/categories.ts) — la catégorie d'un salon et l'ordre du serveur (calcul pur).
- [droits.ts](../../../../api/_source/service/droits.ts) — les droits d'un membre sur un salon (calcul pur).
- [recoSalon.ts](../../../../api/_source/service/recoSalon.ts) — la version courante d'un salon et le fichier publié (calcul pur).
- [diffusionSalon.ts](../../../../api/_source/service/diffusionSalon.ts) — les fichiers d'un salon de diffusion (calcul pur).
- [session.ts](../../../../api/_source/service/session.ts) — cookie chiffré, signature des lectures internes.
- [parLots.ts](../../../../api/_source/service/parLots.ts) — quelques lectures à la fois.
- [discordApi.ts](../../../../api/_source/service/discordApi.ts) — les appels à l'API de Discord.
- [scripts/construire-api.mjs](../../../../scripts/construire-api.mjs) — l'empaquetage au build.
- [vercel.json](../../../../vercel.json) — région, réécriture des routes, en-têtes de sécurité du site.
- Tests : [tests/discord-service.test.ts](../../../../tests/discord-service.test.ts), devant un Discord simulé ([tests/discord-simule.ts](../../../../tests/discord-simule.ts)), qui sert aussi à la preuve de l'application de bureau (`npm run bureau:preuve -- --discord`).

## Routes

Toutes les routes `/api/discord/*` arrivent à la même fonction (réécriture de
`vercel.json`, qui passe le chemin en paramètre `chemin`). Les réponses sont
en JSON, jamais mises en cache par le navigateur ; une erreur se dit par un
code (`erreur`), que la page traduit.

| Route | Rôle |
| --- | --- |
| `GET login` | Renvoie vers l'autorisation Discord (scopes `identify` et `guilds`), avec un état anti-falsification gardé 10 minutes dans un cookie. Sur le site, `prompt=none` : un membre qui a déjà autorisé l'app passe sans écran. `?bureau=<défi>` : la connexion est demandée par l'application de bureau (voir « Application de bureau ») ; le défi est gardé avec l'état, un défi mal formé est refusé (400), et ⚠️ l'écran de Discord s'affiche toujours. `?retour=statistiques` : le site revient à `#/siege/statistiques` après la connexion (ou l'échec) ; une page hors de cette liste fermée est ignorée, jamais une adresse reçue. |
| `GET callback` | Retour de Discord : vérifie l'état, échange le code contre les jetons, pose la session, renvoie vers `/#/siege/recommandations` (ou la page de `retour`). Refus du membre : `/?discord=refus#…` ; état faux ou échange raté : `/?discord=erreur#…`, sans session. Pour l'application de bureau : aucune session sur le site, renvoi vers `/?discord-bureau=<code>#…` (le code à copier), ou `refus-bureau` / `erreur-bureau`. |
| `GET invitation` | Renvoie vers l'invitation du bot sur un serveur (scopes `bot` et `applications.commands` : le bot **et ses commandes**, dont `/speedtune` ; **aucun droit** : `permissions=0`). Sur un serveur où le bot est déjà, la réinvitation ajoute ses commandes sans le retirer ; l'admin l'ajoute ensuite aux salons de recommandations ([guide](installer-le-bot.md)). L'identifiant vient de l'environnement : un aperçu invite le bot de test. Sans session. |
| `POST bureau-echange` | Corps `{ code, secret }` : le code collé dans l'application de bureau, et le secret dont le défi est l'empreinte. Rend `{ session, utilisateur }` — la session scellée, que l'app garde ; 400 si le code est illisible, a plus de 10 minutes, ou si le secret ne correspond pas. |
| `GET session` | `{ connecte, utilisateur }` ; 401 sans session valide. |
| `POST deconnexion` | Révoque chez Discord les **deux** jetons (accès et renouvellement) et efface le cookie (204) : la session est sans état, une copie volée du cookie ne vaut plus rien une fois ses jetons révoqués. |
| `GET sources` | Les serveurs communs au membre et au bot, et dans chacun les salons `blacksmith-reco…` que le bot et le membre peuvent lire, dans l'ordre du serveur, avec le droit de publier (`ecrire`) et leur `categorie` ; `botAdmin` signale un bot administrateur, sans bloquer. Un serveur sans tel salon n'est pas renvoyé. |
| `GET tout` | La lecture d'ouverture de la page, en une requête : les sources, puis `versions`, la version courante de chaque salon lisible. Le serveur, le bot et le membre n'y sont lus qu'une fois, et quatre salons à la fois au plus (`SALONS_A_LA_FOIS`). `?connus=<messages>` (facultatif, séparés par des virgules) : les versions que la page a déjà reviennent sans contenu, `{ messageId, date, inchangee: true }`. ⚠️ Une application installée avant ce paramètre ne l'envoie pas et reçoit tout ; une application plus récente que le service reçoit tout aussi, et sait le lire. |
| `GET salon?id=` | La version courante du salon (`messageId`, `date`, `reco`, ou `null` si le salon n'a jamais été publié) et `ecrire`. 403 si le membre ou le bot ne le lit pas, ou si ce n'est pas un salon de recommandations. |
| `POST publier` | Corps `{ salon, base, contenu }` : `base` est la version sur laquelle le membre a travaillé (`null` s'il n'en connaissait aucune), `contenu` le fichier JSON d'une recommandation. Voir « Publier ». |
| `GET salons-ecriture` | Pour le compte rendu de siège : les serveurs communs au membre et au bot, et dans chacun les salons de **texte** (texte, annonces), dans l'ordre du serveur, avec leur `categorie`, où le membre écrit et où le bot écrit et intègre des liens — sans préfixe de nom. Voir « Compte rendu de siège ». |

⚠️ **L'ordre du serveur et la catégorie** ([categories.ts](../../../../api/_source/service/categories.ts)) :
`categorie` est le nom de la catégorie Discord du salon (un « salon » de type 4,
désigné par son `parent_id`) et `categorieId` son identifiant — par lequel le
membre masque une catégorie, même renommée —, tous deux `null` hors catégorie. La `position` d'un salon ne
vaut qu'à l'intérieur de sa catégorie : l'ordre est donc celui qu'affiche
Discord — les salons sans catégorie d'abord, puis chaque catégorie à sa
position, et dedans chaque salon à la sienne. Les deux champs sont facultatifs
pour la page : une application de bureau plus récente que le service les lit
absents, et range alors tout hors catégorie.
| `POST compte-rendu` | Corps `{ salon, compteRendu }` : le bot poste le compte rendu de siège d'un membre. Voir « Compte rendu de siège ». |
| `GET sieges` | Les salons `blacksmith-siege…` que le bot et le membre peuvent lire (avec `ecrire`), et dans chacun l'index de ses sièges : le plus complet de chaque match. Voir « Sièges ». |
| `GET siege?salon=&message=` | Le fichier d'un siège, relu par le validateur ; 403 sans droit de lire, 404 si le message n'est pas un siège du bot. |
| `POST publier-siege` | Corps `{ salon, fichier }` : le bot poste le siège s'il est plus complet que celui du salon, et supprime l'ancien. Voir « Sièges ». |
| `GET diffusion?salon=&build=` | Les fichiers d'un salon de diffusion que le membre et le bot peuvent lire : `{ serveurId, salonId, nom, fichiers }`, plus `cle` quand `CLE_PANNEAU` est configurée et que `build` ne dépasse pas le plafond du salon (le plus grand build déposé par un webhook entrant) ; sinon 200 sans `cle`. 403 `{ acces: false }` sinon ; 404 pour un salon hors de `SALONS_DIFFUSION`. Voir « Diffusion ». |
| `GET brut?salon=&sig=` | Lecture interne d'un salon, signée, mise en cache par le CDN (voir « Cache »). |
| `GET index-sieges?salon=&sig=`, `GET fichier-siege?salon=&message=&sig=` | Lectures internes de l'index et d'un fichier de siège, signées, mises en cache par le CDN (voir « Cache »). |
| `GET salons-serveur?serveur=&sig=` | Lecture interne de la liste des salons d'un serveur, signée, mise en cache par le CDN (voir « Cache »). |

Une erreur `429` de Discord au-delà de l'attente tolérée répond `503 { erreur: 'limite' }` :
la page dit de réessayer dans une minute, plutôt qu'une panne.

⚠️ **Un identifiant de salon reçu de la page** (`salon?id=`, `salon` de
`publier`) n'est fait que de chiffres (`FORME_ID`), sinon 400 avant tout appel
à Discord : il entre tel quel dans un chemin de l'API appelé avec le jeton du
bot, où `../`, `?` ou `#` feraient appeler une autre route. Les adresses
internes signées n'en ont pas besoin : leur signature prouve que l'identifiant
vient du service.

## Droits

Recalculés à chaque requête, jamais crus de la page, comme Discord les
calcule : rôle `@everyone`, rôles du membre, propriétaire et administrateur,
puis les exceptions du salon (`@everyone`, rôles, membre).

- **Lire** : voir le salon et lire l'historique — pour le membre ET pour le bot.
- **Publier** : le membre lit et peut envoyer des messages ; le bot peut
  envoyer des messages et joindre des fichiers (sinon 503 `bot-sans-droit`).
- Le membre doit être membre du serveur : absent (404 chez Discord), il n'a
  aucun accès.

## Publier

1. Origine de la requête : la page elle-même (403 sinon), en plus du cookie
   `SameSite=Lax`. Une requête de l'application de bureau, qui n'a pas
   d'origine web, porte sa session en `Authorization: Bearer` : aucun cookie,
   donc rien qu'un autre site puisse faire porter à une requête.
2. Droits (403), puis droit du bot de joindre un fichier (503).
3. **Lecture directe du salon, jamais par le cache** : si sa version courante
   n'est pas `base`, réponse 409 `{ conflit, version }` avec la version à
   fusionner, et rien n'est posté. La page fusionne, puis republie avec la
   nouvelle base. Entre cette lecture et l'envoi reste une fenêtre de quelques
   centaines de millisecondes où la dernière publication gagne.
4. Le fichier doit contenir **une seule** recommandation valide
   ([recoShare.ts](src/lib/recoShare.ts)), de 3,5 Mo au plus : 413 sinon, que la
   page dit « trop lourde pour Discord » (et non « sans deck », comme un 400). La
   page l'envoie en JSON **compact**, et le fichier posté l'est aussi : indenté, il
   pèse deux fois et demie plus lourd. ⚠️ La requête de publication et la réponse du
   cache (`brut`) portent le fichier échappé dans un JSON, 12 % plus lourd : 3,5 Mo
   y font 3,9 Mo, sous les 4,5 Mo qu'une fonction Vercel accepte (au-delà, Vercel
   répond lui-même 413, lu de la même façon). Une recommandation tirée de vidéos
   YouTube (toutes les chaînes réunies : plus de 700 decks) fait 1,2 Mo. Les
   plafonds qui restent (lecture de tous les salons, stockage) :
   [dette.md](../../../05-feuille-de-route/dette.md), « Recommandations volumineuses ».
5. Le service écrit l'**auteur** (celui de la version précédente, sinon le
   publieur), les **contributeurs** (ceux de la version précédente, plus le
   publieur s'il n'y est pas) et la **source** `discord:<serveur>:<salon>`.
   ⚠️ Ces trois champs viennent de la session et du salon, jamais du fichier
   reçu : un membre ne publie pas sous le nom d'un autre. Le nom du publieur
   est son surnom du serveur, à défaut son nom d'affichage.
6. Le bot poste un **nouveau message** : le fichier
   `recommandation-<identifiant du membre>.json`, et une ligne qui dit qui a
   publié — « Recommandation publiée par @membre », ou « modifiée par » quand
   le salon portait déjà une recommandation. La ligne est dans la langue du
   serveur (`preferred_locale` : français, sinon anglais) ; la mention
   s'affiche sous le nom du membre sans le notifier (`allowed_mentions`
   vide). La réponse (201) rend la version publiée.
   ⚠️ Dans Discord, le message est celui du **bot** : la ligne, le nom du
   fichier et sa description (`SW Blacksmith · <surnom> (<identifiant>)`)
   disent quel membre a publié. L'identifiant vient de la session, jamais du
   fichier, et la ligne ne reprend rien du fichier (ni nom ni texte qu'un
   membre pourrait y glisser).

La version courante d'un salon est le plus récent fichier **valide**, parmi
les 100 derniers messages, qu'il vienne du bot ou d'un membre
([recoSalon.ts](../../../../api/_source/service/recoSalon.ts), `candidats`) :

- ⚠️ **Rien n'est cru avant validation.** Un candidat est une pièce jointe
  `.json` de 3,5 Mo au plus (taille annoncée par Discord), hébergée sur le
  CDN de Discord ; il est téléchargé, puis passé au validateur complet de
  l'import, et doit contenir exactement une recommandation. Sinon il est
  ignoré et le suivant est essayé, cinq au plus par lecture : un salon rempli
  de faux fichiers ne fait pas télécharger tout l'historique.
- Un fichier déposé à la main garde l'auteur et les contributeurs qu'il
  indique ; publier par-dessus en fait la base, comme une version du bot.
- ⚠️ **Il faut l'intent privilégié « Message Content »** (onglet *Bot* de
  l'application Discord, dans les deux applications) : sans lui, Discord
  rend au bot les messages des membres vides, sans pièce jointe, et seules
  ses propres publications se lisent.

## Compte rendu de siège

Le compte rendu d'un membre, écrit dans Siège › Statistiques
([statistiques.md](../statistiques.md) § « Le compte rendu d'un membre »), publié par le bot
([compteRendu.ts](../../../../api/_source/service/compteRendu.ts)).

- ⚠️ **N'importe quel salon de texte** (décision de l'utilisateur) : celui que le membre choisit,
  où il écrit et où le bot écrit et **intègre des liens** (sans ce droit, Discord n'affiche pas
  l'encadré d'un message du bot). La modération est celle de Discord.
- **Ce que la page envoie** : le nom du joueur (40 caractères), le siège (120), la synthèse
  (1 500) et, pour chaque attaque (20 au plus), les trois monstres de chaque équipe par leur
  `com2usId` (`null` : inconnu), son résultat, la note (1 000) et, facultative, l'équipe
  conseillée (`conseil` : trois places, `null` pour une place vide ; absente, nulle ou vide :
  aucun conseil). ⚠️ **Le nom et l'icône d'un
  monstre viennent des données du service** (`public/data/monsters.json`, empaqueté), jamais de la
  page. Une forme inattendue refuse tout (400) ; un texte trop long est coupé ; 128 Ko au plus.
- ⚠️ **La mise en page de `/speedtune`** (décision de l'utilisateur, après un essai en grandes
  images qui prenaient tout l'écran) : un **encadré** (embed) par message — titre « Compte rendu de
  siège · <joueur> », liseré de couleur, icône de l'app en vignette. En description, le siège et
  « Publié par @membre » — une mention, sans notification (`allowed_mentions` vide), l'identifiant
  venu de la session, jamais du contenu : le message est celui du bot —, puis la synthèse. Puis
  **un champ par attaque** : « Attaque n · ✅ Victoire » (ou ❌ Défaite), les trois attaquants ⚔️
  les trois défenseurs **en petites icônes dans le texte**, la note dessous, puis l'équipe
  conseillée (« 💡 Conseil : » et ses icônes, sans ses places vides). Dans la langue du
  serveur (français, sinon anglais).
- **Les icônes** sont les **émojis de l'application**, ceux de `/speedtune`
  ([speedtune/emojis.ts](../../../../api/_source/speedtune/emojis.ts)), nommés `m<com2usId>`,
  téléversés d'avance par `scripts/televerser-emojis-monstres.mjs`
  ([feat-discord-capture.md](../../speed-tuning/feat-discord-capture.md)) ; un manquant se crée à
  la demande, un à un. Le bot les emploie hors de leur serveur d'origine :
  sans « Utiliser des émojis externes » dans le salon, les monstres s'écrivent par leur nom. Un
  monstre inconnu : « ? » ; hors des données : son numéro.
- **Découpé en plusieurs messages** au-delà des limites d'un encadré (25 champs, 6 000 caractères ;
  une valeur de champ de 1 024 caractères, une note plus longue continuant dans le champ suivant,
  le conseil à sa suite),
  chacun avec son en-tête (« (2/3) »). Dix attaques notées et une synthèse tiennent en un message.
  Les messages partent l'un après l'autre.
- **Réponses** : 201 `{ messages, lien, salon }` (le lien du premier message) ; 403 sans le droit
  d'écrire, ou un salon qui n'est pas de texte ; 503 `bot-sans-droit` quand le bot ne peut pas
  intégrer de liens.

## Sièges

Les sièges relevés par le plugin SWEX, publiés pour les membres qui ne l'ont pas
([statistiques.md](../statistiques.md) § « Les sièges sur Discord » ; le fichier :
[siegePublie.ts](../../../../src/lib/siegePublie.ts) ; l'index :
[siegeSalon.ts](../../../../api/_source/service/siegeSalon.ts)).

- **Les salons `blacksmith-siege…`**, comme ceux des recommandations : mêmes droits pour lire (le
  membre ET le bot) et pour publier (le membre écrit ; le bot envoie et joint des fichiers, sinon
  503 `bot-sans-droit`).
- ⚠️ **Un seul message du bot par siège** (décision de l'utilisateur) : les messages du bot d'un
  salon sont tout l'historique de ses sièges. **Seuls les messages du bot comptent** : un fichier
  déposé à la main n'est pas un siège.
- ⚠️ **L'index est dans le NOM du fichier** (`siege-<match>-<début>-<combats>-<connus>-<suivi>.json`),
  écrit par le service à partir du fichier validé : il se dresse sans rien télécharger, et aucun
  texte d'un membre (pseudo, contenu) n'y entre. Les messages se lisent par pages de 100, **500 au
  plus** (`PAGES_MAX`). Si deux messages portent le même siège (deux publications croisées), le plus
  complet est retenu ; à égalité, le plus récent.
- **Publier** (`publier-siege`) :
  1. le fichier est relu par le validateur complet (`lireFichierSiege`), 400 sinon ; le corps fait
     4,2 Mo au plus (413) ;
  2. l'index est relu **en direct**, jamais par le cache. Le siège publié est-il plus complet que
     celui du salon (`comparerCompletude` : combats, combats aux monstres connus, temps de carte
     suivi) ? Sinon, 409 `{ erreur: 'moins-complet', publie }` et rien n'est posté ;
  3. le bot poste le **fichier relu**, jamais le texte reçu (un champ inconnu ne part pas), avec
     « Siège publié par @membre » — ou « complété par » quand il en remplace un — dans la langue du
     serveur, sans notifier personne ; la description du fichier dit quel membre a publié ;
  4. il **supprime ses anciens messages de ce siège** : ce sont les siens, aucun droit de plus. Un
     échec n'annule pas la publication (la lecture retient de toute façon le plus complet).

  Réponse 201 `{ siege, remplaces, lien, salon }`.
- **Lire** : `sieges` donne l'index de chaque salon, `siege` chaque fichier, relu par le validateur
  ; la page les télécharge un à un (120 à 360 Ko chacun : une saison dans une seule réponse
  approcherait les 4,5 Mo de Vercel).

## Diffusion

Un salon où se dépose chaque version d'une application distribuée par Discord, hors de ce dépôt.
L'application, connectée comme l'application de bureau (une session en `Authorization: Bearer`),
demande `diffusion?salon=<identifiant>` à son démarrage et y lit deux choses : **ce membre a-t-il
encore accès au salon**, et **quel est le dernier fichier déposé**
([diffusionSalon.ts](../../../../api/_source/service/diffusionSalon.ts)).

- **Un salon de texte** (texte, annonces), désigné par son identifiant : son nom est libre.
  L'identifiant est fixé dans l'application, jamais découvert : un salon du même nom sur un autre
  serveur ne répond pas à sa place.
- ⚠️ **Seuls les salons de la variable `SALONS_DIFFUSION` sont servis** (`lireSalonsDiffusion` :
  des identifiants séparés par des virgules ou des espaces). Sans cette liste, tout membre
  connecté ferait lire au bot, sans cache, n'importe quel salon qu'il voit, sur le quota partagé
  par toutes les guildes. Un salon hors liste, ou la variable absente : **404, avant tout appel à
  Discord**. Pour l'application, la route n'existe alors pas, ce qui n'est pas un refus du membre.
- **Les droits sont ceux de « Lire »**, pour le membre ET pour le bot, recalculés comme pour une
  recommandation. ⚠️ **Le 403 `{ acces: false }` est une réponse utile**, pas une panne :
  l'application y lit que le membre n'a pas, ou plus, le rôle qui ouvre le salon. Un rôle retiré
  est vu au plus 30 secondes plus tard (le cache des droits).
- **Réponse 200** : `{ serveurId, salonId, nom, fichiers }`, où `fichiers` liste les pièces jointes
  des 100 derniers messages, du plus récent au plus ancien, 25 au plus : `{ nom, taille, messageId,
  date }`. Dans cette liste, tout auteur compte (un webhook, le bot, un membre) : c'est le droit
  d'écrire dans le salon qui décide de qui diffuse, et ce droit se règle dans Discord. Le plafond
  de la clé (ci-dessous) est plus strict.
- ⚠️ **Rien n'est téléchargé, et aucune adresse de fichier ne sort du service** : le membre
  télécharge le fichier dans Discord, avec ses propres droits. L'application bâtit le lien du
  message (`https://discord.com/channels/<serveur>/<salon>/<message>`) à partir des identifiants,
  et tire le numéro de version du nom du fichier. Du nom, le service ne lit que le numéro de build,
  pour le plafond de la clé.
- **La clé de déchiffrement de la page** (`clePanneau`) : une application peut chiffrer sa page à
  son build pour qu'elle ne serve qu'à un membre du salon. La réponse 200 porte alors `cle`, un
  HMAC du secret `CLE_PANNEAU` lié au salon et au `build` que l'application dit (`&build=`). Rendue
  dans la seule réponse 200, donc au seul membre qui lit le salon ; un ancien membre reçoit 403 et
  n'a plus la clé. ⚠️ Sans `CLE_PANNEAU`, aucune clé n'est rendue (l'application sert sa page en
  clair). **Changer `CLE_PANNEAU` rend illisible toute page déjà construite** : c'est pourquoi il
  est distinct de `CLE_SESSION`, qui peut tourner sans casser les applications installées.
- ⚠️ **La clé n'est rendue que jusqu'au dernier build déposé** (`plafondBuild`) : `build`, lu
  comme un nombre, doit être au plus égal au **plafond du salon**, le plus grand numéro `N` des
  fichiers déposés qui comptent (ci-dessous) parmi les 100 derniers messages. Sinon, ou sans aucun
  fichier qui compte, la réponse reste **200 mais sans `cle`** (le 403 reste réservé au membre qui
  ne lit pas le salon). Sans ce plafond, un membre demanderait dès aujourd'hui les clés des builds
  à venir et les garderait après son départ ; avec lui, il n'obtient que celles des builds jusqu'au
  dernier déposé. Un build plus ancien que le plafond garde sa clé, même quand son message est
  sorti des 100 derniers.
  - **Le build signé est la chaîne reçue, telle quelle** : `build` a la forme `FORME_BUILD` (1 à 9
    chiffres), et le HMAC porte sur cette chaîne, sans normalisation, comme avant le plafond (une
    page déjà construite garde sa clé). Seule la comparaison au plafond le lit comme un nombre :
    `00012` se compare comme `12`, mais reçoit la clé de `00012`, qu'aucun build ne porte.
  - **Le nom qui compte** : le nom d'origine de la pièce jointe (`filename`, jamais le nom tronqué
    ni la liste bornée à 25 de `fichiers`), hébergée par Discord comme pour `fichiers`, qui finit
    exactement par `-build<N>.apk` : `N` de 1 à 9 chiffres collés à `-build`, extension en
    minuscules, rien après. `x-build7.apk.exe`, `x-build1234567890.apk` ou `x-BUILD7.apk` ne
    comptent pas. Le préfixe est libre : le salon ne sert qu'à une application.
  - **Seul un fichier déposé par un webhook entrant relève le plafond** : son message porte
    `webhook_id`, est de type 0 (`DEFAULT`), n'a ni `application_id` ni `interaction_metadata`, et
    n'a pas le drapeau `IS_CROSSPOST` (1 << 1, un message relayé d'un autre salon par un suivi de
    salon). Un message de membre, du bot, d'une application (réponse ou suite d'une commande,
    application installée par un membre, webhook d'une application) ou relayé par un suivi ne
    compte pas : relever le plafond ne dépend pas que du droit d'écrire dans le salon. Un webhook
    entrant se crée avec le droit « Gérer les webhooks », qui reste aux administrateurs ; qui
    détient son adresse dépose, d'où qu'il l'appelle.
  - **Ce que le plafond suppose de l'application** : elle numérote ses builds en croissant et en
    dépose un à la fois, si bien qu'un numéro inférieur au plafond et jamais déposé n'est porté par
    aucune application distribuée.
  - ⚠️ **Limite connue** : le plafond ne se lit que dans les 100 derniers messages. Si aucun
    fichier qui compte n'y est, plus aucune clé n'est rendue ; un salon de diffusion ne sert donc
    qu'aux versions, déposées dans l'ordre.
- **Lecture directe, sans cache** : une lecture par démarrage de l'application, pour quelques
  membres. Comme pour une recommandation déposée à la main, le bot ne voit les pièces jointes des
  autres qu'avec l'intent « Message Content ».
- La page du site n'appelle pas cette route, et les applications de bureau et Android ne l'autorisent
  pas (`routeAutorisee` de [src/lib/discordConnexion.ts](../../../../src/lib/discordConnexion.ts)).

Tests : [tests/discord-diffusion.test.ts](../../../../tests/discord-diffusion.test.ts).

## Session

Un cookie `HttpOnly`, `SameSite=Lax`, `Secure` hors du local, limité à
`/api/discord`, chiffré en AES-GCM avec la clé `CLE_SESSION` ; il porte les
deux jetons Discord du membre et son identité, pour 180 jours
(`DUREE_SESSION_S`). Un cookie illisible, altéré ou d'une autre clé vaut « pas
de session » ; un jeton refusé par Discord aussi. Un
jeton du **bot** refusé est une erreur de configuration (502), qui ne
déconnecte pas le membre.

La session porte aussi **sa propre fin** (`fin`, 180 jours, repoussée à chaque
renouvellement) : le cookie expire de lui-même, la session gardée par
l'application de bureau non.

⚠️ **Le membre reste connecté tant qu'il ne se déconnecte pas** (décision de
l'utilisateur) : le jeton d'accès (7 jours) se renouvelle seul, à la première
requête de son dernier jour, et la session est réécrite.

- **Une panne n'est pas une déconnexion.** Seul le refus du jeton par Discord
  (`invalid_grant`), une fois le jeton d'accès échu, répond 401. Discord
  injoignable, en erreur ou qui limite : 502 ou 503, et la session reste. Avant
  l'échéance, le jeton d'accès sert encore et la requête suivante réessaie.
- **Discord n'accepte un jeton de renouvellement qu'une fois.** Les requêtes
  parties ensemble partagent le même renouvellement, gardé 60 s en mémoire de
  l'instance. Sur deux instances, l'une peut recevoir 401 : ce 401 **n'efface
  pas le cookie** (il effacerait celui que l'autre vient de poser), et le client
  réessaie une fois — le site après une seconde (`avecSecondEssai`), les
  applications avec la session renouvelée (`creerAppelsSession`).
- **Une session renouvelée repart toujours**, même quand la suite de la requête
  échoue : l'ancien jeton ne vaut plus rien.
- **La déconnexion vaut pour tous les appareils** : révoquer un jeton révoque
  chez Discord toute l'autorisation du membre pour l'app.

## Application de bureau

L'app n'a ni cookie ni origine web
([bureau/README.md](../../bureau/README.md#discord) pour son côté). L'application Android suit
le même parcours, avec les mêmes routes ([mobile/](../../mobile/README.md#discord)) : pour le
service, rien ne la distingue de l'application de bureau.

1. « Se connecter » tire un **secret** (32 octets) dans le processus
   principal, et ouvre le navigateur du système sur `login?bureau=<défi>`,
   le défi étant l'empreinte SHA-256 du secret.
2. Au retour de Discord, le service scelle la session avec le défi et une
   échéance de **10 minutes** : c'est le **code**, que le site affiche, à
   copier dans l'app. Il ne pose aucune session sur le site.
   ⚠️ **Hameçonnage** : qui détient le secret d'une connexion qu'il a lancée
   et obtient le code d'un autre membre obtient sa session. D'où l'écran de
   Discord toujours affiché pour une connexion bureau (le membre voit ce qu'il
   autorise), et l'avertissement de la page du code : « Ne donne ce code à
   personne ».
3. L'app envoie le code et son secret à `bureau-echange`, qui rend la session
   scellée. ⚠️ Le service ne garde rien : il ne peut pas empêcher qu'un code
   serve deux fois en 10 minutes ; sans le secret, qui n'a jamais quitté
   l'app, le code ne sert à rien. Le code n'est pas une session : présenté
   tel quel, il est refusé.
4. Ensuite, chaque appel porte la session en `Authorization: Bearer` (le
   cookie est alors ignoré). Une session renouvelée revient dans l'en-tête
   `x-session-discord`, jamais en cookie.

## Cache

- **Lecture d'un salon** : Discord n'accepte qu'environ 5 lectures par seconde
  et par salon. La route `salon` vérifie les droits du membre, puis lit la
  version par l'adresse interne `brut`, que le CDN de Vercel garde **15 s**
  (`Vercel-CDN-Cache-Control`), commune à tous les membres. Cette adresse est
  signée (HMAC de la clé `CLE_SESSION`) : sans signature, n'importe qui
  lirait une recommandation par l'identifiant de son salon. Sur un aperçu
  protégé, elle passe la protection avec `VERCEL_AUTOMATION_BYPASS_SECRET` ;
  si elle ne répond pas, la lecture se fait en direct. Un membre peut donc
  voir une version vieille de 15 s au plus ; une publication, elle, relit
  toujours en direct.
- ⚠️ **Liste des salons d'un serveur** : Discord n'en accepte que **10
  lectures par minute et par serveur**, pour tout le bot — un quota partagé
  par toute la guilde (mesuré le 2026-11-09). Elle passe donc par l'adresse
  interne signée `salons-serveur`, que le CDN garde **60 s**, et seule la
  découverte des salons (`tout`, `sources`) la lit. L'accès à un salon précis
  (lecture, publication) lit le salon seul (`/channels/{id}`, limite large),
  jamais cette liste.
- **Sièges** : l'index d'un salon passe par l'adresse interne signée `index-sieges`, gardée
  **15 s** comme une recommandation ; le fichier d'un siège par `fichier-siege`, gardée **une
  heure** — un fichier publié ne change jamais, son message est remplacé. Les droits du membre sont
  vérifiés avant. La publication relit l'index en direct.
- **Droits** : le serveur (rôles, propriétaire), le bot et chaque membre
  restent **30 s** en mémoire de l'instance. Un échec n'est pas gardé.
  ⚠️ Une instance vit parfois des heures : chaque écriture retire les entrées
  expirées, et chaque cache en garde **500** au plus (`ENTREES_MAX`), la plus
  ancienne sortant d'abord ([cache.ts](../../../../api/_source/service/cache.ts)).
  L'identifiant du bot se tire de son jeton, sans appel.
- **Autres quotas relevés** : la liste des serveurs (`/users/@me/guilds`)
  1 lecture par seconde ; un membre d'un serveur, 5 par seconde ; les
  messages d'un salon, 5 par seconde.
- Une réponse 429 de Discord avec une attente de 2 s au plus est réessayée
  une fois.

## Construire et configurer

- **Empaqueté au build** : Vercel compile chaque fichier de `api` séparément,
  et dans un projet ESM un import relatif sans extension — ceux de `src/` —
  échoue à l'exécution. `npm run build` lance donc, après Vite,
  `scripts/construire-api.mjs`, qui empaquette chaque point d'entrée de
  `api/_source/` avec esbuild ; la fonction `api/discord.mjs` charge le
  paquet. Un dossier dont le nom commence par `_` ne devient pas une fonction.
  Le paquet est en ESM avec un `require` recréé (`createRequire`) : une
  dépendance en CommonJS (`pngjs`) y fait des `require` de modules de Node.
  Un second point d'entrée, `interactions.ts`, sert la fonction prototype
  `api/interactions.mjs` (`/speedtune`, variable `DISCORD_PUBLIC_KEY` en
  plus) : [feat-discord-capture.md](../../speed-tuning/feat-discord-capture.md).
- **Région** : Paris (`cdg1`), dans `vercel.json`.
- **En-têtes du site** (`vercel.json`, toutes les adresses) : aucune mise en
  cadre par un autre site (`frame-ancestors 'none'`, `X-Frame-Options`), pas
  de reniflage de type (`nosniff`), et `Referrer-Policy: same-origin` —
  l'adresse peut porter le code de l'application de bureau, elle ne part pas
  vers un autre site.
- **Variables d'environnement** (Vercel, jamais dans le dépôt) :
  `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN` et
  `CLE_SESSION` (32 octets aléatoires en base64). Production : l'application
  Discord de production ; Preview et Development : l'application de test.
  Facultatives : `SALONS_DIFFUSION`, les identifiants des salons que sert la
  route `diffusion` (voir « Diffusion ») ; sans elle, la route ne sert aucun
  salon. `CLE_PANNEAU` (32 octets aléatoires en base64), d'où la route tire la
  clé de déchiffrement d'une page ; sans elle, aucune clé n'est rendue.
  ⚠️ `CLE_PANNEAU` ne se change pas sans reconstruire les applications qui
  l'utilisent : il est donc à part du coupe-circuit `CLE_SESSION`.
  ⚠️ **Les secrets de production ne vivent QUE dans l'environnement
  Production**, avec une `CLE_SESSION` qui leur est propre : le dépôt est
  public, et un aperçu exécute le code de sa branche — une PR venue d'un fork
  ne se déploie qu'après autorisation (protection des forks de Vercel,
  activée).
- **Coupe-circuit** : changer `CLE_SESSION` (puis redéployer) déconnecte
  tous les membres d'un coup, cookies et sessions de l'application de bureau
  compris. Le jeton du bot se régénère dans le portail Discord.
- **Débit** : aucune limite par membre dans le service, qui ne garde rien ;
  une règle de limite de débit du pare-feu Vercel sur `/api/discord/*`
  protège le quota du bot, partagé par toutes les guildes.
- **Adresses de retour** déclarées dans l'application Discord :
  `<origine>/api/discord/callback`. L'application de **production** n'en
  déclare qu'une, `https://sw-blacksmith.vercel.app/api/discord/callback` ;
  celle de **test**, l'alias d'aperçu de la branche testée et
  `http://localhost:3000` pour le développement.
- **En local** : `npm run dev:api` empaquette le service puis lance
  `vercel dev` (site et fonctions sur `http://localhost:3000`), avec les
  variables de l'environnement Development du projet. À relancer après une
  modification du service.
