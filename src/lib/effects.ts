// Mapping des codes d'effets com2us (runes, artéfacts, reliques) → libellés.
// Aligné sur sw-exporter (app/mapping.js) et vérifié sur des exports réels.

import { ArtifactKind, EffectLine, RelicUnique, RuneDetail } from '../types';
import type { LexiqueJeu } from '../i18n/jeu';

export type StatKey = 'hp' | 'atk' | 'def' | 'spd' | 'cr' | 'cd' | 'res' | 'acc';

// Taux Crit, RES et Précision sont PLAFONNÉS à 100 % dans le jeu — leur effet
// ne va jamais au-delà, même si le total brut dépasse. Dmg Crit n'a pas ce
// plafond (200 %+ courant), ni les autres stats. Partagé entre la saisie de
// conditions (Outils → Optimizer) et l'affichage d'une fiche de monstre
// (MonsterGear.tsx) : même fait de jeu, une seule source de vérité.
export const CAPPED_STATS: ReadonlySet<StatKey> = new Set(['cr', 'res', 'acc']);

// Rune ANTIQUE : com2us encode sa classe au-delà de 10 (6★ antique = 16).
// Elles ont leurs propres tables de valeurs max, donc leur efficience et leur
// potentiel ne se comparent pas à ceux d'une rune normale.
export function isAncient(rune: { rank: number }): boolean {
  return rune.rank > 10;
}

// Effet de rune (pri_eff / prefix_eff / sec_eff) → stat visée + affichage.
// ⚠️ Pas de libellé ici : il vient du lexique du jeu (src/i18n/jeu/), dans la
// langue affichée — `libelleEffetRune` (ligne d'une rune) et `choixEffetRune`
// (filtre, sélecteur).
interface RuneEff {
  stat: StatKey;
  pct: boolean; // true → valeur en % qui s'applique à la base (PV/ATQ/DEF)
  suffix: string; // suffixe d'affichage ('%' ou '')
}

export const RUNE_EFFECT: Record<number, RuneEff> = {
  1: { stat: 'hp', pct: false, suffix: '' },
  2: { stat: 'hp', pct: true, suffix: '%' },
  3: { stat: 'atk', pct: false, suffix: '' },
  4: { stat: 'atk', pct: true, suffix: '%' },
  5: { stat: 'def', pct: false, suffix: '' },
  6: { stat: 'def', pct: true, suffix: '%' },
  8: { stat: 'spd', pct: false, suffix: '' },
  9: { stat: 'cr', pct: false, suffix: '%' },
  10: { stat: 'cd', pct: false, suffix: '%' },
  11: { stat: 'res', pct: false, suffix: '%' },
  12: { stat: 'acc', pct: false, suffix: '%' },
};

// Le libellé d'un effet de rune sur une LIGNE de rune ou une colonne : la stat,
// suivie de « % » pour un pourcentage de PV/ATQ/DEF (« PV% »).
export function libelleEffetRune(code: number, j: LexiqueJeu): string {
  const def = RUNE_EFFECT[code];
  return def ? `${j.stats[def.stat]}${def.pct ? '%' : ''}` : `#${code}`;
}

// Le libellé d'un effet de rune dans un CHOIX (filtre, sélecteur), comme le
// filtre du jeu : « PV + » (valeur fixe), « PV % ».
export function choixEffetRune(code: number, j: LexiqueJeu): string {
  return j.choixStat[code] ?? `#${code}`;
}

// Stat principale d'artéfact (pri_effect) : PV / ATQ / DEF plats. Le libellé :
// `j.stats[stat]`.
export const ARTIFACT_MAIN: Record<number, { stat: StatKey }> = {
  100: { stat: 'hp' },
  101: { stat: 'atk' },
  102: { stat: 'def' },
};

// Substats d'artéfacts (sec_effects). Effets conditionnels/situationnels :
// ils portent une valeur mais n'entrent pas dans les 8 stats de base.
//
// ⚠️ **Leurs libellés sont dans le lexique du jeu** (`sousProprietes`,
// src/i18n/jeu/), dans chaque langue : ceux de l'inventaire du jeu, relevés sur
// la « Recherche détaillée de sous-propriétés ». Une reformulation, même plus
// claire à nos yeux, empêche le joueur de faire le rapprochement. Les fonctions
// ci-dessous reçoivent le lexique (`j`) de la langue affichée.

// Stat principale de relique (pri_effect) : PV% / ATQ% / DEF%.
//
// ⚠️ Le libellé (`j.stats[stat]`) ne porte PAS le « % » : la valeur, elle,
// s'écrit « +12% ». Le jeu affiche « PV +12% » ; « PV% +12% » doublait le signe.
export const RELIC_MAIN: Record<number, { stat: StatKey }> = {
  100: { stat: 'hp' },
  101: { stat: 'atk' },
  102: { stat: 'def' },
};

// Options du sélecteur « Relique — principale » — courtes comme celles de
// l'artéfact (`ARTIFACT_MAIN_OPTIONS`, runeBuildOptim.ts), sans « Principale » :
// la liste est déjà nommée « Principale », et « Comme équipée » garde la pièce
// entière, ce que dit l'aide de la carte. Le « % » distingue la relique de
// l'artéfact (plat) — même stat, sémantique différente.
export function optionsPrincipaleRelique(j: LexiqueJeu): { code: 100 | 101 | 102; label: string }[] {
  return ([101, 102, 100] as const).map((code) => ({ code, label: `${j.stats[RELIC_MAIN[code].stat]} %` }));
}

// Rareté → libellé + couleur de texte + fond de bannière (dégradé sombre),
// façon bannière du jeu (ex. Légendaire = orange sur bordeaux).
//
// ⚠️ `color` sert à DEUX usages qui n'ont pas les mêmes contraintes :
//   - sur la BANNIÈRE, où le fond est le dégradé sombre `bg` dans les deux
//     thèmes — la couleur vive du jeu y est parfaite ;
//   - comme couleur de TEXTE sur un panneau (liste des runes, légende du
//     résumé), où elle doit suivre le thème. En clair, `#7cf0a6` sur blanc est
//     illisible.
// D'où `color` (bannière, fixe) et `ink` (texte, variable de thème). Les valeurs
// claires vivent dans index.css. Voir docs/03-developpeur/interface/.
// ⚠️ Le NOM d'un grade est dans le lexique du jeu (`nomGrade`, src/i18n/jeu/) :
// le mot du jeu, et son abréviation (`court`) réservée aux tuiles TROP ÉTROITES
// pour le mot entier — la liste de runes à deux colonnes sur téléphone, où
// « LÉGENDAIRE » à lui seul mangeait la moitié de la largeur utile. Le mot
// entier reste en `title`.
export const RARITY_META: Record<number, { color: string; bg: string; ink: string }> = {
  5: {
    color: '#f8b24a',
    bg: 'linear-gradient(180deg,#7a2a1c,#431310)',
    ink: 'rgb(var(--rarity-5))',
  },
  // ⚠️ Ordre du jeu : Commun (blanc) → Magique (VERT) → Rare (BLEU) → Héroïque
  // → Légendaire (orange). Vert et bleu étaient intervertis ici.
  //
  // Le RARE prend #154c79 comme teinte de référence : un bleu posé, pas
  // électrique. Il sert de FOND ; la couleur de texte en reprend la teinte
  // éclaircie, #154c79 étant trop sombre pour rester lisible sur le panneau.
  // L'héroïque garde son violet : essayé en #691d42, le rendu ne passait pas.
  4: {
    color: '#c88cff',
    bg: 'linear-gradient(180deg,#3f2270,#241145)',
    ink: 'rgb(var(--rarity-4))',
  },
  3: {
    color: '#6fa3cf',
    bg: 'linear-gradient(180deg,#154c79,#0d2c47)',
    ink: 'rgb(var(--rarity-3))',
  },
  2: {
    color: '#7cf0a6',
    bg: 'linear-gradient(180deg,#1f5a39,#0f3121)',
    ink: 'rgb(var(--rarity-2))',
  },
  1: {
    color: '#e6e6e6',
    bg: 'linear-gradient(180deg,#4a4a4a,#2a2a2a)',
    ink: 'rgb(var(--rarity-1))',
  },
};

// Colorisation du symbole de set selon la rareté de la rune (filtre CSS sur l'image).
// Base sépia+saturation (teinte ~orange), puis hue-rotate par rareté.
const SET_SHADOW = 'drop-shadow(rgba(10, 6, 3, 0.95) 0px 1px 1px)';
export const RARITY_FILTER: Record<number, string> = {
  5: `sepia(1) saturate(7.5) hue-rotate(330deg) brightness(0.9) contrast(1.18) ${SET_SHADOW}`, // Légendaire → orange
  4: `sepia(1) saturate(7.5) hue-rotate(235deg) brightness(0.9) contrast(1.18) ${SET_SHADOW}`, // Héroïque → violet
  // Rare : saturation abaissée (7.5 → 4.5) pour s'accorder au #154c79 posé de
  // `RARITY_META` — à 7.5 le bleu virait au néon.
  3: `sepia(1) saturate(4.5) hue-rotate(180deg) brightness(0.95) contrast(1.15) ${SET_SHADOW}`, // Rare → bleu
  2: `sepia(1) saturate(7.5) hue-rotate(80deg) brightness(0.9) contrast(1.18) ${SET_SHADOW}`, // Magique → vert
  1: `saturate(0) brightness(1.7) contrast(1.05) ${SET_SHADOW}`, // Normal → blanc
};

// Colorisation DORÉE des symboles de set dans les RANGÉES DE FILTRE (SetFilter,
// SetComboPicker). Les PNG du jeu sont multicolores : alignés par dizaines ils
// font une frise bruyante où rien ne ressort, et en thème clair leurs teintes
// pâles se fondent dans le panneau. Ramenés à une seule teinte dorée, la rangée
// se lit d'un coup.
//
// ⚠️ **Un FILTRE CSS, pas un masque** (contrairement au `tintColor` de
// RuneIcon) : masquer l'alpha remplit le glyphe d'aplat et l'icône paraît floue
// à 18 px. Le filtre conserve la luminance d'origine — le dessin reste net.
// Même technique que `RARITY_FILTER` ci-dessus.
//
// ⚠️ La recette vient du THÈME (`--filtre-glyphe-set*`, index.css) : le doré
// clair qui ressort sur le charbon de Forge ne fait que 1,75 sur une carte
// claire. En clair, le symbole reste doré et un liseré bronze le détache.
//
// `accentue` : l'entrée porte l'emphase (état actif d'un filtre) — le symbole
// contraste un cran de plus avec son fond : plus clair en Forge ; en clair, un
// or et un liseré plus soutenus.
// `surAplat` : le symbole est posé sur un aplat de braise
// (`ACTIF_FILTRE_LG`, filtre de sets à la souris), le même orange dans tous
// les thèmes. Il y garde le doré clair du repos de Forge, quel que soit le
// thème : accentué sur l'orange plein, le contraste agressait l'œil.
export const runeSetIconFilter = (accentue: boolean, surAplat = false) =>
  `var(${surAplat ? '--filtre-glyphe-set-aplat' : accentue ? '--filtre-glyphe-set-accentue' : '--filtre-glyphe-set'})`;

// Bonus de set : le nombre de pièces, pour la ligne « X Set : … ». L'effet
// est dans le lexique du jeu (`bonusSets`, src/i18n/jeu/), dans chaque langue.
// ⚠️ Précision et Tolérance y valent +10 points, comme le calcul
// (`POINTS_RES_PRE_PAR_AURA`, damage.ts) : le libellé suit le calcul.
export const SET_BONUS: Record<string, { pieces: number }> = {
  swift: { pieces: 4 },
  violent: { pieces: 4 },
  despair: { pieces: 4 },
  rage: { pieces: 4 },
  fatal: { pieces: 4 },
  vampire: { pieces: 4 },
  energy: { pieces: 2 },
  guard: { pieces: 2 },
  blade: { pieces: 2 },
  focus: { pieces: 2 },
  endure: { pieces: 2 },
  will: { pieces: 2 },
  nemesis: { pieces: 2 },
  shield: { pieces: 2 },
  revenge: { pieces: 2 },
  destroy: { pieces: 2 },
  fight: { pieces: 2 },
  determination: { pieces: 2 },
  enhance: { pieces: 2 },
  accuracy: { pieces: 2 },
  tolerance: { pieces: 2 },
  seal: { pieces: 2 },
  intangible: { pieces: 1 },
};

/* --------------------------------------------------------------------------
 * Sets de runes : activation
 * ----------------------------------------------------------------------- */

// Sets à 4 pièces. Tous les autres (dont Destroy) s'activent à 2 runes.
export const FOUR_PIECE_SETS = new Set(['swift', 'rage', 'fatal', 'despair', 'vampire', 'violent']);
export const INTANGIBLE_SET = 'intangible'; // rune joker : complète n'importe quel set

// Nombre de runes nécessaires pour activer un set.
export function setPieces(key: string): number {
  return FOUR_PIECE_SETS.has(key) ? 4 : 2;
}

// Un monstre porte 6 runes : une combinaison de sets ne peut pas coûter plus.
export const MAX_SET_PIECES = 6;

// Coût en runes d'une combinaison de sets.
export function setsCost(sets: string[]): number {
  return sets.reduce((n, k) => n + setPieces(k), 0);
}

// Peut-on encore ajouter ce set ? Combinaisons possibles sur 6 runes :
// 4+2 · 2+2+2 · 4 seul · 2+2 · 2 seul · aucun. Un seul set 4 pièces (4+4 = 8 > 6).
export function canAddSet(sets: string[], key: string): boolean {
  return setsCost(sets) + setPieces(key) <= MAX_SET_PIECES;
}

// Sets ACTIFS d'un build, à partir des sets de ses runes.
// Un set 2 pièces peut être actif PLUSIEURS fois (ex. 6 runes Fight → 3× Fight),
// d'où une liste (avec répétitions) et non un ensemble.
// Tri d'affichage : sets 4 pièces d'abord.
//
// ⚠️ Règle du jeu pour Intangible (texte en jeu) : « Seule 1 de ces runes peut
// être sertie par monstre. Quand une rune Intangible est sertie, elle remplace
// automatiquement une rune manquante pour l'activation d'un set de runes
// incomplet. Elle ne peut compléter qu'un seul set de rune et ne fonctionne pas
// quand il y a deux sets incomplets ou plus. » Deux conséquences, TOUTES DEUX
// nécessaires (un résultat annoncé actif à tort serait une stat affichée
// fausse, pas qu'un détail cosmétique) :
//  1. Un seul joker compte jamais — au-delà, les runes Intangible en trop ne
//     font rien (le jeu empêche d'en équiper deux sur le même monstre, mais
//     rien n'empêche cette fonction de recevoir des données qui en comptent
//     plusieurs, ex. une proposition de l'Optimizer avant son propre garde-fou
//     — voir runeBuildOptim.ts).
//  2. Le joker ne complète RIEN dès que DEUX sets ou plus sont incomplets
//     PARMI LES RUNES RÉELLEMENT PORTÉES — même celui qui ne lui manque
//     qu'UNE seule pièce. Compléter silencieusement le set le plus proche de
//     l'activation sans regarder si un AUTRE set (même non demandé par
//     l'utilisateur) est lui aussi incomplet annoncerait actif un set qui ne
//     l'est pas en jeu.
export function activeSets(keys: string[]): string[] {
  const count = new Map<string, number>();
  let jokers = 0;
  for (const key of keys) {
    if (!key) continue;
    if (key === INTANGIBLE_SET) jokers++;
    else count.set(key, (count.get(key) ?? 0) + 1);
  }
  jokers = Math.min(jokers, 1);

  const out: string[] = [];
  const partial: { key: string; missing: number }[] = [];
  for (const [key, n] of count) {
    const req = setPieces(key);
    for (let i = 0; i < Math.floor(n / req); i++) out.push(key);
    const rem = n % req;
    if (rem > 0) partial.push({ key, missing: req - rem });
  }

  // Un seul joker, un seul set incomplet : sinon il ne sait pas lequel aider,
  // donc il n'aide personne (voir le commentaire de règle ci-dessus).
  if (jokers === 1 && partial.length === 1 && jokers >= partial[0].missing) {
    out.push(partial[0].key);
  }

  out.sort((a, b) => (FOUR_PIECE_SETS.has(a) ? 0 : 1) - (FOUR_PIECE_SETS.has(b) ? 0 : 1));
  return out;
}

/* --------------------------------------------------------------------------
 * Bonus de set appliqués aux STATS du monstre
 * ----------------------------------------------------------------------- */

// Deux natures de bonus, à ne pas confondre :
//  - `pct`  : pourcentage de la stat de BASE (Swift +25 % de la VIT de base) ;
//  - `flat` : points ajoutés directement (Blade +12 POINTS de taux crit, et non
//             12 % des 15 % de base).
//
// ⚠️ Les sets « d'alliés » (Fight, Determination, Enhance, Accuracy, Tolerance)
// ne sont PAS ici : dans SW ils buffent l'équipe en combat et n'apparaissent pas
// sur la fiche de stats du monstre. Les autres sets (Violent, Despair, Vampire,
// Will, Nemesis, Shield, Revenge, Destroy, Seal, Intangible) n'ont aucun effet
// sur les stats.
export const SET_STAT_BONUS: Record<string, { stat: StatKey; pct?: number; flat?: number }> = {
  energy: { stat: 'hp', pct: 15 },
  guard: { stat: 'def', pct: 15 },
  swift: { stat: 'spd', pct: 25 },
  fatal: { stat: 'atk', pct: 35 },
  blade: { stat: 'cr', flat: 12 },
  rage: { stat: 'cd', flat: 40 },
  focus: { stat: 'acc', flat: 20 },
  endure: { stat: 'res', flat: 20 },
};

// Valeurs max (rune 6★, non antique) — pour l'efficience. Source sw-exporter.
export const MAINSTAT_MAX: Record<number, number> = {
  1: 2448, 2: 63, 3: 160, 4: 63, 5: 160, 6: 63, 8: 42, 9: 58, 10: 80, 11: 64, 12: 64,
};
// N.B. substats plats (PV/ATQ/DEF) : max « doublés » façon scoringsw
// (PV 3750, ATQ/DEF 200) → cohérent avec les efficiences observées.
export const SUBSTAT_MAX: Record<number, number> = {
  1: 3750, 2: 40, 3: 200, 4: 40, 5: 200, 6: 40, 8: 30, 9: 30, 10: 35, 11: 40, 12: 40,
};

// Dénominateurs du **SCORE SW** (celui affiché dans le jeu). Identiques à ceux
// de l'efficience pour les % / VIT / crit ; SEULES LES STATS PLATES DIFFÈRENT :
// le jeu les pondère à **0,35** (PV /1875 × 0,35, ATQ et DEF /100 × 0,35) là où
// l'efficience utilise la convention « doublée » de scoringsw.
//   → PV plat  : /5357,14 (score) contre /3750 (efficience)
//   → ATQ/DEF  : /285,71  (score) contre /200  (efficience)
// Une stat plate pèse donc ~1,43× moins dans le score que dans l'efficience.
const SCORE_FLAT_WEIGHT = 0.35;
export const SCORE_MAX: Record<number, number> = {
  1: 1875 / SCORE_FLAT_WEIGHT, // PV plat
  2: 40,
  3: 100 / SCORE_FLAT_WEIGHT, // ATQ plat
  4: 40,
  5: 100 / SCORE_FLAT_WEIGHT, // DEF plat
  6: 40,
  8: 30,
  9: 30,
  10: 35,
  11: 40,
  12: 40,
};

// Somme des ratios des stats SECONDAIRES (innée + substats, meule incluse),
// selon la table de dénominateurs fournie.
function subsRatio(rune: RuneDetail, table: Record<number, number>): number {
  let ratio = 0;
  for (const s of rune.subs) {
    const m = table[s.code];
    if (m) ratio += s.value / m;
  }
  if (rune.innate) {
    const m = table[rune.innate.code];
    if (m) ratio += rune.innate.value / m;
  }
  return ratio;
}

// **Score SW** — celui affiché dans le jeu. Ne compte QUE les stats secondaires
// (la principale n'entre pas), en centièmes, arrondi :
//
//   score = round( ( PV%+ATQ%+DEF%+PRÉ%+RES% )/40 + (VIT+TC)/30 + DCC/35
//                  + PV/1875×0,35 + (ATQ+DEF)/100×0,35 ) × 100 )
export function runeScore(rune: RuneDetail): number {
  return Math.round(subsRatio(rune, SCORE_MAX) * 100);
}

// Efficience d'une rune (%) : (main plafonné à 1 + Σ substats/max + innée/max) / 2.8.
// Meule incluse (déjà dans value). Max non antiques → antiques > 100%.
export function runeEfficiency(rune: RuneDetail): number {
  const mm = MAINSTAT_MAX[rune.main.code];
  const main = mm ? Math.min(rune.main.value / mm, 1) : 0;
  return ((main + subsRatio(rune, SUBSTAT_MAX)) / 2.8) * 100;
}

// Affichage d'un effet de rune (« ATQ +160 », « VIT +23 », « Dgts critiq. +7% »).
export function formatRuneEffect(e: EffectLine, j: LexiqueJeu): string {
  const def = RUNE_EFFECT[e.code];
  if (!def) return `#${e.code} +${e.value}`;
  return `${libelleEffetRune(e.code, j)} +${e.value}${def.suffix}`;
}

// Affichage de la stat principale d'un artéfact (plat).
export function formatArtifactMain(e: EffectLine, j: LexiqueJeu): string {
  const def = ARTIFACT_MAIN[e.code];
  return def ? `${j.stats[def.stat]} +${e.value}` : `#${e.code} +${e.value}`;
}

/**
 * Nettoie le bruit de virgule flottante d'une valeur d'artéfact.
 *
 * ⚠️ **Le bruit vient de com2us, pas de nous.** L'export contient tel quel
 * `1.4000000000000001`, `0.6000000000000001`, `0.8999999999999998` : le jeu
 * accumule les rolls en virgule flottante et sérialise le résultat. L'import
 * lit la valeur sans y toucher (`Number(e[1])`), donc l'écran affichait
 * « Dgts supp. en prop. des PV : 1.4000000000000001% ».
 *
 * ⚠️ **Arrondi à 2 décimales, jamais à l'entier.** Les lignes proportionnelles
 * (218 « en prop. des PV ») valent des DIXIÈMES — relevé sur 1 588 artéfacts
 * d'un compte réel : 0,1 à 1,4, aucune autre granularité. Arrondir à l'unité
 * écraserait 1,4 en 1. Deux décimales absorbent le bruit sans rien perdre de
 * ce que les données contiennent réellement.
 */
export function valeurArtefactPropre(v: number): number {
  return Math.round(v * 100) / 100;
}

// Affichage d'un substat d'artéfact (conditionnel).
export function formatArtifactSub(e: EffectLine, j: LexiqueJeu): string {
  const fn = j.sousProprietes[e.code];
  const v = valeurArtefactPropre(e.value);
  return fn ? fn(v) : `#${e.code} +${v}`;
}

// Le même libellé, **découpé autour de sa valeur** — pour que la fiche puisse
// teinter le nombre différemment du texte, comme le fait le jeu.
//
// ⚠️ Découpage de la chaîne PRODUITE, et non seconde table de libellés : la
// valeur ne tombe pas au même endroit d'un effet à l'autre (« Dégâts add. par
// 9% de l'ATQ » la met au milieu, « Vol de vie +33% » à la fin). Une table
// « libellé sans valeur » aurait dupliqué 48 lignes et divergé au premier
// ajustement — même raison qu'`artifactSubLabel`.
export function splitArtifactSub(e: EffectLine, j: LexiqueJeu): { avant: string; valeur: string; apres: string } {
  const texte = formatArtifactSub(e, j);
  // La valeur telle qu'elle a été écrite (décimales comprises : « 0.3 »),
  // avec le signe qui la précède et le % qui la suit s'il y en a un.
  //
  // ⚠️ **La valeur NETTOYÉE**, la même que celle réellement écrite dans
  // `texte` : bâtir le motif sur `e.value` brute chercherait
  // « 1.4000000000000001 » dans une chaîne qui affiche « 1.4 », le motif ne
  // matcherait pas, et la ligne perdrait sa teinte de valeur en silence.
  const motif = new RegExp(`[+-]?${String(valeurArtefactPropre(e.value)).replace('.', '\\.')}\\s*%?`);
  const m = motif.exec(texte);
  if (!m) return { avant: texte, valeur: '', apres: '' };
  return {
    avant: texte.slice(0, m.index),
    valeur: m[0],
    apres: texte.slice(m.index + m[0].length),
  };
}

/* ---- Propriétés secondaires d'artéfact, hors de tout exemplaire ----------
 * Une recommandation désigne une propriété SANS valeur (voir `RecoSlot.artifacts`)
 * : il faut donc pouvoir la nommer et savoir sur quelle sorte d'artéfact elle
 * peut tomber, sans avoir d'artéfact sous la main.
 * ---------------------------------------------------------------------- */

// Les formateurs ci-dessus intègrent la valeur ; on leur passe un JOKER plutôt
// que de dupliquer 45 libellés dans une seconde table qui dériverait.
//
// ⚠️ Le « +X% » est GARDÉ tel quel. Le retirer par expression régulière cassait
// les libellés qui portent la valeur au milieu (« Dégâts add. par X% des PV »)
// ou qui l'annoncent (« …, jusqu'à +X% » → « …, jusqu'à »).
export function artifactSubLabel(code: number, j: LexiqueJeu): string {
  const fn = j.sousProprietes[code];
  return fn ? fn('X' as unknown as number) : `#${code}`;
}

// Les codes de sous-propriété que l'app connaît (com2us : 200-226, 300-309,
// 400-411), en ordre croissant, indépendants de la langue : leurs libellés
// sont dans le lexique, qui doit porter exactement ces codes
// (tests/lexique-jeu.test.ts).
export const CODES_SOUS_PROPRIETES: readonly number[] = [
  ...Array.from({ length: 27 }, (_, i) => 200 + i),
  ...Array.from({ length: 10 }, (_, i) => 300 + i),
  ...Array.from({ length: 12 }, (_, i) => 400 + i),
];
const EST_SOUS_PROPRIETE: ReadonlySet<number> = new Set(CODES_SOUS_PROPRIETES);

export function isArtifactSub(code: number): boolean {
  return Number.isFinite(code) && EST_SOUS_PROPRIETE.has(code);
}

// Le NOM seul de la propriété, sans sa valeur — pour un filtre, où « +X% »
// n'apporte rien et allonge chaque libellé.
//
// ⚠️ Retirer « X% » à l'aveugle laisse des tournures bancales : la valeur est
// tantôt à la fin (« Vol de vie +X% »), tantôt annoncée par ce qui la précède
// (« …, jusqu'à +X% »), tantôt AU MILIEU (« Dégâts add. par X% des PV » →
// « Dégâts add. par des PV »). On nettoie donc les prépositions restées
// orphelines, en plus de la ponctuation — en français comme en anglais.
export function artifactSubName(code: number, j: LexiqueJeu): string {
  const { avant, apres } = splitArtifactSub({ code, value: 'X' as unknown as number }, j);
  return `${avant}${apres}`
    .replace(/,?\s*jusqu'à\s*$/i, '') // « …, jusqu'à » une fois la valeur ôtée
    // « par des PV » / « par de l'ATQ » : la valeur était entre les deux mots.
    .replace(/\bpar\s+(des?|du|de\s+l'|de\s+la)\s+/i, 'sur ')
    // Anglais : « …up to » en fin, « up to as the enemy's… » au milieu, et
    // « by of HP » quand la valeur était entre les deux mots.
    .replace(/\s*\bup to\s*$/i, '')
    .replace(/\bup to\s+(?=as\b)/i, '')
    .replace(/\bby\s+of\b/i, 'by % of')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,])/g, '$1')
    .replace(/[\s:]+$/, '')
    .trim();
}

// Sur quelle sorte d'artéfact une propriété peut-elle apparaître ? Les codes
// sont rangés par PLAGES dans les données com2us :
//   200-299 → les deux · 300-399 → attribut seul · 400-499 → type seul.
// Vérifié sur 2 120 artéfacts d'un compte réel : aucune plage ne débordait.
export function artifactSubKinds(code: number): ArtifactKind[] {
  if (code >= 300 && code < 400) return ['element'];
  if (code >= 400 && code < 500) return ['archetype'];
  return ['element', 'archetype'];
}

/* ---- Ordre d'affichage des propriétés secondaires --------------------- */

// ⚠️ **L'ORDRE EXACT de la « Recherche détaillée de sous-propriétés » du jeu**,
// relevé écran par écran. Ce n'est ni l'ordre des codes com2us, ni un ordre
// alphabétique : c'est celui que le joueur connaît, et il vaut PARTOUT dans
// l'application (filtre de l'inventaire, sélecteur des recommandations).
//
// ⚠️ **Cette liste servira à l'optimisation d'artéfacts** : elle regroupe les
// propriétés par famille (élémentaires, par compétence, dégâts additionnels…),
// ce qui est exactement le découpage dont un optimiseur a besoin pour raisonner
// « quelle ligne vaut quoi pour ce monstre ». La réordonner à la légère casserait
// donc plus qu'un affichage.
const SUB_ORDER: number[] = [
  // Dégâts infligés par élément
  300, 301, 302, 303, 304,
  // Dégâts reçus par élément
  305, 306, 307, 308, 309,
  // Dégâts critiques par compétence
  400, 401, 410, 411,
  // Soins par compétence
  404, 405, 406,
  // Précision par compétence
  407, 408, 409,
  // Renforcements
  226, 206,
  // Effets divers
  210, 214, 215,
  // Dégâts supplémentaires proportionnels
  218, 219, 220, 221,
  // Dégâts critiques conditionnels
  222, 223, 224, 225,
];

// Rang d'affichage. Les propriétés hors de la liste du jeu passent en fin
// (« Autres sous-propriétés »), dans l'ordre de leur code.
export function artifactSubOrder(code: number): number {
  const i = SUB_ORDER.indexOf(code);
  return i >= 0 ? i : SUB_ORDER.length + code;
}

// Une propriété que la recherche du jeu ne liste pas nommément : elle tombe
// sous « Autres sous-propriétés ».
export function isAutreSousPropriete(code: number): boolean {
  return !SUB_ORDER.includes(code);
}

// Propriétés proposables pour une sorte d'artéfact, **rangées par catégorie**
// (voir ci-dessus).
export function artifactSubsFor(kind: ArtifactKind, j: LexiqueJeu): { code: number; label: string }[] {
  return [...CODES_SOUS_PROPRIETES]
    .filter((c) => artifactSubKinds(c).includes(kind))
    .sort((a, b) => artifactSubOrder(a) - artifactSubOrder(b))
    .map((code) => ({ code, label: artifactSubLabel(code, j) }));
}

// Affichage de la stat principale d'une relique (en %).
export function formatRelicMain(e: EffectLine, j: LexiqueJeu): string {
  const def = RELIC_MAIN[e.code];
  return def ? `${j.stats[def.stat]} +${e.value}%` : `#${e.code} +${e.value}`;
}

// Limite de poses simultanées d'une relique sur le compte
// (docs/03-developpeur/optimizer/ § Ce que le moteur lit d'une relique —
// AFFICHÉE, jamais opposée). Valeur de
// jeu susceptible de rebouger : une seule
// constante nommée, à son seul point d'usage (`RelicDetailBox`).
export const RELIC_MAX_INSTANCES = 150;

// Ligne de compteur affichée dans le détail d'une relique. Aucun libellé
// relevé en jeu pour cette mécanique (seul exemple d'affichage connu :
// « 96 / 150 ») : phrase choisie ici, comme les textes
// de refus et les libellés propres à l'écran.
export function formatRelicUsage(count: number): string {
  return `Équipée sur ${count} exemplaire${count > 1 ? 's' : ''} / ${RELIC_MAX_INSTANCES}`;
}

/* --------------------------------------------------------------------------
 * Propriétés uniques de relique — les 16 types
 * -----------------------------------------------------------------------
 *
 * ⚠️ **Table OFFICIELLE, pas une déduction.** Com2uS publie les 16 propriétés
 * exclusives, réparties en 6 groupes selon leur fonction (note de mise à jour
 * des Reliques, sw.com2us.com). L'ordre du tableau officiel EST la numérotation
 * du champ `type` de l'export : les six pièces lues en jeu tombent toutes juste,
 * y compris les deux qui partagent une tranche de 2 500 sur deux stats
 * différentes (type 1 → ATQ, type 5 → DEF).
 *
 *   | Type | Pièce lue en jeu | Vérifie |
 *   |---|---|---|
 *   | 1 | +9 Conquête Aiguisé, `sec [1, 1000, 1]` | Conquête · ATQ |
 *   | 3 | +6 Conquête Robuste, `sec [3, 27000, 1]` | Conquête · max des PV |
 *   | 5 | Ténacité Inébranlable, `sec [5, 2500, 1]` | Ténacité · DEF |
 *   | 6 | +7 Ténacité Robuste, `sec [6, 27000, 1]` | Ténacité · max des PV |
 *   | 7 | +5 Bravoure Agile, `sec [7, 250, 2]` | Bravoure · VIT |
 *   | 14 | +8 Origine Agile, `sec [14, 200, 2]` | Origine · VIT |
 *
 * ⚠️ **Le SENS et la NATURE de l'effet appartiennent au type**, jamais au
 * fichier : celui-ci écrit `1` pour « +1 % de dégâts infligés » (type 1) comme
 * pour « −1 % de dégâts reçus » (type 5). Sans cette table, aucun affichage
 * juste n'était possible — voir docs/02-app/compte/.
 *
 * ⚠️ **La tranche baisse par paliers de 3 niveaux**, et le pourcentage ne
 * bouge pas : `RELIC_TRANCHES` et `RELIC_POURCENT` plus bas. Une pièce lue
 * dans un fichier porte sa valeur du moment : rien à calculer pour elle. Ces
 * deux tables servent à décrire une relique qu'on n'a pas sous la main (la
 * fiche du Calculateur de dégâts).
 * ----------------------------------------------------------------------- */

// La stat de référence, dans les mots du jeu (`phrase`) et en abrégé pour le
// repli (`court`).
const R_ATQ = { phrase: "d'ATQ", court: 'ATQ' };
const R_DEF = { phrase: 'de DEF', court: 'DEF' };
const R_PV = { phrase: 'du max des PV', court: 'PV' };
// ⚠️ Le tableau officiel dit « vitesse d'attaque », l'objet en jeu dit « VIT ».
// C'est l'objet qui fait foi : c'est lui que le joueur a sous les yeux.
const R_VIT = { phrase: 'de VIT', court: 'VIT' };

type RelicGroupe = (percent: number, tranche: string, stat: string) => string;
export type RelicGroupeNom = 'conquete' | 'tenacite' | 'bravoure' | 'eternite' | 'origine' | 'regeneration';

// Les six groupes, dans la formulation de la FICHE D'OBJET — relevée sur des
// pièces réelles pour Conquête, Ténacité, Bravoure et Origine ; Éternité et
// Régénération suivent le même moule, la fonction venant du tableau officiel.
//
// ⚠️ Les crochets sont ceux du jeu : il encadre les gains de stat, pas les
// modificateurs de dégâts. On recopie, on ne normalise pas.
const CONQUETE: RelicGroupe = (p, t, s) => `DGTS infligés +${p}% tous les ${t} pts ${s} au début du combat`;
const TENACITE: RelicGroupe = (p, t, s) => `DGTS reçus -${p}% tous les ${t} pts ${s} au début du combat`;
const BRAVOURE: RelicGroupe = (p, t, s) => `[ATQ +${p}% tous les ${t} pts ${s}] au début du combat`;
const ETERNITE: RelicGroupe = (p, t, s) => `[DEF +${p}% tous les ${t} pts ${s}] au début du combat`;
const ORIGINE: RelicGroupe = (p, t, s) => `[Max des PV +${p}% tous les ${t} pts ${s}] au début du combat`;
const REGENERATION: RelicGroupe = (p, t, s) =>
  `[Soins et boucliers accordés +${p}% tous les ${t} pts ${s}] au début du combat`;

export const RELIC_UNIQUE: Record<number, { effet: RelicGroupe; groupe: RelicGroupeNom; stat: { phrase: string; court: string } }> = {
  1: { effet: CONQUETE, groupe: 'conquete', stat: R_ATQ },
  2: { effet: CONQUETE, groupe: 'conquete', stat: R_DEF },
  3: { effet: CONQUETE, groupe: 'conquete', stat: R_PV },
  4: { effet: TENACITE, groupe: 'tenacite', stat: R_ATQ },
  5: { effet: TENACITE, groupe: 'tenacite', stat: R_DEF },
  6: { effet: TENACITE, groupe: 'tenacite', stat: R_PV },
  7: { effet: BRAVOURE, groupe: 'bravoure', stat: R_VIT },
  8: { effet: BRAVOURE, groupe: 'bravoure', stat: R_DEF },
  9: { effet: BRAVOURE, groupe: 'bravoure', stat: R_PV },
  10: { effet: ETERNITE, groupe: 'eternite', stat: R_ATQ },
  11: { effet: ETERNITE, groupe: 'eternite', stat: R_VIT },
  12: { effet: ETERNITE, groupe: 'eternite', stat: R_PV },
  13: { effet: ORIGINE, groupe: 'origine', stat: R_ATQ },
  14: { effet: ORIGINE, groupe: 'origine', stat: R_VIT },
  15: { effet: ORIGINE, groupe: 'origine', stat: R_DEF },
  16: { effet: REGENERATION, groupe: 'regeneration', stat: R_PV },
};

/* --------------------------------------------------------------------------
 * Le niveau fixe la tranche, la propriété fixe le pourcentage
 * -----------------------------------------------------------------------
 *
 * Règle donnée par l'utilisateur (2026-12-30) : le pourcentage par tranche ne
 * dépend que de ce que la propriété augmente, et c'est le niveau de la relique
 * qui fait varier la tranche, aux stades +3, +6, +9, +12 et +15. Les 42
 * propriétés distinctes lues dans deux exports de compte la suivent toutes,
 * pourcentage et palier compris (un niveau +7 a la tranche de +6).
 * ----------------------------------------------------------------------- */

/** Les niveaux où la tranche d'une propriété unique change. */
export const RELIC_PALIERS = [0, 3, 6, 9, 12, 15] as const;
export type RelicPalier = (typeof RELIC_PALIERS)[number];

/** Le palier d'un niveau de relique : celui qu'il a atteint (+7 est au palier +6). */
export function palierDeRelique(niveau: number): RelicPalier {
  let atteint: RelicPalier = RELIC_PALIERS[0];
  for (const palier of RELIC_PALIERS) if (niveau >= palier) atteint = palier;
  return atteint;
}

/**
 * La tranche de chaque stat de référence (`stat.court`), palier par palier
 * (`RELIC_PALIERS`).
 *
 * Lues sur des pièces réelles (deux exports de compte) : ATQ à +3, +6, +9 et
 * +12 ; DEF à +0, +6, +9 et +12 ; PV de +0 à +12 ; VIT de +0 à +9. L'ATQ et la
 * DEF ont la même tranche à chaque palier où les deux ont été vues : chacune
 * prend à l'autre le palier qui lui manque (+0 pour l'ATQ, +3 pour la DEF).
 *
 * ⚠️ **Aucune pièce à +15 n'a été lue.** 500 pour l'ATQ et la DEF vient d'un
 * guide communautaire (gacha.gg : « 2,500 at +0 down to 500 at +15 »), non
 * recoupé. Et **trois valeurs sont des HYPOTHÈSES**, qu'aucune pièce ni aucun
 * texte ne donne : PV à +15 (9 000), VIT à +12 (125) et VIT à +15 (100).
 *   - PV à +15 : la tranche des PV vaut 18 fois celle de l'ATQ aux cinq paliers
 *     lus ; 18 × 500 = 9 000.
 *   - VIT à +12 et +15 : la VIT n'a pas la proportion de l'ATQ (300, 250, 200,
 *     150 contre 2 500, 2 000, 1 500, 1 000). On lui prête la même forme : le
 *     pas des premiers paliers, divisé par deux pour les deux derniers (ATQ :
 *     −500 puis −250 ; VIT : −50 puis −25). Deux autres lectures : la
 *     proportion de l'ATQ (× 0,3 puis × 0,2 de la tranche de +0) donnerait 90
 *     et 60 ; un pas constant de 50 donnerait 100 et 50.
 * À remplacer par une valeur lue en jeu.
 */
export const RELIC_TRANCHES: Readonly<Record<string, readonly number[]>> = {
  ATQ: [2500, 2000, 1500, 1000, 750, 500],
  DEF: [2500, 2000, 1500, 1000, 750, 500],
  PV: [45000, 36000, 27000, 18000, 13500, 9000],
  VIT: [300, 250, 200, 150, 125, 100],
};

// Les trois hypothèses de `RELIC_TRANCHES`, par stat : l'écran qui propose ces
// paliers les dit supposés (`trancheSupposee`). Une valeur lue en jeu se retire
// d'ici en même temps qu'elle se corrige au-dessus.
const RELIC_PALIERS_SUPPOSES: Readonly<Record<string, readonly RelicPalier[]>> = { PV: [15], VIT: [12, 15] };

/**
 * Le pourcentage accordé par tranche, fixé par le groupe : 1 % pour les dégâts
 * infligés et les dégâts reçus, 2 % pour l'ATQ, la DEF, les PV et les soins et
 * boucliers (règle donnée par l'utilisateur). Les pièces lues couvrent les six
 * groupes et portent toutes ce pourcentage.
 */
export const RELIC_POURCENT: Readonly<Record<RelicGroupeNom, number>> = {
  conquete: 1,
  tenacite: 1,
  bravoure: 2,
  eternite: 2,
  origine: 2,
  regeneration: 2,
};

/**
 * La propriété unique de ce type sur une relique de ce niveau : sa tranche et
 * son pourcentage. `undefined` pour un type hors de la table officielle.
 */
export function relicUniqueAuNiveau(type: number, niveau: number): RelicUnique | undefined {
  const def = RELIC_UNIQUE[type];
  const tranches = def ? RELIC_TRANCHES[def.stat.court] : undefined;
  if (!def || !tranches) return undefined;
  return { type, tranche: tranches[RELIC_PALIERS.indexOf(palierDeRelique(niveau))]!, percent: RELIC_POURCENT[def.groupe] };
}

/**
 * Le palier où cette propriété unique est celle du jeu : même tranche et même
 * pourcentage. `null` : elle n'est pas dans l'échelle connue (type ajouté par
 * le jeu, échelle changée, valeurs saisies à la main).
 */
export function palierDeLaPropriete(u: RelicUnique): RelicPalier | null {
  const def = RELIC_UNIQUE[u.type];
  const rang = def ? (RELIC_TRANCHES[def.stat.court]?.indexOf(u.tranche) ?? -1) : -1;
  return rang >= 0 && u.percent === RELIC_POURCENT[def!.groupe] ? RELIC_PALIERS[rang]! : null;
}

/** Vrai quand la tranche de cette propriété est une des hypothèses de l'échelle, jamais lue. */
export function trancheSupposee(u: RelicUnique): boolean {
  const palier = palierDeLaPropriete(u);
  const stat = RELIC_UNIQUE[u.type]?.stat.court;
  return palier !== null && stat !== undefined && (RELIC_PALIERS_SUPPOSES[stat]?.includes(palier) ?? false);
}

// Propriété unique d'une relique : la FORMULE, jamais un libellé d'effet.
//
// ⚠️ **On n'invente pas ce que l'effet fait.** L'export ne porte qu'un numéro de
// type, sans aucune table qui dise « type 12 = … ». Une description devinée
// serait fausse en silence sur un effet de combat — exactement l'erreur que le
// dépôt s'interdit. Ce qui est CERTAIN, et vérifiable dans le fichier, c'est la
// mécanique : un pourcentage accordé par tranche de stat (« +1 % par 2 500 »),
// et c'est cela qu'on affiche.
//
// ⚠️ Le pourcentage peut manquer (fichier de prépa exporté par une version
// antérieure, qui ne transportait que le type et la tranche) : on annonce alors
// la tranche seule, plutôt qu'un « +0 % » qui serait faux.
// Mot du jeu qui ouvre la phrase d'un groupe — CONQUETE/TENACITE/BRAVOURE/
// ETERNITE/ORIGINE/REGENERATION ci-dessus, recopié à l'identique. UN PAR
// GROUPE (six entrées), jamais un par type (seize) : une mise à jour de la
// phrase d'un groupe n'a qu'un seul endroit à corriger ici aussi. Sert
// UNIQUEMENT à `relicUniqueEffectLabel` ci-dessous — jamais une table
// déconnectée de RELIC_UNIQUE (game-data-curation) : si un mot change dans
// une des six phrases au-dessus, celui-ci doit changer avec.
const RELIC_GROUPE_EFFET: Record<RelicGroupeNom, string> = {
  conquete: 'DGTS infligés',
  tenacite: 'DGTS reçus',
  bravoure: 'ATQ',
  eternite: 'DEF',
  origine: 'Max des PV',
  regeneration: 'Soins et boucliers accordés',
};

// Libellé de propriété unique « <effet> en fonction <stat> » — sélecteur « Relique — propriété unique » et carte
// candidat, MÊME libellé aux deux endroits. DÉRIVÉ de `RELIC_UNIQUE` : les
// deux moitiés (`RELIC_GROUPE_EFFET`, `stat.phrase`) sont des mots du jeu,
// l'assemblage lui-même (« en fonction ») est le nôtre.
export function relicUniqueEffectLabel(type: number): string | undefined {
  const def = RELIC_UNIQUE[type];
  return def ? `${RELIC_GROUPE_EFFET[def.groupe]} en fonction ${def.stat.phrase}` : undefined;
}

export function formatRelicUnique(u: RelicUnique): string {
  const nombre = u.tranche.toLocaleString('fr-FR');
  const def = RELIC_UNIQUE[u.type];
  // ⚠️ **Sans pourcentage, pas de phrase** — un fichier de prépa partagé par une
  // version antérieure ne transportait que le type et la tranche. On annonce
  // alors la tranche et sa stat, plutôt qu'une phrase trouée ou un « +0 % ».
  // ⚠️ Type inconnu = type AJOUTÉ par une mise à jour du jeu (« d'autres
  // propriétés pourront être ajoutées ultérieurement », dit la note officielle).
  // On annonce alors la mécanique sans SIGNE ni stat : les deux appartiennent au
  // type, et les inventer se tromperait une fois sur deux.
  if (!def) return u.percent ? `${u.percent}% par tranche de ${nombre}` : `par tranche de ${nombre}`;
  if (!u.percent) return `par tranche de ${nombre} ${def.stat.court}`;
  return def.effet(u.percent, nombre, def.stat.phrase);
}
