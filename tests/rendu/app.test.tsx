// Tests de rendu — la coquille de l'app (barre latérale, barre du haut, onglets
// mobiles), affichée EN ENTIER par `App` sur chaque route. Principe dans
// tests/rendu/outils-rendu.tsx. Ils fixent ce que la navigation permet, pas
// sa forme (docs/04-decisions/adr/barre-laterale.md) : un changement de
// disposition doit les laisser verts.

import App from '../../src/App';
import { egal, faussLocalStorage, ok, titre } from '../outils';
import { fr } from '../../src/i18n/fr';
import { ADRESSES, destination } from '../navigation-adresses.test';
import { boutons, rendre, texteVisible, valeurs } from './outils-rendu';

// `window` minimal : ce que l'app lit PENDANT le rendu (la route, les requêtes
// média). Le reste (écouteurs, défilement) ne sert qu'aux effets, qui ne
// tournent pas en rendu serveur.
function fenetre(hash: string) {
  const media = { matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} };
  (globalThis as unknown as { window: unknown }).window = {
    location: { hash },
    matchMedia: () => media,
    addEventListener() {},
    removeEventListener() {},
    scrollTo() {},
    innerWidth: 1440,
    innerHeight: 900,
  };
}

export function rendreApp(hash: string): string {
  faussLocalStorage();
  fenetre(hash);
  return rendre(<App />);
}

// La barre latérale bureau : son <aside>, le seul de la coquille. (Ses <nav>
// n'ont pas de nom : on ne peut pas les viser.) Son bouton de repli est en
// tête, à côté du logo : il ne peut pas servir à la délimiter.
function barreLaterale(html: string): string {
  return html.match(/<aside[\s\S]*?<\/aside>/)?.[0] ?? '';
}

function ongletsMobiles(html: string): string {
  return html.match(/<nav[^>]*aria-label="Navigation principale"[\s\S]*?<\/nav>/)?.[0] ?? '';
}

// Chaque route et le titre que la barre du haut affiche (relevés sur le code
// d'avant la refonte).
// ⚠️ Au téléphone, la barre dit la section en petit
// AU-DESSUS de la page (« Mon compte · Runes » / « Résumé »), là où elle
// disait « Runes · Résumé » d'un seul tenant. Même information — l'inventaire
// et la vue —, les neuf attendus de « Mon compte » suivent ce nouveau texte.
const TITRES: [string, string][] = [
  ['#/', 'Accueil'],
  ['#/rta', 'Ma prépa'],
  ['#/rta/ami', 'Ami'],
  ['#/siege/defense', 'Decks de défense'],
  ['#/siege/offense', 'Decks d’offense'],
  ['#/siege/recommandations', 'Recommandations'],
  ['#/siege/statistiques', 'Statistiques'],
  ['#/compte/monstres/liste', 'Monstres'],
  ['#/compte/runes/resume', 'Mon compte · Runes Résumé'],
  ['#/compte/runes/liste', 'Mon compte · Runes Liste'],
  ['#/compte/runes/courbes', 'Mon compte · Runes Courbes'],
  ['#/compte/runes/comparaison', 'Mon compte · Runes Comparaison'],
  ['#/compte/runes/optimisation', 'Mon compte · Runes Optimisation'],
  ['#/compte/runes/meules', 'Mon compte · Runes Meules'],
  ['#/compte/runes/gemmes', 'Mon compte · Runes Gemmes'],
  ['#/compte/artefacts/resume', 'Mon compte · Artéfacts Résumé'],
  ['#/compte/artefacts/liste', 'Mon compte · Artéfacts Liste'],
  ['#/compte/objectifs/resume', 'Mon compte · Objectifs Résumé'],
  ['#/compte/objectifs/runes', 'Mon compte · Objectifs Runes'],
  ['#/compte/objectifs/artefacts', 'Mon compte · Objectifs Artéfacts'],
  ['#/compte/objectifs/monstres', 'Mon compte · Objectifs Monstres'],
  // Sans compte importé, le réglage se fait : son éditeur en témoigne.
  ['#/compte/objectifs/reglage', 'Exporter Importer Valeurs par défaut'],
  // Sans compte importé, la page se lit : ses onglets en témoignent.
  ['#/compte/equipes/liste', 'Passage des dimensions'],
  ['#/outils/optimizer', 'Outils'],
  ['#/outils/speed-tuning', 'Outils'],
  // Sans compte importé, l'outil s'ouvre : son sous-titre en témoigne.
  ['#/outils/calculateur-degats', 'Un monstre frappe, un autre reçoit'],
  // Sans compte importé, l'outil dit qu'il lui en faut un.
  ['#/outils/optimizer-donjon', "L'Optimizer de donjon cherche dans tes runes et tes artéfacts"],
  ['#/bestiary', 'Bestiaire'],
  ['#/mecaniques', 'Mécaniques'],
  ['#/releases', 'Nouveautés'],
  ['#/telecharger', 'Télécharger'],
  ['#/bot-discord', 'Bot Discord'],
  ['#/sw-exporter', 'SW Exporter'],
  ['#/parametres', 'Paramètres'],
  ['#/arene/defense', 'Défense'],
  ['#/arene/offense', 'Offense'],
  ['#/arene/interserveur', 'Défense interserveur'],
  ['#/arene-dimensionnelle/defense', 'Défense'],
  ['#/arene-dimensionnelle/offense', 'Offense'],
  ['#/arene-dimensionnelle/runes', 'Runes'],
];

// Ce que le menu bureau doit permettre d'atteindre par un lien. Hors liste :
// `#/parametres` (le bouton ⚙ y mène) ; Meules et Gemmes, hors du menu, mais
// dont les ROUTES restent (vérifié plus bas : elles s'affichent toujours).
const HORS_MENU = new Set(['#/parametres', '#/compte/runes/meules', '#/compte/runes/gemmes']);

export function testRenduAppRoutes() {
  titre('rendu · App — chaque route s\'affiche, avec son titre');
  for (const [hash, attendu] of TITRES) {
    let t = '';
    try {
      t = texteVisible(rendreApp(hash));
    } catch (e) {
      ok(false, `${hash} : erreur de rendu — ${(e as Error).message}`);
      continue;
    }
    ok(t.includes(attendu), `${hash} → « ${attendu} »`);
  }
}

export function testRenduAppNavigation() {
  titre('rendu · App — la navigation bureau permet tout ce qu\'elle permettait');

  // Toutes les destinations sont atteignables par un lien du menu bureau, en
  // cumulant ce qu'il montre sur chaque route (il montre le niveau de la
  // section où l'on est).
  const atteintes = new Set<string>();
  for (const [hash] of TITRES) for (const href of valeurs(barreLaterale(rendreApp(hash)), 'href')) atteintes.add(href);
  for (const [hash] of TITRES) {
    if (HORS_MENU.has(hash)) continue;
    ok(atteintes.has(hash), `menu bureau : lien vers ${hash}`);
  }

  // Au premier niveau, chaque section reste NOMMÉE (bouton ou titre de groupe).
  const accueil = barreLaterale(rendreApp('#/'));
  const t = texteVisible(accueil);
  for (const nom of ['Accueil', 'RTA', 'Siège', 'Mon compte', 'Outils', 'Arène', 'Arène dimensionnelle', 'Ressources', 'Bestiaire', 'Mécaniques', 'Nouveautés']) {
    ok(t.includes(nom), `menu bureau, premier niveau : « ${nom} » présent`);
  }

  // La recherche de pages vit au PREMIER niveau de la barre (relevé sur le code
  // d'avant la refonte : elle n'est pas rendue quand on est dans une section).
  ok(/aria-label="Rechercher une page"/.test(accueil), 'recherche de pages dans la barre, au premier niveau');

  // Ce qui vit dans la barre, quelle que soit la route.
  for (const hash of ['#/', '#/siege/defense', '#/compte/runes/liste']) {
    const b = barreLaterale(rendreApp(hash));
    ok(!!boutons(b).find((x) => x.texte.includes('Importer un compte') || x.ariaLabel === 'Importer un compte'), `${hash} : « Importer un compte » dans la barre`);
    ok(!!boutons(b).find((x) => x.texte === 'Paramètres' || x.ariaLabel === 'Paramètres' || x.title === 'Paramètres'), `${hash} : ⚙ Paramètres dans la barre`);
  }
  ok(/aria-label="Replier la navigation"/.test(rendreApp('#/')), 'bouton « Replier la navigation »');

  // [retrait #6], décidé par le mainteneur : Meules et Gemmes hors du menu bureau —
  // leurs routes, elles, s'affichent toujours (testRenduAppRoutes).
  const runes = valeurs(barreLaterale(rendreApp('#/compte/runes/liste')), 'href');
  ok(!runes.includes('#/compte/runes/meules') && !runes.includes('#/compte/runes/gemmes'), 'Meules et Gemmes hors du menu bureau ([retrait #6])');

  // Au deuxième niveau, un retour vers le premier.
  ok(texteVisible(barreLaterale(rendreApp('#/siege/defense'))).includes('Siège'), 'dans le Siège : la barre dit où l\'on est');

  // Les sous-sections se DÉROULENT sous
  // leur entrée — dans le Siège, ses trois sous-sections ET toutes les autres
  // sections sont à l'écran en même temps.
  const siege = barreLaterale(rendreApp('#/siege/defense'));
  const hrefs = valeurs(siege, 'href');
  for (const h of ['#/siege/defense', '#/siege/offense', '#/siege/recommandations', '#/siege/statistiques', '#/', '#/bestiary'])
    ok(hrefs.includes(h), `dans le Siège, la barre montre aussi ${h}`);
  const tSiege = texteVisible(siege);
  for (const nom of ['RTA', 'Mon compte', 'Runes', 'Outils', 'Ressources']) ok(tSiege.includes(nom), `dans le Siège : « ${nom} » reste visible`);
  ok(/aria-expanded="true"[^>]*>(?:(?!<\/button>)[\s\S])*Siège/.test(siege), 'l\'entrée « Siège » se dit déroulée');
  ok(!hrefs.includes('#/rta/ami'), 'les autres sections restent refermées');
  // Chaque sous-section déroulée garde son icône (demandé par le mainteneur).
  for (const h of ['#/siege/defense', '#/siege/offense', '#/siege/recommandations', '#/siege/statistiques']) {
    const lienSous = siege.match(new RegExp(`<a[^>]*href="${h}"[^>]*>[\\s\\S]*?</a>`))?.[0] ?? '';
    ok(lienSous.includes('<svg'), `la sous-section ${h} porte son icône`);
  }
  ok(tSiege.includes('Arène') && tSiege.includes('Arène dimensionnelle'), 'dans le Siège : Arène et arène dimensionnelle restent visibles');

  // L'arène dimensionnelle se déroule comme l'Arène : sa défense, son offense
  // et ses runes.
  const dimension = valeurs(barreLaterale(rendreApp('#/arene-dimensionnelle/offense')), 'href');
  for (const h of ['#/arene-dimensionnelle/defense', '#/arene-dimensionnelle/offense', '#/arene-dimensionnelle/runes'])
    ok(dimension.includes(h), `dans l’arène dimensionnelle, la barre montre ${h}`);
}

// L'arène dimensionnelle : sur le site, le seul message « application de
// bureau » ; dans l'app, la note seule sans runes lues, la liste de runes
// (filtres, tri) avec celles que le plugin SWEX a données.
export function testRenduAppRunesDimension() {
  titre('rendu · App — l’arène dimensionnelle, sur le site et dans l’app de bureau');
  for (const h of ['#/arene-dimensionnelle/defense', '#/arene-dimensionnelle/offense', '#/arene-dimensionnelle/runes']) {
    const t = texteVisible(rendreApp(h));
    ok(t.includes(fr.arene.dimensionBureauSeulement) && !t.includes(fr.arene.noteDimension), `site, ${h} : « disponible dans l’application de bureau »`);
  }

  const pont = globalThis as { swblacksmithBureau?: unknown };
  pont.swblacksmithBureau = { bureau: true, plateforme: 'win32' };
  try {
    const sans = texteVisible(rendreApp('#/arene-dimensionnelle/runes'));
    ok(sans.includes(fr.arene.noteDimension) && !sans.includes(fr.arene.dimensionBureauSeulement), 'app, sans runes lues : la note dit comment les obtenir');
    ok(!sans.includes(fr.listeRunes.trierPar), 'app, sans runes lues : pas de liste vide');

    const rune = { id: 1, slot: 2, set: 'violent', rank: 6, rarity: 5, level: 15, main: { code: 8, value: 42 }, subs: [] };
    faussLocalStorage({ 'swblacksmith-arene-dimension-runes-v1': JSON.stringify([rune]) });
    fenetre('#/arene-dimensionnelle/runes');
    const avec = texteVisible(rendre(<App />));
    ok(avec.includes(fr.listeRunes.trierPar) && avec.includes('1 rune'), 'app, avec les runes conservées : la liste, ses filtres et son tri');
  } finally {
    delete pont.swblacksmithBureau;
  }
}

// Fil d'Ariane de la barre du haut, bureau : le chemin du menu jusqu'à la page.
export function testRenduAppFil() {
  titre('rendu · App — le fil d\'Ariane bureau suit le menu');
  const FILS: [string, string][] = [
    ['#/', 'Accueil'],
    ['#/siege/defense', 'Jouer Siège Decks de défense'],
    ['#/rta/ami', 'Jouer RTA Ami'],
    ['#/arene', 'Jouer Arène Défense'],
    ['#/arene-dimensionnelle/offense', 'Jouer Arène dimensionnelle Offense'],
    ['#/compte/monstres/liste', 'Mon compte Monstres'],
    ['#/compte/runes/liste', 'Mon compte Runes Liste'],
    // Vue hors menu ([retrait #6]) : elle garde son nom.
    ['#/compte/runes/meules', 'Mon compte Runes Meules'],
    ['#/outils/speed-tuning', 'Outils Speed tuning'],
    ['#/outils/calculateur-degats', 'Outils Calculateur de dégâts'],
    ['#/outils/optimizer-donjon', 'Outils Optimizer de donjon'],
    ['#/bestiary', 'Ressources Bestiaire'],
    ['#/parametres', 'Paramètres'],
  ];
  for (const [hash, attendu] of FILS) {
    const fil = rendreApp(hash).match(/<nav aria-label="Fil d(?:'|&#x27;)Ariane"[\s\S]*?<\/nav>/)?.[0] ?? '';
    egal(texteVisible(fil), attendu, `${hash} → « ${attendu} »`);
  }
}

// Garde-fou de navigation (le mainteneur, 2026-10-01 ; docs/02-app/transverse/
// § Adresses) : sur CHAQUE page, chaque lien `#/…` affiché — barre latérale,
// onglets mobiles, fil d'Ariane, cartes de l'accueil, liens de page — figure
// dans la table des adresses, et mène bien où elle le dit.
// ⚠️ Ce que le rendu ne montre pas n'est pas couvert ici : le panneau mobile
// (ouvert par un geste) et la palette Ctrl K naviguent sans `href`.
export function testRenduAppLiensMorts() {
  titre('rendu · App — aucun lien mort, sur aucune page');
  const vus = new Map<string, string>(); // lien → première page où il apparaît
  for (const page of Object.keys(ADRESSES)) {
    for (const href of valeurs(rendreApp(page), 'href')) {
      if (href.startsWith('#') && !vus.has(href)) vus.set(href, page);
    }
  }
  ok(vus.size > 0, 'des liens ont bien été relevés (sinon le test ne prouverait rien)');
  for (const [href, page] of vus) {
    ok(href in ADRESSES, `${href} (vu sur ${page}) figure dans la table des adresses`);
    if (href in ADRESSES) egal(destination(href), ADRESSES[href], `${href} mène à ${ADRESSES[href]}`);
  }
  // Ce que la table promet, l'app l'affiche quelque part : une adresse de la
  // table qu'aucun lien ne propose est soit hors menu par décision, soit morte.
  // Meules et Gemmes : hors menu ([retrait #6]). Paramètres : le ⚙ y mène,
  // mais c'est un BOUTON — il ouvre et referme (§ « Le ⚙ ouvre ET referme »).
  // Onglets du bot : des boutons (`Onglets` de la librairie) qui posent l'adresse.
  // L'ancienne section Application des Paramètres : plus aucun lien n'y mène.
  const horsLien = new Set([
    '#/compte/runes/meules',
    '#/compte/runes/gemmes',
    '#/parametres',
    '#/parametres/application',
    '#/bot-discord/installation',
    '#/bot-discord/recommandations',
    '#/bot-discord/commandes',
  ]);
  for (const hash of Object.keys(ADRESSES)) {
    if (horsLien.has(hash)) continue;
    ok(vus.has(hash), `${hash} est proposé par au moins un lien`);
  }
}

export function testRenduAppMobile() {
  titre('rendu · App — onglets mobiles (la barre latérale ne vaut qu’au bureau)');
  for (const hash of ['#/', '#/siege/defense', '#/compte/runes/liste']) {
    const html = rendreApp(hash);
    const onglets = texteVisible(ongletsMobiles(html));
    egal(onglets.split(' '), ['RTA', 'Siège', 'Arène', 'Compte', 'Outils'], `${hash} : les cinq onglets, dans l'ordre, sans « Accueil »`);
    // L'accueil passe par le logo de la barre du haut : aucun onglet n'y mène.
    egal(valeurs(ongletsMobiles(html), 'href'), [], `${hash} : aucun onglet n'est un lien, chacun ouvre le choix de sa page`);
    ok(/<a href="#\/" aria-label="Accueil" class="cible-tactile[^"]*lg:hidden"/.test(html), `${hash} : le logo de la barre du haut mène à l'accueil, nommé, sur une zone de toucher agrandie`);
  }
  ok(/aria-label="Filtres et actions de la page"/.test(rendreApp('#/siege/defense')), 'bouton « Options » du panneau d\'actions mobile');
  for (const hash of ['#/compte/equipes', '#/compte/equipes/liste']) {
    ok(/aria-label="Filtres et actions de la page"/.test(rendreApp(hash)), `${hash} : « Options » ouvre le panneau de Mes équipes`);
  }
}
