import { memo, useMemo, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { ArtifactDetail, ElementKey, MAX_ARTIFACT_SUBS, sortesArtefact } from '../../types';
import {
  formatArtifactMain,
  artifactSubName,
  artifactSubKinds,
  artifactSubOrder,
  ARTIFACT_MAIN,
  RARITY_META,
} from '../../lib/effects';
import { artifactScore, artifactEfficiency } from '../../lib/artifacts';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { formatNombre } from '../../i18n/format';
import { nomArchetype, nomElement, nomGrade } from '../../i18n/jeu';
import { ArtifactGlyph } from '../ArtifactIcon';
import ArtifactFrameIcon from '../ArtifactFrameIcon';
import ArtifactSubLigne from '../ArtifactSubLigne';
import ElementIcon from '../ElementIcon';
import Segmented from '../../ui/Segmented';
import Bouton from '../../ui/Bouton';
import MobileSheet from '../../ui/MobileSheet';
import InterrupteurDirect from './InterrupteurDirect';
import { ELEMENT_FILTER_STYLES } from '../elementStyles';
import Pager from './Pager';
import BoutonSensTri from '../BoutonSensTri';
import { SENS_PAR_DEFAUT, SensTri, signeTri } from '../../lib/tri';
import { Critere } from './SubSearchDialog';
import SubSearchBar from './SubSearchBar';
import { useStickyState } from '../../hooks/useStickyState';
import { RuneMetric, useRuneMetric } from '../../hooks/useRuneMetric';

interface Props {
  artifacts: ArtifactDetail[];
  // Panneau d'actions mobile — piloté par le bouton « Options » (voir App.tsx).
  menuOuvert: boolean;
  onFermerMenu: () => void;
}

interface ArtRow {
  art: ArtifactDetail;
  id: number;
  score: number; // score du jeu
  eff: number; // efficience, en % (même somme que le score, autre échelle)
}

// Quatre critères au plus : un artéfact ne porte que 4 propriétés (voir
// MAX_ARTIFACT_SUBS), donc un cinquième ne pourrait jamais être satisfait.
// La bascule 2 ↔ 4 cases vit dans `SubSearchBar`.

type Archetype = 'attack' | 'defense' | 'hp' | 'support';

const RARITY_ORDER = [5, 4, 3, 2, 1];
const PAGE = 60;

// Stats principales, dans l'ordre du jeu (PV · ATQ · DEF), pris de la table de
// référence : les libellés ne sont pas réécrits ici.
const MAIN_ORDER = [100, 101, 102];

// L'ordre du jeu ; les noms viennent du lexique (`nomElement`, `nomArchetype`).
const ELEMENTS: { key: ElementKey }[] = [{ key: 'water' }, { key: 'fire' }, { key: 'wind' }, { key: 'light' }, { key: 'dark' }];
const ARCHETYPES: { key: Archetype }[] = [{ key: 'attack' }, { key: 'defense' }, { key: 'hp' }, { key: 'support' }];

export default function ArtifactsList({ artifacts, menuOuvert, onFermerMenu }: Props) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const a = textes.artefactsCompte;
  const langue = useLangue();
  const [kind, setKind] = useStickyState<'all' | 'element' | 'archetype'>('artefacts.kind', 'all');
  const [element, setElement] = useStickyState<ElementKey | ''>('artefacts.element', '');
  const [archetype, setArchetype] = useStickyState<Archetype | ''>('artefacts.archetype', '');
  // ⚠️ **Liste BLANCHE, tout coché par défaut** — même règle que les filtres de
  // runes : une rareté cochée est AFFICHÉE, n'en cocher aucune revient à ne rien
  // vouloir voir.
  const [rarities, setRarities] = useStickyState<Set<number>>(
    'artefacts.rarities',
    new Set(RARITY_ORDER)
  );
  // Stat principale retenue, `''` = toutes.
  //
  // ⚠️ Un SEUL choix à la fois, d'où un contrôle à cran et non des pastilles :
  // un artéfact ne porte qu'une stat principale, et ce qu'on cherche est
  // « montre-moi mes artéfacts de VIT » — pas une union de deux stats. Des
  // pastilles séparées se liraient comme cumulables (voir `Segmented`).
  //
  // Le code est stocké en CHAÎNE : `Segmented` est générique sur `string`, et
  // c'est aussi ce qui donne « toutes » comme valeur à part entière (`''`)
  // plutôt qu'un vide à deviner.
  const [main, setMain] = useStickyState<string>('artefacts.main', '');
  // Critères de recherche, dans l'ordre de priorité du tri (voir `Critere`).
  const [criteres, setCriteres] = useStickyState<Critere[]>('artefacts.criteres', []);
  // ⚠️ Plus de « cases visibles » ici : la bascule 2/4 vit dans `SubSearchBar`,
  // qui garantit qu'un critère posé est toujours affiché (elle force le mode 4
  // au-delà de deux). Un critère caché qui filtrerait quand même se lisait comme
  // un bug — c'est le même garde-fou, remonté d'un cran.
  const actifs = useMemo(() => criteres.filter((c) => c.code > 0), [criteres]);
  // Codes recherchés, pour que la tuile sache quelle ligne mettre en avant.
  //
  // ⚠️ Un `Set` MÉMOÏSÉ et non un tableau reconstruit à chaque rendu : c'est une
  // prop de `ArtTile`, qui est mémoïsée. Une nouvelle référence à chaque passage
  // casserait le `memo` des 60 tuiles de la page à chaque frappe dans un seuil.
  const cherches = useMemo(() => new Set(actifs.map((c) => c.code)), [actifs]);
  // Mesure affichée : le réglage GLOBAL de l'application (menu ⚙), partagé avec
  // les runes. Pas de sélecteur répété dans la page.
  const metric = useRuneMetric();
  // Sens du tri — même axe et même bouton que la liste de runes (voir lib/tri.ts).
  const [sens, setSens] = useStickyState<SensTri>('artefacts.sens', SENS_PAR_DEFAUT);
  const [page, setPage] = useState(0);

  function toggleRarity(v: number) {
    const next = new Set(rarities);
    next.has(v) ? next.delete(v) : next.add(v);
    setRarities(next);
    setPage(0);
  }

  // Le score et l'efficience sont calculés UNE fois par artéfact, ici : les
  // tuiles les affichent et le tri s'en sert, les recalculer à chaque rendu
  // referait 2 000 passages à chaque changement de page.
  const rows = useMemo(
    () =>
      artifacts.map(
        (art, id): ArtRow => ({
          art,
          id,
          score: artifactScore(art),
          eff: artifactEfficiency(art),
        })
      ),
    [artifacts]
  );

  // ⚠️ Une valeur **hors de la catégorie choisie ne filtre pas**. Sur
  // « Attribut », un archétype resté sélectionné viderait la liste sans qu'on
  // voie pourquoi ; sa pastille est grisée, et elle est ignorée pour de bon.
  const elementActif = kind === 'archetype' ? '' : element;
  const archetypeActif = kind === 'element' ? '' : archetype;

  const filtered = useMemo(() => {
    const gardees = rows.filter(({ art }) => {
      if (kind !== 'all' && art.kind !== kind) return false;
      if (elementActif && art.element !== elementActif) return false;
      if (archetypeActif && art.archetype !== archetypeActif) return false;
      if (!rarities.has(art.rarity)) return false;
      if (main && art.main.code !== Number(main)) return false;
      // ⚠️ ET, pas OU : on cherche l'artéfact qui porte **toutes** les
      // propriétés demandées, chacune au-dessus de son seuil. Un OU renverrait
      // des centaines de pièces dès le deuxième critère.
      // ⚠️ `max` absent = pas de plafond, ce qui n'est PAS « au plus zéro ».
      for (const c of actifs) {
        const ligne = art.subs.find((s) => s.code === c.code);
        if (!ligne || ligne.value < c.min) return false;
        if (c.max != null && ligne.value > c.max) return false;
      }
      return true;
    });

    // ⚠️ Le tri suit l'ORDRE DES CRITÈRES : le premier classe, le deuxième
    // départage, etc. C'est tout l'intérêt de la grille — « mes meilleurs vol
    // de vie, et à vol de vie égal les meilleurs dégâts additionnels ».
    // Sans critère, on retombe sur la valeur de l'artéfact (score/efficience).
    const valeurDe = (r: ArtRow, code: number) =>
      r.art.subs.find((s) => s.code === code)?.value ?? -Infinity;

    // ⚠️ Le SENS s'applique à toute la cascade, critères ET départages : demander
    // « les moins bons » et voir le premier critère s'inverser sans les suivants
    // donnerait un classement que personne ne saurait relire.
    // ⚠️ Aucun cas d'absence à protéger ici, contrairement aux runes : le filtre
    // a déjà écarté les artéfacts qui ne portent pas les propriétés cherchées.
    const signe = signeTri(sens);
    return [...gardees].sort((a, b) => {
      for (const c of actifs) {
        const d = valeurDe(b, c.code) - valeurDe(a, c.code);
        if (d) return signe * d;
      }
      return signe * (b.score - a.score || b.art.rarity - a.art.rarity || b.art.level - a.art.level);
    });
  }, [rows, kind, elementActif, archetypeActif, rarities, main, actifs, sens]);

  // Propriétés proposables : celles **réellement portées** par un artéfact de
  // l'inventaire, restreintes à la catégorie choisie et privées de celles déjà
  // posées ailleurs dans la grille.
  //
  // ⚠️ Ordonnées **comme dans le jeu** (`artifactSubOrder`), pas par ordre
  // alphabétique ni par code : c'est la séquence que le joueur connaît de sa
  // recherche détaillée.
  // ⚠️ `artifactSubName` et non `artifactSubLabel` : dans un filtre, le « +X% »
  // du libellé complet n'apporte rien et allonge chaque ligne — c'est le seuil
  // à côté qui porte la valeur.
  const dispoSubs = useMemo(() => {
    const presentes = new Set<number>();
    for (const { art } of rows) {
      if (kind !== 'all' && art.kind !== kind) continue;
      for (const s of art.subs) presentes.add(s.code);
    }
    const poses = new Set(criteres.filter((c) => c.code > 0).map((c) => c.code));
    return [...presentes]
      .filter((c) => !poses.has(c))
      .sort((a, b) => artifactSubOrder(a) - artifactSubOrder(b))
      .map((code) => ({ code, label: artifactSubName(code, jeu) }));
  }, [rows, kind, criteres, jeu]);

  // Composition de la liste affichée, pour le rappel d'en-tête sur « Tous ».
  const repartition = useMemo(
    () => ({
      element: filtered.filter((r) => r.art.kind === 'element').length,
      archetype: filtered.filter((r) => r.art.kind === 'archetype').length,
    }),
    [filtered]
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE));
  const safePage = Math.min(page, pageCount - 1);
  const shown = filtered.slice(safePage * PAGE, safePage * PAGE + PAGE);

  // Aucun filtre posé : toutes les catégories, aucune valeur choisie, toutes
  // les raretés, toutes les stats principales. (Les propriétés recherchées ne
  // comptent pas : elles trient autant qu'elles filtrent.)
  const filtresParDefaut =
    kind === 'all' && !element && !archetype && RARITY_ORDER.every((r) => rarities.has(r)) && main === '';

  // Les filtres, rendus une seule fois et posés à DEUX endroits selon la
  // largeur. Deux copies auraient divergé au premier filtre ajouté.
  const filtres = (
    <>
        {/* Application de bureau : « Mon compte » en direct, en tête. */}
        <InterrupteurDirect className="self-start lg:self-auto" />

        {/* Catégorie + sous-filtre.
            ⚠️ L'intitulé de la rangée est « Catégorie » et non « Type » : les
            deux sortes d'artéfacts s'appellent **Attribut** et **Type** dans le
            jeu, un en-tête « Type » au-dessus d'un bouton « Type » se lirait
            comme un doublon. */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-[86px] flex-none label lg:w-auto">
            {a.categorie}
          </span>
          {/* ⚠️ Un contrôle **à cran** (`Segmented`) et non trois pastilles :
              les trois choix s'excluent, alors que des pastilles séparées se
              lisent comme des filtres cumulables — comme les chips de valeur
              juste à côté, qui elles le sont.
              Les libellés viennent d'`ARTIFACT_KINDS` : les noms du JEU,
              « Attribut » et « Type ». */}
          <Segmented
            value={kind}
            onChange={(k) => {
              setKind(k);
              setElement('');
              setArchetype('');
              // ⚠️ Les critères portant une propriété qui n'existe pas sur la
              // nouvelle catégorie sont vidés : gardés, ils videraient la liste
              // sans qu'on voie pourquoi (« Dégâts sur le Feu » sur des
              // artéfacts de type ne peut jamais être satisfait). La case reste
              // en place, seul son contenu part — l'ordre de tri des autres
              // critères est ainsi préservé.
              if (k !== 'all') {
                setCriteres((cur) =>
                  cur.map((c) =>
                    c.code > 0 && !artifactSubKinds(c.code).includes(k) ? { code: 0, min: 0 } : c
                  )
                );
              }
              setPage(0);
            }}
            options={[
              { key: 'all' as const, label: a.tous },
              ...sortesArtefact(textes),
            ]}
          />
        </div>

        {/* ⚠️ **Une rangée par axe**, chacune avec son intitulé, comme la
            rareté juste en dessous. Tout sur une seule ligne, les neuf pastilles
            et le contrôle de catégorie passaient à la ligne au hasard de la
            largeur : on ne voyait plus où finissait un filtre et où commençait
            le suivant. */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-[86px] flex-none label lg:w-auto">
            {a.attribut}
          </span>

          {/* Chips de valeur : **icône du jeu + libellé**. On reconnaît un
              attribut ou un archétype à son symbole ; le texte seul obligeait à
              lire.
              ⚠️ Les attributs reprennent **exactement** les chips d'élément de
              la box (mêmes classes, même `ELEMENT_FILTER_STYLES`, même taille
              d'icône) : filtrer par élément doit se présenter pareil d'un écran
              à l'autre.

              ⚠️ **Les neuf pastilles sont TOUJOURS là.** Celles qui ne
              s'appliquent pas à la catégorie choisie sont **grisées**, jamais
              retirées : des boutons qui disparaissent réorganisent la barre sous
              le curseur, on perd des yeux ce qu'on visait, et rien ne dit
              pourquoi ils sont partis. Grisées, elles montrent ce qui existe et
              ce qu'il faudrait changer pour y accéder.

              Choisir une valeur ne **bascule pas** la catégorie : on se
              retrouvait sur « Attribut » sans l'avoir demandé, et retirer la
              valeur laissait ce cran posé — un filtre restait actif après qu'on
              ait tout désélectionné. */}
          {ELEMENTS.map((e) => {
            const active = elementActif === e.key;
            const hs = kind === 'archetype'; // hors sujet dans cette catégorie
            return (
              <button
                key={e.key}
                data-active={active}
                disabled={hs}
                title={hs ? a.changerPourAttribut : undefined}
                onClick={() => {
                  setElement((cur) => (cur === e.key ? '' : e.key));
                  setArchetype(''); // les deux axes s'excluent
                  setPage(0);
                }}
                className={`flex items-center gap-1.5 rounded-full border bg-panel px-3 py-1 text-xs font-semibold
                  transition select-none ${ELEMENT_FILTER_STYLES[e.key]}
                  ${hs ? 'opacity-25 cursor-not-allowed' : active ? '' : 'opacity-70 hoverable:opacity-100'}`}
              >
                <ElementIcon element={e.key} size={15} />
                {nomElement(jeu, e.key)}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="w-[86px] flex-none label lg:w-auto">
            {a.type}
          </span>
          {/* ⚠️ Les types restent **neutres**, sans couleur propre. Les quatre
              archétypes n'ont pas de code couleur dans le jeu : en inventer un
              donnerait à croire qu'il veut dire quelque chose. L'icône suffit à
              les distinguer, et la surbrillance dit lequel est posé. */}
          {ARCHETYPES.map((a) => {
            const active = archetypeActif === a.key;
            const hs = kind === 'element';
            return (
              <button
                key={a.key}
                disabled={hs}
                title={hs ? textes.artefactsCompte.changerPourType : undefined}
                onClick={() => {
                  setArchetype((cur) => (cur === a.key ? '' : a.key));
                  setElement(''); // les deux axes s'excluent
                  setPage(0);
                }}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold
                  transition select-none ${
                    // ⚠️ La BORDURE seule (voir docs/03-developpeur/interface/), et non
                    // un aplat : ces chips portent une icône de type, qu'un
                    // fond teinté vient concurrencer. L'outline entoure la
                    // pastille sans passer derrière le glyphe.
                    active
                      ? 'bg-panel border-accent text-ink'
                      : 'bg-panel border-border text-ink-dim hoverable:text-ink hoverable:border-accent'
                  } ${hs ? 'opacity-25 cursor-not-allowed' : ''}`}
              >
                <ArtifactGlyph name={a.key} size={15} />
                {nomArchetype(jeu, a.key)}
              </button>
            );
          })}
        </div>

        {/* Rareté */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-[86px] flex-none label lg:w-auto">{a.rarete}</span>
          {RARITY_ORDER.map((r) => {
            const meta = RARITY_META[r];
            const active = rarities.has(r);
            return (
              <button
                key={r}
                onClick={() => toggleRarity(r)}
                // ⚠️ Même typographie que les autres chips de la page
                // (`font-semibold`, casse normale). Le gras majuscule espacé
                // qu'elles portaient venait de la bannière du jeu : isolé dans
                // une rangée de filtres, il se lisait comme un autre composant
                // collé là. La rareté garde en revanche ses couleurs, qui elles
                // portent une information.
                // ⚠️ Deux couleurs de rareté, deux usages (voir RARITY_META) :
                //   - ACTIF : `meta.bg` + `meta.color` — la bannière du jeu,
                //     dont le fond sombre est fait pour cette couleur vive ;
                //   - INACTIF : un fond de PANNEAU et `meta.ink`, la variante
                //     qui suit le thème. Sans fond, `meta.color` était illisible
                //     en thème clair (#7cf0a6 sur blanc), et la bordure était
                //     codée en dur (#2b3055) donc invisible elle aussi.
                className={`flex items-center rounded-full border px-3 py-1 text-xs font-semibold
                            transition select-none ${active ? '' : 'bg-panel2 hoverable:brightness-110'}`}
                style={
                  active
                    ? { background: meta.bg, color: meta.color, borderColor: meta.color }
                    : { borderColor: 'rgb(var(--border))', color: meta.ink }
                }
              >
                {nomGrade(jeu, r)}
              </button>
            );
          })}
        </div>

        {/* Stat principale — Toutes · PV · ATQ · DEF.
            ⚠️ Un contrôle **à cran** (`Segmented`) et non des pastilles : on
            n'en choisit **qu'une à la fois**. Des pastilles séparées se lisent
            comme cumulables — c'est justement ce que sont la rareté et les
            propriétés du dessous. Même raisonnement que la rangée Catégorie,
            et même composant.
            ⚠️ « Toutes » est une OPTION, pas l'absence de sélection : le cadre
            montre toujours quel cran est posé, là où trois boutons tous éteints
            ne diraient pas si le filtre est inactif ou juste vide.
            Les libellés viennent d'`ARTIFACT_MAIN` : ceux du jeu. */}
        <div className="flex flex-wrap items-center gap-2">
          {/* ⚠️ Sur DEUX lignes, et non abrégé en « Stat princ. » : en 11 px
              capitales espacées, « STAT PRINCIPALE » dépasse les 86 px de la
              colonne d'intitulés. L'abréger trahirait le nom du jeu, l'élargir
              décalerait les cinq autres rangées — le repli tient dans la
              hauteur déjà occupée par le contrôle. */}
          <span className="w-[86px] flex-none label lg:w-auto leading-tight">{a.statPrincipale}</span>
          <Segmented
            value={main}
            onChange={(v) => {
              setMain(v);
              setPage(0);
            }}
            options={[
              { key: '', label: a.toutes },
              ...MAIN_ORDER.map((code) => ({
                key: String(code),
                label: jeu.stats[ARTIFACT_MAIN[code].stat],
              })),
            ]}
          />
        </div>

        {/* Propriété secondaire — la barre du JEU : cases de rappel et
            recherche détaillée en modale. Identique aux runes.
            ⚠️ Les cases sont ORDONNÉES : la 1ʳᵉ trie la liste, la 2ᵉ départage
            les ex æquo, etc. La position porte du sens (voir `Critere`). */}
        <div className="flex flex-wrap items-start gap-2 lg:min-w-[440px] lg:flex-1">
          <span className="w-[86px] flex-none label lg:w-auto mt-1">{textes.listeRunes.propriete}</span>
          <div className="min-w-0 flex-1 max-w-[520px]">
            <SubSearchBar
              options={dispoSubs}
              criteres={criteres}
              max={MAX_ARTIFACT_SUBS}
              nomDe={(code) => artifactSubName(code, jeu)}
              // Plus large que pour les runes : « Dgts supp. en prop. de ATQ »
              // ne tient pas dans 380 px à côté de ses deux bornes.
              largeurModale="max-w-[520px]"
              onChange={(c) => {
                setCriteres(c);
                setPage(0);
              }}
            />
            {/* Ce que les numéros veulent dire. Sans ce rappel, « 1 » et « 2 »
                passent pour des emplacements d'artéfact. */}
            {actifs.length > 1 && (
              <p className="mt-1 text-micro text-ink-dim">
                <b className="font-mono text-accent">1</b> {a.trieLaListe}{' '}
                <b className="font-mono text-accent">2</b> {a.departage}
              </p>
            )}
          </div>
        </div>

        {/* « Effacer les filtres » — le même bouton que
            les runes. ⚠️ Il ne touche PAS aux propriétés recherchées : elles
            servent aussi à TRIER, les vider changerait l'ordre de la liste.
            Toujours affiché, DÉSACTIVÉ quand rien n'est filtré. */}
        <Bouton
          onClick={() => {
            setKind('all');
            setElement('');
            setArchetype('');
            setRarities(new Set(RARITY_ORDER));
            setMain('');
            setPage(0);
          }}
          disabled={filtresParDefaut}
          title={
            filtresParDefaut ? textes.boxCompte.aucunFiltre : a.effacerAide
          }
          fond="vide"
          trait="aucun"
          taille="sm"
          libelle={textes.boxCompte.effacerFiltres}
          className="self-start lg:h-8 lg:self-auto"
        />
    </>
  );

  return (
    <div>
      {/* ⚠️ **En-tête à la SOURIS** (même gabarit
          que la Liste des runes) : le titre de la vue et le nombre d'artéfacts
          de l'INVENTAIRE ; le compte FILTRÉ reste au-dessus des tuiles. */}
      <div className="mb-3 hidden items-center gap-2.5 lg:flex">
        <h1 className="font-display text-xl tracking-wide text-ink">{textes.listeRunes.titre}</h1>
        <span className="rounded-full border border-border-soft bg-panel2 px-2 py-0.5 font-mono text-micro text-ink-dim">
          {a.compte(formatNombre(artifacts.length, langue), artifacts.length)}
        </span>
      </div>

      {/* ⚠️ Cinq rangées de filtres — catégorie, sous-filtre, stat principale,
          propriétés — qui remplissaient un écran de téléphone avant le premier
          artéfact. Sous `lg` elles descendent dans le panneau « Options ».
          ⚠️ À la SOURIS, comme pour les runes : les
          rangées se suivent SUR LA LIGNE, intitulé collé à ses choix, au lieu
          d'une colonne de six — tout reste visible, rien ne passe en menu. */}
      <div className="hidden gap-3 mb-4 lg:flex lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-6 lg:gap-y-3">
        {filtres}
      </div>

      <MobileSheet ouvert={menuOuvert} onFermer={onFermerMenu} titre={a.filtrer}>
        <div className="flex flex-col gap-3">{filtres}</div>
      </MobileSheet>

      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <p className="font-mono text-xs text-ink-dim">
          {a.compte(String(filtered.length), filtered.length)}
          {filtered.length !== artifacts.length && a.sur(artifacts.length)}
          {/* ⚠️ Sur « Tous », la liste mêle DEUX inventaires distincts qu'on ne
              monte pas sur les mêmes monstres. Le rappel de composition évite
              de lire un classement commun comme un seul stock — et dit quoi
              filtrer pour ne voir que l'un des deux. */}
          {kind === 'all' && repartition.element > 0 && repartition.archetype > 0 && (
            <span className="ml-1 opacity-70">
              {a.repartition(repartition.element, repartition.archetype)}
            </span>
          )}
          {/* Rappel du filtre actif : sans lui, une liste courte ou vide passe
              pour une absence d'artéfacts plutôt que pour une sélection
              exigeante. Même règle que le compteur de l'Optimisation. */}
          {actifs.length > 0 && (
            <span className="ml-1 opacity-70">
              {a.triesSur(actifs.length)}
            </span>
          )}
        </p>
        {/* ⚠️ **Le sens du tri vit ICI, pas dans le panneau de filtres** : cette
            liste n'a pas de « Trier par » — son classement vient de la grille de
            propriétés, et à défaut du score. Le bouton se pose donc à côté du
            compte et de la pagination, les deux autres réglages de PRÉSENTATION
            de la liste, et reste visible aux deux formats. */}
        <div className="flex items-center gap-2 ml-auto">
          <BoutonSensTri
            sens={sens}
            onChange={(v) => {
              setSens(v);
              setPage(0);
            }}
          />
          <Pager page={safePage} pageCount={pageCount} onChange={setPage} />
        </div>
      </div>

      {/* ⚠️ Tuiles plus larges que celles des runes (150px) : elles portent les
          4 substats en clair, et l'en-tête aligne cadre + stat principale +
          bannière de rareté sur une seule ligne. En dessous de 240px, la stat
          principale se fait tronquer par la bannière. */}
      {filtered.length === 0 && (
        <p className="rounded-xl border border-border bg-panel px-4 py-6 text-center text-sm text-ink-dim">
          {actifs.length > 0 ? a.aucunMinimum(actifs.length) : a.aucun}
        </p>
      )}

      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-2 items-start">
        {shown.map((row) => (
          <ArtTile
            key={row.id}
            art={row.art}
            score={row.score}
            eff={row.eff}
            metric={metric}
            cherches={cherches}
          />
        ))}
      </div>

      {pageCount > 1 && (
        <div className="mt-4 flex justify-center">
          <Pager page={safePage} pageCount={pageCount} onChange={setPage} />
        </div>
      )}
    </div>
  );
}

// Tuile d'artéfact — **tout est visible d'emblée**, sans clic.
//
// ⚠️ Il y avait un popover de détail au clic (comme les runes). Il a été retiré :
// une fois les 4 substats et leurs procs posés sur la tuile, il ne montrait plus
// que la rareté et le type, que la bannière porte déjà. Un clic pour rien sur
// 2 000 tuiles, et un état « ouvert » à gérer en plus.
export const ArtTile = memo(function ArtTile({
  art,
  score,
  eff,
  metric,
  cherches,
  apres,
  pied,
  etiquetteRoll,
}: {
  art: ArtifactDetail;
  // Passés en props plutôt que recalculés : ils le sont déjà une fois pour
  // toutes dans `rows`, et la tuile est mémoïsée.
  score: number;
  eff: number;
  metric: RuneMetric;
  // Codes des propriétés RECHERCHÉES, mis en avant sur la ligne (voir plus bas).
  cherches: Set<number>;
  // Le Tri : au bout de chaque ligne (dans l'ordre de `art.subs`) et au pied de la tuile.
  apres?: ReactNode[];
  pied?: ReactNode;
  etiquetteRoll?: string;
}) {
  const jeu = useTraduction().jeu;
  const grade = art.rarity in RARITY_META ? art.rarity : 1;
  const meta = RARITY_META[grade];

  return (
    <div className="rounded-lg border border-border bg-panel">
      <div className="flex flex-col gap-1.5 p-2">
        {/* En-tête façon fiche du JEU, sur UNE ligne : le cadre, la stat
            principale à côté, et à droite la colonne rareté + valeur. */}
        <div className="flex w-full items-start gap-2.5">
          <ArtifactFrameIcon artifact={art} size={46} />
          <div className="min-w-0 flex-1 self-center">
            <div className="text-sm font-bold text-ink leading-tight truncate">
              {formatArtifactMain(art.main, jeu)}
            </div>
          </div>
          <div className="flex flex-none flex-col items-end gap-1">
            {/* Ici `meta.color` (et non `meta.ink`) : c'est bien la BANNIÈRE du
                jeu, avec son fond sombre dédié — le cas pour lequel la couleur
                vive est faite. Voir RARITY_META. */}
            <span
              className="rounded px-1.5 py-px text-micro font-bold uppercase tracking-wide leading-tight"
              style={{ background: meta.bg, color: meta.color }}
            >
              {nomGrade(jeu, grade)}
            </span>
            {/* La mesure affichée suit le menu ⚙, comme pour les runes. */}
            <span className="flex items-center gap-1 rounded bg-panel2 px-1.5 py-px font-mono text-micro leading-tight tabular-nums text-ink">
              <img
                src={`${import.meta.env.BASE_URL}icons/artifact.png`}
                alt=""
                width={11}
                height={11}
                draggable={false}
                className="opacity-90"
              />
              <b>{metric === 'eff' ? `${eff.toFixed(1)}%` : score}</b>
            </span>
          </div>
        </div>

        {/* ⚠️ Les substats sont sur la TUILE, pas seulement dans le détail :
            c'est ce qu'on cherche en parcourant l'inventaire (« qui porte du
            vol de vie ? »), et l'ouvrir un par un pour le savoir rendait la
            liste inutilisable. Le popover garde le rendu complet (rareté,
            type, substat modifié). */}
        <div className="w-full space-y-[3px] border-t border-border/40 pt-1.5">
          {/* ⚠️ Rendu PARTAGÉ avec le bloc « Meilleurs artéfacts pour ce
              build » de l'Optimizer — voir `ArtifactSubLigne.tsx`. Celui-ci en
              avait écrit un second, aplati sur une ligne à coups de « · », avec
              son propre formatage : deux rendus de la même donnée, dont un seul
              ressemblait au jeu. */}
          {art.subs.map((s, j) => (
            <ArtifactSubLigne key={j} sub={s} vise={cherches.has(s.code)} suffixe={apres?.[j]} etiquetteRoll={etiquetteRoll} />
          ))}
        </div>
        {pied}
      </div>
    </div>
  );
});
