// L'ORDRE DE TOUR ET LES TICKS d'une liste de l'Optimizer, rassemblés : le
// réglage de chaque membre, la vitesse de combat de son build validé, les
// vitesses où le chercher et ce qui ne tient pas.
//
// Spec : docs/02-app/optimizer/feat-ordre-et-tick.md. Les règles sont dans
// `ordreEtTick.ts` ; ce module les nourrit des données de l'écran. PUR : les
// kits des monstres (passifs de vitesse) arrivent déjà chargés.

import type { ArtifactDetail, Monster, RuneDetail } from '../types';
import { leadEffectifMembreOptimizer } from './equipesOptimizer';
import { resolvedLeaderSkill, type DamageSetup } from './damage';
import { exclusionSelectorKey, findValidatedBuild, resolveExclusionEntry, type ExclusionSelector, type ExclusionSourceData, type OptimizerListMember, type ValidatedBuild } from './optimizerExclusion';
import { cleMemoireMembre, type ContenuListeOptimizer, type EquipeOptimizer, type MemoireMembreOptimizer } from './optimizerMemberStorage';
import {
  bonusDeRunes, contenuDuTick, dansPlage, plageDeFicheCommune, plageDuTick, plagesDuMembre, problemesDeLEquipe, tickActif, tickMisDeCote,
  type DecalageCombat, type MembreTour, type Plage, type PlagesMembre, type ProblemeTour, type TickFixe,
} from './ordreEtTick';
import type { EntreesLigne, PlanSpeedTune } from './planSpeedTune';
import { litOccurrence, premiersTours, simuler, horlogePour, type ContenuSpeedTune } from './speedTune';
import { combatAuto, plateauAnalyse, type DonneesKit, type EntreeAuto } from './speedTuneAuto';
import { entreesDuGear, gearDuBuildValide } from './speedTuneMembre';

export interface TourMembre {
  cle: string;
  selector: ExclusionSelector;
  monster: Monster;
  // Le rang affiché : celui du membre, ou celui du plan de speed tune.
  rang: number | null;
  tick: number | null;
  // Un tick choisi dans un contenu dont la taille de tick diffère.
  tickDeCote: TickFixe | null;
  // VIT de base de sa fiche : `fiche = base + bonus de runes`.
  base: number;
  // Lead de vitesse qui agit sur lui, en %.
  lead: number;
  // `null` : son kit n'est pas encore chargé.
  decalage: DecalageCombat | null;
  // Les entrées de son build validé exploitable, et sa vitesse de combat.
  entrees: EntreesLigne | null;
  combat: number | null;
  plages: PlagesMembre;
  // Les états de Rapidité où traduire une vitesse de combat en bonus de runes.
  etatsSwift: readonly boolean[];
}

// Le bonus de runes d'une vitesse de combat de CE membre, celui de sa fiche en
// jeu ; `null` tant que son kit charge.
export function bonusDuMembre(m: Pick<TourMembre, 'decalage' | 'etatsSwift' | 'base'>, p: Plage): Plage | null {
  return m.decalage && bonusDeRunes(plageDeFicheCommune(p, m.decalage, m.etatsSwift), m.base);
}

export interface GroupeTours {
  equipe: EquipeOptimizer | null;
  // Un speed tune attaché à au moins un membre donne l'ordre : les rangs
  // affichés sont ceux du plan, et son verdict les juge.
  sousPlan: boolean;
  // Dans l'ordre de placement.
  membres: TourMembre[];
  regles: MembreTour[];
  problemes: ProblemeTour[];
  // Les vitesses tiennent l'ordre, mais les sorts en font jouer un autre :
  // `cle` passe avant `avant`, qui devait jouer plus tôt.
  sorts: { cle: string; avant: string } | null;
  // Le lead de vitesse du plan quand il n'est pas celui de l'équipe, en %.
  leads: { plan: number; equipe: number } | null;
}

export interface ToursListe {
  contenu: ContenuSpeedTune;
  groupes: GroupeTours[];
  // Faux tant qu'un kit dont dépend une plage manque : la recherche attend.
  pret: boolean;
}

// Ce que le combat ajoute à la VIT de fiche d'un monstre. ⚠️ Constant pour un
// état de Rapidité : les pourcentages portent sur la VIT de base seule.
export function decalageCombat(
  e: { monster: Monster; lead: number; cumulsPassif?: number; passifActif?: boolean }, d: DonneesKit
): DecalageCombat | null {
  const base = e.monster.stats.speed;
  const pour = (swift: boolean) => combatAuto({ id: '', monster: e.monster, runeSpeed: 0, swift,
    // ⚠️ Zéro cumul : seuls les gains permanents comptent, jamais un buff.
    cumulsPassif: e.cumulsPassif ?? 0, passifActif: e.passifActif }, e.lead, d);
  const sans = pour(false), avec = pour(true);
  return base == null || sans == null || avec == null ? null : { sansSwift: sans - base, swift: avec - base };
}

// La place des membres d'une équipe, qui départage deux vitesses égales. Sous
// un plan de speed tune, c'est l'ordre de ses lignes, que l'outil règle ; un
// membre sans ligne suit. Sinon, l'ordre des membres de l'équipe.
export function membresEnPlace(equipe: Pick<EquipeOptimizer, 'members' | 'speedTune'>): ExclusionSelector[] {
  const plan = equipe.speedTune?.plan;
  if (!plan) return equipe.members;
  const lignes = plan.lignes.map((l) => l.uid);
  const place = new Map(equipe.speedTune!.membres.map((m) => [exclusionSelectorKey(m.selector), lignes.indexOf(m.uid)]));
  const de = (s: ExclusionSelector) => { const p = place.get(exclusionSelectorKey(s)) ?? -1; return p < 0 ? lignes.length : p; };
  return [...equipe.members].sort((a, b) => de(a) - de(b));
}

// Le rang de chaque ligne alliée dans l'ordre voulu du plan : son premier tour.
export function rangsDuPlan(plan: Pick<PlanSpeedTune, 'ordre' | 'lignes'>): Map<string, number> {
  const allies = new Set(plan.lignes.filter((l) => l.camp === 'allie').map((l) => l.uid));
  const rangs = new Map<string, number>();
  for (const c of plan.ordre) {
    const { id } = litOccurrence(c);
    if (allies.has(id) && !rangs.has(id)) rangs.set(id, rangs.size + 1);
  }
  return rangs;
}

export interface EntreesTours {
  listId: string;
  members: readonly OptimizerListMember[];
  teams: EquipeOptimizer[];
  listContents: Map<string, ContenuListeOptimizer>;
  validated: readonly ValidatedBuild[];
  memories: ReadonlyMap<string, MemoireMembreOptimizer>;
  data: ExclusionSourceData;
  runeById: ReadonlyMap<number, RuneDetail>;
  artifactById: ReadonlyMap<number, ArtifactDetail>;
  donnees: DonneesKit;
  // Le membre à l'écran : ses critères y vivent, pas dans sa mémoire.
  affiche: { cle: string; damageSetup: DamageSetup; etatsSwift: readonly boolean[] } | null;
}

const leadVitesse = (l: { stat: string; pct: number } | null) => (l?.stat === 'Attack Speed' ? l.pct : 0);

// Les monstres dont il faut le kit : ceux qui ont un réglage. Les autres ne
// bornent personne ; une liste sans réglage ne charge rien.
export function monstresARegler(e: Pick<EntreesTours, 'listId' | 'members' | 'data'>): Monster[] {
  return e.members.filter((m) => m.listId === e.listId && m.tour)
    .flatMap((m) => { const r = resolveExclusionEntry(m.selector, e.data); return r ? [r.monster] : []; });
}

export function toursDeLaListe(e: EntreesTours): ToursListe {
  const contenu = contenuDuTick(e.listContents.get(e.listId));
  const deLaListe = new Map(e.members.filter((m) => m.listId === e.listId).map((m) => [exclusionSelectorKey(m.selector), m]));
  const vus = new Set<string>();
  let pret = true;

  const groupe = (equipe: EquipeOptimizer | null, selectors: readonly ExclusionSelector[]): GroupeTours => {
    const st = equipe?.speedTune ?? null, plan = st?.plan ?? null;
    const sousPlan = !!plan && st!.membres.some((m) => m.attache && deLaListe.has(exclusionSelectorKey(m.selector)));
    const rangs = sousPlan ? rangsDuPlan(plan!) : null;
    const membres: TourMembre[] = [];
    let leads: GroupeTours['leads'] = null;
    for (const selector of selectors) {
      const cle = exclusionSelectorKey(selector);
      const m = deLaListe.get(cle), r = resolveExclusionEntry(selector, e.data);
      if (!m || !r) continue;
      const lien = sousPlan ? st!.membres.find((x) => x.attache && exclusionSelectorKey(x.selector) === cle) : undefined;
      const ligne = lien && plan!.lignes.find((l) => l.uid === lien.uid);
      const effectif = leadEffectifMembreOptimizer(e, e.listId, selector, r.monster.element);
      const setup = e.affiche?.cle === cle ? e.affiche.damageSetup : e.memories.get(cleMemoireMembre(e.listId, selector))?.criteres.damageSetup;
      const lead = ligne ? ligne.lead : effectif.type === 'equipe' ? leadVitesse(effectif.lead)
        : effectif.type === 'personnel' && setup ? leadVitesse(resolvedLeaderSkill(setup)) : 0;
      const leadEquipe = effectif.type === 'equipe' ? leadVitesse(effectif.lead) : 0;
      if (ligne && ligne.lead !== leadEquipe) leads = { plan: ligne.lead, equipe: leadEquipe };
      const charge = r.monster.com2usId == null || e.donnees.passifs.has(r.monster.com2usId);
      const decalage = charge ? decalageCombat({ monster: r.monster, lead, cumulsPassif: ligne?.cumulsPassif, passifActif: ligne?.passifActif }, e.donnees) : null;
      if (m.tour && !charge) pret = false;
      const b = findValidatedBuild([...e.validated], e.listId, cle);
      const gear = b ? gearDuBuildValide(r.gear.base, b.runeIds, b.artifactIds, e.runeById, e.artifactById) : null;
      const entrees = gear ? entreesDuGear(gear) : null;
      const base = r.gear.base.spd;
      membres.push({
        cle, selector, monster: r.monster, base, lead, decalage, entrees,
        rang: sousPlan ? (lien ? rangs!.get(lien.uid) ?? null : null) : equipe ? m.tour?.rang ?? null : null,
        tick: tickActif(m.tour, contenu), tickDeCote: tickMisDeCote(m.tour, contenu),
        combat: entrees && decalage ? base + entrees.runeSpeed + (entrees.swift ? decalage.swift : decalage.sansSwift) : null,
        plages: null as unknown as PlagesMembre,
        etatsSwift: entrees ? [entrees.swift] : e.affiche?.cle === cle ? e.affiche.etatsSwift : [false, true],
      });
    }
    const regles: MembreTour[] = membres.map((m) => ({ cle: m.cle, rang: sousPlan ? null : m.rang, tick: m.tick, combat: m.combat }));
    for (const m of membres) m.plages = plagesDuMembre(regles, m.cle, contenu);
    const problemes = problemesDeLEquipe(regles, contenu);
    return { equipe, sousPlan, membres, regles, problemes, leads, sorts: sousPlan || problemes.length ? null : ordreDesSorts(membres, e.donnees, contenu) };
  };

  const groupes = e.teams.filter((t) => t.listId === e.listId).map((equipe) => {
    for (const s of equipe.members) vus.add(exclusionSelectorKey(s));
    return groupe(equipe, membresEnPlace(equipe));
  });
  const seuls = [...deLaListe].filter(([cle]) => !vus.has(cle)).map(([, m]) => groupe(null, [m.selector]));
  return { contenu, groupes: [...groupes, ...seuls], pret };
}

// Quand tous les membres rangés ont un build validé dans le bon ordre de
// vitesses, l'ordre où leurs sorts les font vraiment jouer (Breeze de Kroa
// pousse un allié devant un autre). `null` : le même, ou pas encore connu.
function ordreDesSorts(membres: readonly TourMembre[], d: DonneesKit, contenu: ContenuSpeedTune): GroupeTours['sorts'] {
  const ranges = membres.filter((m) => m.rang !== null);
  if (ranges.length < 2 || ranges.some((m) => !m.entrees || m.monster.com2usId == null || !d.sorts.has(m.monster.com2usId))) return null;
  const equipe: EntreeAuto[] = ranges.map((m) => ({ id: m.cle, monster: m.monster, camp: 'allie', lead: m.lead, cumulsPassif: 0,
    runeSpeed: m.entrees!.runeSpeed, swift: m.entrees!.swift, sets: m.entrees!.sets, artefactBuff: m.entrees!.artefactBuff }));
  const horizon = horlogePour(contenu);
  const joues = premiersTours(simuler(plateauAnalyse(equipe, 0, d, { horizon }), horizon)).map((a) => a.id).filter((id) => ranges.some((m) => m.cle === id));
  const voulu = [...ranges].sort((a, b) => a.rang! - b.rang!).map((m) => m.cle);
  const i = voulu.findIndex((cle, k) => joues[k] !== undefined && joues[k] !== cle);
  return i < 0 ? null : { cle: joues[i], avant: voulu[i] };
}

export const tourDe = (t: ToursListe | null, cle: string | null): { membre: TourMembre; groupe: GroupeTours } | null => {
  for (const groupe of t?.groupes ?? []) {
    const membre = groupe.membres.find((m) => m.cle === cle);
    if (membre) return { membre, groupe };
  }
  return null;
};

// ─── Sous un speed tune ─────────────────────────────────────────────────────

// Les entrées des lignes du plan que la zone d'un membre doit supposer : les
// builds validés, puis, pour un membre sans build dont le tick est fixé, une
// vitesse de CE tick (celle du plan ramenée dans la plage). ⚠️ Remonter une ligne
// ne doit pas lui faire doubler une ligne plus rapide du plan : celle-ci remonte
// avec elle, à la vitesse que leur place demande. Sans tick, rien ne change.
export function autresAvecTicks(
  plan: PlanSpeedTune, uid: string, builds: ReadonlyMap<string, EntreesLigne>,
  ticks: ReadonlyMap<string, Plage>, decalages: ReadonlyMap<string, { base: number; decalage: DecalageCombat }>
): Map<string, EntreesLigne> {
  const autres = new Map(builds);
  const allies = plan.lignes.filter((l) => l.camp === 'allie');
  if (!allies.some((l) => l.uid !== uid && !builds.has(l.uid) && ticks.has(l.uid))) return autres;
  const ajout = (l: PlanSpeedTune['lignes'][number], swift = l.swift) => {
    const d = decalages.get(l.uid);
    return d ? d.base + (swift ? d.decalage.swift : d.decalage.sansSwift) : null;
  };
  // Du plus lent au plus rapide du plan ; à vitesse égale, le mieux placé en dernier.
  const lignes = allies.map((l, place) => ({ l, place, plus: ajout(l) })).filter((x) => x.l.uid !== uid && x.plus !== null)
    .map((x) => ({ ...x, voulu: x.l.runeSpeed + x.plus! })).sort((a, b) => a.voulu - b.voulu || b.place - a.place);
  let precedent: { combat: number; place: number } | null = null;
  for (const { l, place, plus, voulu } of lignes) {
    const build = builds.get(l.uid);
    if (build) { precedent = { combat: build.runeSpeed + ajout(l, build.swift)!, place }; continue; }
    const tick = ticks.get(l.uid);
    let combat = tick ? Math.min(Math.max(voulu, tick.min ?? voulu), tick.max ?? Infinity) : voulu;
    if (precedent) {
      const plancher = precedent.combat + (place < precedent.place ? 0 : 1);
      if (combat < plancher && (!tick || dansPlage(plancher, tick))) combat = plancher;
    }
    if (combat !== voulu) autres.set(l.uid, { runeSpeed: combat - plus!, swift: l.swift, sets: l.sets, artefactBuff: l.artefactBuff });
    precedent = { combat, place };
  }
  return autres;
}

// La plage de combat d'un tick, pour chaque ligne du plan dont le membre en a un.
export function ticksDesLignes(groupe: GroupeTours, contenu: ContenuSpeedTune): Map<string, Plage> {
  const out = new Map<string, Plage>();
  for (const l of groupe.equipe?.speedTune?.membres ?? []) {
    const tick = groupe.membres.find((m) => m.cle === exclusionSelectorKey(l.selector))?.tick;
    if (tick != null) out.set(l.uid, plageDuTick(tick, contenu));
  }
  return out;
}

// Ce que le build affiché par une recherche changerait au membre `cle`.
export const combatDuGear = (m: TourMembre, entrees: EntreesLigne): number | null =>
  m.decalage && m.base + entrees.runeSpeed + (entrees.swift ? m.decalage.swift : m.decalage.sansSwift);

