// La recherche des builds d'une équipe de donjon : ceux qui tiennent les
// objectifs du scénario, jugés par le combat simulé.
//
// Rien du moteur n'est réécrit. Les runes d'un monstre viennent de la
// recherche de l'Optimizer menée au bout (`meilleursBuilds` : le chemin de
// l'écran au-delà du plafond, avec son seuil), notée « Dégâts réels » sur un
// coup du monstre ; sa paire d'artéfacts de `meilleuresPairesArtefacts`
// (artifactOptim.ts) ; sa relique de `bestRelicForBuild` (relicOptim.ts). Ce
// fichier ajoute le jeu de vitesses (vitesses.ts), le choix du coup noté, les
// conditions tirées du scénario et celles du joueur, et le juge : le combat
// simulé (scenario.ts), qui note l'équipe entière.
//
// Le but n'est pas le meilleur build de chacun, mais l'équipe qui tient les
// objectifs :
//  1. une première passe, un monstre après l'autre (les porteurs d'une
//     échéance d'abord), les pièces retenues retirées aux suivants. Chaque
//     monstre est noté sur le coup qui compte pour l'objectif le plus en
//     retard (`coupsClesDe`), pas sur son plus gros coup : des dégâts
//     intermédiaires sur un boss pèsent autant que le coup final ;
//  2. tant qu'un objectif échoue, des relances, chacune gardée seulement si la
//     note de l'équipe monte : un seuil de vitesse qui donne un tour utile de
//     plus, des sets Fight, puis des échanges. Dans un échange, un monstre
//     qui porte des dégâts d'un objectif manqué est cherché de nouveau en
//     pouvant prendre les pièces des autres ; ceux à qui il en prend sont
//     cherchés à leur tour dans ce qui reste, et renoncent ainsi à leur
//     meilleur build si l'équipe y gagne. Avant et après les échanges, un
//     partage : deux monstres se répartissent autrement les runes qu'ils
//     portent, emplacement par emplacement (`partager`).
//
// ⚠️ Une heuristique, pas une exploration conjointe des cinq builds. Le moteur
// note un coup par recherche, un échange donne tout ou rien (le monstre prend
// ce qu'il veut à ceux qu'il peut voler), et le partage ne redistribue que
// les runes de deux monstres à la fois : une répartition qui tiendrait tout
// peut lui échapper (tests/donjon-equipe.test.ts en mesure la part).
import { meilleuresPairesArtefacts } from '../artifactOptim';
import { AUCUN_ARTEFACT_RESERVE, parametresArtefactsFiche } from '../artifactFiche';
import { analyserEspace, apparierRapide } from '../appariementRapide';
import { combattantDuBuild, coupsDuCombattant } from '../calculateurDegats';
import { creerColonnesCandidats, extraireBlocs } from '../candidatsCompacts';
import { colonneDuLancement, noteDuLancement } from '../classementCompact';
import { contexteDegatsReels, contexteDegatsSansArtefacts, modificateursDuMonstre } from '../contexteDegats';
import { contexteResultat, noteHorsRechercheDe } from '../contexteResultat';
import {
  artifactDamageProfile,
  damageRelevantStats,
  DEFAULT_DAMAGE_SETUP,
  LEADER_SKILL_STATS,
  tauxCritAuCombat,
  type DamageSetup,
  type LeaderSkillStat,
  type SetAura,
} from '../damage';
import { activeSets, canAddSet, RELIC_MAIN, type StatKey } from '../effects';
import type { DetailMonstre } from '../monsterSkills';
import { construireMoitieTypee } from '../rechercheRunes';
import { bestRelicForBuild, relicUniqueNature } from '../relicOptim';
import { prepareSearch, type BuildCandidate, type BuildRequirement, type RealDamageContext, type SearchParams } from '../runeBuildOptim';
import { SelectionDesMeilleurs } from '../selectionMeilleurs';
import { SeuilDeNote } from '../seuilDeNote';
import { compartimentsDuParcours } from '../tranchesDeNote';
import { poolDeRecherche, SIMULATION_RUNES_AUCUNE } from '../runesMaxees';
import { computeStats } from '../stats';
import type { ArtifactDetail, ElementKey, GearSet, Monster, RelicDetail, RuneDetail } from '../../types';
import {
  amplificationDeLEquipe,
  passifOppose,
  reglageDuCoup,
  simulerCombat,
  vitesseDeCombat,
  type AllieDuCombat,
  type EnnemiDuCombat,
  type IssueCombat,
  type TourAllie,
  type TourJoue,
} from './combat';
import { kitDuCombat } from './kit';
import { derouleDuScenario, evaluerScenario, jugerVague, MARGE_PLEINE, rangDeLaMarge, type Scenario, type VerdictScenario } from './scenario';
import { paliersDeTours, planDeVitesses } from './vitesses';

/** Un monstre de l'équipe, tel que le compte le donne. */
export interface MembreEquipe {
  /** Identifiant stable dans l'équipe : il nomme le monstre dans les objectifs et les décisions. */
  id: string;
  espece: Monster;
  /** Sa fiche de compétences, `null` si elle manque. */
  detail: DetailMonstre | null;
  /** Ses stats de base et l'équipement qu'il porte dans le compte. */
  fiche: GearSet;
}

const SETS_AURA: readonly SetAura[] = ['fight', 'determination', 'enhance', 'accuracy', 'tolerance'];

/**
 * Le lead du premier monstre, tel qu'il vaut en donjon pour cet allié : un
 * lead général ou de donjon vaut pour tous, un lead d'élément pour les
 * monstres de cet élément ; ceux d'arène et de guilde ne valent pas ici.
 */
export function leadEnDonjon(leader: Monster | undefined, allie: Monster): DamageSetup['leaderSkill'] {
  const lead = leader?.leaderSkill;
  if (!lead?.stat || !(LEADER_SKILL_STATS as readonly string[]).includes(lead.stat)) return undefined;
  const vaut = lead.area === 'General' || lead.area === 'Dungeon' || (lead.area === 'Element' && lead.element === allie.element);
  return vaut ? { stat: lead.stat as LeaderSkillStat, pct: lead.amount } : undefined;
}

/**
 * L'équipe prête pour le combat, avec ces builds (un par membre, dans
 * l'ordre). Le seul producteur : la simulation affichée et la recherche
 * jouent la même équipe.
 */
export function equipeAuCombat(equipe: readonly MembreEquipe[], builds: readonly GearSet[]): AllieDuCombat[] {
  const combattants = equipe.map((m, i) => combattantDuBuild(builds[i], m.espece.element));
  return equipe.map((m, i) => {
    // Les sets d'aura des quatre autres : ceux du monstre lui-même sont lus sur son build.
    const externes = SETS_AURA.map((set) => ({ set, nombre: combattants.reduce((n, c, j) => (j === i ? n : n + c.propres[set]), 0) })).filter((e) => e.nombre > 0);
    const lead = leadEnDonjon(equipe[0]?.espece, m.espece);
    const reglage: DamageSetup = { ...DEFAULT_DAMAGE_SETUP, summonerSkills: 'normal', setsAuraExternes: externes, ...(lead ? { leaderSkill: lead } : {}) };
    return { id: m.id, element: m.espece.element, combattant: combattants[i], modificateurs: modificateursDuMonstre(m.detail), kit: kitDuCombat(m.detail), reglage };
  });
}

/**
 * Les conditions que le joueur impose à un monstre, comme dans l'Optimizer ;
 * un champ absent laisse la recherche décider.
 */
export interface ContraintesMembre {
  /** Les sets que le build doit porter, une entrée par activation (`BuildRequirement.sets`). */
  sets?: string[];
  /** Minimums et maximums sur les totaux de la fiche (`BuildRequirement.minStats`, `maxStats`). */
  min?: Partial<Record<StatKey, number>>;
  max?: Partial<Record<StatKey, number>>;
}

export interface OptionsRecherche {
  /** Runes gardées par emplacement et par paquet (`SearchParams.slotFilterCap`). */
  profondeur: number;
  /** Le temps laissé à la recherche de runes de chaque monstre, en ms. */
  budgetMs: number;
  /** Combien de builds, les meilleurs aux dégâts, sont rejoués dans le combat. */
  rejoues: number;
  /** Mode aléatoire, par build rejoué : le nombre d'issues au-delà duquel une vague est tirée, et ses tirages (moins que pour le verdict affiché). */
  issuesParBuild: number;
  tiragesParBuild: number;
  /** Chercher aussi la paire d'artéfacts de chaque monstre. */
  artefacts: boolean;
  /** Chercher aussi sa relique, parmi celles qui servent ses dégâts (`reliquesUtiles`). */
  reliques: boolean;
  /** Si un objectif échoue, essayer des sets Fight en plus de ceux du joueur. */
  aurasProactives: boolean;
  /** Le temps laissé aux relances (seuils de vitesse, sets Fight, échanges), en ms : passé ce délai, aucune ne commence. */
  tempsRelancesMs: number;
}

export const OPTIONS_RECHERCHE_PAR_DEFAUT: OptionsRecherche = {
  profondeur: 14,
  budgetMs: 10_000,
  rejoues: 24,
  issuesParBuild: 96,
  tiragesParBuild: 100,
  artefacts: true,
  reliques: true,
  aurasProactives: true,
  tempsRelancesMs: 180_000,
};

export interface EntreeRecherche {
  /** L'équipe dans l'ordre de jeu voulu ; le premier est le leader. */
  equipe: readonly MembreEquipe[];
  vagues: readonly (readonly EnnemiDuCombat[])[];
  cibles: readonly (number | null)[];
  /** La cible de l'équipe par vague (`EntreeCombat.visees`). */
  visees?: readonly (number | null)[];
  scenario: Scenario;
  /** Par identifiant de membre. */
  contraintes: Readonly<Record<string, ContraintesMembre>>;
  /** Les runes où chercher : l'inventaire du compte, moins ce que le joueur écarte. */
  runes: readonly RuneDetail[];
  artefacts: readonly ArtifactDetail[];
  /** Les reliques du compte. Une relique n'est pas réservée : plusieurs membres peuvent porter la même. */
  reliques: readonly RelicDetail[];
  options: OptionsRecherche;
}

/** Ce que la recherche a demandé au moteur pour un monstre, et ce qu'il a rendu. */
export interface BilanMembre {
  membre: string;
  /** Le premier coup que la recherche a noté : l'emplacement du sort, la vague et l'ennemi ; `null` sans sort de dégâts. */
  coupCle: { sort: number; vague: number; ennemi: number } | null;
  /** Les conditions envoyées au moteur, en totaux de la fiche : celles du joueur et celles du scénario. */
  minimums: Partial<Record<StatKey, number>>;
  maximums: Partial<Record<StatKey, number>>;
  /** Vitesse de combat minimale tirée du scénario, avant sa conversion en total de la fiche. */
  vitCombatMin: number | null;
  /** Les sets demandés au moteur : ceux du joueur, puis les sets Fight que la recherche ajoute. */
  sets: string[];
  /** Les sets Fight ajoutés par la recherche. */
  fight: number;
  /** Les runes de ce build que la première passe donnait à un autre membre : ce que les échanges et les partages lui ont apporté. */
  prises: number;
  explores: number;
  trouves: number;
  /** Le moteur s'est arrêté avant la fin, son temps écoulé : les builds gardés sont les meilleurs de ce qu'il a parcouru. */
  tronquee: boolean;
  /** Les runes libres ne font aucun build : le monstre garde de son équipement ce qu'aucun autre n'a pris. */
  sansBuild: boolean;
  /** Les conditions de vitesse tirées du scénario ont dû être levées pour trouver un build. */
  vitesseLevee: boolean;
  /** Aucun build ne tient les minimums et maximums du joueur : ils ont été levés, ses sets restent. */
  conditionsLevees: boolean;
  /** La vitesse de combat relevée à ce seuil pour gagner un tour utile ; `null` sans relance retenue. */
  palier: number | null;
  ms: number;
}

export interface ResultatRecherche {
  /** Un build par membre, dans l'ordre de l'équipe. */
  builds: GearSet[];
  bilans: BilanMembre[];
  /** Le verdict du scénario avec ces builds, au nombre de tirages du scénario. */
  verdict: VerdictScenario;
  /** Le verdict avec l'équipement porté, pour comparer. */
  verdictPorte: VerdictScenario;
  /** Des sets Fight ont été ajoutés par la recherche (`aurasProactives`). */
  aurasPosees: boolean;
  /** Le nombre d'échanges et de partages de runes retenus. */
  echanges: number;
  /** Le temps des relances s'est écoulé avant qu'elles soient toutes essayées. */
  ecourtee: boolean;
  /**
   * Les vitesses de combat visées, par membre : le jeu le moins cher sans tour
   * d'ennemi interdit (vitesses.ts). `null` : aucun jeu ne tient le scénario ;
   * la recherche demande alors seulement d'être plus rapide que les ennemis.
   */
  plan: number[] | null;
  /** La recherche n'a rien trouvé de mieux que l'équipement porté : `builds` et `verdict` sont les siens. */
  porteGarde: boolean;
}

export type EtapeRecherche =
  | { etape: 'vitesses' }
  | { etape: 'runes'; membre: string; rang: number; sur: number }
  | { etape: 'combats'; membre: string; rang: number; sur: number }
  | { etape: 'artefacts'; membre: string; rang: number; sur: number }
  | { etape: 'paliers' }
  | { etape: 'auras' }
  | { etape: 'echanges' }
  | { etape: 'verdict' };

const total = (gear: GearSet, cle: StatKey): number => computeStats(gear).find((r) => r.key === cle)?.total ?? 0;
const sansRunes = (fiche: GearSet): GearSet => ({ ...fiche, runes: [] });

/** La note qui départage deux équipes : la réussite d'abord, puis la note du combat, puis les marges au-delà du kill. */
export function noteDeRecherche(v: VerdictScenario): number {
  return v.reussite * 100 + v.note + 0.001 * v.vagues.reduce((s, w) => s + w.marge, 0);
}

/** L'ordre de passage : les porteurs d'une échéance d'abord (dans l'ordre des vagues), puis les autres dans l'ordre de jeu. */
export function ordreDePassage(equipe: readonly MembreEquipe[], scenario: Scenario): number[] {
  const porteurs: number[] = [];
  for (const o of scenario.objectifs) {
    const i = o.auPlusTard ? equipe.findIndex((m) => m.id === o.auPlusTard!.allie) : -1;
    if (i >= 0 && !porteurs.includes(i)) porteurs.push(i);
  }
  return [...porteurs, ...equipe.map((_, i) => i).filter((i) => !porteurs.includes(i))];
}

/**
 * La vitesse de combat minimale qu'un membre doit tenir pour que le scénario
 * reste possible : plus rapide que chaque ennemi qui ne doit pas jouer avant
 * le tour où il intervient. `null` : aucune.
 *
 * Tout allié plus rapide qu'un ennemi a toujours une barre plus haute que lui
 * (les barres partent de zéro à chaque vague et montent avec la vitesse) : il
 * joue donc son premier tour avant. Vrai pour un premier tour seulement, et
 * sans effet de barre ; le combat simulé reste le juge.
 */
export function vitesseMinimaleDuScenario(entree: Pick<EntreeRecherche, 'equipe' | 'vagues' | 'cibles' | 'scenario'>, rang: number): number | null {
  let min: number | null = null;
  entree.scenario.objectifs.forEach((o, v) => {
    if (o.sansTourEnnemi === 'libre') return;
    const echeance = o.auPlusTard ? entree.equipe.findIndex((m) => m.id === o.auPlusTard!.allie) : -1;
    // Après l'échéance dans l'ordre de jeu, le monstre n'a pas à jouer dans cette vague.
    if (echeance >= 0 && rang > echeance) return;
    const cible = entree.cibles[v] ?? null;
    const ennemis = o.sansTourEnnemi === 'cible' && cible !== null ? [entree.vagues[v][cible]] : entree.vagues[v];
    for (const e of ennemis) if (e && (min === null || e.vit + 1 > min)) min = e.vit + 1;
  });
  return min;
}

/** Ce que des runes ajoutent au plus à la vitesse de combat d'un monstre : la borne haute du jeu de vitesses. */
const VITESSE_DE_RUNES_MAX = 195;
/** Combien de paires d'artéfacts, les meilleures à la note rapide, sont rejouées dans le combat. */
const PAIRES_REJOUEES = 8;
/** Dans la note rapide, un coup porté avant l'échéance d'un objectif manqué, ou au tour d'échéance, pèse plus qu'un coup ordinaire. */
const POIDS_COUP_QUI_PRESSE = 3;
/** Le temps laissé au moins à chaque hypothèse d'un monstre, même quand la précédente a pris toute sa part. */
const TEMPS_MIN_PAR_HYPOTHESE_MS = 250;
/** Combien de seuils de vitesse un monstre essaie l'un après l'autre pour gagner des tours, chacun à partir du précédent retenu. */
const PALIERS_ESSAYES_MAX = 2;
/** Combien de coups d'un monstre le moteur note au plus : celui de l'objectif le plus en retard, et celui d'une échéance qu'il porte. */
const COUPS_CLES_MAX = 2;
/** Combien d'échanges sont retenus au plus : chacun rouvre une ronde d'essais. */
const ECHANGES_RETENUS_MAX = 6;
/** Combien de partages sont retenus au plus : chacun rouvre un tour d'essais sur toutes les paires de monstres. */
const PARTAGES_RETENUS_MAX = 12;
/** Scénario aléatoire : combien de partages, les meilleurs au combat figé, sont rejoués sur les issues tirées. */
const PARTAGES_REJOUES = 3;
/** En deçà, deux notes d'équipe sont tenues pour égales. */
const ECART_DE_NOTE = 1e-9;
const EMPLACEMENTS = [1, 2, 3, 4, 5, 6] as const;

/** Ces runes activent-elles tous les sets demandés, autant de fois que demandés ? La règle du jeu, joker Intangible compris (`activeSets`). */
export function setsTenus(runes: readonly RuneDetail[], demandes: readonly string[]): boolean {
  if (demandes.length === 0) return true;
  const actifs = activeSets(runes.map((r) => r.set));
  const combien = (liste: readonly string[], cle: string) => liste.reduce((n, s) => n + (s === cle ? 1 : 0), 0);
  return [...new Set(demandes)].every((cle) => combien(actifs, cle) >= combien(demandes, cle));
}

/** Ce que la note de l'objectif lit hors des paramètres de la recherche : la fiche (sa relique), le coup noté, son réglage. */
interface NoteDeLaRecherche {
  fiche: GearSet;
  realDamage: RealDamageContext | null;
  reglage: DamageSetup;
  element: ElementKey | null;
}

/**
 * La recherche de l'Optimizer menée au bout, dont on garde les `combien`
 * meilleurs builds selon la note de l'objectif lancé, du meilleur au moins
 * bon. Le chemin de l'écran au-delà du plafond, sur un seul fil : la note et
 * ce qu'elle lit hors de la recherche viennent du contexte de résultat
 * (`noteDuLancement`, `noteHorsRechercheDe`), les candidats sont versés à la
 * sélection (`SelectionDesMeilleurs`) à chaque point de passage, et son seuil
 * remonte à l'appariement (`SeuilDeNote`), qui saute les paires qui ne
 * peuvent pas le dépasser. Sans ce seuil, un inventaire de plusieurs milliers
 * de runes ne se parcourt pas dans le temps laissé.
 *
 * ⚠️ La construction est celle de `searchBuildsSteps` (la rétention seule),
 * pas le tri des demi-builds utiles de l'écran, qui passe par ses Workers.
 */
function meilleursBuilds(
  params: SearchParams,
  note: NoteDeLaRecherche,
  combien: number
): { candidats: BuildCandidate[]; explores: number; trouves: number; tronquee: boolean } {
  const auDela: SearchParams = { ...params, auDelaDuPlafond: true, maxCollected: combien };
  const contexte = contexteResultat({
    params: auDela, fiche: note.fiche, resolution: null, realDamage: note.realDamage, damageSetup: note.reglage,
    exclusive: { setup: note.reglage, element: note.element }, signature: '', idInventaire: 0, idEspece: null, toutVerifier: false,
  });
  const noter = noteDuLancement(contexte);
  const recherche: SearchParams = { ...auDela, noteHorsRecherche: noteHorsRechercheDe(contexte) };
  const prepared = prepareSearch(recherche);
  // Un emplacement vide après les élagages sûrs : aucun build n'existe.
  if (!prepared) return { candidats: [], explores: 0, trouves: 0, tronquee: false };
  const drainer = <T,>(gen: Generator<unknown, T, void>): T => {
    let etape = gen.next();
    while (!etape.done) etape = gen.next();
    return etape.value;
  };
  const moitieA = drainer(construireMoitieTypee('A', [0, 1, 2], prepared, prepared.maxSetsForA, recherche.combosOrderMode));
  const moitieB = drainer(construireMoitieTypee('B', [3, 4, 5], prepared, prepared.maxSetsForB, recherche.combosOrderMode));
  const { bucketsA, bucketsB } = compartimentsDuParcours(prepared, recherche, moitieA, moitieB);
  const espace = analyserEspace(prepared, bucketsA, bucketsB);
  const selection = new SelectionDesMeilleurs(combien, noter, undefined, colonneDuLancement(contexte));
  const seuil = new SeuilDeNote();
  const collecte = creerColonnesCandidats();
  const verser = () => {
    const blocs = extraireBlocs(collecte);
    if (blocs.length === 0) return;
    selection.recevoir(blocs);
    seuil.relever(selection.seuilDEntree);
  };
  const gen = apparierRapide(prepared, bucketsA, bucketsB, {
    collecte, espace, auDela: { objectif: recherche.objective ?? 'efficience', horsRecherche: recherche.noteHorsRecherche, seuil },
  });
  let etape = gen.next();
  while (!etape.done) {
    verser();
    etape = gen.next();
  }
  verser();
  const candidats = selection.trouves > 0 ? selection.sceller(selection.trouves) : [];
  const notes = new Map(candidats.map((c) => [c, noter(c) ?? -Infinity]));
  candidats.sort((a, b) => notes.get(b)! - notes.get(a)!);
  return { candidats: candidats.slice(0, combien), explores: etape.value.explored, trouves: selection.trouves, tronquee: etape.value.truncated };
}

/** Les stats que lit la note « Dégâts réels » d'un coup : celles que l'Optimizer donne à sa recherche. */
function statsDuCoup(c: RealDamageContext): StatKey[] {
  return damageRelevantStats(
    c.profile, c.passifs, c.setup, c.critSiPlusRapide, c.bonusDegatsSelonVit,
    c.monsterWide.critRateSelonVit ?? null, c.monsterWide.bonusEcartDef ?? null,
    c.monsterWide.bonusFixeMaxHpPropre != null || c.monsterWide.bonusSacrifice != null,
    c.bonusDegatsSelonCr, c.bonusDegatsSelonDef, c.bonusSiAtqSeuil, c.monsterWide
  );
}

const STATS_DE_RELIQUE = ['hp', 'atk', 'def'] as const;

/** Parmi les stats qu'une relique porte, celles que lisent les sorts de dégâts de ce monstre. */
export function statsDeReliqueDe(allie: AllieDuCombat): Set<StatKey> {
  const stats = new Set<StatKey>();
  for (const sort of allie.kit.sorts) {
    if (!sort.profil) continue;
    const lues = statsDuCoup(contexteDegatsReels(allie.modificateurs, sort.profil, allie.reglage, allie.element, artifactDamageProfile([])));
    for (const s of STATS_DE_RELIQUE) if (lues.includes(s)) stats.add(s);
  }
  return stats;
}

/**
 * Les reliques qui servent les dégâts d'un monstre (règle donnée par
 * l'utilisateur) : la stat principale est une de celles que ses sorts de
 * dégâts lisent, ou la propriété unique augmente une de ces stats ou les
 * dégâts infligés. Une seule par jeu de valeurs, la plus petite `id` : deux
 * reliques identiques ne se distinguent pas, et une relique n'est pas
 * réservée à un monstre.
 */
export function reliquesUtiles(inventaire: readonly RelicDetail[], stats: ReadonlySet<StatKey>): RelicDetail[] {
  const parValeurs = new Map<string, RelicDetail>();
  for (const r of inventaire) {
    const principale = RELIC_MAIN[r.main.code]?.stat;
    const nature = r.unique ? relicUniqueNature(r.unique.type) : undefined;
    const sert =
      (principale != null && stats.has(principale))
      || nature?.sorte === 'degatsInfliges'
      || (nature?.sorte === 'buffStat' && stats.has(nature.stat));
    if (!sert) continue;
    const cle = [r.main.code, r.main.value, r.unique?.type ?? '', r.unique?.tranche ?? '', r.unique?.percent ?? ''].join(':');
    const connue = parValeurs.get(cle);
    if (!connue || r.id < connue.id) parValeurs.set(cle, r);
  }
  return [...parValeurs.values()].sort((a, b) => a.id - b.id);
}

/** Ce que le combat figé dit d'une vague à la recherche. */
export interface LectureVague {
  vague: number;
  atteint: boolean;
  marge: number;
  /** Les tours d'alliés jusqu'au moment où se lit la marge de l'objectif (`rangDeLaMarge`), dans l'ordre : ceux dont les dégâts comptent. */
  tours: TourAllie[];
  /** L'ennemi à abattre le moins entamé à ce moment : celui qui décide de la marge. */
  limitant: number;
}

/** Les vagues commencées d'un combat figé, lues pour la recherche. Le combat doit porter son journal. */
export function lireCombat(issue: IssueCombat, scenario: Scenario, entree: Pick<EntreeRecherche, 'vagues' | 'cibles'>): LectureVague[] {
  return issue.vagues.map((vague, v) => {
    const objectif = scenario.objectifs[v];
    const cible = entree.cibles[v] ?? null;
    const jugement = jugerVague(vague, objectif, cible);
    const tours = issue.tours.filter((t): t is TourAllie => t.camp === 'allie' && t.vague === v).slice(0, rangDeLaMarge(vague, objectif, cible) + 1);
    const ennemis = entree.vagues[v];
    const recus = ennemis.map(() => 0);
    for (const t of tours) for (const c of t.cibles) recus[c.ennemi] += c.degats;
    const aAbattre = cible !== null ? [cible] : ennemis.map((_, e) => e);
    const limitant = aAbattre.reduce((m, e) => (recus[e] / ennemis[e].pv < recus[m] / ennemis[m].pv ? e : m), aAbattre[0]);
    return { vague: v, atteint: jugement.atteint, marge: jugement.marge, tours, limitant };
  });
}

/** Les vagues dans l'ordre du besoin : un objectif manqué d'abord (dans l'ordre du combat), puis les objectifs tenus, de la marge la plus courte à la plus large. */
function ordreDuBesoin(lectures: readonly LectureVague[]): LectureVague[] {
  return [...lectures].sort((a, b) => (a.atteint !== b.atteint ? (a.atteint ? 1 : -1) : a.atteint ? a.marge - b.marge : a.vague - b.vague));
}

export interface CoupCle {
  tour: TourAllie;
  ennemi: number;
}

/** Le coup le plus fort de ces tours, sur cet ennemi seulement quand il est donné. */
function coupLePlusFort(tours: readonly TourAllie[], ennemi: number | null): CoupCle | null {
  let fort: CoupCle | null = null;
  let degats = -1;
  for (const t of tours) {
    for (const c of t.cibles) {
      if (ennemi !== null && c.ennemi !== ennemi) continue;
      if (c.degats > degats) {
        degats = c.degats;
        fort = { tour: t, ennemi: c.ennemi };
      }
    }
  }
  return fort;
}

/** Le coup du tour d'échéance que ce membre porte dans la vague, sur la cible la plus dure à tuer : celle dont le sort entame la plus petite part des PV. */
function coupDEcheance(lecture: LectureVague, membre: string, scenario: Scenario): CoupCle | null {
  const echeance = scenario.objectifs[lecture.vague]?.auPlusTard;
  if (echeance?.allie !== membre) return null;
  const tour = lecture.tours.find((t) => t.allie === membre && t.tour === echeance.tour);
  if (!tour) return null;
  let pire: CoupCle | null = null;
  let part = Infinity;
  for (const c of tour.cibles) {
    const p = c.degats / Math.max(1, c.pvAvant);
    if (p < part) {
      part = p;
      pire = { tour, ennemi: c.ennemi };
    }
  }
  return pire;
}

/** Le coup de ce membre qui compte pour l'objectif de la vague : celui de l'échéance qu'il y porte, sinon son plus fort sur l'ennemi qui décide de la marge. */
function coupDansLaVague(lecture: LectureVague, membre: string, scenario: Scenario): CoupCle | null {
  const siens = lecture.tours.filter((t) => t.allie === membre && t.cibles.length > 0);
  if (siens.length === 0) return null;
  return coupDEcheance(lecture, membre, scenario) ?? coupLePlusFort(siens, lecture.limitant) ?? coupLePlusFort(siens, null);
}

/**
 * Les coups que le moteur note pour ce membre, `COUPS_CLES_MAX` au plus :
 *  - celui qui compte pour l'objectif le plus en retard où il inflige des
 *    dégâts à temps (`ordreDuBesoin`). Des dégâts intermédiaires y pèsent
 *    comme le coup final : c'est leur somme qui tue ;
 *  - celui d'une échéance qu'il porte, qui reste à tenir même quand un autre
 *    objectif presse plus.
 * Sans coup porté à temps dans aucune vague : son plus gros coup du combat.
 * Vide : il n'inflige aucun dégât que le modèle calcule.
 */
export function coupsClesDe(lectures: readonly LectureVague[], tours: readonly TourAllie[], membre: string, scenario: Scenario): CoupCle[] {
  const cles: CoupCle[] = [];
  const ajouter = (c: CoupCle | null) => {
    if (c && cles.length < COUPS_CLES_MAX && !cles.some((x) => x.tour === c.tour && x.ennemi === c.ennemi)) cles.push(c);
  };
  const parBesoin = ordreDuBesoin(lectures);
  ajouter(parBesoin.map((l) => coupDansLaVague(l, membre, scenario)).find((c) => c !== null) ?? null);
  ajouter(parBesoin.map((l) => coupDEcheance(l, membre, scenario)).find((c) => c !== null) ?? null);
  if (cles.length === 0) ajouter(coupLePlusFort(tours.filter((t) => t.allie === membre), null));
  return cles;
}

/** La part des PV à abattre que chaque membre inflige à temps, toutes vagues confondues : ce qu'il pèse dans les objectifs. */
function partsDeDegats(lectures: readonly LectureVague[], equipe: readonly MembreEquipe[], vagues: EntreeRecherche['vagues']): number[] {
  return equipe.map((m) => {
    let part = 0;
    for (const l of lectures) for (const t of l.tours) if (t.allie === m.id) for (const c of t.cibles) part += c.degats / vagues[l.vague][c.ennemi].pv;
    return part;
  });
}

/**
 * Les membres à qui un échange peut servir, dans l'ordre où les essayer :
 * pour chaque objectif manqué, dans l'ordre du combat, ceux qui y infligent
 * des dégâts à temps, du plus gros porteur de dégâts sur l'ennemi qui décide
 * de la marge au plus petit.
 */
export function demandeursDEchange(lectures: readonly LectureVague[], verdict: VerdictScenario, equipe: readonly MembreEquipe[]): number[] {
  const demandeurs: number[] = [];
  for (const l of lectures) {
    const v = verdict.vagues[l.vague];
    if (!v || v.commencee <= 0 || v.atteint >= v.commencee - ECART_DE_NOTE) continue;
    const portes = equipe.map((m) => {
      let surLeLimitant = 0;
      let enTout = 0;
      for (const t of l.tours) {
        if (t.allie !== m.id) continue;
        for (const c of t.cibles) {
          enTout += c.degats;
          if (c.ennemi === l.limitant) surLeLimitant += c.degats;
        }
      }
      return { surLeLimitant, enTout };
    });
    const rangs = equipe.map((_, i) => i).filter((i) => portes[i].enTout > 0);
    rangs.sort((a, b) => portes[b].surLeLimitant - portes[a].surLeLimitant || portes[b].enTout - portes[a].enTout || a - b);
    for (const i of rangs) if (!demandeurs.includes(i)) demandeurs.push(i);
  }
  return demandeurs;
}

/**
 * La note rapide d'un build pour un membre, les autres gardant les leurs : la
 * somme des dégâts de ses coups du combat figé, chacun rapporté aux PV de sa
 * cible ; un coup qui presse pèse plus (`POIDS_COUP_QUI_PRESSE`). Elle monte
 * avec chaque ligne d'artéfact et chaque relique qui sert un de ses coups,
 * sans rejouer le combat : c'est ce que sondent le préfiltre des paires
 * d'artéfacts et le choix de la relique.
 */
function noteRapideDe(
  equipe: readonly MembreEquipe[],
  builds: readonly GearSet[],
  i: number,
  entree: Pick<EntreeRecherche, 'vagues' | 'cibles' | 'visees'>,
  scenario: Scenario
): (build: GearSet) => number {
  const allies = equipeAuCombat(equipe, builds);
  const allie = allies[i];
  const amplifie = amplificationDeLEquipe(allies);
  const journal = simulerCombat({ allies, vagues: entree.vagues, cibles: entree.cibles, visees: entree.visees, decisions: scenario.decisions }, null, { journal: true });
  const lectures = lireCombat(journal, scenario, entree);
  const coups: { contexte: Parameters<typeof coupsDuCombattant>[1]; poids: number }[] = [];
  for (const t of journal.tours) {
    if (t.camp !== 'allie' || t.allie !== allie.id) continue;
    const sort = allie.kit.sorts.find((s) => s.slot === t.sort);
    if (!sort?.profil) continue;
    const lecture = lectures[t.vague];
    const echeance = scenario.objectifs[t.vague]?.auPlusTard;
    const presse = (lecture !== undefined && !lecture.atteint && lecture.tours.includes(t)) || (echeance?.allie === allie.id && echeance.tour === t.tour);
    for (const c of t.cibles) {
      const ennemi = entree.vagues[t.vague][c.ennemi];
      const pvPct = (c.pvAvant / ennemi.pv) * 100;
      const setup = reglageDuCoup(
        allie, sort, ennemi,
        { buffAtq: t.buffAtq, buffVit: t.buffVit, defBreak: c.defBreak, marque: c.marque, ralenti: c.ralenti, pvPct },
        amplifie, c.critiques > 0, passifOppose(ennemi, sort, allie.element, pvPct)
      );
      coups.push({ contexte: { ...contexteDegatsSansArtefacts(allie.modificateurs, sort.profil, setup, allie.element), setup }, poids: (presse ? POIDS_COUP_QUI_PRESSE : 1) / ennemi.pv });
    }
  }
  return (build) => {
    const combattant = combattantDuBuild(build, equipe[i].espece.element);
    let note = 0;
    for (const c of coups) note += c.poids * coupsDuCombattant(combattant, c.contexte).reduce((s, coup) => s + coup.degats, 0);
    return note;
  };
}

/** Ce qu'une recherche d'un monstre a de particulier, hors de la première passe. */
interface Essai {
  /** Les sets Fight demandés en plus de ceux du joueur. */
  fight: number;
  /** Une vitesse de combat minimale de plus : celle d'un tour utile gagné. */
  palier: number | null;
  /** Échange : les membres, par leur rang, dont ce monstre peut prendre les runes et les artéfacts. */
  prendA?: ReadonlySet<number>;
  /** La première passe : sans build, le monstre garde de son équipement ce qu'aucun autre n'a pris. Ailleurs, un essai sans build ne touche à rien. */
  premier?: boolean;
}

/**
 * La recherche entière, en générateur : un point de passage par étape, pour
 * que l'appelant (un Worker) dise où elle en est. Le résultat est rendu à la
 * fin.
 */
export function* rechercherEquipe(entree: EntreeRecherche): Generator<EtapeRecherche, ResultatRecherche, void> {
  const { equipe, scenario, options } = entree;
  const combat = (builds: readonly GearSet[]) => ({ allies: equipeAuCombat(equipe, builds), vagues: entree.vagues, cibles: entree.cibles, visees: entree.visees });
  // Pendant la recherche, un verdict moins cher que celui qu'on affiche ; `auComplet` : celui de l'écran.
  const juger = (builds: readonly GearSet[], auComplet = false) =>
    evaluerScenario(combat(builds), scenario, auComplet ? {} : { issuesMax: options.issuesParBuild, tirages: options.tiragesParBuild });
  const builds: GearSet[] = equipe.map((m) => m.fiche);
  const verdictPorte = evaluerScenario(combat(builds), scenario);
  const ordre = ordreDePassage(equipe, scenario);
  const fixes = new Set<number>();
  const runesPrises = new Set<number>();
  const artefactsPris = new Set<number>();
  const bilans: BilanMembre[] = [];
  // Le combat figé avec les builds du moment : il dit quels coups comptent pour quels objectifs, et dans quel état sont leurs cibles.
  const lire = () => {
    const issue = simulerCombat({ ...combat(builds), decisions: scenario.decisions }, null, { journal: true });
    return { tours: issue.tours.filter((t): t is TourAllie => t.camp === 'allie'), lectures: lireCombat(issue, scenario, entree) };
  };

  // Le jeu de vitesses de l'équipe, cherché avant les builds : entre la vitesse sans rune de chacun et ce que
  // des runes peuvent y ajouter, dans les bornes que le joueur pose sur la vitesse de sa fiche.
  yield { etape: 'vitesses' };
  const alliesNus = equipeAuCombat(equipe, equipe.map((m) => sansRunes(m.fiche)));
  const nus = alliesNus.map(vitesseDeCombat);
  // Ce que le combat ajoute à la vitesse et au taux crit de la fiche (tour de vitesse, lead, auras) : rien n'y dépend des runes.
  const ajoutsVit = equipe.map((m, k) => nus[k] - total(sansRunes(m.fiche), 'spd'));
  const plan = planDeVitesses(
    combat(builds), scenario,
    equipe.map((m, k) => Math.max(nus[k], (entree.contraintes[m.id]?.min?.spd ?? 0) + ajoutsVit[k])),
    equipe.map((m, k) => Math.min(nus[k] + VITESSE_DE_RUNES_MAX, (entree.contraintes[m.id]?.max?.spd ?? Infinity) + ajoutsVit[k]))
  );

  const chercher = function* (i: number, essai: Essai): Generator<EtapeRecherche, BilanMembre, void> {
    const membre = equipe[i];
    const debut = Date.now();
    const rang = ordre.indexOf(i) + 1;
    yield { etape: 'runes', membre: membre.id, rang, sur: equipe.length };
    const allies = equipeAuCombat(equipe, builds);
    const allie = allies[i];
    const reference = lire();
    const cles = coupsClesDe(reference.lectures, reference.tours, membre.id, scenario);
    const contraintes = entree.contraintes[membre.id] ?? {};
    const duJoueur = { min: contraintes.min ?? {}, max: contraintes.max ?? {} };
    const sets = [...(contraintes.sets ?? []), ...Array.from({ length: essai.fight }, () => 'fight')];

    // Conditions de la fiche. Le total de vitesse demandé retranche ce que le combat ajoute (tour de vitesse, lead).
    const nu = sansRunes(membre.fiche);
    const allieNu = equipeAuCombat(equipe, builds.map((b, j) => (j === i ? nu : b)))[i];
    const ajoutVit = ajoutsVit[i];
    const ajoutTc = tauxCritAuCombat(allieNu.combattant.stats, allieNu.reglage, allieNu.element, allieNu.modificateurs.monsterWide) - total(nu, 'cr');
    const duScenario = plan ? plan.vitesses[i] : vitesseMinimaleDuScenario(entree, i);
    // L'ordre de jeu : pas plus lent qu'un monstre déjà fixé qui joue après lui, pas plus rapide qu'un qui joue avant.
    let apres: number | null = null;
    let avant: number | null = null;
    for (const j of fixes) {
      const v = vitesseDeCombat(allies[j]);
      if (j > i) apres = apres === null ? v : Math.max(apres, v);
      if (j < i) avant = avant === null ? v : Math.min(avant, v);
    }
    const vitCombatMin = [duScenario, apres, essai.palier].reduce<number | null>((m, v) => (v === null ? m : m === null ? v : Math.max(m, v)), null);
    const minimums: Partial<Record<StatKey, number>> = { ...duJoueur.min };
    const maximums: Partial<Record<StatKey, number>> = { ...duJoueur.max };
    if (vitCombatMin !== null) minimums.spd = Math.max(duJoueur.min.spd ?? 0, Math.ceil(vitCombatMin - ajoutVit));
    if (avant !== null) maximums.spd = Math.min(duJoueur.max.spd ?? Infinity, Math.floor(avant - ajoutVit));

    // Les pièces où chercher : celles que personne n'a prises, et dans un échange celles des membres qu'il peut voler.
    const runesOuvertes = new Set<number>();
    const artefactsOuverts = new Set<number>();
    for (const j of essai.prendA ?? []) {
      for (const r of builds[j].runes) runesOuvertes.add(r.id);
      for (const a of builds[j].artifacts) artefactsOuverts.add(a.id);
    }
    const artefactLibre = (id: number) => !artefactsPris.has(id) || artefactsOuverts.has(id);
    // Les artéfacts et la relique du build du moment (ceux du compte à la première passe) : ce que la note du moteur lit pendant la recherche de runes.
    const artefactsDeDepart = builds[i].artifacts.filter((a) => artefactLibre(a.id));

    // La relique : celles qui servent ses dégâts, celle qu'il porte toujours parmi elles.
    const reliques: RelicDetail[] = [];
    if (options.reliques) {
      for (const r of [builds[i].relic, membre.fiche.relic, ...reliquesUtiles(entree.reliques, statsDeReliqueDe(allie))]) {
        if (r && !reliques.some((x) => x.id === r.id)) reliques.push(r);
      }
    }
    const tientLesBornes = (build: GearSet) =>
      STATS_DE_RELIQUE.every((s) => {
        if (duJoueur.min[s] == null && duJoueur.max[s] == null) return true;
        const v = total(build, s);
        return v >= (duJoueur.min[s] ?? -Infinity) && v <= (duJoueur.max[s] ?? Infinity);
      });
    // La meilleure relique pour ce build à la note rapide ; à note égale, celle qu'il porte déjà.
    const reliquePour = (build: GearSet, lesBuilds: readonly GearSet[]): RelicDetail | undefined => {
      if (reliques.length < 2) return reliques[0] ?? build.relic;
      const noteRapide = noteRapideDe(equipe, lesBuilds, i, entree, scenario);
      const choix = bestRelicForBuild(
        reliques,
        (r) => {
          const avecElle = { ...build, relic: r };
          return tientLesBornes(avecElle) ? noteRapide(avecElle) : 'infaisable';
        },
        { equipee: build.relic, departagePortee: true }
      );
      return choix?.relique ?? build.relic;
    };
    const reliqueDeDepart = reliquePour(builds[i], builds);

    // Les coups notés par le moteur : le même réglage que celui de la simulation, critique ou non.
    const contexteDuCoup = (cle: CoupCle, critique: boolean): RealDamageContext | null => {
      const sort = allie.kit.sorts.find((s) => s.slot === cle.tour.sort);
      const touchee = cle.tour.cibles.find((c) => c.ennemi === cle.ennemi);
      const ennemi = entree.vagues[cle.tour.vague][cle.ennemi];
      if (!sort?.profil || !touchee || !ennemi) return null;
      const pvPct = (touchee.pvAvant / ennemi.pv) * 100;
      const reglage = reglageDuCoup(
        allie, sort, ennemi,
        { buffAtq: cle.tour.buffAtq, buffVit: cle.tour.buffVit, defBreak: touchee.defBreak, marque: touchee.marque, ralenti: touchee.ralenti, pvPct },
        amplificationDeLEquipe(allies), critique, passifOppose(ennemi, sort, allie.element, pvPct)
      );
      return contexteDegatsReels(allie.modificateurs, sort.profil, reglage, allie.element, artifactDamageProfile(artefactsDeDepart));
    };
    const notes = cles.map((cle) => ({ cle, sansCritique: contexteDuCoup(cle, false) })).filter((n) => n.sansCritique !== null);
    const premiere = notes[0];
    const coupCle: BilanMembre['coupCle'] = premiere && premiere.cle.tour.sort !== null
      ? { sort: premiere.cle.tour.sort, vague: premiere.cle.tour.vague, ennemi: premiere.cle.ennemi }
      : null;

    // Deux hypothèses pour un coup de dégâts, que le combat départage : le coup est critique, et le build
    // porte alors 100 % de taux crit au combat ; ou il ne l'est pas, et rien n'est demandé au taux crit.
    // Chercher le coup critique sans imposer le taux rendrait des builds de dégâts critiques qui ne critiquent pas.
    interface Hypothese {
      contexte: RealDamageContext | null;
      /** Le taux crit minimal de la fiche sous cette hypothèse, celui du joueur compris. */
      tcMin: number | null;
    }
    const tcPourCritiquer = Math.max(0, Math.ceil(100 - ajoutTc));
    const critiquePossible = !allie.modificateurs.critInterdit && (maximums.cr == null || maximums.cr >= tcPourCritiquer);
    const hypotheses: Hypothese[] = [];
    for (const n of notes) {
      if (critiquePossible) hypotheses.push({ contexte: contexteDuCoup(n.cle, true), tcMin: Math.max(minimums.cr ?? 0, tcPourCritiquer) });
      // Un taux crit du joueur qui fait déjà critiquer tous les coups : l'hypothèse sans critique n'a plus lieu d'être.
      if (!critiquePossible || (minimums.cr ?? 0) < tcPourCritiquer) hypotheses.push({ contexte: n.sansCritique, tcMin: minimums.cr ?? null });
    }
    // Aucun coup de dégâts : le moteur cherche à l'efficience.
    if (hypotheses.length === 0) hypotheses.push({ contexte: null, tcMin: minimums.cr ?? null });

    const pool = poolDeRecherche(entree.runes.filter((r) => !runesPrises.has(r.id) || runesOuvertes.has(r.id)), SIMULATION_RUNES_AUCUNE);
    const runeById = new Map(pool.map((r) => [r.id, r]));
    const lancer = (h: Hypothese, min: Partial<Record<StatKey, number>>, max: Partial<Record<StatKey, number>>, maxMs: number, combien: number) => {
      const minStats = h.tcMin != null && h.tcMin > 0 ? { ...min, cr: h.tcMin } : min;
      const requirement: BuildRequirement = { sets, minStats, ...(Object.keys(max).length > 0 ? { maxStats: max } : {}) };
      const realDamage = h.contexte;
      const params: SearchParams = {
        base: membre.fiche.base,
        artifacts: artefactsDeDepart,
        relic: reliqueDeDepart,
        pool,
        requirement,
        metric: 'eff',
        objective: realDamage ? 'degats_reels' : 'efficience',
        ...(realDamage ? { objectiveStats: statsDuCoup(realDamage) } : {}),
        maxMs,
        slotFilterCap: options.profondeur,
      };
      // La note de l'Optimizer sur le coup noté, effet unique de la relique compris ; l'efficience sans coup.
      return meilleursBuilds(
        params,
        { fiche: { ...membre.fiche, artifacts: artefactsDeDepart, relic: reliqueDeDepart }, realDamage, reglage: realDamage?.setup ?? allie.reglage, element: allie.element },
        combien
      );
    };
    interface Trouve {
      candidat: BuildCandidate;
      contexte: RealDamageContext | null;
    }
    // Une passe : chaque hypothèse cherchée sous les mêmes conditions, leurs meilleurs builds réunis.
    // Le temps du monstre se partage entre ses hypothèses, la dernière prenant ce que les autres ont laissé.
    const passe = (lesHypotheses: readonly Hypothese[], min: Partial<Record<StatKey, number>>, max: Partial<Record<StatKey, number>>) => {
      const trouves: Trouve[] = [];
      const vus = new Set<string>();
      const fin = Date.now() + options.budgetMs;
      const combien = Math.max(1, Math.ceil(options.rejoues / lesHypotheses.length));
      let explores = 0;
      let nombre = 0;
      let tronquee = false;
      lesHypotheses.forEach((h, k) => {
        const reste = Math.max(0, fin - Date.now());
        const part = k === lesHypotheses.length - 1 ? reste : Math.min(reste, options.budgetMs / lesHypotheses.length);
        const r = lancer(h, min, max, Math.max(TEMPS_MIN_PAR_HYPOTHESE_MS, part), combien);
        explores += r.explores;
        nombre += r.trouves;
        tronquee = tronquee || r.tronquee;
        for (const candidat of r.candidats) {
          const signature = [...candidat.runeIds].sort((a, b) => a - b).join(',');
          if (vus.has(signature)) continue;
          vus.add(signature);
          trouves.push({ candidat, contexte: h.contexte });
        }
      });
      return { trouves, explores, nombre, tronquee };
    };
    // Le taux crit de chaque passe vient de son hypothèse.
    const { cr: _tcDuJoueur, ...sansTc } = minimums;
    let resultat = passe(hypotheses, sansTc, maximums);
    let vitesseLevee = false;
    // Sans build : les conditions de vitesse tirées du scénario et de l'ordre de jeu sont levées, celles du joueur restent.
    if (resultat.trouves.length === 0 && essai.palier === null && (duScenario !== null || apres !== null || avant !== null)) {
      const { cr: _tc, ...minDuJoueur } = duJoueur.min;
      const relance = passe(hypotheses, minDuJoueur, duJoueur.max);
      if (relance.trouves.length > 0) {
        resultat = relance;
        vitesseLevee = true;
      }
    }
    // Toujours sans build : les minimums et maximums du joueur tombent aussi, et le coup n'est plus supposé
    // critique. Les sets restent : ceux du joueur, et ceux de l'essai des sets Fight.
    let conditionsLevees = false;
    if (resultat.trouves.length === 0 && essai.palier === null && (Object.keys(minimums).length > 0 || Object.keys(maximums).length > 0)) {
      const relance = passe([{ contexte: premiere?.sansCritique ?? null, tcMin: null }], {}, {});
      if (relance.trouves.length > 0) {
        resultat = relance;
        vitesseLevee = false;
        conditionsLevees = true;
      }
    }
    const bilan: BilanMembre = {
      membre: membre.id, coupCle, minimums, maximums, vitCombatMin, sets, fight: essai.fight, prises: 0,
      explores: resultat.explores, trouves: resultat.nombre, tronquee: resultat.tronquee,
      sansBuild: resultat.trouves.length === 0, vitesseLevee, conditionsLevees, palier: essai.palier, ms: 0,
    };
    if (resultat.trouves.length === 0) {
      if (essai.premier) {
        builds[i] = { ...membre.fiche, runes: membre.fiche.runes.filter((r) => !runesPrises.has(r.id)), artifacts: membre.fiche.artifacts.filter((a) => !artefactsPris.has(a.id)) };
        for (const r of builds[i].runes) runesPrises.add(r.id);
        for (const a of builds[i].artifacts) artefactsPris.add(a.id);
        fixes.add(i);
      }
      bilan.ms = Date.now() - debut;
      return bilan;
    }

    // Les meilleurs à la note du moteur, rejoués dans le combat : le juge. À note d'équipe égale, le build
    // qui prend le moins de runes aux autres, puis celui qui tue le plus large.
    const buildDe = (c: BuildCandidate): GearSet => ({
      base: membre.fiche.base,
      runes: c.runeIds.map((id) => runeById.get(id)).filter((r): r is RuneDetail => r != null),
      artifacts: artefactsDeDepart,
      relic: reliqueDeDepart,
    });
    // L'équipe avec ce build. Dans un échange, une rune prise à un autre est jugée comme un troc : il reçoit
    // en retour celle que ce monstre portait à cet emplacement (rien, s'il n'en portait pas), et un artéfact
    // pris lui est retiré. Sans cela la pièce compterait deux fois dans le combat, et le build qui dépouille
    // le plus les autres paraîtrait le meilleur.
    const avec = (build: GearSet): GearSet[] => {
      const voles = essai.prendA;
      if (!voles || voles.size === 0) return builds.map((b, j) => (j === i ? build : b));
      const runesDuBuild = new Set(build.runes.map((r) => r.id));
      const artefactsDuBuild = new Set(build.artifacts.map((a) => a.id));
      return builds.map((b, j) => {
        if (j === i) return build;
        if (!voles.has(j) || !(b.runes.some((r) => runesDuBuild.has(r.id)) || b.artifacts.some((a) => artefactsDuBuild.has(a.id)))) return b;
        return {
          ...b,
          runes: b.runes.flatMap((r) => {
            if (!runesDuBuild.has(r.id)) return [r];
            const rendue = builds[i].runes.find((x) => x.slot === r.slot && !runesDuBuild.has(x.id));
            return rendue ? [rendue] : [];
          }),
          artifacts: b.artifacts.filter((a) => !artefactsDuBuild.has(a.id)),
        };
      });
    };
    interface Cote {
      note: number;
      prises: number;
      marges: number;
    }
    const mieux = (a: Cote, b: Cote) =>
      Math.abs(a.note - b.note) > ECART_DE_NOTE ? a.note > b.note : a.prises !== b.prises ? a.prises < b.prises : a.marges > b.marges;
    const rejoues = resultat.trouves;
    let meilleur = buildDe(rejoues[0].candidat);
    let contexteRetenu = rejoues[0].contexte;
    let cote: Cote | null = null;
    for (let k = 0; k < rejoues.length; k++) {
      if (k % 8 === 0) yield { etape: 'combats', membre: membre.id, rang, sur: equipe.length };
      const rejoue = buildDe(rejoues[k].candidat);
      const verdict = juger(avec(rejoue));
      const laSienne: Cote = {
        note: verdict.reussite * 100 + verdict.note,
        prises: rejoue.runes.reduce((n, r) => n + (runesPrises.has(r.id) ? 1 : 0), 0),
        marges: verdict.vagues.reduce((s, w) => s + w.marge, 0),
      };
      if (cote === null || mieux(laSienne, cote)) {
        cote = laSienne;
        meilleur = rejoue;
        contexteRetenu = rejoues[k].contexte;
      }
    }
    const reglageNote = contexteRetenu?.setup ?? allie.reglage;
    // Une note tirée au hasard ne se compare pas d'une pièce à l'autre : artéfacts et relique se départagent sur le combat figé.
    const noteFigee = (build: GearSet) => noteDeRecherche(evaluerScenario(combat(avec(build)), { ...scenario, mode: 'fige' }));

    if (options.artefacts) {
      yield { etape: 'artefacts', membre: membre.id, rang, sur: equipe.length };
      const reserves = new Set([...artefactsPris].filter((id) => !artefactsOuverts.has(id)));
      const noteRapide = noteRapideDe(equipe, avec(meilleur), i, entree, scenario);
      const leBuild = meilleur;
      const paires = meilleuresPairesArtefacts({
        ...parametresArtefactsFiche({
          porteur: { element: membre.espece.element, archetype: membre.espece.archetype },
          inventaire: [...entree.artefacts],
          reserves: reserves.size > 0 ? reserves : AUCUN_ARTEFACT_RESERVE,
          equipes: membre.fiche.artifacts,
          optimiserArtefacts: true,
          principaleParSorte: {},
          lignesVerrouillees: [],
          damageSetup: reglageNote,
          maxStats: {},
          sortDegats: contexteRetenu?.profile.skillCom2usId ?? null,
          speedTune: null,
          sortsPrecision: [],
        }),
        evaluer: (artefacts) => noteRapide({ ...leBuild, artifacts: artefacts }),
      }, PAIRES_REJOUEES);
      // Les meilleures paires à la note rapide, départagées par le combat.
      let notePaire = -Infinity;
      for (const paire of paires) {
        const pieces = [paire.element, paire.archetype].filter((a): a is ArtifactDetail => a != null);
        if (pieces.length === 0) continue;
        const avecLaPaire = { ...leBuild, artifacts: pieces };
        const note = noteFigee(avecLaPaire);
        if (note > notePaire) {
          notePaire = note;
          meilleur = avecLaPaire;
        }
      }
    }
    // La relique, choisie de nouveau sur le build retenu : gardée si le combat ne dit pas moins bien.
    if (reliques.length > 1) {
      const choisie = reliquePour(meilleur, avec(meilleur));
      if (choisie && choisie.id !== meilleur.relic?.id) {
        const avecElle = { ...meilleur, relic: choisie };
        if (noteFigee(avecElle) >= noteFigee(meilleur)) meilleur = avecElle;
      }
    }
    builds[i] = meilleur;
    for (const r of meilleur.runes) runesPrises.add(r.id);
    for (const a of meilleur.artifacts) artefactsPris.add(a.id);
    fixes.add(i);
    bilan.ms = Date.now() - debut;
    return bilan;
  };

  for (const i of ordre) bilans.push(yield* chercher(i, { fight: 0, palier: null, premier: true }));
  // À qui la première passe a donné chaque rune : ce qu'un monstre porte d'un autre à la fin vient des relances.
  const porteurInitial = new Map<number, number>();
  builds.forEach((b, i) => b.runes.forEach((r) => porteurInitial.set(r.id, i)));

  // Les relances : l'état de la recherche se photographie avant chacune, et se reprend si elle ne sert pas.
  const instantane = () => {
    const verdict = juger(builds);
    return {
      builds: [...builds], bilans: [...bilans], runes: new Set(runesPrises), artefacts: new Set(artefactsPris), fixes: new Set(fixes),
      verdict, note: noteDeRecherche(verdict),
    };
  };
  type Instantane = ReturnType<typeof instantane>;
  const reprendre = (etat: Instantane) => {
    builds.splice(0, builds.length, ...etat.builds);
    bilans.splice(0, bilans.length, ...etat.bilans);
    for (const [ensemble, valeurs] of [[runesPrises, etat.runes], [artefactsPris, etat.artefacts], [fixes, etat.fixes]] as const) {
      ensemble.clear();
      for (const v of valeurs) ensemble.add(v);
    }
  };
  // Le monstre rend ses pièces avant d'être cherché de nouveau, sauf celles qu'un autre vient de lui prendre :
  // son build reste en place pour le combat de référence.
  const liberer = (i: number, gardees?: { runes: ReadonlySet<number>; artefacts: ReadonlySet<number> }) => {
    for (const r of builds[i].runes) if (!gardees?.runes.has(r.id)) runesPrises.delete(r.id);
    for (const a of builds[i].artifacts) if (!gardees?.artefacts.has(a.id)) artefactsPris.delete(a.id);
    fixes.delete(i);
  };
  const rangDuBilan = (i: number) => bilans.findIndex((b) => b.membre === equipe[i].id);
  const bilanDe = (i: number) => bilans[rangDuBilan(i)];
  const monte = (avant: Instantane) => noteDeRecherche(juger(builds)) > avant.note + ECART_DE_NOTE;
  const finDesRelances = Date.now() + options.tempsRelancesMs;
  let ecourtee = false;
  const aLeTemps = () => {
    if (Date.now() < finDesRelances) return true;
    ecourtee = true;
    return false;
  };

  // Un tour de plus par la vitesse, si un objectif échoue encore : chaque monstre essaie le premier seuil
  // qui lui donne un tour utile de plus sans passer devant celui qui joue avant lui, gardé si la note monte.
  if (plan && juger(builds, true).reussite < 1) {
    yield { etape: 'paliers' };
    for (const i of ordre) {
      for (let essais = 0; essais < PALIERS_ESSAYES_MAX && aLeTemps(); essais++) {
        const vitesses = equipeAuCombat(equipe, builds).map(vitesseDeCombat);
        const plafond = vitesses.slice(0, i).reduce((m, v) => Math.min(m, v), nus[i] + VITESSE_DE_RUNES_MAX);
        const [seuil] = paliersDeTours(combat(builds), scenario, vitesses, i, plafond);
        if (seuil === undefined) break;
        const avant = instantane();
        liberer(i);
        const bilan = yield* chercher(i, { fight: bilanDe(i).fight, palier: seuil });
        if (bilan.sansBuild || !monte(avant)) {
          reprendre(avant);
          break;
        }
        bilans[rangDuBilan(i)] = bilan;
      }
    }
  }

  // Des sets Fight, si un objectif échoue encore : autant que les sets du joueur en laissent la place, puis
  // un seul, sur chaque monstre à son tour, du plus petit porteur de dégâts au plus gros (il perd le moins à
  // quitter ses propres sets). Gardés seulement si la note de l'équipe monte.
  let aurasPosees = false;
  if (options.aurasProactives && juger(builds, true).reussite < 1) {
    yield { etape: 'auras' };
    const parts = partsDeDegats(lire().lectures, equipe, entree.vagues);
    for (const i of [...ordre].sort((a, b) => parts[a] - parts[b] || a - b)) {
      const duJoueur = entree.contraintes[equipe[i].id]?.sets ?? [];
      let place = 0;
      while (canAddSet([...duJoueur, ...Array.from({ length: place }, () => 'fight')], 'fight')) place++;
      for (const fight of [...new Set([place, 1])]) {
        if (fight < 1 || fight > place || fight <= bilanDe(i).fight || !aLeTemps()) continue;
        const avant = instantane();
        liberer(i);
        const bilan = yield* chercher(i, { fight, palier: bilanDe(i).palier });
        if (bilan.sansBuild || !monte(avant)) {
          reprendre(avant);
          continue;
        }
        bilans[rangDuBilan(i)] = bilan;
        aurasPosees = true;
        break;
      }
    }
  }

  // Un échange : ce monstre est cherché de nouveau en pouvant prendre les pièces de `prendA` ; ceux à qui il
  // en prend rendent ce qui leur reste et sont cherchés à leur tour dans les pièces libres. Gardé si la note
  // de l'équipe monte. Sinon l'état d'avant est repris, et l'essai dit quels volés épargner : ceux qui
  // portaient des dégâts d'une vague dont le verdict a baissé.
  const echanger = function* (
    n: number,
    prendA: ReadonlySet<number>,
    avant: Instantane,
    lectures: readonly LectureVague[]
  ): Generator<EtapeRecherche, { garde: boolean; aEpargner: Set<number> }, void> {
    liberer(n);
    const bilan = yield* chercher(n, { fight: bilanDe(n).fight, palier: bilanDe(n).palier, prendA });
    if (bilan.sansBuild) {
      reprendre(avant);
      return { garde: false, aEpargner: new Set() };
    }
    bilans[rangDuBilan(n)] = bilan;
    const siennes = { runes: new Set(builds[n].runes.map((r) => r.id)), artefacts: new Set(builds[n].artifacts.map((a) => a.id)) };
    const voles = ordre.filter((j) => j !== n && (builds[j].runes.some((r) => siennes.runes.has(r.id)) || builds[j].artifacts.some((a) => siennes.artefacts.has(a.id))));
    for (const j of voles) {
      liberer(j, siennes);
      const repris = yield* chercher(j, { fight: bilanDe(j).fight, palier: bilanDe(j).palier });
      // Rien ne lui fait un build dans ce qui reste : l'échange le dépouille.
      if (repris.sansBuild) {
        reprendre(avant);
        return { garde: false, aEpargner: new Set([j]) };
      }
      bilans[rangDuBilan(j)] = repris;
    }
    const verdict = juger(builds);
    if (noteDeRecherche(verdict) > avant.note + ECART_DE_NOTE) return { garde: true, aEpargner: new Set() };
    const baisse = (v: number) => {
      const a = avant.verdict.vagues[v];
      const b = verdict.vagues[v];
      return !!a && !!b && (b.atteint < a.atteint - ECART_DE_NOTE || (b.marge < a.marge - 1e-6 && b.marge < MARGE_PLEINE));
    };
    const aEpargner = new Set(voles.filter((j) => lectures.some((l) => baisse(l.vague) && l.tours.some((t) => t.allie === equipe[j].id && t.cibles.length > 0))));
    reprendre(avant);
    return { garde: false, aEpargner };
  };

  // Le partage : deux monstres se répartissent autrement les runes qu'ils portent. Pour chaque paire, chaque
  // sous-ensemble d'emplacements change de porteur (63 essais par paire) ; le meilleur essai de toutes les
  // paires est retenu s'il fait monter la note de l'équipe, et le tour recommence. Rien n'entre ni ne sort de
  // l'équipe : seul le combat juge, sans recherche de runes. Un essai tient ce que le bilan de chacun dit de
  // son build (ses sets demandés, les minimums et maximums envoyés au moteur), et l'ordre de jeu.
  const partager = function* (): Generator<EtapeRecherche, number, void> {
    const tient = (i: number, build: GearSet): boolean => {
      const bilan = bilanDe(i);
      if (!setsTenus(build.runes, bilan.sets)) return false;
      // Des conditions que la recherche a dû lever pour ce monstre ne se réimposent pas ici : toutes, ou celles de vitesse seulement.
      if (bilan.conditionsLevees) return true;
      const duJoueur = entree.contraintes[equipe[i].id] ?? {};
      const min = bilan.vitesseLevee ? (duJoueur.min ?? {}) : bilan.minimums;
      const max = bilan.vitesseLevee ? (duJoueur.max ?? {}) : bilan.maximums;
      const stats = computeStats(build);
      const de = (cle: string) => stats.find((r) => r.key === cle)?.total ?? 0;
      return Object.entries(min).every(([cle, v]) => de(cle) >= v) && Object.entries(max).every(([cle, v]) => de(cle) <= v);
    };
    const ordreDeJeu = (lesBuilds: readonly GearSet[]): string => {
      const vitesses = equipeAuCombat(equipe, lesBuilds).map(vitesseDeCombat);
      return equipe.map((_, i) => i).sort((a, b) => vitesses[b] - vitesses[a] || a - b).join(',');
    };
    const noteFigee = (lesBuilds: readonly GearSet[]) => noteDeRecherche(evaluerScenario(combat(lesBuilds), { ...scenario, mode: 'fige' }));
    let retenus = 0;
    while (retenus < PARTAGES_RETENUS_MAX && aLeTemps()) {
      yield { etape: 'echanges' };
      const depart = noteDeRecherche(juger(builds));
      const ordreAvant = ordreDeJeu(builds);
      const essais: { note: number; i: number; j: number; builds: GearSet[]; changees: number }[] = [];
      for (let i = 0; i < equipe.length; i++) {
        for (let j = i + 1; j < equipe.length; j++) {
          const runeDe = (k: number, slot: number) => builds[k].runes.find((r) => r.slot === slot);
          const communs = EMPLACEMENTS.filter((slot) => runeDe(i, slot) && runeDe(j, slot));
          for (let masque = 1; masque < 1 << communs.length; masque++) {
            const changes = new Set<number>(communs.filter((_, k) => masque & (1 << k)));
            const avecCeuxDe = (k: number, autre: number): GearSet => ({ ...builds[k], runes: builds[k].runes.map((r) => (changes.has(r.slot) ? runeDe(autre, r.slot)! : r)) });
            const bi = avecCeuxDe(i, j);
            const bj = avecCeuxDe(j, i);
            if (!tient(i, bi) || !tient(j, bj)) continue;
            const lesBuilds = builds.map((b, k) => (k === i ? bi : k === j ? bj : b));
            if (ordreDeJeu(lesBuilds) !== ordreAvant) continue;
            essais.push({ note: noteFigee(lesBuilds), i, j, builds: lesBuilds, changees: changes.size });
          }
        }
      }
      essais.sort((a, b) => b.note - a.note || a.changees - b.changees);
      // Figé : la note du combat figé est celle de l'équipe. Aléatoire : les meilleurs au combat figé sont rejoués sur les issues.
      let meilleur: (typeof essais)[number] | null = null;
      let noteDuMeilleur = depart;
      for (const essai of essais.slice(0, scenario.mode === 'fige' ? 1 : PARTAGES_REJOUES)) {
        const note = scenario.mode === 'fige' ? essai.note : noteDeRecherche(juger(essai.builds));
        if (note > noteDuMeilleur + ECART_DE_NOTE) {
          noteDuMeilleur = note;
          meilleur = essai;
        }
      }
      if (!meilleur) break;
      for (const k of [meilleur.i, meilleur.j]) builds[k] = meilleur.builds[k];
      retenus++;
    }
    return retenus;
  };

  // Les échanges, si un objectif échoue encore. Une ronde essaie chaque demandeur, d'abord en le laissant
  // prendre à tous, puis en épargnant ceux que le premier essai a fait baisser ; le premier échange retenu
  // ferme la ronde, et la suivante repart du nouvel état. Celui qui vient d'être servi passe son tour : la
  // même recherche rendrait le même build. Un partage les précède (il ne coûte que des combats), un autre
  // les suit s'ils ont changé l'équipe.
  let echanges = 0;
  if (juger(builds, true).reussite < 1) echanges += yield* partager();
  if (juger(builds, true).reussite < 1) {
    yield { etape: 'echanges' };
    const avantLesEchanges = echanges;
    let servi: number | null = null;
    while (echanges - avantLesEchanges < ECHANGES_RETENUS_MAX) {
      const avant = instantane();
      const { lectures } = lire();
      const demandeurs = demandeursDEchange(lectures, avant.verdict, equipe).filter((n) => n !== servi);
      let retenu: number | null = null;
      for (const n of demandeurs) {
        if (!aLeTemps()) break;
        const autres = new Set(equipe.map((_, j) => j).filter((j) => j !== n));
        let essai = yield* echanger(n, autres, avant, lectures);
        if (!essai.garde && essai.aEpargner.size > 0 && aLeTemps()) {
          const epargnes = essai.aEpargner;
          essai = yield* echanger(n, new Set([...autres].filter((j) => !epargnes.has(j))), avant, lectures);
        }
        if (essai.garde) {
          retenu = n;
          break;
        }
      }
      if (retenu === null) break;
      servi = retenu;
      echanges++;
    }
    if (echanges > avantLesEchanges && juger(builds, true).reussite < 1) echanges += yield* partager();
  }

  yield { etape: 'verdict' };
  builds.forEach((b, i) => {
    bilans[rangDuBilan(i)] = { ...bilanDe(i), prises: b.runes.reduce((n, r) => n + (porteurInitial.has(r.id) && porteurInitial.get(r.id) !== i ? 1 : 0), 0) };
  });
  const verdict = evaluerScenario(combat(builds), scenario);
  const planRendu = plan?.vitesses ?? null;
  // Une recherche écourtée peut rendre moins bien que l'équipement porté : il est alors rendu tel quel.
  if (noteDeRecherche(verdict) < noteDeRecherche(verdictPorte)) {
    return { builds: equipe.map((m) => m.fiche), bilans, verdict: verdictPorte, verdictPorte, aurasPosees: false, echanges: 0, ecourtee, plan: planRendu, porteGarde: true };
  }
  return { builds, bilans, verdict, verdictPorte, aurasPosees, echanges, ecourtee, plan: planRendu, porteGarde: false };
}

/** La recherche drainée d'un bloc, pour les tests et les scripts. */
export function rechercherEquipeDUnBloc(entree: EntreeRecherche): ResultatRecherche {
  const gen = rechercherEquipe(entree);
  let etape = gen.next();
  while (!etape.done) etape = gen.next();
  return etape.value;
}

/** Ce que l'écran montre d'une équipe : ses builds, le verdict du scénario et le déroulé d'un combat. */
export interface EquipeJugee {
  builds: GearSet[];
  /** La vitesse de combat de chaque membre avec ces builds. */
  vitesses: number[];
  verdict: VerdictScenario;
  /** Le combat figé, ou en mode aléatoire le premier combat tiré : un exemple parmi les tirages. */
  tours: TourJoue[];
}

/** Une équipe et ses builds, jugés sur le scénario. Sans `builds` : l'équipement porté dans le compte. */
export function jugerEquipe(
  entree: Pick<EntreeRecherche, 'equipe' | 'vagues' | 'cibles' | 'visees' | 'scenario'>,
  builds: readonly GearSet[] = entree.equipe.map((m) => m.fiche)
): EquipeJugee {
  const allies = equipeAuCombat(entree.equipe, builds);
  const combat = { allies, vagues: entree.vagues, cibles: entree.cibles, visees: entree.visees };
  return {
    builds: [...builds],
    vitesses: allies.map(vitesseDeCombat),
    verdict: evaluerScenario(combat, entree.scenario),
    tours: derouleDuScenario(combat, entree.scenario).tours,
  };
}
