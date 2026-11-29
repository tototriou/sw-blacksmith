import { useMemo } from 'react';
import { ArtifactDetail, ArtifactKind } from '../../types';
import {
  RARITY_META,
  ARTIFACT_MAIN,
  artifactSubLabel,
  artifactSubName,
} from '../../lib/effects';
import { artifactScore, artifactEfficiency, maxRolls, isFullStack } from '../../lib/artifacts';
import { useLangue, useTraduction } from '../../hooks/useLangue';
import { formatNombre } from '../../i18n/format';
import { nomGrade } from '../../i18n/jeu';
import { Kpi, Panel, pct, fmt, CARTE_CHIFFRES_DOIGT } from './SummaryBits';
import ArtifactsTop from './ArtifactsTop';
import InterrupteurDirect from './InterrupteurDirect';

interface Props {
  artifacts: ArtifactDetail[];
}

// Paliers d'efficience. Les seuils diffèrent de ceux des runes, et c'est voulu :
// mesurée sur 2 120 artéfacts, la médiane tombe vers 76 % et seuls 9 dépassent
// 100 %. Reprendre les paliers des runes (≥ 110 %…) aurait laissé les quatre
// premiers vides.
//
// ⚠️ Pas de teinte par palier ici, contrairement au résumé des runes : la
// couleur porte déjà l'**identité de la sorte** (Attribut / Type) dans ce
// tableau. Lui faire aussi encoder le palier — que le libellé et la longueur de
// barre disent déjà — brûlerait le seul canal disponible pour distinguer les
// deux inventaires.
// ⚠️ Pas de palier « ≥ 100 % » : le divisseur 1,6 place 100 % au-dessus du
// meilleur drop réel (97,9 % sur un inventaire de 2 120 artéfacts). La ligne
// serait vide chez tout le monde — un palier qu'on ne peut pas atteindre
// n'informe pas, il fait douter du calcul.
const EFF_BUCKETS: { min: number; label: string }[] = [
  { min: 90, label: '≥ 90 %' },
  { min: 80, label: '80 – 90 %' },
  { min: 70, label: '70 – 80 %' },
  { min: 60, label: '60 – 70 %' },
  { min: 50, label: '50 – 60 %' },
  { min: 0, label: '< 50 %' },
];

// Le top mis en avant, PAR SORTE : ~100 de chaque sorte, soit ce qu'un compte
// mûr porte réellement sur ses monstres joués (2 artéfacts par monstre).
const TOP_N = 100;

// ⚠️ Les deux sortes se lisent EN COLONNES, jamais en sections empilées. Un
// artéfact d'attribut et un de type ne portent pas les mêmes propriétés (codes
// 300-399 contre 400-499, aucun recouvrement) : il faut les distinguer. Mais
// répéter chaque panneau deux fois doublait la hauteur de la page, et le résumé
// doit tenir d'un coup d'œil — d'où deux colonnes dans le MÊME tableau.
// Le nom de chaque sorte : `artefactsCompte.sortes` du dictionnaire.
// `tone` colore le TEXTE de la sorte (libellé, chiffre), `aplat` ses barres :
// en clair, la couleur qui se lit en texte est trop foncée pour un aplat.
const KINDS: { key: ArtifactKind; tone: string; aplat: string }[] = [
  { key: 'element', tone: 'rgb(var(--pal-3))', aplat: 'rgb(var(--pal-3-aplat))' },
  { key: 'archetype', tone: 'rgb(var(--pal-4))', aplat: 'rgb(var(--pal-4-aplat))' },
];

const moyenne = (xs: number[]) => (xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : 0);

// Agrégats d'une sorte d'artéfact.
function analyse(arts: ArtifactDetail[]) {
  const effs: number[] = [];
  const scores: number[] = [];
  const buckets = EFF_BUCKETS.map(() => 0);
  const byRarity = new Map<number, number>();
  const byMain = new Map<number, number>();

  // Quad rolls, ventilés PAR PROPRIÉTÉ : sur quelles stats les tirages
  // parfaits sont-ils tombés.
  const byQuad = new Map<number, number>();
  let fullStack = 0;

  let maxed = 0;

  for (const a of arts) {
    const eff = artifactEfficiency(a);
    effs.push(eff);
    scores.push(artifactScore(a));

    const bi = EFF_BUCKETS.findIndex((b) => eff >= b.min);
    buckets[bi < 0 ? EFF_BUCKETS.length - 1 : bi] += 1;

    byRarity.set(a.rarity, (byRarity.get(a.rarity) ?? 0) + 1);

    byMain.set(a.main.code, (byMain.get(a.main.code) ?? 0) + 1);

    // ⚠️ Le quad roll suppose 4 rolls disponibles : il n'existe qu'en
    // LÉGENDAIRE. Un héroïque qui concentre ses 3 rolls n'en est pas un, et
    // le compter ici mélangerait deux tirages incomparables.
    if (isFullStack(a) && maxRolls(a.rarity) === 4) {
      fullStack += 1;
      const ligne = a.subs.find((sub) => (sub.rolls ?? 0) === 4);
      if (ligne) byQuad.set(ligne.code, (byQuad.get(ligne.code) ?? 0) + 1);
    }

    if (a.level >= 15) maxed += 1;
  }

  const total = arts.length;
  const sortedEff = [...effs].sort((x, y) => y - x);
  const sortedScore = [...scores].sort((x, y) => y - x);
  const topEff = sortedEff.slice(0, Math.min(TOP_N, total));

  return {
    total,
    maxed,
    topMean: moyenne(topEff),
    topN: topEff.length,
    topMedian: topEff.length ? topEff[Math.floor((topEff.length - 1) / 2)] : 0,
    bestEff: sortedEff[0] ?? 0,
    bestScore: sortedScore[0] ?? 0,
    scoreMean: moyenne(sortedScore.slice(0, Math.min(TOP_N, total))),
    over90: sortedEff.filter((e) => e >= 90).length,
    buckets,
    rarities: [5, 4, 3, 2, 1].map((r) => ({ rarity: r, n: byRarity.get(r) ?? 0 })),
    mains: [...byMain.entries()].map(([code, n]) => ({ code, n })).sort((x, y) => y.n - x.n),
    fullStack,
    // Les propriétés sur lesquelles les quad rolls sont tombés, du plus
    // fréquent au moins fréquent.
    quads: [...byQuad.entries()]
      .map(([code, n]) => ({ code, n }))
      .sort((x, y) => y.n - x.n || x.code - y.code),
  };
}

type Analyse = ReturnType<typeof analyse>;

export default function ArtifactsSummary({ artifacts }: Props) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const ac = textes.artefactsCompte;
  const langue = useLangue();
  const n = (v: number) => formatNombre(v, langue);
  const s = useMemo(() => {
    const par = Object.fromEntries(
      KINDS.map((k) => [k.key, analyse(artifacts.filter((a) => a.kind === k.key))])
    ) as Record<ArtifactKind, Analyse>;
    return { par, total: artifacts.length };
  }, [artifacts]);

  if (!s.total) {
    return (
      <p className="rounded-xl border border-border bg-panel px-4 py-6 text-center text-sm text-ink-dim">
        {ac.aucunInventaire}
      </p>
    );
  }

  const A = s.par.element;
  const T = s.par.archetype;
  // Ce qui reste à monter : le seul « potentiel » d'un artéfact, puisqu'il n'y
  // a ni meule ni gemme — une ligne tombée est définitive.
  const aMonter = s.total - (A.maxed + T.maxed);

  return (
    <div className="flex flex-col gap-4">
      {/* ⚠️ **En-tête à la SOURIS** (la maquette ;
          même gabarit que le Résumé des runes) : « Résumé » et le nombre
          d'artéfacts. Au doigt, la barre du haut dit déjà la vue. */}
      <div className="hidden items-center gap-2.5 lg:flex">
        <h1 className="font-display text-xl tracking-wide text-ink">{ac.resume}</h1>
        <span className="rounded-full border border-border-soft bg-panel2 px-2 py-0.5 font-mono text-micro text-ink-dim">
          {ac.compte(n(s.total), s.total)}
        </span>
        {/* Application de bureau : « Mon compte » en direct — la vue n'a
            pas de filtres, il se range au bout de l'en-tête. */}
        <InterrupteurDirect className="ml-auto" />
      </div>
      {/* Au doigt, seul sur sa ligne ; rien (pas même la marge) sans lui. */}
      <div className="empty:hidden lg:hidden">
        <InterrupteurDirect />
      </div>

      {/* ---- Chiffres clés — le compte entier, puis chaque sorte ---------- */}
      {/* ⚠️ À la SOURIS, UN bandeau (`Kpi bandeau`, la maquette `.stats`),
          comme le Résumé des runes : six cases séparées par un filet. Au
          DOIGT, une carte sur deux colonnes. */}
      <div
        className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2
                   lg:flex lg:gap-0 lg:overflow-hidden lg:rounded-xl lg:border lg:border-border-soft lg:bg-panel
                   ${CARTE_CHIFFRES_DOIGT}`}
      >
        <Kpi
          label={ac.titre}
          value={n(s.total)}
          sub={ac.parSorte(A.total, T.total) + (aMonter > 0 ? ac.aMonter(aMonter) : '')}
          bandeau
          premier
        />
        <Kpi
          label={ac.effMoyenne(ac.sortes.element)}
          value={`${fmt(A.topMean)} %`}
          sub={A.topN < TOP_N ? ac.surN(A.topN) : ac.topMediane(TOP_N, fmt(A.topMedian))}
          tone={KINDS[0].tone}
          bandeau
        />
        <Kpi
          label={ac.effMoyenne(ac.sortes.archetype)}
          value={`${fmt(T.topMean)} %`}
          sub={T.topN < TOP_N ? ac.surN(T.topN) : ac.topMediane(TOP_N, fmt(T.topMedian))}
          tone={KINDS[1].tone}
          bandeau
        />
        <Kpi
          label={ac.meilleurScore}
          value={n(Math.max(A.bestScore, T.bestScore))}
          sub={ac.scoresParSorte(A.bestScore, T.bestScore)}
          tone="rgb(var(--star))"
          bandeau
        />
        <Kpi
          label={ac.plus90}
          value={n(A.over90 + T.over90)}
          sub={ac.parSorte(A.over90, T.over90)}
          tone="rgb(var(--pal-2))"
          bandeau
        />
        {/* ⚠️ « Quad roll » — le terme du JEU, que tout joueur connaît. Il
            avait été rebaptisé « rolls concentrés », ce qui obligeait à
            demander ce que ça voulait dire. */}
        <Kpi
          label={ac.quadRolls}
          value={n(A.fullStack + T.fullStack)}
          sub={ac.parSorte(A.fullStack, T.fullStack)}
          tone="rgb(var(--star))"
          bandeau
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* ---- Distribution : les deux sortes DANS le même tableau -------- */}
        <Panel title={ac.distribution}>
          <Deux />
          <div className="mt-1.5 flex flex-col gap-1.5">
            {EFF_BUCKETS.map((b, i) => (
              <LigneDouble
                key={b.label}
                label={b.label}
                gauche={A.buckets[i]}
                droite={T.buckets[i]}
                max={Math.max(...A.buckets, ...T.buckets)}
              />
            ))}
          </div>
        </Panel>

        {/* ---- Raretés ---------------------------------------------------- */}
        <Panel title={ac.raretes}>
          <div className="flex flex-col gap-3">
            {KINDS.map((k) => {
              const a = s.par[k.key];
              return (
                <div key={k.key}>
                  <div className="mb-1 flex items-baseline justify-between">
                    <span className="label" style={{ color: k.tone }}>
                      {ac.sortes[k.key]}
                    </span>
                    <span className="font-mono text-micro text-ink-dim">{a.total}</span>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-panel2">
                    {a.rarities.map(
                      (r) =>
                        r.n > 0 && (
                          <div
                            key={r.rarity}
                            title={`${nomGrade(jeu, r.rarity)} — ${r.n}`}
                            style={{
                              width: `${pct(r.n, a.total)}%`,
                              background: RARITY_META[r.rarity].color,
                            }}
                          />
                        )
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 font-mono text-micro text-ink-dim">
                    {a.rarities
                      .filter((r) => r.n > 0)
                      .map((r) => (
                        <span key={r.rarity} className="flex items-center gap-1">
                          <span
                            className="inline-block w-1.5 h-1.5 rounded-full ring-1 ring-inset ring-black/20"
                            style={{ background: RARITY_META[r.rarity].color }}
                          />
                          {nomGrade(jeu, r.rarity)} <b className="text-ink">{r.n}</b>
                        </span>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 border-t border-border pt-3 flex flex-col gap-1.5">
            <p className="label">{ac.statsPrincipales}</p>
            {[...new Set([...A.mains, ...T.mains].map((m) => m.code))].map((code) => (
              <LigneDouble
                key={code}
                label={ARTIFACT_MAIN[code] ? jeu.stats[ARTIFACT_MAIN[code].stat] : `#${code}`}
                gauche={A.mains.find((m) => m.code === code)?.n ?? 0}
                droite={T.mains.find((m) => m.code === code)?.n ?? 0}
                max={Math.max(...A.mains.map((m) => m.n), ...T.mains.map((m) => m.n))}
              />
            ))}
          </div>
        </Panel>
      </div>

      {/* Le Top 10 par propriété, avant les quad rolls, aux deux formats. */}
      <ArtifactsTop artifacts={artifacts} />

      {/* ---- Quad rolls, par propriété — tout en bas ---------------------- */}
      {/* Les 4 améliorations tombées sur UNE SEULE ligne : le meilleur tirage
          possible, puisque la valeur d'une propriété est poussée au maximum au
          lieu d'être éparpillée. Ce panneau dit SUR QUOI ils sont tombés.
          ⚠️ Deux colonnes disjointes — les propriétés d'attribut et de type
          n'ont aucun recouvrement. */}
      <Panel title={ac.quadRollsPropriete}>
        {A.fullStack + T.fullStack === 0 ? (
          <p className="text-xs text-ink-dim">
            {ac.aucunQuadAvant} <b>{ac.aucunQuadGras}</b> {ac.aucunQuadApres}
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1.5">
            {KINDS.map((k) => {
              const a = s.par[k.key];
              return (
                <div key={k.key} className="flex flex-col gap-1.5">
                  <div className="mb-0.5 flex items-baseline justify-between">
                    <span className="label" style={{ color: k.tone }}>
                      {ac.sortes[k.key]}
                    </span>
                    <span className="font-mono text-micro text-ink-dim">
                      {ac.nQuadRolls(a.fullStack)}
                    </span>
                  </div>
                  {a.quads.length === 0 && (
                    <span className="font-mono text-micro text-ink-dim">—</span>
                  )}
                  {a.quads.map((q) => (
                    <div key={q.code} className="flex items-center gap-2.5">
                      <span
                        className="flex-1 min-w-0 truncate font-mono text-micro text-ink-dim"
                        title={artifactSubLabel(q.code, jeu)}
                      >
                        {/* `artifactSubName` plutôt qu'un `replace` maison : il
                            gère les libellés dont la valeur est au milieu
                            (« Dégâts add. par X% des PV »). */}
                        {artifactSubName(q.code, jeu)}
                      </span>
                      <div className="h-2 w-[64px] flex-none rounded-full bg-panel2 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${pct(q.n, Math.max(...a.quads.map((x) => x.n), 1))}%`,
                            background: k.aplat,
                          }}
                        />
                      </div>
                      <span className="w-[24px] flex-none text-right font-mono text-micro text-ink tabular-nums">
                        {q.n}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}

/* ---- Briques à deux colonnes -------------------------------------------- */

// En-tête des lignes doubles : dit une fois quelle colonne est quoi, au lieu de
// répéter les libellés sur chaque ligne.
function Deux() {
  const sortes = useTraduction().artefactsCompte.sortes;
  return (
    <div className="flex items-center gap-2.5 pb-1 border-b border-border/60">
      <span className="w-[86px] flex-none" />
      <span className="flex-1" />
      {KINDS.map((k) => (
        <span
          key={k.key}
          className="w-[52px] flex-none text-right label"
          style={{ color: k.tone }}
        >
          {sortes[k.key]}
        </span>
      ))}
    </div>
  );
}

// Une ligne, deux valeurs : la barre montre les deux sortes empilées côte à
// côte, les chiffres suivent dans leurs colonnes.
function LigneDouble({
  label,
  gauche,
  droite,
  max,
}: {
  label: string;
  gauche: number;
  droite: number;
  max: number;
}) {
  const sortes = useTraduction().artefactsCompte.sortes;
  const langue = useLangue();
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-[86px] flex-none font-mono text-micro text-ink-dim truncate" title={label}>
        {label}
      </span>
      {/* ⚠️ UNE piste, deux segments — pas deux barres superposées : à six
          lignes, douze barres fines se lisaient comme du bruit. Côte à côte,
          les segments donnent le total ET la part de chaque sorte d'un seul
          regard, et leur teinte est celle des colonnes de chiffres.
          ⚠️ Séparés par un GAP de surface (2px), jamais par une bordure : un
          trait autour des marques les alourdit, l'écart les sépare tout seul. */}
      <div className="h-2.5 flex-1 flex gap-[2px] rounded-full bg-panel2 overflow-hidden">
        <div
          className="h-full transition-all"
          style={{ width: `${max ? (gauche / (max * 2)) * 100 : 0}%`, background: KINDS[0].aplat }}
          title={`${sortes.element} — ${gauche}`}
        />
        <div
          className="h-full transition-all"
          style={{ width: `${max ? (droite / (max * 2)) * 100 : 0}%`, background: KINDS[1].aplat }}
          title={`${sortes.archetype} — ${droite}`}
        />
      </div>
      {/* ⚠️ Le NOMBRE seul, pas la part : la longueur de barre dit déjà la
          proportion. Répéter « 25,8 % » à côté d'une barre au quart plein
          encode deux fois la même information et alourdit la ligne. */}
      <span className="w-[52px] flex-none text-right font-mono text-micro text-ink tabular-nums">
        {formatNombre(gauche, langue)}
      </span>
      <span className="w-[52px] flex-none text-right font-mono text-micro text-ink tabular-nums">
        {formatNombre(droite, langue)}
      </span>
    </div>
  );
}
