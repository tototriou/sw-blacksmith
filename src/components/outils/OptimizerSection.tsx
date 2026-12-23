import { useCallback, useLayoutEffect, useMemo, useRef, useState, useEffect, type ReactNode } from 'react';
import { Bouton, ConfirmDialog, Segmented } from '../../ui';
import { PinOff } from 'lucide-react';
import type { ContenuListeOptimizer, EquipeOptimizer } from '../../lib/optimizerMemberStorage';
import OptimizerEquipeDialog from './OptimizerEquipeDialog';
import OptimizerCreateListDialog from './OptimizerCreateListDialog';
import OptimizerImportButton, { type ImportFenetreOptimizer } from './OptimizerImportButton';
import type { ProducteurImportOptimizer, RapportImportOptimizer } from '../../lib/importEquipes';
import { sourcesImportEquipes, sourcesMesEquipes, sourcesRecommandations, type ContexteSourcesEquipes } from '../../lib/sourcesEquipesEnregistrees';
import { indexerInventaire, type EquipeEnregistree } from '../../lib/equipesEnregistrees';
import { ArtifactDetail, ArtifactKind, ARTIFACT_KINDS, ELEMENTS, RelicDetail, RuneDetail, Monster, RtaEntry, SiegeTeam, Reco, type GearSet } from '../../types';
import { computeStats } from '../../lib/stats';
import { compteAffichable, compteConfirmeDesComptes, pagesDesResultats, signatureArtefacts as calculerSignatureArtefacts } from '../../lib/artifactQueue';
import { etatReliqueDuBuild } from '../../lib/relicQueue';
import { resoudreContexteRelique } from '../../lib/relicOptim';
import { artifactConditionFloor, relicConditionFloor } from '../../lib/artifactConditionFloor';
import { contexteResultat, runesDuContexte, type ContexteResultat } from '../../lib/contexteResultat';
import { SIMULATION_RUNES_AUCUNE, empreinteSimulation, poolDeRecherche } from '../../lib/runesMaxees';
import {
  basculerEpingle, cleEpingle, cleMembreEpingles, epinglesDe, liberer, libererTout, numeroEpingle, placeLibre, type BuildEpingle,
} from '../../lib/epinglesOptimizer';
import { TAILLE_PAGE_CLASSEMENT, type CarteClassement } from '../../lib/classementCompact';
import { bornesMisesDeCote, bornesSousMesure, triDesResultats } from '../../lib/colonnesResultats';
import { avecBorne, colonneDisponible, objectifsMontres } from '../../lib/filtresResultats';
import { exigencePrecisionParSort, normaliserSortsPrecision, sortsPrecisionActifs, sortsPrecisionDisponibles } from '../../lib/precisionParSort';
import type { ColonneResultat } from '../../lib/colonnesResultats';
import {
  bornesArtefacts,
  candidatsParSorte,
  chercherPaires,
  meilleurCumulParLigne,
  type ArtifactSearchParams,
  nombreDePairesRetenues,
  paireRepresentative,
} from '../../lib/artifactOptim';
import { BoxItem } from '../../lib/applyAccount';
import { regimeArtefacts, regimeEquipementDe, type RegimeArtefacts } from '../../lib/artifactEvaluation';
import { evaluateursArtefactsFiche, parametresArtefactsFiche, piecesFigeesDe, sortesFigeesDe } from '../../lib/artifactFiche';
import {
  StatKey,
} from '../../lib/effects';
import {
  BuildRequirement,
  estimateSearchSpace,
  diagnoseFeasibility,
  StatFeasibility,
  rankBlockingConditions,
  BlockingConditionsDiagnosis,
  avecAurasConditions,
  avecInterdictionBroken,
  scoreDeReference,
  candidateMetricTotal,
  mesureDesRunes,
  aurasPropresParRunes,
  type SearchParams,
  RealDamageContext,
  type BuildCandidate,
} from '../../lib/runeBuildOptim';
import { plafondEfficienceDe } from '../../lib/efficiencePlafonnee';
import { capDeProfondeur, profondeurPermise } from '../../lib/profondeurExhaustive';
import { estBureau } from '../../lib/bureau';
import { DetailMonstre, chargerDetail } from '../../lib/monsterSkills';
import { rappelsBuffsDePassif } from '../../lib/buffsDePassif';
import { monsterBaseStats } from '../../lib/stats';
import {
  DEFAULT_DAMAGE_SETUP,
  aurasPropresDesRunes,
  damageRelevantStats,
  monsterBonusDegatsConditionnel,
  monsterBonusDegatsSelonCr,
  monsterBonusDegatsSelonDef,
  monsterBonusDegatsSelonVit,
  monsterBonusSiAtqSeuil,
  monsterSeuilsPassifEivor,
  monsterBonusDegatsStackable,
  monsterBonusEcartDef,
  monsterBonusFixeCiblePvMax,
  monsterBonusFixeMaxHpPropre,
  monsterBonusParEffetCible,
  monsterBonusParEffetPropre,
  monsterBonusSacrifice,
  monsterBonusStatFixe,
  monsterCritRateSelonVit,
  monsterCritInterdit,
  monsterCritSiPlusRapide,
  monsterConditionsCombat,
  monsterCombatStatProfiles,
  monsterDamageSkills,
  monsterModificateursVit,
  monsterOffensivePassives,
  resolveDamageSkill,
  resumeCibleDegatsRetenue,
  champsDuCombat,
  type DamageSetup,
  artifactDamageProfile,
} from '../../lib/damage';
import {
  ExclusionCandidate,
  ExclusionSelector,
  ExclusionSource,
  ExclusionSourceData,
  type OptimizerListMember,
  autoExcludedRuneIds,
  exemplaireSuivantEspece,
  exclusionCandidatesFor,
  exclusionSelectorKey,
  findValidatedBuild,
  otherValidatedArtifactIds,
  otherValidatedRuneIds,
  runesManquantesDuBuild,
  artefactsManquantsDuBuild,
  resolveExcludedRuneIds,
  resolveExclusionEntry,
} from '../../lib/optimizerExclusion';
import { buildOptimizerRecipe, mainsPourCeCompte, parseOptimizerRecipe, relicMainPourCeCompte } from '../../lib/optimizerRecipe';
import { delaiEffacementImport, type MessageImport } from '../../lib/messageImport';
import { DUREE_ATTENTION_MS, doitRappeler, echoAurasExternes, guideVersResPre } from '../../lib/aurasExternes';
import { jourLocal, telechargerTexte } from '../../lib/telechargement';
import {
  OptimizerState,
  DEFAULT_RELIC_MIN_UPGRADE,
  DEFAULT_RELIC_MAIN_CHOICE,
  criteresApresChangementEspece,
  relicIntentDepuisEtat,
  relicMainChoiceApresChangementExemplaire,
} from '../../hooks/useOptimizerState';
import { UseOptimizerLists } from '../../hooks/useOptimizerLists';
import { useRuneMetric } from '../../hooks/useRuneMetric';
import { useOvercapDisplay } from '../../hooks/useOvercapDisplay';
import { useMediaQuery, SOUS_LG, SOUS_SM } from '../../hooks/useMediaQuery';
import { type Selected as SelectionGear } from '../MonsterGear';
import { useHauteurDesCartes } from './BuildCandidateCard';
import DamageSetupModale from './DamageSetupModale';
import BoutonValiderBuild from './optimizer/BoutonValiderBuild';
import ListeEpingles from './optimizer/ListeEpingles';
import BandeauBuildValide from './optimizer/BandeauBuildValide';
import type { EtatValidation } from './optimizer/types';
import { CONFIGURABLE_SLOTS } from './optimizer/constantes';
import MonstreEquipementTelephone from './optimizer/MonstreEquipementTelephone';
import { type ExemplaireEtFicheProps } from './optimizer/ExemplaireEtFiche';
import MonsterSourcePicker from './MonsterSourcePicker';
import MonstreEquipement from './optimizer/MonstreEquipement';
import Conditions from './optimizer/Conditions';
import StatPrincipaleImposee from './optimizer/StatPrincipaleImposee';
import SetDeRunes from './optimizer/SetDeRunes';
import CriteresRecherche from './optimizer/CriteresRecherche';
import MeilleursArtefacts from './optimizer/MeilleursArtefacts';
import ArtefactsEtReliques from './optimizer/ArtefactsEtReliques';
import CarteEtatMonstre from './optimizer/CarteEtatMonstre';
import RunesDejaUtilisees from './optimizer/RunesDejaUtilisees';
import ExclusionMonstrePrecis from './optimizer/ExclusionMonstrePrecis';
import RunesImposees from './optimizer/RunesImposees';
import ExclusionRunesContenu from './optimizer/ExclusionRunesContenu';
import TitreExclusionRunes from './optimizer/TitreExclusionRunes';
import TitreReglagesAvances from './optimizer/TitreReglagesAvances';
import OptionsRechercheTelephone from './optimizer/OptionsRechercheTelephone';
import EstimationPool from './optimizer/EstimationPool';
import ObjectifEtActions from './optimizer/ObjectifEtActions';
import ProgressionRecherche from './optimizer/ProgressionRecherche';
import PaginationResultats from './optimizer/PaginationResultats';
import AvisRechercheTronquee from './optimizer/AvisRechercheTronquee';
import ConfirmationsLiberation from './optimizer/ConfirmationsLiberation';
import ReglagesAvancesContenu from './optimizer/ReglagesAvancesContenu';
import MonstresDeLaListe, { type MonstresDeLaListeProps } from './optimizer/MonstresDeLaListe';
import SelecteurListes from './optimizer/SelecteurListes';
import EnteteResultats from './optimizer/EnteteResultats';
import DiagnosticsSansResultat from './optimizer/DiagnosticsSansResultat';
import GrilleResultats from './optimizer/GrilleResultats';
import BandeDeTri, { type TriResultats } from './optimizer/TetesDeTri';
import TableauResultats, { CARTES_SOUS_LE_SEUIL, TABLEAU_VISIBLE, type LigneFiche } from './optimizer/TableauResultats';
import { valeursDeLaFiche } from '../../lib/valeursAffichees';
import MesuresDeLaFiche from './optimizer/MesuresDeLaFiche';
import BuildCandidateCard from './BuildCandidateCard';
import { useFormeResultats, type FormeResultats } from '../../hooks/useFormeResultats';
import { libelleColonne } from '../../lib/filtresAffichage';
import { Modale } from '../../ui';
import MessageImportRecette from './optimizer/MessageImportRecette';
import PageBureau from './optimizer/bureau/PageBureau';
import ListeDeTravailBureau from './optimizer/bureau/ListeDeTravailBureau';
import SetDeRunesCompact from './optimizer/bureau/SetDeRunesCompact';
import PrincipalesImposeesBureau from './optimizer/bureau/PrincipalesImposeesBureau';
import ConditionsBureau from './optimizer/bureau/ConditionsBureau';
import EtatMonstreEssentiels from './optimizer/bureau/EtatMonstreEssentiels';
import ArtefactsEtReliqueBureau from './optimizer/bureau/ArtefactsEtReliqueBureau';
import MeilleursArtefactsBureau from './optimizer/bureau/MeilleursArtefactsBureau';
import SetsAuraBureau from './optimizer/bureau/SetsAuraBureau';
import ExclusionRunesBureau from './optimizer/bureau/ExclusionRunesBureau';
import ReglagesAvancesBureau from './optimizer/bureau/ReglagesAvancesBureau';
import ExemplaireBureau from './optimizer/bureau/ExemplaireBureau';
import ObjectifEtRechercherBureau from './optimizer/bureau/ObjectifEtRechercherBureau';
import ResultatsBureau from './optimizer/bureau/ResultatsBureau';
import { attenteResultats, type ColonneReglage, type OngletBureau } from '../../lib/optimizerColonnes';
import { PREFIXE_FICHIER } from '../../marque';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { formatNombre } from '../../i18n/format';
import { useSpeedTuneMembre } from '../../hooks/useSpeedTuneMembre';
import { useSpeedTuneDepuisOptimizer } from '../../hooks/useSpeedTuneDepuisOptimizer';
import SpeedTuneModale from './SpeedTuneModale';
import SpeedTuneEncart from './optimizer/SpeedTuneEncart';
import { CODE_206, conflitVitesseMax, empreinteSpeedTune, enveloppeZone, exigenceSousSpeedTune } from '../../lib/contrainteSpeedTune';
import { bornesDuMembre, entreesDuGear, etatsSwiftDuCombo, gearDuBuildValide, validationTient } from '../../lib/speedTuneMembre';
import { exigenceDuTour } from '../../lib/exigenceTour';
import { problemesAjoutes, type Plage } from '../../lib/ordreEtTick';
import { combatDuGear, membresEnPlace, ticksDesLignes, tourDe } from '../../lib/toursOptimizer';
import { useOrdreEtTick } from '../../hooks/useOrdreEtTick';
import VitesseEncart from './optimizer/VitesseEncart';
import { textesTour } from './optimizer/textesTour';
import { nomElement } from '../../i18n/jeu';
import { phraseDegats } from '../../i18n/phrasesDegats';

interface Props {
  recommandations?: Reco[];
  box: BoxItem[];
  runes: RuneDetail[];
  // Inventaire COMPLET d’artéfacts, pas seulement ceux du monstre affiché :
  // le sélecteur de stat principale FILTRE cet inventaire au lieu
  // d’hypothéquer une pièce sans lignes d’effet (voir `searchArtifacts`).
  artifacts: ArtifactDetail[];
  // Inventaire COMPLET de reliques — même
  // rôle qu'`artifacts` ci-dessus pour la dimension relique : le pool que
  // `resoudreContexteRelique` filtre en mode `recherche`.
  relics: RelicDetail[];
  // Occupation par `rid` — combien d'exemplaires du compte portent CETTE
  // relique, affiché `n / 150` dans le détail d'une relique (AFFICHÉE,
  // jamais bloquante ni exclusive).
  relicUsageById: Record<number, number>;
  // Remontée dans App.tsx (voir useOptimizerState) : la page est démontée à
  // chaque changement d'onglet, comme les autres pages de l'app — sans cette
  // remontée, toute la saisie (monstre, conditions, résultats…) serait
  // perdue au moindre aller-retour vers un autre onglet.
  optimizer: OptimizerState;
  onImporterEquipe: OptimizerState['importerEquipe'];
  // Les sources de la fenêtre d'import que l'écran ne lit pas lui-même : les
  // decks de l'export, la prépa RTA entière, et les équipes de Mes équipes
  // (docs/02-app/transverse/feat-fenetre-import.md). Absent : la prépa, le
  // siège et la Box de l'écran, sans decks ni équipes enregistrées.
  importCommun?: { ctx: ContexteSourcesEquipes; equipes: readonly EquipeEnregistree[] };
  // « Enregistrer dans Mes équipes » (docs/02-app/compte/feat-equipes.md),
  // dans l'en-tête de chaque équipe de la liste.
  onEnregistrerEquipe?: (equipe: EquipeOptimizer) => void;
  // Pour l'exclusion manuelle de runes (RuneExclusionPicker) — RTA/Siège
  // n'étaient jusqu'ici jamais lus par cet écran, voir optimizerExclusion.ts.
  allMonsters: Monster[];
  rtaEntries: Record<string, RtaEntry>;
  siegeDefenseTeams: SiegeTeam[];
  siegeOffenseTeams: SiegeTeam[];
  // Listes de travail — remonté dans App.tsx pour les mêmes raisons
  // qu'`optimizer` (survit au démontage) ET pour persister sur disque (voir
  // useOptimizerLists.ts), ce qu'`optimizer` lui-même ne fait délibérément
  // pas.
  lists: UseOptimizerLists;
  // Nom du joueur dont le compte est chargé — écrit dans la recette exportée,
  // et comparé à l'import pour reconnaître une recette venue d'AILLEURS (voir
  // `OptimizerRecipe.wizardName`). `null` quand le compte n'en porte pas.
  accountName: string | null;
  // Panneau d'actions mobile « Options » — piloté par le bouton de la barre
  // de nav (voir App.tsx), même patron que RunesOptim.tsx. Réglages avancés
  // et Exclusion de runes y vivent au doigt ; en ligne (cartes) au bureau.
  menuOuvert: boolean;
  onFermerMenu: () => void;
  // Ouvre ce même panneau depuis l'écran — l'ouverture guidée au doigt vers
  // l'interrupteur des auras RES/PRE. Le panneau reste
  // piloté par App.tsx (son bouton vit dans la barre de nav) : l'écran ne
  // peut que le DEMANDER.
  onOuvrirMenu: () => void;
  /** Monstre à montrer dans le bouton « Options » quand sa ligne sort de l'écran. */
  onMonstreHorsVue?: (monstre: Monster | null) => void;
}


// Candidats de COMPTE pour une espèce précise, un tableau par source (Box/
// RTA/Défenses siège/Offenses siège) — fonction MODULE (pas un Hook) : appelée
// directement depuis les gestionnaires qui changent d'espèce (recherche
// bestiaire, import de recette) pour résoudre l'exemplaire SANS attendre le
// rendu suivant (`selectedId`/`speciesMonster` n'auraient pas encore la
// nouvelle valeur dans le même appel), et pour la disponibilité d'une espèce
// dans la recherche.
// ⚠️ Box : `item.gear` truthy suffit (PAS `item.gear.runes.length>0`,
// contrairement à `exclusionCandidatesFor`) — un monstre possédé mais
// totalement nu reste une entrée Box valide (cas « construire un build
// depuis rien », déjà permis avant ce remaniement). ⚠️ RTA/siège :
// `requireRunes: false` (bug signalé — un monstre assigné à un deck
// d'offense siège mais non runé ne voyait pas son exemplaire proposé ici,
// alors que Box l'autorise juste au-dessus pour le même cas) — `exclusion
// CandidatesFor` garde son défaut `requireRunes: true` pour SON autre
// appelant (« Exclure les runes d'un monstre », où une entrée sans rune n'a
// rien à exclure).
function speciesCandidatesBySource(
  com2usId: number | null,
  box: BoxItem[],
  exclusionData: ExclusionSourceData
): Record<ExclusionSource, ExclusionCandidate[]> {
  if (com2usId == null) return { box: [], rta: [], 'siege-defense': [], 'siege-offense': [] };
  const boxCandidates: ExclusionCandidate[] = box
    .filter((item) => item.gear && item.monster.com2usId === com2usId)
    .map((item) => ({ selector: { source: 'box' as const, unitKey: item.key }, monster: item.monster, gear: item.gear! }));
  return {
    box: boxCandidates,
    rta: exclusionCandidatesFor('rta', exclusionData, null, null, false).filter((c) => c.monster.com2usId === com2usId),
    'siege-defense': exclusionCandidatesFor('siege-defense', exclusionData, null, null, false).filter((c) => c.monster.com2usId === com2usId),
    'siege-offense': exclusionCandidatesFor('siege-offense', exclusionData, null, null, false).filter((c) => c.monster.com2usId === com2usId),
  };
}

// Un sélecteur `unowned` pour une espèce absente des 4 sources du compte —
// demande explicite (« ajouter un monstre qu'on ne possède pas dans une
// liste : le joueur a obtenu le monstre et veut essayer des runages de
// teams sans avoir mis à jour son json »). `null` dès que l'espèce est
// possédée QUELQUE PART (même une seule source, même ambiguë) : ne
// masque JAMAIS un exemplaire réel derrière un sélecteur `unowned` — la
// désambiguïsation normale garde la main.
// Factorisé : utilisé aux 3 points d'entrée qui choisissent une espèce
// (recherche bestiaire, continuité au montage, import de recette).
function unownedSelectorIfNoneOwned(monster: Monster, box: BoxItem[], exclusionData: ExclusionSourceData): ExclusionSelector | null {
  const candidates = speciesCandidatesBySource(monster.com2usId, box, exclusionData);
  const possedeQuelquePart = Object.values(candidates).some((list) => list.length > 0);
  return possedeQuelquePart ? null : { source: 'unowned', monsterId: String(monster.id) };
}

// L'exemplaire au montage de l'écran, d'après celui mémorisé
// (`useOptimizerState`) : `undefined` = le garder, il se résout encore contre
// le compte et désigne bien l'espèce choisie ; sinon son remplaçant, par la
// règle du choix d'une espèce — premier exemplaire Box, `unowned` si
// l'espèce n'est possédée nulle part, `null` si elle l'est ailleurs qu'en Box
// (à désambiguïser).
export function exemplaireAuMontage(
  species: Monster,
  memorise: ExclusionSelector | null,
  box: BoxItem[],
  exclusionData: ExclusionSourceData
): ExclusionSelector | null | undefined {
  const resolu = memorise ? resolveExclusionEntry(memorise, exclusionData) : null;
  if (resolu && resolu.monster.com2usId === species.com2usId) return undefined;
  const boxCandidates = speciesCandidatesBySource(species.com2usId, box, exclusionData).box;
  return boxCandidates[0]?.selector ?? unownedSelectorIfNoneOwned(species, box, exclusionData);
}

// Deux builds portent-ils EXACTEMENT le même jeu de 6 runes (peu importe
// l'ordre) ? Sert à repérer, parmi les candidats affichés, celui qui EST le
// build déjà validé pour ce monstre — un simple `===` sur les
// tableaux ne suffirait pas, `runeIds` n'est jamais garanti dans le même
// ordre d'un calcul à l'autre.
/**
 * Même ensemble d'ids ? Sert aux runes ET aux artéfacts — c'est la même
 * question, et un build validé mémorise les deux (`ValidatedBuild.runeIds`,
 * `ValidatedBuild.artifactIds`).
 */
/**
 * Sur QUOI la paire d’artéfacts doit-elle être optimisée, pour un critère de
 * classement donné ?
 *
 * ⚠️ **Un artéfact ne peut bouger que PV, ATQ et DEF** — sa stat principale
 * est plate et ne porte rien d’autre (`ARTIFACT_MAIN`, effects.ts). Tous les
 * autres critères (efficience, VIT, TC, DCC, RES, PRE) sont donc INSENSIBLES
 * à la paire : ils partagent un seul régime, `'aucun'`, et basculer de l’un à
 * l’autre ne doit RIEN recalculer.
 *
 * ⚠️ **Les stats plates sont un régime à part entière, et c’était un défaut.**
 * Trier par ATQ classait sur une ATQ dont la paire avait été choisie par la
 * somme des principales : PV+1500 × 2 (somme 3000) gagnait contre ATQ+100 × 2
 * (somme 200), alors que c’est la seconde qui maximise la valeur affichée.
 * Même défaut d’ordre que celui de la paire notée par la somme des
 * principales (docs/03-developpeur/optimizer/, « Régime de la
 * paire »), transposé au tri.
 *
 * ⚠️ Le régime sert AUSSI de clé de cache (`signatureArtefacts`) : deux
 * critères ne la partagent que si la paire optimale est démontrablement la
 * même. Trop regrouper afficherait une paire périmée.
 *
 * `RegimeArtefacts`/`regimeArtefacts`/`evaluerPourRegime` vivent dans
 * `artifactEvaluation.ts` — UNE seule définition, partagée avec le CLI
 * (`scripts/lib/recipeToSearchParams.ts`), pour que les deux ne puissent
 * plus diverger silencieusement (docs/03-developpeur/optimizer/).
 */

function memesIds(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort((x, y) => x - y);
  const sb = [...b].sort((x, y) => x - y);
  return sa.every((v, i) => v === sb[i]);
}

// Outil « Optimizer » : cherche, parmi les runes du compte, la (les)
// meilleure(s) combinaison(s) de 6 pour un monstre, un combo de sets et des
// minimums de stats donnés. Voir docs/02-app/optimizer/.
const AUCUNE_RECOMMANDATION: Reco[] = [];
const AUCUNE_CARTE: CarteClassement[] = [];
const SANS_TICKS: ReadonlyMap<string, Plage> = new Map();

export default function OptimizerSection({ recommandations = AUCUNE_RECOMMANDATION, box, runes, artifacts, relics, relicUsageById, optimizer, onImporterEquipe, importCommun, allMonsters, rtaEntries, siegeDefenseTeams, siegeOffenseTeams, lists, accountName, menuOuvert, onFermerMenu, onOuvrirMenu, onMonstreHorsVue, onEnregistrerEquipe }: Props) {
  const textes = useTraduction();
  const langue = useLangue();
  const jeu = textes.jeu;
  const os = textes.optimizer.section;
  const [rapportImport, setRapportImport] = useState<RapportImportOptimizer | null>(null);
  // Zone C du téléphone (« Gérer mes listes »), repliée par défaut.
  const [zoneCOpen, setZoneCOpen] = useState(false);
  // « Meilleurs artéfacts offensifs pour ce build » au téléphone, replié par défaut.
  const [artefactsOuverts, setArtefactsOuverts] = useState(false);
  // Éclat bref de « Gérer mes listes » et de la liste active après un import.
  const [eclatImport, setEclatImport] = useState(false);
  useEffect(() => {
    if (!eclatImport) return;
    const id = setTimeout(() => setEclatImport(false), 1400);
    return () => clearTimeout(id);
  }, [eclatImport]);
  const importerDepuisEcran = useCallback((produire: ProducteurImportOptimizer, cible?: string) => {
    const rapport = onImporterEquipe(produire, cible);
    setRapportImport(rapport);
    if (rapport.listeCreee || rapport.listeCompletee) {
      // La liste créée s'affiche aussitôt au téléphone, dépliée et illuminée ;
      // le bouton d'import confirme lui-même (OptimizerImportButton).
      setZoneCOpen(true);
      setEclatImport(true);
    }
    return rapport;
  }, [onImporterEquipe]);
  const metric = useRuneMetric();
  // Réglage d'application : ce que le panneau de stats écrit de Taux Crit,
  // RES et Précision, que les bornes des résultats comparent.
  const afficherDepassement = useOvercapDisplay();
  // ⚠️ Ne sert PAS aux `Segmented` — ils se resserrent tout seuls
  // en mesurant la place qu'ils reçoivent (voir `Segmented.tsx`), ce qu'un
  // seuil de FENÊTRE ne pouvait pas voir. Reste utilisé par les vignettes
  // d'effet de `DamageSetupCard`, dont la disposition (et pas seulement la
  // taille du texte) change au format étroit.
  const etroit = useMediaQuery(SOUS_SM);
  const {
    selectedId,
    setSelectedId,
    setGearSource,
    sourceSelector: selecteurMemorise,
    setSourceSelector,
    comboSets,
    setComboSets,
    setPickerInvalid,
    setSetPickerInvalid,
    minStats,
    setMinStats,
    maxStats,
    setMaxStats,
    excludeBase,
    setExcludeBase,
    optimiserArtefacts,
    setOptimiserArtefacts,
    artifactMainByKind,
    setArtifactMainByKind,
    relicMainChoice,
    setRelicMainChoice,
    relicUniqueChoice,
    setRelicUniqueChoice,
    relicMinUpgrade,
    setRelicMinUpgrade,
    lignesVerrouillees,
    setLignesVerrouillees,
    sortsPrecision,
    setSortsPrecision,
    mainStatsBySlot,
    setMainStatsBySlot,
    lockedRunes,
    setLockedRunes,
    objective,
    setObjective,
    damageSetup: damageSetupPersonnel,
    setDamageSetup,
    compterAurasResPre,
    setCompterAurasResPre,
    critereArtefacts,
    setCritereArtefacts,
    excludeUsedRunes,
    setExcludeUsedRunes,
    excludeUsedScope,
    setExcludeUsedScope,
    excludedSelectors,
    setExcludedSelectors,
    verifierToutesLesCombinaisons,
    setVerifierToutesLesCombinaisons,
    simulationRunes,
    setSimulationRunes,
    interdireBroken,
    setInterdireBroken,
    plafonnerEfficience,
    setPlafonnerEfficience,
    sortBy,
    setSortBy,
    sensTri,
    setSensTri,
    bornesResultats,
    setBornesResultats,
    resultsPage,
    setResultsPage,
    slotFilterPreset,
    setSlotFilterPreset,
    diagnoseBlockingEnabled,
    setDiagnoseBlockingEnabled,
    stoppedManually,
    setStoppedManually,
    openDetailKey,
    setOpenDetailKey,
    epingles,
    setEpingles,
    importDuCompte,
    traiterReliqueImportee,
    search,
    resetSearch,
    effacerResultats,
    lireCombatMembre,
  } = optimizer;
  // Les bornes que la vue applique et que l'écran montre : une borne
  // d'« Efficience » posée sous l'autre mesure est mise de côté, sans
  // conversion, et revient au retour à sa mesure (`bornesSousMesure`).
  const bornesVue = useMemo(() => bornesSousMesure(bornesResultats, metric), [bornesResultats, metric]);
  const combatMembre = useMemo(() => lireCombatMembre(),
    // Le getter lit les refs vivantes du hook ; ces dépendances publient
    // leurs changements sans recopier le lead d'équipe dans l'état personnel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lireCombatMembre, damageSetupPersonnel, lists.teams, lists.listContents, lists.activeListId, lists.lists, optimizer.proprietaireCriteres, box, rtaEntries, siegeDefenseTeams, siegeOffenseTeams, allMonsters]);
  const damageSetup = combatMembre.setup;
  // `relicContextRecherche` : le contexte relique de la recherche LANCÉE
  // — `undefined` tant que l'écran n'en pose pas dans `run()` ; la file de
  // résolution le lit ici, jamais dans les trois champs.
  const { status, result, progress, refusal, relicContext: relicContextRecherche, run, stop } = search;

  // Tous les monstres du BESTIAIRE, indexés par id — la recherche du
  // monstre à optimiser résout une ESPÈCE dans TOUT le bestiaire
  // (monstre possédé ou non), pas seulement dans les 4 sources du compte.
  // Indexé par `String(monster.id)` — même clé que
  // `RtaEntry.monsterId`/`SiegeSlot.monsterId` (voir applyAccount.ts).
  // Recalculé seulement si la liste de monstres change, pas à chaque rendu.
  const monsterById = useMemo(() => {
    const m = new Map<string, Monster>();
    for (const mon of allMonsters) m.set(String(mon.id), mon);
    return m;
  }, [allMonsters]);

  // L'ESPÈCE choisie par la recherche — nom, icône, stats de base, sorts,
  // indépendamment de toute source du compte. Le choix RÉEL de l'exemplaire
  // (build précis dans Box/RTA/Défenses siège/Offenses siège) est résolu
  // plus bas (`selected`) — une espèce non possédée reste
  // sélectionnable ici (`selected` retombe alors sur ses stats de base 6★,
  // voir `monsterBaseStats`).
  const speciesMonster = selectedId ? (monsterById.get(selectedId) ?? null) : null;

  // ── Objectif « Dégâts réels » ────────────────────────────────────────
  // Fiche de compétences du monstre choisi. ⚠️ Chargée pour TOUT monstre
  // sélectionné, pas seulement quand l'objectif est « Dégâts réels » : sans
  // ça, choisir l'objectif afficherait un panneau vide le temps d'un
  // aller-retour réseau, juste après le clic. `chargerDetail` met en cache
  // (y compris les absences), donc ce préchargement ne coûte rien à la
  // seconde visite.
  const [skillDetail, setSkillDetail] = useState<DetailMonstre | null>(null);
  const [skillLoading, setSkillLoading] = useState(false);
  const selectedCom2usId = speciesMonster?.com2usId ?? null;
  useEffect(() => {
    let vivant = true;
    setSkillLoading(true);
    chargerDetail(selectedCom2usId).then((d) => {
      // ⚠️ Garde de démontage/changement de monstre : on peut changer de
      // monstre avant la fin du chargement, et écrire l'ancienne fiche
      // écraserait la bonne (même garde que MonsterDetailDialog.tsx).
      if (!vivant) return;
      setSkillDetail(d);
      setSkillLoading(false);
    });
    return () => {
      vivant = false;
    };
  }, [selectedCom2usId]);

  const damageSkills = useMemo(() => monsterDamageSkills(skillDetail), [skillDetail]);
  // Les sorts que la précision par sort propose (pastilles grisées sinon).
  const sortsDisponiblesPrecision = useMemo(
    () => sortsPrecisionDisponibles(skillDetail?.com2usId === selectedCom2usId ? skillDetail.competences : null),
    [skillDetail, selectedCom2usId]
  );
  // Rappel « tel passif pose tel buff » d'« État de mon monstre » :
  // affichage seul, aucun calcul ne le lit. ⚠️ Garde
  // sur l'identité de la fiche : au changement de monstre, l'ancienne reste
  // en mémoire le temps du chargement, et son rappel ne doit pas s'afficher
  // sous le nouveau monstre.
  const rappelsBuffs = useMemo(
    () => (skillDetail?.com2usId === selectedCom2usId ? rappelsBuffsDePassif(skillDetail, textes) : []),
    [skillDetail, selectedCom2usId, textes]
  );
  // Le sort RÉELLEMENT retenu — `resolveDamageSkill` est la source unique de
  // cette résolution, partagée avec la relecture d'une recette en ligne de
  // commande (scripts/lib/recipeToSearchParams.ts).
  const resolvedSkill = useMemo(
    () => resolveDamageSkill(damageSkills, damageSetup.skillCom2usId),
    [damageSkills, damageSetup.skillCom2usId]
  );
  /**
   * Quel build de résultat est actuellement COMPARÉ à la référence — sa clé
   * de runes, ou `null`. Un seul à la fois : deux comparaisons ouvertes
   * n'auraient pas de sens, elles partagent la même référence.
   *
   * ⚠️ **La référence, c'est la fiche affichée**, et ça suffit à couvrir les
   * deux cas demandés. `selected.gear` EST déjà le build validé quand il en
   * existe un (substitution des runes ET des artéfacts, voir le `useMemo` de
   * `selected`), et l'équipement réel sinon. Recalculer ici « validé sinon
   * courant » aurait dupliqué cette résolution — et raté le cas « Voir le
   * runage réellement porté », qui la désactive exprès.
   */
  const [compareKey, setCompareKey] = useState<string | null>(null);
  // La description du combat sort du flux (voir DamageSetupModale.tsx) : cet
  // état dit seulement si elle est ouverte.
  const [setupOuvert, setSetupOuvert] = useState(false);
  // `EtatMonstre` écrit un PATCH, là où `DamageSetupCard` reçoit le `setState`
  // entier — même état, deux vues (voir EtatMonstre.tsx).
  const majDamageSetup = (patch: Partial<DamageSetup>) => {
    const { leaderSkill, ...personnel } = patch;
    if ('leaderSkill' in patch) optimizer.modifierLeadMembre(leaderSkill);
    if (Object.keys(personnel).length) setDamageSetup(s => ({ ...s, ...personnel }));
  };
  /**
   * Ce que l'état du monstre suppose, en une ligne — l'écho posé dans le
   * sous-titre de la fenêtre « Dégâts réels ».
   *
   * ⚠️ **En lecture seule, jamais des contrôles.** Les réglages manuels vivent dans
   * la carte « État de mon monstre » ; les compétences viennent du contenu
   * de la liste. Rendre ces réglages AUSSI dans la fenêtre en
   * ferait deux exemplaires vivants du même interrupteur, visibles en même
   * temps. Qui ouvre la fenêtre pour décrire un combat doit néanmoins savoir
   * sous quelles hypothèses il travaille — d'où la phrase, et rien de plus.
   *
   * ⚠️ **Les auras externes y sont NOMMÉES par set** ;
   * l'écho les ignorait. Les activations propres du build, elles, se
   * résolvent par candidat : la fenêtre n'en connaît aucun, elle dit
   * seulement qu'elles s'ajoutent sur chaque résultat (`echoAurasExternes`).
   */
  const echoEtatMonstre = useMemo(() => {
    const bouts = [
      damageSetup.atkBuff && os.etatBuffs.atk,
      damageSetup.defBuff && os.etatBuffs.def,
      damageSetup.spdBuff && os.etatBuffs.spd,
      damageSetup.leaderSkill && `lead ${damageSetup.leaderSkill.stat} +${damageSetup.leaderSkill.pct} %`,
      damageSetup.summonerSkills && textes.degats.contenusInvocateur[damageSetup.summonerSkills],
    ].filter(Boolean);
    return os.etatMonstre(bouts.length > 0 ? bouts.join(' · ') : os.etatVide, echoAurasExternes(damageSetup.setsAuraExternes, textes));
  }, [damageSetup, textes, os]);
  const critInterdit = useMemo(() => monsterCritInterdit(skillDetail), [skillDetail]);
  /**
   * Ce que l'objectif « Dégâts réels » suppose, en une ligne — le résumé qui
   * remplace la carte dans le flux, et la rouvre au clic.
   *
   * ⚠️ **Des valeurs RÉSOLUES, jamais celles stockées.** `skillCom2usId`
   * désigne un sort d'un monstre DONNÉ : après un changement de monstre,
   * `resolveDamageSkill` retombe silencieusement sur le sort par défaut du
   * nouveau. Tant que la carte était affichée, on voyait le sort revenir au
   * défaut ; derrière une modale fermée, afficher l'identifiant stocké ferait
   * croire à un réglage qui n'est pas celui du calcul. On lit donc
   * `resolvedSkill`, la même source que le calcul lui-même.
   */
  const resumeCombat = useMemo(() => {
    const bouts: string[] = [];
    bouts.push(resolvedSkill ? `S${resolvedSkill.slot} ${phraseDegats(resolvedSkill.nom, textes.codeLangue)}` : os.aucunSort);
    // La cible calculée d'un sort à coup de zone curé (Blade Surge), quand ce
    // n'est pas la cible visée : celle que RETIENT le calcul pour le sort
    // RÉSOLU, même règle que le reste de cette ligne.
    const cibleRetenue = resolvedSkill && resumeCibleDegatsRetenue(resolvedSkill, damageSetup, textes);
    if (cibleRetenue) bouts.push(cibleRetenue);
    const cible = ELEMENTS.find((e) => e.key === damageSetup.enemyElement);
    bouts.push(cible ? os.contre(nomElement(jeu, cible.key)) : os.elementIgnore);
    bouts.push(`${jeu.stats.hp} ${formatNombre(damageSetup.enemyHp, langue)}`);
    // ⚠️ **La DEF et le critique seulement si le sort les CONSOMME**, via le
    // même prédicat que la fenêtre (`champsDuCombat`). Cette ligne affichait
    // « DEF 1000 » en dur — donc sur un S3 qui ignore la défense, où le champ
    // n'existe même pas dans la fenêtre qu'elle résume. Signalé à l'usage.
    const champs = champsDuCombat(resolvedSkill);
    if (champs.defEnnemie) bouts.push(`${jeu.stats.def} ${formatNombre(damageSetup.enemyDef, langue)}`);
    if (champs.crit && !critInterdit) {
      bouts.push(textes.degats.critModes[damageSetup.critMode] ?? damageSetup.critMode);
    }
    if (critInterdit) bouts.push(os.critiqueImpossible);
    // ⚠️ **Plus de buffs ici.** Cette ligne résume la FENÊTRE qu'elle rouvre,
    // et les buffs n'y sont plus — ils ont leurs propres contrôles, toujours
    // visibles, dans « État de mon monstre ». Les répéter en texte alors qu'ils
    // sont réglables trois cartes plus haut ne fait que du bruit.
    return bouts.join(' · ');
  }, [resolvedSkill, damageSetup, critInterdit, jeu, langue, os, textes]);
  // Passifs offensifs de CE monstre (Feng Yan, Sia, Roid… — voir
  // docs/02-app/degats-reels/) — indépendants du sort choisi, calculés dès
  // qu'une fiche est chargée, comme `damageSkills`.
  const offensivePassives = useMemo(() => monsterOffensivePassives(skillDetail), [skillDetail]);
  // Modificateurs monstre-wide liés à la VIT (Ciri Eau/Rigna/Magic Order
  // Swordsinger, Sonia/Battle Angel) — ne dépendent que de la fiche, pas des
  // artéfacts (contrairement à `artefactsDegats`, calculé plus bas après
  // `searchArtifacts`) : ils font travailler la VIT au pré-filtrage même
  // pour un sort dont la formule ne la lit pas (voir `damageRelevantStats`).
  const critSiPlusRapide = useMemo(() => monsterCritSiPlusRapide(skillDetail), [skillDetail]);
  const bonusDegatsSelonVit = useMemo(() => monsterBonusDegatsSelonVit(skillDetail), [skillDetail]);
  // Momo/Mage — le pourcentage EFFECTIF vit dans `damageSetup.stackPersonnalise`
  // (saisi par l'utilisateur), pas ici : ceci ne porte que la DÉTECTION du
  // passif (nom/plafond), comme les deux modificateurs ci-dessus.
  const bonusDegatsStack = useMemo(() => monsterBonusDegatsStackable(skillDetail), [skillDetail]);
  // Ciri (Feu)/MOS (Feu)/Reyka — Taux Crit selon la VIT, avec surplus
  // reversé en Dgts Crit. Lizardman/Glinodon — points flats de Taux
  // Crit/Dgts Crit, inconditionnels. Les deux touchent directement le
  // Taux/Dgts Crit à chaque instance, groupés en un seul objet pour
  // `computeTotalDamage`/`computeSkillDamageDetail` (voir `monsterWide`).
  const critRateSelonVit = useMemo(() => monsterCritRateSelonVit(skillDetail), [skillDetail]);
  const bonusStatFixe = useMemo(() => monsterBonusStatFixe(skillDetail), [skillDetail]);
  // Spear of Tenacity/Martial Arts Specialist/Sickle Blade/Sand Blade/
  // Calculated Sacrifice — modificateurs ADDITIFS au multiplicateur du sort
  // choisi, toujours actifs (aucun bouton), déduits du passif comme les deux
  // ci-dessus. Backup Code/Blessing of Curse — MULTIPLICATIFS selon un
  // compte d'effets (cible/soi) saisi par l'utilisateur, même famille que
  // `bonusParEffetCible` propre à un sort mais MONSTRE-WIDE ici.
  const bonusFixeCiblePvMax = useMemo(() => monsterBonusFixeCiblePvMax(skillDetail), [skillDetail]);
  const bonusEcartDef = useMemo(() => monsterBonusEcartDef(skillDetail), [skillDetail]);
  const bonusFixeMaxHpPropre = useMemo(() => monsterBonusFixeMaxHpPropre(skillDetail), [skillDetail]);
  const bonusSacrifice = useMemo(() => monsterBonusSacrifice(skillDetail), [skillDetail]);
  const bonusParEffetCibleMonstre = useMemo(() => monsterBonusParEffetCible(skillDetail), [skillDetail]);
  const bonusParEffetPropre = useMemo(() => monsterBonusParEffetPropre(skillDetail), [skillDetail]);
  const conditionsCombatMonstre = useMemo(() => monsterConditionsCombat(skillDetail), [skillDetail]);
  const combatStats = useMemo(() => monsterCombatStatProfiles(skillDetail), [skillDetail]);
  const monsterWide = useMemo(
    () => ({
      critRateSelonVit: critRateSelonVit ?? undefined,
      bonusStatFixe: bonusStatFixe ?? undefined,
      bonusFixeCiblePvMax: bonusFixeCiblePvMax ?? undefined,
      bonusEcartDef: bonusEcartDef ?? undefined,
      bonusFixeMaxHpPropre: bonusFixeMaxHpPropre ?? undefined,
      bonusSacrifice: bonusSacrifice ?? undefined,
      bonusParEffetCible: bonusParEffetCibleMonstre ?? undefined,
      bonusParEffetPropre: bonusParEffetPropre ?? undefined,
      conditionsCombat: conditionsCombatMonstre,
      combatStats,
      critInterdit,
    }),
    [
      critRateSelonVit,
      bonusStatFixe,
      bonusFixeCiblePvMax,
      bonusEcartDef,
      bonusFixeMaxHpPropre,
      bonusSacrifice,
      bonusParEffetCibleMonstre,
      bonusParEffetPropre,
      conditionsCombatMonstre,
      combatStats,
      critInterdit,
    ]
  );
  // Bonus conditionnel à bouton (Jin Kazama, Cyborg, Brownie Magician,
  // Astar, Jean, Kyle, Satoru Gojo, Werner, Zenitsu, Qilin Slasher, Panda
  // Warrior, Mi Ying…) — condition que l'app ne peut pas déduire (PV
  // propres, état d'un allié, tour précédent…), toggle dans `damageSetup.
  // passifsOffensifs` comme un passif `bonus`/`conditionnel` classique.
  const bonusDegatsConditionnel = useMemo(() => monsterBonusDegatsConditionnel(skillDetail), [skillDetail]);
  // Zenitsu Agatsuma (Ténèbres)/Qilin Slasher (Ténèbres) — même famille que
  // `bonusDegatsSelonVit`, mais selon le Taux Crit BRUT (voir
  // `monsterBonusDegatsSelonCr`).
  const bonusDegatsSelonCr = useMemo(() => monsterBonusDegatsSelonCr(skillDetail), [skillDetail]);
  // Gideon (« Aegis Shell ») — même famille ENCORE, mais selon TA PROPRE DEF
  // (voir `monsterBonusDegatsSelonDef`).
  const bonusDegatsSelonDef = useMemo(() => monsterBonusDegatsSelonDef(skillDetail), [skillDetail]);
  // Brita (« Might of the Mercenary ») — même famille que `critSiPlusRapide`
  // (entièrement déduit, aucun bouton), mais un SEUIL d'ATQ plutôt qu'un
  // écart de VIT (voir `monsterBonusSiAtqSeuil`).
  const bonusSiAtqSeuil = useMemo(() => monsterBonusSiAtqSeuil(skillDetail), [skillDetail]);
  const seuilsPassifEivor = useMemo(() => monsterSeuilsPassifEivor(skillDetail), [skillDetail]);
  // Contexte commun aux TROIS évaluations de dégâts d'artéfacts de l'écran.
  // Il est volontairement typé depuis `RealDamageContext` : si le moteur gagne
  // un modificateur monstre-wide, ces chemins ne peuvent plus l'oublier sans
  // faire échouer `tsc`.
  const contexteDegatsArtefacts = useMemo<Omit<RealDamageContext, 'artefacts'> | null>(
    () =>
      resolvedSkill
        ? {
            profile: resolvedSkill,
            setup: damageSetup,
            element: speciesMonster?.element ?? null,
            passifs: offensivePassives,
            critSiPlusRapide,
            bonusDegatsSelonVit,
            bonusDegatsStack,
            monsterWide,
            bonusDegatsConditionnel,
            bonusDegatsSelonCr,
            bonusDegatsSelonDef,
            bonusSiAtqSeuil,
          }
        : null,
    [
      resolvedSkill,
      damageSetup,
      speciesMonster?.element,
      offensivePassives,
      critSiPlusRapide,
      bonusDegatsSelonVit,
      bonusDegatsStack,
      monsterWide,
      bonusDegatsConditionnel,
      bonusDegatsSelonCr,
      bonusDegatsSelonDef,
      bonusSiAtqSeuil,
    ]
  );
  // Affichage seul (icône/nom/description) des deux modificateurs VIT
  // ci-dessus, pour « Passifs offensifs » — voir `DamageSetupCard.tsx`.
  const modificateursVit = useMemo(() => monsterModificateursVit(skillDetail, textes), [skillDetail, textes]);
  // Stats que le pré-filtrage doit privilégier — `undefined` hors de cet
  // objectif, auquel cas le moteur retombe sur `OBJECTIVE_RELEVANT_STATS`
  // (comportement strictement inchangé pour les cinq autres objectifs).
  const objectiveStats = useMemo(
    () =>
      objective === 'degats_reels'
        ? damageRelevantStats(
            resolvedSkill,
            offensivePassives,
            damageSetup,
            critSiPlusRapide,
            bonusDegatsSelonVit,
            critRateSelonVit,
            bonusEcartDef,
            bonusFixeMaxHpPropre != null || bonusSacrifice != null,
            bonusDegatsSelonCr,
            bonusDegatsSelonDef,
            bonusSiAtqSeuil,
            monsterWide
          )
        : undefined,
    [
      objective,
      resolvedSkill,
      offensivePassives,
      damageSetup,
      critSiPlusRapide,
      bonusDegatsSelonVit,
      critRateSelonVit,
      bonusEcartDef,
      bonusFixeMaxHpPropre,
      bonusSacrifice,
      bonusDegatsSelonCr,
      bonusDegatsSelonDef,
      bonusSiAtqSeuil,
      monsterWide,
    ]
  );
  // Statistiques principales autorisées sur les slots 2/4/6 — vide = libre.
  // Voir docs/02-app/optimizer/ : pour un Lushen, ATQ% en 2, Dmg Crit en 4,
  // ATQ% en 6 — sans cette contrainte, ces slots partent dans n'importe quel
  // sens et noient le pré-filtrage sous des runes hors sujet.
  function toggleMainStat(slot: 2 | 4 | 6, code: number) {
    setMainStatsBySlot((prev) => {
      const cur = prev[slot] ?? [];
      const next = cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code];
      return { ...prev, [slot]: next };
    });
  }

  function handleSlotFilterPresetChange(preset: typeof slotFilterPreset) {
    setSlotFilterPreset(preset);
  }

  // « Exhaustif » n'existe que dans l'application de bureau : ailleurs, une
  // profondeur « Exhaustif » venue d'une recette ou d'une session cherche en Moyen.
  const profondeur = profondeurPermise(slotFilterPreset, estBureau());
  // « Exhaustif » : toutes les runes, ce que la recherche atteint (estimation) ;
  // le Worker pose le pré-filtrage de chaque étape.
  const slotFilterCap = capDeProfondeur(profondeur);
  // Filet de sécurité fixe, large, PAS un réglage utilisateur : le bouton
  // « Arrêter » reste le vrai moyen de reprendre la main. 10 min, pas 15 s :
  // une recherche légitimement longue (preset Extrême sur un gros compte,
  // voir docs/03-developpeur/optimizer/,
  // « Validation grandeur nature ») ne doit pas être coupée avant
  // d'avoir eu sa chance d'aboutir.
  const HARD_TIMEOUT_MS = 10 * 60 * 1000;

  const runeById = useMemo(() => new Map(runes.map((r) => [r.id, r])), [runes]);
  // Activations d'aura PROPRES aux runes de chaque candidat, lues
  // par le tri, les cartes et le near-miss — jamais celles de la fiche.
  const aurasPropresDe = useMemo(() => aurasPropresParRunes(runeById), [runeById]);
  // Jumeau de `runeById` : sert à rejouer la paire d'un build validé, qui n'en
  // mémorise que les identifiants.
  const artifactById = useMemo(() => new Map(artifacts.map((a) => [a.id, a])), [artifacts]);
  // Même rôle pour la relique d'un build validé.
  const relicById = useMemo(() => new Map(relics.map((r) => [r.id, r])), [relics]);

  // La grille des résultats : `useHauteurDesCartes` y mesure les cartes.
  const grilleResultatsRef = useRef<HTMLDivElement>(null);

  /**
   * La sélection de « Équipement actuel », dérivée de la MÊME clé que les
   * cartes de résultat.
   *
   * ⚠️ **Un seul état pour tout l'écran.** La fiche gérait sa propre sélection :
   * son détail restait donc ouvert en même temps que celui d'une carte. Plutôt
   * qu'un second état à synchroniser — qui se désynchronise au premier chemin
   * oublié —, elle est CONTRÔLÉE depuis `openDetailKey`, avec son propre
   * préfixe `fiche-`.
   *
   * ⚠️ Les deux `<MonsterGear>` de cet écran (bureau et téléphone) sont deux
   * rendus du MÊME contenu : les brancher sur la même clé est ce qui leur évite
   * de diverger.
   */
  const selectionFiche = useMemo((): SelectionGear => {
    if (!openDetailKey?.startsWith('fiche-')) return null;
    const reste = openDetailKey.slice('fiche-'.length);
    if (reste === 'relic') return { kind: 'relic' };
    if (reste.startsWith('r')) return { kind: 'rune', i: Number(reste.slice(1)) };
    if (reste.startsWith('a')) return { kind: 'artifact', i: Number(reste.slice(1)) };
    return null;
  }, [openDetailKey]);

  const setSelectionFiche = (s: SelectionGear) => {
    if (!s) return setOpenDetailKey(null);
    if (s.kind === 'relic') return setOpenDetailKey('fiche-relic');
    setOpenDetailKey(`fiche-${s.kind === 'rune' ? 'r' : 'a'}${s.i}`);
  };

  // Sert à ramener l'écran sur « Set de runes recherché » quand une
  // recherche est tentée sans set choisi (voir `handleSearch`) — sans ça, le
  // cadre rouge pouvait rester hors champ (page longue, écran petit), auquel
  // cas rien ne signalait visuellement à l'utilisateur POURQUOI le clic sur
  // « Rechercher » ne s'est rien passé.
  const setPickerSectionRef = useRef<HTMLDivElement>(null);
  // Les conditions au doigt : « Rechercher » y amène quand la VIT maximum
  // contredit le speed tune (`conflitVitesse`).
  const conditionsRef = useRef<HTMLDivElement>(null);

  // ⚠️ « Exclure les runes déjà utilisées » DÉCOCHÉE PAR DÉFAUT — inversion
  // volontaire de l'ancienne case « Utiliser tout l'inventaire » (COCHÉE par
  // défaut, avec la signification opposée : décochée = exclusion box). Les
  // deux réglages laissent le comportement PAR DÉFAUT de la recherche
  // inchangé (tout l'inventaire considéré, rien exclu) — seule la case à
  // activer explicitement pour restreindre a changé de sens et de nom, avec
  // en plus un périmètre au choix (RTA/Défenses siège/Box, un seul à la
  // fois, voir `AUTO_EXCLUSION_SCOPES`) là où l'ancienne case ne portait QUE
  // sur la box. Voir docs/02-app/optimizer/,
  // « Exclusion des runes déjà portées ailleurs ».
  const exclusionData = useMemo<ExclusionSourceData>(
    () => ({ box, rtaEntries, siegeDefenseTeams, siegeOffenseTeams, monsterById }),
    [box, rtaEntries, siegeDefenseTeams, siegeOffenseTeams, monsterById]
  );
  // La fenêtre d'import (docs/02-app/transverse/feat-fenetre-import.md) :
  // Mes équipes, les decks du jeu (export, page Siège, prépa RTA) et les
  // recommandations. Sans `importCommun` (un rendu isolé de l'écran), la
  // prépa, le siège et la Box de l'écran suffisent.
  const fenetreImport = useMemo<ImportFenetreOptimizer>(() => {
    const monstreParCom2us = new Map<number, Monster>();
    for (const m of allMonsters) if (m.com2usId != null) monstreParCom2us.set(m.com2usId, m);
    const ctx: ContexteSourcesEquipes = importCommun?.ctx ?? { box, siegeDefenseTeams, siegeOffenseTeams,
      rta: { sections: [], entries: rtaEntries }, arenaDecks: [], decksEnregistres: [], compte: box.length > 0 || runes.length > 0,
      monsterById: exclusionData.monsterById, monsterByCom2us: monstreParCom2us };
    const inventaire = indexerInventaire(runes, artifacts, relics);
    const active = lists.lists.find(l => l.id === lists.activeListId) ?? null;
    return {
      sources: [
        ...sourcesMesEquipes(importCommun?.equipes ?? [], ctx, textes),
        ...sourcesImportEquipes(ctx, null, inventaire, 'arene', textes).filter(s => s.source === 'jeu'),
        ...sourcesRecommandations(recommandations, ctx, textes),
      ],
      monstreParCom2us: ctx.monsterByCom2us, inventaire, listeActive: active && { id: active.id, name: active.name },
    };
  }, [importCommun, box, siegeDefenseTeams, siegeOffenseTeams, rtaEntries, runes, artifacts, relics, allMonsters, exclusionData.monsterById,
    lists.lists, lists.activeListId, recommandations, textes]);

  // L'exemplaire optimisé reste mémorisé entre les pages. `gearSource` et
  // `sourceSelector` vivent dans `useOptimizerState` : ils survivent au
  // changement de page et entrent dans la sauvegarde de session ; jamais
  // dans la recette exportée ni les scripts CLI (une recette ne porte que
  // l'espèce).
  //
  // ⚠️ Choix EXPLICITE de l'utilisateur (recherche, liste, import) pour
  // changer d'exemplaire ensuite ; l'exemplaire affiché au départ est le
  // premier de la box (`boxCandidates[0]`, PAS un « meilleur » deviné :
  // deviner un « meilleur » exemplaire est exactement ce que refusait
  // l'ancien `ownGearForSource`), même
  // règle que `pickSpecies` plus bas — repli sur `unowned` seulement si la
  // box n'en compte AUCUN.
  //
  // ⚠️ Revérifié au MONTAGE (retour sur l'onglet, session chargée) : le
  // compte a pu changer entre-temps (réimport, équipe de siège supprimée).
  // Un exemplaire qui ne se résout plus, ou d'une autre espèce, retombe sur
  // la même règle, source Box. Le remplaçant vaut DÈS le premier rendu, puis
  // l'effet l'enregistre dans `useOptimizerState` : la fiche ne montre jamais
  // l'exemplaire périmé. Au montage seulement : pendant que l'écran est
  // affiché, les gestes de l'utilisateur et les imports suivent leurs chemins.
  const [remplacantAuMontage] = useState(() => {
    const species = selectedId ? monsterById.get(selectedId) : undefined;
    return species ? exemplaireAuMontage(species, selecteurMemorise, box, exclusionData) : undefined;
  });
  const montageEnregistre = useRef(false);
  useLayoutEffect(() => {
    montageEnregistre.current = true;
    if (remplacantAuMontage === undefined) return;
    setGearSource('box');
    setSourceSelector(remplacantAuMontage);
  }, []);
  const avantEnregistrement = !montageEnregistre.current && remplacantAuMontage !== undefined;
  const sourceSelector: ExclusionSelector | null = avantEnregistrement ? remplacantAuMontage : selecteurMemorise;

  // L'espèce ajoute son prochain exemplaire, sans rappeler les critères
  // d'un membre déjà présent. La disponibilité est revérifiée au geste.
  function pickSpecies(monster: Monster) {
    const selector = disponibiliteEspece(monster).suivant;
    if (String(monster.id) === selectedId) {
      choisirExemplaire(selector, monster);
      if (!lists.activeListId) setAddListPromptOpen('recherche');
      else inclureSelectionRecherche(selector, monster);
      return;
    }
    optimizer.effacerProprietaireCriteres();
    const id = String(monster.id);
    // Le défaut vient de l'exemplaire effectivement ajouté, RTA/siège compris.
    const equipement = resolveExclusionEntry(selector, exclusionData)?.gear;
    if (id !== selectedId) {
      resetSearch();
      const defauts = criteresApresChangementEspece(optimizer, 'bestiaire', equipement);
      // ⚠️ **Le défaut affiché doit être celui qui s'applique — jamais un
      // défaut faux, comme cela s'est vu pour les artéfacts** : la base
      // complète (`DEFAULT_RELIC_MAIN_CHOICE`, criteresOptimizer.ts) est la
      // SOURCE du défaut, reposée ici après `resetSearch` — comme
      // `objective` juste en dessous, remis à zéro puis surchargé au même
      // endroit.
      optimizer.poserCriteresAutomatiques({ relicMainChoice: defauts.relicMainChoice });
      /**
       * ⚠️ **Un sort appartient à un MONSTRE.** `skillCom2usId` désigne un
       * sort précis ; après un changement de monstre, `resolveDamageSkill`
       * retombe silencieusement sur le sort par défaut du nouveau. Tant que
       * la carte de combat était dépliée sous l'objectif on voyait le sort
       * revenir au défaut ; derrière une fenêtre fermée, ce repli devient
       * invisible et l'on croirait calculer sur un sort qu'on a choisi.
       *
       * Remettre les deux sélecteurs au défaut rend ce repli IMPOSSIBLE
       * plutôt que visible. Réoptimiser en dégâts demande alors de recliquer
       * « Dégâts réels » et de rechoisir le sort — le geste qui manquait.
       *
       * Le reset garde le contexte commun mais vide le sort et ses réglages
       * associés. Recliquer « Dégâts réels » retrouve le combat décrit.
       *
       * ⚠️ **Ici et surtout PAS dans un `useEffect` sur le monstre
       * sélectionné** : `importRecipe` pose le monstre ET l'objectif
       * directement, sans passer par cette fonction — un effet se
       * déclencherait APRÈS l'import et écraserait l'objectif de la recette
       * qu'on vient de charger.
       *
       * ⚠️ Granularité : l'ESPÈCE. Passer de Box à RTA ne passe pas par ici,
       * et c'est voulu — les sorts restent les mêmes.
       */
      optimizer.poserCriteresAutomatiques({ objective: defauts.objective, critereArtefacts: defauts.critereArtefacts });
    }
    setSelectedId(id);
    setGearSource(selector.source === 'unowned' ? 'box' : selector.source);
    setSourceSelector(selector);
    if (!lists.activeListId) setAddListPromptOpen('recherche');
    else inclureSelectionRecherche(selector, monster);
  }

  function disponibiliteEspece(monster: Monster) {
    return exemplaireSuivantEspece(monster, speciesCandidatesBySource(monster.com2usId, box, exclusionData), lists.members, lists.activeListId, textes);
  }

  // Une résolution explicite partage l'inclusion ordinaire : capture au geste,
  // puis attribution après publication ; un membre présent rappelle sa mémoire.
  function inclureSelectionRecherche(selector: ExclusionSelector | null, monster: Monster, listId = lists.activeListId) {
    if (!listId || !selector || !monster.com2usId) return;
    const resolu = resolveExclusionEntry(selector, exclusionData);
    if (resolu?.monster.com2usId !== monster.com2usId) return;
    const present = lists.members.some(m => m.listId === listId && exclusionSelectorKey(m.selector) === exclusionSelectorKey(selector));
    if (present) optimizer.choisirMembre(listId, selector);
    else {
      lists.addMember(listId, selector, monster.com2usId);
      optimizer.capturerMembre(listId, selector);
    }
  }

  // Mobile uniquement : la zone C (liste des
  // monstres à optimiser) est un dépliement REPLIÉ par défaut, rattaché
  // sous la barre de recherche — sur bureau, elle reste un encart FIXE
  // toujours visible. État déclaré plus haut : l'import l'ouvre.

  // Confirmation avant de libérer un build validé — demande explicite de
  // l'utilisateur. Porte la PAIRE (liste, sélecteur) à libérer (`null` =
  // dialogue fermé), pas juste un booléen, pour savoir LAQUELLE confirmer —
  // un build validé est identifié par les DEUX (le même
  // exemplaire peut porter un build différent dans deux listes).
  const [releaseConfirm, setReleaseConfirm] = useState<{ listId: string; selector: ExclusionSelector } | null>(null);
  // Confirmation avant de libérer TOUTES les runes validées d'une liste
  // d'un coup — porte l'id de la liste concernée.
  // Confirmation avant de rendre la PAIRE d’artéfacts d’un build validé,
  // ses runes restant réservées — destructif comme `releaseConfirm`, donc
  // confirmé de la même façon.
  const [releaseArtifactsConfirm, setReleaseArtifactsConfirm] = useState<{
    listId: string;
    selector: ExclusionSelector;
  } | null>(null);
  const [releaseAllConfirm, setReleaseAllConfirm] = useState<string | null>(null);
  // Confirmation avant de retirer un monstre DÉJÀ VALIDÉ de la liste — le
  // retrait libère aussi ses runes (voir `removeMember`), donc destructif
  // comme `releaseConfirm` ; un monstre PAS ENCORE validé se retire sans
  // rien demander (rien à perdre).
  const [removeMemberConfirm, setRemoveMemberConfirm] = useState<{ listId: string; selector: ExclusionSelector } | null>(null);
  // Ouvre la saisie du nom quand on veut ajouter le monstre courant (ou
  // valider son runage actuel) alors qu'aucune liste n'est encore active —
  // crée la liste ET fait l'action d'origine dans le même geste. Porte
  // laquelle des deux actions relancer une fois la liste créée (voir
  // `handleValidateDisplayed` plus bas), pas juste un
  // booléen — les deux boutons partagent ce même prompt.
  const [addListPromptOpen, setAddListPromptOpen] = useState<'validate' | 'recherche' | null>(null);
  const [equipeOuverte, setEquipeOuverte] = useState<{ listId: string; equipe: EquipeOptimizer | null } | null>(null);

  // L'exemplaire RÉELLEMENT optimisé — l'entrée choisie explicitement (ou
  // résolue sans ambiguïté, voir `pickSpecies`/la revérification au montage
  // ci-dessus) via `sourceSelector`. ⚠️ Repli sur l'ESPÈCE SEULE (stats de
  // base 6★ niveau max, `monsterBaseStats`, sans rune ni artéfact) — deux
  // chemins DISTINCTS y mènent : `sourceSelector` porte un sélecteur
  // `unowned` (espèce possédée dans AUCUNE des 4 sources, voir
  // `unownedSelectorIfNoneOwned` — même stats de base, mais un sélecteur
  // RÉEL, ajoutable à une liste/validable comme un exemplaire) ; OU
  // `sourceSelector` reste `null` (repli tout en bas de ce `useMemo`) parce
  // que la source active propose PLUSIEURS candidats sans qu'un choix ait
  // encore été fait — possédée quelque part, juste pas
  // encore désambiguïsée. `null` UNIQUEMENT si aucune espèce n'est choisie
  // du tout (recherche vide).
  // Clé du sélecteur ACTIF — sert d'auto-exemption pour les runes validées
  // (voir `otherValidatedRuneIds` plus bas) et à retrouver si CET exemplaire
  // a déjà un build validé (`findValidatedBuild`).
  const ownSelectorKey = sourceSelector ? exclusionSelectorKey(sourceSelector) : null;
  const ownValidatedBuild = findValidatedBuild(lists.validated, lists.activeListId, ownSelectorKey);
  const runesAbsentesValidees = ownValidatedBuild ? runesManquantesDuBuild(ownValidatedBuild, runeById) : [];
  const artefactsAbsentsValides = ownValidatedBuild ? artefactsManquantsDuBuild(ownValidatedBuild, artifactById) : [];

  // Bascule d'affichage de la fiche quand un build VALIDÉ existe pour
  // l'exemplaire actif — demande explicite : « une fois le runage validé,
  // on ne peut plus voir à quoi ressemblait le runage précédent tant qu'on
  // est dans la liste ». `false` = build validé (défaut, l'illusion
  // habituelle) ; `true` = équipement RÉELLEMENT porté, celui qu'aurait
  // affiché la fiche SANS validation. ⚠️ Réinitialisée à CHAQUE changement
  // d'exemplaire (`ownSelectorKey`) — sans quoi choisir un autre monstre
  // garderait « runage actuel » affiché pour un exemplaire dont ce n'est
  // pas ce qu'on a demandé à voir.
  const [showRealGear, setShowRealGear] = useState(false);
  useEffect(() => {
    setShowRealGear(false);
  }, [ownSelectorKey, lists.activeListId, selectedId]);

  const selected = useMemo(() => {
    if (sourceSelector) {
      const resolved = resolveExclusionEntry(sourceSelector, exclusionData);
      if (resolved) {
        // Le build validé est l'équipement de départ de la recherche,
        // indépendamment de ce que l'utilisateur choisit de regarder.
        if (ownValidatedBuild) {
          const validatedRunes = ownValidatedBuild.runeIds
            .map((id) => runeById.get(id))
            .filter((r): r is RuneDetail => !!r);
          // ⚠️ **Les ARTÉFACTS aussi, pas seulement les runes.** Ne substituer
          // que les runes rejouait la paire que le monstre porte AUJOURD'HUI,
          // alors que la recherche en avait retenu une autre — défaut signalé à
          // l'usage. Un build validé est un instantané complet.
          //
          // ⚠️ Repli sur les artéfacts réels quand le build validé n'en porte
          // pas : c'est le cas des builds validés AVANT que ce champ existe.
          // Mieux vaut la paire réelle que pas d'artéfact du tout.
          const validatedArts = (ownValidatedBuild.artifactIds ?? [])
            .map((id) => artifactById.get(id))
            .filter((a): a is ArtifactDetail => !!a);
          // ⚠️ **La relique aussi** : la carte validée comptait la relique
          // retenue par la recherche, la fiche la relique portée — « Comparer »
          // ce build à lui-même donnait alors un écart. Même repli que la
          // paire : relique portée si le build n'en mémorise pas, ou si elle
          // a quitté l'inventaire.
          const validatedRelic = ownValidatedBuild.reliqueId !== undefined ? relicById.get(ownValidatedBuild.reliqueId) : undefined;
          return {
            monster: resolved.monster,
            gear: {
              ...resolved.gear,
              runes: validatedRunes,
              artifacts: validatedArts.length > 0 ? validatedArts : resolved.gear.artifacts,
              relic: validatedRelic ?? resolved.gear.relic,
            },
          };
        }
        return resolved;
      }
    }
    if (!speciesMonster) return null;
    return { monster: speciesMonster, gear: { base: monsterBaseStats(speciesMonster), runes: [], artifacts: [] } };
  }, [sourceSelector, exclusionData, speciesMonster, ownValidatedBuild, runeById, artifactById, relicById]);

  // La recherche ne lit jamais cet état de vue : seuls fiche, Comparer et
  // Valider consomment l'équipement affiché.
  const selectionAffichee = useMemo(() => {
    if (showRealGear && sourceSelector) return resolveExclusionEntry(sourceSelector, exclusionData) ?? selected;
    return selected;
  }, [showRealGear, sourceSelector, exclusionData, selected]);
  // La vue de la fiche, nommée comme ses deux choix : le choix pressé dans
  // « Exemplaire » et la ligne de la fiche du tableau.
  const vueFiche: 'valide' | 'actuel' = ownValidatedBuild && !showRealGear ? 'valide' : 'actuel';

  // Un réimport du compte remet les critères à zéro (`resetSearch('compte')`,
  // App.tsx) : le défaut de relique se repose ici — UNE fois par import. Le
  // traitement partagé garde aussi les critères d'un membre choisi après le
  // réimport pendant l'absence de l'écran.
  useEffect(() => {
    traiterReliqueImportee();
  }, [importDuCompte, traiterReliqueImportee]);

  /**
   * Les stats de RÉFÉRENCE du bouton « Comparer » — celles de la fiche.
   *
   * La résolution de la fiche est partagée avec son rendu : aucune seconde
   * décision « validé, actuel ou aperçu » dans la comparaison.
   */
  const statsReference = useMemo(() => (selectionAffichee ? computeStats(selectionAffichee.gear) : null), [selectionAffichee]);
  // Les auras de l'équipement optimisé servent la paire représentative et
  // « Meilleurs artéfacts ». La comparaison résout celles de sa propre fiche.
  const aurasPropresFiche = useMemo(() => aurasPropresDesRunes(selected?.gear.runes ?? []), [selected]);
  /**
   * La référence d'efficience/score total du bouton « Comparer » (celles des
   * PV effectifs et des dégâts réels : `refEhp`/`refDegats`, plus bas).
   *
   * ⚠️ L'efficience se somme sur les runes de la fiche dans la mesure
   * COURANTE, comme `candidateMetricTotal` le fait pour un candidat : figer la
   * mesure de la recherche donnerait un écart faux dès qu'on bascule
   * Efficience ↔ Score sans relancer.
   */
  //
  // ⚠️ Plafonnée comme les cartes de la recherche affichée
  // (`SearchParams.plafondEfficience`), jamais selon l'interrupteur courant :
  // l'écart d'une carte compare deux mesures écrites de la même façon.
  const plafondDesCartes = search.contexte?.recherche.plafondEfficience ?? null;
  const refMetric = useMemo(
    () => (selectionAffichee && statsReference ? mesureDesRunes(selectionAffichee.gear.runes, statsReference, metric, plafondDesCartes) : null),
    [selectionAffichee, statsReference, metric, plafondDesCartes]
  );

  // `unitKey` (box) de l'entrée à protéger contre sa propre exclusion —
  // seulement quand l'exemplaire RÉELLEMENT résolu est un exemplaire Box
  // (`sourceSelector` porte alors sa clé précise). ⚠️ Quand la source est
  // RTA/siège, le build BOX de cette même espèce n'est PAS l'exemplaire
  // optimisé : c'est alors une entrée comme une autre, légitimement
  // excluable — la protéger aurait empêché de l'exclure à tort. La
  // protection de l'exemplaire RTA/siège réellement optimisé, elle, passe
  // par `ownCom2usId` (species-level, déjà correct dans
  // `resolveExcludedRuneIds`/`autoExcludedRuneIds` pour CE cas précis, voir
  // leurs propres commentaires).
  const selectedUnitKey = sourceSelector?.source === 'box' ? sourceSelector.unitKey : null;

  const poolInventaire = useMemo(() => {
    if (!selected) return runes;
    // Se SUPERPOSENT, ne se remplacent pas : `excludeUsedRunes` l'exclusion
    // automatique (un périmètre entier, RTA/Défenses siège/Box),
    // `excludedSelectors` l'exclusion manuelle en plus (entrée par entrée,
    // n'importe laquelle des 4 sources), `lists.validated` les runes déjà
    // VALIDÉES pour un AUTRE monstre de LA MÊME liste active (scopé
    // par liste, deux listes ne se bloquent jamais entre elles) — voir
    // optimizerExclusion.ts. Jamais les siennes propres (`ownSelectorKey`) :
    // sans cette exemption, relancer une recherche sur un monstre déjà
    // validé s'auto-bloquerait avec ses propres runes.
    const auto = excludeUsedRunes
      ? autoExcludedRuneIds(excludeUsedScope, exclusionData, selected.monster.com2usId)
      : new Set<number>();
    const manual = resolveExcludedRuneIds(excludedSelectors, exclusionData, selectedUnitKey, selected.monster.com2usId);
    const reserved = otherValidatedRuneIds(lists.validated, lists.activeListId, ownSelectorKey);
    if (auto.size === 0 && manual.size === 0 && reserved.size === 0) return runes;
    return runes.filter((r) => !auto.has(r.id) && !manual.has(r.id) && !reserved.has(r.id));
  }, [selected, selectedUnitKey, excludeUsedRunes, excludeUsedScope, excludedSelectors, exclusionData, runes, lists.validated, lists.activeListId, ownSelectorKey]);
  // Le pool de la RECHERCHE : l'inventaire filtré, maxé sous « Simuler +15
  // et max meules/gemmes » (runesMaxees.ts, même producteur que le CLI).
  // Estimation, diagnostics avant recherche, bornes du speed tune et
  // `handleSearch` le lisent ; un résultat affiché garde le pool photographié
  // à son lancement (`runesDuContexte`), si bien que basculer le réglage ne
  // le change pas.
  const pool = useMemo(() => poolDeRecherche(poolInventaire, simulationRunes), [poolInventaire, simulationRunes]);

  // Le speed tune du membre, s'il est lié à une ligne d'un plan de son équipe
  // (feat-contrainte-speed-tune.md). Attaché, il possède la VIT minimum et le
  // verrou 206 : le détachement y repose les valeurs de repli.
  const poserRepliSpeedTune = useCallback((vitesseMin: number | null, verrou206: number | null) => {
    setMinStats((prev) => {
      const next = { ...prev };
      if (vitesseMin == null) delete next.spd; else next.spd = vitesseMin;
      return next;
    });
    setLignesVerrouillees((prev) => [...prev.filter((l) => l.code !== CODE_206), ...(verrou206 ? [{ code: CODE_206, min: verrou206 }] : [])]);
  }, [setMinStats, setLignesVerrouillees]);
  // L'ordre de tour et les ticks de la liste active (feat-ordre-et-tick.md).
  const ordreEtTick = useOrdreEtTick({ lists, data: exclusionData, runeById, artifactById, cleAffichee: ownSelectorKey, damageSetup, comboSets });
  const tourAffiche = useMemo(() => tourDe(ordreEtTick.tours, ownSelectorKey), [ordreEtTick.tours, ownSelectorKey]);
  const ticksDuPlan = useMemo(
    () => (tourAffiche?.groupe.sousPlan && ordreEtTick.tours ? ticksDesLignes(tourAffiche.groupe, ordreEtTick.tours.contenu) : SANS_TICKS),
    [tourAffiche, ordreEtTick.tours]
  );
  const speedTuneMembre = useSpeedTuneMembre({
    ticks: ticksDuPlan,
    teams: lists.teams, validated: lists.validated, activeListId: lists.activeListId, selector: sourceSelector,
    data: exclusionData, runeById, artifactById, artifacts, allMonsters, pool, comboSets,
    setTeams: lists.setTeams, poserRepli: poserRepliSpeedTune,
  });
  const poserSetsSpeedTune = useCallback((sets: string[]) => {
    setComboSets(sets);
    if (sets.length > 0) setSetPickerInvalid(false);
  }, [setComboSets, setSetPickerInvalid]);
  // L'outil de speed tuning ouvert sur une équipe de la liste, et son plan
  // appliqué à l'équipe (feat-speed-tune-depuis-optimizer.md).
  const speedTuneOutil = useSpeedTuneDepuisOptimizer({
    teams: lists.teams, validated: lists.validated, activeListId: lists.activeListId, data: exclusionData,
    runeById, artifactById, allMonsters, memories: lists.memories, selectionne: ownSelectorKey,
    setTeams: lists.setTeams, writeMemory: lists.writeMemory, poserRepli: poserRepliSpeedTune,
    comboSets, poserSets: poserSetsSpeedTune,
  });
  const speedTuneAttache = !!speedTuneMembre?.lien.attache;
  const contrainteSpeedTune = speedTuneMembre?.contrainte ?? null;

  // Artéfacts déjà réservés par les AUTRES builds validés de la liste active.
  //
  // ⚠️ Pendant symétrique de `reserved` ci-dessus, et pour la même raison : un
  // artéfact physique ne se porte que sur UN monstre à la fois. Il n'a en
  // revanche PAS d'équivalent des exclusions automatique et manuelle — celles-là
  // portent sur des périmètres de runes (RTA / défenses de siège / box) et sur
  // des sélecteurs de runes, sans notion d'artéfact.
  const artefactsReserves = useMemo(
    () => otherValidatedArtifactIds(lists.validated, lists.activeListId, ownSelectorKey),
    [lists.validated, lists.activeListId, ownSelectorKey]
  );

  // ⚠️ Purge les sélecteurs d'exclusion manuelle devenus AUTO-exclusion
  // depuis un changement de monstre recherché — `resolveExcludedRuneIds`
  // (ci-dessus, dans `pool`) les ignore déjà pour le calcul réel du pool
  // (garantie de justesse, pas juste cosmétique), mais sans cette purge un
  // sélecteur devenu inerte resterait affiché comme « sélectionné » dans
  // RuneExclusionPicker sans plus rien faire — trompeur. Trouvé par une
  // revue de code externe (`excludedSelectors` ne réagissait jusqu'ici à
  // aucun changement de `selectedId`). Même double granularité que
  // `resolveExcludedRuneIds` : box par ENTRÉE (`selectedUnitKey`), RTA/
  // siège par ESPÈCE (`com2usId`) — un second exemplaire box de la même
  // espèce reste une sélection légitime, jamais purgée à tort.
  //
  // ⚠️ `resolveExclusionEntry` (déjà exporté, résout box/rta/siège-défense/
  // siège-offense par `sel.source`), PAS un `.concat(siegeDefenseTeams,
  // siegeOffenseTeams).find(t => t.id === sel.teamId)` maison — une
  // revue de code a relevé que cette version
  // précédente est fautive : `SiegeTeam.id` peut retomber sur `t_${Date.now()}_
  // ${random}` quand `crypto.randomUUID` est indisponible (contexte non
  // sécurisé, voir `useSiegeState.ts`), avec un risque de collision entre
  // une équipe défense et une équipe offense créées à la même
  // milliseconde — chercher dans les deux listes concaténées sans
  // regarder `sel.source` pouvait alors résoudre la MAUVAISE équipe.
  useEffect(() => {
    const ownCom2usId = selected?.monster.com2usId ?? null;
    if (ownCom2usId == null) return;
    setExcludedSelectors((prev) => {
      const next = prev.filter((sel) => {
        if (sel.source === 'box') return sel.unitKey !== selectedUnitKey;
        const monster = resolveExclusionEntry(sel, exclusionData)?.monster;
        return monster?.com2usId !== ownCom2usId;
      });
      return next.length === prev.length ? prev : next;
    });
  }, [selected?.monster.com2usId, selectedUnitKey, exclusionData, setExcludedSelectors]);

  // Artéfacts RÉELLEMENT transmis au moteur — indépendants de ceux affichés
  // dans « Équipement actuel » (toujours les VRAIS, une photo de l'existant,
  // jamais modifiée par ces réglages). Optimisation COUPÉE = on garde les
  // pièces réellement portées, avec leurs statistiques — on cesse seulement
  // d'en chercher d'autres. Activée, chaque emplacement (Attribut/Type, voir
  // ARTIFACT_KINDS) suit son propre choix : `'equipped'` (défaut) reprend
  // l'artéfact réellement porté à cet emplacement DU BUILD DE BASE, `'libre'`
  // cherche parmi tous les éligibles, et un code de stat FILTRE l'inventaire
  // sur cette principale.
  //
  // ⚠️ **Il n'y a pas de cran « Aucun ».** Vider UN emplacement pendant que
  // l'autre cherche ne correspond à rien en jeu ; ne pas compter les artéfacts
  // est une décision GLOBALE, portée par `optimiserArtefacts`. L'emplacement peut
  // toujours rester vide si la recherche n'a rien de mieux à y mettre —
  // `candidatsParSorte` propose `null` quel que soit le réglage.
  //
  // ⚠️ **Un code de stat n'hypothèque plus une pièce.** Il fabriquait avant un
  // artéfact `subs: []` : en « Dégâts réels », choisir « ATQ » faisait alors
  // calculer les dégâts SANS aucune ligne d'effet, quand « Comme équipé » les
  // comptait — deux réglages voisins, deux modèles de dégâts, sans que rien ne
  // le signale. On prend donc la paire RÉELLE que le choix d'artéfacts
  // retiendrait pour l'équipement affiché (`paireRepresentative`).
  //
  // ⚠️ Ce `useMemo` doit rester le JUMEAU EXACT de `resolveArtifacts`
  // (scripts/lib/recipeToSearchParams.ts) — deux constructeurs pour un même
  // contrat, dont `tsc` ne verra jamais la divergence.
  // ⚠️ **`selected.gear` suit l'EXEMPLAIRE choisi**
  // (`sourceSelector` — Box/RTA/Défenses siège/Offenses siège), pas
  // forcément un build Box : RTA et un deck de siège peuvent porter des
  // artéfacts DIFFÉRENTS pour le MÊME monstre (presets de runage/artéfacts
  // séparés, pas une seule vérité par monstre). `'equipped'` par défaut est
  // donc une hypothèse implicite (« le build actuellement affiché »), pas
  // une garantie que ça matche le build qu'un joueur cherche réellement à
  // reproduire — d'où l'intérêt des deux autres choix pour hypothéquer un
  // artéfact différent sans avoir à changer de monstre.
  //
  // ⚠️ Les paramètres sont extraits dans leur PROPRE memo : la paire retenue et
  // le diagnostic « pourquoi aucune ne passe » doivent partager EXACTEMENT la
  // même définition. Deux constructions parallèles finiraient par diverger, et
  // le diagnostic expliquerait alors une recherche qui n'a pas eu lieu.
  /**
   * Les emplacements d'artéfact dont la pièce est DÉJÀ décidée — « Garder
   * l'artéfact équipé », donc un seul candidat, rien à chercher.
   *
   * ⚠️ **C'est le défaut**, pour les deux sortes : à l'ouverture, aucun
   * emplacement ne cherche. Un verrou de sous-propriété y est alors sans
   * effet — au mieux la pièce portée le tient déjà, au pire plus aucune paire
   * ne passe et la recherche refuse de partir.
   */
  /**
   * La paire d’artéfacts et la relique se choisissent sur l’OBJECTIF de la
   * recherche, jamais sur le tri affiché : le tri est une vue, il ne résout
   * aucun équipement (pour un autre critère, on relance la recherche).
   */
  const regimePaire = regimeArtefacts(objective);
  /**
   * Le régime EFFECTIF de l'équipement complet — paire ET relique (le bouton
   * gouverne les deux, aucun interrupteur parallèle) : sort
   * non calculable → rabattu sur `'aucun'` ICI, une seule fois, jamais un
   * contexte de dégâts optionnel absorbé en silence par `evaluerPourRegime`.
   */
  const regimeEquipement: RegimeArtefacts = regimeEquipementDe(regimePaire, !!contexteDegatsArtefacts);

  /**
   * Le contexte de l'assiette `Y` des propriétés uniques de relique
   * (`relicExclusive.ts`) : le `DamageSetup` et l'élément de l'espèce.
   *
   * ⚠️ **Indépendant du contexte de dégâts** : « État de mon monstre » (lead,
   * compétences d'invocateur) modifie les statistiques quel que soit
   * l'objectif choisi, et « PV effectifs » n'a pas de sort calculable à
   * fournir. Un seul objet, donné au choix de l'équipement ET au classement —
   * jamais deux lectures qui divergeraient.
   */
  const contexteExclusive = useMemo(
    () => ({ setup: damageSetup, element: speciesMonster?.element ?? null }),
    [damageSetup, speciesMonster?.element]
  );

  /**
   * Les valeurs de référence « PV effectifs » et « Dégâts réels » du bouton
   * « Comparer » : la FICHE notée comme un candidat, par `scoreDeReference`
   * (runeBuildOptim.ts) — ses stats, ses auras propres, le profil de SA paire
   * d'artéfacts et l'effet unique de SA relique, avec des options propres à
   * la référence, jamais les accesseurs du cache des résultats.
   *
   * ⚠️ L'écart « Dégâts réels » mêlait les stats de la fiche
   * au profil de `searchArtifacts` (la paire de la recherche, hypothétique
   * comprise) et omettait l'effet unique des deux côtés de la référence :
   * faux dans les deux sens. Déclarées APRÈS
   * `contexteExclusive`, qu'elles lisent pendant le rendu.
   */
  const contexteReference = useMemo(
    () => ({ degats: contexteDegatsArtefacts, damageSetup, exclusive: contexteExclusive }),
    [contexteDegatsArtefacts, damageSetup, contexteExclusive]
  );

  const sortesFigees = useMemo<ArtifactKind[]>(() => sortesFigeesDe(artifactMainByKind), [artifactMainByKind]);

  const evaluateursFiche = useMemo(
    () => selected ? evaluateursArtefactsFiche(
      selected.gear, objective, aurasPropresFiche, contexteDegatsArtefacts, contexteExclusive, combatStats
    ) : null,
    [selected, objective, aurasPropresFiche, contexteDegatsArtefacts, contexteExclusive, combatStats]
  );

  // Les sorts de la précision par sort en jeu : cochés sous un minimum de
  // Précision posé (`sortsPrecisionActifs`), même liste pour les paramètres
  // de la paire et l'exigence.
  const sortsPrecisionEnJeu = useMemo(() => sortsPrecisionActifs(sortsPrecision, minStats), [sortsPrecision, minStats]);
  const artifactParams = useMemo(() => {
    // ⚠️ **Optimisation désactivée ≠ sans artéfact.** Les paramètres restent
    // construits, avec « Comme équipé » IMPOSÉ des deux côtés : le
    // monstre conserve les pièces qu'il porte réellement et leurs statistiques,
    // on cesse seulement d'en chercher d'autres. Le réglage retirait avant
    // TOUTE contribution d'artéfact, ce qui rendait les conditions minimales
    // plus dures à franchir sans que rien ne le dise.
    if (!selected || !evaluateursFiche) return null;
    const espece = selected.monster;
    // ⚠️ Le score de la paire dépend de l'OBJECTIF, et PAS de la même façon
    // pour tous : `pvEffectifs` (PV effectifs) n'est PAS une somme des deux
    // principales, contrairement à l'efficience/la VIT (voir
    // docs/03-developpeur/optimizer/).
    // `evaluerPourRegime` centralise ce contrat, partagé avec le site « au
    // fil de l'eau » plus bas et le CLI (`recipeToSearchParams.ts`).
    //
    // ⚠️ **Le RÉGIME suit `objective`, jamais le tri** : cette
    // paire sert à LANCER/BORNER la recherche avant qu'aucun résultat
    // n'existe (docs/03-developpeur/optimizer/, « Régime de
    // la paire »). `objective` (`Objective`,
    // runeBuildOptim.ts) ne peut jamais valoir `'hp'`/`'atk'`/`'def'` : seuls
    // `degats_reels`/`ehp`/`aucun` sont possibles ici.
    //
    // ⚠️ `resolvedSkill`/`offensivePassives` (plus haut) ne dépendent QUE de la
    // fiche du monstre, jamais des artéfacts — c'est ce qui évite la
    // circularité avec `realDamage`, qui est construit APRÈS ce bloc et lit
    // `searchArtifacts`.
    //
    // ⚠️ **Producteur partagé** (`parametresArtefactsFiche`) : le CLI
    // et le différentiel relique l'appellent aussi, neutralisation des verrous
    // comprise. Appelé DANS ce mémo, avec ses dépendances d'avant : sorti du
    // mémo, `paireRepresentative` se recalculerait à chaque rendu.
    // `sortesFigees` y reste : dérivé d'`artifactMainByKind` seul, il change
    // exactement avec lui.
    //
    // ⚠️ `artefactsReserves` : les artéfacts RÉSERVÉS par les autres builds
    // validés de la liste active sortent de l'inventaire — un artéfact
    // physique ne se porte que sur un monstre à la fois, comme une rune. Ceux
    // que CE monstre a lui-même réservés restent disponibles (auto-exemption
    // dans `otherValidatedArtifactIds`).
    const evaluer = evaluateursFiche.representatif;
    return {
      ...parametresArtefactsFiche({
        porteur: { element: espece.element, archetype: espece.archetype },
        inventaire: artifacts,
        reserves: artefactsReserves,
        equipes: selected.gear.artifacts,
        optimiserArtefacts,
        principaleParSorte: artifactMainByKind,
        lignesVerrouillees,
        damageSetup,
        maxStats,
        sortDegats: resolvedSkill?.skillCom2usId ?? null,
        speedTune: contrainteSpeedTune,
        sortsPrecision: sortsPrecisionEnJeu,
      }),
      evaluer,
    };
  }, [selected, evaluateursFiche, optimiserArtefacts, artifactMainByKind, sortesFigees, artifacts, artefactsReserves, lignesVerrouillees, damageSetup, maxStats, resolvedSkill, contrainteSpeedTune, sortsPrecisionEnJeu]);

  const searchArtifacts = useMemo<ArtifactDetail[]>(
    () => (artifactParams ? paireRepresentative(artifactParams) : []),
    [artifactParams]
  );

  /**
   * « Meilleurs artéfacts offensifs pour ce build » — l'optimisation d'artéfacts SEULE,
   * sans recherche de runes.
   *
   * ⚠️ **Le calcul existe déjà** : `searchArtifacts` EST la meilleure paire
   * pour l'équipement affiché, sous les contraintes courantes. Ce mode ne
   * calcule donc rien de neuf — il MONTRE ce qui était jusqu'ici invisible, et
   * le chiffre contre la paire réellement portée.
   *
   * Sert au cas qui a motivé la fonctionnalité : un monstre dont le build est
   * figé par un autre objectif (un tank runé pour survivre) et à qui les
   * artéfacts ajoutent des dégâts par-dessus, sans toucher aux runes.
   *
   * `null` quand la comparaison n'aurait pas de sens : hors « Dégâts réels »
   * le score d'une paire est une somme de stats principales, pas un total
   * comparable.
   */
  const modeArtefactsSeuls = useMemo(() => {
    // ⚠️ **PAS de condition sur l'objectif — c'est tout l'intérêt.** Ce bloc
    // était limité à « Dégâts réels », ce qui le rendait inutile exactement là
    // où il sert le plus : un monstre runé pour SURVIVRE (efficience, PV
    // effectifs, vitesse) porte de gros PV/DEF/VIT, que les lignes 218-221
    // convertissent en dégâts — son build est déjà figé par un autre objectif,
    // et les artéfacts se posent par-dessus. C'est le cas fondateur de ce bloc
    // (docs/02-app/optimizer/).
    // ⚠️ Rien à montrer sans optimisation : ce bloc EST une optimisation
    // d'artéfacts, et il répondrait « la meilleure paire est celle que tu
    // portes » — vrai, mais uniquement parce qu'on lui a interdit d'en
    // chercher une autre. Une réponse qui n'est vraie que par construction.
    if (!artifactParams || !selected || !evaluateursFiche || !optimiserArtefacts) return null;
    // ⚠️ Un seul `computeStats` pour toutes les paires : l’apport d’un artefact
    // est PLAT, donc les stats sans artefact se calculent une fois et chaque
    // paire ne coute plus que trois additions (voir `statsParPaire`).
    /**
     * ⚠️ **Les dégâts BRUTS des artéfacts (218-221), et rien d'autre.**
     *
     * Une première version notait avec `computeTotalDamage`, donc avec un
     * SORT, une CIBLE et un mode de CRITIQUE. Trois choix que l'utilisateur n'a
     * jamais faits quand son objectif de recherche n'est pas les dégâts : le
     * sort tombait sur un défaut arbitraire, l'adversaire et le taux critique
     * sur ceux d'un réglage jamais ouvert. Un classement bâti là-dessus a l'air
     * juste et repose sur des hypothèses invisibles.
     *
     * Les lignes 218-221 ne critent pas et ignorent la défense adverse : elles
     * se chiffrent donc **entièrement** à partir des stats du build et des
     * buffs — base, runes, artéfacts, compétences d'invocateur, leader skill,
     * et l'amplification des buffs par les artéfacts eux-mêmes. Aucun sort,
     * aucune cible, aucun critique.
     *
     * ⚠️ Le nombre de coups n'entre pas : il multiplie toutes les paires
     * pareil et ne change donc aucun classement.
     */
    const evaluerBrut = evaluateursFiche.brut;
    /**
     * ⚠️ **Le cran « Dégâts réels » choisit une AUTRE paire**, il ne réaffiche
     * pas la même autrement. Il maximise les dégâts
     * TOTAUX du sort visé contre l'adversaire décrit, quand `evaluerBrut`
     * maximise les seuls dégâts supplémentaires. Les deux optima diffèrent :
     * une paire chargée en Dgts CRIT bat une paire chargée en 218-221 sur le
     * total, et perd sur le brut.
     *
     * ⚠️ **Ce que la fenêtre rend légitime.** Une telle optimisation sans
     * fenêtre reposerait sur un sort, une cible et un mode de critique
     * jamais choisis — « un classement qui a l'air juste et repose sur des
     * hypothèses invisibles ». Choisir ce cran OUVRE la fenêtre : les
     * hypothèses sont vues et posées.
     *
     * ⚠️ Le contexte complet est le même que celui du moteur et de la file
     * (voir `contexteDegatsArtefacts`) : modificateurs monstre-wide compris.
     */
    const evaluerReel = evaluateursFiche.reel;
    // ⚠️ Repli sur le brut si aucun sort n'est calculable pour ce monstre —
    // jamais un bloc vide : le cran resterait sur « Dégâts réels » sans que
    // rien n'explique le silence.
    const surLeReel = critereArtefacts === 'reel' && evaluerReel != null;
    const evaluerDegats = surLeReel ? evaluerReel : evaluerBrut;
    const paramsDegats: ArtifactSearchParams = { ...artifactParams, evaluer: evaluerDegats };
    // ⚠️ Et donc une PAIRE propre : celle que la recherche a supposée maximise
    // l'objectif de recherche, pas les dégâts. Les deux coïncident en « Dégâts
    // réels » et divergent partout ailleurs.
    const retenue = paireRepresentative(paramsDegats);
    const actuels = selected.gear.artifacts;
    const scoreActuel = evaluerDegats(actuels);
    const scoreRetenu = evaluerDegats(retenue);
    /**
     * Pourquoi il n'y a rien à proposer — une PHRASE, jamais un bloc qui
     * s'efface.
     *
     * ⚠️ **Le bloc disparaissait en silence** (`return null` sur
     * `scoreRetenu <= 0`), et c'était la cause réelle du « il est affiché,
     * sinon il disparaît » signalé à l'usage. Avec un emplacement figé il n'y a
     * qu'une paire candidate — celle qui est portée : le bloc apparaissait ou
     * non selon qu'elle porte des lignes de dégâts bruts. Un bloc qui va et
     * vient sans raison visible se lit comme une panne.
     *
     * ⚠️ **Le figeage passe DEVANT « tu portes déjà la meilleure ».** Cette
     * phrase-là serait vraie, mais uniquement parce qu'on a interdit de
     * chercher : elle ferait passer une contrainte posée par l'utilisateur pour
     * un verdict sur son inventaire.
     */
    const explication =
      sortesFigees.length >= ARTIFACT_KINDS.length
        ? os.paireDecidee
        : scoreRetenu <= 0
          ? os.aucunGain
          : null;
    // ⚠️ Comparaison par IDENTIFIANT, jamais par référence : les pièces
    // retenues viennent de l'inventaire, celles portées du `gear` — deux
    // objets distincts peuvent désigner le même artéfact.
    const memesPieces =
      actuels.length === retenue.length &&
      actuels.every((a) => retenue.some((b) => b.id === a.id && a.id > 0));
    // ⚠️ **Ce que les VERROUS coûtent, chiffré ici et nulle part ailleurs.**
    // Le calcul exige de désactiver l'élagage par obligation — on ne peut pas à
    // la fois écarter une paire sans l'évaluer et connaître son score. C'est
    // donc fait pour UN build, celui qu'on regarde, jamais pour les K de la
    // file. L'élagage par pertinence et dominance reste actif : l'ordre de
    // grandeur est celui d'une recherche sans verrou (~80 ms), pas d'un
    // balayage complet.
    //
    // ⚠️ **Coût SUR CE BUILD, jamais coût global.** La recherche de runes
    // tourne elle aussi sous le modèle contraint (les verrous s'appliquent à la
    // paire supposée) : sans eux, d'autres builds auraient pu émerger. Le
    // chiffrer exigerait de relancer toute la recherche — d'où le libellé, qui
    // dit « sur ce build » et ne laisse pas croire au contrefactuel global.
    const verrous = lignesVerrouillees.filter((l) => l.min > 0);
    let coutVerrousPct: number | null = null;
    // ⚠️ Pas de balayage supplémentaire quand il n'y a rien à proposer : ce
    // calcul coûte une recherche de paires (~80 ms) pour un chiffre qu'on
    // n'affichera pas.
    if (explication == null && verrous.length > 0) {
      const sans = chercherPaires({ ...paramsDegats, avecCoutDesVerrous: true }).meilleurSansVerrous;
      if (sans != null && sans > scoreRetenu) coutVerrousPct = (1 - scoreRetenu / sans) * 100;
    }
    return {
      // `null` = il y a bien une proposition à montrer. Sinon, la raison.
      explication,
      paire: retenue,
      // ⚠️ Un DELTA ABSOLU, pas un pourcentage. La référence — les dégâts
      // bruts des artéfacts portés — vaut ZÉRO dès que le monstre n’a aucune
      // ligne 218-221, ce qui est le cas le plus intéressant : « tu n’en as
      // pas, voilà ce que tu gagnerais ». Un pourcentage y serait infini ou
      // masquerait le bloc.
      //
      // ⚠️ **Il peut être NÉGATIF, et ce n’est pas une anomalie.** La paire
      // portée n’est candidate que si RIEN ne l’exclut : une principale
      // imposée, une ligne verrouillée ou une pièce déjà réservée par un
      // autre monstre de la liste la sortent du jeu. Le meilleur atteignable
      // passe alors SOUS ce qu’on porte, et l’écart chiffre ce que la
      // contrainte coûte — l’écran l’affiche donc dans les deux sens.
      gainBrutParCoup: scoreRetenu - scoreActuel,
      /**
       * Ce que la paire retenue apporte EN ABSOLU, pas seulement l'écart avec
       * celle qui est portée (demande explicite).
       *
       * ⚠️ Les deux répondent à des questions différentes, et le delta seul
       * laissait la première sans réponse : « combien cette paire me
       * rapporte-t-elle ? » contre « combien j'y gagne par rapport à
       * maintenant ? ». Un gros gain sur une base nulle et un petit gain sur
       * une grosse base affichaient le même nombre.
       */
      degatsParCoup: scoreRetenu,
      // Ce que le chiffre MESURE, pour que l'écran n'ait pas à le redéduire :
      // des dégâts bruts par coup, ou les dégâts totaux du sort visé.
      surLeReel,
      // ⚠️ Le cran demandé n'a pas pu être servi (aucun sort calculable pour
      // ce monstre) : l'écran le DIT, plutôt que d'afficher un chiffre brut
      // sous un libellé « Dégâts réels ».
      reelIndisponible: critereArtefacts === 'reel' && evaluerReel == null,
      dejaPorte: memesPieces,
      coutVerrousPct,
    };
  }, [artifactParams, selected, evaluateursFiche, optimiserArtefacts, sortesFigees, lignesVerrouillees, critereArtefacts, os]);

  /**
   * Pourquoi aucune paire ne satisfait les verrous — OBSERVÉ, jamais déduit.
   *
   * ⚠️ On ne pré-calcule pas la faisabilité : un contrôle théorique pourrait
   * annoncer « impossible » sur une combinaison en fait réalisable, ce qui est
   * bien pire que de se taire. Le balayage étant exhaustif, il sait exactement
   * ce que l'inventaire permet — on rapporte donc le meilleur cumul RÉELLEMENT
   * atteignable, ligne par ligne, et l'utilisateur voit laquelle bloque et de
   * combien.
   *
   * `null` tant qu'au moins une paire passe : ce bloc n'apparaît qu'en cas
   * d'échec, il n'a rien à dire le reste du temps.
   */
  const diagnosticVerrous = useMemo(() => {
    const verrous = lignesVerrouillees.filter((l) => l.min > 0);
    if (!artifactParams || verrous.length === 0) return null;
    if (nombreDePairesRetenues(artifactParams) > 0) return null;
    return meilleurCumulParLigne(artifactParams, verrous);
  }, [artifactParams, lignesVerrouillees]);

  // Contexte de score, exigé par `objectiveScore` pour cet objectif — `null`
  // si aucun sort n'est calculable, auquel cas l'écran ne propose jamais le
  // tri « Dégâts réels » (voir `sortOptions`). Après `searchArtifacts` :
  // `artefactsDegats` en dépend (mêmes artéfacts que ceux réellement envoyés
  // au moteur, hypothétiques compris — jamais `selected.gear.artifacts`).
  const artefactsDegats = useMemo(() => artifactDamageProfile(searchArtifacts), [searchArtifacts]);
  const realDamage = useMemo<RealDamageContext | null>(
    () => (contexteDegatsArtefacts ? { ...contexteDegatsArtefacts, artefacts: artefactsDegats } : null),
    [contexteDegatsArtefacts, artefactsDegats]
  );

  // Ce que le moteur reçoit réellement — partagé entre la recherche et
  // l'estimation affichée avant de lancer quoi que ce soit (voir plus bas) :
  // les deux doivent voir EXACTEMENT la même exigence.
  const requirementSaisi = useMemo<BuildRequirement>(() => {
    const mainStatsReq: NonNullable<BuildRequirement['mainStats']> = {};
    for (const slot of CONFIGURABLE_SLOTS) {
      const codes = mainStatsBySlot[slot];
      if (codes && codes.length > 0) mainStatsReq[slot] = codes;
    }
    return { sets: comboSets, minStats, maxStats, mainStats: mainStatsReq, lockedRunes };
  }, [comboSets, minStats, maxStats, mainStatsBySlot, lockedRunes]);
  // ⚠️ **L'ordre de tour et le tick entrent ICI, avant tout le reste** : la
  // recherche, l'estimation, les diagnostics et la recette exportée voient la
  // même VIT. Attaché à un speed tune, le membre garde sa saisie : son tick
  // resserre la zone du plan.
  const exigenceTour = useMemo(
    () => exigenceDuTour(speedTuneAttache ? null : tourAffiche?.membre ?? null, requirementSaisi, etatsSwiftDuCombo(comboSets)),
    [speedTuneAttache, tourAffiche, requirementSaisi, comboSets]
  );
  const requirement = exigenceTour.etat === 'prete' ? exigenceTour.requirement : requirementSaisi;
  const conflitTour = exigenceTour.etat === 'prete' ? exigenceTour.conflit : null;
  const vitesseAtteignable = useMemo(() => {
    const m = tourAffiche?.membre;
    if (!m?.decalage) return null;
    const { ficheMax } = bornesDuMembre(m.base, pool, m.etatsSwift, 0);
    return { min: m.base + m.decalage.sansSwift, max: Math.max(...etatsSwiftDuCombo(comboSets).map((s) => (s ? ficheMax.swift + m.decalage!.swift : ficheMax.sansSwift + m.decalage!.sansSwift))) };
  }, [tourAffiche, pool, comboSets]);
  // Kit en chargement, aucune vitesse possible ou champ hors plage : la
  // recherche ne part pas, l'encart ou le champ dit pourquoi.
  const tourBloque = exigenceTour.etat === 'kits' || exigenceTour.etat === 'vide' || conflitTour !== null;
  // « Interdire les broken sets » entre ici, au même étage que les auras :
  // l'estimation, les diagnostics et la recherche voient la même exigence.
  const requirementSansSpeedTune = useMemo(
    () => avecInterdictionBroken(avecAurasConditions(requirement, damageSetup, compterAurasResPre), interdireBroken),
    [requirement, damageSetup, compterAurasResPre, interdireBroken]
  );
  // ⚠️ **Sous une contrainte de speed tune, la VIT de fiche suit l'enveloppe
  // de la zone** (`exigenceSousSpeedTune`) : minimum de la zone, maximum le
  // plus serré des deux. Les runes ne voient qu'elle ; le couple exact se juge
  // à la résolution. `null` : zone vide, la recherche ne part pas
  // (`handleSearch`) — l'exigence d'avant reste pour l'estimation.
  const exigenceSpeedTune = useMemo(
    () => (contrainteSpeedTune ? exigenceSousSpeedTune(requirementSansSpeedTune, contrainteSpeedTune) : null),
    [requirementSansSpeedTune, contrainteSpeedTune]
  );
  // ⚠️ **Précision par sort** (`exigencePrecisionParSort`) : les runes ne
  // voient que le minimum relâché du meilleur bonus qu'une pièce de type
  // éligible apporte aux sorts cochés ; la vraie paire se juge à la
  // résolution. Sans `artifactParams` (aucun monstre), aucun relâchement.
  const piecesTypePrecision = useMemo(
    () => (artifactParams ? candidatsParSorte(artifactParams, 'archetype') : []),
    [artifactParams]
  );
  const requirementAvecAuras = useMemo(
    () => exigencePrecisionParSort(exigenceSpeedTune ?? requirementSansSpeedTune, sortsPrecision, piecesTypePrecision),
    [exigenceSpeedTune, requirementSansSpeedTune, sortsPrecision, piecesTypePrecision]
  );
  // Attaché, la recherche attend une zone prête et non vide (spec, « Calcul et cache »).
  const speedTuneBloque = speedTuneAttache && (!contrainteSpeedTune || !exigenceSpeedTune);
  // Le seul blocage qui vient d'un champ des critères : il se signale sur ce
  // champ (`Conditions`), les autres dans l'encart du speed tune.
  const conflitVitesse = useMemo(
    () => (speedTuneAttache && contrainteSpeedTune ? conflitVitesseMax(requirementSansSpeedTune, contrainteSpeedTune) : null),
    [speedTuneAttache, contrainteSpeedTune, requirementSansSpeedTune]
  );

  /**
   * Ce que l'INVENTAIRE d'artéfacts peut apporter, borné des deux côtés —
   * ce qui décide de la FAISABILITÉ, là où `searchArtifacts` ne décide que
   * de la NOTATION.
   *
   * ⚠️ **La paire représentative ne pouvait pas tenir ce rôle.** Elle est
   * choisie pour son score ; en « Libre », `evaluer` somme les stats
   * principales et retient donc deux PV+1500, apportant `+0 DEF` alors que
   * l'inventaire contient des artéfacts DEF. Un minimum de DEF devait alors
   * être franchi par les runes seules, sans raison — au point que forcer la
   * principale sur DEF rendait PLUS de résultats que « Libre », qui autorise
   * pourtant strictement plus de paires. Voir
   * docs/03-developpeur/optimizer/, « Bornes d'apport pendant la recherche ».
   *
   * ⚠️ **La borne est calculée PAR STAT ISOLÉE, donc pas conjointement
   * atteignable** : avec des minimums sur PV, ATQ et DEF à la fois, le vecteur
   * porte les trois maxima, alors qu'une paire ne compte que deux
   * emplacements. C'est assumé — une borne optimiste ne peut que retenir trop.
   * La vérification conjointe est faite en aval par `respecteMinimums`, qui
   * n'est donc PAS optionnelle.
   *
   * ⚠️ Ne balaie que les stats réellement contraintes, dans le sens qui l'est
   * (voir `bornesArtefacts`) — sans minimum ni maximum posé, aucun balayage.
   */
  const searchArtifactBounds = useMemo(() => {
    if (!artifactParams) return undefined;
    const avecMinimum = (Object.keys(requirement.minStats) as StatKey[]).filter((k) => (requirement.minStats[k] ?? 0) > 0);
    const avecMaximum = (Object.keys(requirement.maxStats ?? {}) as StatKey[]).filter((k) => (requirement.maxStats?.[k] ?? 0) > 0);
    if (avecMinimum.length === 0 && avecMaximum.length === 0) return undefined;
    return bornesArtefacts(artifactParams, avecMinimum, avecMaximum);
  }, [artifactParams, requirement]);

  // Indication du nombre de builds qui vont être testés — un ORDRE DE
  // GRANDEUR (le produit des pools filtrés par emplacement), pas le nombre
  // réellement exploré : le meet-in-the-middle n'énumère jamais ce produit en
  // entier. Utile pour juger si les critères actuels sont trop larges ou trop
  // stricts avant d'attendre un résultat.
  const estimate = useMemo(() => {
    if (!selected || comboSets.length === 0) return null;
    return estimateSearchSpace(pool, requirementAvecAuras, selected.gear.base, slotFilterCap, objective, objectiveStats);
  }, [selected, comboSets, pool, requirementAvecAuras, slotFilterCap, objective, objectiveStats]);

  // Diagnostic affiché UNIQUEMENT si une recherche aboutit à 0 résultat (voir
  // le rendu plus bas) : pour chaque condition posée, le meilleur cas
  // MATHÉMATIQUEMENT atteignable en l'isolant des autres — permet de
  // distinguer, au moins pour certaines stats, une preuve d'impossibilité
  // d'un simple échec de la recherche à trouver ce qui existe pourtant. Coût
  // négligeable (une passe O(pool), pas une recherche) : calculée à chaque
  // rendu plutôt que seulement sur clic, elle reste bon marché même si
  // jamais affichée. Voir `diagnoseFeasibility` dans runeBuildOptim.ts pour
  // ce que « satisfiable » garantit et ne garantit PAS.
  const feasibilityDiagnosis = useMemo<StatFeasibility[]>(() => {
    const fige = search.contexte?.recherche;
    if (fige) return diagnoseFeasibility({ base: fige.base, artifacts: fige.artifacts, artifactBounds: fige.artifactBounds, relic: fige.relic, pool: fige.pool, requirement: fige.requirement, metric: fige.metric });
    if (!selected) return [];
    return diagnoseFeasibility({ base: selected.gear.base, artifacts: searchArtifacts, artifactBounds: searchArtifactBounds, relic: selected.gear.relic, pool, requirement: requirementAvecAuras, metric });
  }, [search.contexte, selected, searchArtifacts, searchArtifactBounds, pool, requirementAvecAuras, metric]);
  const impossibleFeasibility = useMemo(() => feasibilityDiagnosis.filter((f) => !f.satisfiable), [feasibilityDiagnosis]);

  // Palier 2 (voir `rankBlockingConditions` dans runeBuildOptim.ts) — bien
  // plus coûteux que le palier 1 ci-dessus (une dichotomie par condition
  // posée, O(N × log(plage)) passes de pré-filtrage contre une seule) :
  // calculé UNIQUEMENT quand il sera réellement affiché — activé
  // (`diagnoseBlockingEnabled`, « Réglages avancés ») ET une recherche vient
  // de renvoyer 0 résultat — jamais à chaque frappe comme le palier 1.
  const blockingDiagnosis = useMemo<BlockingConditionsDiagnosis | null>(() => {
    if (!selected || !diagnoseBlockingEnabled) return null;
    if (!result || result.nombre > 0) return null;
    const fige = search.contexte?.recherche;
    if (fige) return rankBlockingConditions({ base: fige.base, artifacts: fige.artifacts, artifactBounds: fige.artifactBounds, relic: fige.relic, pool: fige.pool, requirement: fige.requirement, metric: fige.metric });
    return rankBlockingConditions({ base: selected.gear.base, artifacts: searchArtifacts, artifactBounds: searchArtifactBounds, relic: selected.gear.relic, pool, requirement: requirementAvecAuras, metric });
  }, [search.contexte, selected, diagnoseBlockingEnabled, result, searchArtifacts, searchArtifactBounds, pool, requirementAvecAuras, metric]);

  // Le filet de temps de 10 min (`HARD_TIMEOUT_MS`) s'applique toujours :
  // l'ancien « Rechercher jusqu'à épuisement complet », qui le levait, est
  // retiré — mesuré sur un compte réel au préréglage Extrême, le cas le plus
  // lourd trouvé s'achève en 30 s, en séquentiel. Le plafond de builds
  // (`maxCollected`) n'arrête plus la recherche : le classeur en garde les
  // meilleurs selon l'objectif (`auDelaDuPlafond`).
  function handleSearch() {
    if (!selected) return;
    if (comboSets.length === 0) {
      setSetPickerInvalid(true);
      if (sousLg) setPickerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      else setGuideCriteres((n) => (n ?? 0) + 1);
      return;
    }
    setSetPickerInvalid(false);
    if (speedTuneBloque || tourBloque) {
      // Le message est déjà sous les conditions : on y amène, au doigt comme
      // au bureau (onglet « Critères »).
      if (conflitVitesse || conflitTour || exigenceTour.etat === 'vide') {
        if (sousLg) conditionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        else setGuideCriteres((n) => (n ?? 0) + 1);
      }
      return;
    }
    setStoppedManually(false);
    // Le tri de départ est la colonne de l'objectif ; Vitesse se trie par VIT.
    const triDeDepart = triDesResultats(objective);
    optimizer.poserTriRecherche(triDeDepart);
    setResultsPage(1);
    setBonusAffichage(excludeBase);
    const params: SearchParams = {
      base: selected.gear.base,
      artifacts: searchArtifacts,
      // ⚠️ La FAISABILITÉ se décide ici, plus sur `artifacts` — voir
      // `searchArtifactBounds` et SearchParams.artifactBounds.
      artifactBounds: searchArtifactBounds,
      relic: selected.gear.relic,
      // ⚠️ **Troisième producteur de `relicContext`** (les deux autres : `recipeToSearchParams.ts` pour le CLI,
      // `buildCaseSearchParams` pour le harnais). L'intention vient d'UNE
      // seule fonction pure (`relicIntentDepuisEtat`, useOptimizerState.ts),
      // mêmes règles que `recipeToRelicIntent` — jamais une relecture séparée
      // des trois champs ici.
      relicContext: resoudreContexteRelique(
        relicIntentDepuisEtat(optimiserArtefacts, relicMainChoice, relicUniqueChoice, relicMinUpgrade),
        selected.gear.relic,
        relics
      ),
      pool,
      requirement: requirementAvecAuras,
      metric,
      // « Plafonner l'efficience » : la mesure de chaque build, figée dans la
      // recherche comme `metric` (cartes, tableau et tri la relisent ici),
      // avec le lead effectif du monstre (celui du combat, `damageSetup`) et
      // les auras RES/PRÉ comptées comme pour les conditions.
      plafondEfficience: plafondEfficienceDe(plafonnerEfficience, damageSetup, compterAurasResPre),
      maxMs: HARD_TIMEOUT_MS,
      // Au-delà du plafond, le classeur garde les meilleurs selon l'objectif.
      auDelaDuPlafond: true,
      slotFilterCap,
      objective,
      // ⚠️ `undefined` hors de « Dégâts réels » — le moteur retombe alors sur
      // `OBJECTIVE_RELEVANT_STATS[objective]`, comportement inchangé.
      objectiveStats,
      // ⚠️ Toujours `false` : l'interrupteur « Prioriser les stats les plus
      // difficiles » est retiré de l'écran (sans gain mesuré). Ni une
      // session reprise ni une recette importée ne le réactivent.
    };
    const photo = contexteResultat({ params, fiche: selected.gear,
      // ⚠️ Sous une contrainte de speed tune, la résolution a lieu même sans
      // optimisation des artéfacts : la paire portée, seule candidate, doit
      // encore tenir la zone avec la fiche de chaque build.
      resolution: artifactParams && (optimiserArtefacts || contrainteSpeedTune) ? { fiche: selected.gear, artifactParams,
        regime: regimeEquipement, degats: contexteDegatsArtefacts, exclusive: contexteExclusive,
        requirement: requirementAvecAuras, relicContext: params.relicContext } : null,
      realDamage, damageSetup, exclusive: contexteExclusive, signature: signatureArtefacts, idInventaire: importDuCompte, idEspece: selected.monster.com2usId ?? null,
      toutVerifier: verifierToutesLesCombinaisons });
    // Les bornes posées restent : une nouvelle recherche se lit sous les mêmes filtres.
    // Le tableau demande ses onze valeurs dès la première vue, comme l'effet
    // de la vue plus bas (`colonnesCompletes`).
    run(params, photo, { tri: triDeDepart, sens: 'desc', bornes: bornesVue, metric, page: 1, afficherDepassement,
      ...(formeResultats === 'tableau' ? { colonnesCompletes: true } : {}) }, { exhaustif: profondeur === 'exhaustif' });
  }

  // Exporte la RECETTE de cette recherche (set, minimums, objectif,
  // réglages) — jamais le pool de runes ni le compte, qui appartiennent à
  // qui la relance. Sert à trois choses : (1) reproduire fidèlement un cas
  // signalé sans retranscrire les réglages à la main (source de plusieurs
  // erreurs vécues en investigation — conversion bonus/total, défauts
  // d'écran périmés), (2) partager une recherche entre joueurs, chacun
  // l'appliquant à son propre inventaire, (3) réutilisable tel quel par un
  // script Node (voir scripts/lib/) ou, plus tard, par les recommandations
  // de decks. Voir src/lib/optimizerRecipe.ts.
  function exportRecipe() {
    if (!selected || selected.monster.com2usId == null || speedTuneBloque || tourBloque) return;
    const recipe = buildOptimizerRecipe({
      monsterCom2usId: selected.monster.com2usId,
      monsterName: selected.monster.name,
      // Sert au lecteur à savoir si la recette vient de SON compte — voir
      // `OptimizerRecipe.wizardName` et le repli de `importRecipe`.
      wizardName: accountName,
      requirement,
      objective,
      // Le lead reste personnel ; les compétences portent le mode effectif
      // décidé par le contenu, pour reproduire la recherche sans liste au CLI.
      damageSetup: { ...damageSetupPersonnel, summonerSkills: damageSetup.summonerSkills },
      compterAurasResPre,
      metric,
      slotFilterPreset: profondeur,
      verifierToutesLesCombinaisons,
      simulationRunes,
      interdireBroken,
      plafonnerEfficience,
      excludeUsedRunes,
      excludeUsedScope,
      excludedSelectors,
      ignoreArtifacts: !optimiserArtefacts,
      artifactMainByKind,
      lignesVerrouillees,
      // Vide : omis, la recette d'avant champ pour champ.
      ...(sortsPrecision.length > 0 ? { sortsPrecision } : {}),
      relicMainChoice,
      relicUniqueChoice,
      relicMinUpgrade,
      // La contrainte que la recherche lit, pour que le CLI la rejoue.
      ...(contrainteSpeedTune ? { speedTune: contrainteSpeedTune } : {}),
    });
    const jour = jourLocal();
    const DIACRITICS = new RegExp('[̀-ͯ]', 'g');
    const slug = selected.monster.name.toLowerCase().normalize('NFD').replace(DIACRITICS, '').replace(/[^a-z0-9]+/g, '-');
    // Préfixe de la marque : `swblacksmith-optimizer-…`.
    // Seul le NOM du fichier change ; son contenu et son format, non.
    telechargerTexte(`${PREFIXE_FICHIER}-optimizer-${slug}-${jour}.json`, JSON.stringify(recipe, null, 2));
  }

  // Reprend une recette importée (export d'un autre joueur, ou la sienne
  // gardée de côté) — remplit les réglages tels quels, et sélectionne le
  // monstre de CETTE box si son com2usId s'y trouve (peut différer du
  // joueur qui a exporté : chacun l'applique à son propre inventaire, voir
  // src/lib/optimizerRecipe.ts). Rien n'est irréversible : ça REMPLACE la
  // saisie en cours, comme changer n'importe quel réglage à la main —
  // aucune confirmation nécessaire.
  // Brouillon de saisie du champ « Page X / Y » — `null` tant qu'on n'y
  // tape pas (affiche alors `resultsPage`, la vraie valeur). Distinct de
  // `resultsPage` lui-même : un numéro de page ne peut jamais être « vide »
  // en soi (contrairement à une condition de stat, voir NumberField.tsx/
  // `allowEmpty`), mais le CHAMP, pendant la frappe, doit pouvoir passer par
  // un état vide (tout sélectionner puis taper un nouveau nombre) sans que
  // React ne le re-remplisse aussitôt avec l'ancienne valeur — c'est
  // exactement le bug vécu ici : `onChange` ignorait la chaîne vide sans
  // jamais mettre à jour l'état, donc le champ contrôlé revenait TOUJOURS
  // à l'ancien chiffre, rendant impossible de le vider avant de retaper.
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  // Le build ouvert en détail depuis le tableau des résultats (ses runes).
  const [detailTableau, setDetailTableau] = useState<string | null>(null);
  // « Stats totales / Stats bonus » du tableau des résultats, et « Stats de
  // base exclues » de la grille des filtres (cartes) : un seul réglage
  // d'AFFICHAGE, distinct de « Stats de base exclues » des conditions
  // (réglage de recherche). Il part de
  // celui-ci, photographié au lancement (`handleSearch`), puis ne change que
  // par l'utilisateur.
  const [bonusAffichage, setBonusAffichage] = useState(excludeBase);
  const [importMsg, setImportMsg] = useState<MessageImport | null>(null);
  const importFileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!importMsg) return;
    // Un message porteur d'un avertissement de conversion n'a pas de délai
    // (`null`) : il reste jusqu'au prochain import — voir `delaiEffacementImport` (messageImport.ts).
    const delai = delaiEffacementImport(importMsg);
    if (delai === null) return;
    const t = setTimeout(() => setImportMsg(null), delai);
    return () => clearTimeout(t);
  }, [importMsg]);

  // Rappel « Pense à vérifier les sets d'aura externes. »
  // — décidé par `doitRappeler` dans le seul geste de la liste de travail
  // (zone C, plus bas), effacé après `DUREE_ATTENTION_MS` (3 s) par le même
  // patron de minuterie qu'`importMsg`. Un JETON qui s'incrémente, pas un
  // booléen : un second changement de monstre pendant les 3 s relance la
  // minuterie au lieu de laisser la première éteindre le second rappel.
  // ⚠️ **Un seul état pour DEUX rendus** : la boîte des
  // auras d'« État de mon monstre » et le message sous la liste de la zone C
  // lisent tous deux `rappelAuras !== null` — aucun n'a sa minuterie à lui.
  const [rappelAuras, setRappelAuras] = useState<number | null>(null);
  useEffect(() => {
    if (rappelAuras === null) return;
    const t = setTimeout(() => setRappelAuras(null), DUREE_ATTENTION_MS);
    return () => clearTimeout(t);
  }, [rappelAuras]);

  // ── Ouverture guidée vers l'interrupteur des auras RES/PRE
  // Ajouter Accuracy ou Tolerance aux auras externes (« État de mon
  // monstre ») ou le choisir comme set recherché guide vers « Compter les
  // effets d'auras Tolerance et Précision dans les conditions ». La décision
  // est `guideVersResPre` (aurasExternes.ts), prise au geste, jamais à
  // l'import ni au changement de monstre.
  // ⚠️ **Deux formes, une par format**, choisies par `SOUS_LG` comme le
  // panneau lui-même (`MobileSheet`) et la page de bureau (`PageBureau`) :
  // - au bureau, la colonne repliable « Aura, exclusion, avancés », où
  //   l'interrupteur vit en ligne, s'ouvre (`guideComplements`, lu par
  //   `PageBureau` : l'état des onglets se résout avec la largeur), puis
  //   l'interrupteur est amené à l'écran (effet plus bas) ;
  // - au doigt, le panneau « Options de recherche » s'ouvre par-dessus la
  //   carte (demandé à App.tsx par `onOuvrirMenu`), puis son contenu défile
  //   jusqu'à l'interrupteur (effet plus bas).
  // L'interrupteur est surligné `DUREE_ATTENTION_MS` (3 s), au même token que
  // le rappel ; il reste rendu dans sa surface tant qu'elle est montée
  // (panneau au téléphone, colonne ouverte au bureau).
  const sousLg = useMediaQuery(SOUS_LG);
  const [attentionResPre, setAttentionResPre] = useState<number | null>(null);
  useEffect(() => {
    if (attentionResPre === null) return;
    const t = setTimeout(() => setAttentionResPre(null), DUREE_ATTENTION_MS);
    return () => clearTimeout(t);
  }, [attentionResPre]);
  // Une ref par surface : la colonne « Aura, exclusion, avancés » au bureau,
  // le panneau « Options » au doigt.
  const interrupteurResPreBureauRef = useRef<HTMLDivElement>(null);
  const interrupteurResPrePanneauRef = useRef<HTMLDivElement>(null);
  // L'onglet du groupe, local à l'écran : une recherche ne le réinitialise pas.
  const [ongletBureau, setOngletBureau] = useState<OngletBureau | null>(null);
  const [guideCriteres, setGuideCriteres] = useState<number | null>(null);
  const dernierGuideSet = useRef<number | null>(null);
  useEffect(() => {
    if (sousLg || guideCriteres == null || guideCriteres === dernierGuideSet.current) return;
    const el = setPickerSectionRef.current;
    if (!el) return;
    const image = requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      dernierGuideSet.current = guideCriteres;
    });
    return () => cancelAnimationFrame(image);
  }, [guideCriteres, ongletBureau, sousLg]);
  // Le jeton du guidage vers « Aura, exclusion, avancés ».
  const [guideComplements, setGuideComplements] = useState<number | null>(null);

  function guiderVersResPre() {
    if (sousLg) {
      onOuvrirMenu();
      setAttentionResPre((n) => (n ?? 0) + 1);
      return;
    }
    setGuideComplements((n) => (n ?? 0) + 1);
    setAttentionResPre((n) => (n ?? 0) + 1);
  }

  // Puis l'interrupteur lui-même, une fois sa surface ouverte : au doigt, il
  // est le DERNIER réglage du panneau, sous « Exclusion de runes » ; au
  // bureau, le bas de la colonne peut dépasser de l'écran (`nearest` : le
  // moindre défilement qui le montre). `requestAnimationFrame` : la colonne
  // ouverte se met en page dans un effet, à laisser finir avant de mesurer.
  useEffect(() => {
    if (attentionResPre === null) return;
    // Au bureau, l'interrupteur n'est rendu que colonne ouverte : l'effet se
    // rejoue quand l'onglet du groupe change (`ongletBureau`).
    const el = sousLg
      ? menuOuvert
        ? interrupteurResPrePanneauRef.current
        : null
      : interrupteurResPreBureauRef.current;
    if (!el) return;
    // Au bureau, la colonne ou la pile défile seule.
    const image = requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: 'smooth', block: sousLg ? 'center' : 'nearest' });
    });
    return () => cancelAnimationFrame(image);
  }, [attentionResPre, sousLg, menuOuvert, ongletBureau]);

  function importRecipe(file: File) {
    file.text().then((text) => {
      const { recipe, error, avertissements } = parseOptimizerRecipe(text, textes);
      if (!recipe) {
        setImportMsg({ text: os.recette.refuse(error ?? ''), error: true });
        return;
      }
      optimizer.effacerProprietaireCriteres();
      // ⚠️ Résolu dans TOUT le bestiaire (`allMonsters`), pas seulement les
      // monstres possédés — la recherche « Monstre à optimiser » couvre
      // tout le bestiaire, donc une
      // recette reçue d'un autre joueur pour un monstre qu'on ne possède pas
      // reste sélectionnable (repli sur ses stats de base 6★, voir
      // `selected`) au lieu d'échouer.
      const match = allMonsters.find((m) => m.com2usId === recipe.monsterCom2usId);
      // Une recette d'une AUTRE espèce change de monstre : même chemin que
      // `pickSpecies` et `choisirExemplaire` (`resetSearch`), AVANT les valeurs
      // de la recette, qui l'emportent. Les filtres d'affichage (tri, sens,
      // bornes) et les résultats appartiennent au monstre : ils tombent avec
      // lui. Même espèce : rien n'est remis à zéro.
      if (match && String(match.id) !== selectedId) resetSearch();
      optimizer.poserCriteresAutomatiques({ comboSets: recipe.requirement.sets, minStats: recipe.requirement.minStats,
        maxStats: recipe.requirement.maxStats ?? {}, mainStatsBySlot: recipe.requirement.mainStats ?? {} });
      // ⚠️ **Runes imposées : gardées SEULEMENT si elles existent dans CET
      // inventaire.** Un `runeId` est propre à un compte — une recette reçue
      // d'un autre joueur en porte forcément d'inconnus, et les garder
      // viderait le pool du slot concerné (donc zéro résultat) sans que rien
      // n'explique pourquoi. Même tolérance que `excludedSelectors` : ce qui
      // ne se résout pas est ignoré, jamais une erreur d'import — mais on le
      // DIT (voir le message plus bas), contrairement aux sélecteurs
      // d'exclusion dont la perte est sans conséquence sur le résultat.
      const locksRecus = recipe.requirement.lockedRunes ?? {};
      const locksValides: Partial<Record<number, number>> = {};
      let locksIgnores = 0;
      for (const [slot, runeId] of Object.entries(locksRecus)) {
        if (runeId != null && runeById.has(runeId)) locksValides[Number(slot)] = runeId;
        else locksIgnores++;
      }
      optimizer.poserCriteresAutomatiques({ lockedRunes: locksValides });
      // ⚠️ Repli sur « Efficience » pour DEUX valeurs devenues invalides :
      // `speed_nuker` (retiré, remplacé par « Dégâts réels ») et `degats`
      // (formule générique sans sort ni adversaire, retirée —
      // approximation strictement inférieure de « Dégâts réels » une fois
      // celle-ci mature). Une recette exportée avant l'un ou l'autre retrait
      // porte encore ces valeurs — `parseOptimizerRecipe` les accepte
      // explicitement pour cette compatibilité, donc sans ce repli l'état affiché
      // porterait une valeur qu'aucun bouton ne peut représenter. « Efficience »,
      // pas « Dégâts réels » : celle-ci EXIGE un sort/adversaire résolus
      // (`objectiveScore` lève sans contexte, voir runeBuildOptim.ts) — une
      // recette ancienne n'en a pas forcément un valide pour CE compte-ci.
      const legacyObjective = recipe.objective as unknown as string;
      optimizer.poserCriteresAutomatiques({ objective: legacyObjective === 'speed_nuker' || legacyObjective === 'degats' ? 'efficience' : recipe.objective });
      // ⚠️ `?? DEFAULT_DAMAGE_SETUP` : une recette exportée AVANT ce champ n'a
      // pas de `damageSetup`. Le `skillCom2usId` qu'elle porte, lui, peut
      // désigner un sort d'un AUTRE monstre que celui de cette box — c'est
      // `resolveDamageSkill` qui retombe alors sur le sort par défaut, pas
      // une erreur d'import (même tolérance que le monstre lui-même, plus bas).
      optimizer.poserCriteresAutomatiques({ damageSetup: recipe.damageSetup ?? DEFAULT_DAMAGE_SETUP,
        compterAurasResPre: recipe.compterAurasResPre ?? true });
      // « Exhaustif » hors de l'application de bureau : Moyen, et cela se dit.
      const profondeurRecette = profondeurPermise(recipe.slotFilterPreset, estBureau());
      const exhaustifRetire = profondeurRecette !== recipe.slotFilterPreset;
      setSlotFilterPreset(profondeurRecette);
      // ⚠️ `?? false` : une recette exportée avant ce champ ne le porte pas
      // (`undefined`) — désactivé, le défaut, plutôt qu'une valeur non
      // booléenne propagée à l'état.
      setVerifierToutesLesCombinaisons(recipe.verifierToutesLesCombinaisons ?? false);
      // ⚠️ Même repli : rien de simulé. L'ancien `simulerRunesMaxees` est
      // déjà traduit par `parseOptimizerRecipe`.
      setSimulationRunes(recipe.simulationRunes ?? SIMULATION_RUNES_AUCUNE);
      // Même repli : une recette d'avant ce champ autorise les broken sets.
      setInterdireBroken(recipe.interdireBroken ?? false);
      setPlafonnerEfficience(recipe.plafonnerEfficience ?? false);
      // ⚠️ Repli sur l'ANCIEN champ `exploreAll` (recette exportée avant ce
      // renommage/inversion) : `exploreAll` coché = pas d'exclusion
      // (`excludeUsedRunes = false`, comportement identique) ; décoché =
      // exclusion box (`excludeUsedRunes = true`, `excludeUsedScope = 'box'`
      // — seul périmètre que l'ancienne case connaissait). Une recette déjà
      // à jour porte directement `excludeUsedRunes`/`excludeUsedScope`.
      const legacy = recipe as unknown as { exploreAll?: boolean };
      setExcludeUsedRunes(recipe.excludeUsedRunes ?? legacy.exploreAll === false);
      setExcludeUsedScope(recipe.excludeUsedScope ?? 'box');
      // ⚠️ `?? []` : même repli que `verifierToutesLesCombinaisons` ci-dessus, pour les
      // recettes exportées avant ce champ. Les sélecteurs sont re-résolus
      // contre CE compte au moment de la recherche (voir optimizerExclusion.
      // ts) — un monstre absent ici est silencieusement ignoré, pas une erreur.
      setExcludedSelectors(recipe.excludedSelectors ?? []);
      optimizer.poserCriteresAutomatiques({ optimiserArtefacts: !recipe.ignoreArtifacts });
      // ⚠️ « Comme équipé » ne se partage pas — la règle, son
      // pourquoi et le repli sur une provenance inconnue vivent dans
      // `mainsPourCeCompte` (optimizerRecipe.ts), fonction pure et testée.
      const { mains, bascules } = mainsPourCeCompte(recipe, accountName);
      optimizer.poserCriteresAutomatiques({ artifactMainByKind: mains });
      // ⚠️ `?? []` : une recette exportée AVANT ce champ ne le porte pas (voir
      // `OptimizerRecipe.lignesVerrouillees`, optionnel exprès).
      optimizer.poserCriteresAutomatiques({ lignesVerrouillees: recipe.lignesVerrouillees ?? [] });
      // ⚠️ `?? []`, même repli : avant ce champ, le minimum de Précision portait sur la stat.
      optimizer.poserCriteresAutomatiques({ sortsPrecision: normaliserSortsPrecision(recipe.sortsPrecision ?? []) });
      // ⚠️ **Même canal que la bascule artéfact** (« mêmes trois
      // règles ») : `relicMainPourCeCompte` (optimizerRecipe.ts) applique la
      // bascule « equipped » → « libre » sur compte différent ; le défaut
      // (`DEFAULT_RELIC_MAIN_CHOICE`) ne s'applique QUE si la recette ne
      // porte pas le champ (recette antérieure à ce champ) — posé plus bas.
      const { main: relicMainResolu, bascule: relicBascule } = relicMainPourCeCompte(recipe, accountName);
      optimizer.poserCriteresAutomatiques({ relicUniqueChoice: recipe.relicUniqueChoice ?? 'libre' });
      setRelicMinUpgrade(recipe.relicMinUpgrade ?? DEFAULT_RELIC_MIN_UPGRADE);

      // Les runes imposées ignorées (voir plus haut) sont signalées en
      // SUFFIXE du message d'import — un verrou perdu change réellement le
      // résultat, contrairement à un sélecteur d'exclusion introuvable.
      const suffixeLocks = locksIgnores > 0 ? ` ${os.recette.verrousIgnores(locksIgnores)}` : ''
        // ⚠️ La bascule « Comme équipé » → « Libre » se DIT : elle
        // change ce que la recherche va renvoyer, exactement comme un verrou
        // perdu. Une recette qui se comporte autrement que chez son auteur,
        // sans un mot, serait pire que la donnée transportée telle quelle.
        + (bascules ? ` ${os.recette.autreCompteArtefacts}` : '')
        + (relicBascule ? ` ${os.recette.autreCompteRelique}` : '')
        // La contrainte de speed tune de la recette sert au CLI : à l'écran,
        // elle vient du plan de l'équipe du membre, et cela se dit.
        + (recipe.speedTune ? ` ${os.recette.speedTuneIgnore}` : '')
        + (exhaustifRetire ? ` ${os.recette.exhaustifBureau}` : '')
        // ⚠️ Ce que le parseur a CONVERTI (l'ancien mode critique « Moyenne »
        // → « Critique ») se dit aussi, mot pour mot
        // comme le CLI (`chargerRecette`) : jamais une conversion silencieuse.
        + (avertissements ?? []).map((a) => ` ${a}`).join('');
      // Un avertissement de conversion change le TON et la DURÉE du message :
      // token `warn`, sans effacement automatique (`messageImport.ts`).
      const avecAvertissement = (avertissements ?? []).length > 0 || exhaustifRetire;
      if (match) {
        // ⚠️ Une recette ne porte que l'ESPÈCE (`monsterCom2usId`), jamais un
        // exemplaire précis (voir le commentaire de `gearSource` plus haut) —
        // repli sur Box, comme si l'utilisateur venait de le choisir dans
        // cette source (même règle que `pickSpecies` : premier exemplaire de
        // la box, PAS un repli sur « non possédé » dès que la box en compte
        // plusieurs) ; possédée NULLE PART → sélecteur `unowned`.
        setGearSource('box');
        const boxCandidates = speciesCandidatesBySource(match.com2usId, box, exclusionData).box;
        setSourceSelector(boxCandidates[0]?.selector ?? unownedSelectorIfNoneOwned(match, box, exclusionData));
        setSelectedId(String(match.id));
        // Défaut (même source que `pickSpecies`) seulement si la recette ne
        // porte pas le champ (`relicMainResolu` absent).
        optimizer.poserCriteresAutomatiques({ relicMainChoice: relicMainResolu ?? DEFAULT_RELIC_MAIN_CHOICE });
        setImportMsg({ text: `${os.recette.importes(recipe.monsterName)}${suffixeLocks}`, avertissement: avecAvertissement });
      } else {
        // Cas limite : le `com2usId` de la recette ne correspond à AUCUN
        // monstre des données actuellement chargées (ex. retiré du jeu) —
        // devrait rester rare maintenant que `allMonsters` couvre tout le
        // bestiaire (autrement, ce message apparaîtrait dès que le
        // monstre n'est simplement pas POSSÉDÉ, un cas bien plus courant).
        optimizer.poserCriteresAutomatiques({ relicMainChoice: relicMainResolu ?? DEFAULT_RELIC_MAIN_CHOICE });
        setImportMsg({
          text: `${os.recette.monstreIntrouvable(recipe.monsterName)}${suffixeLocks}`,
          avertissement: avecAvertissement,
        });
      }
    });
  }

  // La vue (tri et son sens, bornes, mesure, page) part au classeur, qui en
  // compose la page ; l'écran n'en reçoit que l'instantané : vingt cartes au
  // plus, comptes, versions. Aucun de ces réglages ne résout d'équipement,
  // sauf la page demandée en naviguant (le classeur le distingue d'un
  // changement de tri ou de borne).
  // Cartes ou tableau : un réglage du bureau ; le téléphone garde les cartes.
  // Le tableau demande les onze valeurs de chaque build (`colonnesCompletes`).
  const formeChoisie = useFormeResultats();
  const formeResultats: FormeResultats = sousLg ? 'cartes' : formeChoisie;
  const { changerVue } = search;
  useEffect(() => {
    changerVue({ tri: sortBy, sens: sensTri, bornes: bornesVue, metric, page: resultsPage, afficherDepassement,
      ...(formeResultats === 'tableau' ? { colonnesCompletes: true } : {}) });
  }, [changerVue, sortBy, sensTri, bornesVue, metric, resultsPage, afficherDepassement, formeResultats]);
  const instantane = search.classement;
  const interrompu = search.classementInterrompu;

  const RESULTS_PAGE_SIZE = TAILLE_PAGE_CLASSEMENT;

  /**
   * Optimisation d'artéfacts des meilleurs builds, EN TEMPS MASQUÉ pendant que
   * les Workers cherchent encore.
   *
   * ⚠️ Chaque build a SA paire : deux builds voisins n'appellent pas les mêmes
   * artéfacts. `searchArtifacts` (la paire supposée, commune) ne sert qu'à
   * noter les candidats pendant la recherche et de repli d'affichage tant que
   * le vrai calcul n'a pas atteint ce build.
   *
   * ⚠️ La signature vide le cache dès qu'un réglage change QUELLES LIGNES
   * COMPTENT — pas seulement l'inventaire : `analyserPertinence` en dépend,
   * donc la paire gagnante aussi.
   */
  const signatureArtefacts = useMemo(
    () =>
      calculerSignatureArtefacts({
        monstreCom2usId: selected?.monster.com2usId ?? -1,
        // ⚠️ Le réglage ENTIER : n'en prendre que quelques champs laissait le
        // cache intact quand on changeait le buff ATQ ou les PV de la cible.
        damageSetup,
        compterAurasResPre,
        // ⚠️ **Le RÉGIME EFFECTIF (`regimeEquipement`), jamais `regimePaire`
        // brut** :
        // `regimePaire` ne rabat PAS « Dégâts réels » sur `aucun` quand le
        // sort n'est pas encore calculable — c'est `regimeEquipement` qui le
        // fait, une fois, AVANT `entreeResolutionDuBuild`. Utiliser `regimePaire`
        // ici laissait la signature identique pendant la transition « sort
        // indisponible → calculable » (`contexteDegatsArtefacts` passe de
        // `null` à un contexte, `regimePaire` reste `'degats_reels'` dans les
        // deux cas) : le cache restait celui du régime `aucun`, périmé.
        // ⚠️ Deux critères ne partagent cette clé que si la paire optimale
        // est démontrablement la même : c'est le cas de tous ceux qu'aucun
        // artéfact ne touche (efficience, VIT, TC, DCC, RES, PRE), regroupés
        // sous `'aucun'`. Basculer entre eux ne recalcule donc plus 100
        // builds pour retrouver la même paire. Trop regrouper afficherait une
        // paire périmée — le régime est établi sur ce qu'un artéfact peut
        // bouger, jamais sur une intuition.
        regimeEquipement,
        ignoreArtifacts: !optimiserArtefacts,
        principaleParSorte: artifactMainByKind,
        lignesVerrouillees,
        relique: selected?.gear.relic ?? null,
        nbArtefacts: artifacts.length,
        // ⚠️ La dimension relique de la recherche : mode, pool
        // éligible, choix, seuil — tout dans l'empreinte canonique. Un tri
        // qui change de régime invalide déjà par `objective` ci-dessus ; un
        // tri qui n'en change pas ne relance rien.
        empreinteRelique: relicContextRecherche?.empreinte ?? null,
        // ⚠️ Le résolveur consomme `requirement`
        // (minimums ET maximums) ; sans lui ici, relancer
        // avec un autre maximum gardait un couple devenu infaisable en cache.
        requirement: requirementAvecAuras,
        // ⚠️ Les artéfacts RÉSERVÉS par les autres builds validés de la liste
        // active sortent de l'inventaire de la paire (`artifactParams`) : les
        // libérer (« Libérer les artéfacts », zone C) ou changer de liste
        // active doit vider le cache. Sans eux ici, les cartes déjà calculées
        // gardaient leur paire d'avant, même après une nouvelle recherche.
        // Un ensemble : l'ordre est sans effet.
        artefactsReserves,
        // ⚠️ Un emplacement figé sur « Comme équipé » n'a qu'un
        // candidat : la pièce que porte la fiche. Valider un build de CE
        // monstre, « Voir le runage réellement porté » ou changer d'exemplaire
        // de la même espèce la remplacent. Les sortes libres n'y
        // entrent pas : leur pièce portée n'est jamais lue.
        piecesFigees: piecesFigeesDe(artifactMainByKind, selected?.gear.artifacts ?? []),
        // ⚠️ L'identité de l'import du compte : le cache est indexé
        // par les identifiants de runes et ne voyait de l'inventaire que le
        // nombre d'artéfacts. Un réimport qui changeait des pièces ou des
        // runes à nombre et identifiants égaux gardait les paires de l'ancien
        // compte ; chaque import vide le cache.
        importDuCompte,
        empreinteSpeedTune: empreinteSpeedTune(contrainteSpeedTune),
        // Les runes simulées gardent leurs identifiants, clés du cache.
        runesMaxees: empreinteSimulation(simulationRunes),
      }),
    [selected?.monster.com2usId, selected?.gear.relic, selected?.gear.artifacts, damageSetup, compterAurasResPre, regimeEquipement, optimiserArtefacts, artifactMainByKind, lignesVerrouillees, artifacts.length, relicContextRecherche?.empreinte, requirementAvecAuras, artefactsReserves, importDuCompte, contrainteSpeedTune, simulationRunes]
  );

  // Les chiffres des cartes lisent la photographie et l'instantané du classeur.
  const contexteResultatAffiche = search.contexte;
  // Les runes et la mesure que la carte écrit sont celles que le classeur a
  // jugées : les runes du contexte (le pool du lancement, mêmes données que
  // l'inventaire jusqu'au prochain import, qui efface les résultats) et la
  // mesure de la vue publiée. Une borne d'Efficience compare donc le chiffre
  // même de la carte.
  const runesDesCartes = contexteResultatAffiche ? runesDuContexte(contexteResultatAffiche) : runeById;
  const mesureDesCartes = instantane?.vue.metric ?? metric;
  const avecFile = instantane ? instantane.comptes.avecFile : contexteResultatAffiche?.resolution != null;
  const aurasPropresDuResultat = useMemo(() => contexteResultatAffiche
    ? aurasPropresParRunes(runesDuContexte(contexteResultatAffiche)) : aurasPropresDe,
  [contexteResultatAffiche, aurasPropresDe]);
  const publicationCouranteRef = useRef(instantane?.versions);
  publicationCouranteRef.current = instantane?.versions;
  const contexteReferenceResultat = useMemo(() => contexteResultatAffiche
    ? { degats: contexteResultatAffiche.realDamage, damageSetup: contexteResultatAffiche.damageSetup, exclusive: contexteResultatAffiche.exclusive }
    : contexteReference, [contexteResultatAffiche, contexteReference]);
  const ficheDeReference = selectionAffichee?.gear;
  const refEhpResultat = useMemo(() => ficheDeReference ? scoreDeReference('ehp', ficheDeReference, contexteReferenceResultat) : null, [ficheDeReference, contexteReferenceResultat]);
  const refDegatsResultat = useMemo(() => ficheDeReference ? scoreDeReference('degats_reels', ficheDeReference, contexteReferenceResultat) : null, [ficheDeReference, contexteReferenceResultat]);
  // La ligne de la fiche du tableau : les références de « Comparer », dans la
  // mesure des cartes (aucune efficience tant que la page publiée est dans
  // l'autre, comme l'écart d'une carte).
  const afficherDepassementDesCartes = instantane?.vue.afficherDepassement ?? afficherDepassement;
  const ligneFiche = useMemo<LigneFiche | null>(() => statsReference ? {
    libelle: vueFiche === 'valide' ? os.buildValide : os.buildOrigine,
    valeurs: valeursDeLaFiche({
      stats: statsReference,
      mesureTotale: refMetric != null && mesureDesCartes === metric ? refMetric : null,
      pvEffectifs: refEhpResultat,
      degatsReels: refDegatsResultat,
    }, afficherDepassementDesCartes),
  } : null, [statsReference, vueFiche, os, refMetric, mesureDesCartes, metric, refEhpResultat, refDegatsResultat, afficherDepassementDesCartes]);
  // Les mêmes références sous la fiche d'« Exemplaire », quand les résultats
  // sont en cartes (le téléphone l'est toujours) : en tableau, la ligne de la
  // fiche les porte.
  const enemyHpReference = contexteReferenceResultat.damageSetup.enemyHp;
  const mesuresFiche = statsReference && refMetric != null && (formeResultats !== 'tableau' || sousLg) ? (
    <MesuresDeLaFiche
      mesureTotale={refMetric}
      metric={metric}
      pvEffectifs={refEhpResultat}
      degats={refDegatsResultat != null
        ? { total: refDegatsResultat, partPvCible: enemyHpReference > 0 ? (refDegatsResultat / enemyHpReference) * 100 : 0 } : null}
    />
  ) : null;

  // Le compte du MOTEUR : le nombre du bilan à la fin, le compte de la
  // progression pendant l'appariement (non plafonné, contrairement à l'aperçu).
  // Au-delà du plafond, le classeur ne garde que les meilleurs : les trouvées
  // affichées s'arrêtent au plafond (la ligne « Plafond dépassé » le dit).
  // La seconde étape d'« Exhaustif » verse des builds nouveaux avant d'avoir
  // retrouvé tous ceux de la première : jamais moins que ce qui est classé.
  const recus = instantane?.comptes.recus ?? 0;
  const plafondGarde = instantane?.depassement?.plafond ?? Infinity;
  const trouvesParLeMoteur = result ? result.nombre : Math.min(plafondGarde, Math.max(recus,
    progress?.phase === 'pairing' ? progress.found : progress?.phase === 'classement' ? progress.trouves : recus));
  // Le compte des TROUVÉES : trouvés par le moteur moins les écartés de la
  // résolution, mesurés comme reçus moins affichables (deux comptes de
  // l'instantané), jamais lus dans le cache de la file (voir
  // `compteAffichable`). Seule source de la ligne de progression et de la
  // ligne de raison ; l'en-tête et les pages lisent les CONFIRMÉES.
  const compteAffiche = compteAffichable({
    trouves: trouvesParLeMoteur,
    recus,
    affichables: instantane?.comptes.affichables ?? 0,
    modeRecherche: relicContextRecherche?.mode === 'recherche',
  }, textes);
  // Le compte des CONFIRMÉES : les builds de cette recherche résolus ET
  // conformes — un compte qui ne baisse jamais pendant une recherche. Seule
  // source de l'en-tête, du nombre de pages et des contrôles masqués sous
  // « Aucune combinaison… ». Sans file, les trouvés, comme avant.
  const compteConfirmes = compteConfirmeDesComptes({
    recus,
    resolus: instantane?.comptes.resolus ?? 0,
    confirmees: instantane?.comptes.confirmees ?? 0,
    avecFile,
    trouves: trouvesParLeMoteur,
    taillePage: RESULTS_PAGE_SIZE,
    termine: result != null,
  });
  // Sous une borne active, les pages sont celles de la vue filtrée (même
  // règle des confirmées, sur les visibles et les potentiels) ; sans borne,
  // celles de la recherche, comme avant. « / N+ » tant que d'autres pages
  // peuvent encore apparaître, dans l'un comme dans l'autre (`pagesDesResultats`).
  const filtreActif = (instantane?.filtre.bornes.actives.length ?? 0) > 0;
  const pagesResultats = pagesDesResultats(compteConfirmes, filtreActif ? instantane!.filtre : null, avecFile, RESULTS_PAGE_SIZE);
  const totalResultsPages = pagesResultats.pages;

  // ⚠️ CORRIGE la page courante, ne la remet PAS à 1 : un aperçu EN DIRECT
  // (pendant la phase d'appariement) grandit au fil de la recherche sans
  // que ce soit une NOUVELLE recherche — recommencer à la page 1 à chaque
  // candidat qui arrive rendrait la pagination inutilisable pendant qu'une
  // recherche tourne. Seuls `handleSearch` (nouvelle recherche), le choix
  // de tri et celui de la mesure (classement entièrement différent,
  // useOptimizerState.ts) remettent explicitement à 1.
  // Le nombre de pages peut aussi DIMINUER (la page au-delà des confirmées disparaît quand ses derniers builds non
  // vérifiés sont écartés) : la page courante revient alors sur la dernière.
  useEffect(() => {
    setResultsPage((p) => Math.min(Math.max(p, 1), totalResultsPages));
  }, [totalResultsPages, setResultsPage]);

  // La page affichée, composée par le classeur : les builds VÉRIFIÉS seuls,
  // dans l'ordre réel, puis des places « Vérification… » (règle de
  // `compositionDePage`). Un build reçu de la recherche ne s'affiche pas avec
  // sa paire supposée pour disparaître à la résolution : il apparaît une fois
  // résolu et conforme, ou jamais. Sans file, la tranche du classement.
  // Classeur perdu : plus rien ne remplira les places, la page interrompue ne
  // montre que ses cartes.
  const cartes = instantane?.page.cartes ?? AUCUNE_CARTE;
  const composition = useMemo(() => ({
    cartes: cartes.map((c) => c.candidat),
    premierRang: instantane?.page.premierRang ?? 1,
    placesEnAttente: interrompu ? 0 : instantane?.page.placesEnAttente ?? 0,
    aVerifier: [],
  }), [cartes, instantane?.page.premierRang, instantane?.page.placesEnAttente, interrompu]);
  const hauteurCarte = useHauteurDesCartes(grilleResultatsRef);

  // Base « nue » du monstre choisi pour une stat — 0 tant qu'aucun monstre
  // n'est sélectionné. ⚠️ N'inclut PAS les artéfacts : en jeu, le mode
  // « bonus » (stats de base exclues) désigne tout ce qui n'est PAS la base
  // pure du monstre — runes ET artéfacts ensemble — un monstre sans la
  // moindre rune mais avec deux artéfacts ATQ+100 affiche déjà +200 ATQ en
  // bonus. La conversion affichage↔stockage doit donc rester bâtie sur la
  // seule base brute ; c'est `artifactBonusOf` ci-dessous qui sert de
  // PLANCHER visible dans le champ, séparément.
  function baseOf(key: StatKey): number {
    return selected ? (selected.gear.base as unknown as Record<StatKey, number>)[key] : 0;
  }

  // Plancher des conditions : compter chaque principale garantie par son
  // choix d'emplacement, jamais la paire représentative de searchArtifacts.
  // Les artéfacts ne contribuent qu'à PV/ATQ/DEF ; baseOf ajoute la base
  // en affichage total et l'exclut pour ces stats en affichage bonus.
  function artifactFloorOf(key: StatKey, base: number, bonusMode: boolean): number {
    const choices = optimiserArtefacts
      ? artifactMainByKind
      : { element: 'equipped' as const, archetype: 'equipped' as const };
    return artifactConditionFloor(key, base, bonusMode, choices, selected?.gear.artifacts ?? [])
      + relicConditionFloor(key, base, relicMainChoice, selected?.gear.relic);
  }

  // Effectif par liste — affiché dans `OptimizerListPicker`, à côté
  // de chaque nom de liste.
  const memberCountsByList = useMemo(() => {
    const out: Record<string, number> = {};
    for (const m of lists.members) out[m.listId] = (out[m.listId] ?? 0) + 1;
    return out;
  }, [lists.members]);

  // Zone C — les monstres de la liste ACTIVE : chaque ligne porte
  // directement son état validé, une section séparée ailleurs dans l'écran
  // pour la même info aurait été redondante (voir
  // docs/02-app/optimizer/,
  // « Zone C — Monstres de la liste »).
  const activeList = lists.lists.find((l) => l.id === lists.activeListId) ?? null;
  const activeMembers = lists.activeListId ? lists.members.filter((m) => m.listId === lists.activeListId) : [];
  const equipesActives = lists.teams.filter(e => e.listId === lists.activeListId);
  // ⚠️ Une équipe se lit dans l'ordre de PLACEMENT : c'est lui qui départage
  // deux vitesses égales (feat-ordre-et-tick.md).
  const groupesMembres = [
    ...equipesActives.map(equipe => ({ equipe, members: membresEnPlace(equipe).flatMap(s => activeMembers.filter(m => exclusionSelectorKey(s) === exclusionSelectorKey(m.selector))) })),
    { equipe: null, members: activeMembers.filter(m => !equipesActives.some(e => e.members.some(s => exclusionSelectorKey(s) === exclusionSelectorKey(m.selector)))) },
  ];
  const listHasValidated = activeList != null && lists.validated.some((v) => v.listId === activeList.id);

  // Change l'exemplaire optimisé — chemin UNIQUE des gestes qui désignent un
  // exemplaire précis : ajout par espèce et membre de la zone C. Autre espèce :
  // `resetSearch` habituel. Même espèce, AUTRE exemplaire : la recherche
  // affichée a été faite pour l'ancien — sa
  // fiche, sa relique, ses artéfacts portés ; effacée comme au changement
  // d'espèce (`effacerResultats` est la partie « résultats » de
  // `resetSearch`), sans toucher aux critères ni au combat décrit ; jamais
  // relancée : l'utilisateur relance lui-même. Recliquer l'exemplaire déjà
  // affiché n'efface rien. ⚠️ Aucun rappel des auras externes ici : il reste
  // décidé dans le seul `onClick` d'un membre de la zone C (7b).
  function choisirExemplaire(selector: ExclusionSelector, monster: Monster) {
    optimizer.effacerProprietaireCriteres();
    const id = String(monster.id);
    const key = exclusionSelectorKey(selector);
    const autreEspece = id !== selectedId;
    if (id !== selectedId) resetSearch();
    else if (key !== ownSelectorKey) effacerResultats();
    setSelectedId(id);
    // Le défaut de relique suit l'exemplaire désigné, comme dans
    // `pickSpecies` : `resetSearch` le remet à « Libre » sans connaître la
    // relique portée. Après lui : la mise à jour fonctionnelle s'applique
    // dans l'ordre des appels.
    if (autreEspece || key !== ownSelectorKey) {
      const relique = resolveExclusionEntry(selector, exclusionData)?.gear.relic;
      optimizer.poserCriteresAutomatiques((c) => ({ relicMainChoice: relicMainChoiceApresChangementExemplaire(c.relicMainChoice, relique, !autreEspece) }));
    }
    // ⚠️ `unowned` n'est PAS une `ExclusionSource` : `gearSource` reste sur
    // sa dernière valeur réelle.
    if (selector.source !== 'unowned') setGearSource(selector.source);
    setSourceSelector(selector);
  }

  // Au téléphone, la ligne du monstre choisi est observée : hors de l'écran,
  // le bouton « Options » prend son icône (aucun élément de plus à l'écran).
  const ligneMonstreTelephoneRef = useRef<HTMLDivElement>(null);
  const monstreAffiche = selected?.monster ?? null;
  useEffect(() => {
    const ligne = ligneMonstreTelephoneRef.current;
    if (!onMonstreHorsVue || !ligne || !monstreAffiche) { onMonstreHorsVue?.(null); return; }
    // La marge haute retire l'en-tête collant : la ligne passée dessous est hors de vue.
    const observateur = new IntersectionObserver(([e]) => onMonstreHorsVue(e.isIntersecting ? null : monstreAffiche),
      { rootMargin: '-64px 0px 0px 0px' });
    observateur.observe(ligne);
    return () => { observateur.disconnect(); onMonstreHorsVue(null); };
  }, [onMonstreHorsVue, monstreAffiche]);

  // « Valider ce build » (sous la fiche stats+artéfacts+runes+relique,
  // demande explicite) — valide directement les runes ACTUELLEMENT
  // affichées sur l'exemplaire, sans passer par une recherche : utile pour
  // un runage déjà composé (en jeu ou dans le planning) qu'on veut juste
  // RÉSERVER dans la liste. Exige exactement 6 runes affichées (même
  // contrainte qu'un build trouvé par la recherche, `ValidatedBuild.
  // runeIds` porte toujours 6 ids) — rien à valider sur un exemplaire
  // partiellement runé ou nu (`unowned`, `EMPTY_GEAR`). La comparaison avec
  // la réservation porte sur les trois parties de l'équipement affiché.
  const displayedRuneIds = selectionAffichee?.gear.runes.map((r) => r.id) ?? [];
  // Jumeau de `displayedRuneIds` : la paire réellement affichée sur la fiche.
  // ⚠️ Nécessaire pour qu’un build validé rejoue SES artéfacts et non ceux que
  // le monstre porte aujourd’hui — le défaut signalé à l’usage.
  const displayedArtifactIds = selectionAffichee?.gear.artifacts.map((a) => a.id) ?? [];
  // Un build peut être réservé sans être la fiche affichée : vue actuelle
  // et aperçu doivent être comparés à cette réservation avant validation.
  /**
   * L'état de validation d'un build donné (ses runes, sa paire) face à celui
   * qui est réservé pour cet exemplaire.
   *
   * ⚠️ `?? []` sur `artifactIds` : les builds validés AVANT ce champ n'en ont
   * pas (voir `ValidatedBuild`). On les traite comme « artéfacts à valider »
   * dès que la paire affichée n'est pas vide — c'est vrai, et ça permet de
   * les compléter au lieu de les laisser figés sans recours.
   */
  // La relique du build validé, que la fiche le montre ou que « Voir le runage
  // réellement porté » montre la portée : même repli que dans `selected`.
  const reliqueValidee = ownValidatedBuild
    ? (ownValidatedBuild.reliqueId !== undefined ? relicById.get(ownValidatedBuild.reliqueId) : undefined) ?? selected?.gear.relic
    : undefined;
  const etatValidation = (runeIds: number[], artifactIds: number[], reliqueId: number | undefined): EtatValidation => {
    if (!ownValidatedBuild || !memesIds(ownValidatedBuild.runeIds, runeIds)) return 'non';
    // ⚠️ Une autre relique, c'est un autre build : « Valider » le remplace
    // entier. La référence est la relique que la fiche montre pour ce build
    // (mémorisée, sinon portée) — un build validé avant `reliqueId` reste
    // « Validé » tant que la carte compte la même relique que sa fiche.
    if (reliqueId !== reliqueValidee?.id) return 'non';
    // ⚠️ **Le MÊME filtre que `validateBuild`** (useOptimizerLists.ts) : les
    // ids ≤ 0 désignent une pièce SYNTHÉTIQUE, absente du compte, et ne sont
    // jamais mémorisés. Comparer sans ce filtre laisserait le bouton bloqué
    // sur « Valider les artéfacts » à l'infini — on validerait, puis on
    // comparerait la paire affichée à une paire stockée forcément plus courte.
    const reels = artifactIds.filter((id) => id > 0);
    return memesIds(ownValidatedBuild.artifactIds ?? [], reels) ? 'oui' : 'artefacts';
  };
  const etatFiche = etatValidation(displayedRuneIds, displayedArtifactIds, selectionAffichee?.gear.relic?.id);
  // ⚠️ « Déjà réservé À L'IDENTIQUE » — donc plus rien à faire. Un build aux
  // mêmes runes mais à une autre paire N'EN FAIT PAS partie : il reste à
  // valider, sur ses artéfacts.
  const matchesValidatedBuild = etatFiche === 'oui';
  /**
   * La paire proposée par « Meilleurs artéfacts offensifs » est-elle déjà
   * celle qui est réservée ?
   *
   * ⚠️ Même filtre `id > 0` que `validateBuild`/`validateArtifacts` : les
   * pièces SYNTHÉTIQUES ne sont jamais mémorisées, et comparer sans ce filtre
   * laisserait le bouton indéfiniment sur « Valider ces artéfacts ».
   */
  const artefactsProposesDejaReserves =
    !!ownValidatedBuild &&
    !!modeArtefactsSeuls &&
    memesIds(
      ownValidatedBuild.artifactIds ?? [],
      modeArtefactsSeuls.paire.map((a) => a.id).filter((id) => id > 0)
    );
  // ⚠️ Jamais valider une rune déjà réservée pour un AUTRE monstre de LA
  // MÊME liste active — demande explicite. Contrairement à un résultat de
  // recherche (dont le pool exclut déjà `otherValidatedRuneIds`, voir
  // `pool` plus bas), les runes AFFICHÉES ici viennent de l'équipement
  // réel de l'exemplaire (ou d'un build déjà validé) : rien n'empêche
  // structurellement qu'elles chevauchent une réservation posée APRÈS coup
  // pour un autre monstre. `otherValidatedBuilds` (pas juste l'ensemble des
  // ids, voir `reservedByOthers`) sert aussi à nommer le monstre concerné
  // dans le message.
  const otherValidatedBuilds = useMemo(
    () => (lists.activeListId ? lists.validated.filter((v) => v.listId === lists.activeListId && exclusionSelectorKey(v.selector) !== ownSelectorKey) : []),
    [lists.validated, lists.activeListId, ownSelectorKey]
  );
  // ⚠️ **Le même calcul pour la FICHE et pour les CARTES DE RÉSULTAT.** Il ne
  // vivait qu'ici : « Valider » sur une carte de résultat ne vérifiait rien,
  // en s'appuyant sur le fait que le pool de recherche exclut déjà
  // `otherValidatedRuneIds`. Vrai AU MOMENT de la recherche seulement — des
  // résultats affichés avant un changement de liste active, ou avant qu'un
  // autre monstre ne réserve, permettaient de réserver DEUX FOIS la même rune
  // dans une même liste. La garde doit être là où l'on valide, pas là où l'on
  // cherche.
  const conflitsDeRunes = (ids: number[]) =>
    ids
      .map((id) => {
        const build = otherValidatedBuilds.find((v) => v.runeIds.includes(id));
        if (!build) return null;
        const rune = runeById.get(id);
        const monsterName = resolveExclusionEntry(build.selector, exclusionData)?.monster.name ?? os.autreMonstre;
        return { slot: rune?.slot ?? null, monsterName };
      })
      .filter((c): c is { slot: number | null; monsterName: string } => c != null);
  const displayedRuneConflicts = conflitsDeRunes(displayedRuneIds);
  const canValidateDisplayed = !!sourceSelector && displayedRuneIds.length === 6 && displayedRuneConflicts.length === 0;
  const canValidateOptimise = !!sourceSelector && selected?.gear.runes.length === 6 && conflitsDeRunes(selected.gear.runes.map(r => r.id)).length === 0;
  /**
   * Réserve la paire proposée par « Meilleurs artéfacts offensifs ».
   *
   * ⚠️ **Deux gestes derrière un seul bouton, et le libellé les
   * distingue.** Sur un exemplaire DÉJÀ validé, seule la paire change — les
   * runes réservées ne bougent pas. Sur un exemplaire qui ne l’est pas
   * encore, réserver une paire seule fabriquerait une entrée sans runage,
   * que tout le reste du code lit comme « 6 runes » : on valide donc le
   * build affiché AVEC cette paire, ce que le bouton annonce.
   */
  // ⚠️ **Valider juge le speed tune sans passer par la zone** : le contexte
  // tenu avec les entrées réelles du build et les valeurs actuelles des autres
  // lignes. L'ordre de tour et le tick se jugent de même, sur la vitesse réelle
  // du build. Un réglage cassé, une confirmation les nomme tous, son défaut est
  // d'annuler. ⚠️ TOUT geste qui valide un build y passe : la fiche, les cartes
  // de résultat (une recherche a pu précéder le réglage), les artéfacts.
  const [confirmReglages, setConfirmReglages] = useState<{ valider: () => void; raisons: string[] } | null>(null);
  const casseLeSpeedTune = (gear: GearSet) => {
    const m = speedTuneMembre;
    return !!m?.lien.attache && !!m.plan && !!m.donnees
      && !validationTient(m.plan, m.donnees, m.monstres, m.lignes, m.lien.uid, entreesDuGear(gear));
  };
  const reglagesCasses = (gear: GearSet): string[] => {
    const raisons = casseLeSpeedTune(gear) ? [textes.optimizer.tour.validation.speedTune] : [];
    const { tours } = ordreEtTick;
    if (!tours || !tourAffiche) return raisons;
    const { membre, groupe } = tourAffiche, entrees = entreesDuGear(gear);
    const combat = combatDuGear(membre, entrees);
    if (combat === null) return raisons;
    // Les phrases parlent du build qu'on s'apprête à valider, pas du précédent.
    const apres = { ...groupe, membres: groupe.membres.map((m) => (m === membre ? { ...m, combat, entrees, etatsSwift: [entrees.swift] } : m)) };
    const d = textesTour(textes, langue, apres, tours.contenu);
    return [...raisons, ...problemesAjoutes(groupe.regles, membre.cle, combat, tours.contenu).map(d.phrase)];
  };
  const avecControleReglages = (gear: GearSet, valider: () => void) => {
    const raisons = reglagesCasses(gear);
    if (raisons.length) setConfirmReglages({ valider, raisons });
    else valider();
  };

  function handleValidateArtefacts() {
    if (!sourceSelector || !lists.activeListId || !modeArtefactsSeuls) return;
    const paire = modeArtefactsSeuls.paire;
    if (selected) avecControleReglages({ ...selected.gear, artifacts: paire }, validerArtefacts);
    else validerArtefacts();
  }
  function validerArtefacts() {
    if (!sourceSelector || !lists.activeListId || !modeArtefactsSeuls) return;
    const ids = modeArtefactsSeuls.paire.map((a) => a.id);
    if (ownValidatedBuild) lists.validateArtifacts(lists.activeListId, sourceSelector, ids);
    else if (canValidateOptimise) {
      lists.validateBuild(lists.activeListId, sourceSelector, selected!.gear.runes.map(r => r.id), ids, selected!.gear.relic?.id, selected!.monster.com2usId!);
      optimizer.capturerMembre(lists.activeListId, sourceSelector);
    }
  }

  function handleValidateDisplayed() {
    if (!sourceSelector || !canValidateDisplayed) return;
    if (!lists.activeListId) {
      setAddListPromptOpen('validate');
      return;
    }
    const listId = lists.activeListId, selector = sourceSelector;
    avecControleReglages(selectionAffichee!.gear, () => {
      lists.validateBuild(listId, selector, displayedRuneIds, displayedArtifactIds, selectionAffichee!.gear.relic?.id, selected!.monster.com2usId!);
      optimizer.capturerMembre(listId, selector);
      setShowRealGear(false);
    });
  }

  // Les vues partagent leurs contrôles entre les deux formats. La puce
  // pressée dit seule quel équipement la fiche montre : le bandeau ne porte
  // plus que les runes ou artéfacts validés absents du compte.
  const validatedBadge = <BandeauBuildValide
    ownValidatedBuild={ownValidatedBuild}
    runesAbsentesValidees={runesAbsentesValidees}
    artefactsAbsentsValides={artefactsAbsentsValides}
  />;
  const vuesExemplaire = <Segmented
    size="lg"
    options={[
      { key: 'actuel', label: os.buildOrigine },
      { key: 'valide', label: os.buildValide, disabled: !ownValidatedBuild, hint: !ownValidatedBuild ? os.aucunBuildValide : undefined },
    ]}
    value={vueFiche}
    onChange={vue => setShowRealGear(vue === 'actuel')}
  />;

  // Même bouton que sur une carte de résultat (`BuildCandidateCard`), sous
  // la fiche cette fois — demande explicite : valider un runage déjà
  // composé (en jeu ou planifié) sans passer par une recherche. `disabled`
  // dès qu'il n'y a rien de validable (pas 6 runes affichées, OU au moins
  // une rune déjà réservée pour un autre monstre de la liste — voir
  // `displayedRuneConflicts`) OU que c'est déjà EXACTEMENT le build validé
  // (`matchesValidatedBuild` — PAS `ownValidatedBuild` seul, qui reste vrai
  // même en vue « runage réellement porté », voir son commentaire).
  /**
   * Le bloc « Meilleurs artéfacts offensifs pour ce build », sous la fiche.
   *
   * ⚠️ Rendu à CÔTÉ de la fiche et jamais À LA PLACE de ses artéfacts : la
   * fiche montre l'équipement RÉEL, c'est son rôle. Y substituer une
   * proposition ferait croire à un équipement qu'on ne porte pas — le défaut
   * exact qu'on vient de corriger pour les builds validés.
   */
  const blocArtefactsSeuls = modeArtefactsSeuls && (
    <MeilleursArtefacts
      modeArtefactsSeuls={modeArtefactsSeuls}
      etroit={etroit}
      setArtefactsOuverts={setArtefactsOuverts}
      artefactsOuverts={artefactsOuverts}
      critereArtefacts={critereArtefacts}
      setCritereArtefacts={setCritereArtefacts}
      setSetupOuvert={setSetupOuvert}
      sortesFigees={sortesFigees}
      resolvedSkill={resolvedSkill}
      sourceSelector={sourceSelector}
      lists={lists}
      ownValidatedBuild={ownValidatedBuild}
      canValidateDisplayed={canValidateOptimise}
      handleValidateArtefacts={handleValidateArtefacts}
      artefactsProposesDejaReserves={artefactsProposesDejaReserves}
    />
  );

  const validateBuildButton = (
    <BoutonValiderBuild
      handleValidateDisplayed={handleValidateDisplayed}
      canValidateDisplayed={canValidateDisplayed}
      matchesValidatedBuild={matchesValidatedBuild}
      etatFiche={etatFiche}
      displayedRuneConflicts={displayedRuneConflicts}
    />
  );

  // Assemblage des cartes de réglage (composants d'`optimizer/`).
  // ⚠️ La colonne d'action de la liste a la largeur fixe du bouton d'import :
  // un seul bouton y tient (deux écrasaient la liste et la recherche).
  const listesBureau = (
    <SelecteurListes
      action={<OptimizerImportButton enLigne fenetre={fenetreImport} onImporter={importerDepuisEcran} rapport={rapportImport} />}
      sousLaListe={<MonsterSourcePicker mode="bestiary" candidates={allMonsters} onPick={pickSpecies} disponibilite={disponibiliteEspece} />}
      lists={lists}
      memberCounts={memberCountsByList}
      titreSection
    />
  );

  const listesTelephone = <SelecteurListes lists={lists} memberCounts={memberCountsByList} />;

  // Le geste du set recherché.
  function choisirSetsRecherches(next: string[]) {
    setComboSets(next);
    if (next.length > 0) setSetPickerInvalid(false);
    // Ouverture guidée : Accuracy ou Tolerance
    // CHOISI comme set recherché guide vers l'interrupteur des auras
    // RES/PRE, sans toucher aux auras externes. Au geste seulement :
    // l'import d'une recette pose `comboSets` sans passer par ici.
    if (guideVersResPre({ setsRecherches: comboSets }, { setsRecherches: next })) guiderVersResPre();
  }

  const setDeRunes = (
    <SetDeRunes
      setPickerSectionRef={setPickerSectionRef}
      setPickerInvalid={setPickerInvalid}
      comboSets={comboSets}
      onChangeSets={choisirSetsRecherches}
    />
  );

  const statPrincipaleImposee = (
    <StatPrincipaleImposee
      mainStatsBySlot={mainStatsBySlot}
      toggleMainStat={toggleMainStat}
    />
  );

  // L'encart du membre contraint : le même dans les deux formats, sous la
  // grille des conditions qui le porte. « Modifier le speed tune » seulement au
  // téléphone : la liste des équipes, qui porte le même geste, y est dans un autre
  // panneau ; au bureau elle est à côté, et le bouton y ferait doublon.
  const encartDuMembre = (telephone: boolean) => speedTuneMembre
    ? <SpeedTuneEncart m={speedTuneMembre} monstres={speedTuneMembre.monstres} donnees={speedTuneMembre.donnees}
        onModifier={telephone && lists.listContents.get(speedTuneMembre.equipe.listId) === 'guilde' ? () => speedTuneOutil.ouvrir(speedTuneMembre.equipe) : undefined}
        zoneChangee={(() => {
          const photo = search.contexte?.resolution?.artifactParams.speedTune;
          return !!photo && empreinteSpeedTune(photo) !== empreinteSpeedTune(contrainteSpeedTune);
        })()} />
    : null;
  // Les vitesses que les runes disponibles permettent : un réglage hors
  // d'atteinte se dit avant de lancer une recherche sans résultat.
  const encartVitesse = tourAffiche && ordreEtTick.tours
    ? <VitesseEncart m={tourAffiche.membre} groupe={tourAffiche.groupe} contenu={ordreEtTick.tours.contenu} exigence={exigenceTour} atteignable={vitesseAtteignable}
        speedTuneAttache={speedTuneAttache} onRetirerMinimum={() => setMinStats((prev) => { const { spd: _spd, ...reste } = prev; return reste; })} />
    : null;
  // Ce qui tient la VIT minimum, dit à la place du champ.
  const tourDesConditions = {
    libelle: tourAffiche && tourAffiche.membre.plages.commune.min !== null
      ? tourAffiche.membre.tick !== null ? textes.optimizer.tour.tick(tourAffiche.membre.tick) : textes.optimizer.tour.conditions.ordre : null,
    conflit: conflitTour,
  };
  const verrousPossedes = speedTuneAttache ? [CODE_206] : undefined;
  const conditions = (
    <div ref={conditionsRef}>
    <Conditions
      excludeBase={excludeBase}
      setExcludeBase={setExcludeBase}
      baseOf={baseOf}
      artifactFloorOf={artifactFloorOf}
      minStats={minStats}
      maxStats={maxStats}
      setMinStats={setMinStats}
      setMaxStats={setMaxStats}
      speedTune={<>{encartVitesse}{encartDuMembre(true)}</>}
      tour={tourDesConditions}
      vitessePossedee={speedTuneAttache}
      conflitVitesse={conflitVitesse}
      sortsPrecision={sortsPrecision}
      setSortsPrecision={setSortsPrecision}
      sortsDisponibles={sortsDisponiblesPrecision}
    />
    </div>
  );

  // Le geste d'un membre de la liste de travail (zone C) : il devient le
  // monstre optimisé, avec ses critères.
  function choisirMembreDeLaListe(m: OptimizerListMember, resolved: ReturnType<typeof resolveExclusionEntry>) {
    if (!resolved) return;
    const id = String(resolved.monster.id);
    const key = exclusionSelectorKey(m.selector);
    // L'action partagée valide l'identité puis restaure la
    // mémoire ou la base complète, sans déclencher de guide.
    const criteres = optimizer.choisirMembre(m.listId, m.selector);
    // ⚠️ **Rappel des auras externes — ICI,
    // dans le geste de la liste de travail, et nulle part
    // ailleurs** : ni dans `resetSearch`, ni dans un effet sur
    // `selectedId` — l'import d'une recette ou d'un compte pose
    // aussi le monstre, et le bestiaire reste sans rappel. Autre espèce OU autre exemplaire de la
    // même espèce ; la décision lit la destination réellement
    // appliquée, jamais les auras du membre précédent.
    if (
      criteres && doitRappeler(
        'liste',
        { espece: selectedId, exemplaire: ownSelectorKey, aurasExternes: damageSetup.setsAuraExternes },
        { espece: id, exemplaire: key, aurasExternes: criteres.damageSetup.setsAuraExternes }
      )
    ) {
      setRappelAuras((n) => (n ?? 0) + 1);
    } else setRappelAuras(null);
  }

  const rapportZoneC = [...lists.rapportStockage, ...optimizer.rapportCriteres, ...speedTuneOutil.messages];
  // La liste de travail (zone C), une fois : dans « Monstre & équipement » au
  // téléphone, dans les essentiels au bureau.
  const proprietesListe: MonstresDeLaListeProps = {
    activeList,
    activeMembers,
    setEquipeOuverte,
    lists,
    optimizer,
    exclusionData,
    artifacts,
    rapportZoneC,
    groupesMembres,
    runeById,
    artifactById,
    choisirMembreDeLaListe,
    membreChoisi: ownSelectorKey,
    setReleaseConfirm,
    setReleaseArtifactsConfirm,
    setRemoveMemberConfirm,
    rappelAuras: rappelAuras !== null,
    listHasValidated,
    setReleaseAllConfirm,
    onSpeedTune: activeList && lists.listContents.get(activeList.id) === 'guilde' ? speedTuneOutil.ouvrir : undefined,
    onEnregistrerEquipe,
    ordreEtTick,
  };
  const zoneCContent = <MonstresDeLaListe {...proprietesListe} />;

  // Le geste « Créer » de la fenêtre de création de liste : la liste créée,
  // puis, selon l'intention qui l'a ouverte, l'ajout, la validation ou la
  // recherche du monstre affiché.
  function creerListeDepuisDialogue(valeur: string, contenu: ContenuListeOptimizer) {
    const nom = valeur.trim();
    const intent = addListPromptOpen;
    setAddListPromptOpen(null);
    if (!selected?.monster.com2usId || (!sourceSelector && intent !== 'recherche')) return;
    const id = lists.createList(nom, contenu);
    if (intent === 'recherche') {
      inclureSelectionRecherche(sourceSelector, selected.monster, id);
      return;
    }
    if (!sourceSelector) return;
    if (intent === 'validate') {
      if (canValidateDisplayed) {
        lists.validateBuild(id, sourceSelector, displayedRuneIds, displayedArtifactIds, selectionAffichee!.gear.relic?.id, selected.monster.com2usId);
        setShowRealGear(false);
      }
    }
    if (intent !== 'validate' || canValidateDisplayed) optimizer.capturerMembre(id, sourceSelector);
  }

  // ── Builds épinglés ────────────────────────────────────────────────────
  // Ceux du membre affiché seulement : la liste active et l'exemplaire. Ni le
  // tri, ni les filtres, ni la page, ni une nouvelle recherche n'y touchent.
  const membreEpingles = cleMembreEpingles(lists.activeListId, ownSelectorKey);
  const epinglesAffiches = epinglesDe(epingles, membreEpingles);
  const [libererEpinglesConfirm, setLibererEpinglesConfirm] = useState(false);

  // Ce que chaque carte de résultat reçoit de l'écran : sa paire, sa relique,
  // ses chiffres de classement et ses gestes (comparer, valider).
  function proprietesCarte(c: BuildCandidate, rang: number) {
    return proprietesDe(c, cartes[rang], contexteResultatAffiche, null);
  }
  // Une carte épinglée : la même construction, sur SA photographie — la carte
  // publiée au geste et le contexte de la recherche qui l'a produite —, jamais
  // sur la page ni la recherche courantes (resultats.md, § Builds épinglés).
  function proprietesEpingle(e: BuildEpingle) {
    return { ...proprietesDe(e.carte.candidat, e.carte, e.contexte, e), cleCarte: `epingle:${e.cle}` };
  }
  function proprietesDe(c: BuildCandidate, carte: CarteClassement | undefined, photo: ContexteResultat | null, epingle: BuildEpingle | null) {
    const objectifDesCartes = photo?.recherche.objective ?? objective;
    const triDesCartes = instantane?.vue.tri ?? sortBy;
    // Les rangées « PV effectifs » et « Dégâts » de la carte : la valeur qui
    // la classe, ou celle qu'une borne active juge (même règle que le classeur).
    // Un épinglé garde celles qu'il montrait au geste : ses chiffres viennent
    // du classeur de SA recherche, aucun autre n'est calculable ici.
    const montres = epingle ? epingle.montres : objectifsMontres(objectifDesCartes, triDesCartes, instantane?.filtre.bornes.actives ?? []);
    const degatsDesCartes = photo ? photo.realDamage : realDamage;
    const combatDesCartes = photo?.damageSetup ?? damageSetup;
    const artefactsDesCartes = photo?.recherche.artifacts ?? searchArtifacts;
    const artefactsDeLaCarte = carte?.resultat?.artefacts ?? artefactsDesCartes;
    const versions = instantane?.versions;
    // Classeur perdu : la page reste visible, aucun geste ne part. Un épinglé
    // ne dépend d'aucune page publiée : ses gestes restent possibles.
    const encoreCourante = () => epingle != null || (versions != null && !interrompu
      && publicationCouranteRef.current?.idRecherche === versions.idRecherche
      && publicationCouranteRef.current?.revisionPubliee === versions.revisionPubliee);
    const etatRelique = etatReliqueDuBuild(carte?.resultat ?? undefined, photo?.recherche.relicContext, photo?.fiche.relic);
    // La relique que la carte compte : celle que « Valider » mémorise et que
    // le badge « Validé » compare.
    const reliqueDeLaCarte = 'relique' in etatRelique ? etatRelique.relique?.id : undefined;
    // La clé de comparaison : un épinglé se compare à part de son double
    // éventuel dans la page.
    const cle = epingle ? `epingle:${epingle.cle}` : c.runeIds.join('-');
    const compare = compareKey === cle && statsReference != null;
    // Les références « PV effectifs » et « Dégâts » de la comparaison : la fiche
    // notée dans le contexte de LA recherche de la carte. Pour un épinglé, ce
    // contexte peut être celui d'une recherche précédente : calculée seulement
    // pour l'épinglé comparé.
    const refContexte = (critere: 'ehp' | 'degats_reels') => {
      if (!epingle) return critere === 'ehp' ? refEhpResultat : refDegatsResultat;
      if (!compare || !ficheDeReference) return null;
      return scoreDeReference(critere, ficheDeReference, { degats: photo!.realDamage, damageSetup: photo!.damageSetup, exclusive: photo!.exclusive });
    };
    const runesDeLaCarte = epingle ? runesDuContexte(epingle.contexte) : runesDesCartes;
    const mesureDeLaCarte = epingle ? metric : mesureDesCartes;
    // Le plafond de la recherche de la carte : un épinglé peut venir d'une
    // recherche lancée avec l'autre réglage, sa référence se plafonne comme lui.
    const plafondDeLaCarte = photo?.recherche.plafondEfficience ?? null;
    const refMetricDeLaCarte = plafondDeLaCarte === plafondDesCartes ? refMetric
      : compare && selectionAffichee && statsReference ? mesureDesRunes(selectionAffichee.gear.runes, statsReference, metric, plafondDeLaCarte) : null;
    // Épingler : la photographie de CETTE carte (sa paire, sa relique, ses
    // chiffres) et de sa recherche. Sans exemplaire résolu, pas de bouton.
    const identite = cleEpingle(c.runeIds, artefactsDeLaCarte.map((a) => a.id), reliqueDeLaCarte);
    const proprieteEpingle = membreEpingles && carte && photo
      ? {
          numero: numeroEpingle(epinglesAffiches, epingle ? epingle.cle : identite),
          zone: epingle != null,
          complet: !placeLibre(epinglesAffiches),
          basculer: () => {
            if (!encoreCourante()) return;
            const photoEpingle: BuildEpingle = epingle ?? { cle: identite, carte, contexte: photo, montres };
            setEpingles((etat) => basculerEpingle(etat, membreEpingles, photoEpingle));
          },
        }
      : undefined;
    return {
      epingle: proprieteEpingle,
      plafondEfficience: plafondDeLaCarte,
      // ⚠️ La paire de CE build, jamais une paire commune : deux
      // builds voisins n'appellent pas les mêmes artéfacts, et ce
      // sont ces pièces-là qui ont servi à calculer ses stats.
      // Le repli sur la paire SUPPOSÉE ne sert que sans file
      // (optimisation coupée : la paire portée, la seule possible) —
      // avec file, une carte affichée est résolue.
      artifacts: artefactsDeLaCarte,
      // ⚠️ **Seule source** :
      // `etatReliqueDuBuild` lit l'équipement de la carte, jamais
      // recalculé ici — `fixe` (hors mode `recherche`) n'affiche
      // rien de nouveau, `rejete` n'arrive jamais jusqu'ici (le
      // classement écarte déjà ces builds). Par
      // `etatReliqueDe` : la relique que le score compte.
      etatRelique,
      ...(() => {
        // ⚠️ Comparaison contre les stats de la FICHE — donc contre
        // le build validé quand il en existe un, sans avoir à le
        // redemander ici (voir `statsReference`). `cle` et `compare` :
        // plus haut, partagés avec les références.
        const refEhp = montres.ehp && compare ? refContexte('ehp') : null;
        return {
          onCompare: statsReference ? () => { if (encoreCourante()) setCompareKey((k) => (k === cle ? null : cle)); } : undefined,
          // ⚠️ Affichée dès que les PV effectifs sont le critère de
          // CLASSEMENT — objectif OU tri —, exactement comme les
          // dégâts réels : on peut avoir cherché sur un objectif puis
          // re-trié par PV effectifs, auquel cas le chiffre qui
          // ordonne les cartes doit être visible dessus.
          // ⚠️ Le chiffre qui a CLASSÉ la carte : `scoreDuCandidat`
          // avec les options du classement affiché, calculé par le
          // classeur (Ténacité et points de la relique retenue compris).
          pvEffectifs:
            montres.ehp && carte?.pvEffectifs != null
              ? (() => {
                  const total = carte?.pvEffectifs as number;
                  return { total, delta: compare && refEhp != null ? total - refEhp : undefined };
                })()
              : undefined,
          metricDelta:
            // La référence est dans la mesure courante : pas d'écart tant que
            // la page publiée est encore dans l'autre.
            compare && refMetricDeLaCarte != null && mesureDeLaCarte === metric
              ? candidateMetricTotal(c, runesDeLaCarte, mesureDeLaCarte, plafondDeLaCarte) - refMetricDeLaCarte
              : undefined,
          // ⚠️ Le delta est calculé PAR STAT contre la référence, et
          // seulement pour la carte comparée : le faire pour les 20
          // cartes de la page coûterait 20 fois plus pour 19 valeurs
          // qu'on n'affiche pas.
          comparaison:
            compareKey === cle && statsReference
              ? c.stats.map((ligne) => ({
                  key: ligne.key,
                  label: ligne.label,
                  suffix: ligne.suffix,
                  delta: ligne.total - (statsReference.find((r) => r.key === ligne.key)?.total ?? 0),
                }))
              : undefined,
        };
      })(),
      // ⚠️ Affiché dès qu'un sort est résolu ET que c'est bien le
      // critère de classement courant (objectif OU tri) — pas
      // seulement quand `objective` vaut « Dégâts réels » : on peut
      // avoir lancé la recherche sur un autre objectif puis re-trier
      // par dégâts réels, auquel cas le chiffre qui ordonne les
      // cartes doit être visible dessus.
      degatsReels:
        degatsDesCartes && montres.degats && carte?.degatsReels != null
          ? (() => {
              // ⚠️ Le chiffre qui a CLASSÉ la carte : `scoreDuCandidat`
              // avec les options du classement affiché, calculé par le
              // classeur — profil d'artéfacts de CE build et Conquête de
              // sa relique retenue compris. Une recopie de
              // `computeTotalDamage` omettait la Conquête que le tri compte.
              const total = carte?.degatsReels as number;
              return {
                total,
                partPvCible: combatDesCartes.enemyHp > 0 ? (total / combatDesCartes.enemyHp) * 100 : 0,
                // ⚠️ L'écart se calcule contre les dégâts de la
                // RÉFÉRENCE (`refDegatsResultat`) : la fiche notée avec SES
                // stats, SA paire d'artéfacts et SA relique — jamais
                // contre le total d'un autre candidat, jamais avec
                // la paire de la recherche.
                delta: (() => {
                  const ref = compare ? refContexte('degats_reels') : null;
                  return ref != null ? total - ref : undefined;
                })(),
              };
            })()
          : undefined,
      // « Valider » — réserve les 6 runes RÉELLES de CE
      // candidat pour `sourceSelector`, qu'il pointe un exemplaire
      // réel OU un sélecteur `unowned` (monstre non possédé,
      // demande explicite — « essayer des runages de teams sans
      // avoir mis à jour son json » : les runes trouvées restent de
      // VRAIES runes du compte, réservables comme n'importe quel
      // autre build validé). Absent uniquement si `sourceSelector`
      // est `null` (aucune espèce choisie, ou possédée ailleurs
      // sans exemplaire encore désambiguïsé).
      // ⚠️ Exige `sourceSelector` non nul ET une liste active (un build
      // validé appartient TOUJOURS à une liste, voir
      // ValidatedBuild). Valider ajoute aussi implicitement le
      // monstre à la liste s'il n'y était pas déjà (voir
      // `validateBuild`, useOptimizerLists.ts).
      onValidate:
        sourceSelector && lists.activeListId
          ? () => {
              // ⚠️ Garde de DERNIÈRE minute en plus du bouton
              // désactivé : le clic peut partir d'un rendu périmé.
              if (!encoreCourante() || conflitsDeRunes(c.runeIds).length > 0) return;
              // ⚠️ La paire et la relique DE CE CANDIDAT, pas celles du
              // monstre affiché : ce sont elles que la carte montre et
              // qui ont servi à calculer ses stats.
              const listId = lists.activeListId!;
              const valider = () => {
                lists.validateBuild(
                  listId,
                  sourceSelector,
                  c.runeIds,
                  artefactsDeLaCarte.map((a) => a.id),
                  reliqueDeLaCarte,
                  selected!.monster.com2usId!
                );
                optimizer.capturerMembre(listId, sourceSelector);
              };
              const gear = gearDuBuildValide(selected!.gear.base, c.runeIds, artefactsDeLaCarte.map((a) => a.id), runeById, artifactById);
              if (gear) avecControleReglages(gear, valider);
              else valider();
            }
          : undefined,
      // ⚠️ La paire QUE CETTE CARTE MONTRE — celle de la file si
      // elle l'a trouvée, la représentative sinon. Exactement la
      // même expression que `onValidate` ci-dessus : comparer autre
      // chose que ce qu'on validerait rendrait le libellé menteur.
      validated: etatValidation(
        c.runeIds,
        artefactsDeLaCarte.map((a) => a.id),
        reliqueDeLaCarte
      ),
      inactif: epingle ? false : interrompu,
      // La valeur triée, mise en avant sur la carte (le tri publié).
      colonneTriee: triDesCartes,
      conflit: (() => {
        const conflits = conflitsDeRunes(c.runeIds);
        if (conflits.length === 0) return null;
        const noms = [...new Set(conflits.map((x) => x.monsterName))];
        return os.conflit(conflits.length, noms.join(', '));
      })(),
    };
  }

  // Ce que les deux formats partagent hors des réglages : les résultats et
  // les fenêtres (modales, dialogues), écrits une fois.
  const resultatsPresents = result != null || recus > 0;

  // ── Tri, filtres d'affichage, forme ────────────────────────────────────
  // Changer de tri, de sens ou de borne repart de la page 1, sans demander de
  // page : le classeur ne résout rien pour un changement de vue.
  const triAffiche: TriResultats = { tri: sortBy, sens: sensTri };
  const trier = (t: TriResultats) => { setSortBy(t.tri); setSensTri(t.sens); setResultsPage(1); };
  const poserBorne = (colonne: ColonneResultat, cote: 'min' | 'max', valeur: number | null) => {
    setBornesResultats((prev) => avecBorne(prev, colonne, cote, valeur, metric));
    setResultsPage(1);
  };
  // Effacer ne touche que les bornes montrées : une borne mise de côté sous
  // l'autre mesure reste pour son retour.
  const effacerFiltres = () => { setBornesResultats((prev) => bornesMisesDeCote(prev, metric)); setResultsPage(1); };
  // « Dégâts réels » n'a de valeur qu'avec un sort calculable pour le résultat affiché.
  const degatsDuResultat = contexteResultatAffiche ? contexteResultatAffiche.realDamage : realDamage;
  const colonneLibre = (c: ColonneResultat) => colonneDisponible(c, degatsDuResultat);
  // La base que retire « Stats bonus » : celle du contexte de la recherche.
  const baseAffichee = contexteResultatAffiche?.recherche.base ?? selected?.gear.base ?? {};
  // La vue vide sous les filtres, dite à la place des cartes ou des lignes :
  // ni corrigée en silence (minimum > maximum), ni confondue avec « Aucune
  // combinaison… », qui reste le constat sur la recherche entière.
  const vueVide = (() => {
    const f = instantane?.filtre;
    if (!f?.vide) return null;
    if (f.vide === 'bornes-contradictoires') {
      const c = f.bornes.contradictoires[0], b = instantane!.vue.bornes?.[c];
      const nombre = (v: number | null | undefined) => (v == null ? '' : formatNombre(v, langue));
      return os.vueVideBornes(libelleColonne(c, mesureDesCartes, textes), nombre(b?.min), nombre(b?.max));
    }
    return os.vueVide;
  })();
  // Le détail d'une ligne du tableau (`detailTableau`) : la carte telle
  // quelle, dans une modale. Retenu par les runes du build : une nouvelle page
  // sans lui la ferme.
  const indexDetail = detailTableau ? composition.cartes.findIndex((c) => c.runeIds.join('-') === detailTableau) : -1;
  // Le détail d'un épinglé se retient par sa clé d'épingle (`epingle:<clé>`) :
  // libéré, ou d'un autre membre, son détail se ferme.
  const epingleDetail = detailTableau?.startsWith('epingle:')
    ? epinglesAffiches.find((e) => `epingle:${e.cle}` === detailTableau) ?? null
    : null;
  // Un build sorti de la page ferme son détail pour de bon : il ne se rouvrira
  // pas de lui-même s'il y revient.
  useEffect(() => { if (detailTableau && indexDetail < 0 && !epingleDetail) setDetailTableau(null); }, [detailTableau, indexDetail, epingleDetail]);
  const proprietesGrille = {
    runeById: runesDesCartes,
    relicUsageById,
    metric: mesureDesCartes,
    openDetailKey,
    onToggleDetail: (key: string) => {
      const versions = instantane?.versions, courantes = publicationCouranteRef.current;
      if (!versions || versions.idRecherche !== courantes?.idRecherche || versions.revisionPubliee !== courantes.revisionPubliee) return;
      setOpenDetailKey((cur) => (cur === key ? null : key));
    },
  };
  // Les épinglés, en cartes : une ligne compacte chacun, au-dessus de la
  // grille, sur toutes les pages (`ListeEpingles`). La valeur est celle de la
  // colonne de tri, calculée avec les runes de LEUR recherche ; un clic ouvre la carte
  // entière dans la modale « Build épinglé n° N », comme une ligne du tableau.
  const listeEpingles = membreEpingles && epinglesAffiches.length > 0 ? (
    <ListeEpingles
      epingles={epinglesAffiches.map((e, i) => ({ cle: e.cle, numero: i + 1, carte: e.carte, runeById: runesDuContexte(e.contexte),
        plafondEfficience: e.contexte.recherche.plafondEfficience ?? null }))}
      metric={metric}
      colonne={triAffiche.tri}
      disponible={colonneLibre}
      afficherDepassement={instantane?.vue.afficherDepassement ?? afficherDepassement}
      ouvrir={(cle) => setDetailTableau(`epingle:${cle}`)}
      liberer={(cle) => setEpingles((etat) => liberer(etat, membreEpingles, cle))}
    />
  ) : null;
  const libererEpingles = membreEpingles
    ? { nombre: epinglesAffiches.length, demander: () => setLibererEpinglesConfirm(true) }
    : undefined;
  // Des épinglés sans résultats (autre monstre puis retour, nouvelle
  // recherche pas encore lancée) : ils restent affichés, sous un en-tête
  // réduit à leur compte et au bouton qui les libère.
  const seulementEpingles = !resultatsPresents && epinglesAffiches.length > 0;
  // Les grilles et le tableau se montrent aussi sous « Aucune combinaison… »
  // quand des épinglés les occupent.
  const grilleVisible = !compteConfirmes.aucune || epinglesAffiches.length > 0;

  const blocResultats = (
    <>
      {(resultatsPresents || seulementEpingles) && (
        // Le conteneur nommé `resultats` : le tableau ne paraît qu'à partir de
        // sa largeur minimale mesurée (`TABLEAU_VISIBLE`), les cartes dessous.
        <div className="@container/resultats" data-forme-resultats={formeResultats}>
          {seulementEpingles ? (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2" data-entete-epingles="">
              <p className="label">{os.epinglesTitre(epinglesAffiches.length)}</p>
              <Bouton taille="sm" icone={<PinOff size={13} />} libelle={os.libererEpingles}
                onClick={() => setLibererEpinglesConfirm(true)} data-liberer-epingles="" />
            </div>
          ) : (
          <EnteteResultats
            libererEpingles={libererEpingles}
            result={result}
            compteConfirmes={compteConfirmes}
            avecFile={avecFile}
            tri={triAffiche}
            trier={trier}
            metric={mesureDesCartes}
            disponible={colonneLibre}
            enAttente={instantane?.enAttente ?? 0}
            interrompu={interrompu}
            compteAffiche={compteAffiche}
            bureau={!sousLg}
            filtres={{ bornes: bornesVue, poserBorne, effacer: effacerFiltres, filtre: instantane?.filtre ?? null,
              enBonus: bonusAffichage, setBonus: setBonusAffichage, base: baseAffichee }}
            // La forme se choisit dans les Paramètres (SettingsMenu.tsx) : elle
            // réorganise la page, l'en-tête ne la porte plus.
            {...(sousLg ? {} : { forme: formeResultats, bonus: bonusAffichage, setBonus: setBonusAffichage })}
          />
          )}

          <DiagnosticsSansResultat
            bureau={!sousLg}
            result={result}
            feasibilityDiagnosis={feasibilityDiagnosis}
            impossibleFeasibility={impossibleFeasibility}
            blockingDiagnosis={blockingDiagnosis}
            diagnoseBlockingEnabled={diagnoseBlockingEnabled}
            runeById={contexteResultatAffiche ? runesDuContexte(contexteResultatAffiche) : runeById}
            metric={instantane?.vue.metric ?? metric}
            plafondEfficience={plafondDesCartes}
            objective={contexteResultatAffiche?.recherche.objective ?? objective}
            aurasPropresDe={aurasPropresDuResultat}
            damageSetup={contexteResultatAffiche?.damageSetup ?? damageSetup}
            speedTune={(() => { const c = contexteResultatAffiche?.resolution?.artifactParams.speedTune; return c ? enveloppeZone(c.zone) : null; })()}
          />
  
          {(result?.truncated || instantane?.arretMemoire || instantane?.depassement) && (
            <AvisRechercheTronquee result={result} stoppedManually={stoppedManually} arretMemoire={instantane?.arretMemoire}
              depassement={instantane?.depassement} />
          )}
  
          {/* ⚠️ minmax calibré à 360px pour que DEUX cartes tiennent par
              ligne dans le conteneur `max-w-3xl` (768px, voir plus haut) :
              2×360 + le gap (12px) = 732px, sous les 768px disponibles. Les
              cartes affichent stats + artéfacts + roue sur une seule LIGNE
              (voir BuildCandidateCard.tsx), calibrées pour tenir dans cette
              largeur (`WHEEL_SCALE`/`ARTIFACT_SCALE` = 0,45). */}
          {/* ⚠️ Les cartes VÉRIFIÉES, puis les places « Vérification… »
              (`composition`) : aucune carte non vérifiée, pendant la
              recherche comme après. Une place a la hauteur d'une carte
              (`useHauteurDesCartes`), pour que rien ne saute quand la carte
              arrive. */}
          {/* Les cartes : au bureau, la bande de onze têtes de tri au-dessus
              (le téléphone trie par sa liste, dans l'en-tête). En forme
              tableau, elles ne paraissent que sous la largeur du tableau. */}
          {grilleVisible && (
            <div className={formeResultats === 'tableau' ? CARTES_SOUS_LE_SEUIL : undefined}>
              {/* Le tableau choisi, mais la zone est plus étroite que lui :
                  on le dit, plutôt que de laisser « Tableau » sans effet visible. */}
              {formeResultats === 'tableau' && (
                <p className="mb-2 text-xs text-ink-dim" data-tableau-trop-etroit="">
                  {os.tropEtroit}
                </p>
              )}
              {/* Les épinglés au-dessus de la bande de tri : ni triés, ni
                  filtrés, et sous une vue vide ils restent. */}
              {listeEpingles}
              {!sousLg && resultatsPresents && !compteConfirmes.aucune && (
                <BandeDeTri courant={triAffiche} trier={trier} metric={mesureDesCartes} disponible={colonneLibre}
                  bornee={(c) => bornesVue[c]?.min != null || bornesVue[c]?.max != null} inactif={interrompu} />
              )}
              {vueVide || compteConfirmes.aucune || seulementEpingles ? (
                <>
                  {vueVide && (
                    <p className="mb-3 rounded-lg border border-dashed border-border-soft px-3 py-6 text-center text-xs text-ink-dim" data-vue-vide="">{vueVide}</p>
                  )}
                </>
              ) : (
                <GrilleResultats
                  bureau={!sousLg}
                  grilleResultatsRef={grilleResultatsRef}
                  composition={composition}
                  {...proprietesGrille}
                  proprietesCarte={proprietesCarte}
                  hauteurCarte={hauteurCarte}
                />
              )}
            </div>
          )}
          {formeResultats === 'tableau' && grilleVisible && (
            <div className={TABLEAU_VISIBLE}>
              <TableauResultats
                epingles={epinglesAffiches.map((e, i) => ({ cle: e.cle, numero: i + 1, carte: e.carte,
                  runeById: runesDuContexte(e.contexte), plafondEfficience: e.contexte.recherche.plafondEfficience ?? null,
                  base: e.contexte.recherche.base ?? baseAffichee }))}
                ouvrirEpingle={(cle) => setDetailTableau(`epingle:${cle}`)}
                cartes={compteConfirmes.aucune || seulementEpingles ? AUCUNE_CARTE : cartes}
                premierRang={composition.premierRang}
                placesEnAttente={compteConfirmes.aucune || seulementEpingles ? 0 : composition.placesEnAttente}
                runeById={runesDesCartes}
                metric={mesureDesCartes}
                plafondEfficience={plafondDesCartes}
                afficherDepassement={afficherDepassementDesCartes}
                tri={triAffiche}
                trier={trier}
                bornes={bornesVue}
                poserBorne={poserBorne}
                disponible={colonneLibre}
                ouvrirDetail={(i) => { if (!interrompu) setDetailTableau(composition.cartes[i].runeIds.join('-')); }}
                vide={vueVide}
                inactif={interrompu}
                enBonus={bonusAffichage}
                base={baseAffichee}
                fiche={ligneFiche}
              />
            </div>
          )}
          {indexDetail >= 0 && (
            <Modale onClose={() => setDetailTableau(null)} labelledBy="optimizer-detail-build" croix largeur="max-w-[420px]"
              titre={os.buildNumero(composition.premierRang + indexDetail)}>
              <BuildCandidateCard
                rank={composition.premierRang + indexDetail}
                candidate={composition.cartes[indexDetail]}
                bureau
                {...proprietesGrille}
                {...proprietesCarte(composition.cartes[indexDetail], indexDetail)}
              />
            </Modale>
          )}
          {epingleDetail && (() => {
            const numero = numeroEpingle(epinglesAffiches, epingleDetail.cle)!;
            return (
              <Modale onClose={() => setDetailTableau(null)} labelledBy="optimizer-detail-epingle" croix largeur="max-w-[420px]"
                titre={os.buildEpingle(numero)}>
                <BuildCandidateCard
                  rank={numero}
                  candidate={epingleDetail.carte.candidat}
                  bureau
                  runeById={runesDuContexte(epingleDetail.contexte)}
                  relicUsageById={relicUsageById}
                  metric={metric}
                  openDetailKey={openDetailKey}
                  onToggleDetail={(key: string) => setOpenDetailKey((cur) => (cur === key ? null : key))}
                  {...proprietesEpingle(epingleDetail)}
                />
              </Modale>
            );
          })()}
  
          {/* Pagination — remplace l'ancienne troncature dure à 20 : la
              liste complète (jusqu'à MAX_COLLECTED, un million, voir runeBuildOptim.ts)
              reste consultable, 20 par page. Flèches précédent/suivant +
              saisie directe du numéro de page (même convention que les
              champs numériques de l'app : `type="text"` + `inputMode=
              "numeric"`, jamais de flèches natives de navigateur — voir
              NumberField.tsx). */}
          {totalResultsPages > 1 && (
            <PaginationResultats
              setResultsPage={setResultsPage}
              resultsPage={resultsPage}
              inactif={interrompu}
              pageDraft={pageDraft}
              setPageDraft={setPageDraft}
              totalResultsPages={totalResultsPages}
              pagesPeuventMonter={pagesResultats.pagesPeuventMonter}
            />
          )}
        </div>
      )}
    </>
  );
  const modaleDegats = (
    <>
      {setupOuvert && (
        <DamageSetupModale
          onClose={() => setSetupOuvert(false)}
          echoEtatMonstre={echoEtatMonstre}
          skills={damageSkills}
          resolved={resolvedSkill}
          passifs={offensivePassives}
          modificateursVit={modificateursVit}
          setup={damageSetup}
          setSetup={setDamageSetup}
          monstres={allMonsters}
          chargement={skillLoading}
          etroit={etroit}
          critSiPlusRapide={critSiPlusRapide}
          bonusDegatsSelonVit={bonusDegatsSelonVit}
          bonusDegatsStack={bonusDegatsStack}
          critRateSelonVit={critRateSelonVit}
          bonusDegatsConditionnel={bonusDegatsConditionnel}
          bonusParEffetCibleMonstre={bonusParEffetCibleMonstre}
          bonusParEffetPropre={bonusParEffetPropre}
          bonusSacrifice={bonusSacrifice}
          conditionsCombatMonstre={conditionsCombatMonstre}
          combatStats={combatStats}
          seuilsPassifEivor={seuilsPassifEivor}
          elementAttaquant={speciesMonster?.element ?? null}
          critInterdit={critInterdit}
        />
      )}
    </>
  );
  const fenetresListes = (
    <>
      {confirmReglages && (
        <ConfirmDialog
          titre={textes.optimizer.tour.validation.titre}
          message={<>
            <p>{textes.optimizer.tour.validation.intro}</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">{confirmReglages.raisons.map((r) => <li key={r}>{r}</li>)}</ul>
          </>}
          libelleAction={textes.optimizer.speedTune.validerQuandMeme}
          onConfirm={() => { confirmReglages.valider(); setConfirmReglages(null); }}
          onCancel={() => setConfirmReglages(null)}
        />
      )}
      {/* « Libérer tous les builds épinglés » : la confirmation des
          suppressions de données ; le défaut (Annuler) ne perd rien. */}
      {libererEpinglesConfirm && (
        <ConfirmDialog
          titre={os.libererEpinglesTitre}
          message={os.libererEpinglesMessage(epinglesAffiches.length)}
          libelleAction={os.libererEpinglesAction}
          destructif
          onConfirm={() => {
            if (membreEpingles) setEpingles((etat) => libererTout(etat, membreEpingles));
            setLibererEpinglesConfirm(false);
          }}
          onCancel={() => setLibererEpinglesConfirm(false)}
        />
      )}
      <ConfirmationsLiberation
        lists={lists}
        releaseConfirm={releaseConfirm}
        setReleaseConfirm={setReleaseConfirm}
        releaseArtifactsConfirm={releaseArtifactsConfirm}
        setReleaseArtifactsConfirm={setReleaseArtifactsConfirm}
        releaseAllConfirm={releaseAllConfirm}
        setReleaseAllConfirm={setReleaseAllConfirm}
        removeMemberConfirm={removeMemberConfirm}
        setRemoveMemberConfirm={setRemoveMemberConfirm}
      />
      {addListPromptOpen && (
        <OptimizerCreateListDialog
          listes={lists.lists}
          libelleAction={addListPromptOpen === 'validate' ? os.creerEtValider : textes.commun.creer}
          onValider={creerListeDepuisDialogue}
          onCancel={() => setAddListPromptOpen(null)}
        />
      )}
      {equipeOuverte && <OptimizerEquipeDialog contexte={lists} listId={equipeOuverte.listId} equipe={equipeOuverte.equipe}
        data={exclusionData} onValider={lists.setTeams} onClose={() => setEquipeOuverte(null)} />}
      {speedTuneOutil.ouverte && <SpeedTuneModale allMonsters={allMonsters} siegeDefenseTeams={siegeDefenseTeams}
        siegeOffenseTeams={siegeOffenseTeams} onClose={speedTuneOutil.fermer}
        appliquer={{ ouverture: speedTuneOutil.ouverte.ouverture, onAppliquer: speedTuneOutil.appliquer }} />}
    </>
  );

  // « Exemplaire » et la fiche : dans « Monstre & équipement » au téléphone,
  // dans sa carte de la colonne de droite au bureau.
  const proprietesExemplaire: ExemplaireEtFicheProps = {
    vuesExemplaire,
    validatedBadge,
    selected: selectionAffichee,
    selectionFiche,
    setSelectionFiche,
    relicUsageById,
    mesuresFiche,
    validateBuildButton,
  };

  // ── Format bureau : la page en colonnes (`PageBureau`) ─────────────────
  // Le format se décide comme partout (`SOUS_LG`, relu dans un volet) ;
  // l'agencement, ensuite, sur la largeur du conteneur de l'écran. Les mêmes
  // contenus que le téléphone, dans leurs formes de bureau
  // (src/components/outils/optimizer/bureau/) : le téléphone garde la grille
  // ci-dessous, inchangée.
  // ⚠️ **Les fenêtres (modales, dialogues) hors des deux arbres**, à une place
  // fixe : changer de format (fenêtre ou volet redimensionné) remonte la page,
  // jamais une fenêtre ouverte, qui garde son brouillon. Elles passent toutes
  // par un portail : leur place ici ne change rien au DOM de la page.
  const pageBureau = sousLg ? null : (
      <PageBureau
        tableau={formeResultats === 'tableau'}
        liste={
          <ListeDeTravailBureau
            listes={listesBureau}
            liste={proprietesListe}
          />
        }
        set={
          <SetDeRunesCompact
            setPickerSectionRef={setPickerSectionRef}
            setPickerInvalid={setPickerInvalid}
            comboSets={comboSets}
            onChangeSets={choisirSetsRecherches}
          />
        }
        conditions={
          <ConditionsBureau
            excludeBase={excludeBase}
            setExcludeBase={setExcludeBase}
            baseOf={baseOf}
            artifactFloorOf={artifactFloorOf}
            minStats={minStats}
            maxStats={maxStats}
            setMinStats={setMinStats}
            setMaxStats={setMaxStats}
            speedTune={<>{encartVitesse}{encartDuMembre(false)}</>}
            tour={tourDesConditions}
            vitessePossedee={speedTuneAttache}
            conflitVitesse={conflitVitesse}
            sortsPrecision={sortsPrecision}
            setSortsPrecision={setSortsPrecision}
            sortsDisponibles={sortsDisponiblesPrecision}
          />
        }
        principales={<PrincipalesImposeesBureau mainStatsBySlot={mainStatsBySlot} toggleMainStat={toggleMainStat} />}
        etat={
          <EtatMonstreEssentiels
            setup={damageSetup}
            maj={majDamageSetup}
            equipe={combatMembre.equipe !== null}
            motifLead={combatMembre.motif}
            etroit={etroit}
            rappelsBuffs={rappelsBuffs}
          />
        }
        artefacts={
          <ArtefactsEtReliqueBureau
            optimiserArtefacts={optimiserArtefacts}
            setOptimiserArtefacts={setOptimiserArtefacts}
            artifactMainByKind={artifactMainByKind}
            setArtifactMainByKind={setArtifactMainByKind}
            lignesVerrouillees={lignesVerrouillees}
            setLignesVerrouillees={setLignesVerrouillees}
            diagnosticVerrous={diagnosticVerrous}
            sortesFigees={sortesFigees}
            relicMainChoice={relicMainChoice}
            setRelicMainChoice={setRelicMainChoice}
            relicUniqueChoice={relicUniqueChoice}
            setRelicUniqueChoice={setRelicUniqueChoice}
            relicMinUpgrade={relicMinUpgrade}
            setRelicMinUpgrade={setRelicMinUpgrade}
            verrousPossedes={verrousPossedes}
          />
        }
        meilleurs={modeArtefactsSeuls && (
          <MeilleursArtefactsBureau
            modeArtefactsSeuls={modeArtefactsSeuls}
            setArtefactsOuverts={setArtefactsOuverts}
            artefactsOuverts={artefactsOuverts}
            critereArtefacts={critereArtefacts}
            setCritereArtefacts={setCritereArtefacts}
            setSetupOuvert={setSetupOuvert}
            sortesFigees={sortesFigees}
            resolvedSkill={resolvedSkill}
            sourceSelector={sourceSelector}
            lists={lists}
            ownValidatedBuild={ownValidatedBuild}
            canValidateDisplayed={canValidateOptimise}
            handleValidateArtefacts={handleValidateArtefacts}
            artefactsProposesDejaReserves={artefactsProposesDejaReserves}
          />
        )}
        auras={<SetsAuraBureau setup={damageSetup} maj={majDamageSetup} rappel={rappelAuras !== null} onGuiderResPre={guiderVersResPre} />}
        exclusion={
          <ExclusionRunesBureau
            monstrePrecisBlock={
              <ExclusionMonstrePrecis
                exclusionData={exclusionData}
                selectedUnitKey={selectedUnitKey}
                selected={selected}
                excludedSelectors={excludedSelectors}
                setExcludedSelectors={setExcludedSelectors}
                bureau
              />
            }
            dejaUtiliseesBlock={
              <RunesDejaUtilisees
                excludeUsedRunes={excludeUsedRunes}
                setExcludeUsedRunes={setExcludeUsedRunes}
                excludeUsedScope={excludeUsedScope}
                setExcludeUsedScope={setExcludeUsedScope}
                bureau
              />
            }
            runesImposeesBlock={<RunesImposees selected={selected} lockedRunes={lockedRunes} setLockedRunes={setLockedRunes} bureau />}
          />
        }
        avances={
          <ReglagesAvancesBureau>
            <ReglagesAvancesContenu
              slotFilterPreset={slotFilterPreset}
              handleSlotFilterPresetChange={handleSlotFilterPresetChange}
              dansPanneau={false}
              estimate={estimate}
              diagnoseBlockingEnabled={diagnoseBlockingEnabled}
              setDiagnoseBlockingEnabled={setDiagnoseBlockingEnabled}
              optimiserArtefacts={optimiserArtefacts}
              verifierToutesLesCombinaisons={verifierToutesLesCombinaisons}
              setVerifierToutesLesCombinaisons={setVerifierToutesLesCombinaisons}
              simulationRunes={simulationRunes}
              setSimulationRunes={setSimulationRunes}
              interdireBroken={interdireBroken}
              setInterdireBroken={setInterdireBroken}
              plafonnerEfficience={plafonnerEfficience}
              setPlafonnerEfficience={setPlafonnerEfficience}
              interrupteurResPrePanneauRef={interrupteurResPrePanneauRef}
              interrupteurResPreBureauRef={interrupteurResPreBureauRef}
              attentionResPre={attentionResPre}
              compterAurasResPre={compterAurasResPre}
              setCompterAurasResPre={setCompterAurasResPre}
              bureau
            />
          </ReglagesAvancesBureau>
        }
        // « Exemplaire » suit la liste dans « Monstre ». Le bloc de
        // recherche et les résultats partagent leur colonne ou pile.
        exemplaire={<ExemplaireBureau {...proprietesExemplaire} />}
        objectif={(presentation) => (
          <ObjectifEtRechercherBureau
            {...presentation}
            estimation={estimate ? <EstimationPool estimate={estimate} /> : null}
            messageImport={<MessageImportRecette message={importMsg} />}
            progression={{ progress, refusal, compteAffiche, exhaustif: search.exhaustif }}
            objective={objective}
            setObjective={setObjective}
            setSetupOuvert={setSetupOuvert}
            resumeCombat={resumeCombat}
            handleSearch={handleSearch}
            selected={selected}
            status={status}
            comboSets={comboSets}
            exportRecipe={exportRecipe}
            exportBloque={speedTuneBloque}
            importFileRef={importFileRef}
            importRecipe={importRecipe}
            setStoppedManually={setStoppedManually}
            stop={stop}
          />
        )}
        resultats={<ResultatsBureau attente={attenteResultats(selected != null, resultatsPresents || epinglesAffiches.length > 0, status)}>{blocResultats}</ResultatsBureau>}
        onglet={ongletBureau}
        onOnglet={setOngletBureau}
        rappelAuras={rappelAuras !== null}
        guideComplements={guideComplements}
        guideCriteres={guideCriteres}
      />
  );

  // ── Format téléphone ───────────────────────────────────────────────────
  // Une colonne, dans l'ordre d'usage : le DOM est l'ordre de lecture. Rendu
  // sous `SOUS_LG` seulement : aucune classe `lg:`/`xl:` n'y a d'effet.
  return (
    <>
    {pageBureau ?? (
    <div className="space-y-5">
      {/* La phrase d'introduction, au téléphone seulement : la page de bureau
          n'a rien au-dessus de ses colonnes. */}
      <p className="text-sm text-ink-dim">
        {os.introduction}
      </p>

      {/* Les cartes de réglage, une par rangée. `minmax(0,1fr)` : la colonne
          suit l'écran — une colonne implicite grandissait jusqu'au contenu le
          plus large (la roue de la fiche, `w-max`), décentrant la page. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 items-start">
      {/* Étape 1 — carte À PART, en tête du DOM. ⚠️ **La fiche reste
          TOUJOURS affichée, vide (`EMPTY_GEAR`) tant qu'aucun monstre n'est
          choisi**, plutôt que de n'apparaître qu'au clic : l'espace qu'elle
          occupe est réservé d'avance (voir docs/03-developpeur/interface/). */}
      <MonstreEquipement>
          <MonstreEquipementTelephone
            allMonsters={allMonsters}
            pickSpecies={pickSpecies}
            disponibiliteEspece={disponibiliteEspece}
            ligneMonstreTelephoneRef={ligneMonstreTelephoneRef}
            selected={selected}
            fenetreImport={fenetreImport}
            importerDepuisEcran={importerDepuisEcran}
            rapportImport={rapportImport}
            setZoneCOpen={setZoneCOpen}
            zoneCOpen={zoneCOpen}
            eclatImport={eclatImport}
            listesTelephone={listesTelephone}
            vuesExemplaire={vuesExemplaire}
            zoneCContent={zoneCContent}
            validatedBadge={validatedBadge}
            selectionAffichee={selectionAffichee}
            selectionFiche={selectionFiche}
            setSelectionFiche={setSelectionFiche}
            relicUsageById={relicUsageById}
            mesuresFiche={mesuresFiche}
            validateBuildButton={validateBuildButton}
          />
      </MonstreEquipement>

      {/* Étape 3. */}
      <CriteresRecherche
        setDeRunes={setDeRunes}
        statPrincipaleImposee={statPrincipaleImposee}
        conditions={conditions}
      />

      {/* Carte À PART, PAS un bloc dans « Critères de recherche » : une
          carte dédiée Artéfacts. ⚠️ L'interrupteur « Ignorer les
          statistiques » masque d'un coup les sélecteurs ET les lignes
          verrouillées : dans « Critères de recherche », ce clic ferait
          REMONTER « Conditions » — un clic qui déplace ce qui le suit,
          interdit par docs/03-developpeur/interface/. Isolé ici, il ne déplace
          que ce qui suit la carte entière. */}
      <ArtefactsEtReliques
        optimiserArtefacts={optimiserArtefacts}
        setOptimiserArtefacts={setOptimiserArtefacts}
        artifactMainByKind={artifactMainByKind}
        setArtifactMainByKind={setArtifactMainByKind}
        lignesVerrouillees={lignesVerrouillees}
        setLignesVerrouillees={setLignesVerrouillees}
        diagnosticVerrous={diagnosticVerrous}
        sortesFigees={sortesFigees}
        blocArtefactsSeuls={blocArtefactsSeuls}
        relicMainChoice={relicMainChoice}
        setRelicMainChoice={setRelicMainChoice}
        relicUniqueChoice={relicUniqueChoice}
        setRelicUniqueChoice={setRelicUniqueChoice}
        relicMinUpgrade={relicMinUpgrade}
        setRelicMinUpgrade={setRelicMinUpgrade}
        verrousPossedes={verrousPossedes}
      />

      {/* ⚠️ **Carte à part, sous « Artéfacts et relique »** — ces cinq
          réglages ne sont PAS des réglages d'artéfact ni de relique. Ils
          décrivent le monstre : buffs reçus, leader skill d'équipe,
          compétences d'invocateur. Ils vivaient en bas de la carte
          Artéfacts, séparés par un simple trait, ce qui laissait croire
          qu'ils la servaient — alors qu'ils changent les statistiques du
          monstre tout court, donc aussi bien les dégâts supplémentaires que
          n'importe quel calcul de dégâts réels.
          ⚠️ **Toujours visible, indépendamment de l'objectif de recherche** :
          les laisser dans la fenêtre « Dégâts réels » les rendait invisibles à
          qui optimise l'efficience, alors qu'ils s'appliquaient quand même. */}
      <CarteEtatMonstre
        setup={damageSetup}
        maj={majDamageSetup}
        equipe={combatMembre.equipe !== null}
        motifLead={combatMembre.motif}
        etroit={etroit}
        rappelAuras={rappelAuras !== null}
        onGuiderResPre={guiderVersResPre}
        rappelsBuffs={rappelsBuffs}
      />

      {/* ⚠️ « Objectif de recherche » N'EST PAS ICI — il est dans la carte
          du bouton Rechercher, plus bas : *quoi* chercher et *chercher* vont
          ensemble, et sa description de combat est en fenêtre (voir
          DamageSetupModale.tsx). */}

      {/* ── Réglages avancés + Exclusion de runes : dans le panneau
          « Options » (`MobileSheet`, en portail), avec la ligne
          d'estimation. ⚠️ **Fragment, PAS un `<div>`** : la ligne
          d'estimation est une rangée de la grille. */}
      <>
      {(() => {
        // ⚠️ `dansPanneau` : la version DANS LE PANNEAU affiche « Pool de
        // runes = X » à côté du pré-filtrage — la page, où la même info existe
        // déjà, est masquée par le voile : sans ce doublon local, aucun moyen
        // de voir l'effet du réglage qu'on vient de toucher sans d'abord
        // refermer le panneau.
        // ⚠️ **DEUX colonnes dès que la place le permet** (demande explicite)
        // — le pré-filtrage d'un côté, les interrupteurs de l'autre — par
        // `auto-fit`/`minmax`, NON un point de rupture d'écran : ce qui décide
        // est la largeur du panneau, pas celle de la fenêtre.
        const reglagesAvancesPanneau = (
          <ReglagesAvancesContenu
            slotFilterPreset={slotFilterPreset}
            handleSlotFilterPresetChange={handleSlotFilterPresetChange}
            dansPanneau
            estimate={estimate}
            diagnoseBlockingEnabled={diagnoseBlockingEnabled}
            setDiagnoseBlockingEnabled={setDiagnoseBlockingEnabled}
            optimiserArtefacts={optimiserArtefacts}
            verifierToutesLesCombinaisons={verifierToutesLesCombinaisons}
            setVerifierToutesLesCombinaisons={setVerifierToutesLesCombinaisons}
            simulationRunes={simulationRunes}
            setSimulationRunes={setSimulationRunes}
            interdireBroken={interdireBroken}
            setInterdireBroken={setInterdireBroken}
            plafonnerEfficience={plafonnerEfficience}
            setPlafonnerEfficience={setPlafonnerEfficience}
            interrupteurResPrePanneauRef={interrupteurResPrePanneauRef}
            interrupteurResPreBureauRef={interrupteurResPreBureauRef}
            attentionResPre={attentionResPre}
            compterAurasResPre={compterAurasResPre}
            setCompterAurasResPre={setCompterAurasResPre}
          />
        );

        const reglagesAvancesTitre = (
          <TitreReglagesAvances />
        );

        const dejaUtiliseesBlock = (
          <RunesDejaUtilisees
            excludeUsedRunes={excludeUsedRunes}
            setExcludeUsedRunes={setExcludeUsedRunes}
            excludeUsedScope={excludeUsedScope}
            setExcludeUsedScope={setExcludeUsedScope}
          />
        );

        // Exclusion MANUELLE — se superpose à « Exclure les runes déjà
        // utilisées », ne la remplace pas (voir optimizerExclusion.ts).
        // Choisir un monstre ici, dans n'importe laquelle des 4 sources,
        // retire ses runes ACTUELLEMENT équipées du pool considéré, en plus
        // de l'exclusion automatique éventuelle. `Segmented` mesure lui-même
        // la place qu'il reçoit et se resserre tout seul (voir Segmented.tsx).
        const monstrePrecisBlock = (
          <ExclusionMonstrePrecis
            exclusionData={exclusionData}
            selectedUnitKey={selectedUnitKey}
            selected={selected}
            excludedSelectors={excludedSelectors}
            setExcludedSelectors={setExcludedSelectors}
          />
        );

        // ⚠️ **Runes imposées** — déplacé depuis « Critères de recherche »
        // (demande explicite) : verrouille un emplacement sur UNE rune
        // précise, ce slot n'a plus qu'un seul candidat, les cinq autres
        // restent optimisés normalement. Le cas d'usage réel est « je garde
        // CETTE rune, cherche les cinq autres autour » — d'où un choix
        // limité aux runes que le monstre PORTE DÉJÀ (celles de
        // « Monstre & équipement »), et non un second sélecteur parmi les
        // milliers de runes de l'inventaire : désigner une rune qu'on ne
        // porte pas n'a pas de sens pour ce geste-là.
        // ⚠️ Techniquement une RÉDUCTION DE POOL, pas une contrainte de plus
        // — voir `BuildRequirement.lockedRunes` (runeBuildOptim.ts) : le
        // moteur n'a rien appris de la notion de verrou, il travaille juste
        // sur un pool où ce slot ne contient plus qu'une rune. Regroupé
        // avec l'exclusion : même thème (agir sur le POOL de runes à partir
        // de l'exemplaire recherché), même carte.
        const runesImposeesBlock = (
          <RunesImposees
            selected={selected}
            lockedRunes={lockedRunes}
            setLockedRunes={setLockedRunes}
          />
        );

        // L'ordre et l'empilement des trois réglages : ExclusionRunesContenu.tsx.
        const exclusionRunesPanneau = (
          <ExclusionRunesContenu
            monstrePrecisBlock={monstrePrecisBlock}
            dejaUtiliseesBlock={dejaUtiliseesBlock}
            runesImposeesBlock={runesImposeesBlock}
          />
        );

        const exclusionRunesTitre = (
          <TitreExclusionRunes />
        );

        return (
          <>
            {/* La ligne d'estimation, sous toutes les cartes. */}
            {estimate && (
              <EstimationPool
                estimate={estimate}
              />
            )}

            {/* Doigt : panneau « Options de recherche », ordre Exclusion de
                runes → Réglages avancés, jamais replié (ouvrir le panneau EST
                déjà le geste « je veux voir les options »). Chaque groupe
                dans son propre cadre (`bg-panel2`) : deux unités visuelles
                distinctes, pas juste un trait de séparation entre deux blocs
                de texte. */}
            <OptionsRechercheTelephone
              menuOuvert={menuOuvert}
              onFermerMenu={onFermerMenu}
              exclusionRunesTitre={exclusionRunesTitre}
              exclusionRunesPanneau={exclusionRunesPanneau}
              reglagesAvancesTitre={reglagesAvancesTitre}
              reglagesAvancesPanneau={reglagesAvancesPanneau}
            />
          </>
        );
      })()}
      </>
      {/* fin de la grille de réglages — tout ce qui suit reprend la pleine
          largeur : la barre d'actions, la progression et les résultats
          (une grille de cartes qui, elle, PROFITE de la largeur). */}
      </div>

      <ObjectifEtActions
        objective={objective}
        setObjective={setObjective}
        setSetupOuvert={setSetupOuvert}
        resumeCombat={resumeCombat}
        handleSearch={handleSearch}
        selected={selected}
        status={status}
        comboSets={comboSets}
        exportRecipe={exportRecipe}
        exportBloque={speedTuneBloque}
        importFileRef={importFileRef}
        importRecipe={importRecipe}
        setStoppedManually={setStoppedManually}
        stop={stop}
        classementEnCours={progress?.phase === 'classement'}
      />

      <MessageImportRecette message={importMsg} />

      <ProgressionRecherche
        status={status}
        progress={progress}
        refusal={refusal}
        compteAffiche={compteAffiche}
        exhaustif={search.exhaustif}
      />

      {/* ⚠️ S'affiche AUSSI pendant la phase d'appariement, dès qu'au moins
          un candidat est trouvé (`sortedCandidates` vient alors de l'aperçu
          EN DIRECT de `progress`, pas de `result` — voir `candidatesSource`
          ci-dessus) : voir des builds apparaître au fur et à mesure plutôt
          que d'attendre l'épuisement complet de l'espace de recherche.
          `result === null` tant que rien n'est trouvé : rien à montrer de
          plus utile que les barres de progression déjà affichées. */}
      {blocResultats}
    </div>
    )}
    {/* ⚠️ Rendues HORS de la page (et de la grille de réglages, dont un
        enfant direct compterait comme une cellule) : elles n'ont aucune place
        à prendre dans le flux — c'est tout leur objet. */}
    {modaleDegats}
    {fenetresListes}
    </>
  );
}
