/// <reference lib="webworker" />
// Le Worker de l'Optimizer de donjon : la recherche des builds de l'équipe, ou
// la seule simulation de l'équipement porté, hors du fil de l'interface. La
// recherche de runes de l'Optimizer y tourne sur ce seul fil (`meilleursBuilds`,
// src/lib/donjon/recherche.ts) : l'arrêt se fait en terminant le Worker.
import { jugerEquipe, rechercherEquipe, type EntreeRecherche, type EquipeJugee, type EtapeRecherche, type ResultatRecherche } from '../lib/donjon/recherche';

export type DemandeDonjon = { type: 'chercher'; entree: EntreeRecherche } | { type: 'simuler'; entree: EntreeRecherche };

export type ReponseDonjon =
  | { type: 'etape'; etape: EtapeRecherche }
  /** `recherche` : `null` pour une simple simulation de l'équipement porté. */
  | { type: 'resultat'; recherche: ResultatRecherche | null; equipe: EquipeJugee }
  | { type: 'erreur'; message: string };

const envoyer = (reponse: ReponseDonjon) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(reponse);

self.onmessage = (e: MessageEvent<DemandeDonjon>) => {
  try {
    const { entree } = e.data;
    if (e.data.type === 'simuler') {
      envoyer({ type: 'resultat', recherche: null, equipe: jugerEquipe(entree) });
      return;
    }
    const gen = rechercherEquipe(entree);
    let etape = gen.next();
    while (!etape.done) {
      envoyer({ type: 'etape', etape: etape.value });
      etape = gen.next();
    }
    envoyer({ type: 'resultat', recherche: etape.value, equipe: jugerEquipe(entree, etape.value.builds) });
  } catch (erreur) {
    envoyer({ type: 'erreur', message: erreur instanceof Error ? erreur.message : String(erreur) });
  }
};
