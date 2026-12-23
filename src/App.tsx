import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Github, Download, Plus, Gauge, Save, SunMoon, FilePlus, FolderOpen, AlertTriangle } from 'lucide-react';
import {
  IconeAtelier,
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
} from './components/IconesAtelier';
import Palette, { RecherchePalette } from './components/Palette';
import DrapeauLangue from './components/DrapeauLangue';
import { resultatsPalette } from './components/palette/recherchePalette';
import MonsterDetailDialog from './components/MonsterDetailDialog';
import { autreForme, jumeauDeCollab } from './lib/monsterForms';
import { choixTheme, setTheme } from './hooks/useTheme';
import { choixMesure, setRuneMetric } from './hooks/useRuneMetric';
import { setChoixLangue, useTraduction } from './hooks/useLangue';
import { LANGUES, NOM_LANGUE } from './i18n';
import type { DeckInitial } from './hooks/useSpeedTune';
import type { SiegeTab } from './pages/SiegePage';
import { DIALOGUES, PAGES } from './pages/chargeurs';
import { composantALaDemande, dialogueALaDemande } from './components/composantALaDemande';
import { ongletBotValide, type OngletBot } from './lib/botDiscord';
import { sectionParametresValide, type SectionParametres } from './lib/sectionsParametres';
import OptimizerImportRapport from './components/outils/OptimizerImportRapport';
import AccountImportControl from './components/AccountImportControl';
import SettingsMenu from './components/SettingsMenu';
import Sidebar, {
  LARGEUR_SIDEBAR,
  LARGEUR_SIDEBAR_RETRACTEE,
  SidebarGroupe,
  SidebarLien,
  SidebarSection,
  useSidebarRetractee,
} from './components/Sidebar';
import MobileTabs, { OngletMobile } from './components/MobileTabs';
import MobileNavSheet from './components/MobileNavSheet';
import TopBar from './components/TopBar';
import SidebarCompte, { SidebarParametres } from './components/SidebarCompte';
import SidebarSearch, { CibleNav } from './components/SidebarSearch';
import MobileNotice from './components/MobileNotice';
import { loadAccount, saveAccount } from './lib/accountStore';
import {
  CLES_SESSION,
  compteDeSession,
  composerSession,
  ecrireSession,
  empreinteTravail,
  lireSession,
  nomFichierSession,
  Session,
  travailNonSauvegarde,
} from './lib/session';
import { photoOptimizer, restaurerOptimizer } from './lib/sessionOptimizer';
import { sessionChargee } from './lib/chargementSession';
import {
  dialogueMasque,
  lireTravail,
  persistenceEnabled,
  purgeDonneesConservees,
  setDialogueMasque,
  persistenceChoisie,
  setPersistence,
  storageAvailable,
} from './hooks/usePersistence';
import { ConfirmDialog, KeepAccountDialog, Modale } from './ui/Dialogs';
import { useEquipesEnregistrees } from './hooks/useEquipesEnregistrees';
import type { DemandeEquipeOptimizer } from './lib/importEquipesEnregistrees';
import type { ContexteSourcesEquipes } from './lib/sourcesEquipesEnregistrees';
import { indexerInventaire } from './lib/equipesEnregistrees';
import { FournisseurNotification, useNotifier } from './ui/Notification';
import { Bouton, DeuxVolets } from './ui';
import VoletEcran from './components/VoletEcran';
import { useMediaQuery } from './hooks/useMediaQuery';
import {
  activer as activerVolet,
  basculerPartage,
  basculerVerrou,
  CLE_ECRAN_PARTAGE,
  Cote,
  coteVide,
  EtatVolets,
  ETAT_VOLETS_INITIAL,
  fermer as fermerVolet,
  inverser as inverserVolets,
  largeurMinVolet,
  naviguer as naviguerVolets,
  oppose,
  ouvrirACote,
  PageVolet,
  seuilPartage,
  Transition,
} from './lib/volets';
import { useSessionEnCours } from './hooks/useSessionEnCours';
import MiseAJourBureau from './components/MiseAJourBureau';
import MiseAJourPlugin from './components/MiseAJourPlugin';
import SuiviSwex from './components/SuiviSwex';
import { DirectSwexContext, useCompteDirect } from './hooks/useCompteDirect';
import ChangementCompteDialog from './components/ChangementCompteDialog';
import { GardeChangementCompte } from './hooks/useEtatSwex';
import { estApplication, estBureau, messageEchecChargement, messageEchecSession, selonSupport, sessionBureau, swex, type EchecSession } from './lib/bureau';
import {
  COULEUR_SECTION,
  COULEUR_RTA_SUB,
  COULEUR_SIEGE_SUB,
  COULEUR_ARENE_SUB,
  COULEUR_COMPTE_SUB,
} from './data/couleursSection';
import { ArtifactDetail, CraftLine, Monster, RelicDetail, RuneDetail } from './types';
import { useMonsters } from './hooks/useMonsters';
import { useCustomMonsters } from './hooks/useCustomMonsters';
import { useGestionnaire } from './hooks/useStable';
import { useRtaState } from './hooks/useRtaState';
import { EquipesAreneContext, useEquipesArene, useSiegeState, type CoteArene } from './hooks/useSiegeState';
import { useRunesDimension } from './hooks/useRunesDimension';
import { useSiegeRecos } from './hooks/useSiegeRecos';
import { remonterEnHaut } from './hooks/useScrollBloque';
import { useOptimizerState } from './hooks/useOptimizerState';
import { avecNavigationImportOptimizer } from './lib/actionImportOptimizer';
import type { RapportImportOptimizer } from './lib/importEquipes';
import { useOptimizerLists } from './hooks/useOptimizerLists';
import { ExclusionSourceData } from './lib/optimizerExclusion';
import { reverifierStockageOptimizer, type EquipeOptimizer, type StockageOptimizer } from './lib/optimizerMemberStorage';
import { acquerirIdentitesMembres } from './lib/optimizerRattachement';
import { collectOwnedBuilds, collectOwnedTeams, countCopiesByCom2us } from './lib/ownedBuilds';
import {
  BoxMonster,
  parseAccountJson,
  parseAccountExportDate,
  parseAccountWizardName,
  parseAccountSource,
  parseSiegeDefense,
  parseSiegeOffense,
  parseArenaDecks,
  parseDecksEnregistres,
  type DeckArene,
  type DeckEnregistreImporte,
  parseDimensionRunes,
  parseAccountBox,
  parseAccountInventory,
  parseUsedRuneIdsParPerimetre,
  parseRuneMarkerLabels,
  parseWizardId,
  RunesUtilisees,
  runesUtiliseesVides,
} from './lib/importAccount';
import {
  mapRtaItems,
  mapSiegeTeams,
  mapBoxMonsters,
  BoxItem,
  equipesAreneClassique,
  equipesDimension,
  pageIncomplete,
  planExportSuivi,
  type PageRattrapable,
} from './lib/applyAccount';
import { photographierMemoire, reinitialiserSticky, useStickyState } from './hooks/useStickyState';
import { PREFIXE_SPEED_TUNE } from './hooks/useSpeedTune';
import { VUES_INVENTAIRE, hashVue, vueParDefaut, vueValide, type CleNavigation } from './lib/accountViews';
import { LIEN_DISCORD, NOM_APP } from './marque';
import { CLASSE_NOM, SymboleLogo } from './components/Logo';
import { LogoDiscord } from './components/IconesSystemes';

// Les pages, chargées à la demande (src/pages/chargeurs.ts).
const HomePage = composantALaDemande(PAGES.accueil, (m) => m.default);
const BestiaryPage = composantALaDemande(PAGES.bestiaire, (m) => m.default);
const RtaPage = composantALaDemande(PAGES.rta, (m) => m.default);
const SiegePage = composantALaDemande(PAGES.siege, (m) => m.default);
const ArenePage = composantALaDemande(PAGES.arene, (m) => m.default);
const RunesDimensionPage = composantALaDemande(PAGES.arene, (m) => m.RunesDimensionPage);
const AccountPage = composantALaDemande(PAGES.compte, (m) => m.default);
const ObjectifsSection = composantALaDemande(PAGES.objectifs, (m) => m.default);
const EquipesSection = composantALaDemande(PAGES.equipes, (m) => m.default);
const OutilsPage = composantALaDemande(PAGES.outils, (m) => m.default);
const MechanicsPage = composantALaDemande(PAGES.mecaniques, (m) => m.default);
const ReleasesPage = composantALaDemande(PAGES.nouveautes, (m) => m.default);
const TelechargerPage = composantALaDemande(PAGES.telecharger, (m) => m.default);
const BotDiscordPage = composantALaDemande(PAGES.botDiscord, (m) => m.default);
const SwExporterPage = composantALaDemande(PAGES.swExporter, (m) => m.default);
const SettingsPage = composantALaDemande(PAGES.parametres, (m) => m.default);
const SpeedTuneModale = dialogueALaDemande(DIALOGUES.speedTune, (m) => m.default);

// Adresses affichées telles quelles dans le pied de page, dans toutes les langues.
const SITE_SWARFARM = 'swarfarm.com';
const SITE_GITHUB = 'github.com/tototriou';

// Pages dont les actions et les filtres passent dans le panneau mobile
// (`MobileSheet`), ouvert par le bouton « Options » au-dessus de la barre
// d'onglets.
// ⚠️ **L'OPTIMISEUR y est revenu** — Réglages avancés et Exclusion de runes
// SEULS (voir OptimizerSection.tsx), pas l'écran entier : Monstre &
// équipement, Critères de recherche et Résultats restent dans la page, qui
// n'est donc jamais vide au-dessus du bouton. Réglages avancés/Exclusion de
// runes, eux, sont des réglages secondaires consultés une fois puis oubliés
// — exactement le profil qui gagne à sortir du défilement principal.
// ⚠️ Même chose pour Accueil, Mécaniques, Nouveautés et Paramètres : aucune
// action à y loger. Leur ouvrir un panneau vide serait pire que ne rien
// proposer — c'est la règle qui décide de l'appartenance à cette liste.
const PAGES_AVEC_MENU = new Set<Route>(['rta', 'siege', 'arene', 'arene-dimensionnelle', 'bestiary', 'compte', 'outils']);

// La page d'une adresse porte-t-elle un panneau d'actions au format téléphone ?
// Au téléphone, pour la page affichée ; en écran partagé, pour celle de chaque
// volet étroit.
function aPanneau(n: ReturnType<typeof parseHash>): boolean {
  return (
    PAGES_AVEC_MENU.has(n.route) &&
    // ⚠️ Le panneau de RTA porte les actions de SA prépa (sauvegarder, exporter,
    // catégories, tout effacer) : aucune n'a de sens en consultant celle d'un
    // ami, où l'on ne modifie rien.
    (n.route !== 'rta' || n.rtaSub === 'prepa') &&
    // ⚠️ La vue LUE, pas celle de l'adresse : `#/compte/equipes` n'en porte
    // aucune et s'ouvre pourtant sur la liste.
    (n.route !== 'compte' ||
      n.accountSub === 'monstres' ||
      ['liste', 'optimisation'].includes(vueValide(n.accountSub, n.accountView))) &&
    // ⚠️ Un seul outil aujourd'hui (Optimizer), mais la vérification
    // reste écrite : un futur outil sans réglages avancés n'hériterait pas
    // du bouton par accident (même raison que la garde ci-dessus sur
    // « Mon compte »).
    (n.route !== 'outils' || n.toolSub === 'optimizer') &&
    // Les statistiques du siège n'ont aucune action de page.
    (n.route !== 'siege' || n.siegeTab !== 'stats')
  );
}

type Route =
  | 'home'
  | 'bestiary'
  | 'rta'
  | 'siege'
  | 'arene'
  | 'arene-dimensionnelle'
  | 'mecaniques'
  | 'compte'
  | 'outils'
  | 'releases'
  | 'telecharger'
  | 'bot-discord'
  | 'sw-exporter'
  | 'parametres';
export type AccountSub = 'monstres' | 'runes' | 'artefacts' | 'objectifs' | 'equipes';

// Sous-sections de RTA. `prepa` = la sienne (tout l'écran historique), `ami` =
// celle de quelqu'un d'autre, en lecture.
//
// ⚠️ **Dans l'URL, pas dans un état local.** La consultation d'une prépa d'ami
// était un panneau ouvert par un bouton, posé AU-DESSUS de sa propre prépa :
// rien n'y menait, rien ne s'y liait, et l'écran doublait de longueur sans
// prévenir. Elle devient une destination — `#/rta/ami`.
export type RtaSub = 'prepa' | 'ami';

// Vue à l'intérieur d'un inventaire — troisième niveau de navigation.
//
// ⚠️ **Dans l'URL, pas dans un état local.** Elles y vivaient
// (`useStickyState('runes.view')`), ce qui les rendait impossibles à mettre dans
// la barre latérale : rien n'aurait dit laquelle est active, et un lien direct
// vers « Courbes » n'existait pas. Le hash devient `#/compte/runes/courbes`.
export type AccountView =
  | 'resume'
  | 'liste'
  | 'courbes'
  | 'comparaison'
  | 'optimisation'
  | 'meules'
  | 'gemmes'
  // Les vues des Objectifs : le détail de chaque inventaire, les monstres, et
  // le réglage.
  | 'runes'
  | 'artefacts'
  | 'monstres'
  | 'reglage';
export type ToolSub = 'optimizer' | 'speed-tuning';
// Les onglets de l'Arène et de l'arène dimensionnelle : un côté d'équipes, ou
// les runes de l'arène dimensionnelle.
export type OngletArene = CoteArene | 'dimension-runes';
// Le côté d'équipes d'un onglet (celui des runes n'en a pas : la défense).
const coteDe = (onglet: OngletArene): CoteArene => (onglet === 'dimension-runes' ? 'dimension-defense' : onglet);

// Route + sous-route de siège (offense/défense) + sous-section « Mon compte »
// + sous-section « Outils » déduites du hash.
// ⚠️ Exportée, et le hash en paramètre : c'est ce qui la rend testable seule
// (tests/navigation-adresses.test.ts, docs/02-app/transverse/ § Adresses).
export function parseHash(hash: string = window.location.hash): {
  route: Route;
  rtaSub: RtaSub;
  siegeTab: SiegeTab;
  areneTab: OngletArene;
  accountSub: AccountSub;
  accountView: AccountView;
  toolSub: ToolSub;
  ongletBot: OngletBot;
  // `null` : `#/parametres` sans section — Général au bureau, la liste des
  // sections au téléphone.
  sectionParametres: SectionParametres | null;
} {
  const h = hash.replace(/^#\/?/, '');
  const base = {
    rtaSub: 'prepa' as RtaSub,
    siegeTab: 'defense' as SiegeTab,
    areneTab: 'defense' as OngletArene,
    accountSub: 'monstres' as AccountSub,
    accountView: 'resume' as AccountView,
    toolSub: 'optimizer' as ToolSub,
    ongletBot: 'installation' as OngletBot,
    sectionParametres: null as SectionParametres | null,
  };
  if (h === 'rta' || h.startsWith('rta/')) {
    const [, sub] = h.split('/');
    return { route: 'rta', ...base, rtaSub: sub === 'ami' ? 'ami' : 'prepa' };
  }
  if (h === 'bestiary') return { route: 'bestiary', ...base };
  // `#/arene` mène à la défense, comme `#/siege`.
  if (h === 'arene' || h.startsWith('arene/')) {
    const areneTab: CoteArene = h === 'arene/offense' ? 'offense' : h === 'arene/interserveur' ? 'interserveur' : 'defense';
    return { route: 'arene', ...base, areneTab };
  }
  // `#/arene-dimensionnelle` mène à la défense, comme `#/arene`.
  if (h === 'arene-dimensionnelle' || h.startsWith('arene-dimensionnelle/')) {
    const areneTab: OngletArene =
      h === 'arene-dimensionnelle/offense'
        ? 'dimension-offense'
        : h === 'arene-dimensionnelle/runes'
          ? 'dimension-runes'
          : 'dimension-defense';
    return { route: 'arene-dimensionnelle', ...base, areneTab };
  }
  if (h === 'compte' || h.startsWith('compte/')) {
    // `compte/runes/courbes` → sous-section « runes », vue « courbes ».
    const [, sub, vue] = h.split('/');
    const accountSub: AccountSub =
      sub === 'runes' || sub === 'artefacts' || sub === 'objectifs' || sub === 'equipes' ? sub : 'monstres';
    return {
      route: 'compte',
      rtaSub: 'prepa',
      siegeTab: 'defense',
      areneTab: 'defense',
      accountSub,
      // ⚠️ Défaut « resume » : on arrive sur l'état du stock, pas sur 2 000
      // tuiles. C'était déjà le défaut des onglets internes.
      accountView: (vue as AccountView) || 'resume',
      toolSub: 'optimizer',
      ongletBot: 'installation',
      sectionParametres: null,
    };
  }
  if (h === 'outils' || h.startsWith('outils/')) {
    const [, sub] = h.split('/');
    const toolSub: ToolSub = sub === 'speed-tuning' ? 'speed-tuning' : 'optimizer';
    return { route: 'outils', ...base, toolSub };
  }
  if (h === 'mecaniques') return { route: 'mecaniques', ...base };
  if (h === 'releases') return { route: 'releases', ...base };
  // Site seulement : dans une application (bureau ou Android), on a
  // déjà l'app — l'adresse retombe sur l'accueil.
  if (h === 'telecharger' && !estApplication()) return { route: 'telecharger', ...base };
  // `#/bot-discord` mène à l'installation ; un onglet inconnu aussi.
  if (h === 'bot-discord' || h.startsWith('bot-discord/')) {
    const [, onglet] = h.split('/');
    return { route: 'bot-discord', ...base, ongletBot: ongletBotValide(onglet) };
  }
  if (h === 'sw-exporter') return { route: 'sw-exporter', ...base };
  // `#/parametres` : aucune section choisie (voir `sectionParametres`) ; une
  // section inconnue mène à « Général ».
  if (h === 'parametres' || h.startsWith('parametres/')) {
    const [, section] = h.split('/');
    return { route: 'parametres', ...base, sectionParametres: section ? sectionParametresValide(section) : null };
  }
  if (h === 'siege' || h.startsWith('siege/')) {
    const siegeTab: SiegeTab =
      h === 'siege/offense'
        ? 'offense'
        : h === 'siege/recommandations'
          ? 'recos'
          : h === 'siege/statistiques'
            ? 'stats'
            : 'defense';
    return { route: 'siege', ...base, siegeTab };
  }
  return { route: 'home', ...base };
}

// Deux adresses mènent-elles au même écran ? (`#/siege` et `#/siege/defense`.)
// L'écran partagé s'en sert pour ne jamais ouvrir une page deux fois.
export function memePage(a: string, b: string): boolean {
  return JSON.stringify(parseHash(a)) === JSON.stringify(parseHash(b));
}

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

// ⚠️ La notification « … · Annuler » enveloppe toute
// l'app : un geste qui se défait peut venir de n'importe quel écran. Posée
// AU-DESSUS d'`Application`, qui notifie elle aussi (« Session enregistrée »).
export default function App() {
  return (
    <FournisseurNotification>
      <Application />
    </FournisseurNotification>
  );
}

function Application() {
  // Les textes de l'interface dans la langue affichée ; `nomNav` nomme une
  // destination de la navigation par sa clé.
  const textes = useTraduction();
  const nomNav = (c: CleNavigation) => textes.navigation[c];
  const data = useMonsters();
  const custom = useCustomMonsters();

  // États remontés ici pour qu'un import unique alimente toutes les pages à la
  // fois (page courante affichée + les autres en arrière-plan).
  const rta = useRtaState();
  const siegeDef = useSiegeState('defense');
  const siegeOff = useSiegeState('offense');
  const areneDef = useEquipesArene('defense');
  const areneOff = useEquipesArene('offense');
  const areneInter = useEquipesArene('interserveur');
  const areneDimDef = useEquipesArene('dimension-defense');
  const areneDimOff = useEquipesArene('dimension-offense');
  const runesDimension = useRunesDimension();
  // Pour le speed tuning, où qu'il s'ouvre (voir EquipesAreneContext).
  const equipesArene = useMemo(
    () => ({
      defense: areneDef.state.teams,
      offense: areneOff.state.teams,
      interserveur: areneInter.state.teams,
      'dimension-defense': areneDimDef.state.teams,
      'dimension-offense': areneDimOff.state.teams,
    }),
    [areneDef.state.teams, areneOff.state.teams, areneInter.state.teams, areneDimDef.state.teams, areneDimOff.state.teams]
  );
  const recos = useSiegeRecos();
  // Listes de travail de l'Optimizer — SÉPARÉES de `useOptimizerState`,
  // voir useOptimizerLists.ts : c'est la seule part de l'écran Optimizer qui
  // persiste sur disque.
  const optimizerLists = useOptimizerLists();
  const stockageAvantImportRef = useRef<StockageOptimizer | null>(null);
  const compteReimporteRef = useRef<{ box: BoxItem[]; runes: RuneDetail[] } | null>(null);

  // Compte (box + inventaire runes/artéfacts). En mémoire, et **conservé sur
  // l'appareil** si l'utilisateur l'a demandé dans le menu ⚙ (voir
  // docs/02-app/transverse/).
  const [box, setBox] = useState<BoxItem[]>([]);
  const [runes, setRunes] = useState<RuneDetail[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactDetail[]>([]);
  const [relics, setRelics] = useState<RelicDetail[]>([]);
  const [crafts, setCrafts] = useState<CraftLine[]>([]);
  // Runes UTILISÉES, par périmètre (posées sur un monstre d'un deck ou en RTA —
  // voir `parseUsedRuneIdsParPerimetre`). ⚠️ Instancié ICI, comme le reste du
  // compte : les decks ne vivent que dans l'export brut, cette liste est la
  // seule trace qu'il en reste une fois l'import terminé.
  const [usedRuneIds, setUsedRuneIds] = useState<RunesUtilisees>(runesUtiliseesVides);
  // Occupation par rid de relique (nombre d'unités portant chaque pièce) —
  // même raison de stockage que `usedRuneIds` : calculée à l'import, l'export
  // brut n'est jamais conservé.
  const [relicUsageById, setRelicUsageById] = useState<Record<number, number>>({});
  // Libellés des marqueurs de runes (`parseRuneMarkerLabels`) — même raison :
  // `markers` ne vit que dans l'export brut.
  const [runeMarkerLabels, setRuneMarkerLabels] = useState<Record<number, string>>({});
  // Les decks d'arène, sources de « Mes équipes ». `null` : pas lus (compte
  // conservé avant ce champ) — distinct d'un compte qui n'en a aucun.
  const [arenaDecks, setArenaDecks] = useState<DeckArene[] | null>(null);
  const [decksEnregistres, setDecksEnregistres] = useState<DeckEnregistreImporte[] | null>(null);
  // « Mes équipes » : ici, comme les listes de l'Optimizer, pour que la page
  // et l'Optimizer partagent les mêmes équipes et que la session les emporte.
  const equipesEnregistrees = useEquipesEnregistrees();

  // Un nouveau compte importé (`appliquerImport`, `setBox` avec une NOUVELLE
  // référence) rend obsolètes les « Critères de recherche »/« Combinaisons
  // trouvées » de l'Optimizer — autre monstre possible, autre pool de runes.
  // ⚠️ Ici, dans App.tsx (jamais démonté), pas dans OptimizerSection.tsx
  // (démontée à chaque changement d'onglet — voir son commentaire de tête) :
  // importer un compte pendant qu'on est sur un AUTRE onglet doit quand même
  // vider l'Optimizer, pas seulement quand on l'a sous les yeux au moment de
  // l'import. Ignore la toute première exécution (montage) : `box` n'a pas
  // encore de valeur « précédente » à comparer, et l'Optimizer démarre de
  // toute façon déjà vide.
  const boxMountedRef = useRef(false);
  // ⚠️ `boxMountedRef` ne protège QUE
  // le tout premier rendu (`box` encore à `[]`) — la RELECTURE du compte
  // conservé (voir l'effet d'hydratation plus bas, `setBox`/`setRunes` dans
  // le `.then()` de `loadAccount()`) arrive forcément APRÈS ce premier rendu,
  // donc APRÈS que `boxMountedRef.current` soit déjà passé à `true` : sans
  // autre garde, cet effet la prendrait pour un VRAI réimport. À CHAQUE
  // rechargement de page avec un compte conservé, `resetSearch()` + la
  // revérification des listes de travail se déclencheraient alors à tort, avec
  // le message « … dans le compte réimporté » alors qu'aucun réimport n'a
  // eu lieu. L'acquisition des identités au chargement est traitée séparément.
  // `hydrationJustAppliedRef` : posé au moment précis où l'effet d'hydratation
  // écrit `box`/`runes` depuis le stockage, consommé ICI — seule cette
  // écriture-là doit être ignorée, un VRAI réimport (même juste après) continue
  // de tout redéclencher normalement.
  const hydrationJustAppliedRef = useRef(false);
  useEffect(() => {
    if (!boxMountedRef.current) {
      boxMountedRef.current = true;
      return;
    }
    if (hydrationJustAppliedRef.current) {
      hydrationJustAppliedRef.current = false;
      return;
    }

    // À chaque réimport, rattacher les membres par leur espèce connue,
    // conserver les instantanés des builds et annoncer chaque déplacement
    // ainsi que les runes disparues dans le message d'import.
    if (optimizerLists.members.length > 0 || optimizerLists.validated.length > 0 || optimizerLists.memories.size > 0 || optimizerLists.teams.length > 0) {
      const monsterById = new Map<string, Monster>();
      for (const mon of allMonsters) monsterById.set(String(mon.id), mon);
      const data: ExclusionSourceData = {
        box,
        rtaEntries: rta.state.entries,
        siegeDefenseTeams: siegeDef.state.teams,
        siegeOffenseTeams: siegeOff.state.teams,
        monsterById,
      };
      // La garde du compte vide porte sur les données Box/runes ; elle reste
      // valable au second montage de StrictMode et pendant l'hydratation.
      const runeIds = new Set(runes.map((r) => r.id));
      const resultat = reverifierStockageOptimizer(stockageAvantImportRef.current ?? optimizerLists, data, runeIds, textes, new Set(artifacts.map(a => a.id)));
      stockageAvantImportRef.current = null;
      if (resultat.rapport.compteVide) return;
      compteReimporteRef.current = { box, runes };
      if (resultat.stockage !== optimizerLists) optimizerLists.replaceAfterRevalidation(resultat.stockage);
      optimizer.appliquerReverificationMembres(resultat.stockage, resultat.rapport, data, runeIds);
      if (resultat.rapport.messages.length > 0) {
        setImportMsg((prev) => ({
          ok: prev?.ok ?? true,
          text:
            `${prev?.text ?? ''} ⚠️ ${resultat.rapport.messages.join(' ')}`,
        }));
      }
    } else {
      stockageAvantImportRef.current = null;
      compteReimporteRef.current = { box, runes };
      optimizer.resetSearch('compte');
    }
  }, [box, runes, artifacts]);

  // Identité du DERNIER compte importé cette session (`wizard_id`, voir
  // parseWizardId) — comparée dans `appliquerImport` pour réinitialiser
  // l'exclusion manuelle de runes de l'Optimizer UNIQUEMENT sur un compte
  // réellement différent, jamais sur un simple réexport (même wizard_id,
  // seule la date d'export change). `null` : rien d'importé pour l'instant
  // cette session (ne couvre pas un compte hydraté depuis le stockage local
  // d'une session précédente — non persisté, cf. `appliquerImport`).
  const wizardIdRef = useRef<number | null>(null);

  // Box telle que sortie de l'extracteur, avant résolution en monstres. C'est
  // ELLE qu'on enregistre : un `BoxItem` embarque l'objet `Monster` et figerait
  // la correspondance com2usId → monstre au moment de l'import.
  const rawBoxRef = useRef<BoxMonster[]>([]);

  // Vrai tant qu'on relit le compte conservé. ⚠️ Sans cet état, l'accueil
  // afficherait « ton compte n'est pas chargé » pendant les quelques dizaines de
  // millisecondes de lecture, puis tout apparaîtrait : on croit à une perte de
  // données, puis à un miracle.
  // Une session chargée à ce démarrage porte son compte : il se relit aussi
  // conservation refusée (src/lib/chargementSession.ts).
  const [accountHydrating, setAccountHydrating] = useState(
    () => sessionChargee() !== null || (persistenceEnabled() && storageAvailable())
  );
  // Un import manuel pendant l'hydratation doit gagner : la lecture en cours ne
  // doit pas écraser le fichier que l'utilisateur vient de déposer.
  const importedManuallyRef = useRef(false);

  // Date de l'EXPORT chargé (`tvalue`), affichée dans le menu ⚙. Vaut aussi pour
  // un compte simplement en mémoire : elle dit l'âge des DONNÉES, pas celui de
  // l'enregistrement.
  const [accountExportedAt, setAccountExportedAt] = useState<number | null>(null);

  // Nom du joueur dont le compte est chargé (`wizard_info.wizard_name`).
  // ⚠️ On peut jongler entre plusieurs exports — le sien, celui d'un ami dont
  // on compare les runes — et rien ne disait lequel était affiché.
  const [accountName, setAccountName] = useState<string | null>(null);

  const [{ route, rtaSub, siegeTab, areneTab, accountSub, accountView, toolSub, ongletBot, sectionParametres }, setNav] = useState(parseHash);

  // Écran d'où l'on vient, pour que le bouton ⚙ RAMÈNE là où on était.
  //
  // ⚠️ Un lien seul ne permettait pas de sortir des paramètres : on y entrait
  // sans pouvoir en revenir autrement qu'en choisissant une autre destination.
  // Le bouton bascule donc — il ouvre, puis il referme.
  //
  // ⚠️ Une `ref` et non un état : sa mise à jour ne doit RIEN redessiner, et
  // elle se fait dans l'effet de navigation lui-même.
  const avantParametres = useRef<string>('#/');
  // Hash courant, tenu à jour par l'effet de navigation : c'est LUI qu'on
  // mémorise en entrant dans les paramètres, pas `window.location.hash`, qui
  // porte déjà la destination au moment où l'événement arrive.
  const hashCourant = useRef<string>(window.location.hash || '#/');

  // Écran partagé, au bureau (src/lib/volets.ts). ⚠️ L'adresse reste celle du
  // volet ACTIF : `route` et ses sous-routes décrivent donc toujours la page de
  // ce volet, et toute la navigation existante va à lui sans le savoir. L'état
  // ne tient que l'AUTRE volet, le côté actif, le verrou et la largeur.
  const [volets, setVolets] = useStickyState<EtatVolets>(CLE_ECRAN_PARTAGE, ETAT_VOLETS_INITIAL);
  // Le corps de chaque volet, qui défile seul : remis en haut quand sa page change.
  const corpsVolets = useRef<Record<Cote, HTMLDivElement | null>>({ gauche: null, droite: null });
  // Lus par l'écouteur de navigation, abonné une fois par route : sans ces
  // références il lirait l'état du rendu où il s'est abonné.
  const voletsRef = useRef(volets);
  const filCourant = useRef<string[]>([]);
  const voletsAffiches = useRef(false);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [askKeep, setAskKeep] = useState(false);
  // Fichier déposé, en attente de confirmation de remplacement.
  const [importEnAttente, setImportEnAttente] = useState<string | null>(null);
  // Confirmations à l'écran : purge globale (⚙), et refus de conservation alors
  // qu'on conservait déjà (la valeur portée est « ne plus me montrer »).
  const [purgeGlobale, setPurgeGlobale] = useState(false);

  // La session en cours (application de bureau), « Session enregistrée », et
  // le message d'une écriture qui a échoué.
  const sessionEnCours = useSessionEnCours();
  const notifier = useNotifier();
  const [echecSession, setEchecSession] = useState<EchecSession | null>(null);

  // Panneau d'actions de la page, sous `lg`. ⚠️ L'état vit ICI parce que le
  // bouton (barre d'onglets) et le contenu (la page) sont deux sous-arbres
  // distincts : seul leur ancêtre commun peut les relier.
  const [menuPageOuvert, setMenuPageOuvert] = useState(false);
  // Monstre de l'Optimizer dont la ligne est sortie de l'écran (téléphone).
  const [monstreOptions, setMonstreOptions] = useState<Monster | null>(null);

  // Navigation de second niveau sur téléphone : le TITRE de la section dont on
  // choisit la sous-section, `null` si le panneau est fermé (voir
  // MobileNavSheet). ⚠️ Même raison que ci-dessus : le déclencheur est dans la
  // barre d'onglets, le contenu vient des sections — seul leur ancêtre commun
  // peut les relier.
  const [navMobileOuverte, setNavMobileOuverte] = useState<string | null>(null);

  // ⚠️ La page ne suffit pas à décider si le bouton « Options » s'affiche : sur
  // « Mon compte », seules les vues qui étalent une GRILLE de tuiles y gagnent —
  // la Liste et l'Optimisation. Le résumé et la comparaison n'ont pas de quoi
  // remplir la place, et les courbes se réduiraient à un graphe et deux réglages.
  // ⚠️ Les COURBES en sont exclues, alors qu'elles ont des filtres. Descendus
  // dans le tiroir, ils laissaient un écran qui ne porte plus qu'un graphe et
  // deux réglages : la page paraît vide, et le bouton flottant annonce un
  // contenu qu'on ne devine pas. La Liste et l'Optimisation, elles, ont des
  // milliers de tuiles à montrer — chaque rangée de filtre leur prend un écran de
  // résultats. **Avoir des filtres ne suffit donc pas : il faut aussi que la page
  // ait de quoi remplir la place qu'ils libèrent.**
  const pageAPanneau = aPanneau({ route, rtaSub, siegeTab, areneTab, accountSub, accountView, toolSub, ongletBot, sectionParametres });

  // Écran partagé : le panneau d'actions d'un volet ÉTROIT, qui a pris la mise
  // en page de téléphone de sa page (voir VoletEcran). Un par volet : celui du
  // volet ouvert, ou `null`.
  const [menuVolet, setMenuVolet] = useState<Cote | null>(null);
  // Les gestes de chaque panneau, d'identité fixe : les pages les reçoivent.
  const gestesMenu = useMemo(() => ({
    page: { ouvrir: () => setMenuPageOuvert(true), fermer: () => setMenuPageOuvert(false) },
    gauche: { ouvrir: () => setMenuVolet('gauche'), fermer: () => setMenuVolet(null) },
    droite: { ouvrir: () => setMenuVolet('droite'), fermer: () => setMenuVolet(null) },
  }), []);

  // Le panneau se referme à chaque changement d'écran : ses actions portent sur
  // celui qu'on vient de quitter. ⚠️ `accountSub`/`accountView`/`siegeTab`/
  // `toolSub` en font partie — ce sont des écrans à part entière, avec chacun
  // ses filtres, et rester ouvert sur ceux du précédent afficherait des
  // contrôles sans rapport.
  useEffect(() => {
    setMenuPageOuvert(false);
    setMenuVolet(null);
  }, [route, accountSub, accountView, siegeTab, toolSub]);

  // ⚠️ Le panneau de NAVIGATION se referme aux mêmes changements. Il se ferme
  // déjà au clic sur une destination (voir MobileNavSheet), mais pas quand la
  // page change autrement — retour arrière du navigateur, lien depuis l'accueil,
  // recherche de navigation. Il serait alors resté ouvert par-dessus l'écran
  // qu'on vient d'atteindre.
  useEffect(
    () => setNavMobileOuverte(null),
    [route, accountSub, accountView, siegeTab]
  );

  // Repli de la barre latérale. Vit ici et non dans `Sidebar` : le CONTENU doit
  // décaler sa marge en même temps, sinon la barre se replie sur une colonne de
  // vide.
  const [sidebarRetractee, setSidebarRetractee] = useSidebarRetractee();
  const [purgeApresRefus, setPurgeApresRefus] = useState<boolean | null>(null);


  // Monstres officiels + monstres créés à la main (RTA & Siège).
  const allMonsters = useMemo(
    () => [...data.monsters, ...custom.customMonsters],
    [data.monsters, custom.customMonsters]
  );

  const optimizerData = useMemo<ExclusionSourceData>(() => ({ box,
    rtaEntries: rta.state.entries, siegeDefenseTeams: siegeDef.state.teams,
    siegeOffenseTeams: siegeOff.state.teams,
    monsterById: new Map(allMonsters.map(mon => [String(mon.id), mon])),
  }), [box, rta.state.entries, siegeDef.state.teams, siegeOff.state.teams, allMonsters]);
  const optimizerRuneIds = useMemo(() => new Set(runes.map(r => r.id)), [runes]);
  const optimizer = useOptimizerState({ lists: optimizerLists, data: optimizerData, runeIds: optimizerRuneIds,
    reverificationEnAttente: () => stockageAvantImportRef.current !== null });
  const [rapportExportOptimizer, setRapportExportOptimizer] = useState<RapportImportOptimizer | null>(null);
  // ⚠️ D'identité fixe (`useGestionnaire`), comme tout geste donné à une page :
  // une recherche en cours change `optimizer` sans cesse, et redessinerait la
  // page ouverte à chaque pas.
  const importerEquipeFlottant = useGestionnaire(avecNavigationImportOptimizer(optimizer.importerEquipe, () => {
    window.location.hash = '#/outils/optimizer';
  }));
  // Le point d'entrée possède le rapport, même si une modale couvre l'Optimizer.
  const importerEquipe = useGestionnaire(avecNavigationImportOptimizer(optimizer.importerEquipe, () => {
    window.location.hash = '#/outils/optimizer';
  }, setRapportExportOptimizer));
  useEffect(() => {
    // L'hydratation du compte conservé acquiert les identités historiques.
    // Un réimport a déjà acquis ses identités avant le remplacement du compte.
    if (!box.length && !runes.length || stockageAvantImportRef.current
      || compteReimporteRef.current?.box === box && compteReimporteRef.current.runes === runes) return;
    const acquis = acquerirIdentitesMembres(optimizerLists, optimizerData);
    if (acquis !== optimizerLists) optimizerLists.replaceAfterRevalidation(acquis);
  }, [optimizerData, optimizerLists, box, runes]);

  // Index com2usId → monstre, pour mapper les unités d'un export de compte.
  const monsterByCom2us = useMemo(() => {
    const m = new Map<number, Monster>();
    for (const mon of allMonsters) if (mon.com2usId != null) m.set(mon.com2usId, mon);
    return m;
  }, [allMonsters]);

  // Application de bureau : le compte EN DIRECT, lu dans le fichier live du
  // plugin SWEX. Donné à « Mon compte » seulement, interrupteur activé ; le
  // compte de l'app ne change qu'à « Mettre à jour » (page SW Exporter), qui
  // l'applique comme un nouvel export du dossier SWEX.
  const { direct, enDirect } = useCompteDirect(monsterByCom2us, rafraichirCompte);

  // « Mes équipes » : ses sources, l'inventaire de comparaison et les listes
  // de l'Optimizer pour l'aller-retour (docs/02-app/compte/feat-equipes.md).
  const compteCharge = box.length > 0 || runes.length > 0;
  const contexteEquipes = useMemo<ContexteSourcesEquipes>(() => ({ box,
    siegeDefenseTeams: siegeDef.state.teams, siegeOffenseTeams: siegeOff.state.teams, rta: rta.state, arenaDecks, decksEnregistres, compte: compteCharge,
    monsterById: optimizerData.monsterById, monsterByCom2us }),
  [box, siegeDef.state.teams, siegeOff.state.teams, rta.state, arenaDecks, decksEnregistres, compteCharge, optimizerData.monsterById, monsterByCom2us]);
  const inventaireEquipes = useMemo(() => (compteCharge ? indexerInventaire(runes, artifacts, relics) : null),
    [compteCharge, runes, artifacts, relics]);
  const optimizerPourEquipes = useMemo(() => ({ data: optimizerData, stockage: {
    identities: optimizerLists.identities, lists: optimizerLists.lists, members: optimizerLists.members,
    validated: optimizerLists.validated, memories: optimizerLists.memories, teams: optimizerLists.teams,
    listContents: optimizerLists.listContents, rejets: optimizerLists.rejets } }),
  [optimizerData, optimizerLists.identities, optimizerLists.lists, optimizerLists.members, optimizerLists.validated,
    optimizerLists.memories, optimizerLists.teams, optimizerLists.listContents, optimizerLists.rejets]);
  // La fenêtre d'import de l'Optimizer lit aussi les decks de l'export et Mes équipes.
  const importCommunOptimizer = useMemo(() => ({ ctx: contexteEquipes, equipes: equipesEnregistrees.equipes }),
    [contexteEquipes, equipesEnregistrees.equipes]);
  // La première équipe créée ou importée pose la question de conservation,
  // tant qu'elle n'a jamais été tranchée.
  const demanderConservationEquipes = useCallback(() => {
    if (!persistenceChoisie() && storageAvailable()) setAskKeep(true);
  }, []);
  // « Enregistrer dans Mes équipes » depuis une équipe de l'Optimizer : Mes
  // équipes s'ouvre et décide, après sa relecture, de la mise à jour de
  // l'équipe liée ou de la création d'une nouvelle.
  const [demandeOptimizer, setDemandeOptimizer] = useState<DemandeEquipeOptimizer | null>(null);
  const oublierDemandeOptimizer = useCallback(() => setDemandeOptimizer(null), []);
  const enregistrerEquipeOptimizer = useCallback((equipe: EquipeOptimizer) => {
    setDemandeOptimizer({ listId: equipe.listId, equipeId: equipe.id });
    window.location.hash = hashVue('equipes', vueParDefaut('equipes'));
  }, []);

  // ---- PALETTE Ctrl K --------------------------------
  // Ouverte par Ctrl/⌘ K de n'importe où, par le champ de la barre latérale, et
  // au téléphone par la loupe de la barre du haut. Ce qu'elle ouvre (fiche d'un
  // monstre, speed tuning d'une équipe) se monte ICI : on n'y change pas de
  // page. Voir docs/02-app/transverse/ § Palette Ctrl K.
  const [paletteOuverte, setPaletteOuverte] = useState(false);
  const [ficheMonstre, setFicheMonstre] = useState<Monster | null>(null);
  const [speedTuneEquipe, setSpeedTuneEquipe] = useState<DeckInitial | null>(null);
  // « Importer mon compte » depuis la palette : le même choix de fichier que
  // les Paramètres, porté par un champ caché.
  const fichierCompte = useRef<HTMLInputElement>(null);
  const monstreParId = useMemo(() => {
    const m = new Map<string, Monster>();
    for (const mon of allMonsters) m.set(String(mon.id), mon);
    return m;
  }, [allMonsters]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOuverte(true);
      }
      // Ctrl/⌘ S : « Sauvegarder » la session, dans l'app de bureau seulement
      // — le site garde « Enregistrer la page » du navigateur. Une touche
      // tenue ne sauvegarde qu'une fois.
      if (estBureau() && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!e.repeat) sauvegarderSessionRef.current();
      }
      // Ctrl/⌘ O : « Charger… » une session, dans l'app de bureau seulement.
      if (estBureau() && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        if (!e.repeat) chargerSessionRef.current();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Relecture du compte conservé, au démarrage.
  //
  // ⚠️ Attendre `data.monsters` : la box stockée n'est qu'une liste de
  // `com2usId`, elle a besoin de l'index pour redevenir des monstres. Lancer la
  // lecture trop tôt donnerait une box vide, sans erreur.
  useEffect(() => {
    if (!accountHydrating) return;
    // Données de monstres en échec : on abandonne la relecture plutôt que de
    // laisser « Chargement de ton compte… » tourner indéfiniment.
    if (data.loadState === 'error') {
      setAccountHydrating(false);
      return;
    }
    if (allMonsters.length === 0) return;
    let annule = false;
    // Une session chargée à ce démarrage (« Charger… », src/lib/chargementSession.ts)
    // porte son compte : il prime sur IndexedDB, que la conservation soit
    // acceptée ou non — refusée, il n'est que là.
    const chargee = sessionChargee();
    (chargee ? Promise.resolve(chargee.compte) : loadAccount()).then((rec) => {
      if (annule) return;
      // L'utilisateur a déposé un fichier pendant la lecture : son geste prime.
      if (rec && !importedManuallyRef.current) {
        // Consommé par l’effet de revalidation des listes de travail
        // ci-dessus — cette écriture est une RELECTURE, pas un réimport.
        hydrationJustAppliedRef.current = true;
        rawBoxRef.current = rec.box;
        setBox(mapBoxMonsters(rec.box, monsterByCom2us));
        setRunes(rec.runes);
        setArtifacts(rec.artifacts);
        setRelics(rec.relics);
        setCrafts(rec.crafts);
        setUsedRuneIds(rec.usedRuneIds);
        setRelicUsageById(rec.relicUsageById);
        setRuneMarkerLabels(rec.runeMarkerLabels);
        setArenaDecks(rec.arenaDecks ?? null);
        setDecksEnregistres(rec.decksEnregistres ?? null);
        setAccountExportedAt(rec.exportedAt);
        setAccountName(rec.wizardName ?? null);
      }
      setAccountHydrating(false);
    });
    return () => {
      annule = true;
    };
  }, [accountHydrating, allMonsters.length, monsterByCom2us, data.loadState]);

  // Tous les BUILDS connus du joueur : box (équipement porté) + preset RTA +
  // presets de siège. Un monstre a un build par contexte — s'en tenir à la box
  // ferait échouer la confrontation d'un deck de siège pourtant possédé.
  // + les ÉQUIPES réellement composées, pour distinguer « j'ai ces monstres »
  // de « j'ai un deck qui les réunit » (voir siege/recommandations.md).
  const { ownedBuilds, ownedTeams, copies6 } = useMemo(() => {
    const byId = new Map<string, Monster>();
    for (const mon of allMonsters) byId.set(String(mon.id), mon);
    return {
      ownedBuilds: collectOwnedBuilds({
        box,
        rta: Object.values(rta.state.entries),
        defense: siegeDef.state.teams,
        offense: siegeOff.state.teams,
        monsterById: byId,
      }),
      ownedTeams: collectOwnedTeams({
        defense: siegeDef.state.teams,
        offense: siegeOff.state.teams,
        monsterById: byId,
      }),
      // Exemplaires 6★ réellement possédés : la BOX seule, et non les builds
      // agrégés — un même monstre y figure une fois par preset, ce qui
      // multiplierait le compte. Voir `countCopiesByCom2us`.
      copies6: countCopiesByCom2us(box),
    };
  }, [box, rta.state.entries, siegeDef.state.teams, siegeOff.state.teams, allMonsters]);

  // Import GLOBAL : un seul fichier alimente RTA + siège défense + siège offense.
  //
  // ⚠️ Si des données existent déjà, on demande confirmation AVANT d'appliquer
  // quoi que ce soit — dans une modale de la page (`ReplaceImportDialog`), pas
  // dans un `confirm()` du navigateur. Le fichier attend dans `importEnAttente`
  // le temps de la réponse.
  //
  // ⚠️ « Annuler » ANNULE L'IMPORT — il ne doit surtout pas déclencher une
  // fusion : c'était le cas, et fusionner des équipes de siège les DÉDOUBLAIT
  // (un compte à 50 attaques repartait à 100). Un import de compte est un
  // rafraîchissement de l'état du jeu, jamais un ajout.
  // Le travail qu'un import complet REMPLACERAIT : prépa RTA, siège, arènes.
  function aDesEquipes() {
    return (
      Object.keys(rta.state.entries).length > 0 ||
      siegeDef.state.teams.length > 0 ||
      siegeOff.state.teams.length > 0 ||
      areneDef.state.teams.length > 0 ||
      areneOff.state.teams.length > 0 ||
      areneInter.state.teams.length > 0 ||
      areneDimDef.state.teams.length > 0 ||
      areneDimOff.state.teams.length > 0
    );
  }

  function importAccount(text: string) {
    if (aDesEquipes()) {
      setImportEnAttente(text);
      return;
    }
    appliquerImport(text);
  }

  function appliquerImport(text: string) {
    // ⚠️ Parser UNE fois et passer l'objet aux cinq extracteurs : chacun
    // reparsait le fichier de son côté, soit cinq JSON.parse d'un export de
    // 8 Mo. Les index internes (runes, unités, artéfacts) sont mémoïsés sur cet
    // objet, donc partagés eux aussi.
    const data = parseAccountSource(text);
    if (!data) {
      setImportMsg({ ok: false, text: textes.importCompte.illisible });
      return;
    }
    // ⚠️ Application de bureau : le compte affiché vient du FICHIER, plus de
    // l'invocateur suivi dans le dossier SW Exporter — qui est lâché, sinon
    // son prochain export remplacerait « Mon compte » sous la prépa et le
    // siège du fichier (bureau/swex.ts).
    if (appliquerTout(data, preparerCompte(data), true)) void swex()?.aucunInvocateur();
  }

  // L'import COMPLET d'un export déjà parsé : prépa RTA, siège et « Mon
  // compte ». Partagé par l'import manuel et par le dossier SW Exporter
  // après le choix d'un invocateur — qui, lui, ne pose pas la question de
  // conservation (`demanderConservation`) : le dossier est un réglage.
  // L'arène dimensionnelle n'en vient pas : sa box est tenue par le plugin
  // SWEX, lue par l'application de bureau (`appliquerDimension`). Rend `false`
  // si l'export n'avait rien à importer (rien n'est touché).
  function appliquerTout(
    data: Record<string, any>,
    compte: ReturnType<typeof preparerCompte>,
    demanderConservation: boolean
  ): boolean {
    const rtaRes = parseAccountJson(data, textes);
    const defRes = parseSiegeDefense(data, textes);
    const offRes = parseSiegeOffense(data, textes);

    const rtaItems = rtaRes.units ? mapRtaItems(rtaRes.units, monsterByCom2us) : [];
    const def = mapSiegeTeams(defRes.decks ?? [], monsterByCom2us);
    const off = mapSiegeTeams(offRes.decks ?? [], monsterByCom2us);
    // L'arène : ses équipes de 4, avec les leads d'arène. Un compte sans arène
    // ne la vide pas (seules les cibles qui ont des données sont touchées).
    const arene = equipesAreneClassique(data, monsterByCom2us, textes);
    const { defense: areneDefRes, offense: areneOffRes, interserveur: areneInterRes } = arene;
    const { boxItems } = compte;

    if (
      rtaItems.length === 0 &&
      def.teams.length === 0 &&
      off.teams.length === 0 &&
      boxItems.length === 0
    ) {
      setImportMsg({
        ok: false,
        text:
          rtaRes.error || defRes.error || offRes.error || compte.boxRes.error || textes.importCompte.rien,
      });
      return false;
    }

    if (rtaItems.length) {
      rta.clearAll();
      rta.importEntries(rtaItems);
    }
    if (def.teams.length) siegeDef.importTeams(def.teams);
    if (off.teams.length) siegeOff.importTeams(off.teams);
    appliquerArene(arene);

    appliquerCompte(data, compte);

    const ic = textes.importCompte;
    const parts: string[] = [];
    if (boxItems.length) parts.push(ic.monstres6(boxItems.length));
    if (rtaItems.length) parts.push(ic.monstresRta(rtaItems.length));
    if (def.teams.length) parts.push(ic.defenses(def.teams.length));
    if (off.teams.length) parts.push(ic.attaques(off.teams.length));
    const equipesArene = areneDefRes.teams.length + areneOffRes.teams.length + areneInterRes.teams.length;
    if (equipesArene) parts.push(ic.equipesArene(equipesArene));
    const missing = def.missing + off.missing + areneDefRes.missing + areneOffRes.missing + areneInterRes.missing;
    setImportMsg({
      ok: true,
      text: ic.bilan(parts.join(' · ')) + (missing > 0 ? ic.introuvables(missing) : '') + '.',
    });

    // La question de la conservation se pose ICI, une fois les données à l'écran
    // — pas dans un menu que personne n'ouvre (voir usePersistence). Elle revient
    // à CHAQUE import tant que « ne plus me montrer » n'est pas coché : le
    // contexte peut changer entre deux fichiers (poste partagé, ordinateur d'un
    // ami), et un choix pris une fois pour toutes ne le rattraperait jamais.
    //
    // ⚠️ **Après le succès seulement.** Proposer de conserver des données
    // qu'on vient d'échouer à lire n'aurait aucun sens.
    if (demanderConservation && !dialogueMasque() && storageAvailable()) setAskKeep(true);
    return true;
  }

  // « Mon compte » d'un export déjà parsé — box 6★, inventaire, identité —, lu
  // une fois et partagé par l'import manuel et le dossier SW Exporter.
  function preparerCompte(data: Record<string, any>) {
    const boxRes = parseAccountBox(data, textes);
    const invRes = parseAccountInventory(data, textes);
    return {
      exporte: parseAccountExportDate(data),
      nomJoueur: parseAccountWizardName(data),
      boxRes,
      invRes,
      boxItems: mapBoxMonsters(boxRes.monsters ?? [], monsterByCom2us),
      // Tous les contenus où le joueur a posé des monstres (decks + RTA +
      // siège), réduits aux runes qui y jouent — rangés par périmètre.
      usedRunes: parseUsedRuneIdsParPerimetre(data),
      markerLabels: parseRuneMarkerLabels(data),
      decksArene: parseArenaDecks(data),
      decksEnregistres: parseDecksEnregistres(data),
    };
  }

  // Applique « Mon compte » — et RIEN d'autre : ni prépa RTA, ni siège (pour un
  // nouvel export du compte suivi, `suivrePages` s'en charge).
  function appliquerCompte(data: Record<string, any>, compte: ReturnType<typeof preparerCompte>) {
    // La résolution doit précéder toutes les écritures du nouveau compte,
    // y compris lorsqu'il arrive du dossier SW Exporter, écran démonté.
    const stockageCourant = optimizerLists.lireStockageCourant();
    stockageAvantImportRef.current = box.length || runes.length
      ? acquerirIdentitesMembres(stockageCourant, optimizerData) : stockageCourant;
    // Regroupé avec la relecture du compte conservé, ce vrai import doit
    // être revérifié : sinon la photo resterait posée et bloquerait l'import d'équipe.
    hydrationJustAppliedRef.current = false;
    const { exporte, nomJoueur, boxRes, invRes, boxItems, usedRunes, markerLabels, decksArene, decksEnregistres: decksDuCompte } = compte;
    // Exclusion manuelle de runes de l'Optimizer (excludedSelectors) : à
    // effacer sur un compte VRAIMENT DIFFÉRENT (autre wizard_id — voir
    // parseWizardId), pas sur une simple nouvelle version RÉEXPORTÉE du même
    // compte (même wizard_id, seul `tvalue` change) — un réexport garde les
    // mêmes ids de monstre/rune, la sélection reste valide. `null` (import
    // précédent illisible, ou tout premier import de la session) : aucune
    // identité connue à comparer, on ne réinitialise pas — cohérent avec
    // resetSearch() côté box (voir plus bas), qui lui se déclenche sur
    // CHAQUE import sans cette distinction (les critères/résultats affichés
    // deviennent obsolètes même pour un simple réexport, contrairement à
    // l'exclusion qui référence des ids stables).
    const wizardId = parseWizardId(data);
    if (wizardIdRef.current !== null && wizardId !== null && wizardIdRef.current !== wizardId) {
      optimizer.setExcludedSelectors([]);
      // ⚠️ **Le speed tuning parle de MONSTRES**, pas de réglages : son équipe,
      // les vitesses de runes qu'elle porte, ses artéfacts, ses grilles. Sur un
      // AUTRE compte, tout cela décrit des monstres qui ne sont plus là —
      // l'écran resterait plein, crédible, et faux. Même distinction que
      // l'exclusion de runes ci-dessus : un simple réexport du MÊME compte, lui,
      // ne touche à rien — c'est un plan de travail, souvent des vitesses qu'on
      // VISE et qu'on n'a pas encore, et l'effacer serait une perte sèche.
      reinitialiserSticky(PREFIXE_SPEED_TUNE);
    }
    wizardIdRef.current = wizardId;

    // Box + inventaire : toujours remplacés par le dernier import.
    importedManuallyRef.current = true;
    rawBoxRef.current = boxRes.monsters ?? [];
    setAccountExportedAt(exporte);
    setAccountName(nomJoueur);
    setBox(boxItems);
    setRunes(invRes.runes ?? []);
    setArtifacts(invRes.artifacts ?? []);
    setRelics(invRes.relics ?? []);
    setCrafts(invRes.crafts ?? []);
    setUsedRuneIds(usedRunes);
    setRelicUsageById(invRes.relicUsageById ?? {});
    setRuneMarkerLabels(markerLabels);
    setArenaDecks(decksArene);
    setDecksEnregistres(decksDuCompte);

    // Enregistrement **après** la mise à jour de l'affichage et sans attendre :
    // une écriture de 2 Mo ne doit pas retarder l'apparition du compte. Un échec
    // (stockage plein, refusé) laisse l'import parfaitement utilisable pour la
    // session — on ne casse pas l'usage courant pour un problème de confort.
    if (persistenceEnabled()) {
      void saveAccount({
        box: rawBoxRef.current,
        runes: invRes.runes ?? [],
        artifacts: invRes.artifacts ?? [],
        relics: invRes.relics ?? [],
        crafts: invRes.crafts ?? [],
        usedRuneIds: usedRunes,
        relicUsageById: invRes.relicUsageById ?? {},
        runeMarkerLabels: markerLabels,
        exportedAt: exporte,
        wizardName: nomJoueur,
        arenaDecks: decksArene,
        decksEnregistres: decksDuCompte,
      });
    }
  }

  // Le dossier SW Exporter : un export du compte suivi, appliqué selon
  // `planExportSuivi` (lib/applyAccount.ts) — tout après le choix d'un
  // invocateur ou sur une page sans compte ni équipes ; sinon « Mon compte »
  // (export nouveau), chaque page VIDE remplie de l'export, et chaque page
  // PLEINE actualisée : ce qui vient du jeu suit, le travail de
  // l'utilisateur reste (lib/suiviExport.ts). Pas de question de
  // conservation (c'est un réglage, posé une fois).
  // `ok: false` — fichier illisible (à moitié écrit ?) ou sans box : rien
  // n'est touché, et l'export n'est pas marqué lu (bureau/swex.ts le
  // redonnera au prochain changement).
  function rafraichirCompte(text: string, complet: boolean, nouveau: boolean): { ok: boolean; nom: string | null } {
    const data = parseAccountSource(text);
    if (!data) return { ok: false, nom: null };
    const compte = preparerCompte(data);
    if (compte.boxItems.length === 0) return { ok: false, nom: null };
    const plan = planExportSuivi({ complet, nouveau, aCompte: box.length > 0, aDesEquipes: aDesEquipes(), contenus: contenusPages(), jamaisSuivies: pagesJamaisSuivies() });
    if (plan.tout) appliquerTout(data, compte, false);
    else {
      suivrePages(data, plan.pages, plan.actualiser);
      if (plan.compte) appliquerCompte(data, compte);
    }
    return { ok: true, nom: compte.nomJoueur };
  }

  // Les équipes du jeu, changées pendant la partie (le plugin SWEX) : les pages s'actualisent
  // du compte du fichier live, comme d'un nouvel export. ⚠️ « Mon compte » ne bouge pas : chaque
  // deck changé en jeu remettrait l'Optimizer à zéro.
  function appliquerEquipes(text: string): boolean {
    const data = parseAccountSource(text);
    if (!data) return false;
    const plan = planExportSuivi({ complet: false, nouveau: true, aCompte: box.length > 0, aDesEquipes: aDesEquipes(), contenus: contenusPages(), jamaisSuivies: [] });
    if (plan.tout) return rafraichirCompte(text, false, true).ok;
    suivrePages(data, plan.pages, plan.actualiser);
    return true;
  }

  // Ce que porte chaque page que l'export du compte suivi sait remplir.
  function contenusPages(): Record<PageRattrapable, number> {
    return {
      rta: Object.keys(rta.state.entries).length,
      siegeDefense: siegeDef.state.teams.length,
      siegeOffense: siegeOff.state.teams.length,
      areneDefense: areneDef.state.teams.length,
      areneOffense: areneOff.state.teams.length,
      areneInterserveur: areneInter.state.teams.length,
    };
  }

  // Les pages pleines qu'aucun import n'a encore marquées (lib/suiviExport.ts, `importes`).
  function pagesJamaisSuivies(): PageRattrapable[] {
    const etats: Record<PageRattrapable, { importes?: string[] }> = {
      rta: rta.state, siegeDefense: siegeDef.state, siegeOffense: siegeOff.state,
      areneDefense: areneDef.state, areneOffense: areneOff.state, areneInterserveur: areneInter.state,
    };
    const contenus = contenusPages();
    return (Object.keys(etats) as PageRattrapable[]).filter((p) => contenus[p] > 0 && etats[p].importes === undefined);
  }

  // Les pages que l'export tient à jour : `remplir`, les vides ; `actualiser`, les pleines. Une
  // page que l'export ne sait pas remplir (rien de sauvegardé en jeu) reste comme elle est.
  function suivrePages(data: Record<string, any>, remplir: PageRattrapable[], actualiser: PageRattrapable[]) {
    const vides = new Set(remplir);
    const aSuivre = new Set([...remplir, ...actualiser]);
    if (aSuivre.size === 0) return;
    if (aSuivre.has('rta')) {
      const units = parseAccountJson(data, textes).units;
      // `importEntries` seul : la prépa vide garde ses sections.
      if (!vides.has('rta')) rta.actualiserEntries(units ? mapRtaItems(units, monsterByCom2us) : []);
      else if (units) rta.importEntries(mapRtaItems(units, monsterByCom2us));
    }
    const equipes = (page: PageRattrapable, etat: typeof siegeDef, teams: () => ReturnType<typeof mapSiegeTeams>['teams']) => {
      if (!aSuivre.has(page)) return;
      const lues = teams();
      if (!vides.has(page)) etat.actualiserTeams(lues);
      else if (lues.length) etat.importTeams(lues);
    };
    equipes('siegeDefense', siegeDef, () => mapSiegeTeams(parseSiegeDefense(data, textes).decks ?? [], monsterByCom2us).teams);
    equipes('siegeOffense', siegeOff, () => mapSiegeTeams(parseSiegeOffense(data, textes).decks ?? [], monsterByCom2us).teams);
    if (aSuivre.has('areneDefense') || aSuivre.has('areneOffense') || aSuivre.has('areneInterserveur')) {
      const arene = equipesAreneClassique(data, monsterByCom2us, textes);
      equipes('areneDefense', areneDef, () => arene.defense.teams);
      equipes('areneOffense', areneOff, () => arene.offense.teams);
      equipes('areneInterserveur', areneInter, () => arene.interserveur.teams);
    }
  }

  // Les équipes de l'arène classique : seuls les côtés qui en ont sont touchés.
  function appliquerArene(arene: ReturnType<typeof equipesAreneClassique>) {
    if (arene.defense.teams.length) areneDef.importTeams(arene.defense.teams);
    if (arene.offense.teams.length) areneOff.importTeams(arene.offense.teams);
    if (arene.interserveur.teams.length) areneInter.importTeams(arene.interserveur.teams);
  }

  // Le dossier SW Exporter : la saison de l'arène dimensionnelle tenue par le
  // plugin SWEX (bureau/swex.ts). Elle REMPLACE la défense, les attaques et
  // les runes de ce mode — un miroir du jeu, mis à jour à l'ouverture du mode
  // et à chaque changement fait dedans. Un côté sans équipe reconnue n'est pas
  // touché. Rend le nombre d'équipes appliquées.
  function appliquerDimension(saison: Record<string, any>, recents: unknown[]): number {
    const { defense, offense } = equipesDimension(saison, recents, monsterByCom2us, textes);
    if (defense.teams.length) areneDimDef.importTeams(defense.teams);
    if (offense.teams.length) areneDimOff.importTeams(offense.teams);
    const runes = parseDimensionRunes(saison);
    if (runes.length) runesDimension.remplacer(runes);
    return defense.teams.length + offense.teams.length;
  }

  // Réponse à la fenêtre de choix. `null` = fermée sans répondre : on
  // n'enregistre rien et on redemandera, plutôt que d'interpréter un silence.
  function repondreConservation(keep: boolean | null, nePlusMontrer = false) {
    setAskKeep(false);
    if (keep === null) return; // fermée sans répondre : on ne décide rien

    // ⚠️ Refuser alors qu'on conservait déjà **efface tout l'existant** — prépa
    // RTA, équipes, recommandations. La fenêtre revenant à chaque import, un clic
    // machinal ne doit pas coûter des mois de travail : on repasse par une
    // confirmation, dont le défaut est de NE RIEN PERDRE.
    if (!keep && persistenceEnabled()) {
      setPurgeApresRefus(nePlusMontrer);
      return;
    }

    setDialogueMasque(nePlusMontrer);
    setPersistence(keep, persistCurrentAccount);
  }

  // Refus confirmé : on efface pour de bon.
  function confirmerRefusConservation(nePlusMontrer: boolean) {
    setPurgeApresRefus(null);
    setDialogueMasque(nePlusMontrer);
    setPersistence(false, persistCurrentAccount);
  }

  // Efface toutes les données locales (prépa RTA, équipes de siège,
  // recommandations, monstres perso) **et le compte conservé**.
  //
  // ⚠️ L'effacement du compte est asynchrone et doit finir AVANT le rechargement.
  // Sans l'attente, la page repart pendant la transaction et le compte pourrait
  // survivre à une action annoncée comme irréversible.
  async function clearAllData() {
    setPurgeGlobale(false);
    await purgeDonneesConservees();
    // Application de bureau : l'app repart vide, sa session en cours,
    // réécrite par un Ctrl+S, le serait avec ce vide. Les fichiers de
    // sessions, eux, ne sont pas touchés.
    await sessionBureau()?.oublier();
    location.reload();
  }

  // Activation du réglage « Garder mes données » : on enregistre ce qui est déjà
  // en mémoire, sinon il faudrait réimporter le même fichier pour rien.
  function persistCurrentAccount() {
    if (rawBoxRef.current.length === 0 && runes.length === 0 && artifacts.length === 0) return;
    void saveAccount({
      box: rawBoxRef.current,
      runes,
      artifacts,
      relics,
      crafts,
      usedRuneIds,
      relicUsageById,
      runeMarkerLabels,
      exportedAt: accountExportedAt,
      wizardName: accountName,
      ...(arenaDecks ? { arenaDecks } : {}),
      ...(decksEnregistres ? { decksEnregistres } : {}),
    });
  }

  // « Sauvegarder la session » (docs/02-app/transverse/) : tout
  // l'état de l'app dans un fichier. Le compte est celui EN MÉMOIRE, pas celui
  // d'IndexedDB — conservation refusée, il n'est que là.
  // ⚠️ **Dans l'app de bureau seulement** : sur le site, aucun accès n'est
  // branché. « Sauvegarder » réécrit la session en cours (sans session en
  // cours, il demande le dossier SW Blacksmith s'il manque, puis écrit le nom
  // daté dans son sous-dossier `sessions`) et « Sauvegarder sous… » en choisit
  // une autre.
  // ⚠️ Rien tant que le compte conservé se relit (`sauvegardeIndisponible`) :
  // la session écrite n'aurait pas de compte, et elle remplacerait la session
  // en cours, que le bureau a déjà reprise.
  // `true` si la session est écrite : son empreinte devient celle de la
  // dernière sauvegarde.
  async function enregistrerSession(sous: boolean): Promise<boolean> {
    const pont = sessionBureau();
    if (sauvegardeIndisponible || !pont) return false;
    const maintenant = new Date();
    const session = sessionCourante(maintenant);
    const texte = ecrireSession(session);
    const nom = nomFichierSession(maintenant);
    const r = await (sous ? pont.sauvegarderSous(texte, nom) : pont.sauvegarder(texte, nom));
    if (r?.issue === 'enregistree') {
      empreinteSauvegardeRef.current = empreinteTravail(session);
      notifier({ message: textes.donnees.sessionEnregistree(r.etat.nom) });
      return true;
    }
    if (r?.issue === 'echec') setEchecSession(r);
    return false;
  }
  // Pourquoi « Sauvegarder » est désactivé, ou `null` s'il ne l'est pas.
  const sauvegardeIndisponible = accountHydrating
    ? textes.donnees.compteEnChargement
    : equipesEnregistrees.relecture === 'en-cours'
      ? textes.donnees.equipesEnChargement
      : null;
  const sauvegarderSession = () => void enregistrerSession(false);
  const sauvegarderSessionSous = () => void enregistrerSession(true);
  // Ctrl+S lit la DERNIÈRE version : l'écouteur, lui, ne se pose qu'une fois.
  const sauvegarderSessionRef = useRef(sauvegarderSession);
  sauvegarderSessionRef.current = sauvegarderSession;

  function sessionCourante(maintenant: Date): Session {
    return composerSession({
      maintenant,
      versionApp: __APP_VERSION__,
      stockage: Object.fromEntries(CLES_SESSION.map((cle) => [cle, lireTravail(cle)])),
      equipes: equipesEnregistrees.equipes,
      compte: compteDeSession(
        {
          exportedAt: accountExportedAt,
          wizardName: accountName,
          box: rawBoxRef.current,
          runes,
          artifacts,
          relics,
          crafts,
          usedRuneIds,
          relicUsageById,
          runeMarkerLabels,
          ...(arenaDecks ? { arenaDecks } : {}),
          ...(decksEnregistres ? { decksEnregistres } : {}),
        },
        maintenant
      ),
      memoire: photographierMemoire(),
      optimizer: photoOptimizer(optimizer),
    });
  }

  // Changer de compte (application de bureau : choisir un autre invocateur
  // du dossier SW Exporter) remplace prépa RTA, siège et « Mon compte ».
  // Si le travail a changé depuis la dernière sauvegarde, on propose d'abord
  // de sauvegarder (`ChangementCompteDialog`) ; `changementCompte` garde le
  // changement le temps de la réponse.
  // ⚠️ La même garde avant de CHARGER une session (`motif` 'session') : elle
  // remplace tout le travail, comme un changement de compte.
  const empreinteSauvegardeRef = useRef<string | null>(null);
  const [changementCompte, setChangementCompte] = useState<{ changer: () => void; motif: 'compte' | 'session' } | null>(null);
  function avantChangementCompte(changer: () => void, motif: 'compte' | 'session' = 'compte') {
    // Ce que le changement remplacerait — ce qui serait perdu.
    const aDuTravail =
      Object.keys(rta.state.entries).length > 0 || siegeDef.state.teams.length > 0 || siegeOff.state.teams.length > 0 ||
      areneDef.state.teams.length > 0 || areneOff.state.teams.length > 0 || areneInter.state.teams.length > 0 ||
      areneDimDef.state.teams.length > 0 || areneDimOff.state.teams.length > 0;
    const empreinte = empreinteTravail(sessionCourante(new Date()));
    if (travailNonSauvegarde(empreinte, empreinteSauvegardeRef.current, aDuTravail)) setChangementCompte({ changer, motif });
    else changer();
  }
  // La garde lit la DERNIÈRE version ; le fournisseur, lui, ne change pas.
  const avantChangementCompteRef = useRef(avantChangementCompte);
  avantChangementCompteRef.current = avantChangementCompte;
  const gardeChangementCompte = useCallback((changer: () => void) => avantChangementCompteRef.current(changer), []);
  async function sauvegarderPuisChanger() {
    const changer = changementCompte?.changer;
    setChangementCompte(null);
    // Sauvegarde annulée ou en échec : on ne change pas de compte.
    if (changer && (await enregistrerSession(false))) changer();
  }

  // « Charger… » (docs/02-app/transverse/feat-sauvegarde-session.md) : le
  // bureau ouvre la boîte et lit le fichier, la page le VALIDE entier
  // (`lireSession`) avant que rien ne change. Puis la garde (sauvegarder
  // d'abord ?), et la confirmation : le fichier devient la session en cours,
  // et la page redémarre pour l'appliquer (main.tsx).
  // ⚠️ **Une session qui porte un compte lâche l'invocateur suivi** du dossier
  // SW Exporter, comme un import par fichier : sinon son prochain export
  // remplacerait le compte de la session.
  const [echecChargement, setEchecChargement] = useState<string | null>(null);
  async function chargerSession() {
    const pont = sessionBureau();
    if (!pont) return;
    const r = await pont.charger();
    if (!r || r.issue === 'annulee') return;
    if (r.issue === 'echec') {
      setEchecChargement(messageEchecChargement(r, textes));
      return;
    }
    const lecture = lireSession(r.texte);
    if (!lecture.ok) {
      setEchecChargement(messageEchecChargement(lecture.erreur, textes));
      return;
    }
    avantChangementCompte(() => {
      void (async () => {
        if (lecture.session.compte) await swex()?.aucunInvocateur();
        if (await pont.confirmerChargement()) location.reload();
      })();
    }, 'session');
  }
  // Ctrl+O lit la DERNIÈRE version, comme Ctrl+S.
  const chargerSessionRef = useRef(chargerSession);
  chargerSessionRef.current = chargerSession;

  // Les gestes et les comptes donnés aux pages, d'identité fixe (voir `pageDe`).
  const importerFichier = useGestionnaire(importAccount);
  const conserverCompte = useGestionnaire(persistCurrentAccount);
  const sauvegarderDepuisReglages = useGestionnaire(sauvegarderSession);
  const chargerDepuisReglages = useGestionnaire(() => void chargerSession());
  const demanderPurge = useCallback(() => setPurgeGlobale(true), []);
  const statsAccueil = useMemo(
    () => ({
      rta: Object.keys(rta.state.entries).length,
      // Une équipe « vide » (créée puis abandonnée) ne compte pas :
      // afficher 12 équipes dont 9 sans monstre serait mensonger.
      defense: siegeDef.state.teams.filter((t) => t.slots.some((s) => s.monsterId)).length,
      offense: siegeOff.state.teams.filter((t) => t.slots.some((s) => s.monsterId)).length,
      recos: recos.state.recos.length,
    }),
    [rta.state.entries, siegeDef.state.teams, siegeOff.state.teams, recos.state.recos]
  );

  // Après le redémarrage d'un chargement : l'annonce, ce qui n'a pas pu être
  // repris, l'Optimizer rejoué (`restaurerOptimizer`) une fois le compte relu
  // — son exemplaire se revérifie contre la box —, puis l'empreinte de la
  // session, qui vient d'être chargée telle quelle : rien n'est encore à
  // sauvegarder.
  const [avertissementsChargement, setAvertissementsChargement] = useState<string[]>([]);
  const chargementRepris = useRef(false);
  const [empreinteAPoser, setEmpreinteAPoser] = useState(false);
  useEffect(() => {
    const chargee = sessionChargee();
    if (!chargee || accountHydrating || chargementRepris.current) return;
    chargementRepris.current = true;
    const c = textes.donnees.chargement;
    const avertissements = chargee.avertissements.map((a) =>
      (a === 'comptePerime' ? c.comptePerime : a === 'optimizerIllisible' ? c.optimizerIllisible : c.equipesIllisibles(a.nombre)));
    if (chargee.optimizer) {
      const laisses = restaurerOptimizer(optimizer, chargee.optimizer);
      if (laisses.length) avertissements.push(c.optimizerLaisses(laisses.join(', ')));
    }
    setAvertissementsChargement(avertissements);
    notifier({ message: textes.donnees.sessionChargee(chargee.nom) });
    setEmpreinteAPoser(true);
  }, [accountHydrating, optimizer, notifier, textes]);
  // Le rendu APRÈS la reprise : l'Optimizer rejoué y est à l'écran.
  const sessionCouranteRef = useRef(sessionCourante);
  sessionCouranteRef.current = sessionCourante;
  useEffect(() => {
    if (!empreinteAPoser) return;
    setEmpreinteAPoser(false);
    empreinteSauvegardeRef.current = empreinteTravail(sessionCouranteRef.current(new Date()));
  }, [empreinteAPoser]);

  // ⚠️ **Le ⚙ BASCULE, il ne navigue pas** : il ouvre les paramètres, puis
  // ramène à l'écran d'où l'on vient. Écrit UNE fois et branché aux DEUX
  // boutons — celui de la barre supérieure (téléphone) et celui du pied de la
  // barre latérale (bureau). Chacun portait sa propre logique : le premier
  // basculait, le second était un simple lien, et sur bureau on entrait dans
  // les paramètres sans pouvoir en ressortir autrement qu'en choisissant une
  // autre destination.
  function basculerParametres() {
    window.location.hash = route === 'parametres' ? avantParametres.current : '#/parametres';
  }

  // Écran partagé : remet en haut le corps d'un volet, après le rendu de sa
  // nouvelle page — même raison que le retour en haut de la fenêtre plus bas.
  function remettreEnHaut(cote: Cote) {
    requestAnimationFrame(() => corpsVolets.current[cote]?.scrollTo({ top: 0, behavior: 'instant' }));
  }

  // Applique un geste de l'écran partagé. L'adresse change SANS `hashchange`
  // (`pushState` / `replaceState`) : le geste a déjà décidé quel volet montre
  // quoi, l'écouteur de navigation ne doit pas en décider une seconde fois.
  // ⚠️ Activer un volet REMPLACE l'entrée d'historique (on n'a pas navigué) ;
  // ouvrir une page à côté en AJOUTE une, comme toute navigation.
  function appliquerVolets(t: Transition, historique: 'ajouter' | 'remplacer') {
    // Les références suivent tout de suite : un clic arrive juste après l'appui
    // qui a activé le volet, et le lien cliqué doit voir ce volet actif.
    if (t.adresse !== undefined && volets.autre && t.adresse === volets.autre.adresse) {
      filCourant.current = volets.autre.fil;
    }
    voletsRef.current = t.etat;
    setVolets(t.etat);
    if (t.adresse === undefined || t.adresse === hashCourant.current) return;
    if (historique === 'ajouter') window.history.pushState(null, '', t.adresse);
    else window.history.replaceState(null, '', t.adresse);
    hashCourant.current = t.adresse;
    setNav(parseHash(t.adresse));
    if (historique === 'ajouter') remettreEnHaut(t.etat.actif);
  }

  // La page du volet actif, telle que l'écran partagé la mémorise quand elle
  // cède la place : son adresse et son fil d'Ariane.
  const pageActive = (): PageVolet => ({ adresse: hashCourant.current, fil: filCourant.current });

  const activerCote = (cote: Cote) => appliquerVolets(activerVolet(volets, pageActive(), cote), 'remplacer');
  const ouvrirPageACote = (adresse: string) =>
    appliquerVolets(ouvrirACote(volets, pageActive(), adresse, memePage), 'ajouter');

  useEffect(() => {
    const onHash = () => {
      // ⚠️ Mémorisé AVANT la mise à jour : `window.location.hash` porte déjà la
      // nouvelle valeur, mais `route` tient encore l'ancienne. On enregistre
      // donc l'écran qu'on QUITTE, et jamais les paramètres eux-mêmes — sinon
      // le bouton n'aurait nulle part où ramener.
      const cible = parseHash().route;
      if (cible === 'parametres' && route !== 'parametres') {
        avantParametres.current = hashCourant.current;
      }
      const quittee: PageVolet = { adresse: hashCourant.current, fil: filCourant.current };
      hashCourant.current = window.location.hash || '#/';
      // Écran partagé : la page va au volet actif — ou à l'autre, si le volet
      // actif est verrouillé ou si elle y est déjà ouverte (src/lib/volets.ts).
      const avant = voletsRef.current;
      const apres = naviguerVolets(avant, quittee, hashCourant.current, memePage);
      if (apres !== avant) {
        voletsRef.current = apres;
        setVolets(apres);
      }
      setNav(parseHash());
      if (voletsAffiches.current) {
        remettreEnHaut(apres.actif);
        return;
      }
      // ⚠️ **Retour en HAUT à chaque changement d'écran.** Le routage par hash
      // ne fait défiler nulle part : on arrivait sur une nouvelle page à la
      // position qu'on occupait sur la précédente — au milieu du bestiaire
      // après avoir quitté une longue liste de runes, sans rien y comprendre.
      // C'est le comportement d'une navigation classique, que le hash nous fait
      // perdre.
      //
      // ⚠️ Jamais `window.scrollTo` ici : sans effet sous un dialogue ouvert,
      // comme le compte rendu d'un export vers l'Optimizer.
      remonterEnHaut();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [route, setVolets]);

  // Message d'import éphémère : il disparaît tout seul (un peu plus long pour une erreur).
  useEffect(() => {
    if (!importMsg) return;
    const t = setTimeout(() => setImportMsg(null), importMsg.ok ? 5000 : 9000);
    return () => clearTimeout(t);
  }, [importMsg]);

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
  // ---- Écran partagé (bureau) — docs/02-app/transverse/feat-navigation/ecran-partage.md ----
  //
  // ⚠️ **Au bureau seulement** (`seuilPartage`), dès que deux volets à leur
  // plancher tiennent à côté de la barre latérale. Trop étroite, on ne montre
  // que le volet actif SANS oublier l'autre : il revient quand la fenêtre
  // s'élargit (redimensionner n'est pas fermer).
  const largeurBarre = sidebarRetractee ? LARGEUR_SIDEBAR_RETRACTEE : LARGEUR_SIDEBAR;
  const partagePossible = useMediaQuery(`(min-width: ${seuilPartage(largeurBarre)}px)`);
  const navAutre = volets.partage && volets.autre ? parseHash(volets.autre.adresse) : null;
  const voletsVisibles = volets.partage && partagePossible;

  useEffect(() => {
    voletsRef.current = volets;
    filCourant.current = filBureau;
    voletsAffiches.current = voletsVisibles;
  });

  // Ouvrir l'écran partagé n'ajoute rien à l'historique : le volet vide n'a
  // pas d'adresse, la page affichée reste la même.
  const basculerEcranPartage = () => appliquerVolets(basculerPartage(volets, pageActive()), 'remplacer');
  const fermerCote = (cote: Cote) => appliquerVolets(fermerVolet(volets, pageActive(), cote), 'remplacer');
  const inverserCotes = () => appliquerVolets({ etat: inverserVolets(volets) }, 'remplacer');
  const verrouillerCote = (cote: Cote) => appliquerVolets({ etat: basculerVerrou(volets, cote) }, 'remplacer');

  // La barre latérale sait quel volet affiche une page, et propose de l'ouvrir
  // à côté — sauf la page du volet actif, déjà sous les yeux.
  const mentionVolet = (adresse: string): string | undefined => {
    if (!voletsVisibles) return undefined;
    if (volets.autre && memePage(adresse, volets.autre.adresse)) {
      const cote = oppose(volets.actif);
      return `${cote === 'droite' ? textes.volet.droite : textes.volet.gauche}${volets.verrou === cote ? ` · ${textes.volet.verrouille}` : ''}`;
    }
    if (memePage(adresse, hashCourant.current) && volets.verrou === volets.actif) return textes.volet.verrouille;
    return undefined;
  };
  const decorerLien = (l: SidebarLien): SidebarLien => {
    const ouvre = l.ouvre && {
      ...l.ouvre,
      groupes: l.ouvre.groupes.map((g) => ({ ...g, liens: g.liens.map(decorerLien) })),
    };
    if (!l.hash) {
      // Une entrée qui déroule : la mention d'une de ses sous-sections, pour
      // la voir section refermée.
      return { ...l, ouvre, volet: ouvre?.groupes.flatMap((g) => g.liens).find((s) => s.volet)?.volet };
    }
    const hash = l.hash;
    const aCote = !memePage(hash, hashCourant.current) && partagePossible ? () => ouvrirPageACote(hash) : undefined;
    return { ...l, ouvre, volet: mentionVolet(hash), aCote };
  };
  const groupesBarre = groupesBureau.map((g) => ({ ...g, liens: g.liens.map(decorerLien) }));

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

  // Ce que la palette propose pour une saisie : les MÊMES pages que la recherche
  // de la barre (dérivées du menu), puis monstres et actions (aucune destructrice).
  // Règles de groupe, d'ordre et de plafond : voir
  // `resultatsPalette`.
  const pagesPalette = ciblesRecherche.map((c) => ({
    cle: c.key,
    libelle: c.label,
    contexte: c.contexte,
    icone: c.icon,
    hash: c.hash,
    faire: () => {
      window.location.hash = c.hash;
    },
  }));
  const groupesPalette = (saisie: string) =>
    resultatsPalette({
      saisie,
      textes: textes.palette,
      pages: pagesPalette,
      actions: [
        { cle: 'a-import', libelle: textes.palette.importerCompte, icone: <Download size={16} />, faire: () => fichierCompte.current?.click() },
        // Dans l'app de bureau seulement, comme tous les accès à la session.
        ...(estBureau()
          ? [
              { cle: 'a-session-sauver', libelle: textes.palette.sauvegarderSession, contexte: textes.palette.sauvegarderSessionAide, icone: <Save size={16} />, faire: sauvegarderSession },
              { cle: 'a-session-sous', libelle: textes.palette.sauvegarderSous, contexte: textes.palette.sauvegarderSousAide, icone: <FilePlus size={16} />, faire: sauvegarderSessionSous },
              { cle: 'a-session-charger', libelle: textes.palette.chargerSession, contexte: textes.palette.chargerSessionAide, icone: <FolderOpen size={16} />, faire: () => void chargerSession() },
            ]
          : []),
        ...choixTheme(textes).map((t) => ({
          cle: `a-theme-${t.key}`,
          libelle: textes.palette.theme(t.label),
          contexte: t.hint,
          icone: <SunMoon size={16} />,
          faire: () => setTheme(t.key),
        })),
        // Une langue de l'interface, par son nom DANS cette langue.
        ...LANGUES.map((l) => ({
          cle: `a-langue-${l}`,
          libelle: textes.palette.langue(NOM_LANGUE[l]),
          icone: <DrapeauLangue langue={l} />,
          faire: () => setChoixLangue(l),
        })),
        {
          cle: 'a-reco',
          libelle: textes.palette.creerRecommandation,
          icone: <Plus size={16} />,
          faire: () => {
            recos.addReco();
            window.location.hash = '#/siege/recommandations';
          },
        },
        ...choixMesure(textes).map((m) => ({
          cle: `a-mesure-${m.key}`,
          libelle: textes.palette.mesure(m.label),
          contexte: m.hint,
          icone: <Gauge size={16} />,
          faire: () => setRuneMetric(m.key),
        })),
      ],
      monstres: allMonsters,
      equipes: [
        ...siegeDef.state.teams.map((team, i) => ({ cote: 'defense' as const, rang: i + 1, team })),
        ...siegeOff.state.teams.map((team, i) => ({ cote: 'offense' as const, rang: i + 1, team })),
      ],
      monsterById: monstreParId,
      ouvrirFiche: setFicheMonstre,
      ouvrirSpeedTune: (e) => setSpeedTuneEquipe({ source: e.cote, teamId: e.team.id }),
    });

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
  const sectionMobile =
    [sectionRta, sectionSiege, sectionAreneMobile, sectionCompte, sectionOutils].find((s) => s.titre === navMobileOuverte) ??
    null;

  // La page d'une adresse. ⚠️ Appelée UNE fois en pleine page, une fois PAR
  // VOLET en écran partagé : les deux volets montent les mêmes pages, avec le
  // même état remonté ici — deux pages différentes, jamais deux copies d'une
  // même page (src/lib/volets.ts).
  // `menu` : le panneau d'actions de la page au format téléphone — celui de la
  // barre d'onglets en pleine page, celui de son volet en écran partagé.
  // ⚠️ Tout ce que `pageDe` donne à une page garde son identité d'un rendu à
  // l'autre (`useMemo`, `useCallback`, `useGestionnaire`) : une seule fonction
  // écrite dans son JSX redessinerait la page à chaque rendu d'App
  // (tests/rendu/pages-stables.test.ts).
  const menuPleinePage = { ouvert: menuPageOuvert, ...gestesMenu.page };
  const pageDe = (n: ReturnType<typeof parseHash>, menu = menuPleinePage) =>
    n.route === 'rta' ? (
      <RtaPage
        onImporterEquipe={importerEquipe}
        sourcesOptimizer={optimizerData}
        compteCharge={box.length > 0 || runes.length > 0}
        sub={n.rtaSub}
        rta={rta}
        monsters={allMonsters}
        loadState={data.loadState}
        onCreateMonster={custom.addCustomMonster}
        customMonsters={custom.customMonsters}
        onDeleteMonster={custom.removeCustomMonster}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'bestiary' ? (
      <BestiaryPage
        monsters={data.monsters}
        loadState={data.loadState}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'siege' ? (
      <SiegePage
        tab={n.siegeTab}
        onImporterEquipe={importerEquipe}
        sourcesOptimizer={optimizerData}
        compteCharge={box.length > 0 || runes.length > 0}
        nomCompte={accountName}
        siege={n.siegeTab === 'offense' ? siegeOff : siegeDef}
        offense={siegeOff}
        siegeDefenseTeams={siegeDef.state.teams}
        siegeOffenseTeams={siegeOff.state.teams}
        equipesEnregistrees={equipesEnregistrees.equipes}
        recos={recos}
        builds={ownedBuilds}
        teams={ownedTeams}
        copies6={copies6}
        monsters={allMonsters}
        loadState={data.loadState}
        onCreateMonster={custom.addCustomMonster}
        customMonsters={custom.customMonsters}
        onDeleteMonster={custom.removeCustomMonster}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'arene' ? (
      <ArenePage
        tab={coteDe(n.areneTab)}
        onImporterEquipe={importerEquipe}
        sourcesOptimizer={optimizerData}
        compteCharge={box.length > 0 || runes.length > 0}
        equipes={n.areneTab === 'offense' ? areneOff : n.areneTab === 'interserveur' ? areneInter : areneDef}
        siegeDefenseTeams={siegeDef.state.teams}
        siegeOffenseTeams={siegeOff.state.teams}
        monsters={allMonsters}
        loadState={data.loadState}
        onCreateMonster={custom.addCustomMonster}
        customMonsters={custom.customMonsters}
        onDeleteMonster={custom.removeCustomMonster}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'arene-dimensionnelle' && n.areneTab === 'dimension-runes' ? (
      <RunesDimensionPage runes={runesDimension.runes} menuOuvert={menu.ouvert} onFermerMenu={menu.fermer} />
    ) : n.route === 'arene-dimensionnelle' ? (
      <ArenePage
        tab={coteDe(n.areneTab)}
        onImporterEquipe={importerEquipe}
        sourcesOptimizer={optimizerData}
        compteCharge={box.length > 0 || runes.length > 0}
        equipes={n.areneTab === 'dimension-offense' ? areneDimOff : areneDimDef}
        siegeDefenseTeams={siegeDef.state.teams}
        siegeOffenseTeams={siegeOff.state.teams}
        monsters={allMonsters}
        loadState={data.loadState}
        onCreateMonster={custom.addCustomMonster}
        customMonsters={custom.customMonsters}
        onDeleteMonster={custom.removeCustomMonster}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'compte' && n.accountSub === 'objectifs' ? (
      // ⚠️ Avant les écrans du compte : le Réglage se fait sans compte importé.
      <ObjectifsSection
        vue={vueValide('objectifs', n.accountView)}
        runes={enDirect?.runes ?? runes}
        artifacts={enDirect?.artifacts ?? artifacts}
        box={enDirect?.box ?? box}
        allMonsters={allMonsters}
        monsterByCom2us={monsterByCom2us}
        hydrating={accountHydrating}
      />
    ) : n.route === 'compte' && n.accountSub === 'equipes' ? (
      // ⚠️ Avant les écrans du compte : « Mes équipes » se lit sans compte importé.
      <EquipesSection
        api={equipesEnregistrees}
        ctx={contexteEquipes}
        inventaire={inventaireEquipes}
        allMonsters={allMonsters}
        optimizer={optimizerPourEquipes}
        recos={recos.state.recos}
        ajoutRecos={recos}
        onImporterOptimizer={importerEquipe}
        onEquipeCreee={demanderConservationEquipes}
        demandeOptimizer={demandeOptimizer}
        onDemandeTraitee={oublierDemandeOptimizer}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'compte' ? (
      <AccountPage
        sub={n.accountSub}
        // ⚠️ `vueValide` : passer des Runes (sur « Courbes ») aux Artéfacts,
        // qui n'ont pas de courbes, laissait sinon un écran blanc.
        vue={vueValide(n.accountSub, n.accountView)}
        box={enDirect?.box ?? box}
        runes={enDirect?.runes ?? runes}
        artifacts={enDirect?.artifacts ?? artifacts}
        crafts={enDirect?.crafts ?? crafts}
        usedRuneIds={enDirect?.usedRuneIds ?? usedRuneIds}
        runeMarkerLabels={enDirect?.runeMarkerLabels ?? runeMarkerLabels}
        loadState={data.loadState}
        hydrating={accountHydrating}
        // ⚠️ Le bestiaire COMPLET, pas seulement la box : la fiche d'un
        // monstre transformable doit pouvoir montrer sa seconde forme, que
        // la box ne contient pas forcément (voir `autreForme`).
        allMonsters={allMonsters}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'outils' ? (
      <OutilsPage
        recommandations={recos.state.recos}
        sub={n.toolSub}
        box={box}
        runes={runes}
        artifacts={artifacts}
        relics={relics}
        relicUsageById={relicUsageById}
        loadState={data.loadState}
        hydrating={accountHydrating}
        optimizer={optimizer}
        onImporterEquipe={importerEquipeFlottant}
        onExporterEquipe={importerEquipe}
        importCommun={importCommunOptimizer}
        allMonsters={allMonsters}
        rtaEntries={rta.state.entries}
        siegeDefenseTeams={siegeDef.state.teams}
        siegeOffenseTeams={siegeOff.state.teams}
        lists={optimizerLists}
        accountName={accountName}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
        // L'Optimizer ouvre lui-même ce panneau pour l'ouverture guidée
        // au doigt — seule page qui le demande.
        onOuvrirMenu={menu.ouvrir}
        onMonstreHorsVue={setMonstreOptions}
        onEnregistrerEquipe={enregistrerEquipeOptimizer}
      />
    ) : n.route === 'releases' ? (
      <ReleasesPage />
    ) : n.route === 'telecharger' ? (
      <TelechargerPage />
    ) : n.route === 'bot-discord' ? (
      <BotDiscordPage onglet={n.ongletBot} />
    ) : n.route === 'sw-exporter' ? (
      <SwExporterPage />
    ) : n.route === 'mecaniques' ? (
      <MechanicsPage />
    ) : n.route === 'parametres' ? (
      <SettingsPage
        onClearData={demanderPurge}
        onSauvegarderSession={estBureau() ? sauvegarderDepuisReglages : undefined}
        onChargerSession={estBureau() ? chargerDepuisReglages : undefined}
        sauvegardeIndisponible={sauvegardeIndisponible}
        onKeepAccount={conserverCompte}
        onImport={importerFichier}
        accountExportedAt={accountExportedAt}
        accountName={accountName}
        section={n.sectionParametres}
        recos={recos}
      />
    ) : (
      <HomePage
        stats={statsAccueil}
        onImport={importerFichier}
        monstres={data.monsters}
      />
    );

  // Écran partagé : la navigation et le fil de chaque côté. Le volet actif est
  // celui de l'adresse ; l'autre, celui que l'état a mémorisé.
  // ⚠️ Un volet VIDE (celui qu'ouvre « Écran partagé ») n'a ni navigation ni
  // fil : il montre le sélecteur de page.
  const vide = coteVide(volets);
  const navDuCote = (cote: Cote) =>
    cote === volets.actif ? { route, rtaSub, siegeTab, areneTab, accountSub, accountView, toolSub, ongletBot, sectionParametres } : navAutre;  // Le sélecteur d'un volet vide : les pages de la palette Ctrl K, sans celle
  // déjà affichée à côté. Choisir une page navigue, et la navigation remplit
  // le volet vide (src/lib/volets.ts).
  const groupesPagesVolet = (saisie: string) =>
    resultatsPalette({
      saisie,
      textes: textes.palette,
      pages: pagesPalette.filter((p) => !memePage(p.hash, hashCourant.current)),
      actions: [],
      monstres: [],
      equipes: [],
      monsterById: monstreParId,
      ouvrirFiche: setFicheMonstre,
      ouvrirSpeedTune: () => {},
    });
  const volet = (cote: Cote) => {
    const nav = navDuCote(cote);
    return (
      <VoletEcran
        fil={cote === vide ? [textes.ecranPartage.nouveauVolet] : cote === volets.actif || !volets.autre ? filBureau : volets.autre.fil}
        // Un volet vide est LE volet marqué : c'est là qu'ira la navigation.
        actif={vide ? cote === vide : cote === volets.actif}
        verrouille={volets.verrou === cote}
        verrouIndisponible={volets.verrou !== null && volets.verrou !== cote}
        vide={cote === vide}
        onActiver={() => activerCote(cote)}
        onVerrouiller={() => verrouillerCote(cote)}
        onInverser={inverserCotes}
        onFermer={() => fermerCote(cote)}
        onOptions={nav && aPanneau(nav) ? () => setMenuVolet((m) => (m === cote ? null : cote)) : undefined}
        optionsOuvertes={menuVolet === cote}
        corpsRef={(el) => {
          corpsVolets.current[cote] = el;
        }}
      >
        {nav ? (
          pageDe(nav, { ouvert: menuVolet === cote, ...gestesMenu[cote] })
        ) : (
          // Au centre du volet, comme la palette Ctrl K au centre de l'écran.
          <div className="flex justify-center pt-[10vh]">
            <div className="w-full max-w-[560px] rounded-xl border border-border bg-panel p-4">
              <h2 className="mb-3 text-md font-semibold text-ink">{textes.ecranPartage.ouvrirPage}</h2>
              <RecherchePalette
                groupesPour={groupesPagesVolet}
                onChoisir={(e) => e.faire()}
                invite={textes.ecranPartage.rechercherPage}
                aide={textes.ecranPartage.rechercherPageAide}
                onEchap={() => fermerCote(cote)}
              />
            </div>
          </div>
        )}
      </VoletEcran>
    );
  };

  return (
    // Les deux accès au choix de l'invocateur (carte du compte, Réglages)
    // passent par la garde du changement de compte.
    <GardeChangementCompte.Provider value={gardeChangementCompte}>
    <DirectSwexContext.Provider value={direct}>
    <EquipesAreneContext.Provider value={equipesArene}>
    {/* Application de bureau : « Mise à jour prête · Redémarrer ». Inerte sur le site. */}
    <MiseAJourBureau />
    {/* Application de bureau : « Nouvelle version du plugin SW Blacksmith Live
        disponible · Mettre à jour », vers la page SW Exporter. Inerte sur le site. */}
    <MiseAJourPlugin />
    {/* Application de bureau : le dossier SW Exporter importe le compte
        choisi, puis met « Mon compte » à jour. Inerte sur le site. */}
    <SuiviSwex
      appliquer={rafraichirCompte}
      appliquerDimension={appliquerDimension}
      appliquerEquipes={appliquerEquipes}
      pret={!accountHydrating && allMonsters.length > 0}
      incomplete={pageIncomplete(box.length > 0, contenusPages(), pagesJamaisSuivies())}
      sansDimension={runesDimension.runes.length === 0}
    />
    {/* ⚠️ `data-ctx` sur la RACINE : c'est lui qui décide de l'accent
        contextuel de tout l'écran (voir index.css). Une page qui parle d'un
        monstre le posera à son élément ; partout ailleurs il reste absent, et
        `--ctx` retombe sur l'accent de l'app. */}
    <div
      // ⚠️ La marge suit le REPLI de la barre, et à la même courbe : sans ça,
      // la barre se replierait sur une colonne de vide. `--pad-nav` n'est posé
      // qu'au-dessus de `lg` (voir index.css) — sous cette largeur la barre
      // n'existe pas.
      style={
        {
          '--pad-nav': `${sidebarRetractee ? LARGEUR_SIDEBAR_RETRACTEE : LARGEUR_SIDEBAR}px`,
        } as CSSProperties
      }
      className="pad-nav"
    >
      {/* La sidebar est FIXE et hors flux : le contenu se décale d'autant
          au lieu d'être encapsulé dans une grille. Un
          `position: sticky` aurait suffi visuellement, mais la barre doit
          rester en place quand le contenu défile sur 3 000 monstres. */}
      <Sidebar
        groupes={groupesBarre}
        compte={
          <SidebarCompte
            nom={accountName}
            exporteLe={accountExportedAt}
            nbMonstres={box.length}
            retractee={sidebarRetractee}
            onImport={importAccount}
          />
        }
        recherche={
          <SidebarSearch retractee={sidebarRetractee} onOuvrir={() => setPaletteOuverte(true)} />
        }
        retractee={sidebarRetractee}
        onToggleRetract={() => setSidebarRetractee((r) => !r)}
        pied={
          <SidebarParametres
            actifs={route === 'parametres'}
            retractee={sidebarRetractee}
            onToggle={basculerParametres}
          />
        }
      />

      <MobileTabs
        onglets={ongletsMobile}
        // ⚠️ **BASCULE, pas ouverture.** Retoucher l'onglet déjà ouvert le
        // referme. Le geste qui ouvre doit pouvoir défaire ce qu'il vient de
        // faire : sans ça, on ouvrait « Compte » par erreur et il fallait viser
        // la croix ou le voile pour en sortir — deux cibles ailleurs sur
        // l'écran, alors que le doigt est encore sur l'onglet.
        onOuvrirSection={(titre) =>
          setNavMobileOuverte((cur) => (cur === titre ? null : titre))
        }
        sectionOuverte={navMobileOuverte}
        onOuvrirActions={
          pageAPanneau ? () => setMenuPageOuvert(true) : undefined
        }
        actionsOuvertes={menuPageOuvert}
        monstre={route === 'outils' ? monstreOptions : null}
      />

      {/* Choix de la sous-section, sur téléphone. Alimenté par les MÊMES
          sections que la barre latérale — pas une seconde liste. */}
      <MobileNavSheet section={sectionMobile} onFermer={() => setNavMobileOuverte(null)} />

      {/* ⚠️ Montée APRÈS la barre latérale dans le DOM, mais posée au-dessus
          (`z-40` contre `z-30`) : elle traverse toute la largeur, y compris
          au-dessus de la barre. */}
      <TopBar
        titre={titreSection}
        icone={iconeSection}
        // ⚠️ En écran partagé, chaque volet porte SON fil : celui de la barre
        // se tait, deux fils pour une même page se liraient comme deux pages.
        fil={voletsVisibles ? [] : filBureau}
        ecranPartage={{ actif: voletsVisibles, disponible: partagePossible, onBasculer: basculerEcranPartage }}
        onRecherche={() => setPaletteOuverte(true)}
        // La sauvegarde de session : dans l'app de bureau seulement.
        onSauvegarder={estBureau() ? sauvegarderSession : undefined}
        sauvegardeIndisponible={sauvegardeIndisponible}
        onSauvegarderSous={estBureau() ? sauvegarderSessionSous : undefined}
        onCharger={estBureau() ? () => void chargerSession() : undefined}
        sessionEnCours={sessionEnCours?.nom ?? null}
        decalage={sidebarRetractee ? LARGEUR_SIDEBAR_RETRACTEE : LARGEUR_SIDEBAR}
        // ⚠️ Le burger n'apparaît que sur les pages qui ONT des actions : un
        // bouton qui ouvre un panneau vide est pire que pas de bouton.
        parametresActifs={route === 'parametres'}
        // ⚠️ Le MÊME geste que « Effacer mes données » des paramètres, pas un
        // second chemin : deux façons de purger auraient divergé à la première
        // garde ajoutée (le dialogue de conservation, par exemple).
        // Sur le site seulement : l'application de bureau n'efface rien, ses
        // données vivent dans les sessions du dossier SW Blacksmith.
        onDeconnexion={estBureau() ? undefined : () => setPurgeGlobale(true)}
        onToggleParametres={basculerParametres}
        gauche={
          /* ⚠️ Le LOGO SEUL, et seulement sous `lg` — au-dessus, la barre
             latérale porte déjà l'identité. La zone a porté l'import et les
             réglages : trois éléments qui poussaient le titre centré en absolu
             SOUS eux, et le bouton ⚙ chevauchait « RTA ».
             ⚠️ C'est le SEUL chemin vers l'accueil au téléphone (plus d'onglet
             du bas) : il porte donc un nom, et sa zone de toucher atteint
             44 px sans que le dessin de 24 px bouge (`cible-tactile`). */
          <a href="#/" aria-label={nomNav('accueil')} className="cible-tactile flex items-center gap-2 lg:hidden">
            {/* Le symbole en composant (rebranding R2), plus le favicon : ses
                couleurs suivent le thème, le favicon a un fond fixe. */}
            <SymboleLogo className="h-6 w-6" />
          </a>
        }
      />

      {/* ⚠️ `pb-[calc(...)]` sous `lg` : la barre d'onglets est fixée en bas
          et recouvrirait le pied de page. */}
      {/* ⚠️ **Toute la largeur disponible**, plus de plafond à 1180 px. Celui-ci
          datait de la navigation horizontale : le contenu était centré sous une
          barre elle-même centrée. Avec une barre latérale, la page commence à
          son bord droit et doit aller jusqu'au bout — les grilles de monstres,
          les tableaux de runes et l'optimiseur gagnent une à deux colonnes.
          ⚠️ `pt-[68px]` : la barre supérieure est FIXE (48 px) et recouvrirait
          le haut du contenu. `pb-[calc(...)]` sous `lg` : la barre d'onglets
          est fixée en bas. */}
      {/* ⚠️ Le dégagement du haut inclut l'ENCOCHE : la barre supérieure
          descend sous elle (voir TopBar), donc le contenu doit descendre
          d'autant.
          ⚠️ **En `padding`, pas en `margin`** : une marge s'effondrerait hors du
          conteneur et la barre recouvrirait de nouveau le début de la page. */}
      {/* ⚠️ **`pb-[calc(116px_+_env(safe-area-inset-bottom))]`, pas `pb-24`
          (96 px) — mesuré insuffisant.** La barre d'onglets (`HAUTEUR_ONGLETS`,
          52 px) porte au-dessus d'elle le bouton flottant « Options »
          (`MobileTabs.tsx` : décalé de `env(safe-area-inset-bottom) + 16px`,
          haut mesuré 40 px) — son bord SUPÉRIEUR est donc à
          `env(safe-area-inset-bottom) + 52+16+40 = env(...) + 108px` du bas de
          l'écran. `pb-24` (96 px fixe, sans `env()`) laissait la dernière
          rangée de contenu — ex. les tuiles de `RunesOptim.tsx` — en partie
          SOUS ces deux éléments fixes, jamais atteignable en défilant même sur
          un appareil SANS encoche basse (108 > 96) : `elementFromPoint` sur
          une tuile de rune y résolvait le lien de navigation ou le bouton
          Options en dessous, pas la tuile elle-même (confirmé avec Playwright,
          viewport mobile réel).
          `116px` = 108 px + 8 px de respiration, `+ env(safe-area-inset-bottom)`
          pour rester aligné avec le même terme dans `MobileTabs.tsx`. */}
      {/* ⚠️ **Écran partagé : la zone tient dans la FENÊTRE** (`h-dvh`), et
          chaque volet défile seul. Une page qui défilerait dans la fenêtre
          entraînerait l'autre avec elle ; on lit deux pages à des hauteurs
          différentes. Sous la barre du haut (48 px), 12 px de marge. */}
      <div
        // Coupe le défilement de la fenêtre (index.css, « Écran partagé »).
        data-ecran-partage={voletsVisibles || undefined}
        className={
          voletsVisibles
            ? 'flex h-dvh flex-col px-3 pb-3'
            : 'px-4 pb-[calc(116px_+_env(safe-area-inset-bottom))] sm:px-6 lg:pb-16'
        }
        style={{ paddingTop: `calc(${voletsVisibles ? 60 : 68}px + env(safe-area-inset-top))` }}
      >

        {/* Avertissement petit écran : au-dessus du contenu, avant qu'on se soit
            fait une idée sur un affichage à l'étroit. */}
        <MobileNotice />

        {/* Message d'import global.
            ⚠️ `role="status"` : c'est le compte rendu de l'action structurante
            de l'app (« 312 monstres 6★ · 84 défenses »). Sans lui, un lecteur
            d'écran ne l'annonce jamais — il est seulement affiché.
            `aria-live` est implicite en `polite` sur `status`. */}
        <div role="status">
          {importMsg && (
            // Le retour d'import se pose en fondu court plutôt que de surgir :
            // il arrive APRÈS une action (un fichier déposé), et un texte qui
            // apparaît d'un coup sous le curseur se lit comme une erreur de
            // rendu. Voir docs/03-developpeur/interface/.
            <p
              className={`mb-3 text-xs animate-[apparition_200ms_var(--ease-out)] ${
                importMsg.ok ? 'text-good' : 'text-bad'
              }`}
            >
              {importMsg.text}
            </p>
          )}
        </div>

        {voletsVisibles ? (
          <DeuxVolets
            className="min-h-0 flex-1"
            gauche={volet('gauche')}
            droite={volet('droite')}
            minGauche={largeurMinVolet()}
            minDroite={largeurMinVolet()}
            taille={volets.taille}
            onTaille={(taille) => setVolets((v) => ({ ...v, taille }))}
            libelleSeparateur={textes.donnees.redimensionner}
          />
        ) : (
          pageDe({ route, rtaSub, siegeTab, areneTab, accountSub, accountView, toolSub, ongletBot, sectionParametres })
        )}

        {/* ⚠️ **Le pied de page de la toile : UNE rangée** (rebranding R4 —
            Le mainteneur : « le pied de page commence à être vraiment gros »). Il
            empilait cinq lignes centrées en police à chasse fixe. Au bureau :
            logo à gauche, mentions au centre, liens à droite. Au téléphone,
            une colonne centrée : logo, liens sur UNE ligne (libellés courts
            « GitHub », « Discord », ceux de la toile — à côté du logo, les
            libellés longs s'empilaient en trois lignes), mentions dessous
            (`order-last`). Police du TEXTE, plus étroite que la mono. Aucune
            phrase ni aucun lien retiré : les libellés longs restent au bureau,
            et l'infobulle garde partout la phrase entière. */}
        {/* ⚠️ Pas de pied de page en écran partagé : la zone tient dans la
            fenêtre, il n'aurait sa place que dans l'un des deux volets. Une
            seule page le retrouve. */}
        {/* ⚠️ Pas de pied de page non plus sur l'Optimizer au format bureau
            dès qu'il a des colonnes : la page tient dans la fenêtre, chaque
            colonne défile seule. Sa page le dit (`data-page-fenetre`), et
            index.css retire alors ce pied (`data-pied-de-page`) ; en une
            colonne, l'Optimizer défile comme les autres pages et le garde. */}
        {!voletsVisibles && (
        <footer
          data-pied-de-page=""
          className="mt-16 grid grid-cols-1 justify-items-center gap-y-3 border-t border-border-soft pt-5
                     text-xs text-ink-dim lg:grid-cols-[auto_1fr_auto] lg:items-center lg:justify-items-stretch lg:gap-x-6"
        >
          {/* Le logo, en encre éteinte : une signature, pas un titre. */}
          <p className="flex items-center gap-2">
            <SymboleLogo className="h-6 w-6" />
            <span className={`${CLASSE_NOM} text-xs`}>{NOM_APP}</span>
          </p>
          {/* Mentions en encre TERTIAIRE, comme la toile : elles informent, elles
              ne doivent pas rivaliser avec le contenu (5.26 au pire). */}
          <div className="space-y-1 text-center text-ink-dimmer max-lg:order-last">
            <p>
              {selonSupport(textes.piedDePage.localNavigateur, textes.piedDePage.localMachine, textes.piedDePage.localAppareil)}
            </p>
            <p>
              {textes.piedDePage.source}{' '}
              <a href="https://swarfarm.com" target="_blank" rel="noreferrer" className="text-accent">
                {SITE_SWARFARM}
              </a>
              {/* La mention de la toile — l'app montre des images
                  et des données du jeu, elle dit qu'elle n'est pas officielle. */}
              <span aria-hidden> · </span>
              <span>{textes.piedDePage.nonOfficiel}</span>
            </p>
          </div>
          {/* Signature : projet perso, code ouvert, et un contact direct pour les
              questions ou les demandes particulières.
              ⚠️ Au bureau, les trois liens EN COLONNE (le mainteneur : « met sur une
              colonne le github la version et le discord ») ; au téléphone, sur
              une ligne, inchangé. Le BLOC se cale à droite (`justify-self-end`),
              mais ses lignes s'alignent à GAUCHE (`items-start`) : alignées à
              droite, les icônes se décalaient d'un libellé à l'autre (« revois
              un peu l'affichage »).
              ⚠️ En encre secondaire, la braise au survol — comme la toile :
              trois liens en braise pesaient plus lourd que tout le pied. */}
          <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 lg:flex-col lg:items-start lg:justify-self-end lg:gap-y-0.5">
            <a
              href="https://github.com/tototriou/sw-forge"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-ink-dim hoverable:text-accent transition"
              title={textes.piedDePage.code(NOM_APP)}
            >
              <Github size={13} /> <span className="lg:hidden">{textes.piedDePage.github}</span>
              <span className="hidden lg:inline">{SITE_GITHUB}</span>
            </a>
            <a
              href="#/releases"
              className="inline-flex items-center gap-1.5 text-ink-dim hoverable:text-accent transition"
              title={textes.piedDePage.nouveautes}
            >
              <IconeNouveautes size={13} /> v{__APP_VERSION__}
            </a>
            {/* Lien vers le SERVEUR plutôt qu'un pseudo : un pseudo se recopie
                à la main et ne mène nulle part au clic. */}
            <a
              href={LIEN_DISCORD}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-ink-dim hoverable:text-accent transition"
              title={textes.piedDePage.discordAide(NOM_APP)}
            >
              <LogoDiscord size={13} /> <span className="lg:hidden">{textes.piedDePage.discord}</span>
              <span className="hidden lg:inline">{textes.piedDePage.rejoindreDiscord}</span>
            </a>
          </p>
        </footer>
        )}

        {importEnAttente !== null && (
          <ConfirmDialog
            titre={textes.donnees.remplacerTitre}
            message={textes.donnees.remplacerMessage}
            libelleAction={textes.sauvegardeRta.remplacer}
            destructif
            onCancel={() => setImportEnAttente(null)}
            onConfirm={() => {
              const texte = importEnAttente;
              setImportEnAttente(null);
              appliquerImport(texte);
            }}
          />
        )}

        {changementCompte !== null && (
          <ChangementCompteDialog
            motif={changementCompte.motif}
            sauvegardeIndisponible={sauvegardeIndisponible}
            onSauvegarder={() => void sauvegarderPuisChanger()}
            onChanger={() => {
              const { changer } = changementCompte;
              setChangementCompte(null);
              changer();
            }}
            onAnnuler={() => setChangementCompte(null)}
          />
        )}

        {purgeGlobale && (
          <ConfirmDialog
            titre={textes.donnees.supprimerTitre}
            message={textes.donnees.supprimerMessage}
            libelleAction={textes.donnees.toutSupprimer}
            destructif
            onCancel={() => setPurgeGlobale(false)}
            onConfirm={clearAllData}
          />
        )}

        {purgeApresRefus !== null && (
          <ConfirmDialog
            titre={textes.donnees.neRienGarderTitre}
            message={textes.donnees.neRienGarderMessage}
            libelleAction={textes.commun.toutEffacer}
            destructif
            onCancel={() => setPurgeApresRefus(null)}
            onConfirm={() => confirmerRefusConservation(purgeApresRefus)}
          />
        )}

        {/* Une session qui n'a pas pu s'écrire : une modale, pas une
            notification — on croyait son travail à l'abri, il ne l'est pas. */}
        {echecSession !== null && (
          <Modale
            onClose={() => setEchecSession(null)}
            labelledBy="echec-session-titre"
            titre={textes.donnees.sessionEchec}
            sousTitre={messageEchecSession(echecSession, textes)}
            icone={
              <span className="mt-0.5 flex-none rounded-lg bg-bad/15 p-2 text-bad">
                <AlertTriangle size={18} />
              </span>
            }
            actions={<Bouton onClick={() => setEchecSession(null)} autoFocus ton="accent" fond="doux" libelle={textes.commun.fermer} />}
          />
        )}

        {/* « Charger… » : un fichier refusé, rien n'a changé. */}
        {echecChargement !== null && (
          <Modale
            onClose={() => setEchecChargement(null)}
            labelledBy="echec-chargement-titre"
            titre={textes.donnees.chargement.echecTitre}
            sousTitre={echecChargement}
            icone={
              <span className="mt-0.5 flex-none rounded-lg bg-bad/15 p-2 text-bad">
                <AlertTriangle size={18} />
              </span>
            }
            actions={<Bouton onClick={() => setEchecChargement(null)} autoFocus ton="accent" fond="doux" libelle={textes.commun.fermer} />}
          />
        )}

        {/* Une session chargée, sauf une partie : la dire, plutôt que de
            laisser croire que tout est revenu. */}
        {avertissementsChargement.length > 0 && (
          <Modale
            onClose={() => setAvertissementsChargement([])}
            labelledBy="avertissements-chargement-titre"
            titre={textes.donnees.chargement.avertissementsTitre}
            sousTitre={textes.donnees.chargement.avertissementsTexte}
            icone={
              <span className="mt-0.5 flex-none rounded-lg bg-warn/15 p-2 text-warn">
                <AlertTriangle size={18} />
              </span>
            }
            actions={<Bouton onClick={() => setAvertissementsChargement([])} autoFocus ton="accent" fond="doux" libelle={textes.commun.fermer} />}
          >
            <ul className="list-disc pl-5 text-sm text-ink-dim" data-avertissements-chargement>
              {avertissementsChargement.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </Modale>
        )}

        {/* La question de la conservation, modale : la réponse conditionne ce
            qui sera gardé. */}
        {askKeep && !importEnAttente && (
          <KeepAccountDialog
            onChoose={(keep, nePlusMontrer) => repondreConservation(keep, nePlusMontrer)}
            onDismiss={() => repondreConservation(null)}
          />
        )}

        {/* ---- Palette Ctrl K et ce qu'elle ouvre --- */}
        {paletteOuverte && (
          <Palette groupesPour={groupesPalette} onFermer={() => setPaletteOuverte(false)} />
        )}
        {ficheMonstre && (
          <MonsterDetailDialog
            monster={ficheMonstre}
            autre={autreForme(ficheMonstre, allMonsters)}
            jumeau={jumeauDeCollab(ficheMonstre, allMonsters)}
            onClose={() => setFicheMonstre(null)}
          />
        )}
        {speedTuneEquipe && (
          <SpeedTuneModale
            onImporterEquipe={importerEquipe}
            sourcesOptimizer={optimizerData}
            compteCharge={box.length > 0 || runes.length > 0}
            deck={speedTuneEquipe}
            allMonsters={allMonsters}
            siegeDefenseTeams={siegeDef.state.teams}
            siegeOffenseTeams={siegeOff.state.teams}
            onMemoriserSorts={(sorts) =>
              (speedTuneEquipe.source === 'offense' ? siegeOff : siegeDef).setSortsSpeedTune(speedTuneEquipe.teamId, sorts)}
            onClose={() => setSpeedTuneEquipe(null)}
          />
        )}
        {rapportExportOptimizer && <OptimizerImportRapport rapport={rapportExportOptimizer} onFermer={() => setRapportExportOptimizer(null)} />}
        {/* « Importer mon compte » de la palette : le choix de fichier. */}
        <input
          ref={fichierCompte}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) importAccount(await f.text());
          }}
        />
      </div>
    </div>
    </EquipesAreneContext.Provider>
    </DirectSwexContext.Provider>
    </GardeChangementCompte.Provider>
  );
}
