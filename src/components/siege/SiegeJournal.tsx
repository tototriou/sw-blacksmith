// Le JOURNAL d'un siège, à côté de sa carte : ses combats et ses prises de tours, du
// plus récent au plus ancien, jusqu'à l'heure montrée. Toucher une ligne mène la
// frise à cette heure et montre sa tour sur la carte ; la retoucher ne la montre plus.
// ⚠️ Sous la liste, une place réservée montre les équipes du combat touché : rien ne bouge.

import { memo, useCallback, useMemo, useState } from 'react';
import { useTraduction } from '../../hooks/useLangue';
import { cleDeLEvenement, combatDeLEvenement, evenementsDuSiege, filtrerEvenements, type EvenementDuSiege, type FiltreEvenements } from '../../lib/siegeEnDirect';
import { carteDuSiege, couleurDePosition, guildeDe, maPosition, nomDuJoueur, tourDeBase, type InfoGuilde, type SiegeReleve } from '../../lib/siegeStatistiques';
import { Bouton, Segmented, ZoneCliquable } from '../../ui';
import { CarteCombat } from './SiegeCombat';
import { tempsEcoule } from './SiegeFrise';
import { FOND_GUILDE } from './SiegeGraphes';
import type { ParCom2us } from './SiegeStatsElements';

// Ce que la liste montre d'abord, et ce que « voir plus » ajoute.
export const EVENEMENTS_PAR_PAGE = 100;
const FILTRES: FiltreEvenements[] = ['tous', 'gagnes', 'perdus', 'prises'];
const SANS_REPLI: Map<number, InfoGuilde> = new Map();

// Le nom d'une tour et de son territoire : « Rouge 9 ». Stable : les lignes sont
// mémorisées.
export function useNomCourtDeTour(siege: SiegeReleve) {
  const s = useTraduction().siegeStats;
  const carte = carteDuSiege(siege);
  const mienne = maPosition(siege);
  return useCallback(
    (base: number) => {
      const t = tourDeBase(base, carte, mienne);
      const couleur = t && couleurDePosition(t.position, mienne, carte);
      return t && couleur && t.numero !== null ? s.direct.tourCourte(s.couleursGuilde[couleur], t.numero === 'QG' ? s.qg : String(t.numero)) : s.base(base);
    },
    [s, carte, mienne]
  );
}

const SiegeJournal = memo(function SiegeJournal({
  siege,
  debut,
  jusqua,
  choisi,
  parCom2us,
  onEvenement,
}: {
  siege: SiegeReleve;
  debut: number;
  // L'heure montrée ; `null` : tout.
  jusqua: number | null;
  // Celui que la carte montre.
  choisi: EvenementDuSiege | null;
  parCom2us: ParCom2us;
  // Stable : les lignes sont mémorisées.
  onEvenement: (e: EvenementDuSiege) => void;
}) {
  const s = useTraduction().siegeStats;
  const d = s.direct;
  const [filtre, setFiltre] = useState<FiltreEvenements>('tous');
  const [pages, setPages] = useState(1);
  const tous = useMemo(() => evenementsDuSiege(siege), [siege]);
  // La place de chacun dans le siège : sa clé, la même d'une heure à l'autre.
  const rangs = useMemo(() => new Map(tous.map((e, i) => [e, i])), [tous]);
  const filtres = useMemo(() => filtrerEvenements(tous, filtre).reverse(), [tous, filtre]);
  const liste = useMemo(() => (jusqua === null ? filtres : filtres.filter((e) => e.t <= jusqua)), [filtres, jusqua]);
  const visibles = liste.slice(0, pages * EVENEMENTS_PAR_PAGE);
  const nomDeTour = useNomCourtDeTour(siege);
  const cleChoisie = choisi && cleDeLEvenement(choisi);
  const combat = choisi && combatDeLEvenement(siege, choisi);
  const choisir = (f: FiltreEvenements) => {
    setFiltre(f);
    setPages(1);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-border-soft px-3 py-2">
        <Segmented<FiltreEvenements> size="lg" value={filtre} onChange={choisir} options={FILTRES.map((key) => ({ key, label: d.filtres[key] }))} />
      </div>
      {visibles.length === 0 ? (
        <p className="px-4 py-3 text-sm text-ink-dim">{d.aucunEvenement}</p>
      ) : (
        <ol className="min-h-0 flex-1 divide-y divide-border-soft overflow-y-auto">
          {visibles.map((e) => (
            <Ligne key={rangs.get(e)} e={e} siege={siege} debut={debut} nomDeTour={nomDeTour} choisie={cleDeLEvenement(e) === cleChoisie} onEvenement={onEvenement} />
          ))}
          {liste.length > visibles.length && (
            <li className="flex justify-center p-2">
              <Bouton taille="sm" fond="vide" libelle={d.voirPlus(liste.length - visibles.length)} onClick={() => setPages((n) => n + 1)} />
            </li>
          )}
        </ol>
      )}
      <div className="flex h-44 flex-none flex-col justify-center gap-1 overflow-y-auto border-t border-border px-2 py-2" data-combat-choisi>
        {choisi?.genre === 'prise' && combat && <p className="px-1 text-xs text-ink-dim">{d.combatDeLaPrise}</p>}
        {combat ? (
          <CarteCombat combat={combat} siege={siege} guildes={SANS_REPLI} parCom2us={parCom2us} avecAttaquant />
        ) : (
          <p className="px-2 text-center text-sm text-ink-dim">{choisi ? d.priseSansCombat : d.combatAChoisir}</p>
        )}
      </div>
    </div>
  );
});
export default SiegeJournal;

// ⚠️ Mémorisée : pendant la lecture, seules les nouvelles lignes se dessinent.
const Ligne = memo(function Ligne({ e, siege, debut, nomDeTour, choisie, onEvenement }: { e: EvenementDuSiege; siege: SiegeReleve; debut: number; nomDeTour: (base: number) => string; choisie: boolean; onEvenement: (e: EvenementDuSiege) => void }) {
  const s = useTraduction().siegeStats;
  const d = s.direct;
  const nom = (id: number) => nomDuJoueur(siege, id) || s.joueurInconnu;
  const guilde = guildeDe(siege, e.genre === 'prise' ? e.guilde : e.combat.guildeAttaquante, SANS_REPLI);
  const ou = e.genre === 'prise' ? nomDeTour(e.base) : e.combat.base === null ? null : nomDeTour(e.combat.base);
  let texte: string;
  let ton: string;
  if (e.genre === 'prise') {
    texte = d.prise(guilde?.nom ?? s.guildeInconnue, ou ?? '');
    ton = 'text-warn font-semibold';
  } else {
    const x = e.combat;
    texte =
      x.victoire === true ? d.gagne(nom(x.attaquant), nom(x.defenseur), ou) : x.victoire === false ? d.perd(nom(x.attaquant), nom(x.defenseur), ou) : d.affronte(nom(x.attaquant), nom(x.defenseur), ou);
    ton = x.victoire === true ? 'text-good' : x.victoire === false ? 'text-bad' : 'text-ink-dim';
  }
  return (
    <li>
      <ZoneCliquable
        onClick={() => onEvenement(e)}
        aria-pressed={choisie}
        className={`flex w-full min-w-0 items-baseline gap-2 px-3 py-1.5 text-left text-sm ${choisie ? 'bg-accent-soft' : 'hoverable:bg-panel2'}`}
      >
        <span className="w-14 flex-none text-right font-mono text-xs tabular-nums text-ink-dim">{tempsEcoule(e.t - debut)}</span>
        <span className={`h-2 w-2 flex-none rounded-full ${guilde ? FOND_GUILDE[guilde.couleur] : 'bg-border'}`} title={guilde?.nom} />
        <span className={`min-w-0 break-words ${ton}`}>{texte}</span>
      </ZoneCliquable>
    </li>
  );
});
