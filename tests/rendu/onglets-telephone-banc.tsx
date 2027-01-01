import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import App from '../../src/App';
import { reinitialiserSticky } from '../../src/hooks/useStickyState';
import { viderMiroir } from '../../src/hooks/usePersistence';

// L'app entière, montée au format téléphone : ce que portent les onglets du bas
// et le panneau que chacun ouvre (onglets-telephone.test.ts).

const pause = () => new Promise((r) => setTimeout(r, 80));
async function geste(action: () => void) { flushSync(action); await pause(); }
async function patienter(lire: () => boolean): Promise<boolean> {
  for (let i = 0; i < 60; i++) { if (lire()) return true; await pause(); }
  return false;
}
const visible = (e: Element) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
const barre = () => document.querySelector<HTMLElement>('nav[aria-label="Navigation principale"]');
const onglets = () => [...(barre()?.querySelectorAll<HTMLElement>('a, button') ?? [])];
const onglet = (nom: string) => onglets().find((o) => o.textContent?.trim() === nom);
// L'onglet allumé : celui qui porte le trait (un seul trait pour toute la barre).
// Son glissement est mené à terme : c'est la colonne d'arrivée qu'on lit.
const allume = () => {
  const trait = barre()?.querySelector('[data-trait-onglet]');
  if (!trait) return '';
  trait.getAnimations().forEach((a) => a.finish());
  const { left } = trait.getBoundingClientRect();
  return onglets().filter((o) => Math.abs(o.getBoundingClientRect().left - left) < 1).map((o) => o.textContent?.trim()).join(', ');
};
const panneau = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find(visible) ?? null;
const entrees = () => [...(panneau()?.querySelectorAll<HTMLElement>('nav a, nav button') ?? [])].filter(visible);
const noms = () => entrees().map((e) => e.textContent?.trim()).join(', ');
const entree = (nom: string) => entrees().find((e) => e.textContent?.trim() === nom);
const adresse = () => location.hash || '#/';

export async function scenario(): Promise<[boolean, string][]> {
  const preuves: [boolean, string][] = [], verifier = (v: boolean, m: string) => preuves.push([v, m]);
  localStorage.clear(); viderMiroir(); reinitialiserSticky('');
  const fetchAvant = globalThis.fetch;
  // Aucune donnée de jeu : la navigation ne dépend pas du bestiaire.
  globalThis.fetch = async () => new Response('{}', { status: 404 });
  location.hash = '#/';
  const racine = createRoot(document.getElementById('racine')!);
  try {
    await geste(() => racine.render(<App />));
    if (!(await patienter(() => onglets().length > 0))) throw new Error('Barre d’onglets absente après montage d’App.');

    // La barre : cinq sections, aucune ne mène à l'accueil.
    verifier(onglets().map((o) => o.textContent?.trim()).join(', ') === 'RTA, Siège, Arène, Compte, Outils', `les cinq onglets, dans l’ordre : ${onglets().map((o) => o.textContent?.trim()).join(', ')}`);
    verifier(onglets().every((o) => o.tagName === 'BUTTON'), 'chaque onglet ouvre le choix de sa page, aucun ne mène à l’accueil');
    const largeurs = onglets().map((o) => Math.round(o.getBoundingClientRect().width));
    verifier(largeurs.every((l) => l >= 44), `chaque onglet fait 44 px de large au moins (${largeurs.join(', ')})`);
    verifier(allume() === '', `sur l’accueil, aucun onglet n’est allumé (${allume() || 'aucun'})`);

    // L'accueil : le logo de la barre du haut, nommé, sur une zone de 44 px.
    const logo = [...document.querySelectorAll<HTMLAnchorElement>('header a[href="#/"], [data-barre-fenetre] a[href="#/"]')].find(visible);
    verifier(!!logo && logo.getAttribute('aria-label') === 'Accueil', 'le logo de la barre du haut mène à l’accueil et le dit');
    if (logo) {
      const zone = getComputedStyle(logo, '::after');
      verifier(parseFloat(zone.width) >= 44 && parseFloat(zone.height) >= 44, `sa zone de toucher fait 44 px au moins (${zone.width} × ${zone.height})`);
      const dessin = logo.querySelector('svg')!.getBoundingClientRect();
      verifier(Math.round(dessin.width) === 24, `son dessin garde 24 px (${Math.round(dessin.width)})`);
    }

    // « Outils » : les deux outils, rien d'autre.
    await geste(() => onglet('Outils')!.click());
    await patienter(() => entrees().length > 0);
    verifier(panneau()?.getAttribute('aria-label') === 'Outils' && noms() === 'Optimizer, Speed tuning', `« Outils » ouvre l’Optimizer et le Speed tuning, rien d’autre : ${noms()}`);
    await geste(() => entree('Speed tuning')!.click());
    await patienter(() => adresse() === '#/outils/speed-tuning' && !panneau());
    verifier(adresse() === '#/outils/speed-tuning' && !panneau(), `« Speed tuning » y mène et referme le panneau (${adresse()})`);
    verifier(allume() === 'Outils', `sur le speed tuning, « Outils » est allumé (${allume() || 'aucun'})`);

    // « Arène » : l'arène, puis sa page.
    await geste(() => onglet('Arène')!.click());
    await patienter(() => entrees().length > 0);
    verifier(panneau()?.getAttribute('aria-label') === 'Arène' && noms() === 'Arène, Arène dimensionnelle', `« Arène » fait choisir l’arène : ${noms()}`);
    await geste(() => entree('Arène dimensionnelle')!.click());
    await patienter(() => panneau()?.getAttribute('aria-label') === 'Arène dimensionnelle' && !!entree('Runes') && !entree('Arène dimensionnelle'));
    // Le niveau sortant reste monté le temps de son glissement : on a attendu qu'il parte.
    // La première rangée du second temps ramène au premier : elle porte le nom de la section.
    verifier(noms() === 'Arène, Défense, Offense, Runes', `puis sa page (le retour en tête) : ${noms()}`);
    await geste(() => entree('Runes')!.click());
    await patienter(() => adresse() === '#/arene-dimensionnelle/runes' && !panneau());
    verifier(adresse() === '#/arene-dimensionnelle/runes' && !panneau(), `« Runes » mène aux runes de l’arène dimensionnelle (${adresse()})`);
    verifier(allume() === 'Arène', `sur une page d’arène, « Arène » est allumé (${allume() || 'aucun'})`);
    await geste(() => onglet('Arène')!.click());
    await patienter(() => entrees().length > 0);
    await geste(() => entree('Arène')!.click());
    await patienter(() => !!entree('Défense interserveur') && !entree('Arène dimensionnelle'));
    verifier(noms() === 'Arène, Défense, Offense, Défense interserveur', `l’arène porte ses trois pages : ${noms()}`);
    await geste(() => onglet('Arène')!.click());
    await patienter(() => !panneau());

    // Une ressource : atteinte par l'accueil, hors des cinq sections.
    await geste(() => { location.hash = '#/bestiary'; });
    await patienter(() => adresse() === '#/bestiary' && allume() === '');
    verifier(allume() === '', `sur une ressource, aucun onglet n’est allumé (${allume() || 'aucun'})`);
    if (logo) {
      await geste(() => logo.click());
      await patienter(() => adresse() === '#/');
      verifier(adresse() === '#/', `le logo ramène à l’accueil (${adresse()})`);
    }
  } finally {
    racine.unmount();
    globalThis.fetch = fetchAvant;
  }
  return preuves;
}
