// La session en cours — ce qui se décide sans Electron (testé par
// tests/bureau-session.test.ts). Les boîtes de dialogue et les messages :
// bureau/session.ts. Spec : docs/02-app/transverse/.

import { open, rename, rm } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';

// Le format des fichiers de session. ⚠️ Recopié de `FORMAT_SESSION`
// (src/lib/session.ts) plutôt qu'importé : le processus principal n'embarque
// pas le code de la page. Le test vérifie que les deux concordent.
export const FORMAT_FICHIER_SESSION = 'swblacksmith/session';

// Au-delà, ce n'est plus une session : un vrai compte en fait moins de 3 Mo.
export const TAILLE_MAX_SESSION = 64 * 1024 * 1024;
const TAILLE_MAX = TAILLE_MAX_SESSION;

// Ce que la page voit : la session en cours, et le dossier SW Blacksmith
// (réglage) dont le sous-dossier `sessions` reçoit les sessions.
export interface EtatSession {
  chemin: string | null;
  nom: string | null;
  dossier: string | null;
}

export function etatDe(chemin: string | null, dossier: string | null): EtatSession {
  return { chemin, nom: chemin ? basename(chemin) : null, dossier };
}

// `dossier-swblacksmith.json` (dossier des données de l'app), relu avec
// méfiance : un chemin absolu, sans octet nul, ou rien.
export function lireDossierRetenu(brut: unknown): string | null {
  const o = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>;
  const d = o.dossier;
  return typeof d === 'string' && isAbsolute(d) && !d.includes('\0') ? d : null;
}

// Les sessions vivent dans le sous-dossier `sessions` du dossier SW Blacksmith.
export function dossierSessions(dossier: string): string {
  return join(dossier, 'sessions');
}

// Le premier chemin libre pour `nom` dans `dossier` : `nom.json`, sinon
// `nom (2).json`, `nom (3).json`… Deux sauvegardes dans la même minute
// portent le même nom daté : la seconde n'écrase jamais la première.
export function cheminLibre(dossier: string, nom: string, existe: (chemin: string) => boolean): string {
  const base = nom.replace(/\.json$/i, '');
  for (let n = 1; ; n++) {
    const chemin = join(dossier, n === 1 ? `${base}.json` : `${base} (${n}).json`);
    if (!existe(chemin)) return chemin;
  }
}

// Un chemin de session : absolu, en `.json`, sans octet nul.
export function cheminSessionValide(v: unknown): v is string {
  return typeof v === 'string' && isAbsolute(v) && /\.json$/i.test(v) && !v.includes('\0');
}

// `session.json` (dossier des données de l'app), relu avec méfiance : un
// fichier abîmé ne doit ni planter l'app ni inventer un chemin.
export function lireSessionRetenue(brut: unknown): string | null {
  const o = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>;
  return cheminSessionValide(o.chemin) ? o.chemin : null;
}

// La session en cours de chaque compte quitté (`parCompte` de `session.json`) :
// identifiant → chemin.
export function lireSessionsParCompte(brut: unknown): Record<string, string> {
  const o = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>;
  const p = (o.parCompte && typeof o.parCompte === 'object' ? o.parCompte : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(p).filter((e): e is [string, string] => idCompteValide(e[0]) && cheminSessionValide(e[1])));
}

// L'identifiant d'un compte (`wizard_id`) : des chiffres. Il nomme le fichier
// de son travail gardé.
export function idCompteValide(v: unknown): v is string {
  return typeof v === 'string' && /^\d{1,20}$/.test(v);
}

// Ce que la page demande en changeant de compte, relu avec méfiance.
export interface DemandeCompte {
  // Le compte quitté et son travail ; `null` : rien à ranger.
  depart: { id: string; texte: string } | null;
  vers: { id: string; nom: string | null };
  // L'export du dossier SW Exporter à suivre, ou le texte d'un fichier importé
  // à la main, que la page redémarrée appliquera.
  fichier: string | null;
  importe: string | null;
  // Ce qui est commun aux comptes, rendu tel quel à la page redémarrée :
  // conservation refusée, il ne vit que dans sa mémoire.
  communs: string | null;
}
export function lireDemandeCompte(brut: unknown): DemandeCompte | null {
  const o = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>;
  const vers = (o.vers && typeof o.vers === 'object' ? o.vers : {}) as Record<string, unknown>;
  if (!idCompteValide(vers.id)) return null;
  let depart: DemandeCompte['depart'] = null;
  if (o.depart !== null) {
    const d = (typeof o.depart === 'object' ? o.depart : {}) as Record<string, unknown>;
    if (!idCompteValide(d.id) || !texteSessionValide(d.texte)) return null;
    depart = { id: d.id, texte: d.texte };
  }
  const texte = (v: unknown) => (typeof v === 'string' && v.length <= TAILLE_MAX ? v : null);
  return { depart, vers: { id: vers.id, nom: texte(vers.nom) }, fichier: texte(o.fichier), importe: texte(o.importe), communs: texte(o.communs) };
}

// Le nom que la page propose : un nom de fichier, jamais un chemin.
export function nomProposeValide(v: unknown): v is string {
  return typeof v === 'string' && v.length <= 200 && /^[^\\/:*?"<>|\0]+\.json$/i.test(v) && !/^\.+\.json$/i.test(v);
}

// Le texte que la page demande d'écrire : une session, rien d'autre.
export function texteSessionValide(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > TAILLE_MAX) return false;
  try {
    const o = JSON.parse(v) as unknown;
    return !!o && typeof o === 'object' && (o as { format?: unknown }).format === FORMAT_FICHIER_SESSION;
  } catch {
    return false;
  }
}

// Mode preuve, « Charger… » sans boîte : la session (`.json`) la plus récente
// d'un dossier, ou `null` (dossier vide ou illisible).
export function sessionLaPlusRecente(
  dossier: string,
  lister: (d: string) => string[],
  modifie: (chemin: string) => number
): string | null {
  try {
    const sessions = lister(dossier)
      .filter((f) => /\.json$/i.test(f) && !f.startsWith('.'))
      .map((f) => join(dossier, f));
    if (sessions.length === 0) return null;
    return sessions.reduce((a, b) => (modifie(b) > modifie(a) ? b : a));
  } catch {
    return null;
  }
}

// La boîte peut rendre un nom sans extension : on l'ajoute.
export function avecExtension(chemin: string): string {
  return /\.json$/i.test(chemin) ? chemin : `${chemin}.json`;
}

// ⚠️ La boîte « Sauvegarder sous » ne confirme l'écrasement que du nom TAPÉ.
// Sous Linux, elle n'ajoute pas l'extension du filtre : « ancienne » ne
// rencontre aucun conflit, puis `avecExtension` écrit `ancienne.json`. Ce cas
// demande donc une seconde confirmation, sur le nom réellement écrit.
export function confirmationApresExtension(rendu: string, existe: (chemin: string) => boolean): boolean {
  return !/\.json$/i.test(rendu) && existe(avecExtension(rendu));
}

// Le code d'erreur du système, tel que la page le reçoit pour rédiger le
// message d'échec dans sa langue (`messageEchecSession`, src/lib/bureau.ts).
export function codeErreur(err: unknown): string | null {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return typeof code === 'string' ? code : null;
}

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Écrit `texte` dans `chemin` sans jamais laisser un fichier à moitié écrit :
// un fichier temporaire dans le MÊME dossier (un renommage ne traverse pas les
// disques), vidé sur le disque, puis renommé par-dessus l'ancien. Un échec
// laisse l'ancien fichier intact et retire le temporaire.
// ⚠️ Sous Windows, un antivirus ou l'indexation tiennent parfois le fichier
// un instant : le renommage est retenté avant d'abandonner.
export async function ecrireSansRisque(chemin: string, texte: string): Promise<void> {
  const temporaire = join(dirname(chemin), `.${basename(chemin)}.${process.pid}-${Date.now()}.tmp`);
  try {
    const f = await open(temporaire, 'w');
    try {
      await f.writeFile(texte, 'utf8');
      await f.sync();
    } finally {
      await f.close();
    }
    for (let essai = 0; ; essai++) {
      try {
        await rename(temporaire, chemin);
        return;
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (essai >= 4 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw e;
        await attendre(100);
      }
    }
  } catch (e) {
    await rm(temporaire, { force: true }).catch(() => {});
    throw e;
  }
}
