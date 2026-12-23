// Optimiseur de build : cherche, dans un pool de runes possédées, la (les)
// meilleure(s) combinaison(s) de 6 pour un monstre donné, sous contrainte
// d'un combo de sets, de statistiques principales imposées (slots 2/4/6) et
// de minimums/maximums de stats.
//
// Anticipé dans docs/02-app/compte/ §6 (Perf) : « jamais de
// brute-force → Web Worker, tableaux typés, branch-and-bound + pré-filtrage
// par slot ». Calcul pur (aucune dépendance React) : réutilisable tel quel
// dans le Worker (src/workers/runeBuildOptim.worker.ts) et dans les tests.
//
// ⚠️ **Meet-in-the-middle**, pas un simple branch-and-bound linéaire sur les
// 6 slots. Un branch-and-bound naïf ne détecte un combo de sets impossible
// qu'au bout des 6 choix (le test `missingSets` n'a de sens que sur les 6
// runes réunies) : il gaspille énormément de branches à explorer des débuts
// de combinaison qui ne pourront jamais aboutir. Ici, les 6 slots sont
// scindés en deux MOITIÉS de 3, chacune énumérée depuis le pool déjà
// pré-filtré par slot ; les moitiés sont regroupées par le compte EXACT de
// pièces de chaque set demandé qu'elles apportent (+ jokers Intangible) —
// deux moitiés dont les comptes s'additionnent pour satisfaire le combo
// peuvent être appariées SANS jamais énumérer le produit complet des runes
// individuelles.
//
// ⚠️ **Compartiments EN FLUX, bornés en mémoire.** Construire un tableau complet de
// `cap³` combinaisons par moitié avant de les regrouper épuiserait plusieurs
// Go de mémoire sur un vrai compte (des centaines de runes par slot) — voir
// docs/03-developpeur/optimizer/ § Validation grandeur nature. Chaque
// combinaison est évaluée puis, selon son mérite, retenue ou
// **immédiatement jetée** : la mémoire dépend du nombre de compartiments ×
// leur taille max (`BUCKET_CAP`), plus jamais du cube du pré-filtrage par
// slot. Voir docs/03-developpeur/optimizer/
// § Recherche des runes — meet-in-the-middle et élagages pour le résumé fonctionnel, et
// .claude/skills/algo-verify/SKILL.md pour la discipline de vérification
// (référence brute-force + test différentiel dans
// tests/rune-optim-differential.test.ts).
//
// ⚠️ **Élagage de FAISABILITÉ uniquement.** Le but n'est pas de maximiser un
// seul critère pendant la recherche, mais de COLLECTER un ensemble large mais
// borné de combinaisons valides, pour que le tri (PV/VIT/efficience/…) se
// fasse ensuite côté client, instantanément, sur des candidats déjà
// entièrement calculés — sans relancer la recherche à chaque changement de
// tri. D'où des bornes d'élagage volontairement SÛRES (jamais un sous-estimé
// du potentiel restant, qui écarterait à tort une combinaison réellement
// valable) plutôt que maximalement serrées.

import { ArtifactDetail, BaseStats, ElementKey, GearSet, RelicDetail, RuneDetail } from '../types';
import { INTANGIBLE_SET, MAX_SET_PIECES, RUNE_EFFECT, SET_STAT_BONUS, StatKey, activeSets, runeEfficiency, runeScore, setPieces, setsCost } from './effects';
import { computeStats, StatRow } from './stats';
import { CandidatNonCompactable } from './candidatsCompacts';
import { missingSets } from './recoMatch';
import { OptimMetric } from './runeOptim';
import { retenueDesLignes, type PlafondEfficience } from './efficiencePlafonnee';
// Le canal exclusive — `relicExclusive.ts` ne dépend que de
// `effects`/`stats`/`damage`, jamais de ce module : aucun cycle.
import { APPORT_NEUTRE, ApportExclusive, apportExclusive, facteurTenacite, statsAvecApport } from './relicExclusive';
// ⚠️ Type SEUL : `relicQueue.ts` importe ce module à l'exécution — un import
// de valeur fermerait le cycle.
import type { EtatRelique } from './relicQueue';
// `relicOptim.ts` n'importe d'ici que des types (`Objective`, effacés à la
// compilation) : l'importer à l'exécution ne ferme aucun cycle — il est déjà
// chargé par `relicExclusive.ts`.
import { reliquesRepresentatives } from './relicOptim';
import type { PrecisionParSort } from './precisionParSort';
import type { RelicContext, RelicVide } from './relicOptim';
import {
  DEF_FACTOR_CONST,
  DEF_FACTOR_COEF,
  ArtifactDamageProfile,
  BonusDegatsConditionnelProfile,
  BonusDegatsStackableProfile,
  AUCUNE_AURA_PROPRE,
  AurasPropres,
  DamageSetup,
  aurasPropresDesRunes,
  aurasPropresDesSetsActifs,
  artifactDamageProfile,
  DEFAULT_DAMAGE_SETUP,
  pctPvEtDefDebutCombat,
  pointsAuraResPre,
  pointsAuraResPrePropres,
  MonsterWideDamageModifiers,
  PassifOffensifProfile,
  PreparationReglage,
  SkillDamageProfile,
  computeTotalDamage,
} from './damage';

// Statistiques principales possibles, par emplacement — RÈGLES DU JEU. Les
// slots 1/3/5 ont une principale FIXE (ATQ plat / DEF plat / PV plat) : pas
// de choix, donc pas d'entrée ici. Codes : voir RUNE_EFFECT (2=PV%, 4=ATQ%,
// 6=DEF%, 8=VIT, 9=Taux Crit, 10=Dmg Crit, 11=RES, 12=Précision).
export const SLOT_MAIN_OPTIONS: Record<2 | 4 | 6, number[]> = {
  2: [2, 4, 6, 8],
  4: [2, 4, 6, 9, 10],
  6: [2, 4, 6, 11, 12],
};

export interface BuildRequirement {
  // Multiset de clés RUNE_SETS, **au format `activeSets`** (une entrée par
  // activation : ['violent','will'] = Violent 4p + Will 2p ; ['fight','fight']
  // = 2× Fight). Coût en runes ≤ 6, garanti par l'UI (setsCost/canAddSet).
  sets: string[];
  // Minimums exigés sur le TOTAL final (comme RecoSlot.stats). Absent = non exigé.
  minStats: Partial<Record<StatKey, number>>;
  // Maximums exigés sur le TOTAL final. Absent = non plafonné.
  maxStats?: Partial<Record<StatKey, number>>;
  // Dérivé au lancement par `avecAurasConditions`, seul producteur ; absent
  // d'une recette. `res`/`acc` : part EXTERNE, constante sur la recherche.
  // `compter` : le toggle RES/PRE, seul à décider si les auras (externes ET
  // propres au build) entrent dans les conditions. Absent = aucune aura dans
  // les conditions ; « éteint » s'écrit `compter: false`, jamais par l'absence.
  auraResPre?: { res: number; acc: number; compter: boolean };
  // Dérivé au lancement par `exigencePrecisionParSort` (precisionParSort.ts),
  // seul producteur ; absent d'une recette. La précision minimale PAR SORT :
  // `minStats.acc` ne porte alors plus que le minimum RELÂCHÉ que voient les
  // runes, et ce champ la condition exacte, jugée à la résolution sur la vraie
  // paire (`entreeResolutionDuBuild`). Absent = aucune précision par sort.
  precisionParSort?: PrecisionParSort;
  // Statistiques principales AUTORISÉES sur les slots 2/4/6 (codes RUNE_EFFECT,
  // voir SLOT_MAIN_OPTIONS). Absent/vide pour un slot = pas de contrainte.
  mainStats?: Partial<Record<2 | 4 | 6, number[]>>;
  // Runes IMPOSÉES, par emplacement (1..6) : `lockedRunes[slot] = runeId`
  // force CE slot à n'avoir qu'un seul candidat — la rune choisie. Absent
  // pour un slot = emplacement libre, comportement inchangé.
  //
  // ⚠️ **Une RÉDUCTION de pool, pas une contrainte de plus.** Le verrou est
  // appliqué tout en amont (`mainStatFilteredBySlot`, voir son
  // implémentation), avant dominance/faisabilité/pré-filtrage : le slot
  // n'a plus qu'un candidat, et TOUT le reste du moteur continue de
  // travailler exactement comme avant sur un pool simplement plus petit.
  // Aucun élagage n'a besoin de connaître la notion de verrou — c'est ce
  // qui rend cette fonctionnalité sûre par construction (elle ne peut pas
  // provoquer de faux rejet, elle retire des candidats que l'utilisateur a
  // explicitement écartés lui-même).
  //
  // ⚠️ Une rune verrouillée dont l'emplacement RÉEL ne correspond pas au
  // slot demandé, ou absente du pool (exclue par ailleurs, compte
  // différent), rend la recherche VIDE pour ce slot — donc zéro résultat.
  // C'est le comportement voulu : mieux vaut zéro build qu'un build qui
  // ignore silencieusement le verrou posé.
  lockedRunes?: Partial<Record<number, number>>;
  // « Interdire les broken sets » : dérivé au lancement par
  // `avecInterdictionBroken`, seul producteur ; absent d'une recette (le
  // réglage y est `OptimizerRecipe.interdireBroken`). Vrai : chacune des six
  // runes appartient à une activation de set (`activeSets`, Intangible
  // comprise quand elle complète un set) — 4 Swift + 2 Will oui, 4 Swift +
  // 1 Will + 1 Shield non, 6 Swift non. Absent = comportement d'avant.
  sansBroken?: boolean;
}

export function avecAurasConditions(requirement: BuildRequirement, setup: DamageSetup, compter: boolean): BuildRequirement {
  return { ...requirement, auraResPre: { ...pointsAuraResPre(setup, compter), compter } };
}

// L'interrupteur « Interdire les broken sets » vers l'exigence du moteur :
// seul producteur de `BuildRequirement.sansBroken`, appelé par l'écran
// (`requirementSansSpeedTune`) et le CLI (`exigenceDeLaRecette`). Éteint,
// l'exigence est rendue telle quelle (champ absent, jamais `false`).
// Des sets demandés qui prennent les six emplacements (4 + 2, 2 + 2 + 2) ne
// laissent de place à aucune rune isolée : tout build valide est déjà sans
// broken. Le réglage s'y éteint en silence, pour garder la recherche d'avant
// à l'identique (pool, dominance, compartiments, rétention), décision de
// l'utilisateur.
export function avecInterdictionBroken(requirement: BuildRequirement, actif: boolean): BuildRequirement {
  if (!actif || setsCost(requirement.sets) >= MAX_SET_PIECES) return requirement;
  return { ...requirement, sansBroken: true };
}

// Les six runes forment-elles uniquement des sets complets ? Même règle que
// `activeSets` (un seul joker, qui ne complète que le SEUL set incomplet),
// écrite sur des comptes : `counts[i]` pièces du set `keys[i]`, `jokers`
// runes Intangible. Vrai si aucune pièce ne reste hors d'une activation.
export function sansPieceBroken(keys: readonly string[], counts: (i: number) => number, jokers: number): boolean {
  if (jokers > 1) return false;
  let partiels = 0;
  let manque = 0;
  for (let i = 0; i < keys.length; i++) {
    const n = counts(i);
    if (n === 0) continue;
    const p = setPieces(keys[i]);
    const reste = n % p;
    if (reste > 0) {
      partiels++;
      manque = p - reste;
    }
  }
  return jokers === 0 ? partiels === 0 : partiels === 1 && manque === 1;
}

// Le total d'une stat tel que le lisent les conditions min/max. `total` vient
// de `computeStats` (aucune aura) : RES/PRE y reçoivent, toggle actif, la part
// externe ET `propres` — une seule fois, jamais les stats de combat qui les
// contiennent déjà. PV/ATQ/DEF et les autres stats : jamais d'aura.
function totalCondition(total: number, key: string, requirement: Pick<BuildRequirement, 'auraResPre'>, propres: AurasPropres): number {
  if (key !== 'res' && key !== 'acc') return total;
  const aura = requirement.auraResPre;
  if (!aura?.compter) return total;
  return total + aura[key] + pointsAuraResPrePropres(propres)[key];
}

// La Précision d'une fiche telle que la jugent les conditions (auras
// comprises selon le toggle) : celle que la précision par sort complète par
// la ligne du sort (`lignesPrecisionDuBuild`, precisionParSort.ts).
export function precisionJugee(
  stats: { key: string; total: number }[],
  requirement: Pick<BuildRequirement, 'auraResPre'>,
  propres: AurasPropres
): number {
  return totalCondition(stats.find((s) => s.key === 'acc')?.total ?? 0, 'acc', requirement, propres);
}

export interface BuildCandidate {
  runeIds: number[]; // 6 ids, alignés slot 1..6
  stats: StatRow[]; // computeStats(base + ces 6 runes + artefacts/relique fixes)
  // ⚠️ Somme des 6 valeurs individuelles, dans la mesure ACTIVE AU MOMENT DE
  // LA RECHERCHE (`SearchParams.metric`), figée dans le candidat. Le réglage
  // global Efficience/Score (menu ⚙) peut changer APRÈS coup sans relancer
  // de recherche — ce champ ne le sait pas et devient alors incohérent avec
  // le popover d'une rune individuelle (qui, lui, se recalcule en direct).
  // ⚠️ Ne JAMAIS afficher ce champ tel quel dans l'UI : utiliser
  // `candidateMetricTotal(candidate, runeById, metric)` (recalculé à partir
  // des VRAIES runes, dans la mesure COURANTE) pour tout affichage ou tri
  // qui doit rester juste si l'utilisateur change de mesure sans relancer.
  effTotal: number;
}

export interface SearchParams {
  base: BaseStats;
  // La paire REPRÉSENTATIVE — celle qui NOTE les candidats pendant la
  // recherche (`objectiveScore` lit `gear.artifacts`).
  //
  // ⚠️ **Ce n'est PLUS une hypothèse de faisabilité.** Elle est choisie pour
  // son score, pas pour sa capacité à franchir les conditions : s'en servir
  // comme borne décidait à l'avance quels builds sont seulement possibles.
  // C'est `artifactBounds` qui porte la faisabilité.
  artifacts: ArtifactDetail[];
  /**
   * Ce que l'INVENTAIRE d'artéfacts peut apporter, borné des deux côtés —
   * produit par `bornesArtefacts` (artifactOptim.ts).
   *
   * ⚠️ **Deux vecteurs, jamais un.** `max` (le meilleur apport atteignable)
   * sert les branches MINIMUM, `min` (l'apport incompressible) les branches
   * MAXIMUM — même dissymétrie que `guaranteedMin`/`guaranteed` pour les sets.
   * Un scalaire unique des deux côtés est précisément le défaut corrigé ici
   * (docs/03-developpeur/optimizer/ § Bornes d'apport pendant la
   * recherche).
   *
   * ⚠️ Absent → repli sur l'apport de la paire représentative des deux côtés,
   * c'est-à-dire le comportement d'AVANT la correction. Sûr, mais il refige le
   * choix d'artéfact avant la recherche : réservé aux appelants sans
   * inventaire (scripts de diagnostic).
   *
   * ⚠️ La borne étant calculée PAR STAT ISOLÉE, des builds survivent sans
   * qu'aucune paire réelle ne satisfasse leurs minimums — d'où
   * `respecteMinimums`, OBLIGATOIRE en aval. Mesuré sur un cas réel :
   * 99 builds sur 105 dans ce cas.
   */
  artifactBounds?: {
    max: Record<string, number>;
    min: Record<string, number>;
    /**
     * Les apports plats RÉELLEMENT atteignables par une paire — le test
     * conjoint EXACT, appliqué à la validation finale.
     *
     * ⚠️ C'est lui qui règle la limite de `max`/`min` : ces deux-là sont des
     * bornes PAR STAT, donc plus permissives que ce qu'une paire peut donner
     * (deux emplacements = deux principales). Ils restent la bonne réponse
     * dans les pré-filtres, qui tournent des milliards de fois ; ici, une fois
     * par candidat retenu, on peut être exact.
     */
    possibles: Record<string, number>[];
  };
  // La relique PORTÉE — reste ce paramètre-là même quand une relique est
  // cherchée (une candidate le REMPLACE au moment de la
  // résolution exacte — jamais un cumul avec lui).
  relic?: RelicDetail; // fixe
  /**
   * Le contexte relique canonique (`resoudreContexteRelique`, relicOptim.ts) :
   * intention résolue UNE FOIS contre le monstre et
   * l'inventaire, transportée telle quelle jusqu'à `PreparedSearch` pour
   * que la file de résolution retrouve le pool éligible, la relique
   * équipée et l'empreinte — pas seulement les bornes.
   *
   * ⚠️ **Absent, ou `mode` ≠ `'recherche'`** : le moteur se comporte
   * EXACTEMENT comme avant (la relique portée entre dans les bornes des deux
   * côtés, via `relicPctBonus(relic)`) — projection canonique byte-identique,
   * vérifiée par tests/relic-search.test.ts.
   *
   * ⚠️ **`mode: 'recherche'`** : les bornes de faisabilité lisent
   * `relicContext.bornes` À LA PLACE du pourcentage de `relic` (sinon
   * l'équipée s'additionnerait à la candidate) — `max` sur les branches
   * minimum, `min` sur les branches maximum, jamais l'inverse (voir
   * `MinMaxContext.relPctMax`/`relPctMin`). Un `vide` fait REFUSER la
   * recherche (`RechercheRefusee`), jamais une recherche « sans relique ».
   */
  relicContext?: RelicContext;
  pool: RuneDetail[]; // runes candidates (déjà filtrées par exclusion en amont)
  requirement: BuildRequirement;
  metric: OptimMetric;
  /**
   * « Plafonner l'efficience » (réglage avancé) : la mesure de chaque build
   * (`BuildCandidate.effTotal`) perd ce que Taux Crit, RES et Précision
   * apportent au-delà de leur seuil, lead compris (`retenueDesLignes`,
   * efficiencePlafonnee.ts). Produit par `plafondEfficienceDe` seul. Absent =
   * mesure brute, comme avant le réglage.
   * ⚠️ Une retenue seulement : la mesure plafonnée ne dépasse jamais la
   * brute, si bien que les bornes d'Efficience restent des bornes.
   */
  plafondEfficience?: PlafondEfficience;
  maxCollected?: number; // plafond de candidats retenus avant arrêt (défaut MAX_COLLECTED)
  /**
   * Garder les meilleurs au-delà du plafond : l'appariement ne s'arrête plus
   * à `maxCollected` (`PreparedSearch.maxCollected` vaut alors l'infini) ; le
   * CONSOMMATEUR du flux en garde les `maxCollected` meilleurs selon
   * l'objectif lancé (`SelectionDesMeilleurs`, selectionMeilleurs.ts : le
   * classeur de l'écran, le CLI).
   *
   * ⚠️ Posé seulement par un appelant qui tient cette sélection : sans elle,
   * les candidats d'une recherche lâche grandissent sans borne. Absent
   * (tests, harnais, scripts), la recherche s'arrête au plafond, comme avant.
   */
  auDelaDuPlafond?: boolean;
  /**
   * Au-delà du plafond : ce que la note de l'objectif lancé lit hors de ces
   * paramètres (`NoteHorsRecherche`). L'appariement en tire la borne de la
   * note « PV effectifs » et celle de « Dégâts réels »
   * (`ValidationTypee.bornesDeNote`), qui lui font sauter les paires sous le
   * seuil de la sélection.
   *
   * ⚠️ Posé seulement par `noteHorsRechercheDe` (contexteResultat.ts), sur le
   * contexte de résultat qui note la sélection : écrit à la main, il borne
   * une autre note que celle qui garde les builds. Absent (tests, harnais,
   * scripts), cet objectif ne saute rien : même résultat, sans le gain.
   */
  noteHorsRecherche?: NoteHorsRecherche;
  maxMs?: number; // budget de TEMPS écoulé, en ms (défaut DEFAULT_MAX_MS)
  slotFilterCap?: number; // candidats retenus par slot et par paquet (défaut MAX_PER_SLOT_MATCH/FILL)
  // ⚠️ Surcharge de BUCKET_CAP (voir sa constante pour le défaut courant,
  // recalibré plusieurs fois) — n'existe QUE pour la mesure
  // (scripts/benchmark-bucket-retention.ts) : élargir ce plafond pour
  // comparer la qualité trouvée à différents niveaux, en réutilisant le
  // moteur réel déjà vérifié plutôt qu'une réimplémentation séparée risquant
  // de diverger. Jamais exposé dans l'UI — voir docs/03-developpeur/optimizer/
  // § Pré-filtrage heuristique et compartiments.
  bucketCap?: number;
  // Choix fait AVANT de lancer la recherche (voir OptimizerSection.tsx) :
  // oriente le PRÉ-FILTRAGE par slot vers les stats utiles à cet objectif,
  // en plus de servir de tri par défaut des résultats. Absent = aucun biais
  // (le pré-filtrage ne suit que minStats/maxStats/l'efficience générale).
  objective?: Objective;
  // ⚠️ IMPOSE les stats à privilégier au pré-filtrage/à la rétention, en
  // remplacement de `OBJECTIVE_RELEVANT_STATS[objective]` (voir
  // `objectiveKeysOf`). Existe pour l'objectif « Dégâts réels », dont les
  // stats pertinentes dépendent du SORT choisi et ne peuvent donc pas être
  // écrites dans une table statique — l'écran les calcule via
  // `damageRelevantStats` (damage.ts) et les transmet ici. Absent =
  // comportement inchangé.
  objectiveStats?: StatKey[];
  // Voir `buildBuckets`, paramètre `combosOrderMode` : l'ordre des demi-builds
  // au sein d'un compartiment. `undefined` : le défaut de `buildBuckets`,
  // `'objective'` (celui de tous les appels de production). `'relevance'` :
  // tri par `relevanceScore`. `'potential'` : ancien comportement, conservé
  // comme échappatoire de mesure/comparaison. `'combined'` : PROTOTYPE — trie
  // uniquement par combinedRetentionScore, repli sur relevanceScore si aucun
  // minimum posé. Jamais exposé dans l'UI.
  combosOrderMode?: 'potential' | 'relevance' | 'combined' | 'objective';
  /**
   * DIAGNOSTIC SEULEMENT (instrumentation de la rétention) : un
   * build « traceur » — ses 6 runes, alignées slot 1..6 — dont le moteur
   * enregistre, DANS LE CODE, le verdict de chaque prédicat de faisabilité
   * qu'il traverse et sa présence dans chaque structure bornée
   * (`filterSlot`/`slotFilterCap`, tranches de `buildBuckets`/`bucketCap`,
   * `MAX_COLLECTED`, `maxMs`). Rendu dans `SearchResult.traceur`.
   *
   * ⚠️ Absent (toute la production) : aucun chemin ne change, coût d'un
   * test de référence par comboA et par paire de compartiments. Jamais
   * exposé dans l'UI. Complet sur le chemin séquentiel (`searchBuilds`) ;
   * sur le chemin Workers, `moities.*.tranches` n'est pas observable
   * (les moitiés se construisent dans un autre fil sans ce champ).
   */
  traceur?: TraceurRequete;
}

export interface TraceurRequete {
  runeIds: number[];
}

/**
 * Ce que la note d'un build lit hors de `SearchParams` quand rien n'est
 * encore résolu pour lui (`noteDuLancement`, classementCompact.ts) : les
 * auras externes des PV effectifs (`damageSetup`), et l'effet unique de la
 * relique de la fiche avec le contexte de son assiette (`exclusive`).
 * `relique` vaut `null` quand aucune relique ne note à ce stade (pas de
 * relique portée, ou relique cherchée : résolue après la recherche).
 * `degats` : le contexte de « Dégâts réels » que cette note lit, quand elle
 * se borne par ses stats ; `null` sans sort calculable, et pour un sort dont
 * la note peut baisser quand une stat monte (`EXCEPTIONS_REGLE_R`,
 * resolutionRapide.ts).
 */
export interface NoteHorsRecherche {
  damageSetup: DamageSetup;
  exclusive: { setup: DamageSetup; element: ElementKey | null };
  relique: RelicDetail | null;
  degats: RealDamageContext | null;
}

/**
 * La trace d'UNE moitié (3 runes) du traceur dans `buildBuckets` : a-t-elle
 * été générée, sinon quel élagage l'a coupée AVANT tout compartiment ; si
 * oui, dans quel compartiment, retenue par quelles tranches, à quel rang.
 */
export interface TraceMoitie {
  // La combinaison a été GÉNÉRÉE (elle a atteint le compartiment).
  generee: boolean;
  // Sinon : le prédicat qui l'a coupée avant — élagages SÛRS de set/joker,
  // ou une rune absente du pool filtré (`filterSlot`, structure bornée n°1).
  coupee?: 'filterSlot' | 'stillFeasible' | 'jokers' | 'demiBuildMort';
  compartiment?: string;
  // Combinaisons générées dans CE compartiment (occupation avant rétention).
  generees?: number;
  // Présence dans chaque tranche À LA CLÔTURE (après toutes les évictions),
  // avec la capacité de la tranche et sa taille finale. Chemin séquentiel
  // seulement.
  tranches?: { nom: string; retenue: boolean; cap: number; taille: number }[];
  // Présente dans `combos` du compartiment après fusion des tranches ?
  retenue?: boolean;
  rang?: number;
  population?: number;
}

export interface TraceCandidat {
  runeIds: number[];
  // Par étage de préparation : les 6 runes du traceur encore présentes.
  // `feasibility` est le verdict d'`eliminateInfeasible` rune par rune ;
  // `filterslot` la première structure BORNÉE.
  preparation: { etage: PrepareStage; presentes: boolean[] }[];
  moities: { A?: TraceMoitie; B?: TraceMoitie };
  appariement: {
    // La paire de compartiments (A, B) a été VISITÉE par la boucle.
    paireAtteinte: boolean;
    satisfiesSets?: boolean;
    jokers?: boolean;
    bucketPairFeasibleMin?: boolean;
    comboAFeasible?: boolean;
    quickOkMin?: boolean;
    quickOkMax?: boolean;
    missingSets?: boolean;
    validationFinale?: boolean;
    collecte: boolean;
  };
  budget: { tronque: boolean; motif: MotifTroncature | null };
  compteurs: {
    poolParSlot: number[];
    filtreParSlot: number[];
    compartimentsA: number;
    compartimentsB: number;
    explorees: number;
    collectes: number;
  };
}

const LIBELLE_VIDE: Record<RelicVide, string> = {
  inventaire: 'aucune relique dans le compte',
  principale: 'aucune relique ne porte la principale demandée',
  type: 'aucune relique ne porte la propriété unique demandée',
  seuil: 'aucune relique n’atteint le seuil de niveau',
  equipee: 'aucune relique équipée',
};

/**
 * Refus NOMMÉ d'une recherche dont le pool de reliques est vide en mode
 * `recherche` (« pool vide = pas de recherche ») : jamais une recherche
 * « sans relique » à la place, jamais un candidat sans relique en `libre`.
 * Levé par `prepareSearch` — donc AVANT toute construction, sur tous les
 * chemins (séquentiel, Worker navigateur, Node). Le CLI l'imprime tel quel,
 * l'écran ne lance pas la recherche dans ce cas.
 *
 * ⚠️ `mode: 'equipped'` sans relique portée (`vide: 'equipee'`) ne refuse
 * PAS : le moteur y reste byte-identique à avant (une recherche sans relique
 * est exactement ce que « garder l'équipée » veut dire quand il n'y en a
 * pas) — c'est la garde de cohérence (`relicMainChoiceApresChangementExemplaire`)
 * qui évite ce cas à l'écran, et le défaut est « Libre ».
 */
export class RechercheRefusee extends Error {
  readonly motif = 'relique-pool-vide' as const;
  constructor(readonly vide: RelicVide) {
    super(`Recherche refusée : aucune relique éligible (${LIBELLE_VIDE[vide]}) — élargir le seuil ou les filtres.`);
    this.name = 'RechercheRefusee';
  }
}

/**
 * Un jeu de stats respecte-t-il les minimums ET les maximums demandés ?
 *
 * ⚠️ Pendant de `respecteMinimums` (artifactOptim.ts), qui ne lit que
 * `minStats` — défaut préexistant côté artéfacts.
 * Ici les deux bornes, parce qu'en mode recherche la borne relâchée d'un
 * MAXIMUM vaut `0` sans principale forcée : un build que TOUTE relique
 * éligible fait dépasser passerait la recherche sans jamais être rejeté.
 */
export function respecteMinEtMax(
  stats: { key: string; total: number }[],
  requirement: Pick<BuildRequirement, 'minStats' | 'maxStats' | 'auraResPre'>,
  propres: AurasPropres
): boolean {
  for (const [k, min] of Object.entries(requirement.minStats)) {
    if (min == null || min <= 0) continue;
    const s = stats.find((x) => x.key === k);
    if (!s || totalCondition(s.total, k, requirement, propres) < min) return false;
  }
  for (const [k, max] of Object.entries(requirement.maxStats ?? {})) {
    if (max == null || max <= 0) continue;
    const s = stats.find((x) => x.key === k);
    if (!s || totalCondition(s.total, k, requirement, propres) > max) return false;
  }
  return true;
}

// La résolution à relique fixe conservait historiquement les maximums hors
// filtre final. Le toggle des auras ajoute seulement les maximums RES/PRE,
// nécessaires à la règle du toggle, sans changer les autres maximums.
export function conditionsPaireFixePosees(requirement: Pick<BuildRequirement, 'minStats' | 'maxStats'>): boolean {
  return Object.values(requirement.minStats).some((v) => (v ?? 0) > 0)
    || (requirement.maxStats?.res ?? 0) > 0 || (requirement.maxStats?.acc ?? 0) > 0;
}

export function respecteConditionsPaireFixe(
  stats: { key: string; total: number }[],
  requirement: Pick<BuildRequirement, 'minStats' | 'maxStats' | 'auraResPre'>,
  propres: AurasPropres
): boolean {
  return respecteMinEtMax(stats, conditionsPaireFixe(requirement), propres);
}

/** Les conditions que juge `respecteConditionsPaireFixe` : les minimums, et des maximums les seuls RES/PRE. */
export function conditionsPaireFixe(
  requirement: Pick<BuildRequirement, 'minStats' | 'maxStats' | 'auraResPre'>
): Pick<BuildRequirement, 'minStats' | 'maxStats' | 'auraResPre'> {
  return {
    minStats: requirement.minStats,
    maxStats: { res: requirement.maxStats?.res, acc: requirement.maxStats?.acc },
    auraResPre: requirement.auraResPre,
  };
}

/**
 * **Le filtre final EXACT de la dimension relique** (appelé par la
 * résolution exacte) : les stats du build AVEC la relique candidate —
 * qui REMPLACE `gear.relic` (jamais un cumul avec l'équipée) —
 * puis minimums ET maximums vérifiés sur ces stats.
 *
 * Obligatoire en aval d'une recherche en mode `recherche` : les bornes
 * (`relPctMax`/`relPctMin`) sont permissives par statistique — elles
 * accordent la meilleure PV %, ATQ % et DEF % à la fois alors qu'une relique
 * n'a qu'UNE principale — donc des candidats survivent sans qu'aucune
 * relique réelle ne leur fasse tenir leurs conditions.
 *
 * Rend aussi les `stats` calculées : l'appelant note le build dessus,
 * un seul `computeStats` par candidate. Les auras propres se résolvent ici,
 * sur les six runes de `gear` : l'appelant n'a rien à transmettre.
 */
export function respecteConditionsAvecRelique(
  gear: GearSet,
  relique: RelicDetail | undefined,
  requirement: Pick<BuildRequirement, 'minStats' | 'maxStats' | 'auraResPre'>
): { stats: StatRow[]; respecte: boolean } {
  const stats = computeStats({ ...gear, relic: relique });
  return { stats, respecte: respecteMinEtMax(stats, requirement, aurasPropresDesRunes(gear.runes)) };
}

/**
 * **Les fiches que juge le test conjoint de la validation** (`pairBuckets`,
 * `Collecteur.valider` ; miroir typé : `ValidationTypee.ecarts`) : hors mode
 * `recherche`, la fiche du build (`stats`, relique portée comprise) ; en mode
 * `recherche`, une par relique REPRÉSENTATIVE (`reliquesRepresentatives`,
 * relicOptim.ts), `computeStats` avec elle À LA PLACE de la relique (jamais
 * un cumul). Chaque tentative — un apport d'artéfacts de `artPossibles` × une
 * fiche — juge minimums ET maximums ensemble ; un build est retenu si l'une
 * passe, et chaque tentative en échec alimente le quasi-succès.
 *
 * ⚠️ **Exact** : une relique n'agit que sur la stat de sa principale, en
 * croissant, donc les représentatives tiennent lieu de toutes les éligibles ;
 * `artPossibles` contient, pour toute vraie paire, un apport au moins aussi
 * bon sur chaque condition (`apportsAtteignables`, réduit dans le sens de
 * chaque condition). Un build est donc retenu si et seulement si une relique
 * éligible et une vraie paire lui font tenir toutes ses conditions — le
 * jugement de la résolution exacte (`respecteConditionsAvecRelique`).
 *
 * `gear` : le build SANS relique en mode `recherche`, avec la paire figée
 * (celle des `stats` collectées) ; l'apport d'une autre paire s'ajoute à plat,
 * après le `ceil`.
 */
export function fichesDuTestConjoint(
  gear: GearSet,
  stats: StatRow[],
  prepared: Pick<PreparedSearch, 'relicRelache' | 'reliquesRepresentatives'>
): StatRow[][] {
  return prepared.relicRelache ? prepared.reliquesRepresentatives.map((relique) => computeStats({ ...gear, relic: relique })) : [stats];
}

// Diagnostic « quasi-succès » — voir docs/03-developpeur/optimizer/
// § Quasi-succès à l'appariement pour le cadrage complet. Sous-produit GRATUIT de
// l'appariement réel (`pairBuckets`) : les stats EXACTES (`computeStats`)
// d'une paire (comboA, comboB) sont déjà calculées au moment où elle est
// rejetée faute de satisfaire toutes les conditions — ce type capture
// laquelle retenir plutôt que la jeter.
export interface StatShortfall {
  key: StatKey;
  kind: 'min' | 'max';
  requested: number;
  actual: number;
  // requested − actual (min) ou actual − requested (max) — toujours > 0
  // (une entrée n'existe que pour une condition EFFECTIVEMENT en échec).
  shortfall: number;
}
export interface NearMiss {
  runeIds: number[];
  stats: StatRow[];
  effTotal: number;
  // Le résultat COMPLET du test conjoint pour cette paire — pas seulement la
  // condition qui a motivé sa conservation — pour pouvoir lire d'où vient
  // l'échec. Une seule entrée par condition EN ÉCHEC (les autres, satisfaites,
  // n'y figurent pas).
  shortfalls: StatShortfall[];
}

// Pourquoi une recherche s'est arrêtée avant d'avoir parcouru tout l'espace :
// le temps (`maxMs`) ou le plafond de candidats (`maxCollected`), global dans
// les deux régimes. Il se DÉDUIT du résultat (plafond atteint ou non : le
// temps est testé avant la collecte, le plafond après), jamais transmis.
export type MotifTroncature = 'maxMs' | 'maxCollected';

export interface SearchResult<C = BuildCandidate[]> {
  // ⚠️ **L'ORDRE N'EST PAS CELUI DE L'OBJECTIF.** Les candidats sortent dans
  // l'ordre où l'appariement les a collectés, pas classés par ce qu'on a
  // demandé de maximiser. `candidates[0]` n'est donc **pas** le meilleur
  // build, et `slice(0, 20)` n'est **pas** le top 20.
  //
  // ⚠️ Passer par `sortCandidates` avant tout affichage ou toute
  // comparaison — c'est la SEULE porte. Lire `candidates[0]` fait conclure à
  // tort « le moteur manque un build meilleur » (le build cherché peut être
  // au rang 6), et en afficher 20 sans tri présente 20 candidats arbitraires
  // comme des résultats.
  candidates: C;
  explored: number;
  truncated: boolean;
  /**
   * Pour chaque condition posée où AU MOINS une paire explorée a satisfait
   * TOUTES LES AUTRES conditions : la MEILLEURE (le plus petit manque sur
   * CETTE condition) parmi ces paires. Une condition qu'aucune paire
   * explorée n'a jamais laissée seule en échec (toujours accompagnée d'au
   * moins une autre condition ratée, ou déjà systématiquement satisfaite)
   * n'a PAS d'entrée ici — absence, jamais une valeur `null` noyée dans le
   * tableau.
   *
   * ⚠️ Champs `SearchResult` NON optionnels, délibérément : voir
   * docs/03-developpeur/optimizer/
   * § Types et transport du quasi-succès — `tsc` doit
   * échouer sur tout site qui construit un `SearchResult` sans eux, plutôt
   * que de laisser un near-miss silencieusement vide passer inaperçu.
   */
  nearMissByCondition: { key: StatKey; kind: 'min' | 'max'; miss: NearMiss }[];
  /**
   * La paire la plus proche explorée, TOUTES conditions confondues (aucune
   * n'a besoin d'être satisfaite) — distance = le plus grand écart RELATIF
   * parmi les conditions en échec (`shortfall / requested`), pour rester
   * comparable entre stats d'échelles différentes (PV en milliers,
   * Précision en dizaines). `null` si aucune paire n'a jamais atteint le
   * test conjoint (rejetée plus tôt par `quickOk`/les bornes optimistes),
   * ou si aucune paire n'a jamais échoué (candidates déjà non vide).
   */
  globalNearMiss: NearMiss | null;
  // Diagnostic seulement — présent ssi `SearchParams.traceur` l'était.
  // Optionnel à dessein (contrairement aux champs near-miss) : un site qui
  // construit un `SearchResult` sans trace n'a rien à dire, ce n'est pas un
  // oubli à faire échouer par `tsc`.
  traceur?: TraceCandidat;
  /**
   * Vrai : aucune heuristique n'a amputé la recherche — le pré-filtrage a
   * gardé toutes les runes de chaque emplacement que les élagages sûrs
   * laissaient (`PreparedSearch.preFiltrageComplet`), et aucun compartiment
   * de la rétention n'a atteint `bucketCap` (`retentionPleine`, rechercheRunes.ts).
   * Non tronquée, une telle recherche a donc parcouru tous les builds valides
   * que les élagages sûrs laissent : l'optimum y est, avec la réserve de la
   * dominance (conditions, objectif, efficience ; voir `ContexteDominance`).
   * Faux, ou absent (un chemin qui ne le relève pas, une recherche arrêtée
   * pendant la construction) : rien n'est promis. Ne dit rien de la
   * troncature, qui se lit à côté (`truncated`). Lu par la profondeur
   * « Exhaustif » (src/lib/profondeurExhaustive.ts).
   * Optionnel à dessein : son absence se lit « non », jamais à tort « oui ».
   */
  sansHeuristique?: boolean;
  /**
   * Les runes de chaque emplacement après les seuls élagages sûrs
   * (`PreparedSearch.poolsSurs`), relevées avec `sansHeuristique` : ce qu'une
   * recherche sans pré-filtrage verrait. Absent : inconnu.
   */
  poolsSurs?: readonly number[];
  /**
   * Ce qu'une rétention sans limite garderait de ces runes
   * (`PreparedSearch.demiBuildsSurs`), relevé avec `poolsSurs`. La profondeur
   * « Exhaustif » en déduit la taille des compartiments que la machine peut
   * tenir. Absent : inconnu.
   */
  demiBuildsSurs?: DemiBuildsSurs;
}

/**
 * Les demi-builds que les élagages sûrs laissent, compartiment par
 * compartiment, dans chaque moitié : ce qu'une construction sans pré-filtrage
 * ni limite de rétention garderait. `tranches` : les tranches de rétention
 * d'un compartiment, chacune à `bucketCap` places. `colonnes` : les stats
 * suivies par demi-build (`trackedKeys`), `contraintes` : celles que
 * l'appariement encode ; les deux disent ce que pèse un demi-build.
 */
export interface DemiBuildsSurs {
  A: number[];
  B: number[];
  tranches: number;
  colonnes: number;
  contraintes: number;
}

// Objectifs : choisis AVANT de lancer la recherche (OptimizerSection.tsx),
// un grand bouton à choix unique — pour orienter le type de rune étudié dès
// le pré-filtrage, pas seulement trier les résultats après coup.
// `'degats_reels'` : les dégâts d'un SORT précis contre un adversaire
// configuré (voir docs/02-app/degats-reels/). Contrairement aux deux
// autres, ses stats pertinentes ne sont PAS fixes — elles dépendent du sort
// choisi (`{ATK}`, `{ATK}*({SPD}+70)/30`, `0.2*{MAX HP}`…). L'écran les
// calcule via `damageRelevantStats` et les transmet dans
// `SearchParams.objectiveStats` ; l'entrée ci-dessous n'est que le repli
// utilisé tant qu'aucun sort n'est résolu (fiche absente — monstre perso —
// ou formule hors modèle). ⚠️ Remplace `'speed_nuker'` (archétype générique
// ATQ+Dmg Crit+VIT, retiré : cet objectif calcule la VRAIE formule d'un sort
// qui dépend de VIT — ex. Lagmaron, `ATQ×(VIT+70)/30` — plutôt qu'une
// approximation qui ignorait VIT au tri final ; voir historique).
// ⚠️ `'degats'` (formule générique ATQ×(1+TC×DC), sans sort ni adversaire) a
// été RETIRÉ : `'degats_reels'` étant mature, c'est une approximation
// strictement inférieure du même besoin — garder les deux ferait hésiter
// sur laquelle choisir. Une recette qui la porte encore
// retombe sur **`'efficience'`** à l'import — même repli que l'ancien
// `'speed_nuker'`, et aux TROIS points d'import (l'écran, `optimizer-search`
// et `optimizer-search-analyze`).
// ⚠️ **Pas `'degats_reels'`**, contrairement à ce que ce commentaire a annoncé :
// « Dégâts réels » exige un sort résolu et un adversaire saisis, qu'une vieille
// recette ne porte pas. Replier dessus aurait fait mesurer autre chose que ce
// que la recette demandait, en silence. `'efficience'` est le repli SANS BIAIS,
// donc le seul honnête ici.
export type Objective = 'efficience' | 'ehp' | 'vitesse' | 'degats_reels';

export const OBJECTIVE_LABELS: { key: Objective; label: string }[] = [
  { key: 'efficience', label: 'Efficience' },
  { key: 'degats_reels', label: 'Dégâts réels' },
  { key: 'ehp', label: 'PV effectifs' },
  { key: 'vitesse', label: 'Vitesse' },
];

// ⚠️ Constantes de RÈGLE DU JEU (pas d'affichage) déplacées ici depuis
// OptimizerSection.tsx pour avoir une SEULE source, utilisée à la fois par
// l'écran et par tout script qui doit reconstruire un `SearchParams` fidèle
// (voir scripts/lib/) — deux copies indépendantes auraient pu diverger en
// silence, exactement le genre de dérive qui a coûté du temps sur ce moteur.

export type SlotFilterPresetKey = 'bas' | 'moyen' | 'haut' | 'extreme';

// Pré-filtrage par emplacement, en PRESETS plutôt qu'un curseur libre —
// calibré par mesure sur un vrai compte (voir
// docs/03-developpeur/optimizer/ § Validation grandeur nature) : 40 est le défaut historique, 300 est la
// valeur qui a permis de retrouver un build réel sur un très gros compte.
export const SLOT_FILTER_PRESETS: { key: SlotFilterPresetKey; label: string; cap: number; hint: string }[] = [
  {
    key: 'bas',
    label: 'Bas',
    cap: 40,
    hint: 'Rapide, mais peut manquer des runes si tu en as beaucoup au même emplacement.',
  },
  {
    key: 'moyen',
    label: 'Moyen',
    cap: 80,
    hint: 'Un bon équilibre entre rapidité et exhaustivité — le choix par défaut.',
  },
  {
    key: 'haut',
    label: 'Haut',
    cap: 150,
    hint: 'Considère plus de runes, donc plus long — utile si Moyen ne trouve pas de résultat satisfaisant.',
  },
  {
    key: 'extreme',
    label: 'Extrême',
    cap: 300,
    hint: 'Le plus complet, mais le plus long — peut prendre plusieurs minutes selon le nombre de conditions demandées.',
  },
];

// Les trois valeurs de statistique principale d'artéfact possibles en jeu
// (codes 100/101/102 = PV/ATQ/DEF, voir ARTIFACT_MAIN dans effects.ts) — la
// valeur elle-même n'est jamais un choix libre, seule la STAT l'est.
export const ARTIFACT_MAIN_VALUE: Record<100 | 101 | 102, number> = { 100: 1500, 101: 100, 102: 100 };
// Libellés de liste, sans moteur qui les lise (`ArtefactsEtReliques.tsx`).
// ⚠️ **Courts, sans « Principale »** (décision de l'utilisateur, pour que
// Attribut et Type tiennent dans une carte étroite) : « ATQ +100 ». Le mot
// avait été ajouté parce que « Comme équipé », lu au milieu de trois
// principales, se lisait « la principale, comme équipé », alors que ce choix
// conserve la PIÈCE entière : c'est l'aide de la carte qui le dit désormais.
export const ARTIFACT_MAIN_OPTIONS: { code: 100 | 101 | 102; label: string }[] = [
  { code: 101, label: 'ATQ +100' },
  { code: 102, label: 'DEF +100' },
  { code: 100, label: 'PV +1500' },
];

// Stats individuellement pertinentes pour chaque objectif — sert à élargir
// leur budget de rétention dans `filterSlot`, et à choisir quelles stats
// obtiennent leur propre tranche de rétention dans `buildBuckets`
// (`retentionKeys`). « Efficience » n'en a pas : c'est déjà la lentille par
// défaut du pré-filtrage (voir `relevance`), aucun biais de plus à lui
// donner.
// ⚠️ **Dégâts n'inclut PAS le Taux Crit.** ATQ et Dmg Crit se maximisent
// (jamais de plafond utile), mais le Taux Crit est plafonné à 100 % en jeu —
// le pousser au-delà n'apporte rien (voir `objectiveScore`, qui l'écrête
// déjà dans le calcul). Pour cet objectif, TC se comporte comme une
// CONDITION à satisfaire (l'utilisateur pose typiquement un minimum, souvent
// 100 % ou une valeur pensée pour se compléter avec un buff en jeu), pas
// comme une cible à maximiser plus loin — sa protection passe entièrement
// par `minEntries` (la tranche combinée par conditions), jamais par cette
// liste. Le mettre ici pousserait la rétention à privilégier des demi-builds
// pour un potentiel TC qui ne sert à rien une fois le plafond atteint.
export const OBJECTIVE_RELEVANT_STATS: Record<Objective, StatKey[]> = {
  efficience: [],
  // ⚠️ REPLI seulement — les vraies stats de « Dégâts réels » dépendent du
  // sort choisi et arrivent par `SearchParams.objectiveStats` (voir
  // `objectiveKeysOf` juste en dessous). Cette entrée sert quand aucun sort
  // n'est résolu (fiche du monstre absente, formule non prise en charge).
  degats_reels: ['atk', 'cd'],
  ehp: ['hp', 'def'],
  vitesse: ['spd'],
};

// Les stats à privilégier au pré-filtrage/à la rétention, avec la
// possibilité de les IMPOSER indépendamment de l'objectif nommé.
//
// ⚠️ **Le moteur reste générique** : il ne sait pas ce qu'est un sort ni
// comment on calcule des dégâts réels — seulement « ces stats-là comptent
// plus que les autres pour cette recherche ». C'est ce qui permet à
// `damage.ts` de rester la seule source du raisonnement métier, sans que ce
// fichier ait à en dépendre (même principe que `pool`, déjà filtré en amont
// sans que le moteur connaisse les périmètres d'exclusion).
export function objectiveKeysOf(objective: Objective | undefined, override: StatKey[] | undefined): StatKey[] {
  if (override) return override;
  // ⚠️ `?? []`, pas un accès direct : `objective` peut porter une valeur
  // ABSENTE de la table — une recette exportée pendant la durée de vie
  // d'un objectif depuis retiré (ex. `speed_nuker`, `degats`) est du JSON non validé, `parseOptimizerRecipe` ne vérifie
  // pas que `objective` fait partie du type. Sans ce repli, `[...objectiveKeysOf(...)]` plus haut dans la
  // pile lève une `TypeError` (spread sur `undefined`) au lieu de dégrader
  // proprement vers « aucun biais » — même esprit de tolérance que le reste
  // de ce fichier de recette (un identifiant introuvable est ignoré, jamais
  // une exception).
  return objective ? (OBJECTIVE_RELEVANT_STATS[objective] ?? []) : [];
}

export function statTotal(stats: StatRow[], key: StatKey): number {
  return stats.find((s) => s.key === key)?.total ?? 0;
}

// Score d'un candidat DÉJÀ CALCULÉ, selon l'objectif choisi. Prend le
// candidat entier (pas seulement ses stats) : « Efficience » lit `effTotal`
// (la mesure choisie globalement — voir compte/runes.md), pas une stat.
// ⚠️ La branche « efficience » hérite donc de la mesure FIGÉE au moment de la
// recherche (voir `BuildCandidate.effTotal`) — pour un tri ou un affichage
// qui doit rester juste si l'utilisateur change de mesure après coup SANS
// relancer, utiliser `candidateMetricTotal` à la place (voir plus bas),
// jamais cette fonction pour « efficience » spécifiquement.
//  - dégâts : espérance sur le taux de critique réellement atteint — ni
//    « toujours critique » ni « jamais », ce que le joueur observe en
//    moyenne sur beaucoup de coups.
//  - PV effectifs : réutilise le facteur de défense déjà documenté dans
//    docs/02-app/mecaniques/ (1000 / (1142 + 3,572 × DEF)), pas une formule maison.
// Contexte supplémentaire exigé par « Dégâts réels » : contrairement aux
// autres objectifs, son score ne se déduit PAS des seules stats du candidat —
// il faut le sort visé et l'adversaire configuré. Passé par l'appelant qui
// les possède (l'écran, ou un script rejouant une recette).
export interface RealDamageContext {
  profile: SkillDamageProfile;
  setup: DamageSetup;
  // Élément du monstre optimisé — décide de la compétence d'invocateur
  // « Puis. d'att. de <élément> ». Déduit du monstre, jamais saisi, donc
  // hors de `setup` (qui ne porte que de la saisie, pour rester partageable
  // dans une recette).
  element: ElementKey | null;
  // Passifs offensifs de CE monstre (voir `monsterOffensivePassives`,
  // damage.ts) — additionnés au sort choisi selon `setup.passifsOffensifs`.
  // Vide = comportement strictement inchangé (aucun passif connu, ou fiche
  // absente).
  passifs: PassifOffensifProfile[];
  // Ce que les artéfacts PRIS EN COMPTE apportent au calcul de dégâts (voir
  // `artifactDamageProfile`, damage.ts) — fixe pour toute une recherche, le
  // moteur n'optimisant à ce stade que les runes. `ARTIFACT_DAMAGE_NEUTRE` =
  // comportement inchangé.
  //
  // ⚠️ Remplace l'ancien `ampliVitPct: number`. Un OBJET parce que les
  // artéfacts contribuent par plusieurs canaux : ajouter chaque ligne comme
  // un champ scalaire de plus aurait obligé à repasser sur les six
  // emplacements qui traversent cette donnée à chaque nouvelle ligne
  // modélisée.
  artefacts: ArtifactDamageProfile;
  // Ce monstre force-t-il le critique quand il est plus rapide que
  // l'adversaire (voir `monsterCritSiPlusRapide`) ? Déduit de la fiche,
  // jamais saisi. `false` = comportement inchangé.
  critSiPlusRapide: boolean;
  // Ce monstre majore-t-il TOUS ses dégâts selon l'écart de VIT (Sonia —
  // voir `monsterBonusDegatsSelonVit`) ? Déduit de la fiche, jamais saisi.
  // `null` = comportement inchangé.
  bonusDegatsSelonVit: { ecartMax: number; pctMax: number } | null;
  // Ce monstre porte-t-il un bonus de dégâts ACCUMULABLE (Momo — voir
  // `monsterBonusDegatsStackable`) ? Déduit de la fiche ; le POURCENTAGE,
  // lui, est saisi par l'utilisateur (`setup.stackPersonnalise`). `null` =
  // comportement inchangé.
  bonusDegatsStack: BonusDegatsStackableProfile | null;
  // Ciri (Feu)/MOS (Feu)/Reyka et Lizardman/Glinodon — voir
  // `monsterCritRateSelonVit`/`monsterBonusStatFixe`. `{}` = comportement
  // inchangé.
  monsterWide: MonsterWideDamageModifiers;
  // Bonus conditionnel à bouton (Jin Kazama, Cyborg, Brownie Magician…) —
  // voir `monsterBonusDegatsConditionnel`. `null` = comportement inchangé.
  bonusDegatsConditionnel: BonusDegatsConditionnelProfile | null;
  // Zenitsu Agatsuma (Ténèbres)/Qilin Slasher (Ténèbres) — voir
  // `monsterBonusDegatsSelonCr`. `null` = comportement inchangé.
  bonusDegatsSelonCr: { ratio: number } | null;
  // Gideon (« Aegis Shell ») — voir `monsterBonusDegatsSelonDef`. `null` =
  // comportement inchangé.
  bonusDegatsSelonDef: { defMax: number; pctMax: number } | null;
  // Brita/Eivor (Eau) — voir `monsterBonusSiAtqSeuil`. `null` =
  // comportement inchangé.
  bonusSiAtqSeuil: { seuil: number; pct: number } | null;
}

/**
 * Le score d'un candidat pour un objectif.
 *
 * `apport` — l'APPORT de la propriété unique de la relique retenue par ce
 * candidat (`relicExclusive.ts`). ⚠️ **Il se
 * PASSE, il ne se calcule pas ici** : son assiette `Y` a besoin du
 * `DamageSetup` (leader skill, compétences d'invocateur), que cette fonction
 * ne reçoit pas hors « Dégâts réels ». C'est l'appelant qui possède le
 * contexte — l'écran, la file, l'oracle — et la MÊME valeur sert alors au
 * choix de la relique et à son classement : jamais deux notes.
 * `APPORT_NEUTRE` (le défaut) = comportement sans effet unique,
 * qui est aussi ce que voit le moteur pendant la recherche relâchée, où
 * aucune relique n'est encore résolue.
 *
 * `propres` — les activations d'aura des six runes de CE candidat
 * (`aurasPropresDesRunes`), obligatoires : `RealDamageContext` et
 * `damageSetup` sont figés pour toute une recherche, pas elles.
 */
export function objectiveScore(
  candidate: BuildCandidate,
  objective: Objective,
  propres: AurasPropres,
  realDamage?: RealDamageContext,
  apport: ApportExclusive = APPORT_NEUTRE,
  damageSetup?: DamageSetup,
  // « Dégâts réels » : ce que le calcul lit du seul réglage, préparé une fois
  // pour tous les candidats notés avec elle (`PreparationReglage`, celle des
  // options du classement). Absente : recalculé à chaque note ; même valeur.
  reglage?: PreparationReglage
): number {
  if (objective === 'efficience') return candidate.effTotal;
  // Les points d'ATQ/DEF/PV des groupes Bravoure/Éternité/Origine entrent
  // dans les stats QUI NOTENT, jamais dans `computeStats` (voir
  // `statsAvecApport`) : les minimums et maximums restent jugés sur la
  // statistique hors combat.
  const stats = statsAvecApport(candidate.stats, apport);
  if (objective === 'vitesse') return statTotal(stats, 'spd');
  if (objective === 'degats_reels') {
    // ⚠️ Sans contexte, on ÉCHOUE bruyamment plutôt que de retomber sur EHP
    // ou une autre formule : un score plausible mais calculé sur un autre
    // modèle que celui affiché à l'utilisateur serait invisible. Même
    // garde-fou que la branche finale de cette fonction, qui a justement
    // rendu visible un trou réel.
    if (!realDamage) {
      throw new Error("objectiveScore : l'objectif « Dégâts réels » exige un contexte (sort + adversaire).");
    }
    return computeTotalDamage(
      realDamage.profile,
      realDamage.passifs,
      stats,
      realDamage.setup,
      propres,
      realDamage.element,
      realDamage.artefacts,
      realDamage.critSiPlusRapide,
      realDamage.bonusDegatsSelonVit,
      realDamage.bonusDegatsStack,
      realDamage.monsterWide,
      realDamage.bonusDegatsConditionnel,
      realDamage.bonusDegatsSelonCr,
      realDamage.bonusDegatsSelonDef,
      realDamage.bonusSiAtqSeuil,
      // Conquête — additive dans le bracket `DMG%` (relevé en jeu).
      apport.dmgPct,
      reglage
    );
  }
  // Filet de sécurité : tout objectif futur sans branche dédiée ci-dessus
  // échoue bruyamment plutôt que de retomber silencieusement sur EHP (voir
  // c'est ce garde-fou qui a justement rendu visible le trou comblé ici).
  if (objective !== 'ehp') {
    throw new Error(`objectiveScore : aucune formule de score pour l'objectif "${objective}".`);
  }
  // Ténacité — terme de `Réductions`, donc des PV effectifs ÉQUIVALENTS :
  // `pvEffectifs / (1 − X / 100)`, dérivé de l'équation (voir
  // `facteurTenacite`). Réduction nulle → facteur 1, valeur d'avant à
  // l'identique.
  return pvEffectifs(stats, propres, damageSetup) * facteurTenacite(apport.reductionPct);
}

/**
 * Les PV EFFECTIFS d'un jeu de statistiques — PV pondérés par la défense.
 *
 * ⚠️ Extraite d'`objectiveScore` pour que l'ÉCRAN puisse afficher la même
 * valeur que celle qui classe : le bouton « Comparer » et la ligne « PV
 * effectifs » d'une carte de résultat en ont besoin, et recopier la formule
 * là-bas aurait donné deux nombres qui divergent au premier ajustement.
 *
 * Les PV et la DEF sont ceux du DÉBUT DU COMBAT, les mêmes que
 * `statsDebutCombat` : compétences d'invocateur, lead et auras rejoignent les
 * stats de fiche, sans les muter, dans UN seul `ceil` par stat. Le buff de DEF
 * n'y entre pas.
 *
 * `propres` — activations d'aura des runes de ce build, obligatoires ;
 * `setup` absent = le réglage par défaut (contenu normal, ni lead ni aura
 * externe).
 */
export function pvEffectifs(stats: StatRow[], propres: AurasPropres, setup: DamageSetup = DEFAULT_DAMAGE_SETUP): number {
  const pct = pctPvEtDefDebutCombat(setup, propres);
  const debutCombat = (key: 'hp' | 'def') => statTotal(stats, key) + Math.ceil(((stats.find((s) => s.key === key)?.base ?? 0) * pct[key]) / 100);
  const hp = debutCombat('hp');
  const def = debutCombat('def');
  // ⚠️ Constantes importées de damage.ts, seule source du facteur de défense
  // pour toute l'app — l'arithmétique reste écrite TELLE QUELLE (et non
  // `hp / defenseFactor(def)`, pourtant mathématiquement identique) : passer
  // par la division changerait les derniers bits du résultat, donc l'ordre de
  // deux candidats à égalité près, pour zéro bénéfice.
  return (hp * (DEF_FACTOR_CONST + DEF_FACTOR_COEF * def)) / 1000;
}

// Efficience/Score total d'un candidat, recalculé À LA DEMANDE à partir des
// VRAIES runes, dans la mesure COURANTE — contrairement à `BuildCandidate.
// effTotal`, figé dans la mesure active au moment de la recherche. À utiliser
// pour tout affichage ou tri qui doit rester cohérent avec le popover d'une
// rune individuelle (lui-même toujours recalculé en direct) même si
// l'utilisateur bascule Efficience ↔ Score (menu ⚙) après avoir lancé la
// recherche, sans la relancer.
//
// `plafond` : « Plafonner l'efficience » de la recherche qui a produit le
// candidat (`SearchParams.plafondEfficience`, `null` éteint), jamais l'état
// courant de l'écran — le classement de la recherche l'a déjà appliqué.
export function candidateMetricTotal(
  candidate: BuildCandidate,
  runeById: Map<number, RuneDetail>,
  metric: OptimMetric,
  plafond: PlafondEfficience | null
): number {
  const runes: RuneDetail[] = [];
  for (const id of candidate.runeIds) {
    const r = runeById.get(id);
    if (r) runes.push(r);
  }
  return mesureDesRunes(runes, candidate.stats, metric, plafond);
}

/**
 * La mesure d'un build : la somme de ses runes dans la mesure donnée, de
 * gauche à droite (l'ordre de `runes.reduce` du moteur), moins la retenue de
 * plafond sous « Plafonner l'efficience » (`retenueDesLignes`, lue sur la
 * fiche `stats`). La SEULE expression, que la somme vienne du moteur
 * (`effTotal`) ou d'un affichage : deux écritures donneraient deux notes.
 */
export function mesureDesRunes(runes: readonly RuneDetail[], stats: readonly StatRow[], metric: OptimMetric, plafond: PlafondEfficience | null): number {
  let sum = 0;
  for (const r of runes) sum += metric === 'eff' ? runeEfficiency(r) : runeScore(r);
  return plafond ? sum - retenueDesLignes(runes, stats, metric, plafond) : sum;
}

/**
 * Classe les candidats d'une recherche selon un critère. **Source UNIQUE**,
 * partagée par l'écran et par tout script — même raison que
 * `damageRelevantStats` : deux tris séparés divergeraient en silence.
 *
 * ⚠️ **`SearchResult.candidates` n'est PAS trié par l'objectif** (voir son
 * commentaire). Sans passer par ici, `candidates[0]` est un build arbitraire.
 * Raison d'être : comparer au premier candidat fait conclure à tort « le
 * moteur manque un build meilleur et faisable » (le build cherché peut être
 * au rang 6), et afficher 20 candidats non triés les présente comme des
 * résultats.
 *
 * ⚠️ **Ne mute pas l'entrée** — un tri en place sur le tableau du moteur
 * rendrait l'ordre dépendant de qui a affiché en premier.
 */
export function sortCandidates(
  candidates: BuildCandidate[],
  sortBy: StatKey | Objective,
  opts: {
    // Nécessaire pour `'degats_reels'`. Absent = l'ordre est laissé tel quel
    // plutôt que de lever : un `sortBy` hérité d'un monstre précédent peut
    // porter cet objectif alors que le monstre courant n'a aucun sort
    // calculable (le tri n'est alors même pas proposé à l'écran).
    realDamage?: RealDamageContext | null;
    damageSetup?: DamageSetup;
    // Nécessaires pour `'efficience'`. ⚠️ On recalcule depuis les VRAIES runes
    // dans la mesure COURANTE plutôt que de lire `candidate.effTotal`, figé
    // dans la mesure active au moment de la recherche — sinon le classement
    // diverge du popover d'une rune dès que l'utilisateur bascule
    // Efficience ↔ Score sans relancer.
    runeById?: Map<number, RuneDetail>;
    metric?: OptimMetric;
    // « Plafonner l'efficience » de la recherche qui a produit les candidats
    // (`SearchParams.plafondEfficience`) ; absent ou `null` = mesure brute.
    plafondEfficience?: PlafondEfficience | null;
    /**
     * Le profil d'artéfacts PROPRE à un candidat, quand il en a un.
     *
     * ⚠️ **Indispensable dès que les artéfacts sont optimisés par build.**
     * `realDamage.artefacts` porte le profil de la paire SUPPOSÉE, commune à
     * tous. Si les stats d'un candidat ont été recalculées avec SA paire mais
     * que son profil de dégâts reste celui de la paire supposée, on note des
     * stats issues d'un modèle avec les lignes d'effet d'un autre — exactement
     * l'asymétrie que ce module passe son temps à traquer.
     *
     * Absent, ou rendant `null` : on retombe sur `realDamage.artefacts`.
     */
    artefactsDuBuild?: (c: BuildCandidate) => ArtifactDamageProfile | null;
    /**
     * L'APPORT de la propriété unique de la relique retenue par un candidat
     * (`relicExclusive.ts`) — même rôle qu'`artefactsDuBuild` : ce qui
     * est propre à CE candidat une fois son équipement résolu, et que le
     * classement doit voir sous peine de noter autrement que le choix.
     *
     * Absent, ou rendant `null` (candidat en attente, pas de dimension
     * relique) : apport neutre, exactement l'ordre sans effet unique.
     */
    exclusiveDuBuild?: (c: BuildCandidate) => ApportExclusive | null;
    /**
     * « Dégâts réels » : ce que le calcul lit du seul réglage, préparé une
     * fois pour tous les candidats notés avec ces options
     * (`PreparationReglage`, damage.ts), reconnu à l'identité du sort, du
     * réglage et des modificateurs de `realDamage`, qui ne doit donc jamais
     * être modifié en place pendant sa vie. Posée par `optionsDuContexte`
     * (contexte de résultat jamais modifié : gelé dans l'écran, copie reçue
     * par `postMessage` dans le Worker) ; absente, recalculé à chaque note — même
     * valeur, au bit près.
     */
    reglage?: PreparationReglage;
    /**
     * Les activations d'aura PROPRES aux six runes d'un candidat,
     * lues par « Dégâts réels » et « PV effectifs ». ⚠️ **Obligatoire**,
     * contrairement aux deux voisins ci-dessus : un oubli ne doit jamais
     * retomber sur « aucune aura propre » en silence. `aurasPropresParRunes`
     * la construit depuis le pool ; `() => AUCUNE_AURA_PROPRE` seulement pour
     * des candidats réellement sans runes (stats synthétiques).
     */
    aurasPropresDe: (c: BuildCandidate) => AurasPropres;
  }
): BuildCandidate[] {
  const score = scorerPour(sortBy, opts);
  return classerParNote(candidates, score);
}

function classerParNote(candidates: BuildCandidate[], score: ((c: BuildCandidate) => number) | null): BuildCandidate[] {
  // Contexte manquant (« Dégâts réels » sans sort calculable, « Efficience »
  // sans runeById/metric) : ordre laissé en place, jamais une exception.
  if (!score) return candidates.slice();

  // ⚠️ **DÉCORER / TRIER / DÉDÉCORER — le score calculé UNE FOIS par candidat.**
  //
  // Le comparateur appelait `objectiveScore` sur ses DEUX arguments, à chaque
  // comparaison : pour « Dégâts réels », cela déroulait `computeTotalDamage`
  // ~2 n log n fois, soit ~3,4 MILLIONS de calculs de dégâts pour 100 000
  // candidats — alors qu'il n'y a que 100 000 scores distincts à connaître.
  // Mesuré : 1 084 ms par tri sur un compte réel, sur le FIL PRINCIPAL.
  //
  // ⚠️ **Exactement équivalent, pas une approximation.** Le score est une
  // fonction PURE du candidat — ses stats, et les auras propres de ses runes
  // (`aurasPropresDe`) : tout le reste (profil de sort,
  // passifs, adversaire, modificateurs monstre-wide) est figé pendant un tri.
  // Vérifié par différentiel sur 5 monstres × 100 000 candidats, dont les cas
  // qui mobilisent le scaling sur la VIT (Sonia), les dégâts fixes sur PV
  // propres (Shahat) et un bonus ACCUMULABLE (Momo, Trevor) : ordre strictement
  // identique, élément par élément.
  //
  // ⚠️ Et c'est plus ROBUSTE, pas seulement plus rapide : un comparateur qui
  // recalcule ses deux opérandes à chaque appel produirait un ordre arbitraire
  // — sans rien signaler — si le score n'était pas parfaitement déterministe.
  // Ici chaque candidat porte un score unique et figé.
  //
  // ⚠️ Le tri reste STABLE (garanti par la spec depuis ES2019) : à score égal,
  // l'ordre d'entrée est préservé, comme avant.
  const decore = candidates.map((c) => ({ c, s: score(c) }));
  decore.sort((x, y) => y.s - x.s);
  return decore.map((d) => d.c);
}

// Candidats et stats immuables entre publications : la résolution donne un
// nouvel objet, stabilisé par candidatAvecSaPaire tant que sa réponse demeure.

/**
 * Le score d'UN candidat, EXACTEMENT celui qui le classe dans
 * `sortCandidates` avec les mêmes `opts` — pour qu'une carte de résultat ou
 * un script AFFICHE la valeur qui ordonne, jamais une formule recopiée à côté.
 * ⚠️ La carte « Dégâts réels » recopiait `computeTotalDamage` sans l'apport
 * de la relique retenue (Conquête), et « PV effectifs » `pvEffectifs` sans
 * Ténacité ni points Bravoure/Éternité/Origine : deux chiffres différents de
 * celui du tri. `null` quand le tri laisserait
 * l'ordre en place, faute de contexte.
 */
export function scoreDuCandidat(
  candidate: BuildCandidate,
  sortBy: StatKey | Objective,
  opts: Parameters<typeof sortCandidates>[2]
): number | null {
  const score = scorerPour(sortBy, opts);
  return score ? score(candidate) : null;
}

/**
 * `aurasPropresDe` de `sortCandidates` depuis le pool : les activations
 * d'aura des runes réelles de chaque candidat (`aurasPropresDesRunes`,
 * `activeSets`). Une rune absente du pool est ignorée, exactement comme la
 * reconstruction de l'équipement d'un candidat à l'écran (`runeById.get(id)`
 * puis `filter(Boolean)`), pour que les deux lisent les mêmes runes.
 */
export function aurasPropresParRunes(runeById: Map<number, { set: string }>): (c: { runeIds: number[] }) => AurasPropres {
  const lire = (c: { runeIds: number[] }) => aurasPropresDesRunes(c.runeIds.map((id) => runeById.get(id)).filter((r): r is { set: string } => r != null));
  INVENTAIRES_AURAS.set(lire, runeById);
  return lire;
}

export type OptionsDeClassement = Parameters<typeof sortCandidates>[2];
const INVENTAIRES_AURAS = new WeakMap<OptionsDeClassement['aurasPropresDe'], object>();
const SOURCES_OPTIONS_COMPACTES = new WeakMap<OptionsDeClassement, {
  source: Parameters<typeof optionsDeClassement>[0]; exclusive: OptionsDeClassement['exclusiveDuBuild'];
}>();
const IDENTITES_INVENTAIRES = new WeakMap<object, number>();
let prochaineIdentiteInventaire = 0;

/** Contrôle à la frontière de version ; aucune fonction de données n'est mémorisable. */
export function verifierDonneesCompactes(v: unknown, vues = new WeakSet<object>()): void {
  if (typeof v === 'function') throw new CandidatNonCompactable('Fonction dans les données de classement');
  if (v === null || typeof v !== 'object' || vues.has(v)) return;
  vues.add(v);
  for (const valeur of Object.values(v)) verifierDonneesCompactes(valeur, vues);
}

/** Adaptateur du score commun ; les accesseurs ne sont lus que pour une version nouvelle. */
export function preparerNotationCompacte(critere: StatKey | Objective, options: OptionsDeClassement): {
  contexte: string; noter: (c: BuildCandidate) => number | null;
} | undefined {
  const provenance = SOURCES_OPTIONS_COMPACTES.get(options);
  const source = provenance?.source;
  const inventaireAuras = INVENTAIRES_AURAS.get(options.aurasPropresDe);
  if (!source || !inventaireAuras) return undefined;
  // Les options publiques restent utilisables par les outils génériques :
  // remplacer un champ après construction retire leur provenance compacte.
  if (options.realDamage !== source.realDamage || options.damageSetup !== source.damageSetup
    || options.metric !== source.metric || options.plafondEfficience !== (source.plafondEfficience ?? null)
    || options.runeById !== source.runeById
    || options.aurasPropresDe !== source.aurasPropresDe || options.artefactsDuBuild !== source.artefactsDuBuild
    || options.exclusiveDuBuild !== provenance.exclusive) return undefined;
  const identite = (objet: object) => {
    let id = IDENTITES_INVENTAIRES.get(objet);
    if (id === undefined) { id = ++prochaineIdentiteInventaire; IDENTITES_INVENTAIRES.set(objet, id); }
    return id;
  };
  // Six ids sont obligatoires dans le magasin : cette sonde ne désigne aucun
  // résultat. Elle lit la relique fixe, sans dépendre d'une résolution du cache.
  let fixe: EtatRelique;
  try { fixe = source.etatReliqueDe({ runeIds: [], stats: [], effTotal: 0 }); }
  catch { return undefined; } // Un accesseur générique peut exiger un vrai candidat.
  const commun = [critere, source.realDamage, source.damageSetup, source.metric, source.plafondEfficience ?? null,
    source.contexteExclusive, fixe, identite(source.runeById), identite(inventaireAuras)];
  verifierDonneesCompactes(commun);
  const contexte = JSON.stringify(commun, (_k, v) => typeof v === 'number'
    ? Object.is(v, -0) ? ['nombre', '-0'] : !Number.isFinite(v) ? ['nombre', String(v)] : v : v);
  const calculable = scorerPour(critere, options) !== null;
  return { contexte, noter: (c) => {
    if (!calculable) return null;
    const propres = options.aurasPropresDe(c);
    const artefacts = options.artefactsDuBuild?.(c) ?? null;
    const apport = options.exclusiveDuBuild?.(c) ?? null;
    verifierDonneesCompactes([propres, artefacts, apport]);
    const score = scorerPour(critere, { ...options, aurasPropresDe: () => propres,
      artefactsDuBuild: () => artefacts, exclusiveDuBuild: () => apport });
    return score ? score(c) : null;
  } };
}

/**
 * Les options du classement AFFICHÉ — construites ICI pour l'écran (tri et
 * cartes « Dégâts réels » / « PV effectifs », `optionsDuTriAffiche`) et pour le
 * CLI : un oubli dans l'un des deux ne peut plus diverger en silence, et le
 * test appelle le même producteur que l'écran.
 *
 * ⚠️ **La relique dont l'effet unique est compté suit `etatReliqueDe`**, l'état
 * que la carte AFFICHE (`etatReliqueDuBuild`, relicQueue.ts) — jamais une
 * seconde lecture :
 * - `fixe` (`off`, `equipped`, pas de contexte) : la relique de la fiche,
 *   connue sans attendre la file ; `c.stats` contiennent déjà sa principale
 *   (le moteur la pose, `SearchParams.relic`) ;
 * - `resolue` : la relique RETENUE pour ce build ;
 * - `en attente` et `rejete` : apport NEUTRE, jamais un repli sur la relique
 *   de la fiche (les stats d'un build en attente sont celles du moteur, sans
 *   relique).
 * Ne compter que la relique retenue ferait ignorer, hors `recherche`, l'effet
 * unique de la relique portée à la carte et au tri, alors que la file le
 * compte en notant ses paires.
 *
 * L'effet unique s'applique UNE fois, dans le score (`scorerPour`), sur ces
 * stats : jamais dans `computeStats`, jamais dans les conditions.
 */
export function optionsDeClassement(e: {
  realDamage: RealDamageContext | null;
  damageSetup: DamageSetup;
  runeById: Map<number, RuneDetail>;
  metric: OptimMetric;
  // Celui de la recherche qui a produit les candidats (`SearchParams.
  // plafondEfficience`), jamais l'écran courant. Absent = mesure brute.
  plafondEfficience?: PlafondEfficience | null;
  aurasPropresDe: (c: BuildCandidate) => AurasPropres;
  artefactsDuBuild: (c: BuildCandidate) => ArtifactDamageProfile | null;
  etatReliqueDe: (c: BuildCandidate) => EtatRelique;
  contexteExclusive: { setup: DamageSetup; element: ElementKey | null };
  // La préparation du réglage, partagée par les options d'un même contexte
  // (`optionsDuContexte` : une par contexte de résultat, jamais modifié
  // pendant sa vie — gelé par `copierDonnees` dans l'écran, copie reçue par
  // `postMessage` que seul le corps du classement tient dans le Worker). ⚠️ Seulement pour
  // un `realDamage` immuable : l'API directe peut modifier sort ou réglage en
  // place sur les mêmes objets, qu'une préparation relirait périmés ; absente,
  // chaque note recalcule tout.
  reglage?: PreparationReglage;
}): OptionsDeClassement {
  const options: OptionsDeClassement = {
    reglage: e.reglage,
    realDamage: e.realDamage,
    damageSetup: e.damageSetup,
    runeById: e.runeById,
    metric: e.metric,
    plafondEfficience: e.plafondEfficience ?? null,
    aurasPropresDe: e.aurasPropresDe,
    artefactsDuBuild: e.artefactsDuBuild,
    exclusiveDuBuild: (c) => {
      const etat = e.etatReliqueDe(c);
      return apportExclusive(
        etat.etat === 'fixe' || etat.etat === 'resolue' ? etat.relique : undefined,
        c.stats,
        e.contexteExclusive.setup,
        e.aurasPropresDe(c),
        e.contexteExclusive.element
      );
    },
  };
  SOURCES_OPTIONS_COMPACTES.set(options, { source: e, exclusive: options.exclusiveDuBuild });
  return options;
}

/**
 * La valeur de RÉFÉRENCE du bouton « Comparer » : la FICHE (`selected.gear`,
 * build validé compris) notée comme un candidat, par `scoreDuCandidat`, avec
 * des options PROPRES à la référence — jamais les accesseurs du cache des
 * résultats.
 *
 * Tout se déduit de `fiche`, pour qu'aucun appelant ne puisse mêler deux
 * équipements : ses stats (`computeStats`, principale de la relique
 * comprise), ses auras propres, le profil de SA paire d'artéfacts et l'effet
 * unique de SA relique. ⚠️ Le profil d'artéfacts éventuellement présent dans
 * `contexte.degats` est IGNORÉ : l'ancien écart « Dégâts réels » notait les
 * stats de la fiche avec le profil de `searchArtifacts` (la paire de la
 * recherche), et sans l'effet unique — faux dans les deux sens.
 */
export function scoreDeReference(
  critere: StatKey | Objective,
  fiche: GearSet,
  contexte: {
    degats: Omit<RealDamageContext, 'artefacts'> | null;
    damageSetup: DamageSetup;
    exclusive: { setup: DamageSetup; element: ElementKey | null };
  }
): number | null {
  const stats = computeStats(fiche);
  const propres = aurasPropresDesRunes(fiche.runes);
  const apport = apportExclusive(fiche.relic, stats, contexte.exclusive.setup, propres, contexte.exclusive.element);
  const pseudo: BuildCandidate = { runeIds: [], stats, effTotal: 0 };
  return scoreDuCandidat(pseudo, critere, {
    realDamage: contexte.degats ? { ...contexte.degats, artefacts: artifactDamageProfile(fiche.artifacts) } : null,
    damageSetup: contexte.damageSetup,
    aurasPropresDe: () => propres,
    exclusiveDuBuild: () => apport,
  });
}

// Le score d'UN candidat pour ce critère — `null` quand le contexte nécessaire
// manque, auquel cas l'appelant laisse l'ordre en place.
function scorerPour(
  sortBy: StatKey | Objective,
  opts: {
    realDamage?: RealDamageContext | null;
    damageSetup?: DamageSetup;
    runeById?: Map<number, RuneDetail>;
    metric?: OptimMetric;
    plafondEfficience?: PlafondEfficience | null;
    artefactsDuBuild?: (c: BuildCandidate) => ArtifactDamageProfile | null;
    exclusiveDuBuild?: (c: BuildCandidate) => ApportExclusive | null;
    reglage?: PreparationReglage;
    aurasPropresDe: (c: BuildCandidate) => AurasPropres;
  }
): ((c: BuildCandidate) => number) | null {
  // Même patron qu'`artefactsDuBuild` : ce qui est PROPRE à un candidat une
  // fois son équipement résolu. Absent, ou rendant `null` (relique pas encore
  // résolue, aucune dimension relique) → neutre, l'ordre sans effet unique.
  const apportDe = (c: BuildCandidate) => opts.exclusiveDuBuild?.(c) ?? APPORT_NEUTRE;
  if (sortBy === 'efficience') {
    const { runeById, metric } = opts;
    if (!runeById || !metric) return null;
    const plafond = opts.plafondEfficience ?? null;
    return (c) => candidateMetricTotal(c, runeById, metric, plafond);
  }
  if (sortBy === 'degats_reels') {
    const ctx = opts.realDamage;
    if (!ctx) return null;
    return (c) => {
      const propre = opts.artefactsDuBuild?.(c);
      // `{ ...ctx, artefacts }` garde le sort, le réglage et les modificateurs
      // de `ctx` : la préparation les reconnaît d'un candidat à l'autre.
      return objectiveScore(c, sortBy, opts.aurasPropresDe(c), propre ? { ...ctx, artefacts: propre } : ctx, apportDe(c), undefined, opts.reglage);
    };

  }
  if (sortBy === 'ehp' || sortBy === 'vitesse')
    return (c) => objectiveScore(c, sortBy, opts.aurasPropresDe(c), undefined, apportDe(c), opts.damageSetup);
  // ⚠️ **Un tri par stat juge la FICHE** (`c.stats`), comme la carte
  // (`StatPanel`, `row.total`) et les conditions min/max : jamais les points
  // Bravoure/Éternité/Origine, acquis au début du combat comme les auras, le
  // lead et l'invocateur, qu'il ne compte pas non plus (option (a) de l'utilisateur). La MÊME expression
  // note une paire dans les régimes `hp`/`atk`/`def` (`evaluerPourRegime`).
  return (c) => statTotal(c.stats, sortBy);
}

// ⚠️ **Il n'existe PLUS de budget de PAIRES** (`DEFAULT_MAX_NODES`, puis
// `adaptiveMaxNodes` + escalade) : supprimé au profit de la borne exacte
// `totalPairCount` — voir son commentaire pour la démonstration. Ne subsistent
// que les DEUX bornes ci-dessous (candidats collectés, temps écoulé), plus
// la taille de l'espace lui-même. Toute lecture de ce fichier qui suppose
// encore un plafond de nœuds est périmée.
// ⚠️ Relevé de 5000 à 100 000 (×20) — demande explicite : trouver le
// meilleur build importe plus que la vitesse, une recherche allant jusqu'à
// ~1 minute est acceptable. Mesuré avant de relever
// (scripts/benchmark-search-budget.ts) plutôt
// que deviné : au preset « Moyen » (slotFilterCap=80, le défaut réel),
// relever `maxCollected` de 5000 à 100 000 a fait passer un scénario serré
// (maximum posé) de 95,2 % à 100 % du meilleur trouvé, pour un coût de temps
// négligeable (< 1 s de plus, sur un total < 2 s). Au preset « Extrême »
// (slotFilterCap=300), aucun effet mesuré sur la qualité NI sur le temps
// (~22-55 s, dominés par la construction des compartiments — un coût FIXE
// de `slotFilterCap`, indépendant de `maxCollected`) : ce plafond n'y était
// déjà pas le facteur limitant, donc le relever n'y coûte quasiment rien de
// plus. (Le budget de paires d'alors avait été relevé dans la même
// proportion pour ne pas redevenir, lui, le facteur limitant à la place —
// il n'existe plus, voir ci-dessus.)
// ⚠️ Puis relevé à 1 000 000 : tous les builds valides se gardent, en
// colonnes compactes, jusqu'au million — jamais un top K sous ce plafond. Au
// million, le classeur tient ~295 octets par build (~464 avec « Vérifier
// toutes les combinaisons trouvées », cache des notés plein), compté par
// `byteLength` sur le vrai propriétaire (test `testPlafondCompactMillion`),
// et les blocs reçus (120 octets par build) jusqu'à la fin de la
// construction de l'index. Une allocation qui échoue dans le classeur
// arrête proprement (« arrêt : mémoire », `ArretMemoire` de
// classementCompact.ts), sans relance. Décision et options écartées :
// docs/04-decisions/adr/plafond-de-builds.md.
// Surchargeable via SearchParams.maxCollected ; au bureau, le Worker de
// recherche le remplace par le plafond de la machine (src/lib/plafondBuilds.ts).
// Au-delà, l'écran et le CLI ne s'arrêtent plus : ils gardent les meilleurs
// selon l'objectif lancé (`SearchParams.auDelaDuPlafond`, selectionMeilleurs.ts).
export const MAX_COLLECTED = 1_000_000;
// Filet de sécurité indépendant de `maxCollected` : sur les scénarios
// mesurés (500 à 5000 runes, scripts/benchmark-optim.ts), le pire cas était
// sous ~4 s — 15 s laisse une marge large avant de considérer qu'une
// recherche est anormalement lente, sans jamais bloquer l'interface
// puisqu'elle tourne dans un Worker. Surchargeable via SearchParams.maxMs.
export const DEFAULT_MAX_MS = 15_000;
// Deux paquets par slot : les runes du (ou des) set(s) demandé(s) — pour
// garantir qu'une combinaison satisfaisant le combo reste atteignable même
// après filtrage — et les meilleures runes toutes provenances, pour la
// diversité des slots « libres ». L'union des deux, dédupliquée.
// Exportée : c'est le défaut réel appliqué par `prepareSearch` quand
// `SearchParams.slotFilterCap` est omis — un test qui vérifie une propriété
// dépendant de `slotFilterCap` (ex. `estimatePairBound`) sur un appel sans
// override doit connaître CETTE valeur précise, pas la redevine/dupliquer en
// dur (risque de dérive silencieuse si elle change un jour).
export const MAX_PER_SLOT_MATCH = 40;
// ⚠️ Exportée (au lieu de rester privée) uniquement pour que les scripts de
// mesure (filterslot-topk-diag.ts) important les VRAIES valeurs de
// production plutôt que de les dupliquer localement : une copie locale (par
// exemple 80/40, asymétrique, jamais vraie en production) produirait une
// mesure de divergence qui ne caractérise pas le vrai comportement de
// filterSlot.
export const MAX_PER_SLOT_FILL = 40;
// ⚠️ En plus des deux paquets ci-dessus : le meilleur d'un slot sur CHAQUE
// stat individuellement, même sans minimum demandé dessus. Sans ça, le
// pré-filtrage ne retient que ce qui sert les minimums SAISIS — si
// l'utilisateur ne demande aucun minimum de VIT puis trie les résultats
// « par VIT », le pool a déjà pu écarter les meilleures runes VIT au profit
// de runes globalement plus « pertinentes » pour d'autres critères. Le tri
// après coup (voir OptimizerSection.tsx) ne peut être honnête que si le pool
// pré-filtré garde une chance à chacun des 9 critères de tri proposés.
// ⚠️ Les deux constantes ci-dessous sont exportées pour le harnais de
// diagnostic, qui doit dire — pour une rune précise — si elle est retenue
// par le budget top-K PAR STAT, sans dupliquer ces valeurs (voir
// docs/03-developpeur/optimizer/ § Suivi d'une rune, étage par étage).
export const PER_STAT_KEEP = 6;
// Budget élargi pour les stats de l'OBJECTIF choisi (voir OBJECTIVE_RELEVANT_
// STATS) : l'utilisateur a explicitement dit « je cherche des dégâts » (ou
// « des PV effectifs ») avant même de lancer la recherche — le pré-filtrage
// doit lui laisser une vraie chance d'en trouver, pas juste une place parmi
// six comme les autres stats.
export const PER_STAT_KEEP_OBJECTIVE = 24;
// Combinaisons retenues PAR TRANCHE, DANS un compartiment (pas par slot,
// voir l'en-tête du fichier) — depuis la 3ᵉ recalibration ci-dessous, CHAQUE
// tranche (générique, combinée, une par stat de `retentionKeys`) reçoit ce
// nombre de places EN PROPRE (voir `buildBuckets`, `genericCap`), pas un
// total partagé divisé par le nombre de tranches. Borne la mémoire
// indépendamment de `slotFilterCap` : même à un pré-filtrage large, une
// tranche ne grossit jamais au-delà de ça.
// ⚠️ Historique des deux premiers calibrages, quand cette constante
// représentait encore un budget TOTAL partagé (pas un budget par tranche) :
// 600 → 5000 (×8,3, deck 10 Lushen, ATQ/Taux Crit/Dmg Crit : le demi-build
// réel avait besoin d'au moins ~2900-3000 places dans sa tranche la plus
// favorable) ; 5000 → 8000 (×1,6, Sonia deck 14, 4 minimums à la fois :
// besoin du rang #1212 sur sa meilleure tranche, mais 6 tranches à
// `bucketCap=5000` ÷ 6 ne lui laissaient que 833 places). Chaque fois,
// `DEFAULT_MAX_NODES` a dû être relevé DANS LA MÊME FOULÉE (voir son propre
// commentaire) : relever seulement ce plafond peut faire RECULER un résultat
// déjà trouvé (chaque paire de compartiments coûte plus cher à parcourir à
// `bucketCap` élevé, donc sans plus de budget de paires, la recherche épuise
// son budget sur MOINS de paires explorées, pas plus).
//
// ⚠️ **Partage à parts égales ABANDONNÉ après le second calibrage** :
// diviser le budget total par le nombre de tranches dilue CHAQUE tranche à
// mesure qu'on pose PLUS de conditions à la fois — un plafond qui recule
// structurellement, jamais « assez grand pour de bon » : même `bucketCap
// (total)=8000` échouait encore sur un cas synthétique à 8 conditions
// simultanées (vérifié directement, pas supposé). Passé à une réservation
// FIXE par tranche : la mémoire d'un compartiment grandit maintenant avec le
// nombre de conditions posées (logique, c'est justement là qu'il en faut le
// plus), sans jamais dégrader une tranche existante en ajoutant une autre.
// Recalibré à la baisse dans la foulée (8000 → 1500 PAR TRANCHE, pas un
// retour en arrière : la sémantique a changé) — mesuré sur les TROIS cas
// réels connus (rang le plus défavorable observé : #1212, Sonia deck 14) et
// sur un test de stress à 5 conditions simultanées inventé pour cette
// recalibration : les quatre retrouvent leur build exact, entre 35 et 107 s,
// toujours sous la barre des 2 minutes. `bucketCap (par tranche)=2000`
// testé aussi : plus de marge sur le rang, mais un compartiment plus gros
// épuisait le BUDGET DE PAIRES d'alors sur MOINS de paires de compartiments
// explorées (même piège que d'habitude) — a fait RECULER deck 10 Lushen
// (retrouvé à 1500, plus retrouvé à 2000 à budget égal), écarté pour cette
// raison. ⚠️ Ce budget n'existe plus (voir `MAX_COLLECTED` plus haut) :
// c'est le paragraphe suivant qui vaut aujourd'hui.
// ⚠️ Un cas encore plus extrême (8 conditions à la fois) échoue toujours,
// mais pour une raison DIFFÉRENTE et hors de portée de cette constante : une
// des runes réelles ne survit déjà plus à `filterSlot` (le pré-filtrage PAR
// SLOT, pas la rétention par compartiment) — dilution analogue, mais un
// autre étage du pipeline. Documenté comme limite connue plutôt que corrigé
// ici : demander 8 conditions à la fois est un usage extrême, jamais observé
// en pratique contrairement aux cas à 3-5 qui ont motivé cette recalibration.
//
// ⚠️ **Relevé une quatrième fois, 1500 → 3000, une fois l'escalade de budget
// de nœuds en place**. Le rejet de
// `bucketCap=2000` ci-dessus supposait un budget de paires FIXE : un
// compartiment plus gros épuise ce budget sur MOINS de paires, faisant
// reculer un résultat déjà trouvé. Cette hypothèse ne tient pas (pas
// d'escalade) : le seul
// arbitre est le budget-TEMPS, sous lequel un compartiment plus gros
// coûte plus cher par paire de compartiments sans jamais raccourcir
// l'exploration d'un plafond de nœuds. C'est bien à ce régime-là que le
// relèvement a été validé (l'escalade rendait déjà le budget équivalent à
// « tout ce que le temps permet »), donc aucune recalibration n'est due —
// REMESURÉ sur
// TOUTE la batterie de cas réels connus (deck 10 ET deck 11 Lushen, Sonia
// deck 6, Sonia deck 14, Ciri défense équipe 3), aucune régression : chacun
// reste trouvé EXACTEMENT, en 1,7 s à 130 s selon le cas, largement sous les
// 10 minutes réelles de l'écran (`HARD_TIMEOUT_MS`). Et ça RÉSOUT le cas qui
// avait motivé cette relecture (Lushen deck 15 offense, `rage` demandé seul
// au lieu de `rage+blade` — voir « Limites connues » plus bas) : le
// demi-build cible, totalement absent à `bucketCap=1500`, redevient présent
// et trouvé à `bucketCap=3000`, exhaustivement, en 51,7 s (297M paires).
const BUCKET_CAP = 3000;

// ⚠️ **Dilution par `slotFilterCap`, mesurée**
// (cas Sonia, Swift 4p, ATQ/VIT/TC/DCC demandés ensemble) : `BUCKET_CAP`
// était une constante FIXE, indépendante de `slotFilterCap` — chaque tranche
// de rétention reçoit `bucketCap` places EN PROPRE (voir son commentaire),
// mais le NOMBRE de demi-combos candidats qui se disputent ces places grandit
// avec `slotFilterCap` (pré-filtrage par slot plus large → triple boucle par
// moitié bien plus peuplée). Le budget FIXE peut alors perdre un demi-build
// déjà présent à un préréglage plus étroit — l'inverse de ce qu'élargir le
// pré-filtrage devrait faire.
//
// ⚠️ **Piège : `perf-battery.ts` (ses sept cas réels,
// TOUS à `slotFilterCap=80`) ne pouvait PAS détecter ce problème.** Il ne
// vérifie qu'une chose — « le build CIBLE connu est-il retrouvé ? » — jamais
// le NOMBRE de builds valides retenus. Ancrer `bucketCapFor` pour reproduire EXACTEMENT 3000 à `slotFilterCap=
// 80`, en supposant que « les 7 cas de perf-battery passent à
// bucketCap=3000/cap=80 » prouve que ce point est sûr, est FAUX : sur le cas
// Sonia objectif Vitesse + répartition adaptative des tranches (retirée du
// moteur, voir docs/04-decisions/adr/retention-a-parts-egales.md), `slotFilterCap=40` (Bas) trouve
// RÉELLEMENT 5 builds valides, mais `slotFilterCap=80` (Moyen) — MÊME
// `bucketCap=3000`, valeur INCHANGÉE entre les deux — n'en retient que 3 :
// 2 des 5 demi-builds (moitié A, slots 1-3) trouvés à Bas ne survivaient déjà
// plus à Moyen (runes toujours présentes dans le pool filtré — `filterSlot`
// est croissant, la perte est dans `buildBuckets`). La dilution touche donc
// DÉJÀ la plage 40→80, pas seulement au-delà de 80 comme le cas Dégâts
// (Moyen→Extrême) le laisserait croire.
//
// **Ancre : Bas (`slotFilterCap=40`), pas Moyen.** C'est le plus
// petit préréglage réel de l'écran — le seul point où `BUCKET_CAP=3000`
// reste validé par construction (rien de plus petit à comparer contre).
// Mesuré directement (cas Sonia réel) : `bucketCap=4000` est la première
// valeur testée qui retient les 5 demi-builds à `slotFilterCap=80` (3000
// n'en retient que 3, monotone croissant jusqu'à 10 000 testé).
//
// ⚠️ **Racine carrée insuffisante — mesuré, pas supposé.**
// Ancrée à 40, elle donne `bucketCap(80)≈4243` (au-dessus du seuil mesuré,
// suffisant) mais `bucketCap(300)≈8216` à Extrême — revérifié sur le cas le
// plus exigeant (Vitesse + priorisation, 5 demi-builds) : encore 2 PERTES sur les 5
// à ce niveau. `bucketCap=12 000` est la première valeur testée qui retient
// les 5/5 à Extrême. L'échelle est LINÉAIRE (ancrée à 40 elle aussi) :
// `bucketCap(300)=22 500`, confortablement au-dessus du seuil mesuré, avec
// un coût de construction du même ordre de grandeur que les valeurs
// testées entre 8 216 et 22 500 (30-44 s mesurés, pas de blowup) — plus
// simple à raisonner qu'un exposant ajusté au plus juste, cohérent avec
// « la plus petite formule SIMPLE qui ne perd rien », pas la plus petite
// valeur possible au chiffre près.
// Revérifié aux quatre préréglages, sur LES DEUX cas connus (Dégâts, 3
// demi-builds à Moyen ; Vitesse + priorisation, 5 demi-builds à Bas) : aucune perte
// nulle part. `perf-battery.ts` (`slotFilterCap=80` fixe) ne vérifie qu'un build CIBLE
// connu, jamais le NOMBRE de builds valides retenus (voir plus haut) :
// `--monotonicity` le vérifie directement.
// Détails, y compris la piste « objectif de recherche mieux aligné » testée
// et écartée : docs/03-developpeur/optimizer/ § Pré-filtrage heuristique et
// compartiments et § Variantes écartées ou gardées en réserve. Script de
// calibration réutilisable : scripts/bucket-cap-scaling-diag.ts.
// ⚠️ Volontairement IDENTIQUE à `MAX_PER_SLOT_MATCH` — les deux dérivent du
// même préréglage « Bas » (slotFilterCap=40) : l'un est le plafond de
// rétention par défaut de `filterSlot`/le repli de `prepareSearch` quand
// `slotFilterCap` est omis, l'autre l'ancre de la mise à l'échelle de
// `bucketCap` — deux RÔLES distincts qui doivent rester la MÊME valeur
// (voir `bucketCapFor` juste en dessous : sa formule n'est correcte, au
// repli `slotCap = params.slotFilterCap ?? MAX_PER_SLOT_MATCH` de
// `prepareSearch`, QUE parce que les deux coïncident). Lié explicitement,
// pas dupliqué, pour ne plus pouvoir diverger silencieusement (CLAUDE.md :
// un concept partagé entre plusieurs endroits a plusieurs
// « constructeurs »).
const BUCKET_CAP_REFERENCE_SLOT_FILTER_CAP = MAX_PER_SLOT_MATCH;

// ⚠️ Exportée pour que le harnais de diagnostic puisse ANNONCER le `bucketCap`
// effectif d'un run AVANT de l'exécuter (son palier 1, voir
// docs/03-developpeur/optimizer/ § Le palier 1 : configuration effective et
// fidélité) — et surtout rendre visible
// que surcharger `slotFilterCap` déplace AUSSI `bucketCap`. Recopier la
// formule ailleurs la laisserait diverger de celle-ci en silence, ce qui est
// exactement le piège que ce harnais existe pour supprimer.
export function bucketCapFor(slotFilterCap: number, sansBroken = false): number {
  const cap = Math.round(BUCKET_CAP * (slotFilterCap / BUCKET_CAP_REFERENCE_SLOT_FILTER_CAP));
  return sansBroken ? Math.max(1, Math.round(cap / BUCKET_CAP_DIVISEUR_SANS_BROKEN)) : cap;
}

// « Interdire les broken sets » : les compartiments comptent tous les sets du
// pool (`clesDesCompartiments`), soit des centaines de compartiments au lieu
// de quelques-uns ; à `bucketCap` plein chacun, la rétention d'une moitié
// grandirait d'autant (mémoire épuisée au préréglage Extrême sans set
// demandé). Chaque compartiment ne regroupe plus que des demi-builds de MÊMES
// sets : il en garde moins. Choix de l'utilisateur, mesuré sur un compte réel
// de 4 426 runes, recherches non tronquées (Extrême, VIT ≥ 315) : de 10 à
// 100, le meilleur build est le même ; le nombre de builds valides trouvés
// baisse avec le diviseur (sans set : 112 046 à 10, 104 757 à 25, 82 250 à
// 100), le pic de mémoire monte quand il baisse (CLI : 0,9 Go à 100, 1,6 Go
// à 25, 2,3 Go à 10). À 1, Extrême sans set épuise la mémoire.
// Les préréglages emboîtés restent emboîtés : chacun divise son propre
// `bucketCap` (`cransEmboitesDe`).
export const BUCKET_CAP_DIVISEUR_SANS_BROKEN = 25;

// ⚠️ Exportée pour le harnais de diagnostic (scripts/lib/diagnosticHarness.ts) :
// il a besoin de reproduire le classement par stat de `filterSlot` pour
// expliquer pourquoi une rune précise survit ou non — RÉUTILISER cette
// liste, jamais la recopier (voir docs/03-developpeur/optimizer/
// § Suivi d'une rune, étage par étage).
export const ALL_STAT_KEYS: StatKey[] = ['hp', 'atk', 'def', 'spd', 'cr', 'cd', 'res', 'acc'];

/* --------------------------------------------------------------------------
 * Contribution d'une rune à une stat donnée (pct/flat), réutilisant la même
 * table que computeStats — mais rune par rune, pour l'accumulation
 * incrémentale du pré-filtrage et des bornes d'élagage.
 * ----------------------------------------------------------------------- */
export function runeContribution(rune: RuneDetail, key: StatKey): { pct: number; flat: number } {
  let pct = 0;
  let flat = 0;
  const add = (code: number, value: number) => {
    const def = RUNE_EFFECT[code];
    if (!def || def.stat !== key) return;
    if (def.pct) pct += value;
    else flat += value;
  };
  add(rune.main.code, rune.main.value);
  if (rune.innate) add(rune.innate.code, rune.innate.value);
  for (const s of rune.subs) add(s.code, s.value);
  return { pct, flat };
}

// ⚠️ Même résultat que d'appeler `runeContribution(rune, k)` pour CHAQUE
// `k` de `ALL_STAT_KEYS`, mais en UN SEUL passage sur les effets de la
// rune (principale + innée + jusqu'à 4 sous-stats, ~6 lignes) au lieu de
// 8 — rescannait les mêmes ~6 lignes à chaque fois (~48 vérifications par
// rune au lieu de 6), exactement le motif déjà corrigé ailleurs pour la
// même raison (`precomputeSlot` dans `buildBuckets`, voir son commentaire).
// Deux appelants aujourd'hui, tous deux ont besoin des 8 clés À LA FOIS
// pour CHAQUE rune comparée dans une boucle O(n) ou O(n²) : `filterSlot`
// (top-K par stat) et `pruneDominated`/`isDominated` (élagage de
// dominance — précalculée une fois par rune, plutôt que rappelée à
// `runeContribution` pour CHAQUE paire comparée, voir son commentaire).
// Les AUTRES appelants de `runeContribution` (rétention par compartiment,
// `precomputeSlot`…) n'ont besoin que d'UNE clé à la fois, pas des 8 —
// eux restent sur `runeContribution` seule.
function runeContributionAllKeys(rune: RuneDetail): Record<StatKey, { pct: number; flat: number }> {
  const out = {} as Record<StatKey, { pct: number; flat: number }>;
  for (const k of ALL_STAT_KEYS) out[k] = { pct: 0, flat: 0 };
  const add = (code: number, value: number) => {
    const def = RUNE_EFFECT[code];
    if (!def) return;
    const entry = out[def.stat as StatKey];
    if (!entry) return;
    if (def.pct) entry.pct += value;
    else entry.flat += value;
  };
  add(rune.main.code, rune.main.value);
  if (rune.innate) add(rune.innate.code, rune.innate.value);
  for (const s of rune.subs) add(s.code, s.value);
  return out;
}

/* --------------------------------------------------------------------------
 * Pré-filtrage par slot
 * ----------------------------------------------------------------------- */
// ⚠️ Un `pct` et un `flat` de la MÊME stat ne sont PAS la même unité — un `%`
// s'applique à `base[key]` (PV/ATQ/DEF seulement, voir `RUNE_EFFECT`), un
// plat s'ajoute tel quel. Additionner `pct+flat` directement (ex. `pct=10,
// flat=0` traité comme égal à `pct=0,flat=10`) mélange deux échelles —
// mesuré : sur le pool réel d'un slot, jusqu'à ~47 % du top-40 par
// `relevance()` change entre l'ancien classement et celui-ci (Lushen deck 10,
// slot 2). Même principe que `totalOf` (résultat
// EXACT, avec le terme `base` additif en plus) et déjà appliqué par
// `isDominated` (comparaison composante par composante) — seul son propre
// commentaire n'avait pas essaimé jusqu'à `relevance`/`retentionScore`/
// `combinedRetentionScore`.
// ⚠️ Exportée pour le harnais de diagnostic — même raison que `ALL_STAT_KEYS`
// juste au-dessus : reproduire le classement par stat de `filterSlot` sans
// dupliquer sa formule.
export function weightedContribution(base: BaseStats, key: StatKey, pct: number, flat: number): number {
  const b = (base as unknown as Record<string, number>)[key] ?? 0;
  return key === 'hp' || key === 'atk' || key === 'def' ? Math.ceil((b * pct) / 100) + flat : flat;
}

// ⚠️ **Ne dépend JAMAIS de `objective`** — vérifié précisément
// (voir docs/03-developpeur/optimizer/
// § Variantes écartées ou gardées en réserve).
// Ce classement (qui alimente `matches`/`fillCap` dans `filterSlot`, ET la
// rétention par tranche dans `buildBuckets`) n'est influencé QUE par
// `requirement.minStats` — jamais par l'objectif choisi à l'écran.
// L'objectif n'élargit QUE `PER_STAT_KEEP_OBJECTIVE` (voir `filterSlot`,
// `OBJECTIVE_RELEVANT_STATS`) : plus de runes CANDIDATES entrent dans le
// pool pré-filtré pour ses stats, mais leur CLASSEMENT une fois dedans reste
// entièrement gouverné par les minimums posés, pas par l'objectif. Un
// objectif « Dégâts » ne fait donc PAS que la recherche privilégie les
// demi-builds les plus offensifs pendant la rétention — seulement qu'elle
// leur garde une place plus large au pré-filtrage.
export function relevance(rune: RuneDetail, requirement: BuildRequirement, base: BaseStats): number {
  let score = 0;
  for (const [key, min] of Object.entries(requirement.minStats)) {
    if (min == null || min <= 0) continue;
    const restant = min - (key === 'res' || key === 'acc' ? requirement.auraResPre?.[key] ?? 0 : 0);
    if (restant <= 0) continue;
    const c = runeContribution(rune, key as StatKey);
    score += weightedContribution(base, key as StatKey, c.pct, c.flat) / restant;
  }
  // Tie-break générique : une rune globalement meilleure reste préférable
  // quand rien ne la distingue sur les stats demandées.
  score += runeEfficiency(rune) / 1000;
  return score;
}

// ⚠️ Au-delà de ce nombre de conditions (`minStats`) posées À LA FOIS,
// `matchCap`/`fillCap` sont ÉLARGIS — jamais réduits en dessous de ce que
// l'appelant a demandé. `relevance()` (juste au-dessus) SOMME une
// contribution normalisée par condition : une rune qui n'aide que sur UNE
// PARTIE des conditions (la norme — une rune n'a que 6 emplacements de
// contribution au total, jamais assez pour peser sur 7-8 stats à la fois)
// se classe d'autant plus mal sur ce score combiné qu'il y a de conditions
// en concurrence, même si elle reste indispensable au build final. Mesuré
// sur un vrai compte (Eivor Feu, 7 conditions à la fois — PV/ATQ/DEF/Vitesse/
// Taux Crit/Dmg Crit/RES) : une rune du set demandé, décente sur 3-4 stats
// mais nulle sur les autres, se classait #111 parmi seulement 183 candidates
// DU MÊME SET — hors de portée de `matchCap=80`. Jamais nécessaire en
// dessous de 5 conditions (vérifié sans régression jusqu'à 6, Sonia deck 14)
// — le seuil est choisi avec marge sous ce repère. Même principe que le
// budget par tranche de `buildBuckets` (voir son commentaire), un étage plus
// tôt dans le pipeline.
const FILTER_SLOT_WIDENING_THRESHOLD = 4;
const FILTER_SLOT_WIDENING_PER_CONDITION = 20;

/**
 * La part SÛRE de `filterSlot` : à coût complet (`setsCost(requirement.sets)
 * === MAX_SET_PIECES`), les seules runes du combo ou Intangible ; sinon le
 * pool entier (voir le commentaire de l'élagage sûr dans `filterSlot`). Ce
 * qu'elle garde, le pré-filtrage le garde au moins en partie ; l'écart entre
 * les deux est ce que l'heuristique a écarté (`PreparedSearch.preFiltrageComplet`).
 */
export function filtreSurDuCombo(candidates: RuneDetail[], requirement: BuildRequirement): RuneDetail[] {
  if (setsCost(requirement.sets) < MAX_SET_PIECES) return candidates;
  const requiredKeys = new Set(requirement.sets);
  return candidates.filter((r) => requiredKeys.has(r.set) || r.set === 'intangible');
}

export function filterSlot(
  candidates: RuneDetail[],
  requirement: BuildRequirement,
  base: BaseStats,
  matchCap = MAX_PER_SLOT_MATCH,
  fillCap = MAX_PER_SLOT_FILL,
  objective?: Objective,
  // ⚠️ Paramètre AJOUTÉ en fin de liste, jamais un changement de type de
  // `objective` : les ~7 scripts de diagnostic qui appellent cette fonction
  // ne passent pas tous par un type que `tsc --noEmit` vérifie (voir
  // docs/05-feuille-de-route/
  // § Tests et scripts qui ne passent pas par la production). Omis =
  // comportement strictement inchangé.
  objectiveStats?: StatKey[]
): RuneDetail[] {
  const requiredKeys = new Set(requirement.sets);
  // ⚠️ Élagage SÛR, pas une heuristique : combo à coût COMPLET
  // (`setsCost(requirement.sets) === MAX_SET_PIECES`, ex. Rage+Blade
  // 4+2=6) → AUCUN emplacement libre où une rune hors combo (ni un set
  // demandé, ni joker) pourrait légitimement figurer dans un build FINAL
  // valide. Preuve : les 6 emplacements se répartissent alors
  // EXACTEMENT entre les sets demandés (un joker substituant au plus UNE
  // pièce, où qu'il soit) — une seule rune hors combo parmi les 6 choisis
  // prive nécessairement l'un des sets demandés d'au moins une pièce,
  // laissant `missingSets` non vide quel que soit le reste du build.
  // Mesuré (script ad hoc, pool synthétique varié) : pour Rage+Blade,
  // environ la MOITIÉ du pool filtré par slot appartiendrait à des sets
  // totalement hors combo sans ce filtre —
  // occupant une place dans `matchCap`/`fillCap`/le top-K par stat qui
  // aurait pu revenir à une rune réellement utile (dilution, même classe
  // de problème que `BUCKET_CAP`/`slotFilterCap`).
  // ⚠️ SANS EFFET s'il reste un emplacement libre (ex. un set 4 pièces
  // SEUL) : la réserve garantie hors combo plus bas reste alors
  // nécessaire — voir son propre commentaire, motif ORIGINAL de son
  // ajout, qui ne s'applique qu'à ce cas-là.
  // (`filtreSurDuCombo`, partagé avec le relevé de `preFiltrageComplet`.)
  const pool = filtreSurDuCombo(candidates, requirement);
  const scored = pool
    .map((r) => ({ r, s: relevance(r, requirement, base) }))
    .sort((a, b) => b.s - a.s);

  const conditionCount = Object.entries(requirement.minStats).filter(([k, v]) =>
    v != null && v > (k === 'res' || k === 'acc' ? requirement.auraResPre?.[k] ?? 0 : 0)).length;
  const extraCap = Math.max(0, conditionCount - FILTER_SLOT_WIDENING_THRESHOLD) * FILTER_SLOT_WIDENING_PER_CONDITION;
  const effectiveMatchCap = matchCap + extraCap;
  const effectiveFillCap = fillCap + extraCap;

  const kept = new Map<number, RuneDetail>();

  const matches = scored.filter(({ r }) => requiredKeys.has(r.set) || r.set === 'intangible');
  for (const { r } of matches.slice(0, effectiveMatchCap)) kept.set(r.id, r);
  for (const { r } of scored.slice(0, effectiveFillCap)) kept.set(r.id, r);

  // ⚠️ Réserve GARANTIE de runes HORS du set demandé, symétrique de `matches`.
  // Sans elle : quand les meilleures runes toutes provenances du joueur sont
  // justement du set demandé (courant — c'est souvent LE set qu'il a
  // optimisé), `matches` ET `scored.slice(fillCap)` se recouvrent presque
  // entièrement, et aucune alternative d'un AUTRE set n'a jamais sa propre
  // place garantie — la recherche ne peut alors proposer que des builds
  // tout-un-set, même quand le combo demandé n'en réclame qu'une partie des
  // pièces (ex. un set 4 pièces sur 6 emplacements). Signalé sur un compte
  // réel (voir docs/02-app/optimizer/ § Recherche des runes — le meilleur trouvé, pas l'optimum prouvé).
  // ⚠️ Motif ci-dessus SANS OBJET à coût complet (aucun emplacement libre) : `pool`
  // a déjà exclu toute rune hors combo plus haut, `offSet` est alors
  // structurellement vide — pas une branche morte à retirer, juste un
  // no-op cohérent avec l'élagage déjà appliqué en amont.
  const offSet = scored.filter(({ r }) => !requiredKeys.has(r.set) && r.set !== 'intangible');
  for (const { r } of offSet.slice(0, effectiveFillCap)) kept.set(r.id, r);

  // Le meilleur d'un slot sur chaque stat individuellement — voir
  // PER_STAT_KEEP. Budget élargi (PER_STAT_KEEP_OBJECTIVE) pour les stats de
  // l'objectif choisi, s'il y en a un.
  // ⚠️ Top-K via le tas borné (`heapPush`, déjà utilisé pour la rétention par
  // compartiment dans `buildBuckets`) au lieu d'un tri complet de tout
  // `candidates` suivi d'un `.slice()` — même sémantique top-K (les `keepN`
  // plus grandes valeurs de `weightedContribution(base, k, c[k].pct, c[k].flat)` sont gardées), coût ramené de
  // O(n log n) à O(n log keepN) par stat, `keepN` (6 ou 24) restant petit
  // devant `n` (jusqu'à plusieurs milliers de runes par slot sur un gros
  // compte). Un seul passage sur `candidates` par stat, aucun tableau
  // intermédiaire trié. Voir docs/03-developpeur/optimizer/
  // § Pré-filtrage heuristique et compartiments.
  // ⚠️ Contribution des 8 clés précalculée UNE FOIS par rune
  // (`runeContributionAllKeys`), pas rappelée 8× via `runeContribution` —
  // voir son commentaire pour le motif (même bug que `precomputeSlot`
  // ailleurs dans ce fichier, jamais corrigé ici avant).
  const objectiveKeys = objectiveKeysOf(objective, objectiveStats);
  const contribByRune = pool.map((r) => ({ r, c: runeContributionAllKeys(r) }));
  for (const k of ALL_STAT_KEYS) {
    const keepN = objectiveKeys.includes(k) ? PER_STAT_KEEP_OBJECTIVE : PER_STAT_KEEP;
    const heap: ScoredEntry<RuneDetail>[] = [];
    for (const { r, c } of contribByRune) {
      heapPush(heap, { item: r, score: weightedContribution(base, k, c[k].pct, c[k].flat) }, keepN);
    }
    for (const { item } of heap) kept.set(item.id, item);
  }

  return Array.from(kept.values());
}

/* --------------------------------------------------------------------------
 * Élagage SÛR n°1 — DOMINANCE. Une rune strictement moins bonne qu'une autre
 * du même slot ne sert jamais à rien : si B égale ou dépasse A sur pct ET
 * flat de CHAQUE stat, avec un avantage strict quelque part (ou une valeur
 * identique en tout point, départagée par l'id pour ne garder qu'un seul
 * exemplaire), alors tout build valide utilisant A resterait valide — et au
 * moins aussi bon — en remplaçant A par B. C'est vrai pour n'importe quel
 * critère de tri après coup, puisqu'aucune stat ne recule.
 * ----------------------------------------------------------------------- */

// Deux runes du MÊME set sont toujours interchangeables (pièce pour pièce, y
// compris deux jokers) : aucun compte de pièces ne change. Entre deux sets
// DIFFÉRENTS, seuls se comparent les sets hors combo qui ne peuvent JAMAIS se
// former : trop peu d'emplacements distincts portent ce set, une Intangible
// comprise, ou il demande plus de pièces qu'il ne reste d'emplacements libres
// (`sansSetsImpossibles` applique la même règle). Incomplet dans tout build,
// un tel set n'apporte ni bonus, ni aura, ni activation, et ne change rien au
// joker : l'Intangible ne complète que le SEUL set incomplet (`activeSets`),
// et un build qui en porte un n'est jamais dans ce cas pour un autre set.
// Remplacer sa rune par celle d'un autre set jamais formable ne change donc
// que des stats, que `isDominated` compare toutes.
// Un set qui PEUT se former n'est jamais interchangeable, même quand son
// effet ne sert pas la recherche (Despair + Revenge sur un monstre que la
// recherche juge à l'ATQ) : le joueur peut vouloir ce build-là, à stats
// légèrement moindres (décision de l'utilisateur, 2026-12-15). La règle
// couvre d'elle-même les bonus de fiche, les auras, l'effet unique d'une
// relique, les lignes d'artéfact 218–221 et le joker.
// Mesuré sur un vrai compte : avec une Intangible dans le pool, la règle du
// joker protégeait déjà chaque set formable (pool identique) ; sans
// Intangible, 5 à 15 % de runes de plus passent la dominance, même meilleur
// build sur cinq recettes non saturées.
// Les sets demandés et l'Intangible ne se comparent qu'entre eux.
// Garantie : pour un build valide qui utilise une rune retirée, le build où
// sa dominante la remplace reste valide, avec les mêmes sets complets et des
// stats au moins égales. Un tri après coup sur n'importe quelle stat, ou un
// filtre sur les sets, ne perd donc rien à la dominance ; la rétention, elle,
// reste heuristique.
export interface ContexteDominance {
  // Sets hors combo jamais formables, dont une rune peut être remplacée par
  // une rune d'un autre set de la liste sans changer les sets complets.
  interchangeables: ReadonlySet<string>;
}

// `runes` : le pool APRÈS statistique principale imposée et verrous — les
// runes que la dominance compare, et les seules qui peuvent former un set.
export function contexteDominance(requirement: BuildRequirement, runes: RuneDetail[]): ContexteDominance {
  const libres = Math.max(0, MAX_SET_PIECES - setsCost(requirement.sets));
  const demandes = new Set(requirement.sets);
  const joker = runes.some((r) => r.set === INTANGIBLE_SET) ? 1 : 0;
  const emplacements = new Map<string, Set<number>>();
  for (const r of runes) {
    let slots = emplacements.get(r.set);
    if (!slots) emplacements.set(r.set, (slots = new Set()));
    slots.add(r.slot);
  }
  // Sous « Interdire les broken sets », `sansSetsImpossibles` n'a laissé au
  // pool que des sets formables : aucun n'est interchangeable.
  const interchangeables = new Set<string>();
  for (const [set, slots] of emplacements) {
    if (set === INTANGIBLE_SET || demandes.has(set)) continue;
    const formable = Math.min(slots.size + joker, libres) >= setPieces(set);
    if (!formable) interchangeables.add(set);
  }
  return { interchangeables };
}

function isSetComparable(a: RuneDetail, b: RuneDetail, contexte: ContexteDominance): boolean {
  return a.set === b.set || (contexte.interchangeables.has(a.set) && contexte.interchangeables.has(b.set));
}

// ⚠️ **Un maximum INVERSE le sens de « mieux ».** Sur une stat SANS plafond,
// plus est toujours sans risque : B qui égale ou dépasse A partout domine A.
// Mais sur une stat PLAFONNÉE (`maxKeys`), plus peut faire DÉPASSER le
// maximum — une rune qui en apporte davantage n'est pas « au moins aussi
// bonne », elle est plus dangereuse. Sur ces stats-là, seule l'ÉGALITÉ
// stricte (ni plus, ni moins) reste sûre à comparer : on ne sait pas, sans
// connaître le reste du build, si « plus » ou « moins » serait le bon choix.
function isDominated(
  a: RuneDetail,
  b: RuneDetail,
  maxKeys: Set<StatKey>,
  contexte: ContexteDominance,
  contribById: Map<number, Record<StatKey, { pct: number; flat: number }>>
): boolean {
  if (a.id === b.id || !isSetComparable(a, b, contexte)) return false;
  const contribA = contribById.get(a.id)!;
  const contribB = contribById.get(b.id)!;
  let strictlyBetter = false;
  for (const k of ALL_STAT_KEYS) {
    const ca = contribA[k];
    const cb = contribB[k];
    if (maxKeys.has(k)) {
      // Stat plafonnée : seule l'égalité est sûre dans les deux sens.
      if (cb.pct !== ca.pct || cb.flat !== ca.flat) return false;
    } else {
      // pct et flat comparés SÉPARÉMENT : additionner les deux avant de
      // comparer mélangerait deux échelles différentes (un pct s'applique à
      // la base, un flat s'ajoute tel quel) — voir `totalOf`.
      if (cb.pct < ca.pct || cb.flat < ca.flat) return false;
      if (cb.pct > ca.pct || cb.flat > ca.flat) strictlyBetter = true;
    }
  }
  const effA = runeEfficiency(a);
  const effB = runeEfficiency(b);
  if (effB < effA) return false;
  if (effB > effA) strictlyBetter = true;
  // Égalité totale (clone exact niveau stats) : un seul exemplaire retenu,
  // celui du plus petit id — repère arbitraire mais déterministe, sinon A et
  // B se domineraient mutuellement et disparaîtraient tous les deux.
  return strictlyBetter || b.id < a.id;
}

// Garde-fou de performance : la comparaison est O(n²) — négligeable sur les
// tailles réelles d'un slot (quelques centaines à ~1000 runes), mais sans borne un pool démesuré (« Explorer
// tout l'inventaire » sur un très gros compte) pourrait coûter cher pour un
// gain marginal. Au-delà, on renonce à cet élagage plutôt que de ralentir.
const DOMINANCE_MAX_POOL = 2000;

// ⚠️ `runeContributionAllKeys` précalculée UNE FOIS par rune (O(n)) avant la
// double boucle O(n²) — pas rappelée via `runeContribution` à CHAQUE paire
// comparée (16 appels/paire : 8 clés × 2 runes). Même motif que
// `filterSlot`/`precomputeSlot` ailleurs dans ce fichier : ce
// coût est payé À CHAQUE fois que `prepareSearch` tourne, y compris une
// fois PAR WORKER en appariement parallèle (`initialiserTravailleur`,
// src/lib/appariementRapide.ts).
export function pruneDominated(list: RuneDetail[], maxKeys: Set<StatKey>, contexte: ContexteDominance): RuneDetail[] {
  if (list.length > DOMINANCE_MAX_POOL) return list;
  const contribById = new Map<number, Record<StatKey, { pct: number; flat: number }>>();
  for (const r of list) contribById.set(r.id, runeContributionAllKeys(r));
  return list.filter((a) => !list.some((b) => isDominated(a, b, maxKeys, contexte, contribById)));
}

/* --------------------------------------------------------------------------
 * Élagage SÛR n°2 — FAISABILITÉ. Une rune ne peut jamais entrer dans un
 * build valide si, même dans le MEILLEUR des cas pour les 5 autres
 * emplacements (le meilleur trouvé dans le pool RÉELLEMENT possédé de chaque
 * autre emplacement, pas une borne théorique du jeu), un minimum demandé
 * reste hors de portée — ou si elle dépasse déjà, À ELLE SEULE, un maximum
 * demandé (les autres emplacements ne peuvent qu'AJOUTER, jamais retirer).
 * Symétrique de l'élagage déjà appliqué au niveau des PAIRES de compartiments
 * (`pairFeasibleMin` / le repli MAXIMUM dans `searchBuildsSteps`), mais bien
 * plus tôt : par rune, avant même le pré-filtrage heuristique — l'exemple
 * qui a motivé cet ajout : une rune dont le VIT ne peut mathématiquement pas,
 * même complétée par les 5 meilleures runes VIT du reste du compte, atteindre
 * le minimum de vitesse demandé.
 * ----------------------------------------------------------------------- */
export function computeSlotMaxBounds(
  bySlot: RuneDetail[][],
  keys: StatKey[]
): Record<string, { pct: number; flat: number }>[] {
  return bySlot.map((list) => {
    const out: Record<string, { pct: number; flat: number }> = {};
    for (const k of keys) {
      let pct = 0;
      let flat = 0;
      for (const r of list) {
        const c = runeContribution(r, k);
        if (c.pct > pct) pct = c.pct;
        if (c.flat > flat) flat = c.flat;
      }
      out[k] = { pct, flat };
    }
    return out;
  });
}

export function eliminateInfeasible(
  bySlot: RuneDetail[][],
  minEntries: { k: StatKey; min: number }[],
  maxEntries: { k: StatKey; max: number }[],
  constrainedKeys: StatKey[],
  guaranteed: { pct: Record<string, number>; flat: Record<string, number> },
  artFlatMax: Record<string, number>,
  // Le pourcentage de relique côté MINIMUM (`MinMaxContext.relPctMax`) —
  // la relique portée hors mode recherche, la meilleure éligible par
  // statistique en mode recherche.
  relPctMax: Record<string, number>,
  totalOf: (k: StatKey, pct: number, flat: number) => number,
  // ⚠️ Réservé aux vérifications de MINIMUM (`bestPct`/`bestFlat` plus bas) —
  // `guaranteed` seul reste utilisé pour les maximums (`worstPct`/
  // `worstFlat`), voir `additionalSetActivationHeadroom`. Par défaut = `guaranteed`
  // (comportement inchangé) pour les quelques appelants qui n'ont pas encore
  // ce contexte (scripts de mesure).
  guaranteedMin: { pct: Record<string, number>; flat: Record<string, number> } = guaranteed,
  // ⚠️ Même dissymétrie, côté artéfacts : `artFlatMax` (optimiste) ne vaut que
  // pour les MINIMUMS, `artFlatMin` (pessimiste) que pour les MAXIMUMS. Par
  // défaut = `artFlatMax` (comportement d'avant le §12) pour les appelants qui
  // n'ont pas d'inventaire d'artéfacts sous la main — scripts de diagnostic.
  artFlatMin: Record<string, number> = artFlatMax,
  // ⚠️ Même dissymétrie, côté relique : `relPctMax` ne sert que les
  // MINIMUMS, `relPctMin` (`MinMaxContext.relPctMin`) que les MAXIMUMS. Par
  // défaut = `relPctMax` — exact pour une relique FIXÉE (les deux vecteurs
  // coïncident), ce qu'ont les scripts de diagnostic qui appellent sans.
  relPctMin: Record<string, number> = relPctMax
): RuneDetail[][] {
  if (minEntries.length === 0 && maxEntries.length === 0) return bySlot;

  // Borne SÛRE par slot : le meilleur trouvé dans le pool réellement possédé
  // de CE slot, jamais une borne théorique du jeu — plus étroite, donc plus
  // efficace, et tout aussi sûre : aucun rune de ce slot ne dépasse jamais ce
  // maximum, par construction (c'est le max OBSERVÉ, pas estimé).
  const slotMax = computeSlotMaxBounds(bySlot, constrainedKeys);
  const totalMaxPct: Record<string, number> = {};
  const totalMaxFlat: Record<string, number> = {};
  for (const k of constrainedKeys) {
    totalMaxPct[k] = slotMax.reduce((s, b) => s + (b[k]?.pct ?? 0), 0);
    totalMaxFlat[k] = slotMax.reduce((s, b) => s + (b[k]?.flat ?? 0), 0);
  }

  return bySlot.map((list, i) =>
    list.filter((r) => {
      for (const { k, min } of minEntries) {
        const c = runeContribution(r, k);
        // Les 5 AUTRES emplacements à leur propre maximum observé — celui de
        // CE slot est exclu du total (r le remplace).
        const otherPct = totalMaxPct[k] - (slotMax[i][k]?.pct ?? 0);
        const otherFlat = totalMaxFlat[k] - (slotMax[i][k]?.flat ?? 0);
        const bestPct = c.pct + otherPct + (guaranteedMin.pct[k] ?? 0) + (relPctMax[k] ?? 0);
        const bestFlat = c.flat + otherFlat + (guaranteedMin.flat[k] ?? 0) + (artFlatMax[k] ?? 0);
        if (totalOf(k, bestPct, bestFlat) < min) return false;
      }
      for (const { k, max } of maxEntries) {
        const c = runeContribution(r, k);
        // Pire cas pour un MAXIMUM : les autres emplacements à zéro (toujours
        // atteignable — rien n'oblige un slot à contribuer à cette stat).
        const worstPct = c.pct + (guaranteed.pct[k] ?? 0) + (relPctMin[k] ?? 0);
        const worstFlat = c.flat + (guaranteed.flat[k] ?? 0) + (artFlatMin[k] ?? 0);
        if (totalOf(k, worstPct, worstFlat) > max) return false;
      }
      return true;
    })
  );
}

/* --------------------------------------------------------------------------
 * Bonus de set GARANTI par le combo demandé (il sera actif dans tout build
 * valide, puisqu'un build valide satisfait `requirement.sets` par
 * construction) — ajouté une fois comme base des accumulateurs.
 * ----------------------------------------------------------------------- */
export function guaranteedSetBonus(requirement: BuildRequirement, base: BaseStats): { pct: Record<string, number>; flat: Record<string, number> } {
  const pct: Record<string, number> = {};
  const flat: Record<string, number> = {};
  for (const key of requirement.sets) {
    const bonus = SET_STAT_BONUS[key];
    if (!bonus) continue;
    if (bonus.pct != null) {
      if (bonus.stat === 'hp' || bonus.stat === 'atk' || bonus.stat === 'def') {
        pct[bonus.stat] = (pct[bonus.stat] ?? 0) + bonus.pct;
      } else {
        const baseVal = (base as unknown as Record<string, number>)[bonus.stat] ?? 0;
        flat[bonus.stat] = (flat[bonus.stat] ?? 0) + Math.ceil((baseVal * bonus.pct) / 100);
      }
    } else if (bonus.flat != null) {
      flat[bonus.stat] = (flat[bonus.stat] ?? 0) + bonus.flat;
    }
  }
  return { pct, flat };
}

/* --------------------------------------------------------------------------
 * Bonus de set NON demandé, potentiellement en PLUS de `guaranteedSetBonus`
 * — voir docs/02-app/optimizer/ § Recherche des runes — le meilleur trouvé, pas l'optimum prouvé. `guaranteedSetBonus`
 * ne compte QUE les sets de `requirement.sets` ; un set À BONUS DE STAT
 * (`SET_STAT_BONUS`) peut s'activer PAR ACCIDENT sur les emplacements
 * « libres » (ceux que le combo demandé ne réserve pas), et ce bonus est
 * bien réel dans le build final — `computeStats`/`activeSets` ne
 * distinguent JAMAIS un set « demandé » d'un set « accidentel ».
 * ----------------------------------------------------------------------- */

// Borne SÛRE mais délibérément GROSSIÈRE, réservée aux vérifications de
// MINIMUM UNIQUEMENT — jamais de maximum : un bonus qui POURRAIT s'activer
// ne DOIT pas s'activer (un build peut toujours écarter les runes du set en
// question), l'inverse exact du raisonnement pour un minimum, où seul le
// MEILLEUR cas compte. Compte GLOBALEMENT, tous emplacements confondus, sans
// tenir compte de la répartition réelle par emplacement ni des runes déjà
// retenues pour le combo demandé : peut donc estimer un bonus qui ne serait
// pas RÉELLEMENT atteignable pour une paire de demi-builds précise — c'est
// délibéré (même philosophie que `diagnoseFeasibility` : « une borne
// optimiste par stat isolée, jamais une preuve de faisabilité conjointe »),
// la revérification via `computeStats` en aval reste la SEULE décision
// finale. Ne DOIT en revanche jamais SOUS-estimer ce qui est possible : la
// raison d'être de cette fonction, voir « Limites connues ».
// ⚠️ Généralisée aux sets DÉJÀ demandés qui pourraient s'activer
// PLUS de fois que le minimum demandé, pas seulement aux sets absents de
// `requirement.sets` — voir docs/02-app/optimizer/ § Recherche des runes — le meilleur trouvé, pas l'optimum prouvé, cas réel Ciri (Energy
// demandé UNE fois = 1 activation garantie par `guaranteedSetBonus`, mais le
// pool permet une SECONDE activation d'Energy sur les emplacements
// « libres » : `guaranteed` seul ne créditait que +15 % PV, la moitié du
// vrai bonus — `activeSets` sur le build réel donnait bien `energy+shield+
// energy`, deux activations). La MÊME formule couvre les deux cas : un set
// NON demandé a 0 pièce déjà réservée par `guaranteedSetBonus` (comportement
// inchangé, ancien nom `unrequestedSetBonusHeadroom`) ; un set DÉJÀ demandé
// `n` fois a `n × setPieces(set)` pièces déjà réservées — seul le SURPLUS de
// pièces disponibles AU-DELÀ de cette réserve compte comme headroom
// supplémentaire ici.
export function additionalSetActivationHeadroom(
  pool: RuneDetail[],
  requirement: BuildRequirement,
  base: BaseStats
): { pct: Record<string, number>; flat: Record<string, number> } {
  const pct: Record<string, number> = {};
  const flat: Record<string, number> = {};
  const freeSlots = MAX_SET_PIECES - setsCost(requirement.sets);
  if (freeSlots <= 0) return { pct, flat };
  const requestedOccurrences = new Map<string, number>();
  for (const key of requirement.sets) requestedOccurrences.set(key, (requestedOccurrences.get(key) ?? 0) + 1);
  const counts = new Map<string, number>();
  for (const r of pool) counts.set(r.set, (counts.get(r.set) ?? 0) + 1);
  // ⚠️ Le joker (Intangible) complète UN set incomplet : une Blade physique +
  // Intangible active Blade, trois Energy en surplus + Intangible une seconde
  // Energy. Sans ce crédit, la borne SOUS-estimait (faux rejet prouvé par
  // `testRuneOptimAurasCoupesBladeIntangible`). Un crédit par set,
  // généreux — le vrai joker n'en aide qu'un — donc toujours un majorant.
  const joker = counts.has(INTANGIBLE_SET) ? 1 : 0;
  for (const [setKey, bonus] of Object.entries(SET_STAT_BONUS)) {
    const pieces = setPieces(setKey);
    if (pieces > freeSlots) continue;
    // Pièces déjà « dépensées » par les activations GARANTIES de ce set
    // (0 si le set n'est pas demandé du tout) — seul ce qui reste au-delà,
    // dans le pool réel, peut fournir une activation SUPPLÉMENTAIRE.
    const alreadyReserved = (requestedOccurrences.get(setKey) ?? 0) * pieces;
    // ⚠️ `Math.min(…, freeSlots)` : le pool peut posséder BEAUCOUP
    // plus de runes de ce set (au-delà de la réserve garantie) que
    // d'emplacements libres pour les accueillir — sans ce plafond, une
    // seule activation possible se compterait comme plusieurs (ex. 8 runes
    // Blade en surplus dans le pool, mais seulement 2 emplacements libres :
    // 1 activation possible, pas 4).
    const available = Math.max(0, (counts.get(setKey) ?? 0) - alreadyReserved);
    const activations = Math.floor(Math.min(available + joker, freeSlots) / pieces);
    if (activations <= 0) continue;
    if (bonus.pct != null) {
      if (bonus.stat === 'hp' || bonus.stat === 'atk' || bonus.stat === 'def') {
        pct[bonus.stat] = (pct[bonus.stat] ?? 0) + bonus.pct * activations;
      } else {
        const baseVal = (base as unknown as Record<string, number>)[bonus.stat] ?? 0;
        flat[bonus.stat] = (flat[bonus.stat] ?? 0) + Math.ceil((baseVal * bonus.pct) / 100) * activations;
      }
    } else if (bonus.flat != null) {
      flat[bonus.stat] = (flat[bonus.stat] ?? 0) + bonus.flat * activations;
    }
  }
  return { pct, flat };
}

// Auras Tolerance/Accuracy PROPRES au build : potentiel FAVORABLE pour les
// minimums RES/PRE, toggle actif seulement (`auraResPre.compter`). Ni l'une
// ni l'autre n'est dans `SET_STAT_BONUS` (hors `computeStats`), mais
// `totalCondition` ajoute `POINTS_RES_PRE_PAR_AURA` par activation au contrôle
// final. Majorant sûr : les activations DEMANDÉES (garanties) plus celles que le pool peut
// former en plus sur les emplacements libres, un joker compris — un seul
// crédit, même généreux (`activeSets` n'aide qu'un set incomplet, jamais
// deux). Réservé aux MINIMUMS : une activation possible n'est pas inévitable,
// `guaranteed` (maximums) n'en porte aucune. Toggle éteint : rien.
export function auraResPreHeadroom(
  pool: RuneDetail[],
  requirement: BuildRequirement
): { pct: Record<string, number>; flat: Record<string, number> } {
  if (!requirement.auraResPre?.compter) return { pct: {}, flat: {} };
  const freeSlots = Math.max(0, MAX_SET_PIECES - setsCost(requirement.sets));
  const joker = pool.some((r) => r.set === INTANGIBLE_SET) ? 1 : 0;
  const activations = (set: 'tolerance' | 'accuracy') => {
    const pieces = setPieces(set);
    const demandees = requirement.sets.filter((s) => s === set).length;
    const disponibles = Math.max(0, pool.filter((r) => r.set === set).length - demandees * pieces);
    return demandees + Math.floor(Math.min(disponibles + joker, freeSlots) / pieces);
  };
  const { res, acc } = pointsAuraResPrePropres({ ...AUCUNE_AURA_PROPRE, tolerance: activations('tolerance'), accuracy: activations('accuracy') });
  return { pct: {}, flat: { res, acc } };
}

function mergeBonus(
  a: { pct: Record<string, number>; flat: Record<string, number> },
  b: { pct: Record<string, number>; flat: Record<string, number> }
): { pct: Record<string, number>; flat: Record<string, number> } {
  const pct: Record<string, number> = { ...a.pct };
  const flat: Record<string, number> = { ...a.flat };
  for (const k of Object.keys(b.pct)) pct[k] = (pct[k] ?? 0) + b.pct[k];
  for (const k of Object.keys(b.flat)) flat[k] = (flat[k] ?? 0) + b.flat[k];
  return { pct, flat };
}

export function artifactFlatBonus(artifacts: ArtifactDetail[]): Record<string, number> {
  const flat: Record<string, number> = {};
  // Les artéfacts utilisent des codes distincts (100/101/102) : PV/ATQ/DEF plats.
  for (const a of artifacts) {
    if (a.main.code === 100) flat.hp = (flat.hp ?? 0) + a.main.value;
    else if (a.main.code === 101) flat.atk = (flat.atk ?? 0) + a.main.value;
    else if (a.main.code === 102) flat.def = (flat.def ?? 0) + a.main.value;
  }
  return flat;
}

export function relicPctBonus(relic?: RelicDetail): Record<string, number> {
  const pct: Record<string, number> = {};
  if (!relic) return pct;
  // 100 PV% / 101 ATQ% / 102 DEF%
  if (relic.main.code === 100) pct.hp = (pct.hp ?? 0) + relic.main.value;
  else if (relic.main.code === 101) pct.atk = (pct.atk ?? 0) + relic.main.value;
  else if (relic.main.code === 102) pct.def = (pct.def ?? 0) + relic.main.value;
  return pct;
}

/* --------------------------------------------------------------------------
 * Meet-in-the-middle : moitiés de 3 slots, compartiments EN FLUX
 * ----------------------------------------------------------------------- */

export interface HalfCombo {
  runes: [RuneDetail, RuneDetail, RuneDetail];
  counts: number[]; // aligné sur `distinctKeys` : nb de pièces de chaque set demandé
  jokers: number; // nb de runes Intangible dans cette moitié
  // Contribution cumulée, par stat CONTRAINTE (min OU max) OU utile à la
  // rétention (`retentionKeys` — voir buildBuckets) — l'union des deux, pas
  // seulement les stats contraintes.
  pct: Record<string, number>;
  flat: Record<string, number>;
  relevanceScore: number; // efficience agrégée des 3 runes — UN critère de tri parmi d'autres, voir buildBuckets
}

export interface Bucket {
  counts: number[];
  jokers: number;
  combos: HalfCombo[]; // fusion dédupliquée des tranches de rétention, triée par potentiel NORMALISÉ décroissant (toutes tranches confondues, pas seulement relevanceScore — voir buildBuckets)
  maxPct: Record<string, number>; // borne SÛRE (jamais sous-estimée) par stat contrainte
  maxFlat: Record<string, number>;
  // PROTOTYPE (ordre d'appariement) — le score « potentiel normalisé » déjà
  // calculé par buildBuckets pour trier les compartiments entre eux (Étape
  // « ordonnancement conscient des tranches »), conservé ici au lieu d'être
  // jeté après le tri — sert à pairBuckets pour explorer les paires de
  // compartiments par potentiel combiné décroissant plutôt qu'en boucle
  // imbriquée séquentielle. Toujours défini (jamais optionnel) : calculé pour
  // CHAQUE compartiment avant le tri final, quel que soit combosOrderMode.
  potential: number;
  // ⚠️ PROTOTYPE EN MESURE, absent (`undefined`) sauf si `buildBuckets` reçoit
  // `skylineKeys` — voir son commentaire. La frontière de Pareto EXACTE de ce
  // compartiment sur `skylineKeys` (voir `insertIntoSkyline`), calculée EN
  // PLUS des tranches habituelles, jamais à leur place : `combos` reste
  // inchangé, ceci n'est qu'une mesure pour l'instant.
  skyline?: HalfCombo[];
}

// Exportée pour l'union des rétentions (retentionEmboitee.ts), qui range les
// demi-builds d'un cran plus étroit dans le compartiment de même clé.
export function bucketKeyOf(counts: number[], jokers: number): string {
  return `${counts.join(',')}|${jokers}`;
}

// ⚠️ PROTOTYPE EN MESURE — voir docs/03-developpeur/optimizer/
// § Variantes écartées ou gardées en réserve. Dominance de DEMI-BUILDS (3 runes),
// un cran au-dessus de la dominance de runes individuelles (`isDominated`
// plus haut). Même principe, même sûreté : A est dominé par B si B est AU
// MOINS aussi bon que A sur CHAQUE dimension suivie (`keys`), pct et flat
// comparés SÉPARÉMENT — jamais combinés en un seul score (mélanger les deux
// échelles serait faux pour un total réel, voir `totalOf` — même piège que
// `isDominated`) — avec un avantage strict quelque part. Un demi-build
// dominé ne sert JAMAIS à rien POUR CES DIMENSIONS : tout appariement
// utilisant A resterait valide, et au moins aussi bon sur elles, en
// remplaçant A par B — une PREUVE, pas une heuristique de plus. ⚠️ Ne couvre
// QUE `keys` (pensé pour `retentionKeys`, JAMAIS les maximums — même raison
// que le reste de `buildBuckets` : sur une stat plafonnée, « plus » n'est
// pas sûrement « mieux ») : ne dit rien de `relevanceScore` ni des stats
// hors `keys`, laissées à la tranche générique existante — cette fonction
// ne remplace PAS les tranches actuelles, elle est un filet
// COMPLÉMENTAIRE en cours d'évaluation.
export function dominatesHalfCombo(a: HalfCombo, b: HalfCombo, keys: StatKey[]): boolean {
  let strictlyBetter = false;
  for (const k of keys) {
    const ap = a.pct[k] ?? 0;
    const af = a.flat[k] ?? 0;
    const bp = b.pct[k] ?? 0;
    const bf = b.flat[k] ?? 0;
    if (bp < ap || bf < af) return false;
    if (bp > ap || bf > af) strictlyBetter = true;
  }
  return strictlyBetter;
}

// Insertion incrémentale dans une frontière de Pareto (« skyline »), EN
// FLUX comme le reste de `buildBuckets` — jamais un recalcul global après
// coup. Ajoute `combo` seulement s'il n'est dominé par AUCUN membre déjà
// présent, puis retire tout membre existant que `combo` domine à son tour
// (un nouvel arrivant peut rendre obsolètes plusieurs anciens membres à la
// fois). ⚠️ Coût par insertion : O(taille de la skyline courante × |keys|)
// — SANS BORNE fixe (contrairement à `heapPush`) : c'est délibéré, la
// skyline est exacte par construction, pas un compromis mémoire/qualité.
// La taille RÉELLEMENT observée sur des comptes réels est dans docs/03-developpeur/optimizer/
// § Variantes écartées ou gardées en réserve — une skyline qui grossirait sans borne sur des
// cas à beaucoup de dimensions (`retentionKeys` nombreux) coûterait cher
// pour un bénéfice à vérifier, pas à supposer.
export function insertIntoSkyline(skyline: HalfCombo[], combo: HalfCombo, keys: StatKey[]): void {
  for (const existing of skyline) {
    if (dominatesHalfCombo(combo, existing, keys)) return;
  }
  for (let i = skyline.length - 1; i >= 0; i--) {
    if (dominatesHalfCombo(skyline[i], combo, keys)) skyline.splice(i, 1);
  }
  skyline.push(combo);
}

// Une entrée de tas : l'élément gardé, et le SCORE selon lequel CE tas
// précis trie — un même demi-build peut être poussé dans plusieurs tas avec
// des scores différents (voir « Rétention par tranches » plus bas), sans
// dupliquer ni muter l'objet `HalfCombo` lui-même.
// ⚠️ Exporté UNIQUEMENT pour que les tests différentiels (voir
// rune-optim-filterslot-topk.test.ts) puissent appeler `heapPush` RÉELLEMENT
// utilisé par `filterSlot`/`buildBuckets`, plutôt qu'une réimplémentation
// locale qui ne détecterait jamais une régression du vrai code.
export interface ScoredEntry<T> {
  item: T;
  score: number;
}

// Insertion bornée dans un TAS BINAIRE MIN (par `score`) : ce qui ne rentre
// plus est jeté IMMÉDIATEMENT, jamais accumulé puis élagué après coup —
// c'est ce qui borne la mémoire, pas seulement le temps. Repli rapide (O(1))
// pour l'écrasante majorité des entrées une fois le tas plein : elles ne
// battent pas la pire déjà gardée (la racine du tas), donc un seul test
// suffit à les écarter.
//
// ⚠️ Remplace une ancienne version à liste triée (`splice`), en O(taille) par
// insertion — mesuré comme un vrai goulot à capacité élevée (voir
// scripts/benchmark-bucket-retention.ts) : un tas à capacité fixe ramène
// chaque insertion/éviction à O(log cap). ⚠️ Le tas n'est PAS trié pendant la
// construction — le tri final se fait une seule fois, après coup (voir
// `buildBuckets`), pour ne jamais payer un tri à chaque insertion.
export function heapPush<T>(heap: ScoredEntry<T>[], entry: ScoredEntry<T>, cap: number): void {
  if (heap.length < cap) {
    heap.push(entry);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent].score <= heap[i].score) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
    return;
  }
  if (heap.length === 0 || entry.score <= heap[0].score) return;
  heap[0] = entry;
  let i = 0;
  for (;;) {
    const l = 2 * i + 1;
    const r = 2 * i + 2;
    let smallest = i;
    if (l < heap.length && heap[l].score < heap[smallest].score) smallest = l;
    if (r < heap.length && heap[r].score < heap[smallest].score) smallest = r;
    if (smallest === i) break;
    [heap[smallest], heap[i]] = [heap[i], heap[smallest]];
    i = smallest;
  }
}

/* --------------------------------------------------------------------------
 * Élagage SÛR n°3 — FAISABILITÉ DE SET, précoce (pendant la génération d'une
 * moitié, pas seulement à l'appariement des compartiments — voir
 * `satisfiesSets` plus haut, qui ne voit que des comptes déjà agrégés).
 * ----------------------------------------------------------------------- */

// Pour chaque set demandé, le nombre de slots (parmi `slotIdxs`) dont le pool
// contient AU MOINS une rune de ce set — borne SÛRE (jamais sous-estimée) du
// nombre de pièces que ces emplacements peuvent au mieux apporter : un slot
// ne fournit jamais plus d'UNE rune, donc « en avoir au moins une » suffit à
// compter 1, quel que soit le nombre réel de candidats de ce set dans ce
// slot. Même principe que `computeSlotMaxBounds` pour les stats, appliqué
// aux comptes de sets.
// Les sets dont les compartiments comptent les pièces : les sets demandés,
// dans leur ordre, et, sous « Interdire les broken sets », TOUS les autres
// sets présents dans le pool filtré (Intangible exceptée : elle se compte
// en `jokers`), triés par clé. Sans cela, deux demi-builds aux runes hors
// combo de sets différents tomberaient dans le même compartiment, et la
// paire ne dirait pas si ces runes forment un set complet. Une clé ajoutée
// n'exige aucune pièce (`requiredPieces` 0) : elle ne fait que séparer les
// compartiments, pour que `satisfiesSets` juge la règle EXACTEMENT. À coût
// complet, le pool ne garde que les sets demandés et l'Intangible
// (`filterSlot`) : rien ne s'ajoute.
export function clesDesCompartiments(requirement: BuildRequirement, filtered: readonly RuneDetail[][]): string[] {
  const demandes = Array.from(new Set(requirement.sets));
  if (!requirement.sansBroken) return demandes;
  const autres = new Set<string>();
  for (const list of filtered) {
    for (const r of list) if (r.set !== INTANGIBLE_SET && !demandes.includes(r.set)) autres.add(r.set);
  }
  return [...demandes, ...[...autres].sort()];
}

// « Interdire les broken sets » : un demi-build est MORT quand aucune autre
// moitié ne peut compléter ses sets entamés. Élagage SÛR (condition
// nécessaire) : les pièces qui manquent (`(−n) mod pièces`, set par set)
// tiennent dans les 3 emplacements de l'autre moitié plus le joker de
// celle-ci, et ce que l'autre moitié ne peut pas fournir d'un set
// (`otherHalfMaxSets`, emplacements qui en ont) ne dépasse pas le seul joker
// du build (`jokerCredit`). Partagé par `buildBuckets` et la construction en
// colonnes (constructionRapide.ts), au même point que `demiBuildMort` : un
// demi-build mort n'entre dans aucun compartiment, comme aucune paire ne
// l'aurait ouvert (`satisfiesSets`).
export function moitieSansBrokenMorte(
  counts: ArrayLike<number>, jokers: number, pieces: ArrayLike<number>, otherHalfMaxSets: readonly number[], jokerCredit: number
): boolean {
  let manque = 0;
  let horsAutre = 0;
  for (let k = 0; k < pieces.length; k++) {
    const reste = counts[k] % pieces[k];
    if (reste === 0) continue;
    const m = pieces[k] - reste;
    manque += m;
    if (m > otherHalfMaxSets[k]) horsAutre += m - otherHalfMaxSets[k];
  }
  return manque > 3 + jokers || horsAutre > jokerCredit;
}

/**
 * Le nombre de demi-builds de chaque compartiment d'une moitié, sans en
 * construire un seul : les runes d'un emplacement ne comptent que par leur
 * set, donc les compartiments se remplissent emplacement par emplacement, par
 * produit d'effectifs. Mêmes demi-builds écartés que `buildBuckets`, aux
 * mêmes points : set demandé hors d'atteinte (`stillFeasible`), deux
 * Intangible, set à plus de trois pièces sans pièce ni Intangible, sets
 * entamés que l'autre moitié ne peut pas finir.
 */
export function compterLesDemiBuilds(
  pools: readonly RuneDetail[][], slotIdxs: readonly [number, number, number],
  ctx: { distinctKeys: readonly string[]; requiredPieces: readonly number[]; jokerCredit: number; sansBroken: boolean },
  otherHalfMaxSets: readonly number[]
): number[] {
  const { distinctKeys, requiredPieces, jokerCredit } = ctx;
  const piecesSansBroken = ctx.sansBroken ? distinctKeys.map(setPieces) : null;
  let etats = new Map<string, { counts: number[]; jokers: number; nombre: number }>([['', { counts: distinctKeys.map(() => 0), jokers: 0, nombre: 1 }]]);
  slotIdxs.forEach((slot, rang) => {
    // Les runes de l'emplacement par set demandé, puis les autres (−1) et les Intangible (−2).
    const effectifs = new Map<number, number>();
    for (const r of pools[slot]) {
      const k = r.set === INTANGIBLE_SET ? -2 : distinctKeys.indexOf(r.set);
      effectifs.set(k, (effectifs.get(k) ?? 0) + 1);
    }
    const apres = slotIdxs.slice(rang + 1);
    const reste = distinctKeys.map((key) => apres.filter((i) => pools[i].some((r) => r.set === key)).length);
    const suivants: typeof etats = new Map();
    for (const e of etats.values()) for (const [k, effectif] of effectifs) {
      const jokers = e.jokers + (k === -2 ? 1 : 0);
      if (jokers > 1) continue;
      const counts = k >= 0 ? e.counts.map((c, i) => c + (i === k ? 1 : 0)) : e.counts;
      if (rang < 2) {
        if (counts.some((c, i) => c + reste[i] + otherHalfMaxSets[i] + jokerCredit < requiredPieces[i])) continue;
      } else if ((jokers === 0 && counts.some((c, i) => c === 0 && requiredPieces[i] > 3))
        || (piecesSansBroken && moitieSansBrokenMorte(counts, jokers, piecesSansBroken, otherHalfMaxSets, jokerCredit))) continue;
      const cle = `${jokers}|${counts.join(',')}`, connu = suivants.get(cle);
      if (connu) connu.nombre += e.nombre * effectif;
      else suivants.set(cle, { counts, jokers, nombre: e.nombre * effectif });
    }
    etats = suivants;
  });
  return [...etats.values()].map((e) => e.nombre);
}

export function maxSetCountsForSlots(filtered: RuneDetail[][], slotIdxs: readonly number[], distinctKeys: string[]): number[] {
  return distinctKeys.map((key) => slotIdxs.reduce((n, i) => n + (filtered[i].some((r) => r.set === key) ? 1 : 0), 0));
}

// ⚠️ Crédit de joker VOLONTAIREMENT généreux (0 ou 1, jamais plus précis) :
// pas de tentative de savoir SI ce joker aiderait réellement ce set précis
// (ça dépend de combien d'AUTRES sets sont incomplets par ailleurs — voir la
// règle du jeu dans effects.ts, `activeSets`) — seulement s'il existe AU
// MOINS une rune Intangible n'importe où dans le pool filtré. Accordé À
// CHAQUE set indépendamment dans le test ci-dessous, ce qui est plus généreux
// que la réalité (un seul joker ne peut jamais aider deux sets à la fois) —
// mais c'est précisément ce qui rend l'élagage SÛR : plus généreux que la
// réalité ne peut jamais écarter à tort une combinaison réellement valide,
// seulement échouer à couper une branche qui, elle, s'avérera infaisable un
// peu plus tard (à la vérification réelle sur les runes, voir `activeSets`
// dans searchBuildsSteps). Même principe de sûreté que `satisfiesSets`.
export function anyJokerAvailable(filtered: RuneDetail[][]): boolean {
  return filtered.some((slot) => slot.some((r) => r.set === 'intangible'));
}

// Construit les compartiments d'une moitié EN FLUX : chaque combinaison
// (r0,r1,r2) est évaluée une fois, jamais matérialisée dans un tableau
// intermédiaire de `cap³` éléments. Voir l'en-tête du fichier.
//
// ⚠️ `otherHalfMaxSets`/`jokerCredit`/`requiredPieces` : élagage précoce SÛR,
// avant même de choisir r1/r2 — si, même dans le MEILLEUR cas (le reste de
// CETTE moitié au mieux + le meilleur de L'AUTRE moitié + le joker généreux),
// un set demandé reste hors de portée, la branche est coupée immédiatement.
// Ne retire jamais une combinaison réellement valide (voir les commentaires
// des deux fonctions ci-dessus) — seulement du travail qui n'aurait de toute
// façon jamais abouti.
// ⚠️ RÉTENTION PAR TRANCHES, pas un score scalaire unique. `relevanceScore`
// (l'efficience agrégée des 3 runes) ne reflète PAS ce que la recherche
// demande réellement : un demi-build fortement spécialisé sur les stats
// recherchées, au prix des autres, peut avoir une efficience GLOBALE basse
// et se faire évincer de `bucketCap` par des demi-builds « équilibrés » mais
// hors sujet — confirmé sur un vrai compte (Lushen, deck 10 : le demi-build
// réel classé 11 854ᵉ sur 342 654 dans son compartiment, hors de portée même
// à `bucketCap` très relevé). Chaque compartiment maintient donc PLUSIEURS
// tas bornés en parallèle — un générique (par `relevanceScore`, le
// comportement historique) et un par stat de `retentionKeys` (par sa propre
// contribution) — puis les fusionne à la fin. Même principe que
// `PER_STAT_KEEP`/`PER_STAT_KEEP_OBJECTIVE` dans `filterSlot` (réserver une
// tranche par critère plutôt qu'un seul tri global), appliqué ici aux
// demi-builds plutôt qu'aux runes individuelles.
function retentionScore(base: BaseStats, pct: Record<string, number>, flat: Record<string, number>, key: StatKey): number {
  // Pondéré par `base` (voir `weightedContribution`) — PAS une valeur totale
  // exacte (le terme `base` additif de `totalOf` manque encore), mais un
  // repère de classement qui respecte au moins le bon poids relatif entre
  // `pct` et `flat` sur cette même stat.
  return weightedContribution(base, key, pct[key] ?? 0, flat[key] ?? 0);
}

// ⚠️ Score COMBINÉ, normalisé par le seuil de chaque minimum — pas la simple
// somme des tranches par stat individuelle. Un demi-build qui satisfait
// PLUSIEURS minimums À LA FOIS sans être le meilleur sur AUCUN pris isolément
// (cas réel : Lushen deck 10, ATQ+Taux Crit+Dmg Crit demandés ensemble)
// n'aurait sa place dans AUCUNE tranche par stat seule — cette tranche
// supplémentaire, triée par la somme des contributions rapportées à leur
// propre seuil, le protège. Même heuristique que `relevance()` dans
// `filterSlot`, appliquée ici aux demi-builds.
function combinedRetentionScore(base: BaseStats, pct: Record<string, number>, flat: Record<string, number>, minEntries: { k: StatKey; min: number }[]): number {
  let score = 0;
  for (const { k, min } of minEntries) {
    if (min <= 0) continue;
    score += weightedContribution(base, k, pct[k] ?? 0, flat[k] ?? 0) / min;
  }
  return score;
}

// PROTOTYPE (forge/order-as-weight-contrib, combosOrderMode='objective') —
// même principe que `combinedRetentionScore` (somme de contributions
// pondérées par `base`), mais sur les stats de l'OBJECTIF choisi
// (`objectiveKeys` — ex. ATQ+Dmg Crit pour Dégâts), jamais les minimums
// posés. Pas de division par un seuil ici (une stat de l'objectif n'a pas
// forcément de minimum posé dessus — rien à normaliser par) : simple somme
// des contributions réelles. Vide (`objectiveKeys.length === 0`, ex.
// objectif « Efficience ») → score toujours 0 pour tout le monde, le tri
// retombe alors sur `relevanceScore` (voir son site d'appel).
function objectiveRetentionScore(base: BaseStats, pct: Record<string, number>, flat: Record<string, number>, objectiveKeys: StatKey[]): number {
  let score = 0;
  for (const k of objectiveKeys) {
    score += weightedContribution(base, k, pct[k] ?? 0, flat[k] ?? 0);
  }
  return score;
}

/** Ce que lit l'ordre des demi-builds d'un compartiment (`ordonnerCombos`). */
export type ContexteOrdreCombos = Pick<BuildBucketsContext, 'base' | 'minEntries' | 'retentionKeys' | 'objectiveKeys'>;

/**
 * Les scores de tranche d'un demi-build, dans l'ordre des tranches de
 * `buildBuckets` : générique (`relevanceScore`), combinée des minimums si un
 * minimum est posé, puis une par stat de `retentionKeys`.
 */
export function scoresDeTranche(combo: Pick<HalfCombo, 'pct' | 'flat' | 'relevanceScore'>, ctx: ContexteOrdreCombos): number[] {
  const s: number[] = [combo.relevanceScore];
  if (ctx.minEntries.length > 0) s.push(combinedRetentionScore(ctx.base, combo.pct, combo.flat, ctx.minEntries));
  for (const k of ctx.retentionKeys) s.push(retentionScore(ctx.base, combo.pct, combo.flat, k));
  return s;
}

/**
 * L'ordre des demi-builds DANS un compartiment, selon `combosOrderMode` (voir
 * `buildBuckets`), par un tri STABLE : à score égal, l'ordre reçu. Une seule
 * écriture, que partagent `buildBuckets` et l'union des rétentions
 * (retentionEmboitee.ts). `globalBestBySlice` (le meilleur score de chaque
 * tranche sur toute la moitié) n'est lu que par l'ordre `'potential'`.
 */
export function ordonnerCombos<T = HalfCombo>(
  combos: T[],
  ctx: ContexteOrdreCombos,
  combosOrderMode: 'potential' | 'relevance' | 'combined' | 'objective',
  globalBestBySlice: readonly number[],
  lire: (combo: T) => Pick<HalfCombo, 'pct' | 'flat' | 'relevanceScore'> = (combo) => combo as HalfCombo
): T[] {
  const { base, minEntries, objectiveKeys } = ctx;
  const hasCombined = minEntries.length > 0;
  const scored = combos.map((combo) => {
    const vue = lire(combo);
    const relevance = vue.relevanceScore;
    const combined = hasCombined ? combinedRetentionScore(base, vue.pct, vue.flat, minEntries) : null;
    const objectiveVal = objectiveKeys.length > 0 ? objectiveRetentionScore(base, vue.pct, vue.flat, objectiveKeys) : null;
    const sliceScores = scoresDeTranche(vue, ctx);
    let potential = -Infinity;
    for (let s = 0; s < sliceScores.length; s++) {
      const g = globalBestBySlice[s];
      const normalized = g > 0 ? sliceScores[s] / g : sliceScores[s];
      if (normalized > potential) potential = normalized;
    }
    return { combo, relevance, potential, combined, objectiveVal };
  });
  if (combosOrderMode === 'relevance') {
    scored.sort((x, y) => y.relevance - x.relevance);
  } else if (combosOrderMode === 'combined') {
    // PROTOTYPE (forge/order-as-weight-contrib) — trie UNIQUEMENT par
    // combinedRetentionScore (Σ contribution/seuil sur TOUS les minimums
    // posés à la fois), jamais par relevanceScore ni par une tranche par
    // stat isolée. Repli sur relevanceScore si aucun minimum n'est posé
    // (`combined` vaut alors `null` pour tous les demi-builds — rien à
    // comparer sinon, un tri par `undefined - undefined` serait instable).
    scored.sort((x, y) => (y.combined ?? y.relevance) - (x.combined ?? x.relevance));
  } else if (combosOrderMode === 'objective') {
    // PROTOTYPE (forge/order-as-weight-contrib) — trie UNIQUEMENT par
    // objectiveRetentionScore (Σ contribution réelle sur les stats de
    // L'OBJECTIF choisi, ex. ATQ+Dmg Crit pour Dégâts) — jamais les
    // minimums posés, jamais l'efficience générique. Repli sur
    // relevanceScore si aucun objectif n'est choisi (« Efficience »,
    // `objectiveVal` vaut alors `null` pour tout le monde).
    scored.sort((x, y) => (y.objectiveVal ?? y.relevance) - (x.objectiveVal ?? x.relevance));
  } else {
    scored.sort((x, y) => y.potential - x.potential);
  }
  return scored.map((s) => s.combo);
}

// ⚠️ Regroupe les 11 champs (10 obligatoires, `traceur` facultatif) que
// `buildBuckets` lit de la préparation — tous déjà des champs de
// `PreparedSearch` (voir plus bas), à ne pas passer SÉPARÉMENT : à plat, la
// signature compterait 17 paramètres positionnels (6 + 11) au lieu de 7.
// `tsc` couvre `src/`, `scripts/` et `tests/` : un paramètre manquant ou de
// mauvais type y est refusé, seul l'échange de deux paramètres de même type
// passerait. N'importe quel objet qui a STRUCTURELLEMENT ces champs
// convient — un `PreparedSearch` complet (le cas normal, `searchBuildsSteps`)
// ou un objet plus étroit comme `BuildHalfRequest` (buildHalf.worker.ts, qui
// ne peut pas recevoir un `PreparedSearch` tel quel — sa fonction `totalOf`
// n'est pas sérialisable via `postMessage`).
export interface BuildBucketsContext {
  filtered: RuneDetail[][];
  distinctKeys: string[];
  constrainedKeys: StatKey[];
  retentionKeys: StatKey[];
  minEntries: { k: StatKey; min: number }[];
  bucketCap: number;
  jokerCredit: number;
  requiredPieces: number[];
  // « Interdire les broken sets » (`BuildRequirement.sansBroken`) : la
  // construction écarte les demi-builds morts (`moitieSansBrokenMorte`).
  // OBLIGATOIRE, pour que `tsc` signale un chemin de construction qui
  // l'oublierait et garderait des demi-builds que l'autre ne garde pas.
  sansBroken: boolean;
  // ⚠️ Nécessaire à `retentionScore`/`combinedRetentionScore` (pondération
  // pct/flat, voir `weightedContribution`) — sans lui, ces deux
  // fonctions mélangeraient les deux échelles. Propagé à TOUS les chemins
  // structurellement compatibles (`BuildHalfRequest`, `BuildHalfWorkerData`)
  // — voir `weightedContribution`.
  base: BaseStats;
  // PROTOTYPE (combosOrderMode='objective') — voir son commentaire dans
  // prepareSearch. Même discipline de propagation que `base` ci-dessus.
  objectiveKeys: StatKey[];
  // Diagnostic seulement (voir `SearchParams.traceur`) : l'état MUTABLE de
  // la trace, rempli par `buildBuckets` pour la moitié qu'il construit.
  // Absent sur le chemin Workers (`BuildHalfRequest` ne le porte pas).
  traceur?: TraceCandidat;
}

// ⚠️ GÉNÉRATEUR, comme `searchBuildsSteps` — la construction d'un
// compartiment (triple boucle sur les pools filtrés) peut à elle seule
// prendre plusieurs dizaines de secondes sur un compte réel avec beaucoup de
// conditions à la fois (plus de tranches à alimenter, voir le commentaire de
// `BUCKET_CAP`), et se produit ENTIÈREMENT AVANT que la boucle d'appariement
// (le seul autre endroit qui rend la main) n'ait la moindre chance de
// tourner — sans point de passage ICI, ni la barre de progression ni le
// bouton Arrêter ne réagiraient pendant cette phase (voir
// docs/03-developpeur/optimizer/ § Construction des moitiés). `half` sert uniquement à étiqueter la progression émise (A ou
// B), aucun effet sur le calcul lui-même.
export function* buildBuckets(
  half: 'A' | 'B',
  slotIdxs: readonly [number, number, number],
  ctx: BuildBucketsContext,
  otherHalfMaxSets: number[],
  // ⚠️ PROTOTYPE EN MESURE — voir `Bucket.skyline`/`insertIntoSkyline`.
  // `undefined` (par défaut, TOUS les appels de production actuels) : rien
  // ne change, coût nul. Fourni : maintient EN PLUS, pour chaque
  // compartiment, la frontière de Pareto exacte sur ces clés — jamais à la
  // place des tranches habituelles. Réservé aux scripts de mesure
  // (scripts de mesure) tant que le coût réel (taille de la skyline sur un
  // compte réel) n'est pas mesuré.
  skylineKeys?: StatKey[],
  // Ordre des demi-builds au sein d'un compartiment. Quatre valeurs,
  // toutes INTERNES — jamais exposées dans l'UI, aucun appel de production
  // n'en passe une explicitement (le défaut ci-dessous s'applique donc
  // partout). Trient les demi-builds À L'INTÉRIEUR d'un même compartiment
  // (le tri des COMPARTIMENTS entre eux, par potentiel normalisé, reste
  // inchangé quel que soit ce réglage) :
  // - `'relevance'` : `relevanceScore` seul — mesuré ~2× plus rapide en
  //   paires explorées pour un même objectif que l'ancien `'potential'`,
  //   sans coût de rang relatif ni de rétention (696/696 scénarios
  //   synthétiques, 0 régression). Défaut de production avant
  //   `'combined'` (voir plus bas).
  // - `'potential'` : ancien comportement (tri par potentiel normalisé
  //   aussi au sein d'un compartiment) — conservé comme échappatoire de
  //   mesure/comparaison.
  // - `'combined'` : `combinedRetentionScore` (somme pondérée par `base` de
  //   TOUTES les stats à minimum posé), retombe sur `relevanceScore` si
  //   aucun minimum n'est posé.
  // - `'objective'` (DÉFAUT ACTUEL) : comme `'combined'` mais ne pondère
  //   QUE les stats de l'objectif de recherche choisi
  //   (`OBJECTIVE_RELEVANT_STATS`), pas les minimums posés — retombe sur
  //   `relevanceScore` si aucun objectif n'est choisi (Efficience). Choisi
  //   après comparaison manuelle par l'utilisateur (dev server, branche
  //   `forge/order-as-weight-contrib`) — pas (encore) un benchmark
  //   automatisé committé comme la mesure `'relevance'` ci-dessus.
  combosOrderMode: 'potential' | 'relevance' | 'combined' | 'objective' = 'objective'
): Generator<BuildingProgress, Bucket[], void> {
  const { filtered, distinctKeys, constrainedKeys, retentionKeys, minEntries, bucketCap, jokerCredit, requiredPieces, base } = ctx;
  const piecesSansBroken = ctx.sansBroken ? distinctKeys.map(setPieces) : null;
  const [i0, i1, i2] = slotIdxs;
  // Diagnostic (voir `SearchParams.traceur`) : la moitié traceuse, repérée
  // par ses INDICES dans les trois pools filtrés — un entier à comparer par
  // niveau de boucle, rien de plus quand il n'y a pas de traceur (−1).
  const traceur = ctx.traceur;
  const trIdx = [i0, i1, i2].map((si) => (traceur ? filtered[si].findIndex((r) => r.id === traceur.runeIds[si]) : -1));
  const traceMoitie: TraceMoitie | undefined = traceur ? { generee: false } : undefined;
  if (traceur && traceMoitie) {
    traceur.moities[half] = traceMoitie;
    if (trIdx.some((i) => i < 0)) traceMoitie.coupee = 'filterSlot';
  }
  let traceCombo: HalfCombo | undefined;
  const buckets = new Map<string, Bucket>();
  // Tas de construction, PAS le contrat final (`Bucket.combos`) : une entrée
  // par compartiment, [tranche générique, tranche combinée éventuelle, une
  // tranche par retentionKey…].
  const slices = new Map<string, ScoredEntry<HalfCombo>[][]>();
  const skylines = skylineKeys ? new Map<string, HalfCombo[]>() : null;
  const trackedKeys = Array.from(new Set<StatKey>([...constrainedKeys, ...retentionKeys, ...(skylineKeys ?? [])]));
  const hasCombined = minEntries.length > 0;

  // Chaque tranche reçoit `bucketCap` places EN PROPRE — pas un budget total
  // partagé, divisé par le nombre de tranches. Le partage à parts égales
  // (l'implémentation d'origine) semblait naturel, mais DILUE chaque tranche
  // à mesure que l'utilisateur pose PLUS de conditions à la fois : signalé
  // sur un vrai compte (Sonia, deck 14, 4 minimums en même temps — ATQ/Taux
  // Crit/Dmg Crit/Vitesse — soit 6 tranches ; le demi-build réel, classé
  // #1212 sur sa MEILLEURE tranche, était hors de portée avec bucketCap/6).
  // Pire : ce plafond effectif recule structurellement à mesure qu'on ajoute
  // des conditions, donc AUCUNE valeur de `bucketCap` n'est jamais « assez
  // grande pour de bon » — vérifié directement, même `bucketCap=8000` (le
  // calibrage qui couvrait tout juste le cas à 4 conditions) échoue encore
  // sur un cas synthétique à 8 conditions à la fois (un futur utilisateur
  // aurait fini par recréer le même mur, un cran plus loin). Avec CHAQUE
  // tranche gardant sa propre réservation pleine, la mémoire d'un
  // compartiment grandit avec le nombre de conditions posées — logique,
  // c'est justement quand il y en a le plus qu'il en faut le plus — sans
  // jamais dégrader une tranche existante quand on en ajoute une autre. Sans
  // retentionKeys ni minEntries (objectif « Efficience », aucun minimum
  // posé) : comportement historique inchangé, une seule tranche à
  // `bucketCap` places, comme avant.
  const genericCap = bucketCap;
  const perOtherSliceCap = genericCap;

  // Meilleur cas atteignable par CHAQUE slot de cette moitié, pour chaque set
  // demandé — calculé une fois, réutilisé à chaque étape du triple flux.
  const slotHasKey = [i0, i1, i2].map((i) => distinctKeys.map((key) => filtered[i].some((r) => r.set === key)));

  // ⚠️ Précalcul PAR RUNE, une fois avant la triple boucle.
  // `runeEfficiency(r0)`/`runeContribution(r0, k)`
  // étaient recalculés à CHAQUE itération de la double boucle r1×r2, alors
  // que r0 est fixe pour toute cette double boucle — pur travail redondant
  // (mesuré : ~1,5M appels à `runeEfficiency` au lieu de 240 possibles, au
  // préréglage « Moyen »). Indexé par POSITION dans `filtered[i]`, pas par
  // id de rune : les trois slots d'une moitié sont TOUJOURS disjoints
  // (une rune n'appartient qu'à un seul `slot`), aucun risque de collision,
  // et évite le coût d'une table de hachage supplémentaire.
  function precomputeSlot(pool: RuneDetail[]): { eff: number; isJoker: boolean; contribPct: number[]; contribFlat: number[] }[] {
    return pool.map((r) => {
      const contribPct = new Array<number>(trackedKeys.length);
      const contribFlat = new Array<number>(trackedKeys.length);
      for (let j = 0; j < trackedKeys.length; j++) {
        const c = runeContribution(r, trackedKeys[j]);
        contribPct[j] = c.pct;
        contribFlat[j] = c.flat;
      }
      return { eff: runeEfficiency(r), isJoker: r.set === 'intangible', contribPct, contribFlat };
    });
  }
  const precompI0 = precomputeSlot(filtered[i0]);
  const precompI1 = precomputeSlot(filtered[i1]);
  const precompI2 = precomputeSlot(filtered[i2]);

  // Vrai si, comptes réels `have` (déjà choisis) + le meilleur restant de
  // cette moitié (`remainingSlotIdxs`, indices dans `slotHasKey`) + l'autre
  // moitié + le joker, chaque set demandé reste atteignable.
  function stillFeasible(have: number[], remainingSlotIdxs: number[]): boolean {
    for (let k = 0; k < distinctKeys.length; k++) {
      let remain = 0;
      for (const si of remainingSlotIdxs) if (slotHasKey[si][k]) remain++;
      if (have[k] + remain + otherHalfMaxSets[k] + jokerCredit < requiredPieces[k]) return false;
    }
    return true;
  }

  // Sous-ensemble de l'emplacement i2 pertinent pour SAUVER un demi-build
  // encore à 0 pièce/0 joker pour un set demandé À PLUS DE 3 PIÈCES —
  // runes qui sont soit ce set, soit un joker (les seules capables de
  // changer l'issue, voir le repli final après r2). Utilisé UNIQUEMENT
  // quand r0+r1 n'ont encore fourni ni l'un ni l'autre pour AU MOINS un
  // tel set — dans ce cas précis, tout AUTRE choix de r2 est déjà condamné
  // par construction, inutile de l'itérer pour le découvrir après coup.
  const fourPieceKeys = distinctKeys.map((_, k) => requiredPieces[k] > 3);
  const hasFourPieceRequirement = fourPieceKeys.some(Boolean);
  const rescueIdxI2: number[] = [];
  if (hasFourPieceRequirement) {
    for (let idx = 0; idx < filtered[i2].length; idx++) {
      const r = filtered[i2][idx];
      if (r.set === 'intangible' || fourPieceKeys.some((is4p, k) => is4p && r.set === distinctKeys[k])) {
        rescueIdxI2.push(idx);
      }
    }
  }

  const totalR0 = filtered[i0].length;
  let scannedR0 = 0;
  for (let idx0 = 0; idx0 < filtered[i0].length; idx0++) {
    const r0 = filtered[i0][idx0];
    const p0 = precompI0[idx0];
    scannedR0++;
    yield { phase: 'building', half, scanned: scannedR0, total: totalR0 };
    const haveR0 = distinctKeys.map((key) => (r0.set === key ? 1 : 0));
    const tr0 = idx0 === trIdx[0];
    if (distinctKeys.length > 0 && !stillFeasible(haveR0, [1, 2])) {
      if (tr0 && traceMoitie) traceMoitie.coupee = 'stillFeasible';
      continue;
    }
    for (let idx1 = 0; idx1 < filtered[i1].length; idx1++) {
      const r1 = filtered[i1][idx1];
      const p1 = precompI1[idx1];
      const haveR01 = distinctKeys.map((key, k) => haveR0[k] + (r1.set === key ? 1 : 0));
      const tr01 = tr0 && idx1 === trIdx[1];
      if (distinctKeys.length > 0 && !stillFeasible(haveR01, [2])) {
        if (tr01 && traceMoitie) traceMoitie.coupee = 'stillFeasible';
        continue;
      }
      // ⚠️ Sûr, PAS une heuristique : si un set demandé >3 pièces est
      // encore à 0 ET qu'aucun joker n'a été choisi (r0/r1), tout r2 qui
      // n'est NI ce set NI un joker aboutit à un demi-build mort — coupé
      // de toute façon par le repli final, mais en évitant de l'itérer.
      const jokersR01 = (p0.isJoker ? 1 : 0) + (p1.isJoker ? 1 : 0);
      // ⚠️ Élagage SÛR, pas une heuristique — `pairBuckets` écarte toute
      // paire où `bA.jokers + bB.jokers > 1` (une seule rune Intangible
      // équipable par monstre, voir plus bas) : `jokersR01 ≥ 2` ICI garantit
      // qu'AUCUN choix de r2 ne pourra jamais rendre ce demi-build appariable,
      // quelle que soit l'autre moitié — inutile de construire, scorer et
      // retenir un compartiment qui ne sera de toute façon jamais apparié.
      // Mesuré sur un compte réel (Lushen deck 10, Rage/Rage+Blade/Energy+
      // Shield+Guard) : ~11 % des demi-builds construits tombaient dans ce
      // cas, pour 0 effet sur `pairBuckets` (déjà écarté au niveau du
      // compartiment).
      if (jokersR01 >= 2) {
        if (tr01 && traceMoitie) traceMoitie.coupee = 'jokers';
        continue;
      }
      const mustRescue = hasFourPieceRequirement && jokersR01 === 0 && fourPieceKeys.some((is4p, k) => is4p && haveR01[k] === 0);
      const total2 = mustRescue ? rescueIdxI2.length : filtered[i2].length;
      for (let j2 = 0; j2 < total2; j2++) {
        const idx2 = mustRescue ? rescueIdxI2[j2] : j2;
        const r2 = filtered[i2][idx2];
        const p2 = precompI2[idx2];
        // Même raisonnement que ci-dessus : cas où jokersR01 ≤ 1 mais r2 lui
        // -même est un joker qui fait passer le total à 2.
        const tr012 = tr01 && idx2 === trIdx[2];
        if (jokersR01 + (p2.isJoker ? 1 : 0) >= 2) {
          if (tr012 && traceMoitie) traceMoitie.coupee = 'jokers';
          continue;
        }
        const runes: [RuneDetail, RuneDetail, RuneDetail] = [r0, r1, r2];
        // ⚠️ Réutilise `haveR01` (déjà accumulé pour `stillFeasible`) au
        // lieu de recalculer via `runes.filter(...)` — même résultat, sans
        // reparcourir les 3 runes une deuxième fois.
        const counts = haveR01.map((c, k) => c + (r2.set === distinctKeys[k] ? 1 : 0));
        const jokers = (p0.isJoker ? 1 : 0) + (p1.isJoker ? 1 : 0) + (p2.isJoker ? 1 : 0);

        // Élagage EXACT (pas une heuristique) — demi-build MORT pour un set
        // demandé À PLUS DE 3 PIÈCES (ex. Violent, 4 pièces) : avec
        // seulement 3 emplacements par moitié, 0 pièce de ce set ICI ne
        // peut JAMAIS être compensée par l'autre moitié, MÊME avec un
        // joker — preuve : un joker occupe l'un des 3 emplacements de la
        // moitié qui le porte, donc si c'est l'AUTRE moitié qui porte le
        // joker, elle ne peut fournir que 2 pièces réelles du set (pas 3),
        // soit 2+1(joker)=3 au total, jamais 4. Le joker ne peut compléter
        // la 4ᵉ pièce QUE s'il est dans la moitié qui a 0 pièce ELLE-MÊME
        // (elle fournit alors 0+1(joker)=… complété par les 3 pièces
        // réelles de l'autre moitié = 4 exactement). D'où le repli sur CE
        // demi-build LUI-MÊME (`jokers`, pas le `jokerCredit` global du
        // pool entier) — pas un choix conservateur, la SEULE configuration
        // physiquement possible. Trouvé sur un compte réel (Camilla,
        // violent 4p + nemesis 2p) — une tranche entière de compartiments à
        // 0 pièce violent, aucun n'ayant de joker propre, gaspillait tout
        // son quota de candidats en pairing parallèle faute de pouvoir
        // s'apparier avec QUOI QUE CE SOIT.
        let demiBuildMort = false;
        for (let k = 0; k < distinctKeys.length; k++) {
          if (requiredPieces[k] > 3 && counts[k] === 0 && jokers === 0) {
            demiBuildMort = true;
            break;
          }
        }
        if (!demiBuildMort && piecesSansBroken) demiBuildMort = moitieSansBrokenMorte(counts, jokers, piecesSansBroken, otherHalfMaxSets, jokerCredit);
        if (demiBuildMort) {
          if (tr012 && traceMoitie) traceMoitie.coupee = 'demiBuildMort';
          continue;
        }

        const pct: Record<string, number> = {};
        const flat: Record<string, number> = {};
        const score = (p0.eff + p1.eff + p2.eff) / 1000;
        for (let j = 0; j < trackedKeys.length; j++) {
          pct[trackedKeys[j]] = p0.contribPct[j] + p1.contribPct[j] + p2.contribPct[j];
          flat[trackedKeys[j]] = p0.contribFlat[j] + p1.contribFlat[j] + p2.contribFlat[j];
        }

        const key = bucketKeyOf(counts, jokers);
        let b = buckets.get(key);
        let bucketSlices = slices.get(key);
        if (!b) {
          b = { counts, jokers, combos: [], maxPct: {}, maxFlat: {}, potential: 0 };
          buckets.set(key, b);
          // [générique, combinée éventuelle, une par retentionKey…] — même
          // ordre que la boucle d'insertion ci-dessous.
          bucketSlices = [[], ...(hasCombined ? [[]] : []), ...retentionKeys.map(() => [])];
          slices.set(key, bucketSlices);
        }
        // ⚠️ Les bornes s'étendent avec CHAQUE combinaison vue, y compris
        // celles qu'on ne retient pas au final : une combinaison écartée
        // (pas assez pertinente sur l'ensemble) peut quand même repousser le
        // maximum atteignable sur une stat en particulier. Rester large ici
        // ne coûte rien et ne peut jamais écarter une paire à tort — voir
        // `pairFeasible`.
        for (const k of constrainedKeys) {
          if (pct[k] > (b.maxPct[k] ?? 0)) b.maxPct[k] = pct[k];
          if (flat[k] > (b.maxFlat[k] ?? 0)) b.maxFlat[k] = flat[k];
        }
        const combo: HalfCombo = { runes, counts, jokers, pct, flat, relevanceScore: score };
        if (traceMoitie) {
          // Occupation du compartiment traceur AVANT rétention : comptée
          // pour toute combinaison générée dans CE compartiment, dès que
          // celui-ci est connu (la traceuse peut arriver après d'autres).
          if (tr012) {
            traceCombo = combo;
            traceMoitie.generee = true;
            traceMoitie.compartiment = key;
            traceMoitie.generees = (traceMoitie.generees ?? 0) + 1;
          } else if (traceMoitie.compartiment === key) {
            traceMoitie.generees = (traceMoitie.generees ?? 0) + 1;
          }
        }
        heapPush(bucketSlices![0], { item: combo, score }, genericCap);
        const retentionOffset = hasCombined ? 2 : 1;
        if (hasCombined) {
          heapPush(bucketSlices![1], { item: combo, score: combinedRetentionScore(base, pct, flat, minEntries) }, perOtherSliceCap);
        }
        for (let i = 0; i < retentionKeys.length; i++) {
          heapPush(bucketSlices![retentionOffset + i], { item: combo, score: retentionScore(base, pct, flat, retentionKeys[i]) }, perOtherSliceCap);
        }
        if (skylines) {
          let skyline = skylines.get(key);
          if (!skyline) {
            skyline = [];
            skylines.set(key, skyline);
          }
          insertIntoSkyline(skyline, combo, skylineKeys!);
        }
      }
    }
  }
  // Fusion des tranches, une fois le flux terminé : `combos` doit rester une
  // liste DÉDUPLIQUÉE (un même demi-build peut survivre dans PLUSIEURS
  // tranches — générique ET une ou plusieurs stats — sans qu'on veuille le
  // compter deux fois). La déduplication se fait par IDENTITÉ d'objet : un
  // même `combo` est réutilisé (jamais copié) d'une tranche à l'autre, seul
  // le `score` de l'entrée de tas diffère.
  //
  // ⚠️ Au passage, le MEILLEUR score de CHAQUE tranche est retenu par
  // compartiment (`bestBySlice`), pour l'ordonnancement ci-dessous — les tas
  // sont des tas MIN (la racine `slice[0]` est la PIRE entrée gardée, pas la
  // meilleure), donc il faut bien parcourir chaque tranche pour trouver son
  // maximum, pas juste lire son premier élément.
  const out = Array.from(buckets.values());
  const sliceCount = 1 + (hasCombined ? 1 : 0) + retentionKeys.length;
  const bucketBestBySlice = new Map<string, number[]>();
  const bucketSeen = new Map<string, HalfCombo[]>();
  const globalBestBySlice = new Array(sliceCount).fill(-Infinity);
  for (const b of out) {
    const key = bucketKeyOf(b.counts, b.jokers);
    const bucketSlices = slices.get(key)!;
    const seen = new Set<HalfCombo>();
    const bestBySlice = new Array(sliceCount).fill(-Infinity);
    for (let s = 0; s < bucketSlices.length; s++) {
      for (const entry of bucketSlices[s]) {
        seen.add(entry.item);
        if (entry.score > bestBySlice[s]) bestBySlice[s] = entry.score;
      }
      if (bestBySlice[s] > globalBestBySlice[s]) globalBestBySlice[s] = bestBySlice[s];
    }
    bucketBestBySlice.set(key, bestBySlice);
    bucketSeen.set(key, Array.from(seen));
  }
  // ⚠️ Deuxième passe, UNE FOIS `globalBestBySlice` COMPLET (le maximum de
  // chaque tranche, tous compartiments confondus) : trie maintenant CHAQUE
  // demi-build DANS son compartiment par le même principe que l'ordre des
  // compartiments plus bas — son propre meilleur score NORMALISÉ, toutes
  // tranches confondues, pas seulement `relevanceScore`. Sans cette seconde
  // passe, `combos` restait trié par la seule efficience générique : un
  // demi-build qui n'a survécu à `bucketCap` que grâce à la tranche combinée
  // ou une tranche par stat (pas grâce à son efficience — précisément le cas
  // d'un build spécialisé sur des stats non meulables, voir docs/03-developpeur/optimizer/
  // § Pré-filtrage heuristique et compartiments)
  // se retrouvait trié vers la FIN de la liste — la boucle d'appariement
  // (`for comboA of bA.combos` dans searchBuildsSteps) ne l'atteignait donc
  // qu'après des milliers de demi-builds génériquement bons mais hors sujet,
  // avec un vrai risque de ne jamais l'atteindre si la recherche
  // s'interrompait avant la fin — confirmé en usage réel (recherche « Dégâts »
  // sur un vrai compte : les bons résultats n'apparaissaient qu'à la toute
  // fin de plusieurs millions de paires explorées).
  for (const b of out) {
    const key = bucketKeyOf(b.counts, b.jokers);
    b.combos = ordonnerCombos(bucketSeen.get(key)!, ctx, combosOrderMode, globalBestBySlice);
    if (skylines) b.skyline = skylines.get(key) ?? [];
  }
  // ⚠️ Compartiments triés par POTENTIEL décroissant — le meilleur score
  // NORMALISÉ (rapporté au maximum atteint par N'IMPORTE QUEL compartiment
  // sur CETTE MÊME tranche) parmi TOUTES les tranches, pas seulement la
  // générique. Les tranches ne sont PAS sur la même échelle (`relevanceScore`
  // ~0-1, le score combiné en unités de seuil, un score par stat en valeur
  // brute pct+flat, potentiellement des centaines pour une stat plate) — les
  // comparer directement mélangerait des grandeurs incomparables. Normaliser
  // chacune par son propre maximum GLOBAL les ramène à un repère commun
  // avant de prendre le meilleur. Remplace l'ancien tri par seul
  // `relevanceScore` : un compartiment plein de demi-builds structurellement
  // désavantagés en efficience générique (le biais meulable/non-meulable —
  // une stat plafonnée type Taux Crit/Dmg Crit n'est jamais poussée vers son
  // max via une meule, contrairement à PV/ATQ/DEF) mais forts sur une stat
  // protégée par une tranche dédiée n'est plus exploré en dernier par
  // défaut, dès que `maxCollected`/`maxMs` interrompt la recherche avant de
  // tout explorer (le cas courant, voir docs/02-app/optimizer/ § Recherche des runes — le meilleur trouvé, pas l'optimum prouvé).
  // PROTOTYPE (ordre d'appariement) — calculé UNE FOIS par compartiment ici
  // (au lieu d'être recalculé à chaque comparaison puis jeté) et conservé sur
  // `Bucket.potential` : sert à `pairBuckets` pour ordonner les PAIRES de
  // compartiments, pas seulement chaque moitié séparément.
  for (const b of out) {
    const bx = bucketBestBySlice.get(bucketKeyOf(b.counts, b.jokers))!;
    let pot = -Infinity;
    for (let s = 0; s < sliceCount; s++) {
      const g = globalBestBySlice[s];
      const nx = g > 0 ? bx[s] / g : bx[s];
      if (nx > pot) pot = nx;
    }
    b.potential = pot;
  }
  out.sort((x, y) => y.potential - x.potential);
  // Diagnostic : présence de la moitié traceuse dans chaque tranche À LA
  // CLÔTURE (après toutes les évictions de `heapPush`), puis dans `combos`.
  // ⚠️ `generees` n'a compté que les combinaisons vues APRÈS que le
  // compartiment traceur est connu : c'est l'occupation à partir de la
  // première visite du compartiment, pas depuis le début de la moitié.
  if (traceMoitie && traceCombo && traceMoitie.compartiment != null) {
    const bucketSlices = slices.get(traceMoitie.compartiment) ?? [];
    const noms = ['generique', ...(hasCombined ? ['combinee'] : []), ...retentionKeys.map((k) => `stat:${k}`)];
    traceMoitie.tranches = bucketSlices.map((slice, i) => ({
      nom: noms[i] ?? `tranche${i}`,
      retenue: slice.some((e) => e.item === traceCombo),
      cap: i === 0 ? genericCap : perOtherSliceCap,
      taille: slice.length,
    }));
    const b = buckets.get(traceMoitie.compartiment);
    const rang = b ? b.combos.indexOf(traceCombo) : -1;
    traceMoitie.retenue = rang >= 0;
    if (rang >= 0) traceMoitie.rang = rang + 1;
    traceMoitie.population = b?.combos.length ?? 0;
  }
  if (traceur) traceur.compteurs[half === 'A' ? 'compartimentsA' : 'compartimentsB'] = out.length;
  return out;
}

// ⚠️ Vérifie si deux moitiés PEUVENT ensemble satisfaire le combo de sets, à
// partir des seuls COMPTES agrégés (pas des runes réelles). C'est un
// PRÉ-FILTRE, volontairement plus optimiste que la réalité : le calcul réel
// (`activeSets` sur les 6 vraies runes) peut faire concourir des jokers avec
// des runes de sets HORS combo demandé (un « Shield » isolé, par exemple), ce
// que cette version simplifiée ignore. C'est SÛR dans le sens qui compte :
// si la vraie combinaison (avec cette concurrence en plus) parvient à
// satisfaire le combo, alors cette version simplifiée (sans concurrence)
// réussit forcément aussi — donc `false` ici garantit `false` en réalité, et
// permet d'écarter une paire de compartiments sans jamais en écarter une à
// tort. La décision d'ACCEPTER, elle, repasse toujours par le calcul réel sur
// les runes effectivement choisies (voir `searchBuilds`).
// ⚠️ **EXPORTÉE pour le harnais de diagnostic, et pour rien d'autre** (avec
// `bucketPairFeasibleMin` et `comboAFeasible` ci-dessous) : trois mots-clés,
// zéro logique déplacée. Sans elles, un observateur extérieur ne peut pas
// dire à quel étage la paire de compartiments d'un build cible a été coupée —
// il ne peut que constater que le build est absent, et « paire structurellement
// infaisable » devient indistinguable de « test conjoint échoué ». Les
// retaper côté harnais ferait mesurer la COPIE, ce qui est exactement
// ce que la discipline « fidélité des scripts de
// diagnostic » interdit. ⚠️ Ces trois prédicats sont déjà partagés à l'identique par
// `pairBuckets` et `totalPairCount`, dont l'égalité stricte est vérifiée par
// `rune-optim-differential.test.ts` : les exporter n'ajoute aucun chemin.
export function satisfiesSets(
  countsA: number[],
  jokersA: number,
  countsB: number[],
  jokersB: number,
  distinctKeys: string[],
  requirement: BuildRequirement
): boolean {
  // « Interdire les broken sets » : EXACT ici, pas optimiste — sous ce
  // réglage, `distinctKeys` compte TOUS les sets du pool filtré
  // (`clesDesCompartiments`), donc les comptes des deux compartiments
  // décrivent entièrement les sets des six runes.
  if (requirement.sansBroken && !sansPieceBroken(distinctKeys, (i) => countsA[i] + countsB[i], jokersA + jokersB)) return false;
  if (requirement.sets.length === 0) return true;
  const synthetic: string[] = [];
  for (let i = 0; i < distinctKeys.length; i++) {
    const n = countsA[i] + countsB[i];
    for (let j = 0; j < n; j++) synthetic.push(distinctKeys[i]);
  }
  for (let j = 0; j < jokersA + jokersB; j++) synthetic.push('intangible');
  return missingSets(requirement.sets, activeSets(synthetic)).length === 0;
}

// Taille RÉELLE de l'espace de recherche une fois les deux moitiés
// construites — le nombre de paires (comboA, comboB) qu'il faudrait visiter
// pour l'épuiser, PAS l'estimation brute affichée avant la recherche
// (`estimateSearchSpace`, un simple produit des tailles de pool par
// emplacement, calculée AVANT le meet-in-the-middle). Ne compte QUE les
// paires de compartiments structurellement compatibles (même filtre bon
// marché qu'au tout début de la boucle d'appariement, voir `pairBuckets` :
// au plus un joker à eux deux, et le combo de sets demandé atteignable) —
// une paire de compartiments incompatible ne contribue jamais une seule
// paire de combos au total, aussi grands soient ses deux compartiments.
// ⚠️ **Ce paragraphe décrivait une borne SUPÉRIEURE** (« ce que l'algorithme
// visiterait AU PIRE ») — c'était vrai avant que `pairFeasibleMin` puis
// `comboAOk` n'y soient ajoutés. Depuis, le compte est EXACT : voir le
// commentaire de `totalPairCount` lui-même, plus bas, et le test différentiel
// (`rune-optim-differential.test.ts`) qui vérifie l'égalité stricte avec les
// paires réellement explorées. C'est cette exactitude qui a permis de
// supprimer le budget de nœuds.
// Borne optimiste (sûre) pour les MINIMUMS, à partir des bornes de deux
// compartiments — factorisée pour être réutilisée à l'IDENTIQUE par
// `pairBuckets` (élagage réel pendant l'appariement) ET `totalPairCount`
// (estimation de la taille de l'espace, voir plus bas) : les deux doivent
// appliquer EXACTEMENT le même filtre, sous peine de désaccord entre ce qui
// est annoncé et ce qui est réellement visité.
// ⚠️ EXPORTÉE pour le harnais — voir `satisfiesSets` ci-dessus.
export function bucketPairFeasibleMin(
  bA: { maxPct: Record<string, number>; maxFlat: Record<string, number> },
  bB: { maxPct: Record<string, number>; maxFlat: Record<string, number> },
  minEntries: { k: StatKey; min: number }[],
  guaranteedMin: { pct: Record<string, number>; flat: Record<string, number> },
  // ⚠️ Cette fonction ne vérifie QUE des minimums — d'où `relPctMax` et
  // `artFlatMax` seuls, sans pendant pessimiste : il n'y a aucune branche
  // maximum à servir ici.
  relPctMax: Record<string, number>,
  artFlatMax: Record<string, number>,
  totalOf: (k: StatKey, pct: number, flat: number) => number
): boolean {
  for (const { k, min } of minEntries) {
    const optPct = (bA.maxPct[k] ?? 0) + (bB.maxPct[k] ?? 0) + (guaranteedMin.pct[k] ?? 0) + (relPctMax[k] ?? 0);
    const optFlat = (bA.maxFlat[k] ?? 0) + (bB.maxFlat[k] ?? 0) + (guaranteedMin.flat[k] ?? 0) + (artFlatMax[k] ?? 0);
    if (totalOf(k, optPct, optFlat) < min) return false;
  }
  return true;
}

// Repli rapide côté MINIMUM ET MAXIMUM pour un comboA précis, une fois
// apparié à une moitié B DONNÉE — factorisé pour être réutilisé à
// l'IDENTIQUE par `pairBuckets` (élagage réel) ET `totalPairCount`
// (estimation), même raison que `bucketPairFeasibleMin` juste au-dessus.
// MINIMUM : même comboA + le MEILLEUR cas de bB (ses bornes de compartiment)
// suffit-il encore ? MAXIMUM : comboA seul (le contexte fixe) dépasse-t-il
// déjà — un comboB ne peut jamais RETIRER, donc B n'a pas besoin d'être
// consulté ici.
// ⚠️ EXPORTÉE pour le harnais — voir `satisfiesSets` ci-dessus.
export function comboAFeasible(
  comboA: Pick<HalfCombo, 'pct' | 'flat'>,
  bB: { maxPct: Record<string, number>; maxFlat: Record<string, number> },
  minEntries: { k: StatKey; min: number }[],
  maxEntries: { k: StatKey; max: number }[],
  guaranteed: { pct: Record<string, number>; flat: Record<string, number> },
  guaranteedMin: { pct: Record<string, number>; flat: Record<string, number> },
  relPctMax: Record<string, number>,
  artFlatMax: Record<string, number>,
  totalOf: (k: StatKey, pct: number, flat: number) => number,
  // Même repli que `guaranteedMin = guaranteed` ci-dessus : voir
  // `eliminateInfeasible`.
  artFlatMin: Record<string, number> = artFlatMax,
  // Même repli, côté relique : voir `eliminateInfeasible`.
  relPctMin: Record<string, number> = relPctMax
): boolean {
  for (const { k, min } of minEntries) {
    const p = (comboA.pct[k] ?? 0) + (bB.maxPct[k] ?? 0) + (guaranteedMin.pct[k] ?? 0) + (relPctMax[k] ?? 0);
    const f = (comboA.flat[k] ?? 0) + (bB.maxFlat[k] ?? 0) + (guaranteedMin.flat[k] ?? 0) + (artFlatMax[k] ?? 0);
    if (totalOf(k, p, f) < min) return false;
  }
  for (const { k, max } of maxEntries) {
    const p = (comboA.pct[k] ?? 0) + (guaranteed.pct[k] ?? 0) + (relPctMin[k] ?? 0);
    const f = (comboA.flat[k] ?? 0) + (guaranteed.flat[k] ?? 0) + (artFlatMin[k] ?? 0);
    if (totalOf(k, p, f) > max) return false;
  }
  return true;
}

// ⚠️ Affine l'estimation pour qu'elle reste HONNÊTE, en DEUX temps.
// Ne filtrer que sur les sets/joker (bon marché, mais bien plus large que ce
// que l'algorithme visite réellement) laisse annoncer un « espace total » de
// 652M alors qu'une recherche achevée EXHAUSTIVEMENT (pas tronquée) n'en
// visite que ~87M (Sonia, deck 6 offense) : on croirait à tort qu'il reste
// ~85 % du travail. Premier temps : `pairFeasibleMin` (élimine toute une paire de
// compartiments dont même le meilleur cas combiné ne peut pas atteindre les
// minimums) — mesuré sur ce même cas réel : 652M → 638M SEULEMENT, cette
// borne au niveau BUCKET est trop optimiste pour rejeter grand-chose sur un
// pool large et varié (chaque stat atteint son maximum quelque part, même
// si aucun VRAI demi-build ne les atteint tous à la fois). Le vrai écart
// vient d'ailleurs : `comboAOk` (voir `pairBuckets`), qui élimine un comboA
// PRÉCIS (pas une borne de compartiment agrégée) — second temps, vérifié
// directement sur le cas Sonia : les deux filtres combinés donnent
// EXACTEMENT 86 818 232, identique au nombre RÉELLEMENT exploré par la
// recherche exhaustive sur ce cas. Coût : O(Σ comboA par paire de
// compartiments compatible) — jamais la boucle B, donc toujours bien moins
// cher que la recherche elle-même (143 099 comboA vérifiés sur ce cas,
// contre 86,8M paires que la vraie recherche visite).
// ⚠️ **C'est LA borne du moteur** — la seule, depuis la suppression du budget
// de nœuds. Elle vaut EXACTEMENT le nombre de paires que
// `pairBuckets` incrémente sur les mêmes compartiments : mêmes prédicats,
// dans le même ordre (joker, `satisfiesSets`, `bucketPairFeasibleMin`,
// `comboAFeasible`), et `explored` s'incrémente AVANT tout élagage
// supplémentaire (`quickOk`). ⚠️ **Cette égalité n'est pas un détail
// d'affichage** : ajouter ici un filtre absent de `pairBuckets` (ou
// l'inverse) casse le test différentiel `rune-optim-differential.test.ts`,
// qui la vérifie strictement sur 15 scénarios aléatoires. Ne jamais toucher
// à l'une des deux boucles sans l'autre.
export function totalPairCount(prepared: PreparedSearch, bucketsA: Bucket[], bucketsB: Bucket[]): number {
  const { distinctKeys, requirement, minEntries, maxEntries, guaranteed, guaranteedMin, relPctMax, relPctMin, artFlatMax, artFlatMin, totalOf } = prepared;
  let total = 0;
  for (const bA of bucketsA) {
    for (const bB of bucketsB) {
      if (bA.jokers + bB.jokers > 1) continue;
      if (!satisfiesSets(bA.counts, bA.jokers, bB.counts, bB.jokers, distinctKeys, requirement)) continue;
      if (!bucketPairFeasibleMin(bA, bB, minEntries, guaranteedMin, relPctMax, artFlatMax, totalOf)) continue;
      for (const comboA of bA.combos) {
        if (!comboAFeasible(comboA, bB, minEntries, maxEntries, guaranteed, guaranteedMin, relPctMax, artFlatMax, totalOf, artFlatMin, relPctMin)) continue;
        total += bB.combos.length;
      }
    }
  }
  return total;
}

// Pool par slot, après la SEULE contrainte de statistique principale — pas
// encore le pré-filtrage heuristique. Factorisé pour être réutilisé tel quel
// par `searchBuildsSteps` (qui y ajoute ensuite dominance + faisabilité,
// voir plus bas) et par `estimateSearchSpace`.
export function mainStatFilteredBySlot(pool: RuneDetail[], requirement: BuildRequirement): RuneDetail[][] {
  const bySlot: RuneDetail[][] = [[], [], [], [], [], []];
  for (const r of pool) {
    if (r.slot < 1 || r.slot > 6) continue;
    // ⚠️ **Verrou de rune, appliqué ICI et nulle part ailleurs** — le point
    // le plus AMONT du pipeline, traversé par TOUS les chemins (recherche
    // réelle, estimation du pool affichée avant de lancer, diagnostics de
    // faisabilité) : un seul endroit à toucher, aucun risque qu'un chemin
    // l'oublie et travaille sur un pool différent de celui annoncé.
    // Le slot verrouillé ne garde QUE la rune choisie ; tout le reste du
    // moteur (dominance, faisabilité, pré-filtrage, meet-in-the-middle)
    // continue sur un pool simplement plus petit, sans rien savoir de la
    // notion de verrou.
    const locked = requirement.lockedRunes?.[r.slot];
    if (locked != null && r.id !== locked) continue;
    const allowed = requirement.mainStats?.[r.slot as 2 | 4 | 6];
    if (allowed && allowed.length > 0 && !allowed.includes(r.main.code)) continue;
    bySlot[r.slot - 1].push(r);
  }
  return requirement.sansBroken ? sansSetsImpossibles(bySlot, requirement) : bySlot;
}

// « Interdire les broken sets » : réduction de pool SÛRE, au même point
// amont que le verrou (tous les chemins la voient). Une rune ne peut entrer
// dans un build sans pièce broken que si son set peut s'y compléter : une
// rune sans set n'a jamais d'activation ; un set hors combo de `p` pièces
// demande `p` emplacements libres (6 − coût du combo) et des runes de ce set
// sur `p` emplacements distincts, l'Intangible pouvant en tenir un. Un set
// demandé et l'Intangible restent toujours : la règle exacte se juge à
// l'appariement (`satisfiesSets`).
function sansSetsImpossibles(bySlot: RuneDetail[][], requirement: BuildRequirement): RuneDetail[][] {
  const libres = Math.max(0, MAX_SET_PIECES - setsCost(requirement.sets));
  const demandes = new Set(requirement.sets);
  const joker = bySlot.some((list) => list.some((r) => r.set === INTANGIBLE_SET)) ? 1 : 0;
  const emplacements = new Map<string, number>();
  for (const list of bySlot) {
    for (const set of new Set(list.map((r) => r.set))) emplacements.set(set, (emplacements.get(set) ?? 0) + 1);
  }
  const possible = (set: string): boolean => {
    if (!set) return false;
    if (set === INTANGIBLE_SET || demandes.has(set)) return true;
    const pieces = setPieces(set);
    return pieces <= libres && (emplacements.get(set) ?? 0) + joker >= pieces;
  };
  return bySlot.map((list) => list.filter((r) => possible(r.set)));
}

// Pool par slot, après la contrainte de statistique principale PUIS le
// pré-filtrage par pertinence — factorisé pour être réutilisé tel quel par
// `estimateSearchSpace` (l'indication du nombre de builds affichée AVANT de
// lancer la recherche, voir OptimizerSection.tsx). ⚠️ `searchBuildsSteps`
// n'appelle PLUS cette fonction : elle intercale dominance + faisabilité
// entre les deux étapes (voir plus bas) — l'estimation, elle, reste au niveau
// heuristique seul, un ordre de grandeur légèrement PLUS LARGE que ce que la
// recherche explore réellement, jamais trompeur dans le sens dangereux.
function buildFilteredBySlot(
  pool: RuneDetail[],
  requirement: BuildRequirement,
  base: BaseStats,
  slotCap: number,
  objective?: Objective,
  objectiveStats?: StatKey[]
): RuneDetail[][] {
  const bySlot = mainStatFilteredBySlot(pool, requirement);
  return bySlot.map((list) => filterSlot(list, requirement, base, slotCap, slotCap, objective, objectiveStats));
}

// Estimation, AVANT de lancer la recherche, du nombre de combinaisons brutes
// que le pré-filtrage laisse en jeu — un ordre de grandeur, pas le nombre
// réellement exploré (le meet-in-the-middle n'énumère jamais ce produit en
// entier, voir l'en-tête du fichier), mais un repère utile pour savoir si les
// critères actuels sont trop larges ou trop stricts avant d'attendre un
// résultat.
export function estimateSearchSpace(
  pool: RuneDetail[],
  requirement: BuildRequirement,
  base: BaseStats,
  slotCap: number,
  objective?: Objective,
  objectiveStats?: StatKey[]
): { perSlot: number[]; product: number } {
  const filtered = buildFilteredBySlot(pool, requirement, base, slotCap, objective, objectiveStats);
  const perSlot = filtered.map((l) => l.length);
  const product = perSlot.reduce((a, b) => a * b, 1);
  return { perSlot, product };
}

// ⚠️ **VOLONTAIREMENT PAS AFFICHÉE À L'ÉCRAN** — mesurée
// (`scripts/pair-bound-diag.ts`) sur les 7 cas réels connus avant d'être
// branchée dans l'UI, comme toute constante de ce moteur : l'écart à
// `totalPairCount` va de ×6 (le cas le plus serré) à **×300 000 000** (Ciri,
// une recherche à conditions très précises — 784 paires réellement
// explorées, borne à 236 milliards). Le majorant est structurellement
// dominé par `bucketCap × nombre de tas`, une quantité qui ignore la RARETÉ
// réelle des runes dans le pool — justement ce qui rend une recherche
// serrée rapide en pratique. Utile comme brique interne prouvée (garde-fou
// testé, réutilisable si le calcul est affiné un jour), pas comme chiffre
// affiché : annoncer « au pire » un nombre couramment 100 à 100 000 000×
// trop grand tromperait l'utilisateur plus qu'il ne l'informerait.
//
// Borne SUPÉRIEURE (majorant) du nombre de paires (comboA, comboB) qu'une
// recherche pourrait examiner à l'appariement — calculable AVANT
// `buildBuckets`, contrairement à `totalPairCount` qui a besoin des
// compartiments déjà construits (voir son commentaire, plus haut dans ce
// fichier) : c'est précisément la raison d'être de cette fonction, savoir
// « au pire, combien ? » sans payer le coût de la construction elle-même.
// ⚠️ Un MAJORANT, pas une estimation : suppose que CHAQUE compartiment
// théoriquement atteignable est rempli à ras bord (`bucketCap` × le nombre
// de tas parallèles par compartiment — voir `buildBuckets`, `genericCap`/
// `perOtherSliceCap` : un générique, un combiné si des minimums sont posés,
// un par `retentionKey`), et ignore tout élagage de faisabilité par les
// stats (`bucketPairFeasibleMin`/`comboAFeasible`, voir `pairBuckets`) — SEULE
// la compatibilité de sets (`satisfiesSets`, la MÊME fonction que
// `pairBuckets`, jamais une réimplémentation qui pourrait diverger) filtre
// les paires de clés de compartiment. Ignorer ces élagages ne peut que faire
// GRANDIR la borne, jamais la réduire sous la vraie valeur — c'est ce qui en
// fait un majorant sûr, vérifié par test différentiel contre `totalPairCount`
// sur des recherches réelles (voir tests/rune-optim.test.ts).
// ⚠️ Peut être TRÈS au-dessus de la réalité (attendu, pas un bug à
// resserrer) : `bucketCap` est lui-même une valeur de sécurité rarement
// atteinte en usage courant — voir docs/03-developpeur/optimizer/
// § Pré-filtrage heuristique et compartiments. Le nombre affiché à l'écran doit rester lisible comme
// « au pire », pas comme une prédiction.
export function estimatePairBound(
  requirement: BuildRequirement,
  slotFilterCap: number,
  objective?: Objective,
  objectiveStats?: StatKey[]
): number {
  const bucketCap = bucketCapFor(slotFilterCap);
  const minKeys = ALL_STAT_KEYS.filter((k) => (requirement.minStats[k] ?? 0) > 0);
  const retentionKeys = Array.from(new Set<StatKey>([...minKeys, ...objectiveKeysOf(objective, objectiveStats)]));
  const numHeaps = 1 + (minKeys.length > 0 ? 1 : 0) + retentionKeys.length;
  const maxPerBucket = bucketCap * numHeaps;

  // Toutes les clés de compartiment THÉORIQUEMENT atteignables par une
  // moitié de 3 emplacements — un compte de pièces par set demandé (0 à 3)
  // plus un joker (0 ou 1), sous la seule contrainte physique (au plus 3
  // pièces au total) — indépendant du pool réel, donc calculable sans lui,
  // et bon marché (au plus quelques dizaines de clés en pratique : le
  // nombre de sets DISTINCTS demandés dépasse rarement 2 ou 3).
  const distinctKeys = Array.from(new Set(requirement.sets));
  const keys: { counts: number[]; jokers: number }[] = [];
  const counts: number[] = [];
  function enumerate(idx: number, remaining: number): void {
    if (idx === distinctKeys.length) {
      for (const jokers of [0, 1]) {
        if (jokers <= remaining) keys.push({ counts: [...counts], jokers });
      }
      return;
    }
    for (let c = 0; c <= Math.min(3, remaining); c++) {
      counts.push(c);
      enumerate(idx + 1, remaining - c);
      counts.pop();
    }
  }
  enumerate(0, 3);

  let compatiblePairs = 0;
  for (const a of keys) {
    for (const b of keys) {
      if (a.jokers + b.jokers > 1) continue;
      if (!satisfiesSets(a.counts, a.jokers, b.counts, b.jokers, distinctKeys, requirement)) continue;
      compatiblePairs++;
    }
  }

  return compatiblePairs * maxPerBucket * maxPerBucket;
}

// Regroupe ce que `diagnoseFeasibility`, `rankBlockingConditions` ET
// `searchBuildsSteps` calculent CHACUN à partir de `minStats`/`maxStats` —
// factorisé ici pour ne pas le tripler. ⚠️ Dépend AUSSI de `pool`
// (pour `guaranteedMin`, voir `additionalSetActivationHeadroom`) — seul
// `pool` lui-même reste traité à part par chaque appelant, sur SA propre
// étape du pipeline (pré-filtrage par emplacement, dominance, etc.).
interface MinMaxContext {
  minEntries: { k: StatKey; min: number }[];
  maxEntries: { k: StatKey; max: number }[];
  constrainedKeys: StatKey[];
  maxKeys: Set<StatKey>;
  guaranteed: { pct: Record<string, number>; flat: Record<string, number> };
  // Réservé aux vérifications de MINIMUM — `guaranteed` + le bonus qu'un set
  // NON demandé, OU DÉJÀ demandé mais activable PLUS de fois que le minimum,
  // pourrait apporter (voir `additionalSetActivationHeadroom`), + les points
  // RES/PRE que des auras Tolerance/Accuracy propres pourraient apporter,
  // toggle actif (`auraResPreHeadroom`). Ne JAMAIS utiliser pour un
  // maximum : voir leurs commentaires.
  guaranteedMin: { pct: Record<string, number>; flat: Record<string, number> };
  /**
   * Apport d'artéfact retenu pour les vérifications de MINIMUM — le meilleur
   * atteignable parmi les paires autorisées (`bornesArtefacts`, artifactOptim).
   *
   * ⚠️ **Ne JAMAIS l'utiliser pour un maximum**, exactement comme
   * `guaranteedMin` : une borne optimiste employée du mauvais côté écarterait
   * des builds valides. Le pendant pessimiste est `artFlatMin`.
   */
  artFlatMax: Record<string, number>;
  // Apport d'artéfact INCOMPRESSIBLE — pour les vérifications de MAXIMUM.
  // `0` dès que l'emplacement vide est candidat.
  artFlatMin: Record<string, number>;
  /**
   * Les apports plats RÉELLEMENT atteignables par une paire (`bornesArtefacts`).
   *
   * ⚠️ **Le test conjoint EXACT**, à n'utiliser qu'à la validation finale —
   * une fois par candidat RETENU, jamais dans les pré-filtres qui tournent des
   * milliards de fois. `artFlatMax` y reste la bonne réponse : large, donc
   * admissible, et à coût constant.
   *
   * Vide → aucun test conjoint, on retombe sur la paire figée.
   */
  artPossibles: Record<string, number>[];
  /**
   * L'apport de la paire FIGÉE — celle avec laquelle `computeStats` calcule les
   * stats d'un candidat.
   *
   * ⚠️ Sert à retrouver les stats de N'IMPORTE QUELLE autre paire sans second
   * `computeStats` : l'apport d'un artéfact est PLAT, donc ajouté après le
   * calcul des pourcentages. `total − figée[k] + autre[k]` est exact.
   */
  artFlatFige: Record<string, number>;
  /**
   * Le pourcentage de relique qui entre dans les vérifications de MINIMUM —
   * fondu dans le `pct` que `totalOf` arrondit (`ceil(B × (R + L) / 100)`),
   * jamais un `ceil` séparé.
   *
   * Relique portée (mode `off`/`equipped`, ou sans contexte) : son propre
   * pourcentage, des deux côtés — le comportement d'avant. Mode `recherche` :
   * la MEILLEURE principale éligible de chaque statistique
   * (`relicContext.bornes.max`, PV/ATQ/DEF indépendantes — permissif, jamais
   * un faux négatif : `ceil` est monotone, donc `L ≤ Lmax` ⇒
   * `ceil(B×(R+L)/100) ≤ ceil(B×(R+Lmax)/100)`).
   *
   * ⚠️ **Ne JAMAIS l'utiliser pour un maximum** — même dissymétrie que
   * `guaranteedMin`/`artFlatMax` : le pendant est `relPctMin`.
   */
  relPctMax: Record<string, number>;
  /**
   * Le pourcentage de relique qui entre dans les vérifications de MAXIMUM.
   * Mode `recherche` : `relicContext.bornes.min` — la PLUS PETITE principale
   * éligible sur la statistique FORCÉE, `0` partout ailleurs (la relique peut
   * être sur une autre statistique). Minorant sûr : `L ≥ Lmin` ⇒
   * `ceil(B×(R+L)/100) ≥ ceil(B×(R+Lmin)/100)`.
   */
  relPctMin: Record<string, number>;
  // Vrai ssi `relicContext.mode === 'recherche'` : les bornes ci-dessus sont
  // RELÂCHÉES (préparation, `quickOk`, sauts du noyau) et la validation
  // finale juge les reliques représentatives une à une (`pairBuckets`).
  relicRelache: boolean;
  /**
   * Mode `recherche` : les reliques REPRÉSENTATIVES des éligibles
   * (`reliquesRepresentatives`, relicOptim.ts), que le test conjoint de la
   * validation essaie une à une (`fichesDuTestConjoint`). `[]` hors mode
   * `recherche`. Les bornes par stat restent pour la préparation, `quickOk`
   * et les sauts.
   */
  reliquesRepresentatives: RelicDetail[];
  totalOf: (k: StatKey, pct: number, flat: number) => number;
}

function deriveMinMaxContext(
  base: BaseStats,
  artifacts: ArtifactDetail[],
  relic: RelicDetail | undefined,
  requirement: BuildRequirement,
  pool: RuneDetail[],
  // Les deux bornes calculées sur l'INVENTAIRE d'artéfacts
  // (`bornesArtefacts`, artifactOptim.ts). Absentes → repli sur l'apport de la
  // paire représentative des DEUX côtés, c'est-à-dire le comportement d'avant
  // la dissymétrie. Ce repli est SÛR mais pas juste : il fige le choix
  // d'artéfact avant la recherche (voir docs/03-developpeur/optimizer/
  // § Bornes d'apport pendant la recherche). Il n'existe que pour les scripts de diagnostic sans inventaire.
  artifactBounds?: SearchParams['artifactBounds'],
  // Le contexte relique. Absent ou `mode` ≠ `'recherche'` : la
  // relique PORTÉE fait les deux bornes, comme avant. Mode `recherche` : ses
  // bornes remplacent le pourcentage de `relic` — remplacement, jamais cumul.
  relicContext?: RelicContext
): MinMaxContext {
  const minEntries = ALL_STAT_KEYS
    .map((k) => ({ k, min: requirement.minStats[k] }))
    .filter((e): e is { k: StatKey; min: number } => e.min != null && e.min > 0);
  const maxEntries = ALL_STAT_KEYS
    .map((k) => ({ k, max: requirement.maxStats?.[k] }))
    .filter((e): e is { k: StatKey; max: number } => e.max != null && e.max > 0);
  const constrainedKeys = Array.from(new Set([...minEntries.map((e) => e.k), ...maxEntries.map((e) => e.k)]));
  const maxKeys = new Set(maxEntries.map((e) => e.k));
  const guaranteed = guaranteedSetBonus(requirement, base);
  const guaranteedMin = mergeBonus(
    mergeBonus(guaranteed, additionalSetActivationHeadroom(pool, requirement, base)),
    auraResPreHeadroom(pool, requirement)
  );
  // ⚠️ L'apport de la paire REPRÉSENTATIVE ne vaut plus que comme repli. Elle
  // est choisie pour son SCORE, pas pour sa capacité à franchir les
  // conditions : s'en servir comme borne de faisabilité décide avant la
  // recherche quels builds sont seulement possibles (§12).
  const figee = artifactFlatBonus(artifacts);
  const artFlatMax = artifactBounds?.max ?? figee;
  const artFlatMin = artifactBounds?.min ?? figee;
  const artPossibles = artifactBounds?.possibles ?? [];
  const relicRelache = relicContext?.mode === 'recherche';
  // Hors mode recherche : la relique portée, des deux côtés — le vecteur
  // d'avant. En mode recherche : `bornes.max` côté minimum, `bornes.min` côté
  // maximum, et `relic` n'est PAS lu (sinon l'équipée s'additionnerait à la
  // candidate).
  // ⚠️ Calculé SEULEMENT hors mode recherche : en mode recherche, `relPctMax`/`relPctMin`
  // valent `relicContext.bornes`, cet appel restait inutilisé.
  const relPctFige = relicRelache ? undefined : relicPctBonus(relic);
  const relPctMax: Record<string, number> = relicRelache ? { ...relicContext!.bornes.max } : relPctFige!;
  const relPctMin: Record<string, number> = relicRelache ? { ...relicContext!.bornes.min } : relPctFige!;
  const baseRec = base as unknown as Record<string, number>;
  const estPct = (k: StatKey) => k === 'hp' || k === 'atk' || k === 'def';
  // ⚠️ Bornes, élagages et diagnostics amont : `totalOf` n'ajoute que la part
  // externe (six runes inconnues ici). Pour un maximum, c'est un minorant
  // sûr ; pour un minimum, le potentiel d'aura propre arrive par le `flat`
  // de `guaranteedMin` (`auraResPreHeadroom`), jamais par `totalOf`.
  function totalOf(k: StatKey, pct: number, flat: number): number {
    const b = baseRec[k] ?? 0;
    return totalCondition(estPct(k) ? b + Math.ceil((b * pct) / 100) + flat : b + flat, k, requirement, AUCUNE_AURA_PROPRE);
  }
  const representatives = relicRelache ? reliquesRepresentatives(relicContext!.eligibles, requirement) : [];
  return {
    minEntries, maxEntries, constrainedKeys, maxKeys, guaranteed, guaranteedMin,
    artFlatMax, artFlatMin, artPossibles, artFlatFige: figee,
    relPctMax, relPctMin, relicRelache, reliquesRepresentatives: representatives, totalOf,
  };
}

// Verdict de faisabilité, PAR STAT PRISE ISOLÉMENT — pour une condition (min
// ou max), calcule le meilleur cas STRICTEMENT ATTEIGNABLE avec le pool
// réellement possédé (même borne que `computeSlotMaxBounds`/
// `eliminateInfeasible`, ici agrégée sur les 6 emplacements plutôt
// qu'appliquée rune par rune), et compare au seuil demandé.
export interface StatFeasibility {
  key: StatKey;
  kind: 'min' | 'max';
  requested: number;
  // Minimum : meilleur TOTAL atteignable (plafond). Maximum : plancher
  // INCOMPRESSIBLE, atteignable même en choisissant des runes qui
  // n'apportent RIEN à cette stat (les runes ne peuvent jamais RETIRER).
  bound: number;
  // `true` = rien ne prouve que ce soit impossible en isolant CETTE stat
  // (n'importe pas dire qu'un build existe : les autres contraintes, prises
  // ensemble, peuvent encore être infaisables — voir le commentaire de
  // `diagnoseFeasibility`). `false` = preuve mathématique d'impossibilité,
  // aucune recherche ne pourra jamais satisfaire cette condition seule.
  satisfiable: boolean;
}

// ⚠️ Prouve une IMPOSSIBILITÉ, ne prouve JAMAIS une possibilité — dissymétrie
// volontaire. Chaque borne est calculée en ISOLANT sa propre stat (le
// meilleur emplacement par slot pour CETTE stat, potentiellement une rune
// DIFFÉRENTE de celle qui serait la meilleure pour une autre stat en même
// temps) : si le seuil demandé dépasse cette borne optimiste, AUCUNE
// combinaison de 6 runes ne peut jamais l'atteindre — une preuve, pas une
// heuristique (même raisonnement que `eliminateInfeasible`, qui l'applique
// déjà rune par rune ; ici agrégé pour un diagnostic lisible). Mais
// l'inverse n'est PAS garanti : `satisfiable=true` sur CHAQUE stat prise
// isolément ne prouve pas qu'un build satisfaisant TOUTES à la fois existe
// — c'est exactement le piège documenté dans docs/03-developpeur/optimizer/
// § Preuve d'impossibilité par stat isolée (« l'aiguille dans une botte de
// foin » du deck 10 Lushen) : chaque
// contrainte était individuellement large, leur CONJONCTION était rare.
// Sert de premier palier de diagnostic quand une recherche ne trouve rien
// (voir OptimizerSection.tsx) : gratuit (une passe O(pool), pas une
// recherche), et permet de distinguer au moins UN cas sans ambiguïté —
// « cette stat précise est mathématiquement hors de portée » — du reste,
// où l'absence de résultat peut venir de la conjonction des contraintes ou
// d'une troncature heuristique (`filterSlot`/`buildBuckets`), indiscernables
// sans recherche complète.
export function diagnoseFeasibility(params: SearchParams): StatFeasibility[] {
  const { base, artifacts, relic, pool, requirement } = params;
  const ctx = deriveMinMaxContext(base, artifacts, relic, requirement, pool, params.artifactBounds, params.relicContext);
  if (ctx.minEntries.length === 0 && ctx.maxEntries.length === 0) return [];

  const bySlot = mainStatFilteredBySlot(pool, requirement);
  const slotMax = computeSlotMaxBounds(bySlot, ctx.constrainedKeys);

  const out: StatFeasibility[] = [];
  for (const { k, min } of ctx.minEntries) {
    const bestPct = slotMax.reduce((s, b) => s + (b[k]?.pct ?? 0), 0) + (ctx.guaranteedMin.pct[k] ?? 0) + (ctx.relPctMax[k] ?? 0);
    const bestFlat = slotMax.reduce((s, b) => s + (b[k]?.flat ?? 0), 0) + (ctx.guaranteedMin.flat[k] ?? 0) + (ctx.artFlatMax[k] ?? 0);
    const bound = ctx.totalOf(k, bestPct, bestFlat);
    out.push({ key: k, kind: 'min', requested: min, bound, satisfiable: bound >= min });
  }
  for (const { k, max } of ctx.maxEntries) {
    // Plancher incompressible : AUCUNE rune ne contribue à cette stat (le
    // pire cas le plus favorable pour un maximum) — base, bonus de set
    // garanti, artéfacts et relique restent, eux, incontournables.
    const floorPct = (ctx.guaranteed.pct[k] ?? 0) + (ctx.relPctMin[k] ?? 0);
    const floorFlat = (ctx.guaranteed.flat[k] ?? 0) + (ctx.artFlatMin[k] ?? 0);
    const bound = ctx.totalOf(k, floorPct, floorFlat);
    out.push({ key: k, kind: 'max', requested: max, bound, satisfiable: bound <= max });
  }
  return out;
}

// Palier 2 du diagnostic (voir `diagnoseFeasibility` pour le palier 1,
// gratuit mais limité à une preuve d'impossibilité PAR STAT ISOLÉE) : quand
// AUCUNE stat n'est individuellement hors de portée mais que la recherche
// trouve quand même 0 résultat, cherche, pour chaque condition posée, DE
// COMBIEN la desserrer suffit à faire grandir le pool le plus restreint —
// un indice, pas une preuve (voir plus bas). ⚠️ **Jamais une recherche
// complète** — proposé par un avis externe comme « retirer une condition et
// recompter » ; retenu sous cette forme précise pour rester bon marché : on
// ne relance QUE le pré-filtrage SÛR (`mainStatFilteredBySlot` →
// `pruneDominated` → `eliminateInfeasible`), jamais
// `filterSlot`/`buildBuckets`/l'appariement (le vrai coût combinatoire) —
// coût O(N × log(plage) × pool), N = nombre de conditions posées, jamais
// O(pool³). Un ordre de grandeur de plus que la version binaire d'origine
// (qui ne relançait le pré-filtrage qu'une fois par condition — voir docs/03-developpeur/optimizer/
// § Conditions bloquantes du pré-filtrage sûr), mais reste sans commune mesure avec une recherche complète
// — d'où le réglage dédié dans l'écran (« Options avancées ») pour le
// rendre optionnel plutôt que systématique.
// ⚠️ **Un INDICE, pas une preuve** : contrairement à `diagnoseFeasibility`,
// ce palier ne s'appuie que sur le pré-filtrage SÛR, pas sur une recherche —
// un seuil qui libère peu de candidats ICI peut quand même être, une fois
// combiné aux autres via `filterSlot`/`buildBuckets`, différent en pratique
// (ou l'inverse). Un signal utile pour orienter où desserrer en premier, pas
// un verdict définitif.
export interface BlockingConditionImpact {
  key: StatKey;
  kind: 'min' | 'max';
  requested: number;
  /**
   * Nouveau seuil (minimum abaissé, ou maximum relevé) à partir duquel le
   * pool le plus restreint dépasse `baselineMinSlot` — TOUTES les AUTRES
   * conditions posées restent à leur valeur actuelle. `null` : même desserré
   * jusqu'à l'extrême praticable (0 pour un minimum ; le plus grand total
   * atteignable pour cette stat, pour un maximum — voir `achievableCeiling`
   * plus bas), le pool le plus restreint ne dépasse jamais `baselineMinSlot`
   * — cette condition n'est déjà pas la responsable, seule.
   */
  threshold: number | null;
  /**
   * `requested - threshold` (minimum) ou `threshold - requested` (maximum)
   * — DE COMBIEN desserrer, dans l'unité de la stat. `null` ssi `threshold`
   * l'est.
   */
  delta: number | null;
  // Taille du pool le plus restreint À `threshold`. `null` ssi `threshold`
  // l'est.
  poolMinSlotAtThreshold: number | null;
}
export interface BlockingConditionsDiagnosis {
  // Même mesure, avec TOUTES les conditions actuellement posées — le repère
  // auquel chaque `poolMinSlotAtThreshold` doit être comparé.
  baselineMinSlot: number;
  // Triés par DESSERRAGE croissant (`delta`) — la condition la MOINS
  // coûteuse à desserrer apparaît en premier. Les conditions sans gain
  // (`delta: null`) sont reléguées en fin de liste.
  impacts: BlockingConditionImpact[];
}
// Taille du pool le plus restreint (le minimum des 6 tailles de slot) après
// pré-filtrage SÛR (`mainStatFilteredBySlot` → `pruneDominated` →
// `eliminateInfeasible`) pour UNE `requirement` donnée — jamais
// `filterSlot`/`buildBuckets`/l'appariement. Factorisée hors de
// `rankBlockingConditions` pour être réutilisée telle quelle par ses tests
// (oracle de balayage exhaustif contre lequel la dichotomie est vérifiée,
// voir tests/rune-optim.test.ts) — jamais une seconde implémentation qui
// pourrait diverger.
export function poolMinSlotSafe(
  base: BaseStats,
  artifacts: ArtifactDetail[],
  relic: RelicDetail | undefined,
  pool: RuneDetail[],
  requirement: BuildRequirement,
  artifactBounds?: SearchParams['artifactBounds'],
  // Même borne relique que la recherche — les trois consommateurs
  // reçoivent le même contexte, sinon le diagnostic prouverait une
  // impossibilité sur une borne plus étroite que celle qui a élagué.
  relicContext?: RelicContext
): number {
  const ctx = deriveMinMaxContext(base, artifacts, relic, requirement, pool, artifactBounds, relicContext);
  let bySlot = mainStatFilteredBySlot(pool, requirement);
  const dominance = contexteDominance(requirement, bySlot.flat());
  bySlot = bySlot.map((list) => pruneDominated(list, ctx.maxKeys, dominance));
  bySlot = eliminateInfeasible(
    bySlot,
    ctx.minEntries,
    ctx.maxEntries,
    ctx.constrainedKeys,
    ctx.guaranteed,
    ctx.artFlatMax,
    ctx.relPctMax,
    ctx.totalOf,
    ctx.guaranteedMin,
    ctx.artFlatMin,
    ctx.relPctMin
  );
  return Math.min(...bySlot.map((l) => l.length));
}

export function rankBlockingConditions(params: SearchParams): BlockingConditionsDiagnosis {
  const { base, artifacts, relic, pool, requirement } = params;
  const ctx = deriveMinMaxContext(base, artifacts, relic, requirement, pool, params.artifactBounds, params.relicContext);
  if (ctx.minEntries.length === 0 && ctx.maxEntries.length === 0) return { baselineMinSlot: 0, impacts: [] };

  function poolMinSlot(req: BuildRequirement): number {
    return poolMinSlotSafe(base, artifacts, relic, pool, req, params.artifactBounds, params.relicContext);
  }

  // Borne pour la recherche côté MAXIMUM : le plus grand total qu'un pool
  // puisse jamais atteindre pour cette stat (même formule que le `bound`
  // minimum de `diagnoseFeasibility` — le meilleur pct/flat par slot,
  // agrégé sur les 6 emplacements, + bonus de set garanti + artéfacts +
  // relique). Au-delà, un maximum n'écarte plus AUCUNE rune du pool
  // (`eliminateInfeasible` compare le pire cas d'UNE rune, toujours ≤ cette
  // somme optimiste sur SIX) : desserrer plus loin ne peut rien changer.
  // ⚠️ Calculée sur `mainStatFilteredBySlot(pool, requirement)` seul — ne
  // dépend QUE de `mainStats`/`lockedRunes` (jamais de `minStats`/
  // `maxStats`), donc valable pour TOUTE valeur de seuil essayée plus bas :
  // calculée une seule fois, hors boucle.
  const fullBySlot = mainStatFilteredBySlot(pool, requirement);
  const fullSlotMax = computeSlotMaxBounds(fullBySlot, ctx.constrainedKeys);
  function achievableCeiling(k: StatKey): number {
    const bestPct = fullSlotMax.reduce((s, b) => s + (b[k]?.pct ?? 0), 0) + (ctx.guaranteedMin.pct[k] ?? 0) + (ctx.relPctMax[k] ?? 0);
    const bestFlat = fullSlotMax.reduce((s, b) => s + (b[k]?.flat ?? 0), 0) + (ctx.guaranteedMin.flat[k] ?? 0) + (ctx.artFlatMax[k] ?? 0);
    return ctx.totalOf(k, bestPct, bestFlat);
  }

  // Dichotomie générique : `predicate(delta)` est FAUX puis VRAI à mesure
  // que `delta` grandit (monotonicité vérifiée par test différentiel — voir
  // tests/rune-optim.test.ts — jamais supposée ici). Retourne le plus petit
  // `delta` dans `[1, maxDelta]` qui satisfait `predicate`, en s'appuyant
  // sur `predicate(maxDelta)` déjà connu vrai par l'appelant.
  function smallestDelta(maxDelta: number, predicate: (delta: number) => boolean): number {
    let lo = 1;
    let hi = maxDelta;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (predicate(mid)) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  const baselineMinSlot = poolMinSlot(requirement);
  const impacts: BlockingConditionImpact[] = [];
  const NO_GAIN = { threshold: null, delta: null, poolMinSlotAtThreshold: null } as const;

  for (const { k, min } of ctx.minEntries) {
    const poolAtZero = poolMinSlot({ ...requirement, minStats: { ...requirement.minStats, [k]: 0 } });
    if (poolAtZero <= baselineMinSlot) {
      impacts.push({ key: k, kind: 'min', requested: min, ...NO_GAIN });
      continue;
    }
    const delta = smallestDelta(
      min,
      (d) => poolMinSlot({ ...requirement, minStats: { ...requirement.minStats, [k]: min - d } }) > baselineMinSlot
    );
    const threshold = min - delta;
    const poolMinSlotAtThreshold = threshold === 0 ? poolAtZero : poolMinSlot({ ...requirement, minStats: { ...requirement.minStats, [k]: threshold } });
    impacts.push({ key: k, kind: 'min', requested: min, threshold, delta, poolMinSlotAtThreshold });
  }
  for (const { k, max } of ctx.maxEntries) {
    const ceiling = Math.ceil(achievableCeiling(k));
    if (ceiling <= max) {
      impacts.push({ key: k, kind: 'max', requested: max, ...NO_GAIN });
      continue;
    }
    const maxDelta = ceiling - max;
    const poolAtCeiling = poolMinSlot({ ...requirement, maxStats: { ...requirement.maxStats, [k]: ceiling } });
    if (poolAtCeiling <= baselineMinSlot) {
      impacts.push({ key: k, kind: 'max', requested: max, ...NO_GAIN });
      continue;
    }
    const delta = smallestDelta(
      maxDelta,
      (d) => poolMinSlot({ ...requirement, maxStats: { ...requirement.maxStats, [k]: max + d } }) > baselineMinSlot
    );
    const threshold = max + delta;
    const poolMinSlotAtThreshold = threshold === ceiling ? poolAtCeiling : poolMinSlot({ ...requirement, maxStats: { ...requirement.maxStats, [k]: threshold } });
    impacts.push({ key: k, kind: 'max', requested: max, threshold, delta, poolMinSlotAtThreshold });
  }

  impacts.sort((a, b) => {
    if (a.delta == null && b.delta == null) return 0;
    if (a.delta == null) return 1;
    if (b.delta == null) return -1;
    return a.delta - b.delta;
  });
  return { baselineMinSlot, impacts };
}

/* --------------------------------------------------------------------------
 * Recherche
 * ----------------------------------------------------------------------- */

// Étape intermédiaire : ce qu'on a trouvé JUSQU'ICI, pas encore le résultat
// final (`truncated` n'a pas de sens tant que la recherche n'est pas arrêtée
// — voir SearchResult). Sert à l'arrêt manuel (bouton « Arrêter ») : on
// ressort ce dernier point de passage, converti en résultat définitif.
// ⚠️ Deux PHASES distinctes, pas une seule forme : la construction des
// compartiments (`buildBucketsSteps`, avant même de savoir combien de paires
// il y aura à explorer) peut à elle seule prendre de quelques secondes à
// ~1 minute sur un compte réel avec beaucoup de conditions à la fois (voir
// docs/03-developpeur/optimizer/
// § Construction des moitiés) — sans un point de passage PENDANT cette phase, l'utilisateur
// n'avait aucune information et le bouton Arrêter ne réagissait pas avant la
// toute première paire évaluée. `phase: 'pairing'` est l'ancien
// comportement (inchangé) ; `phase: 'building'` est nouveau.
export interface BuildingProgress {
  phase: 'building';
  half: 'A' | 'B';
  scanned: number;
  total: number;
}
export interface PairingProgress<C = BuildCandidate[]> {
  phase: 'pairing';
  candidates: C;
  explored: number;
  // Snapshot du near-miss ACCUMULÉ jusqu'à ce point — voir `SearchResult`
  // pour la sémantique exacte. Porté ici, pas seulement sur le résultat
  // final, pour qu'un arrêt manuel EN COURS D'APPARIEMENT (`drivePairing`,
  // `isStopped()`) puisse le récupérer plutôt que le perdre — voir
  // docs/03-developpeur/optimizer/
  // § Types et transport du quasi-succès.
  nearMissByCondition: { key: StatKey; kind: 'min' | 'max'; miss: NearMiss }[];
  globalNearMiss: NearMiss | null;
}
export type SearchProgress = BuildingProgress | PairingProgress;

// Fréquence des points de passage (`yield`) : assez souvent pour qu'un temps
// limite ou un arrêt manuel réagissent vite (quelques centaines de ms au
// pire, voir scripts/benchmark-optim.ts), assez rare pour ne pas payer le
// coût d'un `yield` de générateur à chaque paire évaluée.
// ⚠️ Exportée : c'est la granularité à laquelle un appelant qui pilote
// `pairBuckets` pas à pas peut agir (arrêt coopératif, message de
// progression, coupure propre à un script de mesure) — aucun de ces
// comportements ne peut réagir plus finement qu'un point de passage.
export const CHECKPOINT_EVERY = 500;

// ⚠️ **`NodeBudget`/`maybeEscalateNodeBudget`/`ESCALATION_FACTOR` ont été
// SUPPRIMÉS ici**. Résumé,
// pour qui viendrait les chercher : le budget de paires était doublé dès
// qu'on l'approchait, tant qu'il restait du temps et pas assez de candidats
// — sa valeur finale était donc, par construction, « tout ce que le temps
// permet », et il n'a jamais arrêté une recherche que `maxMs` ou
// `maxCollected` n'allaient arrêter. La borne exacte de l'espace est
// `totalPairCount` (voir sa définition) ; l'y comparer donnerait un test
// STRUCTURELLEMENT inatteignable (`explored` ne peut pas dépasser ce que
// `totalPairCount` compte, les prédicats étant les mêmes), c'est pourquoi
// il ne reste aucun plafond de paires du tout. Ne pas en réintroduire un
// sans relire cette piste : un plafond exact ne protège de rien et
// convertirait une future divergence de comptage en troncature silencieuse.

/**
 * Cœur du moteur, sous forme de GÉNÉRATEUR : produit un {@link SearchProgress}
 * à intervalles réguliers plutôt que de tourner jusqu'au bout d'un seul bloc.
 * ⚠️ Ce n'est pas une seconde implémentation à maintenir en double :
 * `searchBuilds` (l'API historique, utilisée par les tests et le benchmark) ne
 * fait que DRAINER ce générateur jusqu'à son `return`. Le Worker, lui,
 * pilote le générateur pas à pas, ce qui permet de rendre la main entre deux
 * points de passage — condition nécessaire pour recevoir un message
 * d'arrêt pendant que la recherche tourne (voir
 * src/workers/runeBuildOptim.worker.ts).
 */
// ⚠️ `adaptiveMaxNodes` (budget de paires PROPORTIONNEL au nombre de
// tranches, ancré à 32M pour 5 tranches, plancher 8M) a été SUPPRIMÉ avec le
// reste de la machinerie de budget — voir le bloc ⚠️ au-dessus de
// `CHECKPOINT_EVERY`. Les
// mesures qui l'avaient calibré (deck 10 Lushen : au moins ~28M paires pour
// être retrouvé exactement, échoue à 24M) restent des faits utiles sur le
// COÛT des cas réels, pas sur un plafond : la recherche les explore
// toutes tant que `maxMs` le permet.

// Tout ce que `buildBuckets` (les DEUX moitiés) ET la phase d'appariement
// (`pairBuckets`) doivent partager — factorisé pour que les deux moitiés
// puissent être construites INDÉPENDAMMENT (en parallèle, potentiellement
// dans un Worker par moitié et par préréglage, voir runeBuildOptim.worker.ts et
// docs/03-developpeur/optimizer/ § Construction des moitiés) sans dupliquer la
// préparation (mainStatFilteredBySlot → pruneDominated → eliminateInfeasible
// → filterSlot), qui elle reste séquentielle et bon marché en comparaison.
// `null` en retour de `prepareSearch` = un emplacement est vide après
// filtrage : aucune combinaison possible, inutile d'aller plus loin.
export interface PreparedSearch {
  base: BaseStats;
  artifacts: ArtifactDetail[];
  relic?: RelicDetail;
  // Transporté TEL QUEL depuis `SearchParams` : c'est ici que
  // la résolution exacte retrouve le pool éligible et l'empreinte.
  relicContext?: RelicContext;
  requirement: BuildRequirement;
  metric: OptimMetric;
  /** `SearchParams.plafondEfficience` (`null` éteint) : lu par chaque écriture d'`effTotal`. */
  plafondEfficience: PlafondEfficience | null;
  // Le plafond de candidats qui arrête l'appariement : l'infini quand le
  // consommateur garde les meilleurs au-delà (`SearchParams.auDelaDuPlafond`).
  maxCollected: number;
  maxMs: number;
  startedAt: number;
  minEntries: { k: StatKey; min: number }[];
  maxEntries: { k: StatKey; max: number }[];
  constrainedKeys: StatKey[];
  retentionKeys: StatKey[];
  // PROTOTYPE (combosOrderMode='objective') — voir son commentaire dans
  // prepareSearch : UNIQUEMENT les stats de l'objectif, jamais les minimums
  // posés (contrairement à retentionKeys, qui mélange les deux).
  objectiveKeys: StatKey[];
  distinctKeys: string[];
  guaranteed: { pct: Record<string, number>; flat: Record<string, number> };
  guaranteedMin: { pct: Record<string, number>; flat: Record<string, number> };
  // ⚠️ Les deux bornes d'artéfact, jamais un scalaire unique : `artFlatMax`
  // pour les MINIMUMS, `artFlatMin` pour les MAXIMUMS. Voir `MinMaxContext`.
  artFlatMax: Record<string, number>;
  artFlatMin: Record<string, number>;
  // Le test conjoint EXACT et l'apport de la paire figée qui sert de référence
  // — voir `MinMaxContext`.
  artPossibles: Record<string, number>[];
  artFlatFige: Record<string, number>;
  // Les deux vecteurs relique — voir `MinMaxContext`.
  relPctMax: Record<string, number>;
  relPctMin: Record<string, number>;
  relicRelache: boolean;
  // Mode `recherche` : les reliques représentatives du test conjoint — voir `MinMaxContext`.
  reliquesRepresentatives: RelicDetail[];
  totalOf: (k: StatKey, pct: number, flat: number) => number;
  // Diagnostic seulement — l'état MUTABLE de la trace du candidat traceur,
  // créé par `prepareSearch`, complété par `buildBuckets` et `pairBuckets`.
  traceur?: TraceCandidat;
  filtered: RuneDetail[][];
  requiredPieces: number[];
  jokerCredit: number;
  // `requirement.sansBroken` à plat, pour les contextes de construction
  // (`BuildBucketsContext`), qui ne portent pas l'exigence.
  sansBroken: boolean;
  maxSetsForA: number[];
  maxSetsForB: number[];
  bucketCap: number;
  // Les préréglages plus étroits que celui de la recherche, dont la
  // rétention s'ajoute à la sienne (préréglages emboîtés : `construireMoitie`,
  // retentionEmboitee.ts). Vide pour Bas ou en deçà.
  cransEmboites: CranEmboite[];
  // Le nombre de runes de chaque emplacement que les élagages sûrs laissent
  // (principale imposée, dominance, faisabilité, `filtreSurDuCombo`), avant
  // le pré-filtrage heuristique.
  poolsSurs: number[];
  // Les demi-builds de ces runes, par compartiment : ce qu'une rétention sans
  // limite garderait (`SearchResult.demiBuildsSurs`).
  demiBuildsSurs: DemiBuildsSurs;
  // Vrai si le pré-filtrage heuristique (`filterSlot`) n'a écarté aucune rune :
  // chaque emplacement garde ses `poolsSurs`. Une moitié de
  // `SearchResult.sansHeuristique`, l'autre étant la rétention.
  preFiltrageComplet: boolean;
}

/**
 * Un préréglage de pré-filtrage plus étroit que celui de la recherche, avec
 * SES paramètres de construction, ceux qu'aurait une recherche lancée à ce
 * préréglage : son pool par emplacement (`indices`, positions dans
 * `PreparedSearch.filtered`, dans l'ordre que lui donne `filterSlot` — le
 * pool d'un préréglage plus étroit est inclus dans celui de la recherche,
 * emplacement par emplacement), son `bucketCap` dérivé, et ce que la
 * préparation tire de son pool (`jokerCredit`, `maxSetsForA`/`maxSetsForB`).
 * Sérialisable tel quel vers les Workers de moitié.
 */
export interface CranEmboite {
  slotFilterCap: number;
  indices: number[][];
  bucketCap: number;
  jokerCredit: number;
  maxSetsForA: number[];
  maxSetsForB: number[];
}

/**
 * Les préréglages strictement plus étroits que `slotCap`, du plus large au
 * plus étroit, chacun avec ses paramètres (`CranEmboite`). Le pool d'un
 * préréglage plus étroit se recalcule par `filterSlot` sur le MÊME pool
 * (après principale imposée, dominance et faisabilité, qui ne dépendent pas
 * du préréglage) : `filterSlot` garde des préfixes d'un même classement plus
 * des tranches par stat indépendantes du préréglage, d'où l'inclusion, que
 * cette fonction vérifie rune par rune. Un préréglage dont un emplacement
 * serait vide n'aurait rien retenu (sa recherche s'arrêterait à la
 * préparation) : il n'apporte rien et n'est pas rendu.
 */
function cransEmboitesDe(
  bySlot: RuneDetail[][],
  filtered: RuneDetail[][],
  slotCap: number,
  requirement: BuildRequirement,
  base: BaseStats,
  objective: Objective | undefined,
  objectiveStats: StatKey[] | undefined,
  distinctKeys: string[]
): CranEmboite[] {
  const plusEtroits = SLOT_FILTER_PRESETS.filter((p) => p.cap < slotCap).sort((a, b) => b.cap - a.cap);
  if (plusEtroits.length === 0) return [];
  const positions = filtered.map((list) => new Map(list.map((r, i) => [r, i] as const)));
  const crans: CranEmboite[] = [];
  for (const preset of plusEtroits) {
    const pool = bySlot.map((list) => filterSlot(list, requirement, base, preset.cap, preset.cap, objective, objectiveStats));
    if (pool.some((list) => list.length === 0)) continue;
    const indices = pool.map((list, s) => list.map((r) => {
      const i = positions[s].get(r);
      if (i === undefined) throw new Error(`prepareSearch : la rune ${r.id} du préréglage ${preset.cap} (emplacement ${s + 1}) manque au pool du préréglage ${slotCap} — préréglages non emboîtés.`);
      return i;
    }));
    crans.push({
      slotFilterCap: preset.cap,
      indices,
      bucketCap: bucketCapFor(preset.cap, requirement.sansBroken === true),
      jokerCredit: anyJokerAvailable(pool) ? 1 : 0,
      maxSetsForA: maxSetCountsForSlots(pool, [3, 4, 5], distinctKeys),
      maxSetsForB: maxSetCountsForSlots(pool, [0, 1, 2], distinctKeys),
    });
  }
  return crans;
}

/**
 * Les quatre étages de la préparation, dans l'ordre où `prepareSearch` les
 * applique — voir `onStage`.
 *
 * ⚠️ Union FERMÉE, jamais un `string` : un observateur qui compare à une
 * étape mal orthographiée doit échouer à la COMPILATION, pas se taire à
 * l'exécution en n'observant jamais rien.
 */
export type PrepareStage = 'mainstat' | 'dominance' | 'feasibility' | 'filterslot';

/**
 * Observateur OPTIONNEL des états intermédiaires de la préparation.
 *
 * ⚠️ **Pourquoi il existe** : les quatre étages réassignent `bySlot`, et seul
 * le dernier (`filtered`) sort dans `PreparedSearch` — les états après
 * mainStat, après dominance et après faisabilité n'existent NULLE PART en
 * sortie. Sans ce point d'observation, un outil de diagnostic qui veut
 * distinguer « prouvée impossible » (faisabilité, élagage SÛR) de
 * « seulement écartée » (filterSlot, rétention heuristique) n'a d'autre
 * choix que de rappeler les fonctions une par une et de reconstruire le
 * contexte à la main — exactement le second pipeline qu'on ne veut pas.
 * Voir docs/03-developpeur/optimizer/ § L'observateur onStage.
 *
 * ⚠️ **L'observateur ne doit JAMAIS muter ce qu'il reçoit.** Il reçoit la
 * référence réelle utilisée par l'étage suivant. Chaque étage produit des
 * tableaux neufs (`.map()`, `pruneDominated` et `filterSlot` retournent de
 * nouvelles listes), donc passer la référence est sûr — à condition que le
 * lecteur reste un lecteur.
 *
 * ⚠️ **Omis = comportement strictement inchangé** : quatre tests de branche
 * par appel de `prepareSearch`, rien d'autre. Y compris dans
 * chaque Worker d'appariement parallèle, qui rappelle `prepareSearch` une fois.
 */
export type PrepareStageObserver = (stage: PrepareStage, bySlot: RuneDetail[][]) => void;

// ⚠️ `onStage` est un SECOND ARGUMENT, délibérément PAS un champ de
// `SearchParams` : ce type traverse `postMessage`/`workerData` pour atteindre
// les Workers (`InitTravailleur`, appariementRapide.ts), et une fonction n'est pas
// sérialisable — l'y placer casserait le chemin parallèle au lieu d'échouer
// à la compilation.
//
// `onReject` (diagnostic seulement) : appelé avec le traceur AVANT le `return null` de rejet par
// pré-filtrage — sans lui, ce candidat était enregistré PUIS PERDU
// silencieusement (`searchBuildsSteps` ne reconstruisait qu'un résultat vide
// sans trace), alors que c'est précisément le cas où l'instrumentation sert
// le plus (un rejet à `eliminateInfeasible`).
export function prepareSearch(
  params: SearchParams,
  onStage?: PrepareStageObserver,
  onReject?: (traceur: TraceCandidat) => void
): PreparedSearch | null {
  const { base, artifacts, relic, relicContext, pool, requirement, metric } = params;
  // Pool de reliques vide en mode recherche : refus nommé, AVANT toute
  // construction. Voir `RechercheRefusee`.
  if (relicContext?.mode === 'recherche' && relicContext.vide) throw new RechercheRefusee(relicContext.vide);
  // Au-delà du plafond, seuls le temps, l'arrêt et l'épuisement arrêtent l'appariement.
  const maxCollected = params.auDelaDuPlafond ? Infinity : params.maxCollected ?? MAX_COLLECTED;
  const maxMs = params.maxMs ?? DEFAULT_MAX_MS;
  const slotCap = params.slotFilterCap ?? MAX_PER_SLOT_MATCH;
  const startedAt = Date.now();

  const ctx = deriveMinMaxContext(base, artifacts, relic, requirement, pool, params.artifactBounds, relicContext);
  const { minEntries, maxEntries, constrainedKeys, maxKeys, guaranteed, guaranteedMin, artFlatMax, artFlatMin, artPossibles, artFlatFige, relPctMax, relPctMin, relicRelache, reliquesRepresentatives, totalOf } = ctx;
  // ⚠️ Dimensions protégées à la RÉTENTION par compartiment (voir
  // buildBuckets) : les minimums demandés, PLUS les stats propres à
  // l'objectif choisi. JAMAIS les maximums — sur une stat plafonnée, « plus »
  // n'est pas sûrement « meilleur » pour un tri après coup (le même piège
  // que la dominance directionnelle abandonnée, voir docs/03-developpeur/optimizer/
  // § Variantes écartées ou gardées en réserve) : un utilisateur qui pose un maximum peut
  // vouloir ensuite trier PAR cette stat pour voir les valeurs les plus
  // proches du plafond, pas les plus basses. Se limiter aux minimums garde
  // la protection strictement sûre.
  const retentionKeys = Array.from(
    new Set<StatKey>([...minEntries.map((e) => e.k), ...objectiveKeysOf(params.objective, params.objectiveStats)])
  );
  // PROTOTYPE (forge/order-as-weight-contrib, combosOrderMode='objective') —
  // UNIQUEMENT les stats de l'objectif choisi, contrairement à
  // `retentionKeys` ci-dessus qui mélange aussi les minimums posés (même
  // hors sujet par rapport à l'objectif). Vide si aucun objectif choisi
  // (« Efficience ») — voir objectiveRetentionScore, qui retombe alors sur
  // relevanceScore.
  const objectiveKeys: StatKey[] = objectiveKeysOf(params.objective, params.objectiveStats);

  // ⚠️ Contrainte de statistique principale (slots 2/4/6 seulement), PUIS
  // deux élagages SÛRS (jamais un faux rejet — voir leurs en-têtes plus haut
  // dans le fichier) avant même le pré-filtrage heuristique : dominance
  // (une rune strictement moins bonne qu'une autre du même slot ne sert
  // jamais à rien) puis faisabilité (une rune dont même le meilleur des 5
  // autres emplacements, pris dans le pool réellement possédé, ne suffirait
  // pas à atteindre un minimum demandé — ou qui dépasse déjà seule un
  // maximum — ne peut jamais entrer dans un build valide). Enfin le
  // pré-filtrage heuristique par pertinence, orienté par l'objectif choisi
  // le cas échéant. Cet ordre réduit le pool réel dès le départ, ce qui
  // atténue aussi le coût mémoire/temps de tout ce qui suit — voir docs/03-developpeur/optimizer/
  // § Pré-filtrage heuristique et compartiments.
  //
  // ⚠️ `onStage` (voir son type) observe chacun de ces quatre états — le seul
  // endroit du moteur où les trois premiers existent encore.
  // Diagnostic (voir `SearchParams.traceur`) : la présence des 6 runes du
  // traceur après chaque étage — `feasibility` EST le verdict
  // d'`eliminateInfeasible` rune par rune (c'est un filtre), produit ici
  // sur la sortie réelle de l'étage, jamais rejoué.
  const traceur: TraceCandidat | undefined = params.traceur
    ? {
        runeIds: [...params.traceur.runeIds],
        preparation: [],
        moities: {},
        appariement: { paireAtteinte: false, collecte: false },
        budget: { tronque: false, motif: null },
        compteurs: { poolParSlot: [], filtreParSlot: [], compartimentsA: 0, compartimentsB: 0, explorees: 0, collectes: 0 },
      }
    : undefined;
  const tracerEtage = (etage: PrepareStage, lists: RuneDetail[][]) => {
    if (!traceur) return;
    traceur.preparation.push({ etage, presentes: traceur.runeIds.map((id, i) => lists[i]?.some((r) => r.id === id) ?? false) });
  };

  let bySlot = mainStatFilteredBySlot(pool, requirement);
  onStage?.('mainstat', bySlot);
  tracerEtage('mainstat', bySlot);
  const dominance = contexteDominance(requirement, bySlot.flat());
  bySlot = bySlot.map((list) => pruneDominated(list, maxKeys, dominance));
  onStage?.('dominance', bySlot);
  tracerEtage('dominance', bySlot);
  bySlot = eliminateInfeasible(bySlot, minEntries, maxEntries, constrainedKeys, guaranteed, artFlatMax, relPctMax, totalOf, guaranteedMin, artFlatMin, relPctMin);
  onStage?.('feasibility', bySlot);
  tracerEtage('feasibility', bySlot);
  const filtered = bySlot.map((list) => filterSlot(list, requirement, base, slotCap, slotCap, params.objective, params.objectiveStats));
  // `filterSlot` garde un sous-ensemble de `filtreSurDuCombo` : même taille, mêmes runes.
  const runesSures = bySlot.map((list) => filtreSurDuCombo(list, requirement));
  const poolsSurs = runesSures.map((list) => list.length);
  const preFiltrageComplet = filtered.every((list, i) => list.length === poolsSurs[i]);
  onStage?.('filterslot', filtered);
  tracerEtage('filterslot', filtered);
  if (traceur) {
    traceur.compteurs.poolParSlot = mainStatFilteredBySlot(pool, requirement).map((l) => l.length);
    traceur.compteurs.filtreParSlot = filtered.map((l) => l.length);
  }
  // ⚠️ L'observateur voit `filterslot` AVANT ce retour anticipé : un
  // emplacement vidé par le pré-filtrage est précisément ce qu'un diagnostic
  // cherche à localiser, et `prepareSearch` renvoie alors `null` — sans le
  // signal ci-dessus, il n'y aurait AUCUNE trace de l'étage fautif.
  if (filtered.some((list) => list.length === 0)) {
    if (traceur) onReject?.(traceur);
    return null;
  }

  const distinctKeys = clesDesCompartiments(requirement, filtered);
  // ⚠️ Nombre RÉEL de pièces exigées par set demandé (pas simplement
  // `setPieces(key)` : `requirement.sets` peut répéter une clé — ex.
  // `['fight','fight']` = 2× Fight = 4 pièces au total, pas 2).
  const requiredPieces = distinctKeys.map((key) => setPieces(key) * requirement.sets.filter((s) => s === key).length);
  const jokerCredit = anyJokerAvailable(filtered) ? 1 : 0;
  const maxSetsForA = maxSetCountsForSlots(filtered, [3, 4, 5], distinctKeys);
  const maxSetsForB = maxSetCountsForSlots(filtered, [0, 1, 2], distinctKeys);
  const bucketCap = params.bucketCap ?? bucketCapFor(slotCap, requirement.sansBroken === true);
  const clesSures = clesDesCompartiments(requirement, runesSures);
  const contexteSur = { distinctKeys: clesSures, requiredPieces: clesSures.map((key) => setPieces(key) * requirement.sets.filter((s) => s === key).length),
    jokerCredit: anyJokerAvailable(runesSures) ? 1 : 0, sansBroken: requirement.sansBroken === true };
  const demiBuildsSurs: DemiBuildsSurs = {
    A: compterLesDemiBuilds(runesSures, [0, 1, 2], contexteSur, maxSetCountsForSlots(runesSures, [3, 4, 5], clesSures)),
    B: compterLesDemiBuilds(runesSures, [3, 4, 5], contexteSur, maxSetCountsForSlots(runesSures, [0, 1, 2], clesSures)),
    tranches: 1 + (minEntries.length > 0 ? 1 : 0) + retentionKeys.length,
    colonnes: new Set([...constrainedKeys, ...retentionKeys]).size,
    contraintes: new Set(constrainedKeys).size,
  };
  // Rétention sans limite (seconde étape d'« Exhaustif ») : elle
  // garde déjà tout ce qu'un préréglage plus étroit retiendrait, l'union
  // n'ajouterait rien.
  const cransEmboites = bucketCap === Infinity ? []
    : cransEmboitesDe(bySlot, filtered, slotCap, requirement, base, params.objective, params.objectiveStats, distinctKeys);

  return {
    base, artifacts, relic, relicContext, requirement, metric, plafondEfficience: params.plafondEfficience ?? null,
    maxCollected, maxMs, startedAt,
    minEntries, maxEntries, constrainedKeys, retentionKeys, objectiveKeys, distinctKeys,
    guaranteed, guaranteedMin, artFlatMax, artFlatMin, artPossibles, artFlatFige, relPctMax, relPctMin, relicRelache, reliquesRepresentatives, totalOf,
    traceur,
    filtered, requiredPieces, jokerCredit, sansBroken: requirement.sansBroken === true, maxSetsForA, maxSetsForB, bucketCap, cransEmboites, poolsSurs, demiBuildsSurs, preFiltrageComplet,
  };
}

// PROTOTYPE (ordre d'appariement) — visite les paires de compartiments
// (bA,bB) par potentiel COMBINÉ décroissant (bA.potential+bB.potential) au
// lieu du balayage séquentiel `for bA { for bB } }` (bA#1 croisé avec TOUTE
// la moitié B avant bA#2). Même mécanique que `bestFeasiblePair`
// (scripts/optimum-retention-rate.ts, « k plus grandes sommes ») portée un
// cran plus haut — compartiments au lieu de demi-builds — mais SANS son
// arrêt à la première paire faisable : ici on veut visiter TOUTES les
// paires, juste dans un meilleur ordre, pour rester compatible avec le
// produit actuel (collecter jusqu'à maxCollected sur tout l'espace, pas une
// preuve d'optimalité avec arrêt anticipé — voir docs/05-feuille-de-route/
// § Optimalité prouvée : Branch & Bound sur les paires, statuts du résultat,
// gated derrière une décision produit non prise). `bucketsA`/`bucketsB` DOIVENT déjà être
// triés par potentiel décroissant (comportement existant de `buildBuckets`,
// inchangé).
function* orderedCompartmentPairs(bucketsA: Bucket[], bucketsB: Bucket[]): Generator<readonly [Bucket, Bucket], void, void> {
  interface Entry { i: number; j: number; sum: number }
  const heap: Entry[] = [];
  const seen = new Set<string>();
  function push(i: number, j: number): void {
    if (i >= bucketsA.length || j >= bucketsB.length) return;
    const key = `${i},${j}`;
    if (seen.has(key)) return;
    seen.add(key);
    const entry: Entry = { i, j, sum: bucketsA[i].potential + bucketsB[j].potential };
    heap.push(entry);
    let idx = heap.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (heap[parent].sum >= heap[idx].sum) break;
      [heap[parent], heap[idx]] = [heap[idx], heap[parent]];
      idx = parent;
    }
  }
  function pop(): Entry {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let idx = 0;
      for (;;) {
        const l = 2 * idx + 1;
        const r = 2 * idx + 2;
        let largest = idx;
        if (l < heap.length && heap[l].sum > heap[largest].sum) largest = l;
        if (r < heap.length && heap[r].sum > heap[largest].sum) largest = r;
        if (largest === idx) break;
        [heap[largest], heap[idx]] = [heap[idx], heap[largest]];
        idx = largest;
      }
    }
    return top;
  }
  push(0, 0);
  while (heap.length > 0) {
    const { i, j } = pop();
    yield [bucketsA[i], bucketsB[j]] as const;
    push(i + 1, j);
    push(i, j + 1);
  }
}

// Phase d'appariement : reprend EXACTEMENT le comportement historique de
// `searchBuildsSteps`, une fois les deux moitiés déjà construites (par
// `buildBuckets`, séquentiellement OU en parallèle — cette fonction ne sait
// pas laquelle, et ça n'a pas d'importance pour elle). `startedAt` vient de
// `prepared` (pas un nouveau `Date.now()` ici) : le budget de TEMPS
// (`overBudget`) doit courir depuis le tout début de la recherche, y
// compris le temps passé à construire les moitiés — sinon paralléliser leur
// construction reculerait silencieusement l'échéance du filet de sécurité.
//
// ⚠️ **Trois arrêts, et trois seulement** : le temps (`overBudget`), les
// candidats (`maxCollected`), ou l'épuisement de l'espace — dont la taille
// EXACTE est `totalPairCount(prepared, bucketsA, bucketsB)`. Il n'existe aucun
// plafond de paires, et il ne faut pas en réintroduire un : voir le bloc
// au-dessus de `CHECKPOINT_EVERY`. Un appelant qui veut limiter son
// exploration (script de mesure) le fait dans SA boucle de pilotage, sur
// `step.value.explored`, sans que le moteur ait à connaître cette notion.
export function* pairBuckets(
  prepared: PreparedSearch,
  bucketsA: Bucket[],
  bucketsB: Bucket[]
): Generator<PairingProgress, SearchResult, void> {
  const {
    base, artifacts, relic, requirement, metric, plafondEfficience, maxCollected, maxMs, startedAt,
    minEntries, maxEntries, guaranteed, guaranteedMin, artFlatMax, artFlatMin, artPossibles, artFlatFige,
    relPctMax, relPctMin, relicRelache, totalOf, distinctKeys,
  } = prepared;
  const overBudget = () => Date.now() - startedAt > maxMs;

  // Borne optimiste (sûre) pour les MINIMUMS, à partir des bornes de deux
  // compartiments — même principe que dans l'ancien moteur slot-par-slot,
  // appliqué ici au niveau d'une paire de compartiments de 3 runes.
  function pairFeasibleMin(bA: { maxPct: Record<string, number>; maxFlat: Record<string, number> }, bB: typeof bA): boolean {
    return bucketPairFeasibleMin(bA, bB, minEntries, guaranteedMin, relPctMax, artFlatMax, totalOf);
  }

  const candidates: BuildCandidate[] = [];
  let explored = 0;
  let truncated = false;

  // Diagnostic « quasi-succès » — voir docs/03-developpeur/optimizer/
  // § Quasi-succès à l'appariement. Sous-produit gratuit : alimenté UNIQUEMENT à
  // partir de paires qui ont déjà atteint `computeStats` (donc déjà passé
  // `quickOk`/`comboAFeasible`, la minorité) et qui échouent sur le test
  // CONJOINT exact — aucun calcul supplémentaire, seulement des comparaisons
  // sur des totaux déjà connus.
  const nearMissByCondition = new Map<string, { key: StatKey; kind: 'min' | 'max'; miss: NearMiss }>();
  let globalNearMiss: NearMiss | null = null;
  let globalNearMissDistance = Infinity;

  function relativeShortfall(s: StatShortfall): number {
    return s.shortfall / s.requested;
  }

  // Enregistre une TENTATIVE (une paire, avec UN apport d'artéfact précis)
  // qui a échoué le test conjoint — `shortfalls` non vide, garanti par
  // l'appelant.
  function considerNearMiss(runeIds: number[], statsRow: StatRow[], effTotal: number, shortfalls: StatShortfall[]): void {
    // Par condition : seulement si CETTE tentative échoue sur UNE SEULE
    // condition — sinon desserrer cette condition seule ne suffirait pas à
    // rendre CETTE paire valide.
    if (shortfalls.length === 1) {
      const s = shortfalls[0];
      const mapKey = `${s.key}-${s.kind}`;
      const existing = nearMissByCondition.get(mapKey);
      if (!existing || s.shortfall < existing.miss.shortfalls[0].shortfall) {
        nearMissByCondition.set(mapKey, { key: s.key, kind: s.kind, miss: { runeIds, stats: statsRow, effTotal, shortfalls } });
      }
    }
    // Global : n'importe quel nombre d'échecs, classé par le plus grand
    // écart RELATIF parmi eux (normalise des échelles hétérogènes — PV en
    // milliers, Précision en dizaines).
    const distance = Math.max(...shortfalls.map(relativeShortfall));
    if (distance < globalNearMissDistance) {
      globalNearMissDistance = distance;
      globalNearMiss = { runeIds, stats: statsRow, effTotal, shortfalls };
    }
  }

  function nearMissSnapshot(): { key: StatKey; kind: 'min' | 'max'; miss: NearMiss }[] {
    return Array.from(nearMissByCondition.values());
  }

  // Diagnostic (voir `SearchParams.traceur`) : les deux moitiés traceuses,
  // localisées UNE FOIS dans les compartiments reçus (chemin séquentiel ou
  // Worker, peu importe d'où ils viennent) — ensuite un test de référence
  // par paire de compartiments, un par comboA, un par comboB de la seule
  // paire traceuse. Sans traceur : comparaisons à `undefined`, rien d'autre.
  const traceur = prepared.traceur;
  const localiser = (buckets: Bucket[], ids: number[]) => {
    for (const b of buckets) for (let i = 0; i < b.combos.length; i++) {
      const c = b.combos[i];
      if (c.runes.every((r, j) => r.id === ids[j])) return { b, c, rang: i + 1, population: b.combos.length };
    }
    return undefined;
  };
  const trA = traceur ? localiser(bucketsA, traceur.runeIds.slice(0, 3)) : undefined;
  const trB = traceur ? localiser(bucketsB, traceur.runeIds.slice(3, 6)) : undefined;
  if (traceur) {
    // Sur le chemin Workers, `buildBuckets` n'a pas vu le traceur : on
    // complète ici ce que les compartiments reçus rendent observable.
    for (const [half, tr] of [['A', trA], ['B', trB]] as const) {
      const m = (traceur.moities[half] ??= { generee: tr != null });
      if (tr) { m.retenue = true; m.rang = tr.rang; m.population = tr.population; m.compartiment ??= bucketKeyOf(tr.b.counts, tr.b.jokers); }
      else if (m.generee && m.retenue == null) m.retenue = false;
    }
  }
  const traceApp = traceur?.appariement;

  outer: for (const [bA, bB] of orderedCompartmentPairs(bucketsA, bucketsB)) {
    {
      const trPaire = trA != null && trB != null && bA === trA.b && bB === trB.b;
      if (trPaire && traceApp) traceApp.paireAtteinte = true;
      if (!satisfiesSets(bA.counts, bA.jokers, bB.counts, bB.jokers, distinctKeys, requirement)) {
        if (trPaire && traceApp) traceApp.satisfiesSets = false;
        continue;
      }
      if (trPaire && traceApp) traceApp.satisfiesSets = true;
      // ⚠️ Une seule rune Intangible peut être sertie par monstre (règle du
      // jeu, voir activeSets dans effects.ts) : deux jokers répartis entre
      // les deux moitiés (1+1, ou 2 dans une seule) ne pourraient jamais être
      // équipés ensemble en jeu, même si `activeSets` calculerait quand même
      // des stats (il plafonne lui-même à 1 joker effectif). `bA.jokers`/
      // `bB.jokers` sont des comptes EXACTS (définissent le compartiment,
      // voir bucketKeyOf) : ce test ne peut jamais écarter une paire à tort.
      if (bA.jokers + bB.jokers > 1) {
        if (trPaire && traceApp) traceApp.jokers = false;
        continue;
      }
      if (trPaire && traceApp) traceApp.jokers = true;
      if (!pairFeasibleMin(bA, bB)) {
        if (trPaire && traceApp) traceApp.bucketPairFeasibleMin = false;
        continue;
      }
      if (trPaire && traceApp) traceApp.bucketPairFeasibleMin = true;

      for (const comboA of bA.combos) {
        const trComboA = trPaire && comboA === trA!.c;
        // Repli rapide côté MINIMUM ET MAXIMUM pour ce comboA précis, avant
        // d'ouvrir la boucle B en entier — voir `comboAFeasible` (factorisée
        // pour être réutilisée à l'identique par `totalPairCount`).
        if (!comboAFeasible(comboA, bB, minEntries, maxEntries, guaranteed, guaranteedMin, relPctMax, artFlatMax, totalOf, artFlatMin, relPctMin)) {
          if (trComboA && traceApp) traceApp.comboAFeasible = false;
          continue;
        }
        if (trComboA && traceApp) traceApp.comboAFeasible = true;

        for (const comboB of bB.combos) {
          const trPair = trComboA && comboB === trB!.c;
          explored++;
          if (explored % CHECKPOINT_EVERY === 0) {
            yield { phase: 'pairing', candidates, explored, nearMissByCondition: nearMissSnapshot(), globalNearMiss };
          }
          if (overBudget()) {
            truncated = true;
            break outer;
          }

          // ⚠️ Repli EXACT, pas juste une borne optimiste comme `comboAOk`/
          // `pairFeasibleMin` plus haut — AVANT les deux opérations les plus
          // chères de cette boucle (`activeSets` + `computeStats`, l'une et
          // l'autre appelées à CHAQUE paire sans ce repli, même celles vouées à
          // échouer). `comboA.pct[k] + comboB.pct[k]` (+ `flat`) est
          // EXACTEMENT ce que `computeStats` calculerait pour cette stat —
          // même formule (`totalOf`), mêmes 6 runes, `pct`/`flat` déjà
          // accumulés par moitié sur les mêmes clés (`trackedKeys` ⊇
          // `constrainedKeys`, voir `buildBuckets`). Sur une recherche serrée
          // (le cas qui prend 1-2 minutes), l'écrasante majorité des paires
          // explorées échouent déjà CE test — leur épargner l'allocation du
          // tableau de runes, `activeSets` et `computeStats` est le principal
          // gain mesuré. ⚠️ Ne remplace PAS la revérification finale sur les
          // VRAIES stats plus bas : `guaranteedMin` (contrairement à
          // `guaranteed`, utilisé pour le maximum juste en dessous) inclut
          // `additionalSetActivationHeadroom` — le bonus qu'un set NON
          // demandé, ou DÉJÀ demandé mais activé PLUS de fois que le
          // minimum, pourrait apporter en s'activant sur les emplacements
          // « libres » — et `auraResPreHeadroom` (auras RES/PRE propres,
          // toggle actif), mais reste une borne GLOBALE, pas garantie
          // atteignable par CETTE paire précise de demi-builds (voir son
          // commentaire) ; seule la revérification via `computeStats` reste
          // la décision finale.
          let quickOk = true;
          for (const { k, min } of minEntries) {
            const p = (comboA.pct[k] ?? 0) + (comboB.pct[k] ?? 0) + (guaranteedMin.pct[k] ?? 0) + (relPctMax[k] ?? 0);
            const f = (comboA.flat[k] ?? 0) + (comboB.flat[k] ?? 0) + (guaranteedMin.flat[k] ?? 0) + (artFlatMax[k] ?? 0);
            if (totalOf(k, p, f) < min) {
              quickOk = false;
              break;
            }
          }
          if (trPair && traceApp) traceApp.quickOkMin = quickOk;
          if (quickOk) {
            for (const { k, max } of maxEntries) {
              const p = (comboA.pct[k] ?? 0) + (comboB.pct[k] ?? 0) + (guaranteed.pct[k] ?? 0) + (relPctMin[k] ?? 0);
              const f = (comboA.flat[k] ?? 0) + (comboB.flat[k] ?? 0) + (guaranteed.flat[k] ?? 0) + (artFlatMin[k] ?? 0);
              if (totalOf(k, p, f) > max) {
                quickOk = false;
                break;
              }
            }
            if (trPair && traceApp) traceApp.quickOkMax = quickOk;
          }
          if (!quickOk) continue;

          const runes: RuneDetail[] = [...comboA.runes, ...comboB.runes];
          // ⚠️ Vérification AUTHENTIQUE sur les runes réelles — le groupage
          // par compte est un pré-filtre sûr mais optimiste (voir
          // `satisfiesSets`), jamais la décision finale.
          const active = activeSets(runes.map((r) => r.set));
          if (missingSets(requirement.sets, active).length > 0) {
            if (trPair && traceApp) traceApp.missingSets = false;
            continue;
          }
          if (trPair && traceApp) traceApp.missingSets = true;

          // ⚠️ Mode recherche (`relicRelache`) : le candidat est
          // collecté SANS relique — la portée n'est pas une hypothèse de la
          // recherche (le pool est filtré, elle peut ne pas en faire
          // partie ; remplacement, jamais cumul), et la candidate
          // n'existe qu'à la résolution exacte, qui remplace `relic`,
          // recalcule `stats` et repasse minimums ET maximums
          // (`respecteConditionsAvecRelique`). Le score qui ordonne ces
          // candidats AVANT `sortCandidates` est donc NON EXACT en mode
          // recherche — nommé dans la preuve de 5a, corrigé par 5b.
          // Hors mode recherche : la relique portée, exactement comme avant.
          const gear: GearSet = { base, runes, artifacts, relic: relicRelache ? undefined : relic };
          const stats = computeStats(gear);
          /**
           * ⚠️ **Test de faisabilité CONJOINT, et exact.** Les bornes en amont
           * sont calculées PAR STAT ISOLÉE : avec des minimums sur PV, ATQ et
           * DEF à la fois, elles supposent les trois maxima réunis, alors
           * qu'une paire ne porte que DEUX principales. Ici on teste les
           * apports RÉELLEMENT atteignables (`artPossibles`, au plus une
           * poignée) : le build est retenu si et seulement si l'UNE d'elles lui
           * fait tenir toutes ses conditions — minimums ET maximums avec la
           * MÊME paire.
           *
           * ⚠️ **Aucun `computeStats` supplémentaire.** L'apport d'un artéfact
           * est PLAT, donc ajouté après le calcul des pourcentages : on retire
           * celui de la paire figée et on ajoute l'autre. De l'arithmétique,
           * sur les seules stats contraintes.
           *
           * Sans `artPossibles` (repli, ou aucune condition posée) : on vérifie
           * la paire figée, comportement d'avant.
           */
          const apports = artPossibles.length > 0 ? artPossibles : [artFlatFige];
          // Mode recherche : une fiche par relique REPRÉSENTATIVE, essayées une
          // à une (« OU »), jamais la meilleure principale de chaque stat à la
          // fois ; hors mode recherche, la fiche du build.
          const fiches = fichesDuTestConjoint(gear, stats, prepared);
          // Auras RES/PRE propres : EXACTES ici, depuis les sets actifs des
          // six runes (Intangible et set non demandé compris).
          const propres = aurasPropresDesSetsActifs(active);
          const runeIds = runes.map((r) => r.id);
          const effTotal = mesureDesRunes(runes, stats, metric, plafondEfficience);
          let ok = false;
          tentatives: for (const apport of apports) {
            const decalage = (k: StatKey) => (apport[k] ?? 0) - (artFlatFige[k] ?? 0);
            for (const fiche of fiches) {
              // ⚠️ Contrairement à l'ancien `tout`/`break` au premier échec :
              // ici on liste TOUTES les conditions en échec pour cette
              // tentative (jamais un early-break), condition du near-miss
              // « satisfait tout SAUF k » — nécessaire pour savoir s'il n'y en
              // a qu'UNE seule. `minEntries`/`maxEntries` restent petits (une
              // poignée de conditions posées), le surcoût est négligeable.
              const shortfalls: StatShortfall[] = [];
              for (const { k, min } of minEntries) {
                const row = fiche.find((r) => r.key === k);
                const actual = totalCondition((row?.total ?? 0) + decalage(k), k, requirement, propres);
                if (actual < min) shortfalls.push({ key: k, kind: 'min', requested: min, actual, shortfall: min - actual });
              }
              for (const { k, max } of maxEntries) {
                const row = fiche.find((r) => r.key === k);
                const actual = totalCondition((row?.total ?? 0) + decalage(k), k, requirement, propres);
                if (actual > max) shortfalls.push({ key: k, kind: 'max', requested: max, actual, shortfall: actual - max });
              }
              if (shortfalls.length === 0) {
                ok = true;
                break tentatives;
              }
              // La fiche du quasi-succès reste celle du build (`stats`, sans
              // relique en mode recherche) : les écarts viennent de l'apport
              // et de la relique essayés.
              considerNearMiss(runeIds, stats, effTotal, shortfalls);
            }
          }
          if (trPair && traceApp) traceApp.validationFinale = ok;
          if (!ok) continue;

          if (trPair && traceApp) traceApp.collecte = true;
          candidates.push({ runeIds, stats, effTotal });
          if (candidates.length >= maxCollected) {
            truncated = true;
            break outer;
          }
        }
      }
    }
  }

  if (traceur) {
    traceur.budget = { tronque: truncated, motif: truncated ? (candidates.length >= maxCollected ? 'maxCollected' : 'maxMs') : null };
    traceur.compteurs.explorees = explored;
    traceur.compteurs.collectes = candidates.length;
    // Les compartiments reçus — exacts aussi quand `buildBuckets` a tourné
    // dans un autre fil sans le traceur (harnais, navigateur).
    traceur.compteurs.compartimentsA = bucketsA.length;
    traceur.compteurs.compartimentsB = bucketsB.length;
  }
  return { candidates, explored, truncated, nearMissByCondition: nearMissSnapshot(), globalNearMiss, ...(traceur ? { traceur } : {}) };
}

/* --------------------------------------------------------------------------
 * Exclusion des runes déjà portées par un AUTRE monstre — générique : ne
 * connaît que des ids de runes et une notion d'« à soi », pas la box en
 * particulier. Cette fonction précise (côté box) construit l'ensemble à
 * exclure ; le moteur ci-dessus ne prend que le `pool` déjà filtré.
 * ----------------------------------------------------------------------- */
export function excludedRuneIds(
  allGear: { unitKey: string; com2usId: number | null; gear?: GearSet }[],
  ownCom2usId: number | null
): Set<number> {
  const out = new Set<number>();
  for (const item of allGear) {
    if (ownCom2usId != null && item.com2usId === ownCom2usId) continue; // « à soi »
    for (const r of item.gear?.runes ?? []) out.add(r.id);
  }
  return out;
}
