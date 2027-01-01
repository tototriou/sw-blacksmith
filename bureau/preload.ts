// Préchargement de l'application de bureau.
//
// ⚠️ **La page n'a JAMAIS accès à Node** (`contextIsolation`, `sandbox`,
// `nodeIntegration: false`) : elle ne reçoit que cet objet figé, exposé par
// `contextBridge`. Ce qu'elle doit pouvoir demander au bureau s'ajoute ICI, une
// fonction à la fois, jamais un accès général. Côté page : src/lib/bureau.ts.

import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld(
  'swblacksmithBureau',
  Object.freeze({
    // `estBureau()` s'appuie sur la présence de cet objet.
    bureau: true,
    plateforme: process.platform,
    // Les couleurs du thème, pour habiller la fenêtre. Le
    // processus principal les vérifie avant de s'en servir.
    couleurs: (c: { fond: string; barre: string; symboles: string }) => ipcRenderer.send('bureau:couleurs', c),
    // La langue de l'app, au chargement et à chaque changement : les boîtes
    // du système que le processus principal ouvre la suivent (bureau/textes.ts).
    langue: (langue: string) => ipcRenderer.send('bureau:langue', langue),
    // Le nombre de cœurs PHYSIQUES de la machine (voir bureau/coeurs.ts), ou
    // `null` s'il n'a pas pu être lu : la recherche de runes en dérive son
    // nombre de Workers.
    coeursPhysiques: (): Promise<number | null> => ipcRenderer.invoke('bureau:coeurs-physiques'),
    // La mémoire totale de la machine, en octets (voir bureau/memoire.ts) :
    // la recherche de runes en dérive son plafond de builds.
    memoireTotale: (): Promise<number | null> => ipcRenderer.invoke('bureau:memoire-totale'),
    // La mise à jour automatique (voir bureau/miseAJour.ts) : l'état
    // courant, ses changements (rend de quoi se désabonner), « Rechercher »,
    // « Mettre à jour » et « Redémarrer ».
    miseAJour: Object.freeze({
      etat: (): Promise<{ phase: string; version: string } | null> => ipcRenderer.invoke('bureau:mise-a-jour'),
      surChangement: (rappel: (etat: { phase: string; version: string }) => void) => {
        const ecouteur = (_e: unknown, etat: { phase: string; version: string }) => rappel(etat);
        ipcRenderer.on('bureau:mise-a-jour', ecouteur);
        return () => {
          ipcRenderer.removeListener('bureau:mise-a-jour', ecouteur);
        };
      },
      rechercher: () => ipcRenderer.send('bureau:rechercher'),
      telecharger: () => ipcRenderer.send('bureau:telecharger'),
      redemarrer: () => ipcRenderer.send('bureau:redemarrer'),
    }),
    // Le dossier SW Exporter (voir bureau/swex.ts) : le réglage et ses
    // changements, les choix (dossier par la boîte du système, invocateur
    // parmi les exports trouvés), les exports donnés à la page, et ses
    // réponses — prête, export appliqué.
    swex: Object.freeze({
      etat: () => ipcRenderer.invoke('bureau:swex-etat'),
      choisirDossier: () => ipcRenderer.invoke('bureau:swex-choisir-dossier'),
      choisirInvocateur: (fichier: string) => ipcRenderer.invoke('bureau:swex-choisir-invocateur', fichier),
      aucunInvocateur: () => ipcRenderer.invoke('bureau:swex-aucun-invocateur'),
      oublier: () => ipcRenderer.invoke('bureau:swex-oublier'),
      surEtat: (rappel: (etat: unknown) => void) => {
        const ecouteur = (_e: unknown, etat: unknown) => rappel(etat);
        ipcRenderer.on('bureau:swex-etat', ecouteur);
        return () => {
          ipcRenderer.removeListener('bureau:swex-etat', ecouteur);
        };
      },
      surExport: (rappel: (exp: unknown) => void) => {
        const ecouteur = (_e: unknown, exp: unknown) => rappel(exp);
        ipcRenderer.on('bureau:swex-export', ecouteur);
        return () => {
          ipcRenderer.removeListener('bureau:swex-export', ecouteur);
        };
      },
      pret: (pageIncomplete: boolean, pageSansDimension: boolean) =>
        ipcRenderer.send('bureau:swex-pret', pageIncomplete, pageSansDimension),
      lu: (modifie: number) => ipcRenderer.send('bureau:swex-lu', modifie),
      // L'arène dimensionnelle, tenue par le plugin SWEX (dimension.json).
      surDimension: (rappel: (dim: unknown) => void) => {
        const ecouteur = (_e: unknown, dim: unknown) => rappel(dim);
        ipcRenderer.on('bureau:swex-dimension', ecouteur);
        return () => {
          ipcRenderer.removeListener('bureau:swex-dimension', ecouteur);
        };
      },
      dimensionLue: (cle: number) => ipcRenderer.send('bureau:swex-dimension-lue', cle),
      // Les équipes du jeu changées pendant la partie (fichier live du plugin).
      surEquipes: (rappel: (equipes: unknown) => void) => {
        const ecouteur = (_e: unknown, equipes: unknown) => rappel(equipes);
        ipcRenderer.on('bureau:swex-equipes', ecouteur);
        return () => {
          ipcRenderer.removeListener('bureau:swex-equipes', ecouteur);
        };
      },
      equipesLues: (cle: string) => ipcRenderer.send('bureau:swex-equipes-lues', cle),
      // Les marqueurs de runes changés depuis la connexion au jeu.
      surMarqueurs: (rappel: (marqueurs: unknown) => void) => {
        const ecouteur = (_e: unknown, marqueurs: unknown) => rappel(marqueurs);
        ipcRenderer.on('bureau:swex-marqueurs', ecouteur);
        return () => {
          ipcRenderer.removeListener('bureau:swex-marqueurs', ecouteur);
        };
      },
      // Le direct : le fichier live du plugin, ligne à ligne, l'interrupteur,
      // et « Mettre à jour ».
      etatDirect: () => ipcRenderer.invoke('bureau:swex-direct-etat'),
      activerDirect: (oui: boolean) => ipcRenderer.invoke('bureau:swex-direct-activer', oui),
      surEtatDirect: (rappel: (etat: unknown) => void) => {
        const ecouteur = (_e: unknown, etat: unknown) => rappel(etat);
        ipcRenderer.on('bureau:swex-direct-etat', ecouteur);
        return () => {
          ipcRenderer.removeListener('bureau:swex-direct-etat', ecouteur);
        };
      },
      surLignesDirect: (rappel: (lignes: unknown) => void) => {
        const ecouteur = (_e: unknown, lignes: unknown) => rappel(lignes);
        ipcRenderer.on('bureau:swex-direct-lignes', ecouteur);
        return () => {
          ipcRenderer.removeListener('bureau:swex-direct-lignes', ecouteur);
        };
      },
      mettreAJour: () => ipcRenderer.invoke('bureau:swex-mettre-a-jour'),
      // Les sièges, tirés des fichiers de guilde du plugin, et leur
      // changement (une ligne ajoutée, une session archivée).
      sieges: () => ipcRenderer.invoke('bureau:swex-sieges'),
      surSiegesChanges: (rappel: () => void) => {
        const ecouteur = () => rappel();
        ipcRenderer.on('bureau:swex-sieges-changes', ecouteur);
        return () => {
          ipcRenderer.removeListener('bureau:swex-sieges-changes', ecouteur);
        };
      },
      // L'historique du compte, tiré de l'archive du plugin : la liste des
      // états, un état, et leur changement (une connexion archivée).
      historique: () => ipcRenderer.invoke('bureau:swex-historique'),
      etatHistorique: (cle: string) => ipcRenderer.invoke('bureau:swex-historique-etat', cle),
      surHistoriqueChange: (rappel: () => void) => {
        const ecouteur = () => rappel();
        ipcRenderer.on('bureau:swex-historique-change', ecouteur);
        return () => {
          ipcRenderer.removeListener('bureau:swex-historique-change', ecouteur);
        };
      },
    }),
    // La session en cours (voir bureau/session.ts) : son état et ses
    // changements, « Garder mes données » redit à chaque changement,
    // « Sauvegarder », « Sauvegarder sous… », « Charger… » (choisir, confirmer,
    // puis la reprise au redémarrage), le dossier SW Blacksmith
    // (« Choisir… », « Retirer ») et l'oubli de « Tout supprimer ».
    session: Object.freeze({
      etat: () => ipcRenderer.invoke('bureau:session-etat'),
      surEtat: (rappel: (etat: unknown) => void) => {
        const ecouteur = (_e: unknown, etat: unknown) => rappel(etat);
        ipcRenderer.on('bureau:session-etat', ecouteur);
        return () => {
          ipcRenderer.removeListener('bureau:session-etat', ecouteur);
        };
      },
      retenir: (oui: boolean) => ipcRenderer.invoke('bureau:session-retenir', oui),
      sauvegarder: (texte: string, nomPropose: string) => ipcRenderer.invoke('bureau:session-sauvegarder', texte, nomPropose),
      sauvegarderSous: (texte: string, nomPropose: string) => ipcRenderer.invoke('bureau:session-sauvegarder-sous', texte, nomPropose),
      charger: () => ipcRenderer.invoke('bureau:session-charger'),
      confirmerChargement: () => ipcRenderer.invoke('bureau:session-charger-confirmer'),
      aCharger: () => ipcRenderer.invoke('bureau:session-a-charger'),
      // Changer de compte : ranger le travail de celui qu'on quitte, préparer
      // celui du compte choisi pour le redémarrage (`aCharger`).
      compteGarde: (id: string) => ipcRenderer.invoke('bureau:compte-garde', id),
      changerCompte: (demande: unknown) => ipcRenderer.invoke('bureau:compte-changer', demande),
      choisirDossier: () => ipcRenderer.invoke('bureau:session-choisir-dossier'),
      oublierDossier: () => ipcRenderer.invoke('bureau:session-oublier-dossier'),
      oublier: () => ipcRenderer.invoke('bureau:session-oublier'),
    }),
    // La connexion à Discord (voir bureau/discord.ts) : la session reste dans
    // le processus principal ; la page demande une route autorisée et reçoit
    // le statut et le corps de la réponse.
    discord: Object.freeze({
      etat: () => ipcRenderer.invoke('bureau:discord-etat'),
      connecter: () => ipcRenderer.invoke('bureau:discord-connecter'),
      inviter: () => ipcRenderer.invoke('bureau:discord-inviter'),
      annuler: () => ipcRenderer.invoke('bureau:discord-annuler'),
      code: (code: string) => ipcRenderer.invoke('bureau:discord-code', code),
      appeler: (chemin: string, methode: string, corps?: string) => ipcRenderer.invoke('bureau:discord-appeler', chemin, methode, corps),
    }),
  })
);
