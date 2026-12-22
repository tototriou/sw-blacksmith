// Le rang et le tick d'un membre sur sa carte, et la bande d'une équipe : ce
// qui ne tient pas, avec sa correction, ou ce qui reste à chercher.
// Spec : docs/02-app/optimizer/feat-ordre-et-tick.md, « Écran ».
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Bouton, Selecteur } from '../../../ui';
import { useLangue, useTraduction } from '../../../hooks/useLangue';
import { formatNombre } from '../../../i18n/format';
import type { OrdreEtTick } from '../../../hooks/useOrdreEtTick';
import { placeQuiResout, plageDuTick, TICK_LENT, TICK_RAPIDE, ticksProposes, type ProblemeTour } from '../../../lib/ordreEtTick';
import type { ContenuSpeedTune } from '../../../lib/speedTune';
import type { GroupeTours, TourMembre } from '../../../lib/toursOptimizer';
import type { EtatCarte, TextesTour } from './textesTour';

const NUMEROTER = 'numeroter', RETIRER = 'retirer', EQUIPE = 'equipe:';

// ⚠️ Largeurs fixes : choisir « Tick 11 » ne déplace ni le nom ni le bouton d'à
// côté. 40 px de haut au doigt.
const PASTILLE = 'h-7 flex-none compact:h-10';

export function SelecteurRang({ groupe, m, etat, reglages }: { groupe: GroupeTours; m: TourMembre; etat: EtatCarte; reglages: OrdreEtTick }) {
  const o = useTraduction().optimizer.tour;
  const { equipe } = groupe;
  if (!equipe) return null;
  const rangs = groupe.membres.some((x) => x.rang !== null);
  return (
    <Selecteur pleineLargeur={false} surface="panel" disabled={groupe.sousPlan} aria-label={o.rangDe(m.monster.name)}
      title={groupe.sousPlan ? (m.rang === null ? o.rangHorsPlan : o.rangDuPlan) : o.rangDe(m.monster.name)}
      resume={{ texte: m.rang ?? '–', vide: m.rang === null, erreur: etat.rang }} className={`w-8 compact:w-10 ${PASTILLE}`}
      value={m.rang ?? ''} onChange={(e) => {
        const v = e.target.value;
        if (v === NUMEROTER) reglages.numeroter(equipe, groupe.membres.map((x) => x.cle));
        else if (v === RETIRER) reglages.numeroter(equipe, []);
        else reglages.choisirRang(equipe, m.cle, v ? Number(v) : null);
      }}>
      <option value="">{o.libre}</option>
      {groupe.membres.map((_, i) => <option key={i} value={i + 1}>{o.rang(i + 1)}</option>)}
      <optgroup label={o.touteLEquipe}>
        <option value={NUMEROTER}>{o.numeroter}</option>
        {rangs && <option value={RETIRER}>{o.retirerRangs}</option>}
      </optgroup>
    </Selecteur>
  );
}

export function SelecteurTick({ groupe, m, etat, reglages, contenu }: {
  groupe: GroupeTours; m: TourMembre; etat: EtatCarte; reglages: OrdreEtTick; contenu: ContenuSpeedTune;
}) {
  const o = useTraduction().optimizer.tour;
  const langue = useLangue();
  const n = (v: number | null) => formatNombre(v ?? 0, langue);
  const cles = groupe.membres.map((x) => x.cle);
  // « Rapide » et « Lent » d'abord, là où les recommandations les nomment.
  const nommes = contenu === 'siege' ? [TICK_RAPIDE, TICK_LENT] : [];
  const option = (tick: number) => {
    const p = plageDuTick(tick, contenu);
    const texte = !nommes.includes(tick) ? o.optionTick : tick === TICK_RAPIDE ? o.optionRapide : o.optionLent;
    return <option key={tick} value={tick}>{texte(tick, n(p.min), n(p.max))}</option>;
  };
  return (
    <Selecteur pleineLargeur={false} surface="panel" aria-label={o.tickDe(m.monster.name)} title={o.tickDe(m.monster.name)}
      resume={{ texte: m.tick === null ? o.tickVide : o.tick(m.tick), vide: m.tick === null, erreur: etat.tick }} className={`w-14 ${PASTILLE}`}
      value={m.tick ?? ''} onChange={(e) => {
        const v = e.target.value;
        if (v === RETIRER) reglages.choisirTick(cles, null);
        else if (v.startsWith(EQUIPE)) reglages.choisirTick(cles, Number(v.slice(EQUIPE.length)));
        else reglages.choisirTick([m.cle], v ? Number(v) : null);
      }}>
      <option value="">{o.libre}</option>
      {nommes.map(option)}
      {ticksProposes(contenu).filter((tick) => !nommes.includes(tick)).map(option)}
      {cles.length > 1 && (
        <optgroup label={o.touteLEquipe}>
          {(m.tick === null ? nommes : [m.tick]).map((tick) => <option key={tick} value={`${EQUIPE}${tick}`}>{o.equipeAuTick(tick)}</option>)}
          {groupe.membres.some((x) => x.tick !== null || x.tickDeCote) && <option value={RETIRER}>{o.retirerTicks}</option>}
        </optgroup>
      )}
    </Selecteur>
  );
}

// ⚠️ Sous les cartes de l'équipe : sa hauteur change sans déplacer la carte
// qu'on vient de régler.
export function BandeTours({ groupe, contenu, textes: d, reglages, onPlacer }: {
  groupe: GroupeTours; contenu: ContenuSpeedTune; textes: TextesTour; reglages: OrdreEtTick;
  // « Placer X avant Y » dans l'équipe.
  onPlacer: (cle: string, avant: string) => void;
}) {
  const o = useTraduction().optimizer.tour;
  const { equipe, membres, problemes, sousPlan, sorts, leads } = groupe;
  const ranges = !sousPlan && membres.filter((m) => m.rang !== null).length > 1, ticks = membres.some((m) => m.tick !== null);
  if (!equipe || (!ranges && !ticks && !problemes.length)) return null;
  const corrections = (p: ProblemeTour): { libelle: string; faire: () => void }[] => {
    const rang = (cle: string) => membres.find((m) => m.cle === cle)?.rang ?? null;
    if (p.type === 'reglages') {
      return [{ libelle: o.corriger.auTick(d.nom(p.cle), p.tickAutre), faire: () => reglages.choisirTick([p.cle], p.tickAutre) },
        { libelle: o.corriger.echanger, faire: () => reglages.choisirRang(equipe, p.cle, rang(p.autre)) }];
    }
    const place = placeQuiResout(groupe.regles, p, contenu);
    return [...(place ? [{ libelle: o.corriger.placer(d.nom(place.cle), d.nom(place.avant)), faire: () => onPlacer(place.cle, place.avant) }] : []),
      ...(p.type === 'impossible' && p.tick !== null ? [{ libelle: o.corriger.retirerTick(d.nom(p.cle)), faire: () => reglages.choisirTick([p.cle], null) }] : [])];
  };
  const reste = membres.filter((m) => (m.rang !== null || m.tick !== null) && m.combat === null).map((m) => m.cle);
  return (
    <div data-bande-tours="" role="status" className={`rounded-md px-2 py-1.5 text-xs ${problemes.length ? 'bg-bad-soft text-ink' : 'text-ink-dim'}`}>
      {problemes.map((p, i) => (
        <div key={i} className={i ? 'mt-1.5' : ''}>
          <p className="flex items-start gap-1.5"><AlertTriangle size={13} className="mt-0.5 flex-none text-bad" aria-hidden /><span className="min-w-0">{d.phrase(p)}</span></p>
          <div className="flex flex-wrap gap-1">
            {corrections(p).map((c) => <Bouton key={c.libelle} taille="sm" fond="plein" className="mt-1" libelle={c.libelle} onClick={c.faire} />)}
          </div>
        </div>
      ))}
      {!problemes.length && (reste.length ? <p>{o.bande.reste(d.noms(reste))}</p>
        : !sousPlan || ticks ? (
          <p className="flex items-center gap-1.5 font-semibold text-good">
            <CheckCircle2 size={13} className="flex-none" aria-hidden />{ranges ? (ticks ? o.bande.toutTenu : o.bande.ordreTenu) : o.bande.ticksAtteints}
          </p>
        ) : null)}
      {sorts && <p className="mt-1 text-warn">{o.bande.sorts(d.nom(sorts.cle), d.nom(sorts.avant))}</p>}
      {leads && <p className="mt-1 text-warn">{o.bande.leads(leads.plan, leads.equipe)}</p>}
    </div>
  );
}
