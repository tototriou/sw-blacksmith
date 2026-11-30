import type { Rang } from './progressionObjectifs';

// Les couleurs des rangs de l'arène, relevées sur les insignes du jeu : chaque
// rang a son métal — Débutant le fer, Challenger le bronze, Combattant
// l'argent, Conquérant l'or, Justicier le turquoise, Gardien le rouge, Légende
// le magenta — et les étoiles de ses crans prennent la même teinte ; un cran
// pas encore atteint est une étoile brun sombre.
//
// Comme le dégradé des raretés (`RARITY_META`, effects.ts), le DESSIN garde les
// teintes du jeu, identiques dans les deux thèmes ; le TEXTE passe par les
// tokens `--rang-0` … `--rang-6` (index.css), qui tiennent le contraste.
//
// `metal` : [ombre, corps, reflet], du plus sombre au plus clair.

export interface RangMeta {
  metal: [string, string, string];
  ink: string;
}

export const RANG_META: Record<Rang, RangMeta> = {
  0: { metal: ['#412d20', '#88786f', '#b9a99f'], ink: 'rgb(var(--rang-0))' },
  1: { metal: ['#8a4f22', '#ca8c53', '#f1c084'], ink: 'rgb(var(--rang-1))' },
  2: { metal: ['#7d7867', '#b8b3a3', '#ede9de'], ink: 'rgb(var(--rang-2))' },
  3: { metal: ['#ad7722', '#d5aa47', '#f6d89a'], ink: 'rgb(var(--rang-3))' },
  4: { metal: ['#18605b', '#259a98', '#6be0d4'], ink: 'rgb(var(--rang-4))' },
  5: { metal: ['#700f05', '#b51d2b', '#e07e6c'], ink: 'rgb(var(--rang-5))' },
  6: { metal: ['#6e132e', '#be3988', '#eda0c8'], ink: 'rgb(var(--rang-6))' },
};

// Le cran éteint : le brun sombre du fanion, et son liseré.
export const ETOILE_ETEINTE = { fond: '#4a260f', lisere: '#2c1406' } as const;
// Le liseré des étoiles allumées et des insignes.
export const LISERE_JEU = '#2c1406';
// L'éclat en haut d'une étoile frappée sur un insigne.
export const ECLAT_JEU = '#fffaf0';
