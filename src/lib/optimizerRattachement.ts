import { comptePeutJuger, exclusionCandidatesFor, exclusionSelectorKey, nonPossedeLibre, resolveExclusionEntry, revalidateBuilds,
  type ExclusionSelector, type ExclusionSource, type ExclusionSourceData } from './optimizerExclusion';
import { cleMemoireMembre, type ContenuListeOptimizer, type IdentiteMembreOptimizer, type StockageOptimizer } from './optimizerMemberStorage';
import type { Dictionnaire } from '../i18n/fr';

export interface RattachementMembreOptimizer {
  listId: string;
  avant: ExclusionSelector;
  apres: ExclusionSelector;
  com2usId: number;
}
export interface RapportReverificationOptimizer {
  compteVide: boolean;
  membresRetires: number;
  buildsRetires: number;
  rattachements: RattachementMembreOptimizer[];
  identitesAcquises: string[];
  buildsIncomplets: string[];
  memoiresInactives: string[];
  memoiresSuivantSelecteur: string[];
  equipesModifiees: string[];
  equipesDissoutes: string[];
  messages: string[];
}

/** L'identité ne dépend jamais d'une mémoire de critères ni des runes portées. */
export function enregistrerIdentiteMembre(identities: StockageOptimizer['identities'], membre: IdentiteMembreOptimizer) {
  const cle = cleMemoireMembre(membre.listId, membre.selector);
  if (identities.has(cle) || !Number.isSafeInteger(membre.com2usId) || membre.com2usId <= 0) return identities;
  return new Map([...identities, [cle, { ...membre, selector: { ...membre.selector } }]]);
}

/** Appeler sur le compte présent avant de remplacer ses données par un import. */
export function acquerirIdentitesMembres(stockage: StockageOptimizer, data: ExclusionSourceData): StockageOptimizer {
  let identities = stockage.identities;
  for (const membre of stockage.members) {
    if (identities.has(cleMemoireMembre(membre.listId, membre.selector))) continue;
    const resolu = resolveExclusionEntry(membre.selector, data);
    if (resolu?.monster.com2usId) identities = enregistrerIdentiteMembre(identities, { ...membre, com2usId: resolu.monster.com2usId });
  }
  return identities === stockage.identities ? stockage : { ...stockage, identities };
}

const ORDRES: Record<ContenuListeOptimizer | 'absent', readonly ExclusionSource[]> = {
  guilde: ['siege-defense', 'siege-offense', 'box', 'rta'],
  arene: ['rta', 'box', 'siege-defense', 'siege-offense'],
  rta: ['rta', 'box', 'siege-defense', 'siege-offense'],
  donjon: ['box', 'rta', 'siege-defense', 'siege-offense'],
  raid: ['box', 'rta', 'siege-defense', 'siege-offense'],
  autre: ['box', 'rta', 'siege-defense', 'siege-offense'],
  absent: ['box', 'rta', 'siege-defense', 'siege-offense'],
};

/** Préserver chaque membre ; les clés migrent simultanément, y compris en cas de permutation. */
export function rattacherStockageOptimizer(stockage: StockageOptimizer, data: ExclusionSourceData, runeIds: Set<number>, t: Dictionnaire, artifactIds?: Set<number>) {
  const m = t.optimizer.rattachement;
  const rapport: RapportReverificationOptimizer = { compteVide: false, membresRetires: 0, buildsRetires: 0,
    rattachements: [], identitesAcquises: [], buildsIncomplets: [], memoiresInactives: [], memoiresSuivantSelecteur: [],
    equipesModifiees: [], equipesDissoutes: [], messages: [] };
  if (!comptePeutJuger(data, runeIds)) { rapport.compteVide = true; return { stockage, rapport }; }
  const acquis = acquerirIdentitesMembres(stockage, data);
  const noms = new Map(stockage.lists.map(l => [l.id, l.name]));
  const liste = (id: string) => noms.get(id) ?? m.listeIntrouvable;
  for (const [cle, identite] of acquis.identities) if (!stockage.identities.has(cle)) {
    rapport.identitesAcquises.push(cle);
    const nom = resolveExclusionEntry(identite.selector, data)?.monster.name ?? m.monstre;
    rapport.messages.push(m.identiteAcquise(liste(identite.listId), nom));
  }
  const prises = new Map<string, Set<string>>();
  const clesGardees = new Set<string>();
  const occupees = (listId: string) => {
    if (!prises.has(listId)) prises.set(listId, new Set());
    return prises.get(listId)!;
  };
  // Les sources où chercher l'exemplaire d'un membre. ⚠️ Un membre non possédé
  // ne prend un exemplaire réel que comme la recherche en ajoute un : la Box
  // seule si l'espèce y est (ses presets RTA ou siège ne sont pas des copies de
  // plus), sinon les représentants dans l'ordre du contenu.
  const sourcesPour = (membre: StockageOptimizer['members'][number], com2usId: number): readonly ExclusionSource[] => {
    const ordre = ORDRES[acquis.listContents.get(membre.listId) ?? 'absent'];
    if (membre.selector.source !== 'unowned') return ordre;
    return exclusionCandidatesFor('box', data, null, null, false).some(c => c.monster.com2usId === com2usId) ? ['box'] : ordre;
  };
  const exemplairesLibres = (membre: StockageOptimizer['members'][number], com2usId: number) => sourcesPour(membre, com2usId)
    .flatMap(source => exclusionCandidatesFor(source, data, null, null, false))
    .filter(c => c.monster.com2usId === com2usId && !occupees(membre.listId).has(exclusionSelectorKey(c.selector)));
  // Réserver d'abord les références valides ; les références sans destination
  // seront bloquées avant de publier les rattachements. ⚠️ **Un membre non
  // possédé bascule sur un exemplaire réel resté hors de la liste** (demande
  // de l'utilisateur) : un réimport à jour apporte l'exemplaire qui manquait,
  // pour une espèce nouvelle comme pour un exemplaire de plus. Les références
  // réelles sont donc réservées avant lui, puis chaque non possédé prend un
  // exemplaire libre tant qu'il en reste ; les autres gardent leur clé.
  const gardable = (membre: StockageOptimizer['members'][number]) => {
    const cle = cleMemoireMembre(membre.listId, membre.selector), identite = acquis.identities.get(cle);
    const resolu = resolveExclusionEntry(membre.selector, data), key = exclusionSelectorKey(membre.selector);
    return identite && resolu?.monster.com2usId === identite.com2usId && !occupees(membre.listId).has(key) ? identite : null;
  };
  for (const membre of acquis.members) if (membre.selector.source !== 'unowned' && gardable(membre)) {
    clesGardees.add(cleMemoireMembre(membre.listId, membre.selector)); occupees(membre.listId).add(exclusionSelectorKey(membre.selector));
  }
  const promis = new Map<string, Set<string>>();
  for (const membre of acquis.members) {
    const identite = membre.selector.source === 'unowned' ? gardable(membre) : null;
    if (!identite) continue;
    const dejaPromis = promis.get(membre.listId) ?? new Set<string>();
    const libre = exemplairesLibres(membre, identite.com2usId).find(c => !dejaPromis.has(exclusionSelectorKey(c.selector)));
    if (libre) { promis.set(membre.listId, dejaPromis.add(exclusionSelectorKey(libre.selector))); continue; }
    clesGardees.add(cleMemoireMembre(membre.listId, membre.selector)); occupees(membre.listId).add(exclusionSelectorKey(membre.selector));
  }
  function destinationPour(membre: StockageOptimizer['members'][number]): ExclusionSelector | undefined {
    const cle = cleMemoireMembre(membre.listId, membre.selector), identite = acquis.identities.get(cle);
    if (!identite) return undefined;
    const prisesListe = occupees(membre.listId);
    const runesBuild = new Set(acquis.validated.filter(b => cleMemoireMembre(b.listId, b.selector) === cle).flatMap(b => b.runeIds));
    let selector: ExclusionSelector | undefined;
    for (const source of sourcesPour(membre, identite.com2usId)) {
      let meilleur = -1;
      for (const candidat of exclusionCandidatesFor(source, data, null, null, false)) {
        if (candidat.monster.com2usId !== identite.com2usId || prisesListe.has(exclusionSelectorKey(candidat.selector))) continue;
        const commun = candidat.gear.runes.filter(r => runesBuild.has(r.id)).length;
        if (commun > meilleur) { meilleur = commun; selector = candidat.selector; }
      }
      if (selector) break;
    }
    const monstre = [...data.monsterById.values()].find(m => m.com2usId === identite.com2usId);
    // Un non possédé sans exemplaire réel libre garde sa clé si personne ne l'a prise.
    if (!selector && membre.selector.source === 'unowned' && !prisesListe.has(exclusionSelectorKey(membre.selector))
      && resolveExclusionEntry(membre.selector, data)?.monster.com2usId === identite.com2usId) selector = membre.selector;
    if (!selector && monstre) selector = nonPossedeLibre(String(monstre.id), prisesListe);
    return selector;
  }
  // `inchangees` : un non possédé sans exemplaire libre qui retrouve sa propre clé.
  const clesBloquees = new Set(clesGardees), migrations = new Map<string, ExclusionSelector>(), inchangees = new Set<string>();
  // Une référence gardée faute de destination reste occupée. Recalculer le
  // plan avec cette réservation évite qu'un autre membre l'ait déjà prise.
  // Chaque reprise bloque au moins une clé supplémentaire : au plus autant
  // de reprises que de membres, sans publier de stockage ni de rapport provisoire.
  // Les membres réels d'abord : un non possédé ne prend jamais l'exemplaire
  // qu'un membre réel dont la référence a disparu aurait retrouvé.
  const ordreDesDestinations = [...acquis.members.filter(m => m.selector.source !== 'unowned'),
    ...acquis.members.filter(m => m.selector.source === 'unowned')];
  let nouvellesReferencesGardees: boolean;
  do {
    nouvellesReferencesGardees = false; prises.clear(); migrations.clear(); inchangees.clear();
    for (const membre of acquis.members) if (clesBloquees.has(cleMemoireMembre(membre.listId, membre.selector))) {
      occupees(membre.listId).add(exclusionSelectorKey(membre.selector));
    }
    for (const membre of ordreDesDestinations) {
      const cle = cleMemoireMembre(membre.listId, membre.selector);
      if (clesBloquees.has(cle)) continue;
      const selector = destinationPour(membre);
      if (selector) {
        occupees(membre.listId).add(exclusionSelectorKey(selector));
        if (exclusionSelectorKey(selector) === exclusionSelectorKey(membre.selector)) inchangees.add(cle);
        else migrations.set(cle, selector);
      } else { clesBloquees.add(cle); nouvellesReferencesGardees = true; }
    }
  } while (nouvellesReferencesGardees);
  const members = acquis.members.map(membre => {
    const cle = cleMemoireMembre(membre.listId, membre.selector), identite = acquis.identities.get(cle);
    if (clesGardees.has(cle) || inchangees.has(cle)) return membre;
    if (!identite) {
      rapport.messages.push(m.membreConserve(liste(membre.listId), exclusionSelectorKey(membre.selector)));
      return membre;
    }
    const selector = migrations.get(cle);
    if (!selector) {
      rapport.messages.push(m.especeAbsente(liste(membre.listId), identite.com2usId));
      return membre;
    }
    const monstre = [...data.monsterById.values()].find(m => m.com2usId === identite.com2usId);
    rapport.rattachements.push({ listId: membre.listId, avant: membre.selector, apres: selector, com2usId: identite.com2usId });
    rapport.messages.push(m.rattache(liste(membre.listId), String(monstre?.name ?? identite.com2usId), exclusionSelectorKey(membre.selector), exclusionSelectorKey(selector)));
    return { ...membre, selector };
  });
  const migrer = (listId: string, selector: ExclusionSelector) => migrations.get(cleMemoireMembre(listId, selector)) ?? selector;
  const rejets = { ...acquis.rejets };
  function migrerIndex<T extends IdentiteMembreOptimizer>(index: Map<string, T>, genre: 'memories' | 'identities'): Map<string, T> {
    if (!migrations.size) return index;
    const resultat = new Map<string, T>();
    // Les entrées migrées ont priorité ; les entrées orphelines en collision
    // restent dans les rejets, sans écrasement ni réactivation automatique.
    const entrees = [...index].sort(([a], [b]) => Number(migrations.has(b)) - Number(migrations.has(a)));
    for (const [cle, valeur] of entrees) {
      const selector = migrer(valeur.listId, valeur.selector), destination = cleMemoireMembre(valeur.listId, selector);
      if (resultat.has(destination)) {
        rejets[genre] = [...(rejets[genre] ?? []), [cle, valeur]];
        rapport.messages.push(m.collision(genre, cle));
      } else resultat.set(destination, selector === valeur.selector ? valeur : { ...valeur, selector });
    }
    return resultat;
  }
  const identities = migrerIndex(acquis.identities, 'identities'), memories = migrerIndex(acquis.memories, 'memories');
  const teams = acquis.teams.map(equipe => {
    const members = equipe.members.map(s => migrer(equipe.listId, s));
    const leader = equipe.leader ? migrer(equipe.listId, equipe.leader) : undefined;
    // Les liens du speed tune nomment les membres par le même sélecteur : ils migrent avec eux.
    const liens = equipe.speedTune?.membres.map((l) => {
      const selector = migrer(equipe.listId, l.selector);
      return selector === l.selector ? l : { ...l, selector };
    });
    const liensInchanges = !liens || liens.every((l, i) => l === equipe.speedTune!.membres[i]);
    if (members.every((s, i) => s === equipe.members[i]) && leader === equipe.leader && liensInchanges) return equipe;
    rapport.equipesModifiees.push(equipe.id);
    return { ...equipe, members, ...(leader ? { leader } : {}),
      ...(equipe.speedTune && liens ? { speedTune: { ...equipe.speedTune, membres: liens } } : {}) };
  });
  const builds = acquis.validated.map(build => {
    const selector = migrer(build.listId, build.selector);
    return selector === build.selector ? build : { ...build, selector };
  });
  const validated = revalidateBuilds(builds, data, runeIds, artifactIds).kept;
  for (const build of validated) if (build.runesManquantes?.length || build.artefactsManquants?.length) {
    const cle = cleMemoireMembre(build.listId, build.selector);
    rapport.buildsIncomplets.push(cle);
    const absences = [build.runesManquantes?.length ? t.optimizer.zoneC.runesAbsentes(build.runesManquantes.length) : '',
      build.artefactsManquants?.length ? t.optimizer.zoneC.artefactsAbsents(build.artefactsManquants.length) : ''].filter(Boolean).join(m.et);
    rapport.messages.push(m.buildConserve(liste(build.listId), resolveExclusionEntry(build.selector, data)?.monster.name ?? exclusionSelectorKey(build.selector), absences));
  }
  const clesMembres = new Set(members.map(m => cleMemoireMembre(m.listId, m.selector)));
  for (const [cle, memoire] of memories) {
    if (!noms.has(memoire.listId) || !clesMembres.has(cle) || resolveExclusionEntry(memoire.selector, data)?.monster.com2usId !== memoire.com2usId) {
      rapport.memoiresInactives.push(cle);
      rapport.messages.push(m.memoireInactive(liste(memoire.listId)));
    } else if (memoire.selector.source === 'rta' || memoire.selector.source.startsWith('siege-')) rapport.memoiresSuivantSelecteur.push(cle);
  }
  const modifie = acquis !== stockage || migrations.size || validated.some((b, i) => b !== stockage.validated[i]);
  return { stockage: modifie ? { ...acquis, members, identities, memories, teams, validated, rejets } : stockage, rapport };
}
