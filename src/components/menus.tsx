import type { CoteArene } from '../hooks/useSiegeState';
import type { Dictionnaire } from '../i18n';
import { estApplication } from '../lib/bureau';
import { VUES_INVENTAIRE, hashVue, vueParDefaut, vueValide, type CleNavigation } from '../lib/accountViews';
import { NOM_APP } from '../marque';
import {
  COULEUR_SECTION,
  COULEUR_RTA_SUB,
  COULEUR_SIEGE_SUB,
  COULEUR_ARENE_SUB,
  COULEUR_COMPTE_SUB,
} from '../data/couleursSection';
import type { AccountSub, AccountView, Navigation, OngletArene, Route, RtaSub, ToolSub } from '../pages/routes';
import type { SiegeTab } from '../pages/SiegePage';
import {
  type IconeAtelier,
  IconeAccueil,
  IconeAmi,
  IconeArene,
  IconeArtefacts,
  IconeEquipes,
  IconeMonstres,
  IconeObjectifs,
  IconeRunes,
  IconeBestiaire,
  IconeCompte,
  IconeDefense,
  IconeMecaniques,
  IconeNouveautes,
  IconeTelecharger,
  IconeBotDiscord,
  IconeSwex,
  IconeOffense,
  IconeOptimizer,
  IconeOutils,
  IconeParametres,
  IconeRecos,
  IconeStatistiques,
  IconeRta,
  IconeSiege,
  IconeSpeedTuning,
} from './IconesAtelier';
import type { SidebarGroupe, SidebarSection } from './Sidebar';
import type { OngletMobile } from './MobileTabs';
import type { CibleNav } from './SidebarSearch';

// La navigation de l'app, en données : la barre latérale, les onglets et le
// panneau du téléphone, le titre, le fil d'Ariane et la recherche dérivent tous
// des mêmes constantes, par `construireMenus`. Pur : une adresse et des textes.

// ⚠️ `couleur` : la teinte de SIGNATURE de la section (data/couleursSection),
// posée sur l'ICÔNE partout où la nav l'affiche — barre latérale, onglets du
// bas, panneau mobile, barre supérieure, recherche. La MÊME couleur que la
// carte de l'accueil ; elle voyage avec l'item plutôt que d'être ressaisie à
// chaque point de rendu. Elle ne marque PAS l'état (l'actif reste le contour
// d'accent, docs/03-developpeur/interface/ « un seul marqueur ») : elle est constante,
// actif ou non.
// ⚠️ Icônes « objets d'atelier » : une par
// section, au contrat de lucide (`size`, `color`) — voir IconesAtelier.tsx.
type NavItem = { key: Route; texte: CleNavigation; icon: IconeAtelier; hash: string; couleur: string };

// Onglets principaux (outils). Arène est à part (voir ARENE_ITEM) : elle se
// positionne entre les dropdowns Outils et Ressources, pas dans ce groupe.
const NAV: NavItem[] = [
  { key: 'home', texte: 'accueil', icon: IconeAccueil, hash: '#/', couleur: COULEUR_SECTION.home },
  { key: 'rta', texte: 'rta', icon: IconeRta, hash: '#/rta', couleur: COULEUR_SECTION.rta },
  { key: 'siege', texte: 'siege', icon: IconeSiege, hash: '#/siege/defense', couleur: COULEUR_SECTION.siege },
];

const ARENE_ITEM: NavItem = { key: 'arene', texte: 'arene', icon: IconeArene, hash: '#/arene/defense', couleur: COULEUR_SECTION.arene };
// L'arène dimensionnelle : une section à part, sur sa propre box.
const ARENE_DIMENSIONNELLE_ITEM: NavItem = {
  key: 'arene-dimensionnelle',
  texte: 'areneDimensionnelle',
  icon: IconeArene,
  hash: '#/arene-dimensionnelle/defense',
  couleur: COULEUR_SECTION['arene-dimensionnelle'],
};

// Sous-sections de « Arène » : la défense, l'offense (commune aux deux arènes)
// et la défense interserveur — portées par la barre latérale et le panneau de
// navigation, comme celles du Siège.
const ARENE_SUBS: { tab: CoteArene; texte: CleNavigation; icon: IconeAtelier; hash: string; couleur: string }[] = [
  { tab: 'defense', texte: 'defense', icon: IconeDefense, hash: '#/arene/defense', couleur: COULEUR_ARENE_SUB.defense },
  { tab: 'offense', texte: 'offense', icon: IconeOffense, hash: '#/arene/offense', couleur: COULEUR_ARENE_SUB.offense },
  { tab: 'interserveur', texte: 'interserveur', icon: IconeDefense, hash: '#/arene/interserveur', couleur: COULEUR_ARENE_SUB.interserveur },
];

// Sous-sections de l'arène dimensionnelle : sa défense et son offense, sur sa
// propre box — mêmes gestes et mêmes teintes que celles de l'Arène —, et ses
// runes, avec l'icône et la teinte des Runes de « Mon compte ».
const ARENE_DIMENSIONNELLE_SUBS: { tab: OngletArene; texte: CleNavigation; icon: IconeAtelier; hash: string; couleur: string }[] = [
  { tab: 'dimension-defense', texte: 'defense', icon: IconeDefense, hash: '#/arene-dimensionnelle/defense', couleur: COULEUR_ARENE_SUB.defense },
  { tab: 'dimension-offense', texte: 'offense', icon: IconeOffense, hash: '#/arene-dimensionnelle/offense', couleur: COULEUR_ARENE_SUB.offense },
  { tab: 'dimension-runes', texte: 'runes', icon: IconeRunes, hash: '#/arene-dimensionnelle/runes', couleur: COULEUR_COMPTE_SUB.runes },
];

// Sous-sections de « RTA » (dropdown de nav).
// ⚠️ `prepa` porte le hash NU `#/rta` : c'est l'écran historique, et les liens
// déjà partagés doivent continuer d'y mener. `#/rta/prepa` n'existe donc pas.
const RTA_SUBS: { sub: RtaSub; texte: CleNavigation; icon: IconeAtelier; hash: string; couleur: string }[] = [
  { sub: 'prepa', texte: 'prepa', icon: IconeRta, hash: '#/rta', couleur: COULEUR_RTA_SUB.prepa },
  { sub: 'ami', texte: 'ami', icon: IconeAmi, hash: '#/rta/ami', couleur: COULEUR_RTA_SUB.ami },
];

// Sous-sections de « Mon compte » (dropdown de nav).
// ⚠️ Icônes AU TRAIT, dans le même style que celles de la nav (voir
// InventaireIcon) : l'œuf, la pierre runique, le médaillon (rebranding R4).
// ⚠️ Des icônes de NAVIGATION (`IconesAtelier`), pas `InventaireIcon` : celui-ci
// garde les silhouettes du jeu (rendu protégé), pour les écrans du compte.
// ⚠️ Plus de `hash` ici : les liens passent par `hashVue`, qui compose
// `#/compte/<inventaire>/<vue>`. Deux façons d'écrire la même URL auraient
// divergé — l'une menant à la vue par défaut, l'autre à la vue courante.
const ACCOUNT_SUBS: { sub: AccountSub; texte: CleNavigation; icon: IconeAtelier; couleur: string }[] = [
  { sub: 'monstres', texte: 'monstres', icon: IconeMonstres, couleur: COULEUR_COMPTE_SUB.monstres },
  { sub: 'runes', texte: 'runes', icon: IconeRunes, couleur: COULEUR_COMPTE_SUB.runes },
  { sub: 'artefacts', texte: 'artefacts', icon: IconeArtefacts, couleur: COULEUR_COMPTE_SUB.artefacts },
  { sub: 'objectifs', texte: 'objectifs', icon: IconeObjectifs, couleur: COULEUR_COMPTE_SUB.objectifs },
  { sub: 'equipes', texte: 'mesEquipes', icon: IconeEquipes, couleur: COULEUR_COMPTE_SUB.equipes },
];

// Sous-sections d'« Outils » (dropdown de nav) — un seul outil pour l'instant,
// structuré pour en accueillir d'autres sans retoucher la nav.
const OUTILS_SUBS: { sub: ToolSub; texte: CleNavigation; icon: IconeAtelier; hash: string; couleur: string }[] = [
  { sub: 'optimizer', texte: 'optimizer', icon: IconeOptimizer, hash: '#/outils/optimizer', couleur: COULEUR_SECTION.outils },
  { sub: 'speed-tuning', texte: 'speedTuning', icon: IconeSpeedTuning, hash: '#/outils/speed-tuning', couleur: COULEUR_SECTION.outils },
];

// Sous-sections de « Siège ». ⚠️ Remontées ICI depuis SiegePage : elles
// étaient des onglets posés en haut de la page, et chaque section avait le sien
// avec son propre rendu. La barre latérale les porte toutes de la même façon.
const SIEGE_SUBS: { tab: SiegeTab; texte: CleNavigation; icon: IconeAtelier; hash: string; couleur: string }[] = [
  // ⚠️ « Decks de défense » et « Decks d'offense » : des clés à elles, l'Arène
  // garde « Défense » et « Offense » (`defense`, `offense`).
  { tab: 'defense', texte: 'decksDefense', icon: IconeDefense, hash: '#/siege/defense', couleur: COULEUR_SIEGE_SUB.defense },
  { tab: 'offense', texte: 'decksOffense', icon: IconeOffense, hash: '#/siege/offense', couleur: COULEUR_SIEGE_SUB.offense },
  { tab: 'recos', texte: 'recommandations', icon: IconeRecos, hash: '#/siege/recommandations', couleur: COULEUR_SIEGE_SUB.recos },
  // Les sièges joués, lus dans les fichiers du plugin SWEX (application de
  // bureau ; sur le site, la sous-section dit comment les obtenir).
  { tab: 'stats', texte: 'statistiquesSiege', icon: IconeStatistiques, hash: '#/siege/statistiques', couleur: COULEUR_SIEGE_SUB.stats },
];

// Regroupées sous « Ressources ».
// ⚠️ « Télécharger » (applications de bureau et Android) : en dernier,
// sur le SITE seulement — `estApplication()` se lit au chargement du
// module : le préchargement de l'app de bureau, ou main.tsx pour l'app
// Android, a posé son pont avant la page.
// Barre latérale, panneau mobile, palette et titre dérivent tous de cette
// liste : l'entrée y apparaît (ou non) partout d'un coup.
const RESOURCES: NavItem[] = [
  { key: 'bestiary', texte: 'bestiaire', icon: IconeBestiaire, hash: '#/bestiary', couleur: COULEUR_SECTION.bestiary },
  // Le guide du bot : sur le site ET dans l'app de bureau (les deux s'y connectent).
  { key: 'bot-discord', texte: 'botDiscord', icon: IconeBotDiscord, hash: '#/bot-discord', couleur: COULEUR_SECTION['bot-discord'] },
  { key: 'mecaniques', texte: 'mecaniques', icon: IconeMecaniques, hash: '#/mecaniques', couleur: COULEUR_SECTION.mecaniques },
  { key: 'releases', texte: 'nouveautes', icon: IconeNouveautes, hash: '#/releases', couleur: COULEUR_SECTION.releases },
  // Le plugin SWEX : sur le site ET dans l'app de bureau (c'est elle qui s'en sert).
  { key: 'sw-exporter', texte: 'swExporter', icon: IconeSwex, hash: '#/sw-exporter', couleur: COULEUR_SECTION['sw-exporter'] },
  ...(estApplication()
    ? []
    : [{ key: 'telecharger' as const, texte: 'telecharger' as const, icon: IconeTelecharger, hash: '#/telecharger', couleur: COULEUR_SECTION.telecharger }]),
];

// Les menus d'une adresse. ⚠️ App les garde par `useMemo` : ils ne changent
// qu'avec l'adresse et la langue.
export function construireMenus(textes: Dictionnaire, nav: Navigation) {
  const { route, rtaSub, siegeTab, areneTab, accountSub, accountView, toolSub } = nav;
  const nomNav = (c: CleNavigation) => textes.navigation[c];

  // ⚠️ **La SECTION OUVERTE, si elle a des sous-sections.** Quand elle existe,
  // elle REMPLACE la liste des sections dans la barre latérale (voir Sidebar) :
  // une seule liste à lire, et la place revient aux sous-sections.
  //
  // Trois sections en ont : Siège, Mon compte, Outils. Les autres (Accueil,
  // RTA, Bestiaire…) n'ont qu'un écran — la barre y garde son premier niveau.
  // Les trois sections à sous-sections, déclarées une fois : elles servent à la
  // fois de niveau ouvert par la route ET de cible des entrées du premier
  // niveau (`ouvre`). Deux définitions auraient divergé.
  const sectionSiege: SidebarSection = {
    titre: nomNav('siege'),
    icon: <IconeSiege size={17} color={COULEUR_SECTION.siege} />,
    groupes: [
      {
        liens: SIEGE_SUBS.map((t) => ({
          key: t.tab,
          label: nomNav(t.texte),
          hash: t.hash,
          icon: <t.icon size={17} color={t.couleur} />,
          actif: route === 'siege' && siegeTab === t.tab,
        })),
      },
    ],
  };

  const sectionArene: SidebarSection = {
    titre: nomNav('arene'),
    icon: <IconeArene size={17} color={COULEUR_SECTION.arene} />,
    groupes: [
      {
        liens: ARENE_SUBS.map((t) => ({
          key: t.tab,
          label: nomNav(t.texte),
          hash: t.hash,
          icon: <t.icon size={17} color={t.couleur} />,
          actif: route === 'arene' && areneTab === t.tab,
        })),
      },
    ],
  };

  const sectionRta: SidebarSection = {
    titre: nomNav('rta'),
    icon: <IconeRta size={17} color={COULEUR_SECTION.rta} />,
    groupes: [
      {
        liens: RTA_SUBS.map((s) => ({
          key: s.sub,
          label: nomNav(s.texte),
          hash: s.hash,
          icon: <s.icon size={17} color={s.couleur} />,
          actif: route === 'rta' && rtaSub === s.sub,
        })),
      },
    ],
  };

  const sectionCompte: SidebarSection = {
    titre: nomNav('monCompte'),
    icon: <IconeCompte size={17} color={COULEUR_SECTION.compte} />,
    // ⚠️ **Un groupe par INVENTAIRE, ses vues en entrées.** Les trois
    // inventaires étaient trois liens, et leurs vues (Résumé, Liste, Courbes…)
    // vivaient dans une rangée d'onglets en haut de page — invisible tant qu'on
    // n'y était pas. Onze destinations dont huit cachées derrière un clic.
    // Le nom de l'inventaire devient un TITRE de groupe, comme « Ressources »
    // au premier niveau : il annonce, il ne mène nulle part. C'est la vue qu'on
    // choisit, pas l'inventaire.
    groupes: ACCOUNT_SUBS.map((sub) => ({
      titre: nomNav(sub.texte),
      // Pour le panneau mobile, qui fait choisir l'inventaire AVANT sa vue.
      icone: <sub.icon size={17} color={sub.couleur} />,
      // ⚠️ Les VUES d'un inventaire portent la couleur de leur inventaire :
      // une même famille de teinte pour tout le groupe (Runes → Résumé, Liste,
      // Courbes… toutes en cyan), pas neuf teintes sans lien entre elles.
      liens: VUES_INVENTAIRE[sub.sub].map((v) => ({
        key: `${sub.sub}-${v.key}`,
        label: nomNav(v.texte),
        hash: hashVue(sub.sub, v.key),
        icon: <v.icon size={17} color={sub.couleur} />,
        actif: route === 'compte' && accountSub === sub.sub && accountView === v.key,
      })),
    })),
  };

  const sectionOutils: SidebarSection = {
    titre: nomNav('outils'),
    icon: <IconeOutils size={17} color={COULEUR_SECTION.outils} />,
    groupes: [
      {
        liens: OUTILS_SUBS.map((sub) => ({
          key: sub.sub,
          label: nomNav(sub.texte),
          hash: sub.hash,
          icon: <sub.icon size={17} color={sub.couleur} />,
          actif: route === 'outils' && toolSub === sub.sub,
        })),
      },
    ],
  };

  // ⚠️ **La SECTION OUVERTE PAR LA ROUTE.** Arriver sur `#/siege/offense`
  // montre les sous-sections du Siège ; la barre peut ensuite en ouvrir une
  // autre à la main, sans naviguer (voir Sidebar).
  const sectionOuverte: SidebarSection | null =
    route === 'rta'
      ? sectionRta
      : route === 'siege'
      ? sectionSiege
      : route === 'arene'
      ? sectionArene
      : route === 'compte'
        ? sectionCompte
        : route === 'outils'
          ? sectionOutils
          : null;

  // ---- Barre latérale BUREAU (docs/04-decisions/adr/barre-laterale.md) ----
  //
  // ⚠️ **Une structure PROPRE au bureau.** Les sections ci-dessus servent aussi
  // au panneau mobile, à ses onglets et au titre de la barre du haut : le
  // téléphone a sa propre structure, et une correction destinée à un format ne
  // touche pas l'autre (docs/04-decisions/adr/deux-formats-de-premier-rang.md).
  // Le bureau construit donc les
  // siennes, à partir des MÊMES constantes (libellés, routes) — seule la
  // présentation diffère.
  //
  // Décisions du mainteneur (refonte graphique) :
  // - 3 : icônes MONOCHROMES — la couleur de section quitte le menu, la couleur
  //   reste aux données du jeu ;
  // - 5 : premier niveau regroupé — Jouer (RTA, Siège, Arène), Mon compte
  //   (Monstres, Runes, Artéfacts en entrées directes), Outils (en entrées
  //   directes), Ressources. Toutes les destinations restent ;
  // - 6 : Meules et Gemmes, « Bientôt », hors du menu — [retrait #6]. Leurs
  //   routes et leur page restent ; elles reviendront au menu une fois
  //   construites.
  //
  // ⚠️ Une entrée à sous-sections les DÉROULE sous elle au lieu de naviguer
  // (docs/02-app/transverse/), sans aperçu au survol ([retrait #12]). La
  // section de la route est déroulée d'office — la barre la déduit de
  // l'entrée active, sans qu'on la lui passe.
  const VUES_BIENTOT = new Set<AccountView>(['meules', 'gemmes']);

  const sectionRtaBureau: SidebarSection = {
    titre: nomNav('rta'),
    icon: <IconeRta size={16} />,
    groupes: [{ liens: RTA_SUBS.map((s) => ({ key: s.sub, label: nomNav(s.texte), hash: s.hash, icon: <s.icon size={16} />, actif: route === 'rta' && rtaSub === s.sub })) }],
  };
  const sectionSiegeBureau: SidebarSection = {
    titre: nomNav('siege'),
    icon: <IconeSiege size={16} />,
    groupes: [{ liens: SIEGE_SUBS.map((t) => ({ key: t.tab, label: nomNav(t.texte), hash: t.hash, icon: <t.icon size={16} />, actif: route === 'siege' && siegeTab === t.tab })) }],
  };
  const sectionAreneBureau: SidebarSection = {
    titre: nomNav('arene'),
    icon: <IconeArene size={16} />,
    groupes: [{ liens: ARENE_SUBS.map((t) => ({ key: t.tab, label: nomNav(t.texte), hash: t.hash, icon: <t.icon size={16} />, actif: route === 'arene' && areneTab === t.tab })) }],
  };
  const sectionAreneDimensionnelleBureau: SidebarSection = {
    titre: nomNav('areneDimensionnelle'),
    icon: <IconeArene size={16} />,
    groupes: [
      {
        liens: ARENE_DIMENSIONNELLE_SUBS.map((t) => ({
          key: t.tab,
          label: nomNav(t.texte),
          hash: t.hash,
          icon: <t.icon size={16} />,
          actif: route === 'arene-dimensionnelle' && areneTab === t.tab,
        })),
      },
    ],
  };
  // Un inventaire à plusieurs vues devient une section à part entière (Runes,
  // Artéfacts) : ses vues en entrées, sans le niveau « Mon compte » au-dessus.
  const sectionInventaireBureau = (sub: AccountSub): SidebarSection => {
    const inv = ACCOUNT_SUBS.find((s) => s.sub === sub)!;
    return {
      titre: nomNav(inv.texte),
      icon: <inv.icon size={18} />,
      groupes: [
        {
          liens: VUES_INVENTAIRE[sub]
            .filter((v) => !VUES_BIENTOT.has(v.key))
            .map((v) => ({
              key: `${sub}-${v.key}`,
              label: nomNav(v.texte),
              hash: hashVue(sub, v.key),
              icon: <v.icon size={16} />,
              actif: route === 'compte' && accountSub === sub && accountView === v.key,
            })),
        },
      ],
    };
  };
  const sectionRunesBureau = sectionInventaireBureau('runes');
  const sectionArtefactsBureau = sectionInventaireBureau('artefacts');
  const sectionObjectifsBureau = sectionInventaireBureau('objectifs');

  // Premier niveau. ⚠️ L'ordre d'importance est gardé — Accueil, puis le jeu
  // (RTA, Siège, Arène), le compte, les outils, les ressources — mais Arène
  // rejoint « Jouer », à côté du siège : c'est un mode de jeu.
  const groupesBureau: SidebarGroupe[] = [
    { liens: [{ key: 'home', label: nomNav('accueil'), hash: '#/', icon: <IconeAccueil size={16} />, actif: route === 'home' }] },
    {
      titre: nomNav('jouer'),
      liens: [
        { key: 'rta', label: nomNav('rta'), icon: <IconeRta size={16} />, ouvre: sectionRtaBureau, actif: route === 'rta' },
        { key: 'siege', label: nomNav('siege'), icon: <IconeSiege size={16} />, ouvre: sectionSiegeBureau, actif: route === 'siege' },
        { key: ARENE_ITEM.key, label: nomNav(ARENE_ITEM.texte), icon: <ARENE_ITEM.icon size={16} />, ouvre: sectionAreneBureau, actif: route === 'arene' },
        {
          key: ARENE_DIMENSIONNELLE_ITEM.key,
          label: nomNav(ARENE_DIMENSIONNELLE_ITEM.texte),
          icon: <ARENE_DIMENSIONNELLE_ITEM.icon size={16} />,
          ouvre: sectionAreneDimensionnelleBureau,
          actif: route === 'arene-dimensionnelle',
        },
      ],
    },
    {
      titre: nomNav('monCompte'),
      liens: [
        {
          key: 'monstres',
          label: nomNav('monstres'),
          hash: hashVue('monstres', vueParDefaut('monstres')),
          icon: <IconeMonstres size={18} />,
          actif: route === 'compte' && accountSub === 'monstres',
        },
        { key: 'runes', label: nomNav('runes'), icon: <IconeRunes size={18} />, ouvre: sectionRunesBureau, actif: route === 'compte' && accountSub === 'runes' },
        { key: 'artefacts', label: nomNav('artefacts'), icon: <IconeArtefacts size={18} />, ouvre: sectionArtefactsBureau, actif: route === 'compte' && accountSub === 'artefacts' },
        { key: 'objectifs', label: nomNav('objectifs'), icon: <IconeObjectifs size={18} />, ouvre: sectionObjectifsBureau, actif: route === 'compte' && accountSub === 'objectifs' },
        {
          key: 'equipes',
          label: nomNav('mesEquipes'),
          hash: hashVue('equipes', vueParDefaut('equipes')),
          icon: <IconeEquipes size={18} />,
          actif: route === 'compte' && accountSub === 'equipes',
        },
      ],
    },
    {
      titre: nomNav('outils'),
      liens: OUTILS_SUBS.map((sub) => ({
        key: sub.sub,
        label: nomNav(sub.texte),
        hash: sub.hash,
        icon: <sub.icon size={16} />,
        actif: route === 'outils' && toolSub === sub.sub,
      })),
    },
    {
      titre: nomNav('ressources'),
      liens: RESOURCES.map((item) => ({
        key: item.key,
        label: nomNav(item.texte),
        hash: item.hash,
        icon: <item.icon size={16} />,
        actif: route === item.key,
      })),
    },
  ];

  // Titre de la barre supérieure — la section courante.
  //
  // ⚠️ DÉRIVÉ des mêmes constantes que la navigation, jamais une table de plus :
  // une seconde liste de libellés aurait divergé au premier renommage, et le
  // titre aurait annoncé une page qui n'existe plus sous ce nom.
  //
  // ⚠️ **Le titre montre la SOUS-SECTION courante**, pas le nom de la section,
  // quand celle-ci en a : l'inventaire sur « Mon compte » (Monstres / Runes /
  // Artéfacts), la vue sur le « Siège » (Défense / Offense / Recommandations).
  // Répéter « Mon compte » ou « Siège » faisait DOUBLON avec la navigation —
  // l'onglet du bas au doigt, l'en-tête de section de la barre latérale à la
  // souris. Nommer la sous-section apprend où l'on est au lieu de répéter le
  // niveau au-dessus.
  const entreeCourante = [...NAV, ARENE_ITEM, ARENE_DIMENSIONNELLE_ITEM, ...RESOURCES].find((i) => i.key === route);
  const rtaSubItem = route === 'rta' ? RTA_SUBS.find((s) => s.sub === rtaSub) : null;
  const compteSub = route === 'compte' ? ACCOUNT_SUBS.find((s) => s.sub === accountSub) : null;
  const siegeSub = route === 'siege' ? SIEGE_SUBS.find((s) => s.tab === siegeTab) : null;
  const areneSub =
    route === 'arene'
      ? ARENE_SUBS.find((s) => s.tab === areneTab)
      : route === 'arene-dimensionnelle'
        ? ARENE_DIMENSIONNELLE_SUBS.find((s) => s.tab === areneTab)
        : null;
  // ⚠️ Sur « Mon compte », le titre nomme l'inventaire ET SA VUE
  // (« Runes · Liste »). Il ne disait que l'inventaire : la vue était portée par
  // une rangée d'onglets dans la page, qui est passée dans le panneau de
  // navigation (voir MobileNavSheet). Sans elle, plus rien à l'écran ne disait
  // laquelle des sept vues de Runes on regardait.
  // La vue n'est ajoutée que s'il y a un CHOIX : la box de monstres n'en a
  // qu'une, « Monstres · Ma box » répéterait la même chose deux fois.
  const compteVue =
    compteSub && VUES_INVENTAIRE[accountSub].length > 1
      ? (() => {
          const vue = VUES_INVENTAIRE[accountSub].find((v) => v.key === vueValide(accountSub, accountView));
          return vue ? nomNav(vue.texte) : null;
        })()
      : null;
  const titreSection =
    (compteSub ? `${nomNav(compteSub.texte)}${compteVue ? ` · ${compteVue}` : ''}` : null) ??
    (rtaSubItem ? nomNav(rtaSubItem.texte) : null) ??
    (siegeSub ? nomNav(siegeSub.texte) : null) ??
    (areneSub ? nomNav(areneSub.texte) : null) ??
    sectionOuverte?.titre ??
    (entreeCourante ? nomNav(entreeCourante.texte) : null) ??
    (route === 'parametres' ? nomNav('parametres') : NOM_APP);
  // Fil d'Ariane de la barre du haut, BUREAU : le chemin du menu bureau jusqu'à
  // la page — intitulé de groupe, entrée, sous-section (« Jouer › Siège ›
  // Défense », « Mon compte › Runes › Liste »). ⚠️ Tiré de `groupesBureau`,
  // jamais ressaisi : il ne peut pas contredire la barre latérale. Une vue
  // HORS menu (Meules, Gemmes — [retrait #6]) garde son nom par `compteVue`.
  // Hors menu tout court (Paramètres) : le titre seul.
  const filBureau: string[] = (() => {
    for (const g of groupesBureau) {
      const l = g.liens.find((x) => x.actif);
      if (!l) continue;
      const sous =
        l.ouvre?.groupes.flatMap((x) => x.liens).find((s) => s.actif)?.label ??
        (l.ouvre && compteVue ? compteVue : undefined);
      return [g.titre, l.label, sous].filter((x): x is string => !!x);
    }
    return [titreSection];
  })();

  // Toutes les icônes de section ont la même API depuis le rebranding (R4,
  // `IconesAtelier`) : `size` et `color`.
  const iconeSection = compteSub ? (
    <compteSub.icon size={16} color={compteSub.couleur} />
  ) : rtaSubItem ? (
    <rtaSubItem.icon size={16} color={rtaSubItem.couleur} />
  ) : siegeSub ? (
    <siegeSub.icon size={16} color={siegeSub.couleur} />
  ) : areneSub ? (
    <areneSub.icon size={16} color={areneSub.couleur} />
  ) : (
    sectionOuverte?.icon ??
    (entreeCourante ? <entreeCourante.icon size={16} color={entreeCourante.couleur} /> : null) ??
    (route === 'parametres' ? <IconeParametres size={16} /> : null)
  );

  // TOUTES les destinations pour la recherche de navigation — sections ET
  // sous-sections, à plat.
  //
  // ⚠️ **Dérivée des mêmes constantes que la barre** (`NAV`, `ACCOUNT_SUBS`…),
  // pas ressaisie : une seconde liste écrite à la main aurait divergé au premier
  // écran ajouté, et le manque serait passé inaperçu — on ne cherche pas ce dont
  // on ignore l'existence.
  //
  // ⚠️ Les sous-sections portent leur SECTION en contexte : « Défense » seul ne
  // dit pas de quel écran il s'agit.
  //
  // ⚠️ Icônes NEUTRES, 16 px : la recherche vit dans la barre latérale bureau,
  // et ses résultats doivent se lire comme les entrées du menu (le menu est neutre).
  const ciblesRecherche: CibleNav[] = [
    ...NAV.map((i) => ({
      key: i.key,
      label: nomNav(i.texte),
      hash: i.hash,
      icon: <i.icon size={16} />,
    })),
    ...RTA_SUBS.map((s) => ({
      key: `rta-${s.sub}`,
      label: nomNav(s.texte),
      hash: s.hash,
      icon: <s.icon size={16} />,
      contexte: nomNav('rta'),
    })),
    ...SIEGE_SUBS.map((t) => ({
      key: `siege-${t.tab}`,
      label: nomNav(t.texte),
      hash: t.hash,
      icon: <t.icon size={16} />,
      contexte: nomNav('siege'),
    })),
    // ⚠️ Chaque VUE de chaque inventaire, pas seulement les trois inventaires :
    // c'est tout l'intérêt du champ. On tape « courbes » pour y aller, sans
    // passer par Mon compte puis Runes.
    // Le contexte porte l'inventaire (« Runes »), sinon « Résumé » et « Liste »
    // apparaîtraient trois fois sans qu'on sache lesquels.
    ...ACCOUNT_SUBS.flatMap((sub) =>
      VUES_INVENTAIRE[sub.sub].map((v) => ({
        key: `compte-${sub.sub}-${v.key}`,
        label: nomNav(v.texte),
        hash: hashVue(sub.sub, v.key),
        icon: <v.icon size={16} />,
        contexte: nomNav(sub.texte),
      }))
    ),
    ...OUTILS_SUBS.map((sub) => ({
      key: `outils-${sub.sub}`,
      label: nomNav(sub.texte),
      hash: sub.hash,
      icon: <sub.icon size={16} />,
      contexte: nomNav('outils'),
    })),
    ...ARENE_SUBS.map((t) => ({
      key: `arene-${t.tab}`,
      label: nomNav(t.texte),
      hash: t.hash,
      icon: <t.icon size={16} />,
      contexte: nomNav('arene'),
    })),
    ...ARENE_DIMENSIONNELLE_SUBS.map((t) => ({
      key: `arene-dimensionnelle-${t.tab}`,
      label: nomNav(t.texte),
      hash: t.hash,
      icon: <t.icon size={16} />,
      contexte: nomNav('areneDimensionnelle'),
    })),
    ...RESOURCES.map((i) => ({
      key: i.key,
      label: nomNav(i.texte),
      hash: i.hash,
      icon: <i.icon size={16} />,
      contexte: nomNav('ressources'),
    })),
    {
      key: 'parametres',
      label: nomNav('parametres'),
      hash: '#/parametres',
      icon: <IconeParametres size={16} />,
    },
  ];

  // ⚠️ CINQ onglets mobiles au maximum — au-delà, les cibles passent sous 44 px.
  // Ce sont les cinq sections où l'on travaille : les trois de « Jouer », le
  // compte dont dépendent toutes les autres, les outils.
  //
  // ⚠️ **Pas d'onglet « Accueil »** (le mainteneur, 2026-12-12) : le logo de la
  // barre du haut y mène déjà, et sa place revient à l'Arène. Sur l'accueil,
  // les ressources et les paramètres, aucun onglet n'est donc allumé — ces
  // pages ne sont dans aucune des cinq sections.
  //
  // ⚠️ **Un onglet qui a des SOUS-SECTIONS les fait choisir** (`ouvre`) au lieu
  // de mener droit à l'une d'elles — voir MobileNavSheet. « Siège » ouvrait la
  // Défense et « Compte » l'inventaire de monstres ; les dix autres vues du
  // compte n'étaient atteignables que par des rangées d'onglets posées DANS la
  // page, une par écran, invisibles tant qu'on n'y était pas. C'est la règle de
  // la barre latérale portée au tactile : on choisit d'abord OÙ.
  //
  // ⚠️ **Un onglet n'ouvre que SA section.** « Outils » portait aussi les deux
  // arènes, faute d'onglet pour elles : huit entrées à la suite, dont deux
  // « Défense » et deux « Offense » que rien ne distinguait.
  const ongletsMobile: OngletMobile[] = [
    { key: 'rta', label: nomNav('rta'), ouvre: sectionRta.titre, icon: <IconeRta size={17} color={COULEUR_SECTION.rta} />, actif: route === 'rta' },
    { key: 'siege', label: nomNav('siege'), ouvre: sectionSiege.titre, icon: <IconeSiege size={17} color={COULEUR_SECTION.siege} />, actif: route === 'siege' },
    { key: 'arene', label: nomNav('arene'), ouvre: sectionArene.titre, icon: <IconeArene size={17} color={COULEUR_SECTION.arene} />, actif: route === 'arene' || route === 'arene-dimensionnelle' },
    { key: 'compte', label: nomNav('compte'), ouvre: sectionCompte.titre, icon: <IconeCompte size={17} color={COULEUR_SECTION.compte} />, actif: route === 'compte' },
    { key: 'outils', label: nomNav('outils'), ouvre: sectionOutils.titre, icon: <IconeOutils size={17} color={COULEUR_SECTION.outils} />, actif: route === 'outils' },
  ];

  // La section dont on choisit la sous-section, sur téléphone.
  // ⚠️ Son TITRE, jamais son objet : un objet mémorisé se fige à l'instant du
  // clic et son surlignage reste en arrière de la navigation — la barre
  // latérale a déjà payé cette leçon (voir Sidebar, `ouverte`).
  // ⚠️ L'onglet « Arène » porte les DEUX arènes, chacune en groupe : on choisit
  // l'arène, puis sa page, comme l'inventaire puis sa vue sur « Compte ». Au
  // bureau ce sont deux entrées de « Jouer » ; la barre n'a que cinq places.
  const sectionAreneMobile: SidebarSection = {
    ...sectionArene,
    groupes: [
      {
        titre: nomNav('arene'),
        icone: <IconeArene size={17} color={COULEUR_SECTION.arene} />,
        liens: sectionArene.groupes[0]?.liens ?? [],
      },
      {
        titre: nomNav('areneDimensionnelle'),
        icone: <IconeArene size={17} color={ARENE_DIMENSIONNELLE_ITEM.couleur} />,
        liens: ARENE_DIMENSIONNELLE_SUBS.map((t) => ({
          key: `arene-dimensionnelle-${t.tab}`,
          label: nomNav(t.texte),
          hash: t.hash,
          icon: <t.icon size={17} color={t.couleur} />,
          actif: route === 'arene-dimensionnelle' && areneTab === t.tab,
        })),
      },
    ],
  };
  const sectionsMobile = [sectionRta, sectionSiege, sectionAreneMobile, sectionCompte, sectionOutils];

  return { groupesBureau, titreSection, filBureau, iconeSection, ciblesRecherche, ongletsMobile, sectionsMobile };
}
