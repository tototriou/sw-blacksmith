import { feuilleApp, lancerChromium } from './optimizer-navigable-banc';
import { egal, titre } from '../outils';

// Le zoom au double toucher, coupé sur toute l'app, le pincement gardé
// (src/index.css, `touch-action: manipulation` ; docs/03-developpeur/interface/deux-formats.md,
// « La tablette »).
//
// ⚠️ Sur iPad, Safari ignore la balise `viewport` (mode « version ordinateur »
// par défaut) : c'est la feuille seule qui empêche le double toucher de
// zoomer. Ce que le test garde : la valeur de chaque élément, DANS un
// conteneur qui défile compris (où la norme repart de `auto`, d'où la règle
// sur `*` et pas sur `html`), et la priorité d'une classe `touch-none`
// posée par un composant (poignées, flèches de NumberField).

export async function testZoomDoubleToucher() {
  titre('Interface · zoom au double toucher coupé, pincement gardé');
  const feuille = await feuilleApp();
  const browser = await lancerChromium();
  try {
    const contexte = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });
    const page = await contexte.newPage();
    await page.setContent(`<!DOCTYPE html><html><head><style>${feuille}</style></head><body>
      <p id="texte">Liste « Défense 1 » créée</p>
      <div class="overflow-auto h-20"><div class="h-60"><span id="dans-defilement">ligne</span></div></div>
      <div class="overflow-x-auto"><table><tr><td id="cellule">1</td></tr></table></div>
      <button id="bouton">Fermer</button>
      <span id="poignee" class="touch-none">⠿</span>
    </body></html>`);
    const valeur = (id: string) => page.evaluate((i) => getComputedStyle(document.getElementById(i)!).touchAction, id);
    egal(await page.evaluate(() => getComputedStyle(document.documentElement).touchAction), 'manipulation', 'la page : manipulation');
    egal(await valeur('texte'), 'manipulation', 'un texte hors cible cliquable : manipulation');
    egal(await valeur('dans-defilement'), 'manipulation', 'dans un conteneur qui défile : manipulation');
    egal(await valeur('cellule'), 'manipulation', 'dans un tableau qui défile en largeur : manipulation');
    egal(await valeur('bouton'), 'manipulation', 'un bouton : manipulation');
    egal(await valeur('poignee'), 'none', 'une classe touch-none l’emporte sur la règle de la feuille');
  } finally { await browser.close(); }
}
