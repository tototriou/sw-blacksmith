// Combine une RECETTE exportée depuis l'écran (src/lib/optimizerRecipe.ts)
// avec un monstre chargé (loadMonster.ts) pour reconstruire le `SearchParams`
// EXACT que l'app enverrait au moteur — même logique que les useMemos
// `searchArtifacts`/`pool`/`slotFilterCap` de OptimizerSection.tsx, tenue à
// UN SEUL endroit (SLOT_FILTER_PRESETS/ARTIFACT_MAIN_VALUE viennent de
// runeBuildOptim.ts, pas d'une copie locale) pour qu'un script ne puisse
// plus diverger silencieusement de l'écran.

import { BuildCandidate, SearchParams, ARTIFACT_MAIN_VALUE, avecAurasConditions, avecInterdictionBroken, type BuildRequirement } from '../../src/lib/runeBuildOptim';
import { capDeProfondeur, estProfondeur, type ProfondeurRecherche } from '../../src/lib/profondeurExhaustive';
import { exigenceSousSpeedTune } from '../../src/lib/contrainteSpeedTune';
import { exigencePrecisionParSort, sortsPrecisionActifs } from '../../src/lib/precisionParSort';
import { ExclusionSourceData, autoExcludedRuneIds, resolveExcludedRuneIds } from '../../src/lib/optimizerExclusion';
import { OptimizerRecipe } from '../../src/lib/optimizerRecipe';
import { SIMULATION_RUNES_AUCUNE, poolDeRecherche } from '../../src/lib/runesMaxees';
import { DEFAULT_RELIC_MIN_UPGRADE, RelicIntent, DEFAULT_RELIC_MAIN_CHOICE } from '../../src/hooks/useOptimizerState';
import { resoudreContexteRelique } from '../../src/lib/relicOptim';
import {
  DEFAULT_DAMAGE_SETUP,
  aurasPropresDesRunes,
  damageRelevantStats,
  monsterBonusDegatsSelonCr,
  monsterBonusDegatsSelonDef,
  monsterBonusDegatsSelonVit,
  monsterBonusSiAtqSeuil,
  monsterBonusEcartDef,
  monsterBonusFixeMaxHpPropre,
  monsterBonusSacrifice,
  monsterBonusParEffetCible,
  monsterConditionsCombat,
  monsterCombatStatProfiles,
  monsterCritInterdit,
  monsterCritRateSelonVit,
  monsterCritSiPlusRapide,
  monsterDamageSkills,
  monsterOffensivePassives,
  resolveDamageSkill,
} from '../../src/lib/damage';
import { computeStats } from '../../src/lib/stats';
import { bornesArtefacts, candidatsParSorte, paireRepresentative, type ArtifactSearchParams, type BornesArtefacts } from '../../src/lib/artifactOptim';
import { regimeArtefacts, regimeEquipementDe, type DegatsContext } from '../../src/lib/artifactEvaluation';
import { AUCUN_ARTEFACT_RESERVE, evaluateursArtefactsFiche, parametresArtefactsFiche, statsLignesArtefactsEquipables } from '../../src/lib/artifactFiche';
import { type EntreeResolution, entreeResolutionDuBuild, nouveauxCachesResolution, resoudreEquipementDuBuild } from '../../src/lib/relicQueue';
import { resoudreEquipementDuBuildRapide } from '../../src/lib/resolutionRapide';
import type { ResultatArtefacts } from '../../src/lib/artifactQueue';
import { buildRealDamageContext } from './realDamageCli';
import { loadMonstersList } from './monstersData';
import { StatKey } from '../../src/lib/effects';
import { ArtifactDetail, ArtifactKind, ElementKey, RuneDetail } from '../../src/types';
import { PorteurArtefact } from '../../src/lib/artifacts';
import { LoadedMonster } from './loadMonster';
import { loadMonsterSkills } from './skillsData';

// « Exhaustif » rend le pré-filtrage de son dernier palier, comme l'estimation de
// l'écran ; seul optimizer-search.ts déroule les paliers (`suiteExhaustive`).
export function resolveSlotFilterCap(preset: ProfondeurRecherche): number {
  if (!estProfondeur(preset)) throw new Error(`Préréglage de pré-filtrage inconnu : ${String(preset)}`);
  return capDeProfondeur(preset);
}

/**
 * La paire d'artéfacts SUPPOSÉE pendant la recherche de runes.
 *
 * ⚠️ **Le sélecteur de stat principale FILTRE l'inventaire, il n'hypothèque
 * plus.** Il servait à l'origine de « et si j'avais un artéfact PV+1500 ? » et
 * fabriquait pour cela une pièce à `subs: []`. En « Dégâts réels », cette
 * pièce faisait calculer les dégâts SANS aucune ligne d'effet — ni
 * renforcement d'ATQ, ni dégâts additionnels, ni points de Dgts Crit
 * conditionnels — quand « Comme équipé » les comptait : deux réglages voisins,
 * deux modèles de dégâts, sans que rien ne le signale.
 *
 * Le cran désigne donc **vos artéfacts réels portant cette
 * principale**, avec leurs lignes. Le « et si… » est perdu, en connaissance
 * de cause.
 *
 * ⚠️ Conséquence assumée : sans aucun artéfact éligible portant la principale
 * demandée, l'emplacement reste VIDE au lieu d'être hypothéqué. On ne peut pas
 * équiper ce qu'on ne possède pas.
 *
 * ⚠️ **Le score dépend de l'objectif — et pas de la même façon pour tous.**
 * `computeStats` (stats.ts:69) ne lit que la stat PRINCIPALE d'un artéfact,
 * jamais ses sous-propriétés — vrai pour tous les objectifs. Mais additionner
 * les deux principales pour CHOISIR la paire n'est exact que pour l'efficience
 * et la VIT (aucun artéfact n'y entre) : pour les PV effectifs, `pvEffectifs`
 * n'est PAS une somme de PV et de DEF, voir
 * docs/03-developpeur/optimizer/. `evaluerPourRegime`
 * (`src/lib/artifactEvaluation.ts`) note donc chaque régime sur son critère
 * réel, jamais sur une somme incommensurable.
 */
/**
 * ⚠️ **Ce chemin NE bascule PAS « equipped » → « libre » sur un compte
 * différent, contrairement à l'écran — et c'est délibéré.**
 *
 * `importRecipe` le fait parce qu'un joueur qui reçoit une recette veut
 * reproduire une INTENTION sur son propre inventaire : « garde ce que tu
 * portes » n'y transporte rien d'utile. Ici, l'appelant désigne
 * EXPLICITEMENT le compte sur la ligne de commande, presque toujours pour
 * rejouer un cas signalé — avec l'export de celui qui l'a signalé. Basculer
 * rendrait la reproduction moins fidèle, pas plus.
 *
 * `recipe.wizardName` est donc volontairement ignoré ici. Ne pas « corriger »
 * en croyant à un oubli de propagation.
 */
export function resolveArtifacts(recipe: OptimizerRecipe, loaded: LoadedMonster): ArtifactDetail[] {
  // ⚠️ **`ignoreArtifacts` coupe la RECHERCHE, pas les artéfacts.** Le monstre
  // garde les pièces qu'il porte réellement et leurs statistiques : ce drapeau
  // retirait avant TOUTE contribution d'artéfact, ce qui rendait les conditions
  // minimales plus dures à franchir sans que rien ne le dise. Le champ garde
  // son nom (format de recette stable) ; c'est l'écran qui l'expose
  // à l'endroit, « Activer l'optimisation d'artéfacts ».
  if (recipe.ignoreArtifacts) return loaded.gear.artifacts;
  const reelle = paireReelle(recipe, loaded);
  if (reelle) return reelle;
  // Espèce introuvable, ou objectif « Dégâts réels » sans sort calculable : on
  // ne sait pas noter une paire. Repli sur l'ancien comportement plutôt que sur
  // une paire arbitraire.
  const out: ArtifactDetail[] = [];
  for (const kind of Object.keys(recipe.artifactMainByKind) as ArtifactKind[]) {
    // ⚠️ `'libre'` : le MÊME défaut que `candidatsParSorte` (artifactOptim.ts)
    // et que le sélecteur de l'écran. Sans effet sur CE repli — les deux crans
    // y gardent la pièce portée, faute d'inventaire exploitable — mais un
    // défaut qui diverge d'un fichier à l'autre finit toujours par être lu
    // quelque part où il compte.
    const choice = recipe.artifactMainByKind[kind] ?? 'libre';
    // ⚠️ `'libre'` n'a AUCUNE stat à hypothéquer — c'est « cherche parmi tous
    // les éligibles », ce que ce repli ne sait précisément pas faire. On garde
    // donc la pièce portée : la seule réponse défendable sans inventaire
    // exploitable, jamais une principale choisie arbitrairement.
    if (choice === 'equipped' || choice === 'libre') {
      const real = loaded.gear.artifacts.find((a) => a.kind === kind);
      if (real) out.push(real);
      continue;
    }
    // ⚠️ id 0 : pièce SYNTHÉTIQUE, elle n’existe pas dans le compte et ne doit
    // jamais être prise pour un artéfact réservable.
    out.push({ id: 0, kind, level: 1, rarity: 5, main: { code: choice, value: ARTIFACT_MAIN_VALUE[choice] }, subs: [] });
  }
  return out;
}

/**
 * Construit l'intention de recherche de relique (`RelicIntent`) depuis une
 * recette — le second des deux constructeurs (le
 * premier, depuis `OptimizerState`, est dans l'écran). **Un seul point de
 * lecture** : ni ce
 * fichier ni l'écran ne relisent `relicMainChoice`/`relicUniqueChoice`/
 * `relicMinUpgrade` séparément une fois cette fonction posée.
 *
 * ⚠️ `mode: 'off'` suit `ignoreArtifacts` (l'interrupteur « Activer
 * l'optimisation d'artéfacts » s'étend aux reliques, aucun interrupteur
 * propre). Sans `relicMainChoice` (recette antérieure à ce champ, ou
 * écran qui ne l'a pas encore posé), le défaut est `DEFAULT_RELIC_MAIN_CHOICE`
 * — la même source que l'écran, pour que les deux convergent sur la même
 * valeur à recette égale.
 */
export function recipeToRelicIntent(recipe: OptimizerRecipe): RelicIntent {
  const principale = recipe.relicMainChoice ?? DEFAULT_RELIC_MAIN_CHOICE;
  return {
    mode: recipe.ignoreArtifacts ? 'off' : principale === 'equipped' ? 'equipped' : 'recherche',
    principale,
    type: recipe.relicUniqueChoice ?? 'libre',
    seuil: recipe.relicMinUpgrade ?? DEFAULT_RELIC_MIN_UPGRADE,
  };
}

/**
 * La paire réelle que le Mode A choisirait pour l'ÉQUIPEMENT ACTUEL.
 *
 * ⚠️ **Évaluée sur le build courant, faute de mieux** : au moment où ces
 * paramètres se construisent, aucun build candidat n'existe encore. C'est un
 * représentant, pas la paire finale — d'où la revérification des minimums une
 * fois le vrai build trouvé (`respecteMinimums`).
 *
 * ⚠️ Les lignes verrouillées s'appliquent ICI aussi : chaque verrou mange un
 * emplacement de sous-propriété qui aurait pu porter une ligne de dégâts.
 * Une paire supposée qui les ignorerait noterait les candidats sur un
 * potentiel que la paire finale ne pourra pas atteindre.
 *
 * Rend `null` si aucun sort n'est calculable — l'appelant retombe alors sur
 * l'hypothèque.
 */
function paireReelle(recipe: OptimizerRecipe, loaded: LoadedMonster): ArtifactDetail[] | null {
  const a = artefactsDuCli(recipe, loaded);
  if (!a) return null;
  // Sort non calculable : on ne sait pas noter une paire. Repli sur
  // l'ancien comportement (voir `resolveArtifacts`) plutôt qu'une paire
  // arbitraire — comportement inchangé, `paireReelle` bail out ENTIÈREMENT
  // plutôt que de rabattre le régime sur `'aucun'` comme le fait l'écran.
  if (regimeArtefacts(recipe.objective) === 'degats_reels' && !a.degats) return null;
  return paireRepresentative(a.params);
}

/**
 * Le pendant CLI d'`artifactParams` (OptimizerSection.tsx) : le contexte de
 * choix des paires, dont l'`evaluer` note la paire REPRÉSENTATIVE, et le
 * contexte de dégâts sans profil d'artéfacts (`contexteDegatsArtefacts` de
 * l'écran). La paire supposée (`paireReelle`) et la résolution par build
 * (`resoudreEquipementCli`) en partent toutes deux, comme `searchArtifacts` et
 * la file de l'écran partent d'`artifactParams`.
 *
 * ⚠️ La note de la représentative vient du producteur de l'écran
 * (`evaluateursArtefactsFiche`), jamais d'un `evaluerPourRegime`
 * assemblé ici : le CLI ne compterait l'effet unique de la
 * relique de la fiche qu'en PV effectifs, l'écran aussi en « Dégâts réels ».
 * `null` : espèce introuvable.
 */
export function artefactsDuCli(
  recipe: OptimizerRecipe,
  loaded: LoadedMonster
): { params: ArtifactSearchParams; degats: DegatsContext | null; element: ElementKey } | null {
  const espece = loadMonstersList().find((m) => m.com2usId === loaded.com2usId);
  if (!espece) return null;
  // ⚠️ Contexte construit avec l'équipement PORTÉ, uniquement pour obtenir le
  // profil de sort et les passifs — `artefacts` est recalculé par paire dans
  // `evaluer`, donc la valeur passée ici n'influence pas le choix. `null` hors
  // « Dégâts réels » ou sans sort calculable (`buildRealDamageContext`).
  const ctx = buildRealDamageContext(recipe, loaded.com2usId, loaded.gear.artifacts);
  const degats = ctx ? (({ artefacts: _artefacts, ...sansArtefacts }) => sansArtefacts)(ctx) : null;
  // Les auras propres des runes PORTÉES — comme l'écran
  // (`aurasPropresFiche`).
  const propres = aurasPropresDesRunes(loaded.gear.runes);
  const { representatif } = evaluateursArtefactsFiche(
    loaded.gear,
    recipe.objective,
    propres,
    degats,
    { setup: recipe.damageSetup ?? DEFAULT_DAMAGE_SETUP, element: espece.element },
    ctx?.monsterWide.combatStats
  );
  return {
    params: paramsArtefacts(recipe, loaded, { element: espece.element, archetype: espece.archetype }, representatif),
    degats,
    element: espece.element,
  };
}

/**
 * « Vérifier toutes les combinaisons trouvées » lu dans la recette, pour la
 * file du CLI (`classerApresResolution`, classementCli.ts) — le pendant de
 * l'interrupteur de l'écran.
 *
 * ⚠️ **Le seul point de lecture du champ côté CLI**, avec le repli de l'écran
 * (`?? false`) : une recette exportée avant ce champ ne le porte pas. Il
 * n'entre pas dans `SearchParams` — le moteur de runes l'ignore, seule la file
 * le lit (`cibleDeLaFile`) —, d'où cette fonction plutôt qu'un champ de
 * `recipeToSearchParams`.
 */
export function toutVerifierDeLaRecette(recipe: OptimizerRecipe): boolean {
  return recipe.verifierToutesLesCombinaisons ?? false;
}

/**
 * La résolution de l'équipement par build du CLI — celle de la file de
 * l'écran (`resoudreEquipement`, OptimizerSection.tsx), par le même
 * producteur (`entreeResolutionDuBuild`, relicQueue.ts) et la même partie
 * pure (`resoudreEquipementDuBuild`) : paire ET relique ensemble en mode
 * `recherche` (rejet des couples infaisables, stats recalculées avec le
 * couple retenu), paire seule avec la relique de la fiche sinon.
 *
 * Entrées, chacune le pendant de celle de l'écran : la fiche
 * (`loaded.gear` ↔ `selected.gear`), le contexte de paires (`artefactsDuCli`
 * ↔ `artifactParams`), le régime effectif (`regimeEquipementDe`, critère =
 * l'objectif : le CLI trie par l'objectif), les conditions avec auras et le
 * contexte relique de la recherche lancée (`params.requirement`,
 * `params.relicContext`).
 *
 * `null` là où l'écran n'a pas de file : optimisation d'artéfacts coupée
 * (`ignoreArtifacts`, qui met aussi la relique en mode `off`) sans contrainte
 * de speed tune, ou espèce introuvable.
 *
 * `options.diagnostic` : un build rejeté porte le diagnostic du calcul
 * exhaustif (son meilleur couple au score), que l'écran ne calcule jamais ;
 * un build conforme reste résolu par le chemin de l'app. Absent : le chemin
 * de l'app, à l'identique.
 */
export function resoudreEquipementCli(
  recipe: OptimizerRecipe,
  loaded: LoadedMonster,
  params: SearchParams,
  options: { diagnostic?: boolean } = {}
): ((c: BuildCandidate) => ResultatArtefacts) | null {
  // Sous une contrainte de speed tune, la paire portée se juge encore contre
  // la zone, comme à l'écran (`handleSearch`, `resolution`).
  if (recipe.ignoreArtifacts && !recipe.speedTune) return null;
  const a = artefactsDuCli(recipe, loaded);
  if (!a) return null;
  const regime = regimeEquipementDe(regimeArtefacts(recipe.objective), a.degats != null);
  const runeById = new Map(params.pool.map((r) => [r.id, r]));
  const exclusive = { setup: recipe.damageSetup ?? DEFAULT_DAMAGE_SETUP, element: a.element };
  // Les caches de la file de l'écran : un jeu pour toute la
  // résolution de cette recette, comme l'écran pour une signature.
  const caches = nouveauxCachesResolution();
  const resoudre = options.diagnostic
    ? (e: EntreeResolution) => resoudreEquipementDuBuildRapide(e, undefined, { diagnostic: true })
    : resoudreEquipementDuBuild;
  return (c) =>
    resoudre(
      entreeResolutionDuBuild({
        fiche: loaded.gear,
        // Une rune absente du pool est ignorée, comme à l'écran.
        runes: c.runeIds.map((id) => runeById.get(id)!).filter(Boolean),
        artifactParams: a.params,
        regime,
        degats: a.degats,
        exclusive,
        requirement: params.requirement,
        relicContext: params.relicContext,
        caches,
      })
    );
}

/**
 * L'`ArtifactSearchParams` du CLI — factorisé pour que la paire supposée
 * (`paireReelle`) et les bornes de faisabilité (`resolveArtifactBounds`)
 * partent EXACTEMENT du même contexte.
 *
 * ⚠️ **Le producteur de l'écran** (`parametresArtefactsFiche`,
 * artifactFiche.ts), jamais un assemblage local : jusque-là, ce
 * second constructeur ne neutralisait pas les verrous quand les deux
 * emplacements sont figés, et rejetait chaque build d'une recette que
 * l'écran résolvait. Seul écart
 * documenté : le CLI n'a pas de liste de travail, donc aucun artéfact
 * réservé (`AUCUN_ARTEFACT_RESERVE`).
 */
function paramsArtefacts(
  recipe: OptimizerRecipe,
  loaded: LoadedMonster,
  porteur: PorteurArtefact,
  evaluer: (arts: ArtifactDetail[]) => number
): Parameters<typeof paireRepresentative>[0] {
  return {
    ...parametresArtefactsFiche({
      porteur,
      inventaire: loaded.allArtifacts,
      reserves: AUCUN_ARTEFACT_RESERVE,
      equipes: loaded.gear.artifacts,
      // Toujours vrai ici (les appelants s'arrêtent sur `ignoreArtifacts`),
      // dit pour que le producteur décide comme à l'écran.
      optimiserArtefacts: !recipe.ignoreArtifacts,
      principaleParSorte: recipe.artifactMainByKind,
      // ⚠️ `?? []` : une recette exportée AVANT ce champ ne le porte pas.
      lignesVerrouillees: recipe.lignesVerrouillees ?? [],
      damageSetup: recipe.damageSetup ?? DEFAULT_DAMAGE_SETUP,
      maxStats: recipe.requirement.maxStats ?? {},
      // Le sort résolu comme à l'écran (`resolvedSkill`), quel que soit
      // l'objectif : la même source, `resolveDamageSkill`.
      sortDegats: resolveDamageSkill(monsterDamageSkills(loadMonsterSkills(loaded.com2usId)), recipe.damageSetup?.skillCom2usId ?? null)?.skillCom2usId ?? null,
      // La contrainte de la recette, comme l'écran la pose : le 206
      // incomparable, son verrou retiré, la zone jugée à la résolution.
      speedTune: recipe.speedTune ?? null,
      // Les sorts de la précision par sort, comme l'écran (`sortsPrecisionActifs`).
      sortsPrecision: sortsPrecisionActifs(recipe.sortsPrecision ?? [], recipe.requirement.minStats),
    }),
    evaluer,
  };
}

/**
 * Ce que l'INVENTAIRE d'artéfacts peut apporter, borné des deux côtés — ce qui
 * décide de la FAISABILITÉ (voir `SearchParams.artifactBounds`).
 *
 * ⚠️ Pendant EXACT de `searchArtifactBounds` (OptimizerSection.tsx). Le CLI
 * doit produire les mêmes bornes que l'écran, sinon il rejouerait un moteur
 * plus contraint que celui qui tourne réellement — exactement le genre de
 * divergence silencieuse que ce fichier existe pour empêcher.
 *
 * `undefined` quand la recette ignore les artéfacts, quand l'espèce est
 * introuvable, ou quand aucune condition n'est posée : le moteur retombe alors
 * sur l'apport de la paire représentative, comportement d'avant la borne
 * par stat.
 */
export function resolveArtifactBounds(
  recipe: OptimizerRecipe,
  loaded: LoadedMonster
): BornesArtefacts | undefined {
  // ⚠️ Sans recherche, il n'y a qu'UNE paire possible : celle qui est portée.
  // `undefined` fait retomber le moteur sur son apport, des deux côtés — c'est
  // exactement la borne juste, et il n'y a rien à balayer.
  if (recipe.ignoreArtifacts) return undefined;
  const espece = loadMonstersList().find((m) => m.com2usId === loaded.com2usId);
  if (!espece) return undefined;
  const avecMinimum = (Object.keys(recipe.requirement.minStats) as StatKey[]).filter(
    (k) => (recipe.requirement.minStats[k] ?? 0) > 0
  );
  const avecMaximum = (Object.keys(recipe.requirement.maxStats ?? {}) as StatKey[]).filter(
    (k) => (recipe.requirement.maxStats?.[k] ?? 0) > 0
  );
  if (avecMinimum.length === 0 && avecMaximum.length === 0) return undefined;
  // ⚠️ L'`evaluer` passé ici n'a aucune importance : `bornesArtefacts` le
  // remplace par l'apport de chaque stat. Seuls comptent les AUTRES champs
  // (éligibilité, filtre de principale, verrous, amplifications).
  const params = paramsArtefacts(
    recipe,
    loaded,
    { element: espece.element, archetype: espece.archetype },
    (arts) => arts.reduce((n, a) => n + a.main.value, 0)
  );
  return bornesArtefacts(params, avecMinimum, avecMaximum);
}

/**
 * Les stats lues par les lignes 218–221 des artéfacts que la résolution peut
 * équiper — `SearchParams.statsLignesArtefactsEquipables`, par le producteur
 * de l'écran (`statsLignesArtefactsEquipables`, artifactFiche.ts), sur le même contexte de paires
 * (`artefactsDuCli`).
 *
 * ⚠️ Écart documenté : sans liste de travail, aucun artéfact réservé — l'union
 * du CLI peut être plus large que celle de l'écran, jamais plus étroite.
 *
 * `undefined` sous `ignoreArtifacts` : la paire est FIGÉE sur les pièces
 * portées (`resolveArtifacts`), que le moteur lit déjà dans
 * `SearchParams.artifacts` ; et quand l'espèce est introuvable.
 */
export function resolveStatsLignesArtefacts(recipe: OptimizerRecipe, loaded: LoadedMonster): StatKey[] | undefined {
  if (recipe.ignoreArtifacts) return undefined;
  const a = artefactsDuCli(recipe, loaded);
  return a ? statsLignesArtefactsEquipables(a.params) : undefined;
}

// Même logique que `pool` (OptimizerSection.tsx) : `excludeUsedRunes` coché
// → exclut les runes déjà utilisées dans `recipe.excludeUsedScope` (RTA/
// Défenses siège/Box, un seul à la fois — voir `autoExcludedRuneIds`) ;
// décoché (défaut de l'écran) → tout l'inventaire. `exclusionData` (box +
// RTA + siège + monsterById) n'est nécessaire que si `excludeUsedRunes` est
// coché OU si `excludedSelectors` (exclusion MANUELLE, voir
// optimizerExclusion.ts) n'est pas vide — omis dans l'un ou l'autre cas,
// une erreur explicite plutôt qu'un repli silencieux sur le pool complet.
// ⚠️ `String(loaded.unitId)` : même format que `BoxItem.key` (voir son
// usage dans `resolveExcludedRuneIds`) — `loaded.unitId=-1` en RTA/siège
// (voir `loadRtaMonster`/`loadSiegeMonster`) est sans effet, cette garde ne
// compte que pour le périmètre box. Même correctif que
// `scripts/optimizer-search.ts` (commit `46867d7`) — signature à 4
// arguments obligatoires (`optimizerExclusion.ts`), sans défaut : un appel
// oublié échoue à `tsc --noEmit`, qui couvre `scripts/`.
export function resolvePool(
  recipe: OptimizerRecipe,
  loaded: LoadedMonster,
  exclusionData?: ExclusionSourceData
): RuneDetail[] {
  const auto = recipe.excludeUsedRunes
    ? (() => {
        if (!exclusionData) {
          throw new Error(
            'recipe.excludeUsedRunes=true : il faut fournir exclusionData (box + RTA + siège chargés) pour reproduire fidèlement cette exclusion automatique.'
          );
        }
        return autoExcludedRuneIds(recipe.excludeUsedScope, exclusionData, loaded.com2usId);
      })()
    : new Set<number>();
  const manual = (() => {
    if (recipe.excludedSelectors == null || recipe.excludedSelectors.length === 0) return new Set<number>();
    if (!exclusionData) {
      throw new Error(
        'recipe.excludedSelectors non vide : il faut fournir exclusionData (box + RTA + siège chargés) pour reproduire fidèlement ces exclusions manuelles.'
      );
    }
    return resolveExcludedRuneIds(recipe.excludedSelectors, exclusionData, String(loaded.unitId), loaded.com2usId);
  })();
  const filtre = auto.size === 0 && manual.size === 0 ? loaded.allRunes : loaded.allRunes.filter((r) => !auto.has(r.id) && !manual.has(r.id));
  // Même producteur que l'écran (`handleSearch`), même repli : rien de simulé.
  return poolDeRecherche(filtre, recipe.simulationRunes ?? SIMULATION_RUNES_AUCUNE);
}

// Stats à privilégier au pré-filtrage quand l'objectif est « Dégâts réels » —
// elles dépendent du SORT choisi, pas seulement du nom de l'objectif.
//
// ⚠️ Même logique que `objectiveStats` (OptimizerSection.tsx), et surtout
// **les mêmes fonctions** : `resolveDamageSkill` + `damageRelevantStats`
// (src/lib/damage.ts). Rien n'est réimplémenté ici — c'est précisément le
// genre de recopie qui a déjà fait diverger un script de l'écran en silence
// (voir AGENTS.md, « Conventions de code »).
export function resolveObjectiveStats(recipe: OptimizerRecipe, loaded: LoadedMonster): StatKey[] | undefined {
  if (recipe.objective !== 'degats_reels') return undefined;
  const detail = loadMonsterSkills(loaded.com2usId);
  const skills = monsterDamageSkills(detail);
  // ⚠️ `?? null` : une recette exportée AVANT ce champ n'a pas de
  // `damageSetup` — repli sur le sort par défaut, comme à l'import d'écran.
  const profile = resolveDamageSkill(skills, recipe.damageSetup?.skillCom2usId ?? null);
  // Mêmes passifs offensifs que l'écran (OptimizerSection.tsx) — sinon le
  // pré-filtrage CLI serait plus étroit que celui de l'écran pour la même
  // recette dès qu'un passif utilise une stat absente du sort de base. Même
  // chose pour les deux modificateurs monstre-wide liés à la VIT
  // (`critSiPlusRapide`/`bonusDegatsSelonVit`) : sans eux, un monstre comme
  // Sonia (dont AUCUN sort actif ne dépend de la VIT) ne verrait jamais la
  // VIT privilégiée par le CLI, contrairement à l'écran.
  const passifs = monsterOffensivePassives(detail);
  return damageRelevantStats(
    profile,
    passifs,
    recipe.damageSetup ?? DEFAULT_DAMAGE_SETUP,
    monsterCritSiPlusRapide(detail),
    monsterBonusDegatsSelonVit(detail),
    monsterCritRateSelonVit(detail),
    monsterBonusEcartDef(detail),
    monsterBonusFixeMaxHpPropre(detail) != null || monsterBonusSacrifice(detail) != null,
    monsterBonusDegatsSelonCr(detail),
    monsterBonusDegatsSelonDef(detail),
    monsterBonusSiAtqSeuil(detail),
    {
      bonusParEffetCible: monsterBonusParEffetCible(detail) ?? undefined,
      conditionsCombat: monsterConditionsCombat(detail),
      combatStats: monsterCombatStatProfiles(detail),
      critInterdit: monsterCritInterdit(detail),
    }
  );
}

const HARD_TIMEOUT_MS = 10 * 60 * 1000; // ⚠️ IDENTIQUE à HARD_TIMEOUT_MS (OptimizerSection.tsx).

// L'exigence envoyée au moteur, comme l'écran (`requirementAvecAuras`) : les
// auras et l'interdiction des broken sets, puis, sous une contrainte de speed tune, l'enveloppe de la zone
// (`exigenceSousSpeedTune`), puis la précision par sort
// (`exigencePrecisionParSort`, sur `piecesType` : `piecesTypeDuCli`). Une zone
// vide refuse la recherche, comme à l'écran.
export function exigenceDeLaRecette(recipe: OptimizerRecipe, piecesType: readonly (ArtifactDetail | null)[]): BuildRequirement {
  const avecAuras = avecInterdictionBroken(
    avecAurasConditions(recipe.requirement, recipe.damageSetup ?? DEFAULT_DAMAGE_SETUP, recipe.compterAurasResPre ?? true),
    recipe.interdireBroken ?? false
  );
  const sous = recipe.speedTune ? exigenceSousSpeedTune(avecAuras, recipe.speedTune) : avecAuras;
  if (!sous) throw new Error('Recette : la contrainte de speed tune ne laisse aucune vitesse (zone vide ou sets impossibles).');
  return exigencePrecisionParSort(sous, recipe.sortsPrecision ?? [], piecesType);
}

// Les pièces que l'emplacement Type peut recevoir, comme l'écran les lit
// (`candidatsParSorte` sur les paramètres de la fiche) : sans optimisation,
// la pièce portée seule ; espèce introuvable, la pièce portée aussi.
export function piecesTypeDuCli(recipe: OptimizerRecipe, loaded: LoadedMonster): (ArtifactDetail | null)[] {
  const a = artefactsDuCli(recipe, loaded);
  if (a) return candidatsParSorte(a.params, 'archetype');
  return [loaded.gear.artifacts.find((x) => x.kind === 'archetype') ?? null];
}

export function recipeToSearchParams(
  recipe: OptimizerRecipe,
  loaded: LoadedMonster,
  exclusionData?: ExclusionSourceData
): SearchParams {
  return {
    base: loaded.gear.base,
    artifacts: resolveArtifacts(recipe, loaded),
    // ⚠️ **Troisième constructeur de `artifactBounds`** (les autres :
    // `searchArtifactBounds` dans OptimizerSection.tsx, et le repli du moteur
    // quand il est absent). Sans cette ligne, le CLI figerait le choix
    // d'artéfact avant la recherche là où l'écran ne le fige plus — il
    // rejouerait donc un moteur qui n'existe plus, en silence.
    artifactBounds: resolveArtifactBounds(recipe, loaded),
    // Le pendant de l'écran (`handleSearch`) : les lignes 218–221 que la
    // dominance protège au-delà de la paire représentative.
    statsLignesArtefactsEquipables: resolveStatsLignesArtefacts(recipe, loaded),
    relic: loaded.gear.relic,
    // ⚠️ **Deuxième des trois producteurs de `relicContext`** (les
    // autres : `buildCaseSearchParams` de perfShared.ts, et l'écran). L'intention
    // vient d'UN seul point de lecture (`recipeToRelicIntent`), résolue contre la relique portée et l'inventaire du
    // compte — exactement ce que `relicOracleCli` fait pour l'oracle.
    relicContext: resoudreContexteRelique(recipeToRelicIntent(recipe),loaded.gear.relic, loaded.allRelics),
    pool: resolvePool(recipe, loaded, exclusionData),
    requirement: exigenceDeLaRecette(recipe, piecesTypeDuCli(recipe, loaded)),
    metric: recipe.metric,
    objective: recipe.objective,
    objectiveStats: resolveObjectiveStats(recipe, loaded),
    // Le filet de 10 minutes de l'écran, toujours (l'ancien `exhaustiveSearch`
    // est retiré par `parseOptimizerRecipe`).
    maxMs: HARD_TIMEOUT_MS,
    slotFilterCap: resolveSlotFilterCap(recipe.slotFilterPreset),
  };
}
