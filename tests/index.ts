import { testWorktreeMesureCycle, testWorktreeMesureRefus, testWorktreeMesureLienPhysique } from './worktree-mesure.test';
import { testRenduExemplaireBuildOrigineEquipementOptimise, testRenduTelephoneExemplaireBuildOrigineEquipementOptimise,
  testRenduExemplaireComparerFicheBuildOrigine, testRenduTelephoneExemplaireComparerFicheBuildOrigine,
  testRenduExemplaireValidationDepuisBuildOrigine, testRenduTelephoneExemplaireValidationDepuisBuildOrigine } from './rendu/optimizer-recherche.test';
// Point d'entrée des vérifications — `npm test`.
//
// ⚠️ L'ORDRE compte un peu : `persistance` installe un faux `localStorage`
// global et le laisse en place. On le passe en dernier pour qu'il ne perturbe
// rien d'autre.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bilan, debutVerification } from './outils';
import { Execution, RefusManifeste } from './execution';
import { lireArguments } from './arguments';
import { nomsDuLot } from './lots';
import { PREREQUIS, type Selection } from './selection';
import { testRunSelection } from './run-selection.test';
import { testLots } from './lots.test';
import { testRenduOptimizerAlerteDefilement, testRenduOptimizerAlerteCycleDeVie,
  testRenduTelephoneOptimizerAlerteCycleDeVie, testRenduTelephoneOptimizerAlerteFermetures } from './rendu/optimizer-alerte.test';
import { testRenduOptimizerBandesEquipesClair, testRenduOptimizerBandesEquipesSombre,
  testRenduTelephoneOptimizerBandesEquipesClair, testRenduTelephoneOptimizerBandesEquipesSombre,
  testOptimizerEquipesJetons } from './rendu/optimizer-bandes.test';
import testImport from './import.test';
import { testSpeedTuneDeuxBoostsAtb, testSpeedTuneDeuxBoostsAtbEcran } from './speed-tune-boosts.test';
import { verificationsImportEquipes } from './import-equipes.test';
import { verificationsEquipesEnregistrees } from './equipes-enregistrees.test';
import { verificationsEquipesStockage } from './equipes-stockage.test';
import { verificationsOrdreEtTick } from './ordre-et-tick.test';
import { verificationsEquipesOptimizer } from './equipes-optimizer.test';
import { verificationsEquipesSources } from './equipes-sources.test';
import { verificationsFenetreImport } from './fenetre-import.test';
import { testRenduFenetreImportSources, testRenduTelephoneFenetreImportSources } from './rendu/fenetre-import-navigateur.test';
import { testRenduGraphesZoom, testRenduTelephoneGraphesZoom } from './rendu/graphes-zoom.test';
import { testZoomGrapheFenetres, testZoomGrapheGraduations } from './zoom-graphe.test';
import { testZoomDoubleToucher } from './rendu/zoom-double-toucher.test';
import { testRenduExportOptimizerDefile, testRenduTelephoneExportOptimizerDefile, testRenduOptimizerHauteurSousDialogue } from './rendu/export-optimizer-defile.test';
import { verificationsRenduEquipes } from './rendu/equipes.test';
import { testOptimizerImportNavigation } from './optimizer-import-navigation.test';
import { testOptimizerColonnes, testOptimizerColonnesOnglet, testOptimizerColonnesGuidages, testOptimizerColonnesAttenteResultats, testOptimizerColonnesCoffreSets, testOptimizerColonnesTableau } from './optimizer-colonnes.test';
import { testRenduRtaExportOptimizer, testRenduTelephoneRtaExportOptimizer, testRenduRecoExportOptimizer,
  testRenduTelephoneRecoExportOptimizer, testRenduOptimizerImportRecommandation, testRenduTelephoneOptimizerImportRecommandation,
  testOptimizerImportRtaRecoBranchement } from './rendu/rta-reco-export.test';
import { testRenduSiegeExportOptimizer, testRenduTelephoneSiegeExportOptimizer, testOptimizerImportSiegeBranchement } from './rendu/siege-export.test';
import { testRenduSpeedTuneSortsGardesApp, testRenduTelephoneSpeedTuneSortsGardesApp, testRenduSpeedTuneResetAtbApp, testRenduSpeedTuneCiblesMultiplesApp, testRenduTelephoneSpeedTuneCiblesMultiplesApp, testRenduSpeedTuneCibleDuJeuApp, testRenduTelephoneSpeedTuneCibleDuJeuApp, testRenduTelephoneSpeedTuneResetAtbApp, testRenduSpeedTuneExportOptimizer, testRenduTelephoneSpeedTuneExportOptimizer, testOptimizerImportSpeedTuneBranchement, testRenduSpeedTuneExportAppOptimizer, testRenduTelephoneSpeedTuneExportAppOptimizer } from './rendu/speed-tune-export.test';
import { testOptimizerImportActionDemontee, testOptimizerImportEcrituresGroupees, testOptimizerImportReverificationEnAttente, testOptimizerImportCollision, testRenduOptimizerImportDefenses, testRenduTelephoneOptimizerImportDefenses,
  testRenduOptimizerImportOffense, testRenduTelephoneOptimizerImportOffense, testRenduOptimizerImportRta,
  testRenduTelephoneOptimizerImportRta, testRenduOptimizerImportIndisponible, testRenduTelephoneOptimizerImportIndisponible, testRenduOptimizerImportRapportPartage, testRenduOptimizerImportDisponibiliteMemoisee } from './rendu/optimizer-import.test';
import { testRenduOptimizerLeadEquipePersonnel, testRenduTelephoneOptimizerLeadEquipePersonnel,
  testRenduOptimizerDialogueEquipe, testRenduTelephoneOptimizerDialogueEquipe,
  testRenduOptimizerSpeedTuneOutil, testRenduTelephoneOptimizerSpeedTuneOutil, testRenduOptimizerOrdreEtTick, testRenduTelephoneOptimizerOrdreEtTick, testRenduOptimizerMesEquipesBande, testRenduTelephoneOptimizerMesEquipesBande,
  testRenduOptimizerCreationContenu, testRenduTelephoneOptimizerCreationContenu,
  testRenduOptimizerRefusIdentitePerime, testRenduTelephoneOptimizerRefusIdentitePerime,
  testRenduOptimizerRecetteLeadEquipe, testRenduTelephoneOptimizerRecetteLeadEquipe,
  testRenduOptimizerLeadAncienHorsEquipe, testRenduTelephoneOptimizerLeadAncienHorsEquipe,
  testRenduOptimizerContenuSansDeplacement, testRenduTelephoneOptimizerContenuSansDeplacement,
  testRenduOptimizerLigneListe, testRenduTelephoneOptimizerLigneListe,
  testRenduOptimizerCombatEffectifAffiche, testRenduTelephoneOptimizerCombatEffectifAffiche } from './rendu/optimizer-equipes.test';
import { verificationsImportSpeedTune } from './import-speed-tune.test';
import { verificationsPlanSpeedTune } from './plan-speed-tune.test';
import { testSpeedTuneContenus } from './speed-tune-contenus.test';
import { verificationsSpeedTuneDepuisPlan } from './speed-tune-depuis-plan.test';
import { testRenduOptimizerPointGestes, testRenduTelephoneOptimizerPointGestes, testRenduOptimizerPointReimport,
  testRenduTelephoneOptimizerPointReimport, testRenduOptimizerPointCompteVide, testRenduTelephoneOptimizerPointCompteVide,
  testRenduOptimizerPointSansMemoireChangementListe, testRenduTelephoneOptimizerPointSansMemoireChangementListe,
  testRenduOptimizerPointSansMemoireListeSupprimee, testRenduTelephoneOptimizerPointSansMemoireListeSupprimee } from './rendu/optimizer-backup.test';
import { verificationsImportReco } from './import-reco.test';
import { verificationsImportRecoCopies } from './import-reco-copies.test';
import { verificationsRecoCollab } from './reco-collab.test';
import testNavigation from './navigation.test';
import testBancSelection from './banc-selection.test';
import { testNavigationAdresses, testNavigationAdressesDefauts, testNavigationVuesCompte } from './navigation-adresses.test';
import { testClavierOuvert } from './clavier-ouvert.test';
import { testRenduSpeedTuneLargeur, testRenduTelephoneSpeedTuneLargeur } from './rendu/speed-tune-largeur.test';
import { testVoletsFeuilleTailwind, testVoletsLargeurs, testVoletsNavigation, testVoletsOuverture, testVoletsResponsive,
  testVoletsVerrou } from './volets.test';
import { testSuiviLecture, testSuiviTableau } from './suivi.test';
import { testRunSilencieux } from './run-silencieux.test';
import testPersistance from './persistance.test';
import { testRenduOptimizerDialogueLeaderSkill, testRenduTelephoneOptimizerDialogueLeaderSkill,
  testRenduOptimizerDialogueLeaderEspece, testRenduTelephoneOptimizerDialogueLeaderEspece,
  testRenduOptimizerDialogueMembresDisponibles, testRenduTelephoneOptimizerDialogueMembresDisponibles,
  testRenduOptimizerDialogueDefilement, testRenduTelephoneOptimizerDialogueDefilement,
  testRenduOptimizerDialogueHauteur400, testRenduOptimizerDialogueHauteur600,
  testRenduOptimizerDialogueReferencesLeader, testRenduTelephoneOptimizerDialogueReferencesLeader,
  testRenduOptimizerDialogueMesEquipes, testRenduTelephoneOptimizerDialogueMesEquipes, testRenduOptimizerDialogueEchapPris,
  testRenduOptimizerDialogueChangementFormat } from './rendu/optimizer-dialogue.test';
import {
  testMemoireOptimizerJson, testMemoireOptimizerCopie, testMemoireOptimizerLecteurListes,
  testMemoireOptimizerListesIllisibles, testMemoireOptimizerMalformed, testEquipeOptimizerValidation,
  testMemoireOptimizerConservationSession, testSessionOptimizerVersionDeux, testMemoireOptimizerEffacement,
  testMemoireOptimizerReimport, testMemoireOptimizerEspeceSelecteur, testMemoireOptimizerBranchement,
  testEquipeOptimizerMembreRetire, testMemoireOptimizerSuppressionExplicite,
  testMemoireOptimizerReimportBrutPreserve,
  testEquipeOptimizerTextesStricts,
} from './optimizer-member-storage.test';
import { testMemoireOptimizerRejetsConserves, testMemoireOptimizerTextesCriteresStricts } from './optimizer-member-rejections.test';
import { testOptimizerRattachementReferenceConservee } from './optimizer-rattachement-attribution.test';
import { testOptimizerRattachementIdentites, verificationsOptimizerRattachementOrdres, testOptimizerRattachementDepartageEtPrises,
  testOptimizerRattachementCopiesSansExemplaire, testOptimizerRattachementNonPossedeVersExemplaireReel, testOptimizerRattachementPermutationEtProprietaire,
  testOptimizerRattachementRuneVendue, testOptimizerRattachementDefensesComplet, testOptimizerRattachementBranchement, testOptimizerRattachementSpeedTune } from './optimizer-rattachement.test';
import testMeules, { testGemmeMemeStat, testRegemmeDifferent, testPlanFaisable, testGemmesMemeGain, testReserveDesGrades, testGainAvecReserve, testPalier, testRegistre, testSansDowngrade } from './meules.test';
import { testCourbesRunesParRang, testCourbesRunesRuneARune, testCourbesRunesSansGemmeSimulee } from './rune-courbes.test';
import testArtefacts from './artefacts.test';
import testArtefactsTop from './artefacts-top.test';
import testArtefactOptim, {
  testRecettePartagee,
  testAmplificationSurvitDominance,
  testConversionVitesseFinale,
  testAmpliMaxAtteignable,
} from './artefact-optim.test';
import testArtefactFile from './artefact-file.test';
import testArtifactEvaluation, { testArtifactPaireReelleEhp, testArtifactPaireReelleDegatsEffetUnique } from './artifact-evaluation.test';
import { testResolutionProducteurPartage, testClassementResolu } from './resolution-partagee.test';
import { testClassementIncremental, testClassementIncrementalEgalites, testClassementIncrementalNotes, testClassementIncrementalInvalidations, testClassementIncrementalFonctions, testClassementIncrementalAutresCriteres } from './classement-incremental.test';
import { testCandidatsCompactsAllerRetour, testClassementCompactPublications, testClassementCompactDoublons, testClassementCompactNonFinis, testClassementCompactControleVersions, testClassementCompactJournalManquant } from './classement-compact.test';
import { testResolutionCaches } from './resolution-caches.test';
import { testResolutionWorker } from './resolution-worker.test';
import { testResolutionDistante } from './resolution-distante.test';
import { testResolutionDistanteVoies, testResolutionPoolAnnulation, testResolutionPoolDifferentiel, testResolutionPoolPanne, testResolutionPoolVoiesAvantScelle, testResolutionPoolGestes, testConfirmationEnFond } from './resolution-pool.test';
import { testClassementDistantVersions, testClassementDistantPanne, testContexteResultatFige, testClassementBranchementApp,
  testClassementArretAvantOuverture, testClassementPublicationForceeDifferee, testClassementIncidentInactif, testClassementBilanStable, testClassementDifferentielCombat, testClassementBancResultats } from './classement-distant.test';
import { testCliClassementParMode, testCliClassementDifferentiel } from './cli-classement.test';
import { testClassementCessionOrdre, testClassementCessionSansAffamement, testClassementCessionCanal } from './classement-cession.test';
import { testPlafondCompactMillion, testRelancesCompactLiberation, testCacheRelanceBorne, testArretMemoireClassement,
  testArretMemoireBranchement, testArretMemoireCredits, testArretMemoireCollecte } from './plafond-million.test';
import { testClassementProlonge, testSelectionMeilleursDifferentiel, testSelectionMeilleursClasseur, testSelectionMeilleursCli, testSelectionMeilleursProlongee } from './selection-meilleurs.test';
import { testTeteAuScelle, testTeteDeLaSelection } from './tete-au-scelle.test';
import { testSeuilDeNoteNoyau, testSeuilDeNotePvEffectifs, testSeuilDeNoteRecherche, testSeuilDeNoteFils } from './seuil-de-note.test';
import { testTableDeMajorants, testSeuilDeNoteDegatsReels, testSeuilDeNoteDegatsReelsRecherche, testSeuilDeNoteDegatsReelsFils } from './seuil-de-note-degats-reels.test';
import { testProgressionEspace } from './progression-espace.test';
import { testTranchesDeNoteDecoupe, testTranchesDeNoteRecherche, testTranchesDeNoteFils } from './tranches-de-note.test';
import { testRetraitAdaptationMigrations } from './retrait-adaptation.test';
import { testTriSansNouvelleResolution, testToutVerifierPhotographie, testPlacesEnAttenteToujoursTravaillees } from './classement-non-relance.test';
import { testObjectifVitesseMigration } from './objectif-vitesse.test';
import { testColonnesTriAscendant } from './colonnes-tri.test';
import { testFiltresResultatsBornes, testFiltresResultatsReversibles, testFiltresResultatsIndetermines, testFiltresResultatsComptesPages,
  testFiltresResultatsDifferentiel, testFiltresResultatsPlafondAffiche, testFiltresResultatsLigneFiche } from './filtres-resultats.test';
import { testFiltresResultatsDoublonsTaches } from './filtres-resultats-doublons.test';
import { testFiltresResultatsChangementDeMesure, testFiltresResultatsMemoire } from './filtres-memoire.test';
import { testFiltresResultatsAvecBorne } from './filtres-avec-borne.test';
import { testFiltresResultatsValeurBornee } from './filtres-carte.test';
import { testFiltresResultatsBonus, testFiltresResultatsDecimales } from './filtres-bonus.test';
import { testRenduOptimizerTableauSansRognage, testRenduOptimizerTableauEtats, testRenduOptimizerTableauAlignement,
  testRenduOptimizerTableauBonusSousLaBase } from './rendu/optimizer-tableau-navigateur.test';
import { testKDeLaFile } from './file-k.test';
import { testCompteAffichable } from './compte-affichable.test';
import { testOptimizerFormatBig } from './format-big.test';
import { testVoieDeLaFile } from './file-voie.test';
import { testCompositionDePage } from './composition-page.test';
import { testEpinglesOptimizer } from './epingles-optimizer.test';
import { testRenduOptimizerEpingles, testRenduOptimizerEpinglesTableau } from './rendu/optimizer-epingles.test';
import { testFileConfirmees } from './file-confirmees.test';
import { testCompteConfirme } from './compte-confirme.test';
import { testVerifierToutes } from './verifier-toutes.test';
import { testRunesMaxees } from './runes-maxees.test';
import { testRenduRuneSimulee } from './rendu/rune-simulee.test';
import { testProsesSortAuClic, testEffetsActifsInfobulle } from './proses-sort.test';
import { testProseStatsCombat, testProseStatsCombatCarte, testProseStatsCombatPassifMasque } from './prose-stats-combat.test';
import { testRenduStatsCombatDansLaCarte, testRenduStatsCombatSaisie, testRenduStatsCombatSaisieAnglais } from './rendu/stats-combat-saisie.test';
import { testRenduCalculateurEtatDefenseur, testRenduCalculateurResultat, testRenduCalculateurVue } from './rendu/calculateur-degats.test';
import { testRenduCalculateurStabilite, testRenduTelephoneCalculateurStabilite } from './rendu/calculateur-stabilite.test';
import { testRenduOptimizerDonjonPage, testRenduOptimizerDonjonResultat } from './rendu/optimizer-donjon.test';
import { testRenduOptimizerDonjonStabilite, testRenduTelephoneOptimizerDonjonStabilite } from './rendu/optimizer-donjon-stabilite.test';
import { testRenduTableauStats, testRenduTelephoneTableauStats } from './rendu/tableau-stats.test';
import { testRenduCarteDegatsAdversaireFourni, testRenduLignesArtefactsSaisie } from './rendu/carte-degats-hote.test';
import { testBuffsDePassifTable, testBuffsDePassifRappel, testBuffsDePassifEcran } from './buffs-de-passif.test';
import { testCalculPartielTable, testCalculPartielAffichage, testCalculPartielEcran } from './calcul-partiel.test';
import { testCouverturePhrasesDegats } from './phrases-degats.test';
import testArtifactConditionFloor from './artifact-condition-floor.test';
import { testArtefactsFichePoints, testArtefactsFicheConqueteTenacite, testArtefactsFicheCache } from './artifact-fiche.test';
import { testArtefactsFicheDifferentiel } from './artifact-fiche-recherche.test';
import { testArtefactsFicheParamsEcran, testArtefactsFicheParamsCliVerrous, testArtefactsFicheParamsDifferentiel } from './artifact-params-fiche.test';
import testArtifactRelicConditionFloor from './artifact-relic-condition-floor.test';
import testReco, {
  testTrimPartage,
  testDefensesVisees,
  testRechercheMonstre,
  testRechercheMultiple,
  testDecksMontables,
  testFormesJouables,
} from './reco.test';
import testRtaPartage from './rta-partage.test';
import { testInstallerHooks, testInstallationAutomatique } from './installer-hooks.test';
import { testPreCommit } from './pre-commit.test';
import { testCommitMsg } from './commit-msg.test';
import { testRappelDependances } from './rappel-dependances.test';
import { testVerifierCommits } from './verifier-commits.test';
import { testRenvois, testRenvoisFormes } from './renvois.test';
import { testLectureSource } from './lecture-source.test';
import testCouleursCourbes from './courbe-couleurs.test';
import testRechargement from './rechargement.test';
import testCollabPaires from './collab-paires.test';
import testDegats, { testFormesEquivalentes } from './degats.test';
import testAuditDegatsConditionnels from './audit-degats-conditionnels.test';
import { testInventaireEffetsEntreCoups, testEffetsPosablesConnus, testEffetsEntreCoupsRegle, testEffetsEntreCoupsMecaniques } from './degats-effets-entre-coups.test';
import { testCritiqueMoyenneImport, testCritiqueMoyenneEcranEtCli, testCritiqueMoyenneMessageImport } from './critique-moyenne-supprime.test';
import {
  testDegatsTempestFormule,
  testDegatsTempestDeclenchement,
  testDegatsTempestCommeSort,
  testDegatsTempestRecette,
  testDegatsTempestEcran,
} from './degats-tempest.test';
import testDegatsBladeSurge from './degats-blade-surge.test';
import { testDegatsSequencesApi, testDegatsSequencesAuxiliaire, testDegatsFormulesApi, testDegatsPorteesParLaProse } from './degats-valeurs-api.test';
import testDegatsSortsSansAttaque from './degats-sorts-sans-attaque.test';
import { testDegatsCoupsSaisis } from './degats-coups-saisis.test';
import {
  testBornesStrictesDef,
  testResumeConditionDef,
  testGarantieByungchul,
  testGarantieYujiRick,
  testResumeConditionDebuff,
} from './degats-garanties-bornes.test';
import { testVitCiriBirgitta, testTheoniaAtqCible } from './degats-vit-atq-cible.test';
import { testCouvertureGarantiesCritique, testCouvertureBonusCritique, testCouvertureIgnoreDefIdentifiants, testCouvertureVariablesFormule, testCouvertureConditionsSort, testCouvertureStatsCombat, testDegatsPatchNovembre2026 } from './degats-couverture-livraisons.test';
import {
  testBladeSurgeRecette,
  testBladeSurgeEcran,
  testBladeSurgePariteEcranCli,
  testBladeSurgeResumeObjectif,
  testBladeSurgeLigneArtifactSearch,
} from './blade-surge-propagation.test';
import { testRecetteClesIdentifiant } from './recette-cles-identifiant.test';
import { testChargerMonstreParIdentifiant } from './charger-monstre-identifiant.test';
import testBladeDancersIgnoreDef,{ testBladeDancersRecette, testBladeDancersEcranEtCli } from './blade-dancers.test';
import {
  testMecanismesSequenceDeCoups,
  testMecanismesAttaqueDeclenchee,
  testMecanismesIgnoreDefDepuisUnCoup,
  testMecanismesPassifMasqueEtStatsDeCombat,
} from './degats-mecanismes-generiques.test';
import {
  testAttaqueAppeleeApprovisionnement,
  testAttaqueAppeleeCouverture,
  testAttaqueAppeleeEspaceDeCles,
  testAttaqueAppeleeParSortCooperatif,
} from './degats-attaque-appelee.test';
import {
  testAttaquesConjointesRegle,
  testAttaquesConjointesPorte,
  testAttaquesConjointesCalcul,
  testAttaquesConjointesSortLanceParLeMonstre,
  testAttaquesConjointesTotalALaMain,
  testAttaquesConjointesChoixArtefacts,
} from './degats-attaques-conjointes.test';
import {
  testAttaquesConjointesRecetteChamp,
  testAttaquesConjointesRecetteTransitions,
  testAttaquesConjointesRecetteCli,
} from './attaques-conjointes-recette.test';
import testRuneOptim from './rune-optim.test';
import testRuneOptimDifferential from './rune-optim-differential.test';
import testRuneOptimSansBroken from './rune-optim-sans-broken.test';
import { testEfficiencePlafonneeRetenue, testEfficiencePlafonneeDifferentiel, testEfficiencePlafonneeAuDelaDuPlafond, testEfficiencePlafonneeSousSeuil } from './efficience-plafonnee.test';
import testBuildsRapides from './builds-rapides.test';
import testObjectifsCompte, { testObjectifsMonstresCollab, testObjectifsSousSections } from './objectifs-compte.test';
import testFarmObjectifs from './farm-objectifs.test';
import { testRenduBuildsRapides } from './rendu/builds-rapides.test';
import { testRenduObjectifs } from './rendu/objectifs.test';
import testRuneOptimOnStage from './rune-optim-onstage.test';
import testRandomPool from './random-pool.test';
import testDiagnosticHarness, { testDiagnosticHarnessClassementDegatsReels } from './diagnostic-harness.test';
import testDiagnosticProfils from './diagnostic-profils.test';
import testDiagnosticDifferentiel from './diagnostic-differentiel.test';
import testDiagnosticDecouverte from './diagnostic-decouverte.test';
import testRuneOptimScaleMonotonicity from './rune-optim-scale-monotonicity.test';
import {
  testAppariementParallele, testAppariementParalleleWorkers, testAppariementParalleleCoupeWorkers, testAppariementParalleleBranchement, testAppariementParalleleCession,
  testAppariementParalleleProgressionWorkers,
} from './appariement-parallele.test';
import testAppariementRapide, { testAppariementHorloge } from './appariement-rapide.test';
import testValidationRapide from './validation-rapide.test';
import testRuneOptimNearMiss from './rune-optim-near-miss.test';
import testRuneOptimDeadHalfPruning from './rune-optim-dead-half-pruning.test';
import testFilterSlotTopK from './rune-optim-filterslot-topk.test';
import testConstructionRapide from './construction-rapide.test';
import testConstructionColonnes from './construction-colonnes.test';
import testConstructionElagage from './construction-elagage.test';
import testSerieCoordinateur from './serie-coordinateur.test';
import testValidationParRune from './validation-par-rune.test';
import { testFluxCandidatsCompactOrdre, testFluxCandidatsCoupe, testFluxCandidatsCredits, testFluxCandidatsApercuFinal, testFluxCandidatsPageLente, testFluxCandidatsReceptionOrdre, testFluxCandidatsArretApresPlafond,
  testFluxCandidatsRefusRecevoir, testFluxCandidatsRefusSceller, testFluxCandidatsRefusResultat, testFluxCandidatsLanceurCommun } from './flux-candidats.test';
import { testClassementCreditsRelance, testClassementCadenceDifferee, testClassementVueSansAutreMessage, testClassementSelectionVraiWorker, testClassementInstantaneBorne, testClassementMortInactive } from './classement-publication.test';
import { testClassementAuFilDifferentiel, testClassementAuFilTravail } from './classement-au-fil.test';
import { testProfondeurExhaustiveDeroulement, testProfondeurExhaustiveHook, testProfondeurExhaustiveRecette, testProfondeurExhaustiveRegle } from './profondeur-exhaustive.test';
import { testDemiBuildsSurs, testRechercheSansHeuristiquePreFiltrage, testRechercheSansHeuristiqueRegle, testRechercheSansHeuristiqueRetention } from './recherche-sans-heuristique.test';
import { testConstructionTrieeBranchement, testConstructionTrieeBuilds, testConstructionTrieeRegle, testConstructionTrieeRetention, testConstructionTrieeSansMinimum } from './construction-triee.test';
import { testDemiBuildsUtilesCompartiments, testDemiBuildsUtilesEchelle, testDemiBuildsUtilesRecherche, testDemiBuildsUtilesReference } from './demi-builds-utiles.test';
import { testArbreDUnCoup, testDepartageParPlage, testMagasinDepuisBlocs, testMagasinGroupesEtRangs, testScelleLineaire, testTriDesNotesParBase } from './classement-scelle.test';
import { testClassementNotesDeBaseGardees, testClassementNotesAuRepos } from './classement-notes-de-base.test';
import { testClassementTempsMortApresLaFile } from './classement-temps-mort.test';
import { testClassementApercuDifferentiel, testClassementApercuNonFinis, testClassementApercuSecondGeste, testClassementApercuPagePrioritaire,
  testClassementApercuPendantActualisation,
  testClassementApercuTravail } from './classement-apercu.test';
import { testClassementComparerApresValidation } from './classement-comparer.test';
import { testClassementSelectionExhaustiveBorne, testClassementSelectionExhaustiveTransitions, testClassementSelectionExhaustiveDifferee } from './classement-selection-exhaustive.test';
import testRetentionEmboitee from './retention-emboitee.test';
import testPrioriteStatsRetiree from './priorite-stats-retiree.test';
import testOptimizerExclusion from './optimizer-exclusion.test';
import { testListeExemplaires } from './liste-exemplaires.test';
import { testOptimizerCreationNomParDefaut } from './optimizer-list-names.test';
import { testOptimizerCompetencesContenu } from './optimizer-summoner-content.test';
import { testRenduOptimizerRechercheCreation, testRenduTelephoneOptimizerRechercheCreation } from './rendu/optimizer-equipes.test';
import { testRenduOptimizerCreationObligatoire, testRenduTelephoneOptimizerCreationObligatoire,
  testRenduOptimizerContenuInvocateur, testRenduTelephoneOptimizerContenuInvocateur,
  testRenduOptimizerEtatAurasEnLigne, testRenduTelephoneOptimizerEtatAurasEnLigne,
  testRenduOptimizerEnteteEquipeCompact, testRenduTelephoneOptimizerEnteteEquipeCompact,
  testRenduOptimizerDialogueElementVide, testRenduTelephoneOptimizerDialogueElementVide,
  testRenduOptimizerActionsZoneC, testRenduTelephoneOptimizerActionsZoneC } from './rendu/optimizer-retouches.test';
import { testOptimizerContenuInvocateurCompatibilite } from './optimizer-invocateur-compatibilite.test';
import { testRenduOptimizerEquipeImpossibleZeroLibre, testRenduTelephoneOptimizerEquipeImpossibleZeroLibre,
  testRenduOptimizerEquipeImpossibleUnLibre, testRenduTelephoneOptimizerEquipeImpossibleUnLibre,
  testRenduOptimizerEquipeImpossibleDeuxDontUnLie, testRenduTelephoneOptimizerEquipeImpossibleDeuxDontUnLie } from './rendu/optimizer-equipe-impossible.test';
import { testRenduOptimizerRechercheBoxResolu, testRenduTelephoneOptimizerRechercheBoxResolu,
  testRenduOptimizerRechercheDejaMembre, testRenduTelephoneOptimizerRechercheDejaMembre,
  testRenduOptimizerRechercheExemplaireSuivant, testRenduTelephoneOptimizerRechercheExemplaireSuivant,
  testRenduExemplaireNonPossedeEnPlusClavierSouris, testRenduTelephoneExemplaireNonPossedeEnPlusClavierSouris } from './rendu/optimizer-recherche.test';
import { testRenduOptimizerRechercheSourceRta, testRenduTelephoneOptimizerRechercheSourceRta,
  testRenduOptimizerRechercheSourceSiege, testRenduTelephoneOptimizerRechercheSourceSiege,
  testRenduOptimizerRechercheDesambiguise, testRenduTelephoneOptimizerRechercheDesambiguise,
  testRenduOptimizerRechercheCreationSansSource, testRenduTelephoneOptimizerRechercheCreationSansSource,
  testRenduOptimizerRechercheNonPossede, testRenduTelephoneOptimizerRechercheNonPossede,
  testRenduOptimizerRechercheSansListeBox, testRenduTelephoneOptimizerRechercheSansListeBox } from './rendu/optimizer-recherche.test';
import { testRenduOptimizerEditionListe, testRenduTelephoneOptimizerEditionListe } from './rendu/optimizer-equipes.test';
import { testRenduOptimizerCompetencesListe, testRenduTelephoneOptimizerCompetencesListe } from './rendu/optimizer-equipes.test';
import { testOptimizerExemplaireMontage } from './optimizer-exemplaire-montage.test';
import testOptimizerRecipeImportSelection from './optimizer-recipe-import-selection.test';
import testOptimizerDamageTransitions from './optimizer-damage-transitions.test';
import testOptimizerCriteresCaracterisation from './optimizer-criteres-caracterisation.test';
import { testLeaderSkillPaliersCorpus } from './leader-skill-paliers.test';
import { testOptimizerContenuListeCreationEtModification, testOptimizerEquipesHookModificationAvecOrpheline, testOptimizerContenuListeJsonEtAncienStockage, testOptimizerContenuListeSansContenu, verificationsOptimizerContenuListeElements, testOptimizerContenuListeRejetsConserves, testOptimizerContenuListeSuppressionEtSession, testOptimizerContenuListeImportPreserveEtCollisions } from './optimizer-list-content.test';
import { testOptimizerEquipesAjoutEquipeOrphelineNeBloquePasEquipeSaine, verificationsOptimizerEquipesActivite, verificationsOptimizerEquipesCardinalites, testOptimizerEquipesElementsEtLeadPersonnel, testOptimizerEquipesSynchronisationLeadPersonnel, testOptimizerEquipesLeadsNonCalculablesEtHorsListe, testOptimizerEquipesOperationsEtExclusivite, testOptimizerEquipesRetraitEquipeDeDeux, testOptimizerEquipesCreationAvecOrphelines, testOptimizerEquipesBuildsValidesPourMesEquipes } from './optimizer-equipes.test';
import { testOptimizerCriteresPhotos, testOptimizerCriteresBase, testOptimizerCriteresGarde, testOptimizerCritereArtefactsNavigation } from './optimizer-criteres.test';
import { testAurasRecette, testAurasCombatEtExclusive, testAurasArrondiCommunLeadInvocateur, testAurasChoixEffectifReliqueEhp, testAurasPassifEtAdditionnel, testAurasEhpEtConditions, testAurasReliqueFinaleEtDiagnostics, testAurasPariteEcranCliEtCache, testAurasRechercheDifferentielle, testAurasPropresResolution, testAurasPropresCombatEtScore, testAurasPvEffectifsCeilUnique, testPvEffectifsLeadEtInvocateur, testAurasPropresNoteDesCouples, testAurasConditionsPropresFonctions, testAurasConditionsPropresResolution, testAurasConditionsPropresPairBuckets, testAurasCarteEgaleTri, testAurasPariteRegimes } from './auras-modele.test';
import { testAurasEcranBornes, testAurasEcranEcriture, testAurasEcranValidationPartagee, testAurasEcranEcho, testAurasEcranInterrupteur, testAurasEcranRappel, testAurasEcranGuidage } from './auras-ecran.test';
import {
  testRuneOptimAurasCoupesMinimum,
  testRuneOptimAurasCoupesDiagnostics,
  testRuneOptimAurasCoupesRetention,
  testRuneOptimAurasCoupesBladeIntangible,
  testRuneOptimAurasCoupesDifferentiel,
  testRuneOptimAurasCoupesDominance,
} from './rune-optim-auras-coupes.test';
import {
  testDominanceReliqueCasMinimal,
  testDominanceReliqueCouverture,
  testDominanceReliqueRecherche,
  testDominanceReliqueTemoins,
  testDominanceReliqueWorkers,
  testDominanceReliqueDifferentiel,
  testDominanceReliqueDifferentielCible,
} from './rune-optim-dominance-relique.test';
import {
  testDominanceLignesQuatrePorteurs,
  testDominanceLignesJoker,
  testDominanceLignesLibre,
} from './rune-optim-dominance-lignes.test';
import { testDominanceSetsFormables } from './rune-optim-dominance-sets-formables.test';
import testRelicOptim from './relic-optim.test';
import testRelicOracle, { testRelicOracleGroupesEffetUnique, testRelicOracleOptimumParScore } from './relic-oracle.test';
import testRelicSearch from './relic-search.test';
import testReliqueOu from './relique-ou.test';
import testTestConjointExact from './test-conjoint-exact.test';
import testRelicQueue from './relic-queue.test';
import testResolutionRapide, { testResolutionConfirmation, testResolutionRapideNaN } from './resolution-rapide.test';
import testResolutionDominanceReliques from './resolution-dominance-reliques.test';
import testResolutionSpeedTune from './resolution-speed-tune.test';
import testPrecisionParSort from './precision-par-sort.test';
import { testSpeedTuneEquipeLecture, testSpeedTuneEquipeMembres, testSpeedTuneEquipeStockage } from './speed-tune-equipe.test';
import { testSpeedTuneRecetteLecture, testSpeedTuneRecetteCli } from './speed-tune-recette.test';
import { testSpeedTuneMembreAdaptateur, testSpeedTuneMembreLignes, testSpeedTuneMembreEcarts, testSpeedTuneMembreBornesEtDetachement } from './speed-tune-membre.test';
import testMemoCombat from './memo-combat.test';
import testDominanceLecteursCorpus from './dominance-lecteurs-corpus.test';
import testMonotonieDegatsCorpus from './monotonie-degats-corpus.test';
import testPerfRelicOptions from './perf-relic-options.test';
import testRelicDifferentiel from './relic-differentiel.test';
import testRelicUniqueLabel from './relic-unique-label.test';
import testRelicPaliers from './relic-paliers.test';
import testRelicExclusive, { testDepartageReliquePortee, testRelicClassementParMode, testRelicReferenceComparer, testTriParStatSurLaFiche } from './relic-exclusive.test';
import testSetsIntangible from './sets-intangible.test';
import testRuneTri from './rune-tri.test';
import testMonstreTri from './monstre-tri.test';
import testMonstreSections from './monstre-sections.test';
import testMonstreFormes from './monstre-formes.test';
import testCurationFormesJouables from './curation-formes-jouables.test';
import testInventaireCompetences from './inventaire-competences.test';
import testIndexCompetences from './index-competences.test';
import testFiltresBestiaire from './filtres-bestiaire.test';
import testDonneesAuxiliaires, { testDonneesFastPaceGeneration } from './donnees-auxiliaires.test';
import testDegatsAutreForme from './degats-autre-forme.test';
import testContexteDegats from './contexte-degats.test';
import { testCalculateurCombattants, testCalculateurDefenseur, testCalculateurEncaissement, testCalculateurParite, testCalculateurCoupsCorpus,
  testCalculateurBoucliers, testCalculateurAffrontement } from './calculateur-degats.test';
import { testCalculateurVariance, testCalculateurFicheSaisie, testCalculateurFicheStatsEnParties, testCalculateurFicheImport, testCalculateurFicheLignes,
  testCalculateurEtatRelu, testCalculateurEtatTransitions, testCalculateurCalculDeLEtat } from './calculateur-fiche.test';
import { testCalculateurAffichageNombres, testCalculateurAffichageRegles, testCalculateurAffichageEtats, testCalculateurAffichageParts,
  testCalculateurAffichageCoups } from './calculateur-affichage.test';
import { testDonjonDonnees, testDonjonKit, testDonjonCombatRecharges, testDonjonCombatIaParfaite, testDonjonCombatPassifs,
  testDonjonCombatAleatoire } from './donjon-combat.test';
import { testDonjonScenario, testDonjonProbabilites, testDonjonVitesses, testDonjonRecherche, testDonjonRechercheDifferentiel, testDonjonEtat } from './donjon-recherche.test';
import { testDonjonRechercheObjectifs, testDonjonRechercheReliques, testDonjonRechercheConditions, testDonjonRechercheConjointe } from './donjon-equipe.test';
import { testDonjonNiveauxSorts, testDonjonNiveauxEtat } from './donjon-niveaux.test';
import { testReductionsModeleTerme, testReductionsModeleCorpus, testReductionsModeleRecette, testReductionsTable,
  testReductionsProtections, testReductionsPourAllies, testReductionsCorpus, testReductionsLignesArtefact, testReductionsAffrontement,
  testReductionsCoupParCoup, testReductionsIgnorees, testReductionsSurvieIgnoree, testReductionsPassifsNonActives,
  testReductionsCritiqueInterdit, testReductionsCorpusDuTexte } from './reductions-subies.test';
import testDegatsAttaquesAuxiliaires from './degats-attaques-auxiliaires.test';
import testStockage from './stockage.test';
import testMigrationStockage from './migration-stockage.test';
import testBureauProtocole from './bureau-protocole.test';
import testBureauFenetre from './bureau-fenetre.test';
import testBureauMiseAJour from './bureau-mise-a-jour.test';
import testBureauSwex, { testBureauSwexDimension } from './bureau-swex.test';
import { testPluginSwexDimension, testPluginSwexDimensionReel } from './plugin-swex-dimension.test';
import { testBureauSwexDirect } from './bureau-swex-direct.test';
import { testBureauSwexGuilde } from './bureau-swex-guilde.test';
import { testBureauSwexHistorique } from './bureau-swex-historique.test';
import { testHistoriqueRunes } from './historique-runes.test';
import { testCourbeChoix } from './courbe-choix.test';
import { testUiTableauTri } from './ui-tableau.test';
import { testRenduMarqueurDev } from './rendu/marqueur-dev.test';
import { testRenduSiegeCompteRendu, testRenduSiegeFaceAFace, testRenduSiegeEnDirect, testRenduSiegesDiscord, testRenduSiegeStatistiques, testRenduSiegeStatistiquesSite, testRenduTelephoneSiegeStatistiques } from './rendu/siege-statistiques.test';
import { testSiegeCompteRendu } from './siege-compte-rendu.test';
import { testSiegePublie } from './siege-publie.test';
import { testDiscordSiegesIndex, testDiscordSiegesRoutes } from './discord-sieges.test';
import { testDiscordDiffusionCle, testDiscordDiffusionFichiers, testDiscordDiffusionPlafond, testDiscordDiffusionRoute } from './discord-diffusion.test';
import { testDiscordCompteRenduMessages, testDiscordCompteRenduRoutes } from './discord-compte-rendu.test';
import { testDiscordCategories } from './discord-categories.test';
import { testSalonsDiscord } from './salons-discord.test';
import { testRenduAjoutOffenseReco } from './rendu/ajout-offense-reco.test';
import { testSiegeStatistiquesCarte, testSiegeStatistiquesCodes, testSiegeStatistiquesDebuts, testSiegeStatistiquesDirect, testSiegeStatistiquesEnDirect, testSiegeStatistiquesReconstitue, testSiegeStatistiquesParticipation, testSiegeStatistiquesFiltres, testSiegeStatistiquesEnsemble, testSiegeStatistiquesCumul, testSiegeStatistiquesDefensesCombats, testSiegeStatistiquesTableaux, testSiegeStatistiquesJournaux, testSiegeStatistiquesPlusieurs, testSiegeStatistiquesTroisGuildes, testSiegeStatistiquesMembre, testSiegeStatistiquesAnciensMembres, testSiegeStatistiquesWrGlissant, testSiegeStatistiquesFaceAFace } from './siege-statistiques.test';
import { testCompteDirect } from './compte-direct.test';
import {
  testPluginSwexArchive,
  testPluginSwexEquipes,
  testPluginSwexEtat,
  testPluginSwexGuilde,
  testPluginSwexLive,
  testPluginSwexPaquet,
} from './plugin-swex.test';
import testBureauSession from './bureau-session.test';
import testBureauCoeurs from './bureau-coeurs.test';
import testPlafondBuilds from './plafond-builds.test';
import testBureauLancement from './bureau-lancement.test';
import testBureauDiscord from './bureau-discord.test';
import testMobile from './mobile.test';
import testDiscordMobile from './discord-mobile.test';
import testMiseAJourMobile from './mise-a-jour-mobile.test';
import testSession from './session.test';
import { testAllerRetourSession, testChargementSession, testMessageEchecChargement, testRestaurerOptimizer } from './chargement-session.test';
import { testOptimizerPointAllerRetourComplet, testOptimizerPointMemoireMemeGeste, testOptimizerPointLectureDefensive, testOptimizerPointSessionRelue,
  testOptimizerPointRepriseRattachement, testOptimizerPointRepriseCompteVide, testOptimizerPointSuppressionConservation,
  testOptimizerPointSessionIllisibleConserve } from './optimizer-backup.test';
import { testOptimizerReliqueValideeMemorisee, testOptimizerReliqueValideePoint } from './optimizer-relique-validee.test';
import testVitesse from './vitesse.test';
import testSiegeStatut from './siege-statut.test';
import testSortsSpeedTune from './sorts-speed-tune.test';
import testSiegePastille from './siege-pastille.test';
import testSiegeSlotSuivant from './siege-slot-suivant.test';
import testRecoDefenses from './reco-defenses.test';
import testRecoFiabilite from './reco-fiabilite.test';
import testRecoOrdre from './reco-ordre.test';
import { testRecosMasquees } from './recos-masquees.test';
import testRecoRunage from './reco-runage.test';
import { testCaptureCounter } from './capture-counter.test';
import { testRecoCounterEquipe, testRecoDefensesDesRecos } from './reco-counter.test';
import { testAjoutOffenseRecoCombat, testAjoutOffenseRecoEquipe } from './ajout-offense-reco.test';
import { testRecoModifies } from './reco-modifies.test';
import { testRenduRecosModifies } from './rendu/recos-modifies.test';
import { testRenduRecosRunage } from './rendu/recos-runage.test';
import { testRenduRecosMasquees } from './rendu/recos-masquees.test';
import { testRecoFusionCorrespondance, testRecoFusionDecks, testRecoFusionChef, testRecoFusionImport, testRecoFusionSource } from './reco-fusion.test';
import { testRenduRecoFusionChoix, testRenduRecoFusionStockage } from './rendu/reco-fusion.test';
import { testApercuDeuxLignesRecherche, testApercuDeuxLignesBorne, testApercuDeuxLignesNonMonotone, testApercuDeuxLignesFinQuiGrandit, testApercuDeuxLignesRangees } from './apercu-deux-lignes.test';
import { testRenduRecosConflit } from './rendu/recos-conflit.test';
import { testRenduRecosBandeauSalon } from './rendu/recos-bandeau-salon.test';
import { testRenduExportSuivi } from './rendu/export-suivi.test';
import { testSuiviExportEquipes, testSuiviExportRta } from './suivi-export.test';
import { testRenduRecosApercuCentainesDeDecks } from './rendu/apercu-recos.test';
import { testPagesRecos, testPagesRecosDeckVise } from './pages-recos.test';
import { testDiscordDroits, testDiscordSession, testDiscordRecoSalon, testDiscordContributeursFormat, testDiscordRouteurConnexion,
  testDiscordRouteurBureau, testDiscordRouteurSources, testDiscordRouteurSalonEtPublication, testDiscordRouteurToutEtLimites } from './discord-service.test';
import { testCaptureImage, testCapturePortraits, testCaptureChiffres, testCaptureEcran, testCaptureSansVit, testCapturesReelles, testSpeedtuneAnalyse,
  testSpeedtuneChoixSorts, testSpeedtuneEtat, testSpeedtuneEmojis, testSpeedtuneInteractions, testSpeedtuneSansVit } from './speedtune-capture.test';
import { testRecoDiscordEtat, testRecoDiscordRecevoir, testRecoDiscordSynchro, testRecoDiscordPublication, testRecoDiscordFusion,
  testRecoDiscordFavorisEtStockage } from './reco-discord.test';
import { testRenduRecoDiscordStockage } from './rendu/reco-discord-stockage.test';
import { testProvenancesRecos, testClientDiscord } from './provenances-recos.test';
import { testRenduRecosDiscordPage, testRenduRecosDiscordComposants } from './rendu/recos-discord.test';
import { testRenduRecosPublierDansFormats } from './rendu/recos-publier-formats.test';
import testSiegePartage from './siege-partage.test';
import testMarque from './marque.test';
import testSpeedTune, { testSpeedTuneDeck, testSpeedTuneChaine, testSpeedTuneKit, testSpeedTuneResetAtb, testSpeedTuneSequence, testSpeedTuneReference, testSpeedTunePassif, testSpeedTuneAuto, testSpeedTuneModele, testSpeedTuneCiblesMultiples, testSpeedTuneCibleDuJeu, testSpeedTuneAllieATort } from './speed-tune.test';
import { testRenduSiegeDefense, testRenduSiegeOffense, testRenduSiegeEnTete, testRenduSiegeEdition, testRenduSiegeArtefactsDimension } from './rendu/siege.test';
import { testRenduUiBouton, testRenduUiEtats, testRenduUiMenu, testRenduUiSelecteurMultiple, testRenduUiNotification, testRenduUiOnglets, testRenduPalette } from './rendu/ui.test';
import { testRenduUiSelecteurTab, testRenduTelephoneUiSelecteurListe, testRenduUiSelecteurEtiquete, testRenduTelephoneUiSelecteurEtiquete, testRenduUiFlottantBoiteQuiDefile, testRenduUiSegmentedDeuxLignes, testRenduUiModaleClicACote, testRenduTelephoneUiModaleClicACote, testRenduUiZoneImbriquee } from './rendu/ui-flottants.test';
import { testPalette } from './palette.test';
import { testLangueResolution, testLangueDictionnaires, testLangueFormats, testLangueReglage, testLangueTexteEnDur } from './langue.test';
import { testRenduLangueReglage, testRenduLangueParametres, testRenduLangueApp, testRenduLangueFicheRune, testRenduLanguePagesPubliques, testRenduMecaniquesLangues, testRenduLangueRtaSiege, testRenduLangueCompte, testRenduLangueOptimizer, testRenduLangueOptimizerResultats, testRenduLangueSpeedTuning, testRenduLangueFusionRecos, testRenduLangueDegatsReels, testRenduLanguePhrasesDegats, testRenduLangueBureauControles } from './rendu/langue.test';
import { testLexiqueJeuCouverture, testLexiqueJeuLibelles } from './lexique-jeu.test';
import { testRenduAppRoutes, testRenduAppNavigation, testRenduAppMobile, testRenduAppFil, testRenduAppLiensMorts, testRenduAppRunesDimension } from './rendu/app.test';
import { testRenduTelephoneOnglets } from './rendu/onglets-telephone.test';
import { testEcranPartageMediaQueryVolet, testEcranPartageMemePage, testRenduEcranPartageApp,
  testRenduEcranPartageBarre, testRenduEcranPartageBouton, testRenduEcranPartageSelecteur,
  testRenduEcranPartageSeparateur, testRenduEcranPartageVolet } from './rendu/ecran-partage.test';
import { testRenduAccueil, testRenduAccueilBureau, testRenduAccueilDiscord, testRenduAccueilEspace, testRenduAccueilExemples } from './rendu/accueil.test';
import { testDemoAccueil } from './demo-accueil.test';
import { testRenduTelecharger } from './rendu/telecharger.test';
import {
  testBotDiscordCaptures, testRenduBotDiscordAnglais, testRenduBotDiscordCommandes, testRenduBotDiscordDepuisRecos,
  testRenduBotDiscordInstallation, testRenduBotDiscordOnglets, testRenduBotDiscordRecommandations,
} from './rendu/bot-discord.test';
import { testRenduSwExporter, testRenduSwExporterBureau } from './rendu/sw-exporter.test';
import { testRenduCompteDirect } from './rendu/compte-direct.test';
import { testRenduNotifPlugin } from './rendu/notif-plugin.test';
import { testRenduBureauTextes } from './rendu/bureau-textes.test';
import { testRenduMobileTextes } from './rendu/mobile-textes.test';
import { testThemesBlocs, testThemesContrastes, testThemeClairReglage } from './themes.test';
import { testRenduBureauCoeursRecherche } from './rendu/recherche-coeurs.test';
import { testRenduBarreSession } from './rendu/barre-session.test';
import { testParametresSections, testRenduParametresSections } from './rendu/parametres-sections.test';
import { testRenduChangementCompte } from './rendu/changement-compte.test';
import { testRenduComparaisonHistorique } from './rendu/comparaison-historique.test';
import { testRenduIcones } from './rendu/icones.test';
import { testRenduAttaqueConjointeEcran } from './rendu/attaque-conjointe-ecran.test';
import { testRenduSaisieAdversaire, testRenduSaisieAdversaireAnglais, testSaisieAdversaireBranchement } from './rendu/saisie-adversaire.test';
import { testSaisieAdversaireCalcul, testSaisieAdversaireRecette } from './saisie-adversaire.test';
import { testRenduEffetsEntreCoupsEcran, testRenduEffetsEntreCoupsAnglais } from './rendu/effets-entre-coups-ecran.test';
import { testRenduRecosPage, testRenduRecosEnTete, testRenduRecosLigneDeckReduite, testRenduRecosDefensesDeLaLigne, testRenduRecosDeploiement, testRenduRecosEdition, testRenduRecosVueDefense, testRenduRecosFiabilite, testRenduRecosGrosLot, testRenduRecosTicks, testRenduRecosAnnulerEdition, testRenduRecosStatsEnTotal, testRenduRecosOrdre } from './rendu/recos.test';
import testAnnulerEdition from './annuler-edition.test';
import { testRenduRunesResume, testRenduRunesListe, testRenduRunesCourbes, testRenduRunesComparaison, testRenduRunesOptimisation, testRenduRunesOptimisationPalierEtExclusion, testRenduRunesPlanGemmesMemeGain, testRenduRunesGainAvecReserve, testRenduRunesPlanGainAvecReserve, testRenduRunesFenetreExclues, testRenduRunesAVenir, testRenduRunesFiltresLigne, testRenduRunesTriOnglets, testRenduRunesResumeSouris, testRenduRunesListeSouris, testRenduRunesVuesSouris } from './rendu/runes.test';
import { testRenduCompteMonstres, testRenduCompteArtefactsResume, testRenduCompteArtefactsListe, testRenduCompteArtefactsTop, testRenduCompteSouris, testRenduCompteEffacerFiltres } from './rendu/compte.test';
import { testRenduSpeedTuneVide, testRenduSpeedTuneRta, testRenduSpeedTuneCamps, testRenduSpeedTuneAnalyse, testRenduSpeedTuneAppliquer, testRenduSpeedTuneExportArene } from './rendu/speed-tune.test';
import { testRenduOptimizerVide, testRenduOptimizerMonstre, testRenduOptimizerReglages, testRenduTelephoneOptimizer, testRenduOptimizerPrecisionParSort } from './rendu/optimizer.test';
import { testRenduOptimizerGabaritsComposants, testRenduOptimizerGabaritsVue, testRenduOptimizerGabaritsAdresse } from './rendu/optimizer-gabarits.test';
import { testRenduOptimizerGabaritsColonnes, testRenduOptimizerGabaritsDroite, testRenduOptimizerPageBureauDroite } from './rendu/optimizer-gabarits-droite.test';
import { testRenduSpeedTuneEncart } from './rendu/speed-tune-encart.test';
import { testRenduOptimizerGabaritsGestes, testRenduOptimizerGabaritsLargeurs } from './rendu/optimizer-gabarits-navigateur.test';
import { testRenduOptimizerCarteResultatBureau, testRenduOptimizerCarteResultatTelephone, testRenduOptimizerCarteResultatTablette, testRenduOptimizerCarteEpingle } from './rendu/optimizer-carte-resultat-navigateur.test';
import { testRenduOptimizerComparerValidationBureau, testRenduOptimizerComparerValidationTelephone,
  testRenduOptimizerComparerValidationReliqueBureau, testRenduOptimizerComparerValidationReliqueTelephone } from './rendu/optimizer-comparer-validation.test';
import { testRenduOptimizerNonRelanceBureau, testRenduOptimizerNonRelanceTelephone, testRenduOptimizerPageInterrompueBureau, testRenduOptimizerPageInterrompueTelephone } from './rendu/optimizer-non-relance.test';
import { testRenduOptimizerReglagesAvancesContenu, testRenduOptimizerProfondeurExhaustive, testRenduOptimizerListeDeTravail, testRenduOptimizerResultatsEntete,
  testRenduOptimizerResultatsCartes, testRenduOptimizerLigneFile } from './rendu/optimizer-ecran.test';
import { testRenduOptimizerEcranReglagesAvances, testRenduTelephoneOptimizerEcranReglagesAvances, testRenduOptimizerEcranGuidage,
  testRenduTelephoneOptimizerEcranGuidage, testRenduOptimizerEcranRappel, testRenduTelephoneOptimizerEcranRappel,
  testRenduOptimizerEcranListes, testRenduTelephoneOptimizerEcranListes, testRenduOptimizerEcranMessageImport,
  testRenduOptimizerEcranResultats } from './rendu/optimizer-ecran-navigateur.test';
import { testRenduMemoireOptimizerSelection, testRenduMemoireOptimizerIdentiteEnregistree, testRenduMemoireOptimizerSansMemoire, testRenduMemoireOptimizerListes,
  testRenduMemoireOptimizerRetrait, testRenduMemoireOptimizerInclusion, testRenduMemoireOptimizerHorsListe,
  testRenduMemoireOptimizerIdentite, testRenduMemoireOptimizerRecette, testRenduMemoireOptimizerNavigation, testRenduTelephoneMemoireOptimizer,
  testRenduMemoireOptimizerSaisies, testRenduMemoireOptimizerAutomatismes, testRenduMemoireOptimizerRappelAurasDestination,
  testRenduTelephoneMemoireOptimizerRappelAurasDestination, testRenduMemoireOptimizerZoneC, testRenduTelephoneMemoireOptimizerZoneC,
  testRenduMemoireOptimizerListeInactive, testRenduMemoireOptimizerRecetteSansSelection, testRenduMemoireOptimizerGlobauxAvantRestauration,
  testRenduMemoireOptimizerSourceRta, testRenduMemoireOptimizerSourceSiege, testRenduMemoireOptimizerClicAjouter,
  testRenduMemoireOptimizerClicValiderFiche, testRenduMemoireOptimizerClicValiderInclut,
  testRenduTelephoneMemoireOptimizerClicAjouter, testRenduTelephoneMemoireOptimizerClicValiderFiche,
  testRenduRattachementOptimizer, testRenduTelephoneRattachementOptimizer, testRenduRattachementOptimizerDemonte,
  testRenduFiltresResultatsMemoire, testRenduFiltresResultatsCarteContexte, testRenduFiltresResultatsCartes,
  testRenduTelephoneFiltresResultatsCartes, testFiltresBranchementApp, testFiltresBranchementAppTelephone,
  testRenduFiltresResultatsMesure } from './rendu/optimizer-memoire.test';
import { testRenduBestiaire, testRenduFiltresAvances, testRenduFicheFormes, testRenduMecaniques, testRenduNouveautes, testRenduParametres, testRenduBientot } from './rendu/ressources.test';
import { testAlignementVersion } from './alignement-version.test';
import { testJournalAligne } from './journal-langues.test';
import { testPartageLangues } from './partage-langues.test';
import { testRenduTelephoneAccueil, testRenduTelephoneRta, testRenduTelephoneRtaAmi, testRenduTelephoneRtaFiltre } from './rendu/telephone-accueil-rta.test';
import { testRenduTelephoneSiege, testRenduTelephoneRecos } from './rendu/telephone-siege.test';
import { testRenduTelephoneMonstres, testRenduTelephoneArtefacts, testRenduTelephoneRunes } from './rendu/telephone-compte.test';
import { testRenduTelephoneOutilsRessources } from './rendu/telephone-outils-ressources.test';
import { testRenduRtaPrepa, testRenduRtaMenu, testRenduRtaVide, testRenduRtaSauvegarde, testRenduRtaAmi, testRenduRtaIndicateur } from './rendu/rta.test';
import { testIndicateurSauvegarde } from './indicateur-sauvegarde.test';
import { testRestauration } from './restauration.test';
import testSkillAdapters from './skill-adapters.test';
import { testSelectionFichiersInventaire, testSelectionFichiersChargeur, testSelectionFichiersCasReels, testSelectionFichiersTailwind, testSelectionFichiersGit } from './selection.test';
import { testExecutionProuveeCas, testExecutionProuveeEmplacement, testExecutionProuveePointEntree, testExecutionTasDeLaSuite } from './execution.test';

// Chaque vérification sous son NOM, dans l'ordre d'exécution.
//
// ⚠️ L'ORDRE compte un peu (voir plus haut) : `persistance` reste en dernier.
//
// Ce registre permet de ne lancer QUE ce qu'on touche :
//     node tests/run.mjs speed-tune       (tout ce dont le nom contient « speedtune »)
//     node tests/run.mjs rune-optim vitesse
//     node tests/run.mjs --depuis main     (ce que touchent les fichiers modifiés : tests/selection.ts)
// Sans argument, tout tourne — c'est ce que fait `npm test`, que la CI passe sur
// chaque pull request ; en local, seulement sur demande (voir AGENTS.md).
const VERIFICATIONS: [string, () => void | Promise<void>][] = [
  ['testRenduOptimizerCreationObligatoire', testRenduOptimizerCreationObligatoire],
  ['testRenduOptimizerEquipeImpossibleZeroLibre', testRenduOptimizerEquipeImpossibleZeroLibre],
  ['testRenduTelephoneOptimizerEquipeImpossibleZeroLibre', testRenduTelephoneOptimizerEquipeImpossibleZeroLibre],
  ['testRenduOptimizerEquipeImpossibleUnLibre', testRenduOptimizerEquipeImpossibleUnLibre],
  ['testRenduTelephoneOptimizerEquipeImpossibleUnLibre', testRenduTelephoneOptimizerEquipeImpossibleUnLibre],
  ['testRenduOptimizerEquipeImpossibleDeuxDontUnLie', testRenduOptimizerEquipeImpossibleDeuxDontUnLie],
  ['testRenduTelephoneOptimizerEquipeImpossibleDeuxDontUnLie', testRenduTelephoneOptimizerEquipeImpossibleDeuxDontUnLie],
  ['testRenduOptimizerActionsZoneC', testRenduOptimizerActionsZoneC],
  ['testRenduTelephoneOptimizerActionsZoneC', testRenduTelephoneOptimizerActionsZoneC],
  ['testRenduOptimizerDialogueElementVide', testRenduOptimizerDialogueElementVide],
  ['testRenduTelephoneOptimizerDialogueElementVide', testRenduTelephoneOptimizerDialogueElementVide],
  ['testRenduOptimizerEnteteEquipeCompact', testRenduOptimizerEnteteEquipeCompact],
  ['testRenduTelephoneOptimizerEnteteEquipeCompact', testRenduTelephoneOptimizerEnteteEquipeCompact],
  ['testRenduOptimizerEtatAurasEnLigne', testRenduOptimizerEtatAurasEnLigne],
  ['testRenduTelephoneOptimizerEtatAurasEnLigne', testRenduTelephoneOptimizerEtatAurasEnLigne],
  ['testOptimizerContenuInvocateurCompatibilite', testOptimizerContenuInvocateurCompatibilite],
  ['testRenduOptimizerContenuInvocateur', testRenduOptimizerContenuInvocateur],
  ['testRenduTelephoneOptimizerContenuInvocateur', testRenduTelephoneOptimizerContenuInvocateur],
  ['testRenduTelephoneOptimizerCreationObligatoire', testRenduTelephoneOptimizerCreationObligatoire],
  ['testRenduOptimizerRechercheSourceRta', testRenduOptimizerRechercheSourceRta],
  ['testRenduTelephoneOptimizerRechercheSourceRta', testRenduTelephoneOptimizerRechercheSourceRta],
  ['testRenduOptimizerRechercheSourceSiege', testRenduOptimizerRechercheSourceSiege],
  ['testRenduTelephoneOptimizerRechercheSourceSiege', testRenduTelephoneOptimizerRechercheSourceSiege],
  ['testRenduOptimizerRechercheDesambiguise', testRenduOptimizerRechercheDesambiguise],
  ['testRenduTelephoneOptimizerRechercheDesambiguise', testRenduTelephoneOptimizerRechercheDesambiguise],
  ['testRenduOptimizerRechercheCreationSansSource', testRenduOptimizerRechercheCreationSansSource],
  ['testRenduTelephoneOptimizerRechercheCreationSansSource', testRenduTelephoneOptimizerRechercheCreationSansSource],
  ['testRenduOptimizerRechercheNonPossede', testRenduOptimizerRechercheNonPossede],
  ['testRenduTelephoneOptimizerRechercheNonPossede', testRenduTelephoneOptimizerRechercheNonPossede],
  ['testRenduOptimizerRechercheSansListeBox', testRenduOptimizerRechercheSansListeBox],
  ['testRenduTelephoneOptimizerRechercheSansListeBox', testRenduTelephoneOptimizerRechercheSansListeBox],
  ['testRenduOptimizerRechercheBoxResolu', testRenduOptimizerRechercheBoxResolu],
  ['testRenduTelephoneOptimizerRechercheBoxResolu', testRenduTelephoneOptimizerRechercheBoxResolu],
  ['testRenduOptimizerRechercheDejaMembre', testRenduOptimizerRechercheDejaMembre],
  ['testRenduTelephoneOptimizerRechercheDejaMembre', testRenduTelephoneOptimizerRechercheDejaMembre],
  ['testRenduOptimizerRechercheExemplaireSuivant', testRenduOptimizerRechercheExemplaireSuivant],
  ['testRenduExemplaireNonPossedeEnPlusClavierSouris', testRenduExemplaireNonPossedeEnPlusClavierSouris],
  ['testRenduTelephoneExemplaireNonPossedeEnPlusClavierSouris', testRenduTelephoneExemplaireNonPossedeEnPlusClavierSouris],
  ['testRenduExemplaireBuildOrigineEquipementOptimise', testRenduExemplaireBuildOrigineEquipementOptimise],
  ['testRenduTelephoneExemplaireBuildOrigineEquipementOptimise', testRenduTelephoneExemplaireBuildOrigineEquipementOptimise],
  ['testRenduExemplaireComparerFicheBuildOrigine', testRenduExemplaireComparerFicheBuildOrigine],
  ['testRenduTelephoneExemplaireComparerFicheBuildOrigine', testRenduTelephoneExemplaireComparerFicheBuildOrigine],
  ['testRenduExemplaireValidationDepuisBuildOrigine', testRenduExemplaireValidationDepuisBuildOrigine],
  ['testRenduTelephoneExemplaireValidationDepuisBuildOrigine', testRenduTelephoneExemplaireValidationDepuisBuildOrigine],
  ['testRenduTelephoneOptimizerRechercheExemplaireSuivant', testRenduTelephoneOptimizerRechercheExemplaireSuivant],
  ['testOptimizerCompetencesContenu', testOptimizerCompetencesContenu],
  ['testRenduOptimizerRechercheCreation', testRenduOptimizerRechercheCreation],
  ['testRenduTelephoneOptimizerRechercheCreation', testRenduTelephoneOptimizerRechercheCreation],
  ['testRenduOptimizerEditionListe', testRenduOptimizerEditionListe],
  ['testRenduTelephoneOptimizerEditionListe', testRenduTelephoneOptimizerEditionListe],
  ['testRenduOptimizerCompetencesListe', testRenduOptimizerCompetencesListe],
  ['testRenduTelephoneOptimizerCompetencesListe', testRenduTelephoneOptimizerCompetencesListe],
  ['testRenduMemoireOptimizerSelection', testRenduMemoireOptimizerSelection],
  ['testRenduMemoireOptimizerIdentiteEnregistree', testRenduMemoireOptimizerIdentiteEnregistree],
  ['testRenduRattachementOptimizer', testRenduRattachementOptimizer],
  ['testRenduTelephoneRattachementOptimizer', testRenduTelephoneRattachementOptimizer],
  ['testRenduRattachementOptimizerDemonte', testRenduRattachementOptimizerDemonte],
  ['testRenduMemoireOptimizerSansMemoire', testRenduMemoireOptimizerSansMemoire],
  ['testRenduMemoireOptimizerListes', testRenduMemoireOptimizerListes],
  ['testRenduMemoireOptimizerRetrait', testRenduMemoireOptimizerRetrait],
  ['testRenduMemoireOptimizerInclusion', testRenduMemoireOptimizerInclusion],
  ['testRenduMemoireOptimizerHorsListe', testRenduMemoireOptimizerHorsListe],
  ['testRenduMemoireOptimizerIdentite', testRenduMemoireOptimizerIdentite],
  ['testRenduMemoireOptimizerRecette', testRenduMemoireOptimizerRecette],
  ['testRenduMemoireOptimizerNavigation', testRenduMemoireOptimizerNavigation],
  ['testRenduTelephoneMemoireOptimizer', testRenduTelephoneMemoireOptimizer],
  ['testRenduMemoireOptimizerSaisies', testRenduMemoireOptimizerSaisies],
  ['testRenduMemoireOptimizerAutomatismes', testRenduMemoireOptimizerAutomatismes],
  ['testRenduMemoireOptimizerRappelAurasDestination', testRenduMemoireOptimizerRappelAurasDestination],
  ['testRenduTelephoneMemoireOptimizerRappelAurasDestination', testRenduTelephoneMemoireOptimizerRappelAurasDestination],
  ['testRenduMemoireOptimizerZoneC', testRenduMemoireOptimizerZoneC],
  ['testRenduTelephoneMemoireOptimizerZoneC', testRenduTelephoneMemoireOptimizerZoneC],
  ['testRenduMemoireOptimizerListeInactive', testRenduMemoireOptimizerListeInactive],
  ['testRenduMemoireOptimizerRecetteSansSelection', testRenduMemoireOptimizerRecetteSansSelection],
  ['testRenduMemoireOptimizerGlobauxAvantRestauration', testRenduMemoireOptimizerGlobauxAvantRestauration],
  ['testRenduMemoireOptimizerSourceRta', testRenduMemoireOptimizerSourceRta],
  ['testRenduMemoireOptimizerSourceSiege', testRenduMemoireOptimizerSourceSiege],
  ['testRenduFiltresResultatsMemoire', testRenduFiltresResultatsMemoire],
  ['testRenduFiltresResultatsCarteContexte', testRenduFiltresResultatsCarteContexte],
  ['testRenduFiltresResultatsCartes', testRenduFiltresResultatsCartes],
  ['testRenduTelephoneFiltresResultatsCartes', testRenduTelephoneFiltresResultatsCartes],
  ['testFiltresBranchementApp', testFiltresBranchementApp],
  ['testFiltresBranchementAppTelephone', testFiltresBranchementAppTelephone],
  ['testRenduFiltresResultatsMesure', testRenduFiltresResultatsMesure],
  ['testRenduMemoireOptimizerClicAjouter', testRenduMemoireOptimizerClicAjouter],
  ['testRenduMemoireOptimizerClicValiderFiche', testRenduMemoireOptimizerClicValiderFiche],
  ['testRenduMemoireOptimizerClicValiderInclut', testRenduMemoireOptimizerClicValiderInclut],
  ['testRenduTelephoneMemoireOptimizerClicAjouter', testRenduTelephoneMemoireOptimizerClicAjouter],
  ['testRenduTelephoneMemoireOptimizerClicValiderFiche', testRenduTelephoneMemoireOptimizerClicValiderFiche],
  ['testVitesse', testVitesse],
  ['testSpeedTune', testSpeedTune],
  ['testSpeedTuneDeck', testSpeedTuneDeck],
  ['testSpeedTuneChaine', testSpeedTuneChaine],
  ['testSpeedTuneKit', testSpeedTuneKit],
  ['testSpeedTuneResetAtb', testSpeedTuneResetAtb],
  ['testSpeedTuneSequence', testSpeedTuneSequence],
  ['testSpeedTuneReference', testSpeedTuneReference],
  ['testSpeedTunePassif', testSpeedTunePassif],
  ['testSpeedTuneAuto', testSpeedTuneAuto],
  ['testSpeedTuneModele', testSpeedTuneModele],
  ['testSpeedTuneCiblesMultiples', testSpeedTuneCiblesMultiples],
  ['testSpeedTuneCibleDuJeu', testSpeedTuneCibleDuJeu],
  ['testSpeedTuneAllieATort', testSpeedTuneAllieATort],
  ['testSiegeStatut', testSiegeStatut],
  ['testSortsSpeedTune', testSortsSpeedTune],
  ['testSiegePastille', testSiegePastille],
  ['testSiegeSlotSuivant', testSiegeSlotSuivant],
  ['testRecoDefenses', testRecoDefenses],
  ['testRecoFiabilite', testRecoFiabilite],
  ['testRecoOrdre', testRecoOrdre],
  ['testRecosMasquees', testRecosMasquees],
  ['testRecoRunage', testRecoRunage],
  ['testRenduRecosOrdre', testRenduRecosOrdre],
  ['testRecoCounterEquipe', testRecoCounterEquipe],
  ['testRecoDefensesDesRecos', testRecoDefensesDesRecos],
  ['testAjoutOffenseRecoCombat', testAjoutOffenseRecoCombat],
  ['testAjoutOffenseRecoEquipe', testAjoutOffenseRecoEquipe],
  ['testRecoModifies', testRecoModifies],
  ['testDiscordDroits', testDiscordDroits],
  ['testDiscordSession', testDiscordSession],
  ['testDiscordRecoSalon', testDiscordRecoSalon],
  ['testDiscordContributeursFormat', testDiscordContributeursFormat],
  ['testDiscordRouteurConnexion', testDiscordRouteurConnexion],
  ['testDiscordRouteurBureau', testDiscordRouteurBureau],
  ['testDiscordRouteurSources', testDiscordRouteurSources],
  ['testDiscordRouteurSalonEtPublication', testDiscordRouteurSalonEtPublication],
  ['testDiscordCompteRenduMessages', testDiscordCompteRenduMessages],
  ['testDiscordCompteRenduRoutes', testDiscordCompteRenduRoutes],
  ['testDiscordCategories', testDiscordCategories],
  ['testSalonsDiscord', testSalonsDiscord],
  ['testDiscordRouteurToutEtLimites', testDiscordRouteurToutEtLimites],
  ['testCaptureImage', testCaptureImage],
  ['testCapturePortraits', testCapturePortraits],
  ['testCaptureChiffres', testCaptureChiffres],
  ['testCaptureEcran', testCaptureEcran],
  ['testCaptureSansVit', testCaptureSansVit],
  ['testCaptureCounter', testCaptureCounter],
  ['testCapturesReelles', testCapturesReelles],
  ['testSpeedtuneAnalyse', testSpeedtuneAnalyse],
  ['testSpeedtuneChoixSorts', testSpeedtuneChoixSorts],
  ['testSpeedtuneEtat', testSpeedtuneEtat],
  ['testSpeedtuneEmojis', testSpeedtuneEmojis],
  ['testSpeedtuneInteractions', testSpeedtuneInteractions],
  ['testSpeedtuneSansVit', testSpeedtuneSansVit],
  ['testRecoDiscordEtat', testRecoDiscordEtat],
  ['testRecoDiscordRecevoir', testRecoDiscordRecevoir],
  ['testRecoDiscordSynchro', testRecoDiscordSynchro],
  ['testRecoDiscordPublication', testRecoDiscordPublication],
  ['testRecoDiscordFusion', testRecoDiscordFusion],
  ['testRecoDiscordFavorisEtStockage', testRecoDiscordFavorisEtStockage],
  ['testRenduRecoDiscordStockage', testRenduRecoDiscordStockage],
  ['testProvenancesRecos', testProvenancesRecos],
  ['testClientDiscord', testClientDiscord],
  ['testRenduRecosDiscordPage', testRenduRecosDiscordPage],
  ['testRenduRecosDiscordComposants', testRenduRecosDiscordComposants],
  ['testRenduRecosPublierDansFormats', testRenduRecosPublierDansFormats],
  ['testRecoFusionCorrespondance', testRecoFusionCorrespondance],
  ['testRecoFusionDecks', testRecoFusionDecks],
  ['testRecoFusionChef', testRecoFusionChef],
  ['testRecoFusionImport', testRecoFusionImport],
  ['testRecoFusionSource', testRecoFusionSource],
  ['testRenduRecoFusionChoix', testRenduRecoFusionChoix],
  ['testRenduRecoFusionStockage', testRenduRecoFusionStockage],
  ['testApercuDeuxLignesRecherche', testApercuDeuxLignesRecherche],
  ['testApercuDeuxLignesBorne', testApercuDeuxLignesBorne],
  ['testApercuDeuxLignesNonMonotone', testApercuDeuxLignesNonMonotone],
  ['testApercuDeuxLignesFinQuiGrandit', testApercuDeuxLignesFinQuiGrandit],
  ['testApercuDeuxLignesRangees', testApercuDeuxLignesRangees],
  ['testRenduRecosApercuCentainesDeDecks', testRenduRecosApercuCentainesDeDecks],
  ['testRenduRecosConflit', testRenduRecosConflit],
  ['testRenduRecosBandeauSalon', testRenduRecosBandeauSalon],
  ['testSuiviExportRta', testSuiviExportRta],
  ['testRenduExportSuivi', testRenduExportSuivi],
  ['testSuiviExportEquipes', testSuiviExportEquipes],
  ['testPagesRecos', testPagesRecos],
  ['testPagesRecosDeckVise', testPagesRecosDeckVise],
  ['testSiegePartage', testSiegePartage],
  ['testMarque', testMarque],
  ['testRenduSiegeDefense', testRenduSiegeDefense],
  ['testRenduSiegeOffense', testRenduSiegeOffense],
  ['testRenduSiegeEnTete', testRenduSiegeEnTete],
  ['testRenduSiegeEdition', testRenduSiegeEdition],
  ['testRenduSiegeArtefactsDimension', testRenduSiegeArtefactsDimension],
  ['testRenduRecosPage', testRenduRecosPage],
  ['testRenduRecosModifies', testRenduRecosModifies],
  ['testRenduRecosRunage', testRenduRecosRunage],
  ['testRenduRecosMasquees', testRenduRecosMasquees],
  ['testRenduRecosEnTete', testRenduRecosEnTete],
  ['testRenduRecosLigneDeckReduite', testRenduRecosLigneDeckReduite],
  ['testRenduRecosDefensesDeLaLigne', testRenduRecosDefensesDeLaLigne],
  ['testRenduRecosDeploiement', testRenduRecosDeploiement],
  ['testRenduRecosEdition', testRenduRecosEdition],
  ['testRenduRecosVueDefense', testRenduRecosVueDefense],
  ['testRenduRecosFiabilite', testRenduRecosFiabilite],
  ['testRenduRecosGrosLot', testRenduRecosGrosLot],
  ['testRenduRecosTicks', testRenduRecosTicks],
  ['testRenduRecosStatsEnTotal', testRenduRecosStatsEnTotal],
  ['testRenduRecosAnnulerEdition', testRenduRecosAnnulerEdition],
  ['testAnnulerEdition', testAnnulerEdition],
  ['testRenduRunesResume', testRenduRunesResume],
  ['testRenduRunesListe', testRenduRunesListe],
  ['testRenduRunesCourbes', testRenduRunesCourbes],
  ['testRenduRunesComparaison', testRenduRunesComparaison],
  ['testRenduRunesOptimisation', testRenduRunesOptimisation],
  ['testRenduRunesOptimisationPalierEtExclusion', testRenduRunesOptimisationPalierEtExclusion],
  ['testRenduRunesPlanGemmesMemeGain', testRenduRunesPlanGemmesMemeGain],
  ['testRenduRunesGainAvecReserve', testRenduRunesGainAvecReserve],
  ['testRenduRunesPlanGainAvecReserve', testRenduRunesPlanGainAvecReserve],
  ['testRenduRunesFenetreExclues', testRenduRunesFenetreExclues],
  ['testRenduRunesAVenir', testRenduRunesAVenir],
  ['testRenduRunesFiltresLigne', testRenduRunesFiltresLigne],
  ['testRenduRunesTriOnglets', testRenduRunesTriOnglets],
  ['testRenduRunesResumeSouris', testRenduRunesResumeSouris],
  ['testRenduRunesListeSouris', testRenduRunesListeSouris],
  ['testRenduRunesVuesSouris', testRenduRunesVuesSouris],
  ['testRenduCompteMonstres', testRenduCompteMonstres],
  ['testRenduCompteArtefactsResume', testRenduCompteArtefactsResume],
  ['testRenduCompteArtefactsListe', testRenduCompteArtefactsListe],
  ['testRenduCompteArtefactsTop', testRenduCompteArtefactsTop],
  ['testRenduCompteSouris', testRenduCompteSouris],
  ['testRenduCompteEffacerFiltres', testRenduCompteEffacerFiltres],
  ['testRenduSpeedTuneVide', testRenduSpeedTuneVide],
  ['testRenduSpeedTuneRta', testRenduSpeedTuneRta],
  ['testRenduSpeedTuneCamps', testRenduSpeedTuneCamps],
  ['testRenduSpeedTuneAnalyse', testRenduSpeedTuneAnalyse],
  ['testRenduSpeedTuneAppliquer', testRenduSpeedTuneAppliquer],
  ['testRenduSpeedTuneExportArene', testRenduSpeedTuneExportArene],
  ['testRenduOptimizerVide', testRenduOptimizerVide],
  ['testRenduOptimizerGabaritsComposants', testRenduOptimizerGabaritsComposants],
  ['testRenduOptimizerGabaritsVue', testRenduOptimizerGabaritsVue],
  ['testRenduOptimizerGabaritsAdresse', testRenduOptimizerGabaritsAdresse],
  ['testRenduOptimizerGabaritsColonnes', testRenduOptimizerGabaritsColonnes],
  ['testRenduOptimizerGabaritsDroite', testRenduOptimizerGabaritsDroite],
  ['testRenduSpeedTuneEncart', testRenduSpeedTuneEncart],
  ['testRenduOptimizerPageBureauDroite', testRenduOptimizerPageBureauDroite],
  ['testRenduOptimizerGabaritsGestes', testRenduOptimizerGabaritsGestes],
  ['testRenduOptimizerGabaritsLargeurs', testRenduOptimizerGabaritsLargeurs],
  ['testRenduOptimizerCarteResultatBureau', testRenduOptimizerCarteResultatBureau],
  ['testRenduOptimizerCarteResultatTelephone', testRenduOptimizerCarteResultatTelephone],
  ['testRenduOptimizerCarteResultatTablette', testRenduOptimizerCarteResultatTablette],
  ['testRenduOptimizerCarteEpingle', testRenduOptimizerCarteEpingle],
  ['testRenduOptimizerComparerValidationBureau', testRenduOptimizerComparerValidationBureau],
  ['testRenduOptimizerNonRelanceBureau', testRenduOptimizerNonRelanceBureau],
  ['testRenduOptimizerNonRelanceTelephone', testRenduOptimizerNonRelanceTelephone],
  ['testRenduOptimizerPageInterrompueBureau', testRenduOptimizerPageInterrompueBureau],
  ['testRenduOptimizerPageInterrompueTelephone', testRenduOptimizerPageInterrompueTelephone],
  ['testRenduOptimizerComparerValidationTelephone', testRenduOptimizerComparerValidationTelephone],
  ['testRenduOptimizerComparerValidationReliqueBureau', testRenduOptimizerComparerValidationReliqueBureau],
  ['testRenduOptimizerComparerValidationReliqueTelephone', testRenduOptimizerComparerValidationReliqueTelephone],
  ['testRenduOptimizerMonstre', testRenduOptimizerMonstre],
  ['testRenduOptimizerReglages', testRenduOptimizerReglages],
  ['testRenduTelephoneOptimizer', testRenduTelephoneOptimizer],
  ['testRenduOptimizerPrecisionParSort', testRenduOptimizerPrecisionParSort],
  ['testRenduOptimizerReglagesAvancesContenu', testRenduOptimizerReglagesAvancesContenu],
  ['testRenduOptimizerProfondeurExhaustive', testRenduOptimizerProfondeurExhaustive],
  ['testRenduOptimizerListeDeTravail', testRenduOptimizerListeDeTravail],
  ['testRenduOptimizerResultatsEntete', testRenduOptimizerResultatsEntete],
  ['testRenduOptimizerResultatsCartes', testRenduOptimizerResultatsCartes],
  ['testRenduOptimizerLigneFile', testRenduOptimizerLigneFile],
  ['testRenduOptimizerEcranReglagesAvances', testRenduOptimizerEcranReglagesAvances],
  ['testRenduTelephoneOptimizerEcranReglagesAvances', testRenduTelephoneOptimizerEcranReglagesAvances],
  ['testRenduOptimizerEcranGuidage', testRenduOptimizerEcranGuidage],
  ['testRenduTelephoneOptimizerEcranGuidage', testRenduTelephoneOptimizerEcranGuidage],
  ['testRenduOptimizerEcranRappel', testRenduOptimizerEcranRappel],
  ['testRenduTelephoneOptimizerEcranRappel', testRenduTelephoneOptimizerEcranRappel],
  ['testRenduOptimizerEcranListes', testRenduOptimizerEcranListes],
  ['testRenduTelephoneOptimizerEcranListes', testRenduTelephoneOptimizerEcranListes],
  ['testRenduOptimizerEcranMessageImport', testRenduOptimizerEcranMessageImport],
  ['testRenduOptimizerEcranResultats', testRenduOptimizerEcranResultats],
  ['testRenduBestiaire', testRenduBestiaire],
  ['testRenduFiltresAvances', testRenduFiltresAvances],
  ['testRenduFicheFormes', testRenduFicheFormes],
  ['testRenduMecaniques', testRenduMecaniques],
  ['testRenduNouveautes', testRenduNouveautes],
  ['testAlignementVersion', testAlignementVersion],
  ['testJournalAligne', testJournalAligne],
  ['testPartageLangues', testPartageLangues],
  ['testRenduParametres', testRenduParametres],
  ['testRenduBientot', testRenduBientot],
  ['testRenduTelephoneAccueil', testRenduTelephoneAccueil],
  ['testRenduTelephoneRta', testRenduTelephoneRta],
  ['testRenduTelephoneRtaAmi', testRenduTelephoneRtaAmi],
  ['testRenduTelephoneRtaFiltre', testRenduTelephoneRtaFiltre],
  ['testRenduTelephoneSiege', testRenduTelephoneSiege],
  ['testRenduTelephoneRecos', testRenduTelephoneRecos],
  ['testRenduTelephoneMonstres', testRenduTelephoneMonstres],
  ['testRenduTelephoneArtefacts', testRenduTelephoneArtefacts],
  ['testRenduTelephoneRunes', testRenduTelephoneRunes],
  ['testRenduTelephoneOutilsRessources', testRenduTelephoneOutilsRessources],
  ['testRenduUiBouton', testRenduUiBouton],
  ['testRenduUiEtats', testRenduUiEtats],
  ['testRenduUiMenu', testRenduUiMenu],
  ['testRenduUiSelecteurMultiple', testRenduUiSelecteurMultiple],
  ['testRenduUiSelecteurTab', testRenduUiSelecteurTab],
  ['testRenduTelephoneUiSelecteurListe', testRenduTelephoneUiSelecteurListe],
  ['testRenduUiSelecteurEtiquete', testRenduUiSelecteurEtiquete],
  ['testRenduTelephoneUiSelecteurEtiquete', testRenduTelephoneUiSelecteurEtiquete],
  ['testRenduUiFlottantBoiteQuiDefile', testRenduUiFlottantBoiteQuiDefile],
  ['testRenduUiSegmentedDeuxLignes', testRenduUiSegmentedDeuxLignes],
  ['testRenduUiModaleClicACote', testRenduUiModaleClicACote],
  ['testRenduTelephoneUiModaleClicACote', testRenduTelephoneUiModaleClicACote],
  ['testRenduUiZoneImbriquee', testRenduUiZoneImbriquee],
  ['testRenduUiNotification', testRenduUiNotification],
  ['testRenduUiOnglets', testRenduUiOnglets],
  ['testRenduPalette', testRenduPalette],
  ['testPalette', testPalette],
  ['testLangueResolution', testLangueResolution],
  ['testLangueDictionnaires', testLangueDictionnaires],
  ['testLangueFormats', testLangueFormats],
  ['testLangueReglage', testLangueReglage],
  ['testLangueTexteEnDur', testLangueTexteEnDur],
  ['testRenduLangueReglage', testRenduLangueReglage],
  ['testRenduLangueParametres', testRenduLangueParametres],
  ['testRenduLangueApp', testRenduLangueApp],
  ['testRenduLangueFicheRune', testRenduLangueFicheRune],
  ['testRenduLanguePagesPubliques', testRenduLanguePagesPubliques],
  ['testRenduMecaniquesLangues', testRenduMecaniquesLangues],
  ['testRenduLangueRtaSiege', testRenduLangueRtaSiege],
  ['testRenduLangueCompte', testRenduLangueCompte],
  ['testRenduLangueOptimizer', testRenduLangueOptimizer],
  ['testRenduLangueOptimizerResultats', testRenduLangueOptimizerResultats],
  ['testRenduLangueSpeedTuning', testRenduLangueSpeedTuning],
  ['testRenduLangueFusionRecos', testRenduLangueFusionRecos],
  ['testRenduLangueDegatsReels', testRenduLangueDegatsReels],
  ['testRenduLanguePhrasesDegats', testRenduLanguePhrasesDegats],
  ['testRenduLangueBureauControles', testRenduLangueBureauControles],
  ['testLexiqueJeuCouverture', testLexiqueJeuCouverture],
  ['testLexiqueJeuLibelles', testLexiqueJeuLibelles],
  ['testRenduAppRoutes', testRenduAppRoutes],
  ['testRenduAppNavigation', testRenduAppNavigation],
  ['testRenduAppMobile', testRenduAppMobile],
  ['testRenduTelephoneOnglets', testRenduTelephoneOnglets],
  ['testRenduAppFil', testRenduAppFil],
  ['testRenduAppRunesDimension', testRenduAppRunesDimension],
  ['testRenduEcranPartageVolet', testRenduEcranPartageVolet],
  ['testRenduEcranPartageBarre', testRenduEcranPartageBarre],
  ['testRenduEcranPartageSeparateur', testRenduEcranPartageSeparateur],
  ['testRenduEcranPartageBouton', testRenduEcranPartageBouton],
  ['testRenduEcranPartageSelecteur', testRenduEcranPartageSelecteur],
  ['testRenduEcranPartageApp', testRenduEcranPartageApp],
  ['testEcranPartageMemePage', testEcranPartageMemePage],
  ['testEcranPartageMediaQueryVolet', testEcranPartageMediaQueryVolet],
  ['testRenduAppLiensMorts', testRenduAppLiensMorts],
  ['testRenduAccueil', testRenduAccueil],
  ['testRenduAccueilEspace', testRenduAccueilEspace],
  ['testRenduAccueilBureau', testRenduAccueilBureau],
  ['testRenduAccueilDiscord', testRenduAccueilDiscord],
  ['testRenduAccueilExemples', testRenduAccueilExemples],
  ['testDemoAccueil', testDemoAccueil],
  ['testRenduTelecharger', testRenduTelecharger],
  ['testBotDiscordCaptures', testBotDiscordCaptures],
  ['testRenduBotDiscordOnglets', testRenduBotDiscordOnglets],
  ['testRenduBotDiscordInstallation', testRenduBotDiscordInstallation],
  ['testRenduBotDiscordRecommandations', testRenduBotDiscordRecommandations],
  ['testRenduBotDiscordCommandes', testRenduBotDiscordCommandes],
  ['testRenduBotDiscordAnglais', testRenduBotDiscordAnglais],
  ['testRenduBotDiscordDepuisRecos', testRenduBotDiscordDepuisRecos],
  ['testRenduSwExporter', testRenduSwExporter],
  ['testRenduSwExporterBureau', testRenduSwExporterBureau],
  ['testRenduCompteDirect', testRenduCompteDirect],
  ['testRenduNotifPlugin', testRenduNotifPlugin],
  ['testRenduBureauTextes', testRenduBureauTextes],
  ['testRenduMobileTextes', testRenduMobileTextes],
  ['testRenduBureauCoeursRecherche', testRenduBureauCoeursRecherche],
  ['testRenduBarreSession', testRenduBarreSession],
  ['testParametresSections', testParametresSections],
  ['testRenduParametresSections', testRenduParametresSections],
  ['testRenduChangementCompte', testRenduChangementCompte],
  ['testRenduComparaisonHistorique', testRenduComparaisonHistorique],
  ['testRenduIcones', testRenduIcones],
  ['testRenduAttaqueConjointeEcran', testRenduAttaqueConjointeEcran],
  ['testSaisieAdversaireCalcul', testSaisieAdversaireCalcul],
  ['testSaisieAdversaireRecette', testSaisieAdversaireRecette],
  ['testRenduSaisieAdversaire', testRenduSaisieAdversaire],
  ['testRenduSaisieAdversaireAnglais', testRenduSaisieAdversaireAnglais],
  ['testSaisieAdversaireBranchement', testSaisieAdversaireBranchement],
  ['testRenduEffetsEntreCoupsEcran', testRenduEffetsEntreCoupsEcran],
  ['testRenduEffetsEntreCoupsAnglais', testRenduEffetsEntreCoupsAnglais],
  ['testRenduRtaPrepa', testRenduRtaPrepa],
  ['testRenduRtaMenu', testRenduRtaMenu],
  ['testRenduRtaVide', testRenduRtaVide],
  ['testRenduRtaSauvegarde', testRenduRtaSauvegarde],
  ['testRenduRtaIndicateur', testRenduRtaIndicateur],
  ['testIndicateurSauvegarde', testIndicateurSauvegarde],
  ['testRestauration', testRestauration],
  ['testRenduRtaAmi', testRenduRtaAmi],
  ['testSkillAdapters', testSkillAdapters],
  ['testImport', testImport],
  ['testSpeedTuneDeuxBoostsAtb', testSpeedTuneDeuxBoostsAtb],
  ['testSpeedTuneDeuxBoostsAtbEcran', testSpeedTuneDeuxBoostsAtbEcran],
  ['testBancSelection', testBancSelection],
  ['testNavigation', testNavigation],
  ['testClavierOuvert', testClavierOuvert],
  ['testNavigationAdresses', testNavigationAdresses],
  ['testNavigationAdressesDefauts', testNavigationAdressesDefauts],
  ['testNavigationVuesCompte', testNavigationVuesCompte],
  ['testVoletsOuverture', testVoletsOuverture],
  ['testVoletsNavigation', testVoletsNavigation],
  ['testVoletsVerrou', testVoletsVerrou],
  ['testVoletsLargeurs', testVoletsLargeurs],
  ['testVoletsResponsive', testVoletsResponsive],
  ['testVoletsFeuilleTailwind', testVoletsFeuilleTailwind],
  ['testSuiviLecture', testSuiviLecture],
  ['testSuiviTableau', testSuiviTableau],
  ['testRunSilencieux', testRunSilencieux],
  ['testRunSelection', testRunSelection],
  ['testLots', testLots],
  ['testReco', testReco],
  ['testDefensesVisees', testDefensesVisees],
  ['testTrimPartage', testTrimPartage],
  ['testRechercheMonstre', testRechercheMonstre],
  ['testRechercheMultiple', testRechercheMultiple],
  ['testDecksMontables', testDecksMontables],
  ['testFormesJouables', testFormesJouables],
  ['testRtaPartage', testRtaPartage],
  ['testInstallerHooks', testInstallerHooks],
  ['testInstallationAutomatique', testInstallationAutomatique],
  ['testPreCommit', testPreCommit],
  ['testCommitMsg', testCommitMsg],
  ['testRappelDependances', testRappelDependances],
  ['testVerifierCommits', testVerifierCommits],
  ['testRenvoisFormes', testRenvoisFormes],
  ['testRenvois', testRenvois],
  ['testLectureSource', testLectureSource],
  ['testSetsIntangible', testSetsIntangible],
  ['testRuneTri', testRuneTri],
  ['testMonstreTri', testMonstreTri],
  ['testMonstreSections', testMonstreSections],
  ['testMonstreFormes', testMonstreFormes],
  ['testCurationFormesJouables', testCurationFormesJouables],
  ['testInventaireCompetences', testInventaireCompetences],
  ['testIndexCompetences', testIndexCompetences],
  ['testFiltresBestiaire', testFiltresBestiaire],
  ['testDonneesAuxiliaires', testDonneesAuxiliaires],
  ['testDonneesFastPaceGeneration', testDonneesFastPaceGeneration],
  ['testCouleursCourbes', testCouleursCourbes],
  ['testRechargement', testRechargement],
  ['testCollabPaires', testCollabPaires],
  ['testDegats', testDegats],
  ['testAuditDegatsConditionnels', testAuditDegatsConditionnels],
  ['testInventaireEffetsEntreCoups', testInventaireEffetsEntreCoups],
  ['testEffetsPosablesConnus', testEffetsPosablesConnus],
  ['testEffetsEntreCoupsRegle', testEffetsEntreCoupsRegle],
  ['testEffetsEntreCoupsMecaniques', testEffetsEntreCoupsMecaniques],
  ['testCritiqueMoyenneImport', testCritiqueMoyenneImport],
  ['testCritiqueMoyenneEcranEtCli', testCritiqueMoyenneEcranEtCli],
  ['testCritiqueMoyenneMessageImport', testCritiqueMoyenneMessageImport],
  ['testDegatsBladeSurge', testDegatsBladeSurge],
  ['testDegatsSequencesApi', testDegatsSequencesApi],
  ['testDegatsSequencesAuxiliaire', testDegatsSequencesAuxiliaire],
  ['testDegatsAutreForme', testDegatsAutreForme],
  ['testContexteDegats', testContexteDegats],
  ['testCalculateurCombattants', testCalculateurCombattants],
  ['testCalculateurDefenseur', testCalculateurDefenseur],
  ['testCalculateurEncaissement', testCalculateurEncaissement],
  ['testCalculateurParite', testCalculateurParite],
  ['testCalculateurCoupsCorpus', testCalculateurCoupsCorpus],
  ['testCalculateurBoucliers', testCalculateurBoucliers],
  ['testCalculateurAffrontement', testCalculateurAffrontement],
  ['testCalculateurVariance', testCalculateurVariance],
  ['testCalculateurFicheSaisie', testCalculateurFicheSaisie],
  ['testCalculateurFicheStatsEnParties', testCalculateurFicheStatsEnParties],
  ['testCalculateurFicheImport', testCalculateurFicheImport],
  ['testCalculateurFicheLignes', testCalculateurFicheLignes],
  ['testCalculateurEtatRelu', testCalculateurEtatRelu],
  ['testCalculateurEtatTransitions', testCalculateurEtatTransitions],
  ['testCalculateurCalculDeLEtat', testCalculateurCalculDeLEtat],
  ['testCalculateurAffichageNombres', testCalculateurAffichageNombres],
  ['testCalculateurAffichageRegles', testCalculateurAffichageRegles],
  ['testCalculateurAffichageEtats', testCalculateurAffichageEtats],
  ['testCalculateurAffichageParts', testCalculateurAffichageParts],
  ['testCalculateurAffichageCoups', testCalculateurAffichageCoups],
  ['testDonjonDonnees', testDonjonDonnees],
  ['testDonjonKit', testDonjonKit],
  ['testDonjonCombatRecharges', testDonjonCombatRecharges],
  ['testDonjonCombatIaParfaite', testDonjonCombatIaParfaite],
  ['testDonjonCombatPassifs', testDonjonCombatPassifs],
  ['testDonjonCombatAleatoire', testDonjonCombatAleatoire],
  ['testDonjonScenario', testDonjonScenario],
  ['testDonjonProbabilites', testDonjonProbabilites],
  ['testDonjonVitesses', testDonjonVitesses],
  ['testDonjonRecherche', testDonjonRecherche],
  ['testDonjonRechercheDifferentiel', testDonjonRechercheDifferentiel],
  ['testDonjonEtat', testDonjonEtat],
  ['testDonjonRechercheObjectifs', testDonjonRechercheObjectifs],
  ['testDonjonRechercheReliques', testDonjonRechercheReliques],
  ['testDonjonRechercheConditions', testDonjonRechercheConditions],
  ['testDonjonRechercheConjointe', testDonjonRechercheConjointe],
  ['testDonjonNiveauxSorts', testDonjonNiveauxSorts],
  ['testDonjonNiveauxEtat', testDonjonNiveauxEtat],
  ['testRenduOptimizerDonjonPage', testRenduOptimizerDonjonPage],
  ['testRenduOptimizerDonjonResultat', testRenduOptimizerDonjonResultat],
  ['testRenduOptimizerDonjonStabilite', testRenduOptimizerDonjonStabilite],
  ['testRenduTelephoneOptimizerDonjonStabilite', testRenduTelephoneOptimizerDonjonStabilite],
  ['testReductionsModeleTerme', testReductionsModeleTerme],
  ['testReductionsModeleCorpus', testReductionsModeleCorpus],
  ['testReductionsModeleRecette', testReductionsModeleRecette],
  ['testReductionsTable', testReductionsTable],
  ['testReductionsProtections', testReductionsProtections],
  ['testReductionsPourAllies', testReductionsPourAllies],
  ['testReductionsCorpus', testReductionsCorpus],
  ['testReductionsLignesArtefact', testReductionsLignesArtefact],
  ['testReductionsAffrontement', testReductionsAffrontement],
  ['testReductionsCoupParCoup', testReductionsCoupParCoup],
  ['testReductionsIgnorees', testReductionsIgnorees],
  ['testReductionsSurvieIgnoree', testReductionsSurvieIgnoree],
  ['testReductionsPassifsNonActives', testReductionsPassifsNonActives],
  ['testReductionsCritiqueInterdit', testReductionsCritiqueInterdit],
  ['testReductionsCorpusDuTexte', testReductionsCorpusDuTexte],
  ['testDegatsAttaquesAuxiliaires', testDegatsAttaquesAuxiliaires],
  ['testDegatsFormulesApi', testDegatsFormulesApi],
  ['testDegatsPorteesParLaProse', testDegatsPorteesParLaProse],
  ['testDegatsSortsSansAttaque', testDegatsSortsSansAttaque],
  ['testDegatsCoupsSaisis', testDegatsCoupsSaisis],
  ['testBornesStrictesDef', testBornesStrictesDef],
  ['testResumeConditionDef', testResumeConditionDef],
  ['testGarantieByungchul', testGarantieByungchul],
  ['testGarantieYujiRick', testGarantieYujiRick],
  ['testResumeConditionDebuff', testResumeConditionDebuff],
  ['testVitCiriBirgitta', testVitCiriBirgitta],
  ['testTheoniaAtqCible', testTheoniaAtqCible],
  ['testCouvertureGarantiesCritique', testCouvertureGarantiesCritique],
  ['testCouvertureBonusCritique', testCouvertureBonusCritique],
  ['testCouvertureIgnoreDefIdentifiants', testCouvertureIgnoreDefIdentifiants],
  ['testCouvertureVariablesFormule', testCouvertureVariablesFormule],
  ['testCouvertureConditionsSort', testCouvertureConditionsSort],
  ['testCouvertureStatsCombat', testCouvertureStatsCombat],
  ['testDegatsPatchNovembre2026', testDegatsPatchNovembre2026],
  ['testBladeSurgeRecette', testBladeSurgeRecette],
  ['testBladeSurgeEcran', testBladeSurgeEcran],
  ['testBladeSurgePariteEcranCli', testBladeSurgePariteEcranCli],
  ['testBladeSurgeResumeObjectif', testBladeSurgeResumeObjectif],
  ['testBladeSurgeLigneArtifactSearch', testBladeSurgeLigneArtifactSearch],
  ['testBladeDancersIgnoreDef', testBladeDancersIgnoreDef],
  ['testBladeDancersRecette', testBladeDancersRecette],
  ['testBladeDancersEcranEtCli', testBladeDancersEcranEtCli],
  ['testMecanismesSequenceDeCoups', testMecanismesSequenceDeCoups],
  ['testMecanismesAttaqueDeclenchee', testMecanismesAttaqueDeclenchee],
  ['testMecanismesIgnoreDefDepuisUnCoup', testMecanismesIgnoreDefDepuisUnCoup],
  ['testMecanismesPassifMasqueEtStatsDeCombat', testMecanismesPassifMasqueEtStatsDeCombat],
  ['testAttaqueAppeleeApprovisionnement', testAttaqueAppeleeApprovisionnement],
  ['testAttaqueAppeleeCouverture', testAttaqueAppeleeCouverture],
  ['testAttaqueAppeleeEspaceDeCles', testAttaqueAppeleeEspaceDeCles],
  ['testAttaqueAppeleeParSortCooperatif', testAttaqueAppeleeParSortCooperatif],
  ['testAttaquesConjointesRegle', testAttaquesConjointesRegle],
  ['testAttaquesConjointesPorte', testAttaquesConjointesPorte],
  ['testAttaquesConjointesCalcul', testAttaquesConjointesCalcul],
  ['testAttaquesConjointesSortLanceParLeMonstre', testAttaquesConjointesSortLanceParLeMonstre],
  ['testAttaquesConjointesTotalALaMain', testAttaquesConjointesTotalALaMain],
  ['testAttaquesConjointesChoixArtefacts', testAttaquesConjointesChoixArtefacts],
  ['testAttaquesConjointesRecetteChamp', testAttaquesConjointesRecetteChamp],
  ['testAttaquesConjointesRecetteTransitions', testAttaquesConjointesRecetteTransitions],
  ['testAttaquesConjointesRecetteCli', testAttaquesConjointesRecetteCli],
  ['testRecetteClesIdentifiant', testRecetteClesIdentifiant],
  ['testChargerMonstreParIdentifiant', testChargerMonstreParIdentifiant],
  ['testFormesEquivalentes', testFormesEquivalentes],
  ['testDegatsTempestFormule', testDegatsTempestFormule],
  ['testDegatsTempestDeclenchement', testDegatsTempestDeclenchement],
  ['testDegatsTempestCommeSort', testDegatsTempestCommeSort],
  ['testDegatsTempestRecette', testDegatsTempestRecette],
  ['testDegatsTempestEcran', testDegatsTempestEcran],
  ['testRuneOptim', testRuneOptim],
  ['testRuneOptimDifferential', testRuneOptimDifferential],
  ['testRuneOptimSansBroken', testRuneOptimSansBroken],
  ['testEfficiencePlafonneeRetenue', testEfficiencePlafonneeRetenue],
  ['testEfficiencePlafonneeDifferentiel', testEfficiencePlafonneeDifferentiel],
  ['testEfficiencePlafonneeAuDelaDuPlafond', async () => { await testEfficiencePlafonneeAuDelaDuPlafond(); }],
  ['testEfficiencePlafonneeSousSeuil', async () => { await testEfficiencePlafonneeSousSeuil(); }],
  ['testBuildsRapides', testBuildsRapides],
  ['testObjectifsCompte', testObjectifsCompte],
  ['testObjectifsSousSections', testObjectifsSousSections],
  ['testObjectifsMonstresCollab', testObjectifsMonstresCollab],
  ['testFarmObjectifs', testFarmObjectifs],
  ['testRenduBuildsRapides', testRenduBuildsRapides],
  ['testRenduObjectifs', testRenduObjectifs],
  ['testRuneOptimOnStage', testRuneOptimOnStage],
  ['testRandomPool', testRandomPool],
  ['testDiagnosticHarness', async () => { await testDiagnosticHarness(); }],
  ['testDiagnosticHarnessClassementDegatsReels', testDiagnosticHarnessClassementDegatsReels],
  ['testDiagnosticProfils', async () => { await testDiagnosticProfils(); }],
  ['testDiagnosticDifferentiel', async () => { await testDiagnosticDifferentiel(); }],
  ['testDiagnosticDecouverte', async () => { await testDiagnosticDecouverte(); }],
  ['testRuneOptimScaleMonotonicity', testRuneOptimScaleMonotonicity],
  ['testAppariementParallele', async () => { await testAppariementParallele(); }],
  ['testAppariementParalleleWorkers', async () => { await testAppariementParalleleWorkers(); }],
  ['testAppariementParalleleCoupeWorkers', async () => { await testAppariementParalleleCoupeWorkers(); }],
  ['testAppariementParalleleProgressionWorkers', async () => { await testAppariementParalleleProgressionWorkers(); }],
  ['testAppariementParalleleBranchement', async () => { await testAppariementParalleleBranchement(); }],
  ['testAppariementParalleleCession', async () => { await testAppariementParalleleCession(); }],
  ['testAppariementRapide', async () => { await testAppariementRapide(); }],
  ['testAppariementHorloge', testAppariementHorloge],
  ['testValidationRapide', async () => { await testValidationRapide(); }],
  ['testRuneOptimNearMiss', async () => { await testRuneOptimNearMiss(); }],
  ['testRuneOptimDeadHalfPruning', testRuneOptimDeadHalfPruning],
  ['testFilterSlotTopK', testFilterSlotTopK],
  ['testConstructionRapide', testConstructionRapide],
  ['testConstructionColonnes', async () => { await testConstructionColonnes(); }],
  ['testConstructionElagage', testConstructionElagage],
  ['testSerieCoordinateur', async () => { await testSerieCoordinateur(); }],
  ['testValidationParRune', testValidationParRune],
  ['testFluxCandidatsCompactOrdre', testFluxCandidatsCompactOrdre],
  ['testFluxCandidatsCoupe', testFluxCandidatsCoupe],
  ['testFluxCandidatsCredits', testFluxCandidatsCredits],
  ['testFluxCandidatsApercuFinal', testFluxCandidatsApercuFinal],
  ['testFluxCandidatsPageLente', testFluxCandidatsPageLente],
  ['testFluxCandidatsReceptionOrdre', testFluxCandidatsReceptionOrdre],
  ['testFluxCandidatsArretApresPlafond', testFluxCandidatsArretApresPlafond],
  ['testFluxCandidatsRefusRecevoir', testFluxCandidatsRefusRecevoir],
  ['testFluxCandidatsRefusSceller', testFluxCandidatsRefusSceller],
  ['testFluxCandidatsRefusResultat', testFluxCandidatsRefusResultat],
  ['testFluxCandidatsLanceurCommun', testFluxCandidatsLanceurCommun],
  ['testRetentionEmboitee', async () => { await testRetentionEmboitee(); }],
  ['testPrioriteStatsRetiree', testPrioriteStatsRetiree],
  ['testOptimizerExclusion', testOptimizerExclusion],
  ['testOptimizerColonnes', testOptimizerColonnes],
  ['testOptimizerColonnesOnglet', testOptimizerColonnesOnglet],
  ['testOptimizerColonnesGuidages', testOptimizerColonnesGuidages],
  ['testOptimizerColonnesAttenteResultats', testOptimizerColonnesAttenteResultats],
  ['testOptimizerColonnesCoffreSets', testOptimizerColonnesCoffreSets],
  ['testOptimizerColonnesTableau', testOptimizerColonnesTableau],
  ['testListeExemplaires', testListeExemplaires],
  ['testOptimizerExemplaireMontage', testOptimizerExemplaireMontage],
  ['testOptimizerRecipeImportSelection', testOptimizerRecipeImportSelection],
  ['testOptimizerDamageTransitions', testOptimizerDamageTransitions],
  ['testOptimizerCriteresCaracterisation', testOptimizerCriteresCaracterisation],
  ['testLeaderSkillPaliersCorpus', testLeaderSkillPaliersCorpus],
  ['testOptimizerContenuListeSansContenu', testOptimizerContenuListeSansContenu],
  ...verificationsOptimizerContenuListeElements,
  ['testOptimizerContenuListeImportPreserveEtCollisions', testOptimizerContenuListeImportPreserveEtCollisions],
  ...verificationsOptimizerEquipesActivite,
  ...verificationsImportEquipes,
  ...verificationsEquipesEnregistrees,
  ...verificationsEquipesStockage,
  ...verificationsEquipesOptimizer,
  ...verificationsOrdreEtTick,
  ...verificationsEquipesSources,
  ...verificationsFenetreImport,
  ...verificationsRenduEquipes,
  ...verificationsImportSpeedTune,
  ...verificationsPlanSpeedTune,
  ['testSpeedTuneContenus', testSpeedTuneContenus],
  ...verificationsSpeedTuneDepuisPlan,
  ...verificationsImportReco,
  ...verificationsImportRecoCopies,
  ...verificationsRecoCollab,
  ...verificationsOptimizerEquipesCardinalites,
  ['testOptimizerEquipesElementsEtLeadPersonnel', testOptimizerEquipesElementsEtLeadPersonnel],
  ['testOptimizerEquipesSynchronisationLeadPersonnel', testOptimizerEquipesSynchronisationLeadPersonnel],
  ['testOptimizerEquipesBuildsValidesPourMesEquipes', testOptimizerEquipesBuildsValidesPourMesEquipes],
  ['testOptimizerEquipesLeadsNonCalculablesEtHorsListe', testOptimizerEquipesLeadsNonCalculablesEtHorsListe],
  ['testOptimizerEquipesOperationsEtExclusivite', testOptimizerEquipesOperationsEtExclusivite],
  ['testOptimizerEquipesRetraitEquipeDeDeux', testOptimizerEquipesRetraitEquipeDeDeux],
  ['testOptimizerEquipesCreationAvecOrphelines', testOptimizerEquipesCreationAvecOrphelines],
  ['testOptimizerCriteresPhotos', testOptimizerCriteresPhotos],
  ['testOptimizerCriteresBase', testOptimizerCriteresBase],
  ['testOptimizerCriteresGarde', testOptimizerCriteresGarde],
  ['testOptimizerCritereArtefactsNavigation', testOptimizerCritereArtefactsNavigation],
  ['testAurasRecette', testAurasRecette],
  ['testAurasCombatEtExclusive', testAurasCombatEtExclusive],
  ['testAurasArrondiCommunLeadInvocateur', testAurasArrondiCommunLeadInvocateur],
  ['testAurasChoixEffectifReliqueEhp', testAurasChoixEffectifReliqueEhp],
  ['testAurasPassifEtAdditionnel', testAurasPassifEtAdditionnel],
  ['testAurasEhpEtConditions', testAurasEhpEtConditions],
  ['testAurasReliqueFinaleEtDiagnostics', testAurasReliqueFinaleEtDiagnostics],
  ['testAurasPariteEcranCliEtCache', testAurasPariteEcranCliEtCache],
  ['testAurasRechercheDifferentielle', testAurasRechercheDifferentielle],
  ['testAurasPropresResolution', testAurasPropresResolution],
  ['testAurasPropresCombatEtScore', testAurasPropresCombatEtScore],
  ['testAurasPvEffectifsCeilUnique', testAurasPvEffectifsCeilUnique],
  ['testPvEffectifsLeadEtInvocateur', testPvEffectifsLeadEtInvocateur],
  ['testAurasPropresNoteDesCouples', testAurasPropresNoteDesCouples],
  ['testAurasConditionsPropresFonctions', testAurasConditionsPropresFonctions],
  ['testAurasConditionsPropresResolution', testAurasConditionsPropresResolution],
  ['testAurasConditionsPropresPairBuckets', testAurasConditionsPropresPairBuckets],
  ['testAurasCarteEgaleTri', testAurasCarteEgaleTri],
  ['testAurasPariteRegimes', async () => { await testAurasPariteRegimes(); }],
  ['testAurasEcranBornes', testAurasEcranBornes],
  ['testAurasEcranEcriture', testAurasEcranEcriture],
  ['testAurasEcranValidationPartagee', testAurasEcranValidationPartagee],
  ['testAurasEcranEcho', testAurasEcranEcho],
  ['testAurasEcranInterrupteur', testAurasEcranInterrupteur],
  ['testAurasEcranRappel', testAurasEcranRappel],
  ['testAurasEcranGuidage', testAurasEcranGuidage],
  ['testRuneOptimAurasCoupesMinimum', testRuneOptimAurasCoupesMinimum],
  ['testRuneOptimAurasCoupesDiagnostics', testRuneOptimAurasCoupesDiagnostics],
  ['testRuneOptimAurasCoupesRetention', testRuneOptimAurasCoupesRetention],
  ['testRuneOptimAurasCoupesBladeIntangible', testRuneOptimAurasCoupesBladeIntangible],
  ['testRuneOptimAurasCoupesDifferentiel', testRuneOptimAurasCoupesDifferentiel],
  ['testRuneOptimAurasCoupesDominance', testRuneOptimAurasCoupesDominance],
  ['testDominanceReliqueCasMinimal', testDominanceReliqueCasMinimal],
  ['testDominanceReliqueCouverture', testDominanceReliqueCouverture],
  ['testDominanceReliqueRecherche', testDominanceReliqueRecherche],
  ['testDominanceReliqueTemoins', testDominanceReliqueTemoins],
  ['testDominanceReliqueWorkers', testDominanceReliqueWorkers],
  ['testDominanceReliqueDifferentiel', testDominanceReliqueDifferentiel],
  ['testDominanceReliqueDifferentielCible', testDominanceReliqueDifferentielCible],
  ['testDominanceLignesQuatrePorteurs', testDominanceLignesQuatrePorteurs],
  ['testDominanceLignesJoker', testDominanceLignesJoker],
  ['testDominanceLignesLibre', testDominanceLignesLibre],
  ['testDominanceSetsFormables', testDominanceSetsFormables],
  ['testRelicOptim', testRelicOptim],
  ['testRelicOracle', testRelicOracle],
  ['testRelicOracleGroupesEffetUnique', testRelicOracleGroupesEffetUnique],
  ['testRelicOracleOptimumParScore', testRelicOracleOptimumParScore],
  ['testRelicSearch', testRelicSearch],
  ['testReliqueOu', testReliqueOu],
  ['testTestConjointExact', testTestConjointExact],
  ['testRelicQueue', testRelicQueue],
  ['testResolutionRapide', testResolutionRapide],
  ['testResolutionRapideNaN', testResolutionRapideNaN],
  ['testResolutionConfirmation', testResolutionConfirmation],
  ['testResolutionDominanceReliques', testResolutionDominanceReliques],
  ['testResolutionSpeedTune', testResolutionSpeedTune],
  ['testPrecisionParSort', testPrecisionParSort],
  ['testSpeedTuneEquipeLecture', testSpeedTuneEquipeLecture],
  ['testSpeedTuneEquipeMembres', testSpeedTuneEquipeMembres],
  ['testSpeedTuneEquipeStockage', testSpeedTuneEquipeStockage],
  ['testSpeedTuneMembreAdaptateur', testSpeedTuneMembreAdaptateur],
  ['testSpeedTuneMembreLignes', testSpeedTuneMembreLignes],
  ['testSpeedTuneMembreEcarts', testSpeedTuneMembreEcarts],
  ['testSpeedTuneMembreBornesEtDetachement', testSpeedTuneMembreBornesEtDetachement],
  ['testSpeedTuneRecetteLecture', testSpeedTuneRecetteLecture],
  ['testSpeedTuneRecetteCli', testSpeedTuneRecetteCli],
  ['testMemoCombat', testMemoCombat],
  ['testDominanceLecteursCorpus', testDominanceLecteursCorpus],
  ['testMonotonieDegatsCorpus', testMonotonieDegatsCorpus],
  ['testPerfRelicOptions', testPerfRelicOptions],
  ['testRelicDifferentiel', testRelicDifferentiel],
  ['testRelicUniqueLabel', testRelicUniqueLabel],
  ['testRelicPaliers', testRelicPaliers],
  ['testRelicExclusive', testRelicExclusive],
  ['testRelicClassementParMode', testRelicClassementParMode],
  ['testRelicReferenceComparer', testRelicReferenceComparer],
  ['testTriParStatSurLaFiche', testTriParStatSurLaFiche],
  ['testDepartageReliquePortee', testDepartageReliquePortee],
  ['testArtefactsFichePoints', testArtefactsFichePoints],
  ['testArtefactsFicheConqueteTenacite', testArtefactsFicheConqueteTenacite],
  ['testArtefactsFicheCache', testArtefactsFicheCache],
  ['testArtefactsFicheDifferentiel', testArtefactsFicheDifferentiel],
  ['testArtefactsFicheParamsEcran', testArtefactsFicheParamsEcran],
  ['testArtefactsFicheParamsCliVerrous', testArtefactsFicheParamsCliVerrous],
  ['testArtefactsFicheParamsDifferentiel', testArtefactsFicheParamsDifferentiel],
  ['testResolutionProducteurPartage', testResolutionProducteurPartage],
  ['testClassementResolu', testClassementResolu],
  ['testCandidatsCompactsAllerRetour', testCandidatsCompactsAllerRetour],
  ['testClassementCompactPublications', testClassementCompactPublications],
  ['testClassementCompactDoublons', testClassementCompactDoublons],
  ['testClassementCompactNonFinis', testClassementCompactNonFinis],
  ['testClassementCompactControleVersions', testClassementCompactControleVersions],
  ['testClassementCompactJournalManquant', testClassementCompactJournalManquant],
  ['testClassementIncremental', testClassementIncremental],
  ['testClassementIncrementalEgalites', testClassementIncrementalEgalites],
  ['testClassementIncrementalNotes', testClassementIncrementalNotes],
  ['testClassementIncrementalInvalidations', testClassementIncrementalInvalidations],
  ['testClassementIncrementalFonctions', testClassementIncrementalFonctions],
  ['testClassementIncrementalAutresCriteres', testClassementIncrementalAutresCriteres],
  ['testResolutionCaches', testResolutionCaches],
  ['testResolutionWorker', testResolutionWorker],
  ['testResolutionDistante', testResolutionDistante],
  ['testClassementDistantVersions', testClassementDistantVersions],
  ['testClassementDistantPanne', testClassementDistantPanne],
  ['testResolutionDistanteVoies', testResolutionDistanteVoies],
  ['testResolutionPoolDifferentiel', testResolutionPoolDifferentiel],
  ['testResolutionPoolPanne', testResolutionPoolPanne],
  ['testResolutionPoolAnnulation', testResolutionPoolAnnulation],
  ['testResolutionPoolVoiesAvantScelle', testResolutionPoolVoiesAvantScelle],
  ['testResolutionPoolGestes', testResolutionPoolGestes],
  ['testConfirmationEnFond', testConfirmationEnFond],
  ['testContexteResultatFige', testContexteResultatFige],
  ['testClassementArretAvantOuverture', testClassementArretAvantOuverture],
  ['testClassementPublicationForceeDifferee', testClassementPublicationForceeDifferee],
  ['testClassementCreditsRelance', testClassementCreditsRelance],
  ['testClassementCadenceDifferee', testClassementCadenceDifferee],
  ['testClassementVueSansAutreMessage', testClassementVueSansAutreMessage],
  ['testClassementSelectionVraiWorker', testClassementSelectionVraiWorker],
  ['testClassementInstantaneBorne', testClassementInstantaneBorne],
  ['testClassementMortInactive', testClassementMortInactive],
  ['testClassementAuFilDifferentiel', testClassementAuFilDifferentiel],
  ['testClassementAuFilTravail', testClassementAuFilTravail],
  ['testProfondeurExhaustiveRegle', testProfondeurExhaustiveRegle],
  ['testProfondeurExhaustiveRecette', testProfondeurExhaustiveRecette],
  ['testProfondeurExhaustiveDeroulement', async () => { await testProfondeurExhaustiveDeroulement(); }],
  ['testProfondeurExhaustiveHook', testProfondeurExhaustiveHook],
  ['testRechercheSansHeuristiqueRegle', testRechercheSansHeuristiqueRegle],
  ['testDemiBuildsSurs', testDemiBuildsSurs],
  ['testDemiBuildsUtilesReference', testDemiBuildsUtilesReference],
  ['testDemiBuildsUtilesRecherche', testDemiBuildsUtilesRecherche],
  ['testDemiBuildsUtilesCompartiments', testDemiBuildsUtilesCompartiments],
  ['testDemiBuildsUtilesEchelle', testDemiBuildsUtilesEchelle],
  ['testConstructionTrieeBuilds', testConstructionTrieeBuilds],
  ['testConstructionTrieeRegle', testConstructionTrieeRegle],
  ['testConstructionTrieeRetention', testConstructionTrieeRetention],
  ['testConstructionTrieeSansMinimum', testConstructionTrieeSansMinimum],
  ['testConstructionTrieeBranchement', testConstructionTrieeBranchement],
  ['testRechercheSansHeuristiqueRetention', testRechercheSansHeuristiqueRetention],
  ['testRechercheSansHeuristiquePreFiltrage', testRechercheSansHeuristiquePreFiltrage],
  ['testMagasinDepuisBlocs', testMagasinDepuisBlocs],
  ['testMagasinGroupesEtRangs', testMagasinGroupesEtRangs],
  ['testArbreDUnCoup', testArbreDUnCoup],
  ['testDepartageParPlage', testDepartageParPlage],
  ['testScelleLineaire', testScelleLineaire],
  ['testTriDesNotesParBase', testTriDesNotesParBase],
  ['testClassementNotesDeBaseGardees', testClassementNotesDeBaseGardees],
  ['testClassementNotesAuRepos', testClassementNotesAuRepos],
  ['testClassementTempsMortApresLaFile', testClassementTempsMortApresLaFile],
  ['testClassementApercuDifferentiel', testClassementApercuDifferentiel],
  ['testClassementApercuNonFinis', testClassementApercuNonFinis],
  ['testClassementApercuSecondGeste', testClassementApercuSecondGeste],
  ['testClassementApercuPagePrioritaire', testClassementApercuPagePrioritaire],
  ['testClassementApercuPendantActualisation', testClassementApercuPendantActualisation],
  ['testClassementApercuTravail', testClassementApercuTravail],
  ['testClassementComparerApresValidation', testClassementComparerApresValidation],
  ['testClassementSelectionExhaustiveBorne', testClassementSelectionExhaustiveBorne],
  ['testClassementSelectionExhaustiveTransitions', testClassementSelectionExhaustiveTransitions],
  ['testClassementSelectionExhaustiveDifferee', testClassementSelectionExhaustiveDifferee],
  ['testClassementIncidentInactif', testClassementIncidentInactif],
  ['testClassementBilanStable', testClassementBilanStable],
  ['testClassementDifferentielCombat', testClassementDifferentielCombat],
  ['testClassementBancResultats', testClassementBancResultats],
  ['testClassementBranchementApp', testClassementBranchementApp],
  ['testClassementCessionOrdre', testClassementCessionOrdre],
  ['testClassementCessionSansAffamement', testClassementCessionSansAffamement],
  ['testClassementCessionCanal', testClassementCessionCanal],
  ['testPlafondCompactMillion', testPlafondCompactMillion],
  ['testRelancesCompactLiberation', testRelancesCompactLiberation],
  ['testCacheRelanceBorne', testCacheRelanceBorne],
  ['testArretMemoireClassement', testArretMemoireClassement],
  ['testArretMemoireBranchement', testArretMemoireBranchement],
  ['testArretMemoireCredits', testArretMemoireCredits],
  ['testArretMemoireCollecte', testArretMemoireCollecte],
  ['testSelectionMeilleursDifferentiel', testSelectionMeilleursDifferentiel],
  ['testSelectionMeilleursClasseur', testSelectionMeilleursClasseur],
  ['testSelectionMeilleursProlongee', testSelectionMeilleursProlongee],
  ['testClassementProlonge', testClassementProlonge],
  ['testSelectionMeilleursCli', testSelectionMeilleursCli],
  ['testTeteDeLaSelection', testTeteDeLaSelection],
  ['testTeteAuScelle', testTeteAuScelle],
  ['testSeuilDeNoteNoyau', testSeuilDeNoteNoyau],
  ['testSeuilDeNotePvEffectifs', testSeuilDeNotePvEffectifs],
  ['testSeuilDeNoteRecherche', testSeuilDeNoteRecherche],
  ['testSeuilDeNoteFils', testSeuilDeNoteFils],
  ['testTableDeMajorants', testTableDeMajorants],
  ['testSeuilDeNoteDegatsReels', testSeuilDeNoteDegatsReels],
  ['testSeuilDeNoteDegatsReelsRecherche', testSeuilDeNoteDegatsReelsRecherche],
  ['testSeuilDeNoteDegatsReelsFils', testSeuilDeNoteDegatsReelsFils],
  ['testProgressionEspace', testProgressionEspace],
  ['testTranchesDeNoteDecoupe', testTranchesDeNoteDecoupe],
  ['testTranchesDeNoteRecherche', testTranchesDeNoteRecherche],
  ['testTranchesDeNoteFils', testTranchesDeNoteFils],
  ['testRetraitAdaptationMigrations', testRetraitAdaptationMigrations],
  ['testObjectifVitesseMigration', testObjectifVitesseMigration],
  ['testColonnesTriAscendant', testColonnesTriAscendant],
  ['testFiltresResultatsBornes', testFiltresResultatsBornes],
  ['testFiltresResultatsReversibles', testFiltresResultatsReversibles],
  ['testFiltresResultatsIndetermines', testFiltresResultatsIndetermines],
  ['testFiltresResultatsComptesPages', testFiltresResultatsComptesPages],
  ['testFiltresResultatsDifferentiel', testFiltresResultatsDifferentiel],
  ['testFiltresResultatsPlafondAffiche', testFiltresResultatsPlafondAffiche],
  ['testFiltresResultatsLigneFiche', testFiltresResultatsLigneFiche],
  ['testFiltresResultatsDoublonsTaches', testFiltresResultatsDoublonsTaches],
  ['testFiltresResultatsMemoire', testFiltresResultatsMemoire],
  ['testFiltresResultatsChangementDeMesure', testFiltresResultatsChangementDeMesure],
  ['testFiltresResultatsAvecBorne', testFiltresResultatsAvecBorne],
  ['testFiltresResultatsValeurBornee', testFiltresResultatsValeurBornee],
  ['testFiltresResultatsBonus', testFiltresResultatsBonus],
  ['testFiltresResultatsDecimales', testFiltresResultatsDecimales],
  ['testRenduOptimizerTableauSansRognage', testRenduOptimizerTableauSansRognage],
  ['testRenduOptimizerTableauEtats', testRenduOptimizerTableauEtats],
  ['testRenduOptimizerTableauAlignement', testRenduOptimizerTableauAlignement],
  ['testRenduOptimizerTableauBonusSousLaBase', testRenduOptimizerTableauBonusSousLaBase],
  ['testTriSansNouvelleResolution', testTriSansNouvelleResolution],
  ['testToutVerifierPhotographie', testToutVerifierPhotographie],
  ['testPlacesEnAttenteToujoursTravaillees', testPlacesEnAttenteToujoursTravaillees],
  ['testCliClassementParMode', testCliClassementParMode],
  ['testCliClassementDifferentiel', testCliClassementDifferentiel],
  ['testKDeLaFile', testKDeLaFile],
  ['testCompteAffichable', testCompteAffichable],
  ['testOptimizerFormatBig', testOptimizerFormatBig],
  ['testVoieDeLaFile', testVoieDeLaFile],
  ['testCompositionDePage', testCompositionDePage],
  ['testEpinglesOptimizer', testEpinglesOptimizer],
  ['testRenduOptimizerEpingles', testRenduOptimizerEpingles],
  ['testRenduOptimizerEpinglesTableau', testRenduOptimizerEpinglesTableau],
  ['testFileConfirmees', testFileConfirmees],
  ['testCompteConfirme', testCompteConfirme],
  ['testVerifierToutes', testVerifierToutes],
  ['testRunesMaxees', testRunesMaxees],
  ['testRenduRuneSimulee', testRenduRuneSimulee],
  ['testProsesSortAuClic', testProsesSortAuClic],
  ['testEffetsActifsInfobulle', testEffetsActifsInfobulle],
  ['testProseStatsCombat', testProseStatsCombat],
  ['testProseStatsCombatCarte', testProseStatsCombatCarte],
  ['testProseStatsCombatPassifMasque', testProseStatsCombatPassifMasque],
  ['testRenduStatsCombatSaisie', testRenduStatsCombatSaisie],
  ['testRenduStatsCombatSaisieAnglais', testRenduStatsCombatSaisieAnglais],
  ['testRenduCalculateurEtatDefenseur', testRenduCalculateurEtatDefenseur],
  ['testRenduCalculateurResultat', testRenduCalculateurResultat],
  ['testRenduCalculateurVue', testRenduCalculateurVue],
  ['testRenduCalculateurStabilite', testRenduCalculateurStabilite],
  ['testRenduTelephoneCalculateurStabilite', testRenduTelephoneCalculateurStabilite],
  ['testRenduTableauStats', testRenduTableauStats],
  ['testRenduTelephoneTableauStats', testRenduTelephoneTableauStats],
  ['testRenduStatsCombatDansLaCarte', testRenduStatsCombatDansLaCarte],
  ['testRenduCarteDegatsAdversaireFourni', testRenduCarteDegatsAdversaireFourni],
  ['testRenduLignesArtefactsSaisie', testRenduLignesArtefactsSaisie],
  ['testBuffsDePassifTable', testBuffsDePassifTable],
  ['testBuffsDePassifRappel', testBuffsDePassifRappel],
  ['testBuffsDePassifEcran', testBuffsDePassifEcran],
  ['testCalculPartielTable', testCalculPartielTable],
  ['testCalculPartielAffichage', testCalculPartielAffichage],
  ['testCalculPartielEcran', testCalculPartielEcran],
  ['testCouverturePhrasesDegats', testCouverturePhrasesDegats],
  ['testMeules', testMeules],
  ['testArtefacts', testArtefacts],
  ['testArtefactsTop', testArtefactsTop],
  ['testArtefactOptim', testArtefactOptim],
  ['testRecettePartagee', testRecettePartagee],
  ['testAmplificationSurvitDominance', testAmplificationSurvitDominance],
  ['testConversionVitesseFinale', testConversionVitesseFinale],
  ['testAmpliMaxAtteignable', testAmpliMaxAtteignable],
  ['testArtefactFile', testArtefactFile],
  ['testArtifactEvaluation', testArtifactEvaluation],
  ['testArtifactPaireReelleEhp', testArtifactPaireReelleEhp],
  ['testArtifactPaireReelleDegatsEffetUnique', testArtifactPaireReelleDegatsEffetUnique],
  ['testArtifactConditionFloor', testArtifactConditionFloor],
  ['testArtifactRelicConditionFloor', testArtifactRelicConditionFloor],
  ['testRegistre', testRegistre],
  ['testSansDowngrade', testSansDowngrade],
  ['testGemmeMemeStat', testGemmeMemeStat],
  ['testRegemmeDifferent', testRegemmeDifferent],
  ['testCourbesRunesParRang', testCourbesRunesParRang],
  ['testCourbesRunesRuneARune', testCourbesRunesRuneARune],
  ['testCourbesRunesSansGemmeSimulee', testCourbesRunesSansGemmeSimulee],
  ['testPlanFaisable', testPlanFaisable],
  ['testGemmesMemeGain', testGemmesMemeGain],
  ['testReserveDesGrades', testReserveDesGrades],
  ['testGainAvecReserve', testGainAvecReserve],
  ['testPalier', testPalier],
  ['testMigrationStockage', testMigrationStockage],
  ['testBureauProtocole', testBureauProtocole],
  ['testBureauFenetre', testBureauFenetre],
  ['testBureauMiseAJour', testBureauMiseAJour],
  ['testBureauSwex', testBureauSwex],
  ['testBureauSwexDirect', testBureauSwexDirect],
  ['testBureauSwexGuilde', testBureauSwexGuilde],
  ['testBureauSwexHistorique', testBureauSwexHistorique],
  ['testHistoriqueRunes', testHistoriqueRunes],
  ['testSiegeStatistiquesCodes', testSiegeStatistiquesCodes],
  ['testSiegeStatistiquesJournaux', testSiegeStatistiquesJournaux],
  ['testSiegeStatistiquesDebuts', testSiegeStatistiquesDebuts],
  ['testSiegeStatistiquesDirect', testSiegeStatistiquesDirect],
  ['testSiegeStatistiquesEnDirect', testSiegeStatistiquesEnDirect],
  ['testSiegeStatistiquesReconstitue', testSiegeStatistiquesReconstitue],
  ['testSiegeStatistiquesParticipation', testSiegeStatistiquesParticipation],
  ['testSiegeStatistiquesFiltres', testSiegeStatistiquesFiltres],
  ['testSiegeStatistiquesEnsemble', testSiegeStatistiquesEnsemble],
  ['testSiegeStatistiquesTableaux', testSiegeStatistiquesTableaux],
  ['testSiegeStatistiquesCumul', testSiegeStatistiquesCumul],
  ['testSiegeStatistiquesDefensesCombats', testSiegeStatistiquesDefensesCombats],
  ['testSiegeStatistiquesCarte', testSiegeStatistiquesCarte],
  ['testSiegeStatistiquesPlusieurs', testSiegeStatistiquesPlusieurs],
  ['testSiegeStatistiquesTroisGuildes', testSiegeStatistiquesTroisGuildes],
  ['testSiegeStatistiquesMembre', testSiegeStatistiquesMembre],
  ['testSiegeStatistiquesAnciensMembres', testSiegeStatistiquesAnciensMembres],
  ['testSiegeStatistiquesWrGlissant', testSiegeStatistiquesWrGlissant],
  ['testSiegeStatistiquesFaceAFace', testSiegeStatistiquesFaceAFace],
  ['testCompteDirect', testCompteDirect],
  ['testCourbeChoix', testCourbeChoix],
  ['testUiTableauTri', testUiTableauTri],
  ['testRenduMarqueurDev', testRenduMarqueurDev],
  ['testRenduSiegeEnDirect', testRenduSiegeEnDirect],
  ['testRenduSiegeStatistiquesSite', testRenduSiegeStatistiquesSite],
  ['testRenduSiegeStatistiques', testRenduSiegeStatistiques],
  ['testRenduTelephoneSiegeStatistiques', testRenduTelephoneSiegeStatistiques],
  ['testRenduSiegeCompteRendu', testRenduSiegeCompteRendu],
  ['testRenduSiegeFaceAFace', testRenduSiegeFaceAFace],
  ['testRenduSiegesDiscord', testRenduSiegesDiscord],
  ['testSiegeCompteRendu', testSiegeCompteRendu],
  ['testSiegePublie', testSiegePublie],
  ['testDiscordSiegesIndex', testDiscordSiegesIndex],
  ['testDiscordSiegesRoutes', testDiscordSiegesRoutes],
  ['testDiscordDiffusionFichiers', testDiscordDiffusionFichiers],
  ['testDiscordDiffusionRoute', testDiscordDiffusionRoute],
  ['testDiscordDiffusionPlafond', testDiscordDiffusionPlafond],
  ['testDiscordDiffusionCle', testDiscordDiffusionCle],
  ['testRenduAjoutOffenseReco', testRenduAjoutOffenseReco],
  ['testPluginSwexEtat', testPluginSwexEtat],
  ['testPluginSwexEquipes', testPluginSwexEquipes],
  ['testPluginSwexLive', testPluginSwexLive],
  ['testPluginSwexArchive', testPluginSwexArchive],
  ['testPluginSwexGuilde', testPluginSwexGuilde],
  ['testPluginSwexDimension', testPluginSwexDimension],
  ['testPluginSwexDimensionReel', testPluginSwexDimensionReel],
  ['testPluginSwexPaquet', testPluginSwexPaquet],
  ['testBureauSwexDimension', testBureauSwexDimension],
  ['testBureauSession', async () => { await testBureauSession(); }],
  ['testBureauCoeurs', async () => { await testBureauCoeurs(); }],
  ['testPlafondBuilds', async () => { await testPlafondBuilds(); }],
  ['testBureauLancement', testBureauLancement],
  ['testBureauDiscord', async () => { await testBureauDiscord(); }],
  ['testMobile', async () => { await testMobile(); }],
  ['testSession', testSession],
  ['testStockage', async () => { await testStockage(); }],
  ['testPersistance', async () => { await testPersistance(); }],
  // ⚠️ APRÈS testPersistance : ils actionnent l'interrupteur de conservation,
  // que testPersistance veut trouver « jamais choisi » (module partagé).
  ['testDiscordMobile', async () => { await testDiscordMobile(); }],
  ['testMiseAJourMobile', async () => { await testMiseAJourMobile(); }],
  ['testChargementSession', testChargementSession],
  ['testAllerRetourSession', testAllerRetourSession],
  ['testRestaurerOptimizer', testRestaurerOptimizer],
  ['testMessageEchecChargement', testMessageEchecChargement],
  ['testOptimizerImportActionDemontee', testOptimizerImportActionDemontee],
  ['testOptimizerImportNavigation', testOptimizerImportNavigation],
  ['testOptimizerImportRtaRecoBranchement', testOptimizerImportRtaRecoBranchement],
  ['testRenduRtaExportOptimizer', testRenduRtaExportOptimizer],
  ['testRenduTelephoneRtaExportOptimizer', testRenduTelephoneRtaExportOptimizer],
  ['testRenduRecoExportOptimizer', testRenduRecoExportOptimizer],
  ['testRenduTelephoneRecoExportOptimizer', testRenduTelephoneRecoExportOptimizer],
  ['testRenduOptimizerImportRecommandation', testRenduOptimizerImportRecommandation],
  ['testRenduTelephoneOptimizerImportRecommandation', testRenduTelephoneOptimizerImportRecommandation],
  ['testOptimizerImportSiegeBranchement', testOptimizerImportSiegeBranchement],
  ['testRenduSiegeExportOptimizer', testRenduSiegeExportOptimizer],
  ['testRenduTelephoneSiegeExportOptimizer', testRenduTelephoneSiegeExportOptimizer],
  ['testOptimizerImportSpeedTuneBranchement', testOptimizerImportSpeedTuneBranchement],
  ['testRenduSpeedTuneExportOptimizer', testRenduSpeedTuneExportOptimizer],
  ['testRenduTelephoneSpeedTuneExportOptimizer', testRenduTelephoneSpeedTuneExportOptimizer],
  ['testRenduSpeedTuneExportAppOptimizer', testRenduSpeedTuneExportAppOptimizer],
  ['testRenduExportOptimizerDefile', testRenduExportOptimizerDefile],
  ['testRenduTelephoneExportOptimizerDefile', testRenduTelephoneExportOptimizerDefile],
  ['testRenduOptimizerHauteurSousDialogue', testRenduOptimizerHauteurSousDialogue],
  ['testRenduSpeedTuneResetAtbApp', testRenduSpeedTuneResetAtbApp],
  ['testRenduTelephoneSpeedTuneResetAtbApp', testRenduTelephoneSpeedTuneResetAtbApp],
  ['testRenduSpeedTuneCiblesMultiplesApp', testRenduSpeedTuneCiblesMultiplesApp],
  ['testRenduTelephoneSpeedTuneCiblesMultiplesApp', testRenduTelephoneSpeedTuneCiblesMultiplesApp],
  ['testRenduSpeedTuneSortsGardesApp', testRenduSpeedTuneSortsGardesApp],
  ['testRenduTelephoneSpeedTuneSortsGardesApp', testRenduTelephoneSpeedTuneSortsGardesApp],
  ['testRenduSpeedTuneCibleDuJeuApp', testRenduSpeedTuneCibleDuJeuApp],
  ['testRenduTelephoneSpeedTuneCibleDuJeuApp', testRenduTelephoneSpeedTuneCibleDuJeuApp],
  ['testRenduTelephoneSpeedTuneExportAppOptimizer', testRenduTelephoneSpeedTuneExportAppOptimizer],
  ['testRenduSpeedTuneLargeur', testRenduSpeedTuneLargeur],
  ['testRenduTelephoneSpeedTuneLargeur', testRenduTelephoneSpeedTuneLargeur],
  ['testOptimizerImportEcrituresGroupees', testOptimizerImportEcrituresGroupees],
  ['testOptimizerImportReverificationEnAttente', testOptimizerImportReverificationEnAttente],
  ['testOptimizerImportCollision', testOptimizerImportCollision],
  ['testRenduFenetreImportSources', testRenduFenetreImportSources],
  ['testRenduTelephoneFenetreImportSources', testRenduTelephoneFenetreImportSources],
  ['testZoomGrapheFenetres', testZoomGrapheFenetres],
  ['testZoomGrapheGraduations', testZoomGrapheGraduations],
  ['testRenduGraphesZoom', testRenduGraphesZoom],
  ['testRenduTelephoneGraphesZoom', testRenduTelephoneGraphesZoom],
  ['testZoomDoubleToucher', testZoomDoubleToucher],
  ['testRenduOptimizerImportDefenses', testRenduOptimizerImportDefenses],
  ['testRenduTelephoneOptimizerImportDefenses', testRenduTelephoneOptimizerImportDefenses],
  ['testRenduOptimizerImportOffense', testRenduOptimizerImportOffense],
  ['testRenduTelephoneOptimizerImportOffense', testRenduTelephoneOptimizerImportOffense],
  ['testRenduOptimizerImportRta', testRenduOptimizerImportRta],
  ['testRenduTelephoneOptimizerImportRta', testRenduTelephoneOptimizerImportRta],
  ['testRenduOptimizerImportIndisponible', testRenduOptimizerImportIndisponible],
  ['testRenduTelephoneOptimizerImportIndisponible', testRenduTelephoneOptimizerImportIndisponible],
  ['testRenduOptimizerImportRapportPartage', testRenduOptimizerImportRapportPartage],
  ['testRenduOptimizerImportDisponibiliteMemoisee', testRenduOptimizerImportDisponibiliteMemoisee],
  // ⚠️ APRÈS `testPersistance` : ces tests changent l'état du module
  // `usePersistence` (choix de conservation), partagé par tout le bundle, et
  // `testPersistance` exige un navigateur vierge.
  ['testOptimizerCreationNomParDefaut', testOptimizerCreationNomParDefaut],
  ['testOptimizerPointAllerRetourComplet', testOptimizerPointAllerRetourComplet],
  ['testOptimizerReliqueValideeMemorisee', testOptimizerReliqueValideeMemorisee],
  ['testOptimizerReliqueValideePoint', testOptimizerReliqueValideePoint],
  ['testOptimizerPointMemoireMemeGeste', testOptimizerPointMemoireMemeGeste],
  ['testOptimizerPointLectureDefensive', testOptimizerPointLectureDefensive],
  ['testOptimizerPointSessionRelue', testOptimizerPointSessionRelue],
  ['testOptimizerPointSessionIllisibleConserve', testOptimizerPointSessionIllisibleConserve],
  ['testOptimizerPointRepriseRattachement', testOptimizerPointRepriseRattachement],
  ['testOptimizerPointRepriseCompteVide', testOptimizerPointRepriseCompteVide],
  ['testOptimizerPointSuppressionConservation', testOptimizerPointSuppressionConservation],
  ['testMemoireOptimizerJson', testMemoireOptimizerJson],
  ['testOptimizerRattachementIdentites', testOptimizerRattachementIdentites],
  ['testOptimizerRattachementReferenceConservee', testOptimizerRattachementReferenceConservee],
  ...verificationsOptimizerRattachementOrdres,
  ['testOptimizerRattachementDepartageEtPrises', testOptimizerRattachementDepartageEtPrises],
  ['testOptimizerRattachementCopiesSansExemplaire', testOptimizerRattachementCopiesSansExemplaire],
  ['testOptimizerRattachementNonPossedeVersExemplaireReel', testOptimizerRattachementNonPossedeVersExemplaireReel],
  ['testOptimizerRattachementPermutationEtProprietaire', testOptimizerRattachementPermutationEtProprietaire],
  ['testOptimizerRattachementRuneVendue', testOptimizerRattachementRuneVendue],
  ['testOptimizerRattachementDefensesComplet', testOptimizerRattachementDefensesComplet],
  ['testOptimizerRattachementBranchement', testOptimizerRattachementBranchement],
  ['testOptimizerRattachementSpeedTune', testOptimizerRattachementSpeedTune],
  ['testMemoireOptimizerCopie', testMemoireOptimizerCopie],
  ['testMemoireOptimizerLecteurListes', testMemoireOptimizerLecteurListes],
  ['testMemoireOptimizerListesIllisibles', testMemoireOptimizerListesIllisibles],
  ['testMemoireOptimizerMalformed', testMemoireOptimizerMalformed],
  ['testEquipeOptimizerValidation', testEquipeOptimizerValidation],
  ['testMemoireOptimizerConservationSession', testMemoireOptimizerConservationSession],
  ['testSessionOptimizerVersionDeux', testSessionOptimizerVersionDeux],
  ['testMemoireOptimizerEffacement', testMemoireOptimizerEffacement],
  ['testMemoireOptimizerReimport', testMemoireOptimizerReimport],
  ['testMemoireOptimizerEspeceSelecteur', testMemoireOptimizerEspeceSelecteur],
  ['testMemoireOptimizerBranchement', testMemoireOptimizerBranchement],
  ['testEquipeOptimizerMembreRetire', testEquipeOptimizerMembreRetire],
  ['testMemoireOptimizerSuppressionExplicite', testMemoireOptimizerSuppressionExplicite],
  ['testMemoireOptimizerReimportBrutPreserve', testMemoireOptimizerReimportBrutPreserve],
  ['testEquipeOptimizerTextesStricts', testEquipeOptimizerTextesStricts],
  ['testMemoireOptimizerRejetsConserves', testMemoireOptimizerRejetsConserves],
  ['testMemoireOptimizerTextesCriteresStricts', testMemoireOptimizerTextesCriteresStricts],
  ['testOptimizerContenuListeJsonEtAncienStockage', testOptimizerContenuListeJsonEtAncienStockage],
  ['testOptimizerContenuListeRejetsConserves', testOptimizerContenuListeRejetsConserves],
  ['testOptimizerContenuListeSuppressionEtSession', testOptimizerContenuListeSuppressionEtSession],
  ['testOptimizerContenuListeCreationEtModification', testOptimizerContenuListeCreationEtModification],
  ['testRenduOptimizerLeadEquipePersonnel', testRenduOptimizerLeadEquipePersonnel],
  ['testRenduTelephoneOptimizerLeadEquipePersonnel', testRenduTelephoneOptimizerLeadEquipePersonnel],
  ['testRenduOptimizerDialogueEquipe', testRenduOptimizerDialogueEquipe],
  ['testRenduTelephoneOptimizerDialogueEquipe', testRenduTelephoneOptimizerDialogueEquipe],
  ['testRenduOptimizerOrdreEtTick', testRenduOptimizerOrdreEtTick],
  ['testRenduTelephoneOptimizerOrdreEtTick', testRenduTelephoneOptimizerOrdreEtTick],
  ['testRenduOptimizerSpeedTuneOutil', testRenduOptimizerSpeedTuneOutil],
  ['testRenduTelephoneOptimizerSpeedTuneOutil', testRenduTelephoneOptimizerSpeedTuneOutil],
  ['testRenduOptimizerMesEquipesBande', testRenduOptimizerMesEquipesBande],
  ['testRenduTelephoneOptimizerMesEquipesBande', testRenduTelephoneOptimizerMesEquipesBande],
  ['testRenduOptimizerDialogueLeaderSkill', testRenduOptimizerDialogueLeaderSkill],
  ['testRenduTelephoneOptimizerDialogueLeaderSkill', testRenduTelephoneOptimizerDialogueLeaderSkill],
  ['testRenduOptimizerDialogueLeaderEspece', testRenduOptimizerDialogueLeaderEspece],
  ['testRenduTelephoneOptimizerDialogueLeaderEspece', testRenduTelephoneOptimizerDialogueLeaderEspece],
  ['testRenduOptimizerDialogueMembresDisponibles', testRenduOptimizerDialogueMembresDisponibles],
  ['testRenduTelephoneOptimizerDialogueMembresDisponibles', testRenduTelephoneOptimizerDialogueMembresDisponibles],
  ['testRenduOptimizerDialogueDefilement', testRenduOptimizerDialogueDefilement],
  ['testRenduTelephoneOptimizerDialogueDefilement', testRenduTelephoneOptimizerDialogueDefilement],
  ['testRenduOptimizerDialogueHauteur400', testRenduOptimizerDialogueHauteur400],
  ['testRenduOptimizerDialogueHauteur600', testRenduOptimizerDialogueHauteur600],
  ['testRenduOptimizerDialogueReferencesLeader', testRenduOptimizerDialogueReferencesLeader],
  ['testRenduTelephoneOptimizerDialogueReferencesLeader', testRenduTelephoneOptimizerDialogueReferencesLeader],
  ['testRenduOptimizerDialogueMesEquipes', testRenduOptimizerDialogueMesEquipes],
  ['testRenduTelephoneOptimizerDialogueMesEquipes', testRenduTelephoneOptimizerDialogueMesEquipes],
  ['testRenduOptimizerDialogueEchapPris', testRenduOptimizerDialogueEchapPris],
  ['testRenduOptimizerDialogueChangementFormat', testRenduOptimizerDialogueChangementFormat],
  ['testRenduOptimizerCreationContenu', testRenduOptimizerCreationContenu],
  ['testRenduTelephoneOptimizerCreationContenu', testRenduTelephoneOptimizerCreationContenu],
  ['testRenduOptimizerRefusIdentitePerime', testRenduOptimizerRefusIdentitePerime],
  ['testRenduTelephoneOptimizerRefusIdentitePerime', testRenduTelephoneOptimizerRefusIdentitePerime],
  ['testRenduOptimizerRecetteLeadEquipe', testRenduOptimizerRecetteLeadEquipe],
  ['testRenduTelephoneOptimizerRecetteLeadEquipe', testRenduTelephoneOptimizerRecetteLeadEquipe],
  ['testRenduOptimizerLeadAncienHorsEquipe', testRenduOptimizerLeadAncienHorsEquipe],
  ['testRenduTelephoneOptimizerLeadAncienHorsEquipe', testRenduTelephoneOptimizerLeadAncienHorsEquipe],
  ['testRenduOptimizerContenuSansDeplacement', testRenduOptimizerContenuSansDeplacement],
  ['testRenduTelephoneOptimizerContenuSansDeplacement', testRenduTelephoneOptimizerContenuSansDeplacement],
  ['testRenduOptimizerLigneListe', testRenduOptimizerLigneListe],
  ['testRenduTelephoneOptimizerLigneListe', testRenduTelephoneOptimizerLigneListe],
  ['testRenduOptimizerCombatEffectifAffiche', testRenduOptimizerCombatEffectifAffiche],
  ['testRenduTelephoneOptimizerCombatEffectifAffiche', testRenduTelephoneOptimizerCombatEffectifAffiche],
  ['testOptimizerEquipesJetons', testOptimizerEquipesJetons],
  ['testThemesBlocs', testThemesBlocs],
  ['testThemesContrastes', testThemesContrastes],
  ['testThemeClairReglage', testThemeClairReglage],
  ['testRenduOptimizerBandesEquipesClair', testRenduOptimizerBandesEquipesClair],
  ['testRenduOptimizerBandesEquipesSombre', testRenduOptimizerBandesEquipesSombre],
  ['testRenduTelephoneOptimizerBandesEquipesClair', testRenduTelephoneOptimizerBandesEquipesClair],
  ['testRenduTelephoneOptimizerBandesEquipesSombre', testRenduTelephoneOptimizerBandesEquipesSombre],
  ['testRenduOptimizerAlerteDefilement', testRenduOptimizerAlerteDefilement],
  ['testRenduOptimizerAlerteCycleDeVie', testRenduOptimizerAlerteCycleDeVie],
  ['testRenduTelephoneOptimizerAlerteCycleDeVie', testRenduTelephoneOptimizerAlerteCycleDeVie],
  ['testRenduTelephoneOptimizerAlerteFermetures', testRenduTelephoneOptimizerAlerteFermetures],
  ['testRenduOptimizerPointGestes', testRenduOptimizerPointGestes],
  ['testRenduTelephoneOptimizerPointGestes', testRenduTelephoneOptimizerPointGestes],
  ['testRenduOptimizerPointReimport', testRenduOptimizerPointReimport],
  ['testRenduTelephoneOptimizerPointReimport', testRenduTelephoneOptimizerPointReimport],
  ['testRenduOptimizerPointCompteVide', testRenduOptimizerPointCompteVide],
  ['testRenduTelephoneOptimizerPointCompteVide', testRenduTelephoneOptimizerPointCompteVide],
  ['testRenduOptimizerPointSansMemoireChangementListe', testRenduOptimizerPointSansMemoireChangementListe],
  ['testRenduTelephoneOptimizerPointSansMemoireChangementListe', testRenduTelephoneOptimizerPointSansMemoireChangementListe],
  ['testRenduOptimizerPointSansMemoireListeSupprimee', testRenduOptimizerPointSansMemoireListeSupprimee],
  ['testRenduTelephoneOptimizerPointSansMemoireListeSupprimee', testRenduTelephoneOptimizerPointSansMemoireListeSupprimee],
  ['testOptimizerEquipesHookModificationAvecOrpheline', testOptimizerEquipesHookModificationAvecOrpheline],
  ['testOptimizerEquipesAjoutEquipeOrphelineNeBloquePasEquipeSaine', testOptimizerEquipesAjoutEquipeOrphelineNeBloquePasEquipeSaine],
  ['testWorktreeMesureCycle', testWorktreeMesureCycle],
  ['testWorktreeMesureRefus', testWorktreeMesureRefus],
  ['testWorktreeMesureLienPhysique', testWorktreeMesureLienPhysique],
  ['testSelectionFichiersInventaire', testSelectionFichiersInventaire],
  ['testSelectionFichiersChargeur', testSelectionFichiersChargeur],
  ['testSelectionFichiersCasReels', testSelectionFichiersCasReels],
  ['testSelectionFichiersTailwind', testSelectionFichiersTailwind],
  ['testSelectionFichiersGit', testSelectionFichiersGit],
  ['testExecutionProuveeCas', testExecutionProuveeCas],
  ['testExecutionProuveeEmplacement', testExecutionProuveeEmplacement],
  ['testExecutionProuveePointEntree', testExecutionProuveePointEntree],
  ['testExecutionTasDeLaSuite', testExecutionTasDeLaSuite],
];

// Un filtre passé en argument : on compare sur le nom mis à plat (sans tirets ni
// casse), pour que « speed-tune », « speedtune » et « SpeedTune » marchent tous.
function retenues(filtres: string[]): [string, () => void | Promise<void>][] {
  if (filtres.length === 0) return VERIFICATIONS;
  const plat = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  const cibles = filtres.map(plat);
  return VERIFICATIONS.filter(([nom]) => cibles.some((c) => plat(nom).includes(c)));
}

// Sélection par fichiers modifiés, écrite par `tests/run.mjs --depuis/--plage`
// (tests/selection.ts). Les noms d'un étalement ne se connaissent qu'ici : un
// groupe d'étalements se retrouve entre les entrées nommées qui le bornent.
function nomsSelectionnes(fichier: string) {
  const brut = JSON.parse(readFileSync(fichier, 'utf8')) as Selection;
  const raisons = new Map<string, string[]>();
  return { noms: nomsDeLaSelection(brut, raisons), brut, raisons };
}

function nomsDeLaSelection(brut: Selection, raisons: Map<string, string[]>): Set<string> | 'tout' {
  const { execution } = brut;
  if (execution.complet) return 'tout';
  const position = new Map(VERIFICATIONS.map(([n], i) => [n, i]));
  if (position.size !== VERIFICATIONS.length) throw new Error('sélection : noms en double dans le registre');
  const noms = new Set<string>();
  for (const n of execution.noms) {
    if (!position.has(n)) throw new Error(`sélection incohérente avec le registre : ${n} inconnu`);
    noms.add(n);
    raisons.set(n, brut.retenues?.find((r) => r.nom === n)?.raisons ?? ['sélection par fichiers']);
  }
  for (const g of execution.groupes) {
    const debut = g.avant === null ? -1 : position.get(g.avant);
    const fin = g.apres === null ? VERIFICATIONS.length : position.get(g.apres);
    if (debut === undefined || fin === undefined) throw new Error(`sélection incohérente avec le registre : bornes ${g.avant} / ${g.apres}`);
    const rs = brut.retenues?.filter((r) => r.genre === 'etalement' && g.etalements?.includes(r.identifiant ?? '')).flatMap((r) => r.raisons) ?? [];
    for (let i = debut + 1; i < fin; i++) {
      const nom = VERIFICATIONS[i][0];
      noms.add(nom);
      raisons.set(nom, ['groupe d’étalements : ' + (rs.join(' ; ') || 'sélection par fichiers')]);
    }
  }
  return noms;
}

// Racine du dépôt : `import.meta.url` est défini à la construction (tests/selection.ts).
const RACINE = fileURLToPath(new URL('..', import.meta.url));

async function main() {
  const { filtres, selection, manifeste, lister, maxEntrees, lot } = lireArguments(process.argv.slice(2));
  const parNom = filtres.length > 0 ? retenues(filtres) : [];
  if (filtres.length > 0 && parNom.length === 0) {
    console.error(
      `
[31mAucune vérification ne correspond à[0m ${filtres.join(' ')}
` +
        `Disponibles : ${VERIFICATIONS.map(([n]) => n).join(', ')}`
    );
    process.exit(1);
  }
  // Avec une sélection, l'union de la sélection et des filtres, dans l'ordre du
  // registre (les prérequis d'ordre en dépendent).
  // L'attendu se fixe sur ce qui est annoncé (registre, filtres, sélection) ;
  // la liste lancée s'en déduit. Les deux sont comparés après l'exécution.
  let liste = filtres.length > 0 ? parNom : VERIFICATIONS;
  let attendues = liste.map(([n]) => n);
  let detail: Selection | null = null;
  let raisonsFichiers = new Map<string, string[]>();
  if (selection !== null) {
    const { noms: choisis, brut, raisons } = nomsSelectionnes(selection);
    raisonsFichiers = raisons;
    detail = brut;
    if (choisis !== 'tout') {
      for (const [n] of parNom) choisis.add(n);
      const rang = new Map(VERIFICATIONS.map(([nom], i) => [nom, i]));
      attendues = [...choisis].sort((a, b) => rang.get(a)! - rang.get(b)!);
      liste = VERIFICATIONS.filter(([n]) => choisis.has(n));
    } else {
      liste = VERIFICATIONS;
      attendues = liste.map(([n]) => n);
    }
  }
  // Le lot se prend en dernier, sur la liste finale : les lots se partagent
  // exactement ce que la même commande lancerait sans `--lot`.
  const avantLot = liste.length;
  if (lot) {
    const noms = new Set(nomsDuLot(liste.map(([n]) => n), lot, PREREQUIS));
    liste = liste.filter(([n]) => noms.has(n));
    attendues = attendues.filter((n) => noms.has(n));
    console.log(`Lot ${lot.numero}/${lot.total} : ${liste.length} entrée(s) sur ${avantLot}.`);
  }
  // Le même registre développé et la même liste servent à annoncer, compter et lancer.
  const raisons = new Map<string, string[]>();
  for (const [nom] of liste) {
    const rs: string[] = [];
    if (selection === null && filtres.length === 0) rs.push('suite complète');
    if (parNom.some(([n]) => n === nom)) rs.push('filtre par nom : ' + filtres.filter((f) => retenues([f]).some(([n]) => n === nom)).join(', '));
    if (detail?.execution?.complet) rs.push('suite complète : ' + (detail.causes?.join(' ; ') || 'repli de sélection'));
    rs.push(...raisonsFichiers.get(nom) ?? []);
    if (detail && rs.length === 0) rs.push('sélection par fichiers : groupe d’étalements');
    raisons.set(nom, rs);
  }
  if (lister || maxEntrees !== null) {
    console.log(`Entrées finales (${liste.length}/${VERIFICATIONS.length}) :`);
    for (const [nom] of liste) console.log('  ' + nom + ' — ' + raisons.get(nom)!.join(' ; '));
  }
  if (maxEntrees !== null && liste.length > maxEntrees) {
    console.error(`Refus : ${liste.length} entrées retenues, --max-entrees ${maxEntrees} dépassé ; aucune vérification lancée.`);
    process.exit(2);
  }
  if (lister) { console.log('Prévisualisation : aucune vérification lancée.'); return; }
  // L’Execution et son manifeste n’existent qu’après les gardes, jamais en prévisualisation.
  let execution: Execution;
  try {
    execution = new Execution({ racine: RACINE, manifeste, registre: VERIFICATIONS.map(([n]) => n), bilan, debutVerification });
  } catch (e) {
    if (e instanceof RefusManifeste) { console.error(`Refus : ${e.message}`); process.exit(2); }
    throw e;
  }
  execution.fixer(attendues, {
    mode: selection !== null ? 'fichiers modifiés' : filtres.length > 0 ? 'filtres' : 'suite complète',
    filtres,
    lot,
    detail,
  });
  if (liste.length === 0) console.log('Sélection vide : aucune vérification à lancer.');
  if (filtres.length > 0 || avantLot < VERIFICATIONS.length) {
    console.log(
      `[33mVérifications ciblées[0m (${liste.length}/${VERIFICATIONS.length}) : ` +
        (process.argv.includes('--silencieux') ? '(liste omise : --silencieux)' : liste.map(([n]) => n).join(', ')) +
        `
[33m⚠️  La suite complète tourne dans la CI de la pull request.[0m
`
    );
  }
  process.exit(await execution.lancer(liste));
}

main().catch((err) => {
  console.error('\n\x1b[31mLes vérifications se sont interrompues :\x1b[0m', err);
  process.exit(1);
});
