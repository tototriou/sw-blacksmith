// Ce qu'un défenseur oppose aux dégâts au-delà de ses PV et de sa DEF : les
// lignes d'artéfact de dégâts reçus, son passif de réduction, celui qu'un
// allié pose sur lui, et les passifs qui plafonnent, annulent ou divisent un
// coup.
//
// Ce fichier dit COMBIEN, et quand. Le terme de l'équation où ces
// pourcentages entrent est celui de damage.ts (`DamageSetup.enemyReductionPct`,
// `enemyCritDmgRecuPct` et `enemyReductionFacteur`, lus par
// `termesDuReglage`) : aucune formule ici.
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
 *   porteur : `pct` à pleins PV, rien à 0 PV, en ligne droite entre les deux ;
 * - `statAttaquantPlusBasse` : seulement quand cette stat de l'attaquant est
 *   plus basse que celle du porteur, toutes deux prises au combat.
 *
 * `resteHorsCalcul` : une autre clause du même passif, qui réduit aussi des
 * dégâts et que le calcul ne lit pas.
 */
export type RegleDeReduction = (
  | { quand: 'toujours' }
  | { quand: 'elementAttaquant'; elements: readonly ElementKey[] }
  | { quand: 'pvSousSeuil'; seuilPct: number; seuilCompris: boolean }
  | { quand: 'selonPvRestants' }
  | { quand: 'statAttaquantPlusBasse'; stat: StatComparee }
) & { pct: number; resteHorsCalcul?: RaisonHorsCalcul };

/** Une stat qu'un passif compare entre l'attaquant et son porteur. */
export type StatComparee = 'atk' | 'def' | 'spd';

/**
 * Pourquoi une réduction de dégâts n'entre pas dans le calcul.
 *
 * - `allies` : elle protège les alliés du porteur, pas le porteur (elle compte
 *   quand le porteur est l'allié choisi : `reductionPourSesAllies`) ;
 * - `etat` : elle dépend d'un état du combat que les deux fiches ne disent pas
 *   (effets posés, tour en cours, compteur, rechargement) ;
 * - `courbe` : sa valeur suit une échelle que le jeu n'écrit pas ;
 * - `coupMortel` : le porteur survit à un coup qui devait le tuer (Endurer,
 *   Invincible, dégâts annulés et la suite) : c'est le VERDICT qui n'en tient
 *   pas compte, pas les dégâts ;
 * - `invincible` : le porteur devient invincible quand ses PV passent sous un
 *   seuil, au milieu d'un sort à plusieurs coups : là aussi, c'est le verdict
 *   qui n'en tient pas compte ;
 * - `bouclier` : le passif peut poser un bouclier sur son porteur. Le calcul
 *   ne le pose pas de lui-même (il dépend du tour, d'un coup déjà porté ou
 *   reçu) : il se saisit avec les boucliers ;
 * - `stat` : le passif hausse la DEF ou les PV max de son porteur, et le
 *   modèle ne le lit pas (`STATS_COMBAT_PAR_ID_CONNUS`, damage.ts) : le
 *   défenseur est calculé sans cette hausse ;
 * - `autre` : elle n'est pas un pourcentage des dégâts (dégâts annulés par
 *   chance ou par tour, points retirés) ;
 * - `nonClasse` : une compétence que la donnée marque « Decrease Damage » et
 *   que personne n'a encore lue. tests/reductions-subies.test.ts refuse qu'il
 *   en reste une dans le corpus.
 */
export type RaisonHorsCalcul =
  | 'allies'
  | 'etat'
  | 'courbe'
  | 'coupMortel'
  | 'invincible'
  | 'bouclier'
  | 'stat'
  | 'autre'
  | 'nonClasse';

const toujours = (pct: number): RegleDeReduction => ({ quand: 'toujours', pct });
const plusBasse = (stat: StatComparee, pct: number): RegleDeReduction => ({ quand: 'statAttaquantPlusBasse', stat, pct });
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
  // Blessing (Ermeda) : « Reduces damage dealt by Fire attributes by 50% ».
  // ⚠️ Le texte ne dit pas qui est protégé : « pour elle seule » est une règle
  // DONNÉE PAR L'UTILISATEUR (2026-12-27), sans relevé en jeu.
  2313: face(['fire'], 50),
  // Eternal Flame (Helena) : « Reduces the damage dealt by Water attribute by
  // 50% ». La donnée ne porte aucun effet. ⚠️ Même tournure que Blessing : le
  // texte ne dit pas qui est protégé. « Pour elle seule » est le choix par
  // défaut ACCEPTÉ PAR L'UTILISATEUR (2026-12-27), jamais mesuré en jeu ; si
  // elle protégeait ses alliés, elle se rangerait parmi les passifs d'allié.
  12312: face(['water'], 50),

  // ⚠️ Les trois suivants comparent une stat de l'attaquant à celle du
  // porteur. Le texte ne dit pas laquelle le jeu lit : les stats AU COMBAT des
  // deux monstres (lead, buffs et passifs compris) sont une règle DONNÉE PAR
  // L'UTILISATEUR (2026-12-27), sans relevé en jeu.
  // Long Waiting (Misty) : « the damage you receive from the enemy who has
  // slower Attack Speed than you is decreased by 20% ».
  11514: plusBasse('spd', 20),
  // Winds and Clouds (Feng Yan) : « The damage received from the enemy with
  // lower Defense than yours decreases by 20% ».
  12013: plusBasse('def', 20),
  // Almighty Strength (Mi Ying) : « Decreases the incoming damage by 40% […]
  // if the enemy's Attack Power is lower than yours ».
  12015: plusBasse('atk', 40),

  // Barrier (Kuhn, Kugo) : « Reduces incoming damage by 40% when your HP falls
  // below 50% ». La note de la donnée dit « When HP lower than 40% » : le
  // texte du jeu l'emporte. Le seuil se juge avant chaque coup du sort : règle
  // DONNÉE PAR L'UTILISATEUR (2026-12-27) pour ces deux-là et pour Jin Kazama
  // Eau, plus bas (`encaisser`).
  2411: sous(50, false, 40),
  2412: sous(50, false, 40),
  // Strong Will (Allen) : « When your HP is lower than 30%, the damage you
  // receive is reduced by 50% ». ⚠️ Que son seuil se juge lui aussi avant
  // chaque coup est une HYPOTHÈSE : la règle donnée ne le nomme pas.
  6611: sous(30, false, 50),
  // Strong Will (Allen, second éveil) : « When your HP is at 30% or lower or
  // you are attacked by a provoked target, the damage you receive is reduced
  // by 50% ». L'attaquant provoqué est un état du combat.
  6661: sous(30, true, 50, 'etat'),
  // Indomitable Will (Jin Kazama Eau), Martial Artist's Will (Kai Eau) :
  // « Decreases the damage taken by 50% […] when your HP is at 23.5% or
  // below ». Recalculé à chaque coup : règle DONNÉE PAR L'UTILISATEUR
  // (2026-12-27) pour Jin Kazama ; elle vaut pour Kai, sa version Summoners
  // War (`jumeauCollab`, même groupe de compétences).
  22411: sous(23.5, true, 50),
  22911: sous(23.5, true, 50),

  // Full of Spirit (Byungchul) : « the damage taken decreases according to
  // your current HP ». ⚠️ Le texte du jeu ne donne pas l'échelle : 30 % à
  // pleins PV, en ligne droite jusqu'à 0 % à 0 PV, est une règle DONNÉE PAR
  // L'UTILISATEUR (2026-12-27), sans relevé en jeu. swcalc range ce passif
  // dans le sac additif, parmi ceux dont seul le plus fort compte.
  18613: { quand: 'selonPvRestants', pct: 30 },
};

/**
 * Ce qu'un passif fait d'un coup reçu sans être un pourcentage des dégâts :
 *
 * - `plafondParCoup` : un coup ne retire pas plus que `pctPvMax` % des PV max
 *   du porteur ;
 * - `coupMortelAnnule` : le premier coup qui devait tuer le porteur est annulé,
 *   les suivants frappent ;
 * - `critiqueReduit` : un coup critique reçu est multiplié par `facteur` ;
 * - `critiqueInterdit` : le porteur ne reçoit pas de coup critique, `toujours`
 *   ou seulement d'un attaquant plus lent que lui (`attaquantPlusLent`).
 */
export type ProtectionDuPorteur =
  | { genre: 'plafondParCoup'; pctPvMax: number }
  | { genre: 'coupMortelAnnule' }
  | { genre: 'critiqueReduit'; facteur: number }
  | { genre: 'critiqueInterdit'; quand: 'toujours' | 'attaquantPlusLent' };

// Les passifs de protection que le calcul lit, par identifiant de compétence.
// Comme les réductions : chaque valeur vient du texte du jeu, cité.
const PROTECTIONS_PAR_ID_CONNUS: Record<number, ProtectionDuPorteur> = {
  // Protection of Light (Groggo) : « The inflicted damage of one attack won't
  // exceed 20% of the MAX HP ». La donnée ne porte aucun effet.
  2414: { genre: 'plafondParCoup', pctPvMax: 20 },
  // Noble Blood (Laika) : « the inflicted damage of one attack won't exceed 24%
  // of the MAX HP ». La donnée ne porte aucun effet.
  7812: { genre: 'plafondParCoup', pctPvMax: 24 },
  // Narrow Escape (Garo) : « Offsets a single fatal damage […]. This effect is
  // activated only once between your turns ». ⚠️ Ce que « annulé » veut dire
  // pour un sort à plusieurs coups (le coup qui devait le tuer ne porte rien,
  // un coup suivant peut le tuer) est une règle DONNÉE PAR L'UTILISATEUR
  // (2026-12-27), pour Garo seul : les autres survies à un coup mortel ne sont
  // pas la même mécanique (même source) et restent hors calcul (`coupMortel`).
  4812: { genre: 'coupMortelAnnule' },
  // First Aid (Camilla) : « When hit by a Critical Hit, decreases the damage
  // taken by half ». swcalc la range parmi les réductions multiplicatives. La
  // moitié porte sur tout le coup critique, sa part de dégâts supplémentaires
  // comprise : règle DONNÉE PAR L'UTILISATEUR (2026-12-27).
  6011: { genre: 'critiqueReduit', facteur: 0.5 },
  // Banging Head Against A Brick Wall (Kinki) : « Critical Hits won't occur
  // when being attacked or attacking the enemy ». La donnée ne porte aucun
  // effet. Le côté « attacking » est celui de damage.ts
  // (`CRIT_INTERDIT_PASSIFS_CONNUS`). ⚠️ Qu'il éteigne aussi un critique que
  // l'attaquant FORCE (sort à critique garanti, Ciri plus rapide) est une
  // HYPOTHÈSE, lue du « won't occur » : dans l'autre sens, un tel coup
  // resterait critique sur elle.
  15014: { genre: 'critiqueInterdit', quand: 'toujours' },
  // Lady of Space and Time (Ciri), Speed Difference (Rigna) : « Critical Hits
  // won't occur when you're attacked by the enemy with a slower Attack Speed
  // than you ». La donnée ne porte aucun effet. ⚠️ Les vitesses comparées sont
  // celles du COMBAT, comme pour la première phrase du même passif (« always
  // land as a Critical Hit when you attack the enemy with a slower Attack
  // Speed than you » : `critSiPlusRapide`, damage.ts) : une HYPOTHÈSE pour ce
  // côté-ci, jamais mesurée. Rigna est la version Summoners War de Ciri
  // (`jumeauCollab`, même groupe de compétences).
  19011: { genre: 'critiqueInterdit', quand: 'attaquantPlusLent' },
  19411: { genre: 'critiqueInterdit', quand: 'attaquantPlusLent' },
};

// Les passifs qui réduisent les dégâts que reçoivent les ALLIÉS de leur
// porteur, sans autre condition que l'élément de l'attaquant : la réduction
// que pose l'allié choisi sur le défenseur. Le texte du jeu dit de chacun
// qu'elle « ne se cumule pas avec les autres réductions de dégâts » : elle
// concourt avec le passif du défenseur, la plus forte seule compte.
//
// Ceux qui dépendent d'un état du combat (Nigong, Ludo, Euldong, Gideon…) n'y
// sont pas : ils restent hors calcul.
const REDUCTIONS_POUR_ALLIES_PAR_ID_CONNUS: Record<number, RegleDeReduction> = {
  // Resist Element (Priz) : « Decreases the inflicted damage on the ally from
  // Water, Fire, and Wind attributes by 25% ». La donnée porte `quantite: 20`.
  // « on the ally » : ses alliés seulement, pas elle (règle DONNÉE PAR
  // L'UTILISATEUR, 2026-12-27).
  1714: face(['water', 'fire', 'wind'], 25),
  // Knighthood (Darion) : « Decreases the damage that other allies receive by
  // 20% ». La donnée porte `quantite: 15`.
  6614: toujours(20),
  // Knighthood (Darion, second éveil) : « Decreases the damage that other
  // allies receive by 30%, but increases the damage you receive by 15% ».
  6664: toujours(30),
  // Control (Dias) : « reduces the damage that other allies receive by 15% ».
  7415: toujours(15),
  // Himmel the Hero (Himmel), Skyborne Knight (Kiel) : « Decreases the damage
  // that other allies receive by 20% ».
  24811: toujours(20),
  25311: toujours(20),
  // Ally Cover (Fern), Safety Protocol (Ruhe) : « decreases the damage other
  // allies receive by 10% ».
  25014: toujours(10),
  25514: toujours(10),
};

// Les monstres obtenables qui portent un de ces passifs, par identifiant de
// MONSTRE : la liste que l'écran propose pour « l'allié qui réduit les
// dégâts ». Un monstre du bestiaire ne porte pas ses compétences (elles sont
// dans une fiche par monstre) : cette table évite de charger des fiches pour
// remplir une liste, et tests/reductions-subies.test.ts la compare au corpus.
const PORTEURS_DE_REDUCTION_POUR_ALLIES_CONNUS: Record<number, number> = {
  10804: 1714, // Elemental (Lumière)
  10814: 1714, // Priz
  15204: 6614, // Vagabond (Lumière)
  15214: 6614, // Darion
  15234: 6664, // Darion, second éveil
  16205: 7415, // Death Knight (Ténèbres)
  16215: 7415, // Dias
  35611: 24811, // Himmel
  35814: 25014, // Fern
  36211: 25311, // Kiel
  36414: 25514, // Ruhe
};

// Les passifs qui AUGMENTENT les dégâts que reçoit leur porteur, en % : ce que
// le calcul ajoute quand ce monstre est le défenseur.
//
// Que ces dégâts en plus soient comptés, et qu'ils s'ajoutent dans la somme
// des Réductions (`DamageSetup.enemyDmgRecuEnPlusPct`), sont deux règles
// données par l'utilisateur (2026-12-27), sans relevé en jeu.
const HAUSSES_SUBIES_PAR_ID_CONNUS: Record<number, number> = {
  // Knighthood (Darion, second éveil) : « Decreases the damage that other
  // allies receive by 30%, but increases the damage you receive by 15% ».
  6664: 15,
  // Burning Body (Sonora) : « Receives 30% more damage but returns 30% of the
  // incoming damage back to the attacker ». La donnée ne porte aucun effet.
  // ⚠️ La règle donnée ne nomme que Darion : que les +30 % de Sonora
  // s'ajoutent eux aussi dans la somme est une HYPOTHÈSE (sous 20 % de
  // réduction, × 1,10 ; en facteur à part, × 1,04). Les dégâts renvoyés à
  // l'attaquant ne sont pas des dégâts reçus : hors de ce calcul.
  11112: 30,
};

// Les compétences qui réduisent, annulent ou plafonnent des dégâts reçus et que
// le calcul ne lit pas, avec la raison.
//
// Celles que la donnée marque « Decrease Damage » y sont TOUTES, lues une par
// une (le test du corpus le vérifie). Celles que seul le texte du jeu signale
// (aucun effet dans la donnée : Kiel, les protections contre un coup mortel,
// les boucliers de passif, les hausses de DEF ou de PV max…) se trouvent par
// le texte : le test du corpus du texte désigne chaque passif d'un monstre
// obtenable dont la description parle de dégâts reçus, de survie, de
// bouclier, d'invincibilité, de coup critique reçu ou d'une stat défensive, et
// refuse celui qui n'est ni classé dans une table de ce fichier, ni lu par
// `STATS_COMBAT_PAR_ID_CONNUS` de `damage.ts`, ni lu et écarté à la main dans
// le test, avec sa raison. Ce filet est une expression régulière : un passif
// défensif qu'elle ne désigne pas reste invisible, comme celui d'un monstre
// non obtenable.
const REDUCTIONS_HORS_CALCUL_PAR_ID_CONNUS: Record<number, Exclude<RaisonHorsCalcul, 'nonClasse'>> = {
  // ── Protègent les alliés du porteur ──────────────────────────────────────
  1714: 'allies', // Resist Element (Priz) : « on the ally », Eau, Feu et Vent
  6614: 'allies', // Knighthood (Darion) : « other allies »
  6664: 'allies', // Knighthood (Darion, second éveil) : « other allies » ; ses +15 % reçus : HAUSSES_SUBIES_PAR_ID_CONNUS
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
  23314: 'courbe', // Energy Shield (Christine) : sa jauge d'attaque baisse d'abord, « in proportion to the HP to be lost » — sans effet dans la donnée
  25111: 'courbe', // I'm Still Standing (Stark) : jusqu'à 50 %, selon les PV perdus ; Endurer sous 50 % de PV
  25611: 'courbe', // Unyielding Axe (Robust) : idem

  // ── Le porteur survit à un coup mortel (aucun effet « Decrease Damage ») ─
  1563: 'coupMortel', // Enrage (Gamir) : Endurer
  1578: 'coupMortel', // Enrage (Gamir, non jouable)
  6165: 'coupMortel', // Eye For An Eye (Miho, second éveil) : « You won't get defeated with Critical Hit attacks »
  6180: 'coupMortel', // Eye For An Eye (non jouable) : idem
  6514: 'coupMortel', // Immortality (Julianne) : prend 10 % de PV à chaque allié sous un coup mortel
  10012: 'coupMortel', // Elemental King (Theomars) : Endurer
  13015: 'coupMortel', // Weight of Death (Trasar) : annule les dégâts mortels, arme hors de la main
  13616: 'coupMortel', // Rider (Barbara) : descend de sa monture
  13617: 'coupMortel', // Rider (Masha)
  13618: 'coupMortel', // Rider (Savannah)
  13619: 'coupMortel', // Rider (Narsha)
  13620: 'coupMortel', // Rider (Xiana)
  15015: 'coupMortel', // Indomitable (Ongyouki) : « You won't die under inability effects »
  16411: 'coupMortel', // Angel Blessing (Madeleine Cookie) : annule le coup mortel et la suite
  16911: 'coupMortel', // Chocolatier Blessing (Ganache) : idem
  17412: 'coupMortel', // Ares' Last Breath (Kassandra) : Invincible
  17912: 'coupMortel', // Survival Instincts (Federica) : idem
  19713: 'coupMortel', // Backup Code (570RM) : annule le coup mortel et la suite
  21414: 'coupMortel', // Blood Demon Art (Nezuko Kamado Lumière) : Endurer pour 1 tour après son attaque
  21613: 'coupMortel', // Man Strong in Crisis (Zenitsu) : annule le coup mortel et la suite
  21712: 'coupMortel', // Last Stand (Tityus) : Endurer, sur une attaque qui ignore la DEF
  22014: 'coupMortel', // Immortal Wings (Vermilion Bird Dancer Lumière) : Endurer pour 1 tour après son attaque
  22213: 'coupMortel', // Against the Current (Qilin Slasher) : annule le coup mortel et la suite
  23312: 'coupMortel', // Emergency Drive (Cynthia) : reste en armature mécanique
  25013: 'coupMortel', // Defensive Magic (Fern) : annule le coup mortel, puis Invincible
  25513: 'coupMortel', // Safety Barrier (Ruhe) : idem

  // ── Le porteur devient invincible sous un seuil de PV ────────────────────
  7514: 'invincible', // Endless Attachment (Halphas) : « Becomes invincible for 1 turn if your HP falls below 50% from above 50% »

  // ── Peuvent poser un bouclier sur leur porteur : à saisir avec les boucliers ─
  6711: 'bouclier', // Mana Shield (Rina) : 20 % de ses PV max, après un coup critique reçu
  7513: 'bouclier', // Wall of the Dead (Fuco) : à chaque tour, selon son niveau
  8613: 'bouclier', // Lord of Labyrinthos (Eintau) : le soin en trop de ses attaques, pour 1 tour
  10814: 'bouclier', // Born to Fight (Lucas) : les dégâts de ses attaques, pour 1 tour
  11212: 'bouclier', // Savior (Khmun) : 20 % de ses PV, à l'allié le plus bas en PV (lui compris)
  11515: 'bouclier', // The Night's Comfort (Dusky) : sur tous les alliés, s'il finit son tour sans attaquer
  12511: 'bouclier', // Heavenly Blessing (Josephine) : sur tous les alliés, quand l'un d'eux subit une incapacité
  12814: 'bouclier', // Deep Rooted Tree (Felleria) : sur les alliés sans effet nocif
  13413: 'bouclier', // Soul Stealer (Mephisto) : 20 % de ses PV max après son attaque
  16113: 'bouclier', // Graceful Determination (Pure Vanilla Cookie) : à l'allié le plus bas en PV (lui compris)
  16613: 'bouclier', // Bittersweet Taste (Angela) : idem
  18913: 'bouclier', // Metamorphosis (Geralt) : un Bouclier parmi trois effets, après son attaque
  19313: 'bouclier', // Reaction (Henrik) : idem
  21411: 'bouclier', // Unique Blood (Nezuko Kamado Eau) : 30 % de ses PV max au début de son tour
  22011: 'bouclier', // Vermilion Blood (Vermilion Bird Dancer Eau) : idem

  // ── Haussent la DEF ou les PV max du porteur, sans que le modèle le lise ─
  2515: 'stat', // Dark Guardian (Varus, éveil simple) : DEF +50 % ; lu au second éveil (2565)
  7712: 'stat', // Lava Armor (Iron, éveil simple) : PV max selon sa DEF, sans échelle écrite
  7762: 'stat', // Lava Armor (Iron, second éveil) : idem
  11613: 'stat', // Strange Reversible Reaction (Crane, éveil simple) : DEF +25 % par effet bénéfique ; lu au second éveil (11663)
  12515: 'stat', // Internal Force (Leona) : la plus basse de son ATQ et de sa DEF monte à la plus haute ; son bouclier vient quand elle est attaquée
  13013: 'stat', // Weight of Survival (Skogul) : DEF +50 % tant que son arme n'est pas en main
  15012: 'stat', // Forestall (Kaki) : DEF + 20 % de son ATQ au début du combat

  // ── Ne sont pas un pourcentage des dégâts ────────────────────────────────
  4714: 'autre', // Camouflage (Figaro) : annule les dégâts, 25 % de chances — sans effet dans la donnée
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

export interface PassifDeProtection {
  skillCom2usId: number;
  nom: string;
  protection: ProtectionDuPorteur;
}

/** Un passif qui augmente les dégâts que reçoit son porteur, de `pct` %. */
export interface HausseSubie {
  skillCom2usId: number;
  nom: string;
  pct: number;
}

export interface ReductionsDuMonstre {
  /** Les passifs dont le calcul lit la réduction. */
  passifs: PassifDeReduction[];
  /** Les passifs qui plafonnent, annulent ou divisent un coup reçu, et que le calcul lit. */
  protections: PassifDeProtection[];
  /** Les passifs qui augmentent les dégâts que reçoit le monstre, et que le calcul lit. */
  hausses: HausseSubie[];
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
  const protections: PassifDeProtection[] = [];
  const hausses: HausseSubie[] = [];
  const horsCalcul: ReductionHorsCalcul[] = [];
  for (const c of detail?.competences ?? []) {
    if (c.com2usId == null) continue;
    // Le nom du jeu, sans le suffixe « (Passive) » : la règle de « Stats acquises en combat ».
    const nom = c.nom.replace(/\s*\(Passive\)\s*$/i, '');
    // Une hausse est une clause DE PLUS du passif : sa réduction se classe à la suite.
    const hausse = HAUSSES_SUBIES_PAR_ID_CONNUS[c.com2usId];
    if (hausse !== undefined) hausses.push({ skillCom2usId: c.com2usId, nom, pct: hausse });
    const regle = REDUCTIONS_SUBIES_PAR_ID_CONNUS[c.com2usId];
    if (regle) {
      passifs.push({ skillCom2usId: c.com2usId, nom, regle });
      if (regle.resteHorsCalcul) horsCalcul.push({ skillCom2usId: c.com2usId, nom, raison: regle.resteHorsCalcul });
      continue;
    }
    const protection = PROTECTIONS_PAR_ID_CONNUS[c.com2usId];
    if (protection) {
      protections.push({ skillCom2usId: c.com2usId, nom, protection });
      continue;
    }
    const raison = REDUCTIONS_HORS_CALCUL_PAR_ID_CONNUS[c.com2usId];
    if (raison) horsCalcul.push({ skillCom2usId: c.com2usId, nom, raison });
    else if (c.effets.some((e) => e.nom === EFFET_REDUCTION)) {
      horsCalcul.push({ skillCom2usId: c.com2usId, nom, raison: 'nonClasse' });
    }
  }
  return { passifs, protections, hausses, horsCalcul };
}

/** La réduction qu'un monstre pose sur ses alliés par son passif. */
export interface ReductionPourAllies {
  skillCom2usId: number;
  regle: RegleDeReduction;
}

/**
 * La réduction de dégâts que ce monstre (par son identifiant de monstre) pose
 * sur ses ALLIÉS ; `null` s'il n'en pose pas que le calcul lise. C'est ce qui
 * fait de lui un « allié qui réduit les dégâts » du défenseur.
 */
export function reductionPourSesAllies(monstreCom2usId: number | null): ReductionPourAllies | null {
  if (monstreCom2usId === null) return null;
  const skillCom2usId = PORTEURS_DE_REDUCTION_POUR_ALLIES_CONNUS[monstreCom2usId];
  const regle = skillCom2usId === undefined ? undefined : REDUCTIONS_POUR_ALLIES_PAR_ID_CONNUS[skillCom2usId];
  return skillCom2usId !== undefined && regle ? { skillCom2usId, regle } : null;
}

/** Les stats au combat qu'un passif compare. */
export type StatsComparees = Readonly<Record<StatComparee, number>>;

/** Ce que le calcul sait du coup pour juger la condition d'un passif. */
export interface SituationDuCoup {
  elementAttaquant: ElementKey | null;
  /** PV du défenseur avant le coup, en % de ses PV max. */
  pvRestantsPct: number;
  /**
   * Les stats au combat des deux monstres, pour un passif qui les compare.
   * Absentes : un tel passif ne retire rien.
   */
  statsAuCombat?: { attaquant: StatsComparees; defenseur: StatsComparees };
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
    case 'statAttaquantPlusBasse': {
      const stats = situation.statsAuCombat;
      return stats && stats.attaquant[regle.stat] < stats.defenseur[regle.stat] ? regle.pct : 0;
    }
  }
}

/** La règle suit-elle les PV du porteur ? Elle se juge alors avant chaque coup du sort. */
export function regleSuitLesPv(regle: RegleDeReduction): boolean {
  return regle.quand === 'pvSousSeuil' || regle.quand === 'selonPvRestants';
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

/**
 * Le passif du défenseur qui lui épargne tout coup critique de cet attaquant,
 * `null` si aucun. « Attaquant plus lent » se juge sur les vitesses au combat
 * des deux monstres ; sans elles, le passif ne joue pas.
 */
export function critiqueInterditPar(
  protections: readonly PassifDeProtection[],
  situation: Pick<SituationDuCoup, 'statsAuCombat'>
): PassifDeProtection | null {
  const stats = situation.statsAuCombat;
  return (
    protections.find(
      (p) =>
        p.protection.genre === 'critiqueInterdit' &&
        (p.protection.quand === 'toujours' || (stats !== undefined && stats.attaquant.spd < stats.defenseur.spd))
    ) ?? null
  );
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
 * (`calculerAffrontement`, calculateurDegats.ts) : les boucliers et le buff
 * de DEF du défenseur, pas ses réductions.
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

/** Ce qu'une compétence fait passer des effets de survie : son propre coup, ou tous les coups de son porteur à son tour. */
export type PorteeSurLaSurvie = 'sonCoup' | 'tousLesCoups';

/**
 * Les compétences dont le texte du jeu dit qu'elles ignorent les effets qui
 * résistent à la mort (« ignores all effects that resist death », « death
 * resistance effects »). La donnée ne porte aucun effet pour cela : la table
 * est relevée dans le texte, par identifiant, sur tout le corpus, compétences
 * auxiliaires comprises (tests/reductions-subies.test.ts le rebalaye : une
 * compétence qui le dit sans être ici fait échouer la vérification).
 *
 * - `sonCoup` : le coup que porte la compétence. Pour un passif offensif
 *   (Final Strike), c'est son attaque supplémentaire seule, pas le sort qui
 *   la déclenche.
 * - `tousLesCoups` : un passif qui le dit de toute attaque de son porteur à
 *   son tour (Soul Strike de Yuji Itadori Eau, Soul Attack de Rick Eau).
 *
 * ⚠️ Ce que ces coups ignorent ICI est le coup mortel annulé de Garo : choix
 * par défaut accepté par l'utilisateur (2026-12-27), sans relevé en jeu. Les
 * autres survies à un coup mortel sont hors du calcul ; l'écran cesse
 * seulement d'en avertir quand le coup qui tue les ignore.
 */
const PASSE_LA_SURVIE_PAR_ID_CONNUS: Record<number, PorteeSurLaSurvie> = {
  2915: 'sonCoup', // Decimate (Grogen)
  6254: 'sonCoup', // Grim Scythe (Prom)
  6269: 'sonCoup', // Grim Scythe (Prom, sa fiche non jouable)
  9012: 'sonCoup', // Soul Crusher (Raki)
  9612: 'sonCoup', // Summary Conviction (Surtr)
  10815: 'sonCoup', // Piercing Dagger (Karl)
  15514: 'sonCoup', // Final Strike (Benedict, passif : son attaque supplémentaire)
  18827: 'sonCoup', // Continuous Shot (anges jumeaux, forme archer : une compétence auxiliaire)
  20111: 'tousLesCoups', // Soul Strike (Yuji Itadori Eau, passif)
  20711: 'tousLesCoups', // Soul Attack (Rick Eau, passif)
  // Thunderclap and Flash Godlike Speed (Zenitsu Agatsuma, les cinq éléments).
  21616: 'sonCoup', 21617: 'sonCoup', 21618: 'sonCoup', 21619: 'sonCoup', 21620: 'sonCoup',
  // Divine Slash Ultimate (Qilin Slasher, les cinq éléments).
  22216: 'sonCoup', 22217: 'sonCoup', 22218: 'sonCoup', 22219: 'sonCoup', 22220: 'sonCoup',
  25814: 'sonCoup', // Cosmic Breath (Luminaris)
  // Les boss : Ancient Strike des Ancient Guardian, Mimic Jump!, Power of Hell - Obliterate.
  104001: 'sonCoup', 104101: 'sonCoup', 104201: 'sonCoup', 104301: 'sonCoup', 104401: 'sonCoup',
  112001: 'sonCoup',
  170001: 'sonCoup', 170003: 'sonCoup',
};

/** La table, pour la vérification du corpus (tests/reductions-subies.test.ts). */
export const PASSE_LA_SURVIE_CLASSES: Readonly<Record<number, PorteeSurLaSurvie>> = PASSE_LA_SURVIE_PAR_ID_CONNUS;

/**
 * Pour cet attaquant, le test « ce coup passe-t-il les effets de survie à un
 * coup mortel ? », sur la compétence qui porte le coup (`CoupPorte`) : oui
 * pour tous ses coups si un de ses passifs le dit de toutes ses attaques,
 * sinon pour les coups des compétences qui le disent d'elles-mêmes.
 */
export function coupsQuiPassentLaSurvie(detail: DetailMonstre | null): (skillCom2usId: number | null) => boolean {
  const tous = (detail?.competences ?? []).some(
    (c) => c.passif && c.com2usId !== null && PASSE_LA_SURVIE_PAR_ID_CONNUS[c.com2usId] === 'tousLesCoups'
  );
  return (skillCom2usId) => tous || (skillCom2usId !== null && PASSE_LA_SURVIE_PAR_ID_CONNUS[skillCom2usId] === 'sonCoup');
}

/**
 * Qui verrouille les passifs du défenseur : `ecran`, l'interrupteur de l'effet
 * Oubli posé sur lui ; `sort`, l'attaque elle-même, dont le texte dit qu'elle
 * n'active pas les passifs des ennemis. Le sort va plus loin que l'Oubli : il
 * n'active pas non plus le passif d'un allié du défenseur.
 */
export type VerrouDesPassifs = 'sort' | 'ecran';

/** Ce qu'une compétence empêche d'activer : sa propre attaque, ou toute attaque de son porteur à son tour. */
export type PorteeSurLesPassifs = 'sonSort' | 'tousSesSorts';

/**
 * Les compétences dont le texte du jeu dit que leur attaque n'active pas les
 * passifs des ennemis (« does not activate the passive effects of all
 * enemies », « passive skills of all enemies are not activated »). La donnée
 * ne porte aucun effet pour cela : la table est relevée dans le texte, par
 * identifiant, sur tout le corpus (tests/reductions-subies.test.ts le
 * rebalaye).
 *
 * Ce que « ne pas activer » recouvre :
 *
 * - RÈGLE DONNÉE PAR L'UTILISATEUR (2026-12-27), sans relevé en jeu, pour
 *   Jaara (Fiery Path, 3216) : son attaque coupe aussi un passif permanent,
 *   comme la réduction de Xing Zhe.
 * - ⚠️ HYPOTHÈSE pour les autres compétences, que la règle ne nomme pas : leur
 *   texte dit la même chose, elles font de même. Si leur attaque n'empêchait
 *   que les passifs qui se déclenchent, une réduction permanente compterait
 *   encore contre elles.
 * - ⚠️ HYPOTHÈSE, lue dans le texte (« of all enemies ») : tout passif du
 *   défenseur est concerné (réductions, protections, hausse des dégâts reçus,
 *   stats), et le passif d'un allié du défenseur ne s'active pas non plus
 *   (Darion, Dias…). Les lignes d'artéfact, la Ténacité, les boucliers et le
 *   buff Renvoi de dégâts ne sont pas des passifs : ils comptent toujours.
 *
 * L'effet Oubli que pose un sort ou un passif (Tesarion, Isis, Herne) n'est
 * pas ici : c'est un effet posé sur la cible, que l'écran règle par son
 * interrupteur.
 */
const VERROUILLE_LES_PASSIFS_PAR_ID_CONNUS: Record<number, PorteeSurLesPassifs> = {
  3216: 'tousSesSorts', // Fiery Path (Jaara, Phoenix Ténèbres, passif)
  13714: 'sonSort', // Final Touch (Hanwul)
  17214: 'sonSort', // Air Assassination (Ezio Lumière)
  17714: 'sonSort', // The Piercer (Ian)
  // Les explosions du Twisted Wraithlord (boss), les cinq éléments.
  160104: 'sonSort', 160204: 'sonSort', 160304: 'sonSort',
  161104: 'sonSort', 161204: 'sonSort', 161304: 'sonSort',
  162104: 'sonSort', 162204: 'sonSort', 162304: 'sonSort',
  163104: 'sonSort', 163204: 'sonSort', 163304: 'sonSort',
  164104: 'sonSort', 164204: 'sonSort', 164304: 'sonSort',
};

/** La table, pour la vérification du corpus (tests/reductions-subies.test.ts). */
export const VERROUILLE_LES_PASSIFS_CLASSES: Readonly<Record<number, PorteeSurLesPassifs>> = VERROUILLE_LES_PASSIFS_PAR_ID_CONNUS;

/**
 * L'attaque de ce sort n'active-t-elle pas les passifs des ennemis ? Oui si
 * le sort choisi le dit, ou si un passif de l'attaquant le dit de toutes ses
 * attaques. Ce qui tombe alors est décidé par l'appelant (`calculDeLEtat`,
 * calculateurFiche.ts).
 */
export function coupVerrouilleLesPassifs(detail: DetailMonstre | null, skillCom2usId: number | null): boolean {
  const competences = detail?.competences ?? [];
  const porteeDe = (c: Competence) => (c.com2usId === null ? undefined : VERROUILLE_LES_PASSIFS_PAR_ID_CONNUS[c.com2usId]);
  if (competences.some((c) => c.passif && porteeDe(c) === 'tousSesSorts')) return true;
  // Le sort choisi peut être une compétence auxiliaire : elles sont lues aussi.
  const toutes = competences.flatMap((c) => [c, ...(c.auxiliaires ?? []).map((a) => a.competence)]);
  return skillCom2usId !== null && toutes.some((c) => c.com2usId === skillCom2usId && porteeDe(c) === 'sonSort');
}

/**
 * Les identifiants classés, pour la vérification du corpus
 * (tests/reductions-subies.test.ts). `lues`, `protections` et `horsCalcul` se
 * partagent les compétences d'un PORTEUR ; `pourAllies` (des compétences) et
 * `porteursPourAllies` (des monstres) décrivent ce qu'un ALLIÉ pose.
 */
export const REDUCTIONS_CLASSEES: {
  lues: readonly number[];
  protections: readonly number[];
  hausses: readonly number[];
  horsCalcul: readonly number[];
  pourAllies: readonly number[];
  porteursPourAllies: readonly number[];
} = {
  lues: Object.keys(REDUCTIONS_SUBIES_PAR_ID_CONNUS).map(Number),
  protections: Object.keys(PROTECTIONS_PAR_ID_CONNUS).map(Number),
  hausses: Object.keys(HAUSSES_SUBIES_PAR_ID_CONNUS).map(Number),
  horsCalcul: Object.keys(REDUCTIONS_HORS_CALCUL_PAR_ID_CONNUS).map(Number),
  pourAllies: Object.keys(REDUCTIONS_POUR_ALLIES_PAR_ID_CONNUS).map(Number),
  porteursPourAllies: Object.keys(PORTEURS_DE_REDUCTION_POUR_ALLIES_CONNUS).map(Number),
};
