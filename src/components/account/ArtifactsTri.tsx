// Mon compte › Artéfacts › Tri : vendre les artéfacts les moins utiles, d'un coup par les règles
// d'exclusion du jeu ou pièce par pièce (docs/02-app/compte/feat-tri-artefacts.md).
// ⚠️ Rien n'est calculé ici : tout vient de lib/triArtefacts.ts.

import { useMemo, useState, type ReactNode } from 'react';
import type { ArtifactDetail } from '../../types';
import { aRetirer, cibleDe, filtreDeVente, trierArtefacts, type ArtefactsUtilises, type Cible, type PieceJugee, type RegleExclusion, type Tri } from '../../lib/triArtefacts';
import { ARTIFACT_MAIN, artifactSubName, splitArtifactSub } from '../../lib/effects';
import { artifactEfficiency, artifactScore } from '../../lib/artifacts';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { useStickyState } from '../../hooks/useStickyState';
import { useRuneMetric } from '../../hooks/useRuneMetric';
import { formatNombre } from '../../i18n/format';
import { nomArchetype, nomElement } from '../../i18n/jeu';
import { NumberField, Segmented } from '../../ui';
import { ArtTile } from './ArtifactsList';
import { Panel } from './SummaryBits';
import Pager from './Pager';

type Vue = 'filtre' | 'liste';
const VUES: Vue[] = ['filtre', 'liste'];
const PAGE = 60;
const PLACES = 100;
const AUCUN_CHERCHE = new Set<number>();
const AUCUN_UTILISE: ArtefactsUtilises = {};
const GRILLE = 'grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] items-start gap-2';

// `utilises.rta` absent : les presets RTA n'ont pas été lus (compte conservé avant ce champ).
export default function ArtifactsTri({ artifacts, utilises = AUCUN_UTILISE }: { artifacts: ArtifactDetail[]; utilises?: ArtefactsUtilises }) {
  const textes = useTraduction();
  const t = textes.triArtefacts;
  const langue = useLangue();
  const [demande, setDemande] = useStickyState('artefacts.tri.places', PLACES);
  const [vue, setVue] = useStickyState<Vue>('artefacts.tri.vue', 'filtre');
  const tri = useMemo(() => trierArtefacts(artifacts, utilises), [artifacts, utilises]);

  if (artifacts.length === 0) {
    return <p className="rounded-xl border border-border bg-panel px-4 py-6 text-center text-sm text-ink-dim">{textes.artefactsCompte.aucunInventaire}</p>;
  }
  const nombre = (n: number) => formatNombre(n, langue);
  const places = Math.min(demande, tri.vendables.length);

  return (
    <div className="flex flex-col gap-4" data-tri-artefacts>
      <div className="hidden items-center gap-2.5 lg:flex">
        <h1 className="font-display text-xl tracking-wide text-ink">{t.titre}</h1>
        <span className="rounded-full border border-border-soft bg-panel2 px-2 py-0.5 font-mono text-micro text-ink-dim">
          {textes.artefactsCompte.compte(nombre(artifacts.length), artifacts.length)}
        </span>
      </div>

      <div className="flex flex-col gap-2 rounded-xl border border-border bg-panel p-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-semibold text-ink">{t.places}</span>
            <NumberField value={places} onChange={(v) => v !== null && setDemande(v)} step={10} min={1} max={Math.max(1, tri.vendables.length)} ariaLabel={t.places} />
          </div>
          <Segmented<Vue> size="md" value={vue} onChange={setVue} options={VUES.map((v) => ({ key: v, label: t.vues[v] }))} />
        </div>
        <p className="text-xs text-ink-dim">{t.explication}</p>
        <p className="text-xs text-ink-dim">{t.horsTri(nombre(tri.portes), nombre(tri.presetsRanges.length), nombre(tri.intangiblesRanges.length))}</p>
        {!utilises.rta && <p className="text-xs text-warn">{t.presetsNonLus}</p>}
      </div>

      {tri.vendables.length === 0 ? (
        <p className="rounded-xl border border-border bg-panel px-4 py-6 text-center text-sm text-ink-dim">{t.aucunVendable}</p>
      ) : vue === 'filtre' ? (
        <VueFiltre tri={tri} places={places} />
      ) : (
        <VueListe pieces={tri.vendables.slice(0, places)} />
      )}
    </div>
  );
}

function VueListe({ pieces }: { pieces: PieceJugee[] }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(pieces.length / PAGE));
  const courante = Math.min(page, pages - 1);
  const pager = pages > 1 && (
    <div className="flex justify-center">
      <Pager page={courante} pageCount={pages} onChange={setPage} />
    </div>
  );
  return (
    <>
      {pager}
      <div className={GRILLE}>
        {pieces.slice(courante * PAGE, (courante + 1) * PAGE).map((j) => (
          <Tuile key={j.art.id} art={j.art} pied={<Raison piece={j} />} />
        ))}
      </div>
      {pager}
    </>
  );
}

function VueFiltre({ tri, places }: { tri: Tri; places: number }) {
  const t = useTraduction().triArtefacts;
  const langue = useLangue();
  const filtre = useMemo(() => filtreDeVente(tri.vendables, places), [tri, places]);
  const { presets, intangibles, utiles } = useMemo(() => aRetirer(tri, filtre, places), [tri, filtre, places]);
  if (filtre.regles.length === 0) {
    return <p className="rounded-xl border border-border bg-panel px-4 py-6 text-center text-sm text-ink-dim">{t.aucuneRegle}</p>;
  }
  const vendues = filtre.vendues.length;
  // Ce que le jeu sélectionne : les pièces à retirer en font partie.
  const selection = formatNombre(vendues + presets.length + intangibles.length, langue);
  return (
    <>
      <div className="flex flex-col gap-2 rounded-xl border border-border bg-panel p-4 text-sm text-ink">
        <ol className="list-decimal space-y-1 pl-5">
          {t.etapes.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ol>
        <p className="text-xs text-warn">{t.controle(selection)}</p>
        {vendues > places && <p className="text-xs text-ink-dim">{t.plusQueDemande(formatNombre(vendues, langue), formatNombre(places, langue))}</p>}
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(300px,100%),1fr))] items-start gap-2">
        {filtre.regles.map((r, i) => (
          <Regle key={i} regle={r} numero={i + 1} />
        ))}
      </div>

      <Panel title={t.aRetirer}>
        {presets.length + intangibles.length + utiles.length === 0 ? (
          <p className="text-xs text-ink-dim">{t.rienARetirer}</p>
        ) : (
          <>
            <p className="mb-3 text-xs text-ink-dim">{t.aRetirerAide}</p>
            <div className={GRILLE} data-a-retirer>
              {presets.map((a) => (
                <Tuile key={a.id} art={a} pied={<Pied>{t.preset}</Pied>} />
              ))}
              {intangibles.map((a) => (
                <Tuile key={a.id} art={a} pied={<Pied>{t.intangible}</Pied>} />
              ))}
              {utiles.map((j) => (
                <Tuile key={j.art.id} art={j.art} pied={<Raison piece={j} />} />
              ))}
            </div>
          </>
        )}
      </Panel>
    </>
  );
}

// Une règle à recopier : les attributs ou types, puis chaque propriété avec sa valeur minimale,
// écrite comme le jeu l'écrit.
function Regle({ regle, numero }: { regle: RegleExclusion; numero: number }) {
  const textes = useTraduction();
  const t = textes.triArtefacts;
  const nomCible = useNomCible();
  const attribut = regle.sorte === 'element';
  const toutes = regle.cibles.length === (attribut ? 5 : 4);
  return (
    <section className="rounded-xl border border-border bg-panel p-3" data-regle={numero}>
      <h3 className="label">{t.regle(numero)}</h3>
      <p className="mt-1 text-sm font-semibold text-ink">
        {toutes ? (attribut ? t.tousAttributs : t.tousTypes) : `${textes.artefactsCompte.sortes[regle.sorte]} : ${regle.cibles.map(nomCible).join(', ')}`}
      </p>
      <p className="mt-1 text-xs text-ink-dim">{t.minimums(regle.nombre, regle.lignes.length)}</p>
      <ul className="mt-1.5 space-y-1 text-xs text-ink">
        {regle.lignes.map((l) => {
          const { avant, valeur, apres } = splitArtifactSub({ code: l.code, value: l.minimum }, textes.jeu);
          return (
            <li key={l.code}>
              {avant}
              <b className="font-mono tabular-nums">{valeur}</b>
              {apres}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function useNomCible() {
  const jeu = useTraduction().jeu;
  return (c: Cible) => (c in jeu.archetypes ? nomArchetype(jeu, c) : nomElement(jeu, c));
}

function Tuile({ art, pied }: { art: ArtifactDetail; pied: ReactNode }) {
  const metric = useRuneMetric();
  return <ArtTile art={art} score={artifactScore(art)} eff={artifactEfficiency(art)} metric={metric} cherches={AUCUN_CHERCHE} pied={pied} />;
}

const Pied = ({ children }: { children: ReactNode }) => <p className="border-t border-border/40 pt-1.5 text-micro leading-snug text-ink">{children}</p>;

// Pourquoi cette pièce, en une phrase : son meilleur usage, et combien font mieux dans son groupe.
function Raison({ piece }: { piece: PieceJugee }) {
  const { triArtefacts: t, jeu } = useTraduction();
  const nomCible = useNomCible();
  if (!piece.usage) return <Pied>{t.sansUsage}</Pied>;
  const usage = 'theme' in piece.usage ? t.usages[piece.usage.theme] : artifactSubName(piece.usage.code, jeu);
  const groupe = `${nomCible(cibleDe(piece.art)!)}, ${jeu.stats[ARTIFACT_MAIN[piece.art.main.code].stat]}`;
  return <Pied>{t.raison(usage, piece.rang - 1, piece.sur, groupe)}</Pied>;
}
