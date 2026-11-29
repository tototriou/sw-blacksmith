// Rendu SVG (sobre) d'une ou plusieurs courbes d'efficience de runes.
// Ordonnée = efficience (%), abscisse = nombre de runes (rang cumulé).
// Réutilisé par « Courbes » (une série) et « Comparaison » (plusieurs séries).

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, X } from 'lucide-react';
import { RuneDetail } from '../../types';
import { RuneDetailBox } from '../PieceDetail';
import RuneSlotIcon from '../RuneSlotIcon';
import { useScrollBloque } from '../../hooks/useScrollBloque';
import { choixAuRang, suivreChoix, type ChoixCourbe } from '../../lib/courbeChoix';
import { BoutonIcone } from '../../ui';
import { useTraduction } from '../../hooks/useLangue';
import { nomSet } from '../../i18n/jeu';
import { fenetreDe, pointDansSvg, useGestesGraphe, useVueGraphe, type AxeZoom, type Reperage } from '../../hooks/useZoomGraphe';
import { graduations } from '../../lib/zoomGraphe';
import BoutonVueEntiere from '../BoutonVueEntiere';

export interface CurveSeries {
  name: string;
  effs: number[]; // efficiences (%), triées décroissant, déjà limitées à l'affichage
  color: string;
  own: boolean; // true = ma courbe (aire + trait plus épais)
  // ⚠️ Runes ALIGNÉES sur `effs`, même index, même tri — facultatif : une courbe
  // importée d'un ami ne transporte que des valeurs, jamais ses runes. Quand
  // elles sont là, un clic sur le graphe ouvre celle du point visé ; sinon le
  // graphe reste en lecture seule, sans rien annoncer de cliquable.
  runes?: RuneDetail[];
  // `false` = valeurs NON triées (potentiels lus « rune à rune », alignés sur
  // le classement d'une autre courbe) : tracé en segments droits. Le lissage
  // de Catmull-Rom, fait pour une courbe monotone, dépasserait chaque pic et
  // inventerait des valeurs qu'aucune rune n'a.
  lisse?: boolean;
}

// Le tracé d'une série : lissé si elle est triée, en segments droits sinon.
function tracer(s: CurveSeries, pts: Pt[]): string {
  if (s.lisse !== false) return smoothPath(pts);
  return pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

const W = 820;
const H = 380;
const PAD_L = 52;
const PAD_R = 18;
const PAD_T = 20;
const PAD_B = 42;
const IW = W - PAD_L - PAD_R;
const IH = H - PAD_T - PAD_B;

// ⚠️ Définie dans curveColors.ts, aux côtés de la palette d'import : c'est la
// seule place d'où l'on voit qu'elle ne doit figurer dans aucune des deux.
// Réexportée ici parce que les appelants la lisent historiquement d'ici.
// (Importée ET réexportée : `export … from` ne l'introduirait pas ici, or le
// dégradé sous la courbe du joueur s'en sert juste en dessous.)
import { OWN_COLOR } from './curveColors';
export { OWN_COLOR };

interface Pt {
  x: number;
  y: number;
}

function smoothPath(pts: Pt[]): string {
  if (pts.length < 2) return pts.length ? `M${pts[0].x},${pts[0].y}` : '';
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

// ⚠️ **Échantillonne la FENÊTRE visible, pas tout le classement** (plus un rang
// de chaque côté, pour que le tracé sorte du cadre au lieu de s'y arrêter).
// Sur trois mille runes, un point sur treize suffit à la vue entière ; zoomé sur
// cinquante rangs, ce même pas n'en laissait que quatre — la courbe devenait une
// ligne brisée qui ne passait plus par les runes.
function downsample(effs: number[], toX: (i: number) => number, toY: (e: number) => number, i0: number, i1: number): Pt[] {
  const n = effs.length;
  if (n === 0) return [];
  const debut = Math.max(0, Math.floor(i0) - 1);
  const fin = Math.min(n - 1, Math.ceil(i1) + 1);
  if (fin < debut) return [];
  const MAXP = 240;
  const step = Math.max(1, Math.ceil((fin - debut + 1) / MAXP));
  const out: Pt[] = [];
  for (let i = debut; i <= fin; i += step) out.push({ x: toX(i), y: toY(effs[i]) });
  if (out[out.length - 1].x !== toX(fin)) out.push({ x: toX(fin), y: toY(effs[fin]) });
  return out;
}

// `yLabel` / `unit` : le graphe sert aussi bien à l'efficience qu'au score SW.
// `ordreCartes` : l'ordre des cartes ouvertes au clic — par valeur décroissante
// (Comparaison : des comptes différents, lus comme les courbes au point X), ou
// dans l'ordre des séries (Courbes : Actuelle, Héro, Légend, toujours à la même
// place d'un rang à l'autre).
export default function CurveChart({
  series,
  yLabel,
  unit = '%',
  ordreCartes = 'valeur',
  valeursRune,
  aide,
}: {
  // L'aide du graphe (un `HelpPopover`), posée dans son coin haut, au-dessus de
  // « Revenir à la vue entière » : les commandes du graphe sur une verticale.
  aide?: ReactNode;
  series: CurveSeries[];
  yLabel?: string;
  unit?: string; // suffixe des valeurs (graduations et infobulle)
  ordreCartes?: 'valeur' | 'series';
  // Les valeurs à lire sur la fiche d'une rune, au lieu de la seule valeur de
  // la courbe qui l'a désignée (Courbes : actuelle, potentiel héroïque,
  // potentiel légendaire). `name` relie une valeur à sa série : celles des
  // courbes qui désignent la rune sont mises en avant.
  valeursRune?: (rune: RuneDetail) => { name: string; color: string; val: number }[];
}) {
  const textes = useTraduction();
  const jeu = textes.jeu;
  const k = textes.courbes;
  const axeY = yLabel ?? k.axeEfficience;
  const [hover, setHover] = useState<number | null>(null);
  // Rang cliqué, avec la rune qui l'occupe (`null` = fermé). Le rang se lit
  // sur toutes les courbes à la fois ; ⚠️ quand les courbes se recalculent (une
  // rune montée change de rang), le choix SUIT SA RUNE (src/lib/courbeChoix.ts).
  const [choisi, setChoisi] = useState<ChoixCourbe | null>(null);
  const seriesCourantes = useRef(series);
  seriesCourantes.current = series;
  const choisir = (rang: number) => choixAuRang(seriesCourantes.current, rang);
  // Avant le dessin : la courbe recalculée ne montre jamais, même une image,
  // l'autre rune venue au rang.
  useLayoutEffect(() => setChoisi((c) => suivreChoix(c, series)), [series]);

  // ── Plein écran ────────────────────────────────────────────────────────────
  //
  // ⚠️ **Le graphe garde son gabarit de 820 × 380**, sur téléphone comme sur
  // bureau. Il y est donc réduit à 42 % — les graduations écrites en 11 px
  // arrivent à 4,6 px. Plutôt que de redessiner un second graphe pour l'écran
  // étroit, on donne le moyen de le lire EN GRAND : un téléphone tourné offre
  // 844 px de large, soit à peu près la largeur pour laquelle ce graphe est
  // dessiné.
  const [pleinEcran, setPleinEcran] = useState(false);

  // Dimensions de l'écran, relues aux changements d'orientation.
  // ⚠️ `orientationchange` NE SUFFIT PAS, et `resize` non plus tout seul :
  // suivant les navigateurs, l'un des deux arrive avant que les dimensions
  // soient à jour. On écoute les deux — la lecture est idempotente.
  const [ecran, setEcran] = useState(() =>
    typeof window === 'undefined'
      ? { w: 820, h: 380 }
      : { w: window.innerWidth, h: window.innerHeight }
  );
  useEffect(() => {
    if (!pleinEcran) return;
    const relire = () => setEcran({ w: window.innerWidth, h: window.innerHeight });
    relire();
    window.addEventListener('resize', relire);
    window.addEventListener('orientationchange', relire);
    return () => {
      window.removeEventListener('resize', relire);
      window.removeEventListener('orientationchange', relire);
    };
  }, [pleinEcran]);

  // ⚠️ **On TOURNE le graphe plutôt que de forcer l'appareil.** Verrouiller
  // l'orientation (`screen.orientation.lock`) exige le plein écran natif, que
  // Safari iOS n'accorde qu'à la vidéo : le geste aurait marché sur un
  // téléphone et pas sur l'autre. Une rotation CSS donne le même résultat
  // partout, et l'appareil tourné physiquement reste correct — on ne tourne
  // QUE si l'écran est encore en portrait.
  const tourne = pleinEcran && ecran.h > ecran.w;

  // ── Zoom et déplacement (src/hooks/useZoomGraphe.ts) ───────────────────────
  //
  // ⚠️ **Le zoom est FAIT ICI, pas délégué au navigateur.** `index.html` pose
  // `maximum-scale=1` pour empêcher Safari iOS de zoomer tout seul quand on
  // met un champ au point — une contrainte pesée et documentée là-bas, qu'on
  // ne défait pas pour un graphe. Molette, glisser et pincement agissent donc
  // sur les FENÊTRES du dessin (rangs et valeurs) : identique sur tous les
  // navigateurs, et rien n'est retiré au reste de l'application.
  //
  // À la souris : molette et glisser, dans la page. Au doigt : le pincement, en
  // plein écran seulement — dans la page, deux doigts font défiler.
  const vueZoom = useVueGraphe();

  // Bornes de toutes les données : X (nb max de runes), Y (min→max global,
  // arrondis à la dizaine). Calculées AVANT le retour « aucune rune », les
  // gestes en ont besoin à chaque rendu.
  const active = series.filter((s) => s.effs.length > 0);
  let maxLen = 1;
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of active) {
    maxLen = Math.max(maxLen, s.effs.length);
    hi = Math.max(hi, s.effs[0]);
    lo = Math.min(lo, s.effs[s.effs.length - 1]);
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) [lo, hi] = [0, 10];
  lo = Math.floor(lo / 10) * 10;
  hi = Math.ceil(hi / 10) * 10;
  if (hi <= lo) hi = lo + 10;
  // ⚠️ Planchers : 5 rangs (en dessous, la courbe n'est plus qu'un segment entre
  // deux runes), et un cinquantième de l'échelle verticale.
  const axeRangs: AxeZoom = { etendue: { min: 0, max: maxLen - 1 }, largeurMin: 5 };
  const axeValeurs: AxeZoom = { etendue: { min: lo, max: hi }, largeurMin: (hi - lo) / 50 };

  // Un point de l'écran, en fractions de l'aire de tracé (survol et gestes) ;
  // par la matrice du SVG, que le plein écran tourne (voir `pointDansSvg`).
  function versRepere(clientX: number, clientY: number): Reperage | null {
    const p: DOMPoint | null = pointDansSvg(zoom.ref.current, clientX, clientY);
    return p ? { fx: (p.x - PAD_L) / IW, fy: (PAD_T + IH - p.y) / IH, bande: 'y' } : null;
  }
  const zoom = useGestesGraphe<SVGSVGElement>({
    etat: vueZoom,
    axeX: axeRangs,
    axesY: { y: axeValeurs },
    pincement: pleinEcran,
    reperer: versRepere,
  });

  // ⚠️ Le zoom se remet à plat en QUITTANT le plein écran : la fenêtre réduite
  // n'a de sens que dans le grand format. Gardée, on serait revenu à la page
  // sur un graphe montrant cinquante runes sans rien qui dise pourquoi.
  const reinitialiserZoom = useRef(vueZoom.reinitialiser);
  reinitialiserZoom.current = vueZoom.reinitialiser;
  const etaitPleinEcran = useRef(pleinEcran);
  useEffect(() => {
    if (etaitPleinEcran.current && !pleinEcran) reinitialiserZoom.current();
    etaitPleinEcran.current = pleinEcran;
  }, [pleinEcran]);

  useScrollBloque(pleinEcran);

  // Échap ferme le plein écran avant le détail : c'est la couche du dessus.
  useEffect(() => {
    if (!pleinEcran) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setPleinEcran(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pleinEcran]);

  // Échap ferme ; les flèches ← → parcourent le classement. Le clavier double
  // les boutons plutôt que de les remplacer : on garde la main sur la souris
  // quand on vient de cliquer un point.
  const nbRangs = series.reduce((m, s) => (s.runes?.length ? Math.max(m, s.effs.length) : m), 0);
  useEffect(() => {
    if (choisi == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChoisi(null);
      else if (e.key === 'ArrowLeft')
        setChoisi((c) => (c && c.rang > 0 ? choisir(c.rang - 1) : c));
      else if (e.key === 'ArrowRight')
        setChoisi((c) => (c && c.rang < nbRangs - 1 ? choisir(c.rang + 1) : c));
      else return;
      // Seulement pour les touches qu'on traite : ne pas confisquer le reste.
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [choisi, nbRangs]);

  if (active.length === 0) {
    return <p className="text-ink-dim text-sm">{k.aucuneRune}</p>;
  }

  // Fenêtres visibles : rangs et valeurs. Toutes les courbes partagent les
  // deux échelles — deux points à la même hauteur valent toujours la même
  // chose, zoomé ou non.
  const fenX = fenetreDe(vueZoom.vue.x, axeRangs);
  const fenY = fenetreDe(vueZoom.vue.y.y, axeValeurs);
  const i0 = fenX.min;
  const i1 = fenX.max;
  const span = Math.max(1e-6, i1 - i0);
  const y0 = fenY.min;
  const y1 = fenY.max;

  const x = (i: number) => PAD_L + (maxLen <= 1 ? IW / 2 : ((i - i0) / span) * IW);
  const y = (e: number) => PAD_T + IH - ((e - y0) / (y1 - y0)) * IH;

  // Graduations sur les FENÊTRES visibles, pas sur toutes les données : zoomé
  // sur les cent premières runes, l'axe doit les compter, pas continuer à
  // afficher « 3 000 » à droite ; zoomé sur deux points d'efficience, il garde
  // ses décimales.
  const { valeurs: yTicks, decimales: yDecimales } = graduations(fenY, 5);
  const xTickCount = Math.min(6, maxLen);
  const xTicks = [
    ...new Set(Array.from({ length: xTickCount }, (_, k) => Math.round(i0 + (k / (xTickCount - 1 || 1)) * span))),
  ];

  const me = active.find((s) => s.own);

  // Survol : le rang sous le pointeur. Un mouvement qui appartient à un geste
  // (glisser, pincer) ne survole pas : la ligne de visée suivrait la main au
  // lieu de la courbe.
  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    if (zoom.gestes.onPointerMove(e)) {
      setHover(null);
      return;
    }
    const r = versRepere(e.clientX, e.clientY);
    if (!r) return;
    const frac = maxLen <= 1 ? 0 : r.fx;
    setHover(Math.max(0, Math.min(maxLen - 1, Math.round(i0 + frac * span))));
  }

  // Séries disposant d'une valeur au point survolé, ordonnées comme les courbes
  // (la plus haute en premier) au point X.
  const hoverSeries =
    hover != null
      ? active
          .filter((s) => hover < s.effs.length)
          .map((s) => ({ s, val: s.effs[hover] }))
          .sort((a, b) => b.val - a.val)
      : [];

  // Séries qui portent leurs runes : ce sont les seules ouvrables. Une courbe
  // PARTAGÉE n'a que des valeurs ; un fichier de compte, lui, porte ses runes.
  const ouvrables = active.filter((s) => s.runes?.length);
  const cliquable = ouvrables.length > 0;

  // ⚠️ TOUTES les runes du rang choisi, une par courbe ouvrable — pas seulement
  // celle de la courbe la plus proche du clic. C'est tout l'intérêt en
  // comparaison : « à ma 12ᵉ meilleure rune, qu'ont-ils, eux ? ». N'en montrer
  // qu'une obligeait à recliquer chaque courbe pour la même question.
  //
  // Ordonnées par valeur décroissante, comme les courbes au point X et comme
  // l'infobulle de survol — ou dans l'ordre des séries (`ordreCartes`).
  const runesChoisies = (() => {
    if (choisi == null) return [];
    const lues = ouvrables
      .filter((s) => choisi.rang < (s.runes?.length ?? 0))
      .map((s) => ({ serie: s, rune: s.runes![choisi.rang], val: s.effs[choisi.rang] }));
    return ordreCartes === 'valeur' ? lues.sort((a, b) => b.val - a.val) : lues;
  })();

  // ⚠️ UNE carte par RUNE, pas par courbe : deux courbes qui désignent la même
  // rune à ce rang (lecture « rune à rune », où les trois parlent de la même)
  // la partagent, avec une ligne par courbe. Trois fiches identiques côte à côte
  // ne diraient rien de plus. Même objet = même rune : deux fichiers de compte
  // en comparaison ne partagent jamais leurs objets, même pour un même `id`.
  const cartes: { rune: RuneDetail; lignes: { serie: CurveSeries; val: number }[] }[] = [];
  for (const { serie, rune, val } of runesChoisies) {
    const carte = cartes.find((c) => c.rune === rune);
    if (carte) carte.lignes.push({ serie, val });
    else cartes.push({ rune, lignes: [{ serie, val }] });
  }

  // Combien de rangs on peut parcourir : la plus longue des courbes ouvrables.
  // ⚠️ Le max et non le min : une courbe plus courte s'arrête simplement d'être
  // affichée, elle ne doit pas brider la navigation sur les autres.
  const rangMax = ouvrables.reduce((m, s) => Math.max(m, s.effs.length), 0);

  function onClick() {
    // ⚠️ **Pas d'ouverture de rune en PLEIN ÉCRAN.** On y vient lire la courbe
    // en grand, et le geste s'y confond avec le pincement : un doigt qui se
    // pose pour zoomer ouvrait une carte de rune par-dessus le graphe. Le
    // détail reste à sa place, dans la page.
    // Le clic qui termine un glisser ne fait que lâcher la courbe.
    if (pleinEcran || !cliquable || hover == null || !zoom.clicPermis()) return;
    // Re-cliquer le même rang referme : le geste est son propre inverse.
    setChoisi((cur) => (cur && cur.rang === hover ? null : choisir(hover)));
  }

  // ⚠️ **L'infobulle de survol est du HTML, posé AU-DESSUS du SVG** (le mainteneur :
  // « revois un peu les infobulles pour que ça
  // rende mieux »). Dessinée en SVG, c'était une boîte aux couleurs écrites en
  // dur (bleu nuit, texte gris-bleu) : sombre même en thème clair, sans ombre,
  // et des noms coupés à 16 caractères faute de mesurer le texte. Elle prend
  // maintenant le gabarit des panneaux flottants de l'app (fond `panel`,
  // contour, ombre, texte 12 px ; la maquette `.tt`) et suit le thème. La
  // position est la même : un pourcentage du `viewBox`, collée à droite de la
  // ligne de visée, ou à gauche passé 60 % de la largeur.
  const valeurLue = (v: number) => (unit === '%' ? v.toFixed(1) : String(Math.round(v))) + unit;
  const infobulle =
    hover != null && hoverSeries.length > 0
      ? (() => {
          const hx = x(hover);
          const aGauche = hx > PAD_L + IW * 0.6;
          const cote: CSSProperties = aGauche
            ? { right: `${100 - ((hx - 8) / W) * 100}%` }
            : { left: `${((hx + 8) / W) * 100}%` };
          return (
            <div
              aria-hidden
              data-infobulle-graphe
              className="pointer-events-none absolute z-10 flex min-w-[120px] max-w-[45%] flex-col gap-1 rounded-lg
                         border border-border bg-panel px-2.5 py-2 text-xs shadow-glow shadow-black/60"
              style={{ ...cote, top: `${((PAD_T + 4) / H) * 100}%` }}
            >
              <span className="font-mono text-ink-dim">{k.nRunesSurvol(hover + 1)}</span>
              {hoverSeries.map(({ s, val }) => (
                <span key={s.name} className="flex items-center gap-2">
                  <span className="h-2 w-2 flex-none rounded-full" style={{ background: s.color }} />
                  <span className="min-w-0 flex-1 truncate text-ink-dim">{s.name}</span>
                  {/* Valeurs alignées à droite : en colonne, elles se
                      comparent d'un coup d'œil. */}
                  <span className="font-mono font-semibold text-ink">{valeurLue(val)}</span>
                </span>
              ))}
            </div>
          );
        })()
      : null;

  // ⚠️ **Largeur BORNÉE et centrée.** Le graphe suit son conteneur, et depuis
  // que le contenu occupe tout l'écran il s'étirait sur 2 000 px : la courbe
  // s'aplatissait jusqu'à devenir une ligne droite, et les écarts entre runes —
  // la seule chose qu'on vient y lire — disparaissaient.
  // 980 px : au-delà, l'amplitude verticale ne suit plus la largeur (le
  // `viewBox` est à ratio fixe) et chaque pixel gagné écrase la lecture.
  const graphe = (
    <div
      className={
        pleinEcran
          ? 'flex h-full w-full flex-col overflow-y-auto overscroll-contain p-2'
          : 'w-full rounded-xl border border-border bg-panel/50 p-2'
      }
    >
      {/* Référentiel de l'infobulle de survol, posée en HTML sur le SVG. */}
      <div className="relative">
      <svg
        ref={zoom.ref}
        viewBox={`0 0 ${W} ${H}`}
        // Le curseur dit que le graphe répond au clic — mais seulement quand il
        // y a réellement des runes derrière les points ; sinon, qu'il se tire.
        // Pendant un glisser, la main fermée.
        // ⚠️ **`touch-pan-y` : c'est LUI qui rend le graphe interactif au
        // doigt.** Sans lui, le navigateur interprète le glissement horizontal
        // comme un début de défilement, s'approprie le geste et n'envoie plus
        // aucun `pointermove` : le graphe était muet sur téléphone alors que le
        // code d'interaction était là. `pan-y` et non `none` : le défilement
        // VERTICAL de la page doit continuer de passer, sinon on reste coincé
        // en travers du graphe. En plein écran il n'y a rien à faire défiler,
        // et c'est `touch-none` qui s'applique (voir plus bas).
        className={`w-full h-auto touch-pan-y select-none ${
          zoom.enGeste ? 'cursor-grabbing' : cliquable && !pleinEcran ? 'cursor-pointer' : 'cursor-grab'
        } ${pleinEcran ? 'touch-none' : ''}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={zoom.gestes.onPointerDown}
        onPointerMove={onMove}
        onPointerUp={zoom.gestes.onPointerUp}
        onPointerCancel={zoom.gestes.onPointerCancel}
        onPointerLeave={() => setHover(null)}
        onClick={onClick}
      >
        <defs>
          <linearGradient id="rcFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={OWN_COLOR} stopOpacity="0.14" />
            <stop offset="100%" stopColor={OWN_COLOR} stopOpacity="0" />
          </linearGradient>
          {/* ⚠️ **Détourage de l'aire de tracé.** Zoomé, le classement déborde
              des deux côtés de la fenêtre visible : `downsample` parcourt TOUTES
              les runes, et celles hors fenêtre se dessinaient par-dessus les
              graduations Y et jusque dans les marges. Le détourage les coupe au
              cadre — c'est l'aire de tracé qui définit ce qui existe. */}
          <clipPath id="rcClip">
            <rect x={PAD_L} y={PAD_T} width={IW} height={IH} />
          </clipPath>
        </defs>

        {/* Grille + graduations Y.
            ⚠️ Couleurs du THÈME (tokens), plus des bleus nuit en dur
            (`#242a4d`, `#7c85b8`, `#1c2140`, `#9aa2d0`) — pensés pour le
            sombre, ils détonnaient en thème clair (« revois les
            infobulles pour que ça rende mieux »). Grille : `border-soft` ;
            graduations et titres d'axes : les encres atténuées. */}
        {yTicks.map((v) => (
          <g key={`y${v}`}>
            <line
              x1={PAD_L}
              y1={y(v)}
              x2={W - PAD_R}
              y2={y(v)}
              stroke="rgb(var(--border-soft))"
              strokeWidth="1"
              strokeDasharray={Math.abs(v - y0) < 1e-9 ? '' : '3 5'}
            />
            <text x={PAD_L - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="rgb(var(--ink-dimmer))" fontFamily="monospace">
              {v.toFixed(yDecimales)}{unit}
            </text>
          </g>
        ))}

        {/* Graduations X (nombre de runes) */}
        {xTicks.map((i) => (
          <g key={`x${i}`}>
            <line x1={x(i)} y1={PAD_T} x2={x(i)} y2={PAD_T + IH} stroke="rgb(var(--border-soft))" strokeOpacity="0.6" strokeWidth="1" />
            <text
              x={x(i)}
              y={H - PAD_B + 18}
              textAnchor="middle"
              fontSize="11"
              fill="rgb(var(--ink-dimmer))"
              fontFamily="monospace"
            >
              {i + 1}
            </text>
          </g>
        ))}

        {/* Aire + courbes, DANS l'aire de tracé (voir `rcClip`). */}
        <g clipPath="url(#rcClip)">
        {/* Aire sous ma courbe */}
        {me &&
          (() => {
            const pts = downsample(me.effs, x, y, i0, i1);
            if (pts.length === 0) return null;
            const line = tracer(me, pts);
            const bas = (PAD_T + IH).toFixed(1);
            const area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${bas} L${pts[0].x.toFixed(1)},${bas} Z`;
            return <path d={area} fill="url(#rcFill)" />;
          })()}

        {/* Courbes (overlays d'abord, la mienne au-dessus) */}
        {[...active]
          .sort((a, b) => Number(a.own) - Number(b.own))
          .map((s) => (
            <path
              key={s.name}
              d={tracer(s, downsample(s.effs, x, y, i0, i1))}
              fill="none"
              stroke={s.color}
              strokeWidth={s.own ? 1.4 : 1.2}
              strokeOpacity={s.own ? 1 : 0.9}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </g>

        {/* Titres des axes */}
        <text x={PAD_L + IW / 2} y={H - 5} textAnchor="middle" fontSize="11" fill="rgb(var(--ink-dim))" fontFamily="monospace">
          {k.nombreRunes}
        </text>
        <text
          x={15}
          y={PAD_T + IH / 2}
          textAnchor="middle"
          fontSize="11"
          fill="rgb(var(--ink-dim))"
          fontFamily="monospace"
          transform={`rotate(-90 15 ${PAD_T + IH / 2})`}
        >
          {axeY}
        </text>

        {/* Survol : ligne verticale + points + infobulle */}
        {hover != null &&
          hoverSeries.length > 0 &&
          (() => {
            const hx = x(hover);
            // ⚠️ L'infobulle porte le NOM de chaque courbe, pas seulement sa
            // valeur : à trois courbes superposées, une pastille de couleur ne
            // suffit pas — il fallait faire l'aller-retour avec la légende pour
            // savoir qui valait quoi.
            // ⚠️ La BOÎTE de l'infobulle n'est plus dessinée ici, en SVG :
            // voir `infobulle`, plus bas, posée en HTML au-dessus du graphe.
            // Restent ici la ligne de visée et les points sur les courbes.
            // Liseré des points : la couleur du PANNEAU (token), pas un bleu
            // nuit en dur, qui tranchait en thème clair.
            return (
              // Détourés comme les courbes : zoomé, un point peut tomber hors
              // de la fenêtre.
              <g pointerEvents="none" clipPath="url(#rcClip)">
                <line
                  x1={hx}
                  y1={PAD_T}
                  x2={hx}
                  y2={PAD_T + IH}
                  stroke="rgb(var(--accent-lisible))"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                {hoverSeries.map(({ s, val }) => (
                  <circle key={s.name} cx={hx} cy={y(val)} r="3.2" fill={s.color} stroke="rgb(var(--panel))" strokeWidth="1.2" />
                ))}
              </g>
            );
          })()}

        {/* Repère du point CHOISI. ⚠️ IDENTIQUE à celui du survol — même trait
            tireté, mêmes points : c'est le même geste de visée, seulement figé.
            Le marquer davantage en faisait un autre objet, une graduation du
            graphe. Sa seule différence est qu'il SURVIT au départ du pointeur :
            c'est lui qui dit d'où sort le détail lu en dessous, une fois la
            souris partie vers les flèches.
            ⚠️ `rgb(var(--accent-lisible))` et NON `var(--accent-lisible)` : les
            tokens de couleur sont des TRIPLETS (« 166 79 17 »), pas des
            couleurs CSS. Posé nu dans un attribut SVG, le trait n'était tout
            simplement pas peint — invisible, sans erreur.
            ⚠️ `accent-lisible`, pas `accent` : c'est un TRAIT, et la braise vive
            tombe à 2.1-2.6 sur les fonds clairs.
            Voir docs/03-developpeur/interface/. */}
        {choisi && runesChoisies.length > 0 && (
          <g pointerEvents="none" clipPath="url(#rcClip)">
            <line
              x1={x(choisi.rang)}
              y1={PAD_T}
              x2={x(choisi.rang)}
              y2={PAD_T + IH}
              stroke="rgb(var(--accent-lisible))"
              strokeWidth="1"
              strokeDasharray="3 3"
              strokeOpacity="0.75"
            />
            {/* Un point par courbe ouvrable : ils marquent toutes les runes lues
                en dessous, et non une seule.
                ⚠️ Même taille qu'au survol : ces points se posent SUR la courbe,
                un disque plus large la masque et se lit comme une donnée en soi.
                Le liseré sombre suffit à les détacher du trait. */}
            {runesChoisies.map(({ serie, val }) => (
              <circle
                key={serie.name}
                cx={x(choisi.rang)}
                cy={y(val)}
                r="3.2"
                fill={serie.color}
                stroke="rgb(var(--panel))"
                strokeWidth="1.2"
              />
            ))}
          </g>
        )}

        {/* Zone de capture du pointeur (transparente, au-dessus) */}
        <rect x={0} y={0} width={W} height={H} fill="transparent" />
      </svg>
      {infobulle}
      </div>

      {/* Détail de la (ou des) rune(s) du point cliqué.
          ⚠️ SOUS le graphe, dans le flux, et non en flottant : la carte d'une
          rune fait ~300 px de haut, un popover de cette taille ancré sur un
          point du graphe recouvrirait la courbe qu'on vient de lire. Ici on voit
          les deux. */}
      {choisi && runesChoisies.length > 0 && (
        <div className="relative mt-2 border-t border-border pt-2 animate-[apparition_150ms_var(--ease-out)]">
          {/* La croix reste calée en haut à DROITE du bloc : le détail étant
              centré, la mettre dans son en-tête l'aurait décentré. */}
          <button
            onClick={() => setChoisi(null)}
            className="absolute right-0 top-2 text-ink-dim transition hoverable:text-ink"
            title={k.fermerDetail}
            aria-label={k.fermerDetail}
          >
            <X size={14} />
          </button>

          {/* Navigation — les deux flèches CÔTE À CÔTE, juste sous la courbe :
              elles font parcourir le classement, qui est l'axe du graphe
              au-dessus, pas la carte du dessous. Encadrer la carte les
              éloignait l'une de l'autre alors qu'on les enchaîne.
              ⚠️ Elles bornent au lieu de boucler — le classement a un début et
              une fin, et repasser du dernier au premier ferait croire à un saut
              de position. Aux extrémités, la flèche est désactivée. */}
          <div className="mb-2 flex items-center justify-center gap-1">
            <button
              onClick={() => setChoisi((c) => (c && c.rang > 0 ? choisir(c.rang - 1) : c))}
              disabled={choisi.rang === 0}
              className="flex-none rounded-lg border border-border bg-panel p-1.5 text-ink-dim
                         transition hoverable:border-accent hoverable:text-ink
                         disabled:cursor-not-allowed disabled:opacity-30"
              title={k.precedenteAide}
              aria-label={k.precedente}
            >
              <ChevronLeft size={16} />
            </button>
            {/* Le rang ENTRE les deux flèches : c'est lui qu'elles font défiler,
                et il dit où l'on en est dans le classement. Largeur fixe, sinon
                les flèches se déplacent au passage de « 9 » à « 10 ». */}
            <span className="w-[92px] text-center font-mono text-micro text-ink-dim">
              n° {choisi.rang + 1} / {rangMax}
            </span>
            <button
              onClick={() =>
                setChoisi((c) => (c && c.rang < rangMax - 1 ? choisir(c.rang + 1) : c))
              }
              disabled={choisi.rang >= rangMax - 1}
              className="flex-none rounded-lg border border-border bg-panel p-1.5 text-ink-dim
                         transition hoverable:border-accent hoverable:text-ink
                         disabled:cursor-not-allowed disabled:opacity-30"
              title={k.suivanteAide}
              aria-label={k.suivante}
            >
              <ChevronRight size={16} />
            </button>
          </div>

          {/* ⚠️ UNE CARTE PAR COURBE ouvrable, à ce rang. En comparaison, c'est
              tout l'intérêt : « à ma 12ᵉ meilleure rune, qu'ont-ils, eux ? ».
              N'en montrer qu'une obligeait à recliquer chaque courbe pour poser
              la même question.
              Elles sont ordonnées par valeur décroissante, comme les courbes au
              point X et comme l'infobulle de survol : même lecture partout. */}
          <div className="flex flex-wrap items-start justify-center gap-3">
            {cartes.map(({ rune, lignes }) => (
              <div key={lignes[0].serie.name} className="w-[260px] max-w-full">
                {/* ⚠️ La courbe (ou les courbes) qui a OUVERT cette carte, en
                    tête, dès qu'il y a plusieurs cartes : avec `valeursRune`,
                    chaque fiche liste les trois valeurs de sa rune, et la
                    seule mise en gras ne disait pas à quelle courbe la carte
                    répond. Une carte seule (lecture « rune à rune », ou une
                    seule courbe ouverte) n'a rien à départager. */}
                {valeursRune && cartes.length > 1 && (
                  <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 border-b border-border-soft pb-1 text-xs font-bold text-ink">
                    {lignes.map(({ serie }) => (
                      <span key={serie.name} className="flex items-center gap-1.5">
                        <span className="inline-block h-2 w-3.5 flex-none rounded-full" style={{ background: serie.color }} />
                        {serie.name}
                      </span>
                    ))}
                  </div>
                )}
                {/* En-tête : l'IMAGE de la rune (cadre du slot + symbole du set,
                    comme dans le jeu et dans la liste de runes) puis son set et
                    son slot. ⚠️ L'image d'abord : c'est à elle qu'on reconnaît
                    une rune d'un coup d'œil, le texte ne fait que confirmer.
                    Même rendu que les tuiles de l'onglet Liste. */}
                <div className="mb-1.5 flex items-center gap-2.5">
                  <RuneSlotIcon
                    slot={rune.slot}
                    setKey={rune.set}
                    rarity={rune.rarity}
                    ancient={rune.rank > 10}
                    height={46}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold leading-tight text-ink">
                      {nomSet(jeu, rune.set)} ·{' '}
                      <span className="text-ink-dim">{k.slot(rune.slot)}</span>
                    </div>
                    {/* Le rang n'est PAS répété ici : il vit dans la barre de
                        navigation au-dessus, entre les deux flèches.
                        Une ligne par courbe qui désigne cette rune — ou, avec
                        `valeursRune`, toutes les valeurs de la rune, celles des
                        courbes qui la désignent en avant.
                        ⚠️ Le nom de la courbe n'apparaît QUE s'il y en a
                        plusieurs d'ouvrables : une seule courbe ouverte (les
                        autres masquées), il n'apprend rien. */}
                    {/* `valeursRune` : les valeurs sur UNE rangée, pastille +
                        nombre, sans les noms — la pastille a la couleur de la
                        légende, le nom reste en infobulle et en tête de carte.
                        Trois lignes « pastille · nom · valeur » allongeaient
                        l'en-tête pour une information qui tient en une. */}
                    {valeursRune ? (
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 font-mono text-micro">
                        {valeursRune(rune).map(({ name, color, val }) => {
                          const designe = lignes.some((l) => l.serie.name === name);
                          return (
                            <span
                              key={name}
                              title={name}
                              className={`flex items-center gap-1 ${designe ? 'font-bold text-ink' : 'text-ink-dim'}`}
                            >
                              <span className="inline-block h-1.5 w-1.5 flex-none rounded-full" style={{ background: color }} />
                              {unit === '%' ? val.toFixed(1) : String(Math.round(val))}
                              {unit}
                            </span>
                          );
                        })}
                      </div>
                    ) : lignes.map(({ serie, val }) => {
                      const valeur = `${unit === '%' ? val.toFixed(1) : String(Math.round(val))}${unit}`;
                      return ouvrables.length > 1 ? (
                        <div key={serie.name} className="mt-0.5 flex items-center gap-1.5 font-mono text-micro">
                          <span
                            className="inline-block h-1.5 w-3 flex-none rounded-full"
                            style={{ background: serie.color }}
                          />
                          <span className="truncate text-ink">{serie.name}</span>
                          <span className="text-ink-dim">{valeur}</span>
                        </div>
                      ) : (
                        <div key={serie.name} className="font-mono text-micro text-ink-dim">
                          {valeur}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* ⚠️ Aucun cadre ici : `RuneDetailBox` porte déjà le sien. En
                    ajouter un donnait une carte dans une carte. */}
                <RuneDetailBox rune={rune} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  // Le bouton d'agrandissement, posé DANS le cadre du graphe.
  //
  // ⚠️ **Sous `lg` seulement.** À la souris, le graphe a déjà la largeur pour
  // laquelle il est dessiné ; un bouton de plus n'y ouvrirait rien de mieux.
  // ⚠️ **En bas à DROITE**, sous le bouton d'aide qui occupe le haut du même
  // bord : les deux commandes du graphe se retrouvent ainsi sur la même
  // verticale, du côté du pouce, au lieu d'être réparties dans deux angles
  // opposés.
  //
  // ⚠️ **`data-cible-fine` + `cible-tactile` vont ENSEMBLE.** Le premier
  // exempte de la règle tactile globale (`min-height: 40px` au doigt), qui
  // aurait étiré ce bouton de 28 px en un ovale de 28 × 40 — le piège que
  // index.css documente. Le second lui rend ses 44 px de zone touchable par un
  // pseudo-élément qui déborde : la cible reste réglementaire, le dessin reste
  // petit. Retirer l'un des deux casse soit la forme, soit la visée.
  //
  // ⚠️ **Posé par un ENVELOPPANT `absolute`, jamais sur le bouton lui-même.**
  // Au doigt, `.cible-tactile` pose `position: relative` (index.css), hors de
  // toute couche Tailwind, donc après les utilitaires : un `absolute` écrit sur
  // le bouton perdait, le bouton retombait en flux sous le graphe, en bas à
  // gauche, à cheval sur le bord de la carte. Le bouton d'aide est calé de la
  // même façon (`RunesCurve.tsx`).
  const bouton = (
    // ⚠️ **Même écart au bord que le bouton d'aide** (`right-2`), qui est posé
    // par l'onglet Courbes sur une boîte de même largeur : ce sont les deux
    // commandes du même dessin, sur la même verticale. À `right-3` ils étaient
    // décalés de 4 px l'un de l'autre — assez pour se voir, pas assez pour
    // passer pour une intention. `flex` : l'enveloppant épouse le bouton, sans
    // la hauteur de ligne qu'un bloc ajouterait sous un bouton `inline-flex`.
    <div className={`absolute bottom-2 right-2 z-10 flex ${pleinEcran ? '' : 'lg:hidden'}`}>
      <BoutonIcone
        onClick={() => setPleinEcran((v) => !v)}
        libelle={pleinEcran ? k.quitterPleinEcran : k.pleinEcran}
        icone={pleinEcran ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        cadre
        forme="pilule"
        zoneEtendue
      />
    </div>
  );

  // Le coin HAUT du graphe : l'aide, puis « Revenir à la vue entière », sur la
  // même verticale que le plein écran (même écart au bord, `right-2`).
  // ⚠️ « Vue entière » n'existe que là où l'on peut zoomer : à la souris
  // (`lg`), et en plein écran. Dans la page, au doigt, le graphe ne zoome pas —
  // un bouton toujours désactivé n'y dirait rien. L'aide, elle, reste dans la
  // page : le plein écran est fait pour lire la courbe.
  const coinHaut = (
    <div className="absolute right-2 top-2 z-20 flex flex-col items-end gap-1.5">
      {!pleinEcran && aide}
      <div className={pleinEcran ? 'flex' : 'hidden lg:flex'}>
        <BoutonVueEntiere etat={vueZoom} />
      </div>
    </div>
  );

  if (!pleinEcran) {
    return (
      // ⚠️ Le centrage et le plafond de largeur vivent SUR LE CONTENEUR
      // RELATIF, plus sur la carte : les boutons sont posés en `absolute` par
      // rapport à lui, et tant qu'il débordait la carte (au-delà de 980 px, où
      // elle se centre), ils flottaient à côté du graphe au lieu d'être dans son
      // coin.
      <div className="relative mx-auto w-full max-w-[980px]">
        {graphe}
        {coinHaut}
        {bouton}
      </div>
    );
  }

  // ⚠️ `z-[70]`, le même niveau que les DIALOGUES : le plein écran doit passer
  // au-dessus des panneaux mobiles, sans quoi la barre d'onglets et le panneau
  // de navigation resteraient posés sur un graphe qui occupe tout l'écran.
  return (
    <div className="fixed inset-0 z-[70] bg-bg">
      {/* ⚠️ La boîte TOURNÉE échange largeur et hauteur : après un quart de tour,
          la largeur du dessin longe la hauteur de l'écran. Sans cet échange
          elle garderait la largeur du téléphone et le graphe dépasserait des
          deux côtés.
          Centrée par `translate(-50%, -50%)` AVANT la rotation — l'ordre compte :
          tourner d'abord ferait pivoter aussi le déplacement. */}
      <div
        className="absolute left-1/2 top-1/2"
        style={{
          width: tourne ? ecran.h : ecran.w,
          height: tourne ? ecran.w : ecran.h,
          transform: `translate(-50%, -50%) ${tourne ? 'rotate(90deg)' : ''}`,
        }}
      >
        {graphe}
        {coinHaut}
        {bouton}
      </div>
    </div>
  );
}
