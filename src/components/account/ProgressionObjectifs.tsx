import { CSSProperties, Fragment, ReactNode, useId, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import {
  BRANCHES,
  CleBranche,
  DOMAINE,
  DOMAINES,
  Domaine,
  EtatBranche,
  NIVEAUX_ETOILES,
  NIVEAUX_PAR_BRANCHE,
  RANGS_ETOILES,
  RANG_LEGENDE,
  MesureNiveau,
  Rang,
  brancheMoinsAvancee,
  manquesNiveau,
  mesurerNiveau,
  niveauVise,
  positionNiveau,
  rangAtteint,
} from '../../lib/progressionObjectifs';
import { niveauScore } from '../../lib/objectifsCompte';
import { useTraduction } from '../../hooks/useLangue';
import { nomSet } from '../../i18n/jeu';
import type { Dictionnaire } from '../../i18n';
import { hashVue } from '../../lib/accountViews';
import { Bouton, MobileSheet, Segmented, ZoneCliquable } from '../../ui';
import { EtoilesRang, TexteEtoiles } from '../EtoilesJeu';
import { ECLAT_JEU, LISERE_JEU, RANG_META } from '../../lib/rangsArene';
import { Arbre, useArbre } from './ArbreProgression';
import ExigencesRangs from './ExigencesRangs';
import SuccesProgression from './SuccesProgression';
import { EnTete, FichesArtefacts, FichesRunes, aplat, fondNiveau, titreLigne, usePourcent } from './VueObjectifs';
import { nomBranche, nomDomaine, nomNiveau, nomRang } from './nomsProgression';

// LA VUE PROGRESSION (`#/compte/objectifs/progression`) et le résumé de la
// progression au Résumé. Tout le calcul est dans src/lib/progressionObjectifs.ts.
// Voir docs/02-app/compte/feat-progression.md.
//
//  - à la SOURIS, l'arbre de gauche à droite : la racine Débutant, une ligne
//    par branche, les rangs de l'arène en colonnes, Légende au bout ; le détail
//    du niveau choisi dessous, à une place toujours occupée — rien ne bouge au
//    clic ;
//  - au DOIGT, une branche à la fois sur un fil, de Débutant à Légende ; le
//    détail monte dans un panneau.

// La teinte d'un rang, celle de son insigne dans le jeu (fer, bronze, argent,
// or, rouge, magenta), toujours avec son nom écrit. Texte : le token du thème ;
// dessin : RANG_META, identique dans les deux thèmes.
const couleurRang = (r: Rang) => RANG_META[r].ink;
const styleRang = (r: Rang) => ({ '--rang': couleurRang(r) }) as CSSProperties;

// Un polygone régulier, ou festonné quand `creux` < 1 (le médaillon d'or).
function polygone(n: number, r: number, creux = 1, tour = 0) {
  const pts: string[] = [];
  const pas = creux < 1 ? n * 2 : n;
  for (let k = 0; k < pas; k++) {
    const a = tour + (k * 2 * Math.PI) / pas - Math.PI / 2;
    const rr = creux < 1 && k % 2 === 1 ? r * creux : r;
    pts.push(`${(18 + rr * Math.cos(a)).toFixed(2)},${(18 + rr * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}
const ETOILE_24 = 'M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5 1.4-7.1-5.3-5 7.2-.9z';

// L'insigne d'un rang, d'après celui du jeu : Débutant un médaillon de fer et
// son losange ; Challenger un médaillon rond de bronze, Combattant un octogone
// d'argent, Conquérant un médaillon d'or festonné, chacun frappé d'une étoile
// de son métal ; Justicier un hexagone turquoise serti d'or sur des lauriers ;
// Gardien une étoile rouge dans un anneau d'or ; Légende une étoile magenta
// aux ailes d'or.
export function Embleme({ rang, taille = 36 }: { rang: Rang; taille?: number }) {
  const id = `insigne-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const degrade = (cle: string, haut: string, milieu: string, bas: string) => (
    <linearGradient id={`${id}-${cle}`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor={haut} />
      <stop offset="0.55" stopColor={milieu} />
      <stop offset="1" stopColor={bas} />
    </linearGradient>
  );
  const [ombre, corps, reflet] = RANG_META[rang].metal;
  // Le médaillon dans le corps et l'ombre du métal ; l'étoile frappée dessus,
  // plus claire, ressort comme dans le jeu.
  const metal = `url(#${id}-metal)`;
  const vif = `url(#${id}-vif)`;
  const or = `url(#${id}-or)`;
  const etoile = (taillePx: number, remplissage: string) => {
    const s = taillePx / 24;
    return <path d={ETOILE_24} transform={`translate(${18 - 12 * s} ${18.5 - 12 * s}) scale(${s})`} fill={remplissage} stroke={LISERE_JEU} strokeWidth={1.2 / s} strokeLinejoin="round" />;
  };
  const medaille = (forme: ReactNode) => (
    <>
      {forme}
      {etoile(17, vif)}
    </>
  );
  const trait = { stroke: LISERE_JEU, strokeWidth: 1, strokeLinejoin: 'round' as const };
  return (
    <svg width={taille} height={taille} viewBox="0 0 36 36" aria-hidden className="block flex-none" data-insigne={rang}>
      <defs>
        {degrade('metal', corps, ombre, ombre)}
        {rang >= 5 ? degrade('vif', reflet, corps, ombre) : degrade('vif', ECLAT_JEU, reflet, corps)}
        {degrade('or', RANG_META[3].metal[2], RANG_META[3].metal[1], RANG_META[3].metal[0])}
      </defs>
      {rang === 0 && (
        <>
          <circle cx={18} cy={18} r={14} fill={metal} {...trait} />
          <circle cx={18} cy={18} r={9.5} fill={RANG_META[0].metal[0]} />
          <path d="M18 11.5l5 6.5-5 6.5-5-6.5z" fill={RANG_META[0].metal[2]} {...trait} />
        </>
      )}
      {rang === 1 && medaille(<circle cx={18} cy={18} r={14} fill={metal} {...trait} />)}
      {rang === 2 && medaille(<polygon points={polygone(8, 14.5, 1, Math.PI / 8)} fill={metal} {...trait} />)}
      {rang === 3 && medaille(<polygon points={polygone(12, 15, 0.88)} fill={metal} {...trait} />)}
      {rang === 4 && (
        <>
          <path d="M4.5 17c.5 7.5 5.5 13.5 13.5 15.5M31.5 17c-.5 7.5-5.5 13.5-13.5 15.5" fill="none" stroke={or} strokeWidth={2.6} strokeLinecap="round" />
          <path d="M4.5 17c.5 7.5 5.5 13.5 13.5 15.5M31.5 17c-.5 7.5-5.5 13.5-13.5 15.5" fill="none" stroke={LISERE_JEU} strokeWidth={0.5} strokeLinecap="round" />
          <polygon points={polygone(6, 13, 1, Math.PI / 6)} fill={or} {...trait} />
          <polygon points={polygone(6, 9.8, 1, Math.PI / 6)} fill={metal} {...trait} />
          {etoile(13, vif)}
        </>
      )}
      {rang === 5 && (
        <>
          <circle cx={18} cy={18} r={13} fill="none" stroke={or} strokeWidth={3.5} />
          <circle cx={18} cy={18} r={14.75} fill="none" stroke={LISERE_JEU} strokeWidth={0.6} />
          {etoile(26, vif)}
        </>
      )}
      {rang === RANG_LEGENDE && (
        <>
          <path d="M15 19C11 13 6 12 1.5 13c2 3 4.5 7 9 8.5zM21 19c4-6 9-7 13.5-6-2 3-4.5 7-9 8.5z" fill={or} {...trait} />
          {etoile(25, vif)}
        </>
      )}
    </svg>
  );
}


// Ce qu'on regarde : la racine, Légende, ou un niveau d'une branche.
type Selection = { type: 'racine' } | { type: 'legende' } | { type: 'niveau'; branche: CleBranche; index: number };

// La sélection demandée par un lien du Résumé (« Voir dans l'arbre »), lue au
// montage de la vue. ⚠️ Pas dans l'adresse : elle porte la route de l'app.
let selectionDemandee: Selection | null = null;
function allerDansArbre(s: Selection) {
  selectionDemandee = s;
  window.location.hash = hashVue('objectifs', 'progression');
}

type EtatNoeud = 'atteint' | 'enCours' | 'aVenir';
const etatNiveau = (e: EtatBranche, index: number): EtatNoeud =>
  index < e.atteints ? 'atteint' : index === e.atteints ? 'enCours' : 'aVenir';

// ─── Un nœud ───────────────────────────────────────────────────────────────

function Noeud({
  rang,
  etat,
  score,
  etoiles,
  libelle,
  choisi,
  grand = false,
  onChoisir,
  style,
}: {
  rang: Rang;
  etat: EtatNoeud;
  score: number | null;
  etoiles?: number;
  libelle: string;
  choisi: boolean;
  grand?: boolean;
  onChoisir: () => void;
  style?: CSSProperties;
}) {
  const p = Math.round(Math.min(1, score ?? 0) * 100);
  const taille = grand ? 'h-14 w-14' : 'h-10 w-10';
  // Atteint : le fond pris dans le métal du rang, ses crans allumés dessus.
  const fond =
    etat === 'atteint'
      ? { background: `color-mix(in srgb, ${couleurRang(rang)} 22%, rgb(var(--panel)))`, borderColor: couleurRang(rang), color: couleurRang(rang) }
      : etat === 'enCours' && !grand
        ? { background: `conic-gradient(${couleurRang(rang)} ${p}%, rgb(var(--border-soft)) 0)`, borderColor: 'transparent' }
        : undefined;
  return (
    <ZoneCliquable
      onClick={onChoisir}
      aria-pressed={choisi}
      aria-label={libelle}
      title={libelle}
      style={{ ...style, ...fond }}
      className={`grid flex-none place-items-center rounded-full border border-border bg-panel2 font-mono text-micro font-bold text-ink-dimmer ${taille} ${
        choisi ? 'outline outline-1 outline-offset-[3px] outline-accent' : ''
      }`}
    >
      {grand ? (
        <Embleme rang={rang} taille={38} />
      ) : etat === 'enCours' ? (
        <span className="grid h-8 w-8 place-items-center rounded-full bg-panel text-ink">{p}</span>
      ) : etat === 'atteint' ? (
        etoiles ? <EtoilesRang rang={rang} n={etoiles} taille={10} /> : <Check size={16} />
      ) : (
        // À venir : les crans du niveau, en retrait.
        <span className="opacity-40" data-a-venir>
          <EtoilesRang rang={rang} n={etoiles ?? 0} taille={10} />
        </span>
      )}
    </ZoneCliquable>
  );
}

// ─── L'arbre à la souris ───────────────────────────────────────────────────

const HAUTEUR = 350;
const Y_BRANCHE: Record<CleBranche, number> = { efficience: 112, vitesse: 170, attribut: 262, type: 320 };
const Y_RACINE = (Y_BRANCHE.efficience + Y_BRANCHE.type) / 2;
const X_RACINE = 44;
const X_ETIQUETTE = 96;
const L_ETIQUETTE = 150;
const X0 = 300;
const PAS_RANG = 164;
const PAS_ETOILE = 50;
// Une colonne par rang à étoiles, puis Légende.
const X_LEGENDE = X0 + RANGS_ETOILES.length * PAS_RANG + 28;
const LARGEUR = X_LEGENDE + 56;
const xNiveau = (i: number) => X0 + Math.floor(i / 3) * PAS_RANG + (i % 3) * PAS_ETOILE;
const courbe = (x1: number, y1: number, x2: number, y2: number) => {
  const m = (x1 + x2) / 2;
  return `M${x1} ${y1} C${m} ${y1},${m} ${y2},${x2} ${y2}`;
};
const COLONNES: { rang: Rang; x: number; l: number }[] = [
  { rang: 0, x: 0, l: X0 - 34 },
  ...RANGS_ETOILES.map((rang) => ({ rang, x: X0 - 34 + (rang - 1) * PAS_RANG, l: PAS_RANG })),
  {
    rang: RANG_LEGENDE,
    x: X0 - 34 + RANGS_ETOILES.length * PAS_RANG,
    l: LARGEUR - (X0 - 34 + RANGS_ETOILES.length * PAS_RANG),
  },
];

function useLibelles() {
  const textes = useTraduction();
  const pourcent = usePourcent();
  const tp = textes.objectifs.progression;
  return {
    niveau: (b: CleBranche, i: number, e: EtatBranche) => {
      const etat = etatNiveau(e, i);
      const nom = `${nomBranche(textes, b)}, ${nomNiveau(textes, i)}`;
      return tp.noeud(nom, etat === 'enCours' ? tp.noeuds.enCours(pourcent(e.scores[i])) : tp.noeuds[etat]);
    },
    racine: tp.noeud(nomRang(textes, 0), tp.noeuds.atteint),
    legende: (atteint: boolean) => tp.noeud(nomRang(textes, RANG_LEGENDE), atteint ? tp.noeuds.atteint : tp.noeuds.aVenir),
  };
}

const estChoisi = (s: Selection, b: CleBranche, i: number) => s.type === 'niveau' && s.branche === b && s.index === i;

function ArbreBureau({ arbre, selection, onChoisir }: { arbre: Arbre; selection: Selection; onChoisir: (s: Selection) => void }) {
  const textes = useTraduction();
  const libelles = useLibelles();
  const { etat } = arbre;
  const acquis = 'rgb(var(--accent-lisible))';
  const eteint = 'rgb(var(--border))';
  const trait = (d: string, on: boolean, cle: string, tirets = false) => (
    <path key={cle} d={d} fill="none" stroke={on ? acquis : eteint} strokeWidth={on ? 2.5 : 1.5} strokeDasharray={tirets ? '5 4' : undefined} />
  );
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-panel">
      <div className="relative mx-auto" style={{ width: LARGEUR, height: HAUTEUR }}>
        {COLONNES.map((c, k) => (
          <div
            key={c.rang}
            className={`absolute inset-y-0 border-l border-border-soft ${k % 2 === 1 ? 'bg-panel2/50' : ''}`}
            style={{ left: c.x, width: c.l }}
          >
            <span className="absolute left-2.5 top-2.5 flex items-center gap-1.5 whitespace-nowrap font-display text-xs font-bold" style={{ color: couleurRang(c.rang) }}>
              <Embleme rang={c.rang} taille={22} />
              {nomRang(textes, c.rang)}
            </span>
          </div>
        ))}
        <svg width={LARGEUR} height={HAUTEUR} className="absolute inset-0" aria-hidden>
          {BRANCHES.map((b) => {
            const e = etat.branches[b];
            const y = Y_BRANCHE[b];
            return (
              <Fragment key={b}>
                {trait(courbe(X_RACINE + 28, Y_RACINE, X_ETIQUETTE, y), true, `r-${b}`)}
                {trait(`M${X_ETIQUETTE + L_ETIQUETTE} ${y} L${xNiveau(0) - 20} ${y}`, true, `e-${b}`, e.atteints === 0)}
                {Array.from({ length: NIVEAUX_ETOILES - 1 }, (_, i) =>
                  trait(`M${xNiveau(i) + 20} ${y} L${xNiveau(i + 1) - 20} ${y}`, i + 1 <= e.atteints, `n-${b}-${i}`, i + 1 === e.atteints)
                )}
                {trait(courbe(xNiveau(NIVEAUX_ETOILES - 1) + 20, y, X_LEGENDE - 28, Y_RACINE), e.atteints >= NIVEAUX_ETOILES, `l-${b}`)}
              </Fragment>
            );
          })}
        </svg>
        {DOMAINES.map((d) => (
          <span
            key={d}
            className="absolute font-display text-xs font-bold text-ink-dim"
            style={{ left: X_ETIQUETTE + 2, top: Y_BRANCHE[d === 'runes' ? 'efficience' : 'attribut'] - 50 }}
          >
            {nomDomaine(textes, d)}
          </span>
        ))}
        {BRANCHES.map((b) => {
          const e = etat.branches[b];
          const r = rangAtteint(e);
          return (
            <div
              key={b}
              className="absolute grid h-11 -translate-y-1/2 content-center rounded-lg border border-border-soft bg-panel px-2 leading-tight"
              style={{ left: X_ETIQUETTE, top: Y_BRANCHE[b], width: L_ETIQUETTE }}
            >
              <b className="truncate text-sm text-ink">{nomBranche(textes, b)}</b>
              <span className="whitespace-nowrap text-xs font-bold" style={{ color: couleurRang(r) }}>
                <TexteEtoiles texte={e.atteints === 0 ? nomRang(textes, 0) : nomNiveau(textes, e.atteints - 1)} />
              </span>
            </div>
          );
        })}
        <Noeud
          rang={0}
          etat="atteint"
          score={1}
          libelle={libelles.racine}
          choisi={selection.type === 'racine'}
          grand
          onChoisir={() => onChoisir({ type: 'racine' })}
          style={{ position: 'absolute', left: X_RACINE - 28, top: Y_RACINE - 28 }}
        />
        {BRANCHES.map((b) =>
          Array.from({ length: NIVEAUX_ETOILES }, (_, i) => {
            const e = etat.branches[b];
            const { rang, etoiles } = positionNiveau(i);
            return (
              <Noeud
                key={`${b}-${i}`}
                rang={rang}
                etat={etatNiveau(e, i)}
                score={e.scores[i]}
                etoiles={etoiles}
                libelle={libelles.niveau(b, i, e)}
                choisi={estChoisi(selection, b, i)}
                onChoisir={() => onChoisir({ type: 'niveau', branche: b, index: i })}
                style={{ position: 'absolute', left: xNiveau(i) - 20, top: Y_BRANCHE[b] - 20 }}
              />
            );
          })
        )}
        <Noeud
          rang={RANG_LEGENDE}
          etat={etat.legende ? 'atteint' : 'aVenir'}
          score={null}
          libelle={libelles.legende(etat.legende)}
          choisi={selection.type === 'legende'}
          grand
          onChoisir={() => onChoisir({ type: 'legende' })}
          style={{ position: 'absolute', left: X_LEGENDE - 28, top: Y_RACINE - 28 }}
        />
      </div>
    </div>
  );
}

// ─── L'arbre au doigt ──────────────────────────────────────────────────────

function ArbreTelephone({
  arbre,
  branche,
  onBranche,
  selection,
  onChoisir,
}: {
  arbre: Arbre;
  branche: CleBranche;
  onBranche: (b: CleBranche) => void;
  selection: Selection;
  onChoisir: (s: Selection) => void;
}) {
  const textes = useTraduction();
  const tp = textes.objectifs.progression;
  const libelles = useLibelles();
  const e = arbre.etat.branches[branche];
  const ligne = (rang: Rang, sous: string | null, noeuds: ReactNode) => (
    <div key={rang} className="relative grid min-h-[3.6rem] grid-cols-[2.5rem_1fr_auto] items-center gap-2.5 rounded-xl border border-border-soft bg-panel px-2.5 py-1.5">
      <Embleme rang={rang} taille={40} />
      <span className="font-display text-sm font-bold leading-tight" style={{ color: couleurRang(rang) }}>
        {nomRang(textes, rang)}
        {sous && <span className="block font-body text-xs font-normal text-ink-dimmer">{sous}</span>}
      </span>
      <span className="flex gap-2">{noeuds}</span>
    </div>
  );
  return (
    <div className="flex flex-col gap-2.5">
      <Segmented
        size="lg"
        options={BRANCHES.map((b) => ({ key: b, label: nomBranche(textes, b) }))}
        value={branche}
        onChange={onBranche}
      />
      <div className="relative flex flex-col gap-2 before:absolute before:bottom-5 before:left-[1.85rem] before:top-5 before:w-0.5 before:bg-border-soft">
        {ligne(
          0,
          tp.racine,
          <Noeud rang={0} etat="atteint" score={1} libelle={libelles.racine} choisi={selection.type === 'racine'} onChoisir={() => onChoisir({ type: 'racine' })} />
        )}
        {RANGS_ETOILES.map((rang) =>
          ligne(
            rang,
            null,
            [0, 1, 2].map((k) => {
              const i = (rang - 1) * 3 + k;
              return (
                <Noeud
                  key={i}
                  rang={rang}
                  etat={etatNiveau(e, i)}
                  score={e.scores[i]}
                  etoiles={k + 1}
                  libelle={libelles.niveau(branche, i, e)}
                  choisi={estChoisi(selection, branche, i)}
                  onChoisir={() => onChoisir({ type: 'niveau', branche, index: i })}
                  style={{ width: '2.75rem', height: '2.75rem' }}
                />
              );
            })
          )
        )}
        {ligne(
          RANG_LEGENDE,
          tp.sommet,
          <Noeud
            rang={RANG_LEGENDE}
            etat={arbre.etat.legende ? 'atteint' : 'aVenir'}
            score={null}
            libelle={libelles.legende(arbre.etat.legende)}
            choisi={selection.type === 'legende'}
            onChoisir={() => onChoisir({ type: 'legende' })}
          />
        )}
      </div>
    </div>
  );
}

// ─── Le détail d'un niveau ─────────────────────────────────────────────────

// Les objectifs d'un niveau, au format des objectifs perso : une fiche par set
// (runes) ou par secondaire (artéfacts), le compte face au visé, case par case.
function ObjectifsDuNiveau({ branche, index, arbre }: { branche: CleBranche; index: number; arbre: Arbre }) {
  const tp = useTraduction().objectifs.progression;
  const m = useMemo(() => mesurerNiveau(branche, index, arbre.compte), [branche, index, arbre.compte]);
  const o = m.objectifs;
  return (
    <section aria-label={tp.criteres} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-ink">{tp.criteres}</h3>
      {o.branche === 'efficience' || o.branche === 'vitesse' ? (
        <FichesRunes bloc={m.blocs[0]} sorte={o.branche} />
      ) : (
        <FichesArtefacts familles={m.familles} lignes={o.lignes} sorte={o.branche} />
      )}
    </section>
  );
}

function Detail({ selection, arbre }: { selection: Selection; arbre: Arbre }) {
  const textes = useTraduction();
  const tp = textes.objectifs.progression;
  const pourcent = usePourcent();
  const { etat } = arbre;
  const entete = (rang: Rang, titre: string, sous: string, statut: { texte: string; score: number | null }) => (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
      <Embleme rang={rang} taille={44} />
      <div className="flex min-w-0 flex-col">
        <h2 className="font-display text-lg tracking-wide" style={{ color: couleurRang(rang) }}>
          <TexteEtoiles texte={titre} />
        </h2>
        <span className="text-xs text-ink-dimmer">{sous}</span>
      </div>
      <span className={`rounded-md px-2 py-0.5 text-sm font-bold ${aplat(niveauScore(statut.score))}`}>{statut.texte}</span>
    </div>
  );

  if (selection.type === 'racine')
    return (
      <>
        {entete(0, nomRang(textes, 0), tp.arbre, { texte: tp.etat.atteint, score: 1 })}
        <p className="text-sm text-ink-dim">{tp.racine}</p>
      </>
    );

  if (selection.type === 'legende')
    return (
      <>
        {entete(RANG_LEGENDE, nomRang(textes, RANG_LEGENDE), tp.sommet, {
          texte: etat.legende ? tp.etat.atteint : tp.etat.verrouille,
          score: etat.legende ? 1 : 0,
        })}
        <ul className="flex flex-col gap-1.5">
          {BRANCHES.map((b) => {
            const e = etat.branches[b];
            const s = e.atteints === NIVEAUX_PAR_BRANCHE ? 1 : e.atteints / NIVEAUX_PAR_BRANCHE;
            return (
              <li key={b} className="flex items-center justify-between gap-3 border-t border-border-soft pt-1.5 text-sm">
                <span className="font-semibold text-ink">{nomBranche(textes, b)}</span>
                <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${aplat(niveauScore(s))}`}>
                  <TexteEtoiles texte={e.atteints === 0 ? nomRang(textes, 0) : nomNiveau(textes, e.atteints - 1)} />
                </span>
              </li>
            );
          })}
        </ul>
      </>
    );

  const { branche, index } = selection;
  const e = etat.branches[branche];
  const etatN = etatNiveau(e, index);
  const score = e.scores[index];
  const statut =
    etatN === 'atteint'
      ? { texte: tp.etat.atteint, score: 1 }
      : { texte: etatN === 'enCours' ? tp.etat.enCours(pourcent(score)) : tp.etat.aVenir(pourcent(score)), score };
  const { rang } = positionNiveau(index);
  const nom = nomNiveau(textes, index);
  return (
    <>
      {entete(rang, nom, `${nomBranche(textes, branche)} · ${nomDomaine(textes, DOMAINE[branche])}`, statut)}
      <p className="text-xs text-ink-dimmer">
        {tp.etapes[rang]} · {tp.sansSiMax}
      </p>
      <ObjectifsDuNiveau branche={branche} index={index} arbre={arbre} />
    </>
  );
}

// ─── La vue ────────────────────────────────────────────────────────────────

export function ObjectifsProgression() {
  const textes = useTraduction();
  const tp = textes.objectifs.progression;
  const arbre = useArbre();
  const [selection, setSelection] = useState<Selection>(() => {
    const s = selectionDemandee;
    selectionDemandee = null;
    if (s) return s;
    const e = arbre?.etat.branches.efficience;
    return e ? { type: 'niveau', branche: 'efficience', index: niveauVise(e) } : { type: 'racine' };
  });
  const [brancheTel, setBrancheTel] = useState<CleBranche>(selection.type === 'niveau' ? selection.branche : 'efficience');
  const [feuille, setFeuille] = useState(false);
  if (!arbre) return null;
  return (
    <div className="flex flex-col gap-5">
      <EnTete titre={textes.navigation.progression} sousTitre={tp.sousTitre} />
      <div className="hidden flex-col gap-3 lg:flex">
        <ArbreBureau arbre={arbre} selection={selection} onChoisir={setSelection} />
        <Legende />
        <section aria-live="polite" aria-label={tp.arbre} className="flex flex-col gap-3 rounded-xl border border-border bg-panel px-4 py-3.5">
          <Detail selection={selection} arbre={arbre} />
        </section>
      </div>
      <div className="lg:hidden">
        <ArbreTelephone
          arbre={arbre}
          branche={brancheTel}
          onBranche={setBrancheTel}
          selection={selection}
          onChoisir={(s) => {
            setSelection(s);
            setFeuille(true);
          }}
        />
        <MobileSheet ouvert={feuille} onFermer={() => setFeuille(false)} titre={tp.arbre}>
          <div className="flex flex-col gap-3">
            <Detail selection={selection} arbre={arbre} />
          </div>
        </MobileSheet>
      </div>
      <SuccesProgression succes={arbre.succes} />
      <ExigencesRangs />
    </div>
  );
}

function Legende() {
  const tp = useTraduction().objectifs.progression;
  const c = couleurRang(3);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-dim" aria-hidden>
      <span className="flex items-center gap-1.5">
        <span className="h-3.5 w-3.5 rounded-full border" style={{ background: `color-mix(in srgb, ${c} 22%, rgb(var(--panel)))`, borderColor: c }} />
        {tp.legende.atteint}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3.5 w-3.5 rounded-full" style={{ background: `conic-gradient(${c} 60%, rgb(var(--border-soft)) 0)` }} />
        {tp.legende.enCours}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3.5 w-3.5 rounded-full border border-border bg-panel2" />
        {tp.legende.aVenir}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-5 border-t-[2.5px] border-accent" />
        {tp.legende.chemin}
      </span>
    </div>
  );
}

// ─── Le résumé de la progression (vue Résumé) ──────────────────────────────

// Les fiches qui manquent le plus au niveau visé (`manquesNiveau`), nommées
// comme dans les objectifs : le set, ou la secondaire d'artéfact.
function manquesDe(m: MesureNiveau, j: Dictionnaire['jeu']) {
  const o = m.objectifs;
  return manquesNiveau(m).map((t) => ({
    texte: o.branche === 'efficience' || o.branche === 'vitesse' ? nomSet(j, t.cle) : titreLigne(o.lignes[Number(t.cle)], j),
    actuel: t.compte,
    vise: t.vise,
  }));
}

function CarteBranche({ branche, arbre }: { branche: CleBranche; arbre: Arbre }) {
  const textes = useTraduction();
  const tp = textes.objectifs.progression;
  const pourcent = usePourcent();
  const e = arbre.etat.branches[branche];
  const r = rangAtteint(e);
  const auBout = e.atteints === NIVEAUX_PAR_BRANCHE;
  const vise = niveauVise(e);
  const score = auBout ? 1 : e.scores[vise];
  const n = niveauScore(score);
  const manques = useMemo(
    () => (auBout ? [] : manquesDe(mesurerNiveau(branche, vise, arbre.compte), textes.jeu)),
    [auBout, branche, vise, arbre.compte, textes]
  );
  return (
    <article className="flex w-full flex-col gap-2.5 rounded-xl border border-border bg-panel px-3.5 py-3 lg:w-72">
      <div className="grid grid-cols-[3rem_1fr] items-center gap-2.5">
        <Embleme rang={r} taille={48} />
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="text-sm font-semibold text-ink-dim">{nomBranche(textes, branche)}</span>
          <span className="font-display text-lg font-bold" style={{ color: couleurRang(r) }}>
            <TexteEtoiles texte={e.atteints === 0 ? nomRang(textes, 0) : nomNiveau(textes, e.atteints - 1)} />
          </span>
          <span className="text-xs text-ink-dimmer">{tp.niveau(e.atteints, NIVEAUX_PAR_BRANCHE)}</span>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex justify-between gap-2 text-sm text-ink-dim">
          <span><TexteEtoiles texte={auBout ? tp.auBout : tp.vers(nomNiveau(textes, vise))} /></span>
          <span className="font-mono">{pourcent(score)}</span>
        </div>
        <span className="block h-2.5 overflow-hidden rounded-full border border-border-soft bg-panel2" aria-hidden>
          {n !== null && <span className={`block h-full ${fondNiveau(n)}`} style={{ width: `${Math.min(1, score ?? 0) * 100}%` }} />}
        </span>
      </div>
      {manques.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-ink-dimmer">{tp.manqueLePlus}</span>
          <ul className="flex flex-col gap-0.5 text-sm">
            {manques.map((m) => (
              <li key={m.texte} className="flex justify-between gap-2">
                <span className="min-w-0 truncate" title={m.texte}>
                  {m.texte}
                </span>
                <span className="flex-none font-mono">{tp.manque(m.actuel, m.vise)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Bouton
        taille="sm"
        libelle={tp.voirArbre}
        onClick={() => allerDansArbre({ type: 'niveau', branche, index: vise })}
      />
    </article>
  );
}

export function ResumeProgression() {
  const textes = useTraduction();
  const tp = textes.objectifs.progression;
  const arbre = useArbre();
  if (!arbre) return null;
  const rangDe = (d: Domaine) => {
    const e = brancheMoinsAvancee(arbre.etat, d);
    return { rang: rangAtteint(e), nom: e.atteints === 0 ? nomRang(textes, 0) : nomNiveau(textes, e.atteints - 1) };
  };
  return (
    <section className="flex flex-col gap-3" aria-labelledby="objectifs-progression">
      <h2 id="objectifs-progression" className="font-display text-base tracking-wide text-ink">
        {tp.resume}
      </h2>
      <div className="flex flex-wrap gap-x-8 gap-y-5">
        {DOMAINES.map((d) => {
          const { rang, nom } = rangDe(d);
          return (
            <div key={d} className="flex flex-col gap-2.5" style={styleRang(rang)}>
              <h3 className="flex items-center gap-2 text-sm text-ink-dim">
                <Embleme rang={rang} taille={22} />
                <b className="text-ink">{nomDomaine(textes, d)}</b> · <TexteEtoiles texte={tp.rangDomaine(nom)} />
              </h3>
              <div className="flex flex-wrap gap-3">
                {BRANCHES.filter((b) => DOMAINE[b] === d).map((b) => (
                  <CarteBranche key={b} branche={b} arbre={arbre} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
