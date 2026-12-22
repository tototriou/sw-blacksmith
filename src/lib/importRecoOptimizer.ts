import { ARTIFACT_KINDS, RECO_STATS, type Monster, type RecoDeck, type RecoSlot } from '../types';
import type { CriteresPartielsOptimizer } from './criteresOptimizer';
import { retrouverDeckCompositionOptimizer, selecteurRepliCompositionOptimizer } from './deckCompositionOptimizer';
import { artifactSubKinds, artifactSubName, isArtifactSub, SET_BONUS, setsCost, MAX_SET_PIECES } from './effects';
import type { Dictionnaire } from '../i18n/fr';
import type { ImportOptimizer } from './importEquipes';
import { idCanoniqueCollab } from './monsterForms';
import type { ReglageTour } from './ordreEtTick';
import { tickAtteint, tourValide, toutSwift } from './recoOrdre';
import { siegeLeadFor, speedLeadOf, type LeadInfo } from './speed';
import { tickDeVitesse } from './speedTune';
import { exclusionSelectorKey, resolveExclusionEntry, type ExclusionSelector, type ExclusionSourceData } from './optimizerExclusion';

// Le monstre d'un `com2usId`, par un index construit UNE fois par jeu de
// données (`monsterById` est le même objet tant que les données ne changent
// pas). ⚠️ Un `[...values()].find` par slot recopiait et parcourait tous les
// monstres du jeu : la page des recommandations le paie pour chaque deck
// affiché. Le PREMIER rencontré l'emporte, comme avec `find`.
type MonstresParId = ExclusionSourceData['monsterById'];
type MonstreDesDonnees = MonstresParId extends Map<string, infer M> ? M : never;
const INDEX_COM2US = new WeakMap<MonstresParId, Map<number, MonstreDesDonnees>>();
function monstreDuCom2us(data: ExclusionSourceData, com2usId: number | null | undefined): MonstreDesDonnees | undefined {
  if (com2usId == null) return undefined;
  let index = INDEX_COM2US.get(data.monsterById);
  if (!index) {
    index = new Map();
    for (const m of data.monsterById.values()) if (m.com2usId != null && !index.has(m.com2usId)) index.set(m.com2usId, m);
    INDEX_COM2US.set(data.monsterById, index);
  }
  return index.get(com2usId);
}

function criteresDuSlot(slot: RecoSlot, libelle: string, messages: string[], t: Dictionnaire): CriteresPartielsOptimizer {
  const m = t.optimizer.importsEquipe.reco;
  const criteres: CriteresPartielsOptimizer = { minStats: {}, comboSets: [], lignesVerrouillees: [] };
  for (const [key, valeur] of Object.entries(slot.stats)) {
    const stat = RECO_STATS.find(s => s.key === key);
    if (!stat || !Number.isFinite(valeur)) {
      messages.push(m.minimumNonImporte(libelle, key));
    } else if (valeur > 0) {
      // La confrontation juge les totaux de fiche, sans soustraire la base.
      if (stat.key === 'spd') criteres.vitesse = { minimum: valeur };
      else criteres.minStats![stat.key] = valeur;
    }
  }
  const premier = slot.setOptions?.[0] ?? [];
  if (premier.some(s => !Object.prototype.hasOwnProperty.call(SET_BONUS, s) || s === 'intangible') || setsCost(premier) > MAX_SET_PIECES) {
    messages.push(m.runageNonImporte(libelle));
  } else criteres.comboSets = [...premier];
  if (!criteres.comboSets!.length) messages.push(t.optimizer.importsEquipe.aucunSet(libelle));
  if (slot.setOptions?.length > 1) messages.push(m.premierRunage(libelle));

  const sortesParCode = new Map<number, Set<string>>();
  for (const { key } of ARTIFACT_KINDS) {
    for (const code of slot.artifacts?.[key] ?? []) {
      // Vérifier le code avant la sorte : le repli d'un code inconnu admet les deux.
      if (!Number.isSafeInteger(code) || !isArtifactSub(code) || !artifactSubKinds(code).includes(key)) {
        messages.push(m.proprieteNonImportee(libelle, code, key));
        continue;
      }
      const sortes = sortesParCode.get(code) ?? new Set<string>();
      sortes.add(key);
      sortesParCode.set(code, sortes);
    }
  }
  for (const [code, sortes] of sortesParCode) {
    // Ces seuils incluent les anciennes lignes ; ils ne sont pas les minima de tirage actuels.
    criteres.lignesVerrouillees!.push({ code, min: code === 218 ? 0.1 : 1 });
    if (sortes.size === 2) messages.push(m.deuxPieces(libelle, artifactSubName(code, t.jeu)));
    else {
      const piece = sortes.has('element') ? m.pieceAttribut : m.pieceType;
      const portee = artifactSubKinds(code).length === 2 ? m.porteeLibre : m.porteeSeule(piece);
      messages.push(m.unePiece(libelle, artifactSubName(code, t.jeu), piece, portee));
    }
  }
  if (criteres.minStats!.res || criteres.minStats!.acc) messages.push(m.resPreFiche(libelle));
  return criteres;
}

// L'ordre de tour et le tick du deck, posés sur le membre. ⚠️ Le tick est celui
// dont le raccourci est allumé sur la recommandation (`tickAtteint`) : la VIT
// recommandée reste importée, et relève le minimum quand elle le dépasse.
function tourDuSlot(slot: RecoSlot, monstre: Monster, lead: LeadInfo | null): { tour?: ReglageTour } {
  const vitesse = toutSwift(slot) ? null : tickAtteint(monstre.stats.speed, siegeLeadFor(lead, monstre.element), slot.stats.spd);
  const rang = tourValide(slot.tour);
  if (rang === undefined && vitesse === null) return {};
  return { tour: { ...(rang !== undefined ? { rang } : {}), ...(vitesse !== null ? { tick: { n: tickDeVitesse(vitesse), contenu: 'siege' } } : {}) } };
}

export function importerRecoOptimizer(deck: RecoDeck, data: ExclusionSourceData, t: Dictionnaire): ImportOptimizer {
  const m = t.optimizer.importsEquipe.reco;
  const nom = deck.name.trim() || m.deckRecommande;
  const resultat: ImportOptimizer = { nomListe: nom, contenu: 'guilde', membres: [], equipes: [], ignores: [], messages: [] };
  const retrouve = retrouverDeckCompositionOptimizer({ type: 'recommandation', deck }, data);
  const offenseRetenue = retrouve?.source === 'siege-offense' ? retrouve : null;
  const slotsUtilises = new Set<number>();
  const selecteursPris = new Set<string>();
  let leader: ExclusionSelector | undefined;
  const leadVitesse = speedLeadOf(monstreDuCom2us(data, deck.slots[0]?.com2usId));
  deck.slots.forEach((slot, index) => {
    if (slot.com2usId === null) return;
    const monstre = monstreDuCom2us(data, slot.com2usId);
    const libelle = monstre?.name ?? (slot.name || m.espece(slot.com2usId));
    let selector: ExclusionSelector = { source: 'unowned', monsterId: String(monstre?.id ?? slot.com2usId) };
    const ignorer = (raison: string) => resultat.ignores.push({ selector: { ...selector }, libelle, raison });
    if (!monstre || !Number.isSafeInteger(slot.com2usId) || slot.com2usId <= 0) {
      ignorer(m.monstreInconnu);
      return;
    }
    // ⚠️ Une collaboration et sa version SW sont le même monstre : un Werner
    // possédé sert le Gojo du deck, comme la confrontation l'a jugé.
    const cible = idCanoniqueCollab(slot.com2usId, monstre.jumeauCollab);
    const memeMonstre = (fiche: { com2usId: number | null; jumeauCollab?: number | null } | undefined) =>
      fiche?.com2usId != null && idCanoniqueCollab(fiche.com2usId, fiche.jumeauCollab) === cible;
    const slotIndex = offenseRetenue?.team.slots.findIndex((s, i) => !slotsUtilises.has(i) && s.monsterId !== null
        && memeMonstre(data.monsterById.get(s.monsterId)));
    if (offenseRetenue && slotIndex !== undefined && slotIndex >= 0) {
      slotsUtilises.add(slotIndex);
      selector = { source: offenseRetenue.source, teamId: offenseRetenue.team.id, slotIndex };
    } else {
      if (offenseRetenue) resultat.messages.push(m.repliCompte(libelle));
      let choisi = selecteurRepliCompositionOptimizer(String(monstre.id), slot.com2usId, data, 'offense', selecteursPris);
      const jumeau = monstre.jumeauCollab != null
        ? monstreDuCom2us(data, monstre.jumeauCollab) : undefined;
      if ((!choisi || choisi.source === 'unowned') && jumeau?.com2usId != null) {
        const autre = selecteurRepliCompositionOptimizer(String(jumeau.id), jumeau.com2usId, data, 'offense', selecteursPris);
        if (autre && autre.source !== 'unowned') choisi = autre;
      }
      if (!choisi) {
        ignorer(m.aucunExemplaire);
        return;
      }
      selector = choisi;
    }
    const resolu = resolveExclusionEntry(selector, data);
    if (!resolu || resolu.monster.com2usId == null || !memeMonstre(resolu.monster)) {
      ignorer(t.optimizer.importsEquipe.exemplaireIntrouvable);
      return;
    }
    selecteursPris.add(exclusionSelectorKey(selector));
    if (retrouve) {
      // collectOwnedTeams garde le dernier slot résolvable de chaque espèce.
      const slotJuge = retrouve.team.slots.reduce((dernier, s, i) => s.gear && s.monsterId !== null
        && memeMonstre(data.monsterById.get(s.monsterId)) ? i : dernier, -1);
      if (slotJuge >= 0 && exclusionSelectorKey(selector) !== exclusionSelectorKey({ source: retrouve.source, teamId: retrouve.team.id, slotIndex: slotJuge })) {
        resultat.messages.push(m.autreExemplaire(libelle));
      }
    }
    // L'identité du membre est celle du monstre résolu : Werner, même pour le Gojo du deck.
    resultat.membres.push({ selector: { ...selector }, com2usId: resolu.monster.com2usId, libelle,
      criteres: criteresDuSlot(slot, libelle, resultat.messages, t), ...tourDuSlot(slot, monstre, leadVitesse) });
    if (index === 0) leader = { ...selector };
  });
  const monstreLeader = monstreDuCom2us(data, deck.slots[0]?.com2usId);
  resultat.equipes.push({ libelle: nom, members: resultat.membres.map(m => ({ ...m.selector })),
    ...(leader ? { leader } : {}), lead: structuredClone(monstreLeader?.leaderSkill ?? null) });
  return resultat;
}
