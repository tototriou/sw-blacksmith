// Une session posée AVANT le premier rendu (application de bureau) : celle que
// « Charger… » a choisie, ou le travail du compte vers lequel on change. Voir
// docs/02-app/transverse/feat-sauvegarde-session.md, « Charger », et
// feat-travail-par-compte.md.
//
// ⚠️ **Au redémarrage, pas à chaud.** La page se relance ; main.tsx demande au
// bureau ce qui l'attend, l'applique ici, PUIS importe l'app. Chaque écran lit
// alors son état comme à un lancement ordinaire — certains réglages se lisent
// au chargement de leur module (thème, langue, mesure…), avant tout rendu : les
// recoller un par un, à chaud, aurait été fragile.
//
// ⚠️ **Le travail suit « Garder mes données »** (`ecrireDepuisSession`) :
// accepté, il est écrit sur le disque ; refusé, il ne vit qu'en mémoire, où
// les hooks le relisent (`lireTravail`). Le compte et « Mes équipes » de même :
// écrits dans IndexedDB si la conservation est acceptée, et relus depuis
// `sessionChargee()` sinon.

import { ecrireDepuisSession, persistenceEnabled } from '../hooks/usePersistence';
import { amorcerMemoire } from '../hooks/useStickyState';
import { clearAccount, saveAccount, type StoredAccount } from './accountStore';
import type { EquipeEnregistree } from './equipesEnregistrees';
import { remplacerEquipes } from './equipesStore';
import { CLES_COMMUNES, CLES_COMPTE, CLES_SESSION, type AvertissementSession, type Session } from './session';

export interface SessionChargee {
  // D'où elle vient : un fichier, ou le compte vers lequel on change.
  // `repris` : ce compte avait un travail gardé. `importe` : le fichier importé
  // à la main, à appliquer une fois les monstres chargés.
  origine: { motif: 'session' } | { motif: 'compte'; repris: boolean; importe: string | null };
  // Le nom du fichier, ou de l'invocateur, pour l'annoncer.
  nom: string | null;
  compte: StoredAccount | null;
  // `null` : « Mes équipes » ne change pas (un fichier d'avant ce champ).
  equipes: EquipeEnregistree[] | null;
  // La photo de l'Optimizer, rejouée par App.tsx une fois l'écran monté
  // (`restaurerOptimizer`).
  optimizer: Record<string, unknown> | null;
  avertissements: AvertissementSession[];
}

let chargee: SessionChargee | null = null;

// La session appliquée à ce démarrage, ou `null` (lancement ordinaire).
export const sessionChargee = (): SessionChargee | null => chargee;

// TOUTES les clés demandées : une clé absente de la session efface la valeur
// d'avant, sinon un ancien travail survivrait au chargement.
async function poser(
  session: Pick<Session, 'stockage' | 'compte' | 'outils'>,
  equipes: EquipeEnregistree[] | null,
  cles: readonly (typeof CLES_SESSION)[number][]
) {
  for (const cle of cles) ecrireDepuisSession(cle, session.stockage[cle] ?? null);
  amorcerMemoire(session.outils.memoire);
  if (!persistenceEnabled()) return;
  if (session.compte) await saveAccount(session.compte);
  else await clearAccount();
  if (equipes) await remplacerEquipes(equipes);
}

export async function appliquerSession(session: Session, nom: string, avertissements: AvertissementSession[]): Promise<void> {
  // Un fichier écrit avant « Mes équipes » se relit sans équipe : il ne dit pas
  // qu'il n'y en avait aucune, celles qui sont là restent.
  const equipes = session.equipes.length ? session.equipes : null;
  await poser(session, equipes, CLES_SESSION);
  chargee = { origine: { motif: 'session' }, nom, compte: session.compte, equipes, optimizer: session.outils.optimizer, avertissements };
}

// Le travail du compte vers lequel on change ; `null` : il n'en a pas, l'app
// repart vide. Les réglages et ce qui est commun aux comptes ne bougent pas.
export async function appliquerTravailDuCompte(
  session: Session | null,
  nom: string | null,
  importe: string | null,
  avertissements: AvertissementSession[],
  communs: string | null
): Promise<void> {
  // ⚠️ Conservation refusée, recommandations et monstres personnalisés ne
  // vivaient que dans la mémoire de la page d'avant : on les repose.
  const valeurs = (communs === null ? {} : JSON.parse(communs)) as Partial<Record<string, string | null>>;
  for (const cle of CLES_COMMUNES) if (typeof valeurs[cle] === 'string') ecrireDepuisSession(cle, valeurs[cle]);
  const equipes = session?.equipes ?? [];
  await poser(session ?? { stockage: {}, compte: null, outils: { memoire: {}, optimizer: null } }, equipes, CLES_COMPTE);
  chargee = {
    origine: { motif: 'compte', repris: session !== null, importe },
    nom,
    compte: session?.compte ?? null,
    equipes,
    optimizer: session?.outils.optimizer ?? null,
    avertissements,
  };
}
