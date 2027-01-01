// Banc navigateur : le vrai App quand `localStorage` refuse d'écrire faute de
// place. Les contrôles sont dans stockage-plein.test.ts.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import App from '../../src/App';
import { saveLocal, setPersistence, viderMiroir } from '../../src/hooks/usePersistence';
import { fr } from '../../src/i18n/fr';

const pause = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const alerte = () => [...document.querySelectorAll('[role="status"]')].find((e) => e.textContent?.includes(fr.donnees.stockagePlein));

export async function scenario(): Promise<[boolean, string][]> {
  const preuves: [boolean, string][] = [];
  localStorage.clear();
  viderMiroir();
  setPersistence(true);
  globalThis.fetch = async () => new Response('{}', { status: 404 });
  location.hash = '#/siege/recommandations';
  flushSync(() => createRoot(document.getElementById('racine')!).render(<App />));
  await pause(300);
  preuves.push([!alerte(), 'de la place : aucune alerte']);

  const ecrire = Storage.prototype.setItem;
  Storage.prototype.setItem = () => { throw new DOMException('plein', 'QuotaExceededError'); };
  saveLocal('swblacksmith-rta-v1', '{"entries":{}}');
  await pause();
  preuves.push([!!alerte(), 'écriture refusée : l’alerte s’affiche']);
  await pause(6500);
  preuves.push([!!alerte(), 'elle reste au-delà des 6 s d’une annonce']);
  alerte()?.querySelector<HTMLButtonElement>(`button[aria-label="${fr.controles.fermerNotification}"]`)?.click();
  await pause();
  preuves.push([!alerte(), 'la croix la ferme']);

  Storage.prototype.setItem = ecrire;
  saveLocal('swblacksmith-rta-v1', '{"entries":{}}');
  await pause();
  Storage.prototype.setItem = () => { throw new DOMException('plein', 'QuotaExceededError'); };
  saveLocal('swblacksmith-rta-v1', '{"entries":{}}');
  await pause();
  preuves.push([!alerte(), 'plein de nouveau dans le même lancement : pas redite']);
  Storage.prototype.setItem = ecrire;
  return preuves;
}
