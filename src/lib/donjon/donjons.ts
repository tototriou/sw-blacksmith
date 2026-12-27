// Les donjons que l'Optimizer de donjon connaît : leurs vagues, les ennemis de
// chaque vague et leurs stats au combat.
//
// Deux sources, jamais mêlées :
// - les stats viennent de SWARFARM (`public/data/donjons.json`, écrit par
//   scripts/fetch-donjons.mjs) : PV, ATQ, DEF, VIT, RES, PRÉ et taux crit de
//   chaque ennemi, déjà au combat — rien ne s'y ajoute ;
// - ce que SWARFARM ne dit pas est curé ici (`DONJONS_CONNUS`) : quel ennemi
//   est le boss ou le mini-boss de sa vague.
import type { ElementKey, Monster } from '../../types';

/** Un ennemi tel que le fichier de données le porte. `monstre` : identifiant SWARFARM du bestiaire. */
export interface EnnemiBrut {
  monstre: number;
  niveau: number;
  pv: number;
  atq: number;
  def: number;
  vit: number;
  res: number;
  pre: number;
  tc: number;
  reductionDc: number;
}

export interface NiveauBrut {
  niveau: number;
  donjon: number;
  etage: number;
  vagues: { ennemis: EnnemiBrut[] }[];
}

export interface DonneesDonjons {
  source: string;
  niveaux: NiveauBrut[];
}

export type CleDonjon = 'geant-abysses-hard' | 'dragon-abysses-hard';

export interface DonjonConnu {
  cle: CleDonjon;
  /** Identifiant SWARFARM du niveau (`NIVEAUX_SUIVIS`, scripts/lib/vaguesDonjons.mjs). */
  niveau: number;
  /**
   * Par vague (indice à partir de 0), l'indice de l'ennemi que le jeu marque
   * comme cible : le mini-boss, puis le boss. Les vagues absentes n'en ont pas.
   */
  cibles: Readonly<Record<number, number>>;
}

// ⚠️ **Deux règles du jeu portées par `cibles`, données par l'utilisateur
// (2026-12-27) ou tirées de son récit, sans relevé en jeu** :
// - toute l'équipe vise l'ennemi marqué, sans qu'on ait à le désigner ;
// - sa mort finit la vague, les ennemis restants disparaissent avec lui (le
//   récit passe à la vague suivante dès que le mini-boss tombe, et un donjon
//   se finit à la mort du boss).
export const DONJONS_CONNUS: readonly DonjonConnu[] = [
  { cle: 'geant-abysses-hard', niveau: 799, cibles: { 1: 1, 3: 0 } },
  { cle: 'dragon-abysses-hard', niveau: 801, cibles: { 1: 1, 3: 0 } },
];

export const CLES_DONJON: readonly CleDonjon[] = DONJONS_CONNUS.map((d) => d.cle);

/**
 * La place d'un ennemi dans sa vague. Le boss est la cible de la DERNIÈRE
 * vague, le mini-boss celle d'une autre : le jeu ne donne qu'au premier ses
 * règles de boss (Déborah n'amplifie que de 15 % les baisses qu'il reçoit).
 */
export type RoleEnnemi = 'normal' | 'miniBoss' | 'boss';

export interface EnnemiDonjon {
  /** Identifiant SWARFARM du monstre, celui du bestiaire. */
  monstreId: number;
  com2usId: number | null;
  nom: string;
  image: string | null;
  element: ElementKey;
  niveau: number;
  pv: number;
  atq: number;
  def: number;
  vit: number;
  res: number;
  pre: number;
  tc: number;
  /** Points de Dgts CRIT que l'ennemi retire aux coups critiques reçus. */
  reductionDc: number;
  role: RoleEnnemi;
}

export interface VagueDonjon {
  ennemis: EnnemiDonjon[];
  /** L'indice de l'ennemi marqué (mini-boss ou boss), `null` sans cible d'office. */
  cible: number | null;
}

export interface Donjon {
  cle: CleDonjon;
  vagues: VagueDonjon[];
}

/**
 * Le donjon assemblé : les stats du fichier, le nom et l'élément du bestiaire,
 * le rôle curé. `null` quand le fichier ne porte pas ce niveau.
 *
 * Un ennemi absent du bestiaire garde ses stats (le calcul n'a besoin que
 * d'elles) et se présente sans nom ni élément.
 */
export function assemblerDonjon(donnees: DonneesDonjons | null, cle: CleDonjon, monstres: readonly Monster[]): Donjon | null {
  const connu = DONJONS_CONNUS.find((d) => d.cle === cle);
  const brut = connu && donnees?.niveaux.find((n) => n.niveau === connu.niveau);
  if (!connu || !brut) return null;
  const parId = new Map(monstres.map((m) => [Number(m.swarfarmId ?? m.id), m]));
  const derniere = brut.vagues.length - 1;
  return {
    cle,
    vagues: brut.vagues.map((vague, v) => {
      const cible = connu.cibles[v] ?? null;
      return {
        cible,
        ennemis: vague.ennemis.map((e, i) => {
          const m = parId.get(e.monstre);
          return {
            monstreId: e.monstre,
            com2usId: m?.com2usId ?? null,
            nom: m?.name ?? '',
            image: m?.image ?? null,
            element: m?.element ?? 'unknown',
            niveau: e.niveau,
            pv: e.pv,
            atq: e.atq,
            def: e.def,
            vit: e.vit,
            res: e.res,
            pre: e.pre,
            tc: e.tc,
            reductionDc: e.reductionDc,
            role: i === cible ? (v === derniere ? 'boss' : 'miniBoss') : 'normal',
          };
        }),
      };
    }),
  };
}

// Mémoire de session, absences comprises (comme `chargerDetail`, monsterSkills.ts).
let memoire: Promise<DonneesDonjons | null> | null = null;

/** Les données des donjons. Ne lève jamais : `null` quand le fichier manque ou ne se lit pas. */
export function chargerDonjons(): Promise<DonneesDonjons | null> {
  memoire ??= (async () => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}data/donjons.json`);
      if (!res.ok) return null;
      return (await res.json()) as DonneesDonjons;
    } catch {
      return null;
    }
  })();
  return memoire;
}
