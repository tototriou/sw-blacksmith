// Vitesse de combat — la formule la plus scrutée de l'app : c'est le premier
// chiffre qu'un joueur compare avec son jeu, et le premier qu'il signale s'il
// est faux. Règle : docs/02-app/transverse/.

import { TICKS_DE_COMBAT, buffVitesse, combatSpeed, ficheSpeedForTick, indicationsTick, pctSpeedBonus, swiftFlat, tickDanger, tickTeamMessage, ticksDeCombat } from '../src/lib/speed';
import { simuler, speedForTick } from '../src/lib/speedTune';
import { fr } from '../src/i18n/fr';
import { egal, ok, titre } from './outils';

export default function testVitesse() {
  titre('Vitesse de combat');

  // ⚠️ LA règle : tous les % qui portent sur la base sont SOMMÉS, puis arrondis
  // à l'entier supérieur UNE SEULE FOIS. Totem, lead et Swift dans la même
  // somme. Arrondir bonus par bonus donnait des écarts d'un point, invisibles
  // en test unitaire mais fatals sur un speed tune.
  egal(pctSpeedBonus(96, 0), 15, 'base 96, sans lead → +15 (totem seul)');
  egal(pctSpeedBonus(99, 0), 15, 'base 99, sans lead → +15');
  egal(pctSpeedBonus(105, 0), 16, 'base 105, sans lead → +16');

  // Cas de contrôle relevés en jeu sur le compte de l'auteur, avec lead +30 %
  // et set Swift complet.
  // ⚠️ Le bonus % est le même pour les trois (70 % = 15 totem + 30 lead + 25
  // Swift) mais l'arrondi tombe différemment : c'est là que la formule fautive
  // se trahissait, sur Tarq uniquement.
  egal(pctSpeedBonus(101, 30, true), 71, 'Chilling, base 101, lead 30 + Swift → +71');
  egal(pctSpeedBonus(107, 30, true), 75, 'Susano, base 107, lead 30 + Swift → +75');
  egal(pctSpeedBonus(115, 30, true), 81, 'Tarq, base 115, lead 30 + Swift → +81 (et non 80)');

  // Totaux relevés en jeu. La « SPD runes » saisie inclut déjà le plat du Swift.
  egal(combatSpeed(101, 221, 30, true), 367, 'Chilling → 367 en combat');
  egal(combatSpeed(107, 220, 30, true), 375, 'Susano → 375 en combat');
  egal(combatSpeed(115, 218, 30, true), 385, 'Tarq → 385 en combat');

  // Sans Swift, la compensation ne doit pas s'appliquer.
  egal(combatSpeed(96, 175, 0, false), 286, 'base 96 + 175 runes, sans lead ni Swift → 286');

  // ⚠️ `swiftFlat` compense la convention d'affichage : la SPD saisie inclut
  // déjà le bonus Swift, on le retire avant de le réintégrer dans la somme.
  egal(swiftFlat(101), 26, 'Swift sur base 101 → 26 points');
  ok(combatSpeed(null as any, 100, 0, false) === null, 'base inconnue → aucun calcul, pas une valeur fausse');

  // Raccourci « Rapide / Lent » des recommandations : la VIT de FICHE à
  // demander pour tomber pile sur le tick, totem et lead compris. Mêmes cas
  // relevés en jeu que plus haut : fiche 96 + 175 = 271 → 286 en combat.
  egal(ficheSpeedForTick(96, 0, 286), 271, 'base 96, sans lead → fiche 271 pour le tick 286');
  egal(ficheSpeedForTick(105, 0, 286), 270, 'base 105, sans lead → fiche 270 (le totem y vaut +16)');
  egal(ficheSpeedForTick(96, 24, 239), 239 - Math.ceil((96 * 39) / 100), 'base 96, lead 24 → le lead entre dans la même somme');
  egal(combatSpeed(96, ficheSpeedForTick(96, 33, 286)! - 96, 33), 286, 'aller-retour : la fiche demandée donne bien le tick en combat');
  ok(ficheSpeedForTick(null, 0, 286) === null, 'base inconnue → pas de VIT proposée');

  // ⚠️ « Pas au tick » recouvre deux situations OPPOSÉES, qui se corrigent en
  // sens contraires : il manque quelques points, ou on dépasse largement. C'est
  // `kind` qui décide du message affiché en siège — s'inverser reviendrait à
  // envoyer le joueur chercher du mauvais côté.
  egal(tickDanger(286), null, 'pile au tick rapide → rien à signaler');
  egal(tickDanger(301), null, 'tick dépassé de 15 → dans la marge tolérée');
  egal(tickDanger(302)?.kind, 'above', 'tick dépassé de 16 → trop rapide');
  egal(tickDanger(302)?.tick, 286, 'trop rapide : le tick cité est celui franchi');
  egal(tickDanger(283)?.kind, 'below', 'à 3 sous le tick → raté de peu');
  egal(tickDanger(269)?.kind, 'above', 'tick lent dépassé de 30 → trop rapide');
  egal(tickDanger(250), null, 'entre les deux ticks, dans les marges → rien à signaler');

  // Les ticks voisins, 4 et 7 : y caler un monstre est aussi « être au tick ».
  egal(TICKS_DE_COMBAT.map((t) => t.value), TICKS_DE_COMBAT.map((t) => speedForTick(t.n)), 'les vitesses des ticks 4 à 7 suivent la formule');
  egal([358, 363, 373, 205, 220].map((v) => tickDanger(v)), [null, null, null, null, null], 'aux ticks 4 et 7, dans la marge → rien à signaler');
  egal(tickDanger(350), { tick: 358, kind: 'below', diff: 8 }, 'à 8 sous le tick 4 → raté de peu');
  egal(tickDanger(200), { tick: 205, kind: 'below', diff: 5 }, 'à 5 sous le tick 7 → raté de peu');
  egal(tickDanger(194), null, 'loin sous le tick 7 → rien à signaler');

  // Ce que la place dit de sa vitesse, selon le tick visé (0 : aucun).
  const tick4 = { n: 4, tick: 358 };
  const tick5 = { n: 5, tick: 286 };
  const tick6 = { n: 6, tick: 239 };
  const tick7 = { n: 7, tick: 205 };
  egal(indicationsTick(363, 286), [{ genre: 'atteint', ...tick4, diff: 5 }], '363 en visant 286 → tick 4 atteint, plus « +77 au-dessus de 286 »');
  egal(
    [302, 347, 348, 357].map((v) => indicationsTick(v, 286)),
    [302, 347, 348, 357].map((v) => [
      { genre: 'auDessus', ...tick5, diff: v - 286 },
      { genre: 'suivant', ...tick4, diff: 358 - v },
    ]),
    'entre deux ticks : les deux écarts, du début à la fin de la plage'
  );
  egal(indicationsTick(380, 286), [{ genre: 'auDessus', ...tick4, diff: 22 }], 'au-dessus du tick le plus rapide : le surplus seul');
  egal(indicationsTick(300, 286), [{ genre: 'auDessus', ...tick5, diff: 14 }], '300 en visant 286 → +14');
  egal(indicationsTick(286, 286), [{ genre: 'pile', tick: 286, diff: 0 }], 'pile au tick visé');
  egal(indicationsTick(280, 286), [{ genre: 'auDessus', ...tick6, diff: 41 }, { genre: 'manque', tick: 286, diff: 6 }], 'le tick visé est aussi le suivant : dit une seule fois');
  egal(
    indicationsTick(210, 239),
    [{ genre: 'atteint', ...tick7, diff: 5 }, { genre: 'manque', tick: 239, diff: 29 }],
    'sous le tick visé : le tick 7 atteint, puis ce qui manque'
  );
  egal(indicationsTick(225, 286).map((x) => x.tick), [205, 239, 286], 'toujours du tick le plus lent au plus rapide');
  egal(indicationsTick(200, 0), [{ genre: 'suivant', ...tick7, diff: 5 }], 'sans tick visé, proche du tick 7 → il manque 5');
  egal(indicationsTick(205, 0), [{ genre: 'atteint', ...tick7, diff: 0 }], 'sans tick visé, pile au tick 7');
  egal(indicationsTick(180, 0), [], 'sans tick visé, loin de tout tick → rien');
  egal(indicationsTick(null, 286), [], 'vitesse inconnue → rien');

  // Sous un buff de vitesse : la vitesse à atteindre AVANT le buff.
  egal(ticksDeCombat(), TICKS_DE_COMBAT, 'sans buff, les ticks habituels');
  egal([0, 9, 10, 35].map(buffVitesse), [30, 32, 33, 40], 'le buff amplifié est un entier tronqué');
  egal(ticksDeCombat(30).map((t) => t.value), [275, 220, 184, 157], 'sous +30 % : 275 pour le tick 4, 220 pour le tick 5');
  for (const buff of [30, 33, 40]) {
    for (const { n, value } of ticksDeCombat(buff)) {
      const tour = (combat: number) =>
        simuler([{ id: 'a', camp: 'allie', combat, speedMod: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, buff])) }], 12)
          .actions[0]?.tick;
      egal([tour(value), tour(value - 1)], [n, n + 1], `le speed tuning confirme : ${value} sous +${buff} % joue au tick ${n}, ${value - 1} au suivant`);
    }
  }
  // Les écarts suivent le buff, les vitesses citées restent les connues.
  egal(indicationsTick(280, 0, 30), [{ genre: 'atteint', ...tick4, diff: 5 }], '280 sous buff → tick 4 atteint');
  egal(indicationsTick(300, 0, 30), [{ genre: 'auDessus', ...tick4, diff: 25 }], '300 sous buff → tick 4 franchi de 25');
  egal(
    indicationsTick(262, 286, 30),
    [{ genre: 'auDessus', ...tick5, diff: 42 }, { genre: 'suivant', ...tick4, diff: 13 }],
    '262 sous buff → 13 de plus pour le tick 4'
  );
  egal(
    indicationsTick(225, 286, 30),
    [{ genre: 'auDessus', ...tick5, diff: 5 }, { genre: 'suivant', ...tick4, diff: 50 }],
    'au tick visé sous buff, le tick 4 est encore dit'
  );
  egal(
    indicationsTick(220, 286, 30),
    [{ genre: 'pile', tick: 286, diff: 0 }, { genre: 'suivant', ...tick4, diff: 55 }],
    'pile au tick 5 visé : 220 sous buff, puis le tick 4'
  );
  egal(indicationsTick(120, 0, 30), [{ genre: 'suivant', ...tick4, diff: 155 }], 'loin sous tous les ticks : le tick 4 est dit sous buff');
  egal(indicationsTick(262, 358, 30).filter((x) => x.tick === 358), [{ genre: 'manque', tick: 358, diff: 13 }], 'tick 4 visé : dit une seule fois');
  egal([tickDanger(280, 30), tickDanger(280)?.tick], [null, 286], '280 est au tick sous buff, pas sans');
  egal(
    tickTeamMessage([{ nom: 'Camille', danger: tickDanger(262, 30), buff: 30 }], fr),
    'Camille (Buff VIT) est entre le tick 4 (358) et le tick 5 (286) : il manque 13 pour le tick 4, 42 de trop pour le tick 5.',
    'le message dit que le buff est compté'
  );

  // ⚠️ Le message doit dire dans QUEL SENS corriger, et NOMMER chaque monstre
  // fautif. Un message d'équipe ne pouvait pas décrire trois situations
  // différentes : il en laissait un dans l'ombre.
  const msg = (couples: [string, number][]) =>
    tickTeamMessage(couples.map(([nom, v]) => ({ nom, danger: tickDanger(v) })), fr);

  egal(msg([['Tesarion', 286], ['Camille', 239]]), null, 'équipe calée → aucun message');
  egal(
    msg([['Tesarion', 283], ['Camille', 286]]),
    'Tesarion est entre le tick 5 (286) et le tick 6 (239) : il manque 3 pour le tick 5, 44 de trop pour le tick 6.',
    'un seul fautif : lui seul est nommé'
  );
  egal(
    msg([['Tesarion', 283], ['Camille', 305], ['Riley', 281]]),
    'Tesarion est entre le tick 5 (286) et le tick 6 (239) : il manque 3 pour le tick 5, 44 de trop pour le tick 6. ' +
      'Camille est entre le tick 4 (358) et le tick 5 (286) : il manque 53 pour le tick 4, 19 de trop pour le tick 5. ' +
      'Riley est entre le tick 5 (286) et le tick 6 (239) : il manque 5 pour le tick 5, 42 de trop pour le tick 6.',
    'LES TROIS sont nommés, chacun avec son défaut'
  );
  // ⚠️ Dépasser 239 sans atteindre 286, c'est être trop rapide pour l'un et trop
  // lent pour l'autre. Ne citer que le tick franchi ferait ralentir à tort.
  egal(
    msg([['Camille', 225]]),
    'Camille est entre le tick 6 (239) et le tick 7 (205) : il manque 14 pour le tick 6, 20 de trop pour le tick 7.',
    'entre deux ticks : les deux repères sont nommés, avec leur écart'
  );
  egal(msg([['Camille', 200]]), "Camille n'atteint pas le tick 7 (205) : il manque 5.", 'sous le tick le plus lent');
  egal(
    msg([['Camille', 380]]),
    'Camille dépasse le tick 4 (358) : 22 de trop.',
    'au-dessus du tick le plus haut : pas de tick suivant à viser'
  );
}
