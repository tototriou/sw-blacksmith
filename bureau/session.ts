// La session en cours de l'application de bureau : le fichier que
// « Sauvegarder » (Ctrl+S) réécrit sans rien demander, que « Sauvegarder
// sous… » remplace. Les sessions s'enregistrent dans le sous-dossier
// `sessions` du dossier SW Blacksmith, un réglage choisi dans les Paramètres
// (ou à la première sauvegarde). Spec : docs/02-app/transverse/.
// Ce qui se décide sans Electron : bureau/sessionPur.ts.
//
// ⚠️ **Le dossier SW Blacksmith est un RÉGLAGE** (`dossier-swblacksmith.json`,
// dossier des données) : retenu même sans « Garder mes données ».
// ⚠️ **La session en cours, elle, n'est retenue après fermeture qu'avec
// « Garder mes données »** (`session.json`) : conservation refusée, l'app
// redémarre vide, et un Ctrl+S machinal écraserait la sauvegarde avec ce vide.
// La page dit à chaque changement si elle conserve (`bureau:session-retenir`),
// et le fichier retenu n'est repris qu'à sa PREMIÈRE réponse, si elle est oui.
//
// Changer de compte (`bureau:compte-changer`) passe aussi par ici : le travail du
// compte quitté est une session, rangée d'office (bureau/travaux.ts), et la page
// redémarre sur celle du compte choisi par le même chemin que « Charger… ».
// Spec : docs/02-app/transverse/feat-travail-par-compte.md.

import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  avecExtension,
  cheminLibre,
  confirmationApresExtension,
  dossierSessions,
  ecrireSansRisque,
  etatDe,
  idCompteValide,
  EtatSession,
  lireDemandeCompte,
  lireDossierRetenu,
  lireSessionRetenue,
  lireSessionsParCompte,
  codeErreur,
  nomProposeValide,
  sessionLaPlusRecente,
  TAILLE_MAX_SESSION,
  texteSessionValide,
} from './sessionPur';
import { textesBureau } from './textes';
import { travauxParCompte } from './travaux';

export type IssueSession =
  | { issue: 'enregistree'; etat: EtatSession }
  | { issue: 'annulee' }
  | { issue: 'echec'; motif: 'pas-une-session' | 'ecriture' | 'dossier'; code: string | null };

// « Charger… » : le fichier choisi, lu ; la page le valide (`lireSession`)
// avant de confirmer.
export type IssueChargement =
  | { issue: 'lue'; texte: string; nom: string }
  | { issue: 'annulee' }
  | { issue: 'echec'; motif: 'pas-une-session' | 'lecture'; code: string | null };

// « Changer de compte » : prêt (la page redémarre), ou rien n'a changé.
export type IssueCompte =
  | { issue: 'pret' }
  | { issue: 'annulee' }
  | { issue: 'echec'; motif: 'pas-une-session' | 'rangement'; code: string | null };

// Ce que la page redémarrée applique avant son premier rendu : une session
// choisie (« Charger… »), ou le travail d'un compte (`texte` nul : aucun, elle
// repart vide), avec le fichier importé à la main qu'elle appliquera ensuite.
export type ACharger =
  | { motif: 'session'; texte: string; nom: string }
  | { motif: 'compte'; texte: string | null; nom: string | null; importe: string | null; communs: string | null };

// Le dossier SW Exporter, vu d'ici : quel export suivre (bureau/swex.ts).
export interface SuiviCompte { connu: (fichier: unknown) => boolean; suivre: (fichier: string | null, repris: boolean) => boolean }

// Mode preuve : aucune boîte ne s'ouvre. Le dossier SW Blacksmith « choisi »
// est `dossier` ; « Sauvegarder sous… » rend `<dossier>/sessions/<n>-<nom>` ;
// « Charger… », la session la plus récente de `<dossier>/sessions`.
export interface PreuveSession {
  dossier: string;
  choix: number;
}

// Ce qui suit « Garder mes données » et « Tout supprimer » au-delà de la
// session en cours : la connexion à Discord (bureau/discord.ts).
export interface SuiviConservation { retenir: (oui: boolean) => void; oublier: () => void }

export function brancherSession(fenetre: BrowserWindow, swex: SuiviCompte, preuve?: PreuveSession, suivre?: SuiviConservation) {
  const travaux = travauxParCompte(join(app.getPath('userData'), 'comptes'));
  const cheminRetenu = () => join(app.getPath('userData'), 'session.json');
  const cheminReglage = () => join(app.getPath('userData'), 'dossier-swblacksmith.json');
  let courante: string | null = null;
  // Le fichier retenu, introuvable à la reprise (clé USB, partage réseau ou
  // dossier synchronisé pas encore monté) : il n'est pas la session en cours,
  // mais il reste retenu pour l'ouverture suivante, jusqu'à ce qu'une
  // sauvegarde ou « Tout supprimer » le remplace.
  let absente: string | null = null;
  // La session en cours des comptes quittés : chacun retrouve la sienne.
  // ⚠️ Sans cela, un Ctrl+S après le changement écrirait le travail d'un compte
  // dans le fichier de l'autre.
  let parCompte: Record<string, string> = {};
  let dossier = lireDossier();
  let retenir = false;
  let repris = false;
  // Une sauvegarde à la fois : un second Ctrl+S pendant une boîte de dialogue
  // ou l'écriture ne la relance pas.
  let occupe = false;
  // « Charger… » : le fichier lu, en attente de la confirmation de la page
  // (`lue`), puis gardé jusqu'à ce que la page redémarrée le demande
  // (`aCharger`). En mémoire seulement : une fermeture entre-temps l'oublie.
  let lue: { chemin: string; texte: string } | null = null;
  let aCharger: ACharger | null = null;

  const deLaPage = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => e.sender === fenetre.webContents;
  const envoyer = (canal: string, valeur: unknown) => {
    if (!fenetre.isDestroyed()) fenetre.webContents.send(canal, valeur);
  };
  // Après chaque changement, l'état est DIFFUSÉ : la barre du haut nomme la
  // session en cours, les Paramètres montrent le dossier, quel que soit
  // l'endroit qui les a changés.
  const repondre = () => {
    const e = etatDe(courante, dossier);
    envoyer('bureau:session-etat', e);
    return e;
  };

  function lireDossier(): string | null {
    try {
      return lireDossierRetenu(JSON.parse(readFileSync(cheminReglage(), 'utf8')));
    } catch {
      return null; // jamais choisi, ou fichier abîmé
    }
  }

  function ecrireDossier() {
    try {
      writeFileSync(cheminReglage(), JSON.stringify({ dossier }, null, 2));
    } catch {
      /* disque en lecture seule : le réglage vaut pour cette ouverture */
    }
  }

  function memoriser() {
    try {
      const chemin = courante ?? absente;
      if (retenir && (chemin || Object.keys(parCompte).length)) writeFileSync(cheminRetenu(), JSON.stringify({ chemin, parCompte }, null, 2));
      else rmSync(cheminRetenu(), { force: true });
    } catch {
      /* disque en lecture seule : la session en cours vaut pour cette ouverture */
    }
  }

  function reprendre() {
    if (repris) return;
    repris = true;
    if (!retenir) return;
    try {
      const retenu: unknown = JSON.parse(readFileSync(cheminRetenu(), 'utf8'));
      parCompte = { ...lireSessionsParCompte(retenu), ...parCompte };
      const chemin = lireSessionRetenue(retenu);
      // Introuvable : pas de session en cours, la prochaine sauvegarde en crée
      // une. Mais il reste retenu (`absente`) : un support pas encore monté
      // n'efface pas la session de l'utilisateur.
      if (chemin && existsSync(chemin)) courante = chemin;
      else absente = chemin;
    } catch {
      /* aucun fichier retenu, ou illisible */
    }
  }

  // La boîte « Dossier SW Blacksmith » ; `null` si elle est annulée.
  async function demanderDossier(): Promise<string | null> {
    if (preuve) return preuve.dossier;
    const r = await dialog.showOpenDialog(fenetre, {
      title: textesBureau().dossierSwblacksmith,
      buttonLabel: textesBureau().choisirCeDossier,
      defaultPath: dossier ?? app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory', 'promptToCreate'],
    });
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  }

  // La boîte « Sauvegarder sous », ouverte dans `sessions` ; `null` si elle
  // est annulée.
  async function demanderFichier(sessions: string, nomPropose: string): Promise<string | null> {
    if (preuve) {
      preuve.choix += 1;
      return join(sessions, `${preuve.choix}-${nomPropose}`);
    }
    const t = textesBureau();
    const r = await dialog.showSaveDialog(fenetre, {
      title: t.sauvegarderSous,
      defaultPath: join(sessions, nomPropose),
      filters: [{ name: t.filtreSession, extensions: ['json'] }],
      properties: ['showOverwriteConfirmation'],
    });
    if (r.canceled || !r.filePath) return null;
    const chemin = avecExtension(r.filePath);
    if (confirmationApresExtension(r.filePath, existsSync)) {
      // Le défaut ne perd rien : « Annuler ».
      const { response } = await dialog.showMessageBox(fenetre, {
        type: 'warning',
        title: t.sauvegarderSous,
        message: t.existeDeja(basename(chemin)),
        detail: t.remplacerEfface,
        buttons: [t.annuler, t.remplacer],
        defaultId: 0,
        cancelId: 0,
      });
      if (response !== 1) return null;
    }
    return chemin;
  }

  async function enregistrer(
    e: Electron.IpcMainInvokeEvent,
    texte: unknown,
    nomPropose: unknown,
    sous: boolean
  ): Promise<IssueSession | null> {
    if (!deLaPage(e)) return null;
    if (!texteSessionValide(texte) || !nomProposeValide(nomPropose)) {
      return { issue: 'echec', motif: 'pas-une-session', code: null };
    }
    if (occupe) return { issue: 'annulee' };
    occupe = true;
    try {
      let chemin = sous ? null : courante;
      if (!chemin) {
        // Sans dossier SW Blacksmith, on le demande d'abord.
        if (!dossier) {
          const choisi = await demanderDossier();
          if (!choisi) return { issue: 'annulee' };
          dossier = choisi;
          ecrireDossier();
          repondre();
        }
        const sessions = dossierSessions(dossier);
        try {
          mkdirSync(sessions, { recursive: true });
        } catch (err) {
          return { issue: 'echec', motif: 'dossier', code: codeErreur(err) };
        }
        chemin = sous ? await demanderFichier(sessions, nomPropose) : cheminLibre(sessions, nomPropose, existsSync);
        if (!chemin) return { issue: 'annulee' };
      }
      try {
        await ecrireSansRisque(chemin, texte);
      } catch (err) {
        // Échec : la session en cours ne change pas.
        return { issue: 'echec', motif: 'ecriture', code: codeErreur(err) };
      }
      if (chemin !== courante) {
        courante = chemin;
        absente = null;
        memoriser();
        repondre();
      }
      return { issue: 'enregistree', etat: etatDe(courante, dossier) };
    } finally {
      occupe = false;
    }
  }

  ipcMain.handle('bureau:session-etat', (e) => (deLaPage(e) ? etatDe(courante, dossier) : null));

  // « Garder mes données » : la page le redit au chargement et à chaque
  // changement. La session en cours, elle, reste jusqu'à la fermeture.
  ipcMain.handle('bureau:session-retenir', async (e, oui: unknown) => {
    if (!deLaPage(e) || typeof oui !== 'boolean') return null;
    retenir = oui;
    // Disque plein ou en lecture seule : le travail rangé reste en mémoire.
    await travaux.conserver(oui).catch(() => {});
    reprendre();
    memoriser();
    suivre?.retenir(oui);
    return repondre();
  });

  ipcMain.handle('bureau:session-sauvegarder', (e, texte: unknown, nomPropose: unknown) =>
    enregistrer(e, texte, nomPropose, false)
  );
  ipcMain.handle('bureau:session-sauvegarder-sous', (e, texte: unknown, nomPropose: unknown) =>
    enregistrer(e, texte, nomPropose, true)
  );

  // Paramètres, « Dossier SW Blacksmith » : « Choisir… » et « Retirer ». La
  // session en cours ne change pas : seules les PROCHAINES sessions iront
  // dans le nouveau dossier.
  ipcMain.handle('bureau:session-choisir-dossier', async (e) => {
    if (!deLaPage(e)) return null;
    if (occupe) return etatDe(courante, dossier);
    occupe = true;
    try {
      const choisi = await demanderDossier();
      if (choisi) {
        dossier = choisi;
        ecrireDossier();
      }
      return repondre();
    } finally {
      occupe = false;
    }
  });
  ipcMain.handle('bureau:session-oublier-dossier', (e) => {
    if (!deLaPage(e)) return null;
    dossier = null;
    ecrireDossier();
    return repondre();
  });

  // La boîte « Charger une session », ouverte dans `sessions` (ou le dossier
  // SW Blacksmith, ou les Documents) ; `null` si elle est annulée.
  async function demanderSessionACharger(): Promise<string | null> {
    if (preuve) return sessionLaPlusRecente(dossierSessions(preuve.dossier), readdirSync, (c) => statSync(c).mtimeMs);
    const depart = dossier ? dossierSessions(dossier) : app.getPath('documents');
    const t = textesBureau();
    const r = await dialog.showOpenDialog(fenetre, {
      title: t.chargerSession,
      defaultPath: existsSync(depart) ? depart : (dossier ?? app.getPath('documents')),
      filters: [{ name: t.filtreSession, extensions: ['json'] }],
      properties: ['openFile'],
    });
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  }

  // « Charger… » : le fichier choisi est lu et rendu à la page, qui le
  // valide puis confirme. Rien ne change encore.
  ipcMain.handle('bureau:session-charger', async (e): Promise<IssueChargement | null> => {
    if (!deLaPage(e)) return null;
    if (occupe) return { issue: 'annulee' };
    occupe = true;
    try {
      const chemin = await demanderSessionACharger();
      if (!chemin) return { issue: 'annulee' };
      let texte: string;
      try {
        // ⚠️ La taille d'abord : un fichier énorme choisi par erreur ne se
        // charge pas en mémoire pour rien.
        if (statSync(chemin).size > TAILLE_MAX_SESSION) return { issue: 'echec', motif: 'pas-une-session', code: null };
        texte = readFileSync(chemin, 'utf8');
      } catch (err) {
        return { issue: 'echec', motif: 'lecture', code: codeErreur(err) };
      }
      if (!texteSessionValide(texte)) return { issue: 'echec', motif: 'pas-une-session', code: null };
      lue = { chemin, texte };
      return { issue: 'lue', texte, nom: basename(chemin) };
    } finally {
      occupe = false;
    }
  });

  // La page a validé le fichier lu, et l'utilisateur a confirmé : il devient
  // la session en cours (Ctrl+S le réécrira), et il attend la page, qui
  // redémarre pour l'appliquer.
  ipcMain.handle('bureau:session-charger-confirmer', (e) => {
    if (!deLaPage(e) || !lue) return null;
    aCharger = { motif: 'session', texte: lue.texte, nom: basename(lue.chemin) };
    courante = lue.chemin;
    absente = null;
    lue = null;
    memoriser();
    return repondre();
  });

  // La page redémarrée : la session à appliquer avant son premier rendu, une
  // seule fois.
  ipcMain.handle('bureau:session-a-charger', (e) => {
    if (!deLaPage(e)) return null;
    const r = aCharger;
    aCharger = null;
    return r;
  });

  ipcMain.handle('bureau:compte-garde', (e, id: unknown) => (deLaPage(e) && idCompteValide(id) ? travaux.lire(id) !== null : null));

  // Changer de compte : le travail du compte quitté est rangé, celui du compte
  // choisi attend la page, qui redémarre. ⚠️ **Un échec d'écriture ne change
  // rien** : le travail serait perdu.
  ipcMain.handle('bureau:compte-changer', async (e, brut: unknown): Promise<IssueCompte | null> => {
    if (!deLaPage(e)) return null;
    const demande = lireDemandeCompte(brut);
    if (!demande || (demande.fichier !== null && !swex.connu(demande.fichier))) return { issue: 'echec', motif: 'pas-une-session', code: null };
    if (occupe) return { issue: 'annulee' };
    occupe = true;
    try {
      const { depart, vers, fichier, importe, communs } = demande;
      if (depart) {
        try {
          await travaux.ranger(depart.id, depart.texte);
        } catch (err) {
          return { issue: 'echec', motif: 'rangement', code: codeErreur(err) };
        }
        const chemin = courante ?? absente;
        if (chemin) parCompte[depart.id] = chemin;
        else delete parCompte[depart.id];
      }
      const texte = travaux.lire(vers.id);
      swex.suivre(fichier, texte !== null);
      aCharger = { motif: 'compte', texte, nom: vers.nom, importe, communs };
      const sienne = texte === null ? null : (parCompte[vers.id] ?? null);
      courante = sienne && existsSync(sienne) ? sienne : null;
      absente = courante ? null : sienne;
      delete parCompte[vers.id];
      memoriser();
      repondre();
      return { issue: 'pret' };
    } finally {
      occupe = false;
    }
  });

  // « Tout supprimer » : l'app repart vide, elle n'a plus de session en cours,
  // ni de travail gardé d'un autre compte, ni de connexion à Discord. Le dossier SW Blacksmith, un réglage, reste.
  ipcMain.handle('bureau:session-oublier', (e) => {
    if (!deLaPage(e)) return null;
    courante = null;
    absente = null;
    parCompte = {};
    travaux.oublier();
    memoriser();
    suivre?.oublier();
    return repondre();
  });
}
