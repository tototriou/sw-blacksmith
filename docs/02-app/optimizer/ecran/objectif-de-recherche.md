# Objectif de recherche

Ce document décrit la carte « Objectif de recherche » et ses quatre objectifs.

3. **Objectif de recherche** — au-dessus du bouton Rechercher : au
   téléphone, en tête de la **carte du bouton Rechercher**, au-dessus de la
   rangée Rechercher / Exporter / Importer ; au bureau, dans le bloc
   « Objectif et Rechercher », sous la ligne d'estimation (voir
   [README.md](README.md#bloc--objectif-et-rechercher-)).
   ⚠️ Il vit avec le geste qu'il qualifie : *quoi* chercher se lit juste
   au-dessus de *chercher*. Ce n'est **pas** un champ de
   « Critères de recherche » — l'objectif se choisit avant même de composer
   le set, ce n'est pas un critère de plus parmi d'autres. **Un bouton à
   choix unique** (`<Segmented
   size="lg">`, [Segmented.tsx](src/ui/Segmented.tsx)) sur une seule ligne
   — en 2 × 2 au bureau quand ils ne tiennent pas sur une ligne (axe `colonnes`) —,
   chaque option se partageant la largeur à égalité, séparées par un
   **liseré vertical constant** entre deux options voisines, y compris
   quand l'une des deux est sélectionnée — un `<span>` à part, sans rayon :
   un `border-l` posé sur un bouton arrondi se courberait aux coins au lieu
   de rester droit. Choisi **avant** de lancer la recherche, pas seulement un tri
   après coup :

## Les quatre objectifs disponibles

- **Efficience** (par défaut) — pas de biais particulier, la mesure
  choisie globalement (Efficience ou Score SW, voir
  [compte/feat-runes/README.md](../../compte/feat-runes/README.md)).
- **PV effectifs** — considère PV et DEF ensemble, tels qu'ils sont au
  **début du combat** : la fiche, plus un pourcentage de la base, dans un
  seul arrondi par stat. Ce pourcentage additionne les compétences
  d'invocateur (20 % de PV et de DEF, 40 % en contenu de guilde), le **lead**
  de PV ou de DEF choisi dans « État de mon monstre » (pour un membre
  d'équipe, celui de son équipe) et 8 % par aura Enhance ou Determination,
  celles des autres monstres comme celles que forment les runes de chaque
  build. Il compte partout où cette valeur s'écrit ou classe : recherche,
  tri, filtres, cartes, « Comparer », choix des artéfacts et de la relique.
  Le buff de DEF n'y entre pas ; les minimums et maximums de PV et de DEF
  jugent toujours la fiche hors combat. Modèle :
  [effets d'équipe § Sets d'aura d'équipe](../../degats-reels/feat-effets-equipe-et-leaders.md#sets-daura-déquipe--modèle).
- **Vitesse** — VIT seule. Ses résultats se trient par la colonne VIT
  (même note, même ordre) : l'objectif reste un choix de recherche, il
  n'est plus un tri des résultats ([resultats.md § Tri des résultats](resultats.md#tri-des-résultats)).
- **Dégâts réels** — la **vraie formule d'un sort précis** contre un
  adversaire configuré, pas une espérance générique. Modèle de calcul
  détaillé : [degats-reels/](../../degats-reels/). Choisir cet objectif
  **ouvre** son réglage, dans une fenêtre par-dessus l'écran
  ([DamageSetupModale.tsx](src/components/outils/DamageSetupModale.tsx),
  qui porte la carte `DamageSetupCard`) — et rien ailleurs à l'écran ne
  change. Une fois la fenêtre fermée, une **ligne de résumé** prend sa
  place sous l'objectif : `S1 Flying Cards · élément ignoré · PV 40 000 ·
  DEF 1 500 · Critique`. On la clique pour rouvrir.
  Le calcul lit les **totaux** de l'adversaire (PV, DEF, ATQ, VIT) ; la
  fenêtre les fait saisir en parties (voir « Adversaire » plus bas).
  Cette fenêtre porte aussi les PV propres, les
  ennemis vivants, la réserve de Sacrifice, les comparaisons de stats et
  les états de combat propres au monstre choisi. Les compteurs de débuffs
  ennemis s'arrêtent à 10 ; les conditions binaires utilisent un
  interrupteur activé automatiquement par Brise DEF ou Marque. Ces choix
  traversent recette, CLI, Worker, score de recherche et évaluation des
  artéfacts ; les anciennes recettes conservent leurs valeurs par défaut.
  Les buffs sur soi ont le même compteur plafonné à 10 : les interrupteurs
  ATQ, DEF et VIT actifs s'ajoutent automatiquement aux autres buffs saisis.
  Une ancienne recette garde son total inclusif, sans double comptage.
  - ⚠️ **Le résumé dit le sort RÉELLEMENT utilisé**, pas celui qu'on
    avait choisi. Un sort appartient à un monstre : après un changement
    de monstre, le calcul retombe sur le sort par défaut du nouveau ;
    derrière une fenêtre fermée, afficher l'ancien choix ferait croire à
    un calcul qui n'a pas lieu.
  - ⚠️ **Le résumé ne montre QUE ce que le sort consomme**, exactement
    comme la fenêtre. Sur un sort qui **ignore la défense**, le champ DEF
    n'existe pas dans la fenêtre — et il disparaît donc du résumé : `S3
    Amputation Magic · élément ignoré · PV 40 000 · Critique`. Les deux
    lectures viennent d'un seul prédicat (`champsDuCombat`,
    [damage.ts](src/lib/damage.ts)) : deux copies divergent, et un résumé
    écrit en dur afficherait « DEF 1 500 » sur un sort qui n'en tient
    aucun compte.
  - **La cible calculée de Blade Surge, quand ce n'est pas la cible
    visée.** Le cran « Dégâts sur les autres ennemis » ajoute un bout
    juste après le sort : `S1 Blade Surge · autres ennemis · élément
    ignoré · PV 40 000 · DEF 1 500 · Critique`. Comme pour le sort, c'est
    la cible que RETIENT le calcul pour le sort résolu
    (`resumeCibleDegatsRetenue`, qui lit `cibleDegatsRetenue`), jamais
    la valeur stockée : rien pour la cible visée (le défaut), rien pour
    un autre sort, même sous une clé posée à la main. Le texte est la fin
    du libellé du cran, écrit une seule fois.
  - **Pas de buffs dans ce résumé** : ils ne sont pas dans la fenêtre
    qu'il rouvre, et ont leurs propres contrôles toujours visibles dans
    « État de mon monstre ».
  - ⚠️ **Choisir l'objectif ouvre la fenêtre, il ne fait pas que la
    révéler.** Un réglage seulement déplié sous l'objectif n'obligerait
    pas à le regarder : on pourrait classer des milliers de builds sur un
    sort, une cible et un mode de critique jamais choisis. Le geste est
    explicite.

## Dégâts réels — compétence utilisée et passifs offensifs

Ce que contient ce réglage :
- **Compétence utilisée** — les sorts offensifs du monstre, chacun
  accompagné de ce que ses données disent déjà (« 3 coups · Zone ·
  Ignore la DEF · +30 % (compétence maxée) »). ⚠️ **Rien de tout cela
  ne se saisit** : coefficient, coups, portée, ignore défense, dégâts
  fixes et bonus des améliorations sont lus dans la fiche du sort. Un
  sort dont les coups n'ont pas tous la même formule ni la même portée
  (Blade Surge) affiche sa séquence curée (« 0.5 × ATQ puis 3.0 × ATQ ·
  2 coups · Cible unique, puis 1 coup · Zone »). ⚠️ **Seule exception,
  un choix et non un paramètre** : pour un sort dont la séquence curée
  porte un coup de zone (`cibleSecondairePriseEnCharge`, Blade Surge
  seulement), un `Segmented` à deux crans apparaît sous la liste des
  sorts, au même endroit que le champ des coups variables — « Dégâts
  sur la cible visée » (défaut, les trois coups) et « Dégâts sur les
  autres ennemis » (le coup de zone seul, sur UN autre ennemi). Les
  champs de l'adversaire décrivent alors cet autre ennemi ; aucun champ
  nouveau. Le résumé des sorts ne lit pas le cran : basculer ne fait
  bouger ni le texte au-dessus, ni le contrôle (réglage
  `cibleDegatsParSort`) ; la ligne de résumé sous l'objectif,
  elle, dit « autres ennemis » quand ce cran est retenu
  (voir objectif-de-recherche.md § Les quatre objectifs disponibles ; détail :
  [degats-reels/feat-sequences-de-coups.md](../../degats-reels/feat-sequences-de-coups.md)). Par
  défaut, le dernier slot calculable parmi les sorts actifs (S3 avant
  S2 avant S1). Un passif curé « sélectionnable comme sort » figure
  aussi dans la liste, calculé seul et une seule fois — Tempest (S3) de
  Teshar, nom du jeu « Tempest (Passive) » —, mais n'est jamais le sort
  par défaut : Teshar reste sur S2 (détail
  [degats-reels/feat-attaque-apres-un-sort.md](../../degats-reels/feat-attaque-apres-un-sort.md)). Un sort
  dont la formule sort du modèle reste **affiché, grisé, avec son
  motif** — jamais absent sans explication. ⚠️ **La description du jeu
  de chaque sort, même grisé, s'ouvre au CLIC** sur un « ? » posé
  juste à droite de son nom — bulle à la souris, panneau montant au
  doigt (`HelpPopover`) —, jamais au seul survol : un `title` natif ne
  s'ouvre jamais au doigt, elle resterait invisible sur téléphone. Le
  « ? » vit dans la case mais HORS de son bouton (axe `actionTitre`
  d'`Option`, [03-developpeur/interface/librairie-ui/README.md](../../../03-developpeur/interface/librairie-ui/README.md)) : le
  toucher ne choisit pas le sort, et la case ne bouge pas. Un sort
  sans description n'a pas de « ? » ; elle reste annoncée aux
  lecteurs d'écran par le bouton de la case (`aria-description`). Les conditions « buff
  adverse présent/absent » sont des interrupteurs, contrairement aux
  bonus proportionnels au nombre de buffs. ⚠️ **Coups variables** (« 2
  à 3 fois », Sia — Great Friends ; « 3 à 5 fois », Okeanos S3) : un
  champ numérique borné apparaît sous le sort choisi (ou sous le passif
  concerné) pour choisir la valeur réellement utilisée par le calcul —
  `Competence.coups` ne porte qu'un seul nombre en donnée, pas fiable
  pour ces sorts-là. Détail : [degats-reels/feat-passifs-offensifs.md § Coups variables — un sort/passif qui frappe un nombre de fois qui change en jeu](../../degats-reels/feat-passifs-offensifs.md#coups-variables--un-sortpassif-qui-frappe-un-nombre-de-fois-qui-change-en-jeu),
  « Coups variables ». Un champ **Attaques reçues avant ce sort**
  (0 par défaut) n'apparaît que pour l'unique sort connu dont le
  coefficient dépend d'un compteur de combat (Crawler/Frankenstein —
  « Hammer Punch »). Détail : [degats-reels/catalogue-des-passifs.md § Formule selon un compteur (Crawler)](../../degats-reels/catalogue-des-passifs.md#formule-selon-un-compteur-crawler),
  « formule bespoke selon un compteur ». ⚠️ **L'ignore DEF des six
  sorts Blade Dancers se choisit** : ils n'ignorent la DEF qu'une fois
  la jauge d'attaque de la cible à 0, que l'app ne modélise pas. Pour
  eux seulement, un sélecteur **« Ignore la DEF (jauge de la cible à
  0) »** apparaît sous la liste : « Aucun » (défaut), « Dès le 2ᵉ
  coup », « Dès le 3ᵉ coup » pour les sorts à 3 coups ; « Dès le 2ᵉ
  coup » à « Dès le 6ᵉ coup », puis « 7ᵉ coup seul » (défaut) pour les
  sorts à 7 coups. Le résumé du sort dit le cran retenu sur une ligne à
  lui, d'une ligne de haut quel que soit le cran — en changer ne
  déplace pas le sélecteur —, et la DEF de la cible reste affichée dans
  tous les crans. Détail :
  [degats-reels/ (formules et combat)](../../degats-reels/),
  « Ignore DEF à partir d'un coup choisi ».
- **Passifs offensifs** — n'apparaît que si le monstre en a un
  (Feng Yan, Sia, Roid, Dominic, Ciri, Sonia, Momo, Chun-Li, Lizardman,
  Jin Kazama…) : des dégâts **en plus** du sort choisi ci-dessus, OU un
  modificateur sur l'ensemble de ses dégâts, via un passif reconnu
  (liste à la main, voir [degats-reels/feat-passifs-offensifs.md § Passifs offensifs — dégâts supplémentaires au-delà du sort choisi](../../degats-reels/feat-passifs-offensifs.md#passifs-offensifs--dégâts-supplémentaires-au-delà-du-sort-choisi)). Un passif
  **toujours actif** (le texte du jeu ne pose aucune condition)
  apparaît en jeton simple, sans bouton — y compris un modificateur
  sans formule propre (crit garanti si plus rapide, bonus continu
  selon l'écart de VIT, Taux Crit selon la VIT, bonus flat de Taux
  Crit/Dgts Crit). Un passif **bonus** ou **conditionnel**, ou un
  modificateur sans formule propre soumis à une condition que l'app ne
  peut pas déduire (PV propres, état d'un allié, tour précédent…),
  apparaît en **interrupteur** (glissière, comme « Stats de base
  exclues »), **désactivé par défaut** — pas une pilule cliquable
  (`Pastille`), qui ne distingue pas assez la CIBLE
  du clic (l'icône + le libellé) du paragraphe de condition juste en
  dessous, purement informatif. Un passif dont le bonus S'ACCUMULE en
  combat sans que l'app ne puisse le savoir (Momo) apparaît avec un
  **champ numérique** (0 % par défaut) plutôt qu'un interrupteur.
  ⚠️ **Jamais déduit d'un autre
  réglage de l'écran** (le passif d'un monstre peut dépendre de l'état
  posé par son **propre** sort, avant même que ce sort ne soit lancé :
  aucun réglage existant ne peut trancher ça à sa place) — la condition
  et le texte du jeu (`Competence.description`) sont affichés **en
  clair sous chaque passif**, pas seulement au survol, pour que le
  joueur juge lui-même. Pour un passif qui frappe **après certains
  sorts** (Tempest), la condition EST le libellé de l'interrupteur :
  « **Tempest (S3) se déclenche après ce sort** », désactivé par défaut,
  à la place de la
  phrase « Se déclenche si … », et **sans survol** (`title`) : un
  survol n'existe pas au doigt ; le texte du jeu reste sous l'interrupteur. Un passif
  n'apparaît que s'il peut suivre le sort choisi : l'interrupteur de
  Tempest est **masqué**
  quand Tempest est lui-même la compétence choisie.

## Dégâts réels — adversaire, effets actifs et coup critique

- **Adversaire** — une saisie en parties
  ([SaisieAdversaire.tsx](src/components/outils/SaisieAdversaire.tsx),
  calcul dans [saisieAdversaire.ts](src/lib/saisieAdversaire.ts)) :
  - une ligne **Lead** (leader skill de l'équipe adverse : PV, ATQ, DEF ou
    VIT, aux paliers de `LEADER_SKILL_VALEURS` ; « Aucun » par défaut) et
    **Monstre** (la recherche de monstre de l'app, formes jouables) ;
  - un **tableau** : une ligne par stat que le sort lit — PV toujours, DEF
    si le sort lit la défense, ATQ et VIT selon les conditions et la
    formule, comme avant —, et les colonnes **Base**, **Runes** (le « + »
    vert de la fiche du jeu, une valeur fixe), **Lead**, **Invoc.** et
    **Total**, en lecture seule. Au téléphone, Lead et Invoc. disparaissent
    (comptées dans le total) et les champs perdent leurs boutons − / + :
    cinq colonnes ne tiennent pas dans 360 px. **Le nom de chaque colonne
    est centré sur ce qu'il coiffe**, le champ d'une colonne saisie comme le
    nombre d'une colonne lue (demande de l'utilisateur) : calé à gauche, il
    se lisait au-dessus du bouton « − » du champ. Le tableau est
    [TableauStatsEnParties.tsx](src/components/outils/TableauStatsEnParties.tsx),
    partagé avec les fiches du
    [Calculateur de dégâts](../../calculateur-degats/feat-ecran.md) ;
    [tests/rendu/tableau-stats.test.ts](../../../../tests/rendu/tableau-stats.test.ts)
    mesure l'alignement au navigateur, aux deux formats ;
  - une phrase sous le tableau dit les compétences d'invocateur appliquées.
  
  Le **total** = base + runes + base × lead % + base × compétences
  d'invocateur %. L'adversaire est supposé dans le **même contenu**
  (normal ou guilde) que le monstre optimisé, réglé dans « État de mon
  monstre » ; l'ATQ élémentaire ne compte que si l'**élément visé** est
  posé. **Importer un monstre** pose son portrait, ses stats de base
  SWARFARM (6★ niv. 40) et son élément visé ; les runes et le lead saisis
  restent (le lead vient du chef de l'équipe adverse, pas de la cible),
  sauf sur un réglage encore sans saisie, dont les « runes » sont les
  anciens totaux : l'import part alors de runes à 0, sans quoi la cible
  serait comptée deux fois.
  ⚠️ **Les totaux restent les seules valeurs du calcul** (`enemyHp`,
  `enemyDef`, `enemyAtk`, `enemySpd`) : la saisie (`DamageSetup.adversaire`)
  les **écrit**, par `avecTotauxAdversaire`, que le setter de l'écran
  appelle à chaque écriture du réglage — changer le contenu dans « État de
  mon monstre » ou l'élément visé recalcule donc les totaux fenêtre fermée.
  Recette, CLI et Worker lisent les totaux, inchangés. Un réglage **sans
  saisie** (ancienne recette, défaut) affiche chaque total écrit dans la
  colonne **Runes**, base à 0 : rien ne change de valeur, alors qu'un
  total rangé dans la base serait majoré d'au moins 15 % au premier geste.
  ⚠️ Les **PV ne classent rien** : ils ne
  servent qu'à lire le résultat (« 42 % des PV », « tue la cible »).
  Un champ **PV restants** n'apparaît que pour les sorts dont la
  formule lit les PV courants de la cible. Un champ **Effets sur la
  cible** (0 par défaut) n'apparaît que pour les rares sorts dont les
  dégâts augmentent par effet présent sur l'adversaire (Julie, Melissa)
  — l'app ne simule aucun effet réel sur la cible. Détail :
  [degats-reels/catalogue-des-passifs.md § Bonus selon les effets sur la CIBLE](../../degats-reels/catalogue-des-passifs.md#bonus-selon-les-effets-sur-la-cible), « bonus selon les effets sur la
  CIBLE ». ⚠️ **VIT adversaire** : apparaît pour un sort/passif qui dépend de
  la vitesse de la cible (variable Relative SPD ou Target SPD d'une
  formule, ignore-DEF proportionnel à l'écart, un monstre qui force le
  critique s'il est plus rapide, majore tous ses dégâts selon cet écart,
  ou pose une condition de vitesse propre supérieure à celle de la
  cible — même quand le sort CHOISI ne lit pas
  cette variable, ex. n'importe quel sort de Sonia). Un éventuel
  critique/bonus de dégâts garanti est, lui, **déduit et affiché**,
  jamais redemandé. L'amplification d'un artéfact « Effet aug. VIT » est
  comptée sur la paire évaluée quand le buff VIT est actif, sans phrase
  d'amplification dans « État de mon monstre » (voir
  [etat-de-mon-monstre.md](etat-de-mon-monstre.md)).
  Détail : [degats-reels/feat-passifs-offensifs.md § VIT de l'adversaire](../../degats-reels/feat-passifs-offensifs.md#vit-de-ladversaire--relative-spd-et-lignore-def-proportionnel), « VIT de l'adversaire ».
- **Effets actifs** — effets subis par la cible (réduction de défense
  ×0,3, marque +25 %, « ce sort pose le def break » — distingue
  « attaque une cible déjà réduite » de « réduit puis frappe », les
  deux mitigations ne sont pas identiques), chacun son **icône de jeu
  cliquable**, pas
  une case à cocher séparée. ⚠️ **Grisée au repos, en couleurs + coche
  une fois
  activée** — l'état se lit sur l'icône elle-même, sans avoir à cliquer
  pour comprendre la légende (au repos, tout est grisé : rien n'est
  encore choisi). Le survol décrit l'effet complet, pas seulement son
  nom. ⚠️ **L'infobulle « ? » de la rangée regroupe ces MÊMES
  descriptions**, pour les seuls effets affichés pour le sort choisi :
  une seule liste (`effetsActifs`,
  [DamageSetupCard.tsx](../../../../src/components/outils/DamageSetupCard.tsx))
  rend les vignettes et l'infobulle, jamais un texte écrit à côté, qui
  citerait des effets absents de la rangée. Au doigt, où le survol
  n'existe pas, c'est elle
  qui donne les descriptions ; à la souris, le survol de chaque
  vignette reste en complément : une seule infobulle, pas une par
  effet. **Six effets d'ÉQUIPE** (Euldong, Mirinae, Deborah,
  Miriam, Dr. Matteo, Velaska — un AUTRE monstre que celui optimisé),
  même contrôle mais **portrait du monstre** en icône plutôt qu'une
  icône de buff générique. ⚠️ Velaska porte en plus un **champ
  numérique** (% de PV perdus, 0 par défaut) qui n'apparaît que si son
  effet est activé. Détail des mécaniques :
  [degats-reels/feat-effets-equipe-et-leaders.md § Effets d'ÉQUIPE](../../degats-reels/feat-effets-equipe-et-leaders.md#effets-déquipe-euldong-mirinae-deborah-miriam-dr-matteo-velaska), « Effets d'équipe ».
  ⚠️ **« Attaque conjointe »**, dernière de la rangée (elle ne déplace
  aucune autre vignette). Elle n'apparaît que quand
  `interrupteurAttaqueConjointe` de `damage.ts` la propose, jamais par une
  copie de la règle : sur **toutes les attaques des familles Chakram Dancer et
  Boomerang Warrior**, où elle est **allumée par défaut** (un monstre de
  l'autre famille est au combat : l'attaque est conjointe), et sur un **S1
  qui n'est pas conjoint par lui-même**, où elle est éteinte par défaut (le
  S1 est appelé par un allié, hors du tour du monstre). Ni pour un S2 ou un S3
  ordinaire, ni pour un sort à effet `Ally Attack`. Son état est celui que
  rend la fonction, défaut compris ; le clic écrit `attaqueConjointe:
  !allume`. Sa description (vignette et infobulle « ? ») dit ce qu'elle
  suppose **en mots du jeu, sans numéro d'artéfact** : dégâts d'attaque
  conjointe, dégâts critiques sur cible unique pendant ton tour. Son libellé
  passe sur **deux lignes** au lieu d'être tronqué ; la rangée aligne ses
  vignettes en haut, les autres gardent leur hauteur. L'effet `Ally Attack`
  n'a pas d'icône dans les données : la vignette emprunte celle de « Team Up »
  de Raoq éveillé. Détail :
  [degats-reels/feat-attaques-conjointes.md § L'interrupteur](../../degats-reels/feat-attaques-conjointes.md#linterrupteur--attaque-conjointe-).
  ⚠️ **« Pendant le tour d'un allié »**, juste après « Attaque conjointe »,
  sur les **S1 des familles Chakram Dancer et Boomerang Warrior** seulement, et
  seulement quand « Attaque conjointe » est allumée : elle n'apparaît que quand
  `vignettePendantTourAllie` de `damage.ts` la propose. Éteinte par défaut ;
  allumée, le S1 frappe pendant le tour de l'allié, hors du tour du monstre.
  Le clic écrit `pendantTourAllie: !allume`. Sa description, en mots du jeu
  et sans numéro d'artéfact : l'attaque conjointe a lieu pendant le tour de
  l'allié, les dégâts critiques sur cible unique pendant ton tour ne comptent
  pas. Libellé sur deux lignes, comme sa voisine ; sa propre icône, celle de
  Crescent Moon Slash, le S1 de Shaina (choix de l'utilisateur). Dernière de
  la rangée : elle apparaît et disparaît sans déplacer la vignette qu'on vient
  de cliquer. Détail :
  [degats-reels/feat-attaques-conjointes.md § La seconde vignette](../../degats-reels/feat-attaques-conjointes.md#la-seconde-vignette--pendant-le-tour-dun-allié-).

  ⚠️ **Les buffs ATQ/DEF/VIT et le leader skill n'y sont pas** : ils
  sont dans « État de mon monstre »
  (voir etat-de-mon-monstre.md § État de mon monstre).
- ⚠️ **Compétences d'invocateur : dérivées du contenu de la liste**
  (voir etat-de-mon-monstre.md § État de mon monstre). Rappel de ce
  qu'elles font : **Contenu normal** (défaut) /
  **Contenu de guilde**, toujours supposées maxées. Aucun menu manuel :
  le contenu de la liste décide. En guilde, les bonus de l’onglet Guilde
  s’ajoutent à ceux de l’onglet Combat du jeu.
  Il n'existe pas de cran « Aucune » : les compétences de Combat
  s'appliquent dans toute situation réelle du jeu. Une ancienne recette
  qui portait ce cran ou la valeur historique `combat` est normalisée vers
  **Contenu normal** (`normal`) à l’import, sans changer les bonus.
  La compétence « Puis. d'att. de <élément> » suit l'élément du
  monstre, sans rien demander. Détail des valeurs :
  [degats-reels/feat-effets-equipe-et-leaders.md § Leader skill d'équipe](../../degats-reels/feat-effets-equipe-et-leaders.md#leader-skill-déquipe).
- **Coup critique** — Critique (défaut, le plafond d'un coup isolé) /
  Non critique (le plancher). Si le sort garantit son critique, ou si
  le réglage actif remplit sa condition de critique garanti, le cran
  Non critique est grisé et non sélectionnable. Pas de mode
  « Moyenne » (espérance sur le Taux Crit).

⚠️ **La fenêtre n'affiche que ce que le sort CONSOMME** : un sort qui
ignore la défense ne montre ni la DEF ennemie ni la réduction de défense.
Les buffs ATQ/DEF/VIT restent toujours accessibles dans « État de mon
monstre », quel que soit le sort : ils changent aussi les statistiques
lues par les dégâts supplémentaires des artéfacts.

**La carte accueillie par un autre écran.** `DamageSetupCard` sert aussi au
[Calculateur de dégâts](../../calculateur-degats/README.md), qui la règle par
deux propriétés indépendantes, absentes dans l'Optimizer :

- `adversaireFourni` : l'adversaire est décrit par l'hôte (la fiche du
  défenseur). Le lead, le tableau de stats, « PV restants », « Élément visé »
  et l'aide de la saisie laissent la place à une phrase qui dit d'où viennent
  ses stats. Les réglages du sort qui parlent de la cible (effets présents sur
  elle, conditions) restent dans la carte ;
- `sansModeCritique` : l'hôte montre le coup normal et le coup critique, le
  choix « Critique / Non critique » n'est pas rendu.

Le bloc « Stats acquises en combat » est un composant à part
([StatsCombatSaisie.tsx](../../../../src/components/outils/StatsCombatSaisie.tsx)),
que la carte rend avec ses profils et leur prose (`renduStatsCombat`) : le
calculateur l'emploie aussi pour les passifs de stats du défenseur.

⚠️ Contrairement aux trois autres objectifs, ses stats pertinentes
**dépendent du sort** (`{ATK}`, `{ATK}×({SPD}+70)/30`, `0.2×{MAX HP}`…)
et ne tiennent donc pas dans une table statique : l'écran les calcule
(`damageRelevantStats`) et les transmet au moteur via
`SearchParams.objectiveStats`. Le moteur, lui, reste générique — il
reçoit « ces stats comptent plus », jamais la notion de sort. L'entrée
`degats_reels` de la table statique n'est qu'un REPLI (`['atk','cd']`)
pour le cas « aucun sort résolu ». ⚠️ `objectiveScore` exige un
`RealDamageContext` pour cet objectif et **lève** sans lui — jamais un
repli silencieux vers une autre formule : un score plausible mais
calculé sur un autre modèle que celui affiché serait invisible.

## Repli et objectifs retirés

⚠️ **Aucun sort calculable** (monstre perso, fiche absente, formules
hors modèle) : le sélecteur de **tri** des résultats ne propose pas
« Dégâts réels » (`OBJECTIVE_LABELS` filtré sur `realDamage`, résolu) ;
il y reste Efficience et PV effectifs (Vitesse n'y figure jamais : elle se
trie par VIT, dans le groupe des stats). Le bouton à choix unique de
l'objectif, lui, reçoit `OBJECTIVE_LABELS` sans filtre et propose donc
toujours « Dégâts réels »
([ObjectifEtActions.tsx](src/components/outils/optimizer/ObjectifEtActions.tsx)).

⚠️ **Ni « Speed nuker » ni « Dégâts »** (formule générique
`ATQ × (1 + TC × DC)`, sans sort ni adversaire) : « Dégâts réels » couvre
le même besoin, et une approximation strictement inférieure de ce besoin
ne ferait qu'hésiter entre deux choix pour un objectif offensif. « Dégâts
réels » y répond mieux quand le sort utilisé dépend effectivement de VIT
(ex. Lagmaron, `ATQ × (VIT + 70) / 30`) : la vraie formule, VIT comprise,
sert alors au tri — pas seulement au pré-filtrage. Une recette qui porte
l'un de ces deux objectifs est traduite à l'import vers « Efficience »
(jamais « Dégâts réels », qui exige un sort et un adversaire résolus, hors
de portée d'un simple import).

⚠️ L'objectif choisi oriente le **pré-filtrage** (quelles runes ont une
vraie chance d'être considérées), la **rétention** des demi-builds (une
tranche par stat de l'objectif dans chaque compartiment, et l'ordre des
demi-builds) et le **tri par défaut** des résultats (modifiable ensuite).
Il ne décide pas de ce qui est admis : seuls les minimums et maximums posés
dans « Conditions » le font, quel que soit l'objectif choisi (voir
conditions-et-reglages.md § Conditions, inventaire et réglages avancés ;
limite : ../limites-connues.md § L'objectif de recherche oriente, il ne garantit pas).

⚠️⚠️ **UN OBJECTIF RETIRÉ SURVIT DANS LES SCRIPTS.** `objectiveKeysOf`
retombe sur `[]` pour une valeur absente de la table : un script CLI/diag
qui garde un objectif retiré pour défaut, en cast `as Objective`, mesure
donc **sans aucun biais de pré-filtrage**, alors qu'il est précisément là
pour le mesurer — un validateur différentiel comparerait deux moteurs dans
des conditions qui ne sont plus celles de l'app, et **rien ne le dirait**.
- Le repli vit en **un seul endroit** (`scripts/lib/objectifCli.ts`) et
  **reproduit l'ancien comportement** : `'degats'` → `efficience` +
  `objectiveStats: ['atk', 'cd']`, l'équivalence déjà retenue par
  `perfShared.ts`. Mesurer « sans biais » aurait changé la question posée,
  silencieusement.
- La valeur reste acceptée **en ligne de commande** : c'est une compatibilité
  d'argument, pas un objectif de l'app.
- ⚠️⚠️ **`tsconfig.json` couvre `src`, `scripts` et `tests`**
  (`"include": ["src", "scripts", "tests"]`) : `tsc --noEmit` attrape
  un champ partagé dont le type change ou qui devient
  obligatoire. Reste hors de portée de `tsc` le
  champ **OPTIONNEL** ajouté ou renommé, où l'oubli reste parfaitement
  typé : **`grep` du nom sur tout le dépôt** (`src/`, `scripts/`,
  `tests/`), voir AGENTS.md, « Un type partagé… ».

## Garde-fou de revalidation contre un compte vide

⚠️⚠️ **ON NE REVALIDE JAMAIS LES LISTES CONTRE UN COMPTE VIDE**
(`comptePeutJuger`, [optimizerExclusion.ts](src/lib/optimizerExclusion.ts)).
Un compte sans Box ni rune signifie « pas encore chargé ». Sans cette garde,
la fonction de rattachement pourrait déplacer les membres vers « non possédé »
et marquer les runes de tous leurs builds comme absentes. La garde rend le
stockage reçu intact, sans acquisition d'identité ni migration ni marque.
- ⚠️ **La garde vit sur la DONNÉE, pas sur un compteur de rendus.**
  `React.StrictMode` monte le composant **deux fois** en développement : le
  garde-fou d'`App.tsx` (`boxMountedRef`) ne protège que le PREMIER passage
  de l'effet, le second peut être appelé avec `box` et `runes` encore vides. Un
  garde-fou qui compte les passages d'un effet est battu par StrictMode, par
  un remontage, ou par le prochain qui réorganise les effets. Celui-ci tient
  quoi qu'il arrive en amont — et il est **testable**, donc testé sur le stockage
  complet (membres, builds, identités, mémoires et équipes).
- ⚠️⚠️ **« Le compte » = LA BOX ET LES RUNES, jamais RTA ni le siège.**
  « N'importe quelle source non vide » passerait toujours : RTA et le
  siège sont des états persistés **à part**, rendus dès le premier rendu,
  tandis que le compte se relit en **asynchrone** (`loadAccount()`). C'est
  bien contre la **box** que les sélecteurs se résolvent, et contre les
  **runes** que les builds se vérifient : une source annexe chargée ne dit
  rien de la disponibilité de celles-là.
