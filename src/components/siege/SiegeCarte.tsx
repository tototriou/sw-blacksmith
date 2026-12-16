// La CARTE d'un siège, à une heure donnée (docs/02-app/siege/statistiques-carte.md) :
// les tours à leur place sur la carte du jeu, et leurs chemins (src/lib/siegeCarte.ts).
//
// ⚠️ **Le décor est le nôtre** : un terrain dessiné ici, jamais l'image du jeu.
// Couleurs fixes (tokens `forge-*`), dans tous les thèmes : les couleurs des guildes
// y sont celles de la carte du jeu.
// ⚠️ **Tout suit la largeur de la carte** (`cqw`) : elle se lit en grand comme à côté
// du journal. Dans une fenêtre plus étroite que son minimum, elle défile.

import { memo, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { MessageSquare, Swords, X } from 'lucide-react';
import { useTraduction } from '../../hooks/useLangue';
import { cheminsDeLaCarte, HAUTEUR_CARTE, LARGEUR_CARTE, pointDeTour, type PointCarte } from '../../lib/siegeCarte';
import type { TerritoireEnDirect, TourEnDirect } from '../../lib/siegeEnDirect';
import { couleurDePosition, guildeDe, maPosition, tourDeBase, type CarteSiege, type CouleurGuilde, type InfoGuilde, type SiegeReleve } from '../../lib/siegeStatistiques';
import { ZoneCliquable } from '../../ui';
import { EcussonTour } from './SiegeStatsElements';

const SANS_REPLI: Map<number, InfoGuilde> = new Map();
const COULEURS = ['bleue', 'rouge', 'jaune'] as const;
const teinte = (c: CouleurGuilde) => `rgb(var(--forge-guilde-${c}))`;
const fixe = (nom: string, alpha = 1) => `rgb(var(--forge-${nom}) / ${alpha})`;
// Une taille à l'échelle de la carte, entre deux bornes lisibles.
const echelle = (min: number, cqw: number, max: number) => `clamp(${min}px, ${cqw}cqw, ${max}px)`;

// ⚠️ **Sur ordinateur, la carte tient dans la fenêtre** : sa largeur vient de la hauteur
// restante. 12 rem : la barre du haut, le bilan des guildes, et une marge. 44 rem : le
// minimum de la carte, ci-dessous.
export const LARGEUR_DE_LA_CARTE = {
  '--largeur-carte': `max(44rem, calc((100svh - 12rem) * ${LARGEUR_CARTE} / ${HAUTEUR_CARTE}))`,
} as CSSProperties;

export default function SiegeCarte({
  siege,
  carte,
  territoires,
  maintenant,
  minuterie,
  libelle,
  visee = null,
  onOuvrir,
}: {
  siege: SiegeReleve;
  carte: CarteSiege;
  territoires: TerritoireEnDirect[];
  // L'heure montrée.
  maintenant: number;
  // Le temps avant l'ouverture d'une tour.
  minuterie: (secondes: number) => string;
  libelle: (tour: TourEnDirect) => string;
  // La tour d'un évènement du journal, mise en avant.
  visee?: number | null;
  // Stable : les tours sont mémorisées.
  onOuvrir: (base: number) => void;
}) {
  const d = useTraduction().siegeStats.direct;
  const lue = visee === null ? null : tourDeBase(visee, carte, maPosition(siege));
  const couleurVisee = lue && couleurDePosition(lue.position, maPosition(siege), carte);
  const cible = lue && couleurVisee ? pointDeTour(carte, couleurVisee, lue.numero) : null;
  // La carte défile chez elle jusqu'à la tour ; la page, jamais.
  const cadre = useRef<HTMLDivElement>(null);
  const x = cible?.x ?? null;
  useEffect(() => {
    const el = cadre.current;
    if (el && x !== null) el.scrollLeft = (x / LARGEUR_CARTE) * el.scrollWidth - el.clientWidth / 2;
  }, [x, visee]);
  return (
    <div ref={cadre} className="overflow-x-auto" style={{ background: fixe('carte-sol') }}>
      <div
        className="relative w-full min-w-[44rem]"
        style={{ aspectRatio: `${LARGEUR_CARTE} / ${HAUTEUR_CARTE}`, containerType: 'inline-size' }}
        role="group"
        aria-label={d.carte}
      >
        <Decor carte={carte} />
        {cible && <Projecteur {...cible} />}
        {territoires.flatMap((t) => {
          const couleur = couleurDePosition(t.position, maPosition(siege), carte);
          if (!couleur) return [];
          return t.tours.flatMap((tour) => {
            const point = pointDeTour(carte, couleur, tour.numero);
            if (!point) return [];
            return [
              <TourSurCarte
                key={tour.base}
                tour={tour}
                x={point.x}
                y={point.y}
                territoire={couleur}
                tenue={guildeDe(siege, tour.guilde, SANS_REPLI)?.couleur ?? couleur}
                minuterie={tour.ouvre > maintenant ? minuterie(tour.ouvre - maintenant) : null}
                libelle={libelle(tour)}
                onOuvrir={onOuvrir}
              />,
            ];
          });
        })}
      </div>
    </div>
  );
}

// ⚠️ Mémorisée : l'horloge redessine la page ; seules les tours dont la minuterie
// change se redessinent.
const TourSurCarte = memo(function TourSurCarte({
  tour,
  x,
  y,
  territoire,
  tenue,
  minuterie,
  libelle,
  onOuvrir,
}: {
  tour: TourEnDirect;
  x: number;
  y: number;
  territoire: CouleurGuilde;
  tenue: CouleurGuilde;
  minuterie: string | null;
  libelle: string;
  onOuvrir: (base: number) => void;
}) {
  const s = useTraduction().siegeStats;
  const qg = tour.numero === 'QG';
  return (
    <ZoneCliquable
      onClick={() => onOuvrir(tour.base)}
      title={libelle}
      aria-label={libelle.replace('\n', ' · ')}
      className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-lg"
      style={{ left: `${(100 * x) / LARGEUR_CARTE}%`, top: `${(100 * y) / HAUTEUR_CARTE}%`, width: echelle(54, 7.4, 104) }}
      data-tour={tour.base}
    >
      <span className="relative" aria-hidden="true" style={{ width: qg ? echelle(48, 6.4, 88) : echelle(34, 4.5, 62) }}>
        <Batiment couleur={tenue} qg={qg} fermee={minuterie !== null} attaquable={tour.atteignable && minuterie === null && !qg} />
        {minuterie && (
          <span
            className="absolute left-1/2 top-0 -translate-x-1/2 rounded font-mono font-semibold tabular-nums"
            style={{ background: fixe('bg', 0.85), color: fixe('warn'), fontSize: echelle(10, 1.25, 15), padding: '0 0.35em', lineHeight: 1.4 }}
          >
            {minuterie}
          </span>
        )}
        {(tour.croix || tour.enCours > 0) && (
          <Reperes cote="gauche" bas={minuterie !== null}>
            {tour.enCours > 0 && (
              <Rond fond={fixe('accent')} encre={fixe('accent-ink')}>
                <Swords size="70%" />
              </Rond>
            )}
            {tour.croix && (
              <Rond fond={fixe('bad')} encre={fixe('bad-ink')}>
                <X size="78%" strokeWidth={3.5} />
              </Rond>
            )}
          </Reperes>
        )}
        {(tour.tag !== null || tour.messages.length > 0) && (
          <Reperes cote="droite" bas={minuterie !== null}>
            {tour.tag !== null && (
              <Rond fond={fixe('warn')} encre={fixe('bg')}>
                {tour.tag}
              </Rond>
            )}
            {tour.messages.length > 0 && (
              <Rond fond={fixe('ink')} encre={fixe('bg')}>
                <MessageSquare size="62%" strokeWidth={3} />
              </Rond>
            )}
          </Reperes>
        )}
      </span>
      <span className="-mt-0.5 flex items-center gap-0.5" aria-hidden="true">
        <span className="flex flex-none" style={{ width: echelle(18, 2.4, 32) }}>
          <EcussonTour couleur={tenue} territoire={territoire} numero={qg ? s.qg : (tour.numero ?? '')} taille="100%" />
        </span>
        {tour.defenses.length > 0 && <Barre tour={tour} couleur={tenue} />}
      </span>
    </ZoneCliquable>
  );
});

// Les défenses de la tour, une case chacune : pleine debout, orange en combat, vide
// abattue.
function Barre({ tour, couleur }: { tour: TourEnDirect; couleur: CouleurGuilde }) {
  const rang = { debout: 0, enCours: 1, abattue: 2 } as const;
  const fond = { debout: teinte(couleur), enCours: fixe('accent'), abattue: fixe('border-soft') } as const;
  return (
    <span className="flex gap-px rounded-sm p-px" style={{ background: fixe('bg') }}>
      {[...tour.defenses]
        .sort((a, b) => rang[a.statut] - rang[b.statut])
        .map((x) => (
          <span key={x.deck} style={{ background: fond[x.statut], width: echelle(6, 0.85, 11), height: echelle(5, 0.7, 9) }} />
        ))}
    </span>
  );
}

// `bas` : sous la minuterie, qui tient toute la largeur de la tour.
function Reperes({ cote, bas, children }: { cote: 'gauche' | 'droite'; bas: boolean; children: ReactNode }) {
  return <span className={`absolute ${bas ? 'top-[45%]' : 'top-0'} flex flex-col gap-0.5 ${cote === 'gauche' ? 'right-full -mr-2' : 'left-full -ml-2'}`}>{children}</span>;
}

function Rond({ fond, encre, children }: { fond: string; encre: string; children: ReactNode }) {
  return (
    <span
      className="flex items-center justify-center rounded-full font-bold leading-none"
      style={{ background: fond, color: encre, width: echelle(15, 1.8, 24), height: echelle(15, 1.8, 24), fontSize: echelle(10, 1.2, 15) }}
    >
      {children}
    </span>
  );
}

// Une tour, ou le château du QG, à la couleur de la guilde qui la tient. Un anneau à
// son pied : attaquable maintenant. Pâle et échafaudée : pas encore.
function Batiment({ couleur, qg, fermee, attaquable }: { couleur: CouleurGuilde; qg: boolean; fermee: boolean; attaquable: boolean }) {
  const mur = teinte(couleur);
  const ombre = fixe('bg', 0.35);
  const nuit = fixe('bg');
  return (
    <svg viewBox={qg ? '0 0 52 46' : '0 0 38 40'} className="block w-full">
      <ellipse cx={qg ? 26 : 19} cy={qg ? 41 : 36} rx={qg ? 25 : 17} ry={4} fill={fixe('bg', 0.45)} />
      {attaquable && <ellipse cx={19} cy={34} rx={18} ry={5} fill={fixe('accent', 0.3)} stroke={fixe('accent')} strokeWidth={2} />}
      {qg ? (
        <g stroke={nuit} strokeWidth={1.4} strokeLinejoin="round" fill={mur}>
          <path d="M3 40V22h3v-3h3v3h3v-3h3v3h22v-3h3v3h3v-3h3v3h3v18Z" />
          <path d="M18 40V10h3V6h4v4h2V6h4v4h3v30Z" />
          <path d="M26 40h8V10h-3V6h-4v4h-1Z" fill={ombre} stroke="none" />
          <path d="M22.5 40v-7a3.5 3.5 0 0 1 7 0v7Z" fill={nuit} />
        </g>
      ) : (
        <g stroke={nuit} strokeWidth={1.4} strokeLinejoin="round" fill={mur} opacity={fermee ? 0.6 : 1}>
          <path d="M6 37V29h26v8Z" />
          <path d="M10 33V13H7V5h4v3h4V5h8v3h4V5h4v8h-3v20Z" />
          <path d="M19 33h9V13h3V5h-4v3h-4V5h-4Z" fill={ombre} stroke="none" />
          <path d="M17 24v-4a2 2 0 0 1 4 0v4Z" fill={nuit} />
        </g>
      )}
      {fermee && !qg && <path d="M5 37V9M33 37V9M3 17h32M3 27h32" stroke={fixe('ink-dimmer')} strokeWidth={1.4} fill="none" />}
    </svg>
  );
}

// La tour d'un évènement : le terrain s'assombrit autour d'elle, un anneau la cerne.
// Sous les tours : aucune n'est cachée ni assombrie.
function Projecteur({ x, y }: PointCarte) {
  return (
    <svg viewBox={`0 0 ${LARGEUR_CARTE} ${HAUTEUR_CARTE}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" data-tour-visee>
      <defs>
        <radialGradient id="carte-siege-projecteur" gradientUnits="userSpaceOnUse" cx={x} cy={y} r={130}>
          <stop offset="0.4" stopColor={fixe('bg')} stopOpacity={0} />
          <stop offset="1" stopColor={fixe('bg')} stopOpacity={0.6} />
        </radialGradient>
      </defs>
      <rect width={LARGEUR_CARTE} height={HAUTEUR_CARTE} fill="url(#carte-siege-projecteur)" />
      <circle cx={x} cy={y} r={52} fill={fixe('ink', 0.3)} stroke={fixe('bg')} strokeWidth={8} />
      <circle cx={x} cy={y} r={52} fill="none" stroke={fixe('ink')} strokeWidth={4} />
    </svg>
  );
}

// ── Le décor ────────────────────────────────────────────────────────────

// Une courbe douce d'une tour à l'autre, toujours la même pour un même chemin.
function trace([a, b]: [PointCarte, PointCarte], i: number) {
  const pli = (i % 2 ? 1 : -1) * 0.08;
  return `M${a.x} ${a.y}Q${(a.x + b.x) / 2 - (b.y - a.y) * pli} ${(a.y + b.y) / 2 + (b.x - a.x) * pli} ${b.x} ${b.y}`;
}

// Arbres, reliefs et lacs semés à l'écart des tours et des chemins : un tirage fixe,
// pour la même carte à chaque ouverture.
function semer(chemins: [PointCarte, PointCarte][]): { x: number; y: number; genre: number }[] {
  let graine = 7;
  const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  const loin = (x: number, y: number) =>
    chemins.every(([a, b]) => {
      const longueur2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / longueur2));
      const duChemin = Math.hypot(x - a.x - t * (b.x - a.x), y - a.y - t * (b.y - a.y));
      return duChemin > 22 && Math.hypot(x - a.x, y - a.y) > 50 && Math.hypot(x - b.x, y - b.y) > 50;
    });
  const semes: { x: number; y: number; genre: number }[] = [];
  for (let i = 0; i < 2500 && semes.length < 170; i++) {
    const x = Math.round(12 + hasard() * (LARGEUR_CARTE - 24));
    const y = Math.round(20 + hasard() * (HAUTEUR_CARTE - 30));
    const genre = Math.floor(hasard() * 4.35);
    if (loin(x, y) && semes.every((s) => Math.hypot(s.x - x, s.y - y) > 18)) semes.push({ x, y, genre });
  }
  return semes.sort((a, b) => a.y - b.y);
}

const sapin = (x: number, y: number) => `M${x} ${y - 13}L${x + 7} ${y + 1}H${x + 3}L${x + 8} ${y + 9}H${x - 8}L${x - 3} ${y + 1}H${x - 7}Z`;
const FORME_DECOR = [
  (x: number, y: number) => `M${x - 11} ${y + 8}L${x} ${y - 13}L${x + 11} ${y + 8}Z`,
  sapin,
  sapin,
  (x: number, y: number) => `M${x - 6} ${y + 5}L${x - 2} ${y - 4}L${x + 3} ${y - 2}L${x + 7} ${y + 5}Z`,
  (x: number, y: number) => `M${x - 17} ${y}C${x - 14} ${y - 9} ${x + 2} ${y - 8} ${x + 8} ${y - 6}C${x + 22} ${y - 3} ${x + 18} ${y + 8} ${x + 4} ${y + 8}C${x - 8} ${y + 9} ${x - 19} ${y + 7} ${x - 17} ${y}Z`,
];
const FOND_DECOR = ['carte-relief', 'carte-bois', 'carte-bois', 'carte-relief', 'carte-eau'];

const Decor = memo(function Decor({ carte }: { carte: CarteSiege }) {
  const chemins = cheminsDeLaCarte(carte);
  const lignes = chemins.map(trace).join('');
  const territoires = COULEURS.flatMap((c) => {
    const qg = pointDeTour(carte, c, 'QG');
    return qg ? [{ c, qg }] : [];
  });
  return (
    <svg viewBox={`0 0 ${LARGEUR_CARTE} ${HAUTEUR_CARTE}`} className="absolute inset-0 h-full w-full" aria-hidden="true">
      <defs>
        {territoires.map(({ c, qg }) => (
          <radialGradient key={c} id={`carte-siege-${c}`} gradientUnits="userSpaceOnUse" cx={qg.x} cy={qg.y} r={430}>
            <stop offset="0" stopColor={teinte(c)} stopOpacity={0.45} />
            <stop offset="1" stopColor={teinte(c)} stopOpacity={0} />
          </radialGradient>
        ))}
      </defs>
      <rect width={LARGEUR_CARTE} height={HAUTEUR_CARTE} fill={fixe('carte-sol')} />
      {territoires.map(({ c }) => (
        <rect key={c} width={LARGEUR_CARTE} height={HAUTEUR_CARTE} fill={`url(#carte-siege-${c})`} />
      ))}
      <path d={lignes} fill="none" stroke={fixe('bg', 0.35)} strokeWidth={8} strokeLinecap="round" />
      <path d={lignes} fill="none" stroke={fixe('carte-chemin')} strokeWidth={4.5} strokeLinecap="round" />
      <g stroke={fixe('bg', 0.4)} strokeWidth={1} strokeLinejoin="round">
        {semer(chemins).map(({ x, y, genre }) => (
          <path key={`${x}-${y}`} d={FORME_DECOR[genre](x, y)} fill={fixe(FOND_DECOR[genre])} />
        ))}
      </g>
    </svg>
  );
});
