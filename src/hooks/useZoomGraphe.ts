// Zoom et déplacement d'un graphe à la souris et au doigt. Le calcul des
// fenêtres est dans src/lib/zoomGraphe.ts ; ici, l'état de la vue et les gestes.
//
//  - **Molette** : zoome sur les deux axes autour du pointeur, dès qu'il est sur
//    le graphe (le choix du mainteneur : pas de touche à tenir). ⚠️ La page ne
//    défile donc plus sous un pointeur posé sur un graphe : l'écouteur est
//    NATIF et non passif, seul moyen d'annuler le défilement — celui de React
//    est passif et son `preventDefault` reste sans effet.
//  - **Glisser à la souris** (bouton principal) : déplace la vue. Le geste ne
//    commence qu'au-delà de 4 px, et le clic qui le termine est ignoré : sinon
//    lâcher la courbe ouvrirait la rune ou le siège sous le pointeur.
//  - **Pincer à deux doigts** : zoome autour du milieu des doigts, et le
//    déplacement de ce milieu fait glisser la vue dans le même geste. Seulement
//    quand l'appelant le permet (`pincement`) : dans la page, deux doigts
//    restent au défilement — le pincement est réservé au plein écran.
//
// ⚠️ Un doigt seul ne déplace rien : il lit la courbe (survol), comme avant.

import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as PointeurReact } from 'react';
import { bornerFenetre, deplacerFenetre, facteurMolette, fenetreEntiere, zoomerFenetre, type Intervalle } from '../lib/zoomGraphe';

export interface AxeZoom {
  etendue: Intervalle;
  largeurMin: number;
}

// Où tombe un point de l'écran, en FRACTIONS de l'aire de tracé : `fx` de
// gauche (0) à droite (1), `fy` de bas (0) en haut (1) dans la bande `bande`.
// Les fractions peuvent sortir de [0, 1] (pointeur sur un axe). Un graphe à
// plusieurs bandes (deux échelles sous un même temps) dit laquelle est sous le
// point, ou mesure `fy` dans celle qu'on lui impose. `null` = hors du graphe.
export interface Reperage {
  fx: number;
  fy: number;
  bande: string;
}
export type Reperer = (clientX: number, clientY: number, bande?: string) => Reperage | null;

// Un point de l'écran dans le repère du DESSIN d'un SVG.
// ⚠️ **Par la matrice du SVG (`getScreenCTM`), pas par son cadre.**
// `getBoundingClientRect()` rend un rectangle ALIGNÉ SUR L'ÉCRAN : dès que le
// graphe est tourné (le plein écran d'un téléphone tenu à la verticale) ou mis
// à l'échelle (un `viewBox`), il ne décrit plus le dessin, et le point visé
// tombe n'importe où. La matrice inverse ramène un point de l'écran dans le
// repère du dessin, quelles que soient les transformations traversées.
export function pointDansSvg(el: SVGGraphicsElement | null, clientX: number, clientY: number): DOMPoint | null {
  const ctm = el?.getScreenCTM();
  return ctm ? new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse()) : null;
}

// La vue : `null` = l'axe montre toute son étendue.
export interface Vue {
  x: Intervalle | null;
  y: Record<string, Intervalle | null>;
}
const VUE_ENTIERE: Vue = { x: null, y: {} };

export function useVueGraphe() {
  const [vue, setVue] = useState<Vue>(VUE_ENTIERE);
  const zoome = vue.x !== null || Object.values(vue.y).some((f) => f !== null);
  return { vue, setVue, zoome, reinitialiser: () => setVue(VUE_ENTIERE) };
}
export type EtatVue = ReturnType<typeof useVueGraphe>;

// La fenêtre affichée d'un axe : celle de la vue, ramenée dans l'étendue
// actuelle (les données ont pu changer depuis le zoom), ou l'étendue entière.
export function fenetreDe(f: Intervalle | null | undefined, axe: AxeZoom): Intervalle {
  return f ? bornerFenetre(f, axe.etendue, axe.largeurMin) : axe.etendue;
}

// Un même changement, appliqué à l'axe X et à l'axe Y de la bande visée.
// ⚠️ Une fenêtre qui montre tout redevient `null` : « Vue entière » se
// désactive de lui-même après un dézoom complet.
type Changement = (f: Intervalle, axe: AxeZoom, fraction: number) => Intervalle;
function appliquer(v: Vue, axeX: AxeZoom, axeY: AxeZoom | undefined, bande: string, changer: Changement, fx: number, fy: number): Vue {
  const ranger = (f: Intervalle, axe: AxeZoom) => (fenetreEntiere(f, axe.etendue) ? null : f);
  return {
    x: ranger(changer(fenetreDe(v.x, axeX), axeX, fx), axeX),
    y: axeY ? { ...v.y, [bande]: ranger(changer(fenetreDe(v.y[bande], axeY), axeY, fy), axeY) } : v.y,
  };
}
const borne = (v: number) => Math.max(0, Math.min(1, v));
const zoomer = (facteur: number): Changement => (f, axe, focal) => zoomerFenetre(f, axe.etendue, facteur, borne(focal), axe.largeurMin);
// Tirer vers la droite montre ce qui est à GAUCHE : d'où le signe.
const deplacer: Changement = (f, axe, d) => deplacerFenetre(f, axe.etendue, -d, axe.largeurMin);

export function useGestesGraphe<T extends Element>({
  etat,
  axeX,
  axesY,
  reperer,
  pincement = false,
}: {
  etat: EtatVue;
  axeX: AxeZoom;
  axesY: Record<string, AxeZoom>;
  reperer: Reperer;
  pincement?: boolean;
}) {
  const ref = useRef<T>(null);
  const [enGeste, setEnGeste] = useState(false);
  // Les valeurs du dernier rendu, lues par l'écouteur de molette.
  const courant = useRef({ etat, axeX, axesY, reperer });
  courant.current = { etat, axeX, axesY, reperer };
  const changerVue = (bande: string, changer: Changement, fx: number, fy: number) => {
    const { etat: e, axeX: ax, axesY: ay } = courant.current;
    e.setVue((v) => appliquer(v, ax, ay[bande], bande, changer, fx, fy));
  };

  // ⚠️ L'élément peut n'apparaître qu'après le premier rendu (un graphe d'abord
  // vide), ou changer : l'écouteur suit l'élément du moment.
  const pose = useRef<{ el: T; retirer: () => void } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (pose.current?.el === el) return;
    pose.current?.retirer();
    pose.current = null;
    if (!el) return;
    const surMolette = (ev: Event) => {
      const w = ev as WheelEvent;
      const r = courant.current.reperer(w.clientX, w.clientY);
      if (!r) return;
      w.preventDefault();
      // `deltaMode` 1 = en lignes (Firefox à la souris), 2 = en pages.
      const delta = w.deltaMode === 1 ? w.deltaY * 16 : w.deltaMode === 2 ? w.deltaY * 400 : w.deltaY;
      changerVue(r.bande, zoomer(facteurMolette(delta)), r.fx, r.fy);
    };
    el.addEventListener('wheel', surMolette, { passive: false });
    pose.current = { el, retirer: () => el.removeEventListener('wheel', surMolette) };
  });
  // ⚠️ Oublier la pose en la retirant : sous `StrictMode` (le développement),
  // React démonte puis remonte chaque effet. Gardée, la pose faisait croire au
  // remontage que l'écouteur était encore là — la molette ne zoomait plus.
  useEffect(
    () => () => {
      pose.current?.retirer();
      pose.current = null;
    },
    []
  );

  // ── Glisser à la souris ────────────────────────────────────────────────────
  const glisse = useRef<{ id: number; x: number; y: number; bande: string; dernier: Reperage; parti: boolean } | null>(null);
  // Le clic qui suit un glisser : à ignorer.
  const clicIgnore = useRef(false);

  // ── Pincer à deux doigts ───────────────────────────────────────────────────
  const doigts = useRef(new Map<number, { x: number; y: number }>());
  const pince = useRef<{ ecart: number; milieu: Reperage } | null>(null);

  function onPointerDown(ev: PointeurReact<T>) {
    if (ev.pointerType === 'mouse') {
      if (ev.button !== 0) return;
      const r = reperer(ev.clientX, ev.clientY);
      if (!r) return;
      // ⚠️ Un glisser sur le graphe ne SÉLECTIONNE pas le texte autour : le
      // bouton enfoncé commencerait une sélection, étendue à tout ce que la
      // souris traverse hors du graphe. Annulé ici, et effacé en glissant
      // (voir `onPointerMove`) pour les navigateurs qui la commencent quand
      // même.
      ev.preventDefault();
      glisse.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, bande: r.bande, dernier: r, parti: false };
      return;
    }
    if (!pincement || ev.pointerType !== 'touch') return;
    doigts.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (doigts.current.size === 2) {
      pince.current = null;
      setEnGeste(true);
    }
  }

  // Rend `true` quand le mouvement appartient à un geste : l'appelant ne s'en
  // sert alors pas pour son survol.
  function onPointerMove(ev: PointeurReact<T>): boolean {
    const g = glisse.current;
    if (g && ev.pointerId === g.id) {
      if (!g.parti) {
        if (Math.hypot(ev.clientX - g.x, ev.clientY - g.y) < 4) return false;
        g.parti = true;
        setEnGeste(true);
        // La capture garde le glisser vivant quand la souris sort du graphe.
        // Elle peut être refusée (pointeur déjà relâché) : le geste continue
        // alors sans elle.
        try {
          ev.currentTarget.setPointerCapture(ev.pointerId);
        } catch {
          /* capture refusée : sans conséquence */
        }
      }
      window.getSelection()?.removeAllRanges();
      const r = reperer(ev.clientX, ev.clientY, g.bande);
      if (!r) return true;
      // Incrémental : la fenêtre a changé depuis le dernier mouvement.
      const [dfx, dfy] = [r.fx - g.dernier.fx, r.fy - g.dernier.fy];
      g.dernier = r;
      changerVue(g.bande, deplacer, dfx, dfy);
      return true;
    }
    if (!doigts.current.has(ev.pointerId)) return false;
    doigts.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (doigts.current.size !== 2) return false;
    const [a, b] = [...doigts.current.values()];
    const ecart = Math.hypot(a.x - b.x, a.y - b.y);
    const prec = pince.current;
    const milieu = reperer((a.x + b.x) / 2, (a.y + b.y) / 2, prec?.milieu.bande);
    if (!milieu || ecart < 1) return true;
    pince.current = { ecart, milieu };
    if (!prec) return true;
    // Écarter les doigts RÉDUIT la fenêtre : c'est ce qui agrandit le dessin.
    changerVue(milieu.bande, zoomer(prec.ecart / ecart), milieu.fx, milieu.fy);
    changerVue(milieu.bande, deplacer, milieu.fx - prec.milieu.fx, milieu.fy - prec.milieu.fy);
    return true;
  }

  function onPointerUp(ev: PointeurReact<T>) {
    const g = glisse.current;
    if (g && ev.pointerId === g.id) {
      glisse.current = null;
      if (g.parti) {
        setEnGeste(false);
        clicIgnore.current = true;
        // Le clic arrive juste après `pointerup` ; s'il ne vient pas (relâché
        // hors du graphe), la consigne ne doit pas survivre au geste suivant.
        setTimeout(() => (clicIgnore.current = false), 0);
      }
    }
    if (doigts.current.delete(ev.pointerId) && doigts.current.size < 2) {
      pince.current = null;
      setEnGeste(false);
    }
  }

  return {
    ref,
    enGeste,
    // Le clic qui termine un glisser n'est pas un clic.
    clicPermis: () => !clicIgnore.current,
    gestes: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  };
}
