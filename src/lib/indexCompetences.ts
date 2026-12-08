// L'index des compétences : ce que le bestiaire FILTRE dans les compétences de
// chaque monstre (effets, stat de dégâts, zone, passif, effet sur critique),
// en UN fichier (`public/data/competences-index.json`).
//
// ⚠️ **Un index, et non les fiches.** Le détail vit en un fichier par monstre
// (`public/data/skills/`, plus de 3 000) : les charger tous pour filtrer
// téléchargerait 14 Mo. L'index n'en garde que ce qui se filtre, quelques
// centaines de Ko, et ne se charge qu'à la demande (`chargerIndexCompetences`).
//
// ⚠️ **Généré, jamais écrit à la main** : `scripts/index-competences.mjs`, à
// partir des fiches, avec la formule et la portée que RETIENT l'app
// (`damage.ts`) — jamais les champs bruts de SWARFARM, faux sur une partie du
// corpus. Un test le compare aux fiches (`tests/index-competences.test.ts`).

export type StatDegats = 'hp' | 'atk' | 'def' | 'spd';
export const STATS_DEGATS: readonly StatDegats[] = ['hp', 'atk', 'def', 'spd'];

// Les drapeaux d'un monstre, en bits.
export const DRAPEAU_ZONE = 1; // une attaque de zone
export const DRAPEAU_PASSIF = 2; // une compétence passive
export const DRAPEAU_SUR_CRITIQUE = 4; // un effet déclenché par un coup critique

export const VERSION_INDEX = 1;

// Un effet, tel que SWARFARM le nomme (la clé du lexique `jeu.effets`).
export interface EffetIndexe {
  nom: string;
  type: string; // « Buff », « Debuff », « Neutral »
  icone: string | null;
}

// Par monstre (`com2usId`) : les POSITIONS de ses effets dans `effets`, ses
// stats de dégâts (bits, dans l'ordre de `STATS_DEGATS`) et ses drapeaux.
export type EntreeIndex = [effets: number[], stats: number, drapeaux: number];

export interface IndexCompetences {
  version: number;
  effets: EffetIndexe[];
  monstres: Record<string, EntreeIndex>;
}

// Ce que l'index dit d'un monstre, décodé.
export interface ProfilCompetences {
  effets: ReadonlySet<string>;
  stats: ReadonlySet<StatDegats>;
  zone: boolean;
  passif: boolean;
  surCritique: boolean;
}

export const bitStat = (s: StatDegats) => 1 << STATS_DEGATS.indexOf(s);

/** Le profil d'un monstre, ou `null` s'il n'a pas de fiche de compétences. */
export function profilCompetences(index: IndexCompetences, com2usId: number | null): ProfilCompetences | null {
  if (com2usId == null) return null;
  const e = index.monstres[com2usId];
  if (!e) return null;
  const [effets, stats, drapeaux] = e;
  return {
    effets: new Set(effets.map((i) => index.effets[i].nom)),
    stats: new Set(STATS_DEGATS.filter((s) => (stats & bitStat(s)) !== 0)),
    zone: (drapeaux & DRAPEAU_ZONE) !== 0,
    passif: (drapeaux & DRAPEAU_PASSIF) !== 0,
    surCritique: (drapeaux & DRAPEAU_SUR_CRITIQUE) !== 0,
  };
}

// Mémoire de session : l'index ne se télécharge qu'une fois.
let enCours: Promise<IndexCompetences | null> | null = null;

/**
 * Charge l'index. `null` s'il est indisponible (réseau coupé, fichier absent) :
 * ne lève jamais, l'écran dit alors que ces filtres ne sont pas disponibles.
 */
export function chargerIndexCompetences(): Promise<IndexCompetences | null> {
  enCours ??= fetch(`${import.meta.env.BASE_URL}data/competences-index.json`)
    .then((r) => (r.ok ? (r.json() as Promise<IndexCompetences>) : null))
    .catch(() => null)
    .then((index) => {
      // Un échec n'est pas retenu : la prochaine ouverture réessaie.
      if (!index) enCours = null;
      return index;
    });
  return enCours;
}
