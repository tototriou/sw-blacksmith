// La forme STOCKÉE des recommandations (`localStorage`). Une recommandation
// liée à un salon garde la dernière version reçue (`lien.base`), qui est, tant
// qu'on ne l'a pas modifiée, le même contenu une seconde fois : elle ne s'écrit
// alors pas, un repère (`identique`) dit de la reprendre de la recommandation.
// Calcul pur, testé (tests/reco-stockage.test.ts) ; la fiche :
// docs/02-app/siege/feat-recommandations/persistance-et-partage.md.

import type { Reco, RecoPayload, RecoState } from '../types';

const CHAMPS = ['name', 'author', 'note', 'decks', 'source', 'contributeurs'] as const satisfies readonly (keyof RecoPayload)[];

type Objet = Record<string, unknown>;
const estObjet = (v: unknown): v is Objet => !!v && typeof v === 'object';

function memeValeur(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!estObjet(a) || !estObjet(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const cles = Object.keys(a);
  return cles.length === Object.keys(b).length && cles.every((k) => k in b && memeValeur(a[k], b[k]));
}

// ⚠️ Le contenu EXACT, auteur et contributeurs compris, pas l'empreinte
// d'`estModifiee` : elle ignore des différences que la relecture perdrait.
const memeContenu = (a: RecoPayload, b: RecoPayload) => CHAMPS.every((c) => memeValeur(a[c], b[c]));

function compacter(r: Reco): unknown {
  if (!r.lien || !memeContenu(r, r.lien.base.reco)) return r;
  const { messageId, date } = r.lien.base;
  return { ...r, lien: { ...r.lien, base: { messageId, date, identique: true } } };
}

export const ecrireRecos = (state: RecoState): string => JSON.stringify({ recos: state.recos.map(compacter) });

// Le lien d'une recommandation stockée, sa base complétée. Une base écrite
// entière (modifiée, ou enregistrée avant cette forme) se rend telle quelle.
export function lienComplet(brut: unknown): unknown {
  const lien = estObjet(brut) ? brut.lien : undefined;
  if (!estObjet(brut) || !estObjet(lien) || !estObjet(lien.base) || lien.base.identique !== true) return lien;
  const { messageId, date } = lien.base;
  const reco = Object.fromEntries(CHAMPS.filter((c) => c in brut).map((c) => [c, brut[c]]));
  return { ...lien, base: { messageId, date, reco } };
}

// La même valeur, toutes bases écrites : la forme qui voyage dans une
// sauvegarde de session. ⚠️ Une version de l'app qui ne connaît pas
// `identique` y perdrait le lien au salon. Illisible, rendue telle quelle.
export function recosCompletes(texte: string): string {
  try {
    const etat = JSON.parse(texte) as { recos?: unknown };
    if (!Array.isArray(etat?.recos)) return texte;
    return JSON.stringify({ ...etat, recos: etat.recos.map((r) => (estObjet(r) && r.lien ? { ...r, lien: lienComplet(r) } : r)) });
  } catch {
    return texte;
  }
}
