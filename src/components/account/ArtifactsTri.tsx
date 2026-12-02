// Mon compte › Artéfacts › Tri : garder, regarder, vendre (docs/02-app/compte/feat-tri-artefacts.md).
// ⚠️ Rien n'est calculé ici : tout vient de lib/triArtefacts.ts.

import { useMemo, useState } from 'react';
import type { ArtifactDetail } from '../../types';
import { ligneContredite, PENALITE_PRINCIPALE, trierArtefacts, type ArtefactJuge, type ArtefactsUtilises, type Cible, type MonstreJouable, type Profondeur, type Raison, type Verdict } from '../../lib/triArtefacts';
import { ARTIFACT_MAIN, artifactSubName, splitArtifactSub } from '../../lib/effects';
import { artifactEfficiency } from '../../lib/artifacts';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { useStickyState } from '../../hooks/useStickyState';
import { useRuneMetric } from '../../hooks/useRuneMetric';
import { formatNombre } from '../../i18n/format';
import { nomArchetype, nomElement } from '../../i18n/jeu';
import Segmented from '../../ui/Segmented';
import { ArtTile } from './ArtifactsList';
import { CARTE_CHIFFRES_DOIGT, Kpi } from './SummaryBits';
import Pager from './Pager';

const PAGE = 60;
const AUCUN_CHERCHE = new Set<number>();
const VERDICTS: Verdict[] = ['vendre', 'voir', 'garder'];
const PROFONDEURS: Profondeur[] = ['serree', 'normale', 'large'];
const TON: Record<Verdict, string> = { garder: 'rgb(var(--good))', voir: 'rgb(var(--warn))', vendre: 'rgb(var(--bad))' };
const PASTILLE: Record<Verdict, string> = { garder: 'bg-good-soft text-good', voir: 'bg-warn-soft text-warn', vendre: 'bg-bad-soft text-bad' };

// L'ordre de lecture : ce qu'on vend, du plus faible ; ce qu'on regarde, les pièces utilisées que le
// tri jetterait d'abord, puis du moins cohérent ; ce qu'on garde, du meilleur.
const porte = (j: ArtefactJuge) => (j.raisons[0].type === 'utilise' ? 0 : 1);
const ORDRE: Record<Verdict, (a: ArtefactJuge, b: ArtefactJuge) => number> = {
  vendre: (a, b) => a.coherence - b.coherence || a.score - b.score,
  voir: (a, b) => porte(a) - porte(b) || a.coherence - b.coherence || a.score - b.score,
  garder: (a, b) => b.score - a.score,
};

const AUCUN_UTILISE: ArtefactsUtilises = {};

// `utilises` : les artéfacts portés ou d'un preset RTA — jamais à vendre.
export default function ArtifactsTri({ artifacts, monsters, utilises = AUCUN_UTILISE }: { artifacts: ArtifactDetail[]; monsters: readonly MonstreJouable[]; utilises?: ArtefactsUtilises }) {
  const textes = useTraduction();
  const t = textes.triArtefacts;
  const langue = useLangue();
  const metric = useRuneMetric();
  const [profondeur, setProfondeur] = useStickyState<Profondeur>('artefacts.tri.profondeur', 'normale');
  const [verdict, setVerdict] = useStickyState<Verdict>('artefacts.tri.verdict', 'vendre');
  const [page, setPage] = useState(0);
  const tri = useMemo(() => trierArtefacts(artifacts, monsters, { profondeur }, utilises), [artifacts, monsters, profondeur, utilises]);
  const liste = useMemo(() => tri.juges.filter((j) => j.verdict === verdict).sort(ORDRE[verdict]), [tri, verdict]);

  if (artifacts.length === 0) {
    return <p className="rounded-xl border border-border bg-panel px-4 py-6 text-center text-sm text-ink-dim">{textes.artefactsCompte.aucunInventaire}</p>;
  }
  const nombre = (n: number) => formatNombre(n, langue);
  const pages = Math.max(1, Math.ceil(liste.length / PAGE));
  const pageBornee = Math.min(page, pages - 1);
  const choisir = <T,>(fixer: (v: T) => void) => (v: T) => {
    fixer(v);
    setPage(0);
  };

  return (
    <div className="flex flex-col gap-4" data-tri-artefacts>
      <div className="hidden items-center gap-2.5 lg:flex">
        <h1 className="font-display text-xl tracking-wide text-ink">{t.titre}</h1>
        <span className="rounded-full border border-border-soft bg-panel2 px-2 py-0.5 font-mono text-micro text-ink-dim">
          {textes.artefactsCompte.compte(nombre(artifacts.length), artifacts.length)}
        </span>
      </div>

      <div className={`grid grid-cols-3 gap-2 lg:flex lg:gap-0 lg:overflow-hidden lg:rounded-xl lg:border lg:border-border-soft lg:bg-panel ${CARTE_CHIFFRES_DOIGT}`}>
        {VERDICTS.map((v, i) => (
          <Kpi key={v} label={t.verdicts[v]} value={nombre(tri.compte[v])} sub={t.partDuStock(Math.round((100 * tri.compte[v]) / artifacts.length))} tone={TON[v]} bandeau premier={i === 0} />
        ))}
      </div>

      <div className="flex flex-col gap-2 rounded-xl border border-border bg-panel p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-sm font-semibold text-ink">{t.profondeur}</span>
          <Segmented<Profondeur> value={profondeur} onChange={choisir(setProfondeur)} options={PROFONDEURS.map((p) => ({ key: p, label: t.profondeurs[p], hint: t.profondeursAide[p] }))} />
        </div>
        <p className="text-xs text-ink-dim">{t.explication}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented<Verdict> size="md" value={verdict} onChange={choisir(setVerdict)} options={VERDICTS.map((v) => ({ key: v, label: `${t.verdicts[v]} · ${nombre(tri.compte[v])}` }))} />
        {pages > 1 && <Pager page={pageBornee} pageCount={pages} onChange={setPage} />}
      </div>

      {liste.length === 0 ? (
        <p className="rounded-xl border border-border bg-panel px-4 py-6 text-center text-sm text-ink-dim">{t.aucun[verdict]}</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] items-start gap-2">
          {liste.slice(pageBornee * PAGE, pageBornee * PAGE + PAGE).map((j) => (
            <div key={j.art.id} data-verdict={j.verdict}>
              <ArtTile
                art={j.art}
                score={j.score}
                eff={artifactEfficiency(j.art)}
                metric={metric}
                cherches={AUCUN_CHERCHE}
                apres={j.art.subs.map((_, i) => <RangDeLigne key={i} juge={j} index={i} />)}
                pied={<RaisonDuTri juge={j} />}
              />
            </div>
          ))}
        </div>
      )}
      {pages > 1 && (
        <div className="flex justify-center">
          <Pager page={pageBornee} pageCount={pages} onChange={setPage} />
        </div>
      )}
    </div>
  );
}

// Le verdict, sa raison en une phrase, et la cohérence, au pied de la tuile.
function RaisonDuTri({ juge }: { juge: ArtefactJuge }) {
  const textes = useTraduction();
  const t = textes.triArtefacts;
  const jeu = textes.jeu;
  const propriete = (code: number) => artifactSubName(code, jeu);
  const valeur = (code: number, v: number) => splitArtifactSub({ code, value: v }, jeu).valeur || String(v);
  const cible = (c: Cible) => (['water', 'fire', 'wind', 'light', 'dark'].includes(c) ? nomElement(jeu, c) : nomArchetype(jeu, c));
  const phrase = (r: Raison): string => {
    switch (r.type) {
      case 'intangible': return t.raisons.intangible;
      case 'quad': return t.raisons.quad(propriete(r.code));
      case 'echelle': return t.raisons.echelle(r.rang, r.sur, propriete(r.code), `${cible(r.cible)}, ${jeu.stats[ARTIFACT_MAIN[r.principale].stat]}`, valeur(r.code, r.seuil));
      case 'meilleurDuCompte': return t.raisons.meilleurDuCompte(r.rang, propriete(r.code));
      case 'multi': return t.raisons.multi(r.codes.length, r.battuPar);
      case 'battu': return t.raisons.battu(r.battuPar);
      case 'lignePrincipale': return t.raisons.lignePrincipale(propriete(r.ligne.code), valeur(r.ligne.code, r.ligne.valeur), r.ligne.procs, r.ligne.rang, r.ligne.sur, r.garder, r.seuil === null ? null : valeur(r.ligne.code, r.seuil));
      case 'peuCoherent': return t.raisons.peuCoherent(Math.round(r.coherence), Math.round(r.mediane));
      case 'coherent': return t.raisons.coherent(r.lignes, t.roles[r.role]);
      case 'utilise': return t.raisons.utilise[r.ou](phrase(r.raison));
      case 'exAequo': return t.raisons.exAequo(r.nb, propriete(r.code), valeur(r.code, r.valeur));
    }
  };
  const [premiere, ...autres] = juge.raisons;
  return (
    <div className="border-t border-border/40 pt-1.5 text-micro leading-snug" data-raison={premiere.type}>
      <div className="flex items-center gap-1.5">
        <span className={`rounded px-1.5 py-px font-semibold ${PASTILLE[juge.verdict]}`}>{t.verdicts[juge.verdict]}</span>
        <span className="ml-auto truncate font-mono tabular-nums text-ink-dim" title={t.coherenceAide}>{t.coherence(Math.round(juge.coherence), t.roles[juge.role])}</span>
      </div>
      <p className="mt-1 text-ink">{phrase(premiere)}</p>
      {autres.length > 0 && <p className="text-ink-dim">{t.autresEchelles(autres.length)}</p>}
    </div>
  );
}

// Le rang d'une ligne, au bout de sa ligne : la plus montée en gras ; une ligne que la principale
// contredit le dit au survol (elle coûte des points de cohérence).
function RangDeLigne({ juge, index }: { juge: ArtefactJuge; index: number }) {
  const t = useTraduction().triArtefacts;
  const r = juge.rangs[index];
  if (!r) return null;
  const contredite = ligneContredite(juge.art, r.code);
  return (
    <span
      className={`ml-auto flex-none pl-1 font-mono tabular-nums ${r === juge.principale ? 'font-bold text-ink' : 'text-ink-dim'}`}
      title={contredite ? `${t.rangAide(r.rang, r.sur, r.procs)} · ${t.contredite(PENALITE_PRINCIPALE)}` : t.rangAide(r.rang, r.sur, r.procs)}
      data-rang={r.rang}
    >
      {t.rang(r.rang, r.sur)}
    </span>
  );
}
