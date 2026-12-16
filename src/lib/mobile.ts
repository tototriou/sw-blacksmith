// Ce que la PAGE sait de l'application Android (docs/02-app/mobile/ ; un
// seul code pour le site et les applications :
// docs/04-decisions/adr/un-seul-code-pour-toutes-les-plateformes.md).
//
// ⚠️ **Sur le site et dans l'application de bureau, tout ceci est inerte** :
// `estMobile()` y vaut `false`, rien n'est chargé, posé ni écouté.

import type { PontDiscord } from './bureau';
import type { NatifMiseAJour } from './miseAJourMobile';

// L'objet posé par src/lib/pontMobile.ts, seul pont vers le code natif
// (mobile/android). Il ne porte que ce que la WebView ne sait pas faire.
export interface PontMobile {
  mobile: true;
  fichiers: {
    // La boîte « Enregistrer sous » d'Android. `annule` : fermée sans choisir.
    // Rejette quand le fichier choisi n'a pas pu être écrit.
    enregistrer: (nom: string, texte: string) => Promise<'enregistre' | 'annule'>;
  };
  barres: {
    // Les symboles des barres du système (heure, batterie, geste) : clairs
    // sur un thème sombre, foncés sur un thème clair.
    style: (themeSombre: boolean) => Promise<void>;
  };
  // La connexion à Discord (src/lib/discordMobile.ts), au contrat du bureau :
  // la page la lit par `discordBureau()` (src/lib/bureau.ts).
  discord: PontDiscord;
  // La mise à jour de l'app (MiseAJourPlugin.java) : télécharger l'APK de la
  // dernière release, puis l'installateur d'Android (src/lib/miseAJourMobile.ts).
  miseAJour: NatifMiseAJour;
}

function pont(): PontMobile | null {
  const p = (globalThis as { swblacksmithMobile?: PontMobile }).swblacksmithMobile;
  return p?.mobile === true ? p : null;
}

export const estMobile = (): boolean => pont() !== null;

// La connexion à Discord de l'application Android, ou `null` ailleurs.
export const discordMobile = (): PontDiscord | null => pont()?.discord ?? null;

// La mise à jour de l'application Android, ou `null` ailleurs.
export const natifMiseAJour = (): NatifMiseAJour | null => pont()?.miseAJour ?? null;

// Capacitor pose `Capacitor` sur la page avant ses scripts, dans l'application
// seulement. Sur le site, l'objet n'existe pas.
function dansCapacitor(): boolean {
  const c = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return c?.isNativePlatform?.() === true;
}

// À attendre au démarrage (main.tsx), avant tout appel à `estMobile()`. Dans
// l'application Android : charge le pont, donc la bibliothèque de Capacitor.
// ⚠️ Par un import dynamique : le site ne télécharge jamais ce morceau.
// Un pont qui ne se charge pas laisse l'app se comporter comme le site.
export async function installerPontMobile(): Promise<void> {
  if (!dansCapacitor() || pont()) return;
  try {
    const { creerPontMobile } = await import('./pontMobile');
    (globalThis as { swblacksmithMobile?: PontMobile }).swblacksmithMobile = creerPontMobile();
  } catch (e) {
    console.error(e);
  }
}

// `true` : l'application Android s'en charge (la WebView d'Android ignore un
// lien de téléchargement). `false` : pas dans l'application, à l'appelant de
// télécharger. Un échec d'écriture ne remonte pas à l'écran : la boîte
// d'Android a déjà montré le fichier choisi.
export function enregistrerSurMobile(nomFichier: string, texte: string): boolean {
  const p = pont();
  if (!p) return false;
  p.fichiers.enregistrer(nomFichier, texte).catch((e: unknown) => console.error(e));
  return true;
}

// `"27 26 25"` (forme des jetons de `index.css`) → `true` si la couleur est
// sombre (luminance perçue sous la moitié) ; `null` si ce n'est pas un
// triplet 0–255.
export function tripletSombre(triplet: string): boolean | null {
  const parts = triplet.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  const [r, v, b] = parts;
  return 0.299 * r + 0.587 * v + 0.114 * b < 128;
}

// ⚠️ Le thème se LIT sur la page (jeton `--bg` calculé), il n'est jamais
// recopié : un thème retouché ou ajouté dans `index.css` règle les barres
// sans autre changement.
function envoyerStyle(p: PontMobile) {
  const sombre = tripletSombre(getComputedStyle(document.documentElement).getPropertyValue('--bg'));
  if (sombre !== null) p.barres.style(sombre).catch((e: unknown) => console.error(e));
}

// À appeler une fois au démarrage (main.tsx), après `installerPontMobile`.
// Dans l'application Android : accorde les symboles des barres du système
// au thème de l'app, puis à chaque changement
// — choix du menu ⚙ (`data-theme`, `data-theme-clair`) ou thème du système en
// mode Auto. La page passe sous ces barres (`viewport-fit=cover`) : sans cet
// accord, un thème choisi à l'inverse de celui du système y rendrait l'heure
// illisible.
export function habillerMobile() {
  const p = pont();
  if (!p) return;
  envoyerStyle(p);
  new MutationObserver(() => envoyerStyle(p)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-theme-clair'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => envoyerStyle(p));
}
