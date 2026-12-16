// Le pont de l'application Android (docs/02-app/mobile/) : ce que
// src/lib/mobile.ts appelle, branché sur le code natif par Capacitor.
//
// ⚠️ **Seul fichier de `src/` qui importe `@capacitor/core`**, et chargé par
// un import dynamique dans l'application seulement (`installerPontMobile`) :
// le site n'en reçoit rien.

import { CapacitorHttp, registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { creerDiscordMobile, type TransportMobile } from './discordMobile';
import type { PontMobile } from './mobile';

// Le plugin natif de l'app (mobile/android, `FichiersPlugin.java`). Les noms
// (`Fichiers`, `enregistrer`, `nom`, `texte`, `enregistre`) sont ceux du
// code Java : tests/mobile.test.ts vérifie qu'ils concordent.
interface PluginFichiers {
  enregistrer: (options: { nom: string; texte: string }) => Promise<{ enregistre: boolean }>;
}

// La mise à jour de l'app (`MiseAJourPlugin.java`) : mêmes noms des deux côtés.
interface PluginMiseAJour {
  telecharger: () => Promise<unknown>;
  installer: () => Promise<{ issue: 'installation' | 'autorisation' | 'absent' }>;
}

// Le réseau natif d'Android, hors de la WebView : le service Discord ne répond
// pas à l'origine de la page de l'app. Un corps JSON arrive déjà lu par
// Capacitor : il est réécrit en texte, comme le rendrait `fetch`.
const transportDiscord: TransportMobile = {
  requete: async (url, methode, entetes, corps) => {
    const r = await CapacitorHttp.request({ url, method: methode, headers: entetes, data: corps, responseType: 'text' });
    const texte = r.data === undefined || r.data === null ? '' : typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
    return { statut: r.status, corps: texte, entetes: r.headers ?? {} };
  },
  // Une adresse d'un autre hôte que l'app : Capacitor l'ouvre dans le
  // navigateur du téléphone, la page reste où elle est.
  ouvrir: (url) => window.location.assign(url),
};

export function creerPontMobile(): PontMobile {
  const fichiers = registerPlugin<PluginFichiers>('Fichiers');
  const miseAJour = registerPlugin<PluginMiseAJour>('MiseAJour');
  return {
    mobile: true,
    fichiers: {
      enregistrer: async (nom, texte) => ((await fichiers.enregistrer({ nom, texte })).enregistre ? 'enregistre' : 'annule'),
    },
    barres: {
      // `Dark` : le style des barres pour un contenu sombre, donc des symboles clairs.
      style: (themeSombre) => SystemBars.setStyle({ style: themeSombre ? SystemBarsStyle.Dark : SystemBarsStyle.Light }),
    },
    discord: creerDiscordMobile(transportDiscord),
    miseAJour: {
      telecharger: async () => void (await miseAJour.telecharger()),
      installer: async () => (await miseAJour.installer()).issue,
    },
  };
}
