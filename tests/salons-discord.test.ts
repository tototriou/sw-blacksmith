// Les salons Discord de Paramètres › Discord (src/lib/salonsDiscord.ts) :
// réunis des deux lectures du service, rangés par catégorie, favoris en tête,
// masqués. Données fabriquées.

import { aPlat, cleCategorie, cleServeur, estDeplie, estMasque, nomCourtSalon, parCategorie, reunirSalons, salonDuJoueur, salonsAffiches, salonsProposes, PREFERENCES_VIDES } from '../src/lib/salonsDiscord';
import type { ServeurDuService, ServeurEcriture } from '../src/lib/discordClient';
import { lireMasques } from '../src/hooks/useReglagesDiscord';
import { egal, ok, titre } from './outils';

const ecriture: ServeurEcriture[] = [{
  id: 'G', nom: 'Ma guilde', icone: null,
  salons: [
    { id: 'general', nom: 'general', categorie: null },
    { id: 'annonces', nom: 'annonces', categorie: 'Infos', categorieId: 'cat-infos' },
    { id: 'siege', nom: 'blacksmith-siege', categorie: 'Siège', categorieId: 'cat-siege' },
  ],
}];
// Un salon de recommandations en lecture seule, que seule la route `sources` voit.
const sources: ServeurDuService[] = [{
  id: 'G', nom: 'Ma guilde', icone: null, botAdmin: false,
  salons: [{ id: 'reco', nom: 'blacksmith-reco-defs', ecrire: false, categorie: 'Infos', categorieId: 'cat-infos' }],
}];

export function testSalonsDiscord() {
  titre('Paramètres › Discord — les salons réunis, avec leur catégorie');
  const serveurs = reunirSalons(ecriture, sources);
  egal(serveurs[0].salons.map((c) => [c.salonId, c.categorie, c.ecrire]), [
    ['general', null, true], ['annonces', 'Infos', true], ['siege', 'Siège', true], ['reco', 'Infos', false],
  ], 'chaque salon garde sa catégorie ; celui en lecture seule arrive après');
  egal(reunirSalons([{ id: 'G', nom: 'G', icone: null, salons: [{ id: 'x', nom: 'x' }] }], [])[0].salons[0].categorie, null,
    'un service plus ancien, sans catégorie : hors catégorie');

  titre('Paramètres › Discord — rangés par catégorie, comme dans Discord');
  const groupes = parCategorie(serveurs[0].salons, ['reco']);
  egal(groupes.map((g) => [g.categorie, g.salons.map((c) => c.salonId)]), [
    [null, ['general']], ['Infos', ['reco', 'annonces']], ['Siège', ['siege']],
  ], 'sans catégorie d’abord ; le salon en lecture seule regagne la sienne ; le favori en tête de SA catégorie');
  egal(parCategorie([{ salonId: 'a', nom: 'a', usage: 'autre', ecrire: true, categorie: 'X', categorieId: 'x' }, { salonId: 'b', nom: 'b', usage: 'autre', ecrire: true, categorie: null, categorieId: null }], []).map((g) => g.categorie), [null, 'X'],
    'les salons sans catégorie restent en tête, même reçus après');
  const homonymes = parCategorie([
    { salonId: 'a', nom: 'a', usage: 'autre', ecrire: true, categorie: 'Archives', categorieId: '1' },
    { salonId: 'b', nom: 'b', usage: 'autre', ecrire: true, categorie: 'Archives', categorieId: '2' },
  ], []);
  egal(homonymes.map((g) => [g.categorieId, g.salons.map((c) => c.salonId)]), [['1', ['a']], ['2', ['b']]], 'deux catégories de même nom restent deux');
  egal(groupes.map((g) => g.categorieId), [null, 'cat-infos', 'cat-siege'], 'chaque groupe porte l’identifiant de sa catégorie');

  titre('Paramètres › Discord — filtres, masqués et listes de publication');
  const p = { ...PREFERENCES_VIDES, favoris: ['siege'], masques: ['annonces'] };
  egal(salonsAffiches(serveurs, p, 'favoris', '')[0].salons.map((c) => c.salonId), ['siege'], 'filtre « Favoris »');
  egal(salonsAffiches(serveurs, p, 'masques', '')[0].salons.map((c) => c.salonId), ['annonces'], 'filtre « Masqués »');
  egal(salonsAffiches(serveurs, PREFERENCES_VIDES, 'tous', 'guilde')[0].salons.length, 4, 'la recherche sur le nom du serveur garde tous ses salons');
  ok(estMasque({ ...PREFERENCES_VIDES, serveursMasques: ['G'] }, 'G', 'general'), 'un serveur masqué masque ses salons');
  const proposes = salonsProposes([{ serveurId: 'G', salonId: 'general' }, { serveurId: 'G', salonId: 'annonces' }, { serveurId: 'G', salonId: 'siege' }], p);
  egal(proposes.map((c) => c.salonId), ['siege', 'general'], 'à la publication : le masqué retiré, le favori en tête');

  titre('Paramètres › Discord — une catégorie masquée');
  const pc = { ...PREFERENCES_VIDES, categoriesMasquees: ['cat-infos'] };
  ok(estMasque(pc, 'G', 'annonces', 'cat-infos') && !estMasque(pc, 'G', 'siege', 'cat-siege') && !estMasque(pc, 'G', 'general', null),
    'masque ses salons, et seulement les siens');
  egal(salonsAffiches(serveurs, pc, 'masques', '')[0].salons.map((c) => c.salonId), ['annonces', 'reco'], 'filtre « Masqués » : les salons de la catégorie');
  egal(salonsProposes([{ serveurId: 'G', salonId: 'annonces', categorieId: 'cat-infos' }, { serveurId: 'G', salonId: 'general', categorieId: null }], pc).map((c) => c.salonId),
    ['general'], 'à la publication : retirés');
  egal(lireMasques(JSON.stringify({ salons: ['a'], serveurs: ['G'] })), { masques: ['a'], serveursMasques: ['G'], categoriesMasquees: [] },
    'des masqués écrits avant les catégories se relisent sans elles');
  egal(lireMasques(JSON.stringify({ salons: [], serveurs: [], categories: ['cat-infos'] })).categoriesMasquees, ['cat-infos'], 'les catégories masquées se relisent');

  titre('Paramètres › Discord — accordéons des serveurs et des catégories');
  const repos = { filtrant: false, nServeurs: 2 };
  ok(!estDeplie({}, cleServeur('G'), repos) && !estDeplie({}, cleCategorie('G', 'Infos'), repos), 'repliés d’office : serveur et catégorie');
  ok(estDeplie({}, cleServeur('G'), { filtrant: false, nServeurs: 1 }), 'un serveur seul se déplie');
  ok(!estDeplie({}, cleCategorie('G', 'Infos'), { filtrant: false, nServeurs: 1 }), 'mais pas ses catégories');
  ok(estDeplie({}, cleServeur('G'), { filtrant: true, nServeurs: 2 }) && estDeplie({}, cleCategorie('G', 'Infos'), { filtrant: true, nServeurs: 2 }),
    'pendant une recherche ou un filtre, tout est déplié');
  ok(!estDeplie({ [cleServeur('G')]: false }, cleServeur('G'), { filtrant: true, nServeurs: 1 }), 'le geste du membre l’emporte');
  ok(cleCategorie('G', 'Infos') !== cleCategorie('H', 'Infos'), 'deux serveurs, la même catégorie : deux accordéons');

  titre('Recommandations — le nom court d’un salon dans la colonne');
  egal(nomCourtSalon('blacksmith-reco-black'), 'black', 'sans le préfixe commun : ce qui distingue le salon');
  egal(nomCourtSalon('blacksmith-reco-offs-g3'), 'offs-g3', 'seul le préfixe part : les tirets suivants restent');
  egal(nomCourtSalon('blacksmith-reco'), 'blacksmith-reco', 'rien après le préfixe : le nom entier');
  egal(nomCourtSalon('blacksmith-reco-'), 'blacksmith-reco-', 'un préfixe suivi de rien : le nom entier, jamais une ligne vide');
  egal(nomCourtSalon('blacksmith-recos'), 'blacksmith-recos', 'un autre nom qui commence pareil : entier');
  egal(nomCourtSalon('general'), 'general', 'un autre salon : entier');

  titre('Siège › compte rendu — le salon au nom du joueur');
  const s = (...noms: string[]) => noms.map((nom, i) => ({ id: String(i), nom }));
  const id = (nomJoueur: string | null, salons: { id: string; nom: string }[]) => salonDuJoueur(nomJoueur, salons)?.id ?? null;
  egal(aPlat('🔥-Dark_Rider é'), 'darkridere', 'mis à plat : sans emoji, majuscules, tirets, espaces ni accents');
  egal(id('DarkRider', s('general', '🔥-dark-rider', 'darkrider-archives')), '1', 'le nom exact, malgré l’emoji et les tirets — avant un salon qui le contient');
  egal(id('Élodie', s('general', 'elodie')), '1', 'un accent dans le jeu, aucun dans Discord : exact');
  egal(id('Black', s('general', 'revue-black', 'revues-black-old')), '1', 'aucun exact : le salon qui contient le nom, le plus court d’abord');
  egal(id('Blackwolf', s('general', 'black')), '1', 'un salon dont le nom est contenu dans celui du joueur');
  egal(id('Kaiser', s('general', 'kayser')), '1', 'à une lettre près');
  egal(id('Kaiser', s('general', 'annonces', 'kzzzer')), null, 'trop loin : aucun — la fenêtre garde le salon retenu');
  egal(id('Bo', s('general', 'bob', 'bo')), '2', 'un nom court : seulement exact');
  egal(id('Bo', s('general', 'bob')), null, '… jamais contenu ni approché, il viserait n’importe quel salon');
  egal(id('Black', s('blacksmith-reco-black', 'blacksmith-siege-black')), null, 'les salons du service ne sont jamais choisis ainsi');
  egal(id('Black', s('black', 'black')), '0', 'à égalité : le premier, dans l’ordre des serveurs');
  egal([id(null, s('black')), id('🔥', s('general'))], [null, null], 'pas de nom, ou un nom qui ne garde rien : aucun');
}
