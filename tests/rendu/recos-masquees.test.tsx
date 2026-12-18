// Tests de rendu — Siège · Recommandations, les recommandations masquées
// (src/lib/recosMasquees.ts, src/hooks/useRecosMasquees.ts) : la page sans elles, la
// provenance « Masquées », les serveurs masqués et leur « Afficher », le geste sur un
// serveur et dans le ⋯ d'une recommandation. Données fabriquées.

import { ColonneProvenances, ListeMasquees, type PropsProvenances } from '../../src/components/siege/discord/Provenances';
import { arbreMasquees } from '../../src/lib/recosMasquees';
import { actionsMenuReco } from '../../src/components/siege/RecoCard';
import { CLE_RECOS_MASQUEES } from '../../src/hooks/useRecosMasquees';
import { fr } from '../../src/i18n/fr';
import { recoLiee } from '../../src/lib/recoDiscord';
import { groupesSalons } from '../../src/lib/provenancesRecos';
import type { Reco, RecoDeck } from '../../src/types';
import { ok, titre } from '../outils';
import { auTelephone, boutons, rendre, texteVisible } from './outils-rendu';
import { RECOS, rendreRecos } from './recos.test';

const td = fr.recosDiscord;
const cr = fr.carteReco;
const deSalon = (salonId: string, serveurId: string, nomServeur: string): Reco =>
  recoLiee({ serveurId, salonId, nomServeur, nomSalon: `blacksmith-reco-${salonId}`, ecrire: true },
    { messageId: `m-${salonId}`, date: '2026-12-04T10:00:00Z', reco: { name: `Reco ${salonId}`, author: 'Toto', note: '', decks: RECOS.recos[0].decks as unknown as RecoDeck[] } }, () => `id-${salonId}`);

export function testRenduRecosMasquees() {
  titre('rendu · Siège · Recommandations — les recommandations masquées');
  const siege = deSalon('siege', 'G1', 'Ma guilde');
  const offs = deSalon('offs', 'G2', 'Autre guilde');
  const etat = { recos: [siege, offs, ...(RECOS.recos as unknown as Reco[])] };
  const propsColonne: PropsProvenances = {
    groupes: groupesSalons([siege], null, []), compteToutes: 1, compteAppareil: 0, compteSuivis: 1, compteFavoris: 0, provenance: { type: 'toutes' },
    onChoisir: () => {}, discord: { statut: 'inactif', utilisateur: null, sources: null, salons: [], luA: null, conservable: true }, favoris: false,
    onFavori: () => {}, onConnecter: () => {}, onActualiser: () => {}, onDeconnecter: () => {}, onAideInstallation: () => {},
    compteMasquees: 0, arbreMasquees: { appareil: [], serveurs: [] }, onAfficherReco: () => {}, onMasquerServeur: () => {}, onAfficherServeur: () => {}, onMasquerSalon: () => {},
  };
  const avec = (m: object) => ({ [CLE_RECOS_MASQUEES]: JSON.stringify(m) });

  for (const [format, rendu] of [['ordinateur', (f: () => string) => f()], ['téléphone', auTelephone]] as const) {
    const rien = rendu(() => rendreRecos(etat, 'attaque'));
    ok(!rien.includes('data-provenance-masquees'), `${format} : rien de masqué, pas de « Masquées »`);
    ok(rien.includes('data-masquer-serveur="G1"') && rien.includes(`aria-label="${td.masquerServeur('Ma guilde')}"`), `${format} : chaque serveur se masque depuis son en-tête`);

    const unSalon = rendu(() => rendreRecos(etat, 'attaque', {}, avec({ salons: ['siege'] })));
    const t = texteVisible(unSalon);
    ok(t.includes('Toutes les recommandations 3') && t.includes('Suivis 1') && !t.includes('blacksmith-reco-siege'), `${format} : une reco de salon masquée sort de la colonne et des comptes`);
    ok(!t.includes('Reco siege') && t.includes('Reco offs'), `${format} : et de la liste`);
    ok(unSalon.includes('data-provenance-masquees') && t.includes(`${td.masquees} 1`), `${format} : « Masquées 1 », en bas de la colonne`);

    const unServeur = rendu(() => rendreRecos(etat, 'attaque', {}, avec({ serveurs: ['G1'], recos: ['r1'] })));
    const u = texteVisible(unServeur);
    ok(!unServeur.includes('data-masquer-serveur="G1"') && unServeur.includes('data-masquer-serveur="G2"'), `${format} : un serveur masqué quitte la colonne`);
    ok(u.includes(`${td.masquees} 2`) && unServeur.includes('aria-expanded="false"') && !unServeur.includes('data-arbre-masquees'),
      `${format} : « Masquées 2 » (une reco de l’appareil, un serveur), repliée par défaut`);
    ok(!u.includes('Contres des défenses feu') && u.includes('Defs de guilde'), `${format} : une reco de l’appareil masquée sort aussi de la liste`);
  }

  // Dépliée : les recos de l'appareil, chaque serveur et ses salons masqués, chacun avec « Afficher ».
  const arbre = arbreMasquees(etat.recos, { recos: ['r1'], salons: ['offs'], serveurs: ['G1'] });
  let affichee: Reco | null = null;
  let serveurAffiche: string | null = null;
  const deplie = (format: string, html: string) => {
    ok(html.includes('data-arbre-masquees') && html.includes('aria-expanded="true"'), `${format} : un clic la déplie`);
    ok(html.includes('data-masquee-appareil="r1"') && html.includes(`aria-label="${td.afficherReco('Contres des défenses feu')}"`), `${format} : la reco de l’appareil masquée, avec « Afficher »`);
    ok(html.includes('data-serveur-masque="G1"') && html.includes(`aria-label="${td.afficherServeur('Ma guilde')}"`) && html.includes('data-salon-masque="siege"'),
      `${format} : le serveur masqué en entier, « Afficher », et ses salons`);
    ok(html.includes('data-serveur-masque="G2"') && html.includes(`aria-label="${td.afficherSalon('blacksmith-reco-offs')}"`) && !html.includes(`aria-label="${td.afficherServeur('Autre guilde')}"`),
      `${format} : un salon masqué seul : son serveur, sans « Afficher » pour le serveur, et le salon avec le sien`);
    ok(html.includes('title="blacksmith-reco-offs">offs</span>'), `${format} : le salon masqué sans le préfixe commun, le nom entier en infobulle`);
  };
  const colonneMasquees = (): PropsProvenances => ({
    ...propsColonne, compteMasquees: 4, arbreMasquees: arbre, onAfficherReco: (r) => { affichee = r; }, onAfficherServeur: (id) => { serveurAffiche = id; },
  });
  deplie('ordinateur', rendre(<ListeMasquees {...colonneMasquees()} ouverteDepart />));
  deplie('téléphone', auTelephone(() => rendre(<ListeMasquees {...colonneMasquees()} ouverteDepart />)));
  colonneMasquees().onAfficherReco(offs);
  colonneMasquees().onAfficherServeur('G1');
  ok(affichee === offs && serveurAffiche === 'G1', '« Afficher » : sur un salon, sa recommandation ; sur un serveur, le serveur');

  // Le ⋯ d'une recommandation : « Masquer », ou « Afficher » si elle l'est.
  const menu = (masquee: boolean) => actionsMenuReco({ cr, td, onExport: () => {}, onSupprimer: () => {}, masquage: { masquee, basculer: () => {} } }).map((e) => e.libelle);
  ok(menu(false).includes(cr.masquerReco) && !menu(false).includes(cr.afficherReco), 'le ⋯ d’une recommandation : « Masquer »');
  ok(menu(true).includes(cr.afficherReco) && !menu(true).includes(cr.masquerReco), 'masquée : « Afficher »');
  ok(boutons(rendreRecos(etat, 'attaque')).some((b) => b.texte === cr.masquerReco), 'dans la page : « Masquer » dans le ⋯ de la recommandation ouverte');

  // La colonne seule : le geste sur un serveur, et sur un salon.
  let masque: string | null = null;
  let salonMasque: Reco | null = null;
  const props: PropsProvenances = {
    ...propsColonne, onMasquerServeur: (id) => { masque = id; }, onMasquerSalon: (r) => { salonMasque = r; },
  };
  const colonne = rendre(<ColonneProvenances {...props} />);
  ok(colonne.includes('data-masquer-serveur="G1"'), 'la colonne : le bouton de l’en-tête du serveur');
  ok(colonne.includes('data-masquer-salon="siege"') && colonne.includes(`aria-label="${td.masquerSalon('blacksmith-reco-siege')}"`),
    'la colonne : un salon se masque aussi, au bout de sa ligne');
  props.onMasquerServeur('G1');
  props.onMasquerSalon(siege);
  ok(masque === 'G1' && salonMasque === siege, '… l’un masque le serveur, l’autre la recommandation du salon');
}
