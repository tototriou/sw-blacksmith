import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
// Le grimoire de l'entrée « Bestiaire » de la nav.
import { IconeBestiaire } from '../components/IconesAtelier';
import SearchBar from '../components/SearchBar';
import MobileSheet from '../ui/MobileSheet';
import Champ from '../ui/Champ';
import FilterBar, { TriInterne } from '../components/FilterBar';
import MonsterGrid, { type EntreeGrille } from '../components/MonsterGrid';
import { BoutonFiltresAvances, PanneauFiltresAvances, type EtatIndex } from '../components/FiltresAvances';
import { FILTRES_AVANCES_VIDES, demandeIndex, filtrerAvances, type FiltresAvances } from '../lib/filtresBestiaire';
import { chargerIndexCompetences, type IndexCompetences } from '../lib/indexCompetences';
import { nomElement } from '../i18n/jeu';
import MonsterDetailDialog from '../components/MonsterDetailDialog';
import Pager from '../components/account/Pager';
import { ELEMENTS, STAR_OPTIONS, ElementKey, Monster } from '../types';
import { LoadState } from '../hooks/useMonsters';
import { useLangue, useTraduction } from '../hooks/useLangue';
import { formatNombre } from '../i18n/format';
import {
  autreForme,
  filtrerFormesBestiaire,
  jumeauDeCollab,
  sansDoublonDeCollab,
  sansDoublonDeTransformation,
} from '../lib/monsterForms';

interface Props {
  monsters: Monster[];
  loadState: LoadState;
  // Tiroir d'actions mobile — piloté par la barre supérieure (voir App.tsx).
  menuOuvert: boolean;
  onFermerMenu: () => void;
}

// Tuiles par page : le bestiaire porte ~3 000 monstres, rendus en portraits de
// 48 px. 240 remplissent un grand écran (60 en laissaient la moitié vide) et un
// filtre reste instantané ; le `Pager` est celui des autres listes de l'app.
export const TUILES_PAR_PAGE = 240;
const PAGE = TUILES_PAR_PAGE;

export default function BestiaryPage({ monsters, menuOuvert, onFermerMenu }: Props) {
  const textes = useTraduction();
  const t = textes.bestiaire;
  const jeu = textes.jeu;
  const langue = useLangue();
  const [query, setQuery] = useState('');
  // ⚠️ **Liste BLANCHE, tout coché par défaut** — même règle que les filtres de
  // runes : une pastille cochée est AFFICHÉE, n'en cocher aucune revient à ne
  // rien vouloir voir.
  const [activeElements, setActiveElements] = useState<Set<ElementKey>>(
    () => new Set(ELEMENTS.map((el) => el.key))
  );
  const [activeStars, setActiveStars] = useState<Set<number>>(() => new Set(STAR_OPTIONS));
  const [sortMode, setSortMode] = useState('stars_desc');
  // Fiche ouverte — état local, non persisté : rouvrir la page sur une fiche
  // consultée la veille serait déroutant.
  const [fiche, setFiche] = useState<Monster | null>(null);
  const [page, setPage] = useState(0);
  // Ancre pour revenir en tête de liste au changement de page depuis le bas.
  const listeRef = useRef<HTMLDivElement>(null);

  // Les filtres AVANCÉS, dans un panneau qui se déroule sous son bouton.
  const [filtresAvances, setFiltresAvances] = useState<FiltresAvances>(FILTRES_AVANCES_VIDES);
  const [avancesOuvert, setAvancesOuvert] = useState(false);
  const idPanneau = useId();
  // ⚠️ L'index des compétences ne se charge qu'À LA DEMANDE : à l'ouverture du
  // panneau, ou dès qu'un filtre de compétence est actif. Le bestiaire seul ne
  // le télécharge jamais.
  const [index, setIndex] = useState<IndexCompetences | null>(null);
  const [etatIndex, setEtatIndex] = useState<EtatIndex>('attente');
  const indexVoulu = avancesOuvert || demandeIndex(filtresAvances);
  useEffect(() => {
    if (!indexVoulu || etatIndex === 'chargement' || etatIndex === 'pret') return;
    let vivant = true;
    setEtatIndex('chargement');
    chargerIndexCompetences().then((i) => {
      if (!vivant) return;
      setIndex(i);
      setEtatIndex(i ? 'pret' : 'indisponible');
    });
    return () => {
      vivant = false;
    };
    // `etatIndex` exclu : le passage à « chargement » relancerait l'effet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indexVoulu]);

  function toggleElement(k: ElementKey) {
    setActiveElements((prev) => {
      const next = new Set(prev);
      next.has(k) ? next.delete(k) : next.add(k);
      return next;
    });
  }

  function toggleStar(n: number) {
    setActiveStars((prev) => {
      const next = new Set(prev);
      next.has(n) ? next.delete(n) : next.add(n);
      return next;
    });
  }

  // Monstres retenus, triés, **avant découpage en pages**.
  //
  // ⚠️ L'ordre est celui de l'AFFICHAGE : élément par élément, chacun trié selon
  // le mode. La pagination découpe ensuite cette suite — c'est ce qui garantit
  // qu'une page contient bien les monstres qu'on verrait à cet endroit sans
  // pagination.
  const retenus = useMemo(() => {
    const q = query.trim().toLowerCase();
    // ⚠️ Les monstres TRANSFORMABLES sont dédupliqués d'abord : Bellenus et ses
    // semblables existent en deux entrées de même nom, même élément, même
    // icône. Deux fiches identiques côte à côte n'apprennent rien et font
    // ouvrir l'une pour l'autre.
    // ⚠️ Puis les paires de COLLABORATION (Satoru Gojo = Werner), qui partagent
    // une carte : deux entrées laisseraient croire à deux monstres distincts.
    // ⚠️ Les filtres de formes passent APRÈS ces déduplications : la forme
    // transformée n'est pas obtenable, et la carte gardée doit rester la même
    // que les filtres soient cochés ou non. Ils vivent dans les paramètres
    // avancés, mais passent ICI, avant la recherche.
    const filtered = filtrerFormesBestiaire(
      sansDoublonDeCollab(sansDoublonDeTransformation(monsters)),
      filtresAvances
    ).filter((m) => {
      // La recherche porte sur les DEUX noms : la carte s'intitule « Satoru
      // Gojo, Werner », chercher « Werner » doit la trouver.
      if (q) {
        const jumeau = jumeauDeCollab(m, monsters);
        const noms = [m.name, jumeau?.name].filter(Boolean) as string[];
        if (!noms.some((n) => n.toLowerCase().includes(q))) return false;
      }
      if (!activeElements.has(m.element)) return false;
      // ⚠️ Un monstre SANS grade naturel échappe au filtre d'étoiles : aucune
      // case ne peut le désigner, le masquer serait le rendre introuvable.
      if (m.stars !== null && !activeStars.has(m.stars)) return false;
      return true;
    });
    // ⚠️ `null` tant que l'index manque à un filtre de compétence : l'écran dit
    // « chargement », jamais « aucun monstre ».
    const avances = filtrerAvances(filtered, filtresAvances, index, monsters);
    if (!avances) return null;

    const byElement = new Map<ElementKey, Monster[]>();
    for (const el of ELEMENTS) byElement.set(el.key, []);
    for (const m of avances) byElement.get(m.element)?.push(m);

    for (const [, list] of byElement) {
      if (sortMode === 'stars_desc') {
        list.sort((a, b) => (b.stars ?? -1) - (a.stars ?? -1) || a.name.localeCompare(b.name));
      } else if (sortMode === 'stars_asc') {
        list.sort((a, b) => (a.stars ?? 99) - (b.stars ?? 99) || a.name.localeCompare(b.name));
      } else {
        list.sort((a, b) => a.name.localeCompare(b.name));
      }
    }
    // Aplati dans l'ordre des éléments : la suite qu'on paginera.
    return ELEMENTS.flatMap((el) => byElement.get(el.key) ?? []);
  }, [monsters, query, activeElements, activeStars, sortMode, filtresAvances, index]);

  const enAttente = retenus === null;
  const totalShown = retenus?.length ?? 0;
  // Total de RÉFÉRENCE : après déduplication des formes transformables. Sans
  // ça, le compteur annoncerait « 240 sur 3000 » alors que la base n'en montre
  // que ~2 940 — un écart qu'on ne saurait pas expliquer.
  const totalBase = useMemo(
    () => sansDoublonDeCollab(sansDoublonDeTransformation(monsters)).length,
    [monsters]
  );
  const pageCount = Math.max(1, Math.ceil(totalShown / PAGE));
  const safePage = Math.min(page, pageCount - 1);

  // ⚠️ On pagine AVANT de grouper, et non l'inverse : paginer chaque élément
  // séparément donnerait cinq paginations à l'écran, et « page 2 » ne voudrait
  // plus rien dire. Ici la page découpe la liste entière ; les blocs d'élément
  // se reconstituent à partir de ce qu'elle contient — un bloc peut donc être
  // partiel, ou absent d'une page.
  const grouped = useMemo(() => {
    const debut = safePage * PAGE;
    const tranche = (retenus ?? []).slice(debut, debut + PAGE);
    const byElement = new Map<ElementKey, EntreeGrille[]>();
    for (const el of ELEMENTS) byElement.set(el.key, []);
    for (const m of tranche) byElement.get(m.element)?.push({ monster: m });
    return byElement;
  }, [retenus, safePage]);

  // ⚠️ Retour à la première page dès que le RÉSULTAT change : rester en page 12
  // après avoir tapé une recherche qui n'en rend que deux laisserait un écran
  // vide, qu'on lirait comme « aucun résultat ».
  useEffect(() => setPage(0), [query, activeElements, activeStars, sortMode, filtresAvances]);

  return (
    <div>
      {/* ⚠️ **À la SOURIS, un en-tête** (la
          maquette) : « Bestiaire » et le nombre de monstres de la base. Au
          doigt, la barre du haut dit déjà la page. */}
      <div className="mb-4 hidden items-center gap-2.5 lg:flex">
        <h1 className="font-display text-xl tracking-wide text-ink">{t.titre}</h1>
        <span className="rounded-full border border-border-soft bg-panel2 px-2 py-0.5 font-mono text-micro text-ink-dim">
          {t.totalBase(formatNombre(totalBase, langue))}
        </span>
      </div>

      <div>
        {/* ⚠️ La RECHERCHE reste toujours visible : c'est le geste principal de
            cette page — on vient y chercher un monstre par son nom. Seuls les
            FILTRES passent dans le tiroir sous `lg` : six pastilles d'élément,
            six d'étoiles et un tri, soit trois rangées avant la première carte
            sur un téléphone.
            ⚠️ **À la SOURIS, la barre de « Ma box »** (repris du lot
            8b) : la recherche à largeur fixe (champ de la librairie), puis
            élément et étoiles sur une ligne, puis le tri avec le compte et la
            pagination. Filtres VISIBLES, jamais en menus. */}
        <div className="lg:hidden">
          <SearchBar value={query} onChange={setQuery} />
        </div>
        <Champ
          icone={<Search size={15} />}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.rechercher}
          classNameConteneur="hidden lg:block lg:w-72"
        />
        {/* ⚠️ Les filtres AVANCÉS ferment la ligne : leur panneau se déroule
            SOUS elle, le bouton ne bouge pas, la grille descend. */}
        <div className="hidden lg:block">
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
            <FilterBar
              activeElements={activeElements}
              toggleElement={toggleElement}
              activeStars={activeStars}
              toggleStar={toggleStar}
              sortMode={sortMode}
              setSortMode={setSortMode}
              avecTri={false}
              className="contents"
            />
            <BoutonFiltresAvances filtres={filtresAvances} ouvert={avancesOuvert} onBascule={() => setAvancesOuvert((v) => !v)} controle={`${idPanneau}-bureau`} />
          </div>
          {avancesOuvert && (
            <PanneauFiltresAvances id={`${idPanneau}-bureau`} filtres={filtresAvances} onChange={setFiltresAvances} index={index} etatIndex={etatIndex} disposition="bureau" />
          )}
        </div>
      </div>

      <MobileSheet ouvert={menuOuvert} onFermer={onFermerMenu} titre={t.filtrer}>
        <FilterBar
          activeElements={activeElements}
          toggleElement={toggleElement}
          activeStars={activeStars}
          toggleStar={toggleStar}
          sortMode={sortMode}
          setSortMode={setSortMode}
        />
        {/* Au doigt, sa propre mise en page : une colonne pleine largeur, dans
            le tiroir, sous le même bouton. */}
        <div className="mt-4">
          <BoutonFiltresAvances filtres={filtresAvances} ouvert={avancesOuvert} onBascule={() => setAvancesOuvert((v) => !v)} controle={`${idPanneau}-telephone`} />
        </div>
        {avancesOuvert && (
          <PanneauFiltresAvances id={`${idPanneau}-telephone`} filtres={filtresAvances} onChange={setFiltresAvances} index={index} etatIndex={etatIndex} disposition="telephone" />
        )}
      </MobileSheet>

      {/* Compteur + pagination en TÊTE : sur une page de 240 tuiles, renvoyer en
          bas de page pour changer de page ferait remonter à chaque fois.
          ⚠️ Le compteur dit « N sur M » quand un filtre coupe : afficher le
          total alors qu'on en voit 240 se lit comme un bug d'affichage. */}
      {/* ⚠️ À la SOURIS, le TRI ouvre cette ligne, comme dans « Ma box » : les
          réglages de PRÉSENTATION de la grille, juste au-dessus d'elle. Il
          reste affiché sans résultat — il ne disparaît pas avec les données. */}
      {totalShown === 0 && (
        <div className="mt-4 hidden lg:flex">
          <TriInterne sortMode={sortMode} setSortMode={setSortMode} />
        </div>
      )}
      {totalShown > 0 && (
        <div
          ref={listeRef}
          className="mt-4 flex flex-wrap items-center justify-between gap-3 lg:justify-start"
        >
          <div className="hidden lg:block">
            <TriInterne sortMode={sortMode} setSortMode={setSortMode} />
          </div>
          <p className="font-mono text-xs text-ink-dim lg:mr-auto">
            {t.compte(totalShown, totalShown !== totalBase ? totalBase : null)}
          </p>
          <Pager page={safePage} pageCount={pageCount} onChange={setPage} />
        </div>
      )}

      {totalShown === 0 ? (
        <div className="text-center py-16 text-ink-dim">
          <IconeBestiaire className="mx-auto mb-3 opacity-40" />
          {/* ⚠️ Un filtre de compétence attend l'index : ce n'est pas « aucun ». */}
          {enAttente ? (etatIndex === 'indisponible' ? t.avances.indisponible : t.avances.chargement) : t.aucun}
        </div>
      ) : (
        ELEMENTS.map((el) => (
          <MonsterGrid
            key={el.key}
            id={el.key}
            titre={nomElement(jeu, el.key)}
            elements={[el.key]}
            entrees={grouped.get(el.key) ?? []}
            allMonsters={monsters}
            onOpen={setFiche}
          />
        ))
      )}

      {/* Répété en bas : après 240 tuiles on est loin du haut, et remonter pour
          cliquer « suivant » puis redescendre est le genre d'aller-retour qui
          décourage de parcourir. */}
      {totalShown > 0 && pageCount > 1 && (
        <div className="mt-6 flex justify-center">
          {/* ⚠️ Depuis le bas, changer de page REMONTE en tête de liste :
              sinon on arrive au pied de la page suivante, donc à sa fin, et on
              croit que rien n'a bougé. Le pager du haut, lui, ne bouge rien —
              on y est déjà. */}
          <Pager
            page={safePage}
            pageCount={pageCount}
            onChange={(p) => {
              setPage(p);
              listeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          />
        </div>
      )}

      {/* La MÊME fiche que dans « Mon compte » : mêmes données, même rendu. Le
          bestiaire couvre en plus les monstres qu'on ne possède pas — c'est
          justement là qu'on consulte des coefficients avant d'invoquer. */}
      {/* ⚠️ `autre` est cherché dans la liste COMPLÈTE (`monsters`) et non dans
          ce qui est affiché : la grille a justement écarté la seconde forme,
          c'est tout l'objet de la déduplication. */}
      {fiche && (
        <MonsterDetailDialog
          monster={fiche}
          autre={autreForme(fiche, monsters)}
          jumeau={jumeauDeCollab(fiche, monsters)}
          onClose={() => setFiche(null)}
        />
      )}
    </div>
  );
}
