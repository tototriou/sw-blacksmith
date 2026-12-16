// Tests au navigateur de la liste ouverte du `Selecteur` et du `Flottant` en
// couche supérieure (src/ui/), avec le clavier et le pointeur réels de
// Playwright : ce qui se passe après un clic ou une touche ne se voit pas au
// rendu serveur. Banc : ui-flottants-banc.tsx.
import type { Page } from 'playwright';
import { navigateurOptimizer } from './optimizer-navigable-banc';
import { egal, ok, titre } from '../outils';

const BANC = 'tests/rendu/ui-flottants-banc.tsx';

async function ouvrir(telephone: boolean, nom: 'selecteur' | 'selecteur-etiquete' | 'boite' | 'segmented' | 'modale' | 'zone') {
  const banc = await navigateurOptimizer(telephone, BANC);
  await banc.page.evaluate((n) => (globalThis as unknown as { bancOptimizer: { monter: (n: string) => void } }).bancOptimizer.monter(n), nom);
  return banc;
}

// L'état de la liste : ouverte, en couche supérieure, focus, entrée active.
const lireListe = (page: Page) => page.evaluate(() => {
  const liste = document.querySelector<HTMLElement>('[role="listbox"]');
  const actif = liste?.getAttribute('aria-activedescendant');
  return {
    ouverte: !!liste,
    coucheSuperieure: !!liste?.closest('[popover]')?.matches(':popover-open'),
    focusListe: !!liste && document.activeElement === liste,
    actif: actif ? document.getElementById(actif)?.textContent?.trim() ?? null : null,
    focus: document.activeElement?.textContent?.trim() ?? document.activeElement?.tagName ?? '',
    valeur: document.querySelector('[data-valeur]')?.textContent ?? '',
    hauteurs: [...document.querySelectorAll<HTMLElement>('[role="option"]')].map((o) => Math.round(o.getBoundingClientRect().height)),
  };
});

async function centre(page: Page, selecteur: string) {
  const b = (await page.locator(selecteur).first().boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

export async function testRenduUiSelecteurTab() {
  titre('rendu · src/ui — Selecteur : Tab parcourt la liste ouverte, bureau');
  const { browser, page } = await ouvrir(false, 'selecteur');
  try {
    const p = await centre(page, 'select');
    await page.mouse.click(p.x, p.y);
    let e = await lireListe(page);
    ok(e.ouverte && e.coucheSuperieure && e.focusListe, 'clic : la liste de la charte s\'ouvre en couche supérieure, focus dans la liste');
    await page.keyboard.press('Tab');
    egal((await lireListe(page)).actif, 'Bêta', 'ouverte à la souris, le premier Tab cercle la valeur retenue');
    await page.keyboard.press('Tab');
    egal((await lireListe(page)).actif, 'Delta', 'Tab passe à l\'entrée suivante, la désactivée sautée');
    await page.keyboard.press('Shift+Tab');
    egal((await lireListe(page)).actif, 'Bêta', 'Maj+Tab revient à la précédente');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    e = await lireListe(page);
    ok(!e.ouverte && e.valeur === 'b' && e.focus === 'Après', `après la dernière, Tab ferme sans choisir et continue au contrôle suivant (${JSON.stringify(e)})`);
  } finally { await browser.close(); }
}

// Au doigt, le navigateur mobile ouvre sa roue ou sa feuille même quand
// l'appui est annulé : le `Selecteur` laisse donc la liste au système, sans
// ouvrir la sienne par-dessus. Le Chromium sans tête ne dessine pas la liste
// native : on vérifie qu'aucune liste de la charte ne s'ouvre et qu'aucun
// événement du `<select>` n'est annulé.
const guetterAnnulations = (page: Page) => page.evaluate(() => {
  const w = globalThis as unknown as { annules: string[] };
  w.annules = [];
  const select = document.querySelector('select')!;
  for (const type of ['pointerdown', 'mousedown', 'click', 'keydown']) {
    window.addEventListener(type, (e) => {
      if (e.target === select && e.defaultPrevented) w.annules.push(type);
    });
  }
});
const lireAnnulations = (page: Page) => page.evaluate(() => (globalThis as unknown as { annules: string[] }).annules.splice(0));

export async function testRenduTelephoneUiSelecteurListe() {
  titre('rendu · src/ui — Selecteur : liste native au doigt, téléphone');
  const { browser, page } = await ouvrir(true, 'selecteur');
  try {
    await guetterAnnulations(page);
    const p = await centre(page, 'select');
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(300);
    ok(!(await lireListe(page)).ouverte, 'toucher : la liste de la charte ne s\'ouvre pas, seule la liste du système');
    egal((await lireAnnulations(page)).join(), '', 'aucun événement du <select> n\'est annulé : la liste native s\'ouvre');
    await page.keyboard.press('ArrowDown');
    ok(!(await lireListe(page)).ouverte, 'au clavier sur un écran tactile, la liste native aussi');
  } finally { await browser.close(); }
}

// Le `Selecteur` rangé dans un `<label>` (fenêtre « Nouvelle liste » de
// l'Optimizer, et une douzaine d'autres écrans). Un clic que l'étiquette
// renvoie au `<select>` sans être annulé ouvre la liste NATIVE de Chrome —
// que le Chromium sans tête ne dessine pas : on guette donc ce clic renvoyé,
// et s'il a été annulé.
async function selecteurEtiquete() {
  const { browser, page } = await ouvrir(false, 'selecteur-etiquete');
  try {
    await page.evaluate(() => {
      const w = globalThis as unknown as { renvois: string[] };
      w.renvois = [];
      const select = document.querySelector('select')!;
      // À la fenêtre, après le gestionnaire de React posé sur la racine.
      window.addEventListener('click', (e) => {
        if (e.target === select) w.renvois.push(e.defaultPrevented ? 'annulé' : 'natif');
      });
    });
    const renvois = () => page.evaluate(() => (globalThis as unknown as { renvois: string[] }).renvois.splice(0));
    const toucher = async (selecteur: string) => {
      const p = await centre(page, selecteur);
      await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(300);
    };
    await toucher('select');
    ok((await lireListe(page)).ouverte, 'le sélecteur ouvre la liste de la charte');
    await renvois();
    await toucher('[role="option"]:has-text("Alpha")');
    let e = await lireListe(page);
    ok(!e.ouverte && e.valeur === 'a', 'choisir une entrée pose la valeur et ferme la liste');
    egal((await renvois()).join(), '', 'le choix n\'est pas renvoyé au <select> par l\'étiquette (sans quoi Chrome rouvre sa liste native)');
    await toucher('[data-intitule]');
    e = await lireListe(page);
    ok(e.ouverte && e.coucheSuperieure, 'toucher l\'intitulé ouvre la liste de la charte');
    egal((await renvois()).join(), 'annulé', 'le clic renvoyé par l\'étiquette est annulé : pas de liste native');
  } finally { await browser.close(); }
}

export async function testRenduUiSelecteurEtiquete() {
  titre('rendu · src/ui — Selecteur dans un label : pas de liste native après le choix, bureau');
  await selecteurEtiquete();
}

export async function testRenduTelephoneUiSelecteurEtiquete() {
  titre('rendu · src/ui — Selecteur dans un label : liste native seule, téléphone');
  const { browser, page } = await ouvrir(true, 'selecteur-etiquete');
  try {
    await guetterAnnulations(page);
    const p = await centre(page, '[data-intitule]');
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(300);
    ok(!(await lireListe(page)).ouverte, 'toucher l\'intitulé n\'ouvre pas la liste de la charte');
    egal((await lireAnnulations(page)).join(), '', 'le clic renvoyé au <select> n\'est pas annulé : la liste native s\'ouvre');
  } finally { await browser.close(); }
}

export async function testRenduUiFlottantBoiteQuiDefile() {
  titre('rendu · src/ui — Flottant dans une boîte qui défile : premier plan, jamais rogné');
  const { browser, page } = await ouvrir(false, 'boite');
  try {
    const lire = () => page.evaluate(() => {
      const s = document.querySelector<HTMLElement>('[aria-label="Surface"]')!;
      const boite = document.querySelector<HTMLElement>('[data-boite]')!.getBoundingClientRect();
      const r = s.getBoundingClientRect();
      // Un point de la surface hors de la boîte (à droite et sous elle) : la
      // surface y est-elle ce que l'on voit ?
      const dehors = document.elementFromPoint(Math.min(r.right - 4, innerWidth - 1), Math.min(r.bottom - 4, innerHeight - 1));
      return {
        // Masquée quand l'ancre sort de sa boîte : `visibility: hidden`, la
        // surface restant ouverte dans la couche supérieure.
        ouverte: s.matches(':popover-open') && getComputedStyle(s).visibility !== 'hidden',
        debordeLaBoite: r.right > boite.right && r.bottom > boite.bottom,
        visibleDehors: !!dehors && s.contains(dehors),
      };
    });
    const e = await lire();
    ok(e.ouverte && e.debordeLaBoite && e.visibleDehors, `plus large et plus haute que sa boîte, la surface se voit en entier, au premier plan (${JSON.stringify(e)})`);
    await page.evaluate(() => { document.querySelector<HTMLElement>('[data-boite]')!.scrollTop = 200; });
    await page.waitForTimeout(100);
    ok(!(await lire()).ouverte, 'l\'ancre sortie de la boîte en la faisant défiler : la surface se masque');
    await page.evaluate(() => { document.querySelector<HTMLElement>('[data-boite]')!.scrollTop = 0; });
    await page.waitForTimeout(100);
    ok((await lire()).ouverte, 'l\'ancre revenue : la surface réapparaît');
  } finally { await browser.close(); }
}

// `Segmented` choisit sa forme à la mesure : sur une ligne tant que tout tient,
// ses libellés sur deux lignes (coupés à un espace, au texte normal) sinon,
// tous les crans à la même hauteur ; le clic ne change pas la forme.
export async function testRenduUiSegmentedDeuxLignes() {
  titre('rendu · src/ui — Segmented : deux lignes seulement quand une ne tient pas');
  const { browser, page } = await ouvrir(false, 'segmented');
  try {
    const lire = (largeur: number) => page.evaluate((l) => [...document.querySelectorAll<HTMLButtonElement>(`[data-segmented="${l}"] button`)].map((b) => ({
      texte: b.textContent, hauteur: Math.round(b.getBoundingClientRect().height), police: getComputedStyle(b).fontSize,
      deborde: b.scrollWidth > b.clientWidth,
    })), largeur);
    const large = await lire(600);
    ok(large.length === 4 && large.every((c) => c.hauteur === 26 && !c.deborde), `600 px : tout tient, les quatre crans sur une ligne, 26 px (${JSON.stringify(large.map((c) => c.hauteur))})`);
    const etroit = await lire(300);
    const hauteurs = etroit.map((c) => c.hauteur);
    ok(hauteurs.every((h) => h === hauteurs[0]) && hauteurs[0] > 26 && etroit.every((c) => !c.deborde && c.police === large[0].police),
      `300 px : libellés sur deux lignes, tous les crans à la même hauteur, au texte normal, sans débordement (${JSON.stringify(etroit)})`);
    await page.getByRole('button', { name: 'Offenses siège' }).last().click();
    egal((await lire(300)).map((c) => c.hauteur), hauteurs, 'un clic sur un cran ne change ni la forme ni la hauteur');
    egal((await lire(600)).map((c) => c.hauteur), large.map((c) => c.hauteur), 'ni celles du contrôle où tout tient');
  } finally { await browser.close(); }
}

// La `Modale` ne se ferme au clic à côté que si l'appui ET le relâché sont sur le
// fond : un texte sélectionné en glissant hors de la boîte ne la ferme plus.
const modaleOuverte = (page: Page) => page.evaluate(() => !!document.querySelector('[role="dialog"]'));

export async function testRenduUiModaleClicACote() {
  titre('rendu · src/ui — Modale : le clic à côté ferme, un glisser qui sort de la boîte non');
  const { browser, page } = await ouvrir(false, 'modale');
  try {
    const corps = await centre(page, '[data-corps]');
    await page.mouse.move(corps.x, corps.y);
    await page.mouse.down();
    await page.mouse.move(5, 5, { steps: 5 });
    await page.mouse.up();
    ok(await modaleOuverte(page), 'appui dans la boîte, relâché sur le fond : la modale reste ouverte');
    await page.mouse.move(5, 5);
    await page.mouse.down();
    await page.mouse.move(corps.x, corps.y, { steps: 5 });
    await page.mouse.up();
    ok(await modaleOuverte(page), 'appui sur le fond, relâché dans la boîte : la modale reste ouverte');
    await page.mouse.click(corps.x, corps.y);
    ok(await modaleOuverte(page), 'un clic dans la boîte : ouverte');
    await page.mouse.click(5, 5);
    ok(!(await modaleOuverte(page)), 'un clic sur le fond : la modale se ferme');
  } finally { await browser.close(); }
}

export async function testRenduTelephoneUiModaleClicACote() {
  titre('rendu · src/ui — Modale au doigt : toucher la boîte la garde, toucher le fond la ferme');
  const { browser, page } = await ouvrir(true, 'modale');
  try {
    const corps = await centre(page, '[data-corps]');
    await page.touchscreen.tap(corps.x, corps.y);
    ok(await modaleOuverte(page), 'toucher la boîte : ouverte');
    await page.touchscreen.tap(5, 5);
    ok(!(await modaleOuverte(page)), 'toucher le fond : la modale se ferme');
  } finally { await browser.close(); }
}

// Une `ZoneCliquable` imbriquée laisse au bouton posé en elle son clic et ses
// touches ; le reste de la carte reste la zone, à la souris comme au clavier.
export async function testRenduUiZoneImbriquee() {
  titre('rendu · src/ui — ZoneCliquable imbriquée : un bouton dedans garde son geste');
  const { browser, page } = await ouvrir(false, 'zone');
  try {
    const gestes = () => page.evaluate(() => document.querySelector('[data-gestes]')!.textContent);
    await page.click('[data-texte]');
    egal(await gestes(), 'carte', 'un clic sur le corps de la carte : la carte');
    await page.click('[data-bouton]');
    egal(await gestes(), 'carte,bouton', 'un clic sur le bouton : le bouton seul');
    await page.focus('[data-bouton]');
    await page.keyboard.press('Enter');
    await page.keyboard.press(' ');
    egal(await gestes(), 'carte,bouton,bouton,bouton', 'Entrée et Espace sur le bouton : le bouton seul, jamais la carte');
    await page.focus('[data-carte]');
    await page.keyboard.press('Enter');
    await page.keyboard.press(' ');
    egal(await gestes(), 'carte,bouton,bouton,bouton,carte,carte', 'Entrée et Espace sur la carte : la carte');
  } finally { await browser.close(); }
}
