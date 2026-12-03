// Le compte rendu d'un siège : une synthèse par membre, une note par attaque
// (docs/02-app/siege/statistiques.md § « Le compte rendu d'un membre »).
//
// ⚠️ **N'importe qui écrit** (décision de l'utilisateur) : un officier pour un
// membre, un membre pour lui-même. Les notes restent sur l'appareil de qui les
// écrit ; Discord décide ensuite où il peut les publier.

import type { CompteRenduEnvoye } from './discordClient';
import { attaquesDuJoueur, type AttaqueSiege, type SiegeReleve } from './siegeStatistiques';

// Les longueurs : une note se lit sous l'image de son attaque, la synthèse en
// tête du compte rendu.
export const NOTE_MAX = 1000;
export const SYNTHESE_MAX = 1500;

// La dernière publication sur Discord : où, quand, et le lien du premier message.
export interface PublicationCompteRendu {
  date: number;
  salon: string;
  lien: string;
}

export interface CompteRenduJoueur {
  synthese: string;
  // Par attaque (`cleAttaque`).
  notes: Record<string, string>;
  publie?: PublicationCompteRendu;
}
// Par siège (`matchId`), puis par joueur (`wizard_id`).
export type ComptesRendus = Record<string, Record<string, CompteRenduJoueur>>;

export const COMPTE_RENDU_VIDE: CompteRenduJoueur = { synthese: '', notes: {} };

// Une attaque, d'un relevé à l'autre : son heure, l'attaquant et le défenseur.
// ⚠️ Ni sa base ni ses monstres : un journal ouvert plus tard les complète, la
// note doit rester attachée au même combat.
export const cleAttaque = (x: Pick<AttaqueSiege, 't' | 'attaquant' | 'defenseur'>) => `${x.t}-${x.attaquant}-${x.defenseur}`;

export const compteRenduDe = (c: ComptesRendus, matchId: number, joueur: number): CompteRenduJoueur =>
  c[String(matchId)]?.[String(joueur)] ?? COMPTE_RENDU_VIDE;

// Les attaques du membre pour ce siège, dans l'ordre où il les a jouées : le
// compte rendu se lit comme le siège s'est déroulé. Seulement pour la guilde
// (un joueur venu d'une autre guilde : ses combats POUR elle).
export const attaquesDuCompteRendu = (s: SiegeReleve, joueur: number, guilde: number | null) =>
  attaquesDuJoueur(s, joueur, guilde).slice().reverse();

export const estVide = (c: CompteRenduJoueur) => c.synthese === '' && Object.keys(c.notes).length === 0 && !c.publie;
// Rien à publier : ni synthèse, ni attaque.
export const rienAPublier = (c: CompteRenduJoueur, attaques: number) => c.synthese === '' && attaques === 0;

// Remplace le compte rendu d'un membre. ⚠️ Un compte rendu vidé disparaît, et
// un siège sans compte rendu aussi : rien ne s'accumule de ce qu'on a effacé.
function remplacer(c: ComptesRendus, matchId: number, joueur: number, cr: CompteRenduJoueur): ComptesRendus {
  const m = String(matchId);
  const j = String(joueur);
  const siege = { ...(c[m] ?? {}) };
  if (estVide(cr)) delete siege[j];
  else siege[j] = cr;
  const out = { ...c };
  if (Object.keys(siege).length) out[m] = siege;
  else delete out[m];
  return out;
}

export function avecSynthese(c: ComptesRendus, matchId: number, joueur: number, texte: string): ComptesRendus {
  return remplacer(c, matchId, joueur, { ...compteRenduDe(c, matchId, joueur), synthese: texte.slice(0, SYNTHESE_MAX) });
}

export function avecNote(c: ComptesRendus, matchId: number, joueur: number, cle: string, texte: string): ComptesRendus {
  const cr = compteRenduDe(c, matchId, joueur);
  const notes = { ...cr.notes };
  if (texte === '') delete notes[cle];
  else notes[cle] = texte.slice(0, NOTE_MAX);
  return remplacer(c, matchId, joueur, { ...cr, notes });
}

export function avecPublication(c: ComptesRendus, matchId: number, joueur: number, publie: PublicationCompteRendu): ComptesRendus {
  return remplacer(c, matchId, joueur, { ...compteRenduDe(c, matchId, joueur), publie });
}

// Le nom de fichier d'un portrait SWARFARM, le seul que le service accepte :
// il va chercher l'image lui-même. Un portrait d'ailleurs vaut un monstre inconnu.
export function fichierPortrait(image: string | null | undefined): string | null {
  const m = image?.match(/^https:\/\/swarfarm\.com\/static\/herders\/images\/monsters\/(unit_icon_\d{4}_\d+_\d+\.png)$/);
  return m ? m[1] : null;
}

// Ce que la page envoie au service : le joueur, le siège, la synthèse, et pour
// chaque attaque les portraits des deux équipes et la note. ⚠️ Rien d'autre :
// le service met le message en forme lui-même (docs : service-discord.md).
export function compteRenduAPublier(
  s: SiegeReleve,
  joueur: number,
  guilde: number | null,
  cr: CompteRenduJoueur,
  portraitDe: (com2usId: number) => string | null,
  noms: { joueur: string; siege: string }
): CompteRenduEnvoye {
  const equipe = (ids: number[] | undefined) => [0, 1, 2].map((i) => (ids?.[i] !== undefined ? fichierPortrait(portraitDe(ids[i])) : null));
  return {
    joueur: noms.joueur,
    siege: noms.siege,
    synthese: cr.synthese,
    attaques: attaquesDuCompteRendu(s, joueur, guilde).map((x) => ({
      attaque: equipe(x.monstres?.attaque),
      defense: equipe(x.monstres?.defense),
      note: cr.notes[cleAttaque(x)] ?? '',
    })),
  };
}

// Relu avec méfiance : ce qui n'a pas la forme attendue est écarté, un texte trop
// long est coupé, et un texte trimé (la saisie le trime à la sortie du champ).
export function lireComptesRendus(brut: string | null): ComptesRendus {
  let donnees: unknown;
  try {
    donnees = JSON.parse(brut ?? '{}');
  } catch {
    return {};
  }
  const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!objet(donnees)) return {};
  let out: ComptesRendus = {};
  for (const [m, joueurs] of Object.entries(donnees)) {
    if (!/^\d+$/.test(m) || !objet(joueurs)) continue;
    for (const [j, cr] of Object.entries(joueurs)) {
      if (!/^\d+$/.test(j) || !objet(cr)) continue;
      const synthese = typeof cr.synthese === 'string' ? cr.synthese.trim().slice(0, SYNTHESE_MAX) : '';
      const notes: Record<string, string> = {};
      if (objet(cr.notes))
        for (const [cle, note] of Object.entries(cr.notes))
          if (/^\d+-\d+-\d+$/.test(cle) && typeof note === 'string' && note.trim()) notes[cle] = note.trim().slice(0, NOTE_MAX);
      const p = cr.publie;
      const publie =
        objet(p) && typeof p.date === 'number' && typeof p.salon === 'string' && typeof p.lien === 'string' && /^https:\/\/discord\.com\/channels\/\d+\/\d+\/\d+$/.test(p.lien)
          ? { date: p.date, salon: p.salon.slice(0, 100), lien: p.lien }
          : undefined;
      out = remplacer(out, Number(m), Number(j), { synthese, notes, ...(publie ? { publie } : {}) });
    }
  }
  return out;
}
