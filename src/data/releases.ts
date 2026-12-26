// Journal des versions de SW Blacksmith (SW Forge avant la 2.0.0), affiché sur
// `#/releases`. ⚠️ Les notes des versions passées gardent l'ancien nom : elles
// racontent ce qui s'est passé à l'époque.
//
// ⚠️ **Source de vérité du contenu des releases.** Il est tenu À LA MAIN, et
// non dérivé de l'API GitHub : le site est statique et doit rester lisible hors
// ligne, sans dépendre d'un service tiers ni de ses quotas. Une release = une
// entrée ici, ajoutée dans la branche `<type>/<sujet>` (voir README).
//
// La version affichée dans le pied de page vient, elle, de `package.json`
// (`__APP_VERSION__`, injecté par Vite) : les deux doivent rester alignées.

import type { Langue } from '../i18n/langue';
import { RELEASES_EN } from './releases.en';

export type ChangeKind = 'feat' | 'fix' | 'docs';

export interface ReleaseChange {
  kind: ChangeKind;
  scope: string; // « Siège », « Mon compte »… dans la langue du journal, comme l'interface
  text: string; // ce que ça change POUR LE JOUEUR, pas le détail technique
}

export interface Release {
  // ⚠️ `null` tant que le numéro n'est PAS DÉCIDÉ. Une version se développe
  // sans savoir si elle sortira en corrective ou en mineure — c'est ce qu'elle
  // contient à la fin qui tranche. Écrire un numéro d'avance oblige à le
  // corriger en route ; `null` dit simplement « pas encore fixé », et la page
  // affiche « En préparation ». Le numéro s'écrit ici au moment de publier.
  version: string | null; // « 1.1.0 »
  date: string; // ISO court, « 2026-08-09 »
  title: string; // résumé en une ligne
  highlights?: string[]; // 1 à 3 points mis en avant
  changes: ReleaseChange[];
  // ⚠️ `false` quand AUCUN tag Git ne correspond : le lien « GitHub ↗ » est
  // alors masqué au lieu de mener à un 404. C'est le cas de la 1.0.0, publiée
  // avant que le dépôt existe. Une version en préparation (`version: null`) n'a
  // pas de tag non plus : le lien est masqué sans avoir à le préciser.
  tag?: boolean;
}

// Libellé d'une version pour l'interface : « v1.4.0 », ou, tant que le numéro
// n'est pas tranché, `enPreparation` (« En préparation », du dictionnaire).
// ⚠️ Le « v » est porté ICI et non par l'appelant : préfixé en dur, il donnait
// « vEn préparation ».
export function libelleVersion(version: string | null, enPreparation: string): string {
  return version === null ? enPreparation : `v${version}`;
}

// La couleur de chaque sorte de changement ; son nom vient du dictionnaire
// (`nouveautes.sortes`).
export const CHANGE_META: Record<ChangeKind, { color: string }> = {
  feat: { color: 'text-good' },
  fix: { color: 'text-warn' },
  docs: { color: 'text-ink-dim' },
};

// Le journal dans la langue de l'interface. ⚠️ **Un journal par langue**, de
// même forme : une version, une ligne ajoutée ici s'ajoute aussi dans
// releases.en.ts, au même rang (test : `testJournalAligne`).
export function journal(langue: Langue): Release[] {
  return langue === 'en' ? RELEASES_EN : RELEASES;
}

// Le journal en FRANÇAIS, la plus RÉCENTE en premier — c'est l'ordre d'affichage.
//
// ⚠️ **Style : une phrase courte, lisible par un joueur.** Ce qui change POUR
// LUI, jamais comment c'est fait. Pas de nom de fonction, pas de formule, pas de
// détail d'implémentation — tout ça vit dans les commits et dans `docs/`.
// Si une ligne dépasse ~15 mots, c'est qu'elle raconte l'implémentation.
export const RELEASES: Release[] = [
  {
    version: null,
    date: '2026-12-26',
    title: 'Les marqueurs de runes suivent le jeu',
    changes: [
      { kind: 'fix', scope: 'Mon compte', text: 'Au bureau, les marqueurs de runes changés en jeu se mettent à jour pendant la partie, même « Direct » coupé.' },
      { kind: 'fix', scope: 'Mon compte', text: 'Un marqueur renommé en jeu prend son nouveau nom sans reconnexion, une fois le plugin SW Blacksmith Live mis à jour.' },
      { kind: 'fix', scope: 'Mon compte', text: 'Au bureau, un fichier importé à la main s’affiche tout de suite, marqueurs compris, même si « Direct » était activé.' },
    ],
  },
  {
    version: '2.8.3',
    date: '2026-12-24',
    title: 'Le speed tuning s’ouvre depuis toutes les listes de l’Optimizer',
    changes: [
      { kind: 'fix', scope: 'Optimizer', text: 'Le bouton « Speed tune » d’une équipe s’affiche dans toutes les listes : Arène, RTA, Donjon, Raid des mondes et Autre, plus seulement Guilde.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Le speed tuning ouvert depuis une équipe prend le tick de sa liste, et compte son lead d’arène ou de donjon.' },
    ],
  },
  {
    version: '2.8.2',
    date: '2026-12-23',
    title: 'L’Optimizer règle l’ordre de tour et le tick, et trouve plus de builds',
    highlights: [
      'Optimizer : choisis le rang et le tick de chaque monstre, la recherche ne propose que des builds qui les tiennent.',
      'Optimizer : la recherche trouve plus de builds, et « Exhaustif » finit en quelques secondes quand les minimums sont serrés.',
      'Siège : les sorts et les cibles choisis dans « Voir le speed tune » restent à l’équipe.',
    ],
    changes: [
      { kind: 'fix', scope: 'Optimizer', text: 'La profondeur « Exhaustif » montre les builds d’Extrême, puis ajoute au même classement ceux d’une recherche plus large, sans jamais les perdre.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Avec des minimums serrés, la profondeur « Exhaustif » trouve tous les builds possibles en quelques secondes au lieu d’une minute ou plus.' },
      { kind: 'feat', scope: 'Optimizer', text: 'De Bas à Extrême, la recherche trouve plus de builds, et finit plus vite quand les minimums sont serrés.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Nouvelle option « Plafonner l’efficience » : Taux Crit et RES au-delà de 100 %, Précision au-delà de 85 %, lead et auras compris, ne comptent plus.' },
      { kind: 'feat', scope: 'Optimizer', text: '« État de mon monstre » propose aussi les leads de RES et de Précision.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Les sets Tolérance et Précision apportent 10 % par set, comme en jeu, et non plus 8 %.' },
      { kind: 'feat', scope: 'Siège', text: 'Les sorts et les cibles choisis dans « Voir le speed tune » restent à l’équipe, même après un réimport, et « Vérifier mes speed » en tient compte.' },
      { kind: 'fix', scope: 'Siège', text: '« Vérifier mes speed » ne reste plus sur « Vitesses en cours de chargement… » quand l’app s’ouvre sur tes équipes.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Les PV effectifs comptent le lead de PV ou de DEF et les compétences d’invocateur, comme les Dégâts réels.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Sur la carte d’un monstre, choisis son rang dans l’ordre de tour et son tick : la recherche ne propose que des builds qui les tiennent.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Un build qui casse l’ordre, le tick ou le speed tune est signalé avant d’être validé, et la carte du monstre dit de combien.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Les listes ont deux contenus de plus, RTA et Raid des mondes, avec leurs propres ticks.' },
      { kind: 'feat', scope: 'Siège', text: 'Un deck recommandé arrive dans l’Optimizer avec son ordre de tour et son tick rapide ou lent.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Après un export depuis une page défilée, l’Optimizer s’affiche en entier, sans perdre le haut de la page.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Le speed tuning ouvert depuis une équipe lance l’analyse tout seul.' },
      { kind: 'fix', scope: 'Optimizer', text: '« Appliquer à l’équipe » met le set Rapide coché dans le speed tuning dans les sets recherchés du monstre.' },
      { kind: 'fix', scope: 'Siège', text: 'Recommandations : quand tu regardes un salon Discord, « Publier » s’affiche aussi dans la vue Défenses.' },
    ],
  },
  {
    version: '2.8.1',
    date: '2026-12-21',
    title: 'L’Optimizer va au bout bien plus vite, et la tablette tient en paysage',
    highlights: [
      'Optimizer : au-delà du plafond de builds, la recherche va au bout bien plus vite, et les meilleurs builds s’affichent dès sa fin.',
      'Siège : le compte rendu conseille une équipe pour chaque attaque, publiée sur Discord.',
      'Tablette : l’iPad ne zoome plus au double toucher, et les écrans tiennent en paysage.',
    ],
    changes: [
      { kind: 'fix', scope: 'Accueil', text: 'Au téléphone, « Application Android » mène au téléchargement de l’APK.' },
      { kind: 'fix', scope: 'Application', text: 'Sur iPad, un double toucher ne zoome plus la page ; le zoom à deux doigts reste.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Sur tablette en paysage, les cartes de résultats ne sont plus coupées à gauche.' },
      { kind: 'fix', scope: 'Mon compte', text: 'Mes équipes : sur tablette en paysage, le nom et la note d’une équipe ouverte ne sont plus coupés.' },
      { kind: 'fix', scope: 'Mon compte', text: 'Résumé des runes : sur tablette en paysage, les cartes passent sur deux colonnes et leurs chiffres n’en sortent plus.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Au-delà du plafond de builds, la recherche va au bout bien plus vite, quel que soit l’objectif, pour les mêmes builds gardés.' },
      { kind: 'fix', scope: 'Optimizer', text: 'À la fin d’une grande recherche, les meilleurs builds s’affichent aussitôt, avant le classement complet.' },
      { kind: 'fix', scope: 'Optimizer', text: 'En profondeur « Exhaustif », quand le palier précédent laisse moins de 3 000 builds de place sous le plafond, le palier qui la dépasse affiche bien ses meilleurs builds.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Un monstre dont tous les exemplaires sont déjà dans la liste s’y ajoute encore, en non possédé.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Au réimport du compte, un monstre non possédé d’une liste prend le nouvel exemplaire.' },
      { kind: 'feat', scope: 'Siège', text: 'Compte rendu : une équipe conseillée par attaque, tirée des recommandations ou composée, publiée sur Discord.' },
      { kind: 'fix', scope: 'Recommandations', text: 'La colonne des salons et « Masquées » les nomment sans « blacksmith-reco- » ; le nom entier reste au survol.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune et « Ajouter un counter » lisent une capture cinq fois plus vite.' },
      { kind: 'fix', scope: 'Interface', text: 'Échap dans une liste de suggestions la ferme sans fermer la fenêtre ni perdre la saisie.' },
    ],
  },
  {
    version: '2.8.0',
    date: '2026-12-16',
    title: 'L’application Android, et l’Optimizer va plus loin au bureau',
    highlights: [
      'Application Android : SW Blacksmith s’installe sur ton téléphone, connexion à Discord comprise.',
      'Optimizer : au bureau, jusqu’à 20 millions de builds, les meilleurs gardés au-delà, et la profondeur « Exhaustif ».',
      'Mon compte : toute ta box d’un coup d’œil, sans page.',
    ],
    changes: [
      { kind: 'feat', scope: 'Application', text: 'SW Blacksmith existe en application Android, à télécharger depuis la page « Télécharger », avec la connexion à Discord.' },
      { kind: 'feat', scope: 'Mon compte', text: 'Ma box : toute la box sans page, nat5 Lumière/Ténèbres de parchemin, nat5, nat4 Lumière/Ténèbres, nat4, puis le reste.' },
      { kind: 'feat', scope: 'Bestiaire', text: 'Les monstres en portraits, plus nombreux à l’écran.' },
      { kind: 'feat', scope: 'Bestiaire', text: 'Paramètres avancés : « Jouables uniquement » et « Formes éveillées » y passent, avec les filtres par lead, par stats de base, par effets des compétences et par leurs détails (dégâts proportionnels aux PV max, à ceux de la cible…, zone, passif, effet sur critique).' },
      { kind: 'fix', scope: 'Siège', text: 'Statistiques : une tour jaune prise s’affiche à sa place sur la carte, quelle que soit la place de ma guilde.' },
      { kind: 'feat', scope: 'Optimizer', text: '« Exemplaire » simplifié : « Build d’origine » ou « Build validé » ; un monstre runé s’importe avec son runage.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Application de bureau : profondeur « Exhaustif », qui part d’Extrême et monte palier par palier jusqu’à une recherche sans élimination heuristique ; au-delà du plafond de builds, elle s’arrête et invite à resserrer les critères.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune et « Ajouter un counter » reconnaissent mieux les monstres d’une capture de téléphone.' },
      { kind: 'fix', scope: 'Speed tuning', text: 'Un sort dont le jeu choisit la cible (Breeze de Kroa) ne propose plus de la désigner.' },
      { kind: 'fix', scope: 'Speed tuning', text: 'Su, Claire, Bayek, Brandia, Anduril, Craka et Bailey ne donnent plus de barre à un allié ; Ella compte aussi la sienne.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Dans l’application de bureau, le plafond de builds suit la mémoire de la machine : jusqu’à 20 millions au lieu d’un million.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Au-delà du plafond de builds, la recherche continue jusqu’au bout et garde les meilleurs selon l’objectif, au lieu des premiers trouvés.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Une recherche qui atteint son plafond de builds ne fige plus l’écran : les builds trouvés se classent bien plus vite, l’écran le dit et « Arrêter » est grisé pendant ce temps.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Réglage avancé « Interdire les broken sets » : chaque rune du build appartient à un set complet.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Un set qui peut se former n’est plus écarté pour une rune d’un autre set aux stats voisines.' },
      { kind: 'feat', scope: 'Siège', text: 'Statistiques : un combat du détail s’ouvre en « Offense contre défense », avec les chiffres et les combats de la guilde.' },
      { kind: 'feat', scope: 'Mon compte', text: 'Optimisation des runes : « Gain calculé avec ma réserve » compte seulement les meules et gemmes que tu as.' },
      { kind: 'feat', scope: 'Speed tuning', text: '/speedtune lit une capture sans VIT et demande la VIT des runes (le +X vert).' },
      { kind: 'feat', scope: 'Paramètres', text: 'Les Paramètres en sections : Général, Compte et données, Discord ; les salons Discord rangés par catégorie.' },
      { kind: 'feat', scope: 'Navigation', text: 'Au téléphone, l’Arène a son onglet ; « Outils » garde l’Optimizer et le Speed tuning, et l’onglet « Accueil » disparaît.' },
      { kind: 'fix', scope: 'Speed tuning', text: 'Au téléphone, le speed tuning tient dans la largeur de l’écran et la barre d’onglets reste visible.' },
      { kind: 'fix', scope: 'Recommandations', text: 'Sur une tablette en paysage, « Publier dans… » est de retour.' },
    ],
  },
  {
    version: '2.7.0',
    date: '2026-12-05',
    title: 'Le siège en direct et sur Discord, un runage par défense',
    highlights: [
      'Siège : l’onglet Carte suit le siège en direct ou le rejoue, et les sièges se partagent sur Discord.',
      'Siège : le compte rendu d’un membre, une note sous chaque attaque, publié sur Discord.',
      'Recommandations : un runage par défense visée, et ce qui encombre se masque.',
    ],
    changes: [
      { kind: 'feat', scope: 'Siège', text: 'Statistiques : l’onglet « Carte » suit le siège en direct, ou le rejoue : scores, tours, journal, défenses.' },
      { kind: 'feat', scope: 'Siège', text: 'Statistiques : la carte du siège ouverte en jeu, les combats arrivent en direct, sans rouvrir le journal.' },
      { kind: 'feat', scope: 'Siège', text: 'Statistiques : les attaques restantes de chaque membre se mettent à jour en direct.' },
      { kind: 'fix', scope: 'Siège', text: 'Statistiques : en siège à trois guildes, chaque tour a le numéro de la carte du jeu.' },
      { kind: 'fix', scope: 'Siège', text: 'Statistiques : une tour prend la couleur de la guilde qui la tient, et les guildes leur couleur en jeu.' },
      { kind: 'feat', scope: 'SW Exporter', text: 'Change en jeu une attaque de siège ou d’arène, un build ou un favori RTA : la page concernée suit aussitôt. Retélécharge le plugin.' },
      { kind: 'fix', scope: 'SW Exporter', text: 'Un nouvel export du compte suivi met à jour la prépa RTA, le siège et l’arène ; ton classement, tes leads et tes ticks restent.' },
      { kind: 'feat', scope: 'Recommandations', text: 'Une consigne donne l’ordre de tour d’un deck, sans vitesse à atteindre.' },
      { kind: 'feat', scope: 'Recommandations', text: 'Un conflit avec un salon se règle dès qu’il est détecté ; sans choix à faire, il se fusionne seul.' },
      { kind: 'feat', scope: 'Siège', text: 'Statistiques : écris le compte rendu d’un membre, une note sous chaque attaque, et publie-le sur Discord.' },
      { kind: 'feat', scope: 'Siège', text: 'Statistiques : publie tes sièges dans un salon Discord depuis l’application de bureau ; sans plugin, retrouve-les sur le site.' },
      { kind: 'feat', scope: 'Recommandations', text: 'Un runage par défense visée : chaque défense n’ajuste que ce qui diffère de la base.' },
      { kind: 'feat', scope: 'Recommandations', text: '« Confronter à mon compte » : un deck est jouable si l’un de ses runages est respecté.' },
      { kind: 'feat', scope: 'Recommandations', text: 'Masque une recommandation, un salon ou un serveur entier ; « Masquées » les réaffiche.' },
    ],
  },
  {
    version: '2.6.0',
    date: '2026-11-29',
    title: 'Recommandations simplifiées, objectifs du compte et thème Cendre',
    highlights: [
      'Recommandations : deux vues, Défenses et Decks, et un counter ajouté d’un geste, depuis une capture, une victoire de siège ou Mes équipes.',
      'Mon compte : une section Objectifs compare tes runes et tes artéfacts à ce que tu vises.',
      'Un nouveau thème clair par défaut, « Cendre », et des courbes qui se zooment.',
    ],
    changes: [
      { kind: 'feat', scope: 'Optimizer', text: '« Enregistrer dans Mes équipes » s’active dès qu’un monstre de l’équipe a ses runes validées.' },
      { kind: 'feat', scope: 'Optimizer', text: '« Simuler +15 » et « Simuler max meules/gemmes » deviennent deux options séparées.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Les meules et gemmes se simulent en Héro ou en Légend, à part pour les runes antiques.' },
      { kind: 'feat', scope: 'Optimizer', text: '« Rechercher jusqu’à épuisement complet » disparaît : les recherches tiennent largement dans le temps.' },
      { kind: 'feat', scope: 'Speed tuning', text: 'Choisis le contenu : siège et arène, raid ou RTA, avec les ticks de chacun.' },
      { kind: 'docs', scope: 'Licence', text: 'Le code est sous licence PolyForm Noncommercial : réutilisable sans but commercial, en créditant le projet.' },
      { kind: 'feat', scope: 'SW Exporter', text: 'Dans l’application de bureau, une notification te prévient quand le plugin SW Blacksmith Live a une nouvelle version.' },
      { kind: 'feat', scope: 'SW Exporter', text: 'Une version de l’app qui ne change pas le plugin ne demande plus de le retélécharger.' },
      { kind: 'feat', scope: 'Application', text: 'Une notification qui pose une question revient après une annonce qui l’avait remplacée.' },
      { kind: 'feat', scope: 'Application', text: 'L’application de bureau restée ouverte cherche une nouvelle version chaque jour, et repropose celle que tu as remise à plus tard.' },
      { kind: 'feat', scope: 'Mon compte', text: 'Les courbes de runes se zooment à la molette et se déplacent en glissant ; sur téléphone, pince le graphe en plein écran.' },
      { kind: 'feat', scope: 'Siège', text: 'Les courbes des statistiques de siège se zooment à la molette et se déplacent en glissant.' },
      { kind: 'feat', scope: 'Application', text: 'Nouveau thème clair par défaut, « Cendre », le pendant clair de Forge ; l’ancien, « Atelier », reste au choix dans les Paramètres.' },
      { kind: 'feat', scope: 'Mon compte', text: 'Une section « Objectifs » compare tes runes et tes artéfacts à ce que tu vises : runes set par set et emplacement par emplacement, artéfacts par élément ou style et par principale ; les objectifs s’y règlent, s’exportent et s’importent.' },
      { kind: 'feat', scope: 'Recommandations', text: 'Deux vues : Défenses, les défenses visées et les offenses qui les battent ; Decks, les decks de chaque recommandation.' },
      { kind: 'feat', scope: 'Recommandations', text: '« Ajouter un counter » ajoute un deck d’un geste, lu au besoin sur une capture de l’écran de préparation.' },
      { kind: 'feat', scope: 'Recommandations', text: 'Chaque deck a une fiabilité de 0 à 5 étoiles contre chaque défense visée ; la vue Défenses classe les offenses par elle.' },
      { kind: 'feat', scope: 'Recommandations', text: '« Modifiés » montre les decks d’un salon Discord pas encore publiés.' },
      { kind: 'feat', scope: 'Recommandations', text: '« Suivis » réunit les recommandations de tous tes salons ; « Favoris », dans l’application de bureau, celles des salons étoilés.' },
      { kind: 'feat', scope: 'Siège', text: 'Une victoire des statistiques s’ajoute d’un clic à une recommandation.' },
      { kind: 'feat', scope: 'Mes équipes', text: '« Ajouter à une recommandation » y envoie une équipe, stats, sets et artéfacts compris.' },
      { kind: 'feat', scope: 'Mon compte', text: 'Optimisation des runes : « Exclure de la liste » retire une rune déjà jugée ; une fenêtre permet de la remettre.' },
      { kind: 'feat', scope: 'Mon compte', text: 'Optimisation des runes : le palier filtre sur ce que vaudra la rune une fois travaillée.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'L’adversaire se saisit en lead, base et runes ; importer un monstre pose ses stats de base et son élément.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Le tableau des vitesses du speed tune est replié par défaut ; son titre le déplie.' },
      { kind: 'fix', scope: 'SW Exporter', text: 'Avec un invocateur suivi, une page vide (prépa RTA, siège, arène) se remplit de son dernier export.' },
      { kind: 'fix', scope: 'Speed tuning', text: 'Le S3 de Driana vise jusqu’à 4 alliés : coche dans l’ordre des sorts ceux qui reçoivent sa barre.' },
      { kind: 'fix', scope: 'Recommandations', text: 'Une recommandation de plusieurs centaines de decks ne fige plus la page.' },
      { kind: 'fix', scope: 'Mon compte', text: 'Optimisation des runes : « Faisable avec ma réserve » filtre seulement, sans changer le potentiel calculé.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Une VIT maximum sous la zone du speed tune est signalée, au lieu de bloquer la recherche en silence.' },
      { kind: 'fix', scope: 'Dégâts réels', text: 'Données des monstres et dégâts réels à jour du patch d’équilibrage de novembre 2026.' },
    ],
  },
  {
    version: '2.5.1',
    date: '2026-11-23',
    title: 'Le plugin SW Blacksmith Live suit chaque compte',
    changes: [
      { kind: 'fix', scope: 'SW Exporter', text: 'Le plugin ne s’arrête plus à la connexion sur « object is not iterable » : il suit toute ta session.' },
      { kind: 'fix', scope: 'SW Exporter', text: 'Une erreur du plugin dans SW Exporter dit maintenant sur quelle action du jeu elle s’est produite.' },
      { kind: 'fix', scope: 'Application', text: 'Une recommandation de plusieurs centaines de decks se publie dans Discord, comme depuis le site.' },
      { kind: 'fix', scope: 'Mon compte', text: 'Optimisation des runes : sans « Autoriser un regemme différent », une rune sans gemme n’en reçoit plus.' },
      { kind: 'docs', scope: 'SW Exporter', text: 'L’installation du plugin, pas à pas jusqu’au choix de l’invocateur, et une aide quand ça ne marche pas.' },
    ],
  },
  {
    version: '2.5.0',
    date: '2026-11-22',
    title: 'L’Arène, Mes équipes et ton compte en direct',
    highlights: [
      'Une page Arène, et l’arène dimensionnelle dans l’application de bureau : défenses, attaques et runes du mode.',
      'Mes équipes : toutes tes équipes construites au même endroit, runes comprises, en aller-retour avec l’Optimizer.',
      'Ton compte en direct : avec le plugin SW Exporter, « Mon compte » suit ta partie dans l’application de bureau.',
    ],
    changes: [
      { kind: 'feat', scope: 'Arène', text: 'Nouvelle page Arène : défense, défense interserveur et attaques, importées de ton compte.' },
      { kind: 'feat', scope: 'Arène', text: 'Les vitesses de combat de l’arène tiennent compte des leads d’arène.' },
      { kind: 'feat', scope: 'Speed tuning', text: 'Tes équipes d’arène se chargent dans le speed tuning.' },
      { kind: 'feat', scope: 'Mes équipes', text: 'Nouvelle page Mes équipes : tes équipes RTA, arène, siège, guerre de guilde et PVE, runes comprises.' },
      { kind: 'feat', scope: 'Mes équipes', text: 'Importe tes decks du jeu, du siège ou de l’Optimizer ; une pièce changée depuis est signalée.' },
      { kind: 'feat', scope: 'Mes équipes', text: 'Envoie une équipe vers l’Optimizer, puis « Enregistrer dans Mes équipes » met à jour l’originale.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Une seule fenêtre « Importer une équipe » : decks du jeu, Mes équipes, listes et recommandations.' },
      { kind: 'feat', scope: 'Arène dimensionnelle', text: 'Dans l’application de bureau, avec le plugin SW Blacksmith Live, ta défense, tes attaques et tes runes se remplissent quand tu ouvres le mode en jeu, et suivent ce que tu y changes.' },
      { kind: 'feat', scope: 'Arène dimensionnelle', text: 'Sur le site, la version web arrive prochainement.' },
      { kind: 'feat', scope: 'Application', text: 'Avec le dossier SW Exporter, une arène vide se remplit au prochain export.' },
      { kind: 'feat', scope: 'SW Exporter', text: 'Nouvelle page SW Exporter : le plugin SW Blacksmith Live à télécharger, et son tuto.' },
      { kind: 'feat', scope: 'Mon compte', text: 'Dans l’application de bureau, « Direct » suit ta partie : meules, gemmes, ventes, runes posées.' },
      { kind: 'feat', scope: 'SW Exporter', text: '« Mettre à jour mon compte » reporte ta session sans te reconnecter au jeu.' },
      { kind: 'feat', scope: 'SW Exporter', text: 'Le plugin garde aussi tes combats de guilde et ton arène dimensionnelle : plus besoin d’un autre plugin.' },
      { kind: 'feat', scope: 'Siège', text: '« Défense » et « Offense » deviennent « Decks de défense » et « Decks d’offense ».' },
      { kind: 'feat', scope: 'Siège', text: 'Dans l’application de bureau, Statistiques : tes sièges joués, guilde et membres, attaques et défenses.' },
      { kind: 'feat', scope: 'Siège', text: 'Chaque combat montre les monstres de l’attaque face à ceux de la défense.' },
      { kind: 'feat', scope: 'Siège', text: 'Vue d’ensemble : victoires au fil du siège, équipes jouées et défenses les plus dures à battre.' },
      { kind: 'feat', scope: 'Siège', text: 'Les guildes du siège aux couleurs de la carte : classement, score et face-à-face avec chaque adversaire.' },
      { kind: 'feat', scope: 'Siège', text: 'Tableaux par membre, triables : attaques (WR, tours 5★ et 4★, manquées) et défenses (gagnées, perdues) ; les anciens membres à part.' },
      { kind: 'feat', scope: 'Siège', text: '« Tous les sièges » : les mêmes statistiques, le WR siège par siège et sa tendance sur 30 jours.' },
      { kind: 'feat', scope: 'Siège', text: 'Chaque membre a sa vue : ses chiffres, ses offenses par tour, les défenses qui lui résistent.' },
      { kind: 'feat', scope: 'Siège', text: 'Les combats, siège par siège et par pages, avec le numéro de la tour attaquée.' },
      { kind: 'feat', scope: 'Siège', text: 'Filtres des combats et des défenses : résultat, monstres, attaque ou défense.' },
      { kind: 'feat', scope: 'SW Exporter', text: 'Le plugin n’écrit plus en boucle un écran de guilde qui n’a pas changé.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Une précision minimale par sort : S1, S2 ou S3, artéfact de type compris.' },
      { kind: 'feat', scope: 'Optimizer', text: 'La relique est « Libre » par défaut, même déjà équipée : l’Optimizer la cherche aussi.' },
      { kind: 'feat', scope: 'Runes', text: '« Faisable avec ma réserve » : choisir les meules et gemmes héroïques, légendaires ou les deux.' },
      { kind: 'feat', scope: 'Application', text: '« Charger… » une session enregistrée (Ctrl+O), qui reprend tout là où tu t’étais arrêté.' },
      { kind: 'feat', scope: 'Runes', text: 'Comparaison › Historique : ta courbe de runes d’aujourd’hui face à celle des jours passés, tirée du plugin SW Blacksmith Live.' },
      { kind: 'fix', scope: 'Application', text: 'Un compte importé par fichier n’est plus remplacé par l’invocateur suivi dans le dossier SW Exporter.' },
      { kind: 'fix', scope: 'Application', text: 'Sans données gardées, l’invocateur suivi se recharge en entier au lancement, prépa RTA et siège compris.' },
      { kind: 'docs', scope: 'Discord', text: 'Une page Bot Discord : installation, recommandations et commandes, avec captures.' },
      { kind: 'fix', scope: 'Discord', text: 'Le bot invité arrive avec ses commandes, dont /speedtune.' },
      { kind: 'fix', scope: 'Recommandations', text: 'Une recommandation de centaines de decks se publie dans Discord, jusqu’à 3,5 Mo ; trop lourde, la page le dit.' },
      { kind: 'fix', scope: 'Mon compte', text: 'Sur la courbe des runes, la rune choisie reste choisie quand tu la montes.' },
    ],
  },
  {
    version: '2.4.7',
    date: '2026-11-16',
    title: '/speedtune : fiches sûres et VIT saisies d\'un coup',
    changes: [
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune donne des fiches qui suffisent, set Rapide porté ou non.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune demande toutes les VIT mal lues dans une seule fenêtre.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune fait saisir l\'Effet aug. VIT dans une fenêtre, comme les VIT.' },
    ],
  },
  {
    version: '2.4.6',
    date: '2026-11-16',
    title: '/speedtune lit toute la VIT au téléphone',
    changes: [
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune lit le dernier chiffre de la VIT quand il déborde de sa pastille (gestion des decks au téléphone).' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune lit les captures agrandies, réduites ou floutées, et ne donne jamais une VIT illisible.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune reconnaît les monstres des captures en JPEG ou floutées.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune ne demande plus de capture plus grande : une VIT mal lue se saisit d\'un clic, préremplie de la lecture la plus probable.' },
    ],
  },
  {
    version: '2.4.5',
    date: '2026-11-16',
    title: '/speedtune lit les petits chiffres et toutes les images',
    changes: [
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune lit la VIT d’une petite fenêtre PC, chiffres de 7 pixels compris.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune accepte une capture en WebP, comme une image copiée depuis Discord.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune reconnaît l’équipe aux VIT affichées sur ses cartes, quelle que soit leur taille, même dans une capture de tout l’écran.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune lit une capture collée dans Discord (Ctrl+V), et une capture de plusieurs écrans jusqu’à 25 Mo.' },
    ],
  },
  {
    version: '2.4.4',
    date: '2026-11-15',
    title: '/speedtune lit les cartes de toutes les couleurs',
    changes: [
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune trouve les cartes quelle que soit la couleur de leur cadre, bronze compris.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune trouve la VIT dans chaque carte, même près d’un portrait sombre.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune ne prend plus la liste des monstres pour l’équipe.' },
    ],
  },
  {
    version: '2.4.3',
    date: '2026-11-15',
    title: '/speedtune lit les captures de tous les écrans',
    changes: [
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune lit les captures de tous les formats d’écran, PC avec ou sans barre de titre compris.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune lit aussi une capture recadrée sur les trois cartes d’attaque.' },
      { kind: 'fix', scope: 'Speed tuning', text: '/speedtune lit aussi une équipe composée sur le moment (cadres dorés), plus seulement un deck préréglé.' },
      { kind: 'fix', scope: 'Speed tuning', text: 'Une capture trop petite est refusée au lieu de donner une VIT fausse.' },
    ],
  },
  {
    version: '2.4.2',
    date: '2026-11-14',
    title: 'Des builds épinglés dans l’Optimizer',
    highlights: [
      'Épingle jusqu’à dix builds par monstre pour les garder sous les yeux pendant la recherche',
      'Simule tes runes à +15, meules et gemmes au max',
    ],
    changes: [
      { kind: 'feat', scope: 'Optimizer', text: 'Épingle jusqu’à dix builds par monstre : ils restent affichés quels que soient les critères, les filtres et le tri.' },
      { kind: 'feat', scope: 'Optimizer', text: '« Simuler +15 et max meules/gemmes » cherche comme si tes runes étaient montées et meulées au max.' },
      { kind: 'feat', scope: 'Optimizer', text: 'L’efficience, les PV effectifs et les dégâts de ton runage actuel, sans passer par « Comparer ».' },
      { kind: 'feat', scope: 'Speed tuning', text: 'Sur Discord, /speedtune lit une capture de ta préparation de siège et donne l’ordre de jeu de ton équipe.' },
    ],
  },
  {
    version: '2.4.1',
    date: '2026-11-11',
    title: 'Les recommandations de centaines de decks s’affichent',
    changes: [
      { kind: 'fix', scope: 'Recommandations', text: 'Une recommandation de très nombreux decks ne laisse plus la page vide.' },
    ],
  },
  {
    version: '2.4.0',
    date: '2026-11-10',
    title: 'Les recommandations de siège partagées sur Discord',
    highlights: [
      'Retrouve les recommandations de ta guilde dans ses salons Discord, et publie les tiennes',
      'L’Optimizer cherche des runes qui tiennent le speed tune de ton équipe',
    ],
    changes: [
      { kind: 'feat', scope: 'Recommandations', text: 'Connecte-toi à Discord pour lire les recommandations publiées dans les salons de ta guilde.' },
      { kind: 'feat', scope: 'Recommandations', text: 'Publie une recommandation dans un salon ; si elle a changé entre-temps, tu choisis deck par deck.' },
      { kind: 'feat', scope: 'Recommandations', text: 'Le bot s’installe sur un serveur en quelques étapes, guidées depuis la page.' },
      { kind: 'feat', scope: 'Recommandations', text: 'L’auteur et les contributeurs sont écrits par Discord à chaque publication.' },
      { kind: 'feat', scope: 'Recommandations', text: 'Des decks compacts : portraits seuls, actions sur la ligne, et un deck s’édite sans ouvrir la recommandation.' },
      { kind: 'feat', scope: 'Application', text: 'L’application de bureau se connecte à Discord, et garde la connexion avec « Garder mes données ».' },
      { kind: 'feat', scope: 'Optimizer', text: 'Une équipe exportée du speed tuning garde son plan : la recherche vise les vitesses qui tiennent l’ordre.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Le speed tune d’une équipe se règle sans quitter l’Optimizer.' },
      { kind: 'feat', scope: 'Optimizer', text: 'À l’ordinateur, les réglages en colonnes fixes qui défilent chacune de leur côté.' },
      { kind: 'feat', scope: 'Interface', text: '« Exporter vers l’Optimizer » porte l’icône de l’Optimizer.' },
      { kind: 'feat', scope: 'Accueil', text: 'Une page d’accueil qui montre chaque outil phare en exemple : ordre de tour RTA, recommandation, résultats de l’Optimizer, speed tuning.' },
      { kind: 'feat', scope: 'Accueil', text: 'Le Discord de la communauté se rejoint depuis le haut de l’accueil et depuis le pied de page.' },
      { kind: 'fix', scope: 'Recommandations', text: 'Au téléphone, « Fort contre » passe à la ligne au lieu de chevaucher le deck.' },
      { kind: 'fix', scope: 'Speed tuning', text: 'Un monstre qui rejoue attend de nouveau le rechargement de son sort.' },
      { kind: 'fix', scope: 'Speed tuning', text: '« Aucun sort » sur un tour ajouté ne relance plus le sort du premier tour.' },
    ],
  },
  {
    version: '2.3.0',
    date: '2026-11-04',
    title: 'SW Blacksmith en anglais',
    highlights: ['L’app s’affiche en français ou en anglais, dans la langue de ton navigateur'],
    changes: [
      { kind: 'feat', scope: 'Paramètres', text: 'Nouveau réglage « Langue » : Auto, Français ou English.' },
      { kind: 'feat', scope: 'Navigation', text: 'Menus, barre du haut, recherche et Paramètres traduits en anglais.' },
      { kind: 'feat', scope: 'Ressources', text: 'Accueil, Nouveautés, Bestiaire, Mécaniques et Télécharger en anglais.' },
      { kind: 'feat', scope: 'RTA', text: 'La prépa, ses catégories, l’ordre de tour et la prépa d’un ami en anglais.' },
      { kind: 'feat', scope: 'Siège', text: 'Équipes de défense et d’offense, recommandations et rapports d’import en anglais.' },
      { kind: 'feat', scope: 'Compte', text: 'Box, runes, artéfacts, courbes, comparaison et optimisation en anglais, comme l’import d’un compte.' },
      { kind: 'feat', scope: 'Optimizer', text: 'L’écran des critères en anglais : listes et équipes, état du monstre, set, conditions, artéfacts, relique et réglages avancés.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Résultats, filtres, diagnostics, point de sauvegarde et imports d’équipes ou de recettes en anglais.' },
      { kind: 'feat', scope: 'Speed tuning', text: 'Les deux camps, l’ordre des sorts, l’analyse, les tableaux de ticks et les grilles en anglais.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'La fenêtre de l’objectif en anglais : sort, effets actifs, passifs, adversaire et coup critique.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Les compteurs, conditions, aides et textes du « Calcul partiel » propres à chaque monstre en anglais.' },
      { kind: 'feat', scope: 'Application', text: 'L’application de bureau en anglais : mise à jour, SW Exporter, sauvegarde de session et fenêtres du système ; l’installeur suit la langue de Windows.' },
      { kind: 'feat', scope: 'Application', text: 'Sous Linux, un .deb pour Debian et Ubuntu, en plus de l’AppImage.' },
      { kind: 'feat', scope: 'Interface', text: 'Les derniers textes restés en français passent en anglais : champs, notifications, fiches d’artéfact et de relique, roue des runes.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Les débuffs posés entre les coups se règlent sur chaque sort à plusieurs coups qui en pose, coup par coup, tirages au hasard compris.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Coups au hasard (Splash, Water Dragon Attack…), ignore DEF coup par coup de Fei et Invincibilité de Katarina se règlent dans la fenêtre.' },
      { kind: 'fix', scope: 'Dégâts réels', text: 'Crow Hunt, Lightning Storm, Tempest Sword et Splash comptent leurs coups comme dans le jeu.' },
      { kind: 'feat', scope: 'Jeu', text: 'Sets, stats, effets et artéfacts portent les noms du jeu, en français comme en anglais.' },
      { kind: 'fix', scope: 'Runes', text: '« Tx critiq. » et « Dgts critiq. » comme dans le jeu, et le bon effet du set Sceau.' },
      { kind: 'fix', scope: 'Bestiaire', text: 'La fiche d’un monstre écrit son type en toutes lettres.' },
      { kind: 'fix', scope: 'Siège', text: 'L’analyse d’une recommandation nomme le set manquant comme le jeu, et la vitesse s’écrit « VIT ».' },
      { kind: 'fix', scope: 'Recommandations', text: 'Une collab vaut sa version SW : ton Werner joue le deck noté Satoru Gojo.' },
    ],
  },
  {
    version: '2.2.2',
    date: '2026-11-02',
    title: 'Des barres d’attaque et des égalités plus justes en speed tuning',
    changes: [
      { kind: 'fix', scope: 'Speed tuning', text: 'Belladeon 2A remplit 30 % de barre sans skill-up, et 33 % une fois maxé.' },
      { kind: 'fix', scope: 'Speed tuning', text: 'À barre égale, le gain de Chilling lié aux buffs ne change plus sa priorité initiale.' },
      { kind: 'fix', scope: 'Speed tuning', text: 'Tablo remet toutes les barres à zéro ; Fast Pace les fixe à 100 %.' },
      { kind: 'fix', scope: 'Speed tuning', text: 'Les réductions manuelles de barre acceptent jusqu’à −999 %.' },
    ],
  },
  {
    version: '2.2.1',
    date: '2026-11-01',
    title: 'Réimporter une recommandation la complète, et un speed tuning plus juste',
    highlights: [
      'Réimporter une recommandation la complète au lieu de la doubler',
      'Speed tuning : boosts de barre d’équipe et skill-ups corrigés',
    ],
    changes: [
      { kind: 'feat', scope: 'Recommandations', text: 'Un fichier qui prolonge une de tes recommandations peut s’y fusionner : nouveaux decks et défenses seulement.' },
      { kind: 'fix', scope: 'Recommandations', text: 'Vue Défense : sans lead actif en siège, l’ordre des monstres ne sépare plus une défense.' },
      { kind: 'fix', scope: 'Optimizer', text: 'En cartes, « Filtrer l’affichage » peut exclure les stats de base, comme le tableau.' },
      { kind: 'fix', scope: 'Speed tuning', text: 'Importer un deck remet l’ordre des sorts dans l’ordre des vitesses.' },
      { kind: 'feat', scope: 'Speed tuning', text: 'Blade Fan de Mihyang : choisis combien de buffs il retire (0 à 3).' },
      { kind: 'feat', scope: 'Speed tuning', text: 'Start of Attacking de Barbara : choisis le boost de barre de l’équipe (0 à 50 %).' },
      { kind: 'fix', scope: 'Speed tuning', text: 'Les skill-ups des remplissages de barre multiplient la valeur au lieu de s’y ajouter.' },
      { kind: 'fix', scope: 'Speed tuning', text: 'Conrad, Death Knight, Mephisto et Demon remplissent la barre de toute l’équipe.' },
    ],
  },
  {
    version: '2.2.0',
    date: '2026-10-29',
    title: 'Un Optimizer repensé, et les attaques conjointes comptent dans les dégâts réels',
    highlights: [
      'Au bureau, l’Optimizer tient en une page à hauteur de fenêtre, réglages en onglets',
      'Recherche bien plus rapide, sur tous les cœurs de ta machine',
      'Les attaques conjointes comptent dans les dégâts réels',
    ],
    changes: [
      { kind: 'feat', scope: 'Optimizer', text: 'Au bureau, les réglages qui ne tiennent pas se rangent en onglets.' },
      { kind: 'feat', scope: 'Optimizer', text: '« Exemplaire » montre le build actuel, le build validé ou un autre exemplaire, sans rien ajouter.' },
      { kind: 'feat', scope: 'Optimizer', text: 'La recherche ajoute l’exemplaire suivant de l’espèce à la liste.' },
      { kind: 'feat', scope: 'Optimizer', text: '« Pré-filtrage par emplacement » s’appelle désormais « Profondeur de recherche ».' },
      { kind: 'feat', scope: 'Optimizer', text: 'Cartes ou tableau se choisit dans les Paramètres ; en tableau, l’écran lui fait la place.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Recherche bien plus rapide : la vérification des builds utilise tous les cœurs.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Toutes les combinaisons trouvées se confirment en fond, jusqu’à un million.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Résultats en cartes ou en tableau, triés et bornés par colonne.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Le tableau se lit en Stats totales ou en Stats bonus.' },
      { kind: 'feat', scope: 'Optimizer', text: 'L’en-tête des résultats compte les combinaisons confirmées sur les trouvées.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Un préréglage plus large garde tous les builds d’un plus étroit.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Nouvelle page de bureau en panneaux, à hauteur de fenêtre.' },
      { kind: 'feat', scope: 'Optimizer', text: 'La page se range selon la largeur de la fenêtre, écran partagé compris.' },
      { kind: 'feat', scope: 'Optimizer', text: '« Artéfacts et relique » et « Aura, exclusion, avancés » s’ouvrent par onglets.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Sets et principales imposées se choisissent dans des listes à choix multiples.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Cartes de résultat plus compactes, « Comparer » et « Valider ce build » en bas.' },
      { kind: 'feat', scope: 'Interface', text: 'Listes déroulantes redessinées, parcourables avec Tab.' },
      { kind: 'feat', scope: 'Optimizer', text: 'L’Optimizer n’est plus en bêta.' },
      { kind: 'feat', scope: 'Stats', text: 'Taux Crit, Dmg Crit, RES et Précision s’écrivent toujours en total.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Une recherche trop grosse pour la mémoire s’arrête proprement, avec ses builds.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Importer la recette d’un autre monstre remet les filtres d’affichage.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Les artéfacts « Dgts d’attaque conjointe » comptent sur les sorts coopératifs (Team Up, Group Hunt…).' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Nouvel effet actif « Attaque conjointe » : ton S1 appelé par un allié.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Chakram Dancer et Boomerang Warrior : attaques conjointes par défaut, à éteindre sans l’autre famille.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Les sorts coop de Nezuko et Vermilion Bird Dancer (ténèbres) comptent comme attaques conjointes.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Attack Command (Lisa) et Concentrated Attack (Moria) se calculent comme le S1 qu’ils appellent.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Le choix des artéfacts tient compte des dégâts d’attaque conjointe.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Les anges jumeaux se calculent avec les tirs de leur forme archer.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Scarlett et Kuna : la phase de zone de leur S3 compte.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Legolas et Elder Horn : leur S3 se calcule.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Ripostes de Hollyberry Cookie et Manon, retour de Psamathe : choisissables comme sort.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'Jackie, Minato, Ren, Ritsu et Guilty Sentence : leur attaque en plus s’ajoute sur interrupteur.' },
      { kind: 'fix', scope: 'Dégâts réels', text: 'Unlimited Power (Liam) : un coup en zone, et un choix « 3 ennemis ou moins » à part.' },
      { kind: 'feat', scope: 'Bestiaire', text: '« Jouables uniquement » et « Formes éveillées » : deux filtres, cochés par défaut.' },
      { kind: 'fix', scope: 'Monstres', text: 'Veromos et les autres Ifrit n’apparaissent plus en double dans les recherches, ni les formes de boss.' },
      { kind: 'fix', scope: 'Application', text: 'Changer de compte SW Exporter importe tout : prépa RTA, siège et box.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Une équipe de siège ou un monstre de la prépa RTA ajouté à la main s’exporte vers l’Optimizer.' },
      { kind: 'fix', scope: 'Optimizer', text: 'Un build validé garde sa relique : « Comparer » à lui-même ne montre plus d’écart.' },
      { kind: 'feat', scope: 'Application', text: 'Avant de changer de compte, l’app propose de sauvegarder ta session.' },
      { kind: 'feat', scope: 'Artéfacts', text: 'Top 10 : tes meilleures valeurs de chaque propriété, par attribut ou type, et par stat principale.' },
    ],
  },
  {
    version: '2.1.0',
    date: '2026-10-15',
    title: 'Deux pages côte à côte, et l’Optimizer travaille avec tes équipes',
    highlights: [
      'Écran partagé : deux pages côte à côte sur ordinateur',
      'L’Optimizer reprend tes équipes du Siège, de la RTA et du speed tuning',
      'Les builds les plus rapides de ton compte, par combinaison de sets',
    ],
    changes: [
      { kind: 'feat', scope: 'Navigation', text: 'Écran partagé : deux pages côte à côte sur ordinateur, sur le site comme dans l’application.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Importe des équipes (prépa RTA, recos, Siège…) depuis l’Optimizer, ou exporte-les vers lui depuis les autres écrans.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Crée des équipes depuis tes listes, avec un lead partagé.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Passe d’un monstre à l’autre : à ton retour, tes paramètres de recherche sont gardés.' },
      { kind: 'feat', scope: 'Optimizer', text: 'Sauvegarde et reprends tes listes, au téléphone comme à l’ordinateur.' },
      { kind: 'feat', scope: 'Siège', text: 'Tes runes peuvent accompagner un export d’équipes.' },
      { kind: 'feat', scope: 'Runes', text: '« Builds les plus rapides » : tes meilleurs builds de VIT, par combinaison de sets.' },
      { kind: 'feat', scope: 'Dégâts réels', text: 'L’adversaire par défaut passe à 40 000 PV et 1 500 DEF, plus réaliste.' },
      { kind: 'fix', scope: 'Dégâts réels', text: 'Shihwa : la Marque posée par Phantom Light peut être posée entre chaque coup.' },
      { kind: 'fix', scope: 'Mécaniques', text: 'Le facteur de défense affiché est celui que l’app calcule.' },
      { kind: 'fix', scope: 'Mécaniques', text: 'Les 7 % par tick ne s’appliquent ni en raid ni en RTA.' },
      { kind: 'fix', scope: 'Dégâts réels', text: 'Le lead de VIT à 17 % rejoint les paliers proposés.' },
      { kind: 'fix', scope: 'Paramètres', text: 'Le thème, l’overcap et l’adversaire de référence se gardent comme tes autres réglages.' },
      { kind: 'fix', scope: 'Bestiaire', text: 'Toutes les cartes de monstre ont la même hauteur.' },
      { kind: 'fix', scope: 'Interface', text: 'Les boutons d’une fenêtre restent visibles, même sur un petit écran.' },
      { kind: 'fix', scope: 'Interface', text: 'Au téléphone, Siège, RTA, Mon compte et Dégâts réels s’affichent mieux.' },
    ],
  },
  {
    version: '2.0.0',
    date: '2026-10-05',
    title: 'SW Forge devient SW Blacksmith, et s’installe sur ton ordinateur',
    highlights: [
      'Nouveau nom, nouveau logo, nouvelle interface — tes données restent, rien à réimporter',
      'SW Blacksmith existe en application pour Windows et Linux',
      'Ctrl K pour aller partout, et « Annuler » après une suppression',
    ],
    changes: [
      { kind: 'feat', scope: 'Identité', text: 'SW Forge s’appelle SW Blacksmith : nouveau nom, nouveau logo, nouvelle interface.' },
      { kind: 'feat', scope: 'Application', text: 'SW Blacksmith existe en application de bureau pour Windows et Linux.' },
      { kind: 'feat', scope: 'Application', text: 'Une page « Télécharger » propose l’installeur de la dernière version.' },
      { kind: 'feat', scope: 'Application', text: 'Chaque nouvelle version t’est proposée ; tu choisis quand l’installer.' },
      { kind: 'feat', scope: 'Thèmes', text: 'Les thèmes Forge et Atelier prennent les couleurs de la braise.' },
      { kind: 'feat', scope: 'Navigation', text: 'Ctrl K ouvre une palette : pages, monstres et actions.' },
      { kind: 'feat', scope: 'Navigation', text: 'Supprimer une équipe, un deck ou une recommandation se défait avec « Annuler ».' },
      { kind: 'feat', scope: 'Siège', text: 'Cherche une équipe par monstre.' },
      { kind: 'feat', scope: 'Siège', text: 'Exporte et importe tes équipes en fichier, pour les partager.' },
      { kind: 'feat', scope: 'Siège', text: 'Une carte « Ajouter une équipe » termine la grille.' },
      { kind: 'feat', scope: 'Siège', text: 'Un monstre choisi, la case suivante s’active d’elle-même.' },
      { kind: 'feat', scope: 'Recommandations', text: 'La vue Attaque / Défense remplace le filtre Toutes / Mes recos / Importées.' },
      { kind: 'feat', scope: 'Recommandations', text: 'Un second clic sur « Analyser mes decks » masque l’analyse.' },
      { kind: 'feat', scope: 'Recommandations', text: '« Tick rapide » / « Tick lent » met la VIT d’un monstre au tick, totem et lead compris.' },
      { kind: 'feat', scope: 'Recommandations', text: '« Annuler les modifications » quitte l’édition d’un deck ou d’une recommandation sans rien garder.' },
      { kind: 'feat', scope: 'RTA', text: '« Sauvegardé il y a … » dans l’en-tête de Ma prépa.' },
      { kind: 'feat', scope: 'RTA', text: 'Retirer un monstre de la prépa se défait avec « Annuler ».' },
      { kind: 'feat', scope: 'RTA', text: 'Au téléphone, filtre l’affichage par section.' },
      { kind: 'feat', scope: 'Mon compte', text: '« Effacer les filtres » dans la box et la liste d’artéfacts.' },
      { kind: 'fix', scope: 'Navigation', text: 'Les sous-sections se déroulent sous leur entrée ; l’aperçu au survol disparaît.' },
      { kind: 'fix', scope: 'Navigation', text: 'Le menu marquait la section au lieu de la sous-section ouverte depuis le panneau.' },
      { kind: 'fix', scope: 'Interface', text: 'Les fautes s’affichent en rouge, les avertissements en jaune, partout pareil.' },
      { kind: 'fix', scope: 'Runes', text: 'Le tri n’a plus qu’une mesure, celle choisie dans ⚙.' },
      { kind: 'fix', scope: 'Siège', text: '« Aucune équipe de défense » : la faute de « d’défense » est corrigée.' },
      { kind: 'fix', scope: 'Fichiers', text: 'Les fichiers téléchargés commencent par « swblacksmith- » ; les anciens se relisent.' },
      { kind: 'fix', scope: 'Confidentialité', text: 'Plus aucune mesure d’audience : rien ne quitte ton navigateur.' },
    ],
  },
  {
    version: '1.14.0',
    date: '2026-10-04',
    title: 'Les reliques et les auras d’équipe entrent dans l’optimiseur',
    highlights: [
      'L’optimiseur choisit aussi la relique de chaque build, à partir de ton inventaire',
      'Les sets d’aura de ton équipe comptent dans les dégâts et les conditions',
      'Dégâts réels : coups multiples, ignore DEF, Tempest et des dizaines de sorts corrigés',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Import',
        text: 'Réimporte ton compte une fois : le compte conservé avant cette version n’est plus lu.',
      },
      {
        kind: 'feat',
        scope: 'Import',
        text: 'Ton inventaire de reliques et les marqueurs de tes runes sont importés.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Chaque build garde la relique équipée, ou cherche la meilleure dans ton inventaire.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Les cinq sets d’aura comptent : les tiens, et ceux des autres monstres que tu saisis.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Nouveau réglage « Compter les effets d’auras Tolerance et Précision dans les conditions ».',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Une carte n’apparaît qu’une fois vérifiée ; « Vérifier toutes les combinaisons trouvées » les vérifie toutes.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Une liste peut contenir un autre exemplaire de la même espèce depuis ta Box.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Le « ? » à côté d’un sort ouvre sa description.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Dégâts réels : les coups qui varient selon l’ATQ (Stormfist, Brutal Fists…) sont comptés.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Dégâts réels : Blade Surge choisit sa cible, et les Blade Dancers peuvent ignorer la DEF.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Dégâts réels : Tempest se choisit comme sort, ou se déclenche après le sort choisi.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Dégâts réels : les effets posés par un sort comptent pour ses coups suivants.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Une étiquette « Calcul partiel » signale les sorts dont le total est incomplet.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Le mode critique « Moyenne » disparaît ; une recette qui l’utilisait passe en Critique.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Filtre les runes par marqueur, avec les libellés que tu leur as donnés en jeu.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: '« Runes utilisées » se choisit par périmètre : RTA, Siège et Arène (attaque, défense), Autres decks.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: '« Autoriser un regemme différent » : une ligne déjà gemmée peut changer de stat.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Le tri par PV, ATQ ou DEF suit le chiffre affiché sur la carte.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Dégâts réels : critiques garantis de Byungchul, et de Yuji et Rick contre une cible sous effet néfaste.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Dégâts réels : Theonia compte son bonus contre une ATQ ennemie plus faible.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Dégâts réels : la portée en zone de sept sorts est corrigée.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Les sorts qui n’attaquent pas ne sont plus proposés dans « Compétence utilisée ».',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Cinq formes de boss ne sont plus proposées.',
      },
      {
        kind: 'fix',
        scope: 'Mon compte',
        text: '« Faisable avec ma réserve » compare chaque potentiel (Héro, Légend) à la réserve de ce grade.',
      },
      {
        kind: 'fix',
        scope: 'Mon compte',
        text: 'Une rune jamais gemmée peut remplacer une ligne par une gemme de la même stat.',
      },
    ],
  },
  {
    version: '1.13.0',
    date: '2026-09-17',
    title: 'Le speed tuning dit le bon chiffre, les dégâts suivent le combat',
    highlights: [
      'Les vitesses et les artéfacts annoncés tombent juste, buff de vitesse compris',
      'Les dégâts réels suivent le combat : débuffs entre deux coups, conditions et charges des sorts',
      'Un bouton copie un monstre dans l’équipe d’en face ; sur ordinateur, le menu montre ses sous-sections au survol',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Les dégâts réels couvrent 77 nouveaux constats conditionnels vérifiés.',
      },
      {
        kind: 'feat',
        scope: 'Speed tuning',
        text: 'Un bouton copie un monstre dans l’équipe d’en face.',
      },
      {
        kind: 'feat',
        scope: 'Navigation',
        text: 'Sur ordinateur, survole une section du menu : ses sous-sections s’affichent à côté, en un clic de moins.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Les Onimusha ne sont plus avantagés par des critiques impossibles.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Les compétences d’invocateur utilisent toujours Combat au minimum.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'À barre d’ATB égale, c’est ton monstre qui joue en premier.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'Elsharion compte les buffs de toute l’équipe, plus seulement les siens.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'Un boost de barre sous condition n’est plus annoncé comme acquis.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'Le monstre pris en référence est bien le plus rapide, son passif compris.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: '« Tes monstres se font couper » ne se dit plus comme « ordre raté ».',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'La vitesse annoncée atteint vraiment la cible, Swift compris.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'Plus de « +0 de vitesse » : s’il en manque, le chiffre est au moins 1.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'Le buff de vitesse ne perd plus un point sous l’effet d’un artéfact.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'L’artéfact « Effet aug. VIT » est aussi proposé au monstre qui ouvre.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'Avec Miriam, l’artéfact proposé n’est plus bloqué à mi-chemin.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'La rangée de boutons ne déborde plus sur la vitesse de combat.',
      },
      {
        kind: 'fix',
        scope: 'Navigation',
        text: 'Le menu de gauche respire : son texte est un peu plus grand, sur ordinateur.',
      },
    ],
  },
  {
    version: '1.12.0',
    date: '2026-09-03',
    title: 'Tes artéfacts se choisissent tout seuls',
    highlights: [
      'L’optimiseur choisit la meilleure paire d’artéfacts pour chaque build trouvé',
      'Verrouille une sous-propriété d’artéfact, ou vise une vitesse finale',
      'Compare n’importe quel résultat à ton équipement actuel',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Chaque build proposé vient avec la meilleure paire d’artéfacts que tu possèdes.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Les artéfacts retenus suivent le tri affiché, ou l’objectif de recherche : à toi de choisir.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Exige un minimum sur une sous-propriété d’artéfact, et vois ce que cette exigence te coûte.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Vise une vitesse de combat FINALE : la vitesse à runer est calculée pour toi.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Un bouton « Comparer » sur chaque résultat, face à ce que ton monstre porte aujourd’hui.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Valider un build réserve aussi ses artéfacts : ils ne seront plus proposés ailleurs.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Le bloc « Meilleurs artéfacts offensifs » propose une paire sans relancer de recherche.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'La description du combat et l’état de ton monstre ont chacun leur place, hors du flux.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Laisser un artéfact sur « Libre » ne donne plus MOINS de résultats que d’imposer une stat.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Un résultat affiché respecte toujours tes conditions, artéfacts compris.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Le tri par statistique retient enfin les artéfacts qui maximisent CETTE statistique.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Le choix d’artéfact affichait « Garder l’équipé » alors que la recherche cherchait librement.',
      },
    ],
  },
  {
    version: '1.11.0',
    date: '2026-08-28',
    title: 'Ne travaille que les runes qui jouent',
    highlights: [
      'Deux filtres dans l’optimisation : « Runes utilisées » et « Sans les immémoriaux »',
      'La prépa d’un ami a son propre onglet, et lit aussi un export SWEX complet',
      'Le tri de tes listes se retourne d’un bouton',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Nouveau filtre « Runes utilisées » : n’affiche que les runes posées sur un monstre qui joue.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Tous tes contenus comptent : decks d’arène, de donjons, de ToA, de siège, et tes presets RTA.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Nouveau filtre « Sans les immémoriaux » : vois ce qui reste faisable sans dépenser tes pièces rares.',
      },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'La prépa d’un ami a son propre onglet : elle ne s’empile plus au-dessus de la tienne.',
      },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'Un ami sans SW Forge ? Ouvre son export SWEX complet : sa box RTA s’affiche pareil.',
      },
      {
        kind: 'fix',
        scope: 'Mon compte',
        text: 'La propriété unique d’une relique s’affiche enfin en toutes lettres, au lieu d’un nombre nu.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Un bouton retourne le tri de tes listes de runes et d’artéfacts : les moins bonnes d’abord.',
      },
      {
        kind: 'fix',
        scope: 'Siège',
        text: 'Les stats d’une reco sont celles de la fiche, runes posées : le total ne gonfle plus du totem et du lead.',
      },
      {
        kind: 'feat',
        scope: 'Paramètres',
        text: 'Recliquer sur ⚙ referme les paramètres et te ramène à l’écran d’où tu venais.',
      },
    ],
  },
  {
    version: '1.10.0',
    date: '2026-08-28',
    title: 'Speed tuning : sais qui joue avant qui, tick par tick',
    highlights: [
      'Un nouvel outil de speed tuning, tick par tick',
      'Il lit les kits tout seul : boosts de barre, buffs de vitesse, passifs',
      'Tes decks de siège disent s’ils sont speed tune',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'Nouvel outil « Speed tuning » : vois tick par tick qui remplit sa barre d’action en premier.',
      },
      {
        kind: 'feat',
        scope: 'Speed tuning',
        text: 'Importe un deck de siège dans ton équipe ou en face, avec ses runes et ses artéfacts.',
      },
      {
        kind: 'feat',
        scope: 'Speed tuning',
        text: 'L’analyse dit si toute ton équipe joue avant l’adversaire, et ce qu’il manque de vitesse sinon.',
      },
      {
        kind: 'feat',
        scope: 'Speed tuning',
        text: 'Les kits sont lus pour toi : boosts de barre, buffs de vitesse, tours supplémentaires et passifs.',
      },
      {
        kind: 'feat',
        scope: 'Speed tuning',
        text: 'Range tes monstres dans l’ordre voulu et choisis le sort de chacun : l’outil donne la fenêtre de vitesse de chaque rang.',
      },
      {
        kind: 'feat',
        scope: 'Speed tuning',
        text: 'Sans adversaire en face, l’outil pose une copie de ton monstre le plus rapide comme repère.',
      },
      {
        kind: 'feat',
        scope: 'Siège',
        text: 'Une équipe en Rapidité est jugée sur son speed tune, plus sur ses ticks : verte quand elle passe.',
      },
      {
        kind: 'feat',
        scope: 'Siège',
        text: '« Voir le speed tune » ouvre l’outil par-dessus ton deck, déjà chargé — ferme et tu es revenu.',
      },
      {
        kind: 'feat',
        scope: 'Siège',
        text: 'Le bouton « Vérifier mes speed » remplace « Vérifier mes tick ATB » : il couvre les deux façons de juger une équipe.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'L’artéfact « Effet aug. VIT » multiplie le buff de vitesse au lieu de s’y ajouter — les valeurs changent.',
      },
      {
        kind: 'fix',
        scope: 'Siège',
        text: 'La vitesse affichée sur un deck est exactement celle du speed tune, lead d’élément compris.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'Un retrait de barre adverse ne compte jamais dans un speed tune : ton équipe doit passer sans lui.',
      },
      {
        kind: 'feat',
        scope: 'Speed tuning',
        text: 'Un monstre peut jouer plusieurs fois dans l’ordre des sorts, avec un sort par tour.',
      },
      {
        kind: 'feat',
        scope: 'Speed tuning',
        text: 'Un sort qui vise un allié peut se lancer sur soi-même, comme dans le jeu.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'Le buff de vitesse posé sur l’allié visé compte enfin : Racuni, Harg, Dova et huit autres.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'À force égale, l’analyse retient le sort le plus fort : quatorze monstres changent.',
      },
      {
        kind: 'fix',
        scope: 'Speed tuning',
        text: 'Deux monstres trop lents à la suite ont chacun leur vitesse à atteindre, et elle est exacte.',
      },
      {
        kind: 'feat',
        scope: 'Siège',
        text: 'Un deck dit si un monstre n’a pas toutes ses runes ou tous ses artéfacts.',
      },
      {
        kind: 'feat',
        scope: 'Siège',
        text: 'Quand le résultat dépend de la cible d’un sort, la card ne tranche pas et t’envoie vérifier.',
      },
      {
        kind: 'fix',
        scope: 'Siège',
        text: 'Le statut d’une équipe se voit aussi en mode clair, pas seulement en sombre.',
      },
    ],
  },
  {
    version: '1.9.0',
    date: '2026-08-27',
    title: 'Dégâts réels, et des listes pour préparer toute une équipe',
    highlights: [
      'Nouvel objectif de recherche « Dégâts réels »',
      'Des listes de travail réservent les runes déjà attribuées à un monstre',
      'Recherche et prépare le runage de n’importe quel monstre, possédé ou non',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Nouvel objectif « Dégâts réels » : la vraie formule d’un sort, pas une estimation générique.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Choisis la compétence, les PV et la DEF de l’adversaire, les buffs et la marque.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Coups, zone, ignore défense et bonus de compétence sont lus dans le jeu — rien à saisir.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Chaque résultat affiche ses dégâts et la part des PV de la cible emportée.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Compte les compétences d’invocateur et le leader skill d’équipe (PV, ATQ, DEF, VIT, Taux Crit, Dégâts Crit) dans les dégâts.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Des dizaines de passifs et d’effets d’équipe comptent en plus dans le calcul (Euldong, Mirinae, Zaiross, et bien d’autres selon le monstre).',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Sur grand écran, les réglages s’organisent en deux colonnes — beaucoup moins de défilement.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'La recherche « Monstre à optimiser » couvre maintenant tout le bestiaire, possédé ou non.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Valide un build trouvé par la recherche : ses runes ne seront plus proposées pour un autre monstre de la même liste.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Crée plusieurs listes de travail (un deck de siège, ton RTA…), chacune avec ses propres runes réservées.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Ajoute à une liste un monstre que tu ne possèdes pas encore, pour préparer son runage à l’avance.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Valide directement le runage déjà équipé sur un monstre, sans lancer de recherche.',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Revois l’équipement réellement porté par un monstre, même après avoir validé un nouveau build pour lui.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'L’objectif « Speed nuker » est retiré : « Dégâts réels » couvre ce cas avec la vraie formule du sort.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'L’objectif « Dégâts » (approximatif) est retiré à son tour, entièrement remplacé par « Dégâts réels ».',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Un monstre assigné à un deck de siège ou à un favori RTA mais pas encore runé apparaît maintenant comme un choix possible.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Impossible de valider un build si une de ses runes est déjà réservée pour un autre monstre de la même liste — un message indique lesquelles.',
      },
      {
        kind: 'docs',
        scope: 'Mécaniques',
        text: 'La page détaille en plus la correction Swift, les dégâts fixes et la variance.',
      },
    ],
  },
  {
    version: '1.8.1',
    date: '2026-08-21',
    title: 'Nouvel objectif Speed nuker, et un bug de clics sur mobile corrigé',
    highlights: [
      'Nouvel objectif de recherche « Speed nuker »',
      'Correction d’un bug de clics sur mobile (plusieurs pages)',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Nouvel objectif de recherche « Speed nuker ».',
      },
      {
        kind: 'feat',
        scope: 'Optimiseur',
        text: 'Choisir un pré-filtrage Haut ou Extrême active automatiquement les réglages avancés recommandés.',
      },
      {
        kind: 'fix',
        scope: 'Mon compte',
        text: 'Sur mobile, certains boutons et cartes (runes, artéfacts, monstres…) pouvaient devenir difficiles ou impossibles à toucher — corrigé.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Le calcul de rétention des runes pondère désormais correctement les statistiques en pourcentage — peut légèrement changer les runes retenues pendant la recherche.',
      },
      {
        kind: 'fix',
        scope: 'Optimiseur',
        text: 'Message d’attente et affichage de la mesure sur les cartes de résultat clarifiés.',
      },
    ],
  },
  {
    version: '1.8.0',
    date: '2026-08-19',
    title: 'Une nouvelle navigation',
    changes: [
      {
        kind: 'feat',
        scope: 'Interface',
        text: 'Une barre latérale remplace le menu du haut : toutes les sections se voient d’un coup.',
      },
      {
        kind: 'feat',
        scope: 'Interface',
        text: 'Replie la barre pour gagner de la place, elle garde tes repères.',
      },
      {
        kind: 'feat',
        scope: 'Interface',
        text: 'Cherche une page au clavier avec ⌘K, sans quitter ton écran.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Résumé, Liste, Courbes et Comparaison sont dans la navigation, plus cachés dans la page.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Le nom du compte chargé s’affiche : tu sais toujours lequel tu consultes.',
      },
      {
        kind: 'feat',
        scope: 'Interface',
        text: 'Une page Paramètres réunit tous les réglages, avec leurs explications.',
      },
      {
        kind: 'fix',
        scope: 'Interface',
        text: 'Le contenu occupe toute la largeur de l’écran.',
      },
      {
        kind: 'fix',
        scope: 'Interface',
        text: 'Un seul contour au clavier, au lieu de deux emboîtés.',
      },
    ],
  },
  {
    version: '1.7.0',
    date: '2026-08-19',
    title: 'Protège tes builds : exclus les runes d’un monstre de la recherche',
    highlights: [
      'Exclus les runes d’un monstre précis (box, RTA ou siège) pour ne jamais te faire proposer un build qui les démonterait',
      'L’écran de l’Optimizer se réorganise en cartes claires, plus rapide à remplir',
      'Le moteur de recherche est amélioré : plus fiable (les préréglages larges trouvent plus de résultats) et plus rapide',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'Exclus les runes d’un monstre précis (box, RTA ou siège) pour protéger un build que tu ne veux pas démonter.',
      },
      {
        kind: 'feat',
        scope: 'Outils',
        text: '« Exclure les runes déjà utilisées » remplace « Utiliser tout l’inventaire » : choisis le périmètre (RTA, défenses de siège ou box).',
      },
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'L’écran se réorganise en cartes claires (Monstre, Critères, Exclusion de runes, Réglages avancés), boutons d’action toujours visibles en bas.',
      },
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'La grille de sets recherchés est directement dépliée, séparée en 4 pièces / 2 pièces — plus besoin de cliquer pour l’ouvrir.',
      },
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'Exporte tes paramètres de recherche dans un fichier, pour les partager avec d’autres joueurs ou les réimporter plus tard.',
      },
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'Nouveau réglage « Rechercher jusqu’à épuisement complet » pour retirer la limite de temps de 10 minutes.',
      },
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'Les résultats se parcourent maintenant par pages, au lieu de s’arrêter aux 20 meilleurs.',
      },
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'Changer de monstre (ou importer un nouveau compte) réinitialise automatiquement les critères et les résultats affichés.',
      },
      {
        kind: 'fix',
        scope: 'Outils',
        text: 'Les préréglages larges (Haut, Extrême) trouvent maintenant plus de résultats, au lieu d’en perdre en cours de route.',
      },
      {
        kind: 'fix',
        scope: 'Outils',
        text: 'La recherche va plus vite, sans rien changer aux résultats trouvés.',
      },
      {
        kind: 'fix',
        scope: 'Outils',
        text: 'Un combo de 4+2 pièces (ex. Rage+Lame) ne laisse plus passer de runes d’un autre set dans les résultats.',
      },
      {
        kind: 'fix',
        scope: 'Outils',
        text: 'Certains sets demandés à plus de 3 pièces ne font plus manquer un build pourtant valide.',
      },
      {
        kind: 'fix',
        scope: 'Outils',
        text: 'L’exclusion manuelle ne peut plus exclure par erreur les runes du monstre que tu recherches.',
      },
      {
        kind: 'fix',
        scope: 'Mon compte',
        text: 'Un monstre avec un seul artéfact équipé affiche de nouveau ses deux emplacements.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'La roue de runes s’affiche même si le monstre n’a encore aucune rune.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Le détail d’une rune, d’un artéfact ou de la relique s’ouvre dans une bulle, sans plus faire bouger la fiche.',
      },
      {
        kind: 'fix',
        scope: 'RTA',
        text: 'Un monstre sans rune mais avec des artéfacts est de nouveau cliquable pour voir son équipement.',
      },
    ],
  },
  {
    version: '1.6.3',
    date: '2026-08-16',
    title: 'Tes runes et tes monstres se lisent comme dans le jeu',
    highlights: [
      'Clique un monstre pour voir sa fiche complète : stats, lead et détail de ses sorts',
      'Tes runes s’affichent comme dans le jeu, avec les tris et la recherche de propriétés',
      'Les monstres de collaboration partagent la carte de leur équivalent : « Satoru Gojo, Werner »',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Clique un point de la courbe pour ouvrir la rune correspondante, et navigue de l’une à l’autre.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Tes runes s’affichent comme dans le jeu : propriétés, meules et bonus de set sur chaque carte.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Un clic sur une rune bascule entre le détail des valeurs et leur total.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Trie tes runes avec les critères du jeu : grade, propriété, avant meule, obtention…',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Cherche jusqu’à 4 propriétés secondaires à la fois, avec un minimum et un maximum.',
      },
      {
        kind: 'feat',
        scope: 'Bestiaire',
        text: 'Clique un monstre pour voir sa fiche : ses stats, son lead et le détail de ses sorts.',
      },
      {
        kind: 'feat',
        scope: 'Bestiaire',
        text: 'Les monstres qui se transforment n’ont plus qu’une carte, avec ses deux formes dans la fiche.',
      },
      {
        kind: 'feat',
        scope: 'Bestiaire',
        text: 'Le bestiaire s’affiche par pages : plus de ralentissement à la recherche.',
      },
      {
        kind: 'feat',
        scope: 'Bestiaire',
        text: 'Un monstre de collaboration partage la carte de son équivalent : « Satoru Gojo, Werner ».',
      },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'Un bouton remet tes équipes dans l’état de l’import de compte.',
      },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'Clique une catégorie dans la légende pour l’afficher ou la masquer.',
      },
      {
        kind: 'fix',
        scope: 'Bestiaire',
        text: 'Les monstres sont rangés par élément, puis 2A, nat5, nat4, nat3, du plus récent au plus ancien.',
      },
      {
        kind: 'fix',
        scope: 'Interface',
        text: 'Les cartes de monstre sont les mêmes au bestiaire et dans ta box.',
      },
      {
        kind: 'fix',
        scope: 'Mon compte',
        text: 'Chaque courbe importée prend une couleur qui n’est encore portée par aucune autre.',
      },
      {
        kind: 'fix',
        scope: 'Bestiaire',
        text: 'Le rechargement d’un sort montre ce qu’il devient une fois la compétence montée.',
      },
      {
        kind: 'fix',
        scope: 'Interface',
        text: 'Tous les leads s’affichent en couleur, aucun n’est plus grisé.',
      },
      {
        kind: 'fix',
        scope: 'Interface',
        text: 'Une croix ferme les fiches qu’on consulte.',
      },
      {
        kind: 'fix',
        scope: 'Interface',
        text: 'Les espaces en trop dans un nom ou une consigne ne sont plus conservés.',
      },
      {
        kind: 'fix',
        scope: 'Interface',
        text: 'Les zéros inutiles disparaissent des champs de saisie chiffrés.',
      },
    ],
  },
  {
    version: '1.6.2',
    date: '2026-08-16',
    title: 'L’Optimiseur cherche plus vite',
    highlights: [
      'La recherche de builds va plus vite — près de deux fois plus rapide sur la construction, sans rien changer aux résultats trouvés',
    ],
    changes: [
      {
        kind: 'fix',
        scope: 'Outils',
        text: 'La recherche de l’Optimiseur va plus vite, sans rien changer aux résultats trouvés.',
      },
    ],
  },
  {
    version: '1.6.1',
    date: '2026-08-15',
    title: 'Dis contre quoi tes decks sont forts',
    highlights: [
      'Associe à chaque deck les défenses qu’il bat, avec une précision si besoin',
      'Cherche jusqu’à 3 monstres : tu vois quels decks les jouent et lesquels les battent',
      'L’analyse liste tous tes decks, les bons compris, et te mène à celui que tu veux voir',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Recommandations',
        text: 'Associe à chaque deck les défenses qu’il bat, avec une précision si besoin.',
      },
      {
        kind: 'feat',
        scope: 'Recommandations',
        text: 'Cherche jusqu’à 3 monstres : tu vois quels decks les jouent et lesquels les battent.',
      },
      {
        kind: 'feat',
        scope: 'Recommandations',
        text: 'L’analyse liste tous tes decks, les jouables compris, avec l’équipe qui les rend jouables.',
      },
      {
        kind: 'feat',
        scope: 'Recommandations',
        text: 'Filtre l’analyse par verdict : bon, à composer, à revoir, monstre manquant.',
      },
      {
        kind: 'feat',
        scope: 'Recommandations',
        text: 'Clique une ligne de l’analyse pour aller droit au deck concerné.',
      },
      {
        kind: 'feat',
        scope: 'Recommandations',
        text: 'Chaque deck dit combien de fois tu peux le monter avec ta réserve de 6★.',
      },
      {
        kind: 'feat',
        scope: 'Recommandations',
        text: 'Les filtres de la page sont réunis en un seul bloc, chacun avec son intitulé.',
      },
      {
        kind: 'fix',
        scope: 'Recommandations',
        text: 'Les boutons Exporter, Éditer et Supprimer restent en haut à droite de chaque carte.',
      },
      {
        kind: 'fix',
        scope: 'Recommandations',
        text: 'Le bouton « Tout exporter » ne change plus de nom selon le filtre actif.',
      },
    ],
  },
  {
    version: '1.6.0',
    date: '2026-08-15',
    title: 'L’Optimiseur de runes',
    highlights: [
      'Nouvel outil : trouve la meilleure combinaison de 6 runes parmi celles que tu possèdes déjà',
      'Les résultats apparaissent au fur et à mesure de la recherche, sans attendre qu’elle se termine',
      'Un réglage pour prioriser les stats les plus difficiles à combiner, si la recherche normale ne trouve rien',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'Nouvel outil Optimiseur de runes : cherche la meilleure combinaison de 6 parmi tes runes, pour un monstre, un combo de sets et des minimums donnés.',
      },
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'Par défaut, seules les runes réellement disponibles sont proposées — un réglage permet d’explorer aussi celles déjà portées par un autre monstre.',
      },
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'Les résultats trouvés s’affichent au fur et à mesure de la recherche, triables par n’importe quelle stat.',
      },
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'Un réglage priorise les stats les plus difficiles à combiner, pour les cas où la recherche normale ne trouve rien.',
      },
      {
        kind: 'feat',
        scope: 'Outils',
        text: 'La recherche peut être arrêtée manuellement en gardant le meilleur trouvé jusque-là.',
      },
    ],
  },
  {
    version: '1.5.0',
    date: '2026-08-15',
    title: 'Tes artéfacts, notés et fouillables',
    highlights: [
      'Le score du jeu et l’efficience de chaque artéfact, calculés sur tout ton stock',
      'Cherche par propriété comme dans le jeu : jusqu’à quatre critères, avec un minimum',
      'Vois d’un coup où est ta réserve : raretés, attributs, types, propriétés les plus portées',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Tes artéfacts ont leur page, avec le score du jeu et l’efficience de chaque pièce.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Un résumé chiffré de ta réserve : raretés, attributs, types et propriétés les plus portées.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Cherche par propriété avec un minimum exigé, jusqu’à quatre à la fois.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'L’ordre des critères fait le tri : le premier classe, le second départage.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Filtre par stat principale : PV, ATQ ou DEF.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'La propriété que tu cherches est mise en avant sur chaque artéfact.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Les quatre propriétés et leurs procs sont lisibles sans ouvrir la pièce.',
      },
      {
        kind: 'feat',
        scope: 'Interface',
        text: 'Les menus, fenêtres et panneaux se posent en douceur au lieu de surgir.',
      },
      {
        kind: 'fix',
        scope: 'Mon compte',
        text: 'Les propriétés portent les noms du jeu et son ordre de recherche.',
      },
      {
        kind: 'fix',
        scope: 'Interface',
        text: 'Un élément sélectionné ne porte plus deux surbrillances superposées.',
      },
    ],
  },
  {
    version: '1.4.0',
    date: '2026-08-11',
    title: 'Ta prépa RTA se sauvegarde et se partage',
    highlights: [
      'Pose un point de sauvegarde, remanie ta prépa, reviens en arrière si besoin',
      'Consulte la prépa d’un ami et regarde comment il rune chaque monstre',
      'Tape un nom, flèches, Entrée — et le champ est prêt pour le suivant',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'Un point de sauvegarde permet d’essayer un autre classement et de revenir en arrière.',
      },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'Consulte la prépa d’un ami, avec ses runes et ses artéfacts, sans toucher à la tienne.',
      },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'L’ordre de tour de ton ami est calculé aussi, avec les mêmes boutons de lead.',
      },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'À l’export, trois niveaux : tout, vitesses finales seules, ou ordre de tour seul.',
      },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'Tes monstres créés à la main partent avec ta prépa, avec leur vitesse et leur lead.',
      },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'Reprends une prépa exportée : une archive, ou celle d’un autre navigateur.',
      },
      {
        kind: 'feat',
        scope: 'Interface',
        text: 'Les flèches ↑ et ↓ parcourent les résultats de toutes les recherches.',
      },
      {
        kind: 'feat',
        scope: 'Interface',
        text: 'Entrée valide le monstre surligné, vide le champ et attend le suivant.',
      },
      {
        kind: 'fix',
        scope: 'Interface',
        text: 'On voit quel monstre sera choisi avant d’appuyer sur Entrée.',
      },
      {
        kind: 'fix',
        scope: 'Interface',
        text: 'Échap ferme la liste de résultats, une seconde fois vide le champ.',
      },
      {
        kind: 'fix',
        scope: 'Siège',
        text: 'La recherche de monstre d’une équipe se pilote comme celle de la RTA.',
      },
      {
        kind: 'fix',
        scope: 'RTA',
        text: 'Le bouton « Catégories » de l’ordre de tour les masque et les réaffiche vraiment.',
      },
      {
        kind: 'fix',
        scope: 'Nouveautés',
        text: 'Le lien GitHub de la version 1.0.0 ne mène plus vers une page introuvable.',
      },
      {
        kind: 'docs',
        scope: 'RTA',
        text: 'La prépa d’un ami s’ouvre en lecture : rien n’est comparé à tes monstres, rien n’est modifié.',
      },
      {
        kind: 'docs',
        scope: 'RTA',
        text: 'Masquer tes runes retire aussi tes vitesses et tes sections : elles révéleraient ton runage.',
      },
    ],
  },
  {
    version: '1.3.0',
    date: '2026-08-11',
    title: 'Un thème clair, et l’app se pilote enfin au clavier',
    highlights: [
      'SW Forge suit le thème de ton navigateur, clair ou sombre',
      'Tout est atteignable au clavier et au doigt',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Apparence',
        text: 'Un thème clair complet, en plus du sombre.',
      },
      {
        kind: 'feat',
        scope: 'Apparence',
        text: 'Le thème suit ton navigateur, et bascule avec lui en cours de route.',
      },
      {
        kind: 'feat',
        scope: 'Réglages',
        text: 'Nouveau réglage « Thème » : Auto, Clair ou Sombre.',
      },
      {
        kind: 'fix',
        scope: 'RTA',
        text: 'Le bouton pour retirer un monstre est atteignable au doigt et au clavier.',
      },
      {
        kind: 'fix',
        scope: 'Général',
        text: 'On voit où l’on est en naviguant au clavier.',
      },
      {
        kind: 'fix',
        scope: 'Général',
        text: 'Les boutons s’enfoncent au clic : on sait que le geste a été pris.',
      },
      {
        kind: 'fix',
        scope: 'Général',
        text: 'Sur mobile, les boutons ne restent plus allumés après un appui.',
      },
      {
        kind: 'fix',
        scope: 'Général',
        text: 'Dans une fenêtre de confirmation, le clavier ne s’échappe plus derrière.',
      },
      {
        kind: 'fix',
        scope: 'Import',
        text: 'Le résultat d’un import est annoncé aux lecteurs d’écran.',
      },
      {
        kind: 'fix',
        scope: 'Accessibilité',
        text: 'Les animations de l’accueil se coupent si tu limites les animations.',
      },
      {
        kind: 'fix',
        scope: 'Siège',
        text: 'La vérification des ticks ATB se lit correctement en thème clair.',
      },
      {
        kind: 'fix',
        scope: 'Mon compte',
        text: 'Les couleurs du résumé de runes tiennent sur fond clair.',
      },
      {
        kind: 'fix',
        scope: 'Interface',
        text: 'Les chiffres passent dans une police plus lisible en petite taille.',
      },
    ],
  },
  {
    version: '1.2.4',
    date: '2026-08-10',
    title: 'Ta réserve de meules entre dans l’optimisation',
    highlights: [
      'Ne voir que les runes améliorables avec tes meules et gemmes actuelles',
      'Les recommandations de siège acceptent des propriétés d’artéfacts',
      'Chaque monstre fautif est nommé dans l’alerte de tick',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Un bouton ne garde que les runes que tu peux améliorer tout de suite.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Chaque ligne du plan indique si tu as la meule ou la gemme qu’elle demande.',
      },
      {
        kind: 'fix',
        scope: 'Mon compte',
        text: 'Le palier se reconvertit quand tu passes de l’efficience au score SW.',
      },
      {
        kind: 'fix',
        scope: 'Mon compte',
        text: 'Une rune déjà meulée ne se voit plus proposer de perdre son meulage.',
      },
      {
        kind: 'feat',
        scope: 'Siège',
        text: 'Une recommandation peut exiger des propriétés d’artéfacts, vérifiées à l’analyse.',
      },
      {
        kind: 'fix',
        scope: 'Siège',
        text: 'L’analyse distingue un mauvais runage, un mauvais artéfact et des stats trop basses.',
      },
      {
        kind: 'fix',
        scope: 'Siège',
        text: 'L’alerte de tick nomme chaque monstre fautif, plus seulement deux.',
      },
      {
        kind: 'fix',
        scope: 'Siège',
        text: 'Supprimer une équipe demande confirmation.',
      },
      {
        kind: 'fix',
        scope: 'Mon compte',
        text: 'Les artéfacts s’appellent « Attribut » et « Type », comme dans le jeu.',
      },
    ],
  },
  {
    version: '1.2.3',
    date: '2026-08-10',
    title: 'Des repères plus clairs en siège et en RTA',
    highlights: [
      'Le siège dit dans quel sens corriger ton speed tuning',
      'Les leads de l’ordre de tour sont ceux de ta prépa',
      'Fenêtres de confirmation intégrées au site',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Siège',
        text: 'Le message précise si ton équipe est trop lente ou trop rapide, et pour quel tick.',
      },
      {
        kind: 'feat',
        scope: 'Siège',
        text: '« Ignorer la recommandation » remplace « Valider l’équipe ».',
      },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'Les boutons de lead sont ceux portés par tes monstres, et tu peux en ajouter.',
      },
      {
        kind: 'feat',
        scope: 'Interface',
        text: 'Les confirmations s’affichent dans le site, plus dans une boîte du navigateur.',
      },
      {
        kind: 'feat',
        scope: 'Interface',
        text: 'Un mot sur petit écran : le site se manipule mieux sur ordinateur.',
      },
      {
        kind: 'fix',
        scope: 'Mon compte',
        text: 'Couleurs des filtres de monstres harmonisées.',
      },
    ],
  },
  {
    version: '1.2.2',
    date: '2026-08-10',
    title: 'Fiabilité : les calculs sensibles sont désormais vérifiés',
    changes: [
      {
        kind: 'docs',
        scope: 'Fiabilité',
        text: 'Vérifications automatiques sur les vitesses, l’import et la conservation.',
      },
    ],
  },
  {
    version: '1.2.1',
    date: '2026-08-10',
    title: 'Le choix de conservation est reposé à chaque import',
    changes: [
      {
        kind: 'fix',
        scope: 'Import',
        text: 'La question « garder mes données ? » revient à chaque import.',
      },
      {
        kind: 'feat',
        scope: 'Import',
        text: 'Case pour ne plus voir le message jusqu’à la fin de ta session.',
      },
      {
        kind: 'fix',
        scope: 'Import',
        text: 'Confirmation avant d’effacer des données déjà conservées.',
      },
      {
        kind: 'fix',
        scope: 'Accueil',
        text: 'Le bouton « Importer mon compte » en bas de page fonctionne enfin.',
      },
    ],
  },
  {
    version: '1.2.0',
    date: '2026-08-10',
    title: 'Tes données restent d’une visite à l’autre',
    highlights: [
      'Ton compte aussi est conservé, plus besoin de le redéposer',
      'Tu choisis : tout garder, ou ne rien garder',
      'Import nettement plus rapide',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Ton compte importé est conservé entre deux visites, comme le reste.',
      },
      {
        kind: 'feat',
        scope: 'Interface',
        text: 'Après un import, tu choisis de garder ou non tes données sur cet appareil.',
      },
      {
        kind: 'feat',
        scope: 'Réglages',
        text: 'Un seul bouton pour tout conserver ou tout effacer, modifiable à tout moment.',
      },
      {
        kind: 'feat',
        scope: 'Réglages',
        text: 'La date de ton dernier export est affichée, avec un rappel si elle date.',
      },
      {
        kind: 'feat',
        scope: 'Interface',
        text: 'Une attente s’affiche pendant la lecture de ton fichier.',
      },
      { kind: 'fix', scope: 'Import', text: 'Import de compte quatre fois plus rapide.' },
    ],
  },
  {
    version: '1.1.2',
    date: '2026-08-09',
    title: 'Comparaison de courbes de runes remaniée',
    highlights: [
      'Deux onglets : comparer des courbes, ou comparer des comptes',
      'Bouton pour tout retirer d’un coup',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'La comparaison sépare les courbes partagées des fichiers de compte.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Filtres par set, slot et rareté sur la comparaison de comptes.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Bouton « Tout retirer » : il ne touche ni ton compte, ni tes recommandations.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Le nom de chaque courbe s’affiche dans l’infobulle du graphe.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Icônes du jeu sur les onglets Monstres, Runes et Artéfacts.',
      },
    ],
  },
  {
    version: '1.1.1',
    date: '2026-08-09',
    title: 'Nouvelle page d’accueil et repères de vitesse en RTA',
    highlights: [
      'Dépose ton export directement sur l’accueil',
      'Alerte quand tes runes ne suivent plus la vitesse saisie',
      'Moyennes d’efficience calculées sur ton top 400',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Accueil',
        text: 'Page refaite : dépose ton fichier dessus, et retrouve tes équipes en un clic.',
      },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'Alerte sur les monstres dont les runes ne suivent plus la vitesse saisie.',
      },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'Boutons pour masquer les vitesses, les catégories ou les monstres modifiés.',
      },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Les moyennes d’efficience portent sur ton top 400, pas sur tout l’inventaire.',
      },
      { kind: 'feat', scope: 'Navigation', text: 'Champ pour aller directement à une page dans les listes.' },
      { kind: 'feat', scope: 'Interface', text: 'Champs numériques avec boutons − et +.' },
      { kind: 'feat', scope: 'Contact', text: 'Lien vers le serveur Discord dans le pied de page.' },
    ],
  },
  {
    version: '1.1.0',
    date: '2026-08-09',
    title: 'Recommandations de siège, score SW et vitesses corrigées',
    highlights: [
      'Partage de decks de siège entre joueurs',
      'Choix entre efficience et score SW officiel',
      'Vitesse de combat identique à celle du jeu',
    ],
    changes: [
      {
        kind: 'feat',
        scope: 'Siège',
        text: 'Recommandations de decks : compose, partage, et vois ce que tu peux jouer.',
      },
      {
        kind: 'feat',
        scope: 'Siège',
        text: 'Plusieurs runages possibles par monstre — un seul suffit à valider le deck.',
      },
      { kind: 'feat', scope: 'Siège', text: 'Lead du leader affiché avec l’icône du jeu.' },
      { kind: 'feat', scope: 'Siège', text: 'Bouton « Vérifier mes tick ATB ».' },
      { kind: 'feat', scope: 'Mon compte', text: 'Résumé chiffré de tout l’inventaire de runes.' },
      {
        kind: 'feat',
        scope: 'Mon compte',
        text: 'Optimisation filtrable par set, emplacement et runes antiques.',
      },
      {
        kind: 'feat',
        scope: 'Réglages',
        text: 'Efficience ou score SW officiel, au choix, partout sur le site.',
      },
      { kind: 'feat', scope: 'Interface', text: 'Portrait du monstre dans les listes de choix.' },
      {
        kind: 'feat',
        scope: 'RTA',
        text: 'Catégories de couleur (« Striper », « Lead SPD »…) à poser sur tes monstres.',
      },
      { kind: 'feat', scope: 'Nouveautés', text: 'Cette page : le journal des versions du site.' },
      { kind: 'fix', scope: 'Vitesse', text: 'Les vitesses de combat collent enfin à celles du jeu.' },
      { kind: 'fix', scope: 'Import', text: 'Le Swift complété par une rune Intangible est reconnu.' },
      { kind: 'fix', scope: 'Import', text: 'Annuler un import ne dédouble plus les données.' },
      { kind: 'fix', scope: 'Données', text: 'Stats de base corrigées : valeurs 6★.' },
      { kind: 'fix', scope: 'Mon compte', text: 'Couleurs de rareté remises dans le bon ordre.' },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-07-20',
    title: 'Première version publique',
    // Publiée avant l'existence du dépôt : aucun tag Git ne lui correspond.
    tag: false,
    highlights: ['Bestiaire, RTA et Siège', 'Import de compte 100 % local'],
    changes: [
      { kind: 'feat', scope: 'Bestiaire', text: 'Recherche et filtres par élément et par étoiles.' },
      { kind: 'feat', scope: 'RTA', text: 'Préparation RTA : sections, vitesses et ordre de tour.' },
      { kind: 'feat', scope: 'Siège', text: 'Équipes de 3, lead automatique et ticks de vitesse.' },
      { kind: 'feat', scope: 'Import', text: 'Import d’un export de compte, lu sans rien envoyer.' },
      { kind: 'feat', scope: 'Mécaniques', text: 'Aide-mémoire des règles de jeu.' },
    ],
  },
];
