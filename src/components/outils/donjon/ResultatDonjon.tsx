import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { EffetTente, TourJoue } from '../../../lib/donjon/combat';
import type { Donjon } from '../../../lib/donjon/donjons';
import type { MembreEquipe } from '../../../lib/donjon/recherche';
import type { VerdictScenario, VerdictVague } from '../../../lib/donjon/scenario';
import { activeSets } from '../../../lib/effects';
import type { ResultatDonjon as Resultat } from '../../../hooks/useOptimizerDonjon';
import { useLangue, useTraduction } from '../../../hooks/useLangue';
import { formatNombre } from '../../../i18n/format';
import { nomSet } from '../../../i18n/jeu';
import { ZoneCliquable } from '../../../ui';
import MonsterAvatar from '../../MonsterAvatar';
import MonsterGear from '../../MonsterGear';

interface Props {
  resultat: Resultat;
  /** L'écran ne désigne plus l'équipe, le donjon ou le scénario du résultat. */
  perime: boolean;
  membres: MembreEquipe[];
  donjon: Donjon;
}

const CARTE = 'rounded-lg border border-border bg-panel p-3 lg:p-4';

// Le résultat d'une recherche ou d'une simulation : le verdict du scénario
// vague par vague, les cinq builds, puis le déroulé d'un combat.
export default function ResultatDonjon({ resultat, perime, membres, donjon }: Props) {
  const textes = useTraduction();
  const t = textes.optimizerDonjon;
  const r = t.resultat;
  const langue = useLangue();
  const { recherche, equipe } = resultat;
  const pct = (part: number) => formatNombre(part, langue, { style: 'percent', maximumFractionDigits: 1 });
  // En mode aléatoire : la probabilité calculée sur toutes les issues, ou dite estimée quand elles sont trop nombreuses.
  const resume = (v: VerdictScenario) =>
    v.mode === 'fige' ? (v.reussite >= 1 ? r.figeTenu : r.figeManque)
    : v.exact ? r.probabilite(pct(v.reussite), formatNombre(v.combats, langue), v.combats > 1)
    : r.probabiliteEstimee(pct(v.reussite), formatNombre(v.combats, langue));
  const nomDe = (id: string) => membres.find((m) => m.id === id)?.espece.name ?? id;
  const sortDe = (id: string, slot: number) =>
    membres.find((m) => m.id === id)?.detail?.competences.find((c) => c.slot === slot && !c.passif)?.nom ?? t.scenario.sortN(slot);

  return (
    <section className={CARTE} data-donjon-resultat>
      <h2 className="text-sm font-semibold text-ink">{r.titre} · {recherche && !recherche.porteGarde ? r.titres.trouve : r.titres.porte}</h2>
      {perime && <p className="mt-1 text-xs text-warn" data-donjon-perime>{r.perime}</p>}
      <p className="mt-1.5 text-sm text-ink" data-donjon-verdict>{resume(equipe.verdict)}</p>
      {recherche && <p className="mt-0.5 text-xs text-ink-dim">{recherche.porteGarde ? r.porteGarde : r.avant(resume(recherche.verdictPorte))}</p>}
      <ul className="mt-2 grid gap-1.5 lg:grid-cols-2">
        {equipe.verdict.vagues.map((v, i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-dim" data-donjon-verdict-vague={i}>
            <span className="font-semibold text-ink">{t.vague(i + 1)}</span>
            <span className={`rounded px-1.5 py-0.5 text-micro font-semibold ${v.commencee === 0 ? 'bg-panel2 text-ink-dim' : v.atteint >= 1 ? 'bg-good-soft text-good' : 'bg-warn-soft text-warn'}`}>
              {v.commencee === 0 ? r.etats.nonJouee : equipe.verdict.mode === 'aleatoire' ? r.part(pct(v.atteint)) : v.atteint >= 1 ? r.etats.tenu : r.etats.manque}
            </span>
            {v.commencee > 0 && <span>{[r.marge(pct(v.marge)), ...raisons(v, r)].join(' · ')}</span>}
          </li>
        ))}
      </ul>
      {recherche && !recherche.porteGarde && (
        <p className="mt-2 text-xs text-ink-dim">
          {recherche.plan ? r.plan(recherche.plan.map((v, i) => `${membres[i]?.espece.name ?? ''} ${v}`).join(', ')) : r.sansPlan}
          {recherche.aurasPosees ? ` ${r.auras}` : ''}
          {recherche.echanges > 0 ? ` ${r.echanges(recherche.echanges)}` : ''}
          {recherche.ecourtee ? ` ${r.ecourtee}` : ''}
        </p>
      )}

      <h3 className="mt-4 text-xs font-semibold text-ink">{r.builds}</h3>
      <ul className="mt-2 grid gap-3 xl:grid-cols-2">
        {membres.map((m, i) => {
          const build = equipe.builds[i];
          if (!build) return null;
          const bilan = recherche && !recherche.porteGarde ? recherche.bilans.find((b) => b.membre === m.id) : undefined;
          const sets = activeSets(build.runes.map((x) => x.set));
          return (
            <li key={m.id} className="min-w-0 rounded-md border border-border bg-panel2 p-2" data-donjon-build={m.id}>
              <div className="flex items-center gap-3">
                <MonsterAvatar monster={m.espece} size={34} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{m.espece.name}</p>
                  <p className="text-micro text-ink-dim">
                    {textes.jeu.stats.spd} {r.vitCombat(equipe.vitesses[i])}
                    {sets.length > 0 ? ` · ${sets.map((s) => nomSet(textes.jeu, s)).join(' + ')}` : ''}
                  </p>
                </div>
              </div>
              {bilan && (
                <ul className="mt-1.5 text-micro text-ink-dim">
                  <li>{bilan.coupCle ? r.coupCle(bilan.coupCle.sort, bilan.coupCle.vague + 1) : r.sansCoup}</li>
                  {bilan.sansBuild && <li className="text-warn">{r.bilan.sansBuild}</li>}
                  {bilan.vitesseLevee && <li className="text-warn">{r.bilan.vitesseLevee}</li>}
                  {bilan.conditionsLevees && <li className="text-warn">{r.bilan.conditionsLevees}</li>}
                  {bilan.palier !== null && <li>{r.bilan.palier(bilan.palier)}</li>}
                  {bilan.fight > 0 && <li>{r.bilan.fight(bilan.fight)}</li>}
                  {bilan.prises > 0 && <li>{r.bilan.prises(bilan.prises)}</li>}
                  {bilan.tronquee && <li>{r.bilan.tronquee(Math.round(bilan.ms / 1000))}</li>}
                </ul>
              )}
              <div className="mt-2 overflow-x-auto">
                <MonsterGear gear={build} scale={0.78} />
              </div>
            </li>
          );
        })}
      </ul>

      <h3 className="mt-4 text-xs font-semibold text-ink">{r.deroule}</h3>
      {equipe.verdict.mode === 'aleatoire' && <p className="mt-0.5 text-micro text-ink-dim">{r.derouleExemple}</p>}
      <ol className="mt-2 flex flex-col gap-2" data-donjon-deroule>
        {donjon.vagues.map((vague, v) => {
          const tours = equipe.tours.filter((x) => x.vague === v);
          if (tours.length === 0) return null;
          // La première vague du combat s'ouvre : c'est là qu'on vérifie d'abord l'ordre de jeu.
          return <DerouleVague key={v} titre={t.vague(v + 1)} tours={tours} ouvertDOffice={v === 0} nomAllie={nomDe} sortDe={sortDe} ennemis={vague.ennemis.map((e, i) => `${i + 1}. ${e.nom}`)} />;
        })}
      </ol>
    </section>
  );
}

/** Pourquoi l'objectif d'une vague n'est pas tenu à chaque combat. */
function raisons(v: VerdictVague, r: { nonFinie: string; tropTard: string; ennemiAJoue: string }): string[] {
  const out: string[] = [];
  if (v.finie < v.commencee) out.push(r.nonFinie);
  else if (v.dansLesTemps < v.commencee) out.push(r.tropTard);
  if (v.sansTourEnnemi < v.commencee) out.push(r.ennemiAJoue);
  return out;
}

interface Noms {
  nomAllie: (id: string) => string;
  sortDe: (id: string, slot: number) => string;
  /** Les ennemis de la vague, numérotés : deux golems d'une même vague se distinguent. */
  ennemis: string[];
}

// Les tours d'une vague, repliés derrière leur titre : un combat entier fait des dizaines de lignes.
function DerouleVague({ titre, tours, ouvertDOffice, ...noms }: { titre: string; tours: TourJoue[]; ouvertDOffice: boolean } & Noms) {
  const r = useTraduction().optimizerDonjon.resultat;
  const [ouvert, setOuvert] = useState(ouvertDOffice);
  return (
    <li>
      <ZoneCliquable onClick={() => setOuvert((v) => !v)} aria-expanded={ouvert} className="flex items-center gap-1.5 text-xs font-semibold text-ink-dim hoverable:text-ink">
        <span>{titre} · {r.toursJoues(tours.length)}</span>
        <ChevronDown size={13} className={`flex-none transition-transform ${ouvert ? 'rotate-180' : ''}`} />
      </ZoneCliquable>
      {ouvert && (
        <ol className="mt-1 flex flex-col gap-1">
          {tours.map((tour, k) => (
            <li key={k} className="flex gap-2 text-xs">
              <span className="w-12 flex-none tabular-nums text-ink-dim">{r.tick(tour.tick)}</span>
              <LigneTour tour={tour} {...noms} />
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

function LigneTour({ tour, nomAllie, sortDe, ennemis }: { tour: TourJoue } & Noms) {
  const r = useTraduction().optimizerDonjon.resultat;
  const langue = useLangue();
  const n = (x: number) => formatNombre(Math.round(x), langue);
  if (tour.camp === 'ennemi') {
    return <span className="min-w-0 text-warn">{tour.neutralise ? r.ennemiPasse(ennemis[tour.ennemi]) : r.ennemiJoue(ennemis[tour.ennemi])}</span>;
  }
  // Un sort lancé faute d'autre ne demande pas d'explication.
  const precisions = [tour.raison === 'seul' ? '' : r.raisons[tour.raison], tour.rendu ? r.rendu : '', tour.buffAtq ? r.buffAtq : ''].filter(Boolean);
  return (
    <span className="min-w-0 text-ink">
      {tour.sort === null ? r.sansSort(nomAllie(tour.allie)) : r.lance(nomAllie(tour.allie), sortDe(tour.allie, tour.sort))}
      {precisions.length > 0 && <span className="text-ink-dim"> ({precisions.join(', ')})</span>}
      {tour.cibles.map((c) => (
        <span key={c.ennemi} className="block text-ink-dim">
          {c.tue ? r.tue(ennemis[c.ennemi], n(c.degats)) : r.touche(ennemis[c.ennemi], n(c.degats), n(c.pvApres))}
          {c.critiques > 0 ? ` · ${r.critiques(c.critiques, c.coups)}` : ''}
        </span>
      ))}
      {effetsGroupes(tour.effets).map((g) => (
        <span key={`${g.effet}:${g.pose}`} className="block text-ink-dim">
          {(g.pose ? r.effetPose : r.effetRate)(r.effets[g.effet], tour.cibles.length > 1 ? g.ennemis.map((e) => e + 1).join(', ') : '')}
        </span>
      ))}
    </span>
  );
}

/** Les effets tentés d'un sort, un groupe par effet et par issue : un sort de zone ne répète pas sa ligne par ennemi. */
function effetsGroupes(effets: readonly EffetTente[]): { effet: EffetTente['effet']; pose: boolean; ennemis: number[] }[] {
  const groupes: { effet: EffetTente['effet']; pose: boolean; ennemis: number[] }[] = [];
  for (const e of effets) {
    const groupe = groupes.find((g) => g.effet === e.effet && g.pose === e.pose);
    if (groupe) groupe.ennemis.push(e.ennemi);
    else groupes.push({ effet: e.effet, pose: e.pose, ennemis: [e.ennemi] });
  }
  return groupes;
}
