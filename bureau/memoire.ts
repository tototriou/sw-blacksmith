// La mémoire totale de la machine, donnée à la page (`bureau:memoire-totale`),
// qui en dérive le plafond de builds d'une recherche de runes
// (src/lib/plafondBuilds.ts). Node la lit sans commande ni module natif
// (`os.totalmem()`), sur Windows comme sur Linux.

import { BrowserWindow, ipcMain } from 'electron';
import { totalmem } from 'node:os';

export function brancherMemoire(fenetre: BrowserWindow) {
  const deLaPage = (e: Electron.IpcMainInvokeEvent) => e.sender === fenetre.webContents;
  ipcMain.handle('bureau:memoire-totale', (e) => {
    if (!deLaPage(e)) return null;
    return totalmem();
  });
}
