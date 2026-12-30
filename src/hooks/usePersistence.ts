import { useSyncExternalStore } from 'react';
import { clearAccount, isAvailable, requestPersistence } from '../lib/accountStore';
import { estBureau } from '../lib/bureau';
import { viderEquipes } from '../lib/equipesStore';
import { PREFIXE_STOCKAGE } from '../lib/migrationStockage';

// **Conservation des données entre deux sessions** — un seul interrupteur pour
// TOUTE l'application : prépa RTA, équipes de siège, recommandations, catégories,
// monstres perso **et** compte importé.
//
// ⚠️ **Un seul réglage, sinon l'app se contredit.** Avant, RTA et siège étaient
// persistés d'office pendant que le compte, lui, disparaissait au rechargement :
// on revenait sur le site avec ses équipes mais sans ses runes, sans explication.
// Deux régimes de mémoire dans le même outil, c'est un bug de conception, pas un
// détail de réglage.
//
// ⚠️ **Trois états : oui / non / jamais demandé.** Un booléen à `false` par
// défaut confondrait « a refusé » et « n'a jamais été consulté ». La question est
// posée à la fin du premier import (`KeepAccountDialog`), au moment où elle a un
// sens — pas dans un menu que personne n'ouvre.
//
// ⚠️ **Sauf dans l'application de bureau** (décision de l'utilisateur) : la
// conservation y est active tant que l'utilisateur ne l'a pas refusée. Une
// application installée sur sa machine n'est pas un navigateur de passage.

const STORAGE_KEY = 'swblacksmith-persist-v1';
const ANCIENNE_CLE = 'swblacksmith-keep-account-v1'; // réglage limité au compte

// ⚠️ Ces clés-là restent écrites même quand la conservation est refusée : ce sont
// des **réglages**, pas le travail de l'utilisateur. Refuser la conservation doit
// justement être mémorisé, sinon on repose la question à chaque import.
// ⚠️ **TOUS les réglages y figurent**, pas seulement le choix de conservation :
// un réglage lu comme une donnée vaudrait consentement à lui seul (voir
// `etatDepuisStockage`) et partirait avec la purge d'un refus.
const CLES_DE_REGLAGE = new Set([
  STORAGE_KEY,
  ANCIENNE_CLE,
  'swblacksmith-rune-metric-v1',
  'swblacksmith-theme-v1',
  // Cendre ou Atelier, pour le thème clair (useTheme.ts).
  'swblacksmith-theme-clair-v1',
  // La langue de l'interface (useLangue.ts).
  'swblacksmith-langue-v1',
  'swblacksmith-overcap-display-v1',
  'swblacksmith-adversaire-reference-v1',
  'swblacksmith-builds-rapides-v1',
  // Les objectifs du compte (useObjectifsCompte.ts).
  'swblacksmith-objectifs-compte-v1',
  // Cartes ou tableau, pour les résultats de l'Optimizer (useFormeResultats.ts).
  'swblacksmith-optimizer-resultats-forme-v1',
  // Discord activé, salons favoris et salons masqués (useReglagesDiscord.ts).
  'swblacksmith-discord-actif-v1',
  'swblacksmith-discord-favoris-v1',
  'swblacksmith-discord-masques-v1',
  // Les recommandations masquées (useRecosMasquees.ts).
  'swblacksmith-recos-masquees-v1',
]);

// ⚠️ Les anciens préfixes restent reconnus : une
// clé que la migration n'a pas pu renommer (quota) reste une donnée de
// l'utilisateur — « Supprimer mes données » doit l'effacer aussi.
const PREFIXES_DE_DONNEES = [PREFIXE_STOCKAGE, 'sw-forge', 'sky-arena'];
const estUneCleDeDonnees = (k: string) =>
  PREFIXES_DE_DONNEES.some((p) => k.startsWith(p)) && !CLES_DE_REGLAGE.has(k);

function clesDeDonnees(): string[] {
  try {
    return Object.keys(localStorage).filter(estUneCleDeDonnees);
  } catch {
    return [];
  }
}

// Règle de reprise, **isolée et pure** pour être vérifiable telle quelle : c'est
// la décision la plus lourde de conséquences du module, et elle ne s'observe
// qu'au tout premier chargement.
// `parDefaut` : sans choix ni données, conserve-t-on ? Oui au bureau seulement.
export function etatDepuisStockage(entrees: Record<string, string>, parDefaut = false): {
  actif: boolean;
  choisi: boolean;
} {
  const brut = entrees[STORAGE_KEY];
  if (brut !== undefined) return { actif: brut === '1', choisi: true };

  // Reprise de l'ancien réglage, qui ne portait que sur le compte.
  const ancien = entrees[ANCIENNE_CLE];
  if (ancien !== undefined) return { actif: ancien === '1', choisi: true };

  // ⚠️ **Utilisateur déjà installé** : RTA et siège étaient persistés d'office
  // avant ce réglage. Le mettre à « non » lui ferait perdre en silence une
  // conservation dont il dispose depuis toujours — des données déjà sur le
  // disque valent donc consentement.
  if (Object.keys(entrees).some(estUneCleDeDonnees)) return { actif: true, choisi: true };

  // Actif par défaut vaut « tranché » : la question n'est plus à poser.
  return { actif: parDefaut, choisi: parDefaut };
}

function load(): { actif: boolean; choisi: boolean } {
  try {
    const entrees: Record<string, string> = {};
    for (const k of Object.keys(localStorage)) {
      const v = localStorage.getItem(k);
      if (v !== null) entrees[k] = v;
    }
    return etatDepuisStockage(entrees, estBureau());
  } catch {
    return { actif: false, choisi: false };
  }
}

let { actif: current, choisi } = load();
const listeners = new Set<() => void>();

/* --------------------------------------------------------------------------
 * Écriture — le seul chemin autorisé vers `localStorage`
 * ----------------------------------------------------------------------- */

// Les écritures en attente (`saveLocalDiffere`) : la clé, et de quoi composer
// sa valeur au moment d'écrire.
const differees = new Map<string, () => string>();

// Le travail tel que les hooks l'ont écrit en dernier, conservation acceptée
// OU refusée. ⚠️ C'est là que la sauvegarde de session le lit
// (`lireTravail`) : conservation refusée, rien n'est sur le disque, et une
// session lue dans `localStorage` serait vide.
const miroir = new Map<string, string>();

// Les clés dont la dernière écriture a été refusée faute de place : leur valeur
// n'est qu'en mémoire, et serait perdue à la fermeture (`useStockagePlein`).
const nonEcrites = new Set<string>();
const abonnesPlein = new Set<() => void>();

function marquerEcriture(key: string, refusee: boolean) {
  const avant = nonEcrites.size > 0;
  if (refusee) nonEcrites.add(key);
  else nonEcrites.delete(key);
  if ((nonEcrites.size > 0) !== avant) for (const l of abonnesPlein) l();
}

// Le stockage est-il PLEIN (et non bloqué, en navigation privée par exemple) ?
// Firefox a son propre nom d'erreur ; les codes couvrent les anciens moteurs.
export function estErreurDeQuota(e: unknown): boolean {
  const x = e as { name?: unknown; code?: unknown } | null;
  return x?.name === 'QuotaExceededError' || x?.name === 'NS_ERROR_DOM_QUOTA_REACHED' || x?.code === 22 || x?.code === 1014;
}

// ⚠️ **Aucun hook n'appelle `localStorage.setItem` directement.** Tout passe par
// ici : c'est ce qui garantit qu'un refus de conservation vaut pour l'app
// entière, et qu'ajouter un état persistant demain n'ouvrira pas une fuite.
export function saveLocal(key: string, value: string) {
  differees.delete(key); // plus ancienne que celle-ci
  miroir.set(key, value);
  try {
    if (!current) {
      // Refus : on n'écrit pas, et on efface ce qui traînerait d'une session
      // précédente — sinon un vieil état ressusciterait au prochain démarrage.
      marquerEcriture(key, false);
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, value);
    marquerEcriture(key, false);
  } catch (e) {
    // Stockage indisponible : l'état vaut pour la session, comme un refus.
    // ⚠️ Plein, il se DIT (App.tsx) : l'utilisateur croit son travail gardé.
    if (estErreurDeQuota(e)) marquerEcriture(key, true);
  }
}

// Écriture REGROUPÉE, pour une valeur lourde qui change à chaque frappe : elle
// ne se compose qu'une fois la frappe posée, et au plus tard `ATTENTE_MAX`
// après le premier changement.
// ⚠️ Rien ne lit une valeur périmée ni ne se perd : `lireTravail` écrit d'abord
// ce qui attend, et quitter ou masquer la page aussi (sur un téléphone, une app
// masquée peut être tuée sans autre signal).
const ATTENTE = 300;
const ATTENTE_MAX = 2000;
let minuteur: ReturnType<typeof setTimeout> | undefined;
let echeance = 0;
let quitterEcoute = false;

export function saveLocalDiffere(key: string, composer: () => string) {
  const maintenant = Date.now();
  if (differees.size === 0) echeance = maintenant + ATTENTE_MAX;
  differees.set(key, composer);
  if (!quitterEcoute && typeof window !== 'undefined' && typeof document !== 'undefined') {
    quitterEcoute = true;
    window.addEventListener('pagehide', ecrireDifferees);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') ecrireDifferees();
    });
  }
  clearTimeout(minuteur);
  minuteur = setTimeout(ecrireDifferees, Math.max(0, Math.min(ATTENTE, echeance - maintenant)));
}

function ecrireDifferee(key: string) {
  const composer = differees.get(key);
  if (composer) saveLocal(key, composer());
}

export function ecrireDifferees() {
  clearTimeout(minuteur);
  for (const key of [...differees.keys()]) ecrireDifferee(key);
}

// La lecture, elle, n'est jamais bloquée : au démarrage on ne sait pas encore si
// l'utilisateur a refusé, et ce qui est là lui appartient.
export function loadLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

// L'effacement d'une valeur du travail : sur le disque ET dans le miroir.
export function oublierLocal(key: string) {
  differees.delete(key);
  miroir.delete(key);
  marquerEcriture(key, false);
  try {
    localStorage.removeItem(key);
  } catch {
    /* stockage indisponible : l'oubli vaut pour la session */
  }
}

// Une valeur du travail ou des réglages, telle que l'app l'a écrite : le
// miroir d'abord, sinon le disque (réglages, clé qu'aucun hook monté n'a
// encore écrite). ⚠️ Les hooks y relisent leur état AU DÉMARRAGE : une
// session chargée sans conservation n'est que dans le miroir.
export function lireTravail(key: string): string | null {
  ecrireDifferee(key);
  return miroir.get(key) ?? loadLocal(key);
}

// Un lancement neuf : le miroir repart vide, comme à l'ouverture de l'app.
// Pour les tests, qui simulent un lancement par un faux stockage neuf
// (`faussLocalStorage`, tests/outils.ts).
export function viderMiroir() {
  differees.clear();
  miroir.clear();
}

// Une valeur d'une session chargée (application de bureau), posée AVANT le
// premier rendu (src/lib/chargementSession.ts). `null` : la session n'en avait
// pas, la valeur d'avant est effacée — sinon un ancien travail survivrait au
// chargement.
// ⚠️ **Un réglage s'écrit tel quel** (`CLES_DE_REGLAGE`), comme ses hooks le
// font, conservation refusée comprise ; **le travail suit la conservation**
// (`saveLocal`) : refusée, il ne vit qu'en mémoire, dans le miroir que les
// hooks relisent au démarrage (`lireTravail`).
export function ecrireDepuisSession(key: string, value: string | null) {
  if (!CLES_DE_REGLAGE.has(key)) {
    if (value === null) oublierLocal(key);
    else saveLocal(key, value);
    return;
  }
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* stockage indisponible : le réglage d'avant reste */
  }
}

// Efface tout ce qui a été conservé, réglages exclus (voir `CLES_DE_REGLAGE`),
// compte et équipes enregistrées compris.
export async function purgeDonneesConservees(oublierTravail = true) {
  // Refuser le disque garde le travail de la session ; « Tout supprimer »
  // oublie aussi le miroir, y compris les valeurs jamais écrites sur disque.
  // ⚠️ L'écriture en attente aussi : la page qui se recharge ensuite l'écrirait,
  // et ressusciterait ce qu'on vient d'effacer.
  if (oublierTravail) for (const k of differees.keys()) if (estUneCleDeDonnees(k)) differees.delete(k);
  if (oublierTravail) for (const k of miroir.keys()) if (estUneCleDeDonnees(k)) miroir.delete(k);
  for (const k of nonEcrites) marquerEcriture(k, false);
  for (const k of clesDeDonnees()) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignoré */
    }
  }
  // Les équipes de « Mes équipes » vivent dans leur propre base IndexedDB.
  await Promise.all([clearAccount(), viderEquipes()]);
}

/* --------------------------------------------------------------------------
 * Le réglage
 * ----------------------------------------------------------------------- */

// `onEnable` reçoit la main à l'activation : c'est le moment d'écrire ce qui est
// déjà en mémoire (le compte importé), sinon il faudrait le réimporter pour rien.
export function setPersistence(actif: boolean, onEnable?: () => void) {
  const dejaChoisi = choisi;
  choisi = true;
  if (actif === current && dejaChoisi) return;
  current = actif;
  try {
    localStorage.setItem(STORAGE_KEY, actif ? '1' : '0');
  } catch {
    /* stockage indisponible : le choix vaut pour la session */
  }
  // ⚠️ Notifier AVANT d'écrire : les hooks d'état réagissent au changement en
  // ré-enregistrant ce qu'ils portent. C'est ce qui remplit le disque à
  // l'activation sans que chacun ait à s'en occuper.
  for (const l of listeners) l();

  if (actif) {
    void requestPersistence(); // dans le geste de l'utilisateur : mieux accordé
    onEnable?.();
  } else {
    // ⚠️ Refuser **efface**, ça n'arrête pas seulement d'écrire. Un réglage
    // décoché qui laisserait les données sur le disque serait un mensonge.
    void purgeDonneesConservees(false);
  }
}

// Suivre le réglage hors de React (la session Discord d'Android).
export function surPersistence(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePersistence(): boolean {
  return useSyncExternalStore(surPersistence, () => current, () => current);
}

// Du travail attend-il, en mémoire seulement, faute de place sur le disque ?
export const stockagePlein = (): boolean => nonEcrites.size > 0;

function abonnerPlein(l: () => void) {
  abonnesPlein.add(l);
  return () => abonnesPlein.delete(l);
}

export function useStockagePlein(): boolean {
  return useSyncExternalStore(abonnerPlein, stockagePlein, stockagePlein);
}

export function persistenceEnabled(): boolean {
  return current;
}

// La question a-t-elle déjà été tranchée ? `false` : jamais demandé, la
// première équipe créée la pose (docs/02-app/compte/feat-equipes.md).
export function persistenceChoisie(): boolean {
  return choisi;
}

// ⚠️ **La question est reposée à CHAQUE import**, tant que l'utilisateur n'a pas
// coché « ne plus me montrer ». Un choix fait une fois pour toutes vieillit mal :
// on accepte la conservation sur son ordinateur, puis on ouvre le site chez un
// ami ou sur un poste partagé sans que rien ne le rappelle. Reposer la question
// au moment du dépôt, c'est la reposer là où le contexte a pu changer.
//
// ⚠️ **La case cochée vaut pour la SESSION en cours, et rien de plus** — d'où une
// variable en mémoire plutôt qu'une clé de stockage. Elle sert à ne pas être
// resollicité quand on enchaîne plusieurs fichiers d'affilée, pas à faire taire
// la question pour toujours : au rechargement suivant, elle est reposée. La
// garantie tenue est donc « **au moins une fois par session** ».
let dialogueMasqueSession = false;

// Au bureau, tout est gardé d'office : ni question, ni interrupteur dans les
// Paramètres ; « Tout supprimer » efface. ⚠️ Faux pour qui l'avait refusé :
// question et interrupteur lui restent, tant qu'il ne l'a pas réactivée.
export function conservationDOffice(): boolean {
  return current && estBureau();
}

export function dialogueMasque(): boolean {
  return dialogueMasqueSession || conservationDOffice();
}

export function setDialogueMasque(masque: boolean) {
  dialogueMasqueSession = masque;
}

// Le stockage est-il seulement utilisable ? Sert à griser le réglage plutôt qu'à
// le laisser promettre une conservation qui n'aura pas lieu (navigation privée).
export function storageAvailable(): boolean {
  return isAvailable();
}
