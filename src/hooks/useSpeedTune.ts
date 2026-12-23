import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Monster, SiegeTeam, SortsSpeedTune } from '../types';
import { LeadInfo, runeSpeedForTarget, type RegleLead } from '../lib/speed';
import {
  ArtefactRequis,
  CONTENUS_SPEED_TUNE,
  Camp,
  ContenuSpeedTune,
  Fenetre,
  ModParTick,
  RaisonOrdre,
  artefactsRequis,
  debutAffiche,
  horlogePour,
  diagnostiquerChaine,
  diagnostiquerSequence,
  fenetresRequises,
  vuesDeSimulation,
  simuler,
  vitessesRequises,
  cleOccurrence,
  litOccurrence,
} from '../lib/speedTune';
import { deckPourSpeedTune } from '../lib/speedTuneDeck';
import { choixDeLEquipe, sortsAMemoriser } from '../lib/sortsSpeedTune';
import {
  Ligne,
  Leads,
  aLaMain,
  ampliDe as ampliDeLignes,
  casesSaisies,
  combatDe as combatDeLigne,
  entreeDe as entreeDeLigne,
  plateauDeLignes,
  plateauDesRequis,
  estimerCumuls,
  gainPassifDe as gainPassifDeLigne,
  leadDe as leadDeCamp,
  deplacerDansCamp,
  leadPour,
  leadPresent,
  ligneCopiee,
  ligneReference as ligneReferenceDe,
  ligneVierge,
  lignesDeDeck,
  modifierMod,
  oublierCamp,
  ordreApresImport,
  passifActifDe as passifActifDeLigne,
  passifDe as passifDeLigne,
  plusRapideAllie as plusRapideAllieDe,
  sortActif as sortActifDe,
  sortSecondDe,
  sortsDe as sortsDeLigne,
  tuneDe,
  parTickNaturel,
  uidDe,
  uidReference,
  visibles,
} from '../lib/speedTuneLignes';
import { kitVitesse, sortsVitesse, KitVitesse, SortVitesse } from '../lib/speedTuneKit';
import { passifsVitesse, PassifVitesse } from '../lib/speedTunePassif';
import { analyseAutomatique, noterChoix, sortRetenu, type CibleDesignee } from '../lib/speedTuneAuto';
import { chargerDetail } from '../lib/monsterSkills';
import { teamSummary } from '../lib/recoFromSiege';
import { formesJouables } from '../lib/monsterForms';
import { useAdversaireReference } from './useAdversaireReference';
import { useDonneesKitPlan } from './useZoneSpeedTune';
import { useStickyState } from './useStickyState';
import { etatDepuisPlan, type EtatOutil, type OuvertureOptimizer } from '../lib/speedTuneDepuisPlan';
import { useTraduction } from './useLangue';
import { EquipesAreneContext, type EquipesArene } from './useSiegeState';

// D'où vient un deck : un côté du siège, ou un côté de l'arène.
export type SourceDeck =
  | 'defense'
  | 'offense'
  | 'arene-defense'
  | 'arene-offense'
  | 'arene-interserveur'
  | 'arene-dimension-defense'
  | 'arene-dimension-offense';

// Les règles de lead d'un deck, selon sa source.
export const regleDeSource = (source: SourceDeck): RegleLead => (source.startsWith('arene-') ? 'arene' : 'siege');

// Les équipes d'une source.
export function equipesDeSource(source: SourceDeck, siegeDefense: SiegeTeam[], siegeOffense: SiegeTeam[], arene: EquipesArene): SiegeTeam[] {
  if (source === 'defense') return siegeDefense;
  if (source === 'offense') return siegeOffense;
  return arene[source.slice('arene-'.length) as keyof EquipesArene];
}

// Un deck proposé à l'import : une équipe (de siège ou d'arène) et le camp
// d'où elle vient.
export interface DeckDispo {
  cle: string;
  source: SourceDeck;
  team: SiegeTeam;
  libelle: string;
  monstres: Monster[];
}

export type ChampMod = 'atbMod' | 'speedMod';

// L'équipe avec laquelle l'outil s'ouvre, et le camp d'où elle vient.
export interface DeckInitial {
  source: SourceDeck;
  teamId: string;
}

// TOUT l'état et toutes les actions de l'écran de speed tuning.
//
// ⚠️ **La page ne fait que rendre.** Ce qui décide vit ici et dans les libs que
// ce hook appelle (`speedTuneLignes`, `speedTuneAuto`, `speedTune`) : la logique
// est MÉTIER, elle n'a rien à faire dans un composant — invérifiable, et c'est
// exactement là que se sont logés les écarts entre le siège et l'outil.
//
// ⚠️ Le hook n'expose AUCUN JSX : ce qui se dessine (pastilles, tableaux) reste
// dans le composant, ce qui se calcule reste ici.
export const PREFIXE_SPEED_TUNE = 'speedTune.';
// L'espace de la modale ouverte depuis l'Optimizer : un état à part, jamais
// celui de la page (feat-speed-tune-depuis-optimizer.md). Sous le préfixe de
// l'outil, pour être remis à zéro avec lui au changement de compte.
export const ESPACE_SPEED_TUNE_OPTIMIZER = `${PREFIXE_SPEED_TUNE}optimizer.`;

export type { OuvertureOptimizer };

export function useSpeedTune({
  allMonsters,
  siegeDefenseTeams,
  siegeOffenseTeams,
  deckInitial,
  onMemoriserSorts,
  ouverture,
}: {
  allMonsters: Monster[];
  siegeDefenseTeams: SiegeTeam[];
  siegeOffenseTeams: SiegeTeam[];
  // L'équipe à charger dans « Ton équipe » à l'ouverture — l'outil ouvert
  // DEPUIS un deck. ⚠️ Une PROP, pas un message stocké : voir l'effet plus bas.
  deckInitial?: DeckInitial | null;
  // Les sorts et les cibles de cette équipe viennent de changer : à garder avec
  // elle (lib/sortsSpeedTune.ts). `undefined` = plus rien de choisi.
  onMemoriserSorts?: (sorts: SortsSpeedTune | undefined) => void;
  // Ouvert depuis l'Optimizer : un état à part, chargé depuis l'équipe.
  ouverture?: OuvertureOptimizer | null;
}) {
  // ⚠️ Constant pendant la vie du composant : l'espace décide des clés lues.
  const espace = useRef(ouverture ? ESPACE_SPEED_TUNE_OPTIMIZER : PREFIXE_SPEED_TUNE).current;
  const useCle = <T,>(cle: string, initial: T) => useStickyState<T>(espace + cle.slice(PREFIXE_SPEED_TUNE.length), initial);
  const equipeVide = useTraduction().siege.equipeVide;
  const equipesArene = useContext(EquipesAreneContext);
  // ⚠️ **TOUTES les clés collantes de l'outil portent ce préfixe**, sans
  // exception : c'est lui qui permet de tout réinitialiser d'un coup quand on
  // importe le JSON d'un AUTRE compte (voir App.tsx). Une clé ajoutée en dehors
  // survivrait au changement de compte et parlerait de monstres disparus — un
  // test le vérifie sur le SOURCE de ce fichier.
  const [lignes, setLignes] = useCle<Ligne[]>('speedTune.lignes', []);
  // ⚠️ **Le lead d'un camp est un LEAD DE JEU, portée comprise** — pas un
  // pourcentage. « +33 % pour tous » et « +33 % pour les alliés Eau » ne se
  // disent pas avec le même nombre, et un deck peut imposer l'un comme l'autre.
  // C'est ce qui permet à l'encart de proposer TOUS les leads, et au calcul de
  // ne donner le bonus qu'à ceux qui y ont droit.
  const [leadAllie, setLeadAllie] = useCle<LeadInfo | null>('speedTune.leadAllie', null);
  const [leadEnnemi, setLeadEnnemi] = useCle<LeadInfo | null>('speedTune.leadEnnemi',
    null
  );
  // Le lead de ce camp a-t-il été CHOISI ? Tant que non, il suit la composition
  // (voir l'effet plus bas). ⚠️ Sans ce drapeau, choisir « Sans » alors qu'un
  // monstre du camp porte un lead se serait défait tout seul au rendu suivant —
  // un réglage qu'on ne peut pas poser est pire que pas de défaut du tout.
  const [leadChoisi, setLeadChoisi] = useCle<Record<Camp, boolean>>('speedTune.leadChoisi',
    { allie: false, ennemi: false }
  );

  const jouables = useMemo(() => formesJouables(allMonsters), [allMonsters]);
  // Réglage d'application : poser l'adversaire de référence à CHAQUE analyse,
  // même face à une composition importée (voir useAdversaireReference).
  const toujoursReference = useAdversaireReference();

  // Ce que le KIT de chaque monstre pose sur son camp (barre d'attaque de zone,
  // buff de vitesse de zone), lu dans les compétences pré-générées. Sert à
  // pré-remplir les deux champs de la card — l'utilisateur n'a pas à aller
  // chercher lui-même ce que fait le monstre — et à dire d'où vient la valeur.
  const [kits, setKits] = useState<Map<number, KitVitesse>>(new Map());
  // Les sorts de zone de chaque monstre (analyse poussée) : même lecture, même
  // chargement — on ne repasse pas deux fois sur les mêmes fichiers.
  const [sorts, setSorts] = useState<Map<number, SortVitesse[]>>(new Map());
  const [passifs, setPassifs] = useState<Map<number, PassifVitesse[]>>(new Map());

  // Analyse poussée : l'ordre des tours VOULU (uids, du premier au dernier) et,
  // par monstre, le sort qu'il lance à son tour ('' = aucun ; absent = celui que
  // la lecture du kit a retenu).
  // ⚠️ L'analyse AUTOMATIQUE, c'est TOUT ce que l'outil fait de lui-même, et la
  // couper coupe tout : l'adversaire de référence posé en face, les compétences
  // lues dans les kits qui remplissent les deux grilles, et **l'analyse poussée**
  // (ordre imposé + sort désigné), qui en est un raffinement et non un mode à
  // part. Coupée, la simulation n'obéit plus qu'à ce qu'on a saisi — c'est le
  // but : « je regarde ce que ça donne, puis je fais ce que je veux ».
  //
  // ⚠️ **L'analyse ÉCRIT, elle ne recouvre pas.** Elle lit les kits une fois, pose
  // ce qu'ils donnent DANS les grilles — exactement comme si on les avait
  // remplies à la main — et s'arrête là. Ensuite tout est modifiable sans que
  // rien ne repasse dessus. C'est ce qui remplace l'ancien « mode » vivant, où
  // les valeurs affichées n'existaient nulle part et se recalculaient sans
  // arrêt : impossible d'y toucher, et impossible de savoir ce qui venait de
  // l'outil ou de soi.
  //
  // Ce drapeau ne dit qu'une chose : une analyse a déjà été appliquée. Il sert à
  // la REJOUER quand on change un sort — le seul changement qui la rend fausse.
  const [auto, setAuto] = useCle<boolean>('speedTune.auto', false);
  // Affichage de la card « Ordre des sorts ». ⚠️ Ce n'est QUE de l'affichage :
  // les sorts déjà choisis continuent de compter, refermer la card ne défait
  // rien. Sinon ce serait un piège — on masque pour gagner de la place, pas pour
  // annuler un réglage.
  const [poussee, setPoussee] = useCle<boolean>('speedTune.poussee', true);
  // Affichage de la card d'analyse — même mécanique que celle de l'ordre des
  // sorts : ⚠️ replier n'annule rien, c'est de la place qu'on gagne, pas un
  // réglage qu'on défait.
  const [montrerAnalyse, setMontrerAnalyse] = useCle<boolean>('speedTune.montrer', true);
  const [ordreVoulu, setOrdreVoulu] = useCle<string[]>('speedTune.ordre', []);
  // ⚠️ Tant qu'on n'a rien rangé à la main, l'ordre voulu SUIT les vitesses :
  // c'est le point de départ évident (« voilà l'ordre que tu as aujourd'hui »),
  // et il se recale quand une vitesse change. Le premier ▲▼ le fige — à partir
  // de là c'est un choix, et le réécrire serait une perte.
  const [ordreRange, setOrdreRange] = useCle<boolean>('speedTune.ordreRange', false);
  const [sortChoisi, setSortChoisi] = useCle<Record<string, string>>('speedTune.sorts', {});
  // Le sort du SECOND tour, pour ceux dont la compétence leur rend leur tour
  // (Kroa) : on ne devine pas ce qu'ils lancent ensuite, c'est à désigner.
  const [sortChoisi2, setSortChoisi2] = useCle<Record<string, string>>('speedTune.sorts2', {});
  // L'allié VISÉ par un sort « sur un allié » (S3 de Sapsaree), ou les alliés
  // visés par un sort qui en touche plusieurs (S3 de Driana). Vide = la barre la
  // plus basse, le défaut du moteur.
  const [cibleSort, setCibleSort] = useCle<Record<string, CibleDesignee>>('speedTune.cibles', {});
  // La valeur désignée d'un remplissage de barre AU CHOIX (buffs retirés par
  // Blade Fan, % de Start of Attacking), en paliers. Absent = 0 : ce que le
  // sort donne dépend de l'adverse, un speed tune ne l'attend pas.
  const [atbChoisi, setAtbChoisi] = useCle<Record<string, number>>('speedTune.atbChoisi', {});
  // Le CONTENU du combat : siège (et arène), raid ou RTA. Il fixe la taille du
  // tick (7 %, 4,5 %, 1,5 %), donc toute la simulation. Une valeur gardée
  // illisible retombe sur le siège.
  const [contenuGarde, setContenu] = useCle<ContenuSpeedTune>('speedTune.contenu', 'siege');
  const contenu: ContenuSpeedTune = CONTENUS_SPEED_TUNE.includes(contenuGarde) ? contenuGarde : 'siege';
  const horloge = useMemo(() => horlogePour(contenu), [contenu]);

  // Les données de kit sous la forme que la lib partagée attend.
  const donneesKit = useMemo(() => ({ kits, sorts, passifs }), [kits, sorts, passifs]);

  const leads: Leads = { allie: leadAllie, ennemi: leadEnnemi };
  const poserLead = (camp: Camp) => (v: LeadInfo | null) => {
    setLeadChoisi((m) => ({ ...m, [camp]: true }));
    (camp === 'allie' ? setLeadAllie : setLeadEnnemi)(v);
  };
  const entreeDe = (l: Ligne) => entreeDeLigne(l);

  // ⚠️ Le compte de buffs se pose tout seul (voir `estimerCumuls`) : l'écran ne
  // fait que déclencher la mise à jour.
  useEffect(() => {
    setLignes((prev) => estimerCumuls(prev, donneesKit));
  }, [lignes, donneesKit, setLignes]);

  // ⚠️ **Ouverture DEPUIS un deck** (« voir le speed tune » sur une équipe) :
  // l'équipe est importée dans « Ton équipe » une seule fois, à l'ouverture, et
  // l'analyse part **toute seule** dans la foulée (voir l'effet qui suit
  // `analyser`).
  //
  // ⚠️ **Une prop, plus un message dans `sessionStorage`.** L'outil s'ouvrait en
  // CHANGEANT DE PAGE : il fallait donc déposer l'équipe quelque part, la
  // reprendre à l'arrivée, et se souvenir d'où l'on venait pour offrir un
  // retour. Il s'ouvre maintenant en MODALE par-dessus le deck : la page dessous
  // n'a pas bougé, fermer suffit, et l'équipe se passe comme n'importe quelle
  // autre donnée — de parent à enfant.
  const arrivee = useRef(false);
  const [analyseALOuverture, setAnalyseALOuverture] = useState(false);
  // Les monstres de l'équipe d'où l'on vient, dont les sorts se gardent ; `null`
  // dès qu'un autre deck prend sa place dans « Ton équipe ».
  const equipeOuverte = useRef<string[] | null>(null);
  // L'analyse d'ouverture est passée : ce qui change ensuite vient d'un geste.
  const [suivre, setSuivre] = useState(false);
  useEffect(() => {
    if (arrivee.current || !deckInitial) return;
    arrivee.current = true;
    const teams = equipesDeSource(deckInitial.source, siegeDefenseTeams, siegeOffenseTeams, equipesArene);
    const team =
      teams.find((t) => t.id === deckInitial.teamId) ?? teams[Number(deckInitial.teamId)];
    if (team && importerDeck('allie', team, regleDeSource(deckInitial.source))) {
      equipeOuverte.current = team.slots.flatMap((sl) => (sl.monsterId && monsterById.has(sl.monsterId) ? [sl.monsterId] : []));
      setAnalyseALOuverture(true);
    }
  }, [deckInitial, siegeDefenseTeams, siegeOffenseTeams, equipesArene]);



  // ⚠️ Rien n'est écrit dans les lignes : ce qu'un monstre fait se DÉDUIT de son
  // kit à l'affichage. Une valeur recopiée dans l'état aurait vieilli au premier
  // changement de sort, et il aurait fallu la protéger de l'écrasement.
  useEffect(() => {
    const ids = [
      ...new Set(
        lignes.map((l) => l.monster.com2usId).filter((id): id is number => id != null && !kits.has(id))
      ),
    ];
    if (ids.length === 0) return;
    let annule = false;
    Promise.all(
      ids.map(
        (id) => chargerDetail(id).then((d) => [id, kitVitesse(d), sortsVitesse(d), passifsVitesse(d)] as const)
      )
    ).then((paires) => {
      if (annule) return;
      setKits((prev) => new Map([...prev, ...paires.map(([id, kit]) => [id, kit] as const)]));
      setSorts((prev) => new Map([...prev, ...paires.map(([id, , liste]) => [id, liste] as const)]));
      setPassifs((prev) => new Map([...prev, ...paires.map(([id, , , ps]) => [id, ps] as const)]));
    });
    return () => {
      annule = true;
    };
  }, [lignes, kits]);
  const monsterById = useMemo(
    () => new Map(allMonsters.map((m) => [String(m.id), m])),
    [allMonsters]
  );

  // ⚠️ **Ouverture DEPUIS L'OPTIMIZER** : l'état est chargé une fois. Un plan
  // attend les kits de TOUTES ses lignes, des deux camps, puis revient en lignes
  // portant la projection du plan : l'outil rouvert donne le plateau du plan.
  // L'analyse part ensuite toute seule (`analyseALOuverture`).
  const [restauration, setRestauration] = useState<'attente' | 'prete' | 'introuvable' | null>(ouverture ? 'attente' : null);
  const bestiaire = useMemo(() => new Map(allMonsters.map((m) => [m.id, m] as const)), [allMonsters]);
  const poserEtat = (e: EtatOutil) => {
    setAuto(false);
    setLignes(e.lignes);
    setLeadAllie(e.leads.allie);
    setLeadEnnemi(e.leads.ennemi);
    setLeadChoisi({ allie: true, ennemi: true });
    setSortChoisi(e.choix.sort);
    setSortChoisi2(e.choix.sort2);
    setCibleSort(e.choix.cible);
    setAtbChoisi(e.choix.atbChoisi);
    setOrdreVoulu(e.ordre);
    setOrdreRange(e.ordreRange);
    setContenu(e.contenu);
    if (e.lignes.some((l) => l.camp === 'allie')) setAnalyseALOuverture(true);
  };
  // Les kits de TOUTES les lignes du plan, lus à part : ils ne dépendent pas
  // des lignes de l'outil, qu'un geste pendant la lecture pourrait changer.
  const planOuvert = ouverture && 'plan' in ouverture ? ouverture.plan : null;
  const kitsPlan = useDonneesKitPlan(planOuvert, bestiaire);
  const sansKit = !!planOuvert && planOuvert.lignes.every((l) => bestiaire.get(l.monsterId)?.com2usId == null);
  const ouvert = useRef(false);
  useEffect(() => {
    if (ouvert.current || !ouverture) return;
    if ('etat' in ouverture) {
      ouvert.current = true;
      poserEtat(ouverture.etat);
      setRestauration('prete');
      return;
    }
    if (!kitsPlan && !sansKit) return;
    ouvert.current = true;
    const e = etatDepuisPlan(ouverture.plan, kitsPlan?.donnees ?? { kits: new Map(), sorts: new Map(), passifs: new Map() }, bestiaire);
    if (!('lignes' in e)) {
      setRestauration('introuvable');
      return;
    }
    poserEtat(e);
    setRestauration('prete');
  }, [ouverture, kitsPlan, sansKit, bestiaire]);
  // « Appliquer » attend aussi les kits des lignes de l'outil : un plan construit
  // sans eux perdrait les sorts et les gains de passif de référence. Et
  // l'analyse d'ouverture, qui écrit ces sorts.
  const kitsLus = !analyseALOuverture && lignes.every((l) => l.monster.com2usId == null || kits.has(l.monster.com2usId));

  // Decks importables : les équipes de siège du compte qui portent au moins un
  // monstre connu. `cle` porte la source, jamais `team.id` seul — deux équipes
  // de listes différentes peuvent partager un id (voir OptimizerSection.tsx).
  const decks = useMemo<DeckDispo[]>(() => {
    const out: DeckDispo[] = [];
    const ajouter = (source: SourceDeck, teams: SiegeTeam[]) => {
      teams.forEach((team, i) => {
        const monstres = team.slots
          .map((sl) => (sl.monsterId ? monsterById.get(sl.monsterId) : null))
          .filter((m): m is Monster => !!m);
        if (monstres.length === 0) return;
        out.push({ cle: `${source}:${i}`, source, team, libelle: teamSummary(team, monsterById, equipeVide), monstres });
      });
    };
    ajouter('defense', siegeDefenseTeams);
    ajouter('offense', siegeOffenseTeams);
    // L'arène après le siège : ses équipes de 4, avec les leads d'arène.
    ajouter('arene-defense', equipesArene.defense);
    ajouter('arene-offense', equipesArene.offense);
    ajouter('arene-interserveur', equipesArene.interserveur);
    ajouter('arene-dimension-defense', equipesArene['dimension-defense']);
    ajouter('arene-dimension-offense', equipesArene['dimension-offense']);
    return out;
  }, [siegeDefenseTeams, siegeOffenseTeams, equipesArene, monsterById, equipeVide]);

  function ajouter(camp: Camp, id: string) {
    const uid = uidDe(camp, id);
    if (lignes.some((l) => l.uid === uid)) return;
    const monster = allMonsters.find((m) => String(m.id) === id);
    if (!monster) return;
    setLignes((prev) => [...prev, ligneVierge(monster, camp)]);
  }

  // Import d'un deck de siège dans un camp : le deck REMPLACE la composition de
  // ce camp — un deck est une équipe, pas une liste de monstres à empiler. Sans
  // ça, importer une deuxième défense entassait six monstres du même côté.
  //
  // ⚠️ **Ce qui était dans ce camp est perdu** (vitesses corrigées à la main,
  // modificateurs, compétences retouchées). C'est le prix du geste demandé, et
  // il ne touche QUE le camp visé : l'autre garde tout. Le deck reste dans
  // Siège, réimportable à volonté.
  //
  // Les deux camps y ont droit : une défense de siège se joue aussi bien depuis
  // l'autre bord, et c'est même là qu'on la connaît le mieux (on l'a affrontée).
  // Rend `true` si l'équipe a bien été importée — un deck dont aucun monstre
  // n'est connu ne change rien, et l'appelant ne doit pas croire le contraire.
  // `regle` : celle du contenu de l'équipe — une équipe d'arène applique les
  // leads d'arène (voir `regleDeSource`).
  function importerDeck(camp: Camp, team: SiegeTeam, regle: RegleLead = 'siege'): boolean {
    const deck = deckPourSpeedTune(team, monsterById, regle);
    if (deck.monstres.length === 0) return false;
    // ⚠️ Changer de deck OUBLIE l'analyse précédente : elle portait sur une autre
    // composition, et la relancer toute seule écrirait par-dessus un réglage
    // qu'on vient d'importer. On reclique quand on veut.
    setAuto(false);
    // ⚠️ **Les sorts choisis du camp s'en vont avec la composition.** Ils sont
    // rangés par monstre (`camp:id`) et survivaient donc à un import : on
    // rejouait le choix fait pour l'équipe PRÉCÉDENTE — y compris un sort qu'une
    // version antérieure avait posé d'office. L'outil comptait alors un effet
    // que le siège, lui, écarte : deux verdicts sur la même équipe.
    //
    // ⚠️ Ceux que l'équipe importée a GARDÉS (« Voir le speed tune ») prennent
    // leur place : la carte juge avec eux, l'outil doit répondre pareil. En face,
    // personne ne lance rien : rien à reprendre.
    const gardes = camp === 'allie' ? choixDeLEquipe(team.sortsSpeedTune, (id) => uidDe(camp, id)) : {};
    setSortChoisi((m) => ({ ...oublierCamp(m, camp), ...gardes.sort }));
    setSortChoisi2((m) => ({ ...oublierCamp(m, camp), ...gardes.sort2 }));
    setCibleSort((m) => ({ ...oublierCamp(m, camp), ...gardes.cible }));
    setAtbChoisi((m) => ({ ...oublierCamp(m, camp), ...gardes.atbChoisi }));
    if (camp === 'allie') equipeOuverte.current = null;
    // ⚠️ L'ordre rangé à la main s'en va aussi : il portait sur l'équipe
    // précédente, et le nouveau deck y entrait dans l'ordre de ses slots.
    const ordre = gardes.ordre
      ? { voulu: gardes.ordre, range: true }
      : ordreApresImport(camp, { voulu: ordreVoulu, range: ordreRange });
    setOrdreVoulu(ordre.voulu);
    setOrdreRange(ordre.range);
    setLignes((prev) => [
      // ⚠️ La référence saute AUSSI quand on importe dans l'autre camp : elle
      // copiait une équipe qui vient de changer.
      ...prev.filter((l) => l.camp !== camp && !l.reference),
      ...lignesDeDeck(deck, camp),
    ]);
    // Le lead du leader du deck, avec sa portée : un lead d'élément ne vaut
    // que pour les monstres de cet élément (voir speedTuneDeck.ts).
    //
    // ⚠️ **Toujours écrit, « Sans » compris.** Un deck sans lead de vitesse
    // laissait en place celui du deck précédent : on calculait la nouvelle
    // équipe avec un +28 % qui n'existait plus, et le siège — qui lit `lead ?? 0`
    // — répondait autre chose que l'outil sur la même compo. Importer un deck,
    // c'est importer TOUT ce qui fait ses vitesses.
    // ⚠️ Un deck IMPOSE son lead : c'est un choix, il ne se fait pas déloger par
    // le défaut au premier monstre ajouté ensuite.
    poserLead(camp)(deck.lead);
    return true;
  }

  // Analyse automatique : quand « En face » est VIDE, on n'a rien à devancer —
  // l'outil se donne alors un adversaire de référence, la copie du monstre le
  // plus rapide de l'équipe (même lead, même vitesse de runes). Autrement dit :
  // « est-ce que toute mon équipe joue avant un monstre aussi rapide que mon
  // plus rapide ? » — le point de départ d'un speed tune quand on ne sait pas
  // encore qui on affronte. Le monstre est AJOUTÉ en face, donc réglable et
  // retirable comme n'importe quel autre.
  // Le monstre le plus rapide de l'équipe (visible, vitesse connue) : le modèle
  // de l'adversaire de référence.
  const plusRapideAllie = () => plusRapideAllieDe(lignes, leads, donneesKit);
  const ligneReference = (modele: Ligne) => ligneReferenceDe(modele, lignes, donneesKit);

  // `mods` : ce que l'analyse a écrit POUR la référence. Elle le porte dès sa
  // création — une ligne posée sans ses modificateurs afficherait une grille qui
  // ment sur ce qui est calculé.
  function analyseAuto(mods?: { atbMod: ModParTick; speedMod: ModParTick }) {
    const modele = plusRapideAllie();
    if (!modele) return;
    // ⚠️ **Le camp d'en face prend MON lead**, portée comprise : la référence est
    // une COPIE de mon monstre le plus rapide, et un repère qui court moins vite
    // que son modèle déclarerait tuné n'importe quoi. Reste modifiable — c'est un
    // point de départ, pas un verrou.
    //
    // ⚠️ **`poserLead`, pas `setLeadEnnemi`** : c'est un CHOIX, et il doit être
    // marqué comme tel. Écrit directement, le défaut « lead présent dans
    // l'équipe » le reprenait au rendu suivant — la référence retombait au lead
    // de son camp d'accueil (souvent aucun) et devenait plus lente que le
    // monstre qu'elle copie. L'outil déclarait alors tuné à peu près n'importe
    // quoi.
    //
    // ⚠️ Pas quand une VRAIE composition est en face : elle a son propre lead,
    // l'écraser recalculerait des adversaires réels avec le mien.
    if (!lignesVisibles.some((l) => l.camp === 'ennemi' && !l.reference)) {
      poserLead('ennemi')(leadAllie);
    }
    const ref = { ...ligneReference(modele), ...(mods ?? {}) };
    setLignes((prev) => [...prev.filter((l) => !l.reference && l.uid !== ref.uid), ref]);
  }

  // Copier un monstre dans le camp d'en face — pour se mesurer à lui.
  //
  // ⚠️ **Elle REMPLACE une ligne du même monstre déjà présente en face.** Ne
  // rien faire dans ce cas aurait donné un bouton qui, parfois, ne produit rien
  // à l'écran : le geste est explicite, sa réponse doit l'être aussi. Et la
  // copie repart des valeurs du modèle, ce que l'utilisateur vient justement de
  // demander.
  //
  // ⚠️ **La référence automatique est retirée au passage** : elle n'existe que
  // faute d'adversaire (voir `analyseAuto`). La laisser aurait mis DEUX
  // adversaires en face, dont un que personne n'a posé.
  function copierEnFace(uid: string) {
    setLignes((prev) => {
      const modele = prev.find((l) => l.uid === uid);
      if (!modele) return prev;
      const copie = ligneCopiee(modele, prev, donneesKit);
      return [...prev.filter((l) => l.uid !== copie.uid && !l.reference), copie];
    });
  }

  function retirer(uid: string) {
    setLignes((prev) => prev.filter((l) => l.uid !== uid));
  }
  // L'ordre de l'équipe départage les vitesses égales : voir `deplacerDansCamp`.
  function deplacerLigne(uid: string, sens: -1 | 1) {
    setLignes((prev) => deplacerDansCamp(prev, uid, sens));
  }
  function basculerMasque(uid: string) {
    setLignes((prev) => prev.map((l) => (l.uid === uid ? { ...l, masque: !l.masque } : l)));
  }
  // ⚠️ Toute saisie sur une ligne lui retire le drapeau « référence » : à partir
  // du moment où on la règle, elle n'est plus une copie qui suit l'équipe mais un
  // adversaire à part entière — et l'écraser au prochain changement serait une
  // perte de travail silencieuse.
  function setRuneSpeed(uid: string, v: number | null) {
    setLignes((prev) => prev.map((l) => (l.uid === uid ? { ...aLaMain(l), runeSpeed: v } : l)));
  }
  function basculerPassif(uid: string) {
    setLignes((prev) =>
      prev.map((l) => (l.uid === uid ? { ...aLaMain(l), passifActif: l.passifActif === false } : l))
    );
  }
  function setCumuls(uid: string, v: number | null) {
    setLignes((prev) => prev.map((l) => (l.uid === uid ? { ...aLaMain(l), cumulsPassif: v } : l)));
  }
  function basculerSwift(uid: string) {
    setLignes((prev) => prev.map((l) => (l.uid === uid ? { ...aLaMain(l), swift: !l.swift } : l)));
  }
  function setArtefact(uid: string, v: number | null) {
    setLignes((prev) => prev.map((l) => (l.uid === uid ? { ...aLaMain(l), artefactBuff: v } : l)));
  }

  // Écrit une valeur dans la grille `champ`, pour un tick donné.
  //
  // ⚠️ **0 est une VALEUR, pas un effacement.** Une case à 0 annule ce que la
  // compétence pose à ce tick — c'est tout l'intérêt : écarter un effet
  // aléatoire (réduction d'ATB à 70 % de chances) dont un tune ne doit pas
  // dépendre. Seule une case VIDE (`null`) rend la main à la compétence.
  function setMod(champ: ChampMod, uid: string, tick: number, v: number | null) {
    setLignes((prev) =>
      prev.map((l) => (l.uid === uid ? modifierMod(l, champ, tick, v) : l))
    );
  }
  function setModEquipe(champ: ChampMod, camp: Camp, tick: number, v: number | null) {
    setLignes((prev) => prev.map((l) => (l.camp === camp ? modifierMod(l, champ, tick, v) : l)));
  }

  const leadDe = (camp: Camp) => leadDeCamp(leads, camp);

  // Des raccourcis sur la LIB, pour que le rendu se lise sans paramètres : tout
  // ce qui suit est calculé dans lib/speedTuneLignes.ts.
  const passifDe = (l: Ligne) => passifDeLigne(l, donneesKit);
  const passifActifDe = (l: Ligne) => passifActifDeLigne(l);
  const gainPassifDe = (l: Ligne) => gainPassifDeLigne(l, donneesKit);
  const ampliDe = (camp: Camp) => ampliDeLignes(lignes, camp, donneesKit);
  const combatDe = (l: Ligne) => combatDeLigne(l, leadDeCamp(leads, l.camp), donneesKit);

  const lignesVisibles = useMemo(() => visibles(lignes), [lignes]);

  // Le sort qu'un monstre lance à son tour. Hors analyse poussée (ou sans choix
  // explicite), c'est celui que la lecture du kit a retenu ; en analyse poussée,
  // celui qu'on lui a désigné — '' voulant dire « il ne lance rien de tout ça ».
  const choixSorts = useMemo(
    () => ({ sort: sortChoisi, sort2: sortChoisi2, cible: cibleSort, atbChoisi: atbChoisi }),
    [sortChoisi, sortChoisi2, cibleSort, atbChoisi]
  );
  const sortsDe = (l: Ligne) => sortsDeLigne(l, donneesKit);
  const sortActif = (l: Ligne, choix: Record<string, string> = sortChoisi) =>
    sortActifDe(l, donneesKit, { ...choixSorts, sort: choix });
  const sortAuto = (l: Ligne) => sortRetenu(entreeDe(l), donneesKit);
  const sortSecond = (l: Ligne) => sortSecondDe(l, donneesKit, choixSorts);

  // ⚠️ L'entrée du moteur vient de la LIB (`tuneDe`) : elle a été écrite deux
  // fois dans ce fichier, et les deux versions ont divergé.
  const tune = useMemo(
    () => tuneDe(lignes, leads, donneesKit, choixSorts),
    [lignes, leadAllie, leadEnnemi, donneesKit, choixSorts]
  );

  // Simulation multi-tours avec les modificateurs, sur l'horloge du contenu
  // (40 ticks en siège, la même durée de jeu en raid et en RTA).
  const sim = useMemo(() => simuler(tune, horloge), [tune, horloge]);
  // La première colonne montrée des tableaux (le tick 1 en siège).
  const debut = useMemo(() => debutAffiche(sim, contenu, tune), [sim, contenu, tune]);

  // L'ANALYSE : elle lit les kits, puis POSE le résultat dans les grilles, comme
  // si on les avait remplies à la main. Après quoi elle ne repasse plus.
  //
  // ⚠️ **Tout le calcul vient de `analyseAutomatique`** (lib/speedTuneAuto.ts),
  // celui-là même qu'utilise la card de siège. L'écran avait sa propre pipeline :
  // deux chemins pour une même question, et ils ont fini par se contredire — une
  // équipe déclarée « pas speed tune » au siège et « speed tune » dans l'outil.
  // Un seul calcul, une seule réponse.
  //
  // `respecterPlan` : l'analyse d'ouverture d'un plan. Les cases saisies et
  // l'adversaire du plan restent tels quels, pour qu'ouvrir ne change pas le
  // verdict d'une équipe déjà réglée ; une référence n'est posée que si
  // personne n'est en face.
  function analyser({ respecterPlan = false }: { respecterPlan?: boolean } = {}) {
    // ⚠️ **L'analyse remplit AUSSI l'ordre des sorts** : elle y pose l'ordre que
    // les vitesses produisent et, pour chacun, le sort que son kit a retenu.
    // Un sort déjà CHOISI n'est jamais réécrit (sinon le choix se
    // réinitialiserait sous les doigts, la relance étant déclenchée par le
    // changement lui-même) ; une chaîne vide est un choix, pas une absence.
    //
    // ⚠️ **L'adversaire de RÉFÉRENCE est écarté** : dans la lib il ne lance
    // rien — c'est un repère de vitesse, pas un monstre qui joue son kit. Lui
    // donner un sort ici aurait suffi à faire diverger les deux écrans.
    const choix: Record<string, string> = { ...sortChoisi };
    for (const l of lignesVisibles) {
      if (l.reference || choix[l.uid] !== undefined) continue;
      const detecte = sortAuto(l);
      if (detecte) choix[l.uid] = detecte.nom;
    }
    setSortChoisi(choix);

    const allies = lignesVisibles.filter((l) => l.camp === 'allie');
    // ⚠️ **Les sorts DÉSIGNÉS passent à l'analyse**, et l'adversaire de référence
    // porte l'identifiant de SA ligne : sans ça, ce que l'analyse lui écrivait
    // n'atterrissait nulle part, et la grille montrait autre chose que ce qui
    // était calculé. Un modificateur invisible mais appliqué est la pire erreur
    // possible ici — on ne peut plus vérifier un seul chiffre de l'écran.
    const modele = plusRapideAllie();
    // ⚠️ Le MÊME constructeur que `ligneReference` (voir speedTuneLignes.ts) :
    // la référence a son propre espace de noms pour ne pas écraser un vrai
    // adverse portant le même monstre.
    const garderEnFace = respecterPlan && lignesVisibles.some((l) => l.camp === 'ennemi');
    const uidRef = garderEnFace
      ? lignesVisibles.find((l) => l.reference)?.uid
      : modele ? uidReference(modele.monster.id) : undefined;
    // ⚠️ Le lead voyage DANS chaque entrée (`EntreeAuto.lead`) : c'est la seule
    // façon de dire « +33 % pour les alliés Eau seulement ». Le second argument
    // n'est plus que le repli d'un monstre qui n'en porterait pas.
    // ⚠️ **LE PLATEAU ENTIER, pas seulement ton camp.** Un adverse occupe des
    // ticks : sans lui, l'analyse plaçait les tours alliés un cran trop tôt dès
    // qu'il coupait, et ce qu'elle écrivait dans les grilles ne tombait plus au
    // tick suivant le lanceur. L'ordre d'affichage est conservé — c'est lui qui
    // départage deux barres pleines à vitesse égale.
    // ⚠️⚠️ **LA RÉFÉRENCE EST REPOSÉE AVANT L'ANALYSE, PAS APRÈS.**
    //
    // Elle ne l'était qu'à la toute fin (`analyseAuto`, plus bas) : l'analyse
    // tournait donc contre la référence de la fois PRÉCÉDENTE, et le verdict
    // avait systématiquement une analyse de retard. Le cas qui l'a fait voir :
    // Chilling à +220 des deux côtés, on monte à +221, on analyse (la référence
    // suit et coupe), on redescend à +220 — l'écran replace bien nos tours en
    // direct, mais la référence reste à +221. « Relancer » calculait alors avec
    // un adverse à +221 contre un allié à +220, le plaçait au tick 4 devant nous
    // au 5, et écrivait le buff de vitesse un tick trop loin. Un SECOND clic sur
    // « Relancer », sans rien changer, donnait la bonne réponse — la référence
    // ayant enfin rattrapé son modèle.
    //
    // ⚠️ **La PLACE compte autant que la vitesse** : à vitesse égale, c'est
    // l'ordre du tableau qui départage (`placement`, voir `simuler`) — et le cas
    // ci-dessus est précisément une égalité. La référence est donc posée EN FIN
    // de liste, exactement comme le fait `analyseAuto` ; sinon les deux chemins
    // trancheraient l'égalité dans deux sens.
    const vraiEnnemi = lignesVisibles.some((l) => l.camp === 'ennemi' && !l.reference);
    const poseReference = !garderEnFace && (!vraiEnnemi || toujoursReference);
    const lignesAnalysees =
      poseReference && modele
        ? [...lignes.filter((l) => !l.reference && l.uid !== uidRef), ligneReference(modele)]
        : lignes;
    const plateau = plateauDeLignes(lignesAnalysees, leads);
    const resultat = analyseAutomatique(plateau, 0, donneesKit, {
      choix: { sort: choix, sort2: sortChoisi2, cible: cibleSort, atbChoisi: atbChoisi },
      idReference: uidRef,
      horizon: horloge,
      ...(respecterPlan ? { saisiesAllies: new Map(allies.flatMap((l) => {
        const saisies = casesSaisies(l);
        return saisies ? [[l.uid, saisies] as const] : [];
      })) } : {}),
    });

    if (!ordreRange) {
      const parVitesse = resultat.ordre.map((a) => a.id);
      const ids = allies.map((l) => l.uid);
      setOrdreVoulu([
        ...parVitesse.filter((id) => ids.includes(id)),
        ...ids.filter((id) => !parVitesse.includes(id)),
      ]);
    }
    // Ce qu'on vient d'écrire ne doit pas déclencher une relance en boucle.
    // ⚠️ `choix` prend la place de `sortChoisi` : c'est la valeur qu'on vient de
    // poser par `setSortChoisi`, celle que la signature vaudra au rendu suivant.
    premiereSignature.current = signatureDes(choix, sortChoisi2, cibleSort, atbChoisi);

    setAuto(true);
    setLignes((prev) =>
      prev.map((l) => {
        const mods = resultat.mods.get(l.uid);
        return mods ? { ...l, ...mods } : l;
      })
    );

    // ⚠️ **L'adversaire de référence est REPOSÉ à chaque analyse**, sur le plus
    // rapide du MOMENT : un passif appliqué (Chilling, +20 par buff) change qui
    // l'est, et une référence figée comparait l'équipe à un monstre qui ne
    // l'était plus. Un VRAI adversaire, lui, n'est jamais remplacé — c'est une
    // composition qu'on affronte, pas un repère.
    if (poseReference) analyseAuto(resultat.mods.get(uidRef ?? ''));
  }

  // ⚠️ **TOUT ce qui entre dans `choix` rend l'analyse fausse en changeant** —
  // pas seulement le sort. Le reste (vitesses, artéfacts, cases des grilles) est
  // un réglage de l'utilisateur, et l'automatisation n'y revient jamais.
  //
  // ⚠️ **La CIBLE en fait partie, et elle y manquait.** Désigner « sur :
  // lui-même » change complètement ce que l'analyse écrit — qui reçoit la barre,
  // qui reçoit le buff, et donc à quel tick chacun joue ensuite. Sans elle dans
  // la signature, changer la cible ne relançait rien : les grilles gardaient les
  // valeurs calculées pour la cible PRÉCÉDENTE. On voyait donc un buff tomber
  // au mauvais tick, sur un écran par ailleurs cohérent — le pire cas, parce que
  // rien n'a l'air cassé.
  //
  // ⚠️ Cette liste doit rester le MIROIR de `choixSorts` (l'objet passé à
  // `analyseAutomatique`). Une entrée ajoutée là et oubliée ici retombe dans le
  // même défaut ; un contrôle de source le vérifie (tests/speed-tune.test.ts).
  //
  // ⚠️⚠️ **UNE SEULE construction, pour les DEUX usages.** La signature est
  // comparée ici, et RÉÉCRITE par `analyser()` juste après qu'il a rempli les
  // sorts manquants. Écrites séparément, les deux ont divergé : en ajoutant la
  // cible à celle-ci, l'autre est restée à deux entrées, et les chaînes ne
  // pouvaient plus jamais coïncider. Le garde-fou ne gardait donc plus rien —
  // `analyser()` repartait une seconde fois, cette fois sur des lignes qui
  // PORTAIENT DÉJÀ ses grilles, et les sorts étaient comptés deux fois.
  const signatureDes = (
    sorts: Record<string, string>,
    seconds: Record<string, string>,
    cibles: Record<string, CibleDesignee>,
    auChoix: Record<string, number>
  ) => JSON.stringify([sorts, seconds, cibles, auChoix]);
  const sortsSignature = signatureDes(sortChoisi, sortChoisi2, cibleSort, atbChoisi);
  const premiereSignature = useRef(sortsSignature);
  useEffect(() => {
    if (!auto || premiereSignature.current === sortsSignature) {
      premiereSignature.current = sortsSignature;
      return;
    }
    premiereSignature.current = sortsSignature;
    analyser();
  }, [sortsSignature, auto]);

  // ⚠️ **L'analyse part TOUTE SEULE quand on arrive depuis un deck ou depuis une
  // équipe de l'Optimizer** — et seulement là. La question est déjà posée : on a cliqué « voir le speed tune »
  // sur une équipe précise, et la carte du siège venait d'y répondre. Faire
  // recliquer « Analyser » pour obtenir cette même réponse serait un geste pour
  // rien.
  //
  // ⚠️ L'import d'un deck FAIT DANS l'outil, lui, ne relance rien (voir
  // `importerDeck`) : on y compare des compositions, et une analyse qui repasse
  // écrirait par-dessus les grilles qu'on est en train de régler. Les deux
  // gestes n'ont pas la même intention.
  //
  // ⚠️ **On attend les KITS.** Ils se chargent en asynchrone : analyser avant
  // qu'ils soient là donnerait une équipe sans ses sorts — donc sans les boosts
  // de barre et les buffs de vitesse, donc un verdict faux, écrit dans les
  // grilles comme s'il était sûr.
  useEffect(() => {
    if (!analyseALOuverture) return;
    const allies = lignesVisibles.filter((l) => l.camp === 'allie');
    if (allies.length === 0) return;
    if (!allies.every((l) => l.monster.com2usId == null || kits.has(l.monster.com2usId))) return;
    setAnalyseALOuverture(false);
    analyser({ respecterPlan: !!planOuvert });
    setSuivre(true);
  }, [analyseALOuverture, lignesVisibles, kits]);

  // ⚠️ **Les sorts et les cibles changés ici se gardent avec l'équipe ouverte**,
  // à chaque geste : on ferme la modale sans rien valider. Le premier passage ne
  // fait que photographier ce qu'on vient de charger : ouvrir n'est pas choisir,
  // et ne doit pas défaire une validation à la main.
  //
  // ⚠️ Seulement tant que « Ton équipe » EST cette équipe : un monstre ajouté,
  // retiré ou masqué, et l'on essaie autre chose.
  const sortsVus = useRef<string | null>(null);
  useEffect(() => {
    if (!suivre || !onMemoriserSorts || !equipeOuverte.current) return;
    const allies = new Map(lignesVisibles.filter((l) => l.camp === 'allie').map((l) => [l.uid, l] as const));
    const ici = [...allies.values()].map((l) => String(l.monster.id)).sort().join(',');
    if (ici !== [...equipeOuverte.current].sort().join(',')) return;
    const sorts = sortsAMemoriser(
      choixSorts,
      ordreRange ? ordreVoulu : null,
      (uid) => (allies.has(uid) ? String(allies.get(uid)!.monster.id) : null),
      (uid) => (allies.has(uid) ? (sortAuto(allies.get(uid)!)?.nom ?? '') : '')
    );
    const vus = JSON.stringify(sorts ?? null);
    const avant = sortsVus.current;
    sortsVus.current = vus;
    if (avant !== null && avant !== vus) onMemoriserSorts(sorts);
  }, [suivre, choixSorts, ordreRange, ordreVoulu, lignesVisibles, donneesKit, onMemoriserSorts]);

  // ⚠️ **Le lead d'un camp suit sa composition, tant qu'on ne l'a pas choisi.**
  // Poser un monstre à lead de vitesse et devoir ensuite aller le redire dans
  // l'encart était une saisie pour rien : l'information est déjà là. Dès que
  // l'utilisateur touche au menu (ou importe un deck), le drapeau `leadChoisi`
  // tombe et plus rien ne repasse dessus — « Sans » compris, qui est un choix.
  useEffect(() => {
    for (const camp of ['allie', 'ennemi'] as Camp[]) {
      if (leadChoisi[camp]) continue;
      const present = leadPresent(lignes, camp);
      const actuel = leadDeCamp(leads, camp);
      if (JSON.stringify(present) === JSON.stringify(actuel)) continue;
      (camp === 'allie' ? setLeadAllie : setLeadEnnemi)(present);
    }
  }, [lignes, leadChoisi, leadAllie, leadEnnemi]);

  // ⚠️⚠️ **Le plateau où se cherchent les vitesses REQUIS (chaîne et ordre des
  // sorts) n'est pas celui des tableaux.** Après une analyse, les grilles
  // portent chaque effet de sort au tick où son lanceur jouait AUX VITESSES DU
  // MOMENT. Chercher dessus la vitesse qui manque à un lanceur le faisait jouer
  // plus tôt sans déplacer son boost : avec Kabilla puis Eludia en boosts
  // d'équipe, Eludia coupée, les vitesses annoncées pour Eludia, Lagmaron et
  // Trinity ne comptaient que le boost de Kabilla. Ici, chaque effet suit son
  // lanceur (`plateauDesRequis`) ; sans analyse, ou si la provenance d'une
  // grille est inconnue, les grilles restent la source.
  const plateauRequis = useMemo(
    () => (auto ? (plateauDesRequis(lignes, leads, donneesKit, choixSorts) ?? tune) : tune),
    [auto, lignes, leadAllie, leadEnnemi, donneesKit, choixSorts, tune]
  );
  // Chaîne d'ouverture : toute l'équipe joue-t-elle avant le premier adverse ?
  // Et sinon, quelle vitesse de combat faut-il à ceux qui sont coupés.
  const chaine = useMemo(() => diagnostiquerChaine(tune, horloge), [tune, horloge]);
  const requis = useMemo(
    () => (chaine.ok ? [] : vitessesRequises(plateauRequis, horloge)),
    [plateauRequis, chaine, horloge]
  );
  // L'AUTRE levier quand un buff de vitesse est en jeu : monter l'artéfact
  // « Effet aug. VIT », qui l'amplifie. Vide s'il n'y a rien à en attendre.
  const arteRequis = useMemo(
    () => (chaine.ok ? [] : artefactsRequis(plateauRequis, horloge)),
    [plateauRequis, chaine, horloge]
  );

  // Premiers tours (ordre de tour), numéro d'action par (monstre, tick) et
  // lignes du tableau des barres : la fabrique de la lib, partagée avec
  // l'exemple de l'accueil.
  const { premiers, numAction, lignesTableau } = useMemo(() => vuesDeSimulation(sim), [sim]);

  const ligneParUid = useMemo(() => new Map(lignes.map((l) => [l.uid, l])), [lignes]);

  // L'ordre voulu suit la composition : un allié ajouté entre à la fin, un allié
  // retiré en sort. ⚠️ Il n'est PAS réordonné tout seul ensuite — c'est le choix
  // de l'utilisateur, pas un reflet de la simulation.
  const alliesVisibles = useMemo(
    () => lignesVisibles.filter((l) => l.camp === 'allie').map((l) => l.uid),
    [lignesVisibles]
  );
  useEffect(() => {
    if (!ordreRange) {
      // Ordre des vitesses : celui que la simulation produit aujourd'hui, les
      // alliés qui n'agissent pas (vitesse inconnue) à la fin.
      const parVitesse = premiers.filter((a) => a.camp === 'allie').map((a) => a.id);
      const attendu = [
        ...parVitesse.filter((id) => alliesVisibles.includes(id)),
        ...alliesVisibles.filter((id) => !parVitesse.includes(id)),
      ];
      // ⚠️ Sauf si un import vient de poser le sien dans la même passe : cet
      // effet lit encore l'équipe d'avant.
      if (attendu.join('|') !== ordreVoulu.join('|')) setOrdreVoulu((prev) => (prev === ordreVoulu ? attendu : prev));
      return;
    }
    // ⚠️ **On garde une ligne selon SON MONSTRE, pas selon sa clé.** Une
    // occurrence supplémentaire (`allie:12#2`) ne figure évidemment pas dans la
    // liste des alliés visibles : filtrer sur la clé nue l'aurait effacée à
    // chaque rendu, aussitôt ajoutée.
    const garde = ordreVoulu.filter((cle) => alliesVisibles.includes(litOccurrence(cle).id));
    // Un allié ABSENT de l'ordre y entre — mais une occurrence supplémentaire ne
    // rend pas son monstre « présent » par elle-même : c'est bien le 1ᵉʳ tour
    // qu'on cherche.
    const manquants = alliesVisibles.filter((id) => !garde.includes(id));
    if (manquants.length === 0 && garde.length === ordreVoulu.length) return;
    setOrdreVoulu((prev) => (prev === ordreVoulu ? [...garde, ...manquants] : prev));
  }, [alliesVisibles, ordreVoulu, setOrdreVoulu, ordreRange, premiers]);

  // Verdict de l'analyse poussée : l'ordre est-il tenu, et quelle FENÊTRE de
  // vitesse laisse chaque rang (un rang se rate aussi en étant trop rapide).
  const sequence = useMemo(
    () => diagnostiquerSequence(tune, ordreVoulu, horloge),
    [tune, ordreVoulu, horloge]
  );
  // ⚠️ **ENCHAÎNÉES** : chaque fenêtre suppose les autres corrigées. Calculées
  // indépendamment, deux monstres trop lents à la suite en rendaient une VIDE
  // (« min 286, max 151 ») — l'écran disait « trop lent » SANS DIRE DE COMBIEN,
  // précisément sur le monstre qu'on cherchait à régler. C'est la question qu'on
  // pose ici : quelles vitesses pour que TOUT passe.
  // ⚠️ Sur le plateau des requis, comme la chaîne : chaque boost suit son lanceur.
  const fenetres = useMemo(
    () => fenetresRequises(plateauRequis, ordreVoulu, horloge, 'combat', true),
    [plateauRequis, ordreVoulu, horloge]
  );
  // Le même calcul sur l'autre levier : l'artéfact qui amplifie le buff reçu.
  const fenetresArte = useMemo(
    () => fenetresRequises(plateauRequis, ordreVoulu, horloge, 'artefactBuff', true),
    [plateauRequis, ordreVoulu, horloge]
  );
  const fenetreParUid = useMemo(() => new Map(fenetres.map((f) => [f.id, f])), [fenetres]);
  const fenetreArteParUid = useMemo(() => new Map(fenetresArte.map((f) => [f.id, f])), [fenetresArte]);
  const problemeParUid = useMemo(
    () => new Map(sequence.problemes.map((p) => [p.id, p])),
    [sequence]
  );

  // Ce qu'il manque à un monstre, en une pastille : les points de vitesse de
  // runes, ou — si un buff de vitesse court sur son camp — les points d'artéfact
  // « Effet aug. VIT » qui feraient la même chose. Rien d'autre.
  function cibleFenetre(f: Fenetre | undefined): number | null | undefined {
    if (!f) return undefined;
    if (f.min == null || f.max == null || f.min > f.max) return undefined;
    if (f.combatActuel < f.min) return f.min;
    if (f.combatActuel > f.max) return f.max;
    return null;
  }

  // ⚠️ Les deux sorts passent par la MÊME fonction : voir `noterChoix`. Écrites
  // séparément, elles avaient divergé — et « Aucun sort » en second tour
  // effaçait le choix au lieu de l'enregistrer.
  function choisirSort(uid: string, valeur: string) {
    setSortChoisi((prev) => noterChoix(prev, uid, valeur));
  }

  // L'allié visé par un sort mono-cible, les alliés visés par un sort qui en
  // touche plusieurs. '' ou [] = le défaut (barre la plus basse).
  function choisirCible(uid: string, valeur: CibleDesignee) {
    setCibleSort((prev) => ({ ...prev, [uid]: valeur }));
  }

  // La valeur désignée du remplissage au choix de ce tour, en paliers. 0 = le
  // défaut, et il ne se stocke pas : rien de désigné vaut zéro.
  function choisirAtb(uid: string, n: number) {
    setAtbChoisi((prev) => {
      const { [uid]: _, ...reste } = prev;
      return n > 0 ? { ...reste, [uid]: n } : reste;
    });
  }

  // ⚠️ **UN TOUR DE PLUS pour un monstre déjà là.** Un combo le fait jouer deux
  // fois avant l'adverse (Racuni se vise au S2, sa barre se remplit, il rejoue
  // et enchaîne son S1) : sans cette ligne, le combo n'est ni descriptible ni
  // vérifiable.
  //
  // ⚠️ **Ajouter une ligne RANGE l'ordre** (`ordreRange`). Sans ça, la
  // resynchronisation sur les vitesses reconstruit la liste à partir de la
  // simulation et l'occurrence disparaît dans la foulée — un clic sans effet
  // visible. Poser un combo EST un choix d'ordre : c'est le même geste que
  // monter ou descendre une ligne.
  function ajouterOccurrence(uid: string) {
    const base = litOccurrence(uid).id;
    setOrdreRange(true);
    setOrdreVoulu((prev) => {
      const rangs = prev.map((c) => litOccurrence(c)).filter((o) => o.id === base).map((o) => o.n);
      const cle = cleOccurrence(base, Math.max(0, ...rangs) + 1);
      // Juste APRÈS la dernière ligne de ce monstre : un tour de plus se joue à
      // sa suite, pas en fin de liste derrière tout le monde.
      let i = -1;
      prev.forEach((c, j) => {
        if (litOccurrence(c).id === base) i = j;
      });
      const out = [...prev];
      out.splice(i + 1, 0, cle);
      return out;
    });
  }

  // ⚠️ **Le 1ᵉʳ tour ne se retire pas** : il n'est pas un ajout, c'est la
  // présence du monstre dans l'ordre. Le retirer devrait le sortir de l'équipe,
  // et ce n'est pas ce que la croix d'une ligne veut dire.
  function retirerOccurrence(cle: string) {
    if (litOccurrence(cle).n <= 1) return;
    setOrdreVoulu((prev) => prev.filter((c) => c !== cle));
    // Ce qui était désigné pour ce tour-là part avec lui : le laisser ferait
    // ressusciter un sort sur la prochaine occurrence qui reprendrait la clé.
    setSortChoisi((prev) => {
      const { [cle]: _, ...reste } = prev;
      return reste;
    });
    setCibleSort((prev) => {
      const { [cle]: _, ...reste } = prev;
      return reste;
    });
    setAtbChoisi((prev) => {
      const { [cle]: _, ...reste } = prev;
      return reste;
    });
  }

  function choisirSecond(uid: string, valeur: string) {
    setSortChoisi2((prev) => noterChoix(prev, uid, valeur));
  }

  function deplacer(uid: string, sens: -1 | 1) {
    setOrdreRange(true); // à partir d'ici, l'ordre est un CHOIX : il ne suit plus les vitesses
    setOrdreVoulu((prev) => {
      const i = prev.indexOf(uid);
      const j = i + sens;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  const requisParUid = useMemo(() => new Map(requis.map((r) => [r.id, r])), [requis]);
  const arteParUid = useMemo(() => new Map(arteRequis.map((r) => [r.id, r])), [arteRequis]);

  // Regroupement par tick NATUREL (vitesse seule, sans modificateur) pour poser
  // le portrait dans la case du repère qui correspond à la vitesse du monstre.
  const parTick = useMemo(
    () => parTickNaturel(lignes, leads, donneesKit, contenu),
    // ⚠️ **`donneesKit` EN FAIT PARTIE.** `combatDe` y lit le gain de passif
    // (Shumar +15, Chilling +20 par buff) : les kits se chargeant en asynchrone,
    // sans cette dépendance les repères restaient calculés SANS le gain une fois
    // les données arrivées — et contredisaient la card et le tableau, qui eux le
    // comptaient. Un écran qui se contredit sur la même vitesse.
    // (`leads` est recréé à chaque rendu : ses deux leads, comme pour `tune`.)
    [lignes, leadAllie, leadEnnemi, donneesKit, contenu]
  );

  const rien = lignes.length === 0;
  const rienVisible = lignesVisibles.length === 0;
  // Grilles et repère ne comptent que les visibles.
  const aAllie = lignesVisibles.some((l) => l.camp === 'allie');
  const aEnnemi = lignesVisibles.some((l) => l.camp === 'ennemi');

  const nomDe = (uid: string) => ligneParUid.get(uid)?.monster.name ?? '?';
  // Vitesse de runes qu'il MANQUE pour atteindre une vitesse de combat cible.
  // Ce qu'il faut AJOUTER en vitesse de runes pour atteindre une vitesse de
  // combat cible.
  //
  // ⚠️ **Le Swift entre dans le calcul**, et il y était codé en dur à `false`.
  // La vitesse de combat de la ligne, elle, se calcule avec `l.swift` : les deux
  // formules décrivaient donc le même monstre différemment. Comme la Rapidité
  // apporte 25 % de la base et que `combatSpeed` la retire à plat avant de la
  // remettre dans la somme des pourcentages, l'écart tombe sur un arrondi — il
  // vaut 0 ou 1 selon la base et le lead.
  //
  // ⚠️ **Mesuré : 40 % des cas réalistes** (base 85→135, leads du jeu, cibles
  // 200→420) demandaient **un point de trop peu**. On appliquait « +18 SPD », on
  // restait à 1 du compte, et l'outil réclamait ce dernier point — d'où
  // l'impression d'un « il manque 1 de SPD » qui ne s'en va jamais.
  const runesPour = (l: Ligne, combatCible: number): number | null => {
    // ⚠️ **Le GAIN DE PASSIF se retire de la cible.** La vitesse que le solveur
    // vise est celle que la card affiche, gain compris (`combatDe` = vitesse de
    // combat + `gainPassifDe`). Les runes, elles, ne portent que la première
    // part : viser la cible ENTIÈRE revenait à demander en runes ce que le
    // passif donne déjà — +40 de trop sur un Chilling à 2 buffs.
    const besoin = runeSpeedForTarget(
      l.monster.stats.speed,
      leadPour(leadDe(l.camp), l),
      combatCible - gainPassifDe(l),
      l.swift ?? false
    );
    if (besoin == null) return null;
    const manque = besoin - (l.runeSpeed ?? 0);
    // ⚠️ **« Il manque 0 » est une CONTRADICTION** : si ce monstre doit aller
    // plus vite, le plus petit conseil qu'on puisse donner est +1. Le calcul ne
    // devrait plus jamais rendre 0 — le solveur ne réclame une vitesse que
    // strictement supérieure à l'actuelle, et l'aller-retour est exact depuis
    // que le Swift et le passif y entrent. Ce plancher est un FILET, pas le
    // correctif : il empêche qu'un arrondi futur affiche « +0 SPD », ce qui
    // enverrait chercher une correction qu'on a déjà.
    return Math.max(1, manque);
  };


  return {
    restauration,
    bestiaire,
    kitsLus,
    aAllie,
    aEnnemi,
    nomDe,
    parTick,
    rien,
    rienVisible,
    runesPour,
    ajouter,
    alliesVisibles,
    ampliDe,
    analyseAuto,
    analyser,
    arrivee,
    arteParUid,
    arteRequis,
    auto,
    basculerMasque,
    basculerPassif,
    basculerSwift,
    chaine,
    choisirCible,
    choisirAtb,
    ajouterOccurrence,
    retirerOccurrence,
    choisirSecond,
    choisirSort,
    choixSorts,
    cibleFenetre,
    cibleSort,
    atbChoisi,
    combatDe,
    contenu,
    setContenu,
    horloge,
    debut,
    decks,
    deplacer,
    donneesKit,
    entreeDe,
    fenetreArteParUid,
    fenetreParUid,
    fenetres,
    fenetresArte,
    gainPassifDe,
    importerDeck,
    jouables,
    kits,
    leadAllie,
    leadDe,
    leadEnnemi,
    poserLead,
    leads,
    ligneParUid,
    ligneReference,
    lignes,
    lignesTableau,
    lignesVisibles,
    monsterById,
    montrerAnalyse,
    numAction,
    ordreRange,
    ordreVoulu,
    passifActifDe,
    passifDe,
    passifs,
    plusRapideAllie,
    poussee,
    premiereSignature,
    premiers,
    problemeParUid,
    requis,
    requisParUid,
    deplacerLigne,
    retirer,
    copierEnFace,
    sequence,
    setArtefact,
    setAuto,
    setCibleSort,
    setCumuls,
    setKits,
    setLeadAllie,
    setLeadEnnemi,
    setLignes,
    setMod,
    setModEquipe,
    setMontrerAnalyse,
    setOrdreRange,
    setOrdreVoulu,
    setPassifs,
    setPoussee,
    setRuneSpeed,
    setSortChoisi,
    setSortChoisi2,
    setSorts,
    sim,
    sortActif,
    sortAuto,
    sortChoisi,
    sortChoisi2,
    sortSecond,
    sorts,
    sortsDe,
    sortsSignature,
    toujoursReference,
    tune,
  };
}
