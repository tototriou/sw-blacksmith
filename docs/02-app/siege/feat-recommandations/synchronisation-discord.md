# Recommandations — synchronisation avec Discord

Ce document décrit ce que devient, sur l'appareil, une recommandation liée à
un salon Discord : son état, ce que change une lecture des salons, la
publication, et la fusion d'une version arrivée sur une copie modifiée. Le
service qui lit et publie : [service-discord.md](service-discord.md). Le
modèle et ses raisons :
[un-salon-une-reco.md](../../../04-decisions/adr/un-salon-une-reco.md).

Fichiers :
- [recoDiscord.ts](src/lib/recoDiscord.ts) — état, synchronisation, publication, fusion à trois voies, favoris (calcul pur).
- [etatDiscord.ts](../../../../src/lib/etatDiscord.ts) — l'état de Discord, unique pour toute l'app : fraîcheur, lecture en cours.
- [useSiegeRecos.ts](src/hooks/useSiegeRecos.ts) — les gestes sur une recommandation liée, et la relecture du lien.
- [useGestesDeck.ts](src/hooks/useGestesDeck.ts) — les gestes d'édition d'un deck, communs aux cartes et à la fenêtre de fusion.
- Tests : [tests/reco-discord.test.ts](tests/reco-discord.test.ts), [tests/rendu/recos-conflit.test.ts](tests/rendu/recos-conflit.test.ts), [tests/rendu/reco-discord-stockage.test.tsx](tests/rendu/reco-discord-stockage.test.tsx), [tests/etat-discord.test.ts](../../../../tests/etat-discord.test.ts), [tests/rendu/discord-pages.test.ts](../../../../tests/rendu/discord-pages.test.ts).

## Le lien

Une recommandation liée porte un champ `lien`, **propre à l'appareil**, jamais
exporté (`RecoPayload` l'exclut) :

| Champ | Contenu |
| --- | --- |
| `serveurId`, `salonId`, `nomServeur`, `nomSalon` | Le salon. Un salon porte une seule recommandation. |
| `base` | La dernière version reçue du salon (message, date, recommandation) : la référence qui dit si la copie est modifiée, et la base d'une fusion. |
| `ecrire` | Le dernier droit connu de publier dans le salon. |
| `enAttente` | Une version arrivée sur une copie modifiée et non publiée, à fusionner. |

Une recommandation liée est **importée** (`origin`), et son auteur, ses
contributeurs et sa source viennent du salon.

## État

| État | Quand |
| --- | --- |
| À jour | Le contenu (nom, consignes, decks) est celui de la base. |
| Modifiée | Le contenu diffère de la base : à publier. |
| Conflit | Une version attend la fusion (`enAttente`). |

Le droit d'écrire s'y ajoute : sans lui, la recommandation se lit et se
modifie sur l'appareil, mais ne se publie pas.

⚠️ **Le contenu se compare sous la forme normalisée de l'export**
(`empreinteContenu`, [recoShare.ts](src/lib/recoShare.ts)), jamais champ à
champ : une copie relue du stockage (une possibilité de runage vide s'y écrit
`[[]]`) et la même version décodée d'un fichier (`[]`) doivent se reconnaître.
Un deck sans monstre n'est jamais publié : l'ajouter ne rend pas la
recommandation modifiée.

⚠️ **La comparaison se fait une fois par version de la recommandation**
(`estModifiee`, cache par identité d'objet) : la page la demande à chaque
affichage, et une empreinte encode tout le contenu. Une recommandation ne se
modifie donc jamais en place : tout changement, base comprise, en fait un nouvel
objet.

## Lire les salons

`synchroniser` prend les salons que le membre peut lire et la version courante
de chacun :

- **Nouveau salon** avec une version valide : une recommandation liée de plus,
  à la fin. Un salon sans version valide (jamais publié, ou fichier illisible)
  n'en crée aucune.
- **Version reçue** : même message que la base, ou illisible, rien ne change
  sauf le droit d'écrire et les noms ; copie non modifiée, la version la
  remplace (la dernière fait foi), même si elle attendait une fusion ; copie
  modifiée, **conflit** — rien n'est écrasé. La base redevenue courante lève le
  conflit. Un message effacé par un admin rend la version précédente courante :
  elle arrive comme une autre.
- **Accès perdu** (le salon n'est plus dans la liste) : la recommandation est
  retirée de l'appareil ; avec des modifications non publiées ou un conflit,
  elle devient une **recommandation locale**, qui les garde.
- Deux liens vers le même salon : le second se traite comme un accès perdu.

Le bilan (ajoutées, mises à jour, conflits, retirées, détachées) dit à la
page ce qui a changé.

## Délier

« Supprimer » une recommandation liée rompt son lien, pour ce membre seul :
elle devient locale, et celle du salon reparaît à la lecture suivante. Rien
ne change dans le salon ni pour les autres membres.

## Publier

- **Réussie** : la version rendue par le service, auteur et contributeurs
  compris, devient le contenu et la base (`apresPublication`).
- **Refusée parce que le salon a changé** (409) : la version courante attend
  la fusion (`apresConflit`). Illisible, elle ne peut pas se fusionner : elle
  devient seulement la base à citer, et la copie se republie telle quelle.

## Fusion à trois voies

`fusionner(base, la mienne, celle du salon)` compare chaque élément à la base :

- **Un deck se reconnaît par son équipe** (`cleEquipe`, la clé de la fusion
  des imports et de la vue Défenses, [modele.md](modele.md)) ; deux decks de la
  même équipe se distinguent par leur rang. Changer un monstre en fait donc un
  autre deck : l'ancien est retiré, le nouveau ajouté.
- **Changé d'un seul côté** : passe seul, y compris un deck retiré.
- **Changé des deux côtés, différemment** : le membre choisit, pour un deck,
  « le mien », « celui du salon » ou « les deux » ; pour le nom et les
  consignes, « le mien » ou « celui du salon ». Un deck retiré d'un côté et
  modifié de l'autre se choisit aussi.
- **Ordre** : celui du salon, puis les decks ajoutés de ce côté-ci.

### Un conflit se règle dès qu'il est détecté

À la lecture des salons, à une publication refusée, ou à l'arrivée sur la page
avec un conflit en attente (`reglerConflit`, effet de
[RecoBoard.tsx](src/components/siege/RecoBoard.tsx)) :

- **Rien à choisir** : la fusion s'applique seule, et une notification le dit.
  La recommandation est « modifiée », à relire puis publier.
- **Un choix à faire** : la fenêtre de fusion s'ouvre, une recommandation
  après l'autre. « Plus tard » laisse le conflit : la fenêtre revient à la
  version suivante ou au retour sur la page. Tant qu'il reste un conflit, un
  bandeau **en tête de page**, quelles que soient la vue et la provenance, les
  nomme et propose « Résoudre » (`BandeauConflits`) : ils s'enchaînent, ceux
  remis à plus tard compris. « Fusionner » reste aussi dans le bandeau du salon.
- **La version choisie se retouche dans la fenêtre** : ✎ la choisit et ouvre, sous
  les deux versions, l'éditeur des cartes (consignes, monstres, sets, stats,
  artéfacts, ordre de tour, « Fort contre ») ; un texte s'écrit à sa place. Avec
  « Les deux », chacune se retouche, l'une après l'autre. Rien n'est écrit dans
  la recommandation avant « Appliquer » ; ↶ remet la version telle qu'arrivée.
  Les retouches se gardent par côté (`edites`, `textes` de `ChoixFusion`) :
  changer de choix n'en perd aucune, et « Plus tard » les garde le temps de la
  page, tant que ni le salon ni la copie n'ont changé.
- La fenêtre attend la fin d'une lecture en cours : la version qu'elle rapporte
  pourrait remplacer celle qu'on tranche.
- ⚠️ **Une version plus ancienne que la base n'est jamais fusionnée seule** :
  un message effacé, ou le cache de 15 s du service qui sert encore l'ancienne,
  y passerait pour des retraits voulus. La fenêtre s'ouvre.
- ⚠️ **La fenêtre suit l'état, pas un instantané** : une version reçue pendant
  qu'elle est ouverte y prend place, et les choix repartent de zéro.
- **Une version qui remplace les decks** (reçue, fusionnée, publiée) termine
  l'édition en cours d'un deck : ce qu'« Annuler » avait mémorisé ne désigne
  plus le même.
- À l'ouverture de Siège › Statistiques, la lecture ne fait que le dire : la
  fusion attend la page des recommandations.

`appliquerFusion` rend la recommandation fusionnée, ou rien tant qu'un choix
manque. La version du salon devient la base ; la recommandation est alors
« modifiée », à relire puis publier. Auteur, contributeurs et source sont
ceux du salon.

## Quand la page lit les salons

[useDiscord.ts](src/hooks/useDiscord.ts), avec le client du service
([discordClient.ts](src/lib/discordClient.ts)) :

- ⚠️ **Rien ne part sans un geste de l'utilisateur.** Le réglage « Discord
  activé » ([useReglagesDiscord.ts](src/hooks/useReglagesDiscord.ts)) s'allume
  au clic sur « Se connecter à Discord » (dans l'application de bureau : au
  code accepté) et s'éteint à la déconnexion, à une session échue ou à une
  connexion refusée. Éteint, la page n'appelle jamais le service. La session
  elle-même vit dans un cookie que la page ne lit pas — dans l'application de
  bureau, dans le processus principal.
- ⚠️ **Un seul état pour toute l'app** ([etatDiscord.ts](../../../../src/lib/etatDiscord.ts)) :
  Recommandations, Statistiques, la fenêtre d'ajout de Mes équipes et Paramètres › Discord
  appellent chacune `useDiscord`, qui lit et change le même état, en mémoire. Une seule
  lecture court à la fois, partagée par les pages ouvertes côte à côte ; celle qui aboutit
  après une déconnexion est ignorée.
- **Relire seulement ce qui n'est plus frais** : ouvrir une de ces pages ne relit pas des
  salons lus depuis moins d'**une minute** (`FRAICHEUR_MS`). Une publication d'un autre membre,
  ou un droit retiré, peut donc se voir une minute plus tard en changeant de page ;
  « Actualiser » relit toujours, et publier relit le salon en direct côté service. La page relit
  quand même si la dernière lecture a échoué, ou si un salon rempli n'a plus sa recommandation
  sur l'appareil (« Tout effacer ») : seule une lecture la ramène.
- **Le contenu déjà là ne revient pas** : la lecture dit au service les versions que
  l'appareil a (`versionsConnues` : la base de chaque liée, et celle en attente) ; il répond
  « inchangée » pour celles-là, et `lireTout` reprend le contenu de l'appareil. La
  synchronisation reçoit la même chose que d'une lecture complète.
- **À l'ouverture de la page**, Discord activé, puis sur « Actualiser » :
  les sources, puis la version de chaque salon, et la
  synchronisation. Un salon refusé compte comme un accès perdu ; un salon en
  panne garde sa recommandation telle quelle.
- **À l'ouverture de Siège › Statistiques** aussi, Discord activé : la même
  lecture, en arrière-plan, pour que la fenêtre « Ajouter à une
  recommandation » propose les recommandations partagées
  ([statistiques.md](../statistiques.md)). Cette page ne se connecte pas :
  sans connexion, sa fenêtre renvoie à celle-ci.
- **« Publier dans… »** pose aussitôt la version publiée comme recommandation
  liée du salon, sans attendre une relecture que le cache de 15 s du service
  pourrait encore servir à l'ancienne. **Détacher** relit les salons, pour que
  celle du salon reparaisse.
- **L'application de bureau** appelle le service par son processus
  principal (`recupererParLeBureau`, [bureau.ts](src/lib/bureau.ts)) : le
  client et la synchronisation sont les mêmes. Sa connexion passe par le
  navigateur du système, puis par le code que le site affiche, collé dans un
  dialogue (statut `code`) ; un code refusé se dit dans le dialogue, qui
  reste ouvert. Sans chiffrement sûr, la connexion ne survit pas à la
  fermeture, et le pied de la colonne le dit. Le détail :
  [bureau/README.md](../../bureau/README.md#discord).
- **Le site, au retour d'une connexion demandée par l'application de
  bureau** (`?discord-bureau=<code>`), ouvre un dialogue qui montre le code à
  copier, sans toucher à sa propre connexion ; un refus ou un échec
  (`refus-bureau`, `erreur-bureau`) se dit par une notification.

L'écran : [rendu-de-la-page.md](rendu-de-la-page.md#provenances-et-discord).

## Favoris

Les salons favoris s'affichent d'abord, puis les autres, chacun dans l'ordre
reçu (`ordonnerSalons`, `basculerFavori`). La provenance « Favoris » réunit leurs recommandations
([rendu-de-la-page.md](rendu-de-la-page.md#provenances-et-discord)). Ils
n'existent que dans l'application de bureau, et se gardent comme un réglage,
même sans « Garder mes données ».

## Masquées

Une recommandation de salon masquée, ou tout un serveur masqué
([rendu-de-la-page.md](rendu-de-la-page.md#provenances-et-discord)), **reste synchronisée** : elle se
lit avec les autres salons, et se réaffiche à jour. Masquer n'est que l'affichage, marqué par le
salon (ou le serveur), pas par la recommandation : une relecture qui la recrée la garde masquée.
⚠️ Un conflit sur une masquée n'ouvre pas la fenêtre de fusion : il attend qu'on la réaffiche.

## Stockage

Le lien se garde avec la recommandation, sous la même clé et le même accord
que les autres recommandations
([persistance-et-partage.md](persistance-et-partage.md)) : sans « Garder mes
données », rien n'est gardé, et tout se relit des salons à l'ouverture. Un
lien illisible au chargement tombe : la recommandation reste, locale, et la
lecture suivante recrée celle de son salon.

Un fichier importé ne complète jamais une recommandation liée, même s'il en
porte la source : il s'ajoute à part.
