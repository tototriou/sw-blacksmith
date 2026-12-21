// Le compte rendu d'un siège : une synthèse par membre, une note par attaque
// (docs/02-app/siege/statistiques.md § « Le compte rendu d'un membre »).
//
// ⚠️ **N'importe qui écrit** (décision de l'utilisateur) : un officier pour un
// membre, un membre pour lui-même. Les notes restent sur l'appareil de qui les
// écrit ; Discord décide ensuite où il peut les publier.

import type { Reco } from '../types';
import type { CompteRenduEnvoye } from './discordClient';
import { cleEquipe, defensesDesRecos, ordonnerOffenses, type MonstresConnus } from './recoDefenses';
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

// L'équipe conseillée pour une attaque : trois `com2usId`, le chef en premier ;
// `null` : une place laissée vide. Jamais trois places vides (pas de conseil).
export type Conseil = [number | null, number | null, number | null];

export interface CompteRenduJoueur {
  synthese: string;
  // Par attaque (`cleAttaque`).
  notes: Record<string, string>;
  // Par attaque (`cleAttaque`), une seule équipe chacune. Absent : aucun conseil.
  conseils?: Record<string, Conseil>;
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

export const estVide = (c: CompteRenduJoueur) =>
  c.synthese === '' && Object.keys(c.notes).length === 0 && Object.keys(c.conseils ?? {}).length === 0 && !c.publie;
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

// Le conseil d'une attaque ; `null`, ou trois places vides : le retirer.
export function avecConseil(c: ComptesRendus, matchId: number, joueur: number, cle: string, conseil: Conseil | null): ComptesRendus {
  const { conseils: avant = {}, ...cr } = compteRenduDe(c, matchId, joueur);
  const conseils = { ...avant };
  if (conseil === null || conseil.every((id) => id === null)) delete conseils[cle];
  else conseils[cle] = conseil;
  return remplacer(c, matchId, joueur, Object.keys(conseils).length ? { ...cr, conseils } : cr);
}

export function avecPublication(c: ComptesRendus, matchId: number, joueur: number, publie: PublicationCompteRendu): ComptesRendus {
  return remplacer(c, matchId, joueur, { ...compteRenduDe(c, matchId, joueur), publie });
}

// Ce que la page envoie au service : le joueur, le siège, la synthèse, et pour
// chaque attaque les monstres des deux équipes (leur `com2usId` ; un journal jamais
// ouvert : inconnus), son résultat, sa note et l'équipe conseillée s'il y en a une.
// ⚠️ Rien d'autre : le service tire
// noms et icônes de ses propres données, et met le message en forme lui-même
// (docs : service-discord.md).
export function compteRenduAPublier(s: SiegeReleve, joueur: number, guilde: number | null, cr: CompteRenduJoueur, noms: { joueur: string; siege: string }): CompteRenduEnvoye {
  const equipe = (ids: number[] | undefined) => [0, 1, 2].map((i) => ids?.[i] ?? null);
  return {
    joueur: noms.joueur,
    siege: noms.siege,
    synthese: cr.synthese,
    attaques: attaquesDuCompteRendu(s, joueur, guilde).map((x) => {
      const conseil = cr.conseils?.[cleAttaque(x)];
      return {
        attaque: equipe(x.monstres?.attaque),
        defense: equipe(x.monstres?.defense),
        victoire: x.victoire,
        note: cr.notes[cleAttaque(x)] ?? '',
        ...(conseil ? { conseil: [...conseil] } : {}),
      };
    }),
  };
}

// L'identité d'un conseil : le chef, puis les deux autres dans n'importe quel
// ordre (comme `cleEquipe`). Sert aussi de clé de liste.
export const cleConseil = (c: Conseil) => `${c[0] ?? '-'}|${[c[1], c[2]].map((id) => id ?? '-').sort().join(',')}`;

// Une équipe à conseiller, tirée des recommandations : une offense qui bat la
// défense attaquée.
export interface ConseilPossible {
  conseil: Conseil;
  // Les recommandations qui la donnent, dans l'ordre où elles viennent.
  recos: string[];
  // La meilleure fiabilité notée contre cette défense ; absente : non notée.
  fiabilite?: number;
  // La précision de la défense (« si le Chloe est en lead »), celle de la
  // première recommandation.
  note: string;
}

/**
 * Les offenses des recommandations qui battent la défense attaquée, la plus
 * fiable d'abord. ⚠️ **La défense se reconnaît comme dans la vue Défenses**
 * (`cleEquipe`) : même chef, mêmes deux autres monstres dans n'importe quel
 * ordre. Une même équipe donnée par plusieurs recommandations n'apparaît
 * qu'une fois. Défense inconnue (journal jamais ouvert) : aucune.
 */
export function conseilsPossibles(recos: readonly Reco[], defense: readonly (number | null)[] | undefined, connus: MonstresConnus): ConseilPossible[] {
  if (!defense?.some((id) => id != null)) return [];
  const cle = cleEquipe(
    defense.map((id) => ({ com2usId: id ?? null, name: '' })),
    connus,
  );
  const visee = defensesDesRecos(recos, connus).defenses.find((d) => d.cle === cle);
  if (!visee) return [];
  const parId = new Map(recos.map((r) => [r.id, r]));
  const out = new Map<string, ConseilPossible>();
  for (const o of ordonnerOffenses(visee.offenses, 'fiabilite')) {
    const reco = parId.get(o.recoId);
    const deck = reco?.decks[o.deckIndex];
    if (!reco || !deck) continue;
    const conseil: Conseil = [deck.slots[0]?.com2usId ?? null, deck.slots[1]?.com2usId ?? null, deck.slots[2]?.com2usId ?? null];
    // ⚠️ Dédoublonné sur ce qui sera PUBLIÉ, pas sur le deck : une place connue
    // seulement par son nom part vide, et deux decks qui ne diffèrent que par elle
    // donnent le même conseil. Une offense sans aucun monstre connu n'en est pas un.
    if (conseil.every((id) => id === null)) continue;
    const cleOffense = cleConseil(conseil);
    const deja = out.get(cleOffense);
    if (deja) {
      if (!deja.recos.includes(reco.name)) deja.recos.push(reco.name);
      continue;
    }
    out.set(cleOffense, { conseil, recos: [reco.name], ...(o.fiabilite !== undefined ? { fiabilite: o.fiabilite } : {}), note: o.note });
  }
  return [...out.values()];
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
      // Un conseil : trois places, chacune un `com2usId` ou vide, au moins une remplie.
      const conseils: Record<string, Conseil> = {};
      if (objet(cr.conseils))
        for (const [cle, v] of Object.entries(cr.conseils))
          if (
            /^\d+-\d+-\d+$/.test(cle) &&
            Array.isArray(v) &&
            v.length === 3 &&
            v.every((id) => id === null || (Number.isInteger(id) && id > 0 && id < 1e7)) &&
            v.some((id) => id !== null)
          )
            conseils[cle] = v as Conseil;
      const p = cr.publie;
      const publie =
        objet(p) && typeof p.date === 'number' && typeof p.salon === 'string' && typeof p.lien === 'string' && /^https:\/\/discord\.com\/channels\/\d+\/\d+\/\d+$/.test(p.lien)
          ? { date: p.date, salon: p.salon.slice(0, 100), lien: p.lien }
          : undefined;
      out = remplacer(out, Number(m), Number(j), {
        synthese,
        notes,
        ...(Object.keys(conseils).length ? { conseils } : {}),
        ...(publie ? { publie } : {}),
      });
    }
  }
  return out;
}
