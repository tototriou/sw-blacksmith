import { memo, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw, AlertTriangle, PackageCheck, Swords, Lock, Hammer, Gem, ChevronDown, Tag, EyeOff } from 'lucide-react';
import { CraftLine, RuneDetail } from '../../types';
import { formatRuneEffect, RUNE_EFFECT } from '../../lib/effects';
import { useTraduction } from '../../hooks/useLangue';
import { GemmeChoix, PlafondsReserve, runePotential, RunePotential, runePlan } from '../../lib/runeOptim';
import {
  PERIMETRES_UTILISES,
  PerimetreUtilise,
  RunesUtilisees,
  unionRunesUtilisees,
} from '../../lib/importAccount';
import {
  CraftStock,
  EMPTY_STOCK,
  GRADES_RESERVE,
  buildCraftStock,
  EtatReserve,
  etatsReserve,
  planEnReserve,
  plafondsDeLaReserve,
  reserveDesGrades,
  scenarioDeLaReserve,
} from '../../lib/crafts';
import { nomGrade } from '../../i18n/jeu';
import { useRuneMetric, formatRuneMetric, convertirPalier } from '../../hooks/useRuneMetric';
import { useStickyState } from '../../hooks/useStickyState';
import { useMediaQuery, SOUS_LG } from '../../hooks/useMediaQuery';
import RuneSlotIcon from '../RuneSlotIcon';
import FenetreRunesExclues from './FenetreRunesExclues';
import { VIOLET } from '../PieceDetail';
import Pager from './Pager';
import SetFilter from './SetFilter';
import SlotFilter from './SlotFilter';
import FiltresRunes from './FiltresRunes';
import NumberField from '../../ui/NumberField';
import Selecteur from '../../ui/Selecteur';
import Bouton from '../../ui/Bouton';
import Segmented from '../../ui/Segmented';
import BoutonSensTri from '../BoutonSensTri';
import { SENS_PAR_DEFAUT, SensTri, signeTri } from '../../lib/tri';
import { BoutonIcone, Case, FlottantAuto } from '../../ui';
import MobileSheet from '../../ui/MobileSheet';
import InterrupteurDirect from './InterrupteurDirect';
import HelpPopover from '../HelpPopover';
import AncientFilter, {
  AncientFilter as AncientFilterValue,
  keepAncient,
  normFiltreAntique,
} from './AncientFilter';

interface Props {
  runes: RuneDetail[];
  crafts: CraftLine[];
  // `rune_id` des runes UTILISÉES, par périmètre : posées sur un monstre d'un
  // deck — tous contenus confondus — ou en RTA. Voir
  // `parseUsedRuneIdsParPerimetre`.
  usedRuneIds: RunesUtilisees;
  // Libellés des marqueurs de runes (numéro → texte saisi en jeu). Un marqueur
  // sans libellé en est absent.
  runeMarkerLabels: Record<number, string>;
  // Panneau d'actions mobile — piloté par le bouton « Options » (voir App.tsx),
  // comme la Liste. Ne s'ouvre que sous `lg`.
  menuOuvert: boolean;
  onFermerMenu: () => void;
}

// Exporté : la section « Meules » réutilise la même tuile, pour qu'une rune se
// présente pareil d'un onglet à l'autre.
export interface OptimRow {
  rune: RuneDetail;
  pot: RunePotential;
  id: number;
  // « Gain calculé avec ma réserve » : les tables bornées au sac qui ont donné `pot`,
  // reprises par le plan pour qu'il chiffre la même chose. Absent = sans limite.
  plafonds?: PlafondsReserve;
}

type SortMode = 'gainLegend' | 'gainHero' | 'effCur' | 'potHero' | 'potLegend';
const PAGE = 60;

// L'ordre des tris ; leur libellé : `optimRunes.tris` du dictionnaire.
const SORTS: SortMode[] = ['effCur', 'potHero', 'potLegend', 'gainHero', 'gainLegend'];

const SORT_VAL: Record<SortMode, (p: RunePotential) => number> = {
  gainLegend: (p) => p.legendGain,
  gainHero: (p) => p.heroGain,
  effCur: (p) => p.eff,
  potHero: (p) => p.heroEff,
  potLegend: (p) => p.legendEff,
};

// Scénario (héro/légend) du plan affiché au clic, déduit du tri.
const scenarioOf = (s: SortMode): 'hero' | 'legend' =>
  s === 'gainHero' || s === 'potHero' ? 'hero' : 'legend';

// ⚠️ **Le palier mesure le POTENTIEL du grade retenu**, pas la valeur actuelle :
// la question de l'écran est « que vaudra cette rune une fois travaillée ? ».
// Une rune à 95 % qui monte à 120 % en légendaire mérite d'être vue sous un
// palier de 110 ; filtrée sur l'actuelle, elle disparaissait. Le grade est
// celui du plan (`scenario`) : celui du tri, ou le seul coché sous « Faisable ».
export const potentielDuScenario = (p: RunePotential, s: 'hero' | 'legend') =>
  s === 'hero' ? p.heroEff : p.legendEff;

// Gain signé (« +2.3 » / « -1.4 »), à la précision de la mesure (score = entier).
export const signed = (g: number, metric: 'eff' | 'score') =>
  (g >= 0 ? '+' : '') + (metric === 'eff' ? g.toFixed(1) : String(Math.round(g)));

// Valeur de filtre d'une rune SANS marqueur. Les marqueurs du jeu vont de 1 à 8.
const SANS_MARQUEUR = 0;

// Une case d'un filtre à cases : son libellé (son nombre compris), son
// état, et l'action qui la bascule.
interface ChoixCase {
  cle: string | number;
  libelle: string;
  coche: boolean;
  basculer: () => void;
  // Infobulle de la case (la vraie case est `sr-only` : elle vit sur l'enveloppe).
  title?: string;
}

// FILTRE À CASES — un bouton qui allume le filtre, et des cases qui choisissent
// ce qu'il garde. « Faisable avec ma réserve » (grades), « Runes utilisées »
// (périmètres) et « Marqueurs » partagent ce gabarit : même geste, même rendu,
// un seul endroit où il peut diverger.
//
// ⚠️ **Deux supports, un par format**, et aucun ne déplace ce qu'on clique :
//  - au BUREAU (`large` faux), un bouton d'icône voisin ouvre les cases dans
//    un `FlottantAuto` — hors du flux. Fermé par un clic ailleurs ou Échap ;
//  - dans le panneau « Options » au DOIGT (`large`), les cases sont rendues EN
//    PERMANENCE sous le bouton : leur place est réservée, et aucun flottant ne
//    s'ouvre dans le tiroir (règles descendantes `[data-tiroir]`).
// Les cases n'agissent que filtre allumé : chevron désactivé / cases grisées
// sinon.
//
// ⚠️ `w-full` au doigt : le panneau aligne ses `.flex-col` à gauche
// (`[data-tiroir] .flex-col`, index.css). Sans lui, ce conteneur prend la
// largeur de son contenu, et le `w-full` du bouton ne remplit plus que lui —
// le bouton redevenait plus étroit que ses voisins (vu en capture). `flex-col`
// est gardé pour que le bouton reçoive les mêmes règles `.flex-col > button`
// que « Faisable avec ma réserve ».
function FiltreACases({
  large,
  actif,
  disabled = false,
  onBascule,
  title,
  icone,
  libelle,
  libelleChoix,
  tous,
  choix,
  option,
}: {
  large: boolean;
  actif: boolean;
  disabled?: boolean;
  onBascule: () => void;
  title: string;
  icone: ReactNode;
  libelle: string;
  // `aria-label` du chevron qui ouvre les cases au bureau.
  libelleChoix: string;
  // Case « Tous » en tête, qui coche / décoche l'ensemble — utile quand les
  // choix sont nombreux et qu'on veut n'en garder qu'un.
  tous?: { coche: boolean; basculer: () => void };
  choix: ChoixCase[];
  // Une case de RÉGLAGE après les choix, séparée d'un filet : elle ne choisit
  // pas ce que le filtre garde, elle change ce qu'il calcule.
  option?: ChoixCase;
}) {
  const textes = useTraduction();
  const [ouvert, setOuvert] = useState(false);
  const ancre = useRef<HTMLSpanElement>(null);
  const visible = ouvert && actif;
  useEffect(() => {
    if (!visible) return;
    const onDown = (e: MouseEvent) => {
      if (ancre.current && !ancre.current.contains(e.target as Node)) setOuvert(false);
    };
    const onEsc = (e: KeyboardEvent) => e.key === 'Escape' && setOuvert(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onEsc);
    };
  }, [visible]);

  const cases = (grisees: boolean) => (
    <div className={`flex flex-col gap-1.5 ${grisees ? 'opacity-50' : ''}`}>
      {tous && (
        <Case checked={tous.coche} disabled={grisees} onChange={tous.basculer} libelle={textes.artefactsCompte.tous} />
      )}
      {choix.map((c) => (
        <Case key={c.cle} checked={c.coche} disabled={grisees} onChange={c.basculer} libelle={c.libelle} />
      ))}
      {option && (
        <div className="mt-0.5 border-t border-border/40 pt-1.5" title={option.title}>
          <Case checked={option.coche} disabled={grisees} onChange={option.basculer} libelle={option.libelle} />
        </div>
      )}
    </div>
  );

  return (
    <div className={large ? 'flex w-full flex-col gap-2' : 'flex items-center gap-1'}>
      <Bouton
        onClick={onBascule}
        disabled={disabled}
        actif={actif}
        taille="sm"
        pleineLargeur={large}
        title={title}
        icone={icone}
        libelle={libelle}
      />
      {large ? (
        cases(!actif)
      ) : (
        <span ref={ancre} className="relative inline-flex flex-none">
          <BoutonIcone
            onClick={() => setOuvert((v) => !v)}
            disabled={!actif}
            actif={visible}
            aria-expanded={visible}
            cadre
            icone={<ChevronDown size={14} />}
            libelle={libelleChoix}
          />
          <FlottantAuto
            ouvert={visible}
            ancre={ancre}
            largeur={240}
            hauteur={(choix.length + (tous ? 1 : 0) + (option ? 1 : 0)) * 26 + 32 + (option ? 8 : 0)}
            rembourrage="md"
          >
            {cases(false)}
          </FlottantAuto>
        </span>
      )}
    </div>
  );
}

export default function RunesOptim({
  runes,
  crafts,
  usedRuneIds,
  runeMarkerLabels,
  menuOuvert,
  onFermerMenu,
}: Props) {
  const textes = useTraduction();
  const o = textes.optimRunes;
  const [threshold, setThreshold] = useStickyState('optim.threshold', 100);
  const metric = useRuneMetric(); // réglage global : efficience ou score SW
  const [sort, setSort] = useStickyState<SortMode>('optim.sort', 'effCur');
  // Sens du tri — le même axe que dans la Liste, le même bouton (voir lib/tri.ts).
  const [sens, setSens] = useStickyState<SensTri>('optim.sens', SENS_PAR_DEFAUT);
  const [gemMode, setGemMode] = useStickyState<'gem' | 'grind'>('optim.gemMode', 'gem');
  // « Autoriser un regemme différent » — éteint par défaut : seule une gemme
  // DÉJÀ posée est relancée, dans sa stat, et une rune vierge ne reçoit aucune
  // gemme (choix produit du mainteneur : on ne change pas la stat d'une ligne
  // sans qu'il le demande). Allumé, toute gemme : la ligne gemmée peut changer
  // de stat, une rune vierge reçoit la meilleure gemme.
  const [regemLibre, setRegemLibre] = useStickyState('optim.regemLibre', false);
  // Antiques : elles ont leurs propres tables de max, donc un potentiel qui ne
  // se compare pas aux runes normales — pouvoir les écarter (ou n'avoir qu'elles)
  // évite de mélanger deux échelles dans un même classement.
  const [ancientBrut, setAncient] = useStickyState<AncientFilterValue>('optim.ancient', 'all');
  const ancient = normFiltreAntique(ancientBrut);
  // Liste blanche, tout coché par défaut (voir RunesList) : coché = affiché,
  // aucun coché = rien.
  const [sets, setSets] = useStickyState<Set<string>>('optim.sets', new Set(runes.map((r) => r.set)));
  const [slots, setSlots] = useStickyState<Set<number>>('optim.slots', new Set([1, 2, 3, 4, 5, 6]));
  // Marqueurs posés en jeu (voir `RuneDetail.marker`). MÊME grammaire que
  // « Runes utilisées » : un bouton qui allume le filtre, et des cases pour
  // choisir ce qu'il garde.
  //
  // ⚠️ **On retient ce qui est EXCLU**, pas ce qui est coché — à l'inverse des
  // périmètres : un marqueur qui apparaît au réimport suivant doit arriver
  // coché, pas décoché en silence. Vide = tout coché, le défaut.
  const [marqueursActif, setMarqueursActif] = useStickyState('optim.markersOnly', false);
  const [marqueursExclus, setMarqueursExclus] = useStickyState<Set<number>>(
    'optim.marqueursExclus',
    new Set()
  );
  // Les choix proposés, avec leur nombre de runes : les marqueurs réellement
  // posés dans l'inventaire, puis « Sans marqueur ». Proposer un marqueur que ne
  // porte aucune rune ne filtre rien.
  const choixMarqueurs = useMemo(() => {
    const compte = new Map<number, number>();
    let sans = 0;
    for (const r of runes) {
      if (r.marker === undefined) sans++;
      else compte.set(r.marker, (compte.get(r.marker) ?? 0) + 1);
    }
    if (compte.size === 0) return [];
    return [
      ...Array.from(compte.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([k, n]) => ({ k, n })),
      { k: SANS_MARQUEUR, n: sans },
    ];
  }, [runes]);
  // ⚠️ Masqué quand aucune rune n'est marquée (export sans marqueurs) : un
  // filtre qui ne peut rien retirer n'aide personne — plutôt que grisé,
  // puisqu'aucun réimport ne le rendrait utile. Un compte conservé avant la
  // lecture des marqueurs n'arrive pas jusqu'ici (`ACCOUNT_SCHEMA` 7).
  const marqueursDispo = choixMarqueurs.length > 0;
  const filtreMarqueurs = marqueursActif && marqueursDispo;
  // Une exclusion qui ne vise aucun choix présent (marqueur retiré en jeu
  // depuis) ne compte pas : elle ne retire rien.
  const nbMarqueursExclus = filtreMarqueurs
    ? choixMarqueurs.filter((c) => marqueursExclus.has(c.k)).length
    : 0;
  const libelleMarqueur = (k: number) =>
    k === SANS_MARQUEUR ? o.sansMarqueur : runeMarkerLabels[k] ?? o.marqueur(k);
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);
  // Runes EXCLUES à la main (`rune.id`, l'identifiant du jeu) : celles qu'on a
  // déjà regardées et écartées, qui encombraient la tête de chaque tri. Le seul
  // filtre qui vise une rune précise ; il s'applique par-dessus tous les autres.
  // ⚠️ Un id qui ne vise plus aucune rune de l'inventaire (rune vendue, autre
  // compte) ne compte pas : `runesExclues` ne liste que les présentes.
  const [exclues, setExclues] = useStickyState<Set<number>>('optim.runesExclues', new Set());
  const [voirExclues, setVoirExclues] = useState(false);
  const runesExclues = useMemo(() => runes.filter((r) => exclues.has(r.id)), [runes, exclues]);
  const exclure = useCallback(
    (id: number) => {
      setExclues((avant) => new Set(avant).add(id));
      setOpenId(null);
    },
    [setExclues]
  );
  const remettre = (id: number) => {
    const next = new Set(exclues);
    next.delete(id);
    setExclues(next);
    // La dernière remise : la fenêtre n'a plus rien à montrer.
    if (!runesExclues.some((r) => r.id !== id)) setVoirExclues(false);
  };
  const toutRemettre = () => {
    setExclues(new Set());
    setVoirExclues(false);
  };
  // Changer un filtre ramène à la première page.
  const choisirSets = (next: Set<string>) => {
    setSets(next);
    setPage(0);
  };
  const choisirSlots = (next: Set<number>) => {
    setSlots(next);
    setPage(0);
  };
  const toggleOpen = useCallback((id: number) => setOpenId((c) => (c === id ? null : id)), []);
  const withGem = gemMode === 'gem';
  // Sous `lg`, la grille passe à DEUX colonnes fixes et les tuiles au rendu
  // resserré. ⚠️ Lu ICI une seule fois et passé aux tuiles : la liste en rend
  // jusqu'à soixante, un `useMediaQuery` par tuile poserait soixante écouteurs
  // `matchMedia` pour une seule et même réponse. Même patron que RunesList.
  const etroit = useMediaQuery(SOUS_LG);

  // ⚠️ **Les immémoriaux se mettent DE CÔTÉ, ils ne se comptent pas à part.**
  // Une gemme ou une meule immémoriale va sur n'importe quel set : c'est le
  // consommable le plus rare et le plus précieux du compte, celui qu'on garde
  // pour la rune qui le méritera. Tant qu'il entrait dans la réserve, une rune
  // annoncée « faisable » pouvait ne l'être qu'au prix de cette pièce-là — et
  // rien ne le disait. Exclure ces lignes revient exactement à répondre « et
  // sans y toucher, qu'est-ce qui reste faisable ? ».
  //
  // ⚠️ **Un filtre de la RÉSERVE, pas du calcul** : on retire les lignes en
  // amont de `buildCraftStock` plutôt que d'ajouter un paramètre à `ownsCraft`
  // et à `pickCraft`. Une réserve sans immémoriaux EST une réserve — la même
  // règle de choix s'y applique, et il n'y a pas deux façons de décider ce qui
  // est disponible (voir crafts.ts, « la MÊME règle décide de la faisabilité et
  // de ce qu'on décompte »).
  const [sansImmemoriaux, setSansImmemoriaux] = useStickyState('optim.sansImmemoriaux', false);
  // `setKey === null` = immémorial (voir CraftLine) : utilisable sur tous les sets.
  const lignesSansImmemoriaux = useMemo(
    () => (sansImmemoriaux ? crafts.filter((l) => l.setKey !== null) : crafts),
    [crafts, sansImmemoriaux]
  );
  // Consommables de la réserve AVANT le choix des grades : c'est elle qui
  // décide si « Faisable » peut s'allumer — décocher les deux grades ne doit
  // pas griser le bouton qui porte les cases pour les recocher.
  const totalReserve = useMemo(
    () => lignesSansImmemoriaux.reduce((n, l) => n + l.amount, 0),
    [lignesSansImmemoriaux]
  );
  // ⚠️ Distinct de `totalReserve` : une réserve a bien été lue, mais le filtre
  // ci-dessus a pu la vider entièrement. Sans cette nuance, le bouton
  // « Faisable » se grisait en accusant l'import — « réimporte ton compte » —
  // alors que c'est un filtre de l'écran qui venait de tout retirer.
  const reserveLue = crafts.length > 0;
  // ⚠️ **Un filtre de plus, pas un onglet de plus.** « Ce que je peux faire
  // maintenant » est la même liste, restreinte : le potentiel héroïque, le
  // potentiel légendaire et les deux gains restent affichés et triables. En
  // faire une vue séparée obligeait à y réimplémenter tout ça.
  const [checkStock, setCheckStock] = useStickyState('optim.checkStock', false);
  const verifie = checkStock && totalReserve > 0;
  // Les grades de consommables dont se servir — cases de « Faisable avec ma
  // réserve », les deux cochés par défaut (le comportement d'avant les cases).
  // ⚠️ **Filtre allumé seulement**, comme toute case d'un filtre à cases :
  // éteint, elles sont grisées et la réserve reste entière (marquage du plan
  // compris). Allumé, un grade décoché sort de la réserve (`reserveDesGrades`).
  const [gradesReserve, setGradesReserve] = useStickyState<Set<number>>(
    'optim.gradesReserve',
    new Set(GRADES_RESERVE)
  );
  const lignesReserve = useMemo(
    () => (verifie ? reserveDesGrades(lignesSansImmemoriaux, gradesReserve) : lignesSansImmemoriaux),
    [verifie, lignesSansImmemoriaux, gradesReserve]
  );
  const stock = useMemo(
    () => (lignesReserve.length ? buildCraftStock(lignesReserve) : EMPTY_STOCK),
    [lignesReserve]
  );
  const stockDispo = stock.total > 0;
  const basculerGrade = (g: number) => {
    const next = new Set(gradesReserve);
    next.has(g) ? next.delete(g) : next.add(g);
    setGradesReserve(next);
    setPage(0);
  };
  const gradesCoches = GRADES_RESERVE.filter((g) => gradesReserve.has(g));
  // « Gain calculé avec ma réserve » — case du flottant de « Faisable », décochée par défaut. Allumée,
  // le potentiel, le gain et le plan sont calculés avec ce que le sac contient
  // maintenant (`plafondsDeLaReserve`), et non plus au max du grade. ⚠️ Filtre
  // allumé seulement, comme les grades : éteint, le calcul reste sans limite.
  const [gainReserve, setGainReserve] = useStickyState('optim.gainReserve', false);
  const calculReserve = verifie && gainReserve;

  // « Runes utilisées » — MÊME principe que « Faisable avec ma réserve » : un
  // filtre de plus, pas un onglet de plus. Un compte de 3 000 runes en fait
  // jouer trois cents ; les autres dorment dans le sac, et améliorer l'une
  // d'elles ne change rien à aucun combat. Le potentiel, les gains et les tris
  // restent exactement les mêmes.
  //
  // Les PÉRIMÈTRES (RTA, siège, arène, autres decks) se choisissent : liste
  // blanche, les six cochés par défaut — c'est la définition historique du
  // filtre, qui ne change donc pas tant qu'on n'y touche pas. Une rune compte
  // dès qu'UN périmètre coché la contient (union).
  const [perimetres, setPerimetres] = useStickyState<Set<PerimetreUtilise>>(
    'optim.usedScopes',
    new Set(PERIMETRES_UTILISES.map((p) => p.key))
  );
  const utilisees = useMemo(
    () => new Set(unionRunesUtilisees(usedRuneIds, perimetres)),
    [usedRuneIds, perimetres]
  );
  const tousPerimetres = PERIMETRES_UTILISES.every((p) => perimetres.has(p.key));
  // ⚠️ Un export sans aucun deck enregistré n'a rien à proposer : le bouton est
  // alors DÉSACTIVÉ et dit pourquoi, plutôt que de vider la liste sans
  // explication (même règle que la réserve de meules). Jugé sur TOUS les
  // périmètres, pas sur ceux cochés : décocher tout n'est pas « aucun deck lu ».
  const utiliseesDispo = PERIMETRES_UTILISES.some((p) => usedRuneIds[p.key].length > 0);
  const [usedOnly, setUsedOnly] = useStickyState('optim.usedOnly', false);
  const filtreUtilisees = usedOnly && utiliseesDispo;
  const basculerPerimetre = (k: PerimetreUtilise) => {
    const next = new Set(perimetres);
    next.has(k) ? next.delete(k) : next.add(k);
    setPerimetres(next);
    setPage(0);
  };
  const basculerMarqueur = (k: number) => {
    const next = new Set(marqueursExclus);
    next.has(k) ? next.delete(k) : next.add(k);
    setMarqueursExclus(next);
    setPage(0);
  };
  // Le grade du FILTRE et du PLAN : celui du tri, sauf si un seul grade de
  // consommables est coché sous « Faisable » — c'est lui alors
  // (`scenarioDeLaReserve`).
  const scenario = verifie ? scenarioDeLaReserve(gradesReserve, scenarioOf(sort)) : scenarioOf(sort);

  // Potentiel calculé une fois par import (linéaire, mémoïsé).
  //
  // ⚠️ **Par défaut, la réserve n'entre pas dans le calcul** : potentiel, gemme
  // et plan sont ceux d'un sac sans limite, filtre allumé ou non. Sous le
  // filtre, seul `noDowngrade` change — on ne redescend jamais une meule déjà
  // posée, une question de grade et pas de sac. **« Gain calculé avec ma réserve »**
  // est l'exception voulue : il borne les tables au sac (`plafonds`).
  const rows = useMemo(
    () =>
      runes.map((rune, id): OptimRow => {
        const plafonds = calculReserve ? plafondsDeLaReserve(rune, stock) : undefined;
        return {
          rune,
          id,
          plafonds,
          pot: runePotential(rune, withGem, metric, verifie, regemLibre, !regemLibre, plafonds),
        };
      }),
    [runes, withGem, metric, verifie, regemLibre, calculReserve, stock]
  );

  // Une rune est retenue dès qu'UNE ligne de son plan se pose avec la réserve,
  // pour l'une des gemmes au même gain (`planEnReserve`) : le filtre choisit
  // les runes, il ne touche pas aux chiffres.
  const faisable = useMemo(() => {
    if (!verifie) return null;
    const ok = new Set<number>();
    for (const r of rows) {
      const planDe = (choix?: GemmeChoix) =>
        runePlan(r.rune, scenario, withGem, metric, true, regemLibre, !regemLibre, choix, r.plafonds);
      if (planEnReserve(planDe, r.rune, stock, metric).faisable) ok.add(r.id);
    }
    return ok;
  }, [verifie, rows, scenario, withGem, metric, stock, regemLibre]);

  // Runes dont le potentiel du grade retenu atteint le palier, triées selon le
  // mode choisi.
  const filtered = useMemo(() => {
    const val = SORT_VAL[sort];
    const signe = signeTri(sens);
    return rows
      .filter(
        (r) =>
          potentielDuScenario(r.pot, scenario) >= threshold &&
          !exclues.has(r.rune.id) &&
          keepAncient(r.rune, ancient) &&
          (!filtreUtilisees || utilisees.has(r.rune.id)) &&
          sets.has(r.rune.set) &&
          slots.has(r.rune.slot) &&
          (!filtreMarqueurs || !marqueursExclus.has(r.rune.marker ?? SANS_MARQUEUR)) &&
          (!faisable || faisable.has(r.id))
      )
      .sort((a, b) => signe * (val(b.pot) - val(a.pot)));
  }, [
    rows,
    threshold,
    scenario,
    exclues,
    sort,
    ancient,
    sets,
    slots,
    filtreMarqueurs,
    marqueursExclus,
    faisable,
    filtreUtilisees,
    utilisees,
    sens,
  ]);

  // ⚠️ Le palier est exprimé DANS la mesure courante : « 100 » ne veut pas dire
  // la même chose en efficience et en score. Changer de mesure sans convertir
  // laissait un palier qui coupe ailleurs sans prévenir — souvent une liste
  // vide, prise pour un bug.
  //
  // La conversion préserve la SÉLECTION (voir `convertirPalier`), la seule
  // question que le palier pose. Elle ne s'exécute qu'au **changement** de
  // mesure : la recalculer en continu écraserait la valeur qu'on est en train
  // de taper.
  //
  // ⚠️ Les rangs se prennent sur ce que le palier MESURE — le potentiel du grade
  // retenu, calculé avec les mêmes réglages — et non sur la valeur actuelle :
  // sinon la conversion préserverait une sélection que le palier ne fait plus.
  const mesurePrecedente = useRef(metric);
  useEffect(() => {
    const avant = mesurePrecedente.current;
    if (avant === metric) return;
    mesurePrecedente.current = metric;
    if (rows.length === 0) return;
    setThreshold(
      convertirPalier(
        rows.map((r) => ({
          avant: potentielDuScenario(
            runePotential(r.rune, withGem, avant, verifie, regemLibre, !regemLibre, r.plafonds),
            scenario
          ),
          apres: potentielDuScenario(r.pot, scenario),
        })),
        threshold
      )
    );
    setPage(0);
  }, [metric, rows, threshold, setThreshold, withGem, verifie, regemLibre, scenario]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE));
  const safePage = Math.min(page, pageCount - 1);
  const shown = filtered.slice(safePage * PAGE, safePage * PAGE + PAGE);

  // Les cases des deux filtres « à cases », chacune avec son nombre de runes.
  const choixPerimetres: ChoixCase[] = PERIMETRES_UTILISES.map((p) => ({
    cle: p.key,
    libelle: `${o.perimetres[p.key]} (${usedRuneIds[p.key].length})`,
    coche: perimetres.has(p.key),
    basculer: () => basculerPerimetre(p.key),
  }));
  const choixMarqueursCases: ChoixCase[] = choixMarqueurs.map((c) => ({
    cle: c.k,
    libelle: `${libelleMarqueur(c.k)} (${c.n})`,
    coche: !marqueursExclus.has(c.k),
    basculer: () => basculerMarqueur(c.k),
  }));
  // Les grades de « Faisable », chacun avec son nombre de consommables (meules
  // et gemmes) dans la réserve — immémoriaux mis de côté s'il y a lieu.
  const choixGrades: ChoixCase[] = GRADES_RESERVE.map((g) => ({
    cle: g,
    libelle: `${nomGrade(textes.jeu, g)} (${lignesSansImmemoriaux.reduce((n, l) => n + (l.grade === g ? l.amount : 0), 0)})`,
    coche: gradesReserve.has(g),
    basculer: () => basculerGrade(g),
  }));
  // « Gain calculé avec ma réserve » — sous les grades, dans le flottant de
  // « Faisable » (choix du mainteneur). Inactive filtre éteint, comme les
  // grades : elle borne le calcul au sac que le filtre a choisi.
  const optionGainReserve: ChoixCase = {
    cle: 'gainReserve',
    libelle: o.gainReserve,
    coche: gainReserve,
    title: o.gainReserveAide,
    basculer: () => {
      setGainReserve((v) => !v);
      setPage(0);
    },
  };
  // « Tous » en tête des marqueurs — jusqu'à neuf cases : n'en garder qu'une
  // se fait en décochant tout puis en cochant celle-là.
  const tousMarqueurs = choixMarqueurs.every((c) => !marqueursExclus.has(c.k));

  // Palier, mesure gemme/meule, « Autoriser un regemme différent », filtre
  // antique, « Faisable », « Sans les immémoriaux », « Runes utilisées » et « Marqueurs » — écrits UNE fois,
  // posés à deux endroits : en ligne au bureau, dans le panneau « Options » au
  // doigt (comme les filtres de la Liste). `large` élargit les segmentés à toute
  // la largeur du panneau ; en ligne ils restent serrés.
  // Le MODE du potentiel — ce qui change toute la liste. ⚠️ Au TÉLÉPHONE, il
  // n'est plus dans le panneau « Options » mais en tête de la page (la maquette) : on le voit et on le
  // bascule sans ouvrir le
  // panneau. Au bureau, il reste dans la rangée d'options.
  const modeControl = (large: boolean) => (
    <Segmented
      value={gemMode}
      onChange={(k) => {
        setGemMode(k);
        setPage(0);
      }}
      size={large ? 'lg' : undefined}
      options={[
        { key: 'gem', label: textes.courbes.gemmeMeule, hint: textes.courbes.gemmeMeuleAide },
        { key: 'grind', label: textes.courbes.meuleSeule, hint: textes.courbes.meuleSeuleAide },
      ]}
    />
  );

  const optionsControls = (large: boolean, avecMode = true) => (
    <>
      <div className="flex items-center gap-2">
        {/* ⚠️ `data-intitule-conserve` : le panneau « Options » masque les
            intitulés de rangée (`[data-tiroir] .label`), redondants avec leurs
            pastilles. Celui-ci ne l'est pas — « 100 % » seul ne dit pas qu'il
            s'agit d'un seuil, là où « Toutes / Antiques » se passent de titre.
            Il reste donc affiché au doigt (voir index.css). */}
        <span className="label" data-intitule-conserve>
          {o.palier}
        </span>
        <NumberField
          value={threshold}
          min={0}
          step={5}
          width="w-14"
          ariaLabel={o.palier}
          onChange={(v) => {
            setThreshold(Math.max(0, v ?? 0));
            setPage(0);
          }}
        />
        <span className="font-mono text-xs text-ink-dim">{metric === 'eff' ? '%' : o.pts}</span>
      </div>

      {avecMode && modeControl(large)}

      {/* Grisé en « Meule seule » : sans gemme, il n'y a rien à regemmer. */}
      <Bouton
        onClick={() => {
          setRegemLibre((v) => !v);
          setPage(0);
        }}
        disabled={!withGem}
        actif={regemLibre}
        taille="sm"
        pleineLargeur={large}
        title={
          withGem ? o.regemmeAide : o.regemmeSansObjet
        }
        icone={<Gem size={14} />}
        libelle={textes.courbes.regemme}
      />

      <div className={large ? 'flex flex-col gap-1' : 'flex items-center gap-2'}>
        <span className="label">{textes.filtresRunes.runes}</span>
        <AncientFilter
          value={ancient}
          onChange={(k) => {
            setAncient(k);
            setPage(0);
          }}
          size={large ? 'lg' : undefined}
        />
      </div>

      {/* ⚠️ Un potentiel de +20 ne vaut rien si la meule qui l'apporte n'est pas
          dans le sac. Ce bouton restreint la liste à ce qui est applicable **ce
          soir**, sans rien retirer des colonnes. Désactivé sans réserve connue
          (compte importé avant cette version) : un bouton qui viderait la liste
          sans explication vaut moins qu'un bouton grisé qui dit pourquoi. */}
      {/* ⚠️ **Pleine largeur au DOIGT seulement.** Dans le panneau « Options »,
          les segmentés au-dessus prennent toute la largeur (`lg`) ; un bouton à
          la largeur de son texte pendait, seul et à gauche, sous des contrôles
          pleins. Il reprend donc la largeur de la colonne, comme eux. Au BUREAU
          (`large` faux), il reste serré dans la rangée en ligne. */}
      {/* Un filtre À CASES (`FiltreACases`) : les grades de consommables dont
          se servir, héroïques et/ou légendaires — meules ET gemmes. */}
      <FiltreACases
        large={large}
        actif={verifie}
        disabled={totalReserve === 0}
        onBascule={() => {
          setCheckStock((v) => !v);
          setPage(0);
        }}
        title={
          totalReserve > 0 ? o.faisableAide(totalReserve) : reserveLue ? o.reserveImmemoriaux : o.sansReserve
        }
        icone={<PackageCheck size={14} />}
        libelle={o.faisable}
        libelleChoix={o.choisirGrades}
        choix={choixGrades}
        option={optionGainReserve}
      />


      {/* ⚠️ Utile MÊME quand « Faisable » est éteint : le marquage vert/grisé
          des marteaux et des gemmes du plan lit la même réserve. Le bouton
          n'est donc pas asservi au précédent — il n'est grisé que si aucune
          réserve n'a été lue, où il n'aurait rien à retirer. */}
      <Bouton
        onClick={() => {
          setSansImmemoriaux((v) => !v);
          setPage(0);
        }}
        disabled={!reserveLue}
        actif={sansImmemoriaux}
        taille="sm"
        pleineLargeur={large}
        title={
          reserveLue ? o.sansImmemoriauxAide : o.sansReserve
        }
        icone={<Lock size={14} />}
        libelle={o.sansImmemoriaux}
      />

      {/* ⚠️ Au DOIGT, côte à côte sur deux colonnes : empilés, bouton + six
          cases + bouton + neuf cases faisaient défiler le panneau sur plus d'un
          écran. `w-full` : le panneau aligne ses `.flex-col` à gauche, la
          grille ne prendrait sinon que la largeur de son contenu. Une seule
          colonne s'il n'y a pas de marqueurs — « Runes utilisées » ne se
          réduit pas à une demi-largeur pour rien. `items-start` : les deux
          listes n'ont pas la même hauteur. */}
      {large ? (
        <div className={`grid w-full items-start gap-3 ${marqueursDispo ? 'grid-cols-2' : ''}`}>
          {filtresACases(true)}
        </div>
      ) : (
        filtresACases(false)
      )}
    </>
  );

  // « Runes utilisées » et « Marqueurs » : deux filtres À CASES, même gabarit
  // (voir `FiltreACases`).
  const filtresACases = (large: boolean) => (
    <>
      <FiltreACases
        large={large}
        actif={filtreUtilisees}
        disabled={!utiliseesDispo}
        onBascule={() => {
          setUsedOnly((v) => !v);
          setPage(0);
        }}
        title={
          utiliseesDispo ? o.utiliseesAide(utilisees.size) : o.sansDeck
        }
        icone={<Swords size={14} />}
        libelle={o.utilisees}
        libelleChoix={o.choisirPerimetres}
        choix={choixPerimetres}
      />

      {marqueursDispo && (
        <FiltreACases
          large={large}
          actif={filtreMarqueurs}
          onBascule={() => {
            setMarqueursActif((v) => !v);
            setPage(0);
          }}
          title={o.marqueursAide}
          icone={<Tag size={14} />}
          libelle={o.marqueurs}
          libelleChoix={o.choisirMarqueurs}
          tous={{
            coche: tousMarqueurs,
            basculer: () => {
              setMarqueursExclus(tousMarqueurs ? new Set(choixMarqueurs.map((c) => c.k)) : new Set());
              setPage(0);
            },
          }}
          choix={choixMarqueursCases}
        />
      )}
    </>
  );

  return (
    <div>
      {/* ⚠️ **En-tête à la SOURIS** (la maquette) :
          le titre de la vue et ce qu'elle cherche. Au doigt, la barre du haut
          dit déjà la vue. */}
      <div className="mb-3 hidden items-baseline gap-3 lg:flex">
        <h1 className="font-display text-xl tracking-wide text-ink">{textes.courbes.optimisation}</h1>
        <span className="text-sm text-ink-dim">{o.sousTitre}</span>
      </div>

      <div className="mb-4 flex items-start gap-2 rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-xs text-warn">
        <AlertTriangle size={15} className="flex-none mt-0.5" />
        <span>
          {o.avertissementAvant}<b>{o.avertissementGras}</b>{o.avertissementApres}
        </span>
      </div>

      {/* Contrôles */}
      <div className="flex items-center gap-4 flex-wrap mb-4">
        {/* Au DOIGT : le MODE en tête, sur toute la largeur. */}
        <div className="w-full lg:hidden">{modeControl(true)}</div>
        {/* Au DOIGT : les rangées d'avant (`contents` : leurs enfants restent
            des éléments de la rangée), cachées à la souris. */}
        <div className="contents lg:hidden">
          {/* Application de bureau : « Mon compte » en direct (à la
              souris, en tête de `FiltresRunes`). */}
          <InterrupteurDirect />
          <SetFilter runes={runes} value={sets} onChange={choisirSets} />
          <SlotFilter value={slots} onChange={choisirSlots} />
        </div>
        {/* À la SOURIS : les menus déroulants. Sans
            « Antiques » : l'Optimisation les range avec « Faisable avec ma
            réserve », dans ses options, plus loin sur la rangée. */}
        <div className="hidden lg:block">
          <FiltresRunes
            runes={runes}
            sets={sets}
            onSets={choisirSets}
            slots={slots}
            onSlots={choisirSlots}
            ancient={ancient}
            onAncient={setAncient}
            antiques={false}
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="label">{textes.listeRunes.trierPar}</span>
          {/* Au DOIGT : la liste déroulante. */}
          <Selecteur
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as SortMode);
              setPage(0);
            }}
            pleineLargeur={false}
            className="lg:hidden"
          >
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {o.tris[s]}
              </option>
            ))}
          </Selecteur>
          {/* À la SOURIS, des onglets (`Segmented`), comme le reste de la
              page (le mainteneur). Mêmes entrées, même ordre. */}
          <div className="hidden lg:block">
            <Segmented
              value={sort}
              onChange={(v) => {
                setSort(v);
                setPage(0);
              }}
              options={SORTS.map((s) => ({ key: s, label: o.tris[s] }))}
            />
          </div>
          <BoutonSensTri
            sens={sens}
            onChange={(v) => {
              setSens(v);
              setPage(0);
            }}
          />
        </div>

        {/* Palier, mesure gemme/meule, « Autoriser un regemme différent »,
            filtre antique, « Faisable avec ma réserve », « Sans les immémoriaux », « Runes utilisées » et
            « Marqueurs » : au BUREAU en ligne ici, sur TÉLÉPHONE dans le panneau
            « Options » (bouton de la barre de nav, voir la fin du composant).

            ⚠️ **`flex-wrap`, comme la rangée qui le contient.** Ce groupe est
            UN seul élément de la rangée parente : sans retour à la ligne
            interne, il ne peut pas se réduire sous la largeur de ses huit
            contrôles et c'est la PAGE qui déborde par la droite — la rangée
            parente, elle, n'a rien à passer à la ligne, elle ne voit qu'un
            bloc. Le `gap-y` sépare les lignes ainsi créées. */}
        <div className="hidden lg:flex lg:flex-wrap lg:items-center lg:gap-x-4 lg:gap-y-2">
          {optionsControls(false)}
        </div>

        {/* Aide : « ? » sur la même ligne, à droite */}
        <div className="ml-auto">
          <HelpPopover title={o.aideTitre} width={360}>
              <p>
                <b className="text-ink">{textes.courbes.gemmeMeule}</b> {o.aideGemmeMeule}{' '}
                <b className="text-ink">{textes.courbes.meuleSeule}</b> {o.aideMeuleSeule}{' '}
                <b className="text-ink">{textes.courbes.regemme}</b>.
              </p>
              <p className="mt-2">
                <span className="text-ink font-semibold">{o.gain}</span> {o.aideGain}
              </p>
              <p className="mt-2">
                <span className="text-ink font-semibold">{o.palier}</span> {o.aidePalier}{' '}
                <b className="text-ink">{o.aidePalierGras}</b> {o.aidePalierFin}
              </p>
              <p className="mt-2">
                <span className="text-ink font-semibold">
                  <Hammer size={12} className="inline mb-0.5" /> {textes.siege.fautes.et}{' '}
                  <Gem size={12} className="inline mb-0.5" /> {o.aidePlan}
                </span>{' '}
                : <b className="text-good">{o.aideVert}</b>{o.aideVertSuite}{' '}
                <b style={{ color: 'rgb(var(--rarity-4))' }}>{o.aideHeroiqueMarque}</b>{o.aideHeroiqueMarqueSuite}{' '}
                <b className="text-ink">{o.aideGrise}</b>{o.aideGriseSuite}{' '}
                <b className="text-ink">{o.aideImmemoriaux}</b> {o.aideImmemoriauxSuite}
              </p>
              <p className="mt-2">
                <span className="text-ink font-semibold">{o.faisable}</span> {o.aideFaisable}{' '}
                <b className="text-ink">{o.aideFaisableGras}</b>{o.aideFaisableSuite} {o.aideGrades} {o.aideGainReserve}{' '}
                <span className="text-ink font-semibold">{o.sansImmemoriaux}</span> {o.aideSansImmemoriaux}
              </p>
              <p className="mt-2">
                <span className="text-ink font-semibold">{o.utilisees}</span> {o.aideUtilisees}{' '}
                <span className="text-ink font-semibold">{o.marqueurs}</span> {o.aideMarqueurs}
              </p>
              <p className="mt-2">
                <span className="text-ink font-semibold">{o.exclusesTitre}</span> {o.aideExclure}
              </p>
          </HelpPopover>
        </div>
      </div>

      {/* AU DOIGT : panneau « Options » (palier, regemme différent, filtre
          antique, « Faisable avec ma réserve », « Sans les immémoriaux »,
          « Runes utilisées », « Marqueurs »). Le bouton qui l'ouvre vit dans la
          barre de nav — voir App.tsx (`pageAPanneau`). Le mode gemme/meule
          (en tête de page au doigt), sets, slots, tri et aide
          restent dans la page. */}
      <MobileSheet ouvert={menuOuvert} onFermer={onFermerMenu} titre={o.options}>
        <div className="flex flex-col gap-3">{optionsControls(true, false)}</div>
      </MobileSheet>

      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
        <p className="font-mono text-xs text-ink-dim">
          {o.nRunes(filtered.length)} · {o.palierDe[scenario]} ≥ {threshold}
          {metric === 'eff' ? '%' : ''}
          {ancient === 'without' && o.resume.horsAntiques}
          {ancient === 'only' && o.resume.antiquesSeules}
          {verifie && o.resume.faisables}
          {verifie &&
            gradesCoches.length < GRADES_RESERVE.length &&
            ` (${gradesCoches.map((g) => nomGrade(textes.jeu, g)).join(', ') || o.resume.aucunGrade})`}
          {calculReserve && o.resume.gainReserve}
          {verifie && sansImmemoriaux && o.resume.sansImmemoriaux}
          {filtreUtilisees && o.resume.utilisees}
          {filtreUtilisees &&
            !tousPerimetres &&
            ` (${
              PERIMETRES_UTILISES.filter((p) => perimetres.has(p.key))
                .map((p) => o.perimetres[p.key])
                .join(', ') || o.resume.aucunPerimetre
            })`}
          {filtreMarqueurs && o.resume.marqueurs(nbMarqueursExclus)}
        </p>
        {/* ⚠️ Au bout du compteur, et seulement s'il y a des exclues : c'est
            là qu'on lit ce que la liste montre, donc ce qu'elle cache. Il
            apparaît quand on exclut depuis le plan d'une tuile — ce n'est pas
            lui qu'on vient de cliquer, rien ne bouge sous le doigt. */}
        {runesExclues.length > 0 && (
          <Bouton
            onClick={() => setVoirExclues(true)}
            taille="sm"
            title={o.exclusesAide}
            icone={<EyeOff size={14} />}
            libelle={o.exclues(runesExclues.length)}
          />
        )}
        </div>
        <Pager page={safePage} pageCount={pageCount} onChange={setPage} />
      </div>

      {voirExclues && runesExclues.length > 0 && (
        <FenetreRunesExclues
          runes={runesExclues}
          onRemettre={remettre}
          onToutRemettre={toutRemettre}
          onFermer={() => setVoirExclues(false)}
        />
      )}

      {/* Clé POSITIONNELLE : la tuile est réutilisée d'une page/d'un tri à
          l'autre, donc le cadre de rune pivote vers son nouveau slot (voir SPIN).
          ⚠️ **DEUX grilles, une par format** (comme RunesList) : sous `lg`, DEUX
          colonnes FIXES — l'`auto-fill` à 230 px retombait toujours sur une seule
          colonne sur téléphone, une rune par écran. À partir de `lg`, l'`auto-fill`
          d'origine, inchangé. C'est le rendu `etroit` de la tuile (police et icône
          réduites) qui rend les deux colonnes tenables à ~175 px. */}
      <div
        className="grid grid-cols-2 gap-2 items-start
                   lg:grid-cols-[repeat(auto-fill,minmax(min(230px,100%),1fr))]"
      >
        {shown.map((row, i) => (
          <OptimTile
            key={i}
            row={row}
            scenario={scenario}
            withGem={withGem}
            regemLibre={regemLibre}
            noDowngrade={verifie}
            stock={stockDispo ? stock : null}
            open={openId === row.id}
            onToggle={toggleOpen}
            onExclure={exclure}
            etroit={etroit}
          />
        ))}
      </div>

      {filtered.length === 0 && (
        <p className="text-ink-dim text-sm">
          {o.vide.aucune(o.palierDe[scenario])} {threshold}
          {metric === 'eff' ? '%' : ''}
          {ancient !== 'all' && (ancient === 'without' ? o.vide.horsAntiques : o.vide.parmiAntiques)}
          {filtreUtilisees && (perimetres.size === 0 ? o.vide.aucunPerimetre : o.vide.parmiUtilisees)}
          {verifie && gradesCoches.length === 0 && o.vide.aucunGrade}
          {o.vide.baisser}
          {ancient !== 'all' ? o.vide.repasser : ''}
          {filtreUtilisees ? o.vide.desactiverUtilisees : ''}
          {filtreMarqueurs ? o.vide.desactiverMarqueurs : ''} {o.vide.pourVoirPlus}
        </p>
      )}

      {pageCount > 1 && (
        <div className="mt-4 flex justify-center">
          <Pager page={safePage} pageCount={pageCount} onChange={setPage} />
        </div>
      )}
    </div>
  );
}

export const OptimTile = memo(function OptimTile({
  row,
  scenario,
  withGem,
  regemLibre,
  noDowngrade,
  stock,
  open,
  onToggle,
  onExclure,
  etroit = false,
}: {
  row: OptimRow;
  scenario: 'hero' | 'legend';
  withGem: boolean;
  regemLibre: boolean;
  noDowngrade: boolean;
  stock: CraftStock | null;
  open: boolean;
  onToggle: (id: number) => void;
  // Retire la rune de la liste (`rune.id`). Le bouton vit dans le plan ouvert,
  // pas sur la tuile : à ~175 px de large au doigt, une icône de plus sur la
  // tuile mangeait le texte, et un clic d'exclusion se distingue mieux d'un clic
  // d'ouverture une fois le plan sous les yeux.
  onExclure?: (runeId: number) => void;
  // Rendu resserré des DEUX colonnes sur téléphone : police et icône réduites
  // pour que la tuile tienne à ~175 px. Lu une fois par la liste, passé ici (voir
  // RunesOptim). Ne touche QUE la tuile fermée — le plan ouvert (FlottantAuto)
  // garde sa taille.
  etroit?: boolean;
}) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const ref = useRef<HTMLDivElement>(null);
  const { rune, pot } = row;
  const ancient = rune.rank > 10;
  const metric = useRuneMetric();
  const fmt = (v: number) => formatRuneMetric(v, metric);

  return (
    <div
      ref={ref}
      className={`relative rounded-lg border bg-panel ${open ? 'z-20 border-accent' : 'border-border'}`}
    >
      <button
        onClick={() => onToggle(row.id)}
        className={`w-full flex items-center text-left ${etroit ? 'gap-1.5 p-1.5' : 'gap-2.5 p-2'}`}
      >
        {/* ⚠️ 34 px en resserré, 46 ailleurs. À deux colonnes le cadre de rune est
            le dernier poste de largeur ; pas sous 30 px, sinon le symbole de set
            gravé cesse de se reconnaître (voir RunesList). */}
        <RuneSlotIcon
          slot={rune.slot}
          setKey={rune.set}
          rarity={rune.rarity}
          ancient={ancient}
          height={etroit ? 34 : 46}
        />
        <div className="min-w-0 flex-1">
          <div className={`font-bold text-ink leading-tight truncate ${etroit ? 'text-nano' : 'text-xs'}`}>
            {formatRuneEffect(rune.main, jeu)}
          </div>
          <div className={`font-mono text-accent leading-tight ${etroit ? 'text-nano' : 'text-xs'}`}>
            {/* ⚠️ Toute la ligne en BRAISE (`text-accent`, donc la braise
                lisible), mot compris — une couleur par ligne, comme « Héro » et
                « Légend ». Choisie par le mainteneur sur planche (rebranding R8 ;
                essayés : encre, bleu ciel, vert). Dans la couleur de la rareté
                (`meta.ink`), la valeur se confondait avec la ligne de même
                rareté juste dessous — violette comme « Héro » sur une rune
                héroïque, orange près de l'or de « Légend » sur une légendaire. */}
            {textes.optimRunes.actuelle} <b>{fmt(pot.eff)}</b>
          </div>
          <div
            className={`font-mono leading-tight ${etroit ? 'text-nano' : 'text-micro'}`}
            style={{ color: 'rgb(var(--rarity-4))' }}
          >
            {/* ⚠️ UNE couleur par ligne, celle de sa rareté (le mainteneur, rebranding
                R8) : la flèche et la valeur cible suivaient le vert / rouge du
                gain, et la ligne « Héro » se lisait en deux couleurs. Le signe du
                gain dit déjà s'il monte ou descend ; le vert / rouge reste dans
                le plan détaillé (`OptimPlanBox`). */}
            {textes.optimRunes.hero} {signed(pot.heroGain, metric)} → {fmt(pot.heroEff)}
          </div>
          <div className={`font-mono leading-tight font-bold text-star ${etroit ? 'text-nano' : 'text-micro'}`}>
            {textes.optimRunes.legend} {signed(pot.legendGain, metric)}{' '}
            <span className="font-normal">→ {fmt(pot.legendEff)}</span>
          </div>
        </div>
      </button>

      {/* ⚠️ `rembourrage="md"` : le flottant pose bord + fond + coins arrondis,
          `OptimPlanBox` n'a plus les siens (voir plus bas) — sinon carte dans
          une carte, à deux rayons de coin différents. Même règle que
          `DesyncBadge` et le détail d'une pièce équipée (PieceDetail.tsx).
          ⚠️ La popup reste ANCRÉE à la tuile aux deux formats : `FlottantAuto`
          se cale dans l'écran (voir son clamp horizontal) au lieu de déborder —
          sur la grille à deux colonnes du téléphone, une tuile de ~170 px ne
          laissait sinon pas la place à ses 340 px. */}
      <FlottantAuto ouvert={open} ancre={ref} hauteur={onExclure ? 340 : 300} largeur={340} rembourrage="md">
        <OptimPlanBox
          rune={rune}
          scenario={scenario}
          withGem={withGem}
          regemLibre={regemLibre}
          noDowngrade={noDowngrade}
          stock={stock}
          plafonds={row.plafonds}
        />
        {onExclure && (
          <div className="mt-3 flex justify-end border-t border-border/40 pt-2">
            <Bouton
              onClick={() => onExclure(rune.id)}
              taille="sm"
              title={textes.optimRunes.exclureAide}
              icone={<EyeOff size={14} />}
              libelle={textes.optimRunes.exclure}
            />
          </div>
        )}
      </FlottantAuto>
    </div>
  );
});

// Le violet qui signale « ce qui change » dans un plan d'optimisation. Même
// teinte que l'héroïque, donc même token : il suit le thème et reste lisible
// sur fond clair. Voir docs/03-developpeur/interface/. Partagé avec le détail
// d'une rune simulée par l'Optimizer (PieceDetail.tsx).

// Ligne de substat façon carte de jeu : base + grind + ↻. Chaque partie peut
// être mise en violet indépendamment (seul ce qui change passe en violet).
function SubLine({
  code,
  base,
  grind,
  enchant,
  baseViolet,
  grindViolet,
  enReserve,
}: {
  code: number;
  base: number;
  grind: number;
  enchant?: boolean;
  baseViolet?: boolean;
  grindViolet?: boolean;
  // `null` = rien à poser sur cette ligne, ou réserve inconnue → aucun marquage.
  enReserve?: { kind: 'grind' | 'gem'; etat: EtatReserve } | null;
}) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const o = textes.optimRunes;
  const def = RUNE_EFFECT[code];
  // La stat seule : la ligne porte déjà le « % » après sa valeur.
  const label = def ? jeu.stats[def.stat] : `#${code}`;
  const suffix = def?.suffix ?? '';
  return (
    <div className="flex items-center gap-1 leading-tight">
      <span
        className={baseViolet ? 'font-semibold' : 'text-ink'}
        style={baseViolet ? { color: VIOLET } : undefined}
      >
        {label} {base}
        {suffix}
      </span>
      {grind > 0 && (
        <span
          className={grindViolet ? 'font-semibold' : 'text-orange-400'}
          style={grindViolet ? { color: VIOLET } : undefined}
        >
          +{grind}
          {suffix}
        </span>
      )}
      {enchant && (
        <RotateCw
          size={11}
          className={baseViolet ? '' : 'text-orange-400'}
          style={baseViolet ? { color: VIOLET } : undefined}
        />
      )}
      {/* ⚠️ La ligne qu'on peut poser TOUT DE SUITE est marquée. L'icône dit de
          quel consommable il s'agit, la couleur dit s'il est en réserve : vert
          = disponible au grade du plan, couleur de l'héroïque = seulement en
          héroïque (plan légendaire, il améliore déjà), grisé = à farmer. Sans
          ce repère, il fallait aller compter ses meules ailleurs pour savoir
          par où commencer. */}
      {enReserve &&
        (() => {
          const { etat } = enReserve;
          const props = {
            size: 10,
            'aria-label': o.marqueReserve[etat],
            className: etat === 'grade' ? 'text-good' : etat === 'manque' ? 'text-ink-dim opacity-40' : undefined,
            style: etat === 'heroique' ? { color: 'rgb(var(--rarity-4))' } : undefined,
          };
          return (
            <span title={o.marqueReserve[etat]} className="ml-auto flex-none inline-flex">
              {enReserve.kind === 'grind' ? <Hammer {...props} /> : <Gem {...props} />}
            </span>
          );
        })()}
    </div>
  );
}

// Détail « Actuel | Optimisé » : la rune telle quelle à gauche, sa version
// optimisée à droite avec le(s) changement(s) (gemme/grind) en violet.
export function OptimPlanBox({
  rune,
  scenario,
  withGem,
  regemLibre = false,
  noDowngrade = false,
  stock = null,
  plafonds,
}: {
  rune: RuneDetail;
  scenario: 'hero' | 'legend';
  withGem: boolean;
  regemLibre?: boolean;
  noDowngrade?: boolean;
  stock?: CraftStock | null;
  // « Gain calculé avec ma réserve » : le plan borné au sac, celui du chiffre de la tuile.
  plafonds?: PlafondsReserve;
}) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const metric = useRuneMetric();
  const o = textes.optimRunes;
  // Le plan affiché est CELUI du chiffre affiché : entier, réserve ou non. Le
  // marquage ci-dessous dit ce qui est en réserve.
  const planDe = (g?: GemmeChoix) =>
    runePlan(rune, scenario, withGem, metric, noDowngrade, regemLibre, !regemLibre, g, plafonds);
  // ⚠️ **Plusieurs gemmes au même gain** (ATQ% et DEF% ont les mêmes tables) :
  // le joueur choisit celle qui va avec sa rune. Par défaut, celle qui est en
  // réserve (`planEnReserve`, la même règle que le filtre), sinon la première.
  // Le gain annoncé ne bouge pas, seule la gemme change.
  const [choix, setChoix] = useState<GemmeChoix | null>(null);
  const plan = choix ? planDe(choix) : stock ? planEnReserve(planDe, rune, stock, metric).plan : planDe();
  // ⚠️ **Quelle ligne puis-je poser MAINTENANT.** Le plan dit quoi faire, la
  // réserve dit ce qui est à portée : sans le croisement, il faut aller compter
  // ses meules ailleurs pour savoir par où commencer. Même règle que le filtre
  // (`etatsReserve`) : il n'y en a qu'une.
  const etats = stock ? etatsReserve(plan, rune, stock, metric) : null;
  const gain = plan.targetEff - plan.eff;
  const cleGemme = (g: GemmeChoix) => `${g.slot}-${g.code}`;
  const nomStat = (code: number) => {
    const def = RUNE_EFFECT[code];
    return def ? `${jeu.stats[def.stat]}${def.suffix ?? ''}` : `#${code}`;
  };
  // Sur plusieurs lignes, le choix dit aussi laquelle est remplacée.
  const plusieursLignes = new Set(plan.gemmes.map((g) => g.slot)).size > 1;
  const gemmeDuPlan = plan.subs.findIndex((s) => s.isGem);
  const etatGemme = (g: GemmeChoix) => {
    if (!stock) return undefined;
    const p = planDe(g);
    const e = etatsReserve(p, rune, stock, metric)[g.slot];
    return e ? o.marqueReserve[e] : undefined;
  };

  return (
    // Sans cadre : le seul appelant (`RuneCard` ci-dessus) l'affiche dans un
    // `Flottant` qui pose déjà bord + fond + coins arrondis.
    <div className="text-xs">
      <div className="flex items-center justify-between mb-2 gap-2">
        <span className="font-bold text-ink uppercase tracking-wide text-micro">
          {scenario === 'legend' ? textes.optimRunes.legendaire : textes.optimRunes.heroique}
        </span>
        <span className="font-mono text-ink-dim text-micro">
          {formatRuneMetric(plan.eff, metric)} →{' '}
          <b className="text-star">{formatRuneMetric(plan.targetEff, metric)}</b>{' '}
          <span className={gain >= 0 ? 'text-good' : 'text-bad'}>({signed(gain, metric)})</span>
        </span>
      </div>

      {plan.gemmes.length > 1 && (
        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1" data-gemmes-meme-gain>
          <span className="text-micro text-ink-dim">{o.memeGain}</span>
          <Segmented
            options={plan.gemmes.map((g) => ({
              key: cleGemme(g),
              label: plusieursLignes ? `${nomStat(rune.subs[g.slot].code)} → ${nomStat(g.code)}` : nomStat(g.code),
              hint: etatGemme(g),
            }))}
            value={gemmeDuPlan >= 0 ? cleGemme({ slot: gemmeDuPlan, code: plan.subs[gemmeDuPlan].code }) : null}
            onChange={(k) => setChoix(plan.gemmes.find((g) => cleGemme(g) === k) ?? null)}
          />
        </div>
      )}

      {/* stat principale + innée (communes aux deux colonnes) */}
      <div className="text-sm font-black text-ink leading-tight">{formatRuneEffect(rune.main, jeu)}</div>
      {rune.innate && (
        <div className="text-xs font-semibold text-water leading-tight">{formatRuneEffect(rune.innate, jeu)}</div>
      )}

      <div className="mt-2 pt-2 border-t border-border/40 grid grid-cols-2 gap-x-4">
        <div className="label mb-1">{textes.optimRunes.actuel}</div>
        <div className="label mb-1">{textes.optimRunes.optimise}</div>

        {/* Colonne gauche : substats actuels */}
        <div className="space-y-1">
          {plan.subs.map((s, i) => (
            <SubLine
              key={i}
              code={s.fromCode}
              base={s.curTotal - s.curGrind}
              grind={s.curGrind}
              enchant={rune.subs[i]?.enchant}
            />
          ))}
        </div>

        {/* Colonne droite : substats optimisés (seul ce qui change en violet) */}
        <div className="space-y-1">
          {plan.subs.map((s, i) => {
            // Une seule marque par ligne : la gemme prime, c'est elle qui
            // conditionne le reste (elle remet la meule du slot à zéro).
            const etat = etats?.[i] ?? null;
            return (
              <SubLine
                key={i}
                code={s.code}
                base={s.base}
                grind={s.grind}
                enchant={s.isGem || rune.subs[i]?.enchant}
                baseViolet={s.isGem} // la stat/base ne change qu'à la gemme
                grindViolet={s.isGem || s.grind !== s.curGrind}
                enReserve={etat ? { kind: s.isGem ? 'gem' : 'grind', etat } : null}
              />
            );
          })}
        </div>
      </div>

      {/* ⚠️ **Déclarer ce qu'on vient de faire en jeu**, sans réexporter son
          compte. Un export est une photo : dès qu'on meule, la réserve affichée
          est fausse et l'app propose des runes qu'on n'a plus de quoi traiter.
          Ce bouton retire les consommables du stock **et** la rune de la liste.
          Réversible : « Annuler » remet tout, une ligne cliquée par erreur ne
          doit pas obliger à réimporter. */}
    </div>
  );
}
