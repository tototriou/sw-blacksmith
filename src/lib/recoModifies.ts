// « Modifié » : les decks d'une recommandation liée à un salon Discord qui
// diffèrent de la dernière version reçue — ce que j'ai changé ou ajouté et
// qui n'est pas encore publié. Calcul pur ;
// docs/02-app/siege/feat-recommandations/interactions.md, « Modifiés ».
//
// ⚠️ **Calculé, jamais stocké** : la même comparaison que l'état « modifiée »
// d'une recommandation (`estModifiee`, recoDiscord.ts), deck par deck, sous la
// forme normalisée de l'export (`empreinteDeck`). Publier, c'est poser une
// nouvelle version de référence : le tag part de lui-même.
//
// Un deck est modifié quand aucun deck de la version reçue n'a la même
// empreinte — l'ordre ne compte pas, deux decks identiques comptent deux fois.
// Un deck sans monstre n'est jamais publié : jamais modifié.
// Une recommandation de l'appareil (sans salon) n'a pas de version de
// référence : rien n'y est « modifié ».

import type { Reco, RecoCounter, RecoDeck } from '../types';
import { empreinteDeck } from './recoShare';
import type { DeckHit, RecoHit } from './recoSearch';

// La clé collante du filtre de la page Recommandations : la fenêtre d'ajout
// des statistiques l'allume avant d'y mener (AjoutOffenseReco.tsx).
export const CLE_FILTRE_MODIFIES = 'recos.modifies';

const VIDE: ReadonlySet<number> = new Set();

// Ce qui est modifié dans une recommandation : ses decks, et dans chacun les
// défenses visées modifiées — ⚠️ **par paire offense × défense** (décision de
// l'utilisateur : ajouter une défense au « fort contre » allumait toutes les
// défenses du deck).
//  - Le NIVEAU DU DECK (ses monstres, son runage de base, ses consignes) a changé :
//    toutes ses défenses sont modifiées — elles héritent de ce runage.
//  - Sinon, seules les défenses qui n'existent pas à l'identique dans la version
//    reçue (ajoutée, note, fiabilité ou ajustements changés). Une défense retirée
//    laisse le deck modifié, sans défense à montrer.
export interface Modifications {
  decks: ReadonlySet<number>;
  defenses: ReadonlyMap<number, ReadonlySet<number>>;
}
const AUCUNE: Modifications = { decks: VIDE, defenses: new Map() };

// ⚠️ **Une fois par version de la recommandation** : la page, la vue Défenses
// et chaque carte le demandent, et une empreinte encode tout le deck. Une
// recommandation modifiée est un NOUVEL objet (useSiegeRecos.ts) : le cache par
// identité ne sert jamais un résultat périmé.
const cache = new WeakMap<Reco, Modifications>();

export function modificationsDe(reco: Reco): Modifications {
  const deja = cache.get(reco);
  if (deja) return deja;
  const res = calculer(reco);
  cache.set(reco, res);
  return res;
}

// Les index des decks modifiés d'une recommandation.
export const decksModifies = (reco: Reco): ReadonlySet<number> => modificationsDe(reco).decks;
// Les défenses visées modifiées d'un deck.
export const defensesModifiees = (reco: Reco, deckIndex: number): ReadonlySet<number> => modificationsDe(reco).defenses.get(deckIndex) ?? VIDE;

const avecMonstre = (d: RecoDeck) => d.slots.some((s) => s.com2usId != null);
// Le deck sans ses défenses : ses monstres, son runage de base, ses consignes.
const niveauDeck = (d: RecoDeck) => empreinteDeck({ ...d, counters: [] });
// Une défense dans son deck : seule, avec le runage de base dont elle hérite.
const paire = (d: RecoDeck, c: RecoCounter) => empreinteDeck({ ...d, counters: [c] });

// Un multi-ensemble : deux éléments identiques comptent deux fois.
function compteur(cles: string[]) {
  const n = new Map<string, number>();
  for (const c of cles) n.set(c, (n.get(c) ?? 0) + 1);
  return { prendre: (c: string) => { const k = n.get(c) ?? 0; if (k > 0) n.set(c, k - 1); return k > 0; } };
}

function calculer(reco: Reco): Modifications {
  const base = reco.lien?.base.reco;
  if (!base) return AUCUNE;
  const publies = base.decks.filter(avecMonstre);
  // D'abord les decks restés identiques : ils prennent leur pendant publié.
  const entiers = compteur(publies.map(empreinteDeck));
  const modifies = reco.decks.flatMap((d, i) => (avecMonstre(d) && !entiers.prendre(empreinteDeck(d)) ? [i] : []));
  // Puis chaque deck modifié cherche, parmi les publiés restants, celui de même
  // niveau de deck : s'il existe, seules ses défenses ont changé.
  const restants = [...publies];
  for (const i of reco.decks.keys()) {
    if (modifies.includes(i)) continue;
    const k = restants.findIndex((p) => empreinteDeck(p) === empreinteDeck(reco.decks[i]));
    if (k >= 0) restants.splice(k, 1);
  }
  const defenses = new Map<number, ReadonlySet<number>>();
  for (const i of modifies) {
    const d = reco.decks[i];
    const k = restants.findIndex((p) => niveauDeck(p) === niveauDeck(d));
    if (k < 0) {
      defenses.set(i, new Set(d.counters.keys()));
      continue;
    }
    const [publie] = restants.splice(k, 1);
    const publiees = compteur(publie.counters.map((c) => paire(publie, c)));
    defenses.set(i, new Set(d.counters.flatMap((c, ci) => (publiees.prendre(paire(d, c)) ? [] : [ci]))));
  }
  return { decks: new Set(modifies), defenses };
}

// Les decks modifiés de ces recommandations, au format d'une recherche : la
// page s'en sert comme d'un résultat. Dans la vue Défenses, seules leurs
// défenses MODIFIÉES passent ; aucune n'est surlignée.
export function hitsModifies(recos: readonly Reco[]): RecoHit[] {
  const hits: RecoHit[] = [];
  for (const reco of recos) {
    const decks: DeckHit[] = [...decksModifies(reco)].map((deckIndex) => ({
      deckIndex,
      slots: [],
      counters: [...defensesModifiees(reco, deckIndex)],
      filtre: true as const,
    }));
    if (decks.length) hits.push({ reco, decks, enOffense: true, enDefense: decks.some((d) => d.counters.length > 0) });
  }
  return hits;
}

// Combien de decks modifiés.
export const compteModifies = (recos: readonly Reco[]): number => recos.reduce((n, r) => n + decksModifies(r).size, 0);

// Une recherche ET le filtre : les decks retenus par les deux, avec les
// positions de la recherche (son surlignage). `null` : ni l'un ni l'autre.
export function croiserHits(recherche: RecoHit[] | null, filtre: RecoHit[] | null): RecoHit[] | null {
  if (!recherche || !filtre) return recherche ?? filtre;
  const parReco = new Map(filtre.map((h) => [h.reco.id, new Set(h.decks.map((d) => d.deckIndex))]));
  return recherche.flatMap((h) => {
    const gardes = parReco.get(h.reco.id);
    const decks = gardes ? h.decks.filter((d) => gardes.has(d.deckIndex)) : [];
    return decks.length ? [{ ...h, decks }] : [];
  });
}
