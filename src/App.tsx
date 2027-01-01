import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, Gauge, Save, SunMoon, FilePlus, FolderOpen, AlertTriangle } from 'lucide-react';
import Palette, { RecherchePalette } from './components/Palette';
import DrapeauLangue from './components/DrapeauLangue';
import { resultatsPalette } from './components/palette/recherchePalette';
import MonsterDetailDialog from './components/MonsterDetailDialog';
import { autreForme, jumeauDeCollab } from './lib/monsterForms';
import { choixTheme, setTheme } from './hooks/useTheme';
import { choixMesure, setRuneMetric } from './hooks/useRuneMetric';
import { setChoixLangue, useTraduction } from './hooks/useLangue';
import { LANGUES, NOM_LANGUE } from './i18n';
import type { DeckInitial } from './hooks/useSpeedTune';
import { DIALOGUES, PAGES } from './pages/chargeurs';
import { aPanneau, coteDe, memePage, parseHash, type Navigation } from './pages/routes';
import { construireMenus } from './components/menus';
import PiedDePage from './components/PiedDePage';
import { composantALaDemande, dialogueALaDemande } from './components/composantALaDemande';
import OptimizerImportRapport from './components/outils/OptimizerImportRapport';
import Sidebar, { LARGEUR_SIDEBAR, LARGEUR_SIDEBAR_RETRACTEE, SidebarLien, useSidebarRetractee } from './components/Sidebar';
import MobileTabs from './components/MobileTabs';
import MobileNavSheet from './components/MobileNavSheet';
import TopBar from './components/TopBar';
import SidebarCompte, { SidebarParametres } from './components/SidebarCompte';
import SidebarSearch from './components/SidebarSearch';
import MobileNotice from './components/MobileNotice';
import { loadAccount, saveAccount } from './lib/accountStore';
import {
  CLES_COMMUNES,
  CLES_SESSION,
  compteDeSession,
  composerSession,
  ecrireSession,
  empreinteTravail,
  lireSession,
  nomFichierSession,
  Session,
  travailNonSauvegarde,
} from './lib/session';
import { photoOptimizer, restaurerOptimizer } from './lib/sessionOptimizer';
import { sessionChargee } from './lib/chargementSession';
import {
  dialogueMasque,
  lireTravail,
  persistenceEnabled,
  purgeDonneesConservees,
  setDialogueMasque,
  persistenceChoisie,
  setPersistence,
  storageAvailable,
  useStockagePlein,
} from './hooks/usePersistence';
import { ConfirmDialog, KeepAccountDialog, Modale } from './ui/Dialogs';
import { useEquipesEnregistrees } from './hooks/useEquipesEnregistrees';
import type { DemandeEquipeOptimizer } from './lib/importEquipesEnregistrees';
import type { ContexteSourcesEquipes } from './lib/sourcesEquipesEnregistrees';
import { indexerInventaire } from './lib/equipesEnregistrees';
import type { MembreDEquipe } from './lib/triArtefacts';
import { FournisseurNotification, useNotifier } from './ui/Notification';
import { Bouton, DeuxVolets } from './ui';
import VoletEcran from './components/VoletEcran';
import { useMediaQuery } from './hooks/useMediaQuery';
import {
  activer as activerVolet,
  basculerPartage,
  basculerVerrou,
  CLE_ECRAN_PARTAGE,
  Cote,
  coteVide,
  EtatVolets,
  ETAT_VOLETS_INITIAL,
  fermer as fermerVolet,
  inverser as inverserVolets,
  largeurMinVolet,
  naviguer as naviguerVolets,
  oppose,
  ouvrirACote,
  PageVolet,
  seuilPartage,
  Transition,
} from './lib/volets';
import { useSessionEnCours } from './hooks/useSessionEnCours';
import MiseAJourBureau from './components/MiseAJourBureau';
import MiseAJourPlugin from './components/MiseAJourPlugin';
import SuiviSwex from './components/SuiviSwex';
import { DirectSwexContext, useCompteDirect } from './hooks/useCompteDirect';
import { useMarqueursJeu } from './hooks/useMarqueursJeu';
import ChangementCompteDialog from './components/ChangementCompteDialog';
import EchecLangue from './components/EchecLangue';
import { OuvrirInvocateur } from './hooks/useEtatSwex';
import { estBureau, messageEchecChargement, messageEchecSession, selonSupport, sessionBureau, swex, type EchecSession } from './lib/bureau';
import { ArtifactDetail, CraftLine, Monster, RelicDetail, RuneDetail } from './types';
import { useMonsters } from './hooks/useMonsters';
import { useCustomMonsters } from './hooks/useCustomMonsters';
import { useGestionnaire } from './hooks/useStable';
import { useRtaState } from './hooks/useRtaState';
import { EquipesAreneContext, useEquipesArene, useSiegeState } from './hooks/useSiegeState';
import { useRunesDimension } from './hooks/useRunesDimension';
import { useSiegeRecos } from './hooks/useSiegeRecos';
import { remonterEnHaut } from './hooks/useScrollBloque';
import { useOptimizerState } from './hooks/useOptimizerState';
import { avecNavigationImportOptimizer } from './lib/actionImportOptimizer';
import type { RapportImportOptimizer } from './lib/importEquipes';
import { useOptimizerLists } from './hooks/useOptimizerLists';
import { ExclusionSourceData } from './lib/optimizerExclusion';
import { reverifierStockageOptimizer, type EquipeOptimizer, type StockageOptimizer } from './lib/optimizerMemberStorage';
import { acquerirIdentitesMembres } from './lib/optimizerRattachement';
import { collectOwnedBuilds, collectOwnedTeams, countCopiesByCom2us } from './lib/ownedBuilds';
import {
  BoxMonster,
  parseAccountJson,
  parseAccountExportDate,
  parseAccountWizardName,
  parseAccountSource,
  parseSiegeDefense,
  parseSiegeOffense,
  parseArenaDecks,
  parseDecksEnregistres,
  parseArtefactsRta,
  type DeckArene,
  type DeckEnregistreImporte,
  parseDimensionRunes,
  parseAccountBox,
  parseAccountInventory,
  parseUsedRuneIdsParPerimetre,
  parseRuneMarkerLabels,
  parseWizardId,
  RunesUtilisees,
  runesUtiliseesVides,
} from './lib/importAccount';
import {
  mapRtaItems,
  mapSiegeTeams,
  mapBoxMonsters,
  BoxItem,
  equipesAreneClassique,
  equipesDimension,
  pageIncomplete,
  planExportSuivi,
  type PageRattrapable,
} from './lib/applyAccount';
import { photographierMemoire, reinitialiserSticky, useStickyState } from './hooks/useStickyState';
import { PREFIXE_SPEED_TUNE } from './hooks/useSpeedTune';
import { hashVue, vueParDefaut, vueValide, type CleNavigation } from './lib/accountViews';
import { SymboleLogo } from './components/Logo';

// Les pages, chargées à la demande (src/pages/chargeurs.ts).
const HomePage = composantALaDemande(PAGES.accueil, (m) => m.default);
const BestiaryPage = composantALaDemande(PAGES.bestiaire, (m) => m.default);
const RtaPage = composantALaDemande(PAGES.rta, (m) => m.default);
const SiegePage = composantALaDemande(PAGES.siege, (m) => m.default);
const ArenePage = composantALaDemande(PAGES.arene, (m) => m.default);
const RunesDimensionPage = composantALaDemande(PAGES.arene, (m) => m.RunesDimensionPage);
const AccountPage = composantALaDemande(PAGES.compte, (m) => m.default);
const ObjectifsSection = composantALaDemande(PAGES.objectifs, (m) => m.default);
const EquipesSection = composantALaDemande(PAGES.equipes, (m) => m.default);
const OutilsPage = composantALaDemande(PAGES.outils, (m) => m.default);
const MechanicsPage = composantALaDemande(PAGES.mecaniques, (m) => m.default);
const ReleasesPage = composantALaDemande(PAGES.nouveautes, (m) => m.default);
const TelechargerPage = composantALaDemande(PAGES.telecharger, (m) => m.default);
const BotDiscordPage = composantALaDemande(PAGES.botDiscord, (m) => m.default);
const SwExporterPage = composantALaDemande(PAGES.swExporter, (m) => m.default);
const SettingsPage = composantALaDemande(PAGES.parametres, (m) => m.default);
const SpeedTuneModale = dialogueALaDemande(DIALOGUES.speedTune, (m) => m.default);

// ⚠️ La notification « … · Annuler » enveloppe toute
// l'app : un geste qui se défait peut venir de n'importe quel écran. Posée
// AU-DESSUS d'`Application`, qui notifie elle aussi (« Session enregistrée »).
export default function App() {
  return (
    <FournisseurNotification>
      <Application />
    </FournisseurNotification>
  );
}

function Application() {
  // Les textes de l'interface dans la langue affichée ; `nomNav` nomme une
  // destination de la navigation par sa clé.
  const textes = useTraduction();
  const nomNav = (c: CleNavigation) => textes.navigation[c];
  const data = useMonsters();
  const custom = useCustomMonsters();

  // États remontés ici pour qu'un import unique alimente toutes les pages à la
  // fois (page courante affichée + les autres en arrière-plan).
  const rta = useRtaState();
  const siegeDef = useSiegeState('defense');
  const siegeOff = useSiegeState('offense');
  const areneDef = useEquipesArene('defense');
  const areneOff = useEquipesArene('offense');
  const areneInter = useEquipesArene('interserveur');
  const areneDimDef = useEquipesArene('dimension-defense');
  const areneDimOff = useEquipesArene('dimension-offense');
  const runesDimension = useRunesDimension();
  // Pour le speed tuning, où qu'il s'ouvre (voir EquipesAreneContext).
  const equipesArene = useMemo(
    () => ({
      defense: areneDef.state.teams,
      offense: areneOff.state.teams,
      interserveur: areneInter.state.teams,
      'dimension-defense': areneDimDef.state.teams,
      'dimension-offense': areneDimOff.state.teams,
    }),
    [areneDef.state.teams, areneOff.state.teams, areneInter.state.teams, areneDimDef.state.teams, areneDimOff.state.teams]
  );
  const recos = useSiegeRecos();
  // Listes de travail de l'Optimizer — SÉPARÉES de `useOptimizerState`,
  // voir useOptimizerLists.ts : c'est la seule part de l'écran Optimizer qui
  // persiste sur disque.
  const optimizerLists = useOptimizerLists();
  const stockageAvantImportRef = useRef<StockageOptimizer | null>(null);
  const compteReimporteRef = useRef<{ box: BoxItem[]; runes: RuneDetail[] } | null>(null);

  // Compte (box + inventaire runes/artéfacts). En mémoire, et **conservé sur
  // l'appareil** si l'utilisateur l'a demandé dans le menu ⚙ (voir
  // docs/02-app/transverse/).
  const [box, setBox] = useState<BoxItem[]>([]);
  const [runes, setRunes] = useState<RuneDetail[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactDetail[]>([]);
  const [relics, setRelics] = useState<RelicDetail[]>([]);
  const [crafts, setCrafts] = useState<CraftLine[]>([]);
  // Runes UTILISÉES, par périmètre (posées sur un monstre d'un deck ou en RTA —
  // voir `parseUsedRuneIdsParPerimetre`). ⚠️ Instancié ICI, comme le reste du
  // compte : les decks ne vivent que dans l'export brut, cette liste est la
  // seule trace qu'il en reste une fois l'import terminé.
  const [usedRuneIds, setUsedRuneIds] = useState<RunesUtilisees>(runesUtiliseesVides);
  // Occupation par rid de relique (nombre d'unités portant chaque pièce) —
  // même raison de stockage que `usedRuneIds` : calculée à l'import, l'export
  // brut n'est jamais conservé.
  const [relicUsageById, setRelicUsageById] = useState<Record<number, number>>({});
  // Libellés des marqueurs de runes (`parseRuneMarkerLabels`) — même raison :
  // `markers` ne vit que dans l'export brut.
  const [runeMarkerLabels, setRuneMarkerLabels] = useState<Record<number, string>>({});
  // Les decks d'arène, sources de « Mes équipes ». `null` : pas lus (compte
  // conservé avant ce champ) — distinct d'un compte qui n'en a aucun.
  const [arenaDecks, setArenaDecks] = useState<DeckArene[] | null>(null);
  const [decksEnregistres, setDecksEnregistres] = useState<DeckEnregistreImporte[] | null>(null);
  // Les artéfacts des presets RTA (`parseArtefactsRta`) : le tri ne les vend pas. `null` : pas lus.
  const [artefactsRta, setArtefactsRta] = useState<number[] | null>(null);
  // « Mes équipes » : ici, comme les listes de l'Optimizer, pour que la page
  // et l'Optimizer partagent les mêmes équipes et que la session les emporte.
  const equipesEnregistrees = useEquipesEnregistrees();

  // Un nouveau compte importé (`appliquerImport`, `setBox` avec une NOUVELLE
  // référence) rend obsolètes les « Critères de recherche »/« Combinaisons
  // trouvées » de l'Optimizer — autre monstre possible, autre pool de runes.
  // ⚠️ Ici, dans App.tsx (jamais démonté), pas dans OptimizerSection.tsx
  // (démontée à chaque changement d'onglet — voir son commentaire de tête) :
  // importer un compte pendant qu'on est sur un AUTRE onglet doit quand même
  // vider l'Optimizer, pas seulement quand on l'a sous les yeux au moment de
  // l'import. Ignore la toute première exécution (montage) : `box` n'a pas
  // encore de valeur « précédente » à comparer, et l'Optimizer démarre de
  // toute façon déjà vide.
  const boxMountedRef = useRef(false);
  // ⚠️ `boxMountedRef` ne protège QUE
  // le tout premier rendu (`box` encore à `[]`) — la RELECTURE du compte
  // conservé (voir l'effet d'hydratation plus bas, `setBox`/`setRunes` dans
  // le `.then()` de `loadAccount()`) arrive forcément APRÈS ce premier rendu,
  // donc APRÈS que `boxMountedRef.current` soit déjà passé à `true` : sans
  // autre garde, cet effet la prendrait pour un VRAI réimport. À CHAQUE
  // rechargement de page avec un compte conservé, `resetSearch()` + la
  // revérification des listes de travail se déclencheraient alors à tort, avec
  // le message « … dans le compte réimporté » alors qu'aucun réimport n'a
  // eu lieu. L'acquisition des identités au chargement est traitée séparément.
  // `hydrationJustAppliedRef` : posé au moment précis où l'effet d'hydratation
  // écrit `box`/`runes` depuis le stockage, consommé ICI — seule cette
  // écriture-là doit être ignorée, un VRAI réimport (même juste après) continue
  // de tout redéclencher normalement.
  const hydrationJustAppliedRef = useRef(false);
  useEffect(() => {
    if (!boxMountedRef.current) {
      boxMountedRef.current = true;
      return;
    }
    if (hydrationJustAppliedRef.current) {
      hydrationJustAppliedRef.current = false;
      return;
    }

    // À chaque réimport, rattacher les membres par leur espèce connue,
    // conserver les instantanés des builds et annoncer chaque déplacement
    // ainsi que les runes disparues dans le message d'import.
    if (optimizerLists.members.length > 0 || optimizerLists.validated.length > 0 || optimizerLists.memories.size > 0 || optimizerLists.teams.length > 0) {
      const monsterById = new Map<string, Monster>();
      for (const mon of allMonsters) monsterById.set(String(mon.id), mon);
      const data: ExclusionSourceData = {
        box,
        rtaEntries: rta.state.entries,
        siegeDefenseTeams: siegeDef.state.teams,
        siegeOffenseTeams: siegeOff.state.teams,
        monsterById,
      };
      // La garde du compte vide porte sur les données Box/runes ; elle reste
      // valable au second montage de StrictMode et pendant l'hydratation.
      const runeIds = new Set(runes.map((r) => r.id));
      const resultat = reverifierStockageOptimizer(stockageAvantImportRef.current ?? optimizerLists, data, runeIds, textes, new Set(artifacts.map(a => a.id)));
      stockageAvantImportRef.current = null;
      if (resultat.rapport.compteVide) return;
      compteReimporteRef.current = { box, runes };
      if (resultat.stockage !== optimizerLists) optimizerLists.replaceAfterRevalidation(resultat.stockage);
      garderCriteres(() => optimizer.appliquerReverificationMembres(resultat.stockage, resultat.rapport, data, runeIds));
      if (resultat.rapport.messages.length > 0) {
        setImportMsg((prev) => ({
          ok: prev?.ok ?? true,
          text:
            `${prev?.text ?? ''} ⚠️ ${resultat.rapport.messages.join(' ')}`,
        }));
      }
    } else {
      stockageAvantImportRef.current = null;
      compteReimporteRef.current = { box, runes };
      garderCriteres(() => optimizer.resetSearch('compte'));
    }
  }, [box, runes, artifacts]);
  // Le premier export reçu après être revenu sur un compte n'efface pas les
  // critères de l'Optimizer qu'on vient de reprendre : c'est le même joueur, qui
  // s'est reconnecté. Une rune imposée partie entre-temps est oubliée.
  const criteresAGarder = useRef(false);
  function garderCriteres(effacer: () => void) {
    const photo = criteresAGarder.current ? photoOptimizer(optimizer) : null;
    criteresAGarder.current = false;
    effacer();
    if (!photo) return;
    const presentes = new Set(runes.map((r) => r.id));
    const imposees = Object.entries(photo.lockedRunes as Record<string, number>).filter(([, id]) => presentes.has(id));
    restaurerOptimizer(optimizer, { ...photo, lockedRunes: Object.fromEntries(imposees) });
  }

  // Identité du DERNIER compte importé cette session (`wizard_id`, voir
  // parseWizardId) — comparée dans `appliquerImport` pour réinitialiser
  // l'exclusion manuelle de runes de l'Optimizer UNIQUEMENT sur un compte
  // réellement différent, jamais sur un simple réexport (même wizard_id,
  // seule la date d'export change). `null` : rien d'importé pour l'instant
  // cette session. Relu avec le compte conservé (`StoredAccount.wizardId`).
  // C'est aussi le nom sous lequel son travail se range (`changerDeCompte`).
  const wizardIdRef = useRef<number | null>(null);

  // Box telle que sortie de l'extracteur, avant résolution en monstres. C'est
  // ELLE qu'on enregistre : un `BoxItem` embarque l'objet `Monster` et figerait
  // la correspondance com2usId → monstre au moment de l'import.
  const rawBoxRef = useRef<BoxMonster[]>([]);

  // Vrai tant qu'on relit le compte conservé. ⚠️ Sans cet état, l'accueil
  // afficherait « ton compte n'est pas chargé » pendant les quelques dizaines de
  // millisecondes de lecture, puis tout apparaîtrait : on croit à une perte de
  // données, puis à un miracle.
  // Une session chargée à ce démarrage porte son compte : il se relit aussi
  // conservation refusée (src/lib/chargementSession.ts).
  const [accountHydrating, setAccountHydrating] = useState(
    () => sessionChargee() !== null || (persistenceEnabled() && storageAvailable())
  );
  // Un import manuel pendant l'hydratation doit gagner : la lecture en cours ne
  // doit pas écraser le fichier que l'utilisateur vient de déposer.
  const importedManuallyRef = useRef(false);

  // Date de l'EXPORT chargé (`tvalue`), affichée dans le menu ⚙. Vaut aussi pour
  // un compte simplement en mémoire : elle dit l'âge des DONNÉES, pas celui de
  // l'enregistrement.
  const [accountExportedAt, setAccountExportedAt] = useState<number | null>(null);

  // Nom du joueur dont le compte est chargé (`wizard_info.wizard_name`).
  // ⚠️ On peut jongler entre plusieurs exports — le sien, celui d'un ami dont
  // on compare les runes — et rien ne disait lequel était affiché.
  const [accountName, setAccountName] = useState<string | null>(null);

  const [nav, setNav] = useState(() => parseHash());
  const { route, accountSub, accountView, siegeTab, toolSub } = nav;

  // Écran d'où l'on vient, pour que le bouton ⚙ RAMÈNE là où on était.
  //
  // ⚠️ Un lien seul ne permettait pas de sortir des paramètres : on y entrait
  // sans pouvoir en revenir autrement qu'en choisissant une autre destination.
  // Le bouton bascule donc — il ouvre, puis il referme.
  //
  // ⚠️ Une `ref` et non un état : sa mise à jour ne doit RIEN redessiner, et
  // elle se fait dans l'effet de navigation lui-même.
  const avantParametres = useRef<string>('#/');
  // Hash courant, tenu à jour par l'effet de navigation : c'est LUI qu'on
  // mémorise en entrant dans les paramètres, pas `window.location.hash`, qui
  // porte déjà la destination au moment où l'événement arrive.
  const hashCourant = useRef<string>(window.location.hash || '#/');

  // Écran partagé, au bureau (src/lib/volets.ts). ⚠️ L'adresse reste celle du
  // volet ACTIF : `route` et ses sous-routes décrivent donc toujours la page de
  // ce volet, et toute la navigation existante va à lui sans le savoir. L'état
  // ne tient que l'AUTRE volet, le côté actif, le verrou et la largeur.
  const [volets, setVolets] = useStickyState<EtatVolets>(CLE_ECRAN_PARTAGE, ETAT_VOLETS_INITIAL);
  // Le corps de chaque volet, qui défile seul : remis en haut quand sa page change.
  const corpsVolets = useRef<Record<Cote, HTMLDivElement | null>>({ gauche: null, droite: null });
  // Lus par l'écouteur de navigation, abonné une fois par route : sans ces
  // références il lirait l'état du rendu où il s'est abonné.
  const voletsRef = useRef(volets);
  const filCourant = useRef<string[]>([]);
  const voletsAffiches = useRef(false);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [askKeep, setAskKeep] = useState(false);
  // Fichier déposé, en attente de confirmation de remplacement.
  const [importEnAttente, setImportEnAttente] = useState<string | null>(null);
  // Confirmations à l'écran : purge globale (⚙), et refus de conservation alors
  // qu'on conservait déjà (la valeur portée est « ne plus me montrer »).
  const [purgeGlobale, setPurgeGlobale] = useState(false);

  // La session en cours (application de bureau), « Session enregistrée », et
  // le message d'une écriture qui a échoué.
  const sessionEnCours = useSessionEnCours();
  const notifier = useNotifier();
  const [echecSession, setEchecSession] = useState<EchecSession | null>(null);

  // Panneau d'actions de la page, sous `lg`. ⚠️ L'état vit ICI parce que le
  // bouton (barre d'onglets) et le contenu (la page) sont deux sous-arbres
  // distincts : seul leur ancêtre commun peut les relier.
  const [menuPageOuvert, setMenuPageOuvert] = useState(false);
  // Monstre de l'Optimizer dont la ligne est sortie de l'écran (téléphone).
  const [monstreOptions, setMonstreOptions] = useState<Monster | null>(null);

  // Navigation de second niveau sur téléphone : le TITRE de la section dont on
  // choisit la sous-section, `null` si le panneau est fermé (voir
  // MobileNavSheet). ⚠️ Même raison que ci-dessus : le déclencheur est dans la
  // barre d'onglets, le contenu vient des sections — seul leur ancêtre commun
  // peut les relier.
  const [navMobileOuverte, setNavMobileOuverte] = useState<string | null>(null);

  // ⚠️ La page ne suffit pas à décider si le bouton « Options » s'affiche : sur
  // « Mon compte », seules les vues qui étalent une GRILLE de tuiles y gagnent —
  // la Liste et l'Optimisation. Le résumé et la comparaison n'ont pas de quoi
  // remplir la place, et les courbes se réduiraient à un graphe et deux réglages.
  // ⚠️ Les COURBES en sont exclues, alors qu'elles ont des filtres. Descendus
  // dans le tiroir, ils laissaient un écran qui ne porte plus qu'un graphe et
  // deux réglages : la page paraît vide, et le bouton flottant annonce un
  // contenu qu'on ne devine pas. La Liste et l'Optimisation, elles, ont des
  // milliers de tuiles à montrer — chaque rangée de filtre leur prend un écran de
  // résultats. **Avoir des filtres ne suffit donc pas : il faut aussi que la page
  // ait de quoi remplir la place qu'ils libèrent.**
  const pageAPanneau = aPanneau(nav);

  // Écran partagé : le panneau d'actions d'un volet ÉTROIT, qui a pris la mise
  // en page de téléphone de sa page (voir VoletEcran). Un par volet : celui du
  // volet ouvert, ou `null`.
  const [menuVolet, setMenuVolet] = useState<Cote | null>(null);
  // Les gestes de chaque panneau, d'identité fixe : les pages les reçoivent.
  const gestesMenu = useMemo(() => ({
    page: { ouvrir: () => setMenuPageOuvert(true), fermer: () => setMenuPageOuvert(false) },
    gauche: { ouvrir: () => setMenuVolet('gauche'), fermer: () => setMenuVolet(null) },
    droite: { ouvrir: () => setMenuVolet('droite'), fermer: () => setMenuVolet(null) },
  }), []);

  // Le panneau se referme à chaque changement d'écran : ses actions portent sur
  // celui qu'on vient de quitter. ⚠️ `accountSub`/`accountView`/`siegeTab`/
  // `toolSub` en font partie — ce sont des écrans à part entière, avec chacun
  // ses filtres, et rester ouvert sur ceux du précédent afficherait des
  // contrôles sans rapport.
  useEffect(() => {
    setMenuPageOuvert(false);
    setMenuVolet(null);
  }, [route, accountSub, accountView, siegeTab, toolSub]);

  // ⚠️ Le panneau de NAVIGATION se referme aux mêmes changements. Il se ferme
  // déjà au clic sur une destination (voir MobileNavSheet), mais pas quand la
  // page change autrement — retour arrière du navigateur, lien depuis l'accueil,
  // recherche de navigation. Il serait alors resté ouvert par-dessus l'écran
  // qu'on vient d'atteindre.
  useEffect(
    () => setNavMobileOuverte(null),
    [route, accountSub, accountView, siegeTab]
  );

  // Repli de la barre latérale. Vit ici et non dans `Sidebar` : le CONTENU doit
  // décaler sa marge en même temps, sinon la barre se replie sur une colonne de
  // vide.
  const [sidebarRetractee, setSidebarRetractee] = useSidebarRetractee();
  const [purgeApresRefus, setPurgeApresRefus] = useState<boolean | null>(null);


  // Monstres officiels + monstres créés à la main (RTA & Siège).
  const allMonsters = useMemo(
    () => [...data.monsters, ...custom.customMonsters],
    [data.monsters, custom.customMonsters]
  );

  const optimizerData = useMemo<ExclusionSourceData>(() => ({ box,
    rtaEntries: rta.state.entries, siegeDefenseTeams: siegeDef.state.teams,
    siegeOffenseTeams: siegeOff.state.teams,
    monsterById: new Map(allMonsters.map(mon => [String(mon.id), mon])),
  }), [box, rta.state.entries, siegeDef.state.teams, siegeOff.state.teams, allMonsters]);
  const optimizerRuneIds = useMemo(() => new Set(runes.map(r => r.id)), [runes]);
  const optimizer = useOptimizerState({ lists: optimizerLists, data: optimizerData, runeIds: optimizerRuneIds,
    reverificationEnAttente: () => stockageAvantImportRef.current !== null });
  const [rapportExportOptimizer, setRapportExportOptimizer] = useState<RapportImportOptimizer | null>(null);
  // ⚠️ D'identité fixe (`useGestionnaire`), comme tout geste donné à une page :
  // une recherche en cours change `optimizer` sans cesse, et redessinerait la
  // page ouverte à chaque pas.
  const importerEquipeFlottant = useGestionnaire(avecNavigationImportOptimizer(optimizer.importerEquipe, () => {
    window.location.hash = '#/outils/optimizer';
  }));
  // Le point d'entrée possède le rapport, même si une modale couvre l'Optimizer.
  const importerEquipe = useGestionnaire(avecNavigationImportOptimizer(optimizer.importerEquipe, () => {
    window.location.hash = '#/outils/optimizer';
  }, setRapportExportOptimizer));
  useEffect(() => {
    // L'hydratation du compte conservé acquiert les identités historiques.
    // Un réimport a déjà acquis ses identités avant le remplacement du compte.
    if (!box.length && !runes.length || stockageAvantImportRef.current
      || compteReimporteRef.current?.box === box && compteReimporteRef.current.runes === runes) return;
    const acquis = acquerirIdentitesMembres(optimizerLists, optimizerData);
    if (acquis !== optimizerLists) optimizerLists.replaceAfterRevalidation(acquis);
  }, [optimizerData, optimizerLists, box, runes]);

  // Index com2usId → monstre, pour mapper les unités d'un export de compte.
  const monsterByCom2us = useMemo(() => {
    const m = new Map<number, Monster>();
    for (const mon of allMonsters) if (mon.com2usId != null) m.set(mon.com2usId, mon);
    return m;
  }, [allMonsters]);

  // Application de bureau : le compte EN DIRECT, lu dans le fichier live du
  // plugin SWEX. Donné à « Mon compte » seulement, interrupteur activé ; le
  // compte de l'app ne change qu'à « Mettre à jour » (page SW Exporter), qui
  // l'applique comme un nouvel export du dossier SWEX.
  const { direct, enDirect } = useCompteDirect(monsterByCom2us, rafraichirCompte);

  // « Direct » coupé, « Mon compte » suit quand même les marqueurs posés en jeu.
  const marques = useMarqueursJeu(runes, runeMarkerLabels);

  // « Mes équipes » : ses sources, l'inventaire de comparaison et les listes
  // de l'Optimizer pour l'aller-retour (docs/02-app/compte/feat-equipes.md).
  const compteCharge = box.length > 0 || runes.length > 0;
  const contexteEquipes = useMemo<ContexteSourcesEquipes>(() => ({ box,
    siegeDefenseTeams: siegeDef.state.teams, siegeOffenseTeams: siegeOff.state.teams, rta: rta.state, arenaDecks, decksEnregistres, compte: compteCharge,
    monsterById: optimizerData.monsterById, monsterByCom2us }),
  [box, siegeDef.state.teams, siegeOff.state.teams, rta.state, arenaDecks, decksEnregistres, compteCharge, optimizerData.monsterById, monsterByCom2us]);
  // Les monstres des équipes : le tri des artéfacts compte ce qu'ils jouent.
  const membresEquipes = useMemo<(MembreDEquipe | null)[]>(() => [
    ...(arenaDecks ?? []).flatMap((d) => d.slots),
    ...(decksEnregistres ?? []).flatMap((d) => d.slots),
    ...[...siegeDef.state.teams, ...siegeOff.state.teams].flatMap((t) => t.slots.filter((s) => s.monsterId)),
    ...equipesEnregistrees.equipes.flatMap((e) => e.monstres),
  ], [arenaDecks, decksEnregistres, siegeDef.state.teams, siegeOff.state.teams, equipesEnregistrees.equipes]);
  const inventaireEquipes = useMemo(() => (compteCharge ? indexerInventaire(runes, artifacts, relics) : null),
    [compteCharge, runes, artifacts, relics]);
  const optimizerPourEquipes = useMemo(() => ({ data: optimizerData, stockage: {
    identities: optimizerLists.identities, lists: optimizerLists.lists, members: optimizerLists.members,
    validated: optimizerLists.validated, memories: optimizerLists.memories, teams: optimizerLists.teams,
    listContents: optimizerLists.listContents, rejets: optimizerLists.rejets } }),
  [optimizerData, optimizerLists.identities, optimizerLists.lists, optimizerLists.members, optimizerLists.validated,
    optimizerLists.memories, optimizerLists.teams, optimizerLists.listContents, optimizerLists.rejets]);
  // La fenêtre d'import de l'Optimizer lit aussi les decks de l'export et Mes équipes.
  const importCommunOptimizer = useMemo(() => ({ ctx: contexteEquipes, equipes: equipesEnregistrees.equipes }),
    [contexteEquipes, equipesEnregistrees.equipes]);
  // La première équipe créée ou importée pose la question de conservation,
  // tant qu'elle n'a jamais été tranchée.
  const demanderConservationEquipes = useCallback(() => {
    if (!persistenceChoisie() && storageAvailable()) setAskKeep(true);
  }, []);
  // « Enregistrer dans Mes équipes » depuis une équipe de l'Optimizer : Mes
  // équipes s'ouvre et décide, après sa relecture, de la mise à jour de
  // l'équipe liée ou de la création d'une nouvelle.
  const [demandeOptimizer, setDemandeOptimizer] = useState<DemandeEquipeOptimizer | null>(null);
  const oublierDemandeOptimizer = useCallback(() => setDemandeOptimizer(null), []);
  const enregistrerEquipeOptimizer = useCallback((equipe: EquipeOptimizer) => {
    setDemandeOptimizer({ listId: equipe.listId, equipeId: equipe.id });
    window.location.hash = hashVue('equipes', vueParDefaut('equipes'));
  }, []);

  // ---- PALETTE Ctrl K --------------------------------
  // Ouverte par Ctrl/⌘ K de n'importe où, par le champ de la barre latérale, et
  // au téléphone par la loupe de la barre du haut. Ce qu'elle ouvre (fiche d'un
  // monstre, speed tuning d'une équipe) se monte ICI : on n'y change pas de
  // page. Voir docs/02-app/transverse/ § Palette Ctrl K.
  const [paletteOuverte, setPaletteOuverte] = useState(false);
  const [ficheMonstre, setFicheMonstre] = useState<Monster | null>(null);
  const [speedTuneEquipe, setSpeedTuneEquipe] = useState<DeckInitial | null>(null);
  // « Importer mon compte » depuis la palette : le même choix de fichier que
  // les Paramètres, porté par un champ caché.
  const fichierCompte = useRef<HTMLInputElement>(null);
  const monstreParId = useMemo(() => {
    const m = new Map<string, Monster>();
    for (const mon of allMonsters) m.set(String(mon.id), mon);
    return m;
  }, [allMonsters]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOuverte(true);
      }
      // Ctrl/⌘ S : « Sauvegarder » la session, dans l'app de bureau seulement
      // — le site garde « Enregistrer la page » du navigateur. Une touche
      // tenue ne sauvegarde qu'une fois.
      if (estBureau() && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!e.repeat) sauvegarderSessionRef.current();
      }
      // Ctrl/⌘ O : « Charger… » une session, dans l'app de bureau seulement.
      if (estBureau() && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        if (!e.repeat) chargerSessionRef.current();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Relecture du compte conservé, au démarrage.
  //
  // ⚠️ Attendre `data.monsters` : la box stockée n'est qu'une liste de
  // `com2usId`, elle a besoin de l'index pour redevenir des monstres. Lancer la
  // lecture trop tôt donnerait une box vide, sans erreur.
  useEffect(() => {
    if (!accountHydrating) return;
    // Données de monstres en échec : on abandonne la relecture plutôt que de
    // laisser « Chargement de ton compte… » tourner indéfiniment.
    if (data.loadState === 'error') {
      setAccountHydrating(false);
      return;
    }
    if (allMonsters.length === 0) return;
    let annule = false;
    // Une session chargée à ce démarrage (« Charger… », src/lib/chargementSession.ts)
    // porte son compte : il prime sur IndexedDB, que la conservation soit
    // acceptée ou non — refusée, il n'est que là.
    const chargee = sessionChargee();
    (chargee ? Promise.resolve(chargee.compte) : loadAccount()).then((rec) => {
      if (annule) return;
      // L'utilisateur a déposé un fichier pendant la lecture : son geste prime.
      if (rec && !importedManuallyRef.current) {
        // Consommé par l’effet de revalidation des listes de travail
        // ci-dessus — cette écriture est une RELECTURE, pas un réimport.
        hydrationJustAppliedRef.current = true;
        rawBoxRef.current = rec.box;
        setBox(mapBoxMonsters(rec.box, monsterByCom2us));
        setRunes(rec.runes);
        setArtifacts(rec.artifacts);
        setRelics(rec.relics);
        setCrafts(rec.crafts);
        setUsedRuneIds(rec.usedRuneIds);
        setRelicUsageById(rec.relicUsageById);
        setRuneMarkerLabels(rec.runeMarkerLabels);
        setArenaDecks(rec.arenaDecks ?? null);
        setDecksEnregistres(rec.decksEnregistres ?? null);
        setArtefactsRta(rec.artefactsRta ?? null);
        setAccountExportedAt(rec.exportedAt);
        setAccountName(rec.wizardName ?? null);
        wizardIdRef.current = rec.wizardId ?? null;
      }
      setAccountHydrating(false);
    });
    return () => {
      annule = true;
    };
  }, [accountHydrating, allMonsters.length, monsterByCom2us, data.loadState]);

  // Tous les BUILDS connus du joueur : box (équipement porté) + preset RTA +
  // presets de siège. Un monstre a un build par contexte — s'en tenir à la box
  // ferait échouer la confrontation d'un deck de siège pourtant possédé.
  // + les ÉQUIPES réellement composées, pour distinguer « j'ai ces monstres »
  // de « j'ai un deck qui les réunit » (voir siege/recommandations.md).
  const { ownedBuilds, ownedTeams, copies6 } = useMemo(() => {
    const byId = new Map<string, Monster>();
    for (const mon of allMonsters) byId.set(String(mon.id), mon);
    return {
      ownedBuilds: collectOwnedBuilds({
        box,
        rta: Object.values(rta.state.entries),
        defense: siegeDef.state.teams,
        offense: siegeOff.state.teams,
        monsterById: byId,
      }),
      ownedTeams: collectOwnedTeams({
        defense: siegeDef.state.teams,
        offense: siegeOff.state.teams,
        monsterById: byId,
      }),
      // Exemplaires 6★ réellement possédés : la BOX seule, et non les builds
      // agrégés — un même monstre y figure une fois par preset, ce qui
      // multiplierait le compte. Voir `countCopiesByCom2us`.
      copies6: countCopiesByCom2us(box),
    };
  }, [box, rta.state.entries, siegeDef.state.teams, siegeOff.state.teams, allMonsters]);

  // Import GLOBAL : un seul fichier alimente RTA + siège défense + siège offense.
  //
  // ⚠️ Si des données existent déjà, on demande confirmation AVANT d'appliquer
  // quoi que ce soit — dans une modale de la page (`ReplaceImportDialog`), pas
  // dans un `confirm()` du navigateur. Le fichier attend dans `importEnAttente`
  // le temps de la réponse.
  //
  // ⚠️ « Annuler » ANNULE L'IMPORT — il ne doit surtout pas déclencher une
  // fusion : c'était le cas, et fusionner des équipes de siège les DÉDOUBLAIT
  // (un compte à 50 attaques repartait à 100). Un import de compte est un
  // rafraîchissement de l'état du jeu, jamais un ajout.
  // Le travail qu'un import complet REMPLACERAIT : prépa RTA, siège, arènes.
  function aDesEquipes() {
    return (
      Object.keys(rta.state.entries).length > 0 ||
      siegeDef.state.teams.length > 0 ||
      siegeOff.state.teams.length > 0 ||
      areneDef.state.teams.length > 0 ||
      areneOff.state.teams.length > 0 ||
      areneInter.state.teams.length > 0 ||
      areneDimDef.state.teams.length > 0 ||
      areneDimOff.state.teams.length > 0
    );
  }

  function importAccount(text: string) {
    // Application de bureau : le fichier d'un AUTRE compte ne remplace rien, il
    // fait changer de compte.
    const data = sessionBureau() ? parseAccountSource(text) : null;
    const id = data ? parseWizardId(data) : null;
    if (data && id !== null && parseAccountBox(data, textes).monsters?.length) {
      void changeDeCompte(String(id)).then((change) => {
        if (change) void changerDeCompte({ id: String(id), nom: parseAccountWizardName(data) }, { importe: text });
        else confirmerImport(text);
      });
      return;
    }
    confirmerImport(text);
  }

  function confirmerImport(text: string) {
    if (aDesEquipes()) {
      setImportEnAttente(text);
      return;
    }
    appliquerImport(text);
  }

  function appliquerImport(text: string) {
    // ⚠️ Parser UNE fois et passer l'objet aux cinq extracteurs : chacun
    // reparsait le fichier de son côté, soit cinq JSON.parse d'un export de
    // 8 Mo. Les index internes (runes, unités, artéfacts) sont mémoïsés sur cet
    // objet, donc partagés eux aussi.
    const data = parseAccountSource(text);
    if (!data) {
      setImportMsg({ ok: false, text: textes.importCompte.illisible });
      return;
    }
    // ⚠️ Application de bureau : le compte affiché vient du FICHIER, plus de
    // l'invocateur suivi dans le dossier SW Exporter — qui est lâché, sinon
    // son prochain export remplacerait « Mon compte » sous la prépa et le
    // siège du fichier (bureau/swex.ts).
    if (appliquerTout(data, preparerCompte(data), true)) void swex()?.aucunInvocateur();
  }

  // L'import COMPLET d'un export déjà parsé : prépa RTA, siège et « Mon
  // compte ». Partagé par l'import manuel et par le dossier SW Exporter sur
  // une page vide — qui, lui, ne pose pas la question de conservation
  // (`demanderConservation`) : le dossier est un réglage.
  // L'arène dimensionnelle n'en vient pas : sa box est tenue par le plugin
  // SWEX, lue par l'application de bureau (`appliquerDimension`). Rend `false`
  // si l'export n'avait rien à importer (rien n'est touché).
  function appliquerTout(
    data: Record<string, any>,
    compte: ReturnType<typeof preparerCompte>,
    demanderConservation: boolean
  ): boolean {
    const rtaRes = parseAccountJson(data, textes);
    const defRes = parseSiegeDefense(data, textes);
    const offRes = parseSiegeOffense(data, textes);

    const rtaItems = rtaRes.units ? mapRtaItems(rtaRes.units, monsterByCom2us) : [];
    const def = mapSiegeTeams(defRes.decks ?? [], monsterByCom2us);
    const off = mapSiegeTeams(offRes.decks ?? [], monsterByCom2us);
    // L'arène : ses équipes de 4, avec les leads d'arène. Un compte sans arène
    // ne la vide pas (seules les cibles qui ont des données sont touchées).
    const arene = equipesAreneClassique(data, monsterByCom2us, textes);
    const { defense: areneDefRes, offense: areneOffRes, interserveur: areneInterRes } = arene;
    const { boxItems } = compte;

    if (
      rtaItems.length === 0 &&
      def.teams.length === 0 &&
      off.teams.length === 0 &&
      boxItems.length === 0
    ) {
      setImportMsg({
        ok: false,
        text:
          rtaRes.error || defRes.error || offRes.error || compte.boxRes.error || textes.importCompte.rien,
      });
      return false;
    }

    if (rtaItems.length) {
      rta.clearAll();
      rta.importEntries(rtaItems);
    }
    if (def.teams.length) siegeDef.importTeams(def.teams);
    if (off.teams.length) siegeOff.importTeams(off.teams);
    appliquerArene(arene);

    appliquerCompte(data, compte);

    const ic = textes.importCompte;
    const parts: string[] = [];
    if (boxItems.length) parts.push(ic.monstres6(boxItems.length));
    if (rtaItems.length) parts.push(ic.monstresRta(rtaItems.length));
    if (def.teams.length) parts.push(ic.defenses(def.teams.length));
    if (off.teams.length) parts.push(ic.attaques(off.teams.length));
    const equipesArene = areneDefRes.teams.length + areneOffRes.teams.length + areneInterRes.teams.length;
    if (equipesArene) parts.push(ic.equipesArene(equipesArene));
    const missing = def.missing + off.missing + areneDefRes.missing + areneOffRes.missing + areneInterRes.missing;
    setImportMsg({
      ok: true,
      text: ic.bilan(parts.join(' · ')) + (missing > 0 ? ic.introuvables(missing) : '') + '.',
    });

    // La question de la conservation se pose ICI, une fois les données à l'écran
    // — pas dans un menu que personne n'ouvre (voir usePersistence). Elle revient
    // à CHAQUE import tant que « ne plus me montrer » n'est pas coché : le
    // contexte peut changer entre deux fichiers (poste partagé, ordinateur d'un
    // ami), et un choix pris une fois pour toutes ne le rattraperait jamais.
    //
    // ⚠️ **Après le succès seulement.** Proposer de conserver des données
    // qu'on vient d'échouer à lire n'aurait aucun sens.
    if (demanderConservation && !dialogueMasque() && storageAvailable()) setAskKeep(true);
    return true;
  }

  // « Mon compte » d'un export déjà parsé — box 6★, inventaire, identité —, lu
  // une fois et partagé par l'import manuel et le dossier SW Exporter.
  function preparerCompte(data: Record<string, any>) {
    const boxRes = parseAccountBox(data, textes);
    const invRes = parseAccountInventory(data, textes);
    return {
      exporte: parseAccountExportDate(data),
      nomJoueur: parseAccountWizardName(data),
      boxRes,
      invRes,
      boxItems: mapBoxMonsters(boxRes.monsters ?? [], monsterByCom2us),
      // Tous les contenus où le joueur a posé des monstres (decks + RTA +
      // siège), réduits aux runes qui y jouent — rangés par périmètre.
      usedRunes: parseUsedRuneIdsParPerimetre(data),
      markerLabels: parseRuneMarkerLabels(data),
      decksArene: parseArenaDecks(data),
      decksEnregistres: parseDecksEnregistres(data),
      artefactsRta: parseArtefactsRta(data),
    };
  }

  // Applique « Mon compte » — et RIEN d'autre : ni prépa RTA, ni siège (pour un
  // nouvel export du compte suivi, `suivrePages` s'en charge).
  function appliquerCompte(data: Record<string, any>, compte: ReturnType<typeof preparerCompte>) {
    // La résolution doit précéder toutes les écritures du nouveau compte,
    // y compris lorsqu'il arrive du dossier SW Exporter, écran démonté.
    const stockageCourant = optimizerLists.lireStockageCourant();
    stockageAvantImportRef.current = box.length || runes.length
      ? acquerirIdentitesMembres(stockageCourant, optimizerData) : stockageCourant;
    // Regroupé avec la relecture du compte conservé, ce vrai import doit
    // être revérifié : sinon la photo resterait posée et bloquerait l'import d'équipe.
    hydrationJustAppliedRef.current = false;
    const { exporte, nomJoueur, boxRes, invRes, boxItems, usedRunes, markerLabels, decksArene, decksEnregistres: decksDuCompte, artefactsRta: artefactsRtaDuCompte } = compte;
    // Exclusion manuelle de runes de l'Optimizer (excludedSelectors) : à
    // effacer sur un compte VRAIMENT DIFFÉRENT (autre wizard_id — voir
    // parseWizardId), pas sur une simple nouvelle version RÉEXPORTÉE du même
    // compte (même wizard_id, seul `tvalue` change) — un réexport garde les
    // mêmes ids de monstre/rune, la sélection reste valide. `null` (import
    // précédent illisible, ou tout premier import de la session) : aucune
    // identité connue à comparer, on ne réinitialise pas — cohérent avec
    // resetSearch() côté box (voir plus bas), qui lui se déclenche sur
    // CHAQUE import sans cette distinction (les critères/résultats affichés
    // deviennent obsolètes même pour un simple réexport, contrairement à
    // l'exclusion qui référence des ids stables).
    const wizardId = parseWizardId(data);
    if (wizardIdRef.current !== null && wizardId !== null && wizardIdRef.current !== wizardId) {
      optimizer.setExcludedSelectors([]);
      // ⚠️ **Le speed tuning parle de MONSTRES**, pas de réglages : son équipe,
      // les vitesses de runes qu'elle porte, ses artéfacts, ses grilles. Sur un
      // AUTRE compte, tout cela décrit des monstres qui ne sont plus là —
      // l'écran resterait plein, crédible, et faux. Même distinction que
      // l'exclusion de runes ci-dessus : un simple réexport du MÊME compte, lui,
      // ne touche à rien — c'est un plan de travail, souvent des vitesses qu'on
      // VISE et qu'on n'a pas encore, et l'effacer serait une perte sèche.
      reinitialiserSticky(PREFIXE_SPEED_TUNE);
    }
    wizardIdRef.current = wizardId;

    // Box + inventaire : toujours remplacés par le dernier import.
    importedManuallyRef.current = true;
    rawBoxRef.current = boxRes.monsters ?? [];
    setAccountExportedAt(exporte);
    setAccountName(nomJoueur);
    setBox(boxItems);
    setRunes(invRes.runes ?? []);
    setArtifacts(invRes.artifacts ?? []);
    setRelics(invRes.relics ?? []);
    setCrafts(invRes.crafts ?? []);
    setUsedRuneIds(usedRunes);
    setRelicUsageById(invRes.relicUsageById ?? {});
    setRuneMarkerLabels(markerLabels);
    setArenaDecks(decksArene);
    setDecksEnregistres(decksDuCompte);
    setArtefactsRta(artefactsRtaDuCompte);

    // Enregistrement **après** la mise à jour de l'affichage et sans attendre :
    // une écriture de 2 Mo ne doit pas retarder l'apparition du compte. Un échec
    // (stockage plein, refusé) laisse l'import parfaitement utilisable pour la
    // session — on ne casse pas l'usage courant pour un problème de confort.
    if (persistenceEnabled()) {
      void saveAccount({
        box: rawBoxRef.current,
        runes: invRes.runes ?? [],
        artifacts: invRes.artifacts ?? [],
        relics: invRes.relics ?? [],
        crafts: invRes.crafts ?? [],
        usedRuneIds: usedRunes,
        relicUsageById: invRes.relicUsageById ?? {},
        runeMarkerLabels: markerLabels,
        exportedAt: exporte,
        wizardName: nomJoueur,
        wizardId,
        arenaDecks: decksArene,
        decksEnregistres: decksDuCompte,
        artefactsRta: artefactsRtaDuCompte,
      });
    }
  }

  // Le dossier SW Exporter : un export du compte suivi, appliqué selon
  // `planExportSuivi` (lib/applyAccount.ts) — tout sur une page sans compte
  // ni équipes ; sinon « Mon compte »
  // (export nouveau), chaque page VIDE remplie de l'export, et chaque page
  // PLEINE actualisée : ce qui vient du jeu suit, le travail de
  // l'utilisateur reste (lib/suiviExport.ts). Pas de question de
  // conservation (c'est un réglage, posé une fois).
  // `ok: false` — fichier illisible (à moitié écrit ?) ou sans box : rien
  // n'est touché, et l'export n'est pas marqué lu (bureau/swex.ts le
  // redonnera au prochain changement).
  // ⚠️ `fichier` (un export du dossier) : celui d'un autre compte que l'affiché
  // ne s'y mêle jamais, il fait changer de compte. Le cas d'un changement
  // interrompu : l'app fermée avant d'avoir redémarré.
  function rafraichirCompte(text: string, nouveau: boolean, fichier?: string): { ok: boolean; nom: string | null; tout: boolean } {
    const rien = { ok: false, nom: null, tout: false };
    const data = parseAccountSource(text);
    if (!data) return rien;
    const compte = preparerCompte(data);
    if (compte.boxItems.length === 0) return rien;
    const id = parseWizardId(data);
    if (fichier && id !== null && wizardIdRef.current !== null && id !== wizardIdRef.current) {
      void changerDeCompte({ id: String(id), nom: compte.nomJoueur }, { fichier });
      return rien;
    }
    const plan = planExportSuivi({ nouveau, aCompte: box.length > 0, aDesEquipes: aDesEquipes(), contenus: contenusPages(), jamaisSuivies: pagesJamaisSuivies() });
    if (plan.tout) appliquerTout(data, compte, false);
    else {
      suivrePages(data, plan.pages, plan.actualiser);
      if (plan.compte) appliquerCompte(data, compte);
    }
    return { ok: true, nom: compte.nomJoueur, tout: plan.tout };
  }

  // Les équipes du jeu, changées pendant la partie (le plugin SWEX) : les pages s'actualisent
  // du compte du fichier live, comme d'un nouvel export. ⚠️ « Mon compte » ne bouge pas : chaque
  // deck changé en jeu remettrait l'Optimizer à zéro.
  function appliquerEquipes(text: string): boolean {
    const data = parseAccountSource(text);
    if (!data) return false;
    const plan = planExportSuivi({ nouveau: true, aCompte: box.length > 0, aDesEquipes: aDesEquipes(), contenus: contenusPages(), jamaisSuivies: [] });
    if (plan.tout) return rafraichirCompte(text, true).ok;
    suivrePages(data, plan.pages, plan.actualiser);
    return true;
  }

  // Ce que porte chaque page que l'export du compte suivi sait remplir.
  function contenusPages(): Record<PageRattrapable, number> {
    return {
      rta: Object.keys(rta.state.entries).length,
      siegeDefense: siegeDef.state.teams.length,
      siegeOffense: siegeOff.state.teams.length,
      areneDefense: areneDef.state.teams.length,
      areneOffense: areneOff.state.teams.length,
      areneInterserveur: areneInter.state.teams.length,
    };
  }

  // Les pages pleines qu'aucun import n'a encore marquées (lib/suiviExport.ts, `importes`).
  function pagesJamaisSuivies(): PageRattrapable[] {
    const etats: Record<PageRattrapable, { importes?: string[] }> = {
      rta: rta.state, siegeDefense: siegeDef.state, siegeOffense: siegeOff.state,
      areneDefense: areneDef.state, areneOffense: areneOff.state, areneInterserveur: areneInter.state,
    };
    const contenus = contenusPages();
    return (Object.keys(etats) as PageRattrapable[]).filter((p) => contenus[p] > 0 && etats[p].importes === undefined);
  }

  // Les pages que l'export tient à jour : `remplir`, les vides ; `actualiser`, les pleines. Une
  // page que l'export ne sait pas remplir (rien de sauvegardé en jeu) reste comme elle est.
  function suivrePages(data: Record<string, any>, remplir: PageRattrapable[], actualiser: PageRattrapable[]) {
    const vides = new Set(remplir);
    const aSuivre = new Set([...remplir, ...actualiser]);
    if (aSuivre.size === 0) return;
    if (aSuivre.has('rta')) {
      const units = parseAccountJson(data, textes).units;
      // `importEntries` seul : la prépa vide garde ses sections.
      if (!vides.has('rta')) rta.actualiserEntries(units ? mapRtaItems(units, monsterByCom2us) : []);
      else if (units) rta.importEntries(mapRtaItems(units, monsterByCom2us));
    }
    const equipes = (page: PageRattrapable, etat: typeof siegeDef, teams: () => ReturnType<typeof mapSiegeTeams>['teams']) => {
      if (!aSuivre.has(page)) return;
      const lues = teams();
      if (!vides.has(page)) etat.actualiserTeams(lues);
      else if (lues.length) etat.importTeams(lues);
    };
    equipes('siegeDefense', siegeDef, () => mapSiegeTeams(parseSiegeDefense(data, textes).decks ?? [], monsterByCom2us).teams);
    equipes('siegeOffense', siegeOff, () => mapSiegeTeams(parseSiegeOffense(data, textes).decks ?? [], monsterByCom2us).teams);
    if (aSuivre.has('areneDefense') || aSuivre.has('areneOffense') || aSuivre.has('areneInterserveur')) {
      const arene = equipesAreneClassique(data, monsterByCom2us, textes);
      equipes('areneDefense', areneDef, () => arene.defense.teams);
      equipes('areneOffense', areneOff, () => arene.offense.teams);
      equipes('areneInterserveur', areneInter, () => arene.interserveur.teams);
    }
  }

  // Les équipes de l'arène classique : seuls les côtés qui en ont sont touchés.
  function appliquerArene(arene: ReturnType<typeof equipesAreneClassique>) {
    if (arene.defense.teams.length) areneDef.importTeams(arene.defense.teams);
    if (arene.offense.teams.length) areneOff.importTeams(arene.offense.teams);
    if (arene.interserveur.teams.length) areneInter.importTeams(arene.interserveur.teams);
  }

  // Le dossier SW Exporter : la saison de l'arène dimensionnelle tenue par le
  // plugin SWEX (bureau/swex.ts). Elle REMPLACE la défense, les attaques et
  // les runes de ce mode — un miroir du jeu, mis à jour à l'ouverture du mode
  // et à chaque changement fait dedans. Un côté sans équipe reconnue n'est pas
  // touché. Rend le nombre d'équipes appliquées.
  function appliquerDimension(saison: Record<string, any>, recents: unknown[]): number {
    const { defense, offense } = equipesDimension(saison, recents, monsterByCom2us, textes);
    if (defense.teams.length) areneDimDef.importTeams(defense.teams);
    if (offense.teams.length) areneDimOff.importTeams(offense.teams);
    const runes = parseDimensionRunes(saison);
    if (runes.length) runesDimension.remplacer(runes);
    return defense.teams.length + offense.teams.length;
  }

  // Réponse à la fenêtre de choix. `null` = fermée sans répondre : on
  // n'enregistre rien et on redemandera, plutôt que d'interpréter un silence.
  function repondreConservation(keep: boolean | null, nePlusMontrer = false) {
    setAskKeep(false);
    if (keep === null) return; // fermée sans répondre : on ne décide rien

    // ⚠️ Refuser alors qu'on conservait déjà **efface tout l'existant** — prépa
    // RTA, équipes, recommandations. La fenêtre revenant à chaque import, un clic
    // machinal ne doit pas coûter des mois de travail : on repasse par une
    // confirmation, dont le défaut est de NE RIEN PERDRE.
    if (!keep && persistenceEnabled()) {
      setPurgeApresRefus(nePlusMontrer);
      return;
    }

    setDialogueMasque(nePlusMontrer);
    setPersistence(keep, persistCurrentAccount);
  }

  // Refus confirmé : on efface pour de bon.
  function confirmerRefusConservation(nePlusMontrer: boolean) {
    setPurgeApresRefus(null);
    setDialogueMasque(nePlusMontrer);
    setPersistence(false, persistCurrentAccount);
  }

  // Efface toutes les données locales (prépa RTA, équipes de siège,
  // recommandations, monstres perso) **et le compte conservé**.
  //
  // ⚠️ L'effacement du compte est asynchrone et doit finir AVANT le rechargement.
  // Sans l'attente, la page repart pendant la transaction et le compte pourrait
  // survivre à une action annoncée comme irréversible.
  async function clearAllData() {
    setPurgeGlobale(false);
    // ⚠️ Application de bureau : l'invocateur suivi par SW Exporter est lâché
    // (le dossier reste), sinon la page rechargée, vide, recevrait de nouveau
    // son export. Avant la purge : aucun export ne doit arriver pendant elle.
    await swex()?.aucunInvocateur();
    await purgeDonneesConservees();
    // Application de bureau : l'app repart vide, sa session en cours,
    // réécrite par un Ctrl+S, le serait avec ce vide. Les fichiers de
    // sessions, eux, ne sont pas touchés.
    await sessionBureau()?.oublier();
    location.reload();
  }

  // Activation du réglage « Garder mes données » : on enregistre ce qui est déjà
  // en mémoire, sinon il faudrait réimporter le même fichier pour rien.
  function persistCurrentAccount() {
    if (rawBoxRef.current.length === 0 && runes.length === 0 && artifacts.length === 0) return;
    void saveAccount(compteEnMemoire());
  }

  // Le compte affiché, tel qu'il s'enregistre.
  function compteEnMemoire() {
    return {
      box: rawBoxRef.current,
      runes,
      artifacts,
      relics,
      crafts,
      usedRuneIds,
      relicUsageById,
      runeMarkerLabels,
      exportedAt: accountExportedAt,
      wizardName: accountName,
      wizardId: wizardIdRef.current,
      ...(arenaDecks ? { arenaDecks } : {}),
      ...(decksEnregistres ? { decksEnregistres } : {}),
      ...(artefactsRta ? { artefactsRta } : {}),
    };
  }

  // « Sauvegarder la session » (docs/02-app/transverse/) : tout
  // l'état de l'app dans un fichier. Le compte est celui EN MÉMOIRE, pas celui
  // d'IndexedDB — conservation refusée, il n'est que là.
  // ⚠️ **Dans l'app de bureau seulement** : sur le site, aucun accès n'est
  // branché. « Sauvegarder » réécrit la session en cours (sans session en
  // cours, il demande le dossier SW Blacksmith s'il manque, puis écrit le nom
  // daté dans son sous-dossier `sessions`) et « Sauvegarder sous… » en choisit
  // une autre.
  // ⚠️ Rien tant que le compte conservé se relit (`sauvegardeIndisponible`) :
  // la session écrite n'aurait pas de compte, et elle remplacerait la session
  // en cours, que le bureau a déjà reprise.
  // `true` si la session est écrite : son empreinte devient celle de la
  // dernière sauvegarde.
  async function enregistrerSession(sous: boolean): Promise<boolean> {
    const pont = sessionBureau();
    if (sauvegardeIndisponible || !pont) return false;
    const maintenant = new Date();
    const session = sessionCourante(maintenant);
    const texte = ecrireSession(session);
    const nom = nomFichierSession(maintenant);
    const r = await (sous ? pont.sauvegarderSous(texte, nom) : pont.sauvegarder(texte, nom));
    if (r?.issue === 'enregistree') {
      empreinteSauvegardeRef.current = empreinteTravail(session);
      notifier({ message: textes.donnees.sessionEnregistree(r.etat.nom) });
      return true;
    }
    if (r?.issue === 'echec') setEchecSession(r);
    return false;
  }
  // Pourquoi « Sauvegarder » est désactivé, ou `null` s'il ne l'est pas.
  const sauvegardeIndisponible = accountHydrating
    ? textes.donnees.compteEnChargement
    : equipesEnregistrees.relecture === 'en-cours'
      ? textes.donnees.equipesEnChargement
      : null;
  const sauvegarderSession = () => void enregistrerSession(false);
  const sauvegarderSessionSous = () => void enregistrerSession(true);
  // Ctrl+S lit la DERNIÈRE version : l'écouteur, lui, ne se pose qu'une fois.
  const sauvegarderSessionRef = useRef(sauvegarderSession);
  sauvegarderSessionRef.current = sauvegarderSession;

  function sessionCourante(maintenant: Date): Session {
    return composerSession({
      maintenant,
      versionApp: __APP_VERSION__,
      stockage: Object.fromEntries(CLES_SESSION.map((cle) => [cle, lireTravail(cle)])),
      equipes: equipesEnregistrees.equipes,
      compte: compteDeSession(compteEnMemoire(), maintenant),
      memoire: photographierMemoire(),
      optimizer: photoOptimizer(optimizer),
    });
  }

  // Avant de REMPLACER un travail que rien ne garde : charger une session
  // (`motif` 'session'), ou quitter un compte que l'app ne sait pas nommer
  // ('compte'). S'il a changé depuis la dernière sauvegarde, on propose d'abord
  // de sauvegarder (`ChangementCompteDialog`) ; `changementCompte` garde le
  // changement le temps de la réponse.
  const empreinteSauvegardeRef = useRef<string | null>(null);
  const [changementCompte, setChangementCompte] = useState<{ changer: () => void; motif: 'compte' | 'session' } | null>(null);
  function avantChangementCompte(changer: () => void, motif: 'compte' | 'session') {
    // Ce que le changement remplacerait — ce qui serait perdu.
    const aDuTravail = aDesEquipes() || equipesEnregistrees.equipes.length > 0 || optimizerLists.members.length > 0 || optimizerLists.teams.length > 0;
    const empreinte = empreinteTravail(sessionCourante(new Date()));
    if (travailNonSauvegarde(empreinte, empreinteSauvegardeRef.current, aDuTravail)) setChangementCompte({ changer, motif });
    else changer();
  }

  // Changer de compte (application de bureau, docs/02-app/transverse/
  // feat-travail-par-compte.md) : le travail du compte affiché est rangé à son
  // nom, et la page redémarre sur celui du compte choisi (main.tsx) — ou vide,
  // s'il n'en a pas, et son export la remplit. ⚠️ **Rien ne se perd** : un
  // travail qui n'a pas pu être rangé ne change pas de compte.
  async function changerDeCompte(vers: { id: string; nom: string | null }, source: { fichier: string } | { importe: string }) {
    const pont = sessionBureau();
    if (!pont) return;
    if (sauvegardeIndisponible) {
      notifier({ message: sauvegardeIndisponible });
      return;
    }
    const depart = await compteAffiche();
    const partir = () => {
      void (async () => {
        const r = await pont.changerCompte({
          depart: depart === null ? null : { id: depart, texte: ecrireSession(sessionCouranteRef.current(new Date())) },
          vers,
          fichier: 'fichier' in source ? source.fichier : null,
          importe: 'importe' in source ? source.importe : null,
          communs: JSON.stringify(Object.fromEntries(CLES_COMMUNES.map((cle) => [cle, lireTravail(cle)]))),
        });
        if (r?.issue === 'pret') location.reload();
        else if (r?.issue === 'echec') setEchecSession(r);
      })();
    };
    if (depart === null) avantChangementCompte(partir, 'compte');
    else partir();
  }

  // L'identifiant du compte affiché. Un compte conservé avant que l'app ne le
  // retienne est celui de l'invocateur suivi, dont un export a été appliqué.
  async function compteAffiche(): Promise<string | null> {
    if (wizardIdRef.current !== null) return String(wizardIdRef.current);
    if (box.length === 0) return null;
    const etat = await swex()?.etat();
    return (etat?.dernierLu != null && etat.exports.find((e) => e.fichier === etat.fichier)?.id) || null;
  }

  // Passer au compte `id` change-t-il de compte ? Non s'il est affiché. Rien à
  // l'écran et aucun travail gardé à son nom : non plus, il s'installe ici.
  async function changeDeCompte(id: string): Promise<boolean> {
    const affiche = await compteAffiche();
    if (affiche !== null) return affiche !== id;
    return box.length > 0 || aDesEquipes() || (await sessionBureau()?.compteGarde(id)) === true;
  }

  // Un invocateur choisi (carte du compte, Réglages). Sans changement de compte,
  // son export est seulement suivi.
  const ouvrirInvocateur = useGestionnaire((e: { fichier: string; nom: string; id: string }) => {
    void (async () => {
      // Le compte conservé se relit encore : `changerDeCompte` le dit.
      if (sauvegardeIndisponible || (await changeDeCompte(e.id))) await changerDeCompte({ id: e.id, nom: e.nom }, { fichier: e.fichier });
      else await swex()?.choisirInvocateur(e.fichier);
    })();
  });
  async function sauvegarderPuisChanger() {
    const changer = changementCompte?.changer;
    setChangementCompte(null);
    // Sauvegarde annulée ou en échec : on ne change pas de compte.
    if (changer && (await enregistrerSession(false))) changer();
  }

  // « Charger… » (docs/02-app/transverse/feat-sauvegarde-session.md) : le
  // bureau ouvre la boîte et lit le fichier, la page le VALIDE entier
  // (`lireSession`) avant que rien ne change. Puis la garde (sauvegarder
  // d'abord ?), et la confirmation : le fichier devient la session en cours,
  // et la page redémarre pour l'appliquer (main.tsx).
  // ⚠️ **Une session qui porte un compte lâche l'invocateur suivi** du dossier
  // SW Exporter, comme un import par fichier : sinon son prochain export
  // remplacerait le compte de la session.
  const [echecChargement, setEchecChargement] = useState<string | null>(null);
  async function chargerSession() {
    const pont = sessionBureau();
    if (!pont) return;
    const r = await pont.charger();
    if (!r || r.issue === 'annulee') return;
    if (r.issue === 'echec') {
      setEchecChargement(messageEchecChargement(r, textes));
      return;
    }
    const lecture = lireSession(r.texte);
    if (!lecture.ok) {
      setEchecChargement(messageEchecChargement(lecture.erreur, textes));
      return;
    }
    avantChangementCompte(() => {
      void (async () => {
        if (lecture.session.compte) await swex()?.aucunInvocateur();
        if (await pont.confirmerChargement()) location.reload();
      })();
    }, 'session');
  }
  // Ctrl+O lit la DERNIÈRE version, comme Ctrl+S.
  const chargerSessionRef = useRef(chargerSession);
  chargerSessionRef.current = chargerSession;

  // Les gestes et les comptes donnés aux pages, d'identité fixe (voir `pageDe`).
  const importerFichier = useGestionnaire(importAccount);
  const conserverCompte = useGestionnaire(persistCurrentAccount);
  const sauvegarderDepuisReglages = useGestionnaire(sauvegarderSession);
  const chargerDepuisReglages = useGestionnaire(() => void chargerSession());
  const demanderPurge = useCallback(() => setPurgeGlobale(true), []);
  const statsAccueil = useMemo(
    () => ({
      rta: Object.keys(rta.state.entries).length,
      // Une équipe « vide » (créée puis abandonnée) ne compte pas :
      // afficher 12 équipes dont 9 sans monstre serait mensonger.
      defense: siegeDef.state.teams.filter((t) => t.slots.some((s) => s.monsterId)).length,
      offense: siegeOff.state.teams.filter((t) => t.slots.some((s) => s.monsterId)).length,
      recos: recos.state.recos.length,
    }),
    [rta.state.entries, siegeDef.state.teams, siegeOff.state.teams, recos.state.recos]
  );

  // Le stockage est plein : le dire UNE fois par lancement, et le laisser à
  // l'écran jusqu'à la croix. ⚠️ Pas à chaque refus : près du plafond, chaque
  // frappe en est un.
  const stockagePlein = useStockagePlein();
  const stockagePleinDit = useRef(false);
  useEffect(() => {
    if (!stockagePlein || stockagePleinDit.current) return;
    stockagePleinDit.current = true;
    notifier({ message: textes.donnees.stockagePlein, persistante: true, alerte: true });
  }, [stockagePlein, notifier, textes]);

  // Après le redémarrage d'un chargement : l'annonce, ce qui n'a pas pu être
  // repris, l'Optimizer rejoué (`restaurerOptimizer`) une fois le compte relu
  // — son exemplaire se revérifie contre la box —, puis l'empreinte de la
  // session, qui vient d'être chargée telle quelle : rien n'est encore à
  // sauvegarder.
  const [avertissementsChargement, setAvertissementsChargement] = useState<string[]>([]);
  const chargementRepris = useRef(false);
  const [empreinteAPoser, setEmpreinteAPoser] = useState(false);
  useEffect(() => {
    const chargee = sessionChargee();
    if (!chargee || accountHydrating || allMonsters.length === 0 || chargementRepris.current) return;
    chargementRepris.current = true;
    const c = textes.donnees.chargement;
    const avertissements = chargee.avertissements.map((a) =>
      (typeof a === 'string' ? c[a] : c.equipesIllisibles(a.nombre)));
    if (chargee.optimizer) {
      const laisses = restaurerOptimizer(optimizer, chargee.optimizer);
      if (laisses.length) avertissements.push(c.optimizerLaisses(laisses.join(', ')));
    }
    setAvertissementsChargement(avertissements);
    const { origine } = chargee;
    if (origine.motif === 'session') {
      notifier({ message: textes.donnees.sessionChargee(chargee.nom ?? '') });
      setEmpreinteAPoser(true);
      return;
    }
    // ⚠️ Pas d'empreinte : le travail repris n'est pas forcément dans un fichier
    // de session, « Charger… » doit encore proposer de l'y mettre.
    if (origine.repris) {
      criteresAGarder.current = true;
      notifier({ message: textes.application.travailRepris(chargee.nom) });
    }
    if (origine.importe) setImporteAAppliquer(origine.importe);
  }, [accountHydrating, allMonsters.length, optimizer, notifier, textes]);
  // Le fichier importé à la main qui a fait changer de compte, au rendu d'APRÈS
  // la reprise : il s'applique au travail repris, comme un nouvel export.
  const [importeAAppliquer, setImporteAAppliquer] = useState<string | null>(null);
  useEffect(() => {
    if (importeAAppliquer === null) return;
    setImporteAAppliquer(null);
    rafraichirCompte(importeAAppliquer, true);
  }, [importeAAppliquer]);
  // Le rendu APRÈS la reprise : l'Optimizer rejoué y est à l'écran.
  const sessionCouranteRef = useRef(sessionCourante);
  sessionCouranteRef.current = sessionCourante;
  useEffect(() => {
    if (!empreinteAPoser) return;
    setEmpreinteAPoser(false);
    empreinteSauvegardeRef.current = empreinteTravail(sessionCouranteRef.current(new Date()));
  }, [empreinteAPoser]);

  // ⚠️ **Le ⚙ BASCULE, il ne navigue pas** : il ouvre les paramètres, puis
  // ramène à l'écran d'où l'on vient. Écrit UNE fois et branché aux DEUX
  // boutons — celui de la barre supérieure (téléphone) et celui du pied de la
  // barre latérale (bureau). Chacun portait sa propre logique : le premier
  // basculait, le second était un simple lien, et sur bureau on entrait dans
  // les paramètres sans pouvoir en ressortir autrement qu'en choisissant une
  // autre destination.
  function basculerParametres() {
    window.location.hash = route === 'parametres' ? avantParametres.current : '#/parametres';
  }

  // Écran partagé : remet en haut le corps d'un volet, après le rendu de sa
  // nouvelle page — même raison que le retour en haut de la fenêtre plus bas.
  function remettreEnHaut(cote: Cote) {
    requestAnimationFrame(() => corpsVolets.current[cote]?.scrollTo({ top: 0, behavior: 'instant' }));
  }

  // Applique un geste de l'écran partagé. L'adresse change SANS `hashchange`
  // (`pushState` / `replaceState`) : le geste a déjà décidé quel volet montre
  // quoi, l'écouteur de navigation ne doit pas en décider une seconde fois.
  // ⚠️ Activer un volet REMPLACE l'entrée d'historique (on n'a pas navigué) ;
  // ouvrir une page à côté en AJOUTE une, comme toute navigation.
  function appliquerVolets(t: Transition, historique: 'ajouter' | 'remplacer') {
    // Les références suivent tout de suite : un clic arrive juste après l'appui
    // qui a activé le volet, et le lien cliqué doit voir ce volet actif.
    if (t.adresse !== undefined && volets.autre && t.adresse === volets.autre.adresse) {
      filCourant.current = volets.autre.fil;
    }
    voletsRef.current = t.etat;
    setVolets(t.etat);
    if (t.adresse === undefined || t.adresse === hashCourant.current) return;
    if (historique === 'ajouter') window.history.pushState(null, '', t.adresse);
    else window.history.replaceState(null, '', t.adresse);
    hashCourant.current = t.adresse;
    setNav(parseHash(t.adresse));
    if (historique === 'ajouter') remettreEnHaut(t.etat.actif);
  }

  // La page du volet actif, telle que l'écran partagé la mémorise quand elle
  // cède la place : son adresse et son fil d'Ariane.
  const pageActive = (): PageVolet => ({ adresse: hashCourant.current, fil: filCourant.current });

  const activerCote = (cote: Cote) => appliquerVolets(activerVolet(volets, pageActive(), cote), 'remplacer');
  const ouvrirPageACote = (adresse: string) =>
    appliquerVolets(ouvrirACote(volets, pageActive(), adresse, memePage), 'ajouter');

  useEffect(() => {
    const onHash = () => {
      // ⚠️ Mémorisé AVANT la mise à jour : `window.location.hash` porte déjà la
      // nouvelle valeur, mais `route` tient encore l'ancienne. On enregistre
      // donc l'écran qu'on QUITTE, et jamais les paramètres eux-mêmes — sinon
      // le bouton n'aurait nulle part où ramener.
      const cible = parseHash().route;
      if (cible === 'parametres' && route !== 'parametres') {
        avantParametres.current = hashCourant.current;
      }
      const quittee: PageVolet = { adresse: hashCourant.current, fil: filCourant.current };
      hashCourant.current = window.location.hash || '#/';
      // Écran partagé : la page va au volet actif — ou à l'autre, si le volet
      // actif est verrouillé ou si elle y est déjà ouverte (src/lib/volets.ts).
      const avant = voletsRef.current;
      const apres = naviguerVolets(avant, quittee, hashCourant.current, memePage);
      if (apres !== avant) {
        voletsRef.current = apres;
        setVolets(apres);
      }
      setNav(parseHash());
      if (voletsAffiches.current) {
        remettreEnHaut(apres.actif);
        return;
      }
      // ⚠️ **Retour en HAUT à chaque changement d'écran.** Le routage par hash
      // ne fait défiler nulle part : on arrivait sur une nouvelle page à la
      // position qu'on occupait sur la précédente — au milieu du bestiaire
      // après avoir quitté une longue liste de runes, sans rien y comprendre.
      // C'est le comportement d'une navigation classique, que le hash nous fait
      // perdre.
      //
      // ⚠️ Jamais `window.scrollTo` ici : sans effet sous un dialogue ouvert,
      // comme le compte rendu d'un export vers l'Optimizer.
      remonterEnHaut();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [route, setVolets]);

  // Message d'import éphémère : il disparaît tout seul (un peu plus long pour une erreur).
  useEffect(() => {
    if (!importMsg) return;
    const t = setTimeout(() => setImportMsg(null), importMsg.ok ? 5000 : 9000);
    return () => clearTimeout(t);
  }, [importMsg]);

  // Les menus de l’adresse affichée : barre latérale, onglets, titre, fil, recherche.
  const { groupesBureau, titreSection, filBureau, iconeSection, ciblesRecherche, ongletsMobile, sectionsMobile } = useMemo(
    () => construireMenus(textes, nav),
    [textes, nav]
  );

  // ---- Écran partagé (bureau) — docs/02-app/transverse/feat-navigation/ecran-partage.md ----
  //
  // ⚠️ **Au bureau seulement** (`seuilPartage`), dès que deux volets à leur
  // plancher tiennent à côté de la barre latérale. Trop étroite, on ne montre
  // que le volet actif SANS oublier l'autre : il revient quand la fenêtre
  // s'élargit (redimensionner n'est pas fermer).
  const largeurBarre = sidebarRetractee ? LARGEUR_SIDEBAR_RETRACTEE : LARGEUR_SIDEBAR;
  const partagePossible = useMediaQuery(`(min-width: ${seuilPartage(largeurBarre)}px)`);
  const navAutre = volets.partage && volets.autre ? parseHash(volets.autre.adresse) : null;
  const voletsVisibles = volets.partage && partagePossible;

  useEffect(() => {
    voletsRef.current = volets;
    filCourant.current = filBureau;
    voletsAffiches.current = voletsVisibles;
  });

  // Ouvrir l'écran partagé n'ajoute rien à l'historique : le volet vide n'a
  // pas d'adresse, la page affichée reste la même.
  const basculerEcranPartage = () => appliquerVolets(basculerPartage(volets, pageActive()), 'remplacer');
  const fermerCote = (cote: Cote) => appliquerVolets(fermerVolet(volets, pageActive(), cote), 'remplacer');
  const inverserCotes = () => appliquerVolets({ etat: inverserVolets(volets) }, 'remplacer');
  const verrouillerCote = (cote: Cote) => appliquerVolets({ etat: basculerVerrou(volets, cote) }, 'remplacer');

  // La barre latérale sait quel volet affiche une page, et propose de l'ouvrir
  // à côté — sauf la page du volet actif, déjà sous les yeux.
  const mentionVolet = (adresse: string): string | undefined => {
    if (!voletsVisibles) return undefined;
    if (volets.autre && memePage(adresse, volets.autre.adresse)) {
      const cote = oppose(volets.actif);
      return `${cote === 'droite' ? textes.volet.droite : textes.volet.gauche}${volets.verrou === cote ? ` · ${textes.volet.verrouille}` : ''}`;
    }
    if (memePage(adresse, hashCourant.current) && volets.verrou === volets.actif) return textes.volet.verrouille;
    return undefined;
  };
  const decorerLien = (l: SidebarLien): SidebarLien => {
    const ouvre = l.ouvre && {
      ...l.ouvre,
      groupes: l.ouvre.groupes.map((g) => ({ ...g, liens: g.liens.map(decorerLien) })),
    };
    if (!l.hash) {
      // Une entrée qui déroule : la mention d'une de ses sous-sections, pour
      // la voir section refermée.
      return { ...l, ouvre, volet: ouvre?.groupes.flatMap((g) => g.liens).find((s) => s.volet)?.volet };
    }
    const hash = l.hash;
    const aCote = !memePage(hash, hashCourant.current) && partagePossible ? () => ouvrirPageACote(hash) : undefined;
    return { ...l, ouvre, volet: mentionVolet(hash), aCote };
  };
  const groupesBarre = groupesBureau.map((g) => ({ ...g, liens: g.liens.map(decorerLien) }));

  // Ce que la palette propose pour une saisie : les MÊMES pages que la recherche
  // de la barre (dérivées du menu), puis monstres et actions (aucune destructrice).
  // Règles de groupe, d'ordre et de plafond : voir
  // `resultatsPalette`.
  const pagesPalette = ciblesRecherche.map((c) => ({
    cle: c.key,
    libelle: c.label,
    contexte: c.contexte,
    icone: c.icon,
    hash: c.hash,
    faire: () => {
      window.location.hash = c.hash;
    },
  }));
  const groupesPalette = (saisie: string) =>
    resultatsPalette({
      saisie,
      textes: textes.palette,
      pages: pagesPalette,
      actions: [
        { cle: 'a-import', libelle: textes.palette.importerCompte, icone: <Download size={16} />, faire: () => fichierCompte.current?.click() },
        // Dans l'app de bureau seulement, comme tous les accès à la session.
        ...(estBureau()
          ? [
              { cle: 'a-session-sauver', libelle: textes.palette.sauvegarderSession, contexte: textes.palette.sauvegarderSessionAide, icone: <Save size={16} />, faire: sauvegarderSession },
              { cle: 'a-session-sous', libelle: textes.palette.sauvegarderSous, contexte: textes.palette.sauvegarderSousAide, icone: <FilePlus size={16} />, faire: sauvegarderSessionSous },
              { cle: 'a-session-charger', libelle: textes.palette.chargerSession, contexte: textes.palette.chargerSessionAide, icone: <FolderOpen size={16} />, faire: () => void chargerSession() },
            ]
          : []),
        ...choixTheme(textes).map((t) => ({
          cle: `a-theme-${t.key}`,
          libelle: textes.palette.theme(t.label),
          contexte: t.hint,
          icone: <SunMoon size={16} />,
          faire: () => setTheme(t.key),
        })),
        // Une langue de l'interface, par son nom DANS cette langue.
        ...LANGUES.map((l) => ({
          cle: `a-langue-${l}`,
          libelle: textes.palette.langue(NOM_LANGUE[l]),
          icone: <DrapeauLangue langue={l} />,
          faire: () => setChoixLangue(l),
        })),
        {
          cle: 'a-reco',
          libelle: textes.palette.creerRecommandation,
          icone: <Plus size={16} />,
          faire: () => {
            recos.addReco();
            window.location.hash = '#/siege/recommandations';
          },
        },
        ...choixMesure(textes).map((m) => ({
          cle: `a-mesure-${m.key}`,
          libelle: textes.palette.mesure(m.label),
          contexte: m.hint,
          icone: <Gauge size={16} />,
          faire: () => setRuneMetric(m.key),
        })),
      ],
      monstres: allMonsters,
      equipes: [
        ...siegeDef.state.teams.map((team, i) => ({ cote: 'defense' as const, rang: i + 1, team })),
        ...siegeOff.state.teams.map((team, i) => ({ cote: 'offense' as const, rang: i + 1, team })),
      ],
      monsterById: monstreParId,
      ouvrirFiche: setFicheMonstre,
      ouvrirSpeedTune: (e) => setSpeedTuneEquipe({ source: e.cote, teamId: e.team.id }),
    });

  // La section dont on choisit la sous-section, sur téléphone. ⚠️ Son TITRE
  // seul est mémorisé, jamais son objet : figé au clic, son surlignage resterait
  // en arrière de la navigation.
  const sectionMobile = sectionsMobile.find((s) => s.titre === navMobileOuverte) ?? null;

  // La page d'une adresse. ⚠️ Appelée UNE fois en pleine page, une fois PAR
  // VOLET en écran partagé : les deux volets montent les mêmes pages, avec le
  // même état remonté ici — deux pages différentes, jamais deux copies d'une
  // même page (src/lib/volets.ts).
  // `menu` : le panneau d'actions de la page au format téléphone — celui de la
  // barre d'onglets en pleine page, celui de son volet en écran partagé.
  // ⚠️ Tout ce que `pageDe` donne à une page garde son identité d'un rendu à
  // l'autre (`useMemo`, `useCallback`, `useGestionnaire`) : une seule fonction
  // écrite dans son JSX redessinerait la page à chaque rendu d'App
  // (tests/rendu/pages-stables.test.ts).
  const menuPleinePage = { ouvert: menuPageOuvert, ...gestesMenu.page };
  const pageDe = (n: Navigation, menu = menuPleinePage) =>
    n.route === 'rta' ? (
      <RtaPage
        onImporterEquipe={importerEquipe}
        sourcesOptimizer={optimizerData}
        compteCharge={box.length > 0 || runes.length > 0}
        sub={n.rtaSub}
        rta={rta}
        monsters={allMonsters}
        loadState={data.loadState}
        onCreateMonster={custom.addCustomMonster}
        customMonsters={custom.customMonsters}
        onDeleteMonster={custom.removeCustomMonster}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'bestiary' ? (
      <BestiaryPage
        monsters={data.monsters}
        loadState={data.loadState}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'siege' ? (
      <SiegePage
        tab={n.siegeTab}
        onImporterEquipe={importerEquipe}
        sourcesOptimizer={optimizerData}
        compteCharge={box.length > 0 || runes.length > 0}
        nomCompte={accountName}
        siege={n.siegeTab === 'offense' ? siegeOff : siegeDef}
        offense={siegeOff}
        siegeDefenseTeams={siegeDef.state.teams}
        siegeOffenseTeams={siegeOff.state.teams}
        equipesEnregistrees={equipesEnregistrees.equipes}
        recos={recos}
        builds={ownedBuilds}
        teams={ownedTeams}
        copies6={copies6}
        monsters={allMonsters}
        loadState={data.loadState}
        onCreateMonster={custom.addCustomMonster}
        customMonsters={custom.customMonsters}
        onDeleteMonster={custom.removeCustomMonster}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'arene' ? (
      <ArenePage
        tab={coteDe(n.areneTab)}
        onImporterEquipe={importerEquipe}
        sourcesOptimizer={optimizerData}
        compteCharge={box.length > 0 || runes.length > 0}
        equipes={n.areneTab === 'offense' ? areneOff : n.areneTab === 'interserveur' ? areneInter : areneDef}
        siegeDefenseTeams={siegeDef.state.teams}
        siegeOffenseTeams={siegeOff.state.teams}
        monsters={allMonsters}
        loadState={data.loadState}
        onCreateMonster={custom.addCustomMonster}
        customMonsters={custom.customMonsters}
        onDeleteMonster={custom.removeCustomMonster}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'arene-dimensionnelle' && n.areneTab === 'dimension-runes' ? (
      <RunesDimensionPage runes={runesDimension.runes} menuOuvert={menu.ouvert} onFermerMenu={menu.fermer} />
    ) : n.route === 'arene-dimensionnelle' ? (
      <ArenePage
        tab={coteDe(n.areneTab)}
        onImporterEquipe={importerEquipe}
        sourcesOptimizer={optimizerData}
        compteCharge={box.length > 0 || runes.length > 0}
        equipes={n.areneTab === 'dimension-offense' ? areneDimOff : areneDimDef}
        siegeDefenseTeams={siegeDef.state.teams}
        siegeOffenseTeams={siegeOff.state.teams}
        monsters={allMonsters}
        loadState={data.loadState}
        onCreateMonster={custom.addCustomMonster}
        customMonsters={custom.customMonsters}
        onDeleteMonster={custom.removeCustomMonster}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'compte' && n.accountSub === 'objectifs' ? (
      // ⚠️ Avant les écrans du compte : le Réglage se fait sans compte importé.
      <ObjectifsSection
        vue={vueValide('objectifs', n.accountView)}
        runes={enDirect?.runes ?? runes}
        artifacts={enDirect?.artifacts ?? artifacts}
        box={enDirect?.box ?? box}
        allMonsters={allMonsters}
        monsterByCom2us={monsterByCom2us}
        hydrating={accountHydrating}
      />
    ) : n.route === 'compte' && n.accountSub === 'equipes' ? (
      // ⚠️ Avant les écrans du compte : « Mes équipes » se lit sans compte importé.
      <EquipesSection
        api={equipesEnregistrees}
        ctx={contexteEquipes}
        inventaire={inventaireEquipes}
        allMonsters={allMonsters}
        optimizer={optimizerPourEquipes}
        recos={recos.state.recos}
        ajoutRecos={recos}
        onImporterOptimizer={importerEquipe}
        onEquipeCreee={demanderConservationEquipes}
        demandeOptimizer={demandeOptimizer}
        onDemandeTraitee={oublierDemandeOptimizer}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'compte' ? (
      <AccountPage
        sub={n.accountSub}
        // ⚠️ `vueValide` : passer des Runes (sur « Courbes ») aux Artéfacts,
        // qui n'ont pas de courbes, laissait sinon un écran blanc.
        vue={vueValide(n.accountSub, n.accountView)}
        box={enDirect?.box ?? box}
        runes={enDirect?.runes ?? marques.runes}
        artifacts={enDirect?.artifacts ?? artifacts}
        crafts={enDirect?.crafts ?? crafts}
        usedRuneIds={enDirect?.usedRuneIds ?? usedRuneIds}
        runeMarkerLabels={enDirect?.runeMarkerLabels ?? marques.libelles}
        artefactsRta={enDirect?.artefactsRta ?? artefactsRta ?? undefined}
        membresEquipes={membresEquipes}
        loadState={data.loadState}
        hydrating={accountHydrating}
        // ⚠️ Le bestiaire COMPLET, pas seulement la box : la fiche d'un
        // monstre transformable doit pouvoir montrer sa seconde forme, que
        // la box ne contient pas forcément (voir `autreForme`).
        allMonsters={allMonsters}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
      />
    ) : n.route === 'outils' ? (
      <OutilsPage
        recommandations={recos.state.recos}
        sub={n.toolSub}
        box={box}
        runes={runes}
        artifacts={artifacts}
        relics={relics}
        relicUsageById={relicUsageById}
        loadState={data.loadState}
        hydrating={accountHydrating}
        optimizer={optimizer}
        onImporterEquipe={importerEquipeFlottant}
        onExporterEquipe={importerEquipe}
        importCommun={importCommunOptimizer}
        allMonsters={allMonsters}
        rtaEntries={rta.state.entries}
        siegeDefenseTeams={siegeDef.state.teams}
        siegeOffenseTeams={siegeOff.state.teams}
        lists={optimizerLists}
        accountName={accountName}
        menuOuvert={menu.ouvert}
        onFermerMenu={menu.fermer}
        // L'Optimizer ouvre lui-même ce panneau pour l'ouverture guidée
        // au doigt — seule page qui le demande.
        onOuvrirMenu={menu.ouvrir}
        onMonstreHorsVue={setMonstreOptions}
        onEnregistrerEquipe={enregistrerEquipeOptimizer}
      />
    ) : n.route === 'releases' ? (
      <ReleasesPage />
    ) : n.route === 'telecharger' ? (
      <TelechargerPage />
    ) : n.route === 'bot-discord' ? (
      <BotDiscordPage onglet={n.ongletBot} />
    ) : n.route === 'sw-exporter' ? (
      <SwExporterPage />
    ) : n.route === 'mecaniques' ? (
      <MechanicsPage />
    ) : n.route === 'parametres' ? (
      <SettingsPage
        onClearData={demanderPurge}
        onSauvegarderSession={estBureau() ? sauvegarderDepuisReglages : undefined}
        onChargerSession={estBureau() ? chargerDepuisReglages : undefined}
        sauvegardeIndisponible={sauvegardeIndisponible}
        onKeepAccount={conserverCompte}
        onImport={importerFichier}
        accountExportedAt={accountExportedAt}
        accountName={accountName}
        section={n.sectionParametres}
        recos={recos}
      />
    ) : (
      <HomePage
        stats={statsAccueil}
        onImport={importerFichier}
        monstres={data.monsters}
      />
    );

  // Écran partagé : la navigation et le fil de chaque côté. Le volet actif est
  // celui de l'adresse ; l'autre, celui que l'état a mémorisé.
  // ⚠️ Un volet VIDE (celui qu'ouvre « Écran partagé ») n'a ni navigation ni
  // fil : il montre le sélecteur de page.
  const vide = coteVide(volets);
  const navDuCote = (cote: Cote) =>
    cote === volets.actif ? nav : navAutre;  // Le sélecteur d'un volet vide : les pages de la palette Ctrl K, sans celle
  // déjà affichée à côté. Choisir une page navigue, et la navigation remplit
  // le volet vide (src/lib/volets.ts).
  const groupesPagesVolet = (saisie: string) =>
    resultatsPalette({
      saisie,
      textes: textes.palette,
      pages: pagesPalette.filter((p) => !memePage(p.hash, hashCourant.current)),
      actions: [],
      monstres: [],
      equipes: [],
      monsterById: monstreParId,
      ouvrirFiche: setFicheMonstre,
      ouvrirSpeedTune: () => {},
    });
  const volet = (cote: Cote) => {
    const nav = navDuCote(cote);
    return (
      <VoletEcran
        fil={cote === vide ? [textes.ecranPartage.nouveauVolet] : cote === volets.actif || !volets.autre ? filBureau : volets.autre.fil}
        // Un volet vide est LE volet marqué : c'est là qu'ira la navigation.
        actif={vide ? cote === vide : cote === volets.actif}
        verrouille={volets.verrou === cote}
        verrouIndisponible={volets.verrou !== null && volets.verrou !== cote}
        vide={cote === vide}
        onActiver={() => activerCote(cote)}
        onVerrouiller={() => verrouillerCote(cote)}
        onInverser={inverserCotes}
        onFermer={() => fermerCote(cote)}
        onOptions={nav && aPanneau(nav) ? () => setMenuVolet((m) => (m === cote ? null : cote)) : undefined}
        optionsOuvertes={menuVolet === cote}
        corpsRef={(el) => {
          corpsVolets.current[cote] = el;
        }}
      >
        {nav ? (
          pageDe(nav, { ouvert: menuVolet === cote, ...gestesMenu[cote] })
        ) : (
          // Au centre du volet, comme la palette Ctrl K au centre de l'écran.
          <div className="flex justify-center pt-[10vh]">
            <div className="w-full max-w-[560px] rounded-xl border border-border bg-panel p-4">
              <h2 className="mb-3 text-md font-semibold text-ink">{textes.ecranPartage.ouvrirPage}</h2>
              <RecherchePalette
                groupesPour={groupesPagesVolet}
                onChoisir={(e) => e.faire()}
                invite={textes.ecranPartage.rechercherPage}
                aide={textes.ecranPartage.rechercherPageAide}
                onEchap={() => fermerCote(cote)}
              />
            </div>
          </div>
        )}
      </VoletEcran>
    );
  };

  return (
    // Les deux accès au choix de l'invocateur (carte du compte, Réglages)
    // rangent le travail du compte affiché avant d'en changer.
    <OuvrirInvocateur.Provider value={ouvrirInvocateur}>
    <DirectSwexContext.Provider value={direct}>
    <EquipesAreneContext.Provider value={equipesArene}>
    {/* Application de bureau : « Mise à jour prête · Redémarrer ». Inerte sur le site. */}
    <MiseAJourBureau />
    {/* Application de bureau : « Nouvelle version du plugin SW Blacksmith Live
        disponible · Mettre à jour », vers la page SW Exporter. Inerte sur le site. */}
    <MiseAJourPlugin />
    <EchecLangue />
    {/* Application de bureau : le dossier SW Exporter importe le compte
        choisi, puis met « Mon compte » à jour. Inerte sur le site. */}
    <SuiviSwex
      appliquer={rafraichirCompte}
      appliquerDimension={appliquerDimension}
      appliquerEquipes={appliquerEquipes}
      pret={!accountHydrating && allMonsters.length > 0}
      incomplete={pageIncomplete(box.length > 0, contenusPages(), pagesJamaisSuivies())}
      sansDimension={runesDimension.runes.length === 0}
    />
    {/* ⚠️ `data-ctx` sur la RACINE : c'est lui qui décide de l'accent
        contextuel de tout l'écran (voir index.css). Une page qui parle d'un
        monstre le posera à son élément ; partout ailleurs il reste absent, et
        `--ctx` retombe sur l'accent de l'app. */}
    <div
      // ⚠️ La marge suit le REPLI de la barre, et à la même courbe : sans ça,
      // la barre se replierait sur une colonne de vide. `--pad-nav` n'est posé
      // qu'au-dessus de `lg` (voir index.css) — sous cette largeur la barre
      // n'existe pas.
      style={
        {
          '--pad-nav': `${sidebarRetractee ? LARGEUR_SIDEBAR_RETRACTEE : LARGEUR_SIDEBAR}px`,
        } as CSSProperties
      }
      className="pad-nav"
    >
      {/* La sidebar est FIXE et hors flux : le contenu se décale d'autant
          au lieu d'être encapsulé dans une grille. Un
          `position: sticky` aurait suffi visuellement, mais la barre doit
          rester en place quand le contenu défile sur 3 000 monstres. */}
      <Sidebar
        groupes={groupesBarre}
        compte={
          <SidebarCompte
            nom={accountName}
            exporteLe={accountExportedAt}
            nbMonstres={box.length}
            retractee={sidebarRetractee}
            onImport={importAccount}
          />
        }
        recherche={
          <SidebarSearch retractee={sidebarRetractee} onOuvrir={() => setPaletteOuverte(true)} />
        }
        retractee={sidebarRetractee}
        onToggleRetract={() => setSidebarRetractee((r) => !r)}
        pied={
          <SidebarParametres
            actifs={route === 'parametres'}
            retractee={sidebarRetractee}
            onToggle={basculerParametres}
          />
        }
      />

      <MobileTabs
        onglets={ongletsMobile}
        // ⚠️ **BASCULE, pas ouverture.** Retoucher l'onglet déjà ouvert le
        // referme. Le geste qui ouvre doit pouvoir défaire ce qu'il vient de
        // faire : sans ça, on ouvrait « Compte » par erreur et il fallait viser
        // la croix ou le voile pour en sortir — deux cibles ailleurs sur
        // l'écran, alors que le doigt est encore sur l'onglet.
        onOuvrirSection={(titre) =>
          setNavMobileOuverte((cur) => (cur === titre ? null : titre))
        }
        sectionOuverte={navMobileOuverte}
        onOuvrirActions={
          pageAPanneau ? () => setMenuPageOuvert(true) : undefined
        }
        actionsOuvertes={menuPageOuvert}
        monstre={route === 'outils' ? monstreOptions : null}
      />

      {/* Choix de la sous-section, sur téléphone. Alimenté par les MÊMES
          sections que la barre latérale — pas une seconde liste. */}
      <MobileNavSheet section={sectionMobile} onFermer={() => setNavMobileOuverte(null)} />

      {/* ⚠️ Montée APRÈS la barre latérale dans le DOM, mais posée au-dessus
          (`z-40` contre `z-30`) : elle traverse toute la largeur, y compris
          au-dessus de la barre. */}
      <TopBar
        titre={titreSection}
        icone={iconeSection}
        // ⚠️ En écran partagé, chaque volet porte SON fil : celui de la barre
        // se tait, deux fils pour une même page se liraient comme deux pages.
        fil={voletsVisibles ? [] : filBureau}
        ecranPartage={{ actif: voletsVisibles, disponible: partagePossible, onBasculer: basculerEcranPartage }}
        onRecherche={() => setPaletteOuverte(true)}
        // La sauvegarde de session : dans l'app de bureau seulement.
        onSauvegarder={estBureau() ? sauvegarderSession : undefined}
        sauvegardeIndisponible={sauvegardeIndisponible}
        onSauvegarderSous={estBureau() ? sauvegarderSessionSous : undefined}
        onCharger={estBureau() ? () => void chargerSession() : undefined}
        sessionEnCours={sessionEnCours?.nom ?? null}
        decalage={sidebarRetractee ? LARGEUR_SIDEBAR_RETRACTEE : LARGEUR_SIDEBAR}
        // ⚠️ Le burger n'apparaît que sur les pages qui ONT des actions : un
        // bouton qui ouvre un panneau vide est pire que pas de bouton.
        parametresActifs={route === 'parametres'}
        // ⚠️ Le MÊME geste que « Effacer mes données » des paramètres, pas un
        // second chemin : deux façons de purger auraient divergé à la première
        // garde ajoutée (le dialogue de conservation, par exemple).
        // Sur le site seulement : l'application de bureau n'efface rien, ses
        // données vivent dans les sessions du dossier SW Blacksmith.
        onDeconnexion={estBureau() ? undefined : () => setPurgeGlobale(true)}
        onToggleParametres={basculerParametres}
        gauche={
          /* ⚠️ Le LOGO SEUL, et seulement sous `lg` — au-dessus, la barre
             latérale porte déjà l'identité. La zone a porté l'import et les
             réglages : trois éléments qui poussaient le titre centré en absolu
             SOUS eux, et le bouton ⚙ chevauchait « RTA ».
             ⚠️ C'est le SEUL chemin vers l'accueil au téléphone (plus d'onglet
             du bas) : il porte donc un nom, et sa zone de toucher atteint
             44 px sans que le dessin de 24 px bouge (`cible-tactile`). */
          <a href="#/" aria-label={nomNav('accueil')} className="cible-tactile flex items-center gap-2 lg:hidden">
            {/* Le symbole en composant (rebranding R2), plus le favicon : ses
                couleurs suivent le thème, le favicon a un fond fixe. */}
            <SymboleLogo className="h-6 w-6" />
          </a>
        }
      />

      {/* ⚠️ `pb-[calc(...)]` sous `lg` : la barre d'onglets est fixée en bas
          et recouvrirait le pied de page. */}
      {/* ⚠️ **Toute la largeur disponible**, plus de plafond à 1180 px. Celui-ci
          datait de la navigation horizontale : le contenu était centré sous une
          barre elle-même centrée. Avec une barre latérale, la page commence à
          son bord droit et doit aller jusqu'au bout — les grilles de monstres,
          les tableaux de runes et l'optimiseur gagnent une à deux colonnes.
          ⚠️ `pt-[68px]` : la barre supérieure est FIXE (48 px) et recouvrirait
          le haut du contenu. `pb-[calc(...)]` sous `lg` : la barre d'onglets
          est fixée en bas. */}
      {/* ⚠️ Le dégagement du haut inclut l'ENCOCHE : la barre supérieure
          descend sous elle (voir TopBar), donc le contenu doit descendre
          d'autant.
          ⚠️ **En `padding`, pas en `margin`** : une marge s'effondrerait hors du
          conteneur et la barre recouvrirait de nouveau le début de la page. */}
      {/* ⚠️ **`pb-[calc(116px_+_env(safe-area-inset-bottom))]`, pas `pb-24`
          (96 px) — mesuré insuffisant.** La barre d'onglets (`HAUTEUR_ONGLETS`,
          52 px) porte au-dessus d'elle le bouton flottant « Options »
          (`MobileTabs.tsx` : décalé de `env(safe-area-inset-bottom) + 16px`,
          haut mesuré 40 px) — son bord SUPÉRIEUR est donc à
          `env(safe-area-inset-bottom) + 52+16+40 = env(...) + 108px` du bas de
          l'écran. `pb-24` (96 px fixe, sans `env()`) laissait la dernière
          rangée de contenu — ex. les tuiles de `RunesOptim.tsx` — en partie
          SOUS ces deux éléments fixes, jamais atteignable en défilant même sur
          un appareil SANS encoche basse (108 > 96) : `elementFromPoint` sur
          une tuile de rune y résolvait le lien de navigation ou le bouton
          Options en dessous, pas la tuile elle-même (confirmé avec Playwright,
          viewport mobile réel).
          `116px` = 108 px + 8 px de respiration, `+ env(safe-area-inset-bottom)`
          pour rester aligné avec le même terme dans `MobileTabs.tsx`. */}
      {/* ⚠️ **Écran partagé : la zone tient dans la FENÊTRE** (`h-dvh`), et
          chaque volet défile seul. Une page qui défilerait dans la fenêtre
          entraînerait l'autre avec elle ; on lit deux pages à des hauteurs
          différentes. Sous la barre du haut (48 px), 12 px de marge. */}
      <div
        // Coupe le défilement de la fenêtre (index.css, « Écran partagé »).
        data-ecran-partage={voletsVisibles || undefined}
        className={
          voletsVisibles
            ? 'flex h-dvh flex-col px-3 pb-3'
            : 'px-4 pb-[calc(116px_+_env(safe-area-inset-bottom))] sm:px-6 lg:pb-16'
        }
        style={{ paddingTop: `calc(${voletsVisibles ? 60 : 68}px + env(safe-area-inset-top))` }}
      >

        {/* Avertissement petit écran : au-dessus du contenu, avant qu'on se soit
            fait une idée sur un affichage à l'étroit. */}
        <MobileNotice />

        {/* Message d'import global.
            ⚠️ `role="status"` : c'est le compte rendu de l'action structurante
            de l'app (« 312 monstres 6★ · 84 défenses »). Sans lui, un lecteur
            d'écran ne l'annonce jamais — il est seulement affiché.
            `aria-live` est implicite en `polite` sur `status`. */}
        <div role="status">
          {importMsg && (
            // Le retour d'import se pose en fondu court plutôt que de surgir :
            // il arrive APRÈS une action (un fichier déposé), et un texte qui
            // apparaît d'un coup sous le curseur se lit comme une erreur de
            // rendu. Voir docs/03-developpeur/interface/.
            <p
              className={`mb-3 text-xs animate-[apparition_200ms_var(--ease-out)] ${
                importMsg.ok ? 'text-good' : 'text-bad'
              }`}
            >
              {importMsg.text}
            </p>
          )}
        </div>

        {voletsVisibles ? (
          <DeuxVolets
            className="min-h-0 flex-1"
            gauche={volet('gauche')}
            droite={volet('droite')}
            minGauche={largeurMinVolet()}
            minDroite={largeurMinVolet()}
            taille={volets.taille}
            onTaille={(taille) => setVolets((v) => ({ ...v, taille }))}
            libelleSeparateur={textes.donnees.redimensionner}
          />
        ) : (
          pageDe(nav)
        )}

        {/* ⚠️ Pas de pied de page en écran partagé : la zone tient dans la
            fenêtre, il n’aurait sa place que dans l’un des deux volets. Une
            seule page le retrouve. */}
        {!voletsVisibles && <PiedDePage />}

        {importEnAttente !== null && (
          <ConfirmDialog
            titre={textes.donnees.remplacerTitre}
            message={textes.donnees.remplacerMessage}
            libelleAction={textes.sauvegardeRta.remplacer}
            destructif
            onCancel={() => setImportEnAttente(null)}
            onConfirm={() => {
              const texte = importEnAttente;
              setImportEnAttente(null);
              appliquerImport(texte);
            }}
          />
        )}

        {changementCompte !== null && (
          <ChangementCompteDialog
            motif={changementCompte.motif}
            sauvegardeIndisponible={sauvegardeIndisponible}
            onSauvegarder={() => void sauvegarderPuisChanger()}
            onChanger={() => {
              const { changer } = changementCompte;
              setChangementCompte(null);
              changer();
            }}
            onAnnuler={() => setChangementCompte(null)}
          />
        )}

        {purgeGlobale && (
          <ConfirmDialog
            titre={textes.donnees.supprimerTitre}
            message={selonSupport(
              textes.donnees.supprimerMessage,
              textes.donnees.supprimerMessageBureau,
              textes.donnees.supprimerMessageApplication,
            )}
            libelleAction={textes.donnees.toutSupprimer}
            destructif
            onCancel={() => setPurgeGlobale(false)}
            onConfirm={clearAllData}
          />
        )}

        {purgeApresRefus !== null && (
          <ConfirmDialog
            titre={textes.donnees.neRienGarderTitre}
            message={textes.donnees.neRienGarderMessage}
            libelleAction={textes.commun.toutEffacer}
            destructif
            onCancel={() => setPurgeApresRefus(null)}
            onConfirm={() => confirmerRefusConservation(purgeApresRefus)}
          />
        )}

        {/* Une session qui n'a pas pu s'écrire : une modale, pas une
            notification — on croyait son travail à l'abri, il ne l'est pas. */}
        {echecSession !== null && (
          <Modale
            onClose={() => setEchecSession(null)}
            labelledBy="echec-session-titre"
            titre={echecSession.motif === 'rangement' ? textes.donnees.compteInchange : textes.donnees.sessionEchec}
            sousTitre={messageEchecSession(echecSession, textes)}
            icone={
              <span className="mt-0.5 flex-none rounded-lg bg-bad/15 p-2 text-bad">
                <AlertTriangle size={18} />
              </span>
            }
            actions={<Bouton onClick={() => setEchecSession(null)} autoFocus ton="accent" fond="doux" libelle={textes.commun.fermer} />}
          />
        )}

        {/* « Charger… » : un fichier refusé, rien n'a changé. */}
        {echecChargement !== null && (
          <Modale
            onClose={() => setEchecChargement(null)}
            labelledBy="echec-chargement-titre"
            titre={textes.donnees.chargement.echecTitre}
            sousTitre={echecChargement}
            icone={
              <span className="mt-0.5 flex-none rounded-lg bg-bad/15 p-2 text-bad">
                <AlertTriangle size={18} />
              </span>
            }
            actions={<Bouton onClick={() => setEchecChargement(null)} autoFocus ton="accent" fond="doux" libelle={textes.commun.fermer} />}
          />
        )}

        {/* Une session chargée, sauf une partie : la dire, plutôt que de
            laisser croire que tout est revenu. */}
        {avertissementsChargement.length > 0 && (
          <Modale
            onClose={() => setAvertissementsChargement([])}
            labelledBy="avertissements-chargement-titre"
            titre={textes.donnees.chargement.avertissementsTitre}
            sousTitre={textes.donnees.chargement.avertissementsTexte}
            icone={
              <span className="mt-0.5 flex-none rounded-lg bg-warn/15 p-2 text-warn">
                <AlertTriangle size={18} />
              </span>
            }
            actions={<Bouton onClick={() => setAvertissementsChargement([])} autoFocus ton="accent" fond="doux" libelle={textes.commun.fermer} />}
          >
            <ul className="list-disc pl-5 text-sm text-ink-dim" data-avertissements-chargement>
              {avertissementsChargement.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </Modale>
        )}

        {/* La question de la conservation, modale : la réponse conditionne ce
            qui sera gardé. */}
        {askKeep && !importEnAttente && (
          <KeepAccountDialog
            onChoose={(keep, nePlusMontrer) => repondreConservation(keep, nePlusMontrer)}
            onDismiss={() => repondreConservation(null)}
          />
        )}

        {/* ---- Palette Ctrl K et ce qu'elle ouvre --- */}
        {paletteOuverte && (
          <Palette groupesPour={groupesPalette} onFermer={() => setPaletteOuverte(false)} />
        )}
        {ficheMonstre && (
          <MonsterDetailDialog
            monster={ficheMonstre}
            autre={autreForme(ficheMonstre, allMonsters)}
            jumeau={jumeauDeCollab(ficheMonstre, allMonsters)}
            onClose={() => setFicheMonstre(null)}
          />
        )}
        {speedTuneEquipe && (
          <SpeedTuneModale
            onImporterEquipe={importerEquipe}
            sourcesOptimizer={optimizerData}
            compteCharge={box.length > 0 || runes.length > 0}
            deck={speedTuneEquipe}
            allMonsters={allMonsters}
            siegeDefenseTeams={siegeDef.state.teams}
            siegeOffenseTeams={siegeOff.state.teams}
            onMemoriserSorts={(sorts) =>
              (speedTuneEquipe.source === 'offense' ? siegeOff : siegeDef).setSortsSpeedTune(speedTuneEquipe.teamId, sorts)}
            onClose={() => setSpeedTuneEquipe(null)}
          />
        )}
        {rapportExportOptimizer && <OptimizerImportRapport rapport={rapportExportOptimizer} onFermer={() => setRapportExportOptimizer(null)} />}
        {/* « Importer mon compte » de la palette : le choix de fichier. */}
        <input
          ref={fichierCompte}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) importAccount(await f.text());
          }}
        />
      </div>
    </div>
    </EquipesAreneContext.Provider>
    </DirectSwexContext.Provider>
    </OuvrirInvocateur.Provider>
  );
}
