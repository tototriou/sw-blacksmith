// L'index des compétences : ce que le bestiaire FILTRE dans les compétences de
// chaque monstre (effets, dégâts proportionnels, zone, passif, effet sur
// critique),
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
// corpus. Un test le compare aux fiches, et chaque formule retenue au
// `scales_with` de SWARFARM, écarts connus à part
// (`tests/index-competences.test.ts`).

// Ce à quoi les dégâts d'un monstre sont PROPORTIONNELS : chaque grandeur
// (`{…}`) des formules que retient l'app, ramenée à une clé. Toutes celles du
// corpus y sont — un test échoue si une régénération en apporte une nouvelle.
//
// ⚠️ **Soi-même ou la cible** : `{MAX HP}` est le PV max du lanceur, `{Target
// MAX HP}` celui de la cible — deux filtres, jamais un seul « PV ».
// Deux jetons qui disent la même chose partagent une clé : `{Living Ally %}`
// (Justice) et `{Alive Allies %}` (Rolling Cannon), les alliés en vie.
export const PROPORTION_DU_JETON = {
  ATK: 'atk',
  DEF: 'def',
  SPD: 'spd',
  'MAX HP': 'pvMax',
  'Current HP': 'pvActuels',
  'Current HP %': 'pvRestantsPct',
  'Missing HP': 'pvPerdus',
  "Attacker's Level": 'niveau',
  'Target MAX HP': 'pvMaxCible',
  'Target Current HP %': 'pvRestantsPctCible',
  'Target SPD': 'spdCible',
  'Relative SPD': 'spdRelative',
  'Alive Enemies': 'ennemisEnVie',
  'Living Ally %': 'alliesEnVie',
  'Alive Allies %': 'alliesEnVie',
  'Surviving Allies': 'alliesSurvivants',
  'Sacrifice Reserve %': 'reserveSacrifice',
  'Life Share': 'partageVie',
  'Life Share (AOE)': 'partageVie',
} as const;
export type CleProportion = (typeof PROPORTION_DU_JETON)[keyof typeof PROPORTION_DU_JETON];

// L'ordre d'affichage : soi-même, puis la cible, puis le combat.
export const ORDRE_PROPORTIONS: readonly CleProportion[] = [
  'atk',
  'def',
  'spd',
  'pvMax',
  'pvActuels',
  'pvRestantsPct',
  'pvPerdus',
  'niveau',
  'pvMaxCible',
  'pvRestantsPctCible',
  'spdCible',
  'spdRelative',
  'ennemisEnVie',
  'alliesEnVie',
  'alliesSurvivants',
  'reserveSacrifice',
  'partageVie',
];

// Les drapeaux d'un monstre, en bits.
export const DRAPEAU_ZONE = 1; // une attaque de zone
export const DRAPEAU_PASSIF = 2; // une compétence passive
export const DRAPEAU_SUR_CRITIQUE = 4; // un effet déclenché par un coup critique

export const VERSION_INDEX = 2;

// Un effet, tel que SWARFARM le nomme (la clé du lexique `jeu.effets`).
export interface EffetIndexe {
  nom: string;
  type: string; // « Buff », « Debuff », « Neutral »
  icone: string | null;
}

// Par monstre (`com2usId`) : les POSITIONS de ses effets dans `effets`, celles
// de ses dégâts proportionnels dans `proportions`, et ses drapeaux.
export type EntreeIndex = [effets: number[], proportions: number[], drapeaux: number];

export interface IndexCompetences {
  version: number;
  effets: EffetIndexe[];
  // Des `CleProportion` ; une grandeur inconnue de `PROPORTION_DU_JETON` y
  // garde son jeton brut, et le test de l'index la signale.
  proportions: string[];
  monstres: Record<string, EntreeIndex>;
}

// Ce que l'index dit d'un monstre, décodé.
export interface ProfilCompetences {
  effets: ReadonlySet<string>;
  proportions: ReadonlySet<string>;
  zone: boolean;
  passif: boolean;
  surCritique: boolean;
}

/** Le profil d'un monstre, ou `null` s'il n'a pas de fiche de compétences. */
export function profilCompetences(index: IndexCompetences, com2usId: number | null): ProfilCompetences | null {
  if (com2usId == null) return null;
  const e = index.monstres[com2usId];
  if (!e) return null;
  const [effets, proportions, drapeaux] = e;
  return {
    effets: new Set(effets.map((i) => index.effets[i].nom)),
    proportions: new Set(proportions.map((i) => index.proportions[i])),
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
