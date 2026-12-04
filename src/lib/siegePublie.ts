// Un siège publié sur Discord (docs/02-app/siege/statistiques.md § « Les sièges
// sur Discord ») : le fichier qu'un membre au plugin SWEX publie, et ce qu'un
// membre sans plugin en relit pour avoir la même page.
//
// ⚠️ **Un fichier par siège**, carte comprise : 120 à 360 Ko mesurés sur des
// sièges réels. Tous les sièges d'une saison dans un seul fichier, ou une seule
// réponse du service, approcheraient les 4,5 Mo d'une requête Vercel.
// ⚠️ **Relu avec méfiance** : un fichier qui n'a pas exactement la forme
// attendue est écarté en entier, jamais réparé ; seuls les champs connus sont
// recopiés.

import { formatExport, formatReconnu } from './formatsExport';
import type { EtatDirect, HistoriqueSiege } from './siegeDirect';
import type { RelevesSiege, SaisonSiege, SiegeReleve } from './siegeStatistiques';

export const NOM_FORMAT_SIEGE = 'siege';
export const VERSION_FICHIER_SIEGE = 1;
// La taille au-delà de laquelle un fichier n'est ni publié ni relu (celle d'une
// recommandation) : dix fois le plus gros siège relevé.
export const TAILLE_MAX_SIEGE = 3.5 * 1024 * 1024;

export interface FichierSiege {
  format: string;
  version: number;
  // La guilde du publieur ; les lecteurs sont de la même (le salon est le sien).
  maGuilde: number | null;
  siege: SiegeReleve;
  // La saison et les membres de la guilde tels que le publieur les avait vus.
  saison: SaisonSiege | null;
  membres: { t: number; ids: number[] } | null;
}

// Le fichier d'un siège des relevés. ⚠️ Sans `moi` : le lecteur n'est pas le
// publieur.
export function fichierDuSiege(releves: RelevesSiege, siege: SiegeReleve): FichierSiege {
  return {
    format: formatExport(NOM_FORMAT_SIEGE),
    version: VERSION_FICHIER_SIEGE,
    maGuilde: releves.maGuilde,
    siege,
    saison: releves.saison,
    membres: releves.membres,
  };
}

// ── La relecture ────────────────────────────────────────────────────────

class Invalide extends Error {}
type Lecteur<T> = (v: unknown) => T;

// Des bornes larges : un siège relevé compte 724 combats et quelques milliers
// d'entrées d'historique. Elles ne servent qu'à refuser l'absurde.
const LISTE_MAX = 100_000;
const NOM_MAX = 100;
const MESSAGE_MAX = 500;

const echec = (): never => {
  throw new Invalide();
};
const nombre: Lecteur<number> = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : echec());
const entier: Lecteur<number> = (v) => (Number.isSafeInteger(v) ? (v as number) : echec());
const booleen: Lecteur<boolean> = (v) => (typeof v === 'boolean' ? v : echec());
const texte =
  (max: number): Lecteur<string> =>
  (v) =>
    typeof v === 'string' && v.length <= max ? v : echec();
const ouNull =
  <T>(l: Lecteur<T>): Lecteur<T | null> =>
  (v) =>
    v === null ? null : l(v);
const liste =
  <T>(l: Lecteur<T>, max = LISTE_MAX): Lecteur<T[]> =>
  (v) =>
    Array.isArray(v) && v.length <= max ? v.map(l) : echec();
const parmi =
  <T extends number>(...valeurs: T[]): Lecteur<T> =>
  (v) =>
    valeurs.includes(v as T) ? (v as T) : echec();
// Un objet : chaque champ déclaré lu par son lecteur ; les autres ignorés.
const objet =
  <T>(champs: { [K in keyof T]: Lecteur<T[K]> }): Lecteur<T> =>
  (v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) echec();
    const o = v as Record<string, unknown>;
    const out = {} as T;
    for (const cle of Object.keys(champs) as (keyof T)[]) out[cle] = champs[cle](o[cle as string]);
    return out;
  };
const paire: Lecteur<[number, number]> = (v) => (Array.isArray(v) && v.length === 2 ? [nombre(v[0]), nombre(v[1])] : echec());
const entiers = liste(entier);
const messages = liste(objet({ texte: texte(MESSAGE_MAX), auteur: ouNull(entier) }), 100);

const lireDirect: Lecteur<EtatDirect> = objet<EtatDirect>({
  t: nombre,
  scoreMax: ouNull(nombre),
  pause: ouNull(objet({ debut: nombre, fin: nombre })),
  guildes: liste(objet({ guilde: entier, score: nombre, parMinute: nombre, a: nombre })),
  tours: liste(
    objet({ base: entier, type: entier, guilde: entier, ouvre: nombre, atteignable: booleen, tag: ouNull(entier), croix: booleen, messages, decks: entiers })
  ),
  combats: liste(objet({ deck: entier, base: entier, enCours: booleen, attaquant: entier, t: nombre })),
  marques: liste(objet({ deck: entier, joueurs: entiers })),
});

const pointScore = objet({ t: nombre, score: nombre, parMinute: nombre, a: nombre });
const lireHistorique: Lecteur<HistoriqueSiege> = objet<HistoriqueSiege>({
  scores: liste(objet({ guilde: entier, points: liste(pointScore) })),
  tours: liste(objet({ base: entier, type: entier, etats: liste(objet({ t: nombre, guilde: entier, ouvre: nombre, decks: entiers })) })),
  abattues: liste(objet({ deck: entier, base: entier, attaquant: entier, t: nombre })),
  prises: liste(objet({ t: nombre, base: entier, guilde: entier, de: entier })),
  vues: liste(
    objet({
      t: nombre,
      atteignables: entiers,
      reperes: liste(objet({ base: entier, tag: ouNull(entier), croix: booleen, messages })),
    })
  ),
  enCours: liste(objet({ deck: entier, base: entier, attaquant: entier, t: nombre, de: nombre, a: ouNull(nombre) })),
  marques: liste(objet({ deck: entier, joueur: entier, de: nombre, a: ouNull(nombre) })),
  lues: liste(paire),
});

const parJoueur = liste(objet({ joueur: entier, n: nombre }));

const lireSiege: Lecteur<SiegeReleve> = objet<SiegeReleve>({
  siegeId: entier,
  matchId: entier,
  debut: ouNull(nombre),
  fin: ouNull(nombre),
  vu: ouNull(nombre),
  guildes: liste(
    objet({
      id: entier,
      nom: texte(NOM_MAX),
      position: ouNull(entier),
      rang: ouNull(entier),
      score: ouNull(nombre),
      membres: ouNull(nombre),
      attaques: ouNull(nombre),
      monstresUtilises: ouNull(nombre),
      mienne: booleen,
    }),
    3
  ),
  joueurs: liste(objet({ id: entier, nom: texte(NOM_MAX), guilde: entier }), 200),
  attaques: liste(
    objet({
      t: nombre,
      attaquant: entier,
      guildeAttaquante: entier,
      defenseur: entier,
      guildeDefense: entier,
      victoire: ouNull(booleen),
      base: ouNull(entier),
      monstres: ouNull(objet({ attaque: liste(entier, 3), defense: liste(entier, 3) })),
      points: ouNull(nombre),
      tour: ouNull(parmi<4 | 5>(4, 5)),
    })
  ),
  defenses: liste(
    objet({
      deck: entier,
      joueur: entier,
      guilde: ouNull(entier),
      bases: entiers,
      victoires: nombre,
      nuls: nombre,
      defaites: nombre,
      monstres: ouNull(liste(entier, 3)),
    })
  ),
  monstresUtilises: parJoueur,
  attendues: parJoueur,
  resultat: ouNull(objet({ rang: entier, nbGuildes: ouNull(entier), score: ouNull(nombre), variation: ouNull(nombre) })),
  sources: objet({ carte: booleen, resume: booleen, journaux: entier, defenses: booleen }),
  direct: ouNull(lireDirect),
  historique: ouNull(lireHistorique),
});

const bilanSaison = objet({
  numero: ouNull(entier),
  classement: ouNull(entier),
  nbGuildes: ouNull(entier),
  score: ouNull(nombre),
  victoires: nombre,
  nuls: nombre,
  defaites: nombre,
  tauxVictoire: ouNull(nombre),
});

const lireFichier: Lecteur<FichierSiege> = (v) => {
  const f = objet<FichierSiege>({
    format: texte(100),
    version: entier,
    maGuilde: ouNull(entier),
    siege: lireSiege,
    saison: ouNull(objet<SaisonSiege>({ t: ouNull(nombre), courante: ouNull(bilanSaison), precedente: ouNull(bilanSaison), meilleure: ouNull(bilanSaison) })),
    membres: ouNull(objet({ t: nombre, ids: entiers })),
  })(v);
  return formatReconnu(f.format, NOM_FORMAT_SIEGE) && f.version === VERSION_FICHIER_SIEGE ? f : echec();
};

// Le fichier d'un siège, depuis son texte ou son JSON déjà lu ; `null` s'il
// n'a pas exactement la forme attendue (illisible, autre format, version
// inconnue, champ manquant ou de mauvais type, liste ou texte hors bornes).
export function lireFichierSiege(brut: unknown): FichierSiege | null {
  try {
    if (typeof brut === 'string') {
      if (brut.length > TAILLE_MAX_SIEGE) return null;
      brut = JSON.parse(brut);
    }
    return lireFichier(brut);
  } catch {
    return null;
  }
}

// ── La complétude ───────────────────────────────────────────────────────

// Ce qui fait qu'un relevé d'un siège est plus complet qu'un autre (décision
// de l'utilisateur : le plus complet l'emporte, pas le dernier publié), dans
// l'ordre : les combats, les combats aux monstres connus, le temps de carte
// suivi (en secondes). À égalité, c'est l'appelant qui départage (le plus
// récent publié).
export interface Completude {
  combats: number;
  connus: number;
  suivi: number;
}

export function completude(s: SiegeReleve): Completude {
  return {
    combats: s.attaques.length,
    connus: s.attaques.filter((a) => a.monstres !== null).length,
    suivi: (s.historique?.lues ?? []).reduce((n, [de, a]) => n + Math.max(0, a - de), 0),
  };
}

// Positif si `a` est plus complet que `b`, négatif s'il l'est moins, 0 à égalité.
export const comparerCompletude = (a: Completude, b: Completude): number => a.combats - b.combats || a.connus - b.connus || a.suivi - b.suivi;

// Ce que fera la publication d'un siège, dit d'avance d'après ce que le salon
// porte déjà de lui (`publie` : le siège retenu du salon pour ce match, ou rien) :
// le poster, le compléter (il remplace un relevé moins complet), ou rien (le
// salon en a un au moins aussi complet : le service le refuserait).
export type EtatPublication = 'nouveau' | 'plus-complet' | 'deja';
export function etatDePublication(s: SiegeReleve, publie: { completude: Completude } | null | undefined): EtatPublication {
  if (!publie) return 'nouveau';
  return comparerCompletude(completude(s), publie.completude) > 0 ? 'plus-complet' : 'deja';
}

// ── L'assemblage ────────────────────────────────────────────────────────

// « Moi » pour qui lit les sièges d'un salon : l'invocateur de son compte
// importé, retrouvé par son nom parmi les joueurs de la guilde (le nom
// d'invocateur est unique sur un serveur du jeu). 0 : personne — aucune ligne
// marquée.
export function moiParNom(fichiers: FichierSiege[], nom: string | null): number {
  const cherche = nom?.trim();
  if (!cherche) return 0;
  for (const f of fichiers)
    for (const j of f.siege.joueurs) if (j.nom.trim() === cherche && (f.maGuilde === null || j.guilde === f.maGuilde)) return j.id;
  return 0;
}

// Les relevés d'un salon, pour la page : un siège par match (le plus complet ;
// à égalité, le premier donné — l'appelant met le plus récent publié en tête),
// du plus récent au plus ancien comme les relevés du plugin ; la saison et les
// membres les plus récemment vus ; ma guilde, celle du siège le plus récent.
// `moi` : le lecteur (l'invocateur de son compte importé), choisi par l'appelant.
export function assemblerReleves(fichiers: FichierSiege[], moi: number): RelevesSiege {
  const parMatch = new Map<number, FichierSiege>();
  for (const f of fichiers) {
    const deja = parMatch.get(f.siege.matchId);
    if (!deja || comparerCompletude(completude(f.siege), completude(deja.siege)) > 0) parMatch.set(f.siege.matchId, f);
  }
  const retenus = [...parMatch.values()].sort((x, y) => (y.siege.debut ?? y.siege.vu ?? 0) - (x.siege.debut ?? x.siege.vu ?? 0));
  const plusRecent = <T extends { t: number | null }>(valeurs: (T | null)[]): T | null =>
    valeurs.reduce<T | null>((m, v) => (v && (!m || (v.t ?? 0) > (m.t ?? 0)) ? v : m), null);
  return {
    moi,
    maGuilde: retenus[0]?.maGuilde ?? null,
    sieges: retenus.map((f) => f.siege),
    saison: plusRecent(retenus.map((f) => f.saison)),
    membres: plusRecent(retenus.map((f) => f.membres)),
  };
}
