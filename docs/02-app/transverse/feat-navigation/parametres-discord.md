# Paramètres › Discord

Partie de [Navigation](README.md) ; la page Paramètres et ses sections :
[compte-et-parametres.md](compte-et-parametres.md).

`#/parametres/discord` ([ParametresDiscord.tsx](src/components/parametres/ParametresDiscord.tsx),
[salonsDiscord.ts](src/lib/salonsDiscord.ts),
[useReglagesDiscord.ts](src/hooks/useReglagesDiscord.ts)) : le compte Discord,
puis les salons de chaque serveur commun avec le bot, à mettre en favori ou à
masquer des listes de publication.

## Le compte Discord

- Hors connexion : une phrase et le bouton de connexion ; ⚠️ rien n'appelle le
  service tant que Discord n'a pas été activé par ce geste
  ([local-par-defaut.md](../../../04-decisions/adr/local-par-defaut.md)).
- Connecté : le nom du membre, le nombre de favoris et de masqués,
  « Actualiser » et la déconnexion. La hauteur du bloc est réservée : l'état
  change sans faire sauter la liste.

## Les salons

- Lus par deux routes du [service](../../siege/feat-recommandations/service-discord.md) :
  `salons-ecriture` (les salons de texte où le membre publie) et `tout`
  (les salons `blacksmith-reco…`, lecture seule comprise), réunis par
  `reunirSalons`. Un salon lisible seulement porte « Lecture seule » ; un salon
  de recommandations ou de sièges, son usage.
- Une recherche (nom du salon ou du serveur) et un filtre Tous · Favoris ·
  Masqués, avec leurs nombres.
- **Une carte par serveur, en accordéon.** En en-tête, la flèche, son nom, son
  nombre de salons, et un **interrupteur** — hors de la zone qui déplie : activé,
  ses salons sont proposés quand on publie ; éteint, le serveur est masqué, et
  aucun de ses salons ne l'est plus (une ligne le dit sous l'en-tête). ⚠️ Un
  interrupteur plutôt qu'un bouton « Masquer » : l'état se lit d'un coup
  d'œil, sans lire de libellé.
- **Les salons rangés par catégorie, comme dans Discord** (`parCategorie`) :
  ceux sans catégorie d'abord, sans intitulé ni accordéon, puis chaque
  catégorie dans l'ordre du serveur, en accordéon : la flèche, son nom
  (capitales), son nombre de salons et, hors de la zone qui déplie, l'**œil
  qui masque la catégorie** — tous ses salons avec elle ; « Masquée » le dit
  dans l'en-tête. ⚠️ Regroupées et masquées par leur **identifiant**
  (`categorieId`) : deux catégories de même nom restent deux, et une catégorie
  renommée reste masquée ; sans identifiant (service plus ancien), l'œil est
  désactivé. ⚠️ Un salon en lecture seule arrive après les autres de la
  lecture : il est remis dans sa catégorie. Dans chaque catégorie, les favoris
  en tête.
- **Ce qui est déplié** (`estDeplie`) : serveurs et catégories sont repliés
  d'office, pour voir d'un coup d'œil ce qu'on a ; un serveur seul se déplie
  (ses catégories, non). ⚠️ Pendant une recherche ou un filtre, tout ce qui
  reste est déplié — un résultat replié ne se verrait pas ; changer la
  recherche ou le filtre efface donc les gestes de dépliage. Le geste du membre
  l'emporte sur ces défauts, le temps de la visite : rien n'est conservé.
  Replié, rien n'est rendu en dessous ; l'en-tête ne bouge pas, ce qui s'ouvre
  pousse vers le bas.
- Chaque salon : l'étoile du favori, son nom, et l'œil qui le masque —
  désactivé quand son serveur ou sa catégorie l'est. « Tout réafficher » lève d'un geste
  tous les masquages.
- ⚠️ **Masquer n'est qu'un affichage** : un salon masqué reste lu (ses
  recommandations se synchronisent toujours) ; il n'est seulement plus proposé.
  Les fonctions des listes de publication — `salonsProposes` (masqués retirés,
  favoris en tête, le salon déjà retenu gardé) et `salonParDefaut` — sont dans
  [salonsDiscord.ts](src/lib/salonsDiscord.ts).

## Le stockage

Favoris, salons, catégories et serveurs masqués sont des **réglages**, écrits même
sans l'accord de conservation (`CLES_DE_REGLAGE`,
[persistance.md](../feat-import-compte/persistance.md)) : ce ne sont pas des
données de l'utilisateur. Un store externe les partage : un second écran de
l'écran partagé suit en direct. Les masqués vivent sous une seule clé,
`{ salons, serveurs, categories }` ; une valeur écrite avant les catégories se
relit sans elles (`lireMasques`).
