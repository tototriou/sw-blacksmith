// Le speed tune d'une équipe lue sur une capture, calculé par le MÊME
// enchaînement que l'outil de l'app (src/hooks/useSpeedTune.ts) : lignes
// vierges, plateau (`plateauDeLignes`, lead filtré par élément), analyse
// automatique avec les kits des monstres (sorts de barre et de buff de
// vitesse, passifs), adversaire de référence compris.
//
// ⚠️ La capture donne la VIT DE COMBAT (lead et totem compris), l'outil part
// de la VIT de runes : on la retrouve par `runeSpeedForTarget`, sans le set
// Rapidité, qu'on ne voit pas. Sans effet sur l'ordre de jeu : la vitesse de
// combat reconstituée est celle lue, au point près.
//
// ⚠️ Les FICHES affichées (base + runes, l'actuelle et celle à viser) sont
// celles du cas le plus DÉFAVORABLE : le set Rapide change d'un point
// d'arrondi la VIT de runes qui donne une VIT de combat, et on ne le voit pas.
// La plus haute des deux déductions, avec et sans lui, donne cette VIT de
// combat dans les deux cas.
//
// ⚠️ **Capture sans VIT** : le joueur donne le BONUS DE VIT DES RUNES (le « +X »
// de la fiche, set Rapide compris), et la VIT de combat s'en DÉDUIT —
// `combatSpeed`, lead (filtré par élément) et tour de siège compris. ⚠️ Ici,
// le set Rapide COMPTE : le jeu somme tour, lead et Rapide avant d'arrondir,
// alors que le +X porte le Rapide arrondi à part — un point de moins, pour
// 4 monstres sur 10 sans lead (mesuré sur toutes les VIT de base et tous les
// leads de siège). Il est donc demandé, mais seulement quand il change la
// VIT de combat (`combatsSelonRapide`) ; non précisé, sans lui. La fiche
// affichée est celle saisie, pas une déduction.

import type { Monster } from '../../../src/types';
import { combatSpeed, runeSpeedForTarget, siegeLeadFor, speedLeadOf, isSiegeLeadActive, type LeadInfo } from '../../../src/lib/speed';
import { analyseAutomatique, sortRetenu, type DonneesKit } from '../../../src/lib/speedTuneAuto';
import { ligneVierge, plateauDeLignes } from '../../../src/lib/speedTuneLignes';

export interface AttaquantAnalyse {
  monster: Monster;
  combat: number; // VIT de combat lue (ignorée si `runes` est donné)
  // Bonus de VIT des runes saisi (capture sans VIT) : la VIT de combat s'en
  // déduit (voir l'en-tête).
  runes?: number | null;
  // Cumuls du passif de vitesse, précisés par le joueur (la capture ne les
  // montre pas). Absents : l'analyse les estime, comme l'outil.
  cumuls?: number | null;
  // Effet aug. VIT de ses artéfacts (%), précisé par le joueur. Absent : 0.
  arte?: number | null;
  // En set Rapide : sans effet sur l'ordre, il change la VIT de runes déduite.
  swift?: boolean;
}

export interface LigneResultat {
  monster: Monster;
  combat: number;
  // VIT de fiche : base + runes (ce que montre le monstre hors combat), la VIT
  // de runes déduite de celle lue (lead, totem et set Rapide retirés), au cas
  // le plus défavorable du set Rapide ; `runesRequis` : de même, pour `requis`.
  base: number | null;
  runes: number | null;
  runesRequis: number | null;
  tick: number | null; // tick de son premier tour, `null` s'il ne joue pas dans l'horizon
  // Le sort de vitesse retenu par l'analyse : son numéro (S1, S2…) se lit
  // mieux que son nom, que peu de joueurs connaissent.
  sort: { nom: string; slot: number | null } | null;
  // VIT de combat à atteindre pour ne plus être coupé, dans l'échelle de la VIT
  // LUE (sans le passif, comme l'écran de préparation), `null` si rien à faire
  // ou hors de portée (voir `horsDePortee`).
  requis: number | null;
  horsDePortee: boolean;
}

export interface ResultatSpeedTune {
  lead: { monster: Monster; pourcent: number } | null;
  ok: boolean;
  lignes: LigneResultat[]; // dans l'ordre de jeu
  equipe: Monster[]; // les attaquants dans l'ordre de la capture, leader en premier
  // VIT de combat de l'adversaire de référence : celle du plus rapide, passif
  // compris (Chilling à 367 lu, +20 par cumul, peut devenir le plus rapide).
  reference: number | null;
  // Une VIT de combat au moins vient de la VIT des runes saisie (capture sans
  // VIT) : le message le dit.
  depuisRunes: boolean;
}

// La VIT de runes qui donne la VIT de combat `cible`, avec ou sans le set
// Rapide : la plus haute des deux.
export function runesAuPire(base: number | null, pourcent: number, cible: number): number | null {
  const sans = runeSpeedForTarget(base, pourcent, cible, false), avec = runeSpeedForTarget(base, pourcent, cible, true);
  return sans === null || avec === null ? null : Math.max(sans, avec);
}

// La VIT de combat d'un monstre de bonus de runes `runes` (le « +X » de sa
// fiche) : base + runes + tour et lead, en set Rapide ou non (voir l'en-tête).
export function combatDepuisRunes(monster: Monster, runes: number, pourcentLead: number, swift = false): number {
  return combatSpeed(monster.stats.speed ?? 0, runes, pourcentLead, swift) ?? runes;
}

// Le pourcentage du lead de siège de l'équipe (le premier monstre) pour un
// monstre — filtré par élément, 0 sans lead de siège.
export function pourcentLeadPour(equipe: Monster[], monster: Monster): number {
  const info = speedLeadOf(equipe[0]);
  return siegeLeadFor(isSiegeLeadActive(info) ? info : null, monster.element);
}

// La VIT de combat de l'attaquant `i` selon le set Rapide : `null` quand la
// réponse ne la change pas — rien à demander.
export function combatsSelonRapide(equipe: Monster[], i: number, runes: number): { sans: number; avec: number } | null {
  const p = pourcentLeadPour(equipe, equipe[i]);
  const sans = combatDepuisRunes(equipe[i], runes, p, false), avec = combatDepuisRunes(equipe[i], runes, p, true);
  return sans === avec ? null : { sans, avec };
}

export function analyserEquipe(attaquants: AttaquantAnalyse[], donnees: DonneesKit): ResultatSpeedTune {
  // Le leader est le premier monstre ; son lead ne compte que s'il vaut en
  // siège (pas un lead d'Arène ou de Donjon).
  const infoLead: LeadInfo | null = speedLeadOf(attaquants[0]?.monster);
  const leadActif = isSiegeLeadActive(infoLead) ? infoLead : null;
  attaquants = attaquants.map((a) =>
    a.runes == null ? a : { ...a, combat: combatDepuisRunes(a.monster, a.runes, siegeLeadFor(leadActif, a.monster.element), a.swift ?? false) }
  );
  const lignes = attaquants.map((a) => {
    const l = ligneVierge(a.monster, 'allie');
    const pourcent = siegeLeadFor(leadActif, a.monster.element);
    return {
      ...l,
      runeSpeed: runeSpeedForTarget(a.monster.stats.speed ?? null, pourcent, a.combat, a.swift ?? false),
      swift: a.swift ?? false,
      ...(a.cumuls != null ? { cumulsPassif: a.cumuls } : {}),
      ...(a.arte != null ? { artefactBuff: a.arte } : {}),
    };
  });
  const plateau = plateauDeLignes(lignes, { allie: leadActif, ennemi: null });
  const r = analyseAutomatique(plateau, 0, donnees);

  const parId = new Map(lignes.map((l, i) => [l.uid, { l, a: attaquants[i], entree: plateau[i] }]));
  const tickDe = new Map(r.ordre.map((o) => [o.id, o.tick]));
  const requisDe = new Map(r.requis.map((q) => [q.id, q]));
  const coupes = new Set(r.verdict.coupes.map((c) => c.id));
  const resultat: LigneResultat[] = [...parId].map(([uid, { a, entree }]) => {
    const q = requisDe.get(uid);
    const coupe = coupes.has(uid);
    // ⚠️ Le moteur raisonne en VIT de combat PASSIF COMPRIS (`combatActuel`,
    // `combatRequis`) ; la capture montre la VIT SANS le passif. On garde donc
    // l'écart du moteur, appliqué à la VIT lue : comparer `combatRequis` à la
    // VIT lue comptait le gain du passif deux fois (Miles à 2 cumuls : « viser
    // 300 » au lieu de 300 moins son gain).
    const ecart = q?.combatRequis != null ? q.combatRequis - q.combatActuel : 0;
    const requis = coupe && ecart > 0 ? a.combat + ecart : null;
    const base = a.monster.stats.speed ?? null;
    const pourcent = siegeLeadFor(leadActif, a.monster.element);
    return {
      monster: a.monster,
      combat: a.combat,
      base,
      runes: a.runes ?? runesAuPire(base, pourcent, a.combat),
      runesRequis: requis != null ? runesAuPire(base, pourcent, requis) : null,
      tick: tickDe.get(uid) ?? null,
      sort: (() => {
        const s = sortRetenu(entree, donnees);
        return s ? { nom: s.nom, slot: s.slot } : null;
      })(),
      requis,
      horsDePortee: coupe && q?.combatRequis == null,
    };
  });
  resultat.sort((x, y) => (x.tick ?? Infinity) - (y.tick ?? Infinity));
  return {
    lead: leadActif ? { monster: attaquants[0].monster, pourcent: leadActif.amount } : null,
    ok: r.verdict.ok,
    lignes: resultat,
    equipe: attaquants.map((a) => a.monster),
    reference: r.reference ? (r.combats.get(r.reference.id) ?? null) : null,
    depuisRunes: attaquants.some((a) => a.runes != null),
  };
}
