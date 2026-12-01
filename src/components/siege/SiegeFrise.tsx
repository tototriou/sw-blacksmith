// La FRISE d'un siège : son temps, du début à maintenant (ou à sa fin), et les prises
// de tours en traits à la couleur de la guilde qui les prend. On la fait glisser pour
// revoir la carte à toute heure, ou on la rejoue à la vitesse choisie ; au bout, la
// carte suit le siège.
//
// ⚠️ Un vrai `<input type="range">` sous le dessin : le clavier, le doigt et un
// lecteur d'écran s'en servent sans rien de plus.

import { memo } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useTraduction } from '../../hooks/useLangue';
import type { HistoriqueSiege } from '../../lib/siegeDirect';
import { RECUL, VITESSES, type Vitesse } from '../../lib/siegeEnDirect';
import type { InfoGuilde } from '../../lib/siegeStatistiques';
import { Bouton, BoutonIcone, Segmented } from '../../ui';
import { FOND_GUILDE } from './SiegeGraphes';

// « 2:41:51 » : le temps depuis le début du siège.
export function tempsEcoule(secondes: number): string {
  const s = Math.max(0, Math.round(secondes));
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${deux(Math.floor(s / 60) % 60)}:${deux(s % 60)}`;
}

export default function SiegeFrise({
  debut,
  fin,
  temps,
  heure,
  auBout,
  enCours,
  prises,
  guilde,
  lecture,
  vitesse,
  onLecture,
  onReculer,
  onVitesse,
  onTemps,
}: {
  debut: number;
  fin: number;
  temps: number;
  // L'heure montrée, écrite.
  heure: string;
  auBout: boolean;
  enCours: boolean;
  prises: HistoriqueSiege['prises'];
  guilde: (id: number) => InfoGuilde | null;
  lecture: boolean;
  vitesse: Vitesse;
  onLecture: () => void;
  onReculer: () => void;
  onVitesse: (v: Vitesse) => void;
  // `null` : le bout de la frise, qui suit le siège.
  onTemps: (t: number | null) => void;
}) {
  const d = useTraduction().siegeStats.direct;
  const duree = Math.max(1, fin - debut);
  const part = Math.max(0, Math.min(100, (100 * (temps - debut)) / duree));
  const pas = duree > 6 * 3600 ? 3600 : duree > 2 * 3600 ? 1800 : 900;
  const graduations = Array.from({ length: Math.floor(duree / pas) + 1 }, (_, i) => i * pas).filter((x) => x < duree * 0.97 || x === 0);
  return (
    <section className="rounded-xl border border-border bg-panel px-4 pb-2 pt-3">
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
        <BoutonIcone icone={lecture ? <Pause size={18} /> : <Play size={18} />} libelle={lecture ? d.suspendre : d.rejouer} onClick={onLecture} cadre />
        <Bouton taille="sm" fond="vide" icone={<RotateCcw size={16} />} libelle={d.reculer(RECUL)} title={d.reculerAide(RECUL)} disabled={temps <= debut} onClick={onReculer} />
        <Segmented<string>
          size="sm"
          value={String(vitesse)}
          onChange={(v) => onVitesse(Number(v) as Vitesse)}
          options={VITESSES.map((v) => ({ key: String(v), label: d.vitesse(v), hint: d.vitesseAide(v) }))}
        />
        <span className="font-mono text-base font-semibold tabular-nums text-ink">{tempsEcoule(temps - debut)}</span>
        <span className="text-xs tabular-nums text-ink-dim">{heure}</span>
        <span className="ml-auto">
          <Bouton taille="sm" fond="vide" libelle={enCours ? d.revenirAuDirect : d.revenirALaFin} disabled={auBout} onClick={() => onTemps(null)} />
        </span>
        <span className="font-mono text-xs tabular-nums text-ink-dim">{tempsEcoule(duree)}</span>
      </div>
      <div className="relative mt-1 h-7">
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-border-soft" aria-hidden="true">
          <div className="h-full rounded-full bg-accent" style={{ width: `${part}%` }} />
        </div>
        <Prises debut={debut} duree={duree} prises={prises} guilde={guilde} />
        <span className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-accent" style={{ left: `${part}%` }} aria-hidden="true" />
        <input
          type="range"
          min={0}
          max={Math.round(duree)}
          step={1}
          value={Math.round(Math.min(duree, Math.max(0, temps - debut)))}
          onChange={(e) => {
            const n = Number(e.target.value);
            onTemps(n >= Math.round(duree) ? null : debut + n);
          }}
          aria-label={d.frise}
          aria-valuetext={`${tempsEcoule(temps - debut)}, ${heure}`}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 focus-visible:opacity-30"
        />
      </div>
      <div className="relative h-4 text-nano tabular-nums text-ink-dim" aria-hidden="true">
        {graduations.map((x) => (
          <span key={x} className={`absolute whitespace-nowrap ${x === 0 ? '' : '-translate-x-1/2'}`} style={{ left: `${(100 * x) / duree}%` }}>
            {tempsEcoule(x).replace(/:00$/, '')}
          </span>
        ))}
      </div>
    </section>
  );
}

const Prises = memo(function Prises({ debut, duree, prises, guilde }: { debut: number; duree: number; prises: HistoriqueSiege['prises']; guilde: (id: number) => InfoGuilde | null }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-1/2 h-4 -translate-y-1/2" aria-hidden="true">
      {prises.map((p, i) => {
        const couleur = guilde(p.guilde)?.couleur;
        return <span key={`${p.t}-${p.base}-${i}`} className={`absolute h-full w-0.5 rounded-full ${couleur ? FOND_GUILDE[couleur] : 'bg-border'}`} style={{ left: `${Math.max(0, Math.min(100, (100 * (p.t - debut)) / duree))}%` }} />;
      })}
    </div>
  );
});
