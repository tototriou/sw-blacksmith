import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import App from '../../src/App';
import { Releves } from '../../src/components/siege/SiegeStatistiques';
import { saveAccount } from '../../src/lib/accountStore';
import { runesUtiliseesVides } from '../../src/lib/importAccount';
import { reinitialiserSticky } from '../../src/hooks/useStickyState';
import { setPersistence, viderMiroir } from '../../src/hooks/usePersistence';
import type { RecosPourAjout } from '../../src/components/siege/AjoutOffenseReco';
import { TOUS_LES_SIEGES, type RelevesSiege, type SiegeReleve } from '../../src/lib/siegeStatistiques';
import type { EffectLine, RuneDetail } from '../../src/types';

// Les graphes zoomables dans un vrai navigateur : la molette, le glisser et le
// pincement (src/hooks/useZoomGraphe.ts) passent par de vrais événements
// pointeur et molette — un rendu serveur ne les voit pas.
//  - Compte › Runes › Courbes, monté par App avec un compte fabriqué ;
//  - Siège › Statistiques, la courbe d'un siège et l'évolution siège par siège.
// Données fabriquées : aucun nom réel.

const pause = () => new Promise((r) => setTimeout(r, 60));
async function geste(action: () => void) {
  flushSync(action);
  await pause();
}
async function attendre(lire: () => boolean, quoi: string) {
  for (let i = 0; i < 80; i++) {
    if (lire()) return;
    await pause();
  }
  const svgs = [...document.querySelectorAll('svg[viewBox]')].map((s) => s.getAttribute('viewBox')).join(' | ');
  throw new Error(`Attendu absent : ${quoi} — ${location.hash} ; svg : ${svgs} ; texte : ${(document.body.textContent ?? '').slice(0, 400)}`);
}

// ── Données ───────────────────────────────────────────────────────────────────
// Soixante runes aux sous-stats variées : assez de rangs pour zoomer (le
// plancher est de cinq), des efficiences toutes différentes.
const e = (code: number, value: number): EffectLine => ({ code, value });
const SETS = ['violent', 'swift', 'will', 'fatal', 'rage', 'despair'];
const RUNES: RuneDetail[] = Array.from({ length: 60 }, (_, i) => ({
  id: i + 1,
  slot: (i % 6) + 1,
  set: SETS[i % 6],
  rank: 6,
  rarity: 5,
  level: 15,
  main: e(8, 42),
  subs: [e(9, 3 + ((i * 7) % 16)), e(10, 4 + ((i * 5) % 20)), e(4, 4 + ((i * 3) % 18)), e(2, 4 + ((i * 11) % 15))],
}));

const MOI = 1;
const heure = (jour: number, h: number, m = 0) => Date.UTC(2026, 10, jour, h, m) / 1000;
const siege = (jour: number, matchId: number): SiegeReleve => ({
  siegeId: matchId,
  matchId,
  debut: heure(jour, 11),
  fin: heure(jour, 18),
  vu: heure(jour, 18),
  guildes: [
    { id: 10, nom: 'Les Forgerons', position: 1, rang: 2, score: 8269, membres: 25, attaques: 204, monstresUtilises: 612, mienne: true },
    { id: 20, nom: 'Les Autres', position: 2, rang: 1, score: 20000, membres: 25, attaques: 237, monstresUtilises: 705, mienne: false },
  ],
  joueurs: [
    { id: MOI, nom: 'Moi-même', guilde: 10 },
    { id: 2, nom: 'Allié', guilde: 10 },
    { id: 3, nom: 'Adversaire', guilde: 20 },
  ],
  // Une attaque toutes les vingt minutes, de chaque côté, un résultat sur
  // deux gagné : les deux bandes ont de quoi se zoomer.
  attaques: Array.from({ length: 18 }, (_, k) => ({
    t: heure(jour, 12 + Math.floor(k / 3), (k % 3) * 20),
    attaquant: k % 2 ? 3 : MOI,
    guildeAttaquante: k % 2 ? 20 : 10,
    defenseur: k % 2 ? 2 : 3,
    guildeDefense: k % 2 ? 10 : 20,
    victoire: k % 3 !== 0,
    base: 4,
    monstres: null,
    points: 10,
    tour: 5,
  })),
  defenses: [],
  monstresUtilises: [],
  attendues: [],
  resultat: { rang: 2, nbGuildes: 2, score: 1461, variation: 0 },
  sources: { carte: true, resume: false, journaux: 1, defenses: true },
  direct: null,
  historique: null,
});
const SIEGES = [siege(10, 2026111001), siege(13, 2026111302), siege(17, 2026111703)];
const releves: RelevesSiege = { moi: MOI, maGuilde: 10, sieges: SIEGES, saison: null, membres: null };
// Aucune recommandation : les graphes n'y touchent pas.
const RECOS: RecosPourAjout = {
  state: { recos: [] }, addReco: () => '', ajouterOffense: () => {},
  synchroniserDiscord: () => ({ ajoutees: 0, misesAJour: 0, conflits: 0, retirees: 0, detachees: 0 }), apresPublicationDiscord: () => {}, apresConflitDiscord: () => {},
};

// ── Lectures ──────────────────────────────────────────────────────────────────
const VUE_ENTIERE = 'Revenir à la vue entière';
const textes = (svg: SVGSVGElement, garder: (t: SVGTextElement) => boolean) =>
  [...svg.querySelectorAll('text')].filter(garder).map((t) => t.textContent ?? '');
const boutonVueEntiere = (dans: ParentNode) => dans.querySelector<HTMLButtonElement>(`button[aria-label="${VUE_ENTIERE}"]`);
// Un point du DESSIN, en coordonnées d'écran : par la matrice du SVG, que le
// plein écran tourne au téléphone.
function ecran(svg: SVGSVGElement, x: number, y: number) {
  const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()!);
  return { clientX: p.x, clientY: p.y };
}
function molette(svg: SVGSVGElement, x: number, y: number, deltaY: number) {
  const ev = new WheelEvent('wheel', { ...ecran(svg, x, y), deltaY, bubbles: true, cancelable: true });
  svg.dispatchEvent(ev);
  return ev;
}
function pointeur(svg: SVGSVGElement, type: string, x: number, y: number, id: number, pointerType: 'mouse' | 'touch') {
  svg.dispatchEvent(new PointerEvent(type, { ...ecran(svg, x, y), pointerId: id, pointerType, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, isPrimary: id === 1 }));
}
async function glisser(svg: SVGSVGElement, de: [number, number], a: [number, number]) {
  await geste(() => pointeur(svg, 'pointermove', de[0], de[1], 1, 'mouse'));
  await geste(() => pointeur(svg, 'pointerdown', de[0], de[1], 1, 'mouse'));
  for (let k = 1; k <= 4; k++) await geste(() => pointeur(svg, 'pointermove', de[0] + ((a[0] - de[0]) * k) / 4, de[1] + ((a[1] - de[1]) * k) / 4, 1, 'mouse'));
  // Le clic suit le relâchement dans la même tâche, comme au navigateur.
  await geste(() => {
    pointeur(svg, 'pointerup', a[0], a[1], 1, 'mouse');
    svg.dispatchEvent(new MouseEvent('click', { ...ecran(svg, a[0], a[1]), bubbles: true, cancelable: true }));
  });
}
// Deux doigts qui s'écartent autour d'un point du dessin.
async function pincer(svg: SVGSVGElement, cx: number, cy: number) {
  await geste(() => {
    pointeur(svg, 'pointerdown', cx - 40, cy, 11, 'touch');
    pointeur(svg, 'pointerdown', cx + 40, cy, 12, 'touch');
  });
  for (let k = 1; k <= 5; k++)
    await geste(() => {
      pointeur(svg, 'pointermove', cx - 40 - k * 30, cy, 11, 'touch');
      pointeur(svg, 'pointermove', cx + 40 + k * 30, cy, 12, 'touch');
    });
  await geste(() => {
    pointeur(svg, 'pointerup', cx - 190, cy, 11, 'touch');
    pointeur(svg, 'pointerup', cx + 190, cy, 12, 'touch');
  });
}

// CurveChart : viewBox 820 × 380, aire de tracé de x 52 à 802, y 20 à 338.
const courbe = () => document.querySelector<SVGSVGElement>('svg[viewBox="0 0 820 380"]');
const rangs = (svg: SVGSVGElement) => textes(svg, (t) => t.getAttribute('y') === '356');
const valeursCourbe = (svg: SVGSVGElement) => textes(svg, (t) => t.getAttribute('x') === '44');

async function monterCourbes(): Promise<Root> {
  localStorage.clear();
  viderMiroir();
  reinitialiserSticky('');
  setPersistence(true);
  const enregistre = await saveAccount({
    box: [], runes: RUNES, artifacts: [], relics: [], crafts: [], usedRuneIds: runesUtiliseesVides(),
    relicUsageById: {}, runeMarkerLabels: {}, exportedAt: null, wizardName: 'Synthétique',
  });
  if (!enregistre) throw new Error('Compte synthétique non enregistré.');
  // ⚠️ App ne relit le compte conservé qu'une fois les monstres chargés : un
  // seul, fabriqué, suffit.
  const monstre = { id: 1, com2usId: 10101, name: 'Monstre Un', element: 'fire', archetype: 'attack', stars: 6, naturalStars: 5, secondAwaken: false, image: null,
    stats: { hp: 10000, attack: 800, defense: 700, speed: 100, critRate: 15, critDamage: 50, resistance: 15, accuracy: 0 }, leaderSkill: null };
  globalThis.fetch = async (url) => (String(url).endsWith('data/monsters.json')
    ? new Response(JSON.stringify({ monsters: [monstre], meta: { source: 'live' } }))
    : new Response('{}', { status: 404 }));
  location.hash = '#/compte/runes/courbes';
  const racine = createRoot(document.getElementById('racine')!);
  // ⚠️ Sous `StrictMode`, comme src/main.tsx : React y démonte puis remonte
  // chaque effet, et l'écouteur de molette doit y survivre.
  await geste(() => racine.render(<StrictMode><App /></StrictMode>));
  await attendre(() => !!courbe() && rangs(courbe()!).includes('60'), 'le graphe des Courbes, soixante rangs');
  return racine;
}

// ── Bureau : Courbes ──────────────────────────────────────────────────────────
async function courbesSouris(verifier: (v: boolean, m: string) => void) {
  const racine = await monterCourbes();
  try {
    const svg = courbe()!;
    const vueEntiere = boutonVueEntiere(document)!;
    verifier(!!vueEntiere && vueEntiere.disabled, 'Courbes (App) : « Revenir à la vue entière » affiché, désactivé à la vue entière');
    const rangsAvant = rangs(svg);
    const valeursAvant = valeursCourbe(svg);

    // Un clic simple ouvre toujours la rune du rang visé.
    await geste(() => pointeur(svg, 'pointermove', 200, 150, 1, 'mouse'));
    await geste(() => svg.dispatchEvent(new MouseEvent('click', { ...ecran(svg, 200, 150), bubbles: true })));
    const fermer = () => document.querySelector<HTMLButtonElement>('button[aria-label="Fermer le détail"]');
    verifier(!!fermer(), 'Courbes : un clic sans glisser ouvre la rune du rang visé');
    await geste(() => fermer()!.click());

    const ev = molette(svg, 300, 150, -600);
    await pause();
    verifier(ev.defaultPrevented, 'molette sur le graphe : la page ne défile pas');
    verifier(!boutonVueEntiere(document)!.disabled, 'molette : « Revenir à la vue entière » s’active');
    const rangsZoom = rangs(courbe()!);
    verifier(!rangsZoom.includes('60') && rangsZoom.join() !== rangsAvant.join(), `molette : l’axe des rangs se resserre (${rangsAvant.join(' ')} → ${rangsZoom.join(' ')})`);
    verifier(valeursCourbe(courbe()!).join() !== valeursAvant.join(), `molette : l’axe vertical zoome aussi (${valeursAvant.join(' ')} → ${valeursCourbe(courbe()!).join(' ')})`);

    // Tirer vers la droite montre les rangs de gauche ; lâcher n'ouvre rien.
    await glisser(courbe()!, [500, 150], [700, 150]);
    const rangsGlisses = rangs(courbe()!);
    verifier(Number(rangsGlisses[0]) < Number(rangsZoom[0]), `glisser vers la droite : la fenêtre recule dans le classement (${rangsZoom[0]} → ${rangsGlisses[0]})`);
    verifier(!fermer(), 'lâcher un glisser n’ouvre pas de rune');

    await geste(() => boutonVueEntiere(document)!.click());
    verifier(rangs(courbe()!).join() === rangsAvant.join() && valeursCourbe(courbe()!).join() === valeursAvant.join(), '« Revenir à la vue entière » : les deux axes reviennent à toutes les données');
    verifier(boutonVueEntiere(document)!.disabled, 'puis le bouton se désactive');

    // Dézoomer au-delà de tout ne crée pas de vide : la vue reste entière.
    molette(courbe()!, 300, 150, 600);
    await pause();
    verifier(boutonVueEntiere(document)!.disabled && rangs(courbe()!).join() === rangsAvant.join(), 'dézoomer à la vue entière ne sort pas des données');
  } finally {
    racine.unmount();
  }
}

// ── Bureau : Siège › Statistiques ─────────────────────────────────────────────
// Les graphes du Siège dessinent en pixels (pas de viewBox) : marges 34 à
// gauche, 10 en haut ; la courbe d'un siège a deux bandes (attaques de 10 à 180,
// WR de 202 à 272), l'évolution une seule (de 10 à 150).
const etiquettesY = (svg: SVGSVGElement, de: number, a: number) =>
  textes(svg, (t) => t.getAttribute('x') === '28' && Number(t.getAttribute('y')) >= de && Number(t.getAttribute('y')) <= a + 8);

async function siegeSouris(verifier: (v: boolean, m: string) => void) {
  reinitialiserSticky('');
  const racine = createRoot(document.getElementById('racine')!);
  try {
    // La courbe d'UN siège : deux bandes, deux échelles.
    await geste(() => racine.render(<StrictMode><Releves releves={releves} monsters={[]} recos={RECOS} maintenant={heure(20, 0)} siegeDepart={SIEGES[2].matchId} /></StrictMode>));
    const courbeSiege = () => [...document.querySelectorAll<SVGSVGElement>('svg[role="img"]')].find((s) => textes(s, () => true).includes('WR'))!;
    await attendre(() => !!courbeSiege(), 'la courbe du siège');
    const svg = courbeSiege();
    const attaques = () => etiquettesY(courbeSiege(), 10, 180);
    const wr = () => etiquettesY(courbeSiege(), 202, 272);
    const vueEntiere = () => {
      // Le bouton de CE graphe : dans la ligne de sa légende.
      let n: Element | null = courbeSiege();
      while (n && !boutonVueEntiere(n)) n = n.parentElement;
      return n ? boutonVueEntiere(n)! : null;
    };
    verifier(!!vueEntiere() && vueEntiere()!.disabled, 'Siège, courbe d’un siège : « Revenir à la vue entière » dans la ligne de la légende, désactivé');
    const [attaquesAvant, wrAvant] = [attaques(), wr()];
    const largeur = Number(svg.getAttribute('width'));
    molette(svg, largeur / 2, 95, -600);
    await pause();
    verifier(attaques().join() !== attaquesAvant.join() && wr().join() === wrAvant.join(), `molette sur la bande des attaques : seule son échelle zoome (${attaquesAvant.join(' ')} → ${attaques().join(' ')} ; WR ${wr().join(' ')})`);
    verifier(!vueEntiere()!.disabled, 'molette : le bouton du graphe s’active');
    molette(courbeSiege(), largeur / 2, 237, -600);
    await pause();
    verifier(wr().join() !== wrAvant.join(), `molette sur la bande du WR : son échelle zoome à son tour (${wrAvant.join(' ')} → ${wr().join(' ')})`);
    const heures = () => textes(courbeSiege(), (t) => Number(t.getAttribute('y')) > 280);
    const heuresZoom = heures();
    await glisser(courbeSiege(), [largeur / 2, 95], [largeur / 2 + 150, 95]);
    verifier(heures().join() !== heuresZoom.join(), `glisser : la fenêtre de temps se déplace (${heuresZoom[0]} → ${heures()[0]})`);
    await geste(() => vueEntiere()!.click());
    verifier(attaques().join() === attaquesAvant.join() && wr().join() === wrAvant.join() && vueEntiere()!.disabled, '« Revenir à la vue entière » : les deux bandes reviennent à toutes les données');
    racine.render(<></>);
    await pause();

    // L'évolution siège par siège, sur « Tous les sièges » : un clic ouvre un
    // siège, mais le clic qui termine un glisser n'ouvre rien.
    await geste(() => racine.render(<StrictMode><Releves releves={releves} monsters={[]} recos={RECOS} maintenant={heure(20, 0)} siegeDepart={TOUS_LES_SIEGES} /></StrictMode>));
    const evolution = () => [...document.querySelectorAll<SVGSVGElement>('svg[role="img"]')].find((s) => !textes(s, () => true).includes('WR') && s.querySelector('circle'))!;
    await attendre(() => !!evolution(), 'la courbe d’évolution');
    const valeurs = () => etiquettesY(evolution(), 10, 150);
    const valeursAvant = valeurs();
    const largeurEvo = Number(evolution().getAttribute('width'));
    molette(evolution(), largeurEvo / 2, 80, -600);
    await pause();
    verifier(valeurs().join() !== valeursAvant.join(), `évolution, molette : l’échelle du WR zoome (${valeursAvant.join(' ')} → ${valeurs().join(' ')})`);
    await glisser(evolution(), [largeurEvo / 2, 80], [largeurEvo / 2, 40]);
    verifier(!!evolution() && !courbeSiegeOuverte(), 'évolution : lâcher un glisser n’ouvre pas le siège visé');
    // …et un clic simple l'ouvre toujours.
    await geste(() => pointeur(evolution(), 'pointermove', largeurEvo / 2, 80, 1, 'mouse'));
    await geste(() => evolution().dispatchEvent(new MouseEvent('click', { ...ecran(evolution(), largeurEvo / 2, 80), bubbles: true })));
    verifier(courbeSiegeOuverte(), 'évolution : un clic sans glisser ouvre le siège visé');
  } finally {
    racine.unmount();
  }
  // Un siège ouvert affiche sa courbe en deux bandes (le texte « WR »).
  function courbeSiegeOuverte() {
    return [...document.querySelectorAll<SVGSVGElement>('svg[role="img"]')].some((s) => textes(s, () => true).includes('WR'));
  }
}

// ── Téléphone : Courbes ───────────────────────────────────────────────────────
async function courbesDoigt(verifier: (v: boolean, m: string) => void) {
  const racine = await monterCourbes();
  try {
    const rangsAvant = rangs(courbe()!);
    const vueEntiere = boutonVueEntiere(document)!;
    verifier(getComputedStyle(vueEntiere.parentElement!).display === 'none', 'téléphone, dans la page : pas de « Revenir à la vue entière » (le graphe n’y zoome pas)');
    await pincer(courbe()!, 400, 180);
    verifier(rangs(courbe()!).join() === rangsAvant.join(), 'téléphone, dans la page : pincer ne zoome pas (deux doigts font défiler)');

    await geste(() => document.querySelector<HTMLButtonElement>('button[aria-label="Afficher le graphe en plein écran"]')!.click());
    await attendre(() => !!document.querySelector('button[aria-label="Quitter le plein écran"]'), 'le plein écran');
    const enGrand = courbe()!;
    const boutonGrand = boutonVueEntiere(document)!;
    verifier(getComputedStyle(boutonGrand.parentElement!).display !== 'none' && boutonGrand.disabled, 'plein écran : « Revenir à la vue entière » affiché, désactivé');
    await pincer(enGrand, 400, 180);
    const rangsZoom = rangs(courbe()!);
    verifier(rangsZoom.join() !== rangsAvant.join() && !rangsZoom.includes('60'), `plein écran : pincer zoome (${rangsAvant.join(' ')} → ${rangsZoom.join(' ')})`);
    verifier(!boutonVueEntiere(document)!.disabled, 'plein écran : le bouton s’active');

    await geste(() => document.querySelector<HTMLButtonElement>('button[aria-label="Quitter le plein écran"]')!.click());
    await attendre(() => !!document.querySelector('button[aria-label="Afficher le graphe en plein écran"]'), 'le retour à la page');
    verifier(rangs(courbe()!).join() === rangsAvant.join(), 'quitter le plein écran remet le zoom à plat');
  } finally {
    racine.unmount();
  }
}

// Les Courbes montées et LAISSÉES à l'écran : le test y joue la vraie souris
// de Playwright (molette native, sélection de texte), que des événements
// fabriqués ne déclenchent pas.
export async function monterPourSouris(): Promise<void> {
  await monterCourbes();
}

export async function scenario(telephone: boolean): Promise<[boolean, string][]> {
  const preuves: [boolean, string][] = [];
  const verifier = (v: boolean, m: string) => preuves.push([v, m]);
  if (telephone) await courbesDoigt(verifier);
  else {
    await courbesSouris(verifier);
    await siegeSouris(verifier);
  }
  return preuves;
}
