// Ce que partagent les vérifications de l'Optimizer de donjon : les vagues du
// dépôt (public/data/donjons.json), et l'équipe de donjon du compte du banc
// (tests/fixtures/compte-banc.json, unités 106 à 110, « écrit à la main »).

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadBoxMonster } from '../scripts/lib/loadMonster';
import { loadMonstersList } from '../scripts/lib/monstersData';
import { loadMonsterSkills } from '../scripts/lib/skillsData';
import type { ArtifactDetail, Monster, RelicDetail, RuneDetail } from '../src/types';
import type { DetailMonstre } from '../src/lib/monsterSkills';
import { ennemisDuCombat, type AllieDuCombat, type EnnemiDuCombat, type EntreeCombat } from '../src/lib/donjon/combat';
import { assemblerDonjon, type CleDonjon, type Donjon, type DonneesDonjons } from '../src/lib/donjon/donjons';
import { equipeAuCombat, type MembreEquipe } from '../src/lib/donjon/recherche';
import { objectifParDefaut, type ObjectifVague, type Scenario } from '../src/lib/donjon/scenario';

const racine = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
export const COMPTE_BANC = resolve(racine, 'tests/fixtures/compte-banc.json');

export const FRODO = 34311;
export const JULIE = 13911;
export const PRILEA = 10513;
export const LUNA = 13915;
export const DEBORAH = 25815;
/** L'équipe d'exemple de la demande, dans son ordre de jeu. */
export const EQUIPE_EXEMPLE = [FRODO, JULIE, PRILEA, LUNA, DEBORAH] as const;

export const MONSTRES: Monster[] = loadMonstersList();

export function donneesDonjons(): DonneesDonjons {
  return JSON.parse(readFileSync(resolve(racine, 'public/data/donjons.json'), 'utf8'));
}

export interface DonjonDeTest {
  donjon: Donjon;
  details: Map<number, DetailMonstre | null>;
  vagues: EnnemiDuCombat[][];
  cibles: (number | null)[];
}

/** Un donjon du dépôt, ses ennemis au combat et la cible d'office de chaque vague. */
export function donjonDeTest(cle: CleDonjon): DonjonDeTest {
  const donjon = assemblerDonjon(donneesDonjons(), cle, MONSTRES);
  if (!donjon) throw new Error(`${cle} absent de public/data/donjons.json`);
  const details = new Map<number, DetailMonstre | null>();
  for (const v of donjon.vagues) for (const e of v.ennemis) if (e.com2usId != null) details.set(e.com2usId, loadMonsterSkills(e.com2usId));
  return { donjon, details, vagues: ennemisDuCombat(donjon, details), cibles: donjon.vagues.map((v) => v.cible) };
}

export interface EquipeDeTest {
  equipe: MembreEquipe[];
  /** Tout l'inventaire du compte du banc : ce parmi quoi la recherche pioche. */
  runes: RuneDetail[];
  artefacts: ArtifactDetail[];
  reliques: RelicDetail[];
}

/** Des espèces du compte du banc, dans cet ordre, avec ce qu'elles portent. L'identifiant d'un membre est celui de son unité. */
export function equipeDuBanc(especes: readonly number[] = EQUIPE_EXEMPLE): EquipeDeTest {
  let runes: RuneDetail[] = [];
  let artefacts: ArtifactDetail[] = [];
  let reliques: RelicDetail[] = [];
  const equipe = especes.map((com2usId): MembreEquipe => {
    const espece = MONSTRES.find((m) => m.com2usId === com2usId);
    if (!espece) throw new Error(`${com2usId} absent de monsters.json`);
    const charge = loadBoxMonster(COMPTE_BANC, espece.name, com2usId);
    runes = charge.allRunes;
    artefacts = charge.allArtifacts;
    reliques = charge.allRelics;
    return { id: String(charge.unitId), espece, detail: loadMonsterSkills(com2usId), fiche: charge.gear };
  });
  return { equipe, runes, artefacts, reliques };
}

/** Les alliés au combat avec leur équipement porté. */
export const alliesPortes = (equipe: readonly MembreEquipe[]): AllieDuCombat[] => equipeAuCombat(equipe, equipe.map((m) => m.fiche));

/** L'allié d'une espèce. */
export function allieDe(allies: readonly AllieDuCombat[], equipe: readonly MembreEquipe[], com2usId: number): AllieDuCombat {
  const rang = equipe.findIndex((m) => m.espece.com2usId === com2usId);
  if (rang < 0) throw new Error(`${com2usId} hors de l'équipe`);
  return allies[rang];
}

/** Un ennemi de la forme d'un autre, avec ses PV et sa vitesse : un mannequin (PV immenses, trop lent pour jouer) ou une cible à tuer. */
export const ennemiComme = (modele: EnnemiDuCombat, champs: Partial<EnnemiDuCombat>): EnnemiDuCombat => ({ ...modele, ...champs });
export const MANNEQUIN = { pv: 1e9, vit: 1 } as const;

/** Un combat sur des vagues écrites à la main, sans cible d'office sauf mention. */
export function combatSur(allies: readonly AllieDuCombat[], vagues: readonly (readonly EnnemiDuCombat[])[], champs: Partial<EntreeCombat> = {}): EntreeCombat {
  return { allies, vagues, cibles: vagues.map(() => null), ...champs };
}

/** Le scénario d'office d'un donjon (rien d'imposé), avec les objectifs donnés par-dessus. */
export function scenarioDe(d: DonjonDeTest, champs: Partial<Scenario> = {}, objectifs: Record<number, ObjectifVague> = {}): Scenario {
  return {
    mode: 'fige',
    objectifs: d.donjon.vagues.map((v, i) => objectifs[i] ?? objectifParDefaut(v.cible, i === d.donjon.vagues.length - 1)),
    decisions: {},
    tirages: 200,
    graine: 1,
    ...champs,
  };
}
