// L'encart « Vitesse de X en combat », sous les conditions : la plage que
// donne chaque réglage de vitesse, celle qui est cherchée, et pourquoi.
// Spec : docs/02-app/optimizer/feat-ordre-et-tick.md, « Écran ».
import { Bouton } from '../../../ui';
import { useLangue, useTraduction } from '../../../hooks/useLangue';
import { formatNombre } from '../../../i18n/format';
import type { EtatExigenceTour } from '../../../lib/exigenceTour';
import { plageLibre, type Plage } from '../../../lib/ordreEtTick';
import type { ContenuSpeedTune } from '../../../lib/speedTune';
import type { GroupeTours, TourMembre } from '../../../lib/toursOptimizer';
import type { VitesseAtteignable } from './types';
import { textesTour } from './textesTour';

// Une plage sur l'échelle commune de l'encart ; un côté ouvert va jusqu'au bord.
function Barre({ libelle, valeur, p, echelle, forte = false }: { libelle: string; valeur: string; p: Plage; echelle: [number, number]; forte?: boolean }) {
  const [a, b] = echelle;
  const pct = (v: number) => Math.max(0, Math.min(100, ((v - a) / (b - a)) * 100));
  const gauche = p.min === null ? 0 : pct(p.min), droite = p.max === null ? 100 : pct(p.max);
  return (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-2 gap-y-0.5 text-xs">
      <span className={forte ? 'font-semibold text-ink' : 'text-ink-dim'}>{libelle}</span>
      <span className={`text-right [font-variant-numeric:tabular-nums] ${forte ? 'font-semibold text-ink' : 'text-ink-dim'}`}>{valeur}</span>
      <span aria-hidden className={`relative col-span-2 overflow-hidden rounded-sm bg-panel2 ${forte ? 'h-2' : 'h-1'}`}>
        {/* Une vitesse unique garde un trait visible. */}
        <span className={`absolute inset-y-0 min-w-[3px] rounded-sm ${forte ? 'bg-accent' : 'bg-ink-dimmer'}`} style={{ left: `${Math.min(gauche, 99)}%`, width: `${Math.max(0, droite - gauche)}%` }} />
      </span>
    </div>
  );
}

export default function VitesseEncart({ m, groupe, contenu, exigence, atteignable, speedTuneAttache = false, onRetirerMinimum }: {
  m: TourMembre;
  groupe: GroupeTours;
  contenu: ContenuSpeedTune;
  exigence: EtatExigenceTour;
  // Les vitesses de combat que les runes disponibles permettent.
  atteignable?: VitesseAtteignable | null;
  // Le speed tune donne la zone : ici, le tick seul, qui la resserre.
  speedTuneAttache?: boolean;
  onRetirerMinimum: () => void;
}) {
  const t = useTraduction(), langue = useLangue();
  const o = t.optimizer.tour, e = o.encart;
  const d = textesTour(t, langue, groupe, contenu);
  const { tick, ordre, commune, vide } = m.plages;
  if (plageLibre(commune) && !vide) return null;
  const n = (v: number) => formatNombre(v, langue);
  const nom = m.monster.name;
  if (speedTuneAttache) {
    return (
      <section aria-label={e.titre(nom)} data-encart-vitesse="" className="mt-3 border-t border-border-soft pt-3">
        <p className="label mb-1">{e.titre(nom)}</p>
        {d.raisons(m).map((r) => <p key={r} className="text-xs text-ink">{r}</p>)}
        <p className="text-xs text-ink-dim">{e.avecSpeedTune}</p>
      </section>
    );
  }
  const bornes = [tick, ordre, commune].flatMap((p) => (p ? [p.min, p.max] : [])).filter((v): v is number => v !== null);
  const marge = Math.max(15, Math.round((Math.max(...bornes) - Math.min(...bornes)) * 0.25));
  const echelle: [number, number] = [Math.min(...bornes) - marge, Math.max(...bornes) + marge];
  // La VIT min saisie se lit en VIT totale : ramenée au combat pour la barre.
  const pret = exigence.etat === 'prete' ? exigence : null;
  const saisi = pret?.minimumSaisi ?? null;
  const cherchee: Plage = saisi !== null && m.decalage
    ? { ...commune, min: saisi + Math.min(...m.etatsSwift.map((s) => (s ? m.decalage!.swift : m.decalage!.sansSwift))) } : commune;
  const tropLent = atteignable && commune.min !== null && atteignable.max < commune.min;
  const tropRapide = atteignable && commune.max !== null && atteignable.min > commune.max;
  return (
    <section aria-label={e.titre(nom)} data-encart-vitesse="" className="mt-3 border-t border-border-soft pt-3">
      <p className="label mb-1.5">{e.titre(nom)}</p>
      <div className="flex flex-col gap-1.5">
        {ordre && tick && !(ordre.min !== null && ordre.max !== null && ordre.min > ordre.max) && <Barre libelle={e.ordre} valeur={d.plage(m, ordre)} p={ordre} echelle={echelle} />}
        {tick && (ordre || saisi !== null) && <Barre libelle={o.tick(m.tick!)} valeur={d.plage(m, tick)} p={tick} echelle={echelle} />}
        {!vide && <Barre libelle={e.cherchee} valeur={m.decalage ? d.plage(m, cherchee) : o.kits} p={cherchee} echelle={echelle} forte />}
        {(vide || exigence.etat === 'vide') && <p role="alert" className="text-xs font-semibold text-bad">{o.court.impossible}. {e.bloque}</p>}
        {pret && (pret.fiche.min !== null || pret.fiche.max !== null) && (
          <p className="text-xs text-ink">{e.totale(pret.fiche.min === null ? e.totaleMax(n(pret.fiche.max!)) : pret.fiche.max === null ? e.totaleMin(n(pret.fiche.min))
            : pret.fiche.min === pret.fiche.max ? n(pret.fiche.min) : e.totaleEntre(n(pret.fiche.min), n(pret.fiche.max)))}</p>
        )}
        {d.raisons(m).map((r) => <p key={r} className="text-xs text-ink-dim">{r}</p>)}
        {saisi !== null && (
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-dim">
            <span>{e.minimumSaisi(n(saisi))}</span>
            <Bouton fond="vide" taille="sm" libelle={e.retirerMinimum} onClick={onRetirerMinimum} />
          </div>
        )}
        {tropLent && <p role="status" className="text-xs text-warn">{e.horsAtteinte(nom, d.vitesse(m, atteignable.max))}</p>}
        {tropRapide && <p role="status" className="text-xs text-warn">{e.horsAtteinteBas(nom, d.vitesse(m, atteignable.min))}</p>}
      </div>
    </section>
  );
}
