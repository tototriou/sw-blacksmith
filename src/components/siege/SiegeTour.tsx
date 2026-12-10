// Une tour de la carte du siège et un joueur nommé avec sa guilde : les deux
// éléments que partagent le détail (SiegeStatistiques.tsx, SiegeCombat.tsx) et l'onglet
// « Carte » (SiegeEnDirect.tsx).

import { useTraduction } from '../../hooks/useLangue';
import { couleurDePosition, tourDeBase, type CarteSiege, type InfoGuilde } from '../../lib/siegeStatistiques';
import { FOND_GUILDE, TEXTE_GUILDE } from './SiegeGraphes';
import { EcussonTour } from './SiegeStatsElements';

// Un joueur et, à côté, le nom de sa guilde à la couleur de sa place sur la
// carte du jeu — seulement pour une AUTRE guilde : la mienne va de soi.
export function NomJoueur({ nom, guilde }: { nom: string; guilde: InfoGuilde | null }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-baseline gap-1">
      <span className="truncate">{nom}</span>
      {guilde && !guilde.mienne && <span className={`truncate text-xs font-semibold ${TEXTE_GUILDE[guilde.couleur]}`}>{guilde.nom}</span>}
    </span>
  );
}

// La base d'un combat comme la carte du jeu la montre (`tourDeBase`) :
// l'écusson de la tour — la forme du territoire, la couleur de la guilde qui la
// tient (`tenue`), numéro ou « QG » ; le détail et le numéro de base de la carte
// en infobulle et pour un lecteur d'écran. ⚠️ Au moment d'un combat, une tour est
// tenue par la guilde qui la DÉFEND. Un rang dont le numéro n'est pas relevé : la
// couleur et « Base n ». Une base hors des territoires connus : « Base n ». Le
// territoire se lit depuis ma place dans le siège (`mienne`) ; le numéro, de la
// carte (`carte` : saison ou tournoi).
// `muette` : posée dans une zone qui dit déjà la tour (son nom accessible).
export function Tour({
  base,
  mienne,
  carte,
  tenue,
  taille = 20,
  muette = false,
}: {
  base: number;
  mienne: number | null;
  carte: CarteSiege | null;
  tenue: InfoGuilde | null;
  taille?: number;
  muette?: boolean;
}) {
  const s = useTraduction().siegeStats;
  const t = tourDeBase(base, carte, mienne);
  const territoire = t && couleurDePosition(t.position, mienne, carte);
  if (!t || !territoire) return <span>{s.base(base)}</span>;
  const couleur = tenue?.couleur ?? territoire;
  const prise = couleur === territoire ? undefined : tenue?.nom;
  if (t.numero === null)
    return (
      <span className="inline-flex items-center gap-1" title={s.tourDetail(s.base(base), s.couleursGuilde[territoire], base, prise)}>
        <span className={`h-2 w-2 flex-none rounded-sm ${FOND_GUILDE[couleur]}`} aria-hidden="true" />
        {s.base(base)}
      </span>
    );
  const nom = t.numero === 'QG' ? s.qg : s.tour(t.numero);
  const detail = s.tourDetail(nom, s.couleursGuilde[territoire], base, prise);
  return (
    <span className="inline-flex items-center" {...(muette ? { 'aria-hidden': true } : { title: detail, role: 'img', 'aria-label': detail })}>
      <EcussonTour couleur={couleur} territoire={territoire} numero={t.numero === 'QG' ? s.qg : t.numero} taille={taille} />
    </span>
  );
}
