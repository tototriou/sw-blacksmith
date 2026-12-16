# Décisions durables (ADR)

Une décision par fichier : le choix, ses raisons, ce qu'il écarte, ses conséquences. Un ADR dit
toujours ce qui est en vigueur : une décision qui change se réécrit.

| Document | Contenu |
| --- | --- |
| [un-seul-code-pour-toutes-les-plateformes.md](un-seul-code-pour-toutes-les-plateformes.md) | Site au téléphone, site à l'ordinateur, application de bureau et application Android sont maintenus par un seul code ; Electron pour le bureau, Capacitor pour Android. |
| [deux-formats-de-premier-rang.md](deux-formats-de-premier-rang.md) | Téléphone et ordinateur sont deux formats de premier rang : aucun n'est le cas dégradé de l'autre, une correction destinée à l'un ne touche pas l'autre. |
| [librairie-ui-par-axes.md](librairie-ui-par-axes.md) | Tout contrôle est un composant de `src/ui/`, décrit par des axes qui se combinent plutôt que par des variantes nommées. |
| [barre-laterale.md](barre-laterale.md) | La navigation de l'ordinateur est une barre latérale, qui a remplacé la rangée d'onglets et ses menus déroulants. |
| [traductions-par-dictionnaires.md](traductions-par-dictionnaires.md) | L'interface en français et en anglais par des dictionnaires TypeScript typés, sans bibliothèque ; la langue du navigateur au premier lancement ; le vocabulaire du jeu dans sa langue officielle, noms de monstres et compétences tels que SWARFARM les donne. |
| [local-par-defaut.md](local-par-defaut.md) | L'app fonctionne en local par défaut ; seule la synchronisation des recommandations avec Discord passe par le réseau, sur demande, par un service sans état sur Vercel (dossier `api`), avec une session en cookie et un bot sans permission à l'invitation. |
| [un-salon-une-reco.md](un-salon-une-reco.md) | Un salon Discord `blacksmith-reco…` porte une recommandation : chaque publication est un nouveau message du bot, la plus récente fait foi, une fusion à trois voies précède la publication, et un membre ne supprime rien pour les autres. |
| [licence-non-commerciale.md](licence-non-commerciale.md) | Le code est sous licence PolyForm Noncommercial 1.0.0 : usage non commercial permis en créditant, usage commercial interdit ; le jeu, les données SWARFARM et les dépendances n'en relèvent pas. |
| [npm-plutot-que-pnpm.md](npm-plutot-que-pnpm.md) | Les dépendances s'installent par npm, pas par pnpm ni Yarn ; toute dépendance importée par un fichier du dépôt est déclarée dans `package.json`, même quand une autre l'apporte. |
| [documentation-sans-outillage.md](documentation-sans-outillage.md) | La documentation se parcourt par ses README et tient sans outillage maison ; le dépôt porte ce qui est livré et ce qui permet de le comprendre, pas l'organisation du travail. |
| [choix-de-recherche-degats-reels.md](choix-de-recherche-degats-reels.md) | Les stats et majorations des dégâts réels qui n'entrent pas dans la recherche des builds, parce qu'elles ne changent pas leur classement. |
| [retention-a-parts-egales.md](retention-a-parts-egales.md) | Pendant la construction des moitiés de build, chaque tranche de rétention par stat a le même nombre de places : le moteur ne priorise pas les stats « difficiles », ce qui faisait trouver moins de builds valides. |
| [prereglages-emboites.md](prereglages-emboites.md) | Les préréglages de pré-filtrage de l'Optimizer sont emboîtés (Bas ⊆ Moyen ⊆ Haut ⊆ Extrême) : chaque moitié de build garde aussi ce que retiennent les préréglages plus étroits, construits en parallèle, sans agrandir la rétention. |
| [appariement-par-seuils-exacts.md](appariement-par-seuils-exacts.md) | L'appariement des deux moitiés de build saute par seuils exacts les paires vouées au rejet et valide les autres sur tableaux typés ; à partir de 100 M de paires, en parallèle sur un nombre de Workers qui suit la machine, en rendant l'ordre séquentiel. |
| [classement-dans-un-worker-dedie.md](classement-dans-un-worker-dedie.md) | Les résultats d'une recherche appartiennent à un Worker de classement dédié, sur un contexte figé au lancement, qui ne publie à la page que ce qu'elle affiche ; filtres d'affichage et tri par colonne séparés de la recherche, ne résolvant rien ; l'équipement suit l'objectif de la recherche, pas le tri. |
| [pool-de-resolveurs.md](pool-de-resolveurs.md) | La vérification des builds trouvés tourne sur un pool de résolveurs, aussi nombreux que les Workers d'appariement, une seule voie tant que la recherche apparie ; la panne d'un résolveur ne s'affiche pas. |
| [plafond-de-builds.md](plafond-de-builds.md) | Une recherche garde tous les builds valides trouvés, en colonnes compactes, jusqu'à un million (au bureau, selon la mémoire de la machine, jusqu'à vingt millions), jamais un top K ; au-delà, la recherche va au bout et garde les meilleurs selon l'objectif lancé ; une allocation refusée au classement arrête proprement (« Arrêt : mémoire »), sans relance ni mémoire devinée. |
| [relique-en-ou-a-la-validation.md](relique-en-ou-a-la-validation.md) | Quand la relique se choisit dans l'inventaire, la validation des paires essaie les reliques représentatives une à une au lieu d'accorder la meilleure de chaque stat à la fois : elle ne garde que les builds qu'une vraie relique rend conformes, et le quasi-succès suit la même règle. |

## Écrire un ADR

- **Ce qui mérite un ADR** : une décision structurante, encore en vigueur, qu'un chantier
  pourrait vouloir rouvrir faute d'en connaître le compromis. Elle est à la fois difficile à
  défaire, née d'un vrai choix entre plusieurs options, et surprenante sans ce contexte (un
  nouveau venu demanderait « pourquoi pas X ? »). L'ADR donne ce contexte : on ne la remet en
  question qu'en sachant ce qu'elle a écarté et pourquoi. Une petite décision, ou une règle sans
  option écartée, reste dans sa fiche.
- **Quatre parties** : « Décision », « Raisons », « Options écartées » (chacune avec ce qui la
  fait écarter), « Conséquences » (ce que le choix impose, et les fiches qui le mettent en
  œuvre).
- **Au présent, sans historique** : un ADR ne raconte ni ce qui se faisait avant, ni comment on
  est arrivé au choix (le récit d'un contributeur), et ne porte pas de date. Une raison née d'un
  défaut passé s'écrit en règle (« une barre verticale ne déborde pas »), pas en récit. Deux
  mentions du passé restent permises, sans récit : une option écartée qui était le fonctionnement remplacé porte « ancien
  fonctionnement, remplacé » (les autres, « possibilité écartée ») ; une raison peut donner
  l'ordre de grandeur d'avant et d'après qui justifie le choix (un débit, une proportion), pas
  le protocole de mesure.
- **Le pourquoi ne s'écrit qu'ici** : la fiche décrit ce qui se fait et renvoie à l'ADR pour la
  raison (règle 9 de la [charte](../../README.md)).
- **Aucune raison inventée** : une décision dont la raison n'est écrite nulle part se demande à
  celui qui l'a prise avant de s'écrire.
