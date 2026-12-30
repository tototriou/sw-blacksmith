// Ce que la PAGE sait de l'application de bureau (docs/02-app/bureau/ ; un
// seul code pour le site et l'application :
// docs/04-decisions/adr/un-seul-code-pour-toutes-les-plateformes.md).
//
// ⚠️ **Sur le site, tout ceci est inerte** : `estBureau()` y vaut `false`, et
// rien n'est posé ni écouté. Le site ne change pas.

import type { Dictionnaire } from '../i18n/fr';
import type { ErreurSession } from './session';
import type { MarqueursJeu } from './marqueursJeu';
import type { RelevesSiege } from './siegeStatistiques';
import { discordMobile, estMobile, natifMiseAJour } from './mobile';
import { creerMiseAJourMobile, RELEASE_RECENTE, type MiseAJourMobile } from './miseAJourMobile';

// L'objet exposé par le préchargement (bureau/preload.ts), seul pont vers le
// processus principal.
interface PontBureau {
  bureau: true;
  plateforme: string;
  couleurs: (c: { fond: string; barre: string; symboles: string }) => void;
  langue: (langue: string) => void;
  coeursPhysiques: () => Promise<unknown>;
  memoireTotale: () => Promise<unknown>;
  miseAJour: {
    etat: () => Promise<EtatMiseAJour | null>;
    surChangement: (rappel: (etat: EtatMiseAJour) => void) => () => void;
    rechercher: () => void;
    telecharger: () => void;
    redemarrer: () => void;
  };
  swex: {
    etat: () => Promise<EtatSwex | null>;
    // `null` : la boîte a été annulée.
    choisirDossier: () => Promise<EtatSwex | null>;
    // Sans changer de compte : la page est vide, ou porte déjà celui-là.
    choisirInvocateur: (fichier: string) => Promise<EtatSwex | null>;
    // Plus aucun invocateur suivi, le dossier gardé (après un import manuel).
    aucunInvocateur: () => Promise<EtatSwex | null>;
    oublier: () => Promise<EtatSwex | null>;
    surEtat: (rappel: (etat: EtatSwex) => void) => () => void;
    surExport: (rappel: (exp: ExportSwex) => void) => () => void;
    pret: (pageIncomplete: boolean, pageSansDimension: boolean) => void;
    lu: (modifie: number) => void;
    surDimension: (rappel: (dim: DimensionSwex) => void) => () => void;
    dimensionLue: (cle: number) => void;
    surEquipes: (rappel: (equipes: EquipesSwex) => void) => () => void;
    equipesLues: (cle: string) => void;
    surMarqueurs: (rappel: (marqueurs: MarqueursJeu | null) => void) => () => void;
    etatDirect: () => Promise<EtatDirectSwex | null>;
    activerDirect: (oui: boolean) => Promise<EtatDirectSwex | null>;
    surEtatDirect: (rappel: (etat: EtatDirectSwex) => void) => () => void;
    surLignesDirect: (rappel: (lignes: LignesDirect) => void) => () => void;
    mettreAJour: () => Promise<{ texte: string; t: number | null } | null>;
    // `null` : pas de dossier, d'invocateur suivi ni de dossier du plugin.
    sieges: () => Promise<RelevesSiege | null>;
    surSiegesChanges: (rappel: () => void) => () => void;
    // L'historique du compte (archive du plugin), du plus récent au plus
    // ancien ; `null` : pas de dossier, d'invocateur suivi ni de dossier du
    // plugin. Un état : ses runes BRUTES (format de l'export).
    historique: () => Promise<EtatHistoriqueSwex[] | null>;
    etatHistorique: (cle: string) => Promise<{ t: number; runes: unknown[] } | null>;
    surHistoriqueChange: (rappel: () => void) => () => void;
  };
  session: {
    etat: () => Promise<EtatSession | null>;
    surEtat: (rappel: (etat: EtatSession) => void) => () => void;
    retenir: (oui: boolean) => Promise<EtatSession | null>;
    sauvegarder: (texte: string, nomPropose: string) => Promise<IssueSession | null>;
    sauvegarderSous: (texte: string, nomPropose: string) => Promise<IssueSession | null>;
    // « Charger… » : le fichier choisi, lu ; puis, la page l'ayant validé,
    // il devient la session en cours et attend le redémarrage (`aCharger`).
    charger: () => Promise<IssueChargement | null>;
    confirmerChargement: () => Promise<EtatSession | null>;
    aCharger: () => Promise<ACharger | null>;
    // Un travail est-il gardé pour ce compte ?
    compteGarde: (id: string) => Promise<boolean | null>;
    // Changer de compte : ranger le travail de celui qu'on quitte ; `pret`, la
    // page redémarre sur celui du compte choisi (`aCharger`).
    changerCompte: (demande: DemandeCompte) => Promise<{ issue: 'pret' } | { issue: 'annulee' } | EchecSession | null>;
    choisirDossier: () => Promise<EtatSession | null>;
    oublierDossier: () => Promise<EtatSession | null>;
    oublier: () => Promise<EtatSession | null>;
  };
  discord: PontDiscord;
}

// La connexion à Discord de l'application de bureau (voir bureau/discord.ts) :
// la session reste dans le processus principal, la page ne la voit jamais.
export type IssueCodeDiscord = 'connecte' | 'invalide' | 'sans-demande' | 'indisponible';
export interface PontDiscord {
  // `conservable` : le système sait chiffrer la session (sinon, gardée jusqu'à
  // la fermeture) ; `attente` : une connexion attend son code.
  etat: () => Promise<{ conservable: boolean; attente: boolean } | null>;
  connecter: () => Promise<boolean>;
  // Ouvre l'invitation du bot dans le navigateur du système.
  inviter: () => Promise<boolean>;
  annuler: () => Promise<null>;
  code: (code: string) => Promise<IssueCodeDiscord | null>;
  appeler: (chemin: string, methode: string, corps?: string) => Promise<{ statut: number; corps: string } | null>;
}

// Le pont Discord des applications — bureau, ou Android (src/lib/discordMobile.ts,
// même contrat) —, ou `null` sur le site (qui appelle le service lui-même).
export function discordBureau(): PontDiscord | null {
  return pont()?.discord ?? discordMobile();
}

// Le `fetch` de la page vers le service, dans l'application de bureau : par
// le processus principal, qui y ajoute la session. Un service injoignable
// (`statut` 0) rejette, comme `fetch`.
export function recupererParLeBureau(d: PontDiscord): (url: string, init?: RequestInit) => Promise<Response> {
  return async (url, init) => {
    const chemin = url.replace(/^\/api\/discord\//, '');
    const r = await d.appeler(chemin, init?.method ?? 'GET', typeof init?.body === 'string' ? init.body : undefined);
    if (!r || r.statut === 0) throw new Error('service injoignable');
    return new Response(r.statut === 204 || r.corps === '' ? null : r.corps, { status: r.statut });
  };
}

// La session en cours (voir bureau/session.ts) : le fichier que
// « Sauvegarder » réécrit, ou aucun ; et le dossier SW Blacksmith, dont le
// sous-dossier `sessions` reçoit les sessions.
export interface EtatSession {
  chemin: string | null;
  nom: string | null;
  dossier: string | null;
}
export type IssueSession =
  | { issue: 'enregistree'; etat: EtatSession }
  | { issue: 'annulee' }
  | EchecSession;
// Un échec rendu par le bureau : son motif et le code d'erreur du système.
// Le message se rédige ici, dans la langue de l'app (`messageEchecSession`).
// `rangement` : le travail du compte quitté n'a pas pu être gardé.
export type EchecSession = { issue: 'echec'; motif: 'pas-une-session' | 'ecriture' | 'dossier' | 'rangement'; code: string | null };

// Changer de compte (bureau/sessionPur.ts, `lireDemandeCompte`) : le compte
// quitté et son travail (`null` : rien à ranger), le compte choisi, et d'où il
// vient — un export du dossier SW Exporter, ou un fichier importé à la main.
export interface DemandeCompte {
  depart: { id: string; texte: string } | null;
  vers: { id: string; nom: string | null };
  fichier: string | null;
  importe: string | null;
  // Les valeurs de `CLES_COMMUNES`, en JSON : elles traversent le redémarrage.
  communs: string | null;
}

// Ce que la page redémarrée applique avant son premier rendu (main.tsx).
export type ACharger =
  | { motif: 'session'; texte: string; nom: string }
  | { motif: 'compte'; texte: string | null; nom: string | null; importe: string | null; communs: string | null };
// « Charger… » : le fichier lu (la page le valide), ou pourquoi il ne l'a pas été.
export type IssueChargement =
  | { issue: 'lue'; texte: string; nom: string }
  | { issue: 'annulee' }
  | EchecChargement;
export type EchecChargement = { issue: 'echec'; motif: 'pas-une-session' | 'lecture'; code: string | null };

// Pourquoi une session n'a pas été chargée : le bureau n'a pas pu lire le
// fichier, ou la page l'a refusé (`lireSession`). Dans la langue de l'app.
export function messageEchecChargement(echec: EchecChargement | ErreurSession, t: Dictionnaire): string {
  const c = t.donnees.chargement;
  if ('issue' in echec) {
    if (echec.motif === 'pas-une-session') return c.pasUneSession;
    switch (echec.code) {
      case 'ENOENT':
        return c.introuvable;
      case 'EACCES':
      case 'EPERM':
        return c.refus;
      case 'EBUSY':
        return c.occupe;
      default:
        return c.autre(echec.code);
    }
  }
  switch (echec.code) {
    case 'illisible':
      return c.pasUneSession;
    case 'autreFormat':
      return c.autreFormat;
    case 'versionIllisible':
    case 'travailIllisible':
      return c.abimee;
    case 'tropRecente':
      return c.tropRecente;
    case 'valeurIllisible':
      return c.valeurIllisible(echec.cle);
  }
}

// Le message d'un échec de sauvegarde. Le dossier SW Blacksmith inaccessible
// (`dossier`) renvoie vers les Paramètres : « Sauvegarder sous… » échouerait
// pareil ; un dossier de session disparu (`ENOENT`), vers « Sauvegarder sous… ».
export function messageEchecSession(echec: EchecSession, t: Dictionnaire): string {
  const e = t.donnees.echecSession;
  const { code } = echec;
  if (echec.motif === 'pas-une-session') return e.pasUneSession;
  if (echec.motif === 'dossier') {
    return e.dossier(
      code === 'ENOSPC'
        ? e.raisonDisquePlein
        : code === 'EROFS'
          ? e.raisonLectureSeule
          : code === 'EACCES' || code === 'EPERM'
            ? e.raisonRefus
            : e.raisonIntrouvable
    );
  }
  switch (code) {
    case 'ENOENT':
      return echec.motif === 'rangement' ? e.autre(code) : e.introuvable;
    case 'EACCES':
    case 'EPERM':
      return e.refus;
    case 'EBUSY':
      return e.occupe;
    case 'ENOSPC':
      return e.disquePlein;
    case 'EROFS':
      return e.lectureSeule;
    default:
      return e.autre(code);
  }
}

// Le pont de la session en cours, ou `null` sur le site (qui télécharge
// toujours un fichier daté).
export function sessionBureau(): PontBureau['session'] | null {
  return pont()?.session ?? null;
}

// Le dossier SW Exporter (voir bureau/swex.ts).
export interface EtatSwex {
  dossier: string | null;
  fichier: string | null;
  exports: { fichier: string; nom: string; id: string; modifie: number }[];
  dernierLu: number | null;
  introuvable: boolean;
}
// Un export donné à la page : son texte, sa date, et s'il est NOUVEAU (à
// annoncer) ou seulement relu (page incomplète, au lancement).
export interface ExportSwex {
  texte: string;
  modifie: number;
  nouveau: boolean;
  fichier: string;
}
// L'arène dimensionnelle donnée à la page : la saison de l'invocateur suivi,
// tenue par le plugin SWEX (`dimension.json`, la forme de
// `dimensionarena_getSeasonInfo`), les attaques jouées (vues par le plugin,
// sinon celle de l'export), la clé à renvoyer une fois appliquée (l'heure
// serveur du dernier changement), et si elle est NOUVELLE (une ouverture du
// mode, à annoncer) ou seulement un changement fait dans le mode, ou redonnée
// à une page qui n'a rien de ce mode.
export interface DimensionSwex {
  saison: Record<string, any>;
  recents: unknown[];
  cle: number;
  nouvelle: boolean;
}

// Les équipes du jeu, changées pendant la partie : le compte du fichier live
// sous la forme d'un export, et la clé à renvoyer une fois appliqué.
export interface EquipesSwex {
  texte: string;
  cle: string;
}

// Le direct (voir bureau/swex.ts) : l'interrupteur, s'il y a un fichier live
// de la dernière connexion, sa dernière écriture (ms), et le plugin installé
// comparé à l'app.
export type StatutPlugin = 'absent' | 'a-jour' | 'ancien' | 'plus-recent';
export interface EtatDirectSwex {
  actif: boolean;
  disponible: boolean;
  maj: number | null;
  plugin: { installee: string | null; app: string; statut: StatutPlugin };
}
// Des lignes du fichier live : le fichier entier (`debut`), ou celles qui s'y
// sont ajoutées. `debut` sans ligne : la page oublie le compte en direct.
export interface LignesDirect {
  debut: boolean;
  lignes: string[];
}

// Un état de l'historique du compte (bureau/swexHistorique.ts) : la clé qui le
// redemande, et l'heure de la connexion (ms).
export interface EtatHistoriqueSwex {
  cle: string;
  t: number;
}

// Le pont du dossier SW Exporter, ou `null` sur le site.
export function swex(): PontBureau['swex'] | null {
  return pont()?.swex ?? null;
}

// La mise à jour automatique, phase par phase — voir
// bureau/miseAJour.ts. Rien ne se télécharge sans « Mettre à jour ».
export interface EtatMiseAJour {
  phase: 'aucune' | 'recherche' | 'a-jour' | 'injoignable' | 'disponible' | 'telechargement' | 'prete' | 'echec';
  version: string;
}

function pont(): PontBureau | null {
  const p = (globalThis as { swblacksmithBureau?: PontBureau }).swblacksmithBureau;
  return p?.bureau === true ? p : null;
}

export const estBureau = (): boolean => pont() !== null;

// Dans une application, de bureau ou Android, et non sur le site : ce qui mène
// à la page « Télécharger » n'y a pas de sens, on a déjà l'app.
export const estApplication = (): boolean => estBureau() || estMobile();

// Le nombre de cœurs PHYSIQUES de la machine, que seule l'application de
// bureau sait lire (bureau/coeurs.ts) : le Worker de recherche en dérive son
// nombre de Workers d'appariement (`nombreDeTravailleurs`). `null` sur le
// site, quand la lecture a échoué, ou pour une réponse qui n'est pas un
// entier positif : la recherche garde alors la règle des fils logiques.
// Ne rejette jamais.
export async function coeursPhysiques(): Promise<number | null> {
  const p = pont();
  if (!p) return null;
  try {
    const n = await p.coeursPhysiques();
    return typeof n === 'number' && Number.isInteger(n) && n >= 1 ? n : null;
  } catch {
    return null;
  }
}

// La mémoire totale de la machine, en octets, que seule l'application de
// bureau sait lire (bureau/memoire.ts) : la recherche en dérive son plafond de
// builds (`plafondDeBuilds`, src/lib/plafondBuilds.ts). `null` sur le site,
// pour une version de l'app sans le canal, quand la demande échoue, ou pour
// une réponse qui n'est pas un entier positif. Ne rejette jamais.
export async function memoireTotale(): Promise<number | null> {
  const p = pont();
  if (!p) return null;
  try {
    const n = await p.memoireTotale();
    return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

// Un texte qui parle du NAVIGATEUR (« dans ton navigateur », « en fermant
// l'onglet ») est faux dans une application : `site` partout, `app`
// dans l'app de bureau comme dans l'app Android. `mobile` : pour l'app
// Android, quand le texte du bureau parle d'une machine ou d'un ordinateur.
// ⚠️ Le site ne change pas — on ne réécrit
// jamais le texte du site pour qu'il convienne à tous.
export function selonSupport<T>(site: T, app: T, mobile: T = app): T {
  return estBureau() ? app : estMobile() ? mobile : site;
}

// Les installeurs de la dernière version publiée, que l'accueil du SITE
// propose. ⚠️ Les noms suivent `artifactName` de
// electron-builder.yml — sans numéro de version, seule adresse fixe ;
// tests/bureau-mise-a-jour.test.ts vérifie qu'ils concordent.
// Linux : le `.deb` d'abord (Debian, Ubuntu), l'AppImage pour les autres.
export const DEPOT = 'https://github.com/tototriou/sw-forge';
export const TELECHARGEMENTS = {
  windows: `${DEPOT}/releases/latest/download/SW-Blacksmith-Setup.exe`,
  linux: `${DEPOT}/releases/latest/download/SW-Blacksmith.deb`,
  linuxAppImage: `${DEPOT}/releases/latest/download/SW-Blacksmith.AppImage`,
  // L'application Android : l'APK signé que le job `android` de bureau.yml attache
  // à la release, sous ce nom sans version (scripts/construire-mobile.mjs).
  android: `${DEPOT}/releases/latest/download/SW-Blacksmith.apk`,
} as const;

// L'application Android : sa mise à jour, cherchée une fois au premier suivi
// (src/lib/miseAJourMobile.ts). `null` ailleurs.
let miseAJourAndroid: MiseAJourMobile | null = null;
function miseAJourMobile(): MiseAJourMobile | null {
  const natif = natifMiseAJour();
  if (!natif) return null;
  if (!miseAJourAndroid) {
    miseAJourAndroid = creerMiseAJourMobile({
      installee: __APP_VERSION__,
      lire: async () => {
        const r = await fetch(RELEASE_RECENTE, { headers: { Accept: 'application/vnd.github+json' } });
        if (!r.ok) throw new Error(`GitHub : ${r.status}`);
        return r.json();
      },
      natif,
    });
    miseAJourAndroid.rechercher();
  }
  return miseAJourAndroid;
}

// `rappel` reçoit l'état de la mise à jour — celui qui existe déjà au
// chargement de la page, puis chaque changement. Rend de quoi se désabonner.
// Application Android : la même suite de phases, jusqu'à « disponible ».
// Sur le site : rien.
export function suivreMiseAJour(rappel: (etat: EtatMiseAJour) => void): () => void {
  const p = pont();
  if (!p) return miseAJourMobile()?.suivre(rappel) ?? (() => {});
  let actif = true;
  // Un changement reçu avant la réponse de `etat()` est plus récent : elle
  // ne l'écrase pas (une phase déjà passée reviendrait à l'écran).
  let change = false;
  void p.miseAJour.etat().then((etat) => {
    if (actif && !change && etat) rappel(etat);
  });
  const desabonner = p.miseAJour.surChangement((etat) => {
    change = true;
    rappel(etat);
  });
  return () => {
    actif = false;
    desabonner();
  };
}

// « Rechercher » (Réglages) : cherche une nouvelle version maintenant.
export function rechercherMiseAJour() {
  const p = pont();
  if (p) p.miseAJour.rechercher();
  else miseAJourMobile()?.rechercher();
}

// « Mettre à jour » : télécharge la version proposée (en fond) ; dans
// l'application Android, puis ouvre l'installateur d'Android.
export function telechargerMiseAJour() {
  const p = pont();
  if (p) p.miseAJour.telecharger();
  else miseAJourMobile()?.telecharger();
}

// « Redémarrer » : installe la mise à jour téléchargée et relance l'app.
// Application Android : « Installer », l'installateur d'Android sur l'APK téléchargé.
export function redemarrerPourMettreAJour() {
  const p = pont();
  if (p) p.miseAJour.redemarrer();
  else miseAJourMobile()?.installer();
}

// `"27 26 25"` (forme des jetons de `index.css`) → `#1b1a19` ; `null` si ce
// n'est pas un triplet 0–255.
export function tripletVersHex(triplet: string): string | null {
  const parts = triplet.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return `#${parts.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

// ⚠️ Les couleurs se LISENT sur la page (jetons calculés), elles ne sont
// jamais recopiées : un thème retouché dans `index.css` habille la fenêtre
// sans autre changement.
function envoyerCouleurs(p: PontBureau) {
  const style = getComputedStyle(document.documentElement);
  const lire = (jeton: string) => tripletVersHex(style.getPropertyValue(jeton));
  const fond = lire('--bg');
  const barre = lire('--bar');
  const symboles = lire('--ink');
  if (fond && barre && symboles) p.couleurs({ fond, barre, symboles });
}

// À appeler une fois au démarrage (main.tsx). Dans l'app : pose
// `html[data-bureau]` (index.css en fait la barre de la fenêtre) et envoie
// les couleurs du thème au processus principal, puis à chaque changement —
// choix du menu ⚙ (`data-theme`, `data-theme-clair`) ou thème du système en
// mode Auto. Envoie
// de même la langue de l'app (`html[lang]`, posée par useLangue) : les boîtes
// du système que le bureau ouvre la suivent.
export function habillerBureau() {
  const p = pont();
  if (!p) return;
  const racine = document.documentElement;
  racine.setAttribute('data-bureau', p.plateforme);
  envoyerCouleurs(p);
  new MutationObserver(() => envoyerCouleurs(p)).observe(racine, { attributes: true, attributeFilter: ['data-theme', 'data-theme-clair'] });
  p.langue(racine.lang);
  new MutationObserver(() => p.langue(racine.lang)).observe(racine, { attributes: true, attributeFilter: ['lang'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => envoyerCouleurs(p));
}
