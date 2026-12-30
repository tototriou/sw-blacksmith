import type { CoteArene } from '../hooks/useSiegeState';
import { vueValide } from '../lib/accountViews';
import { ongletBotValide, type OngletBot } from '../lib/botDiscord';
import { estApplication } from '../lib/bureau';
import { sectionParametresValide, type SectionParametres } from '../lib/sectionsParametres';
import type { SiegeTab } from './SiegePage';

// Les adresses de l'app : ce que chacune affiche, et si sa page porte un panneau
// d'actions au téléphone. Le fichier de chaque page : adresses.ts, chargeurs.ts.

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
export function aPanneau(n: Navigation): boolean {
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

export type Route =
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
  | 'tri'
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
export const coteDe = (onglet: OngletArene): CoteArene => (onglet === 'dimension-runes' ? 'dimension-defense' : onglet);

// Ce qu'une adresse affiche : la page, et la sous-section de chacune.
export interface Navigation {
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
}

// Route + sous-route de siège (offense/défense) + sous-section « Mon compte »
// + sous-section « Outils » déduites du hash.
// ⚠️ Exportée, et le hash en paramètre : c'est ce qui la rend testable seule
// (tests/navigation-adresses.test.ts, docs/02-app/transverse/ § Adresses).
export function parseHash(hash: string = window.location.hash): Navigation {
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
