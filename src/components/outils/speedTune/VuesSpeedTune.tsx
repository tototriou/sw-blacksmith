import type { UIEventHandler } from 'react';
import MonsterAvatar from '../../MonsterAvatar';
import { Jeton } from '../../../ui';
import { useTraduction } from '../../../hooks/useLangue';
import { SIEGE_TICKS } from '../../../lib/speed';
import {
  speedForTick,
  tickDeVitesse,
  HORIZON_TICKS,
  type Action,
  type ContenuSpeedTune,
  type LigneSim,
} from '../../../lib/speedTune';
import type { Ligne } from '../../../lib/speedTuneLignes';

// Les vues du speed tuning qui ne font QU'AFFICHER un résultat : le repère des
// ticks, l'ordre de tour, la barre d'action par tick. Sorties de
// SpeedTuningSection pour que l'accueil montre EXACTEMENT ce que l'outil
// montre, sur une équipe de démonstration passée par le même moteur
// (docs/02-app/speed-tuning/feat-ecran.md, docs/02-app/accueil/README.md).
// ⚠️ Aucun calcul ici : tout arrive de `useSpeedTune` (l'outil) ou de
// `demoSpeedTune` (l'accueil), qui appellent la même lib.

// Repère des ticks en tête : vitesse de combat minimale pour agir à chaque tick.
// Plage utile en jeu, les deux ticks siège (239/286) marqués en couleur.
//
// ⚠️ **Dans le SENS CROISSANT des ticks (3 → 11)**, comme les trois tableaux qui
// suivent et comme le temps lui-même. Il descendait (11 → 3) pour aller du plus
// lent au plus rapide : on lisait donc l'écran dans un sens en haut et dans
// l'autre en dessous, et il fallait retourner sa lecture à chaque aller-retour.
const RULER_TICKS = [3, 4, 5, 6, 7, 8, 9, 10, 11];
const TICKS_SIEGE = new Set(SIEGE_TICKS.map((t) => t.value));
// La plage de vitesses de combat du repère de siège (tick 3 à tick 11).
const VITESSE_HAUTE = 477;
const VITESSE_BASSE = 130;

// Les ticks du repère. ⚠️ **En raid et en RTA, ceux de l'équipe**, un de part
// et d'autre : à 1,5 %, la plage du siège (130 à 477) couvre 39 ticks, une
// règle qu'on ne lit plus. Sans monstre, cette plage-là.
export function ticksDuRepere(parTick: Map<number, Ligne[]>, contenu: ContenuSpeedTune): number[] {
  if (contenu === 'siege') return RULER_TICKS;
  const occupes = [...parTick.keys()];
  const de = occupes.length ? Math.max(1, Math.min(...occupes) - 1) : tickDeVitesse(VITESSE_HAUTE, contenu);
  const a = occupes.length ? Math.max(...occupes) + 1 : tickDeVitesse(VITESSE_BASSE, contenu);
  return Array.from({ length: a - de + 1 }, (_, i) => de + i);
}

// ⚠️ **Les trois tableaux (barres, boost, buff) partagent EXACTEMENT la même
// grille de colonnes** — même largeur de colonne « cible », même largeur de
// tick, mêmes 40 ticks — et leur défilement horizontal est synchronisé. Sans
// ça, tick 12 du boost ne tombait pas sous tick 12 des barres : on se perdait.
// Les deux largeurs de la grille, selon le format, portées par des variables
// CSS (`CLASSE_GRILLE`, à poser sur chaque `<table>`) : le format décide sans
// rendu de plus, dans un volet de l'écran partagé comme dans la page.
// - La colonne de gauche : 210 px à la souris (portrait + nom sur une ligne).
//   ⚠️ **Au format mobile, 64 px** : le portrait, le nom en petit dessous. Elle
//   est collante : à 210 px sur un écran de 360, elle ne laissait voir qu'UN
//   tick des quarante.
// - Une colonne de tick : 92 px à la souris. ⚠️ **Au format mobile, 65 px** :
//   « 100.000 » en fait 51, le reste n'était que de la marge. Quatre ticks
//   tiennent alors dans un écran de 360 px (64 + 4 × 65 = 324, pour 326).
//   ⚠️ Les trois tableaux gardent la MÊME grille : une case de saisie plus
//   large que 65 px se range autrement (`GrilleMod`), elle n'élargit pas sa
//   colonne.
export const CLASSE_GRILLE = '[--st-cible:210px] [--st-tick:92px] max-lg:[--st-cible:64px] max-lg:[--st-tick:65px]';
const CIBLE = 'var(--st-cible)';
const TICK = 'var(--st-tick)';
// Les `n` ticks montrés, à partir de `debut` (le tick 1 en siège, le premier
// tour en raid et en RTA : `debutAffiche`).
const ticksJusqua = (n: number, debut = 1) => Array.from({ length: n }, (_, i) => debut + i);
// La largeur du tableau, colonne de gauche comprise (une longueur CSS : elle
// suit les variables de `CLASSE_GRILLE`).
export const largeurTable = (n: number = HORIZON_TICKS) => `calc(${CIBLE} + ${n} * ${TICK})`;

// Colonnes fixes communes, posées à l'identique dans chaque tableau.
export function Colonnes({ nbTicks = HORIZON_TICKS }: { nbTicks?: number }) {
  return (
    <colgroup>
      <col style={{ width: CIBLE }} />
      {ticksJusqua(nbTicks).map((t) => (
        <col key={t} style={{ width: TICK }} />
      ))}
    </colgroup>
  );
}

// La première case d'une ligne de monstre, commune aux trois tableaux : la
// colonne collante dit à quel camp la ligne appartient.
// ⚠️ **La colonne des noms porte le camp.** C'est la seule qui reste à l'écran
// quand on défile les 40 ticks : sans elle, on lit une ligne de chiffres sans
// savoir si elle est à soi ou en face. Fond SOLIDE (`-soft`), jamais une
// transparence — la colonne est collante et passe par-dessus le tableau qui
// défile dessous.
// ⚠️ **Au format mobile : le portrait, le nom en petit dessous, rien d'autre.**
// Le détail (`detail`, `marque`) ne répète que ce que la ligne montre déjà — la
// couleur du fond pour le camp, la colonne du tick 1 pour le gain par tick.
export function CaseMonstre({
  monster,
  adv,
  taille = 24,
  marque,
  detail,
}: {
  monster: Ligne['monster'];
  adv: boolean;
  taille?: number;
  marque?: string;
  detail?: string;
}) {
  return (
    <th
      className={`sticky left-0 z-[2] border-r border-border-soft px-3 py-1.5 text-left font-normal max-lg:px-1 ${
        adv ? 'bg-bad-soft' : 'bg-good-soft'
      }`}
    >
      <span className="flex items-center gap-2 max-lg:flex-col max-lg:gap-0.5">
        <MonsterAvatar monster={monster} size={taille} element={false} />
        <span className="min-w-0 flex-1 max-lg:w-full max-lg:flex-none">
          <span className="flex items-center gap-1.5 max-lg:justify-center">
            <span className="truncate font-sans text-sm max-lg:text-micro">{monster.name}</span>
            {marque && (
              <span className="flex-none rounded border border-bad/50 px-1 text-micro font-bold uppercase tracking-wide text-bad max-lg:hidden">
                {marque}
              </span>
            )}
          </span>
          {detail && <span className="block text-micro text-ink-dim max-lg:hidden">{detail}</span>}
        </span>
      </span>
    </th>
  );
}

// En-tête de ticks commun (numéros 1 → 40 en siège ; à partir du premier tour
// en raid et en RTA).
export function TeteTicks({ premiere, nbTicks = HORIZON_TICKS, debut = 1 }: { premiere: string; nbTicks?: number; debut?: number }) {
  return (
    <thead>
      <tr className="border-b border-border text-ink-dimmer">
        <th className="sticky left-0 z-[2] truncate border-r border-border-soft bg-panel px-3 py-2 text-left text-xs font-semibold max-lg:px-1 max-lg:text-center">
          {premiere}
        </th>
        {ticksJusqua(nbTicks, debut).map((t) => (
          <th key={t} className="px-1 py-2 text-center font-mono text-xs font-semibold">
            {t}
          </th>
        ))}
      </tr>
    </thead>
  );
}

// Le repère des ticks : chaque monstre posé dans la case du tick que lui donne
// sa vitesse (tick NATUREL, regroupé par `parTick`).
export function RepereTicks({ parTick, contenu = 'siege' }: { parTick: Map<number, Ligne[]>; contenu?: ContenuSpeedTune }) {
  const st = useTraduction().speedTuning;
  return (
    <section className="rounded-lg border border-border bg-panel">
      <div className="border-b border-border-soft px-4 py-2 text-micro font-semibold uppercase tracking-wider text-ink-dimmer">
        {st.repere.titre}
        <span className="ml-2 font-normal normal-case tracking-normal text-ink-dimmer">{st.repere.sousTitre}</span>
      </div>
      <div className="flex overflow-x-auto">
        {ticksDuRepere(parTick, contenu).map((n, i) => {
          const sp = speedForTick(n, contenu);
          // Les ticks « Rapide » et « Lent » n'existent qu'à 7 %.
          const siege = contenu === 'siege' && TICKS_SIEGE.has(sp);
          const ici = parTick.get(n) ?? [];
          return (
            <div
              key={n}
              className={`flex-1 basis-[74px] px-2 py-1.5 text-center ${i > 0 ? 'border-l border-border-soft' : ''} ${
                siege ? 'bg-accent-soft' : ''
              }`}
            >
              {/* ⚠️ Tick et vitesse sur UNE ligne : deux lignes empilées
                  coûtaient la hauteur d'un portrait pour deux nombres courts,
                  en tête d'un écran qui manque de place. Ticks siège
                  (239 / 286) : couleur seule, sans libellé. */}
              <div className="flex items-baseline justify-center gap-1">
                <span className={`font-mono text-sm font-bold ${siege ? 'text-accent' : 'text-ink'}`}>{n}</span>
                <span className={`font-mono text-micro ${siege ? 'text-accent/70' : 'text-ink-dim'}`}>{sp}</span>
              </div>
              {ici.length > 0 && (
                <div className="mt-1 flex flex-wrap justify-center gap-1">
                  {ici.map((l) => (
                    <MonsterAvatar
                      key={l.uid}
                      monster={l.monster}
                      size={20}
                      element={false}
                      className={l.camp === 'ennemi' ? 'rounded-sm ring-1 ring-bad' : ''}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// L'ordre de tour : un jeton par premier tour, les deux camps entrelacés.
export function OrdreDeTour({ premiers, ligneParUid, className = '' }: { premiers: Action[]; ligneParUid: Map<string, Ligne>; className?: string }) {
  const st = useTraduction().speedTuning;
  return (
    <section className={`rounded-lg border border-border bg-panel ${className}`}>
      <div className="border-b border-border-soft px-4 py-2.5 text-micro font-semibold uppercase tracking-wider text-ink-dimmer">
        {st.ordreDeTour}
      </div>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3.5">
        {premiers.map((a, i) => {
          const l = ligneParUid.get(a.id);
          if (!l) return null;
          const adv = a.camp === 'ennemi';
          return (
            <span key={a.id} className="flex items-center gap-2">
              {i > 0 && <span className="text-ink-dimmer">→</span>}
              <Jeton
                icone={
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full text-micro font-bold text-bg ${
                        adv ? 'bg-bad' : 'bg-good'
                      }`}
                    >
                      {a.ordre}
                    </span>
                    <MonsterAvatar monster={l.monster} size={20} element={false} />
                  </span>
                }
                libelle={l.monster.name}
                detail={<span className="font-mono">{st.tick(a.tick)}</span>}
              />
            </span>
          );
        })}
      </div>
    </section>
  );
}

// La barre d'action par tick (résultat, lecture seule).
// `nbTicks` : les colonnes montrées — les 40 du moteur dans l'outil, les
// premières sur l'accueil.
export function TableauBarres({
  lignesTableau,
  ligneParUid,
  numAction,
  nbTicks = HORIZON_TICKS,
  debut = 1,
  refConteneur,
  onScroll,
}: {
  lignesTableau: LigneSim[];
  ligneParUid: Map<string, Ligne>;
  numAction: Map<string, number>;
  nbTicks?: number;
  // Le premier tick montré (`debutAffiche`) : 1 en siège.
  debut?: number;
  refConteneur?: (el: HTMLDivElement | null) => void;
  onScroll?: UIEventHandler<HTMLDivElement>;
}) {
  const st = useTraduction().speedTuning;
  return (
    <section className="rounded-lg border border-border bg-panel">
      <div className="border-b border-border-soft px-4 py-2.5 text-micro font-semibold uppercase tracking-wider text-ink-dimmer">
        {st.barres.titre}
        <span className="ml-2 font-normal normal-case tracking-normal text-ink-dimmer">{st.barres.sousTitre(HORIZON_TICKS)}</span>
      </div>
      <div className="overflow-x-auto" ref={refConteneur} onScroll={onScroll}>
        <table
          className={`table-fixed border-collapse font-mono text-xs [font-variant-numeric:tabular-nums] ${CLASSE_GRILLE}`}
          style={{ width: largeurTable(nbTicks) }}
        >
          <Colonnes nbTicks={nbTicks} />
          <TeteTicks premiere={st.barres.monstre} nbTicks={nbTicks} debut={debut} />
          <tbody>
            {lignesTableau.map((e) => {
              const l = ligneParUid.get(e.id);
              if (!l) return null;
              const adv = e.camp === 'ennemi';
              return (
                <tr key={e.id} className="border-b border-border-soft">
                  <CaseMonstre
                    monster={l.monster}
                    adv={adv}
                    marque={adv ? st.barres.adv : undefined}
                    detail={st.barres.parTick(e.incBase.toFixed(3))}
                  />
                  {ticksJusqua(nbTicks, debut).map((t) => {
                    const num = numAction.get(`${e.id}@${t}`);
                    const estAction = num != null;
                    const atb = e.trajectoire[t - 1];
                    // Les DEUX camps par une transparence de leur couleur : `accent-soft` était
                    // un fond opaque d'un côté et un voile de l'autre, deux
                    // intensités pour un même repère.
                    const fond = estAction ? (adv ? 'bg-bad/15' : 'bg-good/15') : '';
                    const encre = estAction
                      ? 'font-bold text-ink'
                      : atb != null && atb >= 100
                        ? 'text-ink' // barre pleine en attente de son tour
                        : 'text-ink-dim';
                    return (
                      <td key={t} className={`relative py-1.5 text-center ${fond} ${encre}`}>
                        {atb == null ? '' : atb.toFixed(3)}
                        {estAction && (
                          <span
                            className={`absolute -right-0.5 -top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full px-0.5 text-micro font-bold text-bg ${
                              adv ? 'bg-bad' : 'bg-good'
                            }`}
                          >
                            {num}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border-soft px-4 py-2.5 text-xs text-ink-dim">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded bg-good/25" /> {st.barres.equipeAgit}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded bg-bad/25" /> {st.barres.adversaireAgit}
        </span>
        <span>{st.barres.unParTick}</span>
      </div>
    </section>
  );
}
