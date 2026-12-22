// Un nouvel export du compte SUIVI (dossier SW Exporter) sur une page PLEINE : ce qui vient
// du jeu s'actualise, le travail de l'utilisateur reste
// (docs/02-app/transverse/feat-import-compte/bouton-import.md).
//
// ⚠️ **`importes` départage les deux** : ce que le dernier import a apporté. Dans l'export et
// pas dans `importes`, c'est nouveau en jeu : ajouté. Dans les deux mais plus sur la page,
// l'utilisateur l'a retiré : il ne revient pas. Absent (état d'avant ce champ) : on ajoute.

import { RTA_OTHER, RTA_UNASSIGNED, RUNE_SETS, type GearSet, type RtaState, type SiegeSlot, type SiegeState, type SiegeTeam } from '../types';
import { gearSpeedMismatch } from './gearSync';

export const listeDeTextes = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const CLES_SETS = new Set(RUNE_SETS.map((s) => s.key));

// ⚠️ **Rien de changé, le même état** : « Direct » activé, chaque action en jeu réapplique
// l'export du fichier live. Une meule qui ne touche aucune équipe ne doit ni redessiner la page,
// ni la réenregistrer.
const memeSiEgal = <T>(avant: T, apres: T): T => (JSON.stringify(apres) === JSON.stringify(avant) ? avant : apres);

// La vitesse saisie à la main (celle que ses anciennes runes ne donnaient pas) reste ; sinon
// elle suit les nouvelles.
function vitesse(avant: { gear?: GearSet; runeSpeed: number | null; unitId?: number }, nouvelle: number | null): number | null {
  if (avant.runeSpeed === null) return nouvelle;
  const saisie = avant.gear ? gearSpeedMismatch(avant.gear, avant.runeSpeed) !== null : avant.unitId === undefined;
  return saisie ? avant.runeSpeed : nouvelle;
}

/* ---- Prépa RTA ---------------------------------------------------------- */

export interface MonstreRtaImporte {
  monsterId: string;
  runeSpeed: number | null;
  section?: string;
  sets?: string[];
  gear?: GearSet;
  unitId?: number;
}

// Les sections avec celle d'un set en plus, créée au besoin, toujours avant « Autre ».
export function avecSection(sections: readonly string[], cle: string): string[] {
  if (!CLES_SETS.has(cle) || sections.includes(cle)) return [...sections];
  const i = sections.indexOf(RTA_OTHER);
  return i === -1 ? [...sections, cle] : [...sections.slice(0, i), cle, ...sections.slice(i)];
}

// Les monstres présents gardent leur section et leur vitesse saisie, et prennent leurs
// nouvelles runes ; ceux que le jeu vient d'ajouter arrivent classés par leur set. Aucun
// n'est retiré.
export function actualiserRta(s: RtaState, items: readonly MonstreRtaImporte[]): RtaState {
  // L'export n'a pas de RTA : rien ne bouge, la page est seulement dite suivie.
  if (!items.length) return s.importes ? s : { ...s, importes: [] };
  const avant = s.importes && new Set(s.importes);
  let sections = [...s.sections];
  const entries = { ...s.entries };
  for (const it of items) {
    const e = entries[it.monsterId];
    if (e) {
      entries[it.monsterId] = {
        ...e,
        runeSpeed: vitesse(e, it.runeSpeed),
        sets: it.sets ?? e.sets,
        gear: it.gear ?? e.gear,
        ...(it.unitId !== undefined ? { unitId: it.unitId } : {}),
      };
    } else if (!avant?.has(it.monsterId)) {
      const section = it.section ?? RTA_UNASSIGNED;
      sections = avecSection(sections, section);
      entries[it.monsterId] = {
        monsterId: it.monsterId, section, runeSpeed: it.runeSpeed, sets: it.sets ?? [], gear: it.gear,
        ...(it.unitId !== undefined ? { unitId: it.unitId } : {}),
      };
    }
  }
  return memeSiEgal(s, { ...s, sections, entries, importes: items.map((x) => x.monsterId) });
}

/* ---- Équipes de siège et d'arène ------------------------------------------ */

export interface EquipeImportee {
  slots: { monsterId: string | null; runeSpeed: number | null; sets?: string[]; tick?: number; gear?: GearSet; unitId?: number }[];
}

// Une équipe, dans l'ordre de ses places ; `trio` : sans l'ordre.
export const cleDesPlaces = (e: { slots: readonly { monsterId: string | null }[] }) => e.slots.map((s) => s.monsterId ?? '').join(',');
const trio = (cle: string) => cle.split(',').sort().join(',');

// Une équipe reçue d'un joueur : jamais celle d'un export.
const recue = (t: SiegeTeam) => t.slots.some((s) => s.gearPartage);
// Une équipe venue du jeu, sans monstre changé à la main (changer un monstre lui retire son
// exemplaire).
const duJeu = (t: SiegeTeam) => !recue(t) && t.slots.some((s) => s.unitId !== undefined) && t.slots.every((s) => s.monsterId === null || s.unitId !== undefined);

// Les places d'un deck du jeu, à la forme de l'état.
export function placesDuDeck(deck: EquipeImportee, n: number): SiegeSlot[] {
  return Array.from({ length: n }, (_, i) => {
    const sl = deck.slots[i];
    return {
      monsterId: sl && typeof sl.monsterId === 'string' ? sl.monsterId : null,
      runeSpeed: sl && typeof sl.runeSpeed === 'number' ? sl.runeSpeed : null,
      tick: sl && typeof sl.tick === 'number' ? sl.tick : 0,
      sets: sl && Array.isArray(sl.sets) ? sl.sets : [],
      gear: sl && sl.gear && typeof sl.gear === 'object' ? sl.gear : undefined,
      ...(sl && typeof sl.unitId === 'number' ? { unitId: sl.unitId } : {}),
    };
  });
}

// Une place du jeu actualisée : ses runes suivent, son tick et sa vitesse saisie restent.
function placeActualisee(avant: SiegeSlot, neuve: SiegeSlot): SiegeSlot {
  return { ...avant, ...neuve, tick: avant.tick, runeSpeed: vitesse(avant, neuve.runeSpeed), gear: neuve.gear ?? avant.gear };
}

// Une équipe et le même deck (mêmes monstres) du nouvel export. Elle suit l'ordre du jeu tant
// que l'utilisateur n'a pas déplacé ses monstres (`ordreDuJeu`). Une vitesse qui change
// redonne son alerte de tick.
function equipeActualisee(t: SiegeTeam, neuves: SiegeSlot[], ordreDuJeu: boolean): SiegeTeam {
  const parMonstre = new Map(neuves.map((s) => [s.monsterId, s]));
  const anciens = new Map(t.slots.map((s) => [s.monsterId, s]));
  const slots = ordreDuJeu
    ? neuves.map((s) => (s.monsterId === null ? s : placeActualisee(anciens.get(s.monsterId)!, s)))
    : t.slots.map((s) => (s.monsterId === null ? s : placeActualisee(s, parMonstre.get(s.monsterId)!)));
  const memeVitesse = slots.every((s) => s.runeSpeed === anciens.get(s.monsterId)?.runeSpeed);
  return { ...t, slots, tickAlertDismissed: t.tickAlertDismissed && memeVitesse };
}

// Les decks du nouvel export sur des équipes déjà là :
// - les mêmes monstres : l'équipe reste (identité, lead, ticks), ses runes s'actualisent ;
// - un deck que le jeu a changé : il prend la place de l'équipe du même rang, restée telle que
//   le jeu l'avait donnée, et son identité (les listes de l'Optimizer la désignent) ;
// - un deck nouveau s'ajoute ; un deck retiré en jeu part, s'il n'a pas été changé à la main ;
// - une équipe composée, changée ou reçue reste, à sa place ; une équipe supprimée ne revient pas ;
// - les équipes du jeu suivent l'ordre du jeu.
export function actualiserEquipes(s: SiegeState, decks: readonly EquipeImportee[], n: number, newId: () => string): SiegeState {
  if (!decks.length) return s.importes ? s : { ...s, importes: [] };
  const avant = s.importes;
  const neufs = decks.map((d) => {
    const places = placesDuDeck(d, n);
    const cle = cleDesPlaces({ slots: places });
    return { places, cle, trio: trio(cle) };
  });
  const libres = new Map(s.teams.map((t) => [t.id, { t, cle: cleDesPlaces(t), trio: trio(cleDesPlaces(t)) }]));
  // Les équipes du jeu, au rang de leur deck dans l'export.
  const duRang = new Map<number, SiegeTeam>();
  const posees = new Set<string>();
  const poser = (rang: number, id: string, t: SiegeTeam) => {
    duRang.set(rang, t);
    posees.add(id);
    libres.delete(id);
  };

  // 1. Les mêmes monstres ; à plusieurs équipes semblables, la même place d'abord.
  type Deck = (typeof neufs)[number] & { rang: number };
  const sansMeme = (egal: (x: { cle: string; trio: string }, d: Deck) => boolean, liste: Deck[]) =>
    liste.filter((d) => {
      const candidats = [...libres.values()].filter((x) => !recue(x.t) && egal(x, d));
      const x = candidats.find((c) => s.teams[d.rang]?.id === c.t.id) ?? candidats[0];
      if (!x) return true;
      poser(d.rang, x.t.id, equipeActualisee(x.t, d.places, avant === undefined || avant.includes(x.cle)));
      return false;
    });
  const autreOrdre = sansMeme((x, d) => x.cle === d.cle, neufs.map((d, rang) => ({ ...d, rang })));
  const restants = sansMeme((x, d) => x.trio === d.trio, autreOrdre);

  // Ce que le dernier import avait apporté et que l'utilisateur a retiré ou changé.
  const connus = new Map<string, number>();
  for (const c of avant ?? []) connus.set(trio(c), (connus.get(trio(c)) ?? 0) + 1);
  for (const d of neufs) if (!restants.some((r) => r.places === d.places)) connus.set(d.trio, (connus.get(d.trio) ?? 0) - 1);

  for (const d of restants) {
    const k = connus.get(d.trio) ?? 0;
    if (k > 0) {
      connus.set(d.trio, k - 1);
      continue;
    }
    // 2. Le deck que celui-ci remplace : le même rang, au dernier import ou sur la page.
    const ancien = avant === undefined
      ? [...libres.values()].find((x) => x.t.id === s.teams[d.rang]?.id)
      : [...libres.values()].find((x) => avant[d.rang] !== undefined && x.trio === trio(avant[d.rang]));
    if (ancien && duJeu(ancien.t)) poser(d.rang, ancien.t.id, { ...ancien.t, slots: d.places, lead: 0, tickAlertDismissed: false });
    else duRang.set(d.rang, { id: newId(), slots: d.places, lead: 0, tickAlertDismissed: false });
  }

  // 3. Les équipes que l'export n'a pas reconnues.
  const anciens = avant && new Set(avant.map(trio));
  const parExemplaire = new Map<number, SiegeSlot>();
  for (const d of neufs) for (const p of d.places) if (p.unitId !== undefined && !parExemplaire.has(p.unitId)) parExemplaire.set(p.unitId, p);
  const teams = s.teams.flatMap((t) => {
    // Une place à remplir, dans l'ordre du jeu.
    if (posees.has(t.id)) return [null];
    if (duJeu(t) && (!anciens || anciens.has(trio(cleDesPlaces(t))))) return [];
    // Changée à la main : ses monstres venus du jeu prennent quand même leurs runes.
    if (recue(t)) return [t];
    return [{ ...t, slots: t.slots.map((p) => {
      const neuve = p.unitId === undefined ? undefined : parExemplaire.get(p.unitId);
      return neuve && neuve.monsterId === p.monsterId ? placeActualisee(p, neuve) : p;
    }) }];
  });
  const jeu = [...duRang].sort((a, b) => a[0] - b[0]).map(([, t]) => t);
  const suivantes = jeu.slice(teams.filter((t) => t === null).length);
  return memeSiEgal(s, { ...s, teams: [...teams.map((t) => t ?? jeu.shift()!), ...suivantes], importes: neufs.map((d) => d.cle) });
}
