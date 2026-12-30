import { useMemo, useState } from 'react';
import { Search, Copy, Star } from 'lucide-react';
import InventaireIcon from '../components/InventaireIcon';
import { BoxItem } from '../lib/applyAccount';
import {
  ELEMENTS,
  STAR_OPTIONS,
  ElementKey,
  Monster,
  RuneDetail,
  ArtifactDetail,
  CraftLine,
} from '../types';
import { LoadState } from '../hooks/useMonsters';
import type { RunesUtilisees } from '../lib/importAccount';
import ElementIcon from '../components/ElementIcon';
import MonsterGrid from '../components/MonsterGrid';
import { CleSection, ELEMENTS_DE_SECTION, enSections } from '../lib/monsterSections';
import { ELEMENT_FILTER_STYLES } from '../components/elementStyles';
import RunesSection from '../components/account/RunesSection';
import ArtifactsSection from '../components/account/ArtifactsSection';
import { artefactsDesEquipes, artefactsPortes, type MembreDEquipe } from '../lib/triArtefacts';
import InterrupteurDirect from '../components/account/InterrupteurDirect';
import { useStickyState } from '../hooks/useStickyState';
import { conservationDOffice } from '../hooks/usePersistence';
import { useTraduction } from '../hooks/useLangue';
import { nomElement } from '../i18n/jeu';
import Segmented from '../ui/Segmented';
import { MonsterSortMode, comparateurMonstres } from '../lib/monsterSort';
import {
  autreForme,
  jumeauDeCollab,
  sansDoublonDeCollab,
  sansDoublonDeTransformation,
} from '../lib/monsterForms';
import MonsterDetailDialog from '../components/MonsterDetailDialog';
import MobileSheet from '../ui/MobileSheet';
import Champ from '../ui/Champ';
import Pastille from '../ui/Pastille';
import Bouton from '../ui/Bouton';
import type { AccountSub, AccountView } from './routes';

// « Mes équipes » est rendue par App avant cette page : elle se lit sans compte.
type Sub = AccountSub;

interface Props {
  sub: Sub; // inventaire courant, piloté par la barre latérale
  // Vue à l'intérieur de l'inventaire (Résumé, Liste, Courbes…).
  // ⚠️ Elle vient de l'URL, plus d'un état local : c'est ce qui permet à la
  // barre latérale de la porter et à un lien direct de fonctionner.
  vue: AccountView;
  box: BoxItem[];
  runes: RuneDetail[];
  artifacts: ArtifactDetail[];
  crafts: CraftLine[];
  // Runes UTILISÉES (`rune_id`) par périmètre : posées sur un monstre d'un
  // deck, tous contenus confondus, ou en RTA. Filtre de l'onglet Optimisation.
  usedRuneIds: RunesUtilisees;
  // Libellés des marqueurs de runes (numéro → texte saisi en jeu).
  runeMarkerLabels: Record<number, string>;
  // Les artéfacts des presets RTA, comptés par le tri. Absent : pas lus (compte conservé avant).
  artefactsRta?: readonly number[];
  // Les monstres de toutes les équipes (decks, siège, Mes équipes), pour le tri des artéfacts.
  membresEquipes?: readonly (MembreDEquipe | null)[];
  loadState: LoadState;
  // Relecture du compte conservé en cours : on n'annonce pas « aucune donnée »
  // tant qu'on n'a pas fini de regarder.
  hydrating?: boolean;
  // Bestiaire COMPLET. Sert à retrouver la seconde forme d'un monstre
  // transformable, que la box ne contient pas forcément.
  allMonsters?: Monster[];
  // Tiroir d'actions mobile — piloté par la barre supérieure (voir App.tsx).
  menuOuvert: boolean;
  onFermerMenu: () => void;
}

// Un monstre unique de la box + son nombre d'exemplaires possédés.
interface BoxEntry {
  monster: Monster;
  count: number;
}

// Sous-section « Box de monstres » (tous les 6★, dédupliqués, filtrables).
function MonsterBoxSection({
  box,
  allMonsters = [],
  menuOuvert,
  onFermerMenu,
}: {
  box: BoxItem[];
  allMonsters?: Monster[];
  menuOuvert: boolean;
  onFermerMenu: () => void;
}) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const b = textes.boxCompte;
  const [query, setQuery] = useStickyState('box.query', '');
  // ⚠️ **Liste BLANCHE, tout coché par défaut** — même règle que les filtres de
  // runes : une pastille cochée est AFFICHÉE, n'en cocher aucune revient à ne
  // rien vouloir voir.
  const [activeElements, setActiveElements] = useStickyState<Set<ElementKey>>(
    'box.elements',
    new Set(ELEMENTS.map((el) => el.key))
  );
  const [activeStars, setActiveStars] = useStickyState<Set<number>>(
    'box.stars',
    new Set(STAR_OPTIONS)
  );
  const [dupesOnly, setDupesOnly] = useStickyState('box.dupes', false);
  // ⚠️ Défaut : l'ordre du JEU. C'est celui qu'on a en tête en parcourant sa
  // collection ; l'alphabétique sert à retrouver UN monstre dont on connaît le
  // nom, ce qui est déjà le rôle du champ de recherche juste à côté.
  const [sortMode, setSortMode] = useStickyState<MonsterSortMode>('box.sort', 'jeu');
  const [secondOnly, setSecondOnly] = useStickyState('box.second', false);
  // Fiche ouverte. ⚠️ État LOCAL et non persisté : rouvrir la page sur une fiche
  // qu'on avait consultée la veille serait déroutant.
  const [fiche, setFiche] = useState<Monster | null>(null);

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

  // Dédup par monstre (com2usId identique = même monstre) + comptage des
  // exemplaires, puis tri selon le mode choisi (voir lib/monsterSort.ts).
  const entries = useMemo(() => {
    const byMonster = new Map<string, BoxEntry>();
    for (const it of box) {
      const id = String(it.monster.id);
      const e = byMonster.get(id);
      if (e) e.count += 1;
      else byMonster.set(id, { monster: it.monster, count: 1 });
    }
    const cmp = comparateurMonstres(sortMode);
    // ⚠️ Les formes TRANSFORMABLES sont réduites à une entrée (Bellenus…) :
    // posséder le monstre, c'est posséder les deux formes — les compter deux
    // fois gonflerait la box de doublons qu'on ne peut pas distinguer.
    // ⚠️ Et les paires de COLLABORATION de même (Satoru Gojo = Werner) : elles
    // partagent une carte, donc une seule entrée.
    const uniques = sansDoublonDeCollab(
      sansDoublonDeTransformation(Array.from(byMonster.values()).map((e) => e.monster))
    );
    const gardes = new Set(uniques);
    const entrees = Array.from(byMonster.values());

    // ⚠️ **Le compte de l'écarté REVIENT à celui qu'on garde.** Posséder un
    // Werner ET un Gojo, c'est posséder deux exemplaires du même monstre : sans
    // ce report, l'un des deux disparaissait purement et simplement de la box,
    // et le total ne tombait plus juste.
    const parId = new Map(entrees.map((e) => [e.monster.com2usId, e]));
    for (const e of entrees) {
      if (gardes.has(e.monster)) continue;
      const vers = e.monster.jumeauCollab != null ? parId.get(e.monster.jumeauCollab) : null;
      if (vers && gardes.has(vers.monster)) vers.count += e.count;
    }

    return entrees
      .filter((e) => gardes.has(e.monster))
      .sort((a, b) => cmp(a.monster, b.monster));
  }, [box, sortMode]);

  // Les `com2usId` réellement PRÉSENTS dans la box, avant toute déduplication.
  //
  // ⚠️ Une paire de collaboration se recrute par un côté OU par l'autre :
  // posséder Aragorn ne donne pas Night Fang. La carte montre les deux visages,
  // et sans cet ensemble elle les montrait tous les deux en couleur — on croyait
  // avoir les deux monstres alors qu'on n'en a qu'un.
  const possedes = useMemo(() => {
    const ids = new Set<number>();
    for (const it of box) if (it.monster.com2usId != null) ids.add(it.monster.com2usId);
    return ids;
  }, [box]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      // ⚠️ La recherche porte sur les DEUX noms d'une paire de collaboration :
      // la carte s'intitule « Satoru Gojo, Werner », et chercher « Werner » ne
      // devait pas rester sans résultat.
      if (q) {
        const jumeau = jumeauDeCollab(e.monster, allMonsters);
        const noms = [e.monster.name, jumeau?.name].filter(Boolean) as string[];
        if (!noms.some((n) => n.toLowerCase().includes(q))) return false;
      }
      if (!activeElements.has(e.monster.element)) return false;
      // ⚠️ Un monstre SANS grade naturel échappe au filtre d'étoiles : aucune
      // case ne peut le désigner, le masquer serait le rendre introuvable.
      if (e.monster.naturalStars != null && !activeStars.has(e.monster.naturalStars)) return false;
      if (dupesOnly && e.count < 2) return false;
      if (secondOnly && !e.monster.secondAwaken) return false;
      return true;
    });
  }, [entries, query, activeElements, activeStars, dupesOnly, secondOnly, allMonsters]);

  // ⚠️ **Toute la box, sans page**, en sections : nat5 Lumière/Ténèbres, nat5,
  // nat4 Lumière/Ténèbres, nat4, puis le reste — ce qui compte se voit d'un coup
  // d'œil. Chaque section garde l'ordre du tri choisi.
  const sections = useMemo(
    () =>
      enSections(
        filtered.map((e) => ({
          monster: e.monster,
          count: e.count,
          possede: e.monster.com2usId == null || possedes.has(e.monster.com2usId),
          jumeauPossede: e.monster.jumeauCollab == null || possedes.has(e.monster.jumeauCollab),
        })),
        (e) => e.monster
      ),
    [filtered, possedes]
  );
  // « Nat 5★ · Lumière / Ténèbres », « Nat 5★ »… — les noms d'élément du jeu.
  const titreSection = (cle: CleSection) => {
    if (cle === 'reste') return textes.grilleMonstres.reste;
    const nat = textes.grilleMonstres.nat(cle.startsWith('nat5') ? 5 : 4);
    const elements = ELEMENTS_DE_SECTION[cle];
    return elements.length ? `${nat} · ${elements.map((e) => nomElement(jeu, e)).join(' / ')}` : nat;
  };

  // Les rangées de filtres, rendues une seule fois et posées à DEUX endroits
  // selon la largeur : dans la page au-dessus de `lg`, dans le tiroir en
  // dessous. C'est le même JSX — deux copies auraient divergé.
  // Aucun filtre posé : tous les éléments, toutes les étoiles, ni Doublons ni 2A.
  const filtresParDefaut =
    ELEMENTS.every((el) => activeElements.has(el.key)) &&
    STAR_OPTIONS.every((s) => activeStars.has(s)) &&
    !dupesOnly &&
    !secondOnly;

  const filtres = (
    <>
        {/* Application de bureau : « Mon compte » en direct (plugin SWEX).
            En tête : il choisit le compte que les filtres parcourent. */}
        <InterrupteurDirect className="self-start lg:self-auto" />

        {/* Filtre élément — la teinte de l'élément est portée par l'appelant
            (tokens partagés avec le Bestiaire), pas par la librairie. */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="label mr-1">{textes.bestiaire.element}</span>
          {ELEMENTS.filter((el) => el.key !== 'unknown').map((el) => (
            <Pastille
              key={el.key}
              actif={activeElements.has(el.key)}
              couleurs={ELEMENT_FILTER_STYLES[el.key]}
              onClick={() => toggleElement(el.key)}
              icone={<ElementIcon element={el.key} size={15} />}
              libelle={nomElement(jeu, el.key)}
            />
          ))}
        </div>

        {/* Filtre rareté naturelle + doublons + 2A.
            ⚠️ **Un seul style actif pour toute la rangée** — le jaune des
            étoiles. Chaque bouton avait le sien (bleu-violet pour Doublons,
            doré sombre pour 2A) : trois surbrillances différentes dans une même
            rangée se lisent comme trois natures de filtre différentes, alors
            qu'ils font tous la même chose. */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="label mr-1">{b.nat}</span>
          {[5, 4, 3, 2].map((s) => (
            <Pastille
              key={s}
              actif={activeStars.has(s)}
              onClick={() => toggleStar(s)}
              className="font-mono"
              libelle={`${s}★`}
            />
          ))}
          <Pastille
            actif={dupesOnly}
            onClick={() => setDupesOnly((v) => !v)}
            className="ml-1"
            icone={<Copy size={13} />}
            libelle={b.doublons}
          />
          <Pastille
            actif={secondOnly}
            onClick={() => setSecondOnly((v) => !v)}
            icone={<Star size={13} />}
            libelle="2A"
            title={b.secondEveil}
          />
        </div>

        {/* « Effacer les filtres » — le même bouton que
            les runes : au bout des filtres, à la souris comme dans le panneau.
            ⚠️ Toujours affiché, DÉSACTIVÉ quand rien n'est filtré. Ne touche
            ni à la recherche ni au tri. */}
        <Bouton
          onClick={() => {
            setActiveElements(new Set(ELEMENTS.map((el) => el.key)));
            setActiveStars(new Set(STAR_OPTIONS));
            setDupesOnly(false);
            setSecondOnly(false);
          }}
          disabled={filtresParDefaut}
          title={filtresParDefaut ? b.aucunFiltre : b.effacerFiltresAide}
          fond="vide"
          trait="aucun"
          taille="sm"
          libelle={b.effacerFiltres}
          className="self-start lg:h-8 lg:self-auto"
        />
    </>
  );

  // ⚠️ Un contrôle à CRAN (`Segmented`) et non une pastille : les deux ordres
  // s'excluent. Et il n'est pas mêlé aux pastilles de filtre — trier n'est pas
  // filtrer, le ranger parmi elles le ferait lire comme un critère de plus.
  // ⚠️ Les libellés disent ce qui varie — la date ou le nom — et NON « ordre du
  // jeu » : les monstres sont groupés par élément dans les deux cas, donc les
  // deux sont « l'ordre du jeu ».
  // Posé à DEUX endroits selon le format (un seul visible), d'où une fonction.
  const tri = (className = '') => (
    <Segmented
      value={sortMode}
      onChange={setSortMode}
      className={className}
      options={[
        {
          key: 'jeu' as const,
          label: b.triSortie,
          hint: b.triSortieAide,
        },
        {
          key: 'alpha' as const,
          label: 'A → Z',
          hint: b.triAlphaAide,
        },
      ]}
    />
  );

  return (
    <div>
      {/* ⚠️ **À la SOURIS, un en-tête** (la
          maquette) : « Ma box », puis le compte en pastille — le même texte
          qu'au doigt, où il reste une ligne sous la barre du haut. */}
      <div className="mb-4 flex items-center gap-2.5">
        <h1 className="hidden font-display text-xl tracking-wide text-ink lg:block">{b.titre}</h1>
        <p className="font-mono text-ink-dim text-xs lg:rounded-full lg:border lg:border-border-soft lg:bg-panel2 lg:px-2 lg:py-0.5 lg:text-micro">
          {b.differents(entries.length)}
          {box.length !== entries.length && b.auTotal(box.length)} · 6★
        </p>
      </div>

      {/* ⚠️ La RECHERCHE et le TRI restent visibles ; les trois rangées de
          filtres (élément, étoiles, doublons/2A) passent dans le tiroir sous
          `lg`. Elles occupaient quatre lignes avant la première carte sur un
          téléphone — plus que la grille qu'elles filtrent.
          ⚠️ **À la SOURIS, trois lignes fixes** : la recherche à
          largeur fixe, TOUS les filtres sur une ligne, puis le tri et la
          pagination. Une barre unique a été essayée et défaite (le mainteneur :
          « ça va pas ») : à 1 000 px elle écrasait la recherche et renvoyait
          le tri seul à la ligne. Les filtres restent VISIBLES, pas dans des
          menus (Runes : Le mainteneur n'en a pas voulu). */}
      <div className="flex flex-col gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <Champ
            icone={<Search size={15} />}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={b.rechercher}
            classNameConteneur="max-w-xs flex-1 lg:w-72 lg:flex-none"
          />

          {/* Au doigt, le tri à côté de la recherche ; à la souris, sous les
              filtres (voir plus bas). */}
          {tri('lg:hidden')}
        </div>

        <div className="hidden lg:flex lg:flex-wrap lg:items-center lg:gap-x-5 lg:gap-y-2">{filtres}</div>
      </div>

      {/* ⚠️ **À la SOURIS, le TRI vient À LA SUITE DES FILTRES** (le mainteneur :
          « mets l'ordre à la suite des filtres »), juste au-dessus de la
          grille qu'il ordonne. Il est là même sans résultat — le tri ne
          disparaît jamais avec les données. */}
      <div className="mb-3 hidden items-center gap-3 lg:flex">{tri()}</div>

      <MobileSheet ouvert={menuOuvert} onFermer={onFermerMenu} titre={b.filtrer}>
        <div className="flex flex-col gap-3">{filtres}</div>
      </MobileSheet>

      {filtered.length === 0 ? (
        <p className="text-ink-dim text-sm">{b.aucun}</p>
      ) : (
        // La MÊME grille que le Bestiaire (`MonsterGrid`), en sections.
        sections.map((s) => (
          <MonsterGrid
            key={s.cle}
            id={s.cle}
            titre={titreSection(s.cle)}
            elements={ELEMENTS_DE_SECTION[s.cle]}
            entrees={s.items}
            allMonsters={allMonsters}
            onOpen={setFiche}
          />
        ))
      )}

      {/* ⚠️  est cherché dans le bestiaire COMPLET : la box ne contient
          que ce qu'on possède, et la seconde forme n'y est pas forcément. */}
      {fiche && (
        <MonsterDetailDialog
          monster={fiche}
          autre={autreForme(fiche, allMonsters)}
          jumeau={jumeauDeCollab(fiche, allMonsters)}
          onClose={() => setFiche(null)}
        />
      )}
    </div>
  );
}

// Des références stables : le tri des artéfacts ne se refait pas à chaque rendu.
const AUCUN_MEMBRE: readonly (MembreDEquipe | null)[] = [];
const AUCUN_MONSTRE: Monster[] = [];

export default function AccountPage({
  sub,
  vue,
  box,
  runes,
  artifacts,
  crafts,
  usedRuneIds,
  runeMarkerLabels,
  artefactsRta,
  membresEquipes = AUCUN_MEMBRE,
  loadState,
  hydrating,
  allMonsters,
  menuOuvert,
  onFermerMenu,
}: Props) {
  const textes = useTraduction();
  // Où chaque artéfact est posé : le tri le dit, et compte ce que les équipes et les presets RTA
  // jouent. ⚠️ Des presets pas lus restent absents : le tri le dit, plutôt que de les croire vides.
  const utilises = useMemo(
    () => ({ equipe: artefactsDesEquipes(membresEquipes, box), portes: artefactsPortes(box), rta: artefactsRta && new Set(artefactsRta) }),
    [membresEquipes, box, artefactsRta],
  );
  const monstresDeLaBox = useMemo(() => box.map((b) => b.monster), [box]);
  const empty = box.length === 0 && runes.length === 0 && artifacts.length === 0;

  if (empty && hydrating) {
    return (
      <div className="mt-10 flex flex-col items-center text-center text-ink-dim">
        <div className="mb-3 flex items-center gap-3 opacity-40">
          <InventaireIcon name="monster" size={34} />
          <InventaireIcon name="rune" size={34} />
          <InventaireIcon name="artifact" size={34} />
        </div>
        <p className="text-sm">{textes.boxCompte.chargement}</p>
      </div>
    );
  }

  if (empty) {
    return (
      <div className="mt-10 flex flex-col items-center text-center text-ink-dim">
        {/* Les trois icônes du jeu : l'écran vide annonce ce qu'on va y trouver. */}
        <div className="mb-3 flex items-center gap-3 opacity-70">
          <InventaireIcon name="monster" size={34} />
          <InventaireIcon name="rune" size={34} />
          <InventaireIcon name="artifact" size={34} />
        </div>
        <p className="text-base font-semibold text-ink">{textes.boxCompte.videTitre}</p>
        <p className="mt-1 text-sm max-w-sm">{textes.boxCompte.videTexte}{!conservationDOffice() && ` ${textes.boxCompte.videGarder}`}</p>
        {loadState === 'loading' && <p className="mt-3 text-xs">{textes.commun.chargementMonstres}</p>}
      </div>
    );
  }

  return (
    <div>
      {/* ⚠️ **Plus d'onglets de navigation ICI.** La page en portait deux
          rangées sous `lg` — l'inventaire, puis sa vue — soit onze destinations
          empilées avant le premier résultat, et invisibles tant qu'on n'était
          pas déjà sur la page. Elles sont passées dans le panneau qu'ouvre
          l'onglet « Compte » de la barre du bas (voir MobileNavSheet) : une
          seule liste, sous le pouce, alimentée par les mêmes sections que la
          barre latérale. Le titre de la barre du haut dit la vue courante. */}

      {sub === 'monstres' && (
        <MonsterBoxSection
          box={box}
          allMonsters={allMonsters}
          menuOuvert={menuOuvert}
          onFermerMenu={onFermerMenu}
        />
      )}
      {sub === 'runes' && (
        <RunesSection
          runes={runes}
          crafts={crafts}
          usedRuneIds={usedRuneIds}
          runeMarkerLabels={runeMarkerLabels}
          vue={vue}
          menuOuvert={menuOuvert}
          onFermerMenu={onFermerMenu}
        />
      )}
      {sub === 'artefacts' && (
        <ArtifactsSection
          artifacts={artifacts}
          monsters={allMonsters ?? AUCUN_MONSTRE}
          box={monstresDeLaBox}
          utilises={utilises}
          vue={vue}
          menuOuvert={menuOuvert}
          onFermerMenu={onFermerMenu}
        />
      )}
    </div>
  );
}
