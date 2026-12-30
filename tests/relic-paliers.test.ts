// La tranche et le pourcentage d'une propriété unique de relique, selon le
// niveau de la pièce (`RELIC_TRANCHES`, `RELIC_POURCENT` de effects.ts).
//
// ⚠️ `game-data-curation` s'applique. Trois natures de valeur, que les
// libellés disent une par une :
//   - LUE : relevée sur une pièce réelle (deux exports de compte) ;
//   - GUIDE : l'ATQ et la DEF à +15, écrites par un guide communautaire, non
//     recoupées ;
//   - HYPOTHÈSE : les PV à +15, la VIT à +12 et à +15, qu'aucune pièce ni aucun
//     texte ne donne. Leur test fige la forme supposée de l'échelle, pas un
//     relevé : une valeur lue en jeu le remplace.
// Le pourcentage par tranche est une règle donnée par l'utilisateur, que
// toutes les pièces lues suivent.

import {
  RELIC_PALIERS,
  RELIC_POURCENT,
  RELIC_TRANCHES,
  RELIC_UNIQUE,
  palierDeLaPropriete,
  palierDeRelique,
  relicUniqueAuNiveau,
  trancheSupposee,
} from '../src/lib/effects';
import { parseAccountInventory } from '../src/lib/importAccount';
import { fr } from '../src/i18n/fr';
import { egal, exportReel, ignore, ok, titre } from './outils';

// Les six pièces citées en tête de la table des propriétés uniques
// (effects.ts) : niveau, puis `sec_effect = [type, tranche, pourcentage]`.
const PIECES_CITEES: readonly (readonly [nom: string, niveau: number, type: number, tranche: number, pourcent: number])[] = [
  ['+9 Conquête · ATQ', 9, 1, 1000, 1],
  ['+6 Conquête · PV', 6, 3, 27000, 1],
  ['+0 Ténacité · DEF', 0, 5, 2500, 1],
  ['+7 Ténacité · PV', 7, 6, 27000, 1],
  ['+5 Bravoure · VIT', 5, 7, 250, 2],
  ['+8 Origine · VIT', 8, 14, 200, 2],
];

export default function testRelicPaliers() {
  titre('Relique — la tranche suit le niveau, le pourcentage suit la propriété');

  /* ---- Le palier d'un niveau --------------------------------------------- */

  egal([...RELIC_PALIERS], [0, 3, 6, 9, 12, 15], 'règle donnée par l’utilisateur : la tranche change à +3, +6, +9, +12 et +15');
  egal(
    [0, 2, 3, 5, 7, 11, 12, 14, 15].map(palierDeRelique),
    [0, 0, 3, 3, 6, 9, 12, 12, 15],
    'un niveau garde la tranche du dernier palier atteint (LU : +5 a la tranche de +3, +7 et +8 celle de +6)',
  );
  egal([palierDeRelique(-1), palierDeRelique(99)], [0, 15], 'un niveau hors de 0 à 15 se ramène au premier ou au dernier palier');

  /* ---- Les tranches, valeur par valeur ----------------------------------- */

  egal(RELIC_TRANCHES.ATQ!.slice(0, 5), [2500, 2000, 1500, 1000, 750], 'ATQ, +0 à +12 : LUES (+0 prise à la DEF, même échelle aux paliers communs)');
  egal(RELIC_TRANCHES.DEF!.slice(0, 5), [2500, 2000, 1500, 1000, 750], 'DEF, +0 à +12 : LUES (+3 prise à l’ATQ, même échelle aux paliers communs)');
  egal([RELIC_TRANCHES.ATQ![5], RELIC_TRANCHES.DEF![5]], [500, 500], 'ATQ et DEF à +15 : 500, GUIDE communautaire non recoupé, aucune pièce lue');
  egal(RELIC_TRANCHES.PV!.slice(0, 5), [45000, 36000, 27000, 18000, 13500], 'PV, +0 à +12 : LUES');
  egal(RELIC_TRANCHES.VIT!.slice(0, 4), [300, 250, 200, 150], 'VIT, +0 à +9 : LUES');
  egal(RELIC_TRANCHES.PV!.slice(0, 5).map((t, i) => t / RELIC_TRANCHES.ATQ![i]!), [18, 18, 18, 18, 18], 'LU : la tranche des PV vaut 18 fois celle de l’ATQ aux cinq paliers relevés');
  egal(RELIC_TRANCHES.PV![5], 9000, 'PV à +15 : 9 000, HYPOTHÈSE (18 fois les 500 de l’ATQ, eux-mêmes non recoupés)');
  egal(RELIC_TRANCHES.VIT!.slice(4), [125, 100], 'VIT à +12 et +15 : 125 et 100, HYPOTHÈSE (le pas de 50 divisé par deux, comme l’ATQ ; sa proportion donnerait 90 et 60, un pas constant 100 et 50)');
  for (const [stat, tranches] of Object.entries(RELIC_TRANCHES)) {
    egal(tranches.length, RELIC_PALIERS.length, `${stat} : une tranche par palier`);
    ok(tranches.every((t, i) => i === 0 || t < tranches[i - 1]!), `${stat} : la tranche baisse à chaque palier`);
  }
  egal(
    [...new Set(Object.values(RELIC_UNIQUE).map((d) => d.stat.court))].sort(),
    Object.keys(RELIC_TRANCHES).sort(),
    'chaque stat de référence des 16 types a son échelle',
  );

  /* ---- Le pourcentage ---------------------------------------------------- */

  egal(
    RELIC_POURCENT,
    { conquete: 1, tenacite: 1, bravoure: 2, eternite: 2, origine: 2, regeneration: 2 },
    'règle donnée par l’utilisateur : 1 % pour les dégâts infligés et reçus, 2 % pour ATQ, DEF, PV, soins et boucliers',
  );

  /* ---- La propriété d'une relique de ce niveau --------------------------- */

  for (const [nom, niveau, type, tranche, percent] of PIECES_CITEES)
    egal(relicUniqueAuNiveau(type, niveau), { type, tranche, percent }, `pièce lue en jeu, ${nom} : la propriété calculée est celle de la pièce`);
  egal(relicUniqueAuNiveau(17, 0), undefined, 'un type hors de la table : aucune propriété inventée');

  /* ---- Le palier d'une propriété ----------------------------------------- */

  const allerRetour: string[] = [];
  for (const type of Object.keys(RELIC_UNIQUE).map(Number))
    for (const palier of RELIC_PALIERS) if (palierDeLaPropriete(relicUniqueAuNiveau(type, palier)!) !== palier) allerRetour.push(`${type}@${palier}`);
  egal(allerRetour, [], 'les 16 types aux 6 paliers : la propriété posée retrouve son palier');
  egal(palierDeLaPropriete({ type: 1, tranche: 1200, percent: 1 }), null, 'une tranche hors de l’échelle : aucun palier');
  egal(palierDeLaPropriete({ type: 7, tranche: 250, percent: 1 }), null, 'un pourcentage qui n’est pas celui du groupe (Bravoure à 1 %) : aucun palier');
  egal(palierDeLaPropriete({ type: 1, tranche: 2500 }), null, 'une propriété sans pourcentage (vieux fichier de prépa) : aucun palier');
  egal(palierDeLaPropriete({ type: 17, tranche: 2500, percent: 1 }), null, 'un type inconnu : aucun palier');
  egal(palierDeLaPropriete({ type: 3, tranche: 2500, percent: 1 }), null, 'la tranche d’une autre stat (2 500 sur les PV) : aucun palier');

  /* ---- Ce que l'écran dit supposé ---------------------------------------- */

  const supposees: string[] = [];
  for (const [stat, type] of [['ATQ', 1], ['DEF', 5], ['PV', 3], ['VIT', 7]] as const)
    for (const palier of RELIC_PALIERS) if (trancheSupposee(relicUniqueAuNiveau(type, palier)!)) supposees.push(`${stat}+${palier}`);
  egal(supposees, ['PV+15', 'VIT+12', 'VIT+15'], 'les trois HYPOTHÈSES, et elles seules, sont dites supposées');
  ok(!trancheSupposee({ type: 3, tranche: 9100, percent: 1 }), 'une tranche hors de l’échelle n’est pas dite supposée : c’est celle de la pièce');

  /* ---- Sur l'export réel, quand il est là -------------------------------- */

  const brut = exportReel();
  if (!brut) {
    ignore('les reliques d’un inventaire réel suivent l’échelle', 'export réel absent');
    return;
  }
  const uniques = parseAccountInventory(JSON.parse(brut), fr).relics.filter((r) => r.unique && RELIC_UNIQUE[r.unique.type]);
  ok(uniques.length > 0, `inventaire réel lu (${uniques.length} reliques à propriété unique)`);
  const ecarts = uniques.filter((r) => JSON.stringify(relicUniqueAuNiveau(r.unique!.type, r.upgrade)) !== JSON.stringify(r.unique));
  egal(
    ecarts.map((r) => `+${r.upgrade} type ${r.unique!.type} : ${r.unique!.tranche}, ${r.unique!.percent} %`),
    [],
    'chaque relique de l’inventaire réel porte la tranche de son niveau et le pourcentage de son groupe',
  );
}
