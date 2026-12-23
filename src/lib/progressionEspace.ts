// L'avancement de ce qui sépare la construction des moitiés de l'appariement :
// le rangement des demi-builds par note (tranchesDeNote.ts), puis le relevé
// des lignes et l'encodage (`analyserEspace`, appariementRapide.ts). Le tri
// des demi-builds utiles les précède (demiBuildsUtiles.ts), à la place de la
// construction ou avant elle quand il renonce (constructionTriee.ts). Ces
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
export type EtapeEspace = 'tri' | 'rangement' | 'comptage' | 'lancement';

/** La part du tri dans la barre quand il a lieu (durées relevées sur neuf millions de demi-builds utiles). */
const PART_DU_TRI = 0.4;
/** La part du rangement dans ce qui reste, quand il a lieu ; le reste va au comptage (durées relevées sur 1 440 000 places). */
const PART_DU_RANGEMENT = 0.6;

/**
 * Une seule barre pour toutes les étapes, qui ne recule pas de l'une à l'autre.
 * Une étape qui n'a pas lieu (le rangement d'un petit espace) laisse sa part
 * aux suivantes.
 * `poster` n'est appelé qu'une fois `delaiMs` passées depuis le début, puis au
 * plus une fois par `delaiMs` : un espace vite analysé ne montre rien. Un
 * suivi déjà montré finit toujours par `lancement`, barre pleine.
 */
export function suiviDeLEspace(
  poster: (etape: EtapeEspace, pct: number) => void, delaiMs: number, maintenant: () => number = () => performance.now()
): Record<'tri' | 'rangement' | 'comptage', Avancer> {
  let dernier = maintenant();
  let montre = false;
  // L'étape en cours, où elle commence dans la barre, et où elle finira : la suivante part de là.
  let enCours: EtapeEspace | null = null, debut = 0, fin = 0;
  const avancer = (etape: EtapeEspace, pct: number) => {
    const t = maintenant();
    if (t - dernier < delaiMs && !(montre && etape === 'lancement')) return;
    dernier = t;
    montre = true;
    poster(etape, Math.min(1, pct));
  };
  const etapeDe = (etape: EtapeEspace, largeur: number): Avancer => (part) => {
    if (etape !== enCours) { enCours = etape; debut = fin; fin = debut + (1 - debut) * largeur; }
    avancer(etape, debut + (fin - debut) * part);
  };
  const comptage = etapeDe('comptage', 1);
  return {
    tri: etapeDe('tri', PART_DU_TRI),
    rangement: etapeDe('rangement', PART_DU_RANGEMENT),
    comptage: (part) => { if (part >= 1) avancer('lancement', 1); else comptage(part); },
  };
}
