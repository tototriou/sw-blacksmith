// Le dossier SW Exporter — ce qui se décide sans toucher au disque (pur, testé
// par tests/bureau-swex.test.ts). Le disque et la
// surveillance : bureau/swex.ts.

// Un export de compte, tel que SW Exporter le nomme à la RACINE de son
// dossier : `<invocateur>-<identifiant>.json` (`tototriou-12889591.json`). Le
// nom peut contenir des tirets, des emojis, un `~` : l'identifiant est le
// DERNIER groupe de chiffres. Tout le reste (sous-dossiers `live`, `plugins`, `cert`,
// un `.json` sans identifiant) n'est pas un export de compte.
export interface ExportCompte {
  fichier: string;
  nom: string;
  id: string;
}

export function lireNomExport(fichier: string): ExportCompte | null {
  const m = /^(.+)-(\d+)\.json$/i.exec(fichier);
  if (!m || !m[1].trim()) return null;
  return { fichier, nom: m[1], id: m[2] };
}

// Les exports d'une liste de fichiers (la racine du dossier), triés par nom.
export function exportsDuDossier(fichiers: string[]): ExportCompte[] {
  return fichiers
    .map(lireNomExport)
    .filter((e): e is ExportCompte => e !== null)
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.id.localeCompare(b.id));
}

// L'export à suivre : celui du même IDENTIFIANT, le plus récent. Un pseudo changé en jeu fait
// écrire à SW Exporter un autre fichier (`<nouveau>-<id>.json`) : l'ancien, qui ne bouge plus,
// resterait suivi pour toujours.
export function exportASuivre(exports: readonly (ExportCompte & { modifie: number })[], fichier: string): string {
  const suivi = lireNomExport(fichier);
  if (!suivi) return fichier;
  return exports.filter((e) => e.id === suivi.id).reduce<{ fichier: string; modifie: number } | null>((m, e) => (!m || e.modifie > m.modifie ? e : m), null)?.fichier ?? fichier;
}

// Ce que la page a APPLIQUÉ d'un invocateur suivi.
export interface LuSwex {
  // Date de modification (ms) du dernier export APPLIQUÉ par la page.
  dernierLu: number | null;
  // Heure serveur du dernier changement de la saison de l'arène
  // dimensionnelle APPLIQUÉ par la page (`dimension.json` du plugin,
  // bureau/swexDimension.ts).
  dimensionLue: number | null;
  // Le dernier changement des équipes du jeu APPLIQUÉ par la page
  // (`cleEquipes`, bureau/swexEquipes.ts).
  equipesLues: string | null;
}
export const RIEN_LU: LuSwex = { dernierLu: null, dimensionLue: null, equipesLues: null };

// Le réglage retenu (`swex.json`, dossier des données de l'app), relu avec
// méfiance : un fichier abîmé ne doit ni planter l'app ni inventer un chemin.
export interface ReglageSwex extends LuSwex {
  dossier: string | null;
  fichier: string | null;
  // Les comptes quittés, par identifiant : revenir sur l'un d'eux ne redonne
  // que ce qui a changé depuis, son travail étant repris (bureau/session.ts).
  lusParCompte: Record<string, LuSwex>;
  // « Direct » : « Mon compte » suit le fichier live du plugin. Coupé par
  // défaut, retenu comme le dossier.
  direct: boolean;
}

export function lireReglage(brut: unknown): ReglageSwex {
  const o = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>;
  const texte = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
  const nombre = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const fichier = texte(o.fichier);
  const lu = (v: unknown): LuSwex => {
    const l = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    return { dernierLu: nombre(l.dernierLu), dimensionLue: nombre(l.dimensionLue), equipesLues: texte(l.equipesLues) };
  };
  const parCompte = (o.lusParCompte && typeof o.lusParCompte === 'object' ? o.lusParCompte : {}) as Record<string, unknown>;
  return {
    dossier: texte(o.dossier),
    // ⚠️ Un nom de fichier, jamais un chemin : il se joint au dossier.
    fichier: fichier && lireNomExport(fichier) && !/[\\/]/.test(fichier) ? fichier : null,
    ...lu(o),
    lusParCompte: Object.fromEntries(Object.entries(parCompte).filter(([id]) => /^\d+$/.test(id)).map(([id, v]) => [id, lu(v)])),
    direct: o.direct === true,
  };
}

// Changer de compte : ce qui était lu du compte suivi est mis de côté, et ce
// qui l'était du compte choisi (`fichier`, `null` : aucun suivi) revient — si
// son travail est REPRIS. Sans travail gardé, la page repart vide : tout est à
// redonner.
export function changerDeSuivi(r: ReglageSwex, fichier: string | null, repris: boolean): ReglageSwex {
  const quitte = r.fichier ? lireNomExport(r.fichier)?.id : undefined;
  const choisi = fichier ? lireNomExport(fichier)?.id : undefined;
  const lusParCompte = { ...r.lusParCompte };
  if (quitte) lusParCompte[quitte] = { dernierLu: r.dernierLu, dimensionLue: r.dimensionLue, equipesLues: r.equipesLues };
  const lu = (repris && choisi && lusParCompte[choisi]) || RIEN_LU;
  return { ...r, fichier, lusParCompte, ...lu };
}

// ── Le direct : le plugin SWEX « SW Blacksmith Live » ────────────────────
//
// Le plugin écrit, pour chaque invocateur, `SWBlacksmith/<nom>-<id>/` dans le
// dossier de SWEX (plugin-swex/source/fichiers.ts). Le lien avec l'export est
// l'IDENTIFIANT : le nom du dossier vient de l'export, ou du pseudo s'il n'y
// en avait pas.

export const DOSSIER_PLUGIN = 'SWBlacksmith';
export const COMPTE_LIVE = 'compte.live.jsonl';
// Le plugin que sert l'app, dans son build : l'adresse où Vite l'émet
// (`CHEMIN_PLUGIN` de scripts/lib/construirePluginSwex.mjs — un test vérifie
// qu'elles concordent).
export const CHEMIN_PLUGIN_SERVI = 'plugin-swex/SWBlacksmithLive.js';

// Le dossier d'un invocateur : parmi ceux dont le nom finit par `-<id>`, celui
// dont le fichier live est le plus récent (`modifie`, `null` : pas de fichier
// live). Le pseudo peut avoir changé entre deux connexions.
export function dossierDeLInvocateur(dossiers: { nom: string; modifie: number | null }[], id: string): string | null {
  let choisi: { nom: string; modifie: number } | null = null;
  for (const d of dossiers) {
    if (d.modifie === null || !d.nom.endsWith(`-${id}`) || !d.nom.slice(0, -id.length - 1)) continue;
    if (!choisi || d.modifie > choisi.modifie) choisi = { nom: d.nom, modifie: d.modifie };
  }
  return choisi?.nom ?? null;
}

// L'en-tête d'un fichier live, lu dans ses premiers octets : la première ligne
// (la connexion, l'export entier) pèse plusieurs Mo, et ses premières clés
// sont écrites dans cet ordre (`ligneConnexion`).
export function enteteLive(debut: string): { wizardId: number; t: number | null; plugin: string } | null {
  const m = /^\{"type":"connexion","format":"swblacksmith\/compte-live","version":1,"wizard_id":(\d+),"t":(\d+|null),"plugin":"([^"]*)"/.exec(debut);
  if (!m) return null;
  return { wizardId: Number(m[1]), t: m[2] === 'null' ? null : Number(m[2]), plugin: m[3] };
}

// Le fichier live est-il celui de la DERNIÈRE connexion ? Sa connexion (heure
// serveur) n'est pas plus ancienne que l'export : SWEX et le plugin écrivent
// tous deux à la connexion. Plus ancienne, le plugin ne tournait pas à la
// dernière connexion (retiré, désactivé) : le compte du fichier est périmé.
export function liveAJour(tLive: number | null, tExport: number | null): boolean {
  if (tLive === null) return false;
  return tExport === null || tLive >= tExport;
}

// Un plugin, d'après sa bannière (scripts/lib/construirePluginSwex.mjs) : sa
// version, et l'empreinte de son code — `null` pour un plugin d'avant
// l'empreinte (2.5.1 et plus ancien).
export interface PluginLu {
  version: string;
  code: string | null;
}
export function lirePlugin(debut: string): PluginLu | null {
  const m = /^\/\/ SW Blacksmith Live (\d+(?:\.\d+)*)\b(?: · code ([0-9a-f]+)\b)?/.exec(debut);
  return m ? { version: m[1], code: m[2] ?? null } : null;
}

// Compare deux versions `x.y.z` nombre par nombre : < 0, 0 ou > 0.
export function comparerVersions(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d;
  }
  return 0;
}

// Le plugin installé, comparé à celui que l'app sert (la dernière version
// qu'elle connaît).
//
// ⚠️ **Le CODE fait foi, pas le numéro** : le plugin porte le numéro de l'app
// qui l'a construit, et une version de l'app qui ne le change pas ne doit pas
// demander de le remplacer. Même empreinte : à jour, quel que soit le numéro.
// Sans empreinte d'un côté (plugin d'avant elle, ou app sans le fichier
// servi, en développement), le numéro décide.
export type StatutPlugin = 'absent' | 'a-jour' | 'ancien' | 'plus-recent';
export function statutPlugin(installe: PluginLu | null, servi: PluginLu): StatutPlugin {
  if (!installe) return 'absent';
  const d = comparerVersions(installe.version, servi.version);
  if (installe.code && servi.code) return installe.code === servi.code ? 'a-jour' : d > 0 ? 'plus-recent' : 'ancien';
  return d === 0 ? 'a-jour' : d < 0 ? 'ancien' : 'plus-recent';
}

// Plusieurs copies dans le dossier `plugins` (une ancienne laissée sous un
// autre nom) : celle qu'il faut remplacer est montrée — une ancienne d'abord,
// puis une plus récente que l'app ; la plus ancienne des anciennes.
const RANG: Record<StatutPlugin, number> = { ancien: 0, 'plus-recent': 1, 'a-jour': 2, absent: 3 };
export function pluginAMontrer(installes: PluginLu[], servi: PluginLu): { installe: PluginLu | null; statut: StatutPlugin } {
  let choisi: { installe: PluginLu | null; statut: StatutPlugin } = { installe: null, statut: 'absent' };
  for (const p of installes) {
    const statut = statutPlugin(p, servi);
    const avant = RANG[statut] - RANG[choisi.statut] || (choisi.installe ? comparerVersions(p.version, choisi.installe.version) : -1);
    if (avant < 0) choisi = { installe: p, statut };
  }
  return choisi;
}

// Une saison de l'arène dimensionnelle est-elle à donner à la page ? Celle
// d'une heure serveur (`tvalue`) postérieure à la dernière appliquée — ou
// toute saison, si la page n'a rien de ce mode (`pageSansDimension` : données
// non gardées, ou arrivées avant l'onglet qui les montre), comme l'export
// d'une page incomplète (`aDonner`). Sans heure lisible, jamais : on ne
// saurait pas dire si elle est déjà appliquée.
export function dimensionADonner(tvalue: unknown, dimensionLue: number | null, pageSansDimension = false): boolean {
  if (typeof tvalue !== 'number' || !Number.isFinite(tvalue)) return false;
  return pageSansDimension || dimensionLue === null || tvalue > dimensionLue;
}

// Les équipes du jeu sont-elles à donner à la page ? Un changement qu'elle n'a
// pas appliqué — ou, à une page INCOMPLÈTE, tout changement de la session :
// l'export qui vient de la remplir est celui de la connexion, d'avant lui.
// `null` : aucun changement depuis la connexion, l'export dit tout.
export function equipesADonner(cle: string | null, equipesLues: string | null, pageIncomplete = false): boolean {
  return cle !== null && (pageIncomplete || cle !== equipesLues);
}

// Faut-il donner le fichier à la page ? `nouveau` : un export plus récent que
// le dernier appliqué (la page l'annonce). Sinon, au chargement d'une page
// INCOMPLÈTE — sans compte (conservation refusée), ou avec une page vide que
// l'export sait remplir (prépa RTA, siège, arène) —, on le redonne en
// silence : le compte « se relit du dossier au lancement ».
export function aDonner(
  modifie: number,
  dernierLu: number | null,
  pageIncomplete: boolean
): { donner: boolean; nouveau: boolean } {
  if (dernierLu === null || modifie > dernierLu) return { donner: true, nouveau: true };
  return { donner: pageIncomplete, nouveau: false };
}
