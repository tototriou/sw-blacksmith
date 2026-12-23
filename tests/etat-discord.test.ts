// L'état de Discord, unique pour toute l'app (src/lib/etatDiscord.ts) : quand
// ouvrir une page doit relire les salons, une seule lecture à la fois, et une
// réponse arrivée après la déconnexion.

import {
  changerEtatDiscord, etatDiscord, FRAICHEUR_MS, lectureDue, oublierDiscord, partagerLecture, retenirSalonsRemplis, versionsConnues,
} from '../src/lib/etatDiscord';
import { recoLiee, type SalonAccessible, type VersionValide } from '../src/lib/recoDiscord';
import { emptyRecoDeck, type Reco } from '../src/types';
import { egal, ok, titre } from './outils';

const salon = (salonId: string): SalonAccessible => ({ serveurId: 'G', salonId, nomServeur: 'Guilde', nomSalon: salonId, ecrire: true });
const version = (messageId: string): VersionValide => ({ messageId, date: 'd', reco: { name: 'R', author: '', note: '', decks: [emptyRecoDeck()] } });
const liee = (salonId: string, messageId: string): Reco => recoLiee(salon(salonId), version(messageId), () => salonId);

export async function testEtatDiscord() {
  titre('Discord — un état pour toute l\'app, relu seulement s\'il n\'est plus frais');
  oublierDiscord();
  const recos = [liee('1', '11')];
  ok(lectureDue(recos, 0), 'jamais lu : à lire');
  const lu = 1_000_000;
  changerEtatDiscord((e) => ({ ...e, statut: 'connecte', luA: lu }));
  retenirSalonsRemplis(['1']);
  egal([lectureDue(recos, lu), lectureDue(recos, lu + FRAICHEUR_MS - 1), lectureDue(recos, lu + FRAICHEUR_MS), lectureDue(recos, lu - 1)],
    [false, false, true, true], 'lu depuis moins d\'une minute : rien à relire ; après, ou l\'horloge reculée : à relire');
  ok(lectureDue([], lu), 'une recommandation de salon retirée de l\'appareil : à relire, pour qu\'elle revienne');
  changerEtatDiscord((e) => ({ ...e, statut: 'indisponible' }));
  ok(lectureDue(recos, lu), 'dernière lecture en échec : à relire');

  const attente = { ...liee('2', '21') };
  attente.lien = { ...attente.lien!, enAttente: version('22') };
  egal([...versionsConnues([recos[0], attente, { ...recos[0], lien: undefined }]).keys()], ['11', '21', '22'],
    'versions déjà là : la base de chaque liée, et celle qui attend la fusion');

  let finir = () => {};
  let lectures = 0;
  let vuePerimee: boolean | null = null;
  const lire = () => partagerLecture(async (perimee) => {
    lectures++;
    await new Promise<void>((r) => { finir = r; });
    vuePerimee = perimee();
  });
  const a = lire();
  const b = lire();
  finir();
  await Promise.all([a, b]);
  egal([lectures, vuePerimee], [1, false], 'deux pages demandent la lecture en même temps : une seule part');
  const c = lire();
  oublierDiscord();
  egal([etatDiscord().statut, etatDiscord().luA], ['inactif', null], 'déconnexion : l\'état repart de zéro');
  finir();
  await c;
  egal([lectures, vuePerimee], [2, true], 'la lecture en route au moment de la déconnexion est périmée');
}
