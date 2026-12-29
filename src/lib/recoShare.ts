// Partage d'un lot de recommandations de decks de siège entre joueurs.
// 100 % local : aucun envoi réseau, le contenu est copié/collé ou téléchargé.
//
// **UN SEUL format : le JSON** (clés en clair, éditable à la main, inspectable
// avant import). Un format compact base64 a existé un temps en parallèle ; il a
// été retiré — deux formats pour la même chose, c'est deux fois plus de surface
// à valider pour aucun gain, et un contenu opaque que personne ne peut relire.

import {
  ARTIFACT_KINDS,
  ArtifactKind,
  MAX_ARTIFACT_SUBS,
  Reco,
  RecoAjustement,
  RecoCounter,
  RecoDeck,
  RecoPayload,
  RecoSlot,
  RecoStatKey,
  RECO_STATS,
  RUNE_SETS,
  emptyRecoArtifacts,
  emptyRecoSlot,
} from '../types';
import { artifactSubKinds, artifactSubLabel, canAddSet, isArtifactSub } from './effects';
// Les messages suivent la langue reçue (`t`) ; le champ `propriete` du fichier
// partagé reste en français, la langue du fichier (`jeuFr`). ⚠️ Jamais le
// dictionnaire entier par sa valeur : il se charge à la demande.
import type { Dictionnaire } from '../i18n/fr';
import { jeuFr } from '../i18n/jeu/fr';
import { NOM_APP } from '../marque';
import { formatExport, formatReconnu } from './formatsExport';
import { fiabiliteValide } from './recoDefenses';
import { tourValide, toursUniques } from './recoOrdre';
import { ajustementsUtiles, avecRunage, runageContre } from './recoRunage';

const STAT_KEYS = new Set<string>(RECO_STATS.map((s) => s.key));
const SET_KEYS = new Set<string>(RUNE_SETS.map((s) => s.key));

// Clés du fichier partagé → sorte d'artéfact. En français comme le reste du
// format, et invariables : ce sont les noms du jeu.
const KIND_PAR_CLE: Record<string, ArtifactKind> = { attribut: 'element', type: 'archetype' };
const CLE_PAR_KIND: Record<ArtifactKind, string> = { element: 'attribut', archetype: 'type' };

// Longueurs max des consignes (le texte est encodé dans le code partagé).
export const NOTE_MAX = 600; // consignes globales de la recommandation
export const DECK_NOTE_MAX = 400; // consignes d'un deck

/* Validations du contenu reçu : on ne lui fait jamais confiance. Un
   « collecteur » permet de REMONTER ce qui a été corrigé au lieu de le taire
   (voir `validateRecosImport`). */

export interface Issues {
  errors: string[]; // bloquants : rien n'est importé
  warnings: string[]; // corrections appliquées : l'import a lieu quand même
}

const noIssues = (): Issues => ({ errors: [], warnings: [] });
// Une même correction peut se répéter sur 50 decks : on ne l'écrit qu'une fois.
function warn(ctx: Issues, msg: string) {
  if (!ctx.warnings.includes(msg)) ctx.warnings.push(msg);
}

// Sans dictionnaire (`t` absent), la correction s'applique sans message : pour
// qui ne le lit pas (écriture du fichier, relecture du stockage).
function signaler(ctx: Issues, t: Dictionnaire | undefined, message: (t: Dictionnaire) => string) {
  if (t) warn(ctx, message(t));
}

// Stats : seules les clés connues, valeurs numériques > 0.
function cleanStats(
  raw: unknown,
  ctx: Issues,
  where: string,
  t?: Dictionnaire
): Partial<Record<RecoStatKey, number>> {
  const out: Partial<Record<RecoStatKey, number>> = {};
  if (raw == null) return out;
  if (typeof raw !== 'object') {
    signaler(ctx, t, (t) => t.partage.reco.statsPasObjet(where));
    return out;
  }
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!STAT_KEYS.has(k)) {
      signaler(ctx, t, (t) => t.partage.reco.statInconnue(where, k));
      continue;
    }
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) {
      signaler(ctx, t, (t) => t.partage.reco.valeurInvalide(where, k, String(v)));
      continue;
    }
    out[k as RecoStatKey] = Math.ceil(n);
  }
  return out;
}

// Possibilités de runage : une LISTE de combinaisons, dont **une seule** suffit
// à satisfaire le slot. Deux formes acceptées en lecture :
//   - `["violent","nemesis"]`        → ancienne forme, une seule possibilité ;
//   - `[["violent","nemesis"], […]]` → forme actuelle, plusieurs possibilités.
// On renvoie toujours **au moins une** possibilité (éventuellement vide).
export function cleanSetOptions(raw: unknown, ctx: Issues, where: string, t?: Dictionnaire): string[][] {
  if (raw == null) return [[]];
  if (!Array.isArray(raw)) {
    signaler(ctx, t, (t) => t.partage.reco.setsPasListe(where));
    return [[]];
  }
  // Forme historique : une liste de clés → une seule possibilité.
  if (raw.every((x) => typeof x === 'string')) return [cleanSets(raw, ctx, where, t)];

  const out: string[][] = [];
  for (const opt of raw) {
    const combi = cleanSets(opt, ctx, where, t);
    // Doublons écartés : deux fois la même possibilité n'apporte rien et
    // brouillerait l'affichage « A ou B ».
    if (!out.some((o) => o.length === combi.length && o.every((k, i) => k === combi[i]))) {
      out.push(combi);
    }
  }
  return out.length > 0 ? out : [[]];
}

// Sets : seules les clés connues, et une combinaison qui tient dans 6 runes
// (un fichier JSON édité à la main pourrait demander 4+4).
function cleanSets(raw: unknown, ctx: Issues, where: string, t?: Dictionnaire): string[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    signaler(ctx, t, (t) => t.partage.reco.setsPasListe(where));
    return [];
  }
  const out: string[] = [];
  for (const k of raw) {
    if (typeof k !== 'string' || !SET_KEYS.has(k)) {
      signaler(ctx, t, (t) => t.partage.reco.setInconnu(where, String(k)));
      continue;
    }
    if (!canAddSet(out, k)) {
      signaler(ctx, t, (t) => t.partage.reco.setDeTrop(where, k));
      continue;
    }
    out.push(k);
  }
  return out;
}

// Propriétés d'artéfact exigées : `{ attribut: [codes], type: [codes] }`.
// Trois garde-fous, tous silencieux côté écriture (les données viennent de
// l'app) mais signalés côté lecture :
//  - **code inconnu** → ignoré (table d'effets d'une version antérieure) ;
//  - **code sur la mauvaise sorte** → ignoré : « Dégâts sur le Feu » sur un
//    artéfact de type ne pourra JAMAIS être satisfait, autant le dire ;
//  - **au-delà de 4** → tronqué, un artéfact n'a que 4 emplacements.
// Les doublons sont écartés : deux fois la même ligne n'est pas plus exigeant.
export function cleanArtifacts(
  raw: unknown,
  ctx: Issues,
  where: string,
  t?: Dictionnaire
): Record<ArtifactKind, number[]> {
  const out = emptyRecoArtifacts();
  if (raw == null) return out;
  if (typeof raw !== 'object') {
    signaler(ctx, t, (t) => t.partage.reco.artefactsPasObjet(where));
    return out;
  }
  for (const [cle, valeur] of Object.entries(raw as Record<string, unknown>)) {
    // Clés françaises du fichier, ou clés internes pour un fichier bricolé.
    const kind = KIND_PAR_CLE[cle] ?? (cle === 'element' || cle === 'archetype' ? (cle as ArtifactKind) : null);
    if (!kind) {
      signaler(ctx, t, (t) => t.partage.reco.sorteInconnue(where, cle));
      continue;
    }
    if (!Array.isArray(valeur)) {
      signaler(ctx, t, (t) => t.partage.reco.sortePasListe(where, cle));
      continue;
    }
    for (const v of valeur) {
      // Deux formes acceptées : le code nu (`300`) ou l'entrée écrite par
      // l'export (`{ code: 300, propriete: "…" }`). Le libellé n'est jamais lu :
      // il peut avoir été modifié à la main, le code fait seul autorité.
      const code = Number(v && typeof v === 'object' ? (v as Record<string, unknown>).code : v);
      if (!isArtifactSub(code)) {
        signaler(ctx, t, (t) => t.partage.reco.proprieteInconnue(where, String(v)));
        continue;
      }
      if (!artifactSubKinds(code).includes(kind)) {
        signaler(ctx, t, (t) => t.partage.reco.proprieteMauvaiseSorte(where, artifactSubLabel(code, t.jeu), cle));
        continue;
      }
      if (out[kind].includes(code)) continue;
      if (out[kind].length >= MAX_ARTIFACT_SUBS) {
        signaler(ctx, t, (t) => t.partage.reco.proprietesDeTrop(where, MAX_ARTIFACT_SUBS, cle));
        break;
      }
      out[kind].push(code);
    }
  }
  return out;
}

// Écriture des propriétés d'artéfact. Le code seul (`300`) ne se relit pas : le
// fichier est censé s'ouvrir et se corriger à la main, donc chaque entrée porte
// **le code ET son libellé**. Seul le code est lu à l'import — le libellé est là
// pour l'humain, et ne fait pas foi.
//
// Les sortes vides sont omises : un monstre qui n'exige aucun artéfact ne doit
// pas traîner deux listes vides dans le fichier.
function artifactsToJson(
  artifacts: Record<ArtifactKind, number[]> | undefined
): Record<string, { code: number; propriete: string }[]> | undefined {
  const out: Record<string, { code: number; propriete: string }[]> = {};
  for (const { key } of ARTIFACT_KINDS) {
    const codes = (artifacts?.[key] ?? []).filter(isArtifactSub).slice(0, MAX_ARTIFACT_SUBS);
    if (codes.length) {
      out[CLE_PAR_KIND[key]] = codes.map((code) => ({ code, propriete: artifactSubLabel(code, jeuFr) }));
    }
  }
  return Object.keys(out).length ? out : undefined;
}

// Écriture des défenses adverses visées par un deck (« fort contre »).
//
// ⚠️ Une défense **sans aucun monstre n'est pas écrite** : elle ne dit rien, et
// la relire créerait un bloc vide chez le destinataire. Même règle que les decks
// entièrement vides, qui ne sont pas exportés non plus.
function counterListToJson(counters: RecoCounter[] | undefined, slots: readonly RecoSlot[]): { fort_contre?: unknown[] } {
  const utiles = (counters ?? [])
    .filter((c) => c.monsters.some((m) => m.com2usId != null))
    .map((c) => {
      const ajustements = ajustementsUtiles(c, slots).map(ajustementToJson);
      return {
        monstres: c.monsters.map((m) =>
          m.com2usId == null ? null : { com2usId: m.com2usId, nom: texteSortant(m.name, 40) }
        ),
        // La note ne part que si elle existe, comme les consignes.
        ...(c.note.trim() ? { note: texteSortant(c.note, COUNTER_NOTE_MAX) } : {}),
        // La fiabilité aussi : une défense non notée n'écrit rien.
        ...(fiabiliteValide(c.fiabilite) !== undefined ? { fiabilite: c.fiabilite } : {}),
        // Les ajustements aussi : une défense jouée avec la base n'écrit rien.
        ...(ajustements.length ? { ajustements } : {}),
      };
    });
  return utiles.length ? { fort_contre: utiles } : {};
}

// Un ajustement : seulement ce qui diffère de la base. ⚠️ Une sorte d'artéfact vide
// S'ÉCRIT ici (plus rien d'exigé contre cette défense), là où le runage de base
// l'omet ; une stat à `null` aussi (plus exigée).
function ajustementToJson(a: RecoAjustement) {
  const out = noIssues();
  const artefacts: Record<string, { code: number; propriete: string }[]> = {};
  for (const { key } of ARTIFACT_KINDS) {
    const codes = a.artifacts?.[key];
    if (codes) artefacts[CLE_PAR_KIND[key]] = codes.filter(isArtifactSub).slice(0, MAX_ARTIFACT_SUBS).map((code) => ({ code, propriete: artifactSubLabel(code, jeuFr) }));
  }
  return {
    com2usId: a.com2usId,
    ...(a.setOptions ? { sets: cleanSetOptions(a.setOptions, out, '') } : {}),
    ...(Object.keys(artefacts).length ? { artefacts } : {}),
    ...(a.stats && Object.keys(a.stats).length ? { stats: a.stats } : {}),
    ...(a.tour !== undefined ? { tour: a.tour } : {}),
  };
}

// Lecture d'un ajustement : même tolérance que le runage d'un monstre. `null` sans
// monstre lisible ; rien de lisible : un ajustement vide, que la normalisation écarte.
function jsonToAjustement(raw: unknown, ctx: Issues, where: string, t: Dictionnaire): RecoAjustement | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = Number(o.com2usId);
  if (!Number.isFinite(id) || id <= 0) return null;
  const a: RecoAjustement = { com2usId: Math.round(id) };
  // Stats : une valeur > 0, ou `null` (plus exigée).
  if (o.stats && typeof o.stats === 'object') {
    const stats: Partial<Record<RecoStatKey, number | null>> = {};
    const nulles = Object.entries(o.stats as Record<string, unknown>).filter(([k, v]) => v === null && STAT_KEYS.has(k));
    for (const [k] of nulles) stats[k as RecoStatKey] = null;
    const sansNull = Object.fromEntries(Object.entries(o.stats as Record<string, unknown>).filter(([, v]) => v !== null));
    Object.assign(stats, cleanStats(sansNull, ctx, where, t));
    if (Object.keys(stats).length) a.stats = stats;
  }
  if (o.sets != null) a.setOptions = cleanSetOptions(o.sets, ctx, where, t);
  // Artéfacts : seulement les sortes écrites — une sorte absente garde la base.
  const brutsArtefacts = o.artefacts ?? o.artifacts;
  if (brutsArtefacts && typeof brutsArtefacts === 'object') {
    const artifacts: Partial<Record<ArtifactKind, number[]>> = {};
    for (const [cle, valeur] of Object.entries(brutsArtefacts as Record<string, unknown>)) {
      const kind = KIND_PAR_CLE[cle] ?? (cle === 'element' || cle === 'archetype' ? (cle as ArtifactKind) : null);
      if (kind) artifacts[kind] = cleanArtifacts({ [cle]: valeur }, ctx, where, t)[kind];
      else warn(ctx, t.partage.reco.sorteInconnue(where, cle));
    }
    if (Object.keys(artifacts).length) a.artifacts = artifacts;
  }
  if (o.tour === null) a.tour = null;
  else if (tourValide(o.tour) !== undefined) a.tour = tourValide(o.tour);
  return a;
}

// Lecture d'une défense adverse. Tolérante comme le reste : clés françaises ou
// anglaises, entrées invalides ignorées plutôt que bloquantes.
function jsonToCounter(raw: unknown, ctx: Issues, where: string, t: Dictionnaire): RecoCounter | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const bruts = (
    Array.isArray(o.monstres) ? o.monstres : Array.isArray(o.monsters) ? o.monsters : []
  ) as unknown[];
  if (bruts.length > 3) {
    warn(ctx, t.partage.reco.troisPremiers(where, bruts.length));
  }
  const monsters = [0, 1, 2].map((i) => {
    const m = (bruts[i] ?? null) as Record<string, unknown> | null;
    if (m == null || typeof m !== 'object') return { com2usId: null, name: '' };
    const id = Number(m.com2usId);
    const valide = Number.isFinite(id) && id > 0;
    if (m.com2usId != null && !valide) {
      warn(ctx, t.partage.reco.idInvalideMonstre(where, String(m.com2usId)));
    }
    const nom = m.nom ?? m.name;
    return {
      com2usId: valide ? Math.round(id) : null,
      name: typeof nom === 'string' ? nom.trim().slice(0, 40) : '',
    };
  });
  // Aucun monstre lisible → rien à montrer, on n'ajoute pas un bloc vide.
  if (!monsters.some((m) => m.com2usId != null)) return null;
  // Fiabilité : `fiabilite` ou `reliability`. Hors des demi-étoiles de 0 à 5,
  // ignorée sans bruit — la défense reste, non notée.
  const fiabilite = fiabiliteValide(o.fiabilite ?? o.reliability);
  // Ajustements : un par monstre au plus (le premier lu). Ils se normalisent avec
  // le deck (`jsonToDeck`), qui seul connaît le runage de base.
  const ajustements: RecoAjustement[] = [];
  const brutsAjustements = Array.isArray(o.ajustements) ? o.ajustements : Array.isArray(o.adjustments) ? o.adjustments : [];
  for (const b of brutsAjustements as unknown[]) {
    const a = jsonToAjustement(b, ctx, where, t);
    if (a && !ajustements.some((x) => x.com2usId === a.com2usId)) ajustements.push(a);
  }
  return {
    monsters,
    note: cleanText(o.note ?? o.consignes, COUNTER_NOTE_MAX, ctx, where, t),
    ...(fiabilite !== undefined ? { fiabilite } : {}),
    ...(ajustements.length ? { ajustements } : {}),
  };
}

// Texte borné, en signalant la troncature.
//
// ⚠️ **Trimé** : les espaces de tête et de queue ne veulent rien dire, et
// voyageaient jusque dans le fichier partagé. Le trim vient AVANT la troncature,
// sinon « …texte  » compterait ses espaces dans le maximum.
function cleanText(raw: unknown, max: number, ctx: Issues, where: string, t: Dictionnaire): string {
  if (typeof raw !== 'string') return '';
  const texte = raw.trim();
  if (texte.length > max) {
    warn(ctx, t.partage.reco.texteTronque(where, max));
    return texte.slice(0, max);
  }
  return texte;
}

// Pendant de `cleanText` pour l'ÉCRITURE : trim puis borne, sans rapport
// d'erreur (à l'export, la longueur est déjà garantie par la saisie).
//
// ⚠️ Le trim est fait ICI, à un seul endroit, plutôt que sur la douzaine
// d'appels `.slice()` de `recosToJson` — une seule copie oubliée aurait suffi à
// faire repartir des espaces dans un fichier partagé.
const texteSortant = (s: string | undefined, max: number) => (s ?? '').trim().slice(0, max);

/* --------------------------------------------------------------------------
 * Format JSON lisible — celui des FICHIERS échangés
 * ----------------------------------------------------------------------- */

// `sw-forge/recommandations` avant le rebranding : toujours relu (formatsExport.ts).
export const JSON_FORMAT = formatExport('recommandations');
// v3 : `sets` d'un monstre devient une LISTE DE POSSIBILITÉS (« Violent/Némésis
// OU Violent/Vengeance »). Les fichiers v1/v2 restent lus sans perte — leur
// liste de clés est reprise comme possibilité unique — mais on le SIGNALE à
// l'import pour inviter à réexporter, sinon un fichier ancien circule
// indéfiniment et personne ne sait qu'un format plus riche existe.
// v4 : un monstre peut exiger des **propriétés secondaires d'artéfact**
// (`artefacts: { attribut: [...], type: [...] }`). Les fichiers v3 restent lus
// sans perte — un monstre sans clé `artefacts` n'exige simplement rien.
export const JSON_VERSION = 5;

// Note d'une défense adverse. Plus courte que celle d'un deck : elle précise
// une condition (« si le Chloe est en lead »), elle ne raconte pas comment
// jouer — c'est le rôle des consignes du deck.
export const COUNTER_NOTE_MAX = 200;

// `source` d'une recommandation : l'identifiant stable de sa provenance, qui
// sert à reconnaître la recommandation qu'un fichier complète (recoFusion.ts).
// ⚠️ **Un champ en plus, pas une version de plus** : facultatif, il est ignoré
// en silence par une app qui ne le connaît pas, et un fichier sans lui se lit
// comme avant. Une version de plus ferait dire « réexporte-le » à chaque
// fichier v5 en circulation, pour rien.
// ⚠️ Trop longue, elle est IGNORÉE plutôt que tronquée : une source coupée ne
// reconnaîtrait plus rien et pourrait en confondre deux.
export const SOURCE_MAX = 200;

// `fiabilite` d'une défense visée (`fort_contre`) : même règle, un champ en
// plus. Une app qui ne le connaît pas lit la défense sans sa note.

// `tour` d'un monstre (l'ordre de tour du deck) : même règle, un champ en plus.

// `contributeurs` : les membres qui ont publié la recommandation dans son salon
// Discord, écrits par le service. Même règle que `source` : un champ en plus,
// ignoré par une app qui ne le connaît pas. Un nom vide ou en double est
// écarté, un nom trop long coupé à la longueur de l'auteur ; la liste est
// bornée, et ce qui n'est pas une liste de textes est ignoré sans bruit.
export const CONTRIBUTEURS_MAX = 50;

function cleanContributeurs(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const noms: string[] = [];
  for (const n of raw) {
    if (typeof n !== 'string') continue;
    const nom = n.trim().slice(0, 40);
    if (nom && !noms.includes(nom)) noms.push(nom);
    if (noms.length === CONTRIBUTEURS_MAX) break;
  }
  return noms.length ? noms : undefined;
}

function cleanSource(raw: unknown, ctx: Issues, where: string, t: Dictionnaire): string | undefined {
  if (raw == null) return undefined;
  if (typeof raw !== 'string') {
    warn(ctx, t.partage.reco.sourcePasTexte(where));
    return undefined;
  }
  const source = raw.trim();
  if (source.length > SOURCE_MAX) {
    warn(ctx, t.partage.reco.sourceTropLongue(where, SOURCE_MAX));
    return undefined;
  }
  return source || undefined;
}

// Clés en clair (français, comme l'interface) pour qu'un joueur puisse ouvrir
// le fichier, le relire et le corriger sans décodeur.
function recoToJson(r: Reco) {
  // À l'écriture les données viennent de l'app : rien à signaler, les messages
  // (en français, la langue du fichier) ne sont jamais lus.
  const out = noIssues();
  const contributeurs = cleanContributeurs(r.contributeurs);
  return {
    nom: texteSortant(r.name, 60),
    auteur: texteSortant(r.author, 40),
    // ⚠️ Repartie telle quelle : une recommandation reçue puis repartagée garde
    // sa provenance, et se fusionne encore chez celui qui la reçoit. Omise
    // quand il n'y en a pas, comme une liste vide.
    ...(r.source?.trim() ? { source: texteSortant(r.source, SOURCE_MAX) } : {}),
    ...(contributeurs ? { contributeurs } : {}),
    consignes: texteSortant(r.note, NOTE_MAX),
    decks: r.decks
      .filter((d) => d.slots.some((s) => s.com2usId != null))
      .map((d) => ({
        nom: texteSortant(d.name, 40),
        consignes: texteSortant(d.note, DECK_NOTE_MAX),
        // ⚠️ Omise quand il n'y en a pas — comme les sortes d'artéfact vides :
        // un deck sans défense visée ne traîne pas une liste vide dans le
        // fichier. La clé absente se relit comme « aucune ».
        ...counterListToJson(d.counters, d.slots),
        monstres: d.slots.map((sl) =>
          sl.com2usId == null
            ? null
            : {
                com2usId: sl.com2usId,
                nom: texteSortant(sl.name, 40),
                sets: cleanSetOptions(sl.setOptions, out, ''),
                artefacts: artifactsToJson(sl.artifacts),
                stats: cleanStats(sl.stats, out, ''),
                // Un monstre sans rang dans l'ordre de tour n'écrit rien.
                ...(tourValide(sl.tour) !== undefined ? { tour: sl.tour } : {}),
              }
        ),
      })),
  };
}

// Empreinte du CONTENU d'une recommandation — nom, consignes et decks, sous la
// forme normalisée de l'export —, sans auteur, contributeurs ni source. Deux
// recommandations de même contenu ont la même empreinte, qu'elles viennent du
// stockage (`[[]]` pour des sets vides) ou d'un fichier (`[]`) : c'est elle qui
// dit si une recommandation liée est modifiée (lib/recoDiscord.ts).
export function empreinteContenu(r: Pick<Reco, 'name' | 'note' | 'decks'>): string {
  const j = recoToJson({ id: '', origin: 'mine', author: '', name: r.name, note: r.note, decks: r.decks });
  return JSON.stringify([j.nom, j.consignes, j.decks]);
}

// Empreinte d'un deck, même normalisation. Un deck sans monstre n'en a pas
// d'autre que « vide » : il n'est jamais exporté.
export function empreinteDeck(d: RecoDeck): string {
  return JSON.stringify(recoToJson({ id: '', origin: 'mine', author: '', name: '', note: '', decks: [d] }).decks);
}

// Sérialise en JSON indenté (fichier destiné à être lu par un humain). `compact` :
// sans indentation, deux fois et demie plus léger — pour une publication Discord,
// bornée en taille (api/_source/service/recoSalon.ts, `TAILLE_MAX`).
export function encodeRecosJson(recos: Reco[], { compact = false }: { compact?: boolean } = {}): string {
  const utiles = recos.filter((r) => r.decks.some((d) => d.slots.some((s) => s.com2usId != null)));
  return JSON.stringify(
    {
      format: JSON_FORMAT,
      version: JSON_VERSION,
      exporte_le: new Date().toISOString(),
      recommandations: utiles.map(recoToJson),
    },
    null,
    compact ? undefined : 2
  );
}

// Lecture tolérante d'un slot au format lisible. Les clés anglaises (celles du
// modèle interne) sont acceptées en plus des françaises : un fichier bricolé à
// partir des types passe quand même.
function jsonToSlot(raw: unknown, ctx: Issues, where: string, t: Dictionnaire): RecoSlot {
  if (raw == null) return emptyRecoSlot();
  if (typeof raw !== 'object') {
    warn(ctx, t.partage.reco.slotInvalide(where));
    return emptyRecoSlot();
  }
  const o = raw as Record<string, unknown>;
  const nom = o.nom ?? o.name;
  const rawId = o.com2usId;
  const id = Number(rawId);
  const valide = Number.isFinite(id) && id > 0;
  if (rawId != null && !valide) {
    warn(ctx, t.partage.reco.idInvalideSlot(where, String(rawId)));
  }
  return {
    com2usId: valide ? Math.round(id) : null,
    name: typeof nom === 'string' ? nom.trim().slice(0, 40) : '',
    stats: cleanStats(o.stats, ctx, where, t),
    setOptions: cleanSetOptions(o.sets, ctx, where, t),
    artifacts: cleanArtifacts(o.artefacts ?? o.artifacts, ctx, where, t),
    // Ni 1, ni 2, ni 3 : ignoré sans bruit.
    ...(tourValide(o.tour) !== undefined ? { tour: tourValide(o.tour) } : {}),
  };
}

function jsonToDeck(raw: unknown, ctx: Issues, where: string, t: Dictionnaire): RecoDeck {
  const o = (raw ?? {}) as Record<string, unknown>;
  const nom = o.nom ?? o.name;
  const note = o.consignes ?? o.note;
  const name = typeof nom === 'string' ? nom.trim().slice(0, 40) : '';
  const label = name ? `${where} « ${name} »` : where;
  const slots = (
    Array.isArray(o.monstres) ? o.monstres : Array.isArray(o.slots) ? o.slots : []
  ) as unknown[];
  if (slots.length > 3) {
    warn(ctx, t.partage.reco.troisPremiers(label, slots.length));
  }
  // Défenses visées — absentes des fichiers ≤ v4, qui n'en exigent donc aucune.
  const bruts = (
    Array.isArray(o.fort_contre) ? o.fort_contre : Array.isArray(o.counters) ? o.counters : []
  ) as unknown[];
  const counters = bruts
    .map((c, i) => jsonToCounter(c, ctx, t.partage.reco.defenseVisee(label, i + 1), t))
    .filter((c): c is RecoCounter => c !== null);

  const lus = toursUniques([0, 1, 2].map((i) => jsonToSlot(slots[i], ctx, t.partage.reco.monstre(label, i + 1), t)));
  return {
    name,
    note: cleanText(note, DECK_NOTE_MAX, ctx, label, t),
    slots: lus,
    // ⚠️ Normalisés sur le runage de base : un ajustement d'un monstre absent du deck,
    // ou égal à la base, disparaît ; ne reste que ce qui diffère vraiment.
    counters: counters.map((c) => (c.ajustements ? avecRunage(c, lus, runageContre({ slots: lus }, { ...c, ajustements: ajustementsUtiles(c, lus) })) : c)),
  };
}

// Décode un fichier JSON de recommandations. Renvoie null si ce n'est pas un
// export reconnaissable (on n'essaie pas de deviner n'importe quelle structure).
// Les messages sont écrits dans la langue de `t`.
export function decodeRecosJson(text: string, t: Dictionnaire, ctx: Issues = noIssues()): RecoPayload[] | null {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(text) as Record<string, unknown>;
  } catch (e) {
    ctx.errors.push(t.partage.jsonInvalide((e as Error).message));
    return null;
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    ctx.errors.push(t.partage.reco.objetAttendu);
    return null;
  }
  if (typeof obj.format === 'string' && !formatReconnu(obj.format, 'recommandations')) {
    warn(ctx, t.partage.reco.autreFormat(obj.format, JSON_FORMAT));
  }
  // Fichier d'une version antérieure : lu sans perte, mais on le dit.
  const version = Number(obj.version);
  if (Number.isFinite(version) && version < JSON_VERSION) {
    warn(ctx, t.partage.reco.versionAncienne(version, JSON_VERSION, NOM_APP));
  }
  const list = (
    Array.isArray(obj.recommandations) ? obj.recommandations : Array.isArray(obj.recos) ? obj.recos : null
  ) as unknown[] | null;
  if (!list) {
    ctx.errors.push(t.partage.reco.recosAbsentes(NOM_APP));
    return null;
  }
  if (list.length === 0) {
    ctx.errors.push(t.partage.reco.aucuneReco);
    return null;
  }

  const out: RecoPayload[] = [];
  list.forEach((raw, ri) => {
    if (!raw || typeof raw !== 'object') {
      warn(ctx, t.partage.reco.recoInvalide(ri + 1));
      return;
    }
    const r = raw as Record<string, unknown>;
    const nom = r.nom ?? r.name;
    const name = typeof nom === 'string' && nom.trim() ? nom.trim().slice(0, 60) : t.partage.reco.nomParDefaut;
    const label = `« ${name} »`;
    const rawDecks = Array.isArray(r.decks) ? r.decks : [];
    if (rawDecks.length === 0) warn(ctx, t.partage.reco.sansDecks(label));
    const decks = rawDecks
      .map((d, di) => jsonToDeck(d, ctx, t.partage.reco.deck(label, di + 1), t))
      .filter((d) => {
        if (d.slots.some((s) => s.com2usId != null)) return true;
        warn(ctx, t.partage.reco.deckVide(label));
        return false;
      });
    if (decks.length === 0) {
      warn(ctx, t.partage.reco.sansDeckUtile(label));
      return;
    }
    const auteur = r.auteur ?? r.author;
    const consignes = r.consignes ?? r.note;
    const source = cleanSource(r.source, ctx, label, t);
    const contributeurs = cleanContributeurs(r.contributeurs);
    out.push({
      name,
      author: typeof auteur === 'string' ? auteur.trim().slice(0, 40) : '',
      note: cleanText(consignes, NOTE_MAX, ctx, label, t),
      decks,
      ...(source ? { source } : {}),
      ...(contributeurs ? { contributeurs } : {}),
    });
  });

  if (out.length === 0) {
    ctx.errors.push(t.partage.reco.aucuneUtile);
    return null;
  }
  return out;
}

/* --------------------------------------------------------------------------
 * Validateur d'import
 * ----------------------------------------------------------------------- */

export interface ImportReport extends Issues {
  recos: RecoPayload[] | null; // null = rien d'importable
  counts: { recos: number; decks: number; monstres: number };
}

// **Validateur d'import** — JSON uniquement (fichier `.json` ou texte collé).
// Rend compte de ce qu'il a lu : erreurs bloquantes ET corrections appliquées
// (clés inconnues, valeurs hors bornes, decks vides…), dans la langue de `t`.
export function validateRecosImport(text: string, t: Dictionnaire): ImportReport {
  const ctx = noIssues();
  const empty: ImportReport = { ...ctx, recos: null, counts: { recos: 0, decks: 0, monstres: 0 } };

  const texte = text.trim();
  if (!texte) {
    ctx.errors.push(t.partage.contenuVide);
    return { ...empty, ...ctx };
  }
  // Message explicite plutôt qu'une erreur de parseur cryptique si on colle
  // autre chose qu'un JSON.
  if (!texte.startsWith('{') && !texte.startsWith('[')) {
    ctx.errors.push(t.partage.reco.attenduRecos);
    return { ...empty, ...ctx };
  }

  const recos = decodeRecosJson(texte, t, ctx);
  if (!recos) return { ...empty, ...ctx };

  const decks = recos.reduce((n, r) => n + r.decks.length, 0);
  const monstres = recos.reduce(
    (n, r) => n + r.decks.reduce((m, d) => m + d.slots.filter((s) => s.com2usId != null).length, 0),
    0
  );
  return { ...ctx, recos, counts: { recos: recos.length, decks, monstres } };
}

// Nom de fichier propre pour le téléchargement (« Def anti-Trevor » → « def-anti-trevor »).
export function slugify(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '') // marques diacritiques laissées par NFD
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'recos'
  );
}
