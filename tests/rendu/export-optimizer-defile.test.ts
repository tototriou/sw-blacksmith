import type { Page } from 'playwright';
import { navigateurOptimizer } from './optimizer-navigable-banc';
import { ok, titre } from '../outils';

// Exporter depuis « Mes équipes » défilée ouvre un compte rendu AVANT que
// l'Optimizer s'affiche : le verrou du dialogue tenait l'ancien défilement, et
// la page de bureau arrivait le haut hors de l'écran, sa hauteur trop grande.
interface Vue { hash: string; haut: number; bas: number; fenetre: number; defilement: number; dialogue: boolean }
const lire = (page: Page): Promise<Vue> => page.evaluate(() => {
  const r = document.querySelector('[data-page-fenetre]')?.getBoundingClientRect();
  return { hash: location.hash, haut: r ? Math.round(r.top) : NaN, bas: r ? Math.round(r.bottom) : NaN, fenetre: innerHeight,
    defilement: Math.round(-document.body.getBoundingClientRect().top), dialogue: !!document.querySelector('[role="dialog"]') };
});
const pose = (page: Page) => page.waitForTimeout(300);

async function exporterDefile(page: Page): Promise<number> {
  await page.evaluate(() => (globalThis as unknown as { bancOptimizer: { scenario: () => Promise<void> } }).bancOptimizer.scenario());
  const menus = page.getByRole('button', { name: 'Actions de l’équipe', exact: true });
  await menus.last().waitFor();
  const defilement = await page.evaluate(() => { window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }); return Math.round(scrollY); });
  await menus.last().click();
  await page.getByRole('menuitem', { name: 'Exporter vers l’Optimizer' }).click();
  await page.getByRole('dialog').waitFor();
  await page.waitForFunction(() => location.hash === '#/outils/optimizer');
  return defilement;
}

export async function testRenduExportOptimizerDefile() {
  titre('App · export depuis « Mes équipes » défilée : l’Optimizer arrive en haut, à la hauteur de la fenêtre');
  const { browser, page } = await navigateurOptimizer(false, 'tests/rendu/export-optimizer-defile-banc.tsx');
  try {
    // Un écran de 1 920 × 1 080, application agrandie (barre des tâches retranchée).
    await page.setViewportSize({ width: 1920, height: 1032 });
    const defilement = await exporterDefile(page);
    ok(defilement > 40, `« Mes équipes » est défilée au moment de l’export (${defilement} px)`);
    await page.locator('[data-page-fenetre]').waitFor();
    await pose(page);
    const ouvert = await lire(page);
    ok(ouvert.dialogue && ouvert.haut >= 48, `compte rendu ouvert : le haut de l’Optimizer reste sous la barre ${JSON.stringify(ouvert)}`);
    ok(ouvert.bas === ouvert.fenetre - 16, `compte rendu ouvert : la page finit à 16 px du bas de la fenêtre ${JSON.stringify(ouvert)}`);
    await page.keyboard.press('Escape');
    await pose(page);
    const ferme = await lire(page);
    ok(!ferme.dialogue && ferme.defilement === 0 && ferme.haut === ouvert.haut && ferme.bas === ouvert.bas,
      `compte rendu fermé : rien ne bouge ${JSON.stringify(ferme)}`);
  } finally { await browser.close(); }
}

export async function testRenduTelephoneExportOptimizerDefile() {
  titre('App · export depuis « Mes équipes » défilée, au téléphone : l’Optimizer arrive en haut et y reste');
  const { browser, page } = await navigateurOptimizer(true, 'tests/rendu/export-optimizer-defile-banc.tsx');
  try {
    const defilement = await exporterDefile(page);
    ok(defilement > 40, `« Mes équipes » est défilée au moment de l’export (${defilement} px)`);
    await pose(page);
    const ouvert = await lire(page);
    ok(ouvert.dialogue && ouvert.defilement === 0, `compte rendu ouvert : la page est en haut ${JSON.stringify(ouvert)}`);
    await page.keyboard.press('Escape');
    await pose(page);
    const ferme = await lire(page);
    ok(!ferme.dialogue && ferme.defilement === 0, `compte rendu fermé : elle y reste ${JSON.stringify(ferme)}`);
  } finally { await browser.close(); }
}

// La hauteur se mesure aussi SOUS un verrou : une fenêtre élargie du format
// téléphone au format bureau pendant qu'un dialogue est ouvert monte la page de
// bureau alors que `body` est décalé.
export async function testRenduOptimizerHauteurSousDialogue() {
  titre('App · Optimizer passé au format bureau derrière un dialogue : à la hauteur de la fenêtre');
  const { browser, page } = await navigateurOptimizer(false, 'tests/rendu/export-optimizer-defile-banc.tsx');
  try {
    await page.setViewportSize({ width: 800, height: 700 });
    await exporterDefile(page);
    await page.keyboard.press('Escape');
    await pose(page);
    await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }));
    ok(await page.evaluate(() => scrollY) > 100, 'l’Optimizer au format téléphone est défilé');
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog').waitFor();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('[data-page-fenetre]').waitFor();
    await pose(page);
    await page.keyboard.press('Escape');
    await pose(page);
    const vue = await lire(page);
    ok(!vue.dialogue && vue.bas - vue.haut === vue.fenetre - 16 - 68, `la page a la hauteur de la fenêtre, sans le défilement d’avant ${JSON.stringify(vue)}`);
  } finally { await browser.close(); }
}
