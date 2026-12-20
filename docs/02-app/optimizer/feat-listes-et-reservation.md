# Listes de travail et réservation de runes

Un 3ᵉ mécanisme d'exclusion, distinct des deux de feat-exclusion.md : ni
l'automatique (« Exclure les runes déjà utilisées », voir
feat-exclusion.md § Exclusion des runes déjà portées ailleurs) ni le manuel
(« Exclure les runes d'un monstre », voir
feat-exclusion.md § Exclusion manuelle — un monstre précis, dans n'importe quelle source) ne savent exclure les runes d'un build
qui n'existe **pas encore** dans le compte — le résultat d'une recherche.
Résout un vrai problème de rareté : optimiser plusieurs monstres d'affilée
sans que chaque nouvelle recherche re-propose les runes déjà attribuées au
monstre précédent.

⚠️ **Pourquoi des LISTES, et plusieurs à la fois** — le modèle de rareté
réel du jeu ne connaît pas un seul pool global : Box et RTA sont des pools
de runes **totalement séparés** ; chaque **deck d'offense siège** est un
préréglage momentané indépendant des autres (exclusivité seulement ENTRE
les 3 monstres d'un même deck) ; la **défense siège**, elle, est **un seul
pool partagé** entre TOUTES les équipes 1 à 10 (une rune n'y sert qu'à UNE
équipe à la fois, tout runage siège confondu). Un pool de réservation
unique aurait fait fuiter des réservations entre des contextes qui, en
jeu, n'ont RIEN à voir l'un avec l'autre.

## Créer, valider et réserver dans une liste

- **Aucune liste fixe** — l'utilisateur en crée, édite et supprime
  librement (`OptimizerListPicker.tsx`, menu déroulant : crayon de
  édition, corbeille de suppression par ligne, « Nouvelle liste… »
  précédé d'un signe plus, en bas). Le menu est un `Flottant` : il ne
  pousse jamais la zone C. Ne pas le remplacer par une rangée de puces,
  qui défilerait latéralement dès quelques listes. Supprimer une liste efface son appartenance et ses runes
  validées — **jamais les runes elles-mêmes**, toujours réelles dans le
  compte. Navigable à tout moment ; changer de liste active change
  instantanément les runes réservées vues par la recherche.
  À chaque création manuelle, le dialogue demande le nom et le contenu
  (Guilde, Donjon, Arène, Autre), sans présélection, y compris « Créer et ajouter » et
  « Créer et valider ». Le menu vide dit « Choisis le contenu de la liste » et son
  contour unique de 1 px prend l’accent jusqu’au choix. Sous le champ :
  « Obligatoire : le contenu décide des leads actifs et des compétences d'invocateur. »
  L’action grisée explique « Choisis d'abord le contenu. » en infobulle.
  L’action reste désactivée sans contenu. Un nom vide
  devient « Liste N », avec le premier entier positif libre parmi les noms
  existants ; le champ vide propose ce nom. « Éditer la liste » ouvre une
  fenêtre avec nom et contenu préremplis, modifiables ensemble. Le brouillon
  ne change rien avant « Enregistrer » ; annuler le laisse sans effet.
  En édition, l’enregistrement exige un nom non vide et un contenu choisi.
  La liste active et les lignes du menu affichent « Nom - Contenu », au
  bureau comme au téléphone. Le contenu se modifie seulement dans cette
  fenêtre ; aucun sélecteur de contenu ne reste sur la page. Une liste antérieure sans
  contenu affiche « Sans contenu : aucun lead d’équipe appliqué. » ;
  aucun contenu n’est choisi pour elle automatiquement.
  Cette phrase disparaît dès qu’un contenu est choisi ; elle n’a pas de
  place réservée, puisque le choix se fait dans « Éditer la liste », hors
  du flux : le sélecteur de liste ne bouge pas.
- **« Valider ce build »**, sur chaque carte de résultat — réserve les 6
  runes de CE résultat dans la liste active : elles n'apparaissent plus
  dans les recherches suivantes de la MÊME liste (les autres listes n'en
  savent rien), jusqu'à libération explicite. Valider un NOUVEAU build
  pour un monstre déjà validé **remplace** l'ancien (les runes de l'ancien
  se libèrent automatiquement). ⚠️ **Jamais de perte silencieuse** :
  libérer un build déjà validé demande toujours confirmation (« Ces 6 runes
  ET la paire d’artéfacts redeviendront disponibles pour les autres
  monstres de cette liste. »).

  Un build validé (`ValidatedBuild`, optimizerExclusion.ts) est un
  **instantané** : sa liste (`listId`, obligatoire), son exemplaire
  (`selector`), les identifiants de ses 6 runes, de sa paire et de sa
  relique (`reliqueId`) — jamais
  une référence recalculée depuis l'équipement courant, puisqu'on réserve
  un build trouvé, pas encore monté en jeu. Il est unique par paire
  (liste, exemplaire) : le même exemplaire peut porter un build différent
  dans deux listes (`useOptimizerLists.ts`). Une carte est « Validé » quand
  ses runes, sa paire et sa relique sont celles du build validé, runes et
  paire comparées comme ensembles
  (`memesIds`, OptimizerSection.tsx : l'ordre des identifiants n'est pas
  garanti d'un calcul à l'autre).

  ⚠️ **La RELIQUE du build est mémorisée, pas réservée.** C'est celle que
  la carte montre : retenue par la recherche quand la relique se cherche
  dans l'inventaire, portée sinon. Une relique s'équipe sur plusieurs
  monstres à la fois (occupation `n / 150`) : rien à retirer de
  l'inventaire des autres. Sans elle, la fiche d'un build validé gardait la
  relique portée, et « Comparer » ce build à lui-même donnait un écart (la
  carte comptait la relique de la recherche). Même runes et même paire avec
  une autre relique, c'est un autre build : la carte propose « Valider ce
  build », qui le remplace entier.

  ⚠️ **Les ARTÉFACTS du build sont réservés eux aussi**, et mémorisés avec
  lui. Un artéfact physique ne se porte que sur UN monstre à la fois,
  exactement comme une rune : la paire retenue disparaît donc de l'inventaire
  proposé aux autres monstres de la MÊME liste, avec la même auto-exemption
  (relancer une recherche sur un monstre déjà validé ne le prive pas de ses
  propres pièces) et la même indépendance entre listes.

  ⚠️ **« Valider les artéfacts » — mêmes runes, autre paire.** Un build peut
  s'afficher avec les runes déjà réservées mais une AUTRE paire d'artéfacts :
  ses statistiques ne sont alors pas celles qui sont réservées. Le bouton
  passe dans un troisième état, actif, qui met à jour la seule paire sans
  toucher aux runes. Sans lui, la carte dirait « Validé » et n'offrirait plus
  rien alors que ce qu'elle montre n'est pas ce qui est réservé.
  Le cas se présente quand une recherche sur un autre objectif retrouve les
  runes réservées avec une autre paire : la paire suit l'objectif de la
  recherche, jamais le tri affiché, donc changer de tri ne la change pas.

  Sans cette mémorisation, la fiche d'un build validé rejouerait la paire portée
  AUJOURD'HUI plutôt que celle retenue par la recherche. ⚠️ Un build validé
  sans identifiant d'artéfact (enregistré avant qu'ils en aient un) retombe
  sur les artéfacts réels ; il faut le revalider. Le jeter serait une
  perte de données pour un simple affichage. De même, un build validé sans
  relique mémorisée (enregistré avant ce champ), ou dont la relique a
  quitté l'inventaire, garde la relique portée. La base reste celle de
  l'exemplaire réel : runes, artéfacts et relique sont substitués.

  ⚠️⚠️ **LA GARDE ANTI-DOUBLE-RÉSERVATION EST SUR LES DEUX CHEMINS** : sous
  la **fiche** (`displayedRuneConflicts`) et sur la carte de résultat. Ne
  pas vérifier la carte, au motif que le pool de recherche exclut déjà les
  runes réservées, ne suffit pas : c'est vrai **au moment de la recherche
  seulement** — des résultats affichés avant un changement de liste active,
  ou avant qu'un autre monstre ne réserve, permettraient de réserver **deux
  fois la même rune** dans une même liste. **La garde va là où l'on valide, pas là où l'on
  cherche** — un seul calcul (`conflitsDeRunes`), utilisé par les deux.

  ⚠️ Le bouton reste **affiché et désactivé**, libellé « Rune déjà réservée » et
  infobulle nommant le monstre qui la retient : le retirer laisserait croire que
  ce build n'est pas validable du tout, alors qu'il le redevient dès qu'on
  libère la rune.

## Zone C — Monstres de la liste

- ⚠️ **On ajoute un monstre à la liste par la recherche ou par « Importer
  une équipe », et par eux seuls** (décision de l'utilisateur ; détail :
  [ecran/recherche-du-monstre.md](ecran/recherche-du-monstre.md)). Avec une
  liste active, le résultat de la recherche ajoute l'exemplaire suivant de
  l'espèce (la Box d'abord) et capture ses critères comme un ajout
  ordinaire ; quand tous les exemplaires de l'espèce sont dans la liste, la
  ligne le dit et ajoute un exemplaire non possédé de plus (§ Monstre non
  possédé et auto-exemption). Les puces
  d'« Exemplaire » ne font que regarder
  ([ecran/equipement-actuel.md](ecran/equipement-actuel.md)). Au
  téléphone, le sélecteur de liste reste au-dessus des puces et les cartes
  de la zone C se déplient dessous : l’ajout ne déplace pas la recherche.
- **Zone C, « Monstres de la liste »** — au bureau, la liste de travail
  (sans carte autour, chaque monstre dans la sienne), en tête de la colonne
  « Monstre » (voir
  [ecran/recherche-du-monstre.md](ecran/recherche-du-monstre.md), section
  « Au bureau ») ;
  au téléphone, juste sous les puces d'aperçu
  dans « Monstre & équipement » : chaque monstre de la liste active, son
  statut (« Validé » + bouton libérer, ou « pas encore validé »), cliquable
  pour rappeler son exemplaire (la carte du monstre affiché est mise en
  évidence aux couleurs de sa bande d'équipe, orangée ou bleutée) et ses critères personnels mémorisés dans la
  recherche. Sans mémoire applicable, les critères prennent les défauts
  complets de l'Optimizer, même pour la même espèce ; les résultats affichés
  sont effacés. Voir
  [feat-listes-equipes-et-sauvegarde.md](feat-listes-equipes-et-sauvegarde.md)
  § Mémoires des membres.
  Le clic rappelle les auras externes de la **destination**, celles de ses
  critères effectivement restaurés après validation, jamais celles du membre
  précédent. Si l'espèce ou l'exemplaire change et que la destination porte des
  auras externes, le rappel paraît 3 s dans « État de mon monstre » (voir
  ecran/etat-de-mon-monstre.md § Sets d'aura des autres monstres) **et sous la liste** (voir plus bas) : c'est
  la seule voie qui le fasse. Une destination sans auras, un choix refusé ou
  un clic sur le même exemplaire efface le rappel précédent sans en créer.
  Restaurer par l'action seule, naviguer entre listes, importer ou remonter
  l'écran ne déclenche jamais de rappel ni d'ouverture guidée. Les nombres
  restaurés ne sont pas réécrits par le rappel. **Corbeille** à droite de
  chaque ligne pour retirer un monstre de la liste — sans confirmation s'il
  n'est pas encore validé (rien à perdre), avec confirmation s'il l'est (le
  retrait libère aussi ses runes). La zone C n'a pas de bouton d'ajout.
  Les lignes ne portent aucune marque de mémoire ni place réservée à celle-ci.
  Lier une équipe, Sauvegarder et Reprendre partagent une ligne au
  bureau, et deux lignes compactes au téléphone, sans débordement. Leur
  place ne change pas lors de l'ajout d'un exemplaire ni de la pose d'un
  point de sauvegarde.
  Le rapport du chargement et les messages de
  restauration se lisent depuis l’icône ⚠ à place réservée au bout de la
  ligne d’annonce du point de sauvegarde, au bureau et au téléphone. Une
  mémoire conservée mais inapplicable reste conservée
  et son refus est dit lorsqu'on choisit le membre.
  Les membres sont regroupés par équipe dans des bandes teintées sans contour.
  L'en-tête tient sur une ligne : la pastille `LeadPill`, le numéro seul
  (« Équipe 1 », sans le leader, qui ne tenait jamais), le compte des leads
  inactifs en court (« ⚠ 2 », la phrase en infobulle et pour les lecteurs
  d'écran), l'icône de Mes équipes dans sa case oblongue, centrée entre le
  numéro et « Speed tune » (« Enregistrer dans Mes équipes », voir
  [feat-equipes.md](../compte/feat-equipes.md#mettre-à-jour-depuis-loptimizer)),
  « Speed tune » avec l'icône de l'outil Speed tuning (liste de siège, place
  réservée sinon, voir
  [feat-speed-tune-depuis-optimizer.md](feat-speed-tune-depuis-optimizer.md))
  et « Modifier l’équipe ». Les cartes gardent l’aspect et la hauteur des cartes libres,
  qui suivent sous « Sans équipe ». « Lier une équipe » et « Modifier l’équipe » ouvrent
  un dialogue hors du flux ; les cases ne changent pas les groupes avant
  validation et fermeture. « Délier » dans ce dialogue garde les membres
  et leurs critères personnels. Ces mêmes actions existent au bureau et
  dans la zone C dépliée du téléphone. Une place d’icône ⚠ est réservée sur
  la ligne de chaque carte, invisible sans motif. Le motif se lit au survol
  ou au focus au bureau, dans une bulle hors du défilement, et au toucher
  dans un dialogue au téléphone ; aucune ligne supplémentaire ne paraît. Voir
  feat-listes-equipes-et-sauvegarde.md § Équipes à l’écran.
  ⚠️ **Plusieurs exemplaires Box d'une même espèce** : les membres sont repérés
  par exemplaire (`exclusionSelectorKey`, Box = `box:<unitKey>`), deux
  exemplaires peuvent donc entrer dans la même liste. Chaque choix de
  l'espèce dans la recherche ajoute le **premier exemplaire absent de la
  liste**, la Box d'abord, dans l'ordre du compte, et l'affiche
  (résultats affichés effacés, critères gardés, aucun rappel des auras
  externes — voir [ecran/recherche-du-monstre.md](ecran/recherche-du-monstre.md)) ;
  un choix, un exemplaire. Un membre venu d'un import (un deck de siège,
  la prépa RTA) n'empêche pas d'ajouter l'exemplaire Box de la même espèce
  (décision de l'utilisateur), même quand c'est le même monstre physique.
  Aucun numéro d'exemplaire n'est affiché ; RTA garde un exemplaire par
  espèce (règle du jeu) ; le sélecteur « non possédé » reste repéré par
  espèce. Décision pure : le choix de l'exemplaire suivant
  (optimizerExclusion.ts), test `testListeExemplaires`. Bouton **« Libérer
  toutes les runes de « `<liste>` » »** (visible dès qu'au moins un build y
  est validé), avec sa propre confirmation dédiée.

  ⚠️ **Le rappel des auras s'affiche aussi sous la liste** — là où l'on vient de
  cliquer : « État de mon monstre » est souvent hors de l'écran à ce
  moment, toujours au téléphone. Même message (« Pense à vérifier les sets
  d'aura externes. »), même token (contour `warn` de 1 px, fond
  `warn-soft`, texte `warn`), même durée (`DUREE_ATTENTION_MS`, 3 s), même
  déclencheur : **un seul état du rappel pour les deux rendus**, celui que
  pose `doitRappeler` dans le `onClick` d'un membre — jamais un second
  minuteur ni une seconde condition. **Au téléphone**, sa place est réservée
  sous la liste : rendu avec elle, invisible hors rappel, rien ne bouge quand
  il paraît ni quand il s'efface ; il vit dans le dépliement de la zone C,
  ouvert au moment du clic. **Au bureau**, il sort du flux (décision de
  l'utilisateur) : aucune place réservée sous le dernier monstre, et il
  paraît 3 s en surimpression au bas de la liste, dans ses bords
  (la colonne « Monstre » défile seule), sur fond de panneau et contour
  `warn` de 1 px, sans rien déplacer ni intercepter de clic. La boîte
  des auras garde son surlignage ; elle seule annonce le message aux
  lecteurs d'écran (`aria-live`), pour qu'il ne soit pas lu deux fois.

### Libération des runes réservées

  ⚠️ **DEUX libérations, pas une.** Chaque ligne de monstre validé porte :
  - **« Libérer ce build (runes et artéfacts) »** — rend les 6 runes ET la
    paire d’artéfacts.
    C’est un tout : la réservation existe POUR ce runage.
  - **« Libérer les artéfacts (le runage reste réservé) »** — rend la
    seule paire. Un artéfact physique ne se porte que sur un monstre à la fois :
    on veut souvent le récupérer pour un autre sans renoncer au runage déjà
    planifié. Affiché seulement s’il y a une paire à rendre. Les paires
    déjà calculées pour le monstre recherché se refont alors avec
    l’inventaire libéré (voir
    ../../03-developpeur/optimizer/moteur/artefacts.md § Recalcul quand la paire peut changer).

  ⚠️ **Pas de « libérer les runes seules », et c’est délibéré.** Un build
  validé porte TOUJOURS 6 runes : sans elles il n’y a plus de build à qui
  les artéfacts appartiendraient, et l’entrée résiduelle serait lue comme
  « 6 runes » par tout le reste (badge « Validé », exclusion, revalidation
  après réimport). L’asymétrie est donc dans le modèle, pas un oubli.

  ⚠️ **L’icône dit l’action.** Le bouton de libération porte la **roue
  barrée d’une interdiction**, celle d’« Exclure les runes déjà utilisées » :
  du point de vue du monstre, libérer, c’est lui retirer ses runes. La coche
  de validation, pictogramme du badge « Validé » posé juste à sa gauche,
  dirait le contraire. Le second bouton reprend le même montage avec
  l’icône d’**artéfact**.

### Monstre non possédé et auto-exemption

- ⚠️ **Ajouter un monstre qu'on ne possède PAS** — pour le joueur qui a
  obtenu le monstre et veut essayer des runages d'équipe sans avoir mis à
  jour son export. Une ESPÈCE choisie via la recherche
  bestiaire (voir ecran/recherche-du-monstre.md § Recherche du monstre à optimiser) mais absente des 4 sources du compte
  reste ajoutable à une liste ET « validable » exactement comme un
  exemplaire réel — un sélecteur `unowned` (`ExclusionSelector`, distinct
  des 4 sources réelles) porte cette entrée, sur ses stats de base 6★
  niveau max, sans rune ni artéfact. ⚠️ **Les runes trouvées par la
  recherche restent de VRAIES runes du compte** : « Valider ce build »
  fonctionne à l'identique, réservant réellement ces 6 runes pour les
  autres monstres de la MÊME liste — c'est justement ce qui permet
  d'essayer un runage d'ÉQUIPE (plusieurs monstres, certains possédés,
  certains non) sans qu'un même jeu de runes soit proposé deux fois. La
  recherche ajoute d'abord les exemplaires réels : possédée ne serait-ce que
  quelque part, l'espèce donne un exemplaire réel tant qu'il en reste un hors
  de la liste. ⚠️ **Quand tous sont dans la liste, choisir l'espèce ajoute un
  exemplaire non possédé de plus** (demande de l'utilisateur : l'export est
  en retard sur le jeu, ou on veut essayer un exemplaire de plus), autant de
  fois qu'on la choisit, numéroté par `copie`. Au réimport, aucun membre
  ni build n'est retiré : une référence d'une autre espèce ou introuvable se
  rattache par l'identité indépendante du membre, jusqu'à `unowned` si aucun
  exemplaire n'est disponible ; à l'inverse, un membre non possédé bascule sur
  l'exemplaire réel que le réimport apporte, s'il est hors de la liste. Plusieurs membres de même espèce sans exemplaire
  restent distincts par le champ facultatif `copie`. Voir
  [feat-listes-equipes-et-sauvegarde.md](feat-listes-equipes-et-sauvegarde.md)
  § Revérification commune pour l'ordre, la compatibilité et les messages.
  Un build garde les runes et artéfacts disparus dans son instantané, les marque et ne
  réserve plus ces pièces. Le runage validé n'est jamais comparé au runage porté.
- **Auto-exemption de la liste ACTIVE** — chercher à nouveau le même
  monstre dans la MÊME liste exempte automatiquement SES PROPRES runes déjà
  validées (sans quoi la recherche se trouverait bloquée par ses propres
  runes réservées) ; les runes validées des AUTRES monstres de cette liste
  restent, elles, indisponibles. ⚠️ **Le build validé se signale par la
  vue pressée** : la puce « Build validé » d'« Exemplaire » dit, seule, que
  ce qui est montré n'est pas équipé en jeu, juste réservé (décision de
  l'utilisateur : aucun texte au-dessus de la fiche ne le répète).
  ⚠️ **La vue « Build d'origine » montre l'équipement RÉEL, sans quitter la
  liste** — sans elle, on ne
  verrait plus le runage réellement porté tant qu'on est dans la liste ;
  elle ne change ni l'exemplaire ni ce qui est optimisé (voir
  [ecran/equipement-actuel.md](ecran/equipement-actuel.md)). Revenir sur ce
  monstre plus tard réaffiche le build validé par défaut.
  Si des runes ou artéfacts ont disparu, la fiche et la ligne de la zone C l'indiquent au
  jeton `warn`, au bureau et au téléphone. La fiche affiche seulement les
  pièces présentes, sans erreur.

## Comparer, valider sans recherche et persistance

- **« Comparer », à côté de « Valider ce build »** sur chaque carte de
  résultat, en bas de la carte, côte à côte plutôt qu'empilés — une rangée
  de plus par carte se paierait sur toute la grille de résultats. Au
  téléphone, ils **se partagent la largeur** de la carte (un seul bouton la
  prend toute) ; au bureau, « Comparer » garde sa largeur et « Valider » la
  largeur fixe de son plus long libellé
  ([resultats.md](ecran/resultats.md)). Au clic, l'**écart statistique
  par statistique** entre ce build et la référence apparaît **sous** les
  boutons, donc sans rien déplacer de ce qui précède.
  - ⚠️ **La référence est la fiche affichée**, ce qui couvre tous les cas
    *sans les distinguer* : le build validé dans la vue « Build validé »,
    l'équipement réel dans la vue « Build d'origine »
    ([ecran/equipement-actuel.md](ecran/equipement-actuel.md)).
    L'équipement affiché se résout une fois, pour la fiche ; la
    comparaison le reçoit, elle ne refait pas cette résolution.
  - Un seul build comparé à la fois : ils partagent la même référence, deux
    comparaisons ouvertes ne diraient rien de plus.
  - ⚠️ **L'écart porte aussi sur la valeur de TÊTE**, pas seulement sur les
    huit statistiques : dégâts, PV effectifs et
    efficience/score selon ce qui est affiché. Il se pose **sous** la valeur
    qu'il qualifie, jamais à côté, où il se lirait comme une seconde mesure.
    Un seul composant les rend tous les trois — trois rendus séparés
    divergeraient de couleur ou de format, alors que c'est précisément leur
    comparaison qui compte.
  - ⚠️ L'écart de **dégâts** est recalculé contre les stats ET la paire
    d'artéfacts de la référence, jamais contre le total d'un autre candidat.
  - ⚠️ **Les écarts de dégâts et de PV effectifs notent la fiche comme un
    candidat** (`scoreDeReference`, runeBuildOptim.ts) : ses stats, les activations d'aura de ses runes, le
    profil de SA paire d'artéfacts et l'effet unique de SA relique
    (Conquête ; Ténacité et points Bravoure/Éternité/Origine), par la même
    fonction de score que les cartes, avec des options propres à la
    référence — jamais celles du cache des résultats. Tout se déduit de la
    fiche : aucun appelant ne peut mêler deux équipements. Noter les stats
    de la fiche avec le profil de la paire de la RECHERCHE
    (`searchArtifacts`), ou sans l'effet unique, fausserait l'écart dans
    les deux sens. À équipement identique, l'écart vaut 0.
  - ⚠️ Les écarts **nuls sont affichés**, en gris. Ne montrer que les stats
    qui changent ferait une liste de longueur variable d'une carte à l'autre,
    et laisserait croire qu'une stat absente n'a pas été comparée.
  - L'écart est calculé **par le parent**, comme les dégâts réels de la carte
    et pour la même raison : la carte n'a aucune raison de savoir comment la
    référence se résout. Il n'est calculé que pour la carte comparée — le
    faire pour les 20 de la page coûterait vingt fois plus pour dix-neuf
    valeurs jamais affichées.

- **« Valider ce build » sous la fiche**, sans passer par une recherche
  — un second bouton, au même rôle que celui d'une carte de
  résultat, juste sous la fiche stats/artéfacts/runes/relique : valide
  directement l'équipement ACTUELLEMENT affiché sur la fiche (un runage
  déjà composé en jeu, déjà planifié, ou celui d'un autre exemplaire
  regardé en aperçu), pour le membre. Exige exactement 6 runes
  affichées (comme un build trouvé par la recherche) — désactivé sur un
  exemplaire partiellement runé ou nu. Affiche « Validé » (désactivé,
  coche) si c'est déjà EXACTEMENT le build validé du membre. Monstre
  affiché sans être membre (voir
  [ecran/recherche-du-monstre.md](ecran/recherche-du-monstre.md#monstre-affiché-sans-être-membre)) :
  sans liste active, ouvre le dialogue « Nouvelle liste » avec l'action
  « Créer et valider » (crée la liste ET valide dans le même geste) ; avec
  une liste active, la validation l'y ajoute. ⚠️ **Bloqué si UNE
  SEULE des 6 runes affichées est déjà réservée pour un AUTRE monstre de la
  MÊME liste** — contrairement à un résultat de
  recherche (dont le pool exclut déjà les runes réservées ailleurs dans la
  liste), les runes affichées ici viennent de l'équipement RÉEL de
  l'exemplaire : rien n'empêche structurellement qu'elles chevauchent une
  réservation posée depuis pour un autre monstre. Message explicite listant
  quelles runes et pour quel monstre (« Rune déjà réservée dans cette
  liste : emplacement 2 (Camilla) », accordé en nombre — « Runes déjà
  réservées » dès qu'il y en a plusieurs), pas juste un bouton désactivé
  sans explication.
- **Persisté**, comme les mémoires de critères des membres (voir
  ecran/README.md § Survie à un changement d'onglet) — un flux de plusieurs
  dizaines de minutes à travers toute une liste ne doit pas perdre le
  travail déjà fait à un simple rechargement de page. Même statut que la
  prépa RTA et les équipes de siège (voir
  [usePersistence](src/hooks/usePersistence.ts)) : soumis au même
  interrupteur global de conservation. Un hook à part,
  `useOptimizerLists.ts`, instancié dans `App.tsx`, porte les listes,
  les réservations, les mémoires et les équipes ; la saisie libre et les
  résultats de recherche restent dans `useOptimizerState`.
- **Importer une équipe** remplit une nouvelle liste depuis les défenses
  de siège, un deck d’offense ou toute la prépa RTA ; cette liste devient
  active et son premier membre est choisi. L’ajout manuel reste disponible.
  La validation n’enchaîne pas automatiquement au membre suivant. Voir
  [feat-import-equipes.md](feat-import-equipes.md) § F1 — Importer depuis l’Optimizer.

## Mémoire des membres et revérification

Le hook des listes porte aussi un index de mémoires par liste et sélecteur,
avec l'espèce `com2usId` et les critères personnels photographiés. Une clé de
stockage indépendante garde cet index et les équipes sans modifier le JSON
historique des listes. Le clic d'un membre restaure ses critères mémorisés
ou, sans mémoire applicable, la base complète de ses critères personnels.

Le réimport rattache ensemble membres, identités, builds, mémoires, équipes et
propriétaire affiché. Aucun membre ni build n'est retiré ; une référence devenue
introuvable ou d'une autre espèce est remplacée selon l'espèce enregistrée.
RTA et siège suivent leur entrée ou slot entre copies de la même
espèce : ce remplacement n'est pas détectable. Le rapport de revérification
liste ces mémoires, sans message systématique à chaque réimport.

Forme, validation, conservation et rapport :
[feat-listes-equipes-et-sauvegarde.md](feat-listes-equipes-et-sauvegarde.md).

