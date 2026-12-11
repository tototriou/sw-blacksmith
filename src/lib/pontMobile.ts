// Le pont de l'application Android (docs/02-app/mobile/) : ce que
// src/lib/mobile.ts appelle, branché sur le code natif par Capacitor.
//
// ⚠️ **Seul fichier de `src/` qui importe `@capacitor/core`**, et chargé par
// un import dynamique dans l'application seulement (`installerPontMobile`) :
// le site n'en reçoit rien.

import { registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';
import type { PontMobile } from './mobile';

// Le plugin natif de l'app (mobile/android, `FichiersPlugin.java`). Les noms
// (`Fichiers`, `enregistrer`, `nom`, `texte`, `enregistre`) sont ceux du
// code Java : tests/mobile.test.ts vérifie qu'ils concordent.
interface PluginFichiers {
  enregistrer: (options: { nom: string; texte: string }) => Promise<{ enregistre: boolean }>;
}

export function creerPontMobile(): PontMobile {
  const fichiers = registerPlugin<PluginFichiers>('Fichiers');
  return {
    mobile: true,
    fichiers: {
      enregistrer: async (nom, texte) => ((await fichiers.enregistrer({ nom, texte })).enregistre ? 'enregistre' : 'annule'),
    },
    barres: {
      // `Dark` : le style des barres pour un contenu sombre, donc des symboles clairs.
      style: (themeSombre) => SystemBars.setStyle({ style: themeSombre ? SystemBarsStyle.Dark : SystemBarsStyle.Light }),
    },
  };
}
