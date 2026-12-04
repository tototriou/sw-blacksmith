// Les recommandations masquées (src/lib/recosMasquees.ts, src/hooks/useRecosMasquees.ts) :
// une recommandation de l'appareil par son identifiant, une recommandation de salon par
// son salon, un serveur entier ; le réglage relu avec méfiance. Données fabriquées.

import { CLE_RECOS_MASQUEES, masquerRecommandation, masquerServeurDiscord, relireRecosMasquees } from '../src/hooks/useRecosMasquees';
import {
  AUCUNE_MASQUEE, estMasquee, lireMasquees, masquerReco, masquerServeur, raisonMasquee, recosMasquees, sansMasquees, serveursMasques, type Masquees,
} from '../src/lib/recosMasquees';
import type { LienDiscord, Reco } from '../src/types';
import { egal, faussLocalStorage, ok, titre } from './outils';

const locale = (id: string): Reco => ({ id, origin: 'mine', name: id, author: '', note: '', decks: [] });
const deSalon = (id: string, salonId: string, serveurId: string): Reco => ({
  ...locale(id), origin: 'imported',
  lien: { serveurId, salonId, nomServeur: `Serveur ${serveurId}`, nomSalon: `blacksmith-reco-${salonId}`, ecrire: true, base: { messageId: 'm', date: 'd', reco: { name: id, author: '', note: '', decks: [] } } } satisfies LienDiscord,
});

export function testRecosMasquees() {
  titre('recos — masquées : une reco, un salon, un serveur');
  const a = locale('a');
  const b = deSalon('b', 'S1', 'G1');
  const c = deSalon('c', 'S2', 'G1');
  const d = deSalon('d', 'S3', 'G2');
  const toutes = [a, b, c, d];

  let m: Masquees = AUCUNE_MASQUEE;
  m = masquerReco(m, a, true);
  m = masquerReco(m, b, true);
  egal(m, { recos: ['a'], salons: ['S1'], serveurs: [] }, 'une reco de l’appareil par son identifiant, une reco de salon par son salon');
  egal(sansMasquees(toutes, m).map((r) => r.id), ['c', 'd'], 'les masquées sortent des listes');
  egal(recosMasquees(toutes, m).map((r) => r.id), ['a', 'b'], '« Masquées » les réunit');
  ok(estMasquee({ ...b, id: 'relue' }, m), 'une relecture du salon recrée la reco : elle reste masquée');
  egal(masquerReco(m, b, true), m, 'masquer deux fois : rien de plus');

  m = masquerServeur(m, 'G1', true);
  egal([raisonMasquee(b, m), raisonMasquee(c, m), raisonMasquee(a, m), raisonMasquee(d, m)], ['serveur', 'serveur', 'reco', null], 'un serveur masqué masque tous ses salons ; le serveur l’emporte');
  egal(serveursMasques(toutes, m), [{ serveurId: 'G1', nom: 'Serveur G1', n: 2 }], 'les serveurs masqués, leur nom et combien de recos');
  const sansServeur = masquerReco(m, c, false);
  egal([sansServeur.serveurs, estMasquee(c, sansServeur), estMasquee(b, sansServeur)], [[], false, true],
    'réafficher une reco masquée par son serveur réaffiche le serveur — son salon masqué à part le reste');
  egal(masquerReco(masquerReco(AUCUNE_MASQUEE, a, true), a, false), AUCUNE_MASQUEE, 'réafficher : la marque disparaît');

  // Le réglage relu avec méfiance.
  egal(lireMasquees(JSON.stringify(m)), m, 'relu tel quel');
  egal([lireMasquees(null), lireMasquees('pas du json'), lireMasquees('[1,2]')], [AUCUNE_MASQUEE, AUCUNE_MASQUEE, AUCUNE_MASQUEE], 'rien, illisible ou pas un objet : aucune masquée');
  egal(lireMasquees(JSON.stringify({ recos: ['a', 'a', 3, ''], salons: 'S1', serveurs: ['G1'] })), { recos: ['a'], salons: [], serveurs: ['G1'] }, 'ce qui n’est pas une liste de textes est écarté, les doublons aussi');

  // Le store : un réglage écrit même sans l'accord de conservation, effacé quand plus rien n'est masqué.
  const disque = faussLocalStorage({});
  relireRecosMasquees();
  masquerRecommandation(b, true);
  masquerServeurDiscord('G2', true);
  egal(lireMasquees(disque.get(CLE_RECOS_MASQUEES) ?? null), { recos: [], salons: ['S1'], serveurs: ['G2'] }, 'écrit comme un réglage');
  masquerRecommandation(b, false);
  masquerServeurDiscord('G2', false);
  ok(!disque.has(CLE_RECOS_MASQUEES), 'plus rien de masqué : la clé disparaît');
  faussLocalStorage({});
  relireRecosMasquees();
}
