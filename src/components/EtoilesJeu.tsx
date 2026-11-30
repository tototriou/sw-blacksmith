// Les étoiles des rangs de l'arène, dessinées comme sous un insigne du jeu :
// trois crans, ceux qu'on a dans le métal du rang (bronze, argent, or, rouge),
// les autres en brun sombre. Teintes : RANG_META (lib/rangsArene.ts).
//
// Le caractère « ★ » reste dans le texte, hors de la vue : un lecteur d'écran
// le lit, une recherche le trouve, et le nom d'un niveau reste une chaîne.

import { Fragment, useId } from 'react';
import { useTraduction } from '../hooks/useLangue';
import { RANGS_ETOILES, type Rang } from '../lib/progressionObjectifs';
import { ETOILE_ETEINTE, LISERE_JEU, RANG_META } from '../lib/rangsArene';

const BRANCHES_ETOILE = 'M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5 1.4-7.1-5.3-5 7.2-.9z';

// Un id de dégradé propre à chaque dessin : un même id répété ne vaut que pour
// le premier, et celui-ci peut être dans une vue masquée (bureau / téléphone),
// où le navigateur ne le peint pas.
const idSvg = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '');

function Etoile({ rang, allumee, taille }: { rang: Rang; allumee: boolean; taille: number | string }) {
  const id = `etoile-${idSvg(useId())}`;
  const [ombre, corps, reflet] = RANG_META[rang].metal;
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="block flex-none" style={{ width: taille, height: taille }} data-cran={allumee ? 'allume' : 'eteint'}>
      {allumee && (
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={reflet} />
            <stop offset="0.55" stopColor={corps} />
            <stop offset="1" stopColor={ombre} />
          </linearGradient>
        </defs>
      )}
      <path
        d={BRANCHES_ETOILE}
        fill={allumee ? `url(#${id})` : ETOILE_ETEINTE.fond}
        stroke={allumee ? LISERE_JEU : ETOILE_ETEINTE.lisere}
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Les crans d'un rang : `n` allumés sur `crans`. Légende n'en a pas.
// `taille` : en pixels, ou une longueur CSS (« 1em » suit le texte).
export function EtoilesRang({ rang, n, crans = 3, taille = 12 }: { rang: Rang; n: number; crans?: number; taille?: number | string }) {
  if (n <= 0) return null;
  return (
    <span className="inline-flex flex-none items-center gap-px align-[-0.12em]" data-etoiles-rang={rang} data-etoiles={n}>
      <span className="sr-only">{'★'.repeat(n)}</span>
      {Array.from({ length: crans }, (_, i) => (
        <Etoile key={i} rang={rang} allumee={i < n} taille={taille} />
      ))}
    </span>
  );
}

// Un texte dont les « Rang ★★ » prennent les étoiles du jeu (« Vers Combattant
// ★★ », « rang Challenger ★ »). Le rang se lit au nom qui précède les étoiles,
// dans la langue affichée ; sans nom de rang devant (un palier perso nommé avec
// des « ★ »), le texte reste tel quel.
export function TexteEtoiles({ texte }: { texte: string }) {
  const rangs = useTraduction().objectifs.progression.rangs;
  if (!texte.includes('★')) return <>{texte}</>;
  const morceaux = texte.split(/(★+)/);
  return (
    <>
      {morceaux.map((m, i) => {
        if (!m.startsWith('★')) return <Fragment key={i}>{m}</Fragment>;
        const avant = (morceaux[i - 1] ?? '').trimEnd();
        const rang = RANGS_ETOILES.find((r) => avant.endsWith(rangs[r]));
        return rang ? <EtoilesRang key={i} rang={rang} n={m.length} taille="1em" /> : <Fragment key={i}>{m}</Fragment>;
      })}
    </>
  );
}
