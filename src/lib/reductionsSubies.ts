// Ce qu'un défenseur oppose aux dégâts au-delà de ses PV et de sa DEF : les
// lignes d'artéfact de dégâts reçus et son passif de réduction.
//
// Ce fichier dit COMBIEN, et quand. Le terme de l'équation où ces
// pourcentages entrent est celui de damage.ts (`DamageSetup.enemyReductionPct`
// et `enemyCritDmgRecuPct`, lus par `termesDuReglage`) : aucune formule ici.
import type { ArtifactDetail, ElementKey } from '../types';
import type { Competence, DetailMonstre } from './monsterSkills';

// « Réd. des dgts reçus du <élément> » : l'élément de l'ATTAQUANT que la ligne
// vise, dans l'ordre des lignes de dégâts infligés (300-304).
const CODE_DEGATS_RECUS: Record<number, ElementKey> = {
  305: 'fire',
  306: 'water',
  307: 'wind',
  308: 'light',
  309: 'dark',
};
// « Dgts CRIT reçus ».
const CODE_DGTS_CRIT_RECUS = 214;

/** Les codes de ligne d'artéfact que lit le côté défense, pour qui les propose à la saisie. */
export const CODES_LIGNES_DEFENSIVES: readonly number[] = [
  ...Object.keys(CODE_DEGATS_RECUS).map(Number),
  CODE_DGTS_CRIT_RECUS,
];

export interface LignesDefensives {
  /** % de dégâts reçus en moins face à cet attaquant (305-309). */
  reductionPct: number;
  /** Points de Dgts CRIT reçus en moins (214). */
  critRecuPct: number;
}

/**
 * Ce que les artéfacts du défenseur retirent aux dégâts de CET attaquant. Une
 * ligne de dégâts reçus ne compte que pour son élément ; sans élément
 * d'attaquant, aucune ne compte.
 */
export function lignesDefensives(artefacts: readonly ArtifactDetail[], elementAttaquant: ElementKey | null): LignesDefensives {
  let reductionPct = 0;
  let critRecuPct = 0;
  for (const artefact of artefacts) {
    for (const ligne of artefact.subs) {
      if (ligne.code === CODE_DGTS_CRIT_RECUS) critRecuPct += ligne.value;
      else if (elementAttaquant !== null && CODE_DEGATS_RECUS[ligne.code] === elementAttaquant) reductionPct += ligne.value;
    }
  }
  return { reductionPct, critRecuPct };
}

/**
 * Quand un passif réduit les dégâts que reçoit SON porteur, et de combien.
 *
 * - `toujours` : sans condition ;
 * - `elementAttaquant` : seulement face à un attaquant de ces éléments ;
 * - `pvSousSeuil` : seulement quand les PV du porteur sont sous le seuil
 *   (`seuilCompris` : le texte du jeu dit « à X % ou moins », et non « sous
 *   X % ») ;
 * - `selonPvRestants` : toujours, en proportion des PV qui restent au
 *   porteur : `pct` à pleins PV, rien à 0 PV, en ligne droite entre les deux.
 *
 * `resteHorsCalcul` : une autre clause du même passif, qui réduit aussi des
 * dégâts et que le calcul ne lit pas.
 */
export type RegleDeReduction = (
  | { quand: 'toujours' }
  | { quand: 'elementAttaquant'; elements: readonly ElementKey[] }
  | { quand: 'pvSousSeuil'; seuilPct: number; seuilCompris: boolean }
  | { quand: 'selonPvRestants' }
) & { pct: number; resteHorsCalcul?: RaisonHorsCalcul };

/**
 * Pourquoi une réduction de dégâts n'entre pas dans le calcul.
 *
 * - `allies` : elle protège les alliés du porteur, pas le porteur ;
 * - `etat` : elle dépend d'un état du combat que les deux fiches ne disent pas
 *   (effets posés, tour en cours, compteur, rechargement) ;
 * - `courbe` : sa valeur suit une échelle que le jeu n'écrit pas ;
 * - `comparaison` : elle compare une stat des deux monstres, sans qu'on sache
 *   laquelle le jeu lit (avec ou sans renforcement) ;
 * - `texte` : le texte du jeu ne dit pas qui elle protège ;
 * - `coupMortel` : le porteur survit à un coup qui devait le tuer (dégâts
 *   annulés, Endurer, Invincible) : c'est le VERDICT qui n'en tient pas
 *   compte, pas les dégâts ;
 * - `autre` : elle n'est pas un pourcentage des dégâts (dégâts annulés par
 *   chance ou par tour, coup divisé par deux, plafond, points retirés) ;
 * - `nonClasse` : une compétence que la donnée marque « Decrease Damage » et
 *   que personne n'a encore lue. tests/reductions-subies.test.ts refuse qu'il
 *   en reste une dans le corpus.
 */
export type RaisonHorsCalcul =
  | 'allies'
  | 'etat'
  | 'courbe'
  | 'comparaison'
  | 'texte'
  | 'coupMortel'
  | 'autre'
  | 'nonClasse';

const toujours = (pct: number): RegleDeReduction => ({ quand: 'toujours', pct });
const face = (elements: readonly ElementKey[], pct: number, resteHorsCalcul?: RaisonHorsCalcul): RegleDeReduction => ({
  quand: 'elementAttaquant',
  elements,
  pct,
  ...(resteHorsCalcul ? { resteHorsCalcul } : {}),
});
const sous = (seuilPct: number, seuilCompris: boolean, pct: number, resteHorsCalcul?: RaisonHorsCalcul): RegleDeReduction => ({
  quand: 'pvSousSeuil',
  seuilPct,
  seuilCompris,
  pct,
  ...(resteHorsCalcul ? { resteHorsCalcul } : {}),
});

// Les passifs dont le calcul lit la réduction, par identifiant de compétence.
//
// ⚠️ **Une table par identifiant, sans règle tirée de la donnée.** Les champs
// de l'effet « Decrease Damage » (`quantite`, `surSoi`, `note`) ne décrivent
// pas la mécanique : la règle « passif, sur soi, quantité non nulle, sans
// note » désigne 14 compétences du corpus, dont 5 seulement réduisent bien les
// dégâts sans condition. Elle prend Mi Ying (40 %, mais seulement face à une
// ATQ plus basse), Elise (50 %, moins 10 % par effet nocif) ou Camilla (sur
// coup critique), et manque Grego (`quantite: 0`) et Ragdoll (`surSoi: false`).
// Chaque valeur et chaque condition ci-dessous vient donc du TEXTE du jeu, cité
// en commentaire.
//
// Le texte dit combien et quand ; il ne dit pas où la réduction entre dans
// l'équation (voir `termesDuReglage`, damage.ts).
const REDUCTIONS_SUBIES_PAR_ID_CONNUS: Record<number, RegleDeReduction> = {
  // Patrol (Ragion) : « Decreases the inflicted damage by 15% ».
  2413: toujours(15),
  // Willpower (Gruda) : « Decreases all incoming damage by 25% ».
  5911: toujours(25),
  // King of the Dead (Grego) : « Decreases the inflicted damage on you and the
  // recovery amount by 50% each ». La donnée porte `quantite: 0`.
  7515: toujours(50),
  // Tooth For a Tooth (Ragdoll) : « Decreases the damage taken from enemies by
  // 10% ». La donnée porte `surSoi: false`.
  7815: toujours(10),
  // Stone Monkey (Xing Zhe) : « Decreases the incoming damage by 35% ».
  7913: toujours(35),
  // Glaring Mists (Molly) : « Decreases the damage taken from enemies by 15% ».
  10414: toujours(15),
  // Secret Book (Momo) : « Decreases the damage you take from enemies by 30% ».
  15113: toujours(30),

  // Guardian Angel (Shamann) : « decreases the inflicted damage from Dark
  // monsters by 50% ».
  2514: face(['dark'], 50),
  // Guardian Angel (Shamann, second éveil) : « Decreases the incoming damage
  // from Dark Attribute by 50% ». La donnée ne porte aucun effet.
  2564: face(['dark'], 50),
  // Control (Dias) : « reduces the damage received from Light attribute by
  // 50%, and reduces the damage that other allies receive by 15% ».
  7415: face(['light'], 50, 'allies'),
  // Bloody Skin (Kernodon) : « Decreases the inflicted damage from opponents of
  // Wind Attribute by 50% ».
  8711: face(['wind'], 50),

  // Barrier (Kuhn, Kugo) : « Reduces incoming damage by 40% when your HP falls
  // below 50% ». La note de la donnée dit « When HP lower than 40% » : le
  // texte du jeu l'emporte.
  2411: sous(50, false, 40),
  2412: sous(50, false, 40),
  // Strong Will (Allen) : « When your HP is lower than 30%, the damage you
  // receive is reduced by 50% ».
  6611: sous(30, false, 50),
  // Strong Will (Allen, second éveil) : « When your HP is at 30% or lower or
  // you are attacked by a provoked target, the damage you receive is reduced
  // by 50% ». L'attaquant provoqué est un état du combat.
  6661: sous(30, true, 50, 'etat'),
  // Indomitable Will (Jin Kazama Eau), Martial Artist's Will (Kai Eau) :
  // « Decreases the damage taken by 50% […] when your HP is at 23.5% or
  // below ».
  22411: sous(23.5, true, 50),
  22911: sous(23.5, true, 50),

  // Full of Spirit (Byungchul) : « the damage taken decreases according to
  // your current HP ». ⚠️ Le texte du jeu ne donne pas l'échelle : 30 % à
  // pleins PV, en ligne droite jusqu'à 0 % à 0 PV, est une règle DONNÉE PAR
  // L'UTILISATEUR (2026-12-27), sans relevé en jeu. swcalc range ce passif
  // dans le sac additif, parmi ceux dont seul le plus fort compte.
  18613: { quand: 'selonPvRestants', pct: 30 },
};

// Les compétences qui réduisent, annulent ou plafonnent des dégâts reçus et que
// le calcul ne lit pas, avec la raison.
//
// Celles que la donnée marque « Decrease Damage » y sont TOUTES, lues une par
// une (le test du corpus le vérifie). Celles que seul le texte du jeu signale
// (aucun effet dans la donnée : Kiel, Groggo, Laika, les protections contre un
// coup mortel…) y sont à mesure qu'on les relève : cette part-là n'est pas
// garantie complète.
const REDUCTIONS_HORS_CALCUL_PAR_ID_CONNUS: Record<number, Exclude<RaisonHorsCalcul, 'nonClasse'>> = {
  // ── Protègent les alliés du porteur ──────────────────────────────────────
  1714: 'allies', // Resist Element (Priz) : « on the ally », Eau, Feu et Vent
  6614: 'allies', // Knighthood (Darion) : « other allies »
  6664: 'allies', // Knighthood (Darion, second éveil) : et +15 % reçus par lui
  9414: 'allies', // Heavenly Protection (Nigong) : tous les alliés, sort en rechargement
  12112: 'allies', // Roll Again (Ludo) : tous les alliés, selon le dé
  13512: 'allies', // Statue of Protection (Kunite) : alliés, coups multiples
  14111: 'allies', // Demonic Being (M. Bison Eau) : selon les PV détruits de la cible
  14611: 'allies', // Destroyer of Battlefield (Borgnine) : idem
  18614: 'allies', // Triumph Over Evil (Euldong) : 10 % par effet bénéfique de l'allié
  18711: 'allies', // Protection of the Faithful Dog : alliés sous incapacité
  18726: 'allies', // Protection of the Faithful Dog (Minji) : idem
  19715: 'allies', // Firewall (N1X) : alliés sous effet nocif
  21711: 'allies', // Aegis Shell (Gideon) : tous les alliés, jusqu'à 35 % selon sa DEF
  24811: 'allies', // Himmel the Hero (Himmel) : « other allies »
  25014: 'allies', // Ally Cover (Fern) : « other allies »
  25311: 'allies', // Skyborne Knight (Kiel) : « other allies », 20 % — sans effet dans la donnée
  25514: 'allies', // Safety Protocol (Ruhe) : « other allies »

  // ── Dépendent d'un état du combat ────────────────────────────────────────
  6107: 'etat', // Counterattack (Mei) : pendant le rechargement du sort
  6109: 'etat', // Counterattack (Xiao Ling)
  6157: 'etat', // Counterattack (Mei, second éveil)
  6159: 'etat', // Counterattack (Xiao Ling, second éveil)
  10011: 'etat', // Ancient Power (Tesarion) : attaquant sans effet nocif
  10515: 'etat', // King of the Ruins (Manannan) : attaquant sans effet bénéfique
  11713: 'etat', // Evasive Maneuver (Erwin) : une fois par tour, « by half »
  12711: 'etat', // Female Warrior (Sabrina) : attaquant sous effet bénéfique
  13813: 'etat', // Master Hands (Yeonhwa) : pendant le chant
  14115: 'etat', // Black Moons (M. Bison Ténèbres) : tour d'un ennemi provoqué
  14615: 'etat', // Ruler of Pain (Gurkha) : idem
  15911: 'etat', // Nano Vision (Amber) : 5 % par effet nocif de l'attaquant — sans effet dans la donnée
  17511: 'etat', // Might of the Clan (Eivor) : effet accordé selon ses stats au début du combat
  18011: 'etat', // Might of the Mercenary (Brita) : idem
  18131: 'etat', // Might · Resurrection (Parjanya) : sous l'état Thunderer
  18211: 'etat', // Might · Resurrection (Parjanya, non jouable)
  18414: 'etat', // Blessing of Curse (non jouable) : 5 % par effet nocif des alliés
  18434: 'etat', // Blessing of Curse (Jessica) : idem
  21013: 'etat', // Spiritual Bond (Orphina) : 15 % par allié vivant
  21512: 'etat', // King of the Mountain (Inosuke) : un effet nocif au plus sur soi
  22112: 'etat', // Mountain Lord (White Tiger Blade Master) : idem
  22412: 'etat', // Awakened Thunder God Fist (Jin Kazama Feu) : pendant le tour ennemi
  22912: 'etat', // Awakened Lightning Attack (Kai Feu) : idem
  23315: 'etat', // Limit Drive (Elise) : 50 %, moins 10 % par effet nocif sur soi
  24714: 'etat', // Lightning Rod (Dr. Albert) : 10 % par effet nocif sur soi

  // ── Suivent une échelle que le jeu n'écrit pas ───────────────────────────
  6315: 'courbe', // Dominator (Fermion) : selon les alliés vivants
  10812: 'courbe', // Brawler's Will (Trevor) : selon les PV perdus
  11665: 'courbe', // Rage Charge (Crawler) : jusqu'à 70 %, selon les attaques reçues
  11687: 'courbe', // Rage Charge (non jouable)
  18914: 'courbe', // Adrenaline Rush (Geralt) : jusqu'à 25 %, selon le score
  19314: 'courbe', // Adrenaline Activation (Lars) : idem
  25111: 'courbe', // I'm Still Standing (Stark) : jusqu'à 50 %, selon les PV perdus
  25611: 'courbe', // Unyielding Axe (Robust) : idem

  // ── Comparent une stat des deux monstres ─────────────────────────────────
  11514: 'comparaison', // Long Waiting (Misty) : attaquant plus lent, 20 %
  12013: 'comparaison', // Winds and Clouds (Feng Yan) : attaquant à la DEF plus basse, 20 %
  12015: 'comparaison', // Almighty Strength (Mi Ying) : attaquant à l'ATQ plus basse, 40 %

  // ── Le texte ne dit pas qui est protégé ──────────────────────────────────
  2313: 'texte', // Blessing (Ermeda) : « Reduces damage dealt by Fire attributes by 50% »

  // ── Le porteur survit à un coup mortel (aucun effet « Decrease Damage ») ─
  1563: 'coupMortel', // Enrage (Gamir) : Endurer
  1578: 'coupMortel', // Enrage (Gamir, non jouable)
  4812: 'coupMortel', // Narrow Escape (Garo) : annule un coup mortel entre deux tours
  10012: 'coupMortel', // Elemental King (Theomars) : Endurer
  13015: 'coupMortel', // Weight of Death (Trasar) : annule les dégâts mortels, arme hors de la main
  13616: 'coupMortel', // Rider (Barbara) : descend de sa monture
  13617: 'coupMortel', // Rider (Masha)
  13618: 'coupMortel', // Rider (Savannah)
  13619: 'coupMortel', // Rider (Narsha)
  13620: 'coupMortel', // Rider (Xiana)
  16411: 'coupMortel', // Angel Blessing (Madeleine Cookie) : annule le coup mortel et la suite
  16911: 'coupMortel', // Chocolatier Blessing (Ganache) : idem
  17412: 'coupMortel', // Ares' Last Breath (Kassandra) : Invincible
  17912: 'coupMortel', // Survival Instincts (Federica) : idem
  19713: 'coupMortel', // Backup Code (570RM) : annule le coup mortel et la suite
  21613: 'coupMortel', // Man Strong in Crisis (Zenitsu) : idem
  21712: 'coupMortel', // Last Stand (Tityus) : Endurer, sur une attaque qui ignore la DEF
  22213: 'coupMortel', // Against the Current (Qilin Slasher) : annule le coup mortel et la suite
  23312: 'coupMortel', // Emergency Drive (Cynthia) : reste en armature mécanique
  25013: 'coupMortel', // Defensive Magic (Fern) : annule le coup mortel, puis Invincible
  25513: 'coupMortel', // Safety Barrier (Ruhe) : idem

  // ── Ne sont pas un pourcentage des dégâts ────────────────────────────────
  2414: 'autre', // Protection of Light (Groggo) : un coup ne dépasse pas 20 % des PV max — sans effet dans la donnée
  4714: 'autre', // Camouflage (Figaro) : annule les dégâts, 25 % de chances — sans effet dans la donnée
  6011: 'autre', // First Aid (Camilla) : coup critique divisé par deux
  7812: 'autre', // Noble Blood (Laika) : un coup ne dépasse pas 24 % des PV max — sans effet dans la donnée
  9811: 'autre', // Trained Skin (Talc) : moitié si le coup vaut moins de 20 % des PV max
  12213: 'autre', // Salvation Song (Triana) : annule un coup mortel sur un allié
  13911: 'autre', // Mind's Eye (Ryu) : annule les dégâts pendant le tour ennemi
  14411: 'autre', // Overdrive (Moore) : idem
  15415: 'autre', // Ancestor's Blessing (non jouable) : premier coup seul
  15435: 'autre', // Ancestor's Blessing (Maya) : idem
  16212: 'autre', // Hollyberry Shield : des points, 200 % de sa DEF
  16712: 'autre', // Macaron Shield (Alice) : idem
  20012: 'autre', // Infinity (Satoru Gojo) : annule un coup entre deux tours
  20612: 'autre', // Magic Resistance (Werner) : idem
  24914: 'autre', // The Height of Magic (Frieren) : annule les dégâts, 40 % de chances — sans effet dans la donnée
  25414: 'autre', // Arcane Counter (Freuen) : idem
};

/** Le nom de l'effet par lequel la donnée marque une réduction de dégâts reçus. */
const EFFET_REDUCTION = 'Decrease Damage';

export interface PassifDeReduction {
  skillCom2usId: number;
  nom: string;
  regle: RegleDeReduction;
}

export interface ReductionHorsCalcul {
  skillCom2usId: number;
  nom: string;
  raison: RaisonHorsCalcul;
}

export interface ReductionsDuMonstre {
  /** Les passifs dont le calcul lit la réduction. */
  passifs: PassifDeReduction[];
  /** Les réductions que porte la fiche et que le calcul ne lit pas, pour le dire. */
  horsCalcul: ReductionHorsCalcul[];
}

/**
 * Les réductions de dégâts que porte la fiche d'un monstre : celles que le
 * calcul lit, et celles qu'il ne lit pas. Une compétence marquée « Decrease
 * Damage » que personne n'a classée ressort `nonClasse`, jamais ignorée.
 */
export function reductionsDuMonstre(detail: DetailMonstre | null): ReductionsDuMonstre {
  const passifs: PassifDeReduction[] = [];
  const horsCalcul: ReductionHorsCalcul[] = [];
  for (const c of detail?.competences ?? []) {
    if (c.com2usId == null) continue;
    const regle = REDUCTIONS_SUBIES_PAR_ID_CONNUS[c.com2usId];
    if (regle) {
      passifs.push({ skillCom2usId: c.com2usId, nom: c.nom, regle });
      if (regle.resteHorsCalcul) horsCalcul.push({ skillCom2usId: c.com2usId, nom: c.nom, raison: regle.resteHorsCalcul });
      continue;
    }
    const raison = REDUCTIONS_HORS_CALCUL_PAR_ID_CONNUS[c.com2usId];
    if (raison) horsCalcul.push({ skillCom2usId: c.com2usId, nom: c.nom, raison });
    else if (c.effets.some((e) => e.nom === EFFET_REDUCTION)) {
      horsCalcul.push({ skillCom2usId: c.com2usId, nom: c.nom, raison: 'nonClasse' });
    }
  }
  return { passifs, horsCalcul };
}

/** Ce que le calcul sait du coup pour juger la condition d'un passif. */
export interface SituationDuCoup {
  elementAttaquant: ElementKey | null;
  /** PV du défenseur avant le coup, en % de ses PV max. */
  pvRestantsPct: number;
}

/** Ce que la règle retire aux dégâts de ce coup, en % : 0 quand sa condition n'est pas remplie. */
export function reductionDeLaRegle(regle: RegleDeReduction, situation: SituationDuCoup): number {
  switch (regle.quand) {
    case 'toujours':
      return regle.pct;
    case 'elementAttaquant':
      return situation.elementAttaquant !== null && regle.elements.includes(situation.elementAttaquant) ? regle.pct : 0;
    case 'pvSousSeuil':
      return (regle.seuilCompris ? situation.pvRestantsPct <= regle.seuilPct : situation.pvRestantsPct < regle.seuilPct)
        ? regle.pct
        : 0;
    case 'selonPvRestants':
      return (regle.pct * Math.min(100, Math.max(0, situation.pvRestantsPct))) / 100;
  }
}

/** Un passif de réduction et ce qu'il retire à ce coup. */
export interface PassifRetenu {
  passif: PassifDeReduction;
  pct: number;
}

/**
 * Le passif de réduction qui compte pour ce coup : celui qui retire le plus,
 * `null` si aucun ne retire rien. Les passifs de réduction ne se cumulent pas
 * (swcalc, terme « Reductions » : « Passives in this bucket DO NOT stack, only
 * the highest will apply »).
 */
export function passifDeReductionRetenu(passifs: readonly PassifDeReduction[], situation: SituationDuCoup): PassifRetenu | null {
  let retenu: PassifRetenu | null = null;
  for (const passif of passifs) {
    const pct = reductionDeLaRegle(passif.regle, situation);
    if (pct > 0 && (retenu === null || pct > retenu.pct)) retenu = { passif, pct };
  }
  return retenu;
}

// « … inflicts damage that ignores all beneficial effects that reduce damage
// taken » : l'effet par lequel la donnée le marque.
const EFFET_IGNORE_REDUCTION = 'Ignore Damage Reduction';
// Les sorts dont le texte du jeu le dit et dont la donnée ne porte pas l'effet :
// Surprise Visit de Julien et de Guillaume (celui de Jean, 5707, le porte).
const IGNORE_REDUCTION_PAR_ID_CONNUS: ReadonlySet<number> = new Set([5708, 5710]);

/**
 * Le coup de ce sort ignore-t-il les effets qui réduisent les dégâts reçus ?
 * Oui si le sort le dit, ou si un passif du monstre le dit de toutes ses
 * attaques (Lava Armor d'Iron, Sharp Intuition d'Übel, Giant Killer d'Irren).
 *
 * Ce que ce coup ignore au juste est décidé par l'appelant
 * (`defenseOpposee`, calculateurDegats.ts).
 */
export function coupIgnoreLesReductions(detail: DetailMonstre | null, skillCom2usId: number | null): boolean {
  const ignore = (c: Competence) =>
    c.effets.some((e) => e.nom === EFFET_IGNORE_REDUCTION) ||
    (c.com2usId !== null && IGNORE_REDUCTION_PAR_ID_CONNUS.has(c.com2usId));
  // Le sort choisi peut être une compétence auxiliaire (la forme archer des
  // anges jumeaux : Continuous Shot, 18827) : elles sont lues aussi.
  const toutes = (detail?.competences ?? []).flatMap((c) => [c, ...(c.auxiliaires ?? []).map((a) => a.competence)]);
  return toutes.some((c) => (c.passif || (skillCom2usId !== null && c.com2usId === skillCom2usId)) && ignore(c));
}

/** Les identifiants classés, pour la vérification du corpus (tests/reductions-subies.test.ts). */
export const REDUCTIONS_CLASSEES: { lues: readonly number[]; horsCalcul: readonly number[] } = {
  lues: Object.keys(REDUCTIONS_SUBIES_PAR_ID_CONNUS).map(Number),
  horsCalcul: Object.keys(REDUCTIONS_HORS_CALCUL_PAR_ID_CONNUS).map(Number),
};
