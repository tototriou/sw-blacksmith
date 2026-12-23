// L'avancement de ce qui sépare la construction des moitiés de l'appariement :
// le rangement des demi-builds par note (tranchesDeNote.ts), puis le relevé
// des lignes et l'encodage (`analyserEspace`, appariementRapide.ts). Ces
// calculs tiennent un seul fil et durent des dizaines de secondes quand les
// compartiments comptent des millions de demi-builds : sans lui, l'écran
// restait sur la fin de la construction. Il ne fait que lire où ils en sont,
// et ne change rien de ce qu'ils rendent.

/** Reçoit la part faite d'un calcul, de 0 à 1, jamais en baisse. */
export type Avancer = (part: number) => void;

/** L'avancement d'une partie d'un calcul, qui va de `de` à `a` du tout. */
export function partieDe(avancer: Avancer | undefined, de: number, a: number): Avancer | undefined {
  return avancer && ((part) => avancer(de + (a - de) * part));
}

/** Tous les combien de demi-builds un calcul dit où il en est : une puissance de deux, lue par un masque. */
export const PAS_D_AVANCEMENT = 1 << 16;

/** `lancement` : l'espace est analysé, les Workers d'appariement reçoivent leurs tableaux ; la barre reste pleine jusqu'à la première paire. */
export type EtapeEspace = 'rangement' | 'comptage' | 'lancement';

/** La part du rangement dans la barre quand il a lieu ; le reste va au comptage (durées relevées sur 1 440 000 places). */
const PART_DU_RANGEMENT = 0.6;

/**
 * Une seule barre pour les deux étapes, qui ne recule pas de l'une à l'autre.
 * Sans rangement (petit espace, autre objectif), le comptage la remplit seul.
 * `poster` n'est appelé qu'une fois `delaiMs` passées depuis le début, puis au
 * plus une fois par `delaiMs` : un espace vite analysé ne montre rien. Un
 * suivi déjà montré finit toujours par `lancement`, barre pleine.
 */
export function suiviDeLEspace(
  poster: (etape: EtapeEspace, pct: number) => void, delaiMs: number, maintenant: () => number = () => performance.now()
): Record<'rangement' | 'comptage', Avancer> {
  let dernier = maintenant();
  let montre = false;
  let range = false;
  const avancer = (etape: EtapeEspace, pct: number) => {
    const t = maintenant();
    if (t - dernier < delaiMs && !(montre && etape === 'lancement')) return;
    dernier = t;
    montre = true;
    poster(etape, Math.min(1, pct));
  };
  return {
    rangement: (part) => { range = true; avancer('rangement', PART_DU_RANGEMENT * part); },
    comptage: (part) => {
      if (part >= 1) avancer('lancement', 1);
      else avancer('comptage', range ? PART_DU_RANGEMENT + (1 - PART_DU_RANGEMENT) * part : part);
    },
  };
}
