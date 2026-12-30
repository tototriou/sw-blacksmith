import type { Dictionnaire } from './i18n';
import { nomSet } from './i18n/jeu';

export type ElementKey = 'fire' | 'water' | 'wind' | 'light' | 'dark' | 'unknown';

export interface MonsterStats {
  hp: number | null;
  attack: number | null;
  defense: number | null;
  speed: number | null;
  critRate: number | null;
  critDamage: number | null;
  resistance: number | null;
  accuracy: number | null;
}

// Leader skill d'un monstre. `element = null` => s'applique à toutes les cibles.
export interface LeaderSkill {
  stat: string | null; // ex. "Attack Speed", "Attack Power"…
  amount: number; // en %
  area: string; // General | Element | Arena | Guild | Dungeon
  element: ElementKey | null;
}

export interface Monster {
  id: number | string;
  com2usId: number | null; // identifiant com2us (= unit_master_id dans les exports SWEX)
  name: string;
  element: ElementKey;
  // Archétype du monstre (« Type » dans le jeu) — décide quel artéfact de
  // TYPE il peut porter (voir `artifactFitsMonster`, lib/artifacts.ts).
  //
  // ⚠️ Optionnel : `null` pour les monstres de MATÉRIAU (angelmons, rainbowmon
  // — `archetype: "Material"` chez SWARFARM), qui ne portent aucun artéfact ;
  // et absent d'un `monsters.json` régénéré AVANT ce champ.
  archetype?: ArtifactArchetype | null;
  stars: number | null; // grade obtenable (base_stars) — utilisé par le Bestiaire
  naturalStars: number | null; // rareté naturelle réelle (nat 1..5)
  secondAwaken: boolean; // monstre à second éveil (double éveil / 2A)
  // Forme qu'un joueur peut posséder (`obtainable` chez SWARFARM). `false` pour
  // les formes de boss, les anciens doublons, les formes transformées et les
  // placeholders. ⚠️ Optionnel : absent d'un monstre créé à la main, qui compte
  // comme obtenable — il n'existe que parce que l'utilisateur l'a saisi.
  obtainable?: boolean;
  image: string | null;
  stats: MonsterStats;
  leaderSkill: LeaderSkill | null;
  // Id SWARFARM du monstre. Sert à résoudre `transformsTo` — c'est cette clé-là
  // que l'API emploie pour les liens entre monstres, et non le `com2usId`.
  swarfarmId?: number | null;
  // Forme TRANSFORMÉE (Bellenus, les Sœurs…), en id SWARFARM.
  //
  // ⚠️ Le lien est **bidirectionnel** : A pointe vers B et B vers A. Deux
  // entrées décrivent donc le même monstre, et une seule doit être affichée
  // (voir `formeCanonique` dans lib/monsterForms.ts).
  transformsTo?: number | null;
  // Équivalent SW d'un monstre de COLLABORATION, en `com2usId` — Satoru Gojo
  // pointe vers Werner, et Werner vers Gojo. Mêmes stats, même lead, mêmes
  // compétences : c'est le même monstre sous deux habillages.
  //
  // Le lien est posé à la génération par `scripts/link-collabs.mjs` (règle dans
  // lib/collabPairs.ts), d'après `familyId` / `skillGroupId` ci-dessous.
  //
  // ⚠️ À ne pas confondre avec `transformsTo`, qui relie les deux formes d'un
  // monstre transformable — celles-là ont des compétences DIFFÉRENTES, alors
  // que les deux faces d'une collab sont identiques.
  jumeauCollab?: number | null;
  // Famille du monstre et groupe de COMPÉTENCES. Normalement identiques —
  // quand ils divergent, le monstre EMPRUNTE les compétences d'un autre, et
  // c'est ainsi qu'on reconnaît une collaboration (voir `jumeauCollab`).
  familyId?: number | null;
  skillGroupId?: number | null;
}

// Le nom d'un élément : `nomElement` (src/i18n/jeu/), dans la langue affichée.
export interface ElementDef {
  key: ElementKey;
}

export const ELEMENTS: ElementDef[] = [
  { key: 'fire' },
  { key: 'water' },
  { key: 'wind' },
  { key: 'light' },
  { key: 'dark' },
  { key: 'unknown' },
];

export const STAR_OPTIONS = [1, 2, 3, 4, 5, 6];

export interface DataMeta {
  generated_at: string;
  source: 'live' | 'demo';
  count: number;
}

export interface MonstersPayload {
  meta: DataMeta;
  monsters: Monster[];
}

/* --------------------------------------------------------------------------
 * Équipement détaillé d'un monstre (runes / artéfacts / relique)
 * Extrait à l'import d'un compte, propre au contexte (preset RTA ou deck de
 * siège). Sert à afficher le détail au clic sur un monstre.
 * ----------------------------------------------------------------------- */

// Une ligne d'effet brute. `code` = type d'effet com2us (voir lib/effects.ts).
// Pour un substat de rune, `value` inclut déjà la meule ; `grind` la rappelle.
export interface EffectLine {
  code: number;
  value: number;
  grind?: number;
  enchant?: boolean;
  // Substats d'ARTÉFACT : nombre d'améliorations tombées sur cette ligne
  // (`sec_effects[i][2]`). ⚠️ Ne pas confondre avec `enchant`, qui vient de
  // `[4]` : celui-là marque un substat modifié et monte jusqu'à 87 — il ne
  // compte aucun roll. Voir docs/02-app/compte/ §1.
  rolls?: number;
}

export interface RuneDetail {
  // Identifiant com2us de l'exemplaire (`rune_id`). Stable d'un export à
  // l'autre, contrairement à l'index dans le tableau : c'est lui qui permet de
  // désigner UNE rune précise (ex. « ce plan, je l'ai appliqué »).
  id: number;
  slot: number; // 1..6
  set: string; // clé RUNE_SETS
  rank: number; // classe com2us (étoiles ; > 10 = antique)
  rarity: number; // rareté 1..5 (1 Commun, 2 Magique, 3 Rare, 4 Héroïque, 5 Légendaire)
  level: number; // niveau d'amélioration (+X)
  main: EffectLine;
  innate?: EffectLine; // stat innée (prefix)
  subs: EffectLine[]; // substats
  // Marqueur posé en jeu (1..8, `lock_type` de `rune_lock_list`) — ABSENT si
  // la rune n'en porte aucun. Le libellé, renommable en jeu, vit au niveau du
  // compte (`parseRuneMarkerLabels`), jamais recopié ici.
  marker?: number;
  // Posé SEULEMENT sur une copie simulée par l'Optimizer (« Simuler +15 et
  // max meules/gemmes », runesMaxees.ts) : les valeurs RÉELLES de ce que la
  // simulation a changé, pour que le détail de la rune colore ces lignes.
  // Absent d'une rune de l'inventaire.
  avantSimulation?: RuneAvantSimulation;
}

// Les valeurs réelles d'une rune simulée : niveau, principale, et pour chaque
// substat (même index que `subs`) sa valeur totale et sa meule.
export interface RuneAvantSimulation {
  level: number;
  main: number;
  subs: { value: number; grind: number }[];
}

/* --------------------------------------------------------------------------
 * Meules et gemmes en réserve (rune_craft_item_list)
 * ----------------------------------------------------------------------- */

// `grind` = meule (pierre de meulage), `gem` = gemme d'enchantement.
export type CraftKind = 'grind' | 'gem';

// Un lot de consommables identiques. Ce qu'il faut pour savoir si on peut
// appliquer un plan d'optimisation **tout de suite**.
export interface CraftLine {
  kind: CraftKind;
  // Clé de `RUNE_SETS`, ou **`null` = immémorial** : utilisable sur n'importe
  // quel set. Une meule Violent ne va que sur une rune Violent.
  setKey: string | null;
  stat: number; // code d'effet (voir lib/effects.ts) : 8 = VIT, 4 = ATQ%…
  grade: number; // 1 Commun … 5 Légendaire (échelle des raretés de runes)
  ancient: boolean; // consommable ANTIQUE, réservé aux runes antiques
  amount: number; // quantité possédée
}

// Un monstre porte au plus DEUX artéfacts, un de chaque sorte : celui
// d'**attribut** (lié à son élément) et celui de **type** (lié à son archétype).
// Le jeu les nomme ainsi ; `element`/`archetype` sont les clés des données
// com2us (`type` 1 / 2).
export type ArtifactKind = 'element' | 'archetype';

// Leur NOM (« Attribut », « Type ») : `jeu.sortesArtefact`, dans la langue
// affichée — voir `sortesArtefact`.
export const ARTIFACT_KINDS: { key: ArtifactKind }[] = [{ key: 'element' }, { key: 'archetype' }];

// Les deux sortes avec leur nom, dans l'ordre d'`ARTIFACT_KINDS`.
export function sortesArtefact(t: Dictionnaire): { key: ArtifactKind; label: string }[] {
  return ARTIFACT_KINDS.map(({ key }) => ({ key, label: t.jeu.sortesArtefact[key] }));
}

// Archétype (le « Type » du jeu). Porté À LA FOIS par un artéfact de type et
// par le MONSTRE — c'est leur égalité qui décide de l'éligibilité, voir
// `artifactFitsMonster` (lib/artifacts.ts).
export type ArtifactArchetype = 'attack' | 'defense' | 'hp' | 'support';

export interface ArtifactDetail {
  /**
   * Identifiant com2us (`rid`), comme `RuneDetail.id`.
   *
   * ⚠️ **Sans lui, un artéfact n'est pas RÉFÉRENÇABLE** : ni mémorisable dans
   * un build validé, ni réservable pour une liste. Il existait dans l'export
   * (`artifactToDetail` l'ignorait) — l'ajouter ne coûte donc aucune donnée
   * nouvelle.
   *
   * ⚠️ **`0` pour un artéfact SYNTHÉTIQUE** — la pièce hypothéquée d'un repli,
   * la sonde de `analyserPertinence`. Ces artéfacts n'existent pas dans le
   * compte : toute logique de réservation doit ignorer un id non strictement
   * positif plutôt que de croire à une pièce qu'on ne possède pas.
   */
  id: number;
  kind: ArtifactKind;
  element?: ElementKey; // si kind === 'element'
  archetype?: ArtifactArchetype; // si kind === 'archetype'
  // Artéfact **INTANGIBLE** — le joker, exactement comme le set de runes du
  // même nom. Il existe dans les DEUX sortes et se pose sur n'importe quel
  // monstre, quels que soient son élément et son archétype.
  //
  // ⚠️ **Un seul intangible à la fois sur un monstre** : on ne peut pas porter
  // un intangible d'attribut ET un intangible de type. C'est une contrainte
  // sur la PAIRE, pas sur l'artéfact — voir `artifactPairAllowed`
  // (lib/artifacts.ts).
  //
  // ⚠️ Quand il est vrai, `element`/`archetype` ne veulent rien dire (com2us
  // envoie 98, hors des tables de correspondance) : ne jamais s'en servir pour
  // juger l'éligibilité sans avoir testé ce drapeau d'abord.
  intangible?: boolean;
  level: number;
  rarity: number; // rareté 1..5
  main: EffectLine; // code 100/101/102 → PV/ATQ/DEF plat
  subs: EffectLine[]; // effets conditionnels
}

// Propriété UNIQUE d'une relique (`sec_effect`).
//
// ⚠️ **Ce n'est pas une substat**, et surtout pas un `EffectLine` : elle
// n'ajoute aucune valeur à une stat. Elle déclenche un effet **proportionnel à
// une stat du monstre** — de la forme « +1 % par tranche de 2 500 ATQ en début
// de combat ». D'où les trois nombres du fichier : le TYPE de la relique (qui
// désigne l'effet), la taille de la TRANCHE, et le POURCENTAGE accordé par
// tranche. La lire comme une substat donnait « Effet secondaire · 27000 », qui
// ne veut rien dire.
//
// ⚠️ **Ce que l'effet FAIT n'est nulle part dans l'export** : `type` est un
// numéro, et aucune table ne l'accompagne. On affiche donc la formule, jamais
// un libellé inventé — voir docs/02-app/compte/ § Relique.
export interface RelicUnique {
  type: number; // identifiant de la propriété unique (= `type` de la relique)
  tranche: number; // taille de la tranche de stat (elle DIMINUE quand la relique monte)
  // ⚠️ Facultatif : un fichier de prépa exporté avant cette version ne porte
  // que le type et la tranche. On affiche alors la tranche seule plutôt qu'un
  // « +0 % » faux.
  percent?: number;
}

export interface RelicDetail {
  id: number; // `rid` com2us : identifie la pièce, la déduplique, compte son occupation
  upgrade: number; // `upgrade_curr` : sert au filtre de niveau et à l'affichage — jamais à la valeur de `main`
  main: EffectLine; // code 100/101/102 → PV%/ATQ%/DEF%
  unique?: RelicUnique;
}

// Stats de base du monstre (lues sur l'unité à l'import : con×15, atk, def…).
export interface BaseStats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  cr: number; // taux critique
  cd: number; // dégâts critiques
  res: number;
  acc: number; // précision
}

export interface GearSet {
  base: BaseStats;
  runes: RuneDetail[];
  artifacts: ArtifactDetail[];
  relic?: RelicDetail;
}

/* --------------------------------------------------------------------------
 * RTA (Real Time Arena) — préparation des builds runes
 * ----------------------------------------------------------------------- */

// Le nom d'un set : `nomSet` (src/i18n/jeu/), dans la langue affichée.
export interface RuneSet {
  key: string;
  accent: string; // couleur d'accent (hex)
}

// Sets de runes Summoners War. `accent` sert à colorer les sections RTA.
export const RUNE_SETS: RuneSet[] = [
  { key: 'swift', accent: '#5CC2FF' },
  { key: 'violent', accent: '#E85D3D' },
  { key: 'despair', accent: '#A15FE0' },
  { key: 'will', accent: '#5EDB8F' },
  { key: 'rage', accent: '#FF7A52' },
  { key: 'fatal', accent: '#E0553B' },
  { key: 'blade', accent: '#7CC4FF' },
  { key: 'energy', accent: '#7AE0A0' },
  { key: 'guard', accent: '#8890B8' },
  { key: 'focus', accent: '#59B0E0' },
  { key: 'endure', accent: '#C0A060' },
  { key: 'vampire', accent: '#C0466A' },
  { key: 'nemesis', accent: '#B06BE0' },
  { key: 'shield', accent: '#6FD0E0' },
  { key: 'revenge', accent: '#E06BA0' },
  { key: 'destroy', accent: '#C05050' },
  { key: 'fight', accent: '#E0A050' },
  { key: 'determination', accent: '#A0B0D0' },
  { key: 'enhance', accent: '#60D090' },
  { key: 'accuracy', accent: '#70C0E0' },
  { key: 'tolerance', accent: '#C0C070' },
  { key: 'seal', accent: '#9070D0' },
  { key: 'intangible', accent: '#E8C24A' },
];

// Sections spéciales toujours présentes / non liées à un set de runes.
export const RTA_UNASSIGNED = 'unassigned'; // zone tampon « Non classé »
export const RTA_OTHER = 'other'; // section fourre-tout « Autre »

// Sections affichées par défaut (dans l'ordre), « Autre » incluse.
export const RTA_DEFAULT_SECTIONS: string[] = ['swift', 'violent', 'despair', RTA_OTHER];

const RUNE_SET_BY_KEY = new Map(RUNE_SETS.map((s) => [s.key, s]));

// Le nom d'une section de la prépa RTA, dans la langue affichée (`t`) : celui
// du set, ou « Autre », « Non classé ».
export function sectionLabel(key: string, t: Dictionnaire): string {
  if (key === RTA_OTHER) return t.sectionsRta.autre;
  if (key === RTA_UNASSIGNED) return t.sectionsRta.nonClasse;
  return nomSet(t.jeu, key);
}

export function sectionAccent(key: string): string {
  if (key === RTA_OTHER || key === RTA_UNASSIGNED) return '#5B6280';
  return RUNE_SET_BY_KEY.get(key)?.accent ?? '#5B6280';
}

// Une entrée = un monstre sélectionné, classé dans une section, avec la
// vitesse apportée par ses runes (qui s'ajoute à la vitesse de base).
export interface RtaEntry {
  monsterId: string;
  section: string; // clé de section (RTA_UNASSIGNED, RTA_OTHER, ou un set)
  runeSpeed: number | null;
  sets?: string[]; // sets de runes actifs (clés RUNE_SETS), renseignés à l'import
  gear?: GearSet; // détail runes/artéfacts/relique (preset RTA), renseigné à l'import
  // L'exemplaire du jeu (`unit_id`) dont vient ce build, renseigné à l'import :
  // une prépa enregistrée dans Mes équipes le désigne dans la Box.
  unitId?: number;
}

export interface RtaState {
  sections: string[]; // sections runes visibles (hors « Non classé »)
  entries: Record<string, RtaEntry>; // indexé par monsterId
  // Les monstres du dernier import de compte (lib/suiviExport.ts).
  importes?: string[];
}

/* --------------------------------------------------------------------------
 * Siège — équipes de 3 monstres (défense / offense)
 * ----------------------------------------------------------------------- */

export interface SiegeSlot {
  monsterId: string | null;
  runeSpeed: number | null;
  tick: number; // ancien tick visé, gardé pour relire les équipes et fichiers existants ; plus rien ne l'affiche
  buffVit?: boolean; // ses ticks se comptent sous un buff de vitesse
  sets?: string[]; // sets de runes actifs (clés RUNE_SETS), renseignés à l'import
  gear?: GearSet; // détail runes/artéfacts/relique (deck de siège), renseigné à l'import
  // L'exemplaire du jeu (`unit_id`) du deck importé : Mes équipes le garde pour
  // retrouver le monstre dans la Box. Il part avec le monstre quand on en change.
  unitId?: number;
  // ⚠️ L'équipement de l'AUTEUR d'un fichier d'équipes importé (siegeShare.ts) :
  // AFFICHAGE seulement. Jamais dans `gear`, que les builds possédés, les
  // exclusions de l'Optimizer et l'alerte d'équipement lisent comme le nôtre.
  gearPartage?: GearSet;
}

// Les sorts choisis dans « Voir le speed tune », gardés avec l'équipe
// (lib/sortsSpeedTune.ts). Les clés sont des `monsterId`, suivis de `#2` pour un
// 2ᵉ tour ; un champ absent = rien de choisi.
export interface SortsSpeedTune {
  sort?: Record<string, string>; // le sort lancé, '' = « Aucun sort »
  sort2?: Record<string, string>; // celui du tour rendu par le premier
  cible?: Record<string, string | string[]>; // le ou les alliés visés
  atbChoisi?: Record<string, number>; // la valeur au choix (buffs retirés, % de barre)
  ordre?: string[]; // l'ordre rangé à la main, tours ajoutés compris
}

export interface SiegeTeam {
  id: string;
  slots: SiegeSlot[]; // toujours 3 slots ; le slot 0 est le leader
  lead: number; // lead SPD du leader (0 = aucun)
  tickAlertDismissed: boolean; // l'utilisateur a masqué l'alerte de vitesse (aura rouge)
  sortsSpeedTune?: SortsSpeedTune;
}

export interface SiegeState {
  teams: SiegeTeam[];
  // Les decks du dernier import de compte, dans l'ordre (lib/suiviExport.ts).
  importes?: string[];
}

/* --------------------------------------------------------------------------
 * Siège — recommandations de decks (partageables entre joueurs)
 * ----------------------------------------------------------------------- */

// Stats sur lesquelles une recommandation peut poser un minimum (mêmes clés que
// lib/effects.ts → StatKey, et mêmes lignes que le calcul de stats totales).
export type RecoStatKey = 'hp' | 'atk' | 'def' | 'spd' | 'cr' | 'cd' | 'res' | 'acc';

// Le nom d'une stat : `jeu.stats[key]` (src/i18n/jeu/), dans la langue affichée.
export const RECO_STATS: { key: RecoStatKey; suffix: string }[] = [
  { key: 'hp', suffix: '' },
  { key: 'atk', suffix: '' },
  { key: 'def', suffix: '' },
  { key: 'spd', suffix: '' },
  { key: 'cr', suffix: '%' },
  { key: 'cd', suffix: '%' },
  { key: 'res', suffix: '%' },
  { key: 'acc', suffix: '%' },
];

// Un monstre d'une recommandation. On stocke le **com2usId** (et non l'id local)
// : c'est la seule clé stable d'un compte/joueur à l'autre — même clé de
// jointure que les imports SWEX. `name` sert de repli d'affichage si le monstre
// est absent des données chargées chez celui qui importe.
export interface RecoSlot {
  com2usId: number | null; // null = slot vide
  name: string;
  stats: Partial<Record<RecoStatKey, number>>; // minimums recommandés (absent = non exigé)
  // Runages recommandés, en **PLUSIEURS POSSIBILITÉS au choix** : un monstre se
  // joue souvent « Violent/Némésis OU Violent/Vengeance ». Chaque possibilité
  // est une combinaison de sets (clés RUNE_SETS) avec RÉPÉTITIONS possibles —
  // un set 2 pièces peut être demandé plusieurs fois (3× Fight = 6 runes).
  // Combinaisons valides sur 6 runes : 4+2 · 2+2+2 · 4 · 2+2 · 2 · aucun.
  //
  // ⚠️ La liste contient **toujours au moins une possibilité** (éventuellement
  // vide = « aucun set exigé »), et la confrontation est satisfaite dès qu'**UNE
  // SEULE** l'est. Voir ../docs/02-app/siege/.
  setOptions: string[][];
  // Propriétés secondaires d'artéfact exigées, **par sorte d'artéfact** : jusqu'à
  // 4 sur celui d'attribut et 4 sur celui de type (les 4 emplacements du jeu).
  //
  // ⚠️ On stocke les **codes** (`ARTIFACT_SUB` de lib/effects.ts), pas des
  // libellés : c'est ce que porte l'export du compte, donc la confrontation est
  // exacte, et un renommage de libellé ne casse pas les recommandations
  // partagées.
  //
  // ⚠️ Aucune VALEUR minimale : une recommandation d'artéfact porte sur la
  // **présence** de la propriété. Les substats d'artéfacts sont conditionnels
  // (« dégâts sur le Feu », « VIT sous incapacité ») ; exiger un seuil chiffré
  // sur des effets qui ne s'appliquent qu'en situation donnerait une fausse
  // précision, alors que ce qui se joue en pratique est « as-tu la bonne ligne ».
  artifacts: Record<ArtifactKind, number[]>;
  // Son rang dans l'ordre de tour du deck : 1, 2 ou 3, unique dans le deck ; absent = non
  // dit. Sans lien avec la VIT, jamais confronté au compte (lib/recoOrdre.ts).
  tour?: number;
}

// 4 emplacements de propriété secondaire par artéfact, comme dans le jeu.
export const MAX_ARTIFACT_SUBS = 4;

// Ce qu'une défense visée change au runage de base d'UN monstre de l'offense
// (lib/recoRunage.ts). ⚠️ Rattaché au MONSTRE (`com2usId`), pas à sa place : deux
// monstres intervertis gardent chacun leur ajustement ; un monstre retiré du deck
// emporte le sien. Seul ce qui diffère de la base est écrit :
//  - `stats` : par stat, la valeur contre cette défense ; `null` : plus exigée ;
//  - `setOptions` : remplacent celles de la base ;
//  - `artifacts` : par sorte (attribut, type), remplacent celles de la base ;
//  - `tour` : le rang contre cette défense ; `null` : aucun.
export interface RecoAjustement {
  com2usId: number;
  stats?: Partial<Record<RecoStatKey, number | null>>;
  setOptions?: string[][];
  artifacts?: Partial<Record<ArtifactKind, number[]>>;
  tour?: number | null;
}

// Une défense adverse que le deck bat : 3 monstres, et pourquoi.
//
// ⚠️ **Une identité, pas un build.** On décrit ce qu'on AFFRONTE, pas comment
// c'est runé : ni sets, ni stats, ni propriétés d'artéfact. Le runage de
// l'adversaire n'est pas connaissable depuis l'app, et l'exiger transformerait
// une information de terrain (« ce deck passe sur cette def ») en fiche à
// remplir que personne ne remplirait.
//
// ⚠️ Même clé stable que partout ailleurs : le `com2usId`, seul identifiant qui
// vaille d'un joueur à l'autre. Un monstre perso n'y entre donc pas.
export interface RecoCounter {
  monsters: { com2usId: number | null; name: string }[]; // toujours 3
  note: string; // « si le Chloe est en lead » — facultatif
  // Ce que le runage de MON offense change contre CETTE défense (lib/recoRunage.ts) :
  // le deck garde son runage de base, chaque défense n'ajuste que ce qui change
  // (décision de l'utilisateur, docs/02-app/siege/feat-recommandations/defenses-visees.md).
  // Absent : le runage de base tel quel. ⚠️ Mon runage, pas celui de l'adversaire.
  ajustements?: RecoAjustement[];
  // Fiabilité de CE deck contre CETTE défense, en étoiles : de 0 à 5, saisie
  // par étoile entière, relue par demi-étoile pour les anciennes notes
  // (recoDefenses.ts, `fiabiliteValide`) ; absente = non notée. Classe les offenses d'une même défense en vue
  // Défense : la plus fiable d'abord (docs/02-app/siege/feat-recommandations/defenses-visees.md).
  fiabilite?: number;
}

// Un deck recommandé : 3 monstres, index 0 = leader (comme une équipe de siège).
export interface RecoDeck {
  name: string; // « Def 1 » (facultatif → « Deck N »)
  note: string; // consignes propres à CE deck (multi-lignes)
  slots: RecoSlot[]; // toujours 3 ; index 0 = leader
  // Défenses adverses contre lesquelles CE deck est fort. Facultatif et
  // possiblement multiple : un même deck bat souvent plusieurs compositions.
  //
  // ⚠️ **Purement informatif, jamais confronté au compte.** L'app ne connaît
  // que MES équipes, pas celles des adversaires : il n'y a rien à quoi comparer.
  // C'est un message de l'auteur vers le lecteur, au même titre qu'une consigne.
  counters: RecoCounter[];
}

// D'où vient une recommandation. Purement LOCAL : jamais transporté dans un
// export (ce qui est « à moi » chez l'auteur devient « importé » chez l'autre).
export type RecoOrigin = 'mine' | 'imported';

// Une recommandation = un ENSEMBLE de decks partagé d'un bloc (ex. « Mes 6
// défenses de siège »), pas un deck isolé.
export interface Reco {
  id: string;
  origin: RecoOrigin;
  name: string; // « Défenses de guilde — Joueur »
  author: string; // auteur de la recommandation (facultatif)
  note: string; // consignes globales, valables pour tous les decks (multi-lignes)
  decks: RecoDeck[];
  // Identifiant STABLE de la provenance, posé par celui qui produit le fichier
  // (un outil qui republie la même recommandation enrichie de semaine en
  // semaine). Facultatif, jamais affiché ni saisi : il sert à reconnaître, à
  // l'import, la recommandation qu'un fichier complète — malgré un renommage ou
  // une date dans le nom (voir lib/recoFusion.ts). Transporté dans l'export.
  source?: string;
  // Membres qui ont publié la recommandation dans son salon Discord, dans
  // l'ordre de leur première publication, sous leur surnom du serveur. Écrits
  // par le service à la publication, jamais saisis (docs/04-decisions/adr/un-salon-une-reco.md).
  contributeurs?: string[];
  // Présent sur une recommandation LIÉE à un salon Discord : purement local,
  // jamais exporté (lib/recoDiscord.ts, docs/04-decisions/adr/un-salon-une-reco.md).
  lien?: LienDiscord;
}

// Une version d'un salon : son message, et la recommandation qu'il porte
// (`null` quand le fichier du message n'en contient pas une valide).
export interface VersionSalon {
  messageId: string;
  date: string;
  reco: RecoPayload | null;
}

// Le lien d'une recommandation à son salon Discord.
export interface LienDiscord {
  serveurId: string;
  salonId: string;
  nomServeur: string;
  nomSalon: string;
  // La dernière version reçue du salon : la base d'une fusion à trois voies, et
  // la référence qui dit si la copie locale est modifiée.
  base: VersionSalon & { reco: RecoPayload };
  // Le membre peut publier dans le salon (dernier droit connu).
  ecrire: boolean;
  // Une version arrivée sur une copie modifiée et non publiée : à fusionner.
  enAttente?: VersionSalon & { reco: RecoPayload };
}

// Contenu transportable d'une recommandation : ni l'id (régénéré), ni l'origine
// (attribuée par celui qui importe), ni le lien à un salon (propre à l'appareil).
export type RecoPayload = Omit<Reco, 'id' | 'origin' | 'lien'>;

export interface RecoState {
  recos: Reco[];
}

export function emptyRecoSlot(): RecoSlot {
  return { com2usId: null, name: '', stats: {}, setOptions: [[]], artifacts: emptyRecoArtifacts() };
}

export function emptyRecoArtifacts(): Record<ArtifactKind, number[]> {
  return { element: [], archetype: [] };
}

export function emptyRecoDeck(): RecoDeck {
  return {
    name: '',
    note: '',
    slots: [emptyRecoSlot(), emptyRecoSlot(), emptyRecoSlot()],
    // Aucune défense d'office : c'est un ajout délibéré de l'auteur, et un bloc
    // vide posé par défaut se lit comme un champ à remplir.
    counters: [],
  };
}

// Une défense adverse vide : 3 emplacements, comme un deck.
export function emptyRecoCounter(): RecoCounter {
  return {
    monsters: [
      { com2usId: null, name: '' },
      { com2usId: null, name: '' },
      { com2usId: null, name: '' },
    ],
    note: '',
  };
}

