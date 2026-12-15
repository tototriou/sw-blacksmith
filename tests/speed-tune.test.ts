// Speed tuning — règle des ticks, ordre « un seul monstre par tick », et
// simulation multi-tours (la barre repart de 0 après chaque tour). Fonctions
// pures de src/lib/speedTune.ts. La formule (combat × 7/100, action à 100) est
// simple, mais la règle « un par tick », les modificateurs et les remises à zéro
// se vérifient à la main.

import {
  speedForTick,
  simuler,
  premiersTours,
  atbParTick,
  diagnostiquerChaine,
  vitessesRequises,
  artefactsRequis,
  diagnostiquerSequence,
  cleOccurrence,
  litOccurrence,
  ticksParOccurrence,
  fenetresRequises,
  COMBAT_MAX,
  ARTE_MAX,
  HORIZON_TICKS,
  TuneMonstre,
  ModParTick,
  Simulation,
  VitesseRequise,
  EffetSort,
  ArtefactRequis,
} from '../src/lib/speedTune';
import { deckPourSpeedTune } from '../src/lib/speedTuneDeck';
import { LeadInfo, leadsDeVitesse } from '../src/lib/speed';
import { cibleADesigner, effetAuChoix, kitVitesse, pourcentBarre, sortsVitesse, SortVitesse, BUFF_SPD_JEU } from '../src/lib/speedTuneKit';
import { PassifVitesse } from '../src/lib/speedTunePassif';
import { passifsVitesse, pointsDeGain } from '../src/lib/speedTunePassif';
import {
  Ligne,
  ampliDe,
  appliquerMods,
  combatDe as combatDeLigne,
  deplacerDansCamp,
  estimerCumuls,
  leadPresent,
  ligneCopiee,
  ligneReference,
  uidReference,
  ligneVierge,
  plateauDeLignes,
  majMod,
  modifierMod,
  casesSaisies,
  oublierCamp,
  ordreApresImport,
  plusRapideAllie,
  tuneDe,
  type Leads,
} from '../src/lib/speedTuneLignes';
import {
  analyseAutomatique,
  combatAuto,
  cumulsEquipe,
  cumulsEstimes,
  ciblesDesignees,
  noterChoix,
  sortRetenu,
  sortSecondRetenu,
  AUTO,
  ChoixSorts,
  EntreeAuto,
  DonneesKit,
} from '../src/lib/speedTuneAuto';
import { DetailMonstre, Competence, EffetCompetence } from '../src/lib/monsterSkills';
import { planSpeedTuneValide } from '../src/lib/speedTuneEquipe';
import { readdirSync, readFileSync } from 'fs';
import { PREFIXE_SPEED_TUNE } from '../src/hooks/useSpeedTune';
import { Monster, SiegeTeam } from '../src/types';
import { combatSpeed, runeSpeedForTarget } from '../src/lib/speed';
import { egal, ok, titre } from './outils';

export default function testSpeedTune() {
  titre('Speed tuning');

  // Règle des ticks : vitesse mini pour agir au tick n = ceil(10000/(7n)).
  egal(speedForTick(11), 130, 'tick 11 → 130');
  egal(speedForTick(6), 239, 'tick 6 → 239 (Lent)');
  egal(speedForTick(5), 286, 'tick 5 → 286 (Rapide)');
  egal(speedForTick(3), 477, 'tick 3 → 477');
  egal(atbParTick(129), 9.03, 'combat 129 → 9,03 % par tick');

  const camp = (combat: number, camp: 'allie' | 'ennemi' = 'allie'): TuneMonstre => ({
    id: `${combat}-${camp}`,
    combat,
    camp,
  });
  const trajDe = (sim: Simulation, id: string) => sim.lignes.find((l) => l.id === id)!.trajectoire;

  // Deux vitesses franches, sans collision : chacun agit à son propre tick.
  {
    const pt = premiersTours(simuler([camp(200), camp(100)]));
    egal(pt.length, 2, 'deux monstres → deux premiers tours');
    egal(pt[0].id, '200-allie', 'le plus rapide joue en premier');
    egal(pt[0].tick, 8, 'combat 200 → agit au tick 8 (14 %/tick, 112 %)');
    egal(pt[1].tick, 15, 'combat 100 → agit au tick 15 (7 %/tick, 105 %)');
    egal(pt[0].ordre, 1, 'ordre 1 au plus rapide');
  }

  // ⚠️ LE cas « un seul par tick » : trois pleins au MÊME tick (9) prennent le
  // tour l'un après l'autre (9, 10, 11), pas tous au même.
  {
    const pt = premiersTours(simuler([camp(173), camp(172, 'ennemi'), camp(171)]));
    egal(pt.map((a) => a.id), ['173-allie', '172-ennemi', '171-allie'], 'ordre par vitesse au même tick');
    egal(pt.map((a) => a.tick), [9, 10, 11], 'un seul par tick : 9 / 10 / 11');
    egal(pt[1].camp, 'ennemi', 'le camp est conservé');
  }

  // ⚠️ **Égalité parfaite : l'ATTAQUANT passe devant.** C'est la règle du jeu, et
  // elle manquait — le départage s'arrêtait à l'ordre de placement, si bien que
  // le tour partait à l'adverse dès qu'il se trouvait placé avant. Le défaut ne
  // se voyait qu'une fois sur deux, selon l'ordre des lignes à l'écran.
  {
    const pt = premiersTours(simuler([camp(150), camp(150, 'ennemi')]));
    egal(pt[0].id, '150-allie', 'à vitesse égale, ton équipe passe');
    egal(pt[0].tick + 1, pt[1].tick, 'un par tick : le second attend le tick suivant');
  }
  {
    // ⚠️ **Le MÊME cas, l'adverse placé EN PREMIER** — celui que l'ancien test
    // ne couvrait pas : avec l'allié en tête, il passait quel que soit le
    // comportement du moteur. C'est ce test-ci qui tient la règle.
    const pt = premiersTours(simuler([camp(150, 'ennemi'), camp(150)]));
    egal(pt[0].id, '150-allie', 'même placé après, l’attaquant garde la priorité');
    egal(pt[0].camp, 'allie', 'et c’est bien ton camp qui ouvre');
  }
  {
    // ⚠️ **LE cas qui distingue la règle** : barres ÉGALES, vitesses
    // DIFFÉRENTES. La condition est l'égalité des BARRES, pas des vitesses —
    // la vitesse initiale reste prioritaire sur le camp.
    //
    // Montage : l'adverse à 150 gagne 10,5 %/tick et atteint 105 au tick 10 ;
    // l'allié à 100 en gagne 7, soit 70 au tick 10, plus 35 posés à la main —
    // 105 exactement, lui aussi. Deux barres identiques, 50 points de vitesse
    // d'écart, l'adverse placé en premier.
    const pt = premiersTours(
      simuler([
        { id: 'adverse', combat: 150, camp: 'ennemi' },
        { id: 'moi', combat: 100, camp: 'allie', atbMod: { 10: 35 } },
      ])
    );
    egal(pt[0].id, 'adverse', 'à barre égale, la vitesse initiale passe avant le camp');
    egal(pt[0].tick, 10, 'et il joue bien au tick où les deux barres se rejoignent');
  }
  {
    // ⚠️ Le contrôle qui empêche la règle de tout emporter : le camp départage
    // l'égalité des BARRES, il ne passe jamais devant la barre elle-même. Un
    // point de barre en moins, et l'adverse reprend la main.
    const pt = premiersTours(
      simuler([
        { id: 'adverse', combat: 150, camp: 'ennemi' },
        { id: 'moi', combat: 100, camp: 'allie', atbMod: { 10: 34 } },
      ])
    );
    egal(pt[0].id, 'adverse', 'une barre adverse plus haute l’emporte, attaquant ou non');
  }
  {
    // La barre départage AVANT le camp : deux vitesses différentes sans
    // intervention donnent deux barres différentes, donc aucune égalité à
    // trancher.
    const pt = premiersTours(simuler([camp(150), camp(151, 'ennemi')]));
    egal(pt[0].id, '151-ennemi', 'sans égalité de barre, le plus rapide passe');
  }

  // Relevé Chilling / Rosemary : mêmes barres à 405, priorité initiale 365/405.
  // Changer le camp ou le placement ne rend pas le gain après buffs initial.
  {
    for (const campChilling of ['allie', 'ennemi'] as const) {
      const chilling: TuneMonstre = { id: 'chilling', combat: 405, gainApresBuffs: 40, camp: campChilling };
      const rosemary: TuneMonstre = { id: 'rosemary', combat: 405, camp: campChilling === 'allie' ? 'ennemi' : 'allie' };
      for (const plateau of [[chilling, rosemary], [rosemary, chilling]]) {
        egal(premiersTours(simuler(plateau))[0].id, 'rosemary',
          'à barre égale, Rosemary garde sa priorité initiale devant Chilling, quel que soit son camp');
      }
      egal(premiersTours(simuler([{ ...chilling, combat: 406 }, rosemary]))[0].id, 'chilling',
        'la barre plus haute de Chilling passe avant la priorité initiale');
    }
  }

  // Boost de barre d'attaque : +30 % au tick 3 → agit plus tôt (tick 10 vs 15).
  {
    const sim = simuler([camp(100), { id: 'boost', combat: 100, camp: 'allie', atbMod: { 3: 30 } }]);
    const pt = premiersTours(sim);
    egal(pt[0].id, 'boost', 'le boost d\'ATB fait agir plus tôt');
    egal(pt[0].tick, 10, 'combat 100 + boost 30 % au tick 3 → agit au tick 10');
    egal(trajDe(sim, 'boost')[2], 51, 'la trajectoire montre le saut de barre au tick 3');
  }

  // Réduction de barre : −50 % au tick 2 vide la barre sans passer en négatif.
  {
    const sim = simuler([{ id: 'reduc', combat: 100, camp: 'allie', atbMod: { 2: -50 } }]);
    egal(trajDe(sim, 'reduc')[1], 0, 'la barre tombe à 0 au tick 2, pas en négatif');
    egal(premiersTours(sim)[0].tick, 17, 'après remise à 0 au tick 2, action au tick 17');
  }

  // ⚠️ Buff de vitesse PAR TICK, sans report : marqué au seul tick 1, il ne
  // profite qu'à ce tick (9,1 %) puis retour à la vitesse de base → tick 14.
  // (S'il était soutenu, ce serait le tick 11 : c'est ce qu'on NE veut PAS.)
  {
    const pt = premiersTours(simuler([{ id: 'buff', combat: 100, camp: 'allie', speedMod: { 1: 30 } }]));
    egal(pt[0].tick, 14, 'buff au seul tick 1 → agit au tick 14 (pas de report)');
  }

  // Un buff qui DURE se marque sur chaque tick : +30 % aux ticks 1→5 → tick 13.
  {
    const speedMod = { 1: 30, 2: 30, 3: 30, 4: 30, 5: 30 };
    const pt = premiersTours(simuler([{ id: 'dure', combat: 100, camp: 'allie', speedMod }]));
    egal(pt[0].tick, 13, 'buff marqué sur les ticks 1→5 → agit au tick 13');
  }

  // Artéfact « Effet aug. VIT » : ⚠️ MULTIPLICATIF sur la VALEUR DU BUFF, pas
  // additif à la vitesse — « 10% artifact makes SPD buff being 33% instead of
  // 30% » (Ellia's Wiki). Actif seulement quand un buff est posé ce tick-là.
  {
    // buff +30 % au tick 1 + artéfact +20 % → buff 36 % → vitesse ×1,36 → 9,52.
    const sim = simuler([
      { id: 'arte', combat: 100, camp: 'allie', speedMod: { 1: 30 }, artefactBuff: 20 },
    ]);
    egal(
      sim.lignes[0].trajectoire[0].toFixed(3),
      '9.520',
      'buff +30 % + artéfact +20 % → buff 36 %, soit 9,52 au tick 1 (et non 10,5 : ce serait additif)'
    );
    // ⚠️ Cas MESURÉ EN JEU : 9 d'artéfact ne passait pas, 10 oui. La valeur du
    // buff est un ENTIER de pourcentage — 30 × 1,09 = 32,7 → 32 % (tronqué),
    // alors que 30 × 1,10 = 33 % tout rond. Le calcul décimal faisait croire
    // que 9 suffisait.
    const neuf = simuler([{ id: 'a9', combat: 100, camp: 'allie', speedMod: { 1: 30 }, artefactBuff: 9 }]);
    const dix = simuler([{ id: 'a10', combat: 100, camp: 'allie', speedMod: { 1: 30 }, artefactBuff: 10 }]);
    egal(neuf.lignes[0].trajectoire[0].toFixed(3), '9.240', '9 % d’artéfact → buff 32 % (tronqué), pas 32,7');
    egal(dix.lignes[0].trajectoire[0].toFixed(3), '9.310', '10 % d’artéfact → buff 33 %');
    ok(
      dix.lignes[0].trajectoire[0] > neuf.lignes[0].trajectoire[0],
      "le dixième point d'artéfact fait bien un saut, le neuvième non"
    );

    // Le cas de la source, vérifié tel quel : 10 % d'artéfact → buff 33 %.
    const wiki = simuler([
      { id: 'wiki', combat: 100, camp: 'allie', speedMod: { 1: 30 }, artefactBuff: 10 },
    ]);
    egal(wiki.lignes[0].trajectoire[0].toFixed(3), '9.310', "10 % d'artéfact → buff 33 % (9,31 au tick 1)");

    // ⚠️⚠️ **LA TRONCATURE SE FAIT EN ENTIERS, PAS SUR UN FLOTTANT.** Écrite
    // `buff * (1 + arte / 100)`, elle tombait juste EN DESSOUS de l'entier sur
    // 12 couples : à buff 25 et artéfact 16, `25 * 1.16` vaut
    // 28,999999999999996 et se tronquait en 28 au lieu de 29. Un point de buff
    // perdu, toujours dans le sens du MOINS — donc un outil qui réclame de la
    // vitesse là où le jeu n'en demande pas.
    //
    // ⚠️ La référence de contrôle n'emprunte rien au code testé : c'est une
    // division ENTIÈRE exacte (`BigInt`), qui ne peut pas se tromper de côté.
    {
      // Le buff que le moteur a réellement appliqué, relu dans la barre : à
      // combat 100, `trajectoire[0]` vaut exactement (100 + buff) × 7 / 100.
      const buffApplique = (buff: number, arte: number): number => {
        const t = simuler([
          { id: 'x', combat: 100, camp: 'allie', speedMod: { 1: buff }, artefactBuff: arte },
        ]).lignes[0].trajectoire[0];
        return Math.round((t * 100) / 7) - 100;
      };
      const exact = (buff: number, arte: number): number =>
        Number((BigInt(buff) * BigInt(100 + arte)) / 100n);

      let ecarts = 0;
      let pire = '';
      for (let buff = 1; buff <= 60; buff++) {
        for (let arte = 0; arte <= ARTE_MAX; arte++) {
          if (buffApplique(buff, arte) !== exact(buff, arte)) {
            if (ecarts === 0) pire = `buff ${buff} + artéfact ${arte} → ${buffApplique(buff, arte)} au lieu de ${exact(buff, arte)}`;
            ecarts++;
          }
        }
      }
      egal(ecarts, 0, `aucun écart de troncature sur les 60 × 61 couples buff/artéfact${pire ? ` (ex. ${pire})` : ''}`);
      // Le cas le plus petit qui échouait, nommé pour qu'un retour en arrière se
      // lise tout de suite.
      egal(buffApplique(25, 16), 29, 'buff 25 + artéfact 16 → 29 (et non 28 : 25 × 1,16 flotte sous l’entier)');
    }
  }
  {
    // Sans buff ce tick-là, l'artéfact ne fait RIEN (vitesse de base).
    const sim = simuler([{ id: 'sansbuff', combat: 100, camp: 'allie', artefactBuff: 20 }]);
    egal(sim.lignes[0].trajectoire[0], 7, 'artéfact ignoré tant qu\'aucun buff n\'est actif');
  }

  // ⚠️ Multi-tours : après avoir joué, la barre repart de 0 et le monstre rejoue.
  // Sur 40 ticks, combat 300 (inc 21) agit d'abord au tick 5, puis tous les ~5.
  {
    const sim = simuler([camp(300)]);
    egal(sim.lignes[0].trajectoire.length, 40, 'trajectoire calculée sur 40 ticks');
    egal(sim.actions[0].tick, 5, 'combat 300 → premier tour au tick 5');
    ok(sim.actions.length >= 7, 'un monstre rapide rejoue plusieurs fois sur 40 ticks');
    // La barre repart de 0 : au tick juste après le premier tour, elle est basse.
    ok(sim.lignes[0].trajectoire[5] < 100, 'après le tour au tick 5, la barre est repartie de 0');
  }

  // Un seul monstre agit par tick, sur toute la simulation.
  {
    const sim = simuler([camp(300), camp(300, 'ennemi'), camp(200)]);
    const ticks = sim.actions.map((a) => a.tick);
    egal(new Set(ticks).size, ticks.length, 'jamais deux actions sur le même tick');
  }

  // Vitesse nulle → écartée de la simulation.
  {
    const sim = simuler([camp(0), camp(120)]);
    egal(sim.lignes.length, 1, 'un monstre à vitesse nulle est écarté');
    egal(sim.lignes[0].id, '120-allie', 'seul le monstre qui remplit sa barre reste');
  }

  ok(simuler([]).lignes.length === 0, 'aucun monstre → simulation vide, pas d\'erreur');
}

// Import d'un deck de siège dans « Ton équipe » (src/lib/speedTuneDeck.ts) :
// les monstres du deck avec leur vitesse de runes, et le lead du leader quand
// il vaut pour TOUT le camp.
export function testSpeedTuneDeck() {
  titre('Speed tuning — import d\'un deck de siège');

  const monstre = (id: string, name: string, lead?: { amount: number; area: string; element: string | null }) =>
    ({ id, name, stats: { speed: 100 }, leaderSkill: lead ? { stat: 'Attack Speed', ...lead } : undefined }) as unknown as Monster;

  const equipe = (
    slots: { monsterId: string | null; runeSpeed: number | null; arte?: number[] }[]
  ): SiegeTeam =>
    ({
      id: 't',
      lead: 0,
      tickAlertDismissed: false,
      slots: slots.map(({ arte, ...s }) => ({
        ...s,
        tick: 0,
        sets: [],
        // Un artéfact par valeur : la propriété « Effet aug. VIT » porte le
        // code 206 (voir ARTIFACT_SUB dans lib/effects.ts).
        gear: arte
          ? {
              base: {},
              runes: [],
              artifacts: arte.map((v) => ({ subs: [{ code: 206, value: v }] })),
            }
          : undefined,
      })),
    }) as unknown as SiegeTeam;

  const trevor = monstre('1', 'Trevor', { amount: 24, area: 'Guild', element: null });
  const bella = monstre('2', 'Bella');
  const loren = monstre('3', 'Loren');
  const fran = monstre('4', 'Fran', { amount: 33, area: 'Element', element: 'water' });
  const arene = monstre('5', 'Tyron', { amount: 19, area: 'Arena', element: null });
  const parId = new Map([trevor, bella, loren, fran, arene].map((m) => [String(m.id), m]));

  {
    const d = deckPourSpeedTune(
      equipe([
        { monsterId: '1', runeSpeed: 155 },
        { monsterId: '2', runeSpeed: 92 },
        { monsterId: '3', runeSpeed: null },
      ]),
      parId
    );
    egal(d.monstres.length, 3, 'les trois slots remplis sont repris');
    egal(d.monstres[0].monster.name, 'Trevor', 'le leader (slot 0) reste en tête');
    egal(d.monstres[0].runeSpeed, 155, 'la vitesse de runes du slot est reprise');
    egal(d.monstres[2].runeSpeed, null, 'un slot sans vitesse de runes reste vide');
    egal(d.lead?.amount, 24, 'un lead de guilde vaut pour tout le camp → appliqué');
    egal(d.lead?.area, 'Guild', 'avec sa portée : le camp porte le lead ENTIER, pas un pourcentage');
  }

  // Slots vides et monstres absents des données : écartés, sans casser le deck.
  {
    const d = deckPourSpeedTune(
      equipe([
        { monsterId: null, runeSpeed: null },
        { monsterId: '404', runeSpeed: 100 },
        { monsterId: '3', runeSpeed: 88 },
      ]),
      parId
    );
    egal(d.monstres.length, 1, 'slot vide et monstre inconnu écartés');
    egal(d.monstres[0].monster.name, 'Loren', 'le slot rempli est bien celui qui reste');
    egal(d.lead, null, 'pas de leader → pas de lead imposé');
  }

  // Set RAPIDITÉ : repris du slot, parce qu'il change la vitesse de combat.
  {
    const equipeSwift = (sets: string[]): SiegeTeam =>
      ({
        id: 't',
        lead: 0,
        tickAlertDismissed: false,
        slots: [{ monsterId: '1', runeSpeed: 200, tick: 0, sets }],
      }) as unknown as SiegeTeam;
    egal(deckPourSpeedTune(equipeSwift(['swift']), parId).monstres[0].swift, true, 'un slot en Swift est repris comme tel');
    egal(deckPourSpeedTune(equipeSwift(['violent']), parId).monstres[0].swift, false, 'un autre set ne coche pas Swift');
  }

  // Artéfact « Effet aug. VIT » : lu sur le gear du slot, pas à ressaisir.
  {
    const d = deckPourSpeedTune(
      equipe([
        { monsterId: '1', runeSpeed: 155, arte: [12] },
        { monsterId: '2', runeSpeed: 92, arte: [8, 5] },
        { monsterId: '3', runeSpeed: 88 },
      ]),
      parId
    );
    egal(d.monstres[0].artefactBuff, 12, "l'artéfact « Effet aug. VIT » est repris");
    egal(d.monstres[1].artefactBuff, 13, 'deux artéfacts porteurs → leurs effets s’additionnent');
    egal(d.monstres[2].artefactBuff, null, 'aucun artéfact porteur → rien à reprendre');
  }

  // ⚠️ Un lead d'ÉLÉMENT ne se transpose pas au modèle « un lead par camp » —
  // il descend MONSTRE PAR MONSTRE.
  //
  // ⚠️ **C'est la correction d'un écart entre les deux écrans.** La card de
  // siège affichait la vitesse lead d'élément compris, le speed tune la
  // recalculait sans : deux nombres pour un même monstre, et un « il manque X de
  // VIT » portant sur une vitesse que personne n'avait sous les yeux.
  {
    // Fran (leader) porte « +33 % VIT alliés Eau » ; on lui adjoint un allié Eau
    // et un allié d'un autre élément.
    const eau = { id: '6', name: 'Ondine', stats: { speed: 100 }, element: 'water' } as unknown as Monster;
    const feu = { id: '7', name: 'Braise', stats: { speed: 100 }, element: 'fire' } as unknown as Monster;
    const avecElements = new Map(parId);
    avecElements.set('6', eau);
    avecElements.set('7', feu);
    avecElements.set('4', { ...fran, element: 'water' } as unknown as Monster);

    const d = deckPourSpeedTune(
      equipe([
        { monsterId: '4', runeSpeed: 100 },
        { monsterId: '6', runeSpeed: 100 },
        { monsterId: '7', runeSpeed: 100 },
      ]),
      avecElements
    );
    // ⚠️ Le camp porte le lead ENTIER, portée comprise : c'est ce qui permet à
    // l'encart de le dire (pastille + sélecteur de portée) et au calcul de ne le
    // donner qu'aux ayants droit.
    egal(d.lead?.amount, 33, 'le camp reçoit le lead du leader');
    egal(d.lead?.area, 'Element', "avec sa portée — sans elle, « +33 % » ne dit pas à qui");
    egal(d.lead?.element, 'water', "et l'élément qu'il favorise");
    egal(d.monstres[0].lead, 33, 'le leader Eau en profite');
    egal(d.monstres[1].lead, 33, "l'allié Eau aussi");
    egal(d.monstres[2].lead, 0, "l'allié Feu, lui, n'a rien — c'est tout l'intérêt du champ");

    // Et la vitesse de combat SUIT, sans qu'un lead de camp soit passé.
    const combatDe = (i: number) =>
      combatAuto(
        { id: `${i}`, monster: d.monstres[i].monster, runeSpeed: 100, lead: d.monstres[i].lead },
        0,
        { kits: new Map(), sorts: new Map(), passifs: new Map() }
      );
    ok(
      (combatDe(1) ?? 0) > (combatDe(2) ?? 0),
      "l'allié Eau est plus rapide que l'allié Feu à runes égales : le lead est VRAIMENT entré dans le calcul"
    );
    egal(
      combatDe(2),
      combatSpeed(100, 100, 0, false),
      "et l'allié Feu vaut exactement ce qu'il vaudrait sans aucun lead (le totem, lui, y est toujours)"
    );
    egal(
      combatDe(1),
      combatSpeed(100, 100, 33, false),
      "quand l'allié Eau vaut exactement ce que donne le lead de 33 %"
    );
  }

  // ⚠️ **Le menu propose TOUS les leads du jeu**, lus dans les données — pas une
  // liste écrite à la main. Le jeu a des +10, +15, +16, +17, et des leads
  // d'ÉLÉMENT à +23 et +30 qu'aucun pourcentage seul ne sait dire.
  {
    const bestiaire = [trevor, bella, loren, fran, arene];
    const dispo = leadsDeVitesse(bestiaire);
    egal(
      dispo.some((l) => l.amount === 24 && !l.element),
      true,
      'un lead de guilde figure au menu, sans élément'
    );
    egal(
      dispo.some((l) => l.amount === 33 && l.element === 'water'),
      true,
      "un lead d'élément aussi, avec le sien"
    );
    egal(
      dispo.some((l) => l.amount === 19),
      false,
      "un lead d'ARÈNE n'y figure pas : il ne compte pas en siège"
    );
    egal(
      dispo.filter((l) => l.amount === 24 && !l.element).length,
      1,
      'et chaque lead n’apparaît qu’une fois, quel que soit le nombre de monstres qui le portent'
    );
  }

  // ⚠️ **Le lead se devine à partir de l'équipe** : un monstre qui en porte un le
  // pose tout seul dans l'encart — l'information est déjà là.
  {
    const ligne = (m: Monster): Ligne => ligneVierge(m, 'allie');
    egal(leadPresent([ligne(bella), ligne(trevor)], 'allie')?.amount, 24, "le lead d'un allié est repéré");
    egal(leadPresent([ligne(bella), ligne(loren)], 'allie'), null, 'aucun porteur → aucun lead');
    egal(
      leadPresent([ligne(trevor), ligne(fran)], 'allie')?.amount,
      33,
      'deux porteurs → le plus fort, un seul leader agit'
    );
    egal(leadPresent([ligne(arene)], 'allie'), null, "un lead d'arène ne compte pas en siège");
    egal(leadPresent([ligne(trevor)], 'ennemi'), null, "et on ne regarde que le camp demandé");
  }

  // Un lead qui vaut pour TOUS reste au camp : le sélecteur garde la main.
  {
    const d = deckPourSpeedTune(equipe([{ monsterId: '1', runeSpeed: 100 }]), parId);
    egal(d.lead?.amount, 24, 'lead de guilde → au camp');
    egal(d.lead?.element, null, 'sans élément : il vaut pour tout le monde');
  }

  {
    egal(
      deckPourSpeedTune(equipe([{ monsterId: '4', runeSpeed: 100 }]), parId).lead?.area,
      'Element',
      "lead d'élément → repris tel quel, portée comprise (le camp sait la dire)"
    );
    egal(
      deckPourSpeedTune(equipe([{ monsterId: '5', runeSpeed: 100 }]), parId).lead,
      null,
      'lead d\'arène → inactif en siège, pas appliqué'
    );
    egal(
      deckPourSpeedTune(equipe([{ monsterId: '2', runeSpeed: 100 }]), parId).lead,
      null,
      'leader sans lead de vitesse → rien à appliquer'
    );
  }
}

/* ------------------------------- Chaîne d'ouverture (combo non coupé) ---- */

// PRNG déterministe (mulberry32) — mêmes scénarios d'une exécution à l'autre.
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Axe = 'combat' | 'artefactBuff';

// L'ordre de jeu des alliés, recalculé ICI (la référence n'emprunte pas les
// helpers du code testé).
function ordreAlliesRef(monstres: TuneMonstre[], horizon = HORIZON_TICKS): string[] {
  const premiers = premiersTours(simuler(monstres, horizon));
  const tick = new Map(premiers.map((a) => [a.id, a.tick] as const));
  return monstres
    .filter((m) => m.camp === 'allie')
    .map((m, placement) => ({ id: m.id, t: tick.get(m.id) ?? Infinity, placement }))
    .sort((a, b) => a.t - b.t || a.placement - b.placement)
    .map((x) => x.id);
}

// Le tune tient-il ? Tous les alliés avant le premier adverse, ET l'ordre de jeu
// des alliés inchangé (le boost de barre doit rester devant ceux qu'il pousse).
function tuneTient(essai: TuneMonstre[], ordre: string[], horizon = HORIZON_TICKS): boolean {
  const premiers = premiersTours(simuler(essai, horizon));
  const adverse = premiers.find((a) => a.camp === 'ennemi');
  const nbAllies = essai.filter((m) => m.camp === 'allie').length;
  const passent = premiers.filter(
    (a) => a.camp === 'allie' && (!adverse || a.tick < adverse.tick)
  );
  if (passent.length !== nbAllies) return false;
  // ⚠️ Seul le PREMIER est protégé : le doubler ferait jouer les boostés AVANT
  // le boost. L'ordre des suivants entre eux est libre.
  const vu = ordreAlliesRef(essai, horizon);
  return vu[0] === ordre[0];
}

const poserAxe = (m: TuneMonstre, axe: Axe, v: number) => {
  if (axe === 'combat') m.combat = v;
  else m.artefactBuff = v;
};
const lireAxe = (m: TuneMonstre, axe: Axe) => (axe === 'combat' ? m.combat : (m.artefactBuff ?? 0));

// RÉFÉRENCE DE CONTRÔLE (algo-verify) : « une solution existe-t-elle ? », par
// BALAYAGE EXHAUSTIF des affectations allié -> tick à ORDRE CONSTANT. Elle
// n'emprunte NI la stratégie NI la recherche du solveur — c'est tout l'intérêt :
// la référence précédente rejouait la stratégie « minimum pour chaque monstre
// coupé » du code testé, et validait donc son angle mort (ne jamais accélérer un
// allié qui passe déjà, alors que c'est lui qui achète les ticks des suivants).
//
// Volontairement lente : n alliés × toutes les combinaisons croissantes de ticks
// dans 1..TICKS_REF, une simulation chacune.
const TICKS_REF = 12;
function solutionExisteRef(monstres: TuneMonstre[], axe: Axe): boolean {
  const ordre = ordreAlliesRef(monstres);
  // ⚠️ **La vitesse du PREMIER est une donnée, pas une inconnue** : il porte le
  // meilleur Swift du compte. La référence doit résoudre LE MÊME problème que le
  // solveur, contrainte comprise — sinon elle réclame des solutions injouables.
  const premier = ordre[0];
  // ⚠️ **Le plafond de l'axe artéfact est PROPRE À CHAQUE MONSTRE** :
  // `artefactBuff` porte l'artéfact ET l'amplification de camp (Miriam +35 %),
  // et seul l'artéfact se choisit — c'est lui que `ARTE_MAX` borne. Un plafond
  // fixe ferait chercher la référence moins loin que le solveur, et elle
  // confirmerait des « hors de portée » qui n'en sont pas.
  const plafond = (id: string): number =>
    axe === 'combat'
      ? COMBAT_MAX
      : ARTE_MAX + (monstres.find((m) => m.id === id)?.ampliBuff ?? 0);

  // ⚠️⚠️ **La contrainte ne vaut QUE sur l'axe VITESSE.** La référence figeait le
  // premier sur les deux axes — donc elle partageait l'angle mort du solveur et
  // ne pouvait pas le dénoncer. Un artéfact SE CHANGE : sur cet axe-là, celui qui
  // ouvre est une inconnue comme les autres.
  const figerLePremier = axe === 'combat';

  const essayer = (vals: Map<string, number>): boolean => {
    const essai = monstres.map((m) => ({ ...m }));
    for (const m of essai) {
      const v = vals.get(m.id);
      if (v !== undefined) poserAxe(m, axe, v);
    }
    return tuneTient(essai, ordre);
  };

  // ⚠️ **EXHAUSTIF ET COMPLET quand il n'y a qu'une inconnue** (2 alliés, le
  // premier figé) : tous les points de 0 à COMBAT_MAX, un par un. C'est la seule
  // forme de contrôle qui ne suppose RIEN du modèle — ni « un allié par tick »,
  // ni des valeurs remarquables. Elle a valeur de preuve.
  if (ordre.length === 2) {
    const dep = (id: string) => lireAxe(monstres.find((m) => m.id === id)!, axe);
    if (figerLePremier) {
      const cible = ordre[1];
      for (let v = dep(cible); v <= plafond(cible); v++) if (essayer(new Map([[cible, v]]))) return true;
      return false;
    }
    // Deux inconnues : le produit complet, qui reste minuscule sur l'axe artéfact.
    for (let v0 = dep(ordre[0]); v0 <= plafond(ordre[0]); v0++) {
      for (let v1 = dep(ordre[1]); v1 <= plafond(ordre[1]); v1++) {
        if (essayer(new Map([[ordre[0], v0], [ordre[1], v1]]))) return true;
      }
    }
    return false;
  }

  // Au-delà, le produit cartésien est hors d'atteinte : on balaie les
  // affectations allié -> tick, ticks NON DÉCROISSANTS (⚠️ deux alliés peuvent
  // être prêts au MÊME tick et faire la queue — le supposer strictement croissant
  // était justement l'angle mort du solveur), aux deux bords de chaque palier.
  // ⚠️ **Contrôle INCOMPLET, assumé** : il peut rater une solution, jamais en
  // inventer une. Un échec est donc toujours un vrai défaut du solveur.
  const n = ordre.length;
  const combinaisons: number[][] = [];
  const construire = (debut: number, acc: number[]) => {
    if (acc.length === n) {
      combinaisons.push([...acc]);
      return;
    }
    for (let t = debut; t <= TICKS_REF; t++) construire(t, [...acc, t]);
  };
  construire(1, []);
  for (const ticks of combinaisons) {
    for (const bord of ['bas', 'haut'] as const) {
      const vals = new Map<string, number>();
      let interdit = false;
      ordre.forEach((id, i) => {
        const src = lireAxe(monstres.find((m) => m.id === id)!, axe);
        const t = ticks[i];
        const brut =
          axe !== 'combat'
            ? plafond(id)
            : bord === 'bas'
              ? speedForTick(t)
              : t <= 1
                ? COMBAT_MAX
                : Math.min(COMBAT_MAX, speedForTick(t - 1) - 1);
        if (figerLePremier && id === premier && brut > src) interdit = true;
        vals.set(id, Math.max(src, brut));
      });
      if (!interdit && essayer(vals)) return true;
    }
  }
  return false;
}

// Applique ce que le solveur propose et rend l'équipe corrigée.
function appliquer(
  monstres: TuneMonstre[],
  axe: Axe,
  valeurs: { id: string; requis: number | null }[]
): TuneMonstre[] {
  const essai = monstres.map((m) => ({ ...m }));
  const parId = new Map(essai.map((m) => [m.id, m]));
  for (const v of valeurs) {
    const m = parId.get(v.id);
    if (m && v.requis != null) poserAxe(m, axe, v.requis);
  }
  return essai;
}

// Cas de terrain (deck Mihyang / Adriana / Sonia, lead 28 %, tous en Swift) :
// nos trajectoires doivent tomber au millième sur celles de l'outil de référence
// de la communauté — c'est ce qui a fait apparaître que le Swift manquait.
export function testSpeedTuneReference() {
  titre('Speed tuning — cas de référence (Mihyang / Adriana / Sonia)');

  // Vitesses de combat, Swift compris (voir tests/vitesse.test.ts pour le calcul).
  egal(combatSpeed(111, 228, 28, true), 387, 'Adriana : 111 base + 228 runes, lead 28 %, Swift → 387');
  egal(combatSpeed(119, 203, 28, true), 373, 'Sonia : 373 (374 si l’on oublie le Swift)');
  egal(combatSpeed(101, 205, 28, true), 349, 'Mihyang : 349 (350 sans le Swift)');

  const buff = { 5: 30, 6: 30 };
  const sim = simuler(
    [
      { id: 'adriana', combat: 387, camp: 'allie', speedMod: buff },
      { id: 'sonia', combat: 373, camp: 'allie', speedMod: buff },
      { id: 'mihyang', combat: 349, camp: 'allie', speedMod: buff },
      { id: 'adv', combat: 387, camp: 'ennemi' },
    ],
    12
  );
  const traj = (id: string) =>
    sim.lignes
      .find((l) => l.id === id)!
      .trajectoire.slice(0, 8)
      .map((v) => v.toFixed(3))
      .join(' ');

  egal(
    traj('adriana'),
    '27.090 54.180 81.270 108.360 35.217 70.434 97.524 124.614',
    'Adriana : barre identique à la référence, au millième'
  );
  egal(
    traj('sonia'),
    '26.110 52.220 78.330 104.440 138.383 33.943 60.053 86.163',
    'Sonia : barre identique à la référence'
  );
  egal(
    traj('mihyang'),
    '24.430 48.860 73.290 97.720 129.479 161.238 185.668 24.430',
    'Mihyang : barre identique à la référence'
  );
  egal(
    premiersTours(sim)
      .map((a) => `${a.id}@${a.tick}`)
      .join(' '),
    'adriana@4 sonia@5 adv@6 mihyang@7',
    "ordre des tours identique : un seul monstre par tick, l'adverse s'intercale au 6"
  );
}

export function testSpeedTuneChaine() {
  titre("Speed tuning — chaîne d'ouverture");

  const m = (id: string, combat: number, camp: 'allie' | 'ennemi'): TuneMonstre => ({ id, combat, camp });

  // Aucun adverse : rien ne peut couper le combo.
  {
    const d = diagnostiquerChaine([m('a', 200, 'allie'), m('b', 150, 'allie')]);
    ok(d.ok, 'sans adverse, la chaîne tient');
    egal(d.coupeur, null, 'aucun coupeur désigné');
    egal(vitessesRequises([m('a', 200, 'allie')]).length, 0, 'rien à corriger sans adverse');
  }

  // Eshir (base 115 rapide) s'intercale entre deux alliés → combo coupé.
  {
    const monstres = [m('rapide', 300, 'allie'), m('eshir', 250, 'ennemi'), m('lent', 180, 'allie')];
    const d = diagnostiquerChaine(monstres);
    ok(!d.ok, "un adverse plus rapide qu'un allié coupe la chaîne");
    egal(d.coupeur?.id, 'eshir', 'le coupeur est le premier adverse à agir');
    egal(d.coupes.length, 1, 'un seul allié coupé');
    egal(d.coupes[0].id, 'lent', "c'est le plus lent qui passe après");

    const req = vitessesRequises(monstres);
    egal(req.length, 1, 'une vitesse à trouver');
    egal(req[0].id, 'lent', "la correction porte sur l'allié coupé");
    ok(req[0].combatRequis != null && req[0].combatRequis > 180, 'il lui faut plus que sa vitesse actuelle');

    // La vitesse proposée répare VRAIMENT la chaîne, et un point de moins ne suffit pas.
    const avec = (v: number) => monstres.map((x) => (x.id === 'lent' ? { ...x, combat: v } : x));
    ok(diagnostiquerChaine(avec(req[0].combatRequis!)).ok, 'à la vitesse proposée, la chaîne tient');
    ok(!diagnostiquerChaine(avec(req[0].combatRequis! - 1)).ok, "un point de moins et elle est coupée : c'est bien le minimum");
  }

  // Un boost de barre d'attaque suffit parfois : la vitesse requise en tient compte.
  {
    const base = [m('rapide', 300, 'allie'), m('eshir', 250, 'ennemi'), m('lent', 180, 'allie')];
    const sansBoost = vitessesRequises(base)[0].combatRequis!;
    const boost = base.map((x) => (x.id === 'lent' ? { ...x, atbMod: { 1: 20 } } : x));
    const avecBoost = vitessesRequises(boost)[0].combatRequis!;
    ok(avecBoost < sansBoost, "un boost d'ATB au tick 1 abaisse la vitesse à trouver");
    // Assez de boost et il n'y a plus rien à corriger du tout.
    const gros = base.map((x) => (x.id === 'lent' ? { ...x, atbMod: { 1: 30 } } : x));
    ok(diagnostiquerChaine(gros).ok, 'un boost suffisant répare la chaîne sans toucher aux vitesses');
  }

  // Un seul monstre agit par tick : cinq alliés ne peuvent pas tous passer
  // avant un adverse qui agit au tick 3, même à vitesse maximale.
  {
    const monstres: TuneMonstre[] = [
      m('e', COMBAT_MAX, 'ennemi'),
      ...['a1', 'a2', 'a3', 'a4', 'a5'].map((id) => m(id, 100, 'allie')),
    ];
    const req = vitessesRequises(monstres);
    ok(
      req.some((r) => r.combatRequis === null),
      "trop d'alliés à caser avant l'adverse → au moins un cas déclaré insoluble"
    );
  }

  // Compétences déclenchées par le TOUR : un allié qui remplit la barre de son
  // camp accélère les siens à partir du tick où il joue.
  {
    const sans = premiersTours(simuler([m('boosteur', 300, 'allie'), m('lent', 150, 'allie')]));
    const avec = premiersTours(
      simuler([{ ...m('boosteur', 300, 'allie'), sort: { atbEquipe: 40 } }, m('lent', 150, 'allie')])
    );
    const tickDe = (pt: ReturnType<typeof premiersTours>, id: string) => pt.find((a) => a.id === id)!.tick;
    egal(tickDe(avec, 'boosteur'), tickDe(sans, 'boosteur'), 'le lanceur joue au même tick');
    ok(tickDe(avec, 'lent') < tickDe(sans, 'lent'), 'son allié joue plus tôt grâce au boost de barre');
  }

  // Le boost ne franchit pas les CAMPS : un adverse qui remplit la barre des
  // siens ne remplit pas la nôtre.
  //
  // ⚠️ Ce qu'on vérifie ici est bien la BARRE, pas le tick d'action : la règle
  // « un seul monstre par tick » fait qu'un adverse qui joue plus souvent occupe
  // d'autres ticks, ce qui peut décaler notre tour dans un sens comme dans
  // l'autre — sans que sa compétence ne nous ait jamais touchés.
  {
    const barre = (skill?: number) =>
      simuler([{ ...m('eshir', 300, 'ennemi'), sort: { atbEquipe: skill } }, m('nous', 150, 'allie')]).lignes.find(
        (l) => l.id === 'nous'
      )!.trajectoire;
    const sans = barre();
    const avec = barre(40);
    egal(
      avec.slice(0, 6).map((v) => v.toFixed(2)).join(' '),
      sans.slice(0, 6).map((v) => v.toFixed(2)).join(' '),
      "le boost d'un adverse ne remplit pas la barre de notre camp"
    );
  }

  // Buff de vitesse de compétence : à partir du tick SUIVANT le tour du lanceur.
  {
    const sans = simuler([m('buffeur', 300, 'allie'), m('lent', 150, 'allie')]);
    const avec = simuler([{ ...m('buffeur', 300, 'allie'), sort: { buffEquipe: 30 } }, m('lent', 150, 'allie')]);
    const traj = (sim: Simulation, id: string) => sim.lignes.find((l) => l.id === id)!.trajectoire;
    const tourBuffeur = premiersTours(sans).find((a) => a.id === 'buffeur')!.tick;
    egal(
      traj(avec, 'lent')[tourBuffeur - 1].toFixed(2),
      traj(sans, 'lent')[tourBuffeur - 1].toFixed(2),
      'au tick du lanceur, rien ne change encore (le gain est déjà acquis)'
    );
    ok(
      traj(avec, 'lent')[tourBuffeur] > traj(sans, 'lent')[tourBuffeur],
      'dès le tick suivant, son allié monte plus vite'
    );
  }

  // Un adverse qui remplit la barre des siens est pris en compte par le
  // solveur : la vitesse à trouver n'est pas la même sans lui.
  {
    const base = [m('a1', 260, 'allie'), m('a2', 170, 'allie'), m('eshir', 250, 'ennemi')];
    const avecSkill = base.map((x) => (x.id === 'a1' ? { ...x, sort: { atbEquipe: 35 } } : x));
    const sans = vitessesRequises(base);
    const avec = vitessesRequises(avecSkill);
    ok(sans.length > 0, 'sans compétence, un allié est coupé');
    // ⚠️ **Le coût se lit sur l'ÉQUIPE, pas sur un monstre.** La compétence peut
    // déplacer la correction d'un allié à l'autre : ici, accélérer le PORTEUR du
    // boost de 26 points revient moins cher que d'en trouver 80 sur celui qu'il
    // pousse. Comparer « la vitesse du premier de la liste » ne veut donc plus
    // rien dire — c'est le total des points à trouver qui doit baisser.
    const cout = (rs: VitesseRequise[]) =>
      rs.reduce((t, r) => t + ((r.combatRequis ?? r.combatActuel) - r.combatActuel), 0);
    ok(
      avec.length === 0 || cout(avec) < cout(sans),
      `la compétence d'un allié abaisse le total à trouver (${cout(avec)} contre ${cout(sans)})`
    );
  }

  // L'AUTRE levier : l'artéfact « Effet aug. VIT », qui amplifie le buff de
  // vitesse reçu. Sans buff, il n'y a rien à en attendre.
  {
    const sansBuff = [m('a1', 260, 'allie'), m('a2', 170, 'allie'), m('eshir', 250, 'ennemi')];
    egal(
      artefactsRequis(sansBuff).every((r) => r.artefactRequis === null),
      true,
      "sans buff de vitesse, l'artéfact ne peut rien : aucune valeur proposée"
    );

    // Un allié rapide qui pose un buff de vitesse sur son camp, un allié lent
    // coupé de peu : l'artéfact qui amplifie ce buff peut suffire à le sauver.
    const avecBuff = [
      { ...m('a1', 250, 'allie'), sort: { buffEquipe: 30 } },
      m('a2', 105, 'allie'),
      m('eshir', 130, 'ennemi'),
    ];
    const arte = artefactsRequis(avecBuff).find((r) => r.artefactRequis != null);
    ok(!!arte, 'avec un buff de vitesse, un artéfact suffisant est proposé');
    if (arte) {
      const avec = (v: number) =>
        avecBuff.map((x) => (x.id === arte.id ? { ...x, artefactBuff: v } : x));
      ok(diagnostiquerChaine(avec(arte.artefactRequis!)).ok, "à l'artéfact proposé, la chaîne tient");
      ok(
        !diagnostiquerChaine(avec(arte.artefactRequis! - 1)).ok,
        "un point d'artéfact de moins et elle est coupée : c'est bien le minimum"
      );
    }

    // ⚠️⚠️ **SUR L'AXE ARTÉFACT, CELUI QUI OUVRE EST POUSSABLE.** « Le premier ne
    // bouge pas » vaut pour la VITESSE — il porte le meilleur Swift du compte —
    // et le code l'excluait des DEUX axes. Un artéfact, lui, se change : sur
    // 1 283 plateaux, 291 étaient rendus « hors de portée » alors qu'un artéfact
    // sur l'ouvreur les sauvait.
    {
      const buff: Record<number, number> = {};
      for (let t = 1; t <= 12; t++) buff[t] = 30;
      const plateau: TuneMonstre[] = [
        { id: 'a1', combat: 150, camp: 'allie', speedMod: buff },
        { id: 'a2', combat: 139, camp: 'allie', speedMod: buff },
        { id: 'adv', combat: 195, camp: 'ennemi' },
      ];
      ok(!diagnostiquerChaine(plateau).ok, "au départ, l'adverse coupe toute l'équipe");
      const r = artefactsRequis(plateau);
      const parId = new Map(r.map((x) => [x.id, x.artefactRequis]));
      // Avant : `a1` n'était même pas listé et `a2` sortait `null` — « hors de
      // portée » sur une équipe que 4 points d'artéfact sur l'ouvreur débloquent.
      egal(parId.get('a1'), 4, "un artéfact est proposé à CELUI QUI OUVRE");
      egal(parId.get('a2'), 37, "et au second, que l'ouvreur seul ne sauvait pas");
      const corrige = plateau.map((m) => {
        const v = parId.get(m.id);
        return v != null ? { ...m, artefactBuff: v } : m;
      });
      ok(diagnostiquerChaine(corrige).ok, 'aux artéfacts proposés, la chaîne tient');
      // ⚠️ **Le minimum se lit sur la CONTRAINTE COMPLÈTE**, pas sur la seule
      // chaîne : à 3 d'artéfact, tout le monde passe encore avant l'adverse,
      // mais le second DOUBLE l'ouvreur — les monstres qu'il booste joueraient
      // avant le boost. C'est ce que le solveur refuse, et c'est ce qui fait de
      // 4 le vrai minimum.
      const moins = corrige.map((m) => (m.id === 'a1' ? { ...m, artefactBuff: 3 } : m));
      egal(
        ordreAlliesRef(moins)[0],
        'a2',
        "un point de moins sur l'ouvreur et son second le double : 4 est bien le minimum"
      );
    }

    // ⚠️⚠️ **LE PLAFOND DE 60 BORNE L'ARTÉFACT, PAS LA SOMME.** `artefactBuff`
    // porte l'artéfact ET l'amplification de camp (Miriam +35 %), et seul le
    // premier se choisit. Borner la somme à 60 laissait 25 points d'artéfact à un
    // monstre amplifié : au-delà, l'outil répondait « hors de portée » sur des
    // équipes que 29 points d'artéfact — la moitié de ce qu'on peut équiper —
    // suffisent à régler. 271 plateaux sur 568 (47,7 %) étaient concernés.
    {
      const buff: Record<number, number> = {};
      for (let t = 1; t <= 12; t++) buff[t] = 30;
      const avecMiriam = (arte: number): TuneMonstre[] => [
        { id: 'a1', combat: 150, camp: 'allie', speedMod: buff, artefactBuff: 35, ampliBuff: 35 },
        { id: 'a2', combat: 120, camp: 'allie', speedMod: buff, artefactBuff: arte, ampliBuff: 35 },
        { id: 'adv', combat: 178, camp: 'ennemi' },
      ];
      const plateau = avecMiriam(35); // 0 d'artéfact porté, 35 d'amplification
      ok(!diagnostiquerChaine(plateau).ok, "au départ, l'adverse coupe l'équipe");
      const r = artefactsRequis(plateau).find((x) => x.id === 'a2');
      egal(r?.artefactRequis, 64, 'la valeur proposée dépasse 60 — 35 d’ampli + 29 d’artéfact porté');
      ok(
        (r?.artefactRequis ?? 0) - (r?.artefactActuel ?? 0) <= ARTE_MAX,
        "et l'artéfact demandé au joueur (29) reste sous ce qu'il peut équiper"
      );
      ok(diagnostiquerChaine(avecMiriam(64)).ok, "à la valeur proposée, la chaîne tient");
      ok(!diagnostiquerChaine(avecMiriam(63)).ok, "un point de moins et elle est coupée : c'est le minimum");
    }
  }

  // ⚠️ CIBLES. Breeze (Kroa) remplit la barre d'UN allié — celui qui l'a la plus
  // basse — pas de toute l'équipe. Confondre les deux triplait son effet.
  {
    const sim = simuler([
      { ...m('kroa', 300, 'allie'), sort: { atbAllie: 30 } },
      m('rapide', 250, 'allie'),
      m('lent', 120, 'allie'),
    ]);
    const t = premiersTours(sim);
    const sans = premiersTours(simuler([m('kroa', 300, 'allie'), m('rapide', 250, 'allie'), m('lent', 120, 'allie')]));
    const tickDe = (pt: typeof t, id: string) => pt.find((a) => a.id === id)!.tick;
    ok(tickDe(t, 'lent') < tickDe(sans, 'lent'), "le boost va à l'allié dont la barre est la plus basse");
    egal(tickDe(t, 'rapide'), tickDe(sans, 'rapide'), "il ne va PAS à toute l'équipe");
  }

  // ⚠️ Une cible DÉSIGNÉE l'emporte sur la barre la plus basse : certains sorts
  // laissent le joueur viser (« the target ally », S3 de Sapsaree).
  {
    const equipe = (cible?: string) => [
      { ...m('lanceur', 300, 'allie'), sort: { atbAllie: 40, ciblesAllie: cible ? [cible] : undefined } },
      m('bas', 100, 'allie'),
      m('haut', 240, 'allie'),
    ];
    const gainDe = (sim: Simulation, id: string) => Object.values(sim.lignes.find((l) => l.id === id)!.effetAtb);
    const defaut = simuler(equipe(), 12);
    egal(gainDe(defaut, 'bas')[0], 40, 'sans cible désignée, la barre la plus basse reçoit');
    egal(gainDe(defaut, 'haut').length, 0, "et l'autre ne reçoit rien");

    const visee = simuler(equipe('haut'), 12);
    egal(gainDe(visee, 'haut')[0], 40, "la cible désignée reçoit, même si sa barre n'est pas la plus basse");
    egal(gainDe(visee, 'bas').length, 0, 'et la plus basse ne reçoit plus rien');
  }

  // ⚠️ SE VISER SOI-MÊME. Le jeu autorise un sort « sur un allié » à prendre son
  // lanceur pour cible, et c'est le geste recherché quand il porte un buff de
  // vitesse (Rabbit's Agility). Le lanceur était exclu de la liste des cibles.
  {
    const equipe = (cible?: string) => [
      { ...m('lanceur', 300, 'allie'), sort: { atbAllie: 40, ciblesAllie: cible ? [cible] : undefined } },
      m('bas', 100, 'allie'),
    ];
    const gainDe = (sim: Simulation, id: string) => Object.values(sim.lignes.find((l) => l.id === id)!.effetAtb);
    const soi = simuler(equipe('lanceur'), 12);
    egal(gainDe(soi, 'lanceur')[0], 40, 'le lanceur peut se désigner lui-même');
    egal(gainDe(soi, 'bas').length, 0, "et l'allié à la barre basse ne reçoit alors rien");

    // ⚠️ Mais JAMAIS par défaut : sa barre vient de retomber à 0, il serait
    // systématiquement « celui qui l'a la plus basse » et se boosterait seul.
    const defaut = simuler(equipe(), 12);
    egal(gainDe(defaut, 'lanceur').length, 0, "sans désignation, le lanceur ne se vise pas lui-même");
  }

  // ⚠️ BUFF DE VITESSE SUR L'ALLIÉ VISÉ. Rabbit's Agility remplit une barre ET
  // donne +30 % de vitesse. Le buff était jeté : la cible allait moins vite que
  // dans le jeu, donc tous ses tours suivants tombaient trop tard.
  {
    const toursDe = (sim: Simulation, id: string) =>
      sim.actions.filter((a) => a.id === id).map((a) => a.tick);

    // ⚠️ Testé SANS remplissage de barre. Avec `atbAllie: 100`, le lanceur
    // relance chaque tour et remet la cible à 100 % : ce sont ses remplissages
    // qui fixent les tours de la cible, et le buff n'y change plus rien — le
    // test passait au vert quoi qu'on code.
    const equipe = (sort?: EffetSort) => [
      { ...m('lanceur', 300, 'allie'), sort },
      m('cible', 150, 'allie'),
    ];
    const sans = simuler(equipe(), 40);
    const avec = simuler(equipe({ buffAllie: 30, ciblesAllie: ['cible'] }), 40);
    ok(
      toursDe(avec, 'cible')[1] < toursDe(sans, 'cible')[1],
      "buffée, la cible revient plus tôt à son tour suivant"
    );
    // Et le buff va bien à la CIBLE, pas au lanceur qui le donne.
    // ⚠️ Se lit sur `effetSpeed`, PAS en comparant les tours du lanceur : la
    // simulation n'accorde qu'une action par tick, donc une cible devenue plus
    // rapide lui dispute des ticks et décale les siens pour de bon. Ce décalage
    // est correct — le confondre avec « il a hérité du buff » ferait échouer un
    // code juste.
    const ligne = (sim: Simulation, id: string) => sim.lignes.find((l) => l.id === id)!;
    ok(Object.keys(ligne(avec, 'cible').effetSpeed).length > 0, 'le buff est posé sur la cible');
    egal(
      Object.keys(ligne(avec, 'lanceur').effetSpeed).length,
      0,
      "le lanceur n'hérite pas du buff qu'il donne"
    );
  }

  // ⚠️ La barre et le buff d'un MÊME sort partent sur la MÊME cible — les
  // résoudre séparément aurait rempli la barre de l'un et buffé l'autre.
  {
    const sim = simuler(
      [
        { ...m('lanceur', 300, 'allie'), sort: { atbAllie: 40, buffAllie: 30, ciblesAllie: ['haut'] } },
        m('bas', 100, 'allie'),
        m('haut', 240, 'allie'),
      ],
      12
    );
    const ligne = (id: string) => sim.lignes.find((l) => l.id === id)!;
    ok(Object.keys(ligne('haut').effetAtb).length > 0, 'la cible désignée reçoit la barre');
    ok(Object.keys(ligne('haut').effetSpeed).length > 0, 'et le buff de vitesse');
    ok(Object.keys(ligne('bas').effetAtb).length === 0, "la barre la plus basse ne reçoit ni l'un");
    ok(Object.keys(ligne('bas').effetSpeed).length === 0, "ni l'autre");
  }

  // Vider la barre de l'adverse est l'autre façon de passer devant lui.
  {
    // ⚠️ Il faut jouer AVANT lui pour lui retirer quoi que ce soit : un retrait
    // posé après son tour ne change évidemment rien à ce tour-là.
    const sans = premiersTours(simuler([m('moi', 300, 'allie'), m('e', 200, 'ennemi')]));
    const avec = premiersTours(
      simuler([{ ...m('moi', 300, 'allie'), sort: { atbEnnemi: 50 } }, m('e', 200, 'ennemi')])
    );
    const tickDe = (pt: typeof sans, id: string) => pt.find((a) => a.id === id)?.tick ?? null;
    ok(
      tickDe(avec, 'e')! > tickDe(sans, 'e')!,
      "un retrait de barre repousse le tour de l'adverse visé"
    );
  }

  // Ralentir l'adverse : sa vitesse baisse à partir du tick suivant.
  {
    const sans = premiersTours(simuler([m('moi', 300, 'allie'), m('e', 150, 'ennemi')]));
    const avec = premiersTours(
      simuler([{ ...m('moi', 300, 'allie'), sort: { ralenti: 30 } }, m('e', 150, 'ennemi')])
    );
    const tickDe = (pt: typeof sans, id: string) => pt.find((a) => a.id === id)!.tick;
    ok(tickDe(avec, 'e') > tickDe(sans, 'e'), "un ralenti repousse le tour de l'adverse");
  }

  // Buff et ralenti de COMPÉTENCES se compensent (ils ne s'empilent pas chacun
  // de leur côté) : +30 posé sur une cible ralentie de 30 la ramène à sa base.
  {
    const gainDe = (ms: TuneMonstre[]) => {
      const l = simuler(ms, 6).lignes.find((x) => x.id === 'cible')!;
      return l.trajectoire[3] - l.trajectoire[2];
    };
    const seul = gainDe([{ id: 'cible', combat: 200, camp: 'allie' }]);
    const buffEtRalenti = gainDe([
      { id: 'cible', combat: 200, camp: 'allie' },
      { id: 'buffeur', combat: COMBAT_MAX, camp: 'allie', sort: { buffEquipe: 30 } },
      { id: 'ralentisseur', combat: COMBAT_MAX, camp: 'ennemi', sort: { ralenti: 30, ralentiTous: true } },
    ]);
    egal(
      buffEtRalenti.toFixed(3),
      seul.toFixed(3),
      'un buff +30 sur une cible ralentie de 30 la ramène à sa vitesse de base'
    );
  }

  // ⚠️ LA GRILLE REMPLACE, elle n'ajoute pas. C'est ce qui permet d'écarter un
  // effet aléatoire (réduction d'ATB à 70 % de chances) dont un tune ne doit pas
  // dépendre : on pose 0 dans la case et le sort ne compte plus.
  {
    const scenario = (atbMod?: ModParTick) => [
      { id: 'moi', combat: 300, camp: 'allie' as const, sort: { atbEnnemi: 50 } },
      { id: 'e', combat: 200, camp: 'ennemi' as const, atbMod },
    ];
    const avecSort = simuler(scenario(), 10).lignes.find((l) => l.id === 'e')!;
    const tickDuSort = Object.keys(avecSort.effetAtb).map(Number)[0];
    egal(avecSort.effetAtb[tickDuSort], -50, "le sort retire bien 50 % à l'adverse");

    const annule = simuler(scenario({ [tickDuSort]: 0 }), 10).lignes.find((l) => l.id === 'e')!;
    egal(annule.effetAtb[tickDuSort] ?? 0, 0, '0 dans la case ANNULE le retrait du sort');
    const sansSort = simuler([{ id: 'e', combat: 200, camp: 'ennemi' }], 10).lignes[0];
    egal(
      annule.trajectoire.slice(0, 8).map((v) => v.toFixed(3)).join(),
      sansSort.trajectoire.slice(0, 8).map((v) => v.toFixed(3)).join(),
      'annulé, tout se passe comme si le sort n’existait pas'
    );

    const remplace = simuler(scenario({ [tickDuSort]: -20 }), 10).lignes.find((l) => l.id === 'e')!;
    egal(remplace.effetAtb[tickDuSort], -20, 'une valeur saisie REMPLACE celle du sort (−20 au lieu de −50)');
  }

  // Même règle sur la vitesse : la case remplace ce que le sort donne.
  {
    const base = [
      { id: 'buffeur', combat: COMBAT_MAX, camp: 'allie' as const, sort: { buffEquipe: 30 } },
      { id: 'moi', combat: 200, camp: 'allie' as const },
    ];
    const avec = simuler(base, 6).lignes.find((l) => l.id === 'moi')!;
    egal(avec.effetSpeed[3], 30, 'le buff du sort court sur les ticks suivants');
    const sans = simuler(
      [base[0], { ...base[1], speedMod: { 3: 0 } }],
      6
    ).lignes.find((l) => l.id === 'moi')!;
    egal(sans.effetSpeed[3] ?? 0, 0, '0 dans la case annule le buff pour ce tick-là');
  }

  // ⚠️ RECHARGEMENT : un sort à 3 tours ne repart qu'au 4ᵉ tour du lanceur.
  // Sans ça, la simulation relançait le S3 à chaque tour et l'équipe montait
  // bien plus vite qu'en jeu.
  {
    const sansCd = simuler([{ id: 'b', combat: 300, camp: 'allie', sort: { atbEquipe: 30 } }], 40);
    const avecCd = simuler(
      [{ id: 'b', combat: 300, camp: 'allie', sort: { atbEquipe: 30, cooldown: 3 } }],
      40
    );
    const ticksDeSort = (sim: Simulation) =>
      Object.keys(sim.lignes[0].effetAtb)
        .map(Number)
        .sort((x, y) => x - y);
    ok(ticksDeSort(sansCd).length > ticksDeSort(avecCd).length, 'un rechargement espace les lancers');

    // Un tour sur trois, précisément : les tours 1, 4, 7… du LANCEUR.
    // ⚠️ Les ticks se lisent dans la simulation AVEC rechargement : sans lui, le
    // monstre se boostant lui-même joue plus souvent, ses tours ne tombent donc
    // pas aux mêmes ticks — comparer d'une simulation à l'autre n'aurait aucun
    // sens.
    const tours = avecCd.actions.map((a) => a.tick);
    const lances = ticksDeSort(avecCd);
    egal(lances[0], tours[0], 'le premier tour lance le sort');
    egal(lances[1], tours[3], 'le suivant tombe au 4ᵉ tour du lanceur (3 tours de rechargement)');
    egal(lances[2], tours[6], 'puis au 7ᵉ');
  }

  // Un sort sans rechargement repart à chaque tour.
  {
    const sim = simuler([{ id: 'b', combat: 300, camp: 'allie', sort: { atbEquipe: 10 } }], 20);
    egal(
      Object.keys(sim.lignes[0].effetAtb).length,
      sim.actions.length,
      'sans rechargement, le sort part à chacun de ses tours'
    );
  }

  // ⚠️ TOUR SUPPLÉMENTAIRE (Kroa : Owl's Hoot buffe toute l'équipe et lui rend
  // son tour). Il tombe AU MÊME TICK : aucune horloge ne tourne entre les deux.
  {
    const kroa = { ...m('kroa', 300, 'allie'), rejoue: true, sort: { buffEquipe: 30 } };
    const sim = simuler([kroa, m('autre', 150, 'allie')]);
    const aTick = sim.actions.filter((a) => a.id === 'kroa' && a.tick === sim.actions[0].tick);
    egal(aTick.length, 2, 'elle joue deux fois au même tick');
    egal(aTick[1].rejoue, true, 'le second tour est marqué comme rendu par la compétence');
    egal(
      premiersTours(sim).filter((a) => a.id === 'kroa').length,
      1,
      "le tour supplémentaire n'ajoute pas un PREMIER tour de plus"
    );
    // Les autres ne gagnent rien pendant ce tour : aucune horloge n'a tourné.
    const sans = simuler([{ ...kroa, rejoue: false }, m('autre', 150, 'allie')]);
    const traj = (x: Simulation) => x.lignes.find((l) => l.id === 'autre')!.trajectoire.slice(0, 8).join();
    egal(traj(sim), traj(sans), 'la barre des autres est identique, avec ou sans son tour rendu');
  }

  // Le SECOND tour lance une autre compétence, quand on la lui a désignée.
  {
    const base = [{ ...m('kroa', 300, 'allie'), rejoue: true }, m('lent', 150, 'allie')];
    const avecSecond = [{ ...base[0], sort2: { atbEquipe: 40 } }, base[1]];
    const tickDe = (ms: TuneMonstre[]) => premiersTours(simuler(ms)).find((a) => a.id === 'lent')!.tick;
    ok(tickDe(avecSecond) < tickDe(base), 'le boost de son second tour profite bien à son camp');
  }

  // TEST DIFFÉRENTIEL (algo-verify) : le solveur est le VÉRIFICATEUR RETOURNÉ —
  // on ne compare donc pas à un miroir de sa stratégie (l'ancienne référence en
  // était un, et validait son angle mort), on contrôle TROIS propriétés, sur des
  // scénarios aléatoires à seed fixe :
  //   P1 JUSTESSE     — ce qu'il propose, appliqué, fait tenir le tune (tous les
  //                     alliés avant l'adverse) SANS changer leur ordre de jeu ;
  //   P2 MINIMALITÉ   — un seul point de moins sur n'importe laquelle des
  //                     valeurs proposées et le tune ne tient plus ;
  //   P3 COMPLÉTUDE   — « hors de portée » n'est prononcé que si le balayage
  //                     exhaustif des affectations allié -> tick, à ordre
  //                     constant, n'en trouve pas non plus.
  {
    let justesse = 0;
    let minimalite = 0;
    let complets = 0;
    let solubles = 0;
    let horsPortee = 0;
    const scenarios = 40;
    for (let s = 0; s < scenarios; s++) {
      const rng = mulberry32(7000 + s * 97);
      const nbAllies = 2 + Math.floor(rng() * 3);
      const nbEnnemis = 1 + Math.floor(rng() * 2);
      const monstres: TuneMonstre[] = [];
      const tirer = (camp: 'allie' | 'ennemi', i: number): TuneMonstre => {
        const combat = 80 + Math.floor(rng() * 320);
        const mm: TuneMonstre = { id: `${camp}${i}`, combat, camp };
        if (rng() < 0.3) mm.atbMod = { [1 + Math.floor(rng() * 4)]: Math.floor(rng() * 60) };
        if (rng() < 0.3) mm.speedMod = { [1 + Math.floor(rng() * 4)]: 30 };
        // Compétences déclenchées par le tour (boost de barre / buff de vitesse
        // sur tout le camp) : c'est exactement ce que le solveur doit suivre.
        if (rng() < 0.35) mm.sort = { atbEquipe: 10 + Math.floor(rng() * 40) };
        if (rng() < 0.25) mm.sort = { ...(mm.sort ?? {}), buffEquipe: 30 };
        return mm;
      };
      for (let i = 0; i < nbAllies; i++) monstres.push(tirer('allie', i));
      for (let i = 0; i < nbEnnemis; i++) monstres.push(tirer('ennemi', i));
      if (diagnostiquerChaine(monstres).ok) continue;

      const ordre = ordreAlliesRef(monstres);
      const req = vitessesRequises(monstres).map((r) => ({ id: r.id, requis: r.combatRequis }));
      const bloque = req.some((r) => r.requis === null);

      if (bloque) {
        horsPortee++;
        // P3 : personne d'autre ne fait mieux.
        if (!solutionExisteRef(monstres, 'combat')) complets++;
        else ok(false, `scénario ${s} : « hors de portée » alors qu'une solution existe`);
        continue;
      }
      solubles++;

      // P1 : la proposition tient.
      const corrige = appliquer(monstres, 'combat', req);
      if (tuneTient(corrige, ordre)) justesse++;
      else ok(false, `scénario ${s} : la proposition ${JSON.stringify(req)} ne fait pas tenir le tune`);

      // P2 : chaque valeur proposée est la plus petite qui tienne.
      let serre = true;
      for (const r of req) {
        if (r.requis == null) continue;
        const moins = appliquer(monstres, 'combat', [
          ...req.filter((x) => x.id !== r.id),
          { id: r.id, requis: r.requis - 1 },
        ]);
        if (tuneTient(moins, ordre)) {
          serre = false;
          ok(false, `scénario ${s} : ${r.id} tient encore à ${r.requis - 1}, ${r.requis} est de trop`);
        }
      }
      if (serre) minimalite++;
    }
    ok(
      justesse > 0 && justesse === solubles,
      `P1 — la proposition fait tenir le tune sans que personne ne double le premier (${justesse} scénarios)`
    );
    ok(
      minimalite === solubles,
      `P2 — aucune valeur proposée n'est surévaluée d'un seul point (${minimalite} scénarios)`
    );
    ok(
      complets === horsPortee,
      `P3 — « hors de portée » confirmé par le balayage exhaustif à ordre constant (${horsPortee} scénarios)`
    );
  }

  // ⚠️⚠️ **LES MÊMES TROIS PROPRIÉTÉS SUR L'AXE ARTÉFACT.** Elles n'y étaient pas,
  // et c'est ce qui a laissé passer deux défauts d'un coup : l'ouvreur exclu de
  // la recherche, et un plafond qui bornait l'amplification de camp au lieu du
  // seul artéfact. Les deux ne rendaient QUE des « hors de portée » — un axe qui
  // ne proposait rien avait l'air de ne rien casser.
  //
  // ⚠️ **À DEUX ALLIÉS**, là où la référence est EXHAUSTIVE (tous les couples de
  // valeurs, un par un) : elle a valeur de preuve. Au-delà, elle ne saurait
  // qu'essayer « tout le monde au maximum » — un contrôle qui ne dénoncerait rien.
  {
    let justesse = 0;
    let minimalite = 0;
    let complets = 0;
    let solubles = 0;
    let horsPortee = 0;
    let joues = 0;
    const scenarios = 200;
    for (let s = 0; s < scenarios; s++) {
      const rng = mulberry32(31000 + s * 131);
      // Un buff de vitesse court sur le camp allié — sans lui, l'artéfact
      // n'amplifie rien et l'axe n'a rien à proposer.
      const buff: ModParTick = {};
      for (let t = 1; t <= 12; t++) buff[t] = 30;
      // Une fois sur deux, un Miriam sur le camp : c'est le cas où le plafond
      // doit s'ouvrir (60 d'artéfact PLUS l'amplification).
      const ampli = rng() < 0.5 ? 35 : 0;
      const allie = (i: number): TuneMonstre => ({
        id: `allie${i}`,
        combat: 110 + Math.floor(rng() * 200),
        camp: 'allie',
        speedMod: buff,
        artefactBuff: ampli,
        ampliBuff: ampli,
      });
      const allies = [allie(0), allie(1)];
      // ⚠️ **L'ADVERSE SE TIRE PAR RAPPORT AUX ALLIÉS**, pas indépendamment. Tiré
      // dans le vide, il est presque toujours hors de portée ou déjà battu : le
      // tirage produisait des plateaux sans intérêt, et le bloc passait ENCORE
      // en remettant les deux défauts qu'il est censé dénoncer. La zone qui
      // discrimine est étroite — l'adverse un peu plus rapide que le plus lent
      // des alliés, là où quelques points d'artéfact font la bascule.
      const lent = Math.min(...allies.map((m) => m.combat));
      const monstres: TuneMonstre[] = [
        ...allies,
        { id: 'ennemi0', combat: Math.round(lent * (1.05 + rng() * 0.45)), camp: 'ennemi' },
      ];
      if (diagnostiquerChaine(monstres).ok) continue;
      joues++;

      const ordre = ordreAlliesRef(monstres);
      const req = artefactsRequis(monstres).map((r) => ({ id: r.id, requis: r.artefactRequis }));
      const bloque = req.length === 0 || req.some((r) => r.requis === null);

      if (bloque) {
        horsPortee++;
        if (!solutionExisteRef(monstres, 'artefactBuff')) complets++;
        else ok(false, `scénario artéfact ${s} : « hors de portée » alors qu'une solution existe`);
        continue;
      }
      solubles++;

      const corrige = appliquer(monstres, 'artefactBuff', req);
      if (tuneTient(corrige, ordre)) justesse++;
      else ok(false, `scénario artéfact ${s} : ${JSON.stringify(req)} ne fait pas tenir le tune`);

      let serre = true;
      for (const r of req) {
        if (r.requis == null) continue;
        const moins = appliquer(monstres, 'artefactBuff', [
          ...req.filter((x) => x.id !== r.id),
          { id: r.id, requis: r.requis - 1 },
        ]);
        if (tuneTient(moins, ordre)) {
          serre = false;
          ok(false, `scénario artéfact ${s} : ${r.id} tient encore à ${r.requis - 1}`);
        }
      }
      if (serre) minimalite++;
    }
    ok(joues > 0, `${joues} plateaux coupés tirés sur l'axe artéfact`);
    ok(
      justesse === solubles,
      `P1 artéfact — l'artéfact proposé fait tenir le tune (${justesse} scénarios)`
    );
    ok(
      minimalite === solubles,
      `P2 artéfact — aucune valeur proposée n'est surévaluée d'un point (${minimalite} scénarios)`
    );
    ok(
      complets === horsPortee,
      `P3 artéfact — « hors de portée » confirmé par le balayage EXHAUSTIF des couples (${horsPortee} scénarios)`
    );
  }

  // ⚠️ **LE SOLVEUR EST FIGÉ À TROIS ALLIÉS.** Ce cas-là est validé : la méthode
  // à la main et le solveur tombent d'accord (P4), et ces cinq compos en
  // rendent les chiffres EXACTS. Toute évolution qui les déplace doit échouer
  // ici et être justifiée — c'est le contrat, pas une simple photo.
  {
    const b = (id: string, combat: number, camp: 'allie' | 'ennemi', sort?: EffetSort): TuneMonstre => ({
      id,
      combat,
      camp,
      ...(sort ? { sort } : {}),
    });
    const figes: [string, TuneMonstre[], Record<string, number | null>][] = [
      [
        'booster + 2, adverse rapide',
        [
          b('booster', 300, 'allie', { atbEquipe: 30 }),
          b('a2', 220, 'allie'),
          b('a3', 150, 'allie'),
          b('e1', 240, 'ennemi'),
          b('e2', 200, 'ennemi'),
        ],
        { a3: 179 },
      ],
      [
        'booster + 2, un seul adverse',
        [
          b('booster', 280, 'allie', { atbEquipe: 40 }),
          b('a2', 200, 'allie'),
          b('a3', 120, 'allie'),
          b('e1', 230, 'ennemi'),
        ],
        { a3: 159 },
      ],
      [
        // Les trois finissent à la même vitesse : ils sont prêts au même tick et
        // FONT LA QUEUE, un par tick, devant un adverse de même vitesse.
        'sans boost, le dernier fait la queue',
        [
          b('a1', 260, 'allie'),
          b('a2', 170, 'allie'),
          b('a3', 165, 'allie'),
          b('e1', 250, 'ennemi'),
        ],
        { a2: 250, a3: 250 },
      ],
      [
        'buff de vitesse d’équipe',
        [
          b('a1', 270, 'allie', { buffEquipe: 30 }),
          b('a2', 210, 'allie'),
          b('a3', 140, 'allie'),
          b('e1', 245, 'ennemi'),
        ],
        { a2: 235, a3: 228 },
      ],
      [
        // Le premier joue APRÈS l'adverse et sa vitesse est intouchable : il n'y
        // a rien à proposer à personne, et le dire est la seule réponse juste.
        'premier trop lent : rien à faire',
        [
          b('a1', 150, 'allie'),
          b('a2', 140, 'allie'),
          b('a3', 130, 'allie'),
          b('e1', 400, 'ennemi'),
        ],
        { a1: null, a2: null, a3: null },
      ],
    ];

    for (const [nom, equipe, attendu] of figes) {
      const obtenu = Object.fromEntries(
        vitessesRequises(equipe).map((r) => [r.id, r.combatRequis])
      );
      egal(JSON.stringify(obtenu), JSON.stringify(attendu), `figé — ${nom}`);
      // ⚠️ Et le chiffre figé DOIT marcher : un contrat qui n'est plus qu'une
      // photo ne protège de rien.
      if (Object.values(attendu).every((v) => v !== null)) {
        const corrige = equipe.map((m) =>
          attendu[m.id] != null ? { ...m, combat: attendu[m.id]! } : m
        );
        ok(diagnostiquerChaine(corrige).ok, `figé — ${nom} : appliqué, le tune tient`);
      }
    }
  }

  // P4 — LA MÉTHODE À LA MAIN (algo-verify). La meilleure référence de contrôle
  // n'est pas une variante du code : c'est la façon dont un joueur règle un tune
  // à la main, décrite telle quelle et rejouée par BALAYAGE LINÉAIRE.
  //
  //   1. la vitesse du 1er est une donnée (le meilleur Swift du compte) ;
  //   2. les intermédiaires ne sont pas le point limitant : on les « colle »
  //      devant, chacun à la plus grande vitesse qui ne double pas celui d'avant ;
  //   3. on cherche alors à quelle vitesse le DERNIER doit être pour que la
  //      chaîne tienne — c'est lui qui décide ;
  //   4. on redescend les intermédiaires au minimum, du dernier vers l'avant : un
  //      seul monstre joue par tick, il suffit que chacun soit entre celui qui le
  //      précède et celui qui le suit.
  //
  // ⚠️ Vérifié à TROIS **et à QUATRE** alliés : à trois, il n'y a qu'un
  // intermédiaire à recaser et la méthode ne peut pas se tromper d'ordre ; à
  // quatre, il y en a deux, et c'est là que le solveur pourrait diverger.
  {
    const aLaMain = (monstres: TuneMonstre[], ordre: string[]): number | null => {
      const p1 = ordre[0];
      const dernier = ordre[ordre.length - 1];
      const vitesse = (ms: TuneMonstre[], id: string) => ms.find((m) => m.id === id)!.combat;
      const poser = (ms: TuneMonstre[], id: string, v: number) =>
        ms.map((m) => (m.id === id ? { ...m, combat: v } : m));
      const tickDe = (ms: TuneMonstre[], id: string) =>
        premiersTours(simuler(ms)).find((a) => a.id === id)?.tick ?? Infinity;
      // ⚠️ Le joueur applique cette règle sans l'écrire : personne ne double
      // celui qui ouvre, sinon les boostés jouent AVANT le boost.
      const premierTient = (ms: TuneMonstre[]) => ordreAlliesRef(ms)[0] === p1;

      let etat = monstres.map((m) => ({ ...m }));
      // 2. Les intermédiaires collés devant.
      for (let i = 1; i < ordre.length - 1; i++) {
        let colle = vitesse(etat, ordre[i]);
        for (let v = colle; v <= COMBAT_MAX; v++) {
          etat = poser(etat, ordre[i], v);
          if (tickDe(etat, ordre[i]) <= tickDe(etat, ordre[i - 1])) break;
          colle = v;
        }
        etat = poser(etat, ordre[i], colle);
      }
      // 3. La vitesse du dernier — c'est lui qui décide.
      let trouve = false;
      for (let v = vitesse(etat, dernier); v <= COMBAT_MAX; v++) {
        etat = poser(etat, dernier, v);
        if (!premierTient(etat)) break; // au-delà il double le premier
        if (diagnostiquerChaine(etat).ok) {
          trouve = true;
          break;
        }
      }
      if (!trouve) return null;
      // 4. Les intermédiaires redescendus au minimum, du dernier vers l'avant.
      for (let i = ordre.length - 2; i >= 1; i--) {
        let bas = vitesse(etat, ordre[i]);
        for (let v = bas; v >= 1; v--) {
          etat = poser(etat, ordre[i], v);
          if (!diagnostiquerChaine(etat).ok) break;
          bas = v;
        }
        etat = poser(etat, ordre[i], bas);
      }
      return ordre.reduce((t, id) => t + Math.max(0, vitesse(etat, id) - vitesse(monstres, id)), 0);
    };

    for (const nbAllies of [3, 4]) {
      let identiques = 0;
      let compares = 0;
      const scenarios = 120;
      for (let s = 0; s < scenarios; s++) {
        const rng = mulberry32(4200 + s * 131 + nbAllies * 7919);
        const monstres: TuneMonstre[] = [];
        for (let i = 0; i < nbAllies; i++) {
          const mm: TuneMonstre = {
            id: `allie${i}`,
            combat: 120 + Math.floor(rng() * 200),
            camp: 'allie',
          };
          if (rng() < 0.5) mm.sort = { atbEquipe: 10 + Math.floor(rng() * 40) };
          monstres.push(mm);
        }
        for (let i = 0; i < 1 + Math.floor(rng() * 2); i++) {
          monstres.push({ id: `ennemi${i}`, combat: 150 + Math.floor(rng() * 200), camp: 'ennemi' });
        }
        if (diagnostiquerChaine(monstres).ok) continue;
        const ordre = ordreAlliesRef(monstres);
        if (ordre.length !== nbAllies) continue;

        const coutMain = aLaMain(monstres, ordre);
        if (coutMain === null) continue; // la main non plus n'y arrive pas

        const sol = vitessesRequises(monstres);
        const bredouille = sol.some((r) => r.combatRequis === null);
        const coutSolveur = sol.reduce(
          (t, r) => t + (r.combatRequis == null ? 0 : r.combatRequis - r.combatActuel),
          0
        );
        compares++;
        // ⚠️ **On compare le COÛT, pas le chiffre au point près.** La méthode à
        // la main redescend jusqu'au premier refus ; le domaine n'étant pas un
        // intervalle, elle s'arrête parfois un cran trop haut. Le solveur a le
        // droit d'être MEILLEUR — jamais moins bon, et jamais bredouille là où
        // la main trouve.
        if (!bredouille && coutSolveur <= coutMain) identiques++;
        else if (bredouille)
          ok(
            false,
            `${nbAllies} alliés, scénario ${s} : « hors de portée » alors que la main trouve (${coutMain} points)`
          );
        else
          ok(
            false,
            `${nbAllies} alliés, scénario ${s} : solveur ${coutSolveur} points, à la main ${coutMain}`
          );
      }
      ok(
        compares > 0 && identiques === compares,
        `P4 — à ${nbAllies} alliés, le solveur fait aussi bien ou mieux que la méthode à la main, jamais bredouille (${compares} équipes)`
      );
    }
  }
}

/* --------------------------------------- Kit : détection automatique ----- */

// Ce que l'outil lit tout seul dans le kit d'un monstre (public/data/skills) :
// remplissage de barre de ZONE et buff de vitesse de ZONE. L'utilisateur n'a pas
// à aller chercher lui-même — d'où l'importance de ne retenir QUE ce qui touche
// tout le camp.
export function testSpeedTuneKit() {
  titre('Speed tuning — lecture du kit');

  const effet = (nom: string, quantite: number, aoe: boolean, surSoi = false): EffetCompetence =>
    ({
      nom,
      type: 'Neutral',
      bonus: true,
      description: null,
      icone: null,
      chance: 0,
      quantite,
      surSoi,
      aoe,
      surCritique: false,
      surMort: false,
      note: null,
    }) as EffetCompetence;

  const comp = (
    nom: string,
    effets: EffetCompetence[],
    passif = false,
    ameliorations: string[] = []
  ): Competence =>
    ({
      id: 1,
      com2usId: null,
      nom,
      description: null,
      slot: 2,
      passif,
      aoe: true,
      cooldown: null,
      coups: 1,
      niveauMax: 5,
      formule: null,
      scale: [],
      ameliorations,
      icone: null,
      effets,
    }) as Competence;

  const detail = (competences: Competence[]): DetailMonstre =>
    ({
      com2usId: 1,
      archetype: null,
      skillUpsToMax: null,
      awakensFrom: null,
      awakensTo: null,
      source: [],
      competences,
    }) as DetailMonstre;

  // ⚠️⚠️ **`aoe` ET `surSoi` NE S'EXCLUENT PAS.** `aoe + surSoi` veut dire « tout
  // le camp, LUI COMPRIS » — c'est la forme NORMALE d'un boost d'équipe, pas un
  // boost sur soi. Le cas de terrain : le S3 de Jeogun (« Blossom Painting »),
  // « increases the Attack Power of all allies for 2 turns and their Attack Bar
  // by 10% », porte les deux drapeaux. Tester `surSoi` d'abord le rangeait dans
  // « lui seul » : le reste de l'équipe ne recevait rien.
  {
    const blossom = comp('Blossom Painting', [
      effet('Increase ATB', 10, true, true),
      effet('Increase ATK', 2, true, true),
    ]);
    const [sort] = sortsVitesse(detail([blossom]));
    egal(
      JSON.stringify(sort.effet),
      JSON.stringify({ atbEquipe: 10 }),
      'de zone + sur soi = TOUT LE CAMP, lui compris (et non « lui seul »)'
    );
    egal(sort.buffsEquipe, 2, 'les deux buffs de zone sont comptés, `surSoi` ou non');
    egal(kitVitesse(detail([blossom])).atb, 10, 'et le kit le retient comme boost d’équipe');

    // Les deux autres cibles restent distinctes — c'est tout l'intérêt.
    egal(
      JSON.stringify(sortsVitesse(detail([comp('Sur soi', [effet('Increase ATB', 30, false, true)])]))[0].effet),
      JSON.stringify({ atbSoi: 30 }),
      'sans zone, `surSoi` reste « lui seul »'
    );
    egal(
      JSON.stringify(sortsVitesse(detail([comp('Un allié', [effet('Increase ATB', 30, false, false)])]))[0].effet),
      JSON.stringify({ atbAllie: 30 }),
      'ni zone ni soi = UN allié (Breeze de Kroa)'
    );
    // Même règle pour le buff de vitesse, qu'aucune donnée ne déclenche
    // aujourd'hui — mais la logique était la même, donc le défaut aussi.
    egal(
      JSON.stringify(sortsVitesse(detail([comp('Buff', [effet('Increase ATK SPD', 0, true, true)])]))[0].effet),
      JSON.stringify({ buffEquipe: BUFF_SPD_JEU }),
      'un buff de vitesse de zone vaut pour le camp, `surSoi` ou non'
    );
  }


  egal(kitVitesse(null).atb, 0, 'aucune fiche → rien de détecté');

  // Barre d'attaque de zone : détectée, avec la compétence d'où elle vient.
  {
    const k = kitVitesse(detail([comp('Vent du changement', [effet('Increase ATB', 30, true)])]));
    egal(k.atb, 30, 'remplissage de barre de zone détecté');
    egal(k.atbCompetence, 'Vent du changement', 'la compétence source est nommée');
  }

  // ⚠️ Ce qui ne touche PAS tout le camp est écarté : le modèle applique l'effet
  // à toute l'équipe, un « remplit TA barre » la gonflerait en entier.
  {
    egal(
      kitVitesse(detail([comp('Lames', [effet('Increase ATB', 50, false, true)])])).atb,
      0,
      'un remplissage sur SOI est écarté'
    );
    egal(
      kitVitesse(detail([comp('Purifier', [effet('Increase ATB', 25, false)])])).atb,
      0,
      "un remplissage sur UN allié est écarté"
    );
    egal(
      kitVitesse(detail([comp('Hostilité', [effet('Increase ATB', 30, true)], true)])).atb,
      0,
      'une compétence PASSIVE est écartée (elle ne part pas au tour du monstre)'
    );
  }

  // ⚠️ **UN BOOST SOUS CONDITION NE SE COMPTE PAS.** Le S2 de Sylvia augmente la
  // barre de tout le camp — mais seulement si le retrait de buffs en a enlevé au
  // moins deux. Un speed tune est ce qui tient SANS rien attendre de l'adverse :
  // l'annoncer, c'est promettre un tick qu'on n'aura pas toujours.
  {
    const avecTexte = (nom: string, texte: string | null) =>
      ({ ...comp(nom, [effet('Increase ATB', 20, true)]), description: texte }) as Competence;

    egal(
      kitVitesse(
        detail([
          avecTexte(
            'Cutting Magic',
            'Attacks an enemy and then removes all beneficial effects on the target. If there are 2 or more beneficial effects removed, the Attack Bar of all allies will be increased by 20% each.'
          ),
        ])
      ).atb,
      0,
      'le boost conditionnel du S2 de Sylvia n’est pas annoncé'
    );

    // ⚠️ Le contrôle qui empêche la règle de tout emporter : le MÊME effet, sans
    // condition, reste bien détecté.
    egal(
      kitVitesse(
        detail([
          avecTexte('Sans condition', 'Increases the Attack Bar of all allies by 20%.'),
        ])
      ).atb,
      20,
      'le même effet sans condition reste annoncé'
    );

    // ⚠️ Un « if » qui gouverne une AUTRE phrase ne condamne pas le boost : seule
    // la phrase qui porte l'augmentation fait foi. Mesuré sur le corpus, 145
    // compétences contiennent un « if », dont la plupart ailleurs.
    egal(
      kitVitesse(
        detail([
          avecTexte(
            'Ailleurs',
            'Attacks the enemy and stuns for 1 turn if the attack lands as a Critical Hit. Increases the Attack Bar of all allies by 20%.'
          ),
        ])
      ).atb,
      20,
      'un « if » sur une autre phrase ne condamne pas le boost'
    );

    // ⚠️ Une action IRRÉSISTIBLE se produit toujours : la condition qu'elle porte
    // est acquise. Aucun cas dans le corpus d'aujourd'hui — la règle garde
    // l'avenir.
    egal(
      kitVitesse(
        detail([
          avecTexte(
            'Irrésistible',
            'Attacks and inflicts an irresistible provoke. If the provoke lands, the Attack Bar of all allies will be increased by 20%.'
          ),
        ])
      ).atb,
      20,
      'une action irrésistible rend sa condition acquise'
    );

    // Sans texte du tout (fiche incomplète), on ne suppose rien : le boost passe.
    egal(
      kitVitesse(detail([avecTexte('Sans texte', null)])).atb,
      20,
      'sans description, aucune condition ne peut être lue — le boost reste'
    );
  }

  // Plusieurs compétences qui remplissent la barre : la plus forte l'emporte.
  {
    const k = kitVitesse(
      detail([
        comp('Petite', [effet('Increase ATB', 15, true)]),
        comp('Grosse', [effet('Increase ATB', 40, true)]),
      ])
    );
    egal(k.atb, 40, 'la plus forte des deux est retenue');
    egal(k.atbCompetence, 'Grosse', "et c'est bien elle qui est nommée");
  }

  // ⚠️ SKILL-UPS : la valeur de SWARFARM est celle du NIVEAU 1, et les
  // « Attack Bar Recovery +N% » la MULTIPLIENT (règle donnée par l'utilisateur,
  // pas un relevé). Le Tailwind de Bernard 2A remplit 30 % au niveau 1 et
  // 34,5 % maxé (30 × 1,15) — les additionner donnait 45. ⚠️ Fige l'hypothèse
  // « sommées puis appliquées une fois » : composées, elles donneraient 34,65.
  {
    const k = kitVitesse(
      detail([
        comp('Tailwind', [effet('Increase ATB', 30, true)], false, [
          'Attack Bar Recovery +5%',
          'Attack Bar Recovery +10%',
        ]),
      ])
    );
    egal(k.atb, 34.5, 'Tailwind maxé remplit 30 × 1,15 = 34,5 % de barre (hypothèse : skill-ups sommés), pas 45');
    egal(k.atbNiveau1, 30, 'la valeur du niveau 1 reste lisible');
    egal(k.atbSkillUp, 4.5, "les POINTS que les skill-ups ajoutent sont isolés (pour l'annoncer à l'écran)");
    egal(pourcentBarre(k.atb), '34,5', "l'écran l'écrit au dixième, virgule décimale");
  }

  // Une amélioration qui ne touche pas la barre ne change rien.
  {
    const k = kitVitesse(
      detail([comp('Vent', [effet('Increase ATB', 30, true)], false, ['Cooltime Turn -1', 'Damage +10%'])])
    );
    egal(k.atb, 30, 'les autres skill-ups (rechargement, dégâts) ne gonflent pas la barre');
    egal(k.atbSkillUp, 0, 'et rien à annoncer sur le skill-up');
  }

  // La LISTE des sorts (analyse poussée) : le même filtre, mais sans garder
  // seulement le plus fort — c'est à l'utilisateur de choisir ce qu'il lance.
  {
    const d = detail([
      comp('Petite', [effet('Increase ATB', 15, true)]),
      comp('Grosse', [effet('Increase ATB', 30, true)], false, ['Attack Bar Recovery +5%']),
      comp('Frappe', [effet('Increase ATB', 50, false, true)]),
      comp('Passive', [effet('Increase ATB', 40, true)], true),
      comp('Cri', [effet('Increase ATK SPD', 2, true)]),
    ]);
    const sorts = sortsVitesse(d);
    // ⚠️ TOUTES les compétences lançables sont proposées — même « Frappe », qui
    // ne remplit que SA barre : on doit pouvoir dire « à ce tour-là, il joue
    // ça ». Ce qui change, c'est la CIBLE de l'effet, pas la présence du sort.
    egal(
      sorts.map((x) => x.nom).join(', '),
      'Petite, Grosse, Frappe, Cri',
      'toutes les compétences non passives sont proposées'
    );
    egal(sorts[1].effet.atbEquipe, 31.5, 'la valeur proposée est celle de la compétence maxée (30 × 1,05)');
    egal(sorts[1].atbSkillUp, 1.5, 'et ce que ses skill-ups ajoutent, en points de barre');
    egal(sorts[2].effet.atbSoi, 50, 'un remplissage sur SOI est rangé comme tel, pas comme un boost de camp');
    egal(sorts[2].effet.atbEquipe, undefined, "et il ne compte pas pour l'équipe");
    egal(sorts[3].effet.buffEquipe, BUFF_SPD_JEU, 'le buff de vitesse figure dans la liste');
    egal(sortsVitesse(null).length, 0, 'aucune fiche → aucun sort à proposer');
  }

  // Buff de vitesse : les données ne donnent que sa DURÉE, la valeur du jeu vaut.
  {
    const k = kitVitesse(detail([comp('Cri du prédateur', [effet('Increase ATK SPD', 2, true)])]));
    egal(k.buff, BUFF_SPD_JEU, 'buff de vitesse de zone → +30 % (valeur du jeu)');
    egal(k.buffCompetence, 'Cri du prédateur', 'la compétence source est nommée');
  }

  // ⚠️ Fiches SWARFARM infidèles (`ATB_DE_ZONE_CONNUS`) : la prose dit « all
  // allies », l'effet porte `aoe: false`. Chaque entrée se vérifie sur la VRAIE
  // fiche — retirée de la table, le boost repart sur un seul allié et ce bloc
  // échoue.
  {
    const fiche = (id: number) =>
      JSON.parse(readFileSync(`public/data/skills/${id}.json`, 'utf8')) as DetailMonstre;
    const sortNomme = (id: number, nom: string) => sortsVitesse(fiche(id)).find((s) => s.nom === nom);

    // La vraie fiche 2A confond 35 % de soin et 30 % de barre. La correction
    // doit tenir avec et sans skill-ups, sans modifier les données de soin.
    const belladeon = fiche(11034);
    const original = JSON.stringify(belladeon);
    const sansSkillUp = {
      ...belladeon,
      competences: belladeon.competences.map((c) => ({ ...c, ameliorations: [] })),
    };
    const mobilize = sortsVitesse(sansSkillUp).find((s) => s.slot === 3)!;
    egal(mobilize.effet.atbEquipe, 30, 'Belladeon 2A sans skill-up : 30 % ATB, pas les 35 % du soin');
    egal(kitVitesse(sansSkillUp).atb, 30, 'Belladeon 2A : le kit simple retient aussi 30 % sans skill-up');
    egal(kitVitesse(belladeon).atbNiveau1, 30, 'Belladeon 2A : la base reste 30 %');
    egal(kitVitesse(belladeon).atb, 33, 'Belladeon 2A maxé : 30 × 1,10 = 33 %');
    egal(kitVitesse(belladeon).atbSkillUp, 3, 'Belladeon 2A : le skill-up ajoute 3 points de barre');
    egal(sortNomme(11034, 'Mobilize')?.effet.atbEquipe, 33, 'Belladeon 2A : le sort maxé remplit aussi 33 %');
    egal(kitVitesse(fiche(11014)).atb, 30, 'Belladeon non 2A : le soin ne change pas les 30 % ATB');
    egal(belladeon.competences.find((c) => c.slot === 3)?.effets.find((e) => e.nom === 'Heal')?.quantite, 35,
      'Belladeon 2A : les 35 % de soin restent intacts');
    egal(JSON.stringify(belladeon), original, 'la lecture ne modifie pas la fiche brute');
    const toursBelladeon = premiersTours(simuler([
      { id: 'belladeon', combat: 358, camp: 'allie', sort: mobilize.effet },
      { id: 'allie', combat: 190, camp: 'allie' },
      { id: 'rina', combat: 285, camp: 'ennemi' },
    ]));
    egal(toursBelladeon.slice(0, 3).map((a) => a.id), ['belladeon', 'rina', 'allie'],
      'avec le vrai Mobilize sans skill-up, Rina coupe : 35 % ferait passer l’allié au tick 5');

    const trade = sortNomme(16214, 'Trade');
    egal(trade?.effet.atbEquipe, 23, 'Trade (Conrad) remplit la barre de TOUTE l’équipe, 20 × 1,15 = 23 %');
    egal(trade?.effet.atbAllie, undefined, 'et pas celle d’un seul allié');
    egal(kitVitesse(fiche(16214)).atb, 23, "l'analyse simple le voit comme boost d'équipe");
    egal(kitVitesse(fiche(16204)).atb, 23, 'Death Knight, qui porte le même sort, aussi');

    const marche = sortNomme(23113, "Devil's Bargain");
    egal(marche?.effet.atbEquipe, 20, 'Devil’s Bargain (Mephisto) remplit la barre de toute l’équipe, 20 %');
    egal(kitVitesse(fiche(23103)).atb, 20, 'Demon, qui porte le même sort, aussi');

    // La règle générale tient toujours : un sort de même nom absent de la table
    // (autre identifiant) reste un boost sur UN allié.
    const [autre] = sortsVitesse(detail([comp('Trade', [effet('Increase ATB', 20, false, false)])]));
    egal(autre.effet.atbAllie, 20, 'hors de la table, `aoe: false` reste un boost sur un seul allié');

    // Remplissages AU CHOIX (`ATB_AU_CHOIX_CONNUS`), ZÉRO par défaut. Retiré de
    // la table, chaque sort repartirait compté d'office : Blade Fan en boost
    // d'un seul allié à 15 %, Start of Attacking à +50 % pour l'équipe.
    //
    // Blade Fan (Mihyang) : 15 % à TOUTE l'équipe par buff retiré, trois au plus.
    const lames = sortNomme(18311, 'Blade Fan');
    egal(JSON.stringify(lames?.atbAuChoix), '{"pas":15,"max":3,"unite":"retrait"}', 'Blade Fan remplit 15 % par buff retiré, trois au plus');
    egal(lames?.effet.atbAllie, undefined, 'sans retrait désigné, il ne remplit la barre de personne');
    egal(lames?.effet.atbEquipe, undefined, 'ni celle de l’équipe');
    ok(kitVitesse(fiche(18311)).atbCompetence !== 'Blade Fan', "l'analyse simple, sans le choix, ne le compte pas");
    egal(effetAuChoix(lames!, 0).atbEquipe, undefined, '0 retrait : rien');
    egal(effetAuChoix(lames!, 1).atbEquipe, 15, '1 retrait : +15 % à l’équipe');
    egal(effetAuChoix(lames!, 3).atbEquipe, 45, '3 retraits : +45 %');
    egal(effetAuChoix(lames!, 4).atbEquipe, 45, 'au-delà de trois : borné');

    // Start of Attacking (Barbara) : de 0 à 50 % pour TOUTE l'équipe, lanceur
    // compris (règle donnée par l'utilisateur, malgré « other allies »).
    const charge = sortNomme(23511, 'Start of Attacking');
    egal(JSON.stringify(charge?.atbAuChoix), '{"pas":1,"max":50,"unite":"pourcent"}', 'Start of Attacking se règle de 0 à 50 %');
    egal(charge?.effet.atbEquipe, undefined, 'sans valeur désignée, il ne remplit rien — plus de +50 % d’office');
    egal(kitVitesse(fiche(23511)).atb, 0, "l'analyse simple ne le compte plus");
    egal(effetAuChoix(charge!, 30).atbEquipe, 30, '30 % désignés : +30 % à toute l’équipe');
    egal(effetAuChoix(charge!, 70).atbEquipe, 50, 'au-delà de 50 : borné');
  }
}

/* ------------------------------------------ Séquence imposée (analyse+) --- */

// Un combo construit demande un ORDRE précis, pas seulement « tout le monde
// avant l'adverse ». Conséquence : un monstre peut devoir être RALENTI pour
// laisser passer celui qui doit jouer avant lui — d'où des FENÊTRES de vitesse.
export function testSpeedTuneSequence() {
  titre('Speed tuning — ordre imposé');

  const m = (id: string, combat: number, camp: 'allie' | 'ennemi'): TuneMonstre => ({ id, combat, camp });

  // L'ordre voulu est celui que donnent les vitesses : rien à signaler.
  {
    const monstres = [m('a', 300, 'allie'), m('b', 200, 'allie'), m('c', 150, 'allie')];
    const d = diagnostiquerSequence(monstres, ['a', 'b', 'c']);
    ok(d.ok, "l'ordre demandé est celui qui sort de la simulation");
    egal(d.problemes.length, 0, 'aucun problème à signaler');
  }

  // Ordre inversé demandé : les deux fautifs sont nommés, avec le sens de l'erreur.
  {
    const monstres = [m('a', 300, 'allie'), m('b', 200, 'allie')];
    const d = diagnostiquerSequence(monstres, ['b', 'a']);
    ok(!d.ok, 'un ordre que les vitesses ne produisent pas est signalé');
    egal(d.problemes.find((p) => p.id === 'a')?.raison, 'trop-tot', 'le rapide joue trop tôt');
    egal(d.problemes.find((p) => p.id === 'b')?.raison, 'trop-tard', 'le lent joue trop tard');
  }

  // Passer après l'adverse prime sur l'ordre interne : l'ordre ne sert plus.
  {
    const monstres = [m('a', 300, 'allie'), m('lent', 120, 'allie'), m('e', 250, 'ennemi')];
    const d = diagnostiquerSequence(monstres, ['a', 'lent']);
    egal(d.problemes.find((p) => p.id === 'lent')?.raison, 'apres-adverse', "coupé par l'adverse d'abord");
  }

  // ⚠️ **L'ORDRE RESPECTÉ ET L'ÉQUIPE COUPÉE SONT DEUX PROBLÈMES.** Quand les
  // alliés jouent bien dans l'ordre demandé mais qu'un adverse s'intercale, le
  // SEUL ennui est `apres-adverse` — aucun `trop-tot` ni `trop-tard`. C'est
  // cette propriété que l'écran lit pour choisir son message : annoncer « tes
  // vitesses ne permettent pas de jouer dans l'ordre demandé » envoyait corriger
  // un ordre qui n'avait rien à se reprocher.
  {
    // a joue au tick 4, b au 5, l'adverse au 6, c au 10.
    const monstres = [
      m('a', 400, 'allie'),
      m('b', 300, 'allie'),
      m('c', 150, 'allie'),
      m('e', 250, 'ennemi'),
    ];
    const d = diagnostiquerSequence(monstres, ['a', 'b', 'c']);
    ok(!d.ok, 'une équipe coupée n’est pas tenue');
    egal(d.problemes.length, 1, 'un seul monstre pose problème : celui qui passe après');
    ok(
      d.problemes.every((p) => p.raison === 'apres-adverse'),
      'et le seul reproche est d’être coupé, jamais un ordre raté'
    );
    egal(d.problemes[0].id, 'c', 'c’est bien le dernier qui se fait couper');
  }

  // Le contraste : un ordre RÉELLEMENT raté ne se dit pas « coupé ».
  {
    const monstres = [m('a', 300, 'allie'), m('b', 200, 'allie'), m('e', 100, 'ennemi')];
    const d = diagnostiquerSequence(monstres, ['b', 'a']);
    ok(
      !d.problemes.every((p) => p.raison === 'apres-adverse'),
      'un ordre inversé garde ses raisons d’ordre — le message général reste'
    );
  }

  // ⚠️⚠️ **DEUX MONSTRES TROP LENTS À LA SUITE : les deux doivent avoir un
  // chiffre.** Calculées indépendamment (« toutes choses égales par ailleurs »),
  // la fenêtre du dernier sort VIDE — il ne doit pas passer devant son
  // prédécesseur, un prédécesseur qu'on sait déjà cassé. L'écran disait alors
  // « trop lent » sans dire de combien, sur le monstre même qu'on réglait.
  {
    const plateau: TuneMonstre[] = [
      // Le 1ᵉʳ remplit la barre de tout le camp : c'est le cas qui intéresse —
      // « avec un boost d'ATB, quelles vitesses pour que tout le monde joue ».
      { id: 'boost', combat: 357, camp: 'allie', sort: { atbEquipe: 30, cooldown: 4 } },
      { id: 'deuxieme', combat: 151, camp: 'allie' },
      { id: 'dernier', combat: 137, camp: 'allie' },
      { id: 'adv', combat: 357, camp: 'ennemi' },
    ];
    const ordre = ['boost', 'deuxieme', 'dernier'];

    // Le défaut, tel qu'il se voyait : la fenêtre du dernier est VIDE.
    const seules = fenetresRequises(plateau, ordre);
    const dernierSeul = seules.find((f) => f.id === 'dernier')!;
    ok(
      dernierSeul.min != null && dernierSeul.max != null && dernierSeul.min > dernierSeul.max,
      'indépendantes, la fenêtre du dernier est vide — aucun chiffre à afficher'
    );

    // Enchaînées, les deux ont une borne basse utilisable.
    const suite = fenetresRequises(plateau, ordre, HORIZON_TICKS, 'combat', true);
    const deuxieme = suite.find((f) => f.id === 'deuxieme')!;
    const dernier = suite.find((f) => f.id === 'dernier')!;
    ok(deuxieme.min != null, 'enchaînées, le 2ᵉ a une borne basse');
    ok(dernier.min != null, 'et le DERNIER aussi — c’est tout l’objet');
    ok(
      dernier.max != null && dernier.min! <= dernier.max,
      'sa fenêtre n’est plus vide'
    );

    // ⚠️ **Et ces vitesses MARCHENT vraiment.** Une borne qu'on affiche sans
    // l'avoir vérifiée enverrait régler une équipe sur un chiffre faux.
    const pose = (g: number, z: number): TuneMonstre[] =>
      plateau.map((m) =>
        m.id === 'deuxieme' ? { ...m, combat: g } : m.id === 'dernier' ? { ...m, combat: z } : m
      );
    ok(
      diagnostiquerSequence(pose(deuxieme.min!, dernier.min!), ordre).ok,
      'aux bornes annoncées, l’ordre demandé est tenu'
    );
    // Un cran en dessous sur le dernier, et il ne l'est plus : la borne est
    // bien le MINIMUM, pas une marge confortable.
    ok(
      !diagnostiquerSequence(pose(deuxieme.min!, dernier.min! - 1), ordre).ok,
      'un point de moins sur le dernier et l’ordre casse — la borne est serrée'
    );
  }

  // ⚠️ UN MONSTRE QUI JOUE DEUX FOIS. Racuni se vise lui-même au S2 (barre
  // pleine → il rejoue au tick suivant) puis enchaîne son S1 : l'ordre voulu
  // doit pouvoir le nommer deux fois, sinon le combo n'est pas descriptible.
  {
    egal(cleOccurrence('allie:12', 1), 'allie:12', 'la 1ʳᵉ occurrence garde l’identifiant NU');
    egal(cleOccurrence('allie:12', 2), 'allie:12#2', 'les suivantes portent un suffixe');
    egal(litOccurrence('allie:12').n, 1, 'un identifiant nu se lit comme la 1ʳᵉ occurrence');
    egal(litOccurrence('allie:12#3').id, 'allie:12', 'et le suffixe se retire proprement');
    egal(litOccurrence('allie:12#3').n, 3, 'avec son rang');

    // Il se remplit sa propre barre : il joue, puis rejoue juste après.
    const combo: TuneMonstre[] = [
      { id: 'racuni', combat: 200, camp: 'allie', sort: { atbSoi: 100, cooldown: 3 } },
      m('autre', 150, 'allie'),
    ];
    const ticks = ticksParOccurrence(simuler(combo, 40));
    ok(ticks.has('racuni#2'), 'sa 2ᵉ occurrence existe');
    ok(ticks.get('racuni#2')! > ticks.get('racuni')!, 'et tombe après la 1ʳᵉ');

    // L'ordre « Racuni, Racuni, autre » est tenu — et se vérifie comme un autre.
    const d = diagnostiquerSequence(combo, ['racuni', 'racuni#2', 'autre']);
    ok(d.ok, 'un ordre qui nomme deux fois le même monstre est vérifié comme les autres');

    // ⚠️ Et il se signale FAUX quand les vitesses ne le produisent pas : sans
    // quoi le test ci-dessus passerait pour de mauvaises raisons.
    const sansCombo: TuneMonstre[] = [m('racuni', 200, 'allie'), m('autre', 150, 'allie')];
    ok(
      !diagnostiquerSequence(sansCombo, ['racuni', 'racuni#2', 'autre']).ok,
      "sans le remplissage, il ne joue pas deux fois et l'ordre est signalé"
    );
  }

  // ⚠️ LE TOUR RENDU APPARTIENT AU SORT LANCÉ. Le moteur rendait le tour à
  // CHAQUE tour d'un monstre `rejoue`, rechargement ignoré : un second tour
  // fantôme décalait tout le monde.
  {
    // A lance un buff qui lui rend son tour (rechargement 3), puis rien.
    const owl: EffetSort = { buffEquipe: 30, cooldown: 3, cle: 'owl', rejoue: true };
    const plateau: TuneMonstre[] = [
      { id: 'A', combat: 400, camp: 'allie', sort: owl, rejoue: true },
      m('B', 170, 'allie'),
      m('E', 100, 'ennemi'),
    ];
    const sim = simuler(plateau, 40);
    const rendusA = sim.actions.filter((a) => a.id === 'A' && a.rejoue).map((a) => a.tick);
    egal(rendusA.length > 0 ? rendusA[0] : null, sim.actions.find((a) => a.id === 'A')!.tick, 'le 1ᵉʳ tour de A est rendu');
    const tours = sim.actions.filter((a) => a.id === 'A' && !a.rejoue).map((a) => a.tick);
    // Rendu aux tours 1, 4, 7… de A seulement : jamais deux tours de suite.
    const rendusAttendus = tours.filter((_, i) => i % 3 === 0);
    egal(rendusA.join(','), rendusAttendus.join(','), 'le tour n’est rendu qu’aux tours où le sort revient de rechargement');

    // En GRILLES (sans `sort`), même règle par `rejoueParTour` / `rejoueCooldown`.
    const enGrilles: TuneMonstre[] = [
      { id: 'A', combat: 400, camp: 'allie', rejoue: true, rejoueCooldown: 3 },
      m('B', 170, 'allie'),
      m('E', 100, 'ennemi'),
    ];
    const simG = simuler(enGrilles, 40).actions.filter((a) => a.id === 'A');
    const g = simG.filter((a) => a.rejoue).map((a) => a.tick);
    const attendusG = simG.filter((a) => !a.rejoue).map((a) => a.tick).filter((_, i) => i % 3 === 0);
    egal(g.join(','), attendusG.join(','), 'en grilles, le rechargement du sort qui rend le tour est respecté');
    // Sans rechargement connu, l'ancien comportement reste (chaque tour).
    const ancien = simuler([{ id: 'A', combat: 400, camp: 'allie', rejoue: true }, m('E', 100, 'ennemi')], 40);
    ok(
      ancien.actions.filter((a) => a.id === 'A' && a.rejoue).length === ancien.actions.filter((a) => a.id === 'A' && !a.rejoue).length,
      'sans rechargement, un monstre `rejoue` rejoue à chacun de ses tours, comme avant'
    );
    // Un autre sort au 2ᵉ tour ne rend rien, même sans rechargement.
    const autre = simuler(
      [
        { id: 'A', combat: 400, camp: 'allie', rejoue: true, sort: { ...owl, cooldown: 0 }, sortsParTour: [undefined, { rejoue: false }] },
        m('E', 100, 'ennemi'),
      ],
      40
    ).actions.filter((a) => a.id === 'A');
    ok(autre[1]?.rejoue === true && autre[2]?.rejoue !== true, 'un 2ᵉ tour qui lance autre chose ne rend pas le tour');
  }


  // ⚠️⚠️ **ON NE CORRIGE QUE CE QUI EST ENCORE EN DÉFAUT.** Cas remonté, chiffres
  // réels : Chilling 396 / Carcano 366 (artéfact 35) / Seren 354 (artéfact 42),
  // référence Chilling 396 en face. L'écran annonçait « Carcano +2 SPD » alors
  // que **+1 suffit** — et le rendait speed tune.
  //
  // Cause : Seren était lui aussi signalé « trop lent », donc remonté d'office à
  // son minimum ; Carcano, calculé contre un Seren corrigé PLUS RAPIDE que le
  // vrai, réclamait un point de plus. Or le défaut de Seren était une
  // CONSÉQUENCE de la position de Carcano : une fois Carcano corrigé, Seren
  // n'avait plus rien à faire.
  {
    const plateau = (carcano: number): TuneMonstre[] => [
      { id: 'chilling', combat: 396, camp: 'allie', sort: { buffEquipe: 30, cooldown: 4 } },
      { id: 'carcano', combat: carcano, camp: 'allie', artefactBuff: 35 },
      { id: 'seren', combat: 354, camp: 'allie', artefactBuff: 42 },
      { id: 'ref', combat: 396, camp: 'ennemi' },
    ];
    const ordre = ['chilling', 'carcano', 'seren'];

    // Le fait de terrain, d'abord : +1 sur Carcano suffit.
    ok(!diagnostiquerSequence(plateau(366), ordre).ok, 'à 366, l’ordre demandé ne tient pas');
    ok(diagnostiquerSequence(plateau(367), ordre).ok, 'à 367 — UN point de plus — il tient');

    const f = fenetresRequises(plateau(366), ordre, HORIZON_TICKS, 'combat', true).find((x) => x.id === 'carcano')!;
    egal(f.min, 367, 'la borne annoncée est 367 (+1), pas 368 (+2)');
    // ⚠️ Et Seren n'est PAS remonté au passage : sa correction n'a jamais eu
    // lieu d'être, c'est ce que le défaut faisait à tort.
    const fSeren = fenetresRequises(plateau(366), ordre, HORIZON_TICKS, 'combat', true).find((x) => x.id === 'seren')!;
    ok(fSeren.max != null && fSeren.max >= 354, 'Seren garde une fenêtre qui contient sa vitesse actuelle');
  }

  // ⚠️ **PROPRIÉTÉ : une borne qui suffit à elle seule est la PLUS PETITE.**
  // Une borne enchaînée peut légitimement ne pas suffire seule (elle suppose les
  // autres corrigés). Mais quand elle suffit, elle ne doit JAMAIS dépasser d'un
  // point — c'est exactement le défaut ci-dessus, et il ne se voyait que sur une
  // configuration précise. Balayage déterministe.
  {
    let graine = 20260828;
    const rnd = () => ((graine = (graine * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const ent = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
    let verifies = 0;
    let fautes = 0;
    let exemple = '';
    for (let i = 0; i < 400; i++) {
      const a = ent(200, 400), b = ent(200, 400), c = ent(200, 400), adv = ent(200, 400);
      // ⚠️ L'artéfact se tire UNE FOIS, hors de `board` : tiré dedans, chaque
      // appel construisait un plateau différent et le contrôle comparait deux
      // configurations distinctes — il « trouvait » alors des fautes qui
      // n'existaient pas.
      const arte = ent(0, 50);
      const board = (vb: number): TuneMonstre[] => [
        { id: 'a', combat: a, camp: 'allie', sort: { buffEquipe: 30, cooldown: 4 } },
        { id: 'b', combat: vb, camp: 'allie', artefactBuff: arte },
        { id: 'c', combat: c, camp: 'allie' },
        { id: 'adv', combat: adv, camp: 'ennemi' },
      ];
      const ordre = ['a', 'b', 'c'];
      const f = fenetresRequises(board(b), ordre, HORIZON_TICKS, 'combat', true).find((x) => x.id === 'b');
      if (!f || f.ok || f.min == null || f.min <= b) continue;
      // La borne suffit-elle en ne bougeant QUE `b` ? Sinon elle suppose les
      // autres corrigés, et il n'y a rien à vérifier ici.
      if (!diagnostiquerSequence(board(f.min), ordre).ok) continue;
      verifies++;
      if (diagnostiquerSequence(board(f.min - 1), ordre).ok) {
        fautes++;
        if (!exemple) exemple = `a=${a} b=${b} c=${c} adv=${adv} annoncé=${f.min} mais ${f.min - 1} suffit`;
      }
    }
    ok(verifies >= 20, `${verifies} bornes suffisantes à elles seules contrôlées`);
    egal(fautes, 0, `aucune borne ne dépasse le minimum${exemple ? ` — faute : ${exemple}` : ''}`);
  }

  // ⚠️ **LES FENÊTRES CONNAISSENT LES OCCURRENCES.** Un voisin nommé
  // `allie:12#2` était introuvable via `premiersTours` : la contrainte « joue
  // avant lui » tombait SANS BRUIT, la fenêtre annonçait une vitesse trop basse
  // pendant que `diagnostiquerSequence` déclarait l'ordre cassé — deux réponses
  // opposées sur le même écran.
  {
    const combo: TuneMonstre[] = [
      { id: 'a', combat: 300, camp: 'allie', sort: { atbSoi: 100, cooldown: 3 } },
      m('c', 120, 'allie'),
    ];
    const ordre = ['a', 'a#2', 'c'];
    // Le voisin de `c` est le 2ᵉ tour de `a` : il doit être VU.
    const f = fenetresRequises(combo, ordre).find((x) => x.id === 'c')!;
    ok(f.max != null, 'la borne haute de `c` existe — son prédécesseur est une occurrence');

    // ⚠️ Et elle est JUSTE : à cette vitesse l'ordre tient, un point au-dessus
    // il casse. Sans quoi le test passerait sur une borne inventée.
    const pose = (v: number) => combo.map((x) => (x.id === 'c' ? { ...x, combat: v } : x));
    ok(diagnostiquerSequence(pose(f.max!), ordre).ok, 'à la borne haute, l’ordre est tenu');
    ok(
      !diagnostiquerSequence(pose(f.max! + 1), ordre).ok,
      'un point de plus et `c` double le 2ᵉ tour de `a` — la borne est serrée'
    );
    // Une occurrence supplémentaire ne se règle pas par une vitesse à elle :
    // c'est le même monstre.
    const f2 = fenetresRequises(combo, ordre).find((x) => x.id === 'a#2')!;
    egal(f2.min, null, 'un tour supplémentaire n’annonce pas de vitesse à lui');
  }

  // ⚠️ CE QU'IL LANCE À SON Nᵉ TOUR. Le moteur relançait le MÊME sort à chaque
  // tour : dès que le rechargement l'en empêchait, le monstre ne faisait plus
  // rien, et un combo « S2 puis S1 » était impossible à décrire.
  {
    const combo: TuneMonstre[] = [
      {
        id: 'racuni',
        combat: 200,
        camp: 'allie',
        sort: { atbSoi: 100, cooldown: 3, cle: 'S2' },
        // 1ᵉʳ tour : il se remplit (comme `sort`). 2ᵉ tour : il boostte son camp.
        sortsParTour: [{ atbSoi: 100, cooldown: 3, cle: 'S2' }, { atbEquipe: 40, cle: 'S1' }],
      },
      m('allie2', 150, 'allie'),
    ];
    const sim = simuler(combo, 40);
    const gains = sim.lignes.find((l) => l.id === 'allie2')!.effetAtb;
    ok(Object.values(gains).includes(40), "son 2ᵉ tour lance bien l'AUTRE sort");

    // ⚠️ Chaque sort a son PROPRE rechargement : le S1 (sans rechargement) ne
    // doit pas hériter de celui du S2. Sans clé distincte, il partageait son
    // horloge et se trouvait bloqué.
    const sansCle: TuneMonstre[] = [
      {
        ...combo[0],
        sort: { atbSoi: 100, cooldown: 3 },
        sortsParTour: [{ atbSoi: 100, cooldown: 3 }, { atbEquipe: 40, cooldown: 3 }],
      },
      m('allie2', 150, 'allie'),
    ];
    const gainsSansCle = simuler(sansCle, 40).lignes.find((l) => l.id === 'allie2')!.effetAtb;
    ok(
      !Object.values(gainsSansCle).includes(40),
      'sans clé, deux sorts à rechargement partagent une horloge — le second est bloqué'
    );
  }

  // ⚠️ Le cas qui n'existait pas dans l'analyse simple : pour tenir le SECOND
  // rang, il faut être assez rapide ET assez lent. La fenêtre le dit.
  {
    const monstres = [m('a', 300, 'allie'), m('b', 200, 'allie'), m('c', 150, 'allie')];
    const f = fenetresRequises(monstres, ['a', 'b', 'c']).find((x) => x.id === 'b')!;
    ok(f.ok, 'à 200, il tient déjà son rang');
    ok(f.min != null && f.max != null, 'sa fenêtre a bien deux bornes');
    ok(f.min! <= 200 && 200 <= f.max!, 'sa vitesse actuelle est dans la fenêtre');
    // Les bornes sont les bonnes : un cran de plus ou de moins casse l'ordre.
    const avec = (v: number) => monstres.map((x) => (x.id === 'b' ? { ...x, combat: v } : x));
    ok(!diagnostiquerSequence(avec(f.max! + 1), ['a', 'b', 'c']).ok, 'un point de plus et il passe devant a');
    ok(!diagnostiquerSequence(avec(f.min! - 1), ['a', 'b', 'c']).ok, 'un point de moins et c le double');
  }

  // TEST DIFFÉRENTIEL (algo-verify) : les deux bornes trouvées par dichotomie
  // valent celles d'un BALAYAGE EXHAUSTIF, et l'ensemble des vitesses valides
  // est bien un INTERVALLE — c'est l'hypothèse qui autorise la dichotomie.
  {
    let identiques = 0;
    let intervalles = 0;
    const scenarios = 12;
    for (let s = 0; s < scenarios; s++) {
      const rng = mulberry32(4200 + s * 61);
      const monstres: TuneMonstre[] = [];
      const n = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < n; i++) {
        const mm: TuneMonstre = { id: `a${i}`, combat: 90 + Math.floor(rng() * 260), camp: 'allie' };
        if (rng() < 0.3) mm.sort = { atbEquipe: 10 + Math.floor(rng() * 30) };
        monstres.push(mm);
      }
      if (rng() < 0.7) monstres.push({ id: 'e', combat: 100 + Math.floor(rng() * 250), camp: 'ennemi' });
      // Ordre voulu : un mélange déterministe des alliés.
      const ordre = monstres.filter((x) => x.camp === 'allie').map((x) => x.id);
      for (let i = ordre.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [ordre[i], ordre[j]] = [ordre[j], ordre[i]];
      }

      for (const f of fenetresRequises(monstres, ordre)) {
        // Balayage exhaustif : toutes les vitesses où CE monstre tient son rang,
        // les autres inchangés. Pas plus fin que la dichotomie, juste bête.
        const valides: number[] = [];
        for (let v = 1; v <= COMBAT_MAX; v++) {
          const essai = monstres.map((x) => (x.id === f.id ? { ...x, combat: v } : x));
          const d = diagnostiquerSequence(essai, ordre);
          if (!d.problemes.some((p) => p.id === f.id)) valides.push(v);
        }
        const contigu = valides.every((v, i) => i === 0 || v === valides[i - 1] + 1);
        if (contigu) intervalles++;
        else ok(false, `scénario ${s} / ${f.id} : les vitesses valides ne forment pas un intervalle`);
        if (valides.length === 0) {
          // Aucune vitesse ne convient : la fenêtre doit être VIDE (bornes
          // croisées ou absentes), jamais un intervalle qu'on proposerait à tort.
          const vide = f.min == null || f.max == null || f.min > f.max;
          if (vide) identiques++;
          else ok(false, `scénario ${s} / ${f.id} : fenêtre proposée alors qu'aucune vitesse ne convient`);
          continue;
        }
        const attendu = [valides[0], valides[valides.length - 1]];
        if (f.min === attendu[0] && f.max === attendu[1]) identiques++;
        else
          ok(
            false,
            `scénario ${s} / ${f.id} : fenêtre ${JSON.stringify([f.min, f.max])} ≠ balayage ${JSON.stringify(attendu)}`
          );
      }
    }
    ok(intervalles > 0 && identiques > 0, `${intervalles} fenêtres contrôlées au balayage exhaustif (seed fixe)`);
  }
}

/* ------------------------------------------- Passifs (lecture + gain) ---- */

// Ce qu'un passif fait à la vitesse, lu dans le texte de la compétence. Les cas
// sont ceux relevés avec l'utilisateur : ce sont eux qui ont corrigé la lecture.
export function testSpeedTunePassif() {
  titre('Speed tuning — passifs de vitesse');

  const passif = (nom: string, description: string, effets: string[] = []): DetailMonstre =>
    ({
      com2usId: 1,
      archetype: null,
      skillUpsToMax: null,
      awakensFrom: null,
      awakensTo: null,
      source: [],
      competences: [
        {
          id: 1,
          com2usId: null,
          nom,
          description,
          slot: 3,
          passif: true,
          aoe: false,
          cooldown: null,
          coups: null,
          niveauMax: 1,
          formule: null,
          scale: [],
          ameliorations: [],
          icone: null,
          effets: effets.map((n) => ({
            nom: n,
            type: 'Neutral',
            bonus: true,
            description: null,
            icone: null,
            chance: 0,
            quantite: 0,
            surSoi: true,
            aoe: false,
            surCritique: false,
            surMort: false,
            note: null,
          })),
        },
      ],
    }) as unknown as DetailMonstre;

  // Shumar : un gain PERMANENT, la seule catégorie réglable une fois pour toutes.
  {
    const [p] = passifsVitesse(
      passif('Spurt (Passive)', 'Increases the attack speed by 15. The attack speed increases as the HP decreases.')
    );
    egal(p.gain?.valeur, 15, 'Shumar : +15 de vitesse');
    egal(p.gain?.parCumul, false, 'et ce gain ne dépend de rien : il est permanent');
    egal(pointsDeGain(p.gain, 115, 0), 15, 'appliqué tel quel, sans cumul à compter');
  }

  // Elsharion : +5 par buff allié, plafonné à 100.
  {
    const [p] = passifsVitesse(
      passif(
        'Master of Magic Power (Passive)',
        'Also increases your Attack Power by 30% for each beneficial effect you are granted with, and increases your Attack Speed by 5 for each beneficial effect granted on the allies, up to 100.'
      )
    );
    egal(p.gain?.valeur, 5, 'Elsharion : +5 par buff allié');
    egal(p.gain?.plafond, 100, 'plafonné à 100');
    egal(pointsDeGain(p.gain, 100, 6), 30, 'six buffs → +30');
    egal(pointsDeGain(p.gain, 100, 40), 100, "et jamais plus que le plafond");
  }

  // Misty : le montant se dit dans l'AUTRE sens (« is increased by 15% »).
  {
    const [p] = passifsVitesse(
      passif(
        'Long Waiting (Passive)',
        "Becomes immune against inability effects. Your Attack Speed is increased by 15%, up to 150%, whenever an enemy's turn ends.",
        ['Accumulate SPD']
      )
    );
    egal(p.gain?.valeur, 15, 'Misty : +15 % par tour adverse');
    egal(p.gain?.pourcent, true, 'en pourcentage');
    egal(p.gain?.plafond, 150, 'plafonné à 150 %');
    // ⚠️ Un pourcentage se compte sur la vitesse de BASE, comme le totem.
    egal(pointsDeGain(p.gain, 100, 2), 30, 'base 100, deux tours adverses → +30');
  }

  // Ciri : « decreases » parle des PV de la cible, pas de la vitesse.
  {
    const [p] = passifsVitesse(
      passif(
        'Flash Step (Passive)',
        "After attacking the enemy on your turn, attacks 2 more times to deal damage that increases as the target's HP status decreases and increases your Attack Speed by 50 each, up to 250."
      )
    );
    egal(p.gain?.valeur, 50, "Ciri : +50 par attaque, malgré le « decreases » de la phrase");
    egal(p.gain?.plafond, 250, 'plafonné à 250');
  }

  // Juno : une DURÉE sans montant → c'est le BUFF du jeu, pas un gain propre.
  {
    const [p] = passifsVitesse(
      passif(
        'Loss of Cause and Effect (Passive)',
        'Increases your Attack Speed for 2 turns if you get a harmful effect.',
        ['Increase ATK SPD']
      )
    );
    egal(p.buff, true, 'Juno : le passif pose le buff de vitesse du jeu');
    egal(p.gain, null, "et surtout PAS un gain propre — l'artéfact l'amplifie, lui");
  }

  // Chilling : rien dans les données, mais un relevé de terrain.
  {
    const [p] = passifsVitesse(
      passif(
        'The Cunning (Passive)',
        'Your Attack Speed increases according to the number of beneficial effects currently on you.',
        ['Increase ATK SPD']
      )
    );
    egal(p.gain?.valeur, 20, 'Chilling : +20 par buff, relevé en jeu');
    egal(p.gain?.releve, true, 'et marqué comme relevé, pas comme donnée');
  }

  // Miriam : elle n'accélère personne, elle AMPLIFIE les buffs que son camp
  // reçoit — le même levier que l'artéfact « spd buff effect ».
  {
    const [p] = passifsVitesse(
      passif(
        "Blacksmith's Technique (Passive)",
        'Increases the increasing effects of Attack Power, Defense and Attack Speed that allies receive by 35%. The same skill effects do not stack with each other.'
      )
    );
    egal(p.amplifieBuff?.valeur, 35, "Miriam : +35 % d'effet de buff");
    egal(p.amplifieBuff?.equipe, true, "et c'est pour tout le camp, pas pour elle seule");
    egal(p.gain, null, "ce n'est PAS un gain de vitesse : elle ne va pas plus vite");
  }

  // Leshen : une baisse sur l'ADVERSE n'est pas un gain.
  {
    const [p] = passifsVitesse(
      passif('Root Prison (Passive)', "Decreases the stunned enemy's Attack Speed by 90%.")
    );
    egal(p?.gain ?? null, null, "un ralenti posé sur l'adverse n'est pas un gain de vitesse");
  }

  // Un monstre sans passif de vitesse ne remonte rien.
  egal(passifsVitesse(passif('Bouclier (Passive)', 'Creates a shield.')).length, 0, 'aucun passif de vitesse → rien');
  egal(passifsVitesse(null).length, 0, 'aucune fiche → rien');
}

/* ------------------------------------- Analyse automatique (partagée) ---- */

// ⚠️ Le siège et l'outil doivent répondre EXACTEMENT la même chose sur la même
// équipe : c'est cette fonction qu'ils partagent. Ce qui est vérifié ici, c'est
// l'enchaînement des étapes — vitesse (Swift + passif), amplification d'équipe,
// sort du kit, adversaire de référence, et le verdict qui en sort.
export function testSpeedTuneAuto() {
  titre('Speed tuning — analyse automatique partagée');

  const monstre = (id: number, nom: string, spd: number): Monster =>
    ({ id, com2usId: id, name: nom, stats: { speed: spd } }) as unknown as Monster;

  const vide: DonneesKit = { kits: new Map(), sorts: new Map(), passifs: new Map() };

  // ⚠️ « AUCUN SORT » POUR UN TOUR AJOUTÉ EST UN EFFET VIDE. Laissé `undefined`,
  // il retombait sur le sort du 1ᵉʳ tour, relancé dès son rechargement fini.
  {
    const racuni = monstre(901, 'Racuni', 300);
    const plein: SortVitesse = {
      nom: 'S2 Plein', slot: 2, icone: null, effet: { atbSoi: 100 }, rejoue: false, cooldown: 2,
      atbNiveau1: 100, atbSkillUp: 0, chance: null, neutre: false, buffsEquipe: 0,
    };
    const sorts = new Map<number, SortVitesse[]>([[901, [plein]]]);
    const donnees: DonneesKit = { kits: new Map(), sorts, passifs: new Map() };
    const equipe: EntreeAuto[] = [
      { id: 'allie:901', monster: racuni, runeSpeed: 0, camp: 'allie' },
    ];
    const plateau = (aucun: boolean) =>
      analyseAutomatique(equipe, 0, donnees, {
        choix: {
          sort: { 'allie:901': 'S2 Plein', 'allie:901#2': '', 'allie:901#3': aucun ? '' : 'S2 Plein' },
        },
      });
    const sans = plateau(true);
    const avec = plateau(false);
    ok(
      JSON.stringify(sans.mods.get('allie:901')?.atbMod ?? {}) !== JSON.stringify(avec.mods.get('allie:901')?.atbMod ?? {}),
      '« Aucun sort » au 3ᵉ tour ne relance pas le sort du 1ᵉʳ'
    );
    // Sans choix pour le 3ᵉ tour, le moteur relance le sort du 1ᵉʳ (règle
    // documentée) : c'est ce que « Aucun sort » ne doit PAS donner.
    const nonChoisi = analyseAutomatique(equipe, 0, donnees, {
      choix: { sort: { 'allie:901': 'S2 Plein', 'allie:901#2': '' } },
    });
    egal(
      JSON.stringify(nonChoisi.mods.get('allie:901')?.atbMod ?? {}),
      JSON.stringify(avec.mods.get('allie:901')?.atbMod ?? {}),
      'un tour ajouté sans choix relance le sort du 1ᵉʳ tour'
    );
  }

  // Sans kit ni passif : la vitesse de combat est celle de speed.ts, et le plus
  // rapide sert de référence.
  {
    const equipe: EntreeAuto[] = [
      { id: 'a', monster: monstre(1, 'Adriana', 111), runeSpeed: 228, swift: true },
      { id: 'b', monster: monstre(2, 'Sonia', 119), runeSpeed: 203, swift: true },
    ];
    const r = analyseAutomatique(equipe, 28, vide);
    egal(r.combats.get('a'), 387, 'Adriana : 387 (Swift compris)');
    egal(r.combats.get('b'), 373, 'Sonia : 373');
    egal(r.reference?.id, 'a', 'le plus rapide sert de référence');
    // La référence étant une COPIE du plus rapide, elle joue avant les autres :
    // toute l'équipe ne peut pas passer devant elle.
    ok(!r.verdict.ok, "on ne devance pas une copie de son propre plus rapide");
    ok(r.requis.length > 0, 'et l’outil dit ce qu’il manque');
  }

  // ⚠️ **AUCUNE clé collante de l'outil n'échappe au préfixe.** Importer le JSON
  // d'un AUTRE compte réinitialise tout le speed tuning d'un coup, par préfixe
  // (`reinitialiserSticky`, App.tsx) : son équipe, ses vitesses de runes, ses
  // artéfacts et ses grilles décrivent des monstres qui ne sont plus là. Une clé
  // ajoutée en dehors du préfixe survivrait au changement de compte — l'écran
  // resterait plein, crédible, et faux.
  //
  // ⚠️ Le contrôle lit le SOURCE du hook : c'est la seule façon de voir une clé
  // qu'on vient d'ajouter. Un test qui n'appellerait que les clés connues
  // validerait exactement ce qu'on lui a dit, et manquerait la suivante.
  {
    const source = readFileSync('src/hooks/useSpeedTune.ts', 'utf8');
    const cles = [...source.matchAll(/(?:useStickyState|useCle)[^(]*\(\s*'([^']+)'/g)].map((m) => m[1]);
    ok(cles.length >= 10, `${cles.length} clés collantes trouvées dans le hook`);
    const horsPrefixe = cles.filter((c) => !c.startsWith(PREFIXE_SPEED_TUNE));
    egal(
      horsPrefixe.join(', '),
      '',
      `toutes portent le préfixe « ${PREFIXE_SPEED_TUNE} » — sinon elles survivraient au changement de compte`
    );
  }

  // ⚠️⚠️ **LA VITESSE DE RUNES ANNONCÉE DOIT ATTEINDRE LA CIBLE.** C'est
  // l'invariant qui relie les deux sens du calcul : `runeSpeedForTarget` dit
  // combien il en faut, `combatSpeed` dit ce qu'on obtient. Ils doivent se
  // répondre exactement, sinon l'écran conseille une vitesse qui ne suffit pas —
  // et redemande le point manquant après qu'on l'a appliquée.
  {
    let ecarts = 0;
    let total = 0;
    let exemple = '';
    for (let base = 85; base <= 135; base++) {
      for (const lead of [0, 19, 21, 24, 28, 33]) {
        for (const swift of [false, true]) {
          for (let cible = 200; cible <= 420; cible++) {
            const r = runeSpeedForTarget(base, lead, cible, swift)!;
            const obtenu = combatSpeed(base, r, lead, swift)!;
            total++;
            if (obtenu !== cible) {
              ecarts++;
              if (!exemple) exemple = `base ${base}, lead ${lead}, swift ${swift}, cible ${cible} → ${obtenu}`;
            }
          }
        }
      }
    }
    egal(ecarts, 0, `aller-retour exact sur ${total} combinaisons${exemple ? ` (ex. ${exemple})` : ''}`);
  }

  // ⚠️ **LE GAIN DE PASSIF SE RETIRE DE LA CIBLE.** La vitesse que le solveur
  // vise est celle que la card affiche — gain compris (`combatDe` = vitesse de
  // combat + `gainPassifDe`). Les runes, elles, ne portent que la première part.
  // Viser la cible ENTIÈRE revenait à demander en runes ce que le passif donne
  // déjà : +40 de trop sur un Chilling à deux buffs.
  {
    const base = 101;
    const lead = 28;
    const swift = true;
    const rune = 220;
    const gain = 40; // Chilling, +20 par buff, 2 buffs portés
    const combatAffiche = combatSpeed(base, rune, lead, swift)! + gain;
    const cible = combatAffiche + 6; // le solveur en réclame six de plus

    const conseil = runeSpeedForTarget(base, lead, cible - gain, swift)! - rune;
    egal(conseil, 6, 'le conseil vaut l’écart réel, pas l’écart plus le passif');

    const apres = combatSpeed(base, rune + conseil, lead, swift)! + gain;
    egal(apres, cible, 'et l’appliquer atteint exactement la cible');

    // Ce que donnait l'ancien calcul : le gain demandé une seconde fois.
    const ancien = runeSpeedForTarget(base, lead, cible, swift)! - rune;
    egal(ancien, 46, 'sans le retrait, on réclamait 46 au lieu de 6');
  }

  // ⚠️ **« IL MANQUE 0 » EST UNE CONTRADICTION.** Le solveur ne réclame qu'une
  // vitesse STRICTEMENT supérieure à l'actuelle : le conseil est donc toujours
  // d'au moins 1. On le vérifie sur toute la plage plutôt que de faire confiance
  // au plancher, qui n'est qu'un filet.
  {
    let zeros = 0;
    let total = 0;
    for (let base = 85; base <= 135; base++) {
      for (const lead of [0, 19, 21, 24, 28, 33]) {
        for (const swift of [false, true]) {
          for (let rune = 100; rune <= 260; rune += 7) {
            const combat = combatSpeed(base, rune, lead, swift)!;
            // La plus petite cible que le solveur puisse réclamer : un de plus.
            const conseil = runeSpeedForTarget(base, lead, combat + 1, swift)! - rune;
            total++;
            if (conseil <= 0) zeros++;
          }
        }
      }
    }
    egal(zeros, 0, `aucun conseil nul sur ${total} combinaisons — « +0 SPD » ne peut plus s’afficher`);
  }

  // ⚠️ **LE SWIFT DOIT VOYAGER JUSQU'À LA CONVERSION.** L'invariant ci-dessus ne
  // tient que si l'APPELANT passe le bon drapeau — et c'est là qu'était le
  // défaut : `runesPour` appelait `runeSpeedForTarget(..., false)` en dur, alors
  // que la vitesse de combat de la même ligne se calcule avec `l.swift`. Deux
  // descriptions du même monstre, un point d'écart sur 40 % des cas réalistes.
  //
  // Le contrôle lit le SOURCE : un test qui appellerait la fonction ne verrait
  // pas ce que l'appelant lui transmet.
  {
    const source = readFileSync('src/hooks/useSpeedTune.ts', 'utf8');
    const appel = /runeSpeedForTarget\(([\s\S]*?)\);/.exec(source)?.[1] ?? '';
    ok(appel.length > 0, 'la conversion vitesse de combat → vitesse de runes est bien là');
    ok(
      /l\.swift/.test(appel),
      'elle transmet le Swift de la ligne, jamais une valeur en dur'
    );
    ok(
      /gainPassifDe\(l\)/.test(appel),
      'et elle retire le gain de passif de la cible visée'
    );
  }

  // ⚠️⚠️ **TOUT CE QUI ENTRE DANS L'ANALYSE DOIT LA RELANCER.** L'analyse écrit
  // dans les grilles puis ne repasse plus : ce qui la rend fausse doit donc la
  // redéclencher. La CIBLE d'un sort y manquait — désigner « sur : lui-même »
  // change qui reçoit la barre, qui reçoit le buff, et à quel tick chacun joue
  // ensuite, mais ne relançait rien. Les grilles gardaient les valeurs de la
  // cible PRÉCÉDENTE : un buff tombait au mauvais tick sur un écran par ailleurs
  // cohérent — le pire cas, parce que rien n'a l'air cassé.
  //
  // ⚠️ Le contrôle lit le SOURCE, comme celui des clés collantes : c'est la
  // seule façon de voir une entrée qu'on vient d'ajouter à `choixSorts` et
  // d'oublier dans la signature. Un test qui n'appellerait que les entrées
  // connues validerait exactement ce qu'on lui a dit.
  {
    const source = readFileSync('src/hooks/useSpeedTune.ts', 'utf8');
    const memo = /const choixSorts = useMemo\(\s*\(\)\s*=>\s*\(\{([^}]*)\}\)/.exec(source);
    ok(!!memo, 'l’objet `choixSorts` passé à l’analyse est trouvé dans le source');
    // « sort: sortChoisi, sort2: sortChoisi2, cible: cibleSort » → les états.
    const etats = [...memo![1].matchAll(/:\s*([A-Za-z0-9_]+)/g)].map((x) => x[1]);
    ok(etats.length >= 3, `${etats.length} entrées passées à l’analyse`);

    const sig = /const sortsSignature = signatureDes\(([^)]*)\)/.exec(source);
    ok(!!sig, 'la signature qui relance l’analyse est trouvée');

    // ⚠️ **Le GARDE-FOU doit se construire pareil.** `analyser()` réécrit la
    // signature après avoir rempli les sorts manquants ; si les deux
    // constructions divergent, les chaînes ne coïncident jamais et `analyser()`
    // repart une seconde fois — sur des lignes qui portent déjà ses grilles,
    // donc en comptant les sorts DEUX FOIS. C'est arrivé en ajoutant la cible
    // d'un seul côté. Une seule fonction, appelée aux deux endroits.
    // `signatureDes(` ne matche que les APPELS : la définition s'écrit
    // `signatureDes = (`, avec une espace.
    const appels = [...source.matchAll(/signatureDes\(/g)].length;
    egal(appels, 2, 'la même fonction construit la signature AUX DEUX endroits');
    ok(
      !/JSON\.stringify\(\[\s*(choix|sortChoisi)/.test(source),
      'aucune signature n’est reconstruite à la main à côté de la fonction'
    );
    // Les noms tels quels, pas un regex : la signature est une liste littérale.
    const dansLaSignature = sig![1].split(`,`).map((x) => x.trim());
    const oublies = etats.filter((e) => !dansLaSignature.includes(e));
    egal(
      oublies.join(', '),
      '',
      'toute entrée de l’analyse figure dans la signature qui la relance — sinon la grille reste sur la valeur précédente'
    );
  }

  // ⚠️⚠️ **L'ANALYSE ET L'AFFICHAGE DOIVENT VOIR LES MÊMES MONSTRES.** Deux
  // constructeurs pour deux entrées — `plateauDeLignes` pour l'analyse, `tuneDe`
  // pour le moteur d'affichage — et rien n'obligeait le premier à porter ce que
  // le second applique. `EntreeAuto.lead` n'était rempli nulle part : l'analyse
  // calculait TOUTES les vitesses sans le lead, l'affichage avec. Un lead de
  // +28 % suffit à décaler un tour d'un tick, et l'effet écrit dans les grilles
  // partait alors un tick trop loin — le défaut qui a survécu à deux
  // corrections, parce que chacune visait le décalage sans voir que les vitesses
  // elles-mêmes divergeaient.
  //
  // Le contrôle porte sur la SEULE chose qui compte : le même monstre doit avoir
  // la même vitesse de combat des deux côtés. Lead de camp, lead d'ÉLÉMENT
  // (qui ne vaut que pour certains), Swift, passif — tout ce qui la compose.
  {
    const eau = (id: number, nom: string, spd: number): Monster =>
      ({ id, com2usId: id, name: nom, element: 'water', stats: { speed: spd } }) as unknown as Monster;
    const feu = (id: number, nom: string, spd: number): Monster =>
      ({ id, com2usId: id, name: nom, element: 'fire', stats: { speed: spd } }) as unknown as Monster;

    const lignesTest: Ligne[] = [
      { ...ligneVierge(eau(1, 'Eau alliée', 111), 'allie'), runeSpeed: 170 },
      { ...ligneVierge(feu(2, 'Feu allié', 104), 'allie'), runeSpeed: 150, swift: true },
      { ...ligneVierge(eau(3, 'Eau adverse', 120), 'ennemi'), runeSpeed: 160 },
    ];
    // Un lead d'ÉLÉMENT : il ne vaut QUE pour les alliés Eau. C'est le cas qui
    // sépare vraiment les deux calculs — un lead global se rattraperait par
    // hasard, celui-ci non.
    const leadsTest: Leads = {
      allie: { amount: 28, area: 'Element', element: 'water' } as LeadInfo,
      ennemi: { amount: 24, area: 'General', element: null } as LeadInfo,
    };
    const vide2: DonneesKit = { kits: new Map(), sorts: new Map(), passifs: new Map() };

    const duMoteur = new Map(tuneDe(lignesTest, leadsTest, vide2, {}).map((m) => [m.id, m.combat]));
    const delAnalyse = analyseAutomatique(plateauDeLignes(lignesTest, leadsTest), 0, vide2).combats;
    for (const l of lignesTest) {
      egal(
        delAnalyse.get(l.uid),
        duMoteur.get(l.uid),
        `${l.monster.name} : même vitesse de combat pour l’analyse et pour l’affichage`
      );
    }
    // Et le lead compte VRAIMENT : sans lui, les chiffres seraient autres —
    // sinon le contrôle ci-dessus passerait pour de mauvaises raisons.
    const sansLead = analyseAutomatique(
      plateauDeLignes(lignesTest, { allie: null, ennemi: null }),
      0,
      vide2
    ).combats;
    ok(
      sansLead.get(lignesTest[0].uid) !== delAnalyse.get(lignesTest[0].uid),
      'le lead change bien la vitesse — le contrôle ne passe pas à vide'
    );
    egal(
      sansLead.get(lignesTest[1].uid),
      delAnalyse.get(lignesTest[1].uid),
      'et le lead d’ÉLÉMENT ne touche pas l’allié d’un autre élément'
    );
  }

  // ⚠️⚠️ **INVARIANT : ce qu'un monstre lance est actif au tick SUIVANT son
  // tour.** Pas « à peu près », pas « sauf quand un adverse coupe » : toujours.
  // C'est la règle du jeu, et c'est ce qui rend l'écran vérifiable — on doit
  // pouvoir poser le doigt sur la case du tour, glisser d'une colonne, et y
  // trouver l'effet.
  //
  // ⚠️ **Contrôlé sur l'enchaînement COMPLET**, pas sur `analyseAutomatique`
  // seule : analyse → écriture des grilles → simulation d'AFFICHAGE des deux
  // camps. C'est cette dernière que l'utilisateur regarde, et c'est là que les
  // deux défauts signalés se voyaient — la fonction, elle, semblait juste. La
  // référence est POSÉE comme une ligne du camp d'en face, comme le fait
  // l'écran : l'oublier fausse le contrôle lui-même (elle prend un tick).
  {
    const sortDe = (effet: Record<string, number>, cooldown: number) => ({
      nom: 'Sort',
      slot: 3,
      icone: null,
      effet,
      rejoue: false,
      cooldown,
      atbNiveau1: 0,
      atbSkillUp: 0,
      chance: null,
      neutre: false,
      buffsEquipe: 1,
    });
    // Les quatre formes d'effet, parce qu'elles empruntent des chemins
    // différents dans le moteur — tout le camp, un allié, soi, et la vitesse.
    const formes = [
      ['barre de tout le camp', { atbEquipe: 30 }, 'atbMod'],
      ['buff de vitesse', { buffEquipe: 30 }, 'speedMod'],
      ['barre d’UN allié', { atbAllie: 25 }, 'atbMod'],
      ['sa propre barre', { atbSoi: 25 }, 'atbMod'],
    ] as const;

    let controles = 0;
    let fautes = 0;
    let exemple = '';
    for (let seed = 1; seed <= 120; seed++) {
      const rng = mulberry32(9100 + seed * 61);
      for (const [nom, effet, champ] of formes) {
        for (const cd of [0, 3]) {
          const nbAllies = 2 + Math.floor(rng() * 3);
          const nbEnnemis = Math.floor(rng() * 3);
          const donnees: DonneesKit = {
            kits: new Map(),
            sorts: new Map([[100, [sortDe(effet, cd)]]]),
            passifs: new Map(),
          };
          // UN seul lanceur : ce qu'on lit dans les grilles lui est alors
          // attribuable sans ambiguïté.
          const plateau: EntreeAuto[] = [
            { id: 'allie:100', monster: monstre(100, 'Lanceur', 100), runeSpeed: 60 + Math.floor(rng() * 220), camp: 'allie' },
          ];
          for (let i = 1; i < nbAllies; i++)
            plateau.push({ id: `allie:${i}`, monster: monstre(i, `A${i}`, 100), runeSpeed: 40 + Math.floor(rng() * 220), camp: 'allie' });
          for (let i = 0; i < nbEnnemis; i++)
            plateau.push({ id: `ennemi:${i}`, monster: monstre(50 + i, `E${i}`, 100), runeSpeed: 40 + Math.floor(rng() * 220), camp: 'ennemi' });

          const res = analyseAutomatique(plateau, 0, donnees);
          const affichage: TuneMonstre[] = plateau
            .filter((e) => res.combats.has(e.id))
            .map((e) => ({
              id: e.id,
              combat: res.combats.get(e.id)!,
              camp: e.camp!,
              atbMod: res.mods.get(e.id)?.atbMod,
              speedMod: res.mods.get(e.id)?.speedMod,
            }));
          if (nbEnnemis === 0 && res.reference) {
            const id = `ref:${res.reference.id}`;
            affichage.push({
              id,
              combat: res.combats.get(res.reference.id)!,
              camp: 'ennemi',
              atbMod: res.mods.get(id)?.atbMod,
              speedMod: res.mods.get(id)?.speedMod,
            });
          }
          if (!affichage.some((m) => m.id === 'allie:100')) continue;

          const tours = simuler(affichage).actions.filter((a) => a.id === 'allie:100').map((a) => a.tick);
          const poses = new Set<number>();
          for (const m of affichage) {
            const g = (champ === 'atbMod' ? res.mods.get(m.id)?.atbMod : res.mods.get(m.id)?.speedMod) ?? {};
            for (const t of Object.keys(g)) poses.add(Number(t));
          }
          if (poses.size === 0) continue;
          controles++;
          // ⚠️ Un BUFF dure : seul son DÉBUT tombe au tick suivant le tour. Un
          // boost de barre, lui, est ponctuel — chacun de ses ticks doit suivre
          // un tour du lanceur.
          const aVerifier = champ === 'speedMod' ? [Math.min(...poses)] : [...poses];
          for (const p of aVerifier) {
            if (tours.includes(p - 1)) continue;
            fautes++;
            if (!exemple)
              exemple = `${nom} (cd=${cd}, seed ${seed}) : effet t${p}, tours du lanceur [${tours.join(',')}]`;
          }
        }
      }
    }
    ok(
      controles > 200 && fautes === 0,
      `l’effet d’un sort tombe au tick SUIVANT le tour de son lanceur — ${controles} plateaux, quatre formes d’effet${exemple ? ` ; faute : ${exemple}` : ''}`
    );
  }

  // ⚠️ **L'ANALYSE DIT QUAND ELLE A VISÉ À TA PLACE.** Un sort qui ne touche
  // qu'UN allié donne un résultat différent selon la cible ; sans désignation,
  // l'analyse retombe sur « la barre la plus basse ». C'est assez pour CALCULER,
  // jamais pour que le siège DÉCLARE une équipe speed tune (voir siegeStatut).
  {
    const sort = (nom: string, effet: Record<string, unknown>) => ({
      nom, slot: 3, icone: null, effet, rejoue: false, cooldown: 0,
      atbNiveau1: 0, atbSkillUp: 0, chance: null, neutre: false, buffsEquipe: 0,
    });
    const avec = (effet: Record<string, unknown>): DonneesKit => ({
      kits: new Map(),
      sorts: new Map([[100, [sort('S', effet)] as any]]),
      passifs: new Map(),
    });
    const equipe: EntreeAuto[] = [
      { id: 'a', monster: monstre(100, 'Viseur', 100), runeSpeed: 160 },
      { id: 'b', monster: monstre(101, 'Autre', 100), runeSpeed: 90 },
    ];

    ok(
      analyseAutomatique(equipe, 0, avec({ atbAllie: 100 })).cibleIndecise,
      'un sort qui remplit la barre d’UN allié, sans cible désignée → indécis'
    );
    ok(
      analyseAutomatique(equipe, 0, avec({ buffAllie: 30 })).cibleIndecise,
      'un buff de vitesse sur UN allié aussi'
    );
    // ⚠️ Les contrôles qui empêchent le drapeau d'être toujours levé.
    ok(
      !analyseAutomatique(equipe, 0, avec({ atbEquipe: 30 })).cibleIndecise,
      'un boost de TOUT le camp ne vise personne en particulier → décidé'
    );
    ok(
      !analyseAutomatique(equipe, 0, avec({ atbSoi: 50 })).cibleIndecise,
      'un boost sur soi non plus'
    );
    ok(
      !analyseAutomatique(equipe, 0, avec({ atbAllie: 100 }), {
        choix: { sort: { a: 'S', b: '' }, sort2: {}, cible: { a: 'b' } },
      }).cibleIndecise,
      'et une cible DÉSIGNÉE lève l’indécision — c’est le joueur qui a tranché'
    );
  }

  // ⚠️ **Remplissage d'équipe AU CHOIX** (Blade Fan : par buff retiré ; Start
  // of Attacking : un pourcentage) : la valeur se désigne par tour
  // (`choix.atbChoisi`, en paliers). Zéro par défaut : sans désignation,
  // l'analyse n'écrit rien.
  {
    const sortAuChoix = (nom: string, atbAuChoix: SortVitesse['atbAuChoix']): SortVitesse => ({
      nom, slot: 3, icone: null, effet: {}, rejoue: false, cooldown: 0,
      atbNiveau1: 0, atbSkillUp: 0, chance: null, neutre: false, buffsEquipe: 0, atbAuChoix,
    });
    const donnees: DonneesKit = {
      kits: new Map(),
      sorts: new Map([[100, [
        sortAuChoix('Lames', { pas: 15, max: 3, unite: 'retrait' }),
        sortAuChoix('Charge', { pas: 1, max: 50, unite: 'pourcent' }),
      ]]]),
      passifs: new Map(),
    };
    const equipe: EntreeAuto[] = [
      { id: 'a', monster: monstre(100, 'Lanceur', 100), runeSpeed: 160 },
      { id: 'b', monster: monstre(101, 'Autre', 100), runeSpeed: 90 },
    ];
    const barreDe = (sort: string, atbChoisi?: Record<string, number>) => {
      const r = analyseAutomatique(equipe, 0, donnees, { choix: { sort: { a: sort, b: '' }, atbChoisi } });
      // Sans rechargement, le sort repart à chaque tour du lanceur : on lit les
      // valeurs DISTINCTES écrites pour l'autre allié.
      return [...new Set(Object.values(r.mods.get('b')?.atbMod ?? {}))];
    };
    egal(barreDe('Lames').join(','), '', 'aucun retrait désigné → rien n’est écrit pour l’équipe');
    egal(barreDe('Lames', { a: 2 }).join(','), '30', 'deux buffs retirés → +30 % de barre à l’équipe');
    egal(barreDe('Lames', { a: 9 }).join(','), '45', 'borné à trois retraits : +45 % au plus');
    egal(barreDe('Lames', { 'a#2': 3 }).join(','), '', 'la valeur appartient au TOUR : celle du 2ᵉ ne vaut pas pour le 1ᵉʳ');
    egal(barreDe('Charge').join(','), '', 'Start of Attacking sans valeur désignée → rien');
    egal(barreDe('Charge', { a: 35 }).join(','), '35', '35 % désignés → +35 % de barre à l’équipe');
    egal(barreDe('Charge', { a: 80 }).join(','), '50', 'borné à 50 %');
  }

  // ⚠️ **SUR QUI les buffs se comptent — Chilling contre Elsharion.**
  //
  // Les deux passifs gagnent de la vitesse « par buff », et le jeu les distingue
  // mot pour mot :
  //
  //   Chilling  — « … according to the number of beneficial effects currently
  //                ON YOU. »
  //   Elsharion — « increases your Attack Speed by 5 for each beneficial effect
  //                granted ON THE ALLIES, up to 100. »
  //
  // L'estimation ne comptait que les buffs du monstre lui-même : Elsharion était
  // sous-compté de tous ceux de ses alliés.
  {
    const perso = (id: number, sets: string[]): EntreeAuto => ({
      id: String(id),
      monster: monstre(id, 'M' + id, 100),
      runeSpeed: 0,
      sets,
    });
    const vide: DonneesKit = { kits: new Map(), sorts: new Map(), passifs: new Map() };

    // Une équipe de 3 : UN set Bouclier, DEUX sets Volonté.
    const equipe = [perso(1, ['shield']), perso(2, ['will']), perso(3, ['will'])];

    // ⚠️ Le Bouclier se pose sur TOUT LE MONDE : chacun des trois en porte un.
    // La Volonté ne protège que son porteur.
    egal(cumulsEstimes(equipe[0], equipe, vide), 1, 'le porteur du Bouclier ne porte que son bouclier');
    egal(cumulsEstimes(equipe[1], equipe, vide), 2, 'un porteur de Volonté porte aussi le bouclier de l’équipe');

    // 3 boucliers + 2 immunités = 5. C'est le total que compte Elsharion.
    egal(cumulsEquipe(equipe, vide), 5, 'l’équipe porte 5 buffs : un bouclier chacun, plus deux Volonté');

    // ⚠️ Le contrôle qui empêche la correction d'être un simple ×3 : sans aucun
    // Bouclier, le total retombe au nombre de porteurs de Volonté.
    const sansBouclier = [perso(1, []), perso(2, ['will']), perso(3, ['will'])];
    egal(cumulsEquipe(sansBouclier, vide), 2, 'sans Bouclier, seules les Volonté comptent');

    // Et un seul Bouclier, sans Volonté, vaut bien un buff PAR MONSTRE.
    const boucliersSeuls = [perso(1, ['shield']), perso(2, []), perso(3, [])];
    egal(cumulsEquipe(boucliersSeuls, vide), 3, 'un seul set Bouclier pose un buff sur chacun des trois');
  }

  // ⚠️ **UN COMBO : le même monstre joue DEUX FOIS, et lance autre chose.**
  // Racuni se vise lui-même au S2 (barre pleine → il rejoue), puis enchaîne son
  // S1. Les tours au-delà du premier portent une clé d'occurrence (`id#2`) dans
  // les mêmes Records — sans quoi le combo n'est ni descriptible ni vérifiable.
  {
    const sort = (nom: string, effet: Record<string, unknown>, cooldown = 0) => ({
      nom,
      slot: 1,
      icone: null,
      effet,
      rejoue: false,
      cooldown,
      atbNiveau1: 0,
      atbSkillUp: 0,
      chance: null,
      neutre: false,
      buffsEquipe: 0,
    });
    const donnees: DonneesKit = {
      kits: new Map(),
      sorts: new Map([
        [
          100,
          // S2 : remplit la barre d'un allié (donc la sienne s'il se vise).
          // S1 : boost de tout le camp — visible sur l'autre monstre.
          [sort('S2', { atbAllie: 100 }, 3), sort('S1', { atbEquipe: 30 })] as any,
        ],
      ]),
      passifs: new Map(),
    };
    const equipe: EntreeAuto[] = [
      { id: 'a', monster: monstre(100, 'Combo', 100), runeSpeed: 160 },
      { id: 'b', monster: monstre(101, 'Autre', 100), runeSpeed: 10 },
    ];
    const avec = analyseAutomatique(equipe, 0, donnees, {
      choix: { sort: { a: 'S2', 'a#2': 'S1', b: '' }, sort2: {}, cible: { a: 'a' } },
    });
    const gainsDe = (r: typeof avec, id: string) => Object.values(r.mods.get(id)?.atbMod ?? {});
    ok(gainsDe(avec, 'a').includes(100), 'son 1ᵉʳ tour se remplit sa propre barre');
    ok(gainsDe(avec, 'b').includes(30), 'et son 2ᵉ tour lance bien l’AUTRE sort');

    // ⚠️ Sans le tour désigné, le moteur relance le MÊME sort — bloqué par son
    // rechargement. Sans ce contrôle, le test ci-dessus passerait tout seul.
    const sans = analyseAutomatique(equipe, 0, donnees, {
      choix: { sort: { a: 'S2', b: '' }, sort2: {}, cible: { a: 'a' } },
    });
    ok(!gainsDe(sans, 'b').includes(30), 'sans tour désigné, le second sort ne part pas');

    // ⚠️ **La cible ne se transmet PAS d'un tour à l'autre.** Elle appartient au
    // couple (tour, sort) : enchaîner un sort mono-cible après un sort visé sur
    // soi aurait visé le lanceur une seconde fois, sans qu'on l'ait demandé.
    const donnees2: DonneesKit = {
      kits: new Map(),
      sorts: new Map([[100, [sort('S2', { atbAllie: 100 }, 3), sort('S1b', { atbAllie: 15 })] as any]]),
      passifs: new Map(),
    };
    const r2 = analyseAutomatique(equipe, 0, donnees2, {
      choix: { sort: { a: 'S2', 'a#2': 'S1b', b: '' }, sort2: {}, cible: { a: 'a' } },
    });
    ok(
      Object.values(r2.mods.get('b')?.atbMod ?? {}).includes(15),
      'le 2ᵉ tour repart du défaut (barre la plus basse), il n’hérite pas de « sur lui-même »'
    );
  }

  // ⚠️ **UN ADVERSE QUI COUPE DÉCALE TOUT — l'analyse doit le voir.** Elle ne
  // recevait que les alliés : elle les plaçait donc sur un plateau où personne
  // n'occupait de tick en face. Dès qu'un adverse en prenait un, tous les tours
  // alliés glissaient d'un cran à l'écran, et ce que l'analyse avait écrit dans
  // les grilles ne tombait plus au tick SUIVANT le lanceur mais sur son tour
  // même. Règle : un sort lancé au tick 4 est actif au tick 5, pour tout le camp.
  {
    const sort = (effet: Record<string, number>, nom: string) => ({
      nom,
      slot: 3,
      icone: null,
      effet,
      rejoue: false,
      cooldown: 0,
      atbNiveau1: 0,
      atbSkillUp: 0,
      chance: null,
      neutre: false,
      buffsEquipe: 1,
    });

    for (const [libelle, effet, grille] of [
      ['buff de vitesse', { buffEquipe: 30 }, 'speedMod'],
      ['boost de barre', { atbEquipe: 30 }, 'atbMod'],
    ] as const) {
      const donnees: DonneesKit = {
        kits: new Map(),
        sorts: new Map([[100, [sort(effet, libelle)]]]),
        passifs: new Map(),
      };
      // L'adverse est assez rapide pour prendre un tick AVANT le lanceur.
      const plateau: EntreeAuto[] = [
        { id: 'allie:100', monster: monstre(100, 'Lanceur', 111), runeSpeed: 170, camp: 'allie' },
        { id: 'allie:2', monster: monstre(2, 'Lent', 100), runeSpeed: 90, camp: 'allie' },
        { id: 'ennemi:9', monster: monstre(9, 'Coupeur', 120), runeSpeed: 180, camp: 'ennemi' },
      ];
      const r = analyseAutomatique(plateau, 0, donnees);

      // Le plateau tel que l'ÉCRAN le rejoue : les grilles écrites, aucun effet
      // de sort rappliqué (c'est le contrat de `tuneDe`).
      const affichage: TuneMonstre[] = plateau.map((e) => ({
        id: e.id,
        combat: r.combats.get(e.id)!,
        camp: e.camp!,
        atbMod: r.mods.get(e.id)?.atbMod,
        speedMod: r.mods.get(e.id)?.speedMod,
      }));
      const tours = premiersTours(simuler(affichage));
      const tCoupeur = tours.find((a) => a.id === 'ennemi:9')?.tick ?? 0;
      const tLanceur = tours.find((a) => a.id === 'allie:100')!.tick;
      ok(tCoupeur < tLanceur, `${libelle} : l'adverse coupe bien avant le lanceur (t${tCoupeur} < t${tLanceur})`);

      const pose = Object.keys(
        (grille === 'speedMod' ? r.mods.get('allie:2')!.speedMod : r.mods.get('allie:2')!.atbMod) as Record<string, number>
      )
        .map(Number)
        .sort((a, b) => a - b)[0];
      egal(
        pose - tLanceur,
        1,
        `${libelle} : actif au tick SUIVANT le tour du lanceur (lanceur t${tLanceur}, effet t${pose})`
      );
    }

    // ⚠️ **Rien n'est écrit dans les grilles d'un adverse RÉEL.** L'analyse n'y
    // pose rien — il ne lance pas son kit —, et lui renvoyer une grille vide
    // effacerait ce que l'utilisateur y a saisi à la main.
    {
      const donnees: DonneesKit = { kits: new Map(), sorts: new Map(), passifs: new Map() };
      const plateau: EntreeAuto[] = [
        { id: 'allie:1', monster: monstre(1, 'Allié', 110), runeSpeed: 150, camp: 'allie' },
        {
          id: 'ennemi:9',
          monster: monstre(9, 'Adverse', 120),
          runeSpeed: 150,
          camp: 'ennemi',
          atbMod: { 3: 40 },
        },
      ];
      const r = analyseAutomatique(plateau, 0, donnees);
      egal(r.mods.has('ennemi:9'), false, 'aucune grille rendue pour un adverse réel');
      // Et sa saisie est bien PRISE EN COMPTE : elle avance son tour.
      const sans = analyseAutomatique(
        plateau.map((e) => ({ ...e, atbMod: undefined })),
        0,
        donnees
      );
      const tourAdverse = (x: typeof r) =>
        x.verdict.coupeur?.tick ?? Infinity;
      // ⚠️⚠️ **ET AU MÊME TICK QUE L'ÉCRAN.** La case saisie est réenregistrée
      // dans `effetAtb` par `simuler` (c'est la même piste que les effets de
      // sorts), et la réécriture la décalait d'un tick comme un sort : un −50 %
      // tapé au tick 5 était jugé au 6 par l'analyse, quand le tableau le
      // jugeait toujours au 5. Deux plateaux, aucun signe à l'écran — et le
      // verdict tombait du mauvais côté.
      const aLaMain = simuler(
        [
          { id: 'allie:1', combat: r.combats.get('allie:1')!, camp: 'allie' },
          { id: 'ennemi:9', combat: r.combats.get('ennemi:9')!, camp: 'ennemi', atbMod: { 3: 40 } },
        ],
        HORIZON_TICKS
      );
      egal(
        r.verdict.coupeur?.tick,
        aLaMain.actions.find((a) => a.id === 'ennemi:9')?.tick,
        'l’analyse juge la case saisie au MÊME tick que le tableau de l’écran'
      );
      ok(
        tourAdverse(r) < tourAdverse(sans),
        `la barre saisie à la main sur l'adverse avance son tour (t${tourAdverse(r)} contre t${tourAdverse(sans)})`
      );
    }
  }

  // ⚠️ **« Aucun sort » est un CHOIX, pas l'absence de choix.** Le cas Kroa : son
  // premier sort lui rend son tour, et le kit lui donne d'office un second sort
  // qui remplit la barre d'un allié. Dire « Aucun sort » pour ce second tour
  // EFFAÇAIT le choix au lieu de l'enregistrer — et le kit rappliquait son
  // boost, exactement ce qu'on venait d'écarter. Choisir un AUTRE sort marchait,
  // ce qui rendait le défaut d'autant plus retors.
  {
    const kroa = monstre(30002, 'Kroa', 120);
    const lent = monstre(30003, 'Lent', 100);
    const donnees: DonneesKit = {
      kits: new Map(),
      sorts: new Map([
        [
          30002,
          [
            {
              nom: "Owl's Hoot",
              slot: 2,
              icone: null,
              effet: {},
              rejoue: true,
              cooldown: 0,
              atbNiveau1: 0,
              atbSkillUp: 0,
              chance: null,
              neutre: false,
              buffsEquipe: 0,
            },
            {
              nom: 'Breeze',
              slot: 1,
              icone: null,
              effet: { atbAllie: 15 },
              rejoue: false,
              cooldown: 0,
              atbNiveau1: 0,
              atbSkillUp: 0,
              chance: null,
              neutre: false,
              buffsEquipe: 0,
            },
          ],
        ],
      ]),
      passifs: new Map(),
    };
    const equipe: EntreeAuto[] = [
      { id: 'allie:30002', monster: kroa, runeSpeed: 180 },
      { id: 'allie:30003', monster: lent, runeSpeed: 60 },
    ];
    // Ce que le second tour de Kroa pose sur son camp, tick par tick.
    const boostPose = (choix: ChoixSorts | undefined) => {
      const r = analyseAutomatique(equipe, 0, donnees, { choix });
      return JSON.stringify(r.mods.get('allie:30003')?.atbMod ?? {});
    };

    const dOffice = boostPose(undefined);
    ok(dOffice !== '{}', "d'office, le second sort du kit remplit bien la barre de l'allié");

    // ⚠️ Le cœur du test : le choix ENREGISTRÉ par l'écran, tel que le hook
    // l'écrit — pas une main posée à la main dans le bon format.
    const apresClic = noterChoix({}, 'allie:30002', '');
    egal(
      JSON.stringify(apresClic),
      '{"allie:30002":""}',
      '« Aucun sort » s’ENREGISTRE — l’effacer ferait retomber sur le sort du kit'
    );
    egal(boostPose({ sort2: apresClic }), '{}', 'et alors le boost du kit n’est plus appliqué');

    // L'autre convention, elle, efface bien : c'est « laisser le kit décider ».
    egal(
      JSON.stringify(noterChoix({ 'allie:30002': '' }, 'allie:30002', AUTO)),
      '{}',
      'AUTO retire l’entrée : le sort du kit reprend la main'
    );
    egal(
      boostPose({ sort2: noterChoix({ 'allie:30002': '' }, 'allie:30002', AUTO) }),
      dOffice,
      'et on retrouve exactement le comportement d’office'
    );
  }

  // Le PASSIF entre dans la vitesse — et il peut changer qui est le plus rapide.
  {
    const shumar: Monster = monstre(10615, 'Shumar', 115);
    const donnees: DonneesKit = {
      kits: new Map(),
      sorts: new Map(),
      passifs: new Map([
        [
          10615,
          [
            {
              nom: 'Spurt (Passive)',
              texte: '',
              amplifieBuff: null,
              gain: { valeur: 15, pourcent: false, plafond: null, parCumul: false, cumulEquipe: false, releve: false },
              buff: false,
              barre: null,
              tourSupp: false,
              inconnu: false,
            },
          ],
        ],
      ]),
    };
    const equipe: EntreeAuto[] = [
      { id: 'shumar', monster: shumar, runeSpeed: 100 },
      { id: 'autre', monster: monstre(2, 'Autre', 115), runeSpeed: 108 },
    ];
    const sans = analyseAutomatique(equipe, 0, vide);
    const avec = analyseAutomatique(equipe, 0, donnees);
    egal(avec.combats.get('shumar')! - sans.combats.get('shumar')!, 15, 'le passif ajoute ses 15');
    egal(sans.reference?.id, 'autre', 'sans le passif, c’est l’autre le plus rapide');
    egal(avec.reference?.id, 'shumar', 'avec, Shumar passe devant et devient la référence');
  }

  // L'amplification d'un allié (Miriam) profite à TOUTE l'équipe, pas à la
  // référence — elle est en face.
  {
    const miriam = monstre(25812, 'Miriam', 103);
    const donnees: DonneesKit = {
      kits: new Map(),
      sorts: new Map(),
      passifs: new Map([
        [
          25812,
          [
            {
              nom: "Blacksmith's Technique (Passive)",
              texte: '',
              amplifieBuff: { valeur: 35, equipe: true },
              gain: null,
              buff: false,
              barre: null,
              tourSupp: false,
              inconnu: false,
            },
          ],
        ],
      ]),
    };
    const equipe: EntreeAuto[] = [
      { id: 'miriam', monster: miriam, runeSpeed: 100 },
      { id: 'allie', monster: monstre(3, 'Allié', 100), runeSpeed: 120 },
    ];
    ok(
      analyseAutomatique(equipe, 0, donnees).verdict !== null,
      'une équipe avec Miriam se calcule sans erreur'
    );
    egal(
      analyseAutomatique(equipe, 0, donnees).combats.get('allie'),
      analyseAutomatique(equipe, 0, vide).combats.get('allie'),
      "l'amplification ne change AUCUNE vitesse de combat : elle amplifie un buff"
    );
  }

  // ⚠️ CHILLING : son passif compte les buffs qu'il PORTE. Deux sources se
  // connaissent d'avance — la Volonté (Immunité au premier tour) et les buffs de
  // zone que ses alliés lancent.
  {
    const chilling = monstre(20711, 'Chilling', 101);
    const donneur = monstre(30001, 'Donneur', 100);
    const donnees: DonneesKit = {
      kits: new Map([
        [30001, { atb: 0, atbCompetence: null, atbNiveau1: 0, atbSkillUp: 0, buff: 30, buffCompetence: 'Bouclier', rejoue: false }],
      ]),
      sorts: new Map([
        [
          30001,
          [
            {
              nom: 'Bouclier',
              slot: 3,
              icone: null,
              effet: { buffEquipe: 30 },
              rejoue: false,
              cooldown: 0,
              atbNiveau1: 0,
              atbSkillUp: 0,
              chance: null,
              neutre: false,
              // Un bouclier ET un buff de vitesse : DEUX buffs posés.
              buffsEquipe: 2,
            },
          ],
        ],
      ]),
      passifs: new Map([
        [
          20711,
          [
            {
              nom: 'The Cunning (Passive)',
              texte: '',
              amplifieBuff: null,
              gain: { valeur: 20, pourcent: false, plafond: null, parCumul: true, cumulEquipe: false, releve: true },
              buff: false,
              barre: null,
              tourSupp: false,
              inconnu: false,
            },
          ],
        ],
      ]),
    };

    const equipe: EntreeAuto[] = [
      { id: 'chilling', monster: chilling, runeSpeed: 100, sets: ['will'] },
      { id: 'donneur', monster: donneur, runeSpeed: 100 },
    ];
    egal(cumulsEstimes(equipe[0], equipe, donnees), 3, 'Volonté (1) + les deux buffs de son allié (2) → 3');

    // ⚠️ Le set BOUCLIER n'est pas personnel : un seul porteur, et TOUT LE MONDE
    // a un bouclier au premier tour — Volonté et Bouclier ne se comptent donc
    // pas de la même façon.
    const avecBouclier: EntreeAuto[] = [
      { ...equipe[0] },
      { ...equipe[1], sets: ['shield'] },
    ];
    egal(
      cumulsEstimes(avecBouclier[0], avecBouclier, donnees),
      4,
      'le bouclier de son allié compte AUSSI pour lui : 3 + 1'
    );
    egal(
      cumulsEstimes(avecBouclier[1], avecBouclier, donnees),
      1,
      "et le porteur du bouclier en profite lui-même, sans compter ses propres sorts"
    );
    egal(
      cumulsEstimes(equipe[1], equipe, donnees),
      0,
      "l'allié ne se compte pas ses propres buffs, et n'a pas de Volonté"
    );

    // Et ces buffs entrent dans sa vitesse : 3 × 20 = +60.
    const sansBuffs: EntreeAuto[] = [{ id: 'chilling', monster: chilling, runeSpeed: 100 }];
    const seul = analyseAutomatique(sansBuffs, 0, donnees).combats.get('chilling')!;
    const entoure = analyseAutomatique(equipe, 0, donnees).combats.get('chilling')!;
    egal(entoure - seul, 60, 'trois buffs portés → +60 de vitesse (Chilling)');

    // ⚠️ Un chiffre saisi n'est JAMAIS écrasé par l'estimation.
    const impose: EntreeAuto[] = [{ ...equipe[0], cumulsPassif: 1 }, equipe[1]];
    egal(
      analyseAutomatique(impose, 0, donnees).combats.get('chilling')! - seul,
      20,
      "un cumul saisi à la main l'emporte sur l'estimation"
    );
  }

  // ⚠️ QUEL SORT le monstre lance par défaut. La priorité se discute, des
  // coefficients inventés non : du plus large au plus étroit, et **jamais** un
  // sort qui vide la barre adverse ni un sort à taux de réussite.
  {
    const sorts = (liste: Partial<SortVitesse>[]): DonneesKit => ({
      kits: new Map(),
      passifs: new Map(),
      sorts: new Map([
        [
          1,
          liste.map((x) => ({
            nom: x.nom ?? '?',
            slot: null,
            icone: null,
            effet: x.effet ?? {},
            rejoue: x.rejoue ?? false,
            cooldown: 0,
            atbNiveau1: 0,
            atbSkillUp: 0,
            chance: x.chance ?? null,
            neutre: false,
            buffsEquipe: 0,
          })) as SortVitesse[],
        ],
      ]),
    });
    const e: EntreeAuto = { id: 'a', monster: monstre(1, 'Test', 100), runeSpeed: 0 };

    egal(
      sortRetenu(e, sorts([{ nom: 'Soi', effet: { buffSoi: 30 } }, { nom: 'Camp', effet: { atbEquipe: 30 } }]))?.nom,
      'Camp',
      "remplir la barre du camp passe avant se buffer soi-même"
    );
    egal(
      sortRetenu(e, sorts([{ nom: 'Rejoue', rejoue: true, effet: { buffSoi: 30 } }, { nom: 'UnAllie', effet: { atbAllie: 15 } }]))
        ?.nom,
      'Rejoue',
      'se rendre son tour passe avant remplir la barre d’un seul allié'
    );
    // ⚠️ À RANG ÉGAL, c'est le MONTANT qui départage — pas l'ordre des slots.
    // Racuni porte deux sorts « sur un allié » : Breeze (+15 %) et Rabbit's
    // Agility (barre pleine + 30 % de vitesse). Le premier rencontré gagnait,
    // donc le S1 : l'analyse retenait le plus faible des deux, et le monstre
    // visé n'avait ni sa barre remplie ni son buff.
    egal(
      sortRetenu(
        e,
        sorts([
          { nom: 'Breeze', effet: { atbAllie: 15 } },
          { nom: 'Agility', effet: { atbAllie: 100, buffAllie: 30 } },
        ])
      )?.nom,
      'Agility',
      'entre deux sorts sur un allié, le plus fort est retenu — même en second'
    );
    // Et dans l'autre sens, pour que le test ne passe pas par accident d'ordre.
    egal(
      sortRetenu(
        e,
        sorts([
          { nom: 'Agility', effet: { atbAllie: 100, buffAllie: 30 } },
          { nom: 'Breeze', effet: { atbAllie: 15 } },
        ])
      )?.nom,
      'Agility',
      "l'ordre de la liste n'y change rien"
    );
    // ⚠️ À remplissage ÉGAL, le buff de vitesse en plus l'emporte (Tanjiro vent :
    // Dancing Flash et Clear Blue Sky remplissent 50 %, seul le second buffe).
    egal(
      sortRetenu(
        e,
        sorts([
          { nom: 'Sec', effet: { atbSoi: 50 } },
          { nom: 'Buffe', effet: { atbSoi: 50, buffSoi: 30 } },
        ])
      )?.nom,
      'Buffe',
      'à remplissage égal, celui qui buffe aussi la vitesse est retenu'
    );
    // ⚠️ Mais le RANG prime toujours : le montant ne fait pas remonter un sort
    // d'un cran. Un boost d'équipe minuscule reste au-dessus d'un gros boost sur
    // un seul allié.
    egal(
      sortRetenu(
        e,
        sorts([
          { nom: 'UnAllie', effet: { atbAllie: 100 } },
          { nom: 'Camp', effet: { atbEquipe: 5 } },
        ])
      )?.nom,
      'Camp',
      'le montant ne fait pas remonter un sort au-dessus de son rang'
    );

    // ⚠️ Les deux exclusions, qui ont chacune fait mentir un verdict.
    egal(
      sortRetenu(e, sorts([{ nom: 'Videur', effet: { atbEnnemi: 50 } }])),
      null,
      "vider la barre adverse n'est JAMAIS retenu : l'équipe doit jouer d'affilée sans ça"
    );
    egal(
      sortRetenu(e, sorts([{ nom: 'Aleatoire', effet: { atbEquipe: 30 }, chance: 50 }])),
      null,
      "un sort à 50 % de chances n'est jamais retenu d'office"
    );

    // ⚠️ Le SECOND sort n'existe que si le PREMIER rend le tour, et n'est jamais
    // le même sort. Un sort de camp l'emporte sur un sort qui rejoue : dans ce
    // cas il n'y a pas de second tour, donc pas de second sort.
    const rejoueDabord = sorts([
      { nom: 'Rejoue', rejoue: true, effet: { buffSoi: 30 } },
      { nom: 'UnAllie', effet: { atbAllie: 15 } },
    ]);
    egal(sortRetenu(e, rejoueDabord)?.nom, 'Rejoue', 'le tour rendu est retenu en premier');
    egal(sortSecondRetenu(e, rejoueDabord)?.nom, 'UnAllie', 'et le second tour prend le suivant');

    const campDabord = sorts([
      { nom: 'Rejoue', rejoue: true, effet: { buffSoi: 30 } },
      { nom: 'Camp', effet: { atbEquipe: 30 } },
    ]);
    egal(sortRetenu(e, campDabord)?.nom, 'Camp', 'un sort de camp passe devant un tour rendu');
    egal(
      sortSecondRetenu(e, campDabord),
      null,
      "et sans tour rendu, il n'y a pas de second sort"
    );
  }

  // ⚠️ **Ce qui manque se lit dans l'ORDRE DE JEU**, pas dans celui des slots.
  // Une liste de problèmes rangée par slot oblige à reconstruire la chronologie
  // de tête pour comprendre qui coupe qui — alors que c'est la question posée.
  {
    // Trois alliés dans un ordre de slots qui n'est PAS leur ordre de jeu, et un
    // adverse assez rapide pour tous les couper.
    const equipe: TuneMonstre[] = [
      { id: 'lent', combat: 150, camp: 'allie' },
      { id: 'vif', combat: 260, camp: 'allie' },
      { id: 'moyen', combat: 200, camp: 'allie' },
      { id: 'adverse', combat: 1000, camp: 'ennemi' },
    ];
    egal(
      diagnostiquerChaine(equipe).coupes.map((c) => c.id),
      ['vif', 'moyen', 'lent'],
      'les coupés sortent du plus rapide au plus lent, pas dans l’ordre des slots'
    );
    egal(
      vitessesRequises(equipe).map((r) => r.id),
      ['vif', 'moyen', 'lent'],
      'et les vitesses requises suivent la même chronologie'
    );
    egal(
      artefactsRequis(equipe).map((r) => r.id),
      ['vif', 'moyen', 'lent'],
      'les artéfacts requis aussi — une seule règle pour toutes les listes'
    );
    // Celui qui n'agit pas du tout passe en DERNIER : il ne s'insère nulle part
    // dans la chronologie, et le mettre en tête le ferait passer pour le plus
    // rapide.
    const avecMuet: TuneMonstre[] = [
      { id: 'muet', combat: 1, camp: 'allie' },
      { id: 'vif', combat: 260, camp: 'allie' },
      { id: 'adverse', combat: 1000, camp: 'ennemi' },
    ];
    egal(
      diagnostiquerChaine(avecMuet).coupes.map((c) => c.id),
      ['vif', 'muet'],
      'celui qui n’agit pas ferme la marche'
    );
  }

  // ⚠️ **Ce qui est calculé doit pouvoir être MONTRÉ**, et un RETRAIT de barre
  // n'est jamais calculé : le tune se juge sans ce qu'on enlève à l'adverse,
  // même quand le sort est DÉSIGNÉ à la main. Les deux moitiés se tiennent — la
  // grille de la référence rend bien ses modificateurs (identifiant demandé
  // compris), et n'y montre aucun −40 parce qu'aucun −40 n'a été appliqué.
  {
    const videur = monstre(40001, 'Videur', 100);
    const lent = monstre(40002, 'Lent', 100);
    const sortVideur = {
      nom: 'Vide la barre',
      slot: 2,
      icone: null,
      effet: { atbEnnemi: 40 },
      rejoue: false,
      cooldown: 0,
      atbNiveau1: 0,
      atbSkillUp: 0,
      chance: null,
      neutre: false,
      buffsEquipe: 0,
    } as SortVitesse;
    const donnees: DonneesKit = {
      kits: new Map(),
      sorts: new Map([[40001, [sortVideur]]]),
      passifs: new Map(),
    };
    const equipe: EntreeAuto[] = [
      { id: 'videur', monster: videur, runeSpeed: 200 },
      { id: 'lent', monster: lent, runeSpeed: 100 },
    ];
    // Le sort n'est pas retenu d'office (il vide une barre) : on le DÉSIGNE.
    const r = analyseAutomatique(equipe, 0, donnees, {
      choix: { sort: { videur: 'Vide la barre' } },
      idReference: 'monRef',
    });
    const modsRef = r.mods.get('monRef');
    ok(!!modsRef, "l'adversaire de référence porte l'identifiant demandé");
    ok(
      !Object.values(modsRef?.atbMod ?? {}).some((v) => v < 0),
      "et rien ne lui est retiré : le retrait de barre n'entre pas dans le tune, même désigné"
    );

    // ⚠️ Le cas qui a mordu : un sort qui fait les DEUX (Madeleine Cookie remplit
    // la barre du camp ET vide celle d'en face). On garde la moitié qui nous
    // fait jouer, on jette celle qui freine l'autre — sinon le tune tient grâce
    // au frein, et se coupe le jour où le frein rate.
    const mixte = { ...sortVideur, nom: 'Les deux', effet: { atbEquipe: 30, atbEnnemi: 40 } } as SortVitesse;
    const rMixte = analyseAutomatique(
      equipe,
      0,
      { kits: new Map(), sorts: new Map([[40001, [mixte]]]), passifs: new Map() },
      { idReference: 'monRef' }
    );
    ok(
      Object.values(rMixte.mods.get('lent')?.atbMod ?? {}).some((v) => v === 30),
      'le +30 % de barre du camp compte'
    );
    ok(
      !Object.values(rMixte.mods.get('monRef')?.atbMod ?? {}).some((v) => v < 0),
      "et le −40 % adverse du même sort ne compte pas"
    );

    // ⚠️ Mais ce que l'utilisateur POSE lui-même dans la grille reste : c'est une
    // saisie, pas une déduction — le moteur l'applique tel quel.
    const aLaMain = simuler([
      { id: 'a', combat: 200, camp: 'allie' },
      { id: 'b', combat: 200, camp: 'ennemi', atbMod: { 1: -50 } },
    ]);
    const barre = (id: string) => aLaMain.lignes.find((l) => l.id === id)!.trajectoire[0];
    ok(
      barre('b') < barre('a'),
      'un retrait écrit à la main dans la grille, lui, est bien appliqué'
    );
  }

  // Un sort DÉSIGNÉ l'emporte sur celui du kit.
  {
    const m1 = monstre(40010, 'Choix', 100);
    const donnees: DonneesKit = {
      kits: new Map(),
      sorts: new Map([
        [
          40010,
          [
            { nom: 'Camp', effet: { atbEquipe: 30 } },
            { nom: 'Soi', effet: { atbSoi: 50 } },
          ].map((x) => ({
            ...x,
            slot: null,
            icone: null,
            rejoue: false,
            cooldown: 0,
            atbNiveau1: 0,
            atbSkillUp: 0,
            chance: null,
            neutre: false,
            buffsEquipe: 0,
          })) as SortVitesse[],
        ],
      ]),
      passifs: new Map(),
    };
    const equipe: EntreeAuto[] = [
      { id: 'a', monster: m1, runeSpeed: 200 },
      { id: 'b', monster: monstre(40011, 'Autre', 100), runeSpeed: 100 },
    ];
    const auto = analyseAutomatique(equipe, 0, donnees);
    const impose = analyseAutomatique(equipe, 0, donnees, { choix: { sort: { a: 'Soi' } } });
    ok(
      Object.keys(auto.mods.get('b')?.atbMod ?? {}).length > 0,
      "par défaut le sort de camp est lancé : son allié en profite"
    );
    egal(
      Object.keys(impose.mods.get('b')?.atbMod ?? {}).length,
      0,
      'le sort DÉSIGNÉ (sur soi) remplace celui du kit : son allié ne reçoit plus rien'
    );
  }

  // Une équipe vide ne casse rien, et ne pose pas de référence.
  {
    const r = analyseAutomatique([], 0, vide);
    egal(r.reference, null, 'aucune référence sans équipe');
    ok(r.verdict.ok, 'et rien à signaler');
  }
}

/* ------------------------------------- Modèle de l'écran (lignes) -------- */

// ⚠️ Ce que l'écran calculait AVANT dans le composant, donc sans filet. Les deux
// écarts entre le siège et l'outil venaient d'ici : un `TuneMonstre` construit
// deux fois, et une estimation de buffs qui ne voyait pas le bon camp.
export function testSpeedTuneModele() {
  titre('Speed tuning — modèle de l’écran');

  const monstre = (id: number, nom: string, spd: number): Monster =>
    ({ id, com2usId: id, name: nom, stats: { speed: spd } }) as unknown as Monster;
  const vide: DonneesKit = { kits: new Map(), sorts: new Map(), passifs: new Map() };
  const leads: Leads = { allie: { amount: 28, area: 'General', element: null }, ennemi: null };

  // Relevés en jeu : la priorité à barre égale précède Volonté/Bouclier.
  // L'écran, l'analyse et sa seconde simulation doivent conserver ce critère.
  {
    const ficheChilling = JSON.parse(readFileSync('public/data/skills/20711.json', 'utf8')) as DetailMonstre;
    const donnees: DonneesKit = {
      ...vide,
      passifs: new Map([[20711, passifsVitesse(ficheChilling)]]),
    };
    const chilling: Ligne = {
      ...ligneVierge(monstre(20711, 'Chilling', 101), 'allie'),
      runeSpeed: 225, swift: true, sets: ['swift', 'will'], cumulsPassif: 2,
    };
    const rosemary: Ligne = {
      ...ligneVierge(monstre(27011, 'Rosemary', 116), 'ennemi'),
      runeSpeed: 233, swift: true,
    };
    const leadsTest: Leads = {
      allie: { amount: 24, area: 'General', element: null },
      ennemi: { amount: 33, area: 'General', element: null },
    };
    const lignes = [chilling, rosemary];
    const tune = tuneDe(lignes, leadsTest, donnees, {});
    egal(tune.map((m) => m.combat), [405, 405], 'relevé : Chilling et Rosemary à 405');
    egal(tune[0].gainApresBuffs, 40, 'Chilling : +40 pour la barre, exclus de sa priorité initiale');
    egal(tune[1].gainApresBuffs, 0, 'Rosemary : aucune part de vitesse après buffs');
    egal(premiersTours(simuler(tune))[0].id, rosemary.uid, 'l’écran donne le premier tour à Rosemary');
    const analyse = analyseAutomatique(plateauDeLignes(lignes, leadsTest), 0, donnees);
    egal(analyse.verdict.ok, false, 'l’analyse rejouée donne aussi la coupure par Rosemary');
    egal(analyse.combats.get(chilling.uid), 405, 'le gain reste inclus dans le remplissage de barre');

    const copie = analyseAutomatique(plateauDeLignes([chilling], leadsTest), 0, donnees);
    egal(copie.verdict.ok, true, 'la référence copie aussi la priorité de Chilling : son attaque gagne l’égalité initiale');

    const chillAllie = { ...chilling, runeSpeed: 245, cumulsPassif: 1 };
    const chillAdverse = { ...chilling, uid: 'ennemi:20711', camp: 'ennemi' as const };
    const leadsMiroir: Leads = { allie: leadsTest.allie, ennemi: leadsTest.allie };
    const miroir = analyseAutomatique(plateauDeLignes([chillAllie, chillAdverse], leadsMiroir), 0, donnees);
    egal(miroir.verdict.ok, true, 'le Chilling adverse garde aussi son gain après buffs : 385 +20 passe avant 365 +40');

    const sansLead: Leads = { allie: null, ennemi: null };
    const rina = { ...ligneVierge(monstre(15311, 'Rina', 99), 'ennemi'), runeSpeed: 96 };
    for (const [swift, runeSpeed, premier] of [[true, 54, rina.uid], [false, 53, rina.uid], [false, 54, chilling.uid]] as const) {
      const c = { ...chilling, swift, runeSpeed };
      const plateau = tuneDe([c, rina], sansLead, donnees, {});
      egal(premiersTours(simuler(plateau))[0].id, premier,
        'relevé Rina : Swift +54 et sans Swift +53 perdent l’égalité ; sans Swift +54 dépasse Rina');
      egal(analyseAutomatique(plateauDeLignes([c, rina], sansLead), 0, donnees).verdict.ok, premier === chilling.uid,
        'la même ouverture est jugée à l’identique par l’analyse');
    }

    const ficheShumar = JSON.parse(readFileSync('public/data/skills/10615.json', 'utf8')) as DetailMonstre;
    const donneesShumar = { ...vide, passifs: new Map([[10615, passifsVitesse(ficheShumar)]]) };
    const shumar = { ...ligneVierge(monstre(10615, 'Shumar', 115), 'allie'), runeSpeed: 80 };
    const rinaEgale = { ...rina, runeSpeed: 114 };
    const plateauShumar = tuneDe([shumar, rinaEgale], sansLead, donneesShumar, {});
    egal(plateauShumar.map((m) => m.combat), [228, 228], 'Shumar et Rina : 228 de vitesse');
    egal(plateauShumar[0].gainApresBuffs, 0, 'le gain permanent de Shumar reste dans sa priorité initiale');
    egal(premiersTours(simuler(plateauShumar))[0].id, shumar.uid, 'Shumar conserve la priorité d’attaque à vitesse initiale égale');
  }

  // uid = camp:id : le même monstre peut tenir les deux camps.
  {
    const m = monstre(1, 'Bella', 100);
    egal(ligneVierge(m, 'allie').uid, 'allie:1', "l'identifiant porte le camp");
    egal(ligneVierge(m, 'ennemi').uid, 'ennemi:1', 'et le même monstre en face a le sien');
  }

  // ⚠️ **L'ORDRE DE L'ÉQUIPE DÉPARTAGE LES VITESSES ÉGALES** — et il est
  // modifiable. Deux monstres à la même vitesse de combat jouent dans l'ordre de
  // la liste : c'est le seul levier quand un réglage les fait finir à égalité,
  // et il était subi jusqu'ici.
  {
    const a = { ...ligneVierge(monstre(1, 'Premier', 100), 'allie'), runeSpeed: 100 };
    const b = { ...ligneVierge(monstre(2, 'Second', 100), 'allie'), runeSpeed: 100 };
    const face = { ...ligneVierge(monstre(3, 'Face', 60), 'ennemi'), runeSpeed: 0 };
    const sansLead: Leads = { allie: null, ennemi: null };
    const qui = (l: Ligne[]) =>
      premiersTours(simuler(tuneDe(l, sansLead, vide, {}))).map((x) => x.id);

    egal(combatDeLigne(a, null, vide), combatDeLigne(b, null, vide), 'les deux ont EXACTEMENT la même vitesse de combat');
    egal(qui([a, b, face])[0], 'allie:1', 'à vitesse égale, le premier de la liste joue le premier');

    const permute = deplacerDansCamp([a, b, face], 'allie:2', -1);
    egal(qui(permute)[0], 'allie:2', 'monté d’un cran, c’est lui qui passe devant');
    egal(permute.map((l) => l.uid).join(' '), 'allie:2 allie:1 ennemi:3', 'seuls les deux voisins ont échangé leur place');

    // ⚠️ L'échange ne saute PAS par-dessus l'autre camp : on ne déplace un
    // monstre qu'au sein du sien.
    const melange = [a, face, b];
    egal(
      deplacerDansCamp(melange, 'allie:2', -1).map((l) => l.uid).join(' '),
      'allie:2 ennemi:3 allie:1',
      'le voisin est celui du MÊME camp, pas la ligne juste au-dessus'
    );

    // Au bout de la liste, rien ne bouge — c'est le bouton qui est désactivé,
    // pas la fonction qui invente un tour.
    egal(
      deplacerDansCamp([a, b, face], 'allie:1', -1).map((l) => l.uid).join(' '),
      'allie:1 allie:2 ennemi:3',
      'déjà en tête : la liste est rendue telle quelle'
    );
    egal(
      deplacerDansCamp([a, b, face], 'allie:2', 1).map((l) => l.uid).join(' '),
      'allie:1 allie:2 ennemi:3',
      'déjà en queue : idem'
    );
    egal(
      deplacerDansCamp([a, b, face], 'allie:404', -1).map((l) => l.uid).join(' '),
      'allie:1 allie:2 ennemi:3',
      'un uid inconnu ne casse rien'
    );
  }

  // Une case de grille : 0 est une VALEUR, seul `null` efface.
  {
    egal(JSON.stringify(majMod({}, 3, 40)), '{"3":40}', 'une valeur s’écrit');
    egal(JSON.stringify(majMod({ 3: 40 }, 3, 0)), '{"3":0}', '0 reste — il ANNULE le sort, il n’efface pas');
    egal(JSON.stringify(majMod({ 3: 40 }, 3, null)), '{}', 'seul le vide efface');
  }

  // ⚠️ L'entrée du moteur : un seul constructeur, et il n'oublie personne.
  {
    const miriam: Ligne = {
      ...ligneVierge(monstre(25812, 'Miriam', 103), 'allie'),
      runeSpeed: 100,
    };
    const allie: Ligne = { ...ligneVierge(monstre(2, 'Allié', 100), 'allie'), runeSpeed: 120 };
    const donnees: DonneesKit = {
      kits: new Map(),
      sorts: new Map(),
      passifs: new Map([
        [
          25812,
          [
            {
              nom: 'Blacksmith',
              texte: '',
              amplifieBuff: { valeur: 35, equipe: true },
              gain: null,
              buff: false,
              barre: null,
              tourSupp: false,
              inconnu: false,
            },
          ],
        ],
      ]),
    };
    const lignes = [miriam, allie];
    egal(ampliDe(lignes, 'allie', donnees), 35, "l'amplification de Miriam vaut pour son camp");
    egal(ampliDe(lignes, 'ennemi', donnees), 0, "et pas pour l'autre");
    const tune = tuneDe(lignes, leads, donnees, {});
    egal(
      tune.every((m) => m.artefactBuff === 35),
      true,
      'TOUS les alliés la reçoivent dans l’entrée du moteur — la moitié seulement, et les deux écrans divergent'
    );
    // ⚠️ **Et elle voyage AUSSI À PART.** Le moteur ne connaît qu'une somme, mais
    // ce qu'on PROPOSE au joueur est un artéfact, borné à 60 : sans `ampliBuff`,
    // le plafond mordrait sur les 35 points de Miriam et l'outil répondrait
    // « hors de portée » là où 29 points d'artéfact suffisent (voir `plafondDe`).
    egal(
      tune.every((m) => m.ampliBuff === 35),
      true,
      "la part d'amplification voyage à part, pour que le plafond de l'artéfact ne morde pas dessus"
    );
  }

  // Le plus rapide, et la référence qui le copie.
  {
    const lent: Ligne = { ...ligneVierge(monstre(3, 'Lent', 100), 'allie'), runeSpeed: 50 };
    const vif: Ligne = {
      ...ligneVierge(monstre(4, 'Vif', 100), 'allie'),
      runeSpeed: 150,
      swift: true,
      sets: ['swift', 'will'],
      artefactBuff: 12,
    };
    const lignes = [lent, vif];
    egal(plusRapideAllie(lignes, leads, vide)?.uid, 'allie:4', 'le plus rapide est repéré');
    const ref = ligneReference(vif, lignes, vide);
    egal(ref.camp, 'ennemi', 'la référence se pose en face');
    egal(ref.reference, true, 'et se signale comme telle');
    egal(ref.runeSpeed, 150, 'elle copie la vitesse de runes');
    egal(ref.artefactBuff, 12, "l'artéfact");
    egal(JSON.stringify(ref.sets), '["swift","will"]', 'et les sets — sans quoi elle serait plus lente que son modèle');
  }

  // ⚠️ **LE PLUS RAPIDE SE JUGE GAIN DE PASSIF COMPRIS**, même quand le compte
  // de buffs n'est pas encore écrit.
  //
  // Cas réel : Chilling 404 (364 + 40 de passif, 2 buffs portés) et Ciri 375.
  // `gainPassifDe` lit `cumulsPassif ?? 0` : tant que le compte n'est pas posé,
  // Chilling se lisait 364 et Ciri lui passait devant — la référence copiait le
  // mauvais monstre.
  //
  // ⚠️ Et le compte s'écrit par un EFFET, donc au rendu SUIVANT, alors que
  // l'analyse part dans le même rendu : le résultat dépendait de l'ordre
  // d'arrivée des données. Bonne référence quand les kits étaient déjà en cache,
  // mauvaise à la première ouverture — un défaut « une fois sur deux » qui n'a
  // rien d'aléatoire.
  {
    const passifChilling: PassifVitesse = {
      nom: 'The Cunning',
      texte: '',
      amplifieBuff: null,
      gain: { valeur: 20, pourcent: false, plafond: null, parCumul: true, cumulEquipe: false, releve: true },
      buff: false,
      barre: null,
      tourSupp: false,
      inconnu: false,
    };
    const chilling = monstre(101, 'Chilling', 101);
    const ciri = monstre(102, 'Ciri', 121);
    const avecPassif: DonneesKit = {
      kits: new Map(),
      sorts: new Map(),
      passifs: new Map([[101, [passifChilling]]]),
    };
    // Deux buffs portés : Volonté sur lui, et le Bouclier de l'équipe.
    const lignes: Ligne[] = [
      { ...ligneVierge(chilling, 'allie'), runeSpeed: 220, sets: ['will'] },
      { ...ligneVierge(ciri, 'allie'), runeSpeed: 202, sets: ['shield'] },
    ];

    // Sans le passif, Chilling est bien le plus lent des deux.
    ok(
      combatDeLigne(lignes[0], null, vide)! < combatDeLigne(lignes[1], null, vide)!,
      'sans son passif, Chilling est plus lent que Ciri'
    );
    // Avec, il repasse devant — et c'est lui que la référence doit copier.
    egal(
      plusRapideAllie(lignes, leads, avecPassif)?.uid,
      lignes[0].uid,
      'le plus rapide est jugé gain de passif compris, cumuls non encore écrits'
    );

    // ⚠️ Le contrôle qui empêche la correction de tout renverser : une case
    // VIDÉE À LA MAIN (`null`) est un choix, l'estimation ne repasse pas dessus.
    // Chilling redevient alors le plus lent, et Ciri reprend la référence.
    const cumulsEfface: Ligne[] = [{ ...lignes[0], cumulsPassif: null }, lignes[1]];
    egal(
      plusRapideAllie(cumulsEfface, leads, avecPassif)?.uid,
      lignes[1].uid,
      'un compte vidé à la main reste vide — le passif ne compte plus'
    );
  }

  // ⚠️ **COPIER UN MONSTRE EN FACE** — pour se mesurer à lui.
  {
    const chilling = monstre(201, 'Chilling', 101);
    const passif: PassifVitesse = {
      nom: 'The Cunning',
      texte: '',
      amplifieBuff: null,
      gain: { valeur: 20, pourcent: false, plafond: null, parCumul: true, cumulEquipe: false, releve: true },
      buff: false,
      barre: null,
      tourSupp: false,
      inconnu: false,
    };
    const d: DonneesKit = { kits: new Map(), sorts: new Map(), passifs: new Map([[201, [passif]]]) };
    const modele: Ligne = {
      ...ligneVierge(chilling, 'allie'),
      runeSpeed: 220,
      swift: true,
      sets: ['swift', 'will'],
      artefactBuff: 11,
      atbMod: { 3: 30 },
      speedMod: { 4: 30 },
    };
    const bouclier: Ligne = { ...ligneVierge(monstre(202, 'Autre', 100), 'allie'), sets: ['shield'] };
    const copie = ligneCopiee(modele, [modele, bouclier], d);

    egal(copie.camp, 'ennemi', 'la copie part dans le camp d’en face');
    egal(copie.reference, undefined, 'ce n’est PAS un repère : elle ne suit pas l’équipe');
    egal(copie.runeSpeed, 220, 'elle emporte la vitesse de runes');
    egal(copie.swift, true, 'le Swift');
    egal(copie.artefactBuff, 11, 'l’artéfact');
    egal(JSON.stringify(copie.sets), '["swift","will"]', 'et les sets');

    // ⚠️ Le compte de buffs est ESTIMÉ DEPUIS LE CAMP D'ORIGINE : Volonté sur
    // lui + le Bouclier de son équipe = 2. Estimé dans son nouveau camp, il n'y
    // aurait vu que sa Volonté — la copie serait plus lente que son modèle et la
    // comparaison ne voudrait plus rien dire.
    egal(copie.cumulsPassif, 2, 'le compte de buffs vient du camp d’ORIGINE');

    // ⚠️ Les grilles ne suivent pas : elles décrivent ce qu'un sort a posé sur ce
    // monstre DANS SON CAMP. Transportées, elles annonceraient des boosts que
    // personne n'a lancés en face.
    egal(JSON.stringify(copie.atbMod), '{}', 'la grille de barre repart vide');
    egal(JSON.stringify(copie.speedMod), '{}', 'celle de vitesse aussi');

    // La copie court EXACTEMENT aussi vite que son modèle — c'est tout l'objet
    // du geste.
    egal(
      combatDeLigne(copie, null, d),
      combatDeLigne({ ...modele, cumulsPassif: 2 }, null, d),
      'et elle court aussi vite que le monstre qu’elle copie'
    );

    // Depuis le camp adverse, la copie revient dans le tien.
    egal(ligneCopiee({ ...modele, camp: 'ennemi' }, [modele], d).camp, 'allie', 'et le geste marche dans les deux sens');
  }

  // ⚠️ **La référence court EXACTEMENT aussi vite que le monstre qu'elle copie**,
  // lead d'élément compris. C'est toute sa raison d'être : « est-ce que mon
  // équipe joue avant un monstre aussi rapide que mon plus rapide ? ». Un repère
  // plus lent que son modèle déclare tuné à peu près n'importe quoi — et c'est
  // ce qui arrivait quand le camp d'en face gardait son propre lead.
  {
    const eau = {
      id: 30,
      com2usId: 30,
      name: 'Ondine',
      element: 'water',
      stats: { speed: 100 },
    } as unknown as Monster;
    const modele: Ligne = { ...ligneVierge(eau, 'allie'), runeSpeed: 150 };
    const lead: LeadInfo = { amount: 33, area: 'Element', element: 'water' };
    const ref = ligneReference(modele, [modele], vide);

    // Le camp d'en face a repris MON lead (ce que fait l'analyse).
    egal(
      combatDeLigne(ref, lead, vide),
      combatDeLigne(modele, lead, vide),
      'même lead des deux côtés → la référence vaut son modèle'
    );
    // Et sans cela, elle est plus lente : le verdict serait faux dans le bon sens.
    ok(
      (combatDeLigne(ref, null, vide) ?? 0) < (combatDeLigne(modele, lead, vide) ?? 0),
      "sans reprendre le lead, elle traîne — et l'outil déclarerait tuné à tort"
    );

    // ⚠️⚠️ **ELLE EST REPOSÉE AVANT L'ANALYSE, PAS APRÈS.** Elle ne l'était
    // qu'à la fin d'`analyser()` : l'analyse tournait donc contre la référence
    // de la fois PRÉCÉDENTE, et le verdict avait une analyse de retard. Cas
    // observé : Chilling à +220 des deux côtés, on monte à +221, on analyse, on
    // redescend à +220 — la référence restait à +221, jouait devant nous, et le
    // buff de vitesse était écrit un tick trop loin. Un SECOND clic sur
    // « Relancer », sans rien changer, donnait la bonne réponse.
    {
      // Une référence PÉRIMÉE : son modèle a changé de vitesse depuis.
      const perimee: Ligne = { ...ligneReference(modele, [modele], vide), runeSpeed: 200 };
      const aJour: Ligne = { ...modele, runeSpeed: 150 };
      ok(
        combatDeLigne(perimee, null, vide) !== combatDeLigne(aJour, null, vide),
        'une référence périmée ne vaut PLUS son modèle — c’est ce qui faussait le verdict'
      );
      // Rebâtie sur le modèle du moment, elle le vaut à nouveau.
      const rebatie = ligneReference(aJour, [aJour], vide);
      egal(
        combatDeLigne(rebatie, null, vide),
        combatDeLigne(aJour, null, vide),
        'rebâtie sur le modèle du MOMENT, elle vaut exactement son modèle'
      );
    }

    // ⚠️ Et l'analyse doit recevoir CETTE liste-là. Contrôle de source : c'est
    // la seule façon de voir la régression revenir, `analyser()` étant un
    // callback de hook que le dépôt ne sait pas monter.
    {
      const source = readFileSync('src/hooks/useSpeedTune.ts', 'utf8');
      ok(
        /const plateau = plateauDeLignes\(lignesAnalysees, leads\)/.test(source),
        'l’analyse reçoit la liste où la référence vient d’être rebâtie, pas `lignes` tel quel'
      );
      // ⚠️ Et elle est posée EN FIN de liste, comme le fait `analyseAuto` : à
      // vitesse égale c'est l'ordre du tableau qui départage, et le cas qui a
      // révélé le défaut est précisément une égalité. Deux placements
      // différents trancheraient l'égalité dans deux sens.
      ok(
        /lignes\.filter\(\(l\) => !l\.reference && l\.uid !== uidRef\), ligneReference\(modele\)\]/.test(source),
        'la référence rebâtie est posée en FIN de liste, comme le fait `analyseAuto`'
      );
    }

    // ⚠️⚠️ **SON IDENTIFIANT NE PEUT PAS ÊTRE CELUI D'UN VRAI ADVERSE.** Elle
    // portait l'uid ordinaire de son monstre : quand le plus rapide de ton
    // équipe se retrouvait aussi en face (un miroir, cas courant), poser la
    // référence SUPPRIMAIT la ligne du vrai adverse et la remplaçait par une
    // copie de ton allié. Le verdict portait alors sur un plateau qui n'était
    // pas le tien, sans un mot à l'écran.
    const vraiAdverse = ligneVierge(eau, 'ennemi');
    ok(ref.uid !== vraiAdverse.uid, 'la référence et un vrai adverse du même monstre ont deux uid');
    egal(ref.uid, uidReference(eau.id), 'et c’est le constructeur partagé qui le donne');
    // ⚠️ Le MÊME constructeur des deux côtés : l'écran passe cet uid à
    // l'analyse (`idReference`), et ce qu'elle écrit doit retomber sur cette
    // ligne. Deux constructions séparées, et le résultat n'atterrit nulle part.
    ok(
      /uidReference\(/.test(readFileSync('src/hooks/useSpeedTune.ts', 'utf8')),
      'l’écran passe à l’analyse l’uid construit par la même fonction'
    );
  }

  // Ce que l'analyse écrit atterrit bien sur les lignes.
  {
    const l: Ligne = ligneVierge(monstre(5, 'Cible', 100), 'allie');
    const mods = new Map([['allie:5', { atbMod: { 6: 45 }, speedMod: { 7: 30 }, casesAuto: { atb: { 6: 45 }, speed: { 7: 30 } } }]]);
    const [apres] = appliquerMods([l], mods);
    egal(JSON.stringify(apres.atbMod), '{"6":45}', 'la grille des barres reçoit ce qui a été calculé');
    egal(JSON.stringify(apres.speedMod), '{"7":30}', 'et celle des buffs aussi');
  }

  // Les sorts d'un camp s'en vont avec sa composition.
  {
    const choix = { 'allie:1': 'A', 'ennemi:2': 'B' };
    egal(JSON.stringify(oublierCamp(choix, 'allie')), '{"ennemi:2":"B"}', "l'import d'un deck oublie les sorts du camp");
  }

  // L'ordre rangé à la main s'en va avec « Ton équipe » : sinon le deck suivant
  // y entrait dans l'ordre de ses slots, et son leader passait « premier »
  // quelle que soit sa vitesse.
  {
    const range = { voulu: ['allie:3', 'allie:1#2', 'allie:1'], range: true };
    const apres = ordreApresImport('allie', range);
    egal(apres.range, false, "importer dans « Ton équipe » rend l'ordre aux vitesses");
    egal(apres.voulu.length, 0, "et vide l'ordre de l'équipe précédente, tours ajoutés compris");
    egal(ordreApresImport('ennemi', range), range, "un import en face ne touche pas l'ordre de « Ton équipe »");
  }

  // Une vitesse de combat inconnue (base absente) ne casse rien.
  {
    const sansBase: Ligne = ligneVierge({ id: 9, com2usId: 9, name: '?', stats: {} } as unknown as Monster, 'allie');
    egal(combatDeLigne(sansBase, null, vide), null, 'pas de base → pas de vitesse, et surtout pas 0');
    egal(tuneDe([sansBase], leads, vide, {}).length, 0, 'il est écarté du moteur');
  }

  // L'estimation des buffs ne touche pas une case déjà remplie.
  {
    const chilling: Ligne = {
      ...ligneVierge(monstre(20711, 'Chilling', 101), 'allie'),
      runeSpeed: 100,
      sets: ['will'],
      cumulsPassif: 1,
    };
    const donnees: DonneesKit = {
      kits: new Map(),
      sorts: new Map(),
      passifs: new Map([
        [
          20711,
          [
            {
              nom: 'The Cunning',
              texte: '',
              amplifieBuff: null,
              gain: { valeur: 20, pourcent: false, plafond: null, parCumul: true, cumulEquipe: false, releve: true },
              buff: false,
              barre: null,
              tourSupp: false,
              inconnu: false,
            },
          ],
        ],
      ]),
    };
    egal(estimerCumuls([chilling], donnees)[0].cumulsPassif, 1, 'un compte saisi reste intact');
    const vierge = { ...chilling, cumulsPassif: undefined };
    egal(estimerCumuls([vierge], donnees)[0].cumulsPassif, 1, "une case jamais touchée reçoit l'estimation (Volonté)");
  }
}

export function testSpeedTuneResetAtb() {
  titre('Speed tuning — remise à zéro exacte, Tablo et Fast Pace');
  const fiche = (id: number): DetailMonstre => JSON.parse(readFileSync('public/data/skills/' + id + '.json', 'utf8'));
  const tablo = sortsVitesse(fiche(21314)).find(s => s.nom === 'Returned Dice')!;
  const fast = sortsVitesse(fiche(1000214)).find(s => s.nom === 'Fast Pace')!;
  egal(tablo.effet, { atbTousAZero: true, buffEquipe: 30, buffEquipeSansSoi: true }, 'Returned Dice : zéro sur les deux camps, buff sur les autres alliés (portée confirmée par la fiche)');
  egal([tablo.cooldown, tablo.chance, tablo.neutre], [5, null, false], 'Tablo : recharge maxée à cinq tours, remise à zéro garantie');
  egal(fast.effet, { atbTousAZero: true, atbTous: 100, buffAllie: 30 }, 'Fast Pace : zéro, puis +100 sur les deux camps, buff ciblé');
  egal([fast.cooldown, fast.chance, fast.neutre], [4, null, false], 'Fast Pace : recharge maxée à quatre tours, sans chance inventée');
  ok(fast.optionArbre === true, 'Fast Pace est une option à choisir, pas le chemin supposé de tous les Homunculus lumière');
  ok(sortsVitesse(fiche(1000204)).some(s => s.nom === 'Fast Pace'), 'Fast Pace aussi disponible sur la forme non éveillée lumière');
  ok(!sortsVitesse(fiche(1000215)).some(s => s.nom === 'Fast Pace'), 'Fast Pace absent de l’Homunculus ténèbres');
  for (const camp of ['allie', 'ennemi'] as const) {
    const adverse = camp === 'allie' ? 'ennemi' : 'allie';
    const plateau: TuneMonstre[] = [
      { id: 'lanceur', combat: 2000, camp, sort: { ...tablo.effet, cooldown: 5 } },
      { id: 'partenaire', combat: 1600, camp },
      { id: 'adverse', combat: 1800, camp: adverse },
    ];
    const sim = simuler(plateau, 2);
    egal(sim.lignes.filter(l => l.id !== 'lanceur').map(l => l.trajectoire[0]), [0, 0], camp + ' : toutes les jauges retombent exactement à zéro, même au-dessus de 100');
    egal(sim.actions.map(a => a.id), ['lanceur', 'partenaire'], camp + ' : le buff des autres alliés départage le deuxième tick');
    egal(sim.lignes.map(l => l.effetSpeed[2] ?? 0), [0, 30, 0], camp + ' : Tablo ne reçoit pas son propre buff, ni l’adverse');
    const tresHaut = simuler(plateau.map(m => ({ ...m, combat: m.combat * 10 })), 1);
    egal(tresHaut.lignes.find(l => l.id === 'adverse')!.trajectoire[0], 0, camp + ' : remise à zéro exacte même à 1260 %, sans sentinelle −999');
    const rempli = simuler(plateau.map(m => m.id === 'lanceur' ? { ...m, sort: { ...fast.effet, ciblesAllie: ['partenaire'], cooldown: 4 } } : m), 2);
    egal(rempli.lignes.filter(l => l.id !== 'lanceur').map(l => l.trajectoire[0]), [100, 100], camp + ' : Fast Pace fixe les deux camps à 100, sans conserver le surplus');
    egal(rempli.lignes.find(l => l.id === 'lanceur')!.effetAtb[1], 100, camp + ' : le lanceur reçoit lui aussi les 100 points après sa remise à zéro');
    egal(rempli.lignes.map(l => l.effetSpeed[2] ?? 0), [0, 30, 0], camp + ' : seul l’allié ciblé reçoit le buff de Fast Pace');
    const surSoi = simuler([{ ...plateau[0], sort: { ...fast.effet, ciblesAllie: ['lanceur'], cooldown: 4 } }, ...plateau.slice(1)], 2);
    egal(surSoi.lignes.map(l => l.effetSpeed[2] ?? 0), [30, 0, 0], camp + ' : Fast Pace permet aussi de se viser soi-même');
  }
  const modifie = (v: number) => simuler([{ id: 'cible', combat: 200, camp: 'allie', atbMod: { 8: v } }], 8).lignes[0].trajectoire[7];
  egal(modifie(-100), 12, 'une jauge à 112 % conserve 12 % après −100 points');
  egal(modifie(-999), 0, '−999 points vident cette jauge sans passer sous zéro');

  const corpus = JSON.parse(readFileSync('public/data/monsters.json', 'utf8')) as { monsters: Monster[] };
  const monstres = new Map(corpus.monsters.map(m => [m.com2usId, m]));
  const donnees: DonneesKit = { kits: new Map(), sorts: new Map(), passifs: new Map() };
  for (const id of [21314, 1000214]) {
    donnees.kits.set(id, kitVitesse(fiche(id)));
    donnees.sorts.set(id, sortsVitesse(fiche(id)));
  }
  egal(sortRetenu({ id: 'homu', monster: monstres.get(1000214)!, runeSpeed: 220 }, donnees), null, 'l’analyse simple ne présume pas du chemin Fast Pace');
  for (const [id, nom] of [[21314, 'Returned Dice'], [1000214, 'Fast Pace']] as const) {
    const lignes = [
      { ...ligneVierge(monstres.get(id)!, 'allie'), runeSpeed: 250 },
      { ...ligneVierge(monstres.get(15311)!, 'allie'), runeSpeed: 160 },
      { ...ligneVierge(monstres.get(15311)!, 'ennemi'), runeSpeed: 220, atbMod: { 2: -20 } },
    ];
    const choix = { sort: { [lignes[0].uid]: nom, [lignes[1].uid]: '' }, cible: { [lignes[0].uid]: lignes[1].uid } };
    const leads = { allie: null, ennemi: null };
    const analyser = (ls: Ligne[]) => analyseAutomatique(plateauDeLignes(ls, leads), 0, donnees, { choix, horizon: 15 });
    const premier = analyser(lignes);
    const ennemi = premier.mods.get(lignes[2].uid)!;
    ok(!!ennemi?.atbAuto && Object.keys(ennemi.atbAuto).length > 0, nom + ' : les effets globaux sont écrits sur un vrai adverse');
    egal(ennemi?.atbMod[2], -20, nom + ' : la correction manuelle adverse reste à son tick');
    const appliquees = appliquerMods(lignes, premier.mods);
    const simulation = simuler(tuneDe(appliquees, leads, donnees, choix), 15);
    egal(premiersTours(simulation).filter(a => a.camp === 'allie').map(a => ({ id: a.id, tick: a.tick })), premier.ordre, nom + ' : analyse et tableau affichent le même ordre');
    const relance = analyser(appliquees);
    egal([...relance.mods], [...premier.mods], nom + ' : relancer ne déplace ni ne double les effets adverses');
    const retire = analyseAutomatique(plateauDeLignes(appliquees, leads), 0, donnees, { choix: { sort: { ...choix.sort, [lignes[0].uid]: '' } }, horizon: 15 });
    egal(retire.mods.get(lignes[2].uid)?.atbMod, { 2: -20 }, nom + ' : retirer le sort efface seulement ses cases automatiques adverses');
    const tick = Number(Object.keys(ennemi.atbAuto!)[0]);
    const corrigee = modifierMod(appliquees[2], 'atbMod', tick, 0);
    egal(corrigee.atbAuto?.[tick], undefined, nom + ' : une saisie de zéro cesse d’être une case automatique');
    const manuel = analyser([appliquees[0], appliquees[1], corrigee]);
    egal(manuel.mods.get(lignes[2].uid)?.atbMod[tick] ?? corrigee.atbMod[tick], 0, nom + ' : la relance conserve le zéro saisi explicitement');

    // ⚠️ PROVENANCE DES CASES, tous camps : ce que l'analyse écrit est
    // automatique ; une saisie, même au même chiffre, devient saisie.
    const allie = appliquees[1];
    ok(Object.keys(allie.atbMod).length + Object.keys(allie.speedMod).length > 0, nom + ' : l’analyse écrit dans la grille de l’allié');
    egal(casesSaisies(allie), { atb: {}, speed: {} }, nom + ' : tout ce qu’elle y écrit est automatique');
    const [tAllie, vAllie] = Object.entries(allie.atbMod).length
      ? [Number(Object.keys(allie.atbMod)[0]), Object.values(allie.atbMod)[0]]
      : [Number(Object.keys(allie.speedMod)[0]), Object.values(allie.speedMod)[0]];
    const champ = Object.entries(allie.atbMod).length ? 'atbMod' : 'speedMod';
    const resaisie = modifierMod(allie, champ, tAllie, vAllie);
    egal(casesSaisies(resaisie)![champ === 'atbMod' ? 'atb' : 'speed'][tAllie], vAllie, nom + ' : la même valeur, saisie, devient une case saisie');
    egal(casesSaisies(appliquees[2])!.atb[2], -20, nom + ' : la correction adverse est une case saisie');
    egal(casesSaisies(relance.mods.size ? appliquerMods(appliquees, relance.mods)[1] : allie), { atb: {}, speed: {} }, nom + ' : une relance garde la provenance');
  }
  // Une ligne enregistrée avant le marquage : provenance inconnue si ses grilles
  // ne sont pas vides.
  {
    const ancienne = { ...ligneVierge(monstres.get(15311)!, 'allie'), casesAuto: undefined, speedMod: { 3: 30 } };
    egal(casesSaisies(ancienne), null, 'une grille non vide sans provenance est de provenance inconnue');
    egal(casesSaisies({ ...ancienne, speedMod: {} }), { atb: {}, speed: {} }, 'une grille vide n’a rien à départager');
  }
}

// ⚠️ **Un sort « sur un allié » peut en viser PLUSIEURS.** Judgment Storm (S3 de
// Driana) agit sur les 4 monstres du terrain aux PV les plus bas : lesquels
// dépend du combat, d'où une cible à choix multiple, bornée à 4.
export function testSpeedTuneCiblesMultiples() {
  titre('speed tuning · sort à plusieurs cibles (Judgment Storm de Driana)');
  const fiche = (id: number): DetailMonstre => JSON.parse(readFileSync('public/data/skills/' + id + '.json', 'utf8'));

  // Kit : la curation `CIBLES_ALLIEES_CONNUES` est la seule chose qui dit « 4 » —
  // les drapeaux SWARFARM (`aoe=false, surSoi=false`) sont ceux d'un sort mono-cible.
  for (const id of [34213, 34203]) {
    const storm = sortsVitesse(fiche(id)).find((s) => s.nom === 'Judgment Storm')!;
    egal(storm.ciblesMax, 4, id + ' : Judgment Storm vise jusqu’à 4 alliés');
    egal(storm.effet.atbAllie, 50, id + ' : +50 % de barre à chaque allié visé');
  }
  const agilite = sortsVitesse(fiche(21002)).find((s) => s.nom === "Rabbit's Agility")!;
  egal(agilite.ciblesMax, undefined, 'un sort « sur un allié » ordinaire garde une seule cible');

  // Lecture de la cible désignée : une chaîne enregistrée avant reste valable.
  egal(ciblesDesignees('a'), ['a'], 'une cible simple, enregistrée avant les sorts multi-cibles, se relit');
  egal(ciblesDesignees(''), undefined, 'une chaîne vide = le défaut');
  egal(ciblesDesignees([]), undefined, 'une liste vide = le défaut');
  egal(ciblesDesignees(['a', 'b']), ['a'], 'un sort mono-cible ne garde que le premier allié désigné');
  egal(ciblesDesignees(['a', 'b', 'c', 'd', 'e'], 4), ['a', 'b', 'c', 'd'], 'jamais plus de cibles que le sort n’en touche');

  // Moteur : chaque allié désigné reçoit la barre ET le buff ; les autres rien.
  {
    const m = (id: string, combat: number): TuneMonstre => ({ id, combat, camp: 'allie' });
    const sim = simuler(
      [{ ...m('lanceur', 300), sort: { atbAllie: 50, buffAllie: 30, ciblesAllie: ['a', 'c'] } }, m('a', 100), m('b', 100), m('c', 100)],
      12
    );
    const ligne = (id: string) => sim.lignes.find((l) => l.id === id)!;
    egal(['a', 'c'].map((id) => Object.values(ligne(id).effetAtb)[0]), [50, 50], 'les deux alliés désignés reçoivent la barre');
    ok(['a', 'c'].every((id) => Object.keys(ligne(id).effetSpeed).length > 0), 'et le buff du même sort');
    egal(Object.keys(ligne('b').effetAtb).length + Object.keys(ligne('b').effetSpeed).length, 0, "l'allié non désigné ne reçoit rien");
  }

  // Branchement : de la cible choisie à l'écran (`choix.cible`) aux grilles écrites par l'analyse.
  {
    const corpus = JSON.parse(readFileSync('public/data/monsters.json', 'utf8')) as { monsters: Monster[] };
    const monstres = new Map(corpus.monsters.map((x) => [x.com2usId, x]));
    const donnees: DonneesKit = { kits: new Map([[34213, kitVitesse(fiche(34213))]]), sorts: new Map([[34213, sortsVitesse(fiche(34213))]]), passifs: new Map() };
    const autres = corpus.monsters.filter((x) => x.com2usId !== 34213).slice(0, 4);
    const lignes = [
      { ...ligneVierge(monstres.get(34213)!, 'allie'), runeSpeed: 250 },
      ...autres.map((x) => ({ ...ligneVierge(x, 'allie'), runeSpeed: 40 })),
    ];
    egal(new Set(lignes.map((l) => l.uid)).size, 5, 'cinq alliés distincts');
    const [driana, a, b, c, d] = lignes.map((l) => l.uid);
    const leads = { allie: null, ennemi: null };
    const recu = (cible: ChoixSorts['cible']) => {
      const choix: ChoixSorts = { sort: { [driana]: 'Judgment Storm', [a]: '', [b]: '', [c]: '', [d]: '' }, cible };
      const r = analyseAutomatique(plateauDeLignes(lignes, leads), 0, donnees, { choix, horizon: 15 });
      return [a, b, c, d].map((uid) => Object.values(r.mods.get(uid)?.atbMod ?? {}).includes(50));
    };
    egal(recu({ [driana]: [a, c, d] }), [true, false, true, true], 'trois alliés désignés : chacun reçoit +50 %, le quatrième rien');
    egal(recu({ [driana]: b }), [false, true, false, false], 'une cible simple enregistrée avant reste appliquée');
    egal(recu({ [driana]: [a, b, c, d, driana] }).filter(Boolean).length, 4, 'au-delà de 4 désignés, seuls les 4 premiers comptent');
  }

  // Un plan enregistré (équipe, export vers l'Optimizer) se relit avec une liste de cibles.
  const plan = {
    version: 1,
    lignes: [
      { uid: 'allie:1', camp: 'allie', monsterId: 1, runeSpeed: 100, swift: false, artefactBuff: 0, cumulsPassif: 0, lead: 0, atb: {}, speed: {} },
      { uid: 'allie:2', camp: 'allie', monsterId: 2, runeSpeed: 90, swift: false, artefactBuff: 0, cumulsPassif: 0, lead: 0, atb: {}, speed: {} },
    ],
    choix: { cible: { 'allie:1': ['allie:1', 'allie:2'], 'allie:2': 'allie:1' } },
    ordre: ['allie:1', 'allie:2'],
    leads: { allie: null, ennemi: null },
    origine: {},
    referenceGains: {},
  };
  ok(planSpeedTuneValide(plan), 'un plan aux cibles multiples se relit, à côté d’une cible simple');
  ok(!planSpeedTuneValide({ ...plan, choix: { cible: { 'allie:1': [1] } } }), 'une liste de cibles illisible écarte le plan');
}

// ⚠️ **Le JEU choisit parfois l'allié d'un sort « sur un allié ».** Breeze dit
// « the ally with the lowest Attack Bar », Tactical Bomb et Launch Order « the
// ally with the highest Attack Bar » : le joueur ne vise pas, la cible ne se
// désigne donc pas (`EffetSort.cibleDuJeu`, curé par `CIBLE_DU_JEU_CONNUES`).
export function testSpeedTuneCibleDuJeu() {
  titre('speed tuning · cible choisie par le jeu (Breeze, Tactical Bomb, Launch Order)');
  const fiche = (id: number): DetailMonstre => JSON.parse(readFileSync('public/data/skills/' + id + '.json', 'utf8'));
  const PAR_BARRE = /the ally with the (lowest|highest) Attack Bar/;

  // Kit : chaque entrée de la table sur sa VRAIE fiche. Retirée de la table, le
  // sort redevient un sort que l'on vise et sa ligne échoue.
  const CURES: [number, string, 'barreBasse' | 'barreHaute', number][] = [
    [21011, 'Breeze', 'barreBasse', 15], // Remy
    [21012, 'Breeze', 'barreBasse', 15], // Racuni
    [21013, 'Breeze', 'barreBasse', 15], // Raviti
    [21014, 'Breeze', 'barreBasse', 15], // Dova
    [21015, 'Breeze', 'barreBasse', 15], // Kroa
    [27411, 'Tactical Bomb', 'barreHaute', 25], // Ezio
    [27911, 'Launch Order', 'barreHaute', 25], // Lionel
  ];
  for (const [id, nom, cible, valeur] of CURES) {
    const detail = fiche(id);
    const sort = sortsVitesse(detail).find((s) => s.nom === nom)!;
    const prose = detail.competences.find((c) => c.nom === nom)!.description ?? '';
    egal(PAR_BARRE.exec(prose)?.[1], cible === 'barreBasse' ? 'lowest' : 'highest', `${id} ${nom} : la prose dit quelle barre le jeu choisit`);
    egal([sort.effet.cibleDuJeu, sort.effet.atbAllie], [cible, valeur], `${id} ${nom} : +${valeur} % à l’allié que le jeu choisit`);
    ok(!cibleADesigner(sort), `${id} ${nom} : rien à désigner`);
  }
  egal(sortsVitesse(fiche(21005)).find((s) => s.nom === 'Breeze')!.effet.cibleDuJeu, 'barreBasse', 'la forme non éveillée porte la même compétence');

  // Les contrôles : un sort que le joueur vise reste à désigner — et un sort
  // dont le jeu choisit la cible selon les PV aussi, faute de connaître les PV.
  for (const [id, nom, raison] of [
    [21012, "Rabbit's Agility", '« an ally » : le joueur vise'],
    [29012, 'Gold Please!', '« the target ally » : le joueur vise'],
    [13233, 'Attack!', '« the ally with the lowest HP ratio » : dépend du combat'],
    [34213, 'Judgment Storm', '« 4 targets with the worst HP conditions » : dépend du combat'],
  ] as const) {
    const sort = sortsVitesse(fiche(id)).find((s) => s.nom === nom)!;
    egal(sort.effet.cibleDuJeu, undefined, `${nom} — ${raison}`);
    ok(cibleADesigner(sort), `${nom} : la cible se désigne`);
  }
  ok(!cibleADesigner(null) && !cibleADesigner({ effet: { atbEquipe: 30 } }) && cibleADesigner({ effet: { buffAllie: 30 } }),
    'ni sort, ni sort de zone : rien à désigner ; un buff sur un allié se vise');

  // ⚠️ Garde pour le contenu À VENIR, pas une règle de calcul : tout sort actif
  // rangé « sur un allié » dont la prose porte l'une de ces deux phrases doit
  // être dans la table. Un nouveau monstre qui la porte fait échouer ce bloc —
  // sa prose se lit alors à la main avant d'entrer dans la table.
  {
    const oublies: string[] = [];
    let vus = 0;
    for (const f of readdirSync('public/data/skills')) {
      if (!f.endsWith('.json')) continue;
      const detail: DetailMonstre = JSON.parse(readFileSync('public/data/skills/' + f, 'utf8'));
      const sorts = sortsVitesse(detail);
      for (const c of detail.competences) {
        if (c.passif || !PAR_BARRE.test(c.description ?? '')) continue;
        const sort = sorts.find((s) => s.nom === c.nom && s.slot === c.slot);
        if (!sort || !(sort.effet.atbAllie || sort.effet.buffAllie)) continue;
        vus++;
        if (!sort.effet.cibleDuJeu) oublies.push(`${f} ${c.nom}`);
      }
    }
    egal(oublies, [], 'corpus : aucun sort « allié à la barre la plus basse / haute » hors de la table');
    egal(vus, 14, 'corpus : les sept compétences curées, sous leurs deux formes');
  }

  // Moteur : au 1ᵉʳ tour du lanceur (tick 5), « bas » est à 35 % et « haut » à 84 %.
  {
    const m = (id: string, combat: number): TuneMonstre => ({ id, combat, camp: 'allie' });
    const recoit = (cibleDuJeu: 'barreBasse' | 'barreHaute' | undefined, cible?: string) => {
      const sim = simuler([
        { ...m('lanceur', 300), sort: { atbAllie: 40, cibleDuJeu, ciblesAllie: cible ? [cible] : undefined } },
        m('bas', 100),
        m('haut', 240),
      ], 6);
      return sim.lignes.filter((l) => Object.keys(l.effetAtb).length > 0).map((l) => l.id);
    };
    egal(recoit('barreBasse'), ['bas'], 'barre la plus basse : l’allié le plus en retard reçoit');
    egal(recoit('barreHaute'), ['haut'], 'barre la plus haute : l’allié le plus avancé reçoit');
    egal(recoit('barreBasse', 'haut'), ['bas'], 'une cible désignée ne détourne pas un sort dont le jeu choisit la cible');
    egal(recoit('barreHaute', 'bas'), ['haut'], '… dans les deux sens');
    egal(recoit('barreBasse', 'lanceur'), ['bas'], '… et le lanceur ne se désigne pas non plus');
    egal(recoit(undefined, 'haut'), ['haut'], 'contrôle : un sort que le joueur vise suit la cible désignée');
    // Règle donnée par l'utilisateur (2026-12-11), pas un relevé chiffré : le
    // lanceur s'exclut tant qu'il reste un autre allié, et reçoit son sort s'il
    // est seul dans son camp.
    const seul = (sort: EffetSort) =>
      Object.values(simuler([{ ...m('lanceur', 300), sort }, { id: 'adverse', combat: 250, camp: 'ennemi' }], 6).lignes[0].effetAtb);
    egal(seul({ atbAllie: 40, cibleDuJeu: 'barreBasse' }), [40], 'règle donnée : seul dans son camp, le lanceur reçoit son propre sort');
    egal(seul({ atbAllie: 40, cibleDuJeu: 'barreHaute' }), [40], '… quelle que soit la barre que le jeu choisit');
    egal(seul({ atbAllie: 40 }), [], 'contrôle : un sort que l’on vise ne revient pas au lanceur sans qu’on l’ait désigné');
  }

  // Analyse : rien d'indécis, et une cible désignée (écran, plan, bot) ne change rien.
  {
    const corpus = JSON.parse(readFileSync('public/data/monsters.json', 'utf8')) as { monsters: Monster[] };
    const monstres = new Map(corpus.monsters.map((x) => [x.com2usId, x]));
    const ids = [21015, 18311, 29012];
    const donnees: DonneesKit = {
      kits: new Map(ids.map((id) => [id, kitVitesse(fiche(id))])),
      sorts: new Map(ids.map((id) => [id, sortsVitesse(fiche(id))])),
      passifs: new Map(),
    };
    // Kroa la plus rapide ; Yeji and Sapsaree nettement la plus lente des deux autres.
    const lignes = ids.map((id, i) => ({ ...ligneVierge(monstres.get(id)!, 'allie'), runeSpeed: [300, 260, 200][i] }));
    const [kroa, mihyang, yeji] = lignes.map((l) => l.uid);
    const analyse = (sort: string, cible?: ChoixSorts['cible']) =>
      analyseAutomatique(plateauDeLignes(lignes, { allie: null, ennemi: null }), 0, donnees, {
        choix: { sort: { [kroa]: sort, [mihyang]: '', [yeji]: '' }, cible },
        horizon: 15,
      });
    // Breeze repart à chaque tour de Kroa : on lit qui reçoit le PREMIER +15 %,
    // puis les grilles entières, tick par tick.
    const premier = (r: ReturnType<typeof analyse>) => {
      const tick = (uid: string) =>
        Math.min(...Object.entries(r.mods.get(uid)?.atbMod ?? {}).filter(([, v]) => v === 15).map(([t]) => Number(t)), Infinity);
      return tick(mihyang) < tick(yeji) ? 'Mihyang' : tick(yeji) < tick(mihyang) ? 'Yeji and Sapsaree' : 'personne';
    };
    const grilles = (r: ReturnType<typeof analyse>) => [...r.mods].map(([uid, m]) => [uid, m.atbMod, m.speedMod]);
    const breeze = analyse('Breeze');
    ok(!breeze.cibleIndecise, 'Breeze sans cible désignée : le verdict ne repose sur aucun choix de l’app');
    egal(premier(breeze), 'Yeji and Sapsaree', 'Breeze va d’abord à la barre la plus basse (la plus lente des deux)');
    const detourne = analyse('Breeze', { [kroa]: mihyang });
    egal(premier(detourne), 'Yeji and Sapsaree', 'une cible enregistrée avant pour Breeze ne le détourne plus');
    egal(grilles(detourne), grilles(breeze), '… les grilles écrites sont celles de l’analyse sans cible, tick par tick');
    const gold = analyseAutomatique(plateauDeLignes(lignes, { allie: null, ennemi: null }), 0, donnees, {
      choix: { sort: { [kroa]: '', [mihyang]: '', [yeji]: 'Gold Please!' } },
      horizon: 15,
    });
    ok(gold.cibleIndecise, 'contrôle : Gold Please! sans cible désignée reste indécis');
  }
}

// ⚠️ **SWARFARM range parfois « sur un allié » un gain de barre qui n'en est pas
// un** (`aoe=false, surSoi=false`) : la prose parle de la barre du lanceur
// (« your Attack Bar »), d'un allié que le sort impose, ou du lanceur EN PLUS de
// l'allié visé. Curé par identifiant (`ATB_ALLIE_A_TORT_CONNUS`) : sans la
// table, l'analyse lançait ces sorts pour donner à un allié une barre que le jeu
// ne lui donne pas.
export function testSpeedTuneAllieATort() {
  titre('speed tuning · gains de barre rangés à tort « sur un allié »');
  const fiche = (id: number): DetailMonstre => JSON.parse(readFileSync('public/data/skills/' + id + '.json', 'utf8'));
  const sortDe = (id: number, nom: string) => sortsVitesse(fiche(id)).find((s) => s.nom === nom)!;
  const proseDe = (id: number, nom: string) => fiche(id).competences.find((c) => c.nom === nom)!.description ?? '';

  // Kit : chaque entrée de la table sur sa VRAIE fiche — la phrase qui fait foi,
  // puis ce que le kit en lit. Retirée de la table, la compétence redonne sa
  // barre à un allié et sa ligne échoue.
  const SOI_SELON_COMBAT = /increases your Attack Bar by the proportion of the enemy's HP lost/;
  const SOI_RETIRE = /Your Attack Bar increases by the enemy's Attack Bar decreased/;
  const SOI_AUSSI = /increases your and the target's Attack Bar by 50% each/;
  const CURES: [number, string, RegExp, EffetSort, string][] = [
    [18912, 'Aura of Dawn', /your Attack Bar increases by 10% per harmful effect/, { atbSoi: 10 }, 'Brandia : sa barre, pas celle d’un allié'],
    [11713, 'Thunder Smash', /On Critical Hit, this attack will increase your Attack Bar by 30%/, { atbSoi: 30 }, 'Anduril : sa barre'],
    [17915, 'Shatter', /Your Attack Bar will increase by 15% each/, { atbSoi: 15 }, 'Craka : sa barre'],
    [25604, 'Wise Owl Soul', SOI_AUSSI, { atbAllie: 50, atbSoi: 50 }, 'Totemist de lumière : l’allié visé et le lanceur'],
    [25614, 'Wise Owl Soul', SOI_AUSSI, { atbAllie: 50, atbSoi: 50 }, 'Ella : l’allié visé et le lanceur'],
    [15511, 'Delicate Whip', SOI_SELON_COMBAT, {}, 'Su : sa barre, d’une valeur qui dépend du combat — rien de compté'],
    [26112, 'Jet Attack', /additionally increases your Attack Bar by up to 50% in proportion to the enemy's HP lost/, { atbSoi: 50 }, 'Claire : ses +50 % sûrs restent, le surplus selon les PV n’est pas compté'],
    [27511, 'Elite Ambusher', SOI_RETIRE, { atbEnnemi: 25 }, 'Bayek d’eau : sa barre, de ce que l’adverse a perdu — rien de compté'],
    [27514, 'Elite Ambusher', SOI_RETIRE, { atbEnnemi: 25 }, 'Bayek de lumière : de même'],
    [22014, 'Lightning Flash', /Chakram Dancer's Attack Bar will increase by 20% each/, { atbSoi: 10 }, 'Bailey : les +20 % sont pour la Chakram Dancer qui attaque avec lui, pas pour un allié au choix'],
  ];
  for (const [id, nom, phrase, attendu, quoi] of CURES) {
    ok(phrase.test(proseDe(id, nom)), `${id} ${nom} : la prose dit à qui va la barre`);
    egal(sortDe(id, nom).effet, attendu, `${id} ${nom} — ${quoi}`);
  }
  egal(sortDe(11703, 'Thunder Smash').effet, { atbSoi: 30 }, 'la forme non éveillée porte la même compétence');
  ok(sortDe(15511, 'Delicate Whip').neutre, 'Delicate Whip ne fait plus rien pour la vitesse');
  ok(cibleADesigner(sortDe(25614, 'Wise Owl Soul')), 'Wise Owl Soul : l’allié reste à désigner');
  for (const [id, nom] of CURES.filter(([, nom]) => nom !== 'Wise Owl Soul')) {
    ok(!cibleADesigner(sortDe(id, nom)), `${id} ${nom} : aucun allié à désigner`);
  }

  // « soi » : compté comme les autres éléments de la famille, dont la fiche
  // marque bien `surSoi`. C'est ce qui fonde la valeur retenue.
  egal(sortDe(18912, 'Aura of Dawn').effet, sortDe(18914, 'Aura of Dawn').effet, 'Aura of Dawn : Brandia comme Elenoa');
  egal(sortDe(17915, 'Shatter').effet, sortDe(17912, 'Shatter').effet, 'Shatter : Craka comme Raki');
  egal(sortDe(11713, 'Thunder Smash').effet, sortDe(11712, 'Fire Smash').effet, 'Thunder Smash : Anduril comme Tagaros (Fire Smash)');

  // Les contrôles : un gain qui va bien à un allié reste à désigner.
  egal(sortDe(12033, 'Concentrated Attack').effet, { atbAllie: 36 }, 'Concentrated Attack (Moria) — « the ally’s Attack Bar will be recovered » : la prose ne dit pas qui attaque avec elle, rien de changé');
  for (const [id, nom] of [[12033, 'Concentrated Attack'], [29012, 'Gold Please!'], [29115, 'Horn of Fate']] as const) {
    ok(cibleADesigner(sortDe(id, nom)), `${nom} : la cible se désigne toujours`);
  }

  // ⚠️ Garde pour le contenu À VENIR, un SIGNAL et pas une règle de calcul : un
  // sort actif lu « sur un allié » dont aucune phrase de remplissage ne parle
  // d'un allié ni d'une cible, ou dont la prose dit « your and the target's »
  // sans que le lanceur reçoive, fait échouer ce bloc. Sa prose se lit alors à
  // la main avant d'entrer dans la table.
  {
    const phrases = (t: string) => t.replace(/\s+/g, ' ').split(/(?<=\.)\s+/).filter(Boolean);
    const sansAllie = (prose: string) => {
      const remplissages = phrases(prose).filter((p) => /attack bar/i.test(p) && /increas|recover|fill|restor/i.test(p));
      return remplissages.length > 0 && !remplissages.some((p) => /\b(ally|allies|target|targets)\b/i.test(p));
    };
    ok(sansAllie(proseDe(11713, 'Thunder Smash')) && sansAllie(proseDe(22014, 'Lightning Flash')), 'le signal relève une prose qui ne parle que de la barre du lanceur, ou d’un monstre nommé');
    ok(!sansAllie(proseDe(29012, 'Gold Please!')) && !sansAllie(proseDe(29115, 'Horn of Fate')), '… pas un sort qui vise un allié, ni un sort qui lui rend son tour sans parler de barre');
    const oublies: string[] = [];
    let lus = 0;
    for (const f of readdirSync('public/data/skills')) {
      if (!f.endsWith('.json')) continue;
      const detail: DetailMonstre = JSON.parse(readFileSync('public/data/skills/' + f, 'utf8'));
      const sorts = sortsVitesse(detail);
      for (const c of detail.competences) {
        const sort = c.passif ? undefined : sorts.find((s) => s.nom === c.nom && s.slot === c.slot);
        if (!sort?.effet.atbAllie) continue;
        lus++;
        const prose = c.description ?? '';
        if (sansAllie(prose)) oublies.push(`${f} ${c.nom} : aucune phrase ne parle d’un allié`);
        if (/your and the target's Attack Bar/i.test(prose) && !sort.effet.atbSoi) oublies.push(`${f} ${c.nom} : le lanceur reçoit aussi`);
      }
    }
    egal(oublies, [], 'corpus : aucun gain de barre lu « sur un allié » que sa prose ne donne pas à un allié');
    ok(lus >= 50, 'corpus : la garde a bien passé les sorts « sur un allié » au signal');
  }

  // Moteur, avec l'effet lu sur la vraie fiche : au 1ᵉʳ tour du lanceur, « bas »
  // est l'allié à la barre la plus basse.
  {
    const m = (id: string, combat: number): TuneMonstre => ({ id, combat, camp: 'allie' });
    const recoit = (sort: EffetSort) =>
      simuler([{ ...m('lanceur', 300), sort }, m('bas', 100), m('haut', 240)], 6)
        .lignes.filter((l) => Object.keys(l.effetAtb).length > 0)
        .map((l) => [l.id, ...Object.values(l.effetAtb)]);
    egal(recoit(sortDe(25614, 'Wise Owl Soul').effet), [['lanceur', 50], ['bas', 50]], 'Wise Owl Soul : +50 % à l’allié et +50 % à Ella');
    egal(recoit(sortDe(11713, 'Thunder Smash').effet), [['lanceur', 30]], 'Thunder Smash : +30 % à Anduril, plus rien à un allié');
    egal(recoit(sortDe(26112, 'Jet Attack').effet), [['lanceur', 50]], 'Jet Attack : +50 % à Claire, plus rien à un allié');
    egal(recoit(sortDe(15511, 'Delicate Whip').effet), [], 'Delicate Whip : personne ne reçoit de barre');
  }

  // Analyse : le sort n'est plus lancé d'office pour une barre qu'il ne donne pas.
  {
    const corpus = JSON.parse(readFileSync('public/data/monsters.json', 'utf8')) as { monsters: Monster[] };
    const monstres = new Map(corpus.monsters.map((x) => [x.com2usId, x]));
    const retenu = (id: number) => {
      const donnees: DonneesKit = { kits: new Map(), sorts: new Map([[id, sortsVitesse(fiche(id))]]), passifs: new Map() };
      return sortRetenu({ id: 'x', monster: monstres.get(id)!, runeSpeed: 0 }, donnees)?.nom ?? null;
    };
    egal(retenu(15511), null, 'Su : l’analyse ne lance plus Delicate Whip (il passait pour +100 % à un allié)');
    egal(retenu(25614), 'Wise Owl Soul', 'contrôle : Ella lance toujours Wise Owl Soul');
  }
}
