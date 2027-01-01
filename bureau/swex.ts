// Le dossier SW Exporter.
//
// L'utilisateur choisit dans les Réglages (bloc « Application ») le dossier où
// SW Exporter écrit ses exports et l'invocateur à suivre. Ce module retient ce
// réglage (`swex.json`, dossier des données de l'app — un RÉGLAGE, retenu même
// sans « Garder mes données »), surveille le dossier et donne le texte de
// l'export à la page (src/App.tsx, `rafraichirCompte`).
//
// ⚠️ **La page décide seule de ce qu'elle fait d'un export** (`planExportSuivi`,
// src/lib/applyAccount.ts) : tout, si elle est vide ; sinon ce qui vient du jeu,
// le travail gardé. Suivre un AUTRE compte passe par `suivre`, que le changement
// de compte appelle (bureau/session.ts) : la page redémarre sur le travail de ce
// compte, et ne reçoit rien avant de s'être redite prête.
//
// ⚠️ **La page confirme ce qu'elle a appliqué** (`bureau:swex-lu`) : un export
// à moitié écrit, illisible, n'avance pas « dernier export lu », et sera
// redonné au prochain changement du fichier.
// ⚠️ **On attend 1,5 s après la dernière écriture** : SW Exporter écrit un
// fichier de plusieurs Mo, et le système signale chaque morceau.
//
// L'arène dimensionnelle : sa box n'est pas dans l'export. Le plugin la tient
// (`SWBlacksmith/<nom>-<id>/dimension.json`) : la saison que le jeu envoie à
// l'ouverture du mode, réécrite à chaque changement fait dans le mode. À
// chaque écriture, elle part à la page (`bureau:swex-dimension`) avec les
// attaques jouées, et la page confirme l'avoir appliquée
// (`bureau:swex-dimension-lue`).
//
// Les ÉQUIPES : un deck changé en jeu n'est dans l'export qu'à la connexion
// suivante. Le plugin les tient (`compte.live.jsonl`) : à chaque changement, le
// compte du fichier live part à la page sous la forme d'un export
// (`bureau:swex-equipes`, bureau/swexEquipes.ts), interrupteur « Direct » coupé
// ou non. Elle actualise ses pages (prépa RTA, siège, arène), « Mon compte »
// excepté, et le confirme (`bureau:swex-equipes-lues`). Les MARQUEURS de runes
// changés depuis la connexion partent de même (`bureau:swex-marqueurs`,
// bureau/swexMarqueurs.ts) : « Mon compte » les montre, « Direct » coupé ou non.
//
// Le DIRECT : le plugin SWEX « SW Blacksmith Live » écrit le compte pendant
// la partie (`SWBlacksmith/<nom>-<id>/compte.live.jsonl`). « Direct » activé
// (page « Mon compte »), ses lignes partent à la page à mesure qu'elles
// s'écrivent : le fichier entier d'abord, puis les seules lignes ajoutées
// (`bureau:swex-direct-lignes`, src/lib/compteDirect.ts). Sans notification,
// et sans rien enregistrer : « Mon compte » change, le compte de l'app non.
// « Mettre à jour » (page SW Exporter) rend le compte du fichier live sous la
// forme d'un export, que la page applique comme un nouvel export. ⚠️ Rien
// n'est jamais écrit dans le dossier de SWEX.
//
// Les SIÈGES : les fichiers de guilde du plugin, lus à la demande de la page
// (`bureau:swex-sieges`, bureau/swexGuilde.ts) ; un fichier de guilde qui
// change le lui signale (`bureau:swex-sieges-changes`).
//
// L'HISTORIQUE du compte : l'archive du compte du plugin, un état par
// connexion (bureau/swexHistorique.ts). La page en demande la liste
// (`bureau:swex-historique`), puis un état à la fois
// (`bureau:swex-historique-etat`) ; une connexion archivée, ou un autre
// invocateur suivi, le lui signale (`bureau:swex-historique-change`).

import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { FSWatcher, promises, readdirSync, readFileSync, statSync, watch, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  aDonner,
  CHEMIN_PLUGIN_SERVI,
  dimensionADonner,
  DOSSIER_PLUGIN,
  equipesADonner,
  ExportCompte,
  exportASuivre, exportsDuDossier,
  liveAJour,
  lireNomExport,
  lireReglage,
  pluginAMontrer,
  PluginLu,
  changerDeSuivi,
  ReglageSwex,
  RIEN_LU,
  StatutPlugin,
} from './swexPur';
import { cheminLive, enteteDuLive, heureExport, lireLive, LectureLive, lirePluginDe, pluginsInstalles } from './swexLive';
import { cleEquipes, exportDuLive, suivreEquipes, SuiviEquipes } from './swexEquipes';
import { suivreMarqueurs, type SuiviMarqueurs } from './swexMarqueurs';
import { CacheGuilde, lireSieges } from './swexGuilde';
import { lireEtatCompte, listerEtatsCompte } from './swexHistorique';
import { lireDimension } from './swexDimension';
import { textesBureau } from './textes';

// Le direct, vu de la page : l'interrupteur, s'il y a un fichier live de la
// dernière connexion (`disponible`), sa dernière écriture, et le plugin
// installé comparé à l'app.
export interface EtatDirectSwex {
  actif: boolean;
  disponible: boolean;
  maj: number | null;
  plugin: { installee: string | null; app: string; statut: StatutPlugin };
}

export interface EtatSwex {
  dossier: string | null;
  fichier: string | null;
  exports: (ExportCompte & { modifie: number })[];
  dernierLu: number | null;
  // Le dossier choisi n'est plus lisible (débranché, renommé).
  introuvable: boolean;
}

// Mode preuve : le dossier « choisi » sans boîte de dialogue.
export interface PreuveSwex {
  dossier: string;
}

const ATTENTE = 1500;
// Le fichier live : une ligne de quelques centaines d'octets, écrite d'un
// coup — un délai court regroupe seulement une rafale.
const ATTENTE_DIRECT = 300;
// Délai avant de relancer une surveillance perdue (disque démonté un
// instant, dossier synchronisé, dossier absent au lancement).
const RELANCE = 5000;

// `racine` : le build que sert la fenêtre (`dist/`), où est le plugin qu'elle
// propose au téléchargement — celui auquel l'installé se compare.
export function brancherSwex(fenetre: BrowserWindow, racine: string, preuve?: PreuveSwex) {
  // Lu une fois : il ne change qu'avec l'app. Absent (développement, build
  // pas fait) : `null`, le numéro de l'app décide.
  let pluginServi: Promise<PluginLu | null> | null = null;
  const lirePluginServi = () => (pluginServi ??= lirePluginDe(join(racine, CHEMIN_PLUGIN_SERVI)));
  const cheminReglage = () => join(app.getPath('userData'), 'swex.json');
  const lire = (): ReglageSwex => {
    try {
      return lireReglage(JSON.parse(readFileSync(cheminReglage(), 'utf8')));
    } catch {
      return lireReglage(null); // premier lancement, ou fichier abîmé
    }
  };
  const ecrire = () => {
    try {
      writeFileSync(cheminReglage(), JSON.stringify(reglage, null, 2));
    } catch {
      /* disque en lecture seule : le réglage vaut pour la session */
    }
  };

  let reglage = lire();
  let surveillance: FSWatcher | null = null;
  let minuterie: ReturnType<typeof setTimeout> | null = null;
  let relance: ReturnType<typeof setTimeout> | null = null;
  let pagePrete = false;
  // Le direct : la dernière lecture du fichier live DONNÉE à la page, la
  // surveillance du dossier `SWBlacksmith`, et la file de ses lectures (une à la fois :
  // deux lectures croisées enverraient deux fois les mêmes lignes).
  let lecture: LectureLive | null = null;
  let surveillanceDirect: FSWatcher | null = null;
  let minuterieDirect: ReturnType<typeof setTimeout> | null = null;
  let fileDirect: Promise<unknown> = Promise.resolve();
  // Les équipes du jeu : ce que le fichier live a déjà donné (bureau/swexEquipes.ts).
  let suiviEquipes: SuiviEquipes | null = null;
  // Les marqueurs changés depuis la connexion (bureau/swexMarqueurs.ts).
  let suiviMarqueurs: SuiviMarqueurs | null = null;
  // Les sièges : l'archive de guilde déjà lue (bureau/swexGuilde.ts), et la
  // file de leurs lectures (une à la fois : le cache passe de l'une à l'autre).
  let cacheGuilde: CacheGuilde | null = null;
  let fileSieges: Promise<unknown> = Promise.resolve();
  let minuterieSieges: ReturnType<typeof setTimeout> | null = null;
  let minuterieHistorique: ReturnType<typeof setTimeout> | null = null;

  const deLaPage = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => e.sender === fenetre.webContents;
  const envoyer = (canal: string, valeur: unknown) => {
    if (!fenetre.isDestroyed()) fenetre.webContents.send(canal, valeur);
  };

  function etat(): EtatSwex {
    const { dossier, fichier, dernierLu } = reglage;
    if (!dossier) return { dossier, fichier, exports: [], dernierLu, introuvable: false };
    try {
      const noms = readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name);
      // ⚠️ Chaque fichier à part : un export que SW Exporter réécrit à cet
      // instant peut disparaître entre la liste et sa date. Il est sauté —
      // le dossier, lui, est bien là.
      const exports = exportsDuDossier(noms).flatMap((e) => {
        try {
          return [{ ...e, modifie: statSync(join(dossier, e.fichier)).mtimeMs }];
        } catch {
          return [];
        }
      });
      return { dossier, fichier, exports, dernierLu, introuvable: false };
    } catch {
      return { dossier, fichier, exports: [], dernierLu, introuvable: true };
    }
  }

  // Le pseudo a changé en jeu : l'export s'écrit sous un autre nom (`exportASuivre`).
  function suivreRenommage() {
    if (!reglage.fichier) return;
    const fichier = exportASuivre(etat().exports, reglage.fichier);
    if (fichier === reglage.fichier) return;
    reglage = { ...reglage, fichier };
    ecrire();
    envoyer('bureau:swex-etat', etat());
  }

  // Donne l'export suivi à la page, s'il y a lieu (`aDonner`).
  async function donner(pageIncomplete: boolean) {
    suivreRenommage();
    const { dossier, fichier } = reglage;
    if (!pagePrete || !dossier || !fichier) return;
    const chemin = join(dossier, fichier);
    try {
      const modifie = (await promises.stat(chemin)).mtimeMs;
      const { donner: oui, nouveau } = aDonner(modifie, reglage.dernierLu, pageIncomplete);
      if (!oui) return;
      const texte = await promises.readFile(chemin, 'utf8');
      envoyer('bureau:swex-export', { texte, modifie, nouveau, fichier });
    } catch {
      /* fichier absent ou verrouillé : rien, le prochain changement redonnera */
    }
  }

  // Donne à la page la saison de l'arène dimensionnelle de l'invocateur suivi,
  // tenue par le plugin (`dimension.json`, bureau/swexDimension.ts), si elle a
  // changé depuis la dernière appliquée, ou si la page n'a rien de ce mode
  // (`pageSansDimension`, au lancement).
  async function donnerDimension(pageSansDimension = false) {
    const { dossier, fichier } = reglage;
    const id = fichier ? lireNomExport(fichier)?.id : undefined;
    if (!pagePrete || !dossier || !fichier || !id) return;
    try {
      const lue = await lireDimension(dossier, id);
      if (!lue || !dimensionADonner(lue.t, reglage.dimensionLue, pageSansDimension)) return;
      // Les attaques : celles que le plugin a vues jouer ; aucune encore,
      // celle de l'export (`deck_recent_list`).
      let recents = lue.attaques;
      if (!recents.length) {
        try {
          const compte = JSON.parse(await promises.readFile(join(dossier, fichier), 'utf8'));
          if (Array.isArray(compte?.deck_recent_list)) recents = compte.deck_recent_list;
        } catch {
          /* export illisible : la défense part seule */
        }
      }
      // `nouvelle` (annoncée) : une OUVERTURE du mode que la page n'a pas
      // appliquée. Un changement fait dans le mode s'applique en silence, et
      // une page qui n'a rien de ce mode reçoit la saison sans annonce.
      const nouvelle = dimensionADonner(lue.ouverture, reglage.dimensionLue);
      envoyer('bureau:swex-dimension', { saison: lue.saison, recents, cle: lue.t, nouvelle });
    } catch {
      /* pas de saison (plugin absent, mode jamais ouvert), ou verrouillée : rien */
    }
  }
  // Une rafale d'écritures du plugin ne fait qu'une lecture.
  let minuterieDimension: ReturnType<typeof setTimeout> | null = null;
  function dimensionChangee() {
    if (minuterieDimension) clearTimeout(minuterieDimension);
    minuterieDimension = setTimeout(() => void donnerDimension(), ATTENTE_DIRECT);
  }

  // Le fichier live de l'invocateur suivi, s'il est celui de la DERNIÈRE
  // connexion (`liveAJour`), et l'état du direct.
  async function calculerDirect(): Promise<{ etat: EtatDirectSwex; chemin: string | null }> {
    const { dossier, fichier } = reglage;
    const versionApp = app.getVersion();
    const servi = (await lirePluginServi()) ?? { version: versionApp, code: null };
    const { installe, statut } = pluginAMontrer(dossier ? await pluginsInstalles(dossier) : [], servi);
    const id = fichier ? lireNomExport(fichier)?.id : undefined;
    let chemin: string | null = null;
    let maj: number | null = null;
    if (dossier && fichier && id) {
      const trouve = await cheminLive(dossier, id);
      if (trouve) {
        const entete = await enteteDuLive(trouve).catch(() => null);
        const tExport = await heureExport(join(dossier, fichier)).catch(() => null);
        if (entete && String(entete.wizardId) === id && liveAJour(entete.t, tExport)) {
          chemin = trouve;
          maj = await promises.stat(trouve).then((s) => s.mtimeMs, () => null);
        }
      }
    }
    return {
      etat: {
        actif: reglage.direct,
        disponible: chemin !== null,
        maj,
        plugin: { installee: installe?.version ?? null, app: versionApp, statut },
      },
      chemin,
    };
  }

  // Donne à la page ce qui s'est ajouté au fichier live (`relire` : tout),
  // puis l'état du direct. Interrupteur coupé ou fichier périmé : la page
  // oublie le compte en direct (aucune ligne, `debut`).
  function suivreDirect(relire: boolean): Promise<EtatDirectSwex | null> {
    const suite = fileDirect.then(async () => {
      if (!pagePrete) return null;
      const { etat, chemin } = await calculerDirect();
      if (reglage.direct && chemin) {
        try {
          const r = await lireLive(chemin, relire ? null : lecture);
          lecture = r.lecture;
          if (r.debut || r.lignes.length) envoyer('bureau:swex-direct-lignes', { debut: r.debut, lignes: r.lignes });
        } catch {
          lecture = null; // réécrit à l'instant : le prochain changement relira tout
        }
      } else if (lecture !== null || relire) {
        lecture = null;
        envoyer('bureau:swex-direct-lignes', { debut: true, lignes: [] });
      }
      await donnerMarqueurs(chemin, relire);
      envoyer('bureau:swex-direct-etat', etat);
      return etat;
    });
    fileDirect = suite.catch(() => null);
    return suite.catch(() => null);
  }

  // Donne à la page les marqueurs de runes changés depuis la connexion,
  // interrupteur « Direct » coupé ou non. `null` : plus de fichier live à jour.
  async function donnerMarqueurs(chemin: string | null, relire: boolean) {
    const avant = suiviMarqueurs;
    try {
      suiviMarqueurs = chemin ? await suivreMarqueurs(chemin, avant) : null;
    } catch {
      suiviMarqueurs = null; // réécrit à l'instant : le prochain changement relira tout
      return;
    }
    if (relire || suiviMarqueurs?.changes !== avant?.changes) envoyer('bureau:swex-marqueurs', suiviMarqueurs?.changes ?? null);
  }

  // Donne à la page les équipes du jeu, si elles ont changé depuis les
  // dernières appliquées. Dans la file du direct : le même fichier, une lecture
  // à la fois.
  function donnerEquipes(pageIncomplete = false) {
    fileDirect = fileDirect
      .then(async () => {
        if (!pagePrete) return;
        const { chemin } = await calculerDirect();
        if (!chemin) {
          suiviEquipes = null;
          return;
        }
        suiviEquipes = await suivreEquipes(chemin, suiviEquipes);
        const cle = cleEquipes(suiviEquipes);
        if (cle === null || !equipesADonner(cle, reglage.equipesLues, pageIncomplete)) return;
        const compte = await exportDuLive(chemin);
        if (compte) envoyer('bureau:swex-equipes', { texte: compte.texte, cle });
      })
      .catch(() => {
        suiviEquipes = null; // réécrit à l'instant : le prochain changement relira tout
      });
  }

  // Les sièges de l'invocateur suivi (`null` sans dossier du plugin pour lui).
  // Lus à la demande de la page : la sous-section Statistiques les redemande
  // quand ils changent (`bureau:swex-sieges-changes`).
  function lireLesSieges() {
    const suite = fileSieges.then(async () => {
      const { dossier, fichier } = reglage;
      const id = fichier ? lireNomExport(fichier)?.id : undefined;
      if (!dossier || !id) return null;
      const r = await lireSieges(dossier, id, cacheGuilde);
      if (!r) return null;
      cacheGuilde = r.cache;
      return r.releves;
    });
    fileSieges = suite.catch(() => null);
    return suite.catch(() => null);
  }
  // Une rafale d'écritures du plugin ne fait qu'un signal.
  function siegesChanges() {
    if (minuterieSieges) clearTimeout(minuterieSieges);
    minuterieSieges = setTimeout(() => envoyer('bureau:swex-sieges-changes', null), ATTENTE_DIRECT);
  }

  // L'historique de l'invocateur suivi : l'identifiant de son export, ou
  // `null` sans dossier ni invocateur suivi.
  const suiviPourHistorique = () => {
    const { dossier, fichier } = reglage;
    const id = fichier ? lireNomExport(fichier)?.id : undefined;
    return dossier && id ? { dossier, id } : null;
  };
  function historiqueChange() {
    if (minuterieHistorique) clearTimeout(minuterieHistorique);
    minuterieHistorique = setTimeout(() => envoyer('bureau:swex-historique-change', null), ATTENTE_DIRECT);
  }

  // Surveille le dossier `SWBlacksmith` et ses dossiers d'invocateurs. Absent (pas de
  // plugin, pas encore de connexion) : la surveillance de la racine voit sa
  // création et relance celle-ci (`directAJour`).
  // ⚠️ **Jamais sur un dossier absent** : sous Linux, la surveillance
  // récursive de Node ne lève rien sur un chemin qui n'existe pas — elle ne
  // surveille rien, en silence, et ne se relançait jamais. Le dossier
  // surveillé est retenu par son inode : supprimé puis recréé, c'en est un
  // autre, et la surveillance repart.
  let inodeDirect: number | null = null;
  const inodeDuDossierPlugin = () => {
    try {
      return reglage.dossier ? statSync(join(reglage.dossier, DOSSIER_PLUGIN)).ino : null;
    } catch {
      return null;
    }
  };
  function surveillerDirect() {
    surveillanceDirect?.close();
    surveillanceDirect = null;
    inodeDirect = inodeDuDossierPlugin();
    if (!reglage.dossier || inodeDirect === null) return;
    try {
      surveillanceDirect = watch(join(reglage.dossier, DOSSIER_PLUGIN), { recursive: true }, (_type, nom) => {
        if (minuterieDirect) clearTimeout(minuterieDirect);
        minuterieDirect = setTimeout(() => {
          void suivreDirect(false);
          donnerEquipes();
        }, ATTENTE_DIRECT);
        // Un fichier de guilde (ou un nom inconnu) : les sièges ont pu changer ;
        // celui de l'arène dimensionnelle : sa saison ; l'archive du compte :
        // l'historique.
        if (!nom || /guilde/.test(String(nom))) siegesChanges();
        if (!nom || /compte\.jsonl\.gz/.test(String(nom))) historiqueChange();
        if (!nom || /dimension/.test(String(nom))) dimensionChangee();
      });
      surveillanceDirect.on('error', () => {
        surveillanceDirect?.close();
        surveillanceDirect = null;
        inodeDirect = null;
      });
    } catch {
      surveillanceDirect = null;
      inodeDirect = null;
    }
  }
  // La surveillance porte-t-elle encore sur le dossier `SWBlacksmith` actuel ?
  const directAJour = () => inodeDuDossierPlugin() === inodeDirect;

  // ⚠️ **Une surveillance perdue se relance.** Sur une erreur (disque externe
  // démonté un instant, dossier synchronisé) ou un dossier illisible, elle
  // était fermée pour de bon : les nouveaux exports n'arrivaient plus dans
  // « Mon compte », sans un mot. L'état est diffusé (le dossier peut être dit
  // introuvable), puis on réessaie ; revenue, la surveillance relit le dossier
  // et l'export suivi, qui ont pu changer entre-temps.
  function relancerPlusTard() {
    envoyer('bureau:swex-etat', etat());
    if (relance) clearTimeout(relance);
    relance = setTimeout(() => {
      relance = null;
      if (!surveiller()) return;
      envoyer('bureau:swex-etat', etat());
      void donner(false);
      void donnerDimension();
      void suivreDirect(true);
      donnerEquipes();
    }, RELANCE);
  }

  // `true` si le dossier est surveillé.
  function surveiller(): boolean {
    surveillance?.close();
    surveillance = null;
    if (relance) clearTimeout(relance);
    relance = null;
    surveillerDirect();
    if (!reglage.dossier) return false;
    try {
      // Non récursif : seuls les exports de la RACINE comptent (`live` écrit
      // en continu pendant une partie). Tout changement relance la liste et
      // l'export suivi, une fois le dossier calme. Les fichiers du plugin ont
      // leur propre surveillance (`surveillerDirect`) ; un nouvel export peut
      // toutefois rendre le live périmé, ou le dossier `SWBlacksmith`
      // apparaître : le direct est revu, et la saison dimensionnelle relue
      // quand la surveillance du plugin repart.
      surveillance = watch(reglage.dossier, () => {
        if (minuterie) clearTimeout(minuterie);
        minuterie = setTimeout(() => {
          envoyer('bureau:swex-etat', etat());
          void donner(false);
          if (!directAJour()) {
            surveillerDirect();
            void donnerDimension();
          }
          void suivreDirect(false);
        }, ATTENTE);
      });
      surveillance.on('error', () => {
        surveillance?.close();
        surveillance = null;
        relancerPlusTard();
      });
      return true;
    } catch {
      // Dossier illisible : `etat().introuvable` le dit, et on réessaie.
      relancerPlusTard();
      return false;
    }
  }

  // Un export de CE dossier, jamais un chemin venu de la page.
  const connu = (fichier: unknown): fichier is string => typeof fichier === 'string' && etat().exports.some((x) => x.fichier === fichier);

  ipcMain.handle('bureau:swex-etat', (e) => (deLaPage(e) ? etat() : null));

  // ⚠️ Après chaque CHOIX, l'état est aussi DIFFUSÉ : deux endroits de la page
  // le montrent (Réglages, carte du compte), et seul celui qui a fait le choix
  // reçoit la réponse — sans diffusion, l'autre resterait sur l'ancien état.
  const repondre = () => {
    const e = etat();
    envoyer('bureau:swex-etat', e);
    return e;
  };

  ipcMain.handle('bureau:swex-choisir-dossier', async (e) => {
    if (!deLaPage(e)) return null;
    let dossier: string | undefined;
    if (preuve) dossier = preuve.dossier;
    else {
      const r = await dialog.showOpenDialog(fenetre, {
        title: textesBureau().dossierSwex,
        properties: ['openDirectory'],
        defaultPath: reglage.dossier ?? app.getPath('desktop'),
      });
      if (r.canceled || !r.filePaths[0]) return null;
      dossier = r.filePaths[0];
    }
    // Aucun invocateur suivi : la page choisit d'office celui d'un dossier qui
    // n'en a qu'un (useEtatSwex.ts), par le même chemin qu'un choix au menu.
    reglage = { ...changerDeSuivi(reglage, null, false), dossier };
    ecrire();
    surveiller();
    void suivreDirect(true);
    siegesChanges();
    historiqueChange();
    return repondre();
  });

  // Suivre un invocateur SANS changer de compte : la page est vide, ou porte
  // déjà son compte. Un autre compte passe par `bureau:compte-changer`.
  ipcMain.handle('bureau:swex-choisir-invocateur', (e, fichier: unknown) => {
    if (!deLaPage(e)) return null;
    if (!connu(fichier)) return etat();
    reglage = { ...reglage, fichier, ...RIEN_LU };
    ecrire();
    void donner(false);
    void donnerDimension();
    void suivreDirect(true);
    siegesChanges();
    historiqueChange();
    return repondre();
  });

  // ⚠️ **Un import manuel lâche l'invocateur suivi** (le dossier reste) : le
  // compte affiché n'est plus le sien. Le garder, c'était laisser son
  // prochain export remplacer « Mon compte » sous une prépa RTA et un siège
  // venus du fichier — deux comptes mêlés, selon la page.
  ipcMain.handle('bureau:swex-aucun-invocateur', (e) => {
    if (!deLaPage(e)) return null;
    if (reglage.fichier === null) return etat();
    reglage = { ...reglage, fichier: null, ...RIEN_LU };
    ecrire();
    // ⚠️ Le fichier importé fait foi : le compte en direct et les marqueurs de
    // l'invocateur lâché quittent l'écran, sinon ils le couvriraient.
    void suivreDirect(true);
    historiqueChange();
    return repondre();
  });

  ipcMain.handle('bureau:swex-oublier', (e) => {
    if (!deLaPage(e)) return null;
    reglage = { ...changerDeSuivi(reglage, null, false), dossier: null };
    ecrire();
    surveiller();
    void suivreDirect(true);
    siegesChanges();
    historiqueChange();
    return repondre();
  });

  // Le direct : son état (relu à la demande : la page SW Exporter l'affiche
  // à l'ouverture, plugin installé entre-temps compris), l'interrupteur.
  ipcMain.handle('bureau:swex-direct-etat', async (e) => (deLaPage(e) ? (await calculerDirect()).etat : null));
  ipcMain.handle('bureau:swex-direct-activer', async (e, oui: unknown) => {
    if (!deLaPage(e) || typeof oui !== 'boolean') return null;
    reglage = { ...reglage, direct: oui };
    ecrire();
    return suivreDirect(true);
  });

  // « Mettre à jour » : le compte du fichier live, sous la forme d'un export,
  // que la page applique comme un nouvel export de SWEX. ⚠️ Lu seulement :
  // rien ne s'écrit dans le dossier de SWEX. L'export du disque, plus ancien,
  // est marqué lu : il ne reviendra pas écraser le compte mis à jour.
  ipcMain.handle('bureau:swex-mettre-a-jour', async (e) => {
    if (!deLaPage(e)) return null;
    const { chemin } = await calculerDirect();
    if (!chemin || !reglage.dossier || !reglage.fichier) return null;
    try {
      const compte = await exportDuLive(chemin);
      if (!compte) return null;
      const exporte = await promises.stat(join(reglage.dossier, reglage.fichier)).then((s) => s.mtimeMs, () => null);
      if (exporte !== null && (reglage.dernierLu === null || exporte > reglage.dernierLu)) {
        reglage = { ...reglage, dernierLu: exporte };
        ecrire();
      }
      return compte;
    } catch {
      return null;
    }
  });

  // Les sièges (Siège › Statistiques). ⚠️ Lus seulement, comme le direct.
  ipcMain.handle('bureau:swex-sieges', (e) => (deLaPage(e) ? lireLesSieges() : null));

  // L'historique du compte (Comparaison › Historique), de l'invocateur suivi.
  // ⚠️ Lu seulement ; la page ne donne qu'une clé de la liste, jamais un
  // chemin.
  ipcMain.handle('bureau:swex-historique', async (e) => {
    const suivi = deLaPage(e) ? suiviPourHistorique() : null;
    return suivi ? listerEtatsCompte(suivi.dossier, suivi.id).catch(() => null) : null;
  });
  ipcMain.handle('bureau:swex-historique-etat', async (e, cle: unknown) => {
    const suivi = deLaPage(e) ? suiviPourHistorique() : null;
    if (!suivi || typeof cle !== 'string') return null;
    return lireEtatCompte(suivi.dossier, suivi.id, cle).catch(() => null);
  });

  // La page est prête (données des monstres chargées, compte conservé relu) :
  // l'export suivi peut lui être donné.
  ipcMain.on('bureau:swex-pret', (e, pageIncomplete: unknown, pageSansDimension: unknown) => {
    if (!deLaPage(e)) return;
    pagePrete = true;
    // Les équipes APRÈS l'export : il est d'avant elles.
    void donner(pageIncomplete === true).then(() => donnerEquipes(pageIncomplete === true));
    void donnerDimension(pageSansDimension === true);
    void suivreDirect(true);
  });

  // La page a APPLIQUÉ la saison de l'arène dimensionnelle de cette heure
  // serveur : elle ne sera plus redonnée.
  ipcMain.on('bureau:swex-dimension-lue', (e, cle: unknown) => {
    if (!deLaPage(e) || typeof cle !== 'number' || !Number.isFinite(cle)) return;
    reglage = { ...reglage, dimensionLue: cle };
    ecrire();
  });

  // La page a APPLIQUÉ les équipes de cette clé.
  ipcMain.on('bureau:swex-equipes-lues', (e, cle: unknown) => {
    if (!deLaPage(e) || typeof cle !== 'string') return;
    reglage = { ...reglage, equipesLues: cle };
    ecrire();
  });

  // La page a APPLIQUÉ l'export de cette date.
  ipcMain.on('bureau:swex-lu', (e, modifie: unknown) => {
    if (!deLaPage(e) || typeof modifie !== 'number' || !Number.isFinite(modifie)) return;
    reglage = { ...reglage, dernierLu: modifie };
    ecrire();
    // Ce que le jeu a changé depuis la connexion de cet export.
    donnerEquipes();
    envoyer('bureau:swex-etat', etat());
  });

  surveiller();

  return {
    // Le compte change (bureau/session.ts) : `fichier` devient l'export suivi,
    // `null` pour un fichier importé à la main. `false` : pas un export de CE
    // dossier, rien n'a changé. ⚠️ Plus rien ne part à la page jusqu'à ce que,
    // redémarrée, elle se redise prête : elle porte encore l'autre compte.
    suivre(fichier: string | null, repris: boolean): boolean {
      if (fichier !== null && !connu(fichier)) return false;
      pagePrete = false;
      reglage = changerDeSuivi(reglage, fichier, repris);
      ecrire();
      return true;
    },
    connu,
  };
}
