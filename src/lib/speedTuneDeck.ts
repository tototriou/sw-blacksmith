// Import d'un deck de siège (défense ou offense) dans le speed tuning.
// Calcul pur : une équipe de siège → les monstres à poser dans « Ton équipe »,
// avec leur vitesse de runes, et le lead à appliquer au camp.
//
// Voir docs/02-app/speed-tuning/, « Importer un deck de siège ».

import { Monster, SiegeSlot, SiegeTeam } from '../types';
import { LeadInfo, isLeadActif, leadPour, speedLeadOf, type RegleLead } from './speed';

// Propriété d'artéfact « Effet aug. VIT » (code 206 dans ARTIFACT_SUB) : elle
// AMPLIFIE le buff de vitesse, c'est exactement ce que le speed tuning appelle
// « Arté buff ». Les équipes importées d'un compte portent le `gear` de chaque
// monstre : la valeur se lit, elle n'a pas à être ressaisie.
const SUB_EFFET_VIT = 206;

// Somme sur les artéfacts du monstre : deux artéfacts peuvent chacun porter la
// propriété, et leurs effets s'ajoutent. L'équipement reçu d'un fichier
// d'équipes (`gearPartage`) compte aussi : c'est celui qui donne sa vitesse à
// l'équipe telle qu'on l'a reçue.
export function arteBuffDeSlot(slot: SiegeSlot): number | null {
  let total = 0;
  for (const art of (slot.gear ?? slot.gearPartage)?.artifacts ?? []) {
    for (const sub of art.subs) {
      if (sub.code === SUB_EFFET_VIT) total += sub.value;
    }
  }
  return total > 0 ? total : null;
}

export interface DeckImporte {
  // Dans l'ordre des slots (0 = leader), slots vides et monstres inconnus
  // écartés. `runeSpeed` vient du slot de siège : d'après la convention de
  // l'app, il contient DÉJÀ le Swift à plat (voir docs/02-app/transverse/).
  monstres: {
    monster: Monster;
    runeSpeed: number | null;
    artefactBuff: number | null;
    swift: boolean;
    // Les sets ACTIFS du slot. Le Swift a sa propre case parce qu'il change la
    // vitesse de combat ; les autres servent au comptage des buffs portés
    // (Volonté, Bouclier — voir speedTuneAuto.ts).
    sets: string[];
    // Le lead qui s'applique VRAIMENT à CE monstre (`siegeLeadFor`) : 21 pour un
    // allié Feu sous un lead « VIT alliés Feu », 0 pour ses camarades d'un autre
    // élément.
    //
    // ⚠️ **Sans lui, l'écran et le verdict divergeaient.** La card de siège
    // affichait la vitesse avec le lead d'élément, le speed tune la recalculait
    // sans (voir `lead` plus bas) : deux nombres pour un même monstre, et un
    // verdict « il manque X de VIT » sur une vitesse que personne n'a sous les
    // yeux.
    lead: number;
  }[];
  // Le lead du leader, **portée comprise** (`LeadInfo`), ou `null` si le deck
  // n'en impose pas — ou s'il est sans effet en siège (arène, donjon).
  //
  // ⚠️ **Portée comprise, justement.** Réduit à un pourcentage, un lead
  // d'ÉLÉMENT était soit perdu — le speed tune calculait plus lent que la card
  // de siège, qui le comptait —, soit recopié sur chaque monstre, ce qui rendait
  // le sélecteur du camp décoratif. Le camp porte le lead entier ; chaque
  // monstre en reçoit ce qui lui revient (`siegeLeadFor`).
  lead: LeadInfo | null;
}

// `regle` : les règles de lead du contenu de l'équipe (siège ou arène).
export function deckPourSpeedTune(team: SiegeTeam, monsterById: Map<string, Monster>, regle: RegleLead = 'siege'): DeckImporte {
  // Le leader est le slot 0 (convention du siège), pas `team.lead`. Lu AVANT la
  // boucle : chaque monstre a besoin de savoir ce que le lead lui donne, à lui.
  const leaderId = team.slots[0]?.monsterId ?? null;
  const leader = leaderId ? monsterById.get(leaderId) : null;
  const info = speedLeadOf(leader);

  const monstres: DeckImporte['monstres'] = [];
  for (const slot of team.slots) {
    const monster = slot.monsterId ? monsterById.get(slot.monsterId) : null;
    if (!monster) continue;
    monstres.push({
      monster,
      runeSpeed: slot.runeSpeed,
      artefactBuff: arteBuffDeSlot(slot),
      // Le set Rapidité change la vitesse de combat : ses 25 % entrent dans la
      // SOMME des pourcentages, alors que la « SPD runes » les porte déjà à plat
      // (voir combatSpeed). L'écart n'est que d'un point, mais un point suffit à
      // rater un tick.
      swift: (slot.sets ?? []).includes('swift'),
      sets: slot.sets ?? [],
      // ⚠️ **La même fonction que la card de siège** (`siegeLeadFor`) : c'est ce
      // qui garantit que la vitesse affichée et celle du verdict sont le même
      // nombre. Deux calculs de lead, et l'écart revient.
      lead: leadPour(regle, info, monster.element),
    });
  }

  // ⚠️ Un lead d'ARÈNE, dans une équipe d'arène, vaut pour tous : il se pose
  // comme un lead sans restriction (`General`). Le camp de l'outil applique la
  // règle du siège (`siegeLeadFor`), qui l'aurait compté pour 0.
  const actif = isLeadActif(regle, info) ? info : null;
  return { monstres, lead: actif && actif.area === 'Arena' ? { ...actif, area: 'General' } : actif };
}
