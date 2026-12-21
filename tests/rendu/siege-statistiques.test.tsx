// Tests de rendu — Siège › Statistiques (src/components/siege/SiegeStatistiques.tsx) :
// le site renvoie vers l'application de bureau et propose les sièges publiés sur
// Discord ; dans l'app, les sièges relevés et leur publication, aux deux formats. Données fabriquées : aucun nom réel. Principe dans
// tests/rendu/outils-rendu.tsx.

import SiegeStatistiques, { Releves } from '../../src/components/siege/SiegeStatistiques';
import { FaceAFaceCorps } from '../../src/components/siege/SiegeFaceAFace';
import { COMBATS_PAR_PAGE, FACE_A_FACE_PAR_PAGE, JOURS_GLISSANTS, TOUS_LES_SIEGES, type RelevesSiege, type SiegeReleve } from '../../src/lib/siegeStatistiques';
import { Tendance } from '../../src/components/siege/SiegeStatsElements';
import SiegeEnDirect, { DefensesDeLaTour } from '../../src/components/siege/SiegeEnDirect';
import { evenementsDuSiege, type EvenementDuSiege, territoiresEnDirect, type SiegeAvecCarte } from '../../src/lib/siegeEnDirect';
import { INCONNU } from '../../src/lib/siegeDirect';
import type { RecosPourAjout } from '../../src/components/siege/AjoutOffenseReco';
import { fr } from '../../src/i18n/fr';
import Tableau from '../../src/ui/Tableau';
import { Legende } from '../../src/components/siege/SiegeGraphes';
import type { Monster, Reco } from '../../src/types';
import { cleAttaque, type Conseil } from '../../src/lib/compteRenduSiege';
import { CorpsCompteRendu, CorpsConseil, CorpsPublication } from '../../src/components/siege/SiegeCompteRendu';
import { ChoixSource, SOURCE_PLUGIN, ZoneDiscord } from '../../src/components/siege/SiegeSourcesDiscord';
import { CorpsPublicationSieges } from '../../src/components/siege/SiegePublication';
import type { IndexSieges } from '../../src/hooks/useSiegesDiscord';
import { rendreApp } from './app.test';
import { CLE_COMPTES_RENDUS_SIEGE, useComptesRendusSiege } from '../../src/hooks/useComptesRendusSiege';
import { egal, faussLocalStorage, ok, titre } from '../outils';
import { auTelephone, boutons, onglets, rendre, texteVisible, valeurs } from './outils-rendu';

const s = fr.siegeStats;
const MOI = 1;
const siege = (resume: boolean): SiegeReleve => ({
  siegeId: 2026110302,
  matchId: 2026110302000001,
  debut: Date.UTC(2026, 10, 17, 11) / 1000,
  fin: Date.UTC(2026, 10, 17, 18) / 1000,
  vu: Date.UTC(2026, 10, 17, 18) / 1000,
  guildes: [
    { id: 10, nom: 'Les Forgerons', position: 1, rang: 2, score: 8269, membres: 25, attaques: 204, monstresUtilises: 612, mienne: true },
    { id: 20, nom: 'Les Autres', position: 2, rang: 1, score: 20000, membres: 25, attaques: 237, monstresUtilises: 705, mienne: false },
  ],
  joueurs: [
    { id: MOI, nom: 'Moi-même', guilde: 10 },
    { id: 2, nom: 'Allié', guilde: 10 },
    { id: 3, nom: 'Adversaire', guilde: 20 },
  ],
  attaques: [
    { t: Date.UTC(2026, 10, 17, 12, 2) / 1000, attaquant: MOI, guildeAttaquante: 10, defenseur: 3, guildeDefense: 20, victoire: true, base: 23, monstres: { attaque: [101, 102, 103], defense: [201, 202, 203] }, points: 15, tour: 5 },
    { t: Date.UTC(2026, 10, 17, 12, 4) / 1000, attaquant: MOI, guildeAttaquante: 10, defenseur: 3, guildeDefense: 20, victoire: false, base: null, monstres: null, points: 0, tour: null },
    // L'adversaire attaque l'allié, et perd : un combat gagné en défense.
    { t: Date.UTC(2026, 10, 17, 13, 0) / 1000, attaquant: 3, guildeAttaquante: 20, defenseur: 2, guildeDefense: 10, victoire: false, base: 4, monstres: null, points: null, tour: 5 },
  ],
  defenses: [
    { deck: 71, joueur: 2, guilde: 10, bases: [4], victoires: 1, nuls: 0, defaites: 3, monstres: null },
    { deck: 72, joueur: 3, guilde: 20, bases: [12], victoires: 5, nuls: 0, defaites: 1, monstres: [201, 202, 203] },
  ],
  monstresUtilises: resume ? [{ joueur: MOI, n: 6 }] : [],
  attendues: resume ? [MOI, 2, 3].map((joueur) => ({ joueur, n: 10 })) : [],
  resultat: { rang: 2, nbGuildes: 2, score: 1461, variation: 0 },
  sources: { carte: true, resume, journaux: 1, defenses: true },
  direct: null,
  historique: null,
});
const releves = (resume = true): RelevesSiege => ({
  moi: MOI,
  maGuilde: 10,
  sieges: [siege(resume)],
  saison: {
    t: 0,
    courante: { numero: 22, classement: 96, nbGuildes: 20402, score: 1461, victoires: 11, nuls: 11, defaites: 6, tauxVictoire: 39.3 },
    precedente: null,
    meilleure: { numero: 21, classement: 31, nbGuildes: 20836, score: 1482, victoires: 12, nuls: 10, defaites: 4, tauxVictoire: 46.2 },
  },
  membres: null,
});
const APRES = Date.UTC(2026, 10, 18) / 1000;
// Aucune recommandation : la page ne les touche qu'au clic, jamais au rendu ;
// Discord éteint, rien n'est lu.
const RECOS: RecosPourAjout = {
  state: { recos: [] }, addReco: () => '', ajouterOffense: () => {},
  synchroniserDiscord: () => ({ ajoutees: 0, misesAJour: 0, conflits: 0, retirees: 0, detachees: 0 }), apresPublicationDiscord: () => {}, apresConflitDiscord: () => {},
};

// Un siège en cours, à sa dernière carte.
const PENDANT = Date.UTC(2026, 10, 17, 14) / 1000;
const DEBUT = Date.UTC(2026, 10, 17, 11) / 1000;
const enDirect = (): SiegeReleve => ({
  ...siege(true),
  resultat: null,
  direct: {
    t: PENDANT - 60,
    scoreMax: 20000,
    pause: { debut: PENDANT + 3600, fin: PENDANT + 7200 },
    guildes: [
      { guilde: 10, score: 8000, parMinute: 12, a: PENDANT - 60 },
      { guilde: 20, score: 9000, parMinute: 30, a: PENDANT - 60 },
    ],
    tours: [
      { base: 1, type: 1, guilde: 10, ouvre: 0, atteignable: false, tag: null, croix: false, messages: [], decks: [] },
      { base: 18, type: 2, guilde: 20, ouvre: 0, atteignable: true, tag: 3, croix: false, messages: [{ texte: 'à finir', auteur: 2 }], decks: [72, 73] },
      { base: 22, type: 3, guilde: 20, ouvre: PENDANT + 600, atteignable: true, tag: null, croix: true, messages: [], decks: [74] },
    ],
    combats: [{ deck: 73, base: 18, enCours: true, attaquant: 2, t: PENDANT - 180 }],
    marques: [{ deck: 72, joueurs: [2] }],
  },
  historique: {
    scores: [
      { guilde: 10, points: [{ t: DEBUT, score: 0, parMinute: 10, a: DEBUT }, { t: PENDANT - 60, score: 8000, parMinute: 12, a: PENDANT - 60 }] },
      { guilde: 20, points: [{ t: DEBUT, score: 0, parMinute: 10, a: DEBUT }, { t: PENDANT - 60, score: 9000, parMinute: 30, a: PENDANT - 60 }] },
    ],
    tours: [
      { base: 1, type: 1, etats: [{ t: DEBUT, guilde: 10, ouvre: 0, decks: [] }] },
      { base: 18, type: 2, etats: [{ t: DEBUT, guilde: 20, ouvre: 0, decks: [72, 73] }] },
      { base: 22, type: 3, etats: [{ t: DEBUT, guilde: 10, ouvre: 0, decks: [71] }, { t: PENDANT - 600, guilde: 20, ouvre: PENDANT + 600, decks: [74] }] },
    ],
    abattues: [],
    prises: [{ t: PENDANT - 600, base: 22, guilde: 20, de: 10 }],
    vues: [
      { t: DEBUT, atteignables: [18], reperes: [{ base: 18, tag: 2, croix: false, messages: [] }] },
      { t: PENDANT - 60, atteignables: [18, 22], reperes: [{ base: 18, tag: 3, croix: false, messages: [{ texte: 'à finir', auteur: 2 }] }, { base: 22, tag: null, croix: true, messages: [] }] },
    ],
    enCours: [
      { deck: 72, base: 18, attaquant: 2, t: PENDANT - 1500, de: PENDANT - 1500, a: PENDANT - 900 },
      { deck: 73, base: 18, attaquant: 2, t: PENDANT - 180, de: PENDANT - 180, a: null },
    ],
    marques: [
      { deck: 73, joueur: 2, de: DEBUT, a: PENDANT - 900 },
      { deck: 72, joueur: 2, de: PENDANT - 60, a: null },
    ],
    lues: [[DEBUT, PENDANT - 60]],
  },
});

export function testRenduSiegeEnDirect() {
  titre('rendu · Siège › Statistiques › Carte');
  const d = s.direct;
  const page = (x: SiegeReleve, vueDepart: 'direct' | 'ensemble', angleDepart: 'guilde' | 'membre' = 'guilde') =>
    rendre(<Releves recos={RECOS} releves={{ ...releves(), sieges: [x] }} monsters={MONSTRES} maintenant={PENDANT} vueDepart={vueDepart} angleDepart={angleDepart} siegeDepart={x.matchId} />);
  for (const [format, rendu] of [['ordinateur', () => page(enDirect(), 'direct')], ['téléphone', () => auTelephone(() => page(enDirect(), 'direct'))]] as const) {
    const html = rendu();
    const texte = texteVisible(html);
    ok(/8\s012/.test(texte), `${format} : le score à l’heure (8 000 et 12 points par minute)`);
    ok(texte.includes(d.parMinute('30')) && texte.includes(d.tours(2)), `${format} : les points par minute et les tours tenues de chaque guilde, QG à part`);
    ok(texte.includes(d.duree(4, 0)), `${format} : le temps avant la fin prévue`);
    ok(html.includes(d.frise) && html.includes('type="range"') && texte.includes('3:00:00'), `${format} : la frise, et le temps écoulé`);
    ok((html.match(/data-tour=/g) ?? []).length === 3, `${format} : les tours sur la carte`);
    ok(html.includes('--largeur-carte:max(44rem') && html.includes('lg:max-w-[var(--largeur-carte)]'), `${format} : sur ordinateur seulement, la carte se borne à la hauteur de la fenêtre`);
    const tour = boutons(html).find((b) => b.ariaLabel?.includes(d.tag(3)));
    ok(!!tour?.ariaLabel?.includes(d.debout(2, 2)) && !!tour.ariaLabel.includes(d.message('à finir', 'Allié')) && tour.ariaLabel.includes(d.attaquable), `${format} : une tour se touche, et dit ses défenses, son tag, son message`);
    ok(html.includes(`· ${d.croix}`) && texte.includes('10:00'), `${format} : une croix, et la minuterie d’une tour pas encore ouverte`);
    ok(texte.includes(d.filtres.prises) && texte.includes('Les Autres prend'), `${format} : le journal et ses filtres, une prise de tour`);
    ok(texte.includes(d.enCours(1)) && texte.includes(d.attaqueDepuis('Allié', d.duree(0, 2))), `${format} : nos combats en cours, qui et depuis quand`);
    ok(texte.includes(d.marquees(1)) && texte.includes(d.marqueePar('Allié')) && texte.includes(d.restantes), `${format} : les défenses marquées, les attaques restantes`);
  }
  // La frise menée avant la prise : la page montre ce qu'elle montrait alors.
  const x = enDirect();
  const passe = (ongletDepart: 'carte' | 'defenses' | 'recap' = 'carte') =>
    rendre(<SiegeEnDirect siege={{ ...(x as SiegeAvecCarte), reconstitution: null }} maGuilde={10} parCom2us={new Map()} maintenant={PENDANT} onJoueur={() => {}} ongletDepart={ongletDepart} tempsDepart={PENDANT - 1200} />);
  const avant = passe();
  ok(texteVisible(avant).includes('2:40:00') && avant.includes(d.tag(2)) && !avant.includes(d.tag(3)), 'une heure passée : les tags d’alors');
  ok(
    texteVisible(avant).includes(d.enCours(1)) && texteVisible(avant).includes(d.attaqueDepuis('Allié', d.duree(0, 5))) && texteVisible(avant).includes(d.marquees(1)) && texteVisible(avant).includes(d.restantes),
    'les combats en cours d’alors, depuis quand, les défenses marquées, les attaques restantes'
  );
  const lecture = boutons(avant).find((b) => b.ariaLabel === d.rejouer);
  ok(lecture?.desactive === false && [1, 30, 120, 600].every((n) => texteVisible(avant).includes(d.vitesse(n))), 'la lecture et ses vitesses, à côté de l’heure');
  ok(!texteVisible(avant).includes('Les Autres prend'), 'le journal s’arrête à l’heure montrée');
  ok(boutons(avant).find((b) => b.texte === d.revenirAuDirect)?.desactive === false && boutons(page(enDirect(), 'direct')).find((b) => b.texte === d.revenirAuDirect)?.desactive === true, '« Revenir au direct » : toujours là, désactivé au bout');
  const defenses = texteVisible(passe('defenses'));
  ok(defenses.includes(d.estDebout) && defenses.includes('Adversaire') && defenses.includes('Les Forgerons'), 'toutes les défenses, par guilde');
  const recap = texteVisible(passe('recap'));
  ok(recap.includes(d.colonnes.defVictoires) && recap.includes('Moi-même') && recap.includes('Adversaire') && recap.includes(d.toutesLesGuildes), 'le récapitulatif : chaque joueur, toutes guildes');

  // Un évènement choisi : sa tour est en avant, sa ligne marquée.
  const evenement = evenementsDuSiege(x as SiegeAvecCarte).find((e) => e.genre === 'prise')!;
  const nommes = new Map([101, 102, 103, 201, 202, 203].map((id) => [id, { ...MONSTRES[0], name: `Monstre ${id}` }]));
  const choisi = (e: EvenementDuSiege, vu = (f: () => string) => f()) =>
    vu(() => rendre(<SiegeEnDirect siege={{ ...(x as SiegeAvecCarte), reconstitution: null }} maGuilde={10} parCom2us={nommes} maintenant={PENDANT} onJoueur={() => {}} tempsDepart={e.t} evenementDepart={e} />));
  for (const html of [choisi(evenement), choisi(evenement, auTelephone)]) {
    ok(html.includes('data-tour-visee'), 'un évènement touché : sa tour est mise en avant sur la carte');
    egal(boutons(html).filter((b) => b.presse && b.texte.includes('Les Autres prend')).length, 1, 'et sa ligne reste marquée dans le journal');
  }
  const combats = evenementsDuSiege(x as SiegeAvecCarte).filter((e) => e.genre === 'combat');
  for (const html of [choisi(combats[0]), choisi(combats[0], auTelephone)]) {
    const combat = html.split('data-combat-choisi')[1];
    ok(['101', '102', '103', '201', '202', '203'].every((m) => combat.includes(`Monstre ${m}`)) && combat.includes('Moi-même') && combat.includes(s.victoire), 'un combat touché : ses deux équipes, qui contre qui, son résultat');
    ok(!combat.includes('data-ajout-reco'), 'sans le bouton des recommandations');
  }
  ok(choisi(combats[1]).split('data-combat-choisi')[1].includes(s.monstresNonVus), 'des monstres non vus : c’est dit');
  ok(choisi(evenement).split('data-combat-choisi')[1].includes(d.priseSansCombat), 'une prise sans combat relevé : c’est dit');
  ok(avant.split('data-combat-choisi')[1].includes(d.combatAChoisir), 'rien de touché : la place est déjà là');
  ok(boutons(avant).some((b) => b.title === d.reculerAide(10) && !b.desactive), 'reculer de 10 s, à côté de la lecture');
  ok(!avant.includes('data-tour-visee'), 'sans évènement choisi, aucune tour en avant');
  const sansBase = evenementsDuSiege(x as SiegeAvecCarte).find((e) => e.genre === 'combat' && e.combat.base === null)!;
  ok(!choisi(sansBase).includes('data-tour-visee'), 'un combat sans tour connue n’en montre aucune');

  const bouton = (html: string) => boutons(html).find((b) => b.texte.trim() === s.vues.direct && b.presse !== null);
  ok(bouton(page(enDirect(), 'ensemble'))?.desactive === false, 'un siège à la carte connue : l’onglet s’ouvre');
  const sans = page({ ...siege(true), attaques: [] }, 'direct');
  ok(bouton(sans)?.desactive === true && bouton(sans)?.title === d.aucun, 'un siège sans aucun combat relevé : l’onglet reste affiché, désactivé, et dit pourquoi');
  for (const [format, rendu] of [['ordinateur', (x: SiegeReleve) => page(x, 'direct')], ['téléphone', (x: SiegeReleve) => auTelephone(() => page(x, 'direct'))]] as const) {
    const reconstitue = rendu(siege(true));
    const texte = texteVisible(reconstitue);
    ok(bouton(reconstitue)?.desactive === false && (reconstitue.match(/data-tour=/g) ?? []).length === 26, `${format} : la carte jamais vue en jeu, l’onglet s’ouvre quand même, avec ses 26 tours`);
    ok(texte.includes(d.reconstitue) && texte.includes(d.sansTour(439)) && !texte.includes('Dernier changement'), `${format} : la page dit que la carte est reconstituée, et ce qui manque`);
    ok(texte.includes(d.journal) && boutons(reconstitue).some((b) => b.ariaLabel === d.rejouer && !b.desactive), `${format} : il se rejoue`);
    const journalSeul = rendu({ ...siege(true), attaques: siege(true).attaques.map((x) => ({ ...x, base: null })) });
    ok(texteVisible(journalSeul).includes(d.sansCarte) && texteVisible(journalSeul).includes(d.journal) && !journalSeul.includes('data-tour='), `${format} : sans aucune tour connue, le journal se rejoue et la page dit quoi ouvrir en jeu`);
  }
  ok(!texteVisible(sans).includes(d.journal), 'et la page montre la vue d’ensemble');
  ok(!texteVisible(page(enDirect(), 'direct', 'membre')).includes(d.journal), 'sous l’angle « Membre », pas de carte');
  const fini = rendre(<Releves recos={RECOS} releves={{ ...releves(), sieges: [enDirect()] }} monsters={MONSTRES} maintenant={APRES} vueDepart="direct" siegeDepart={enDirect().matchId} />);
  ok(texteVisible(fini).includes(d.journal) && texteVisible(fini).includes(d.revenirALaFin) && boutons(fini).some((b) => b.ariaLabel === d.rejouer && !b.desactive), 'un siège fini se rejoue');

  const laTour = territoiresEnDirect(enDirect()).flatMap((t) => t.tours).find((t) => t.base === 18)!;
  const fenetre = texteVisible(
    rendre(<DefensesDeLaTour tour={laTour} siege={enDirect()} parCom2us={new Map()} maintenant={PENDANT} heure={() => '13:00'} duree={() => '2 min'} nom={(id) => (id === 2 ? 'Allié' : '?')} />)
  );
  ok(fenetre.includes(d.estDebout) && fenetre.includes(d.marqueePar('Allié')) && fenetre.includes(d.attaqueDepuis('Allié', '2 min')), 'la fenêtre d’une tour : chaque défense, son état, qui l’attaque ou l’a marquée');
}

export function testRenduSiegeStatistiquesSite() {
  titre('rendu · Siège › Statistiques — sur le site, et au chargement dans l’app');
  const html = rendre(<SiegeStatistiques monsters={[]} recos={RECOS} />);
  ok(texteVisible(html).includes(s.site) && html.includes('data-sieges-discord'), 'sur le site : le plugin dans l’application de bureau, ou les sièges publiés sur Discord');
  const liens = valeurs(html, 'href');
  ok(liens.includes('#/telecharger') && liens.includes('#/sw-exporter'), 'et la page renvoie vers Télécharger et la page du plugin');

  const pont = globalThis as { swblacksmithBureau?: unknown };
  pont.swblacksmithBureau = { bureau: true, plateforme: 'win32', swex: { sieges: async () => null, surSiegesChanges: () => () => {} } };
  try {
    ok(texteVisible(rendre(<SiegeStatistiques monsters={[]} recos={RECOS} />)).includes(s.chargement), 'dans l’app : la lecture des sièges s’annonce');
  } finally {
    delete pont.swblacksmithBureau;
  }
}

function verifier(html: string, format: string) {
  const texte = texteVisible(html);
  ok(texte.includes(s.saison(22)) && texte.includes(s.place(96)), `${format} : la saison et son classement`);
  ok(texte.includes(s.meilleur(21, s.place(31))), `${format} : le meilleur classement`);
  ok(texte.includes('Les Forgerons') && texte.includes('Les Autres') && texte.includes(s.maGuilde), `${format} : les guildes, la mienne marquée`);
  ok(html.includes(s.contreGuildes(['Les Autres'])) && !html.includes('pts</option>'), `${format} : la liste des sièges dit la date et l’adversaire, pas les points`);
  const c = s.comparatif;
  ok(texte.includes(c.titre) && texte.includes(c.classement) && texte.includes(c.faceAFace), `${format} : les guildes du siège — classement et face-à-face`);
  const classement = texte.slice(texte.indexOf(c.classement), texte.indexOf(c.faceAFace));
  ok(
    classement.indexOf('Les Autres') < classement.indexOf('Les Forgerons') && classement.includes(s.place(1)) && classement.includes(c.attaques('204', '20')),
    `${format} : le classement au rang final (les autres 1re, nous 2e), la participation sous chaque guilde`
  );
  ok(html.includes('bg-guilde-bleue') && html.includes('bg-guilde-rouge') && html.includes('<circle cx="10" cy="10" r="8"'), `${format} : une barre et un emblème à la couleur de chaque guilde`);
  ok(
    texte.includes(c.contre('Les Autres')) && texte.includes(c.resumeDuel('2', '1', '50')) && texte.includes(c.resumeDuel('1', '0', '0')) && !texte.includes(c.contre('Les Forgerons')),
    `${format} : face-à-face avec chaque AUTRE guilde — nos 2 attaques (1 gagnée), sa 1 attaque sur nous (perdue)`
  );
  ok(html.includes(s.tousLesSieges(1)), `${format} : « Tous les sièges » en tête de la liste`);
  ok(texte.includes(s.membresTitre) && texte.includes('Moi-même') && texte.includes(s.abr.attaques(2)), `${format} : ma guilde, membre par membre, en abrégé`);
  ok(html.includes(`title="${s.voirJoueur('Allié')}`) && html.includes(s.attaques(2)), `${format} : un membre s’ouvre sur ses statistiques ; le texte entier est dans l’infobulle`);
  ok(texte.includes(s.defensesTitre) && texte.includes(s.abr.tenues(1, 1)) && texte.includes(s.defensesDepuisCombats), `${format} : les défenses de la guilde, d’après les combats — l’allié a gagné son seul combat`);
  ok(texte.includes(s.combatsTitre) && texte.includes('Moi-même') && texte.includes(s.fleche) && texte.includes(s.versus), `${format} : les combats aux monstres connus, qui contre qui, face à face`);
  ok(
    !html.includes('text-guilde-bleue">Les Forgerons<') && html.includes('text-guilde-rouge">Les Autres<'),
    `${format} : à côté d’un joueur adverse, le nom de sa guilde à sa couleur ; jamais la mienne`
  );
  ok(html.includes('title="Gardien Un"') && html.includes('title="Défenseur Un"'), `${format} : les portraits de l’attaque et de la défense`);
  ok(texte.includes(s.defensesAdversesTitre) && html.includes('title="Défenseur Un"') && texte.includes(s.abr.tenues(0, 1)), `${format} : les défenses adverses, avec les monstres vus dans le journal du combat`);
  ok(
    texte.includes(s.filtres.resultat.victoires) && html.includes(`aria-label="${s.filtres.monstre}"`) && texte.includes(s.filtres.cote.defense),
    `${format} : les filtres — résultat, monstre, côté`
  );
  ok(texte.includes(s.bilanCombats(1, 1, 0, '100')), `${format} : le bilan des combats affichés`);
  ok(
    html.includes(`aria-label="${s.tourDetail(s.tour(9), s.couleursGuilde.rouge, 23)}"`) && html.includes('rgb(var(--forge-guilde-rouge))') && html.includes('<circle cx="10" cy="10" r="8"'),
    `${format} : la base 23 se lit comme sur la carte du jeu — l’écusson rond de la tour 9 du territoire rouge`
  );
}

// Trois monstres d'attaque et trois de défense, fabriqués (portraits sans image).
const monstre = (com2usId: number, name: string): Monster =>
  ({ id: com2usId, com2usId, name, element: 'fire', stars: 6, naturalStars: 5, secondAwaken: false, image: null,
    stats: { hp: 1, attack: 1, defense: 1, speed: 1, critRate: 0, critDamage: 0, resistance: 0, accuracy: 0 }, leaderSkill: null }) as Monster;
const MONSTRES: Monster[] = [
  monstre(101, 'Gardien Un'), monstre(102, 'Gardien Deux'), monstre(103, 'Gardien Trois'),
  monstre(201, 'Défenseur Un'), monstre(202, 'Défenseur Deux'), monstre(203, 'Défenseur Trois'),
];
const PAR_COM2US = new Map(MONSTRES.map((m) => [m.com2usId!, m]));

// La vue d'ensemble, ouverte par défaut : les chiffres et les graphes.
function verifierEnsemble(html: string, format: string) {
  const texte = texteVisible(html);
  const e = s.ensemble;
  ok(
    [s.angles.guilde, s.angles.membre, s.vues.ensemble, s.vues.detail].every((l) => texte.includes(l)) && !texte.includes('Un joueur'),
    `${format} : deux angles, Guilde et Membre, chacun en vue d’ensemble ou en détail`
  );
  ok(texte.includes(e.tauxAttaque) && texte.includes('50 %') && texte.includes(e.surAttaques(1, 1)), `${format} : les chiffres de ma guilde — victoires en attaque, une gagnée, une perdue`);
  ok(
    texte.includes(e.tenue) && texte.includes('100 %') && !texte.includes('combats gagnés sur'),
    `${format} : les victoires en défense, d’après les combats du siège (pas les compteurs des decks) — le WR seul, sans « n combats gagnés sur m »`
  );
  ok(
    texte.indexOf(e.tauxAttaque) < texte.indexOf(s.comparatif.titre) && texte.indexOf(s.comparatif.titre) < texte.indexOf(e.courbeTitre),
    `${format} : les guildes du siège sous nos chiffres, avant les graphes`
  );
  ok(
    texte.includes(e.courbeTitre) && html.includes('<svg') && html.includes('rgb(var(--guilde-bleue))') && html.includes('rgb(var(--guilde-rouge))'),
    `${format} : la courbe des victoires, aux couleurs des guildes sur la carte du jeu (position 1 bleue, 2 rouge)`
  );
  ok(
    [e.legendeFaites, e.legendeGagnees, e.legendeCombats, e.legendeAttaquesPerdues].every((l) => texte.includes(l)) && texte.includes('Les Forgerons'),
    `${format} : les légendes — les guildes, les styles de trait de la courbe, la mesure des barres`
  );
  ok(
    ['Les Forgerons', 'Les Autres', e.legendeFaites, e.legendeGagnees].every((nom) => html.includes(`title="${e.legendeMasquer(nom)}"`)) && html.includes('bg-guilde-rouge'),
    `${format} : la légende de la courbe se clique — chaque guilde, chaque mesure`
  );
  ok(!texte.includes(e.evolutionTitre), `${format} : un siège choisi — pas de WR au fil des sièges, on veut SES chiffres`);
  // L'interrupteur des infobulles est celui des GRAPHES, dans leur cadre : ici
  // la courbe du siège (l'historique n'a qu'un siège) — pas les classements
  // d'équipes.
  ok(texte.split(e.infobulles).length - 1 === 1 && html.split('role="switch"').length - 1 === 1, `${format} : la courbe porte l’interrupteur de ses infobulles, les classements d’équipes non`);
  ok(
    boutons(html).filter((x) => x.ariaLabel === fr.controles.vueEntiere && x.desactive).length === 1 && texte.includes(e.aideZoom),
    `${format} : la courbe se zoome — « Revenir à la vue entière » à côté de ses infobulles, désactivé à la vue entière ; son aide dit les gestes`
  );
  ok(
    texte.includes(e.tableauAttaquesTitre) &&
      [e.colonnes.victoires, e.colonnes.defaites, e.colonnes.manquees, e.colonnes.taux].every((c) => texte.includes(c)),
    `${format} : le tableau des attaques et ses colonnes`
  );
  ok(!texte.includes('Perf.') && !texte.includes('Pts'), `${format} : ni performance ni points (retirés à la demande)`);
  ok(
    [e.colonnes.tour5, e.colonnes.tour4].every((c) => texte.includes(c)) && html.includes(`title="${e.titresColonnes.tour4}`),
    `${format} : les colonnes par tour, 5★ et 4★, expliquées en infobulle`
  );
  ok(texte.includes('1 /1') && html.includes(`title="100 %"`), `${format} : ma victoire sur une tour 5★ — 1/1, son taux en infobulle`);
  ok(texte.includes('50 %') && html.includes('>8<'), `${format} : ma ligne — 50 % de WR, 8 attaques manquées`);
  ok(
    !html.includes('aria-sort="descending"') && !html.includes('aria-sort="ascending"') && html.includes(`aria-label="${e.trier(e.titresColonnes.victoires)}"`),
    `${format} : le tableau de la librairie s’ouvre sans colonne triée, chaque en-tête triable`
  );
  const tableau = html.slice(html.indexOf(e.tableauAttaquesTitre), html.indexOf(e.tableauDefensesTitre));
  ok(
    tableau.indexOf(`aria-label="${s.voirJoueur('Allié')}"`) < tableau.indexOf(`aria-label="${s.voirJoueur('Moi-même')}"`),
    `${format} : l’ordre de base, alphabétique`
  );
  ok(e.colonnes.taux === 'WR' && e.colonnes.tenue === 'WR' && texte.includes('WR'), `${format} : le win rate s’appelle WR`);
  ok(html.includes(`aria-label="${s.voirJoueur('Allié')}"`), `${format} : un nom ouvre les statistiques du membre`);
  ok(texte.includes(e.tableauDefensesTitre) && texte.includes('100 %') && texte.includes(e.colonnes.tenue), `${format} : le tableau des défenses — l’allié a gagné son seul combat`);
  ok(
    texte.includes(e.jouesTitre) && texte.includes(e.combatsEquipe(1, '100')) && html.includes('Gardien Un, Gardien Deux, Gardien Trois'),
    `${format} : les équipes les plus jouées en attaque — trois portraits, leurs noms en infobulle`
  );
  ok(texte.includes(e.battentTitre) && texte.includes(e.aucuneEquipe), `${format} : aucune défense ne nous a battus aux monstres connus — la page le dit`);
  ok(!texte.includes(s.filtres.monstre) && !html.includes(`aria-label="${s.filtres.monstre}"`), `${format} : pas de filtres sur la vue d’ensemble`);
}

// La vue d'ensemble d'un membre (moi) : ses chiffres, son WR au fil des
// sièges, ses offenses par tour, les défenses qui le battent.
function verifierMembre(html: string, format: string) {
  const texte = texteVisible(html);
  const e = s.ensemble;
  const m = s.membre;
  ok(texte.includes(s.choixJoueur) && html.includes(`aria-label="${s.choixJoueur}"`), `${format} : le choix du membre`);
  ok(texte.includes(e.tauxAttaque) && texte.includes('50 %') && texte.includes(e.surAttaques(1, 1)), `${format} : ses chiffres — une attaque gagnée, une perdue`);
  ok(
    texte.includes(m.evolutionTitre) && texte.includes(m.unSeulSiege) && [m.legendeAttaque, m.legendeDefense].every((l) => texte.includes(l)) && html.includes('rgb(var(--serie-2))'),
    `${format} : son WR au fil des sièges — un seul siège relevé, la page le dit ; attaque et défense légendées`
  );
  ok(texte.split(e.infobulles).length - 1 === 1, `${format} : la courbe porte l’interrupteur de ses infobulles`);
  ok(boutons(html).filter((x) => x.ariaLabel === fr.controles.vueEntiere && x.desactive).length === 1, `${format} : sa courbe se zoome — « Revenir à la vue entière », désactivé à la vue entière`);
  ok(!html.includes('touch-pan-y select-none cursor-pointer') && html.includes('touch-pan-y select-none cursor-grab'), `${format} : sa courbe n’ouvre pas de siège (celle de la guilde seulement), elle se tire`);
  ok([m.legendeAttaque, m.legendeDefense].every((nom) => html.includes(`title="${e.legendeMasquer(nom)}"`)), `${format} : attaque et défense se masquent depuis la légende`);
  ok(
    texte.includes(m.offenses5Titre) && texte.includes(e.combatsEquipe(1, '100')) && html.includes('Gardien Un, Gardien Deux, Gardien Trois'),
    `${format} : ses offenses sur les tours 5★ — son équipe gagnante`
  );
  ok(texte.includes(m.offenses4Titre) && texte.includes(m.aucuneOffense), `${format} : aucune offense sur les tours 4★ — la page le dit`);
  ok(texte.includes(m.battentTitre) && texte.includes(m.aucuneDefaite), `${format} : sa défaite est contre une défense aux monstres inconnus — aucune équipe nommée`);
  ok(!html.includes(`aria-label="${s.filtres.monstre}"`) && !texte.includes(s.combatsTitre), `${format} : ni filtres ni combats sur la vue d’ensemble`);
}

// Le siège relevé, ouvert seul : ce qui n'a de sens que pour UN siège (courbe
// heure par heure, cartes des guildes) s'y vérifie.
const UN = siege(true).matchId;

export function testRenduSiegeStatistiques() {
  titre('rendu · Siège › Statistiques — les sièges relevés, à l’ordinateur');
  const ouverture = rendre(<Releves recos={RECOS} releves={{ ...releves(), sieges: [siege(true), { ...siege(true), matchId: 1 }] }} monsters={MONSTRES} maintenant={APRES} />);
  ok(
    ouverture.includes(`<option value="${siege(true).matchId}" selected="">`) && texteVisible(ouverture).includes(s.ensemble.courbeTitre),
    'la page s’ouvre sur le siège le plus récent, sa vue d’ensemble'
  );
  // Vu à mi-chemin (11 h → 18 h) : les lignes s'arrêtent là, l'axe va jusqu'à la fin.
  // Le graphe fait 640 px au rendu : 34 px de marge à gauche, 44 à droite.
  const lignes = (vu: number) =>
    [...rendre(<Releves recos={RECOS} releves={{ ...releves(), sieges: [{ ...siege(true), resultat: null, vu }] }} monsters={MONSTRES} maintenant={vu} />).matchAll(/ d="M34,[^"]*H([\d.]+)" stroke-width/g)].map((m) => Number(m[1]));
  const { debut, fin } = siege(true);
  egal([...new Set(lignes((debut! + fin!) / 2))], [34 + 562 / 2], 'un siège en cours : ses courbes s’arrêtent au dernier écran vu');
  egal([...new Set(lignes(fin!))], [34 + 562], 'un siège fini : jusqu’à sa fin');
  const cumules = rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} siegeDepart={TOUS_LES_SIEGES} />);
  ok(
    cumules.includes(`<option value="${TOUS_LES_SIEGES}" selected="">`) && !texteVisible(cumules).includes(s.ensemble.courbeTitre) && texteVisible(cumules).includes(s.ensemble.sieges),
    '« Tous les sièges » : le nombre de sièges, pas de courbe heure par heure'
  );
  ok(
    texteVisible(cumules).includes(s.ensemble.evolutionTitre) && texteVisible(cumules).includes(s.membre.unSeulSiege) && cumules.includes('touch-pan-y select-none cursor-pointer'),
    '« Tous les sièges » : le WR de la guilde siège par siège, qui ouvre un siège au clic — un seul siège relevé, la page le dit'
  );
  ok(
    !texteVisible(rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} angleDepart="membre" siegeDepart={UN} />)).includes(s.membre.evolutionTitre),
    'un membre, un siège choisi : pas de WR au fil des sièges non plus'
  );
  // La tendance des WR, sous eux : sur « Tous les sièges », pour la guilde et
  // pour un membre ; jamais sur un siège choisi (il dure deux jours). Un siège
  // 40 jours plus tôt : j'y ai gagné mon attaque (WR 100 → 50, en baisse) et
  // l'allié y a perdu sa défense (0 → 100, en hausse).
  const J = 86_400;
  const ancien: SiegeReleve = {
    ...siege(true),
    siegeId: 2026100801,
    matchId: 2026100801000001,
    debut: siege(true).debut! - 40 * J,
    fin: siege(true).fin! - 40 * J,
    vu: siege(true).vu! - 40 * J,
    attaques: [
      { t: siege(true).debut! - 40 * J + 60, attaquant: MOI, guildeAttaquante: 10, defenseur: 3, guildeDefense: 20, victoire: true, base: null, monstres: null, points: 0, tour: null },
      { t: siege(true).debut! - 40 * J + 120, attaquant: 3, guildeAttaquante: 20, defenseur: 2, guildeDefense: 10, victoire: true, base: null, monstres: null, points: null, tour: null },
    ],
  };
  const deuxMois: RelevesSiege = { ...releves(), sieges: [siege(true), ancien] };
  const ecart = s.ensemble.glissantEcart(JOURS_GLISSANTS);
  const signe = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 1, signDisplay: 'exceptZero' })} %`;
  const enHausse = (html: string, texte: string) => new RegExp(`text-good"><svg[^]*?</svg>${texte.replace('+', '\\+')}`).test(html);
  const enBaisse = (html: string, texte: string) => new RegExp(`text-bad"><svg[^]*?</svg>${texte}`).test(html);
  const guilde = rendre(<Releves recos={RECOS} releves={deuxMois} monsters={MONSTRES} maintenant={APRES} siegeDepart={TOUS_LES_SIEGES} />);
  const chiffres = guilde.slice(guilde.indexOf(s.ensemble.tauxAttaque), guilde.indexOf(s.ensemble.evolutionTitre));
  ok(
    enBaisse(chiffres, signe(-50)) && enHausse(chiffres, signe(100)) && chiffres.indexOf(signe(-50)) < chiffres.indexOf(s.ensemble.tenue),
    '« Tous les sièges » : sous le WR en attaque, « -50 % » en rouge ; sous celui en défense, « +100 % » en vert — chacun avec sa flèche, jamais la couleur seule'
  );
  ok(!texteVisible(chiffres).includes(`${s.ensemble.tauxAttaque} ·`) && texteVisible(chiffres).includes(ecart), 'pas de chiffre de plus : la flèche s’ajoute aux WR déjà affichés');
  const membre = rendre(<Releves recos={RECOS} releves={deuxMois} monsters={MONSTRES} maintenant={APRES} angleDepart="membre" siegeDepart={TOUS_LES_SIEGES} />);
  ok(enBaisse(membre, signe(-50)), '« Tous les sièges » : la tendance d’un membre aussi — mon WR en attaque baisse');
  ok(!texteVisible(cumules).includes(ecart), 'un seul siège relevé : rien le mois d’avant, pas de flèche');
  ok(
    ![rendre(<Releves recos={RECOS} releves={deuxMois} monsters={MONSTRES} maintenant={APRES} siegeDepart={UN} />), rendre(<Releves recos={RECOS} releves={deuxMois} monsters={MONSTRES} maintenant={APRES} angleDepart="membre" siegeDepart={UN} />)].some((h) =>
      texteVisible(h).includes(ecart)
    ),
    'un siège choisi : pas de tendance, ni pour la guilde ni pour un membre'
  );
  const stable = rendre(<Tendance wr={{ taux: 92, n: 40, ecart: 0.04 }} />);
  ok(!/text-(good|bad)/.test(stable) && texteVisible(stable).includes(ecart), 'un écart arrondi à zéro : ni vert ni rouge');
  ok(
    !guilde.slice(guilde.indexOf(s.ensemble.historiqueTitre)).includes('role="switch"') && !guilde.includes(' pts'),
    'le score par siège : ni infobulle ni interrupteur — tout est écrit sur la ligne'
  );
  // Une légende dont une série est masquée : barrée, relâchée ; la dernière
  // affichée ne se masque pas.
  const legende = rendre(
    <Legende
      elements={[
        { couleur: 0, nom: 'Attaque', cle: 'a' },
        { couleur: 1, nom: 'Défense', cle: 'd' },
      ]}
      masques={['d']}
      onBasculer={() => {}}
    />
  );
  ok(
    legende.includes('aria-pressed="false"') && legende.includes('line-through') && legende.includes(`title="${s.ensemble.legendeAfficher('Défense')}"`),
    'légende : une série masquée se dit relâchée, son nom barré, et se réaffiche au clic'
  );
  ok(legende.includes('disabled=""') && legende.includes(`title="${s.ensemble.legendeDerniere}"`), 'légende : la dernière série affichée ne se masque pas, désactivée à sa place');
  ok(!rendre(<Legende elements={[{ couleur: 0, nom: 'Score', cle: 's' }]} onBasculer={() => {}} />).includes('<button'), 'légende : une seule entrée ne se clique pas');
  verifierEnsemble(rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} siegeDepart={UN} />), 'ordinateur');
  verifier(rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} vueDepart="detail" siegeDepart={UN} />), 'ordinateur');
  // La même base 23 en SAISON (trois guildes, la mienne en place 3) : l'autre
  // table des numéros, et la place 2 toujours en rouge.
  const saison: SiegeReleve = {
    ...siege(true),
    guildes: [
      { ...siege(true).guildes[0], position: 3 },
      siege(true).guildes[1],
      { ...siege(true).guildes[1], id: 30, nom: 'Les Tiers', position: 1 },
    ],
  };
  const enSaison = rendre(<Releves recos={RECOS} releves={{ ...releves(), sieges: [saison] }} monsters={MONSTRES} maintenant={APRES} vueDepart="detail" siegeDepart={UN} />);
  ok(
    enSaison.includes(`aria-label="${s.tourDetail(s.tour(2), s.couleursGuilde.rouge, 23)}"`) && enSaison.includes('text-guilde-rouge">Les Autres<'),
    'en saison, la base 23 est la tour 2 du territoire rouge — la table de la carte à trois guildes'
  );
  // Une tour de MON territoire (base 33, tour 6) prise par « Les Autres » : la
  // forme reste celle du territoire, la couleur celle de qui la tient.
  const prise: SiegeReleve = { ...saison, attaques: [{ ...saison.attaques[0], base: 33 }] };
  const tourPrise = rendre(<Releves recos={RECOS} releves={{ ...releves(), sieges: [prise] }} monsters={MONSTRES} maintenant={APRES} vueDepart="detail" siegeDepart={UN} />);
  const ecusson = tourPrise.split(`aria-label="${s.tourDetail(s.tour(6), s.couleursGuilde.bleue, 33, 'Les Autres')}"`)[1]?.split('</svg>')[0] ?? '';
  ok(
    ecusson.includes('<path d="M10 1.5') && ecusson.includes('stroke="rgb(var(--forge-guilde-rouge))"') && !ecusson.includes('guilde-bleue'),
    'une tour prise : la forme de son territoire (bouclier), la couleur de la guilde qui la tient (rouge)'
  );
  verifierMembre(rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} angleDepart="membre" siegeDepart={TOUS_LES_SIEGES} />), 'ordinateur');
  const detailMembreHtml = rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} angleDepart="membre" vueDepart="detail" siegeDepart={TOUS_LES_SIEGES} />);
  const detailMembre = texteVisible(detailMembreHtml);
  ok(
    detailMembre.includes(s.attaquesTitre) && detailMembre.includes(s.filtres.resultat.victoires) && !detailMembre.includes(s.membre.evolutionTitre),
    'le détail d’un membre : ses combats, filtrables, sans les graphes'
  );
  // « Ajouter à une recommandation » : sur chaque carte de combat, actif sur
  // une victoire aux six monstres connus, désactivé avec sa raison sinon.
  const a = s.ajoutReco;
  const ajouts = boutons(detailMembreHtml).filter((b) => b.ariaLabel?.startsWith(a.bouton));
  ok(
    ajouts.length === 2 && ajouts.some((b) => b.ariaLabel === a.bouton && !b.desactive),
    'ajout à une recommandation : un bouton par combat, actif sur la victoire aux monstres connus'
  );
  ok(
    ajouts.some((b) => b.desactive && b.title === `${a.bouton} — ${a.raisons.defaite}`),
    'ajout à une recommandation : toujours affiché sur une défaite, désactivé, la raison en infobulle'
  );
  const sansMonstres = boutons(
    rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES.slice(0, 5)} maintenant={APRES} vueDepart="detail" siegeDepart={UN} />)
  ).filter((b) => b.ariaLabel?.startsWith(a.bouton));
  ok(
    sansMonstres.length === 1 && sansMonstres[0].desactive && sansMonstres[0].title === `${a.bouton} — ${a.raisons.monstresInconnus}`,
    'ajout à une recommandation : un monstre du combat absent des données, désactivé — un deck ne se compose que de monstres connus'
  );
  // Un siège en cours : un combat vu par la carte seule, à l'attaquant inconnu.
  const anonyme = { ...siege(true), resultat: null, fin: APRES + 1_000, attaques: [...siege(true).attaques, { ...siege(true).attaques[1], attaquant: 0 }] };
  const rendreSieges = (x: SiegeReleve) => texteVisible(rendre(<Releves recos={RECOS} releves={{ ...releves(), sieges: [x] }} monsters={MONSTRES} maintenant={APRES} siegeDepart={UN} />));
  ok(rendreSieges(anonyme).includes(s.sansAttaquant(1)), 'siège en cours : la page dit le combat dont l’attaquant est encore inconnu');
  ok(!rendreSieges({ ...anonyme, attaques: siege(true).attaques }).includes(s.sansAttaquant(1)), 'tous les attaquants connus : rien à dire');
  ok(!rendreSieges({ ...anonyme, fin: APRES - 1_000 }).includes(s.sansAttaquant(1)), 'siège fini : rien à dire');
  const sansResume = rendre(<Releves recos={RECOS} releves={releves(false)} monsters={MONSTRES} maintenant={APRES} vueDepart="detail" siegeDepart={UN} />);
  ok(texteVisible(sansResume).includes(s.manques.resume), 'le journal des combats jamais ouvert : la page le dit');
  ok(sansResume.includes(s.monstresInconnus), 'et les monstres utilisés restent inconnus, pas zéro');
  const r = releves();
  const sansDefenses = texteVisible(
    rendre(<Releves recos={RECOS} releves={{ ...r, sieges: [{ ...r.sieges[0], defenses: [], sources: { ...r.sieges[0].sources, defenses: false } }] }} monsters={MONSTRES} maintenant={APRES} vueDepart="detail" siegeDepart={TOUS_LES_SIEGES} />)
  );
  ok(!sansDefenses.includes(s.abr.decks(0)), 'decks inconnus : aucun membre n’affiche « 0 déf. »');
  ok(sansDefenses.includes(s.defensesAdversesTitre) && sansDefenses.includes(s.abr.tenues(0, 1)), 'sans les decks de la carte, les défenses se reconstituent quand même d’après les combats');

  ok(
    texteVisible(rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} siegeDepart={UN} />)).includes(s.maGuilde) &&
      !texteVisible(rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} siegeDepart={UN} angleDepart="membre" />)).includes(s.maGuilde),
    'les cartes des guildes du siège (score, rang) sous l’angle « Guilde » seulement'
  );

  // Quatre sièges de dix combats aux monstres connus : 40 combats, plus d'une page.
  const quatre: RelevesSiege = {
    ...releves(),
    sieges: [0, 1, 2, 3].map((k) => {
      const x = siege(true);
      const dix = Array.from({ length: 10 }, (_, i) => ({ ...x.attaques[0], t: x.attaques[0].t + i * 60 }));
      return { ...x, matchId: x.matchId - k, debut: x.debut! - k * 3.5 * 86400, fin: x.fin! - k * 3.5 * 86400, attaques: [...dix, ...x.attaques.slice(1)] };
    }),
  };
  const detailTous = rendre(<Releves recos={RECOS} releves={quatre} monsters={MONSTRES} maintenant={APRES} vueDepart="detail" siegeDepart={TOUS_LES_SIEGES} />);
  ok(
    detailTous.split('<h3').length - 1 === 3 && detailTous.split(`>${s.fleche}<`).length - 1 === COMBATS_PAR_PAGE,
    `« Tous les sièges », détail : les combats siège par siège, ${COMBATS_PAR_PAGE} combats par page (ici trois sièges)`
  );
  ok(detailTous.split(`aria-label="${fr.pagination.allerA}"`).length - 1 === 2, 'le pager des combats, en tête et au pied');
  ok(
    detailTous.includes(s.bilanCombats(40, 40, 0, '100')) && detailTous.split(s.bilanCombats(10, 10, 0, '100')).length - 1 === 3,
    'le bilan de tous les combats en tête, celui de chaque siège sous sa date'
  );
  // Ses attaques : onze par siège (dix, plus une sans monstres) — le troisième siège est coupé.
  const membreTous = rendre(<Releves recos={RECOS} releves={quatre} monsters={MONSTRES} maintenant={APRES} vueDepart="detail" angleDepart="membre" siegeDepart={TOUS_LES_SIEGES} />);
  ok(membreTous.split('<h3').length - 1 === 3 && !membreTous.includes(`(${s.suite})`), 'le détail d’un membre : ses attaques siège par siège aussi, la suite d’un siège coupé sur la page suivante');
  const detailUn = rendre(<Releves recos={RECOS} releves={quatre} monsters={MONSTRES} maintenant={APRES} vueDepart="detail" siegeDepart={quatre.sieges[0].matchId} />);
  ok(!detailUn.includes('<h3') && !detailUn.includes(`aria-label="${fr.pagination.allerA}"`), 'un siège seul de dix combats : sans en-tête de siège, une seule page');

  // L'allié a quitté la guilde : absent de la liste des membres, relevée après le siège.
  const parti: RelevesSiege = { ...releves(), membres: { t: APRES, ids: [MOI] } };
  const tous = rendre(<Releves recos={RECOS} releves={parti} monsters={MONSTRES} maintenant={APRES} siegeDepart={TOUS_LES_SIEGES} />);
  ok(
    tous.split(`title="${s.ancienMembre}"`).length - 1 === 2 && tous.includes(`aria-label="${s.voirJoueur('Allié')} (${s.ancienMembre})"`),
    '« Tous les sièges » : l’ancien membre reste dans les deux tableaux, marqué comme tel'
  );
  // « Allié » précède « Moi-même » dans l'ordre alphabétique : à part, il passe après.
  const tableaux = tous.split('<table').slice(1).map((t) => t.slice(0, t.indexOf('</table>')));
  ok(
    tableaux.length === 2 &&
      tableaux.every((t) => {
        const intertitre = t.indexOf(`${s.anciensMembres}</span></th>`);
        return t.indexOf('Moi-même') < intertitre && t.indexOf('Allié') > intertitre;
      }),
    'l’ancien membre en fin de chaque tableau, sous l’intertitre « Anciens membres », même s’il venait avant dans l’ordre de base'
  );
  const tableauTrie = rendre(
    <Tableau
      lignes={[
        { nom: 'Actuel', n: 1 },
        { nom: 'Parti', n: 9 },
      ]}
      colonnes={[
        { cle: 'nom', libelle: 'Nom', fixe: true, valeur: (l) => l.nom },
        { cle: 'n', libelle: 'N', valeur: (l) => l.n },
      ]}
      cleLigne={(l) => l.nom}
      triDepart={{ cle: 'n', sens: 'desc' }}
      libelleTri={(c) => c}
      aPart={{ ligne: (l) => l.nom === 'Parti', titre: 'À part' }}
    />
  );
  ok(
    tableauTrie.indexOf('Actuel') < tableauTrie.indexOf('À part') && tableauTrie.indexOf('À part') < tableauTrie.indexOf('Parti'),
    'Tableau : trié par une colonne, une ligne à part reste après l’intertitre, même avec la plus grande valeur'
  );
  ok(!rendre(<Tableau lignes={[{ nom: 'Actuel' }]} colonnes={[{ cle: 'nom', libelle: 'Nom', fixe: true, valeur: (l) => l.nom }]} cleLigne={(l) => l.nom} libelleTri={(c) => c} aPart={{ ligne: () => false, titre: 'À part' }} />).includes('À part'), 'Tableau : aucune ligne à part, aucun intertitre');
  ok(!rendre(<Releves recos={RECOS} releves={parti} monsters={MONSTRES} maintenant={APRES} siegeDepart={UN} />).includes(s.ancienMembre), 'dans un siège seul, il était membre : aucune marque');
  ok(!rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} siegeDepart={TOUS_LES_SIEGES} />).includes(s.ancienMembre), 'sans liste des membres relevée : aucun ancien membre supposé');
  const selecteur = rendre(<Releves recos={RECOS} releves={parti} monsters={MONSTRES} maintenant={APRES} angleDepart="membre" siegeDepart={TOUS_LES_SIEGES} />);
  ok(
    selecteur.indexOf(`<optgroup label="${s.anciensMembres}">`) > selecteur.indexOf('>Moi-même</option>') && selecteur.indexOf('>Allié</option>') > selecteur.indexOf(`<optgroup label="${s.anciensMembres}">`),
    'le sélecteur « Membre » : les membres actuels, puis les anciens à part'
  );
  const cartes = rendre(<Releves recos={RECOS} releves={parti} monsters={MONSTRES} maintenant={APRES} vueDepart="detail" siegeDepart={TOUS_LES_SIEGES} />);
  const grilleMembres = cartes.indexOf(`>${s.membresTitre}</h2>`);
  const grilleAnciens = cartes.indexOf(`>${s.anciensMembres}</h2>`);
  ok(
    cartes.includes(s.ancienMembre) &&
      grilleMembres >= 0 &&
      cartes.indexOf('Moi-même', grilleMembres) < grilleAnciens &&
      !cartes.slice(grilleMembres, grilleAnciens).includes('Allié') &&
      cartes.indexOf('Allié', grilleAnciens) > grilleAnciens,
    'le détail de la guilde : la carte de l’ancien membre, dans sa propre grille après celle des membres'
  );
}

// « Compte rendu » : un bouton au titre des attaques d'un membre (Détail), qui ouvre
// une fenêtre — la synthèse et une note sous chacune de ses attaques, relues de ce
// qui est gardé.
export function testRenduSiegeCompteRendu() {
  titre('rendu · Siège › Statistiques — le compte rendu d’un membre');
  const c = s.compteRendu;
  const detail = (siegeDepart: number) => rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} angleDepart="membre" vueDepart="detail" siegeDepart={siegeDepart} />);
  const bouton = (html: string) => boutons(html).find((b) => b.texte === c.bouton);
  ok(bouton(detail(UN))?.desactive === false && bouton(detail(UN))?.title === c.boutonAide, 'le détail d’un membre, un siège choisi : le bouton « Compte rendu »');
  ok(bouton(detail(TOUS_LES_SIEGES))?.desactive === true && bouton(detail(TOUS_LES_SIEGES))?.title === c.unSiege, '« Tous les sièges » : le bouton reste affiché, désactivé, et dit pourquoi');
  ok(!bouton(rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} vueDepart="detail" siegeDepart={UN} />)), 'le détail de la guilde : pas de compte rendu, il parle d’un membre');

  const premiere = siege(true).attaques[0];
  faussLocalStorage({ [CLE_COMPTES_RENDUS_SIEGE]: JSON.stringify({ [UN]: { [MOI]: { synthese: 'Bon siège dans l’ensemble', notes: { [cleAttaque(premiere)]: 'Belle victoire en tour 5★' } } } }) });
  const corps = (format: string, rendu: () => string) => {
    const html = rendu();
    const zones = (html.match(/<textarea/g) ?? []).length;
    ok(html.includes('data-compte-rendu') && zones === 3, `${format} : la synthèse, puis une note sous chacune des deux attaques (${zones} zones)`);
    ok(html.includes('Bon siège dans l’ensemble') && html.includes('Belle victoire en tour 5★'), `${format} : ce qui est gardé est relu`);
    ok(html.indexOf(`data-attaque="${cleAttaque(premiere)}"`) < html.indexOf(`data-attaque="${cleAttaque(siege(true).attaques[1])}"`), `${format} : les attaques dans l’ordre où il les a jouées`);
  };
  const Ecrire = () => <CorpsCompteRendu siege={siege(true)} joueur={MOI} maGuilde={10} guildes={new Map()} parCom2us={PAR_COM2US} edition={useComptesRendusSiege()} onConseiller={() => {}} />;
  corps('ordinateur', () => rendre(<Ecrire />));
  corps('téléphone', () => auTelephone(() => rendre(<Ecrire />)));

  // L'équipe conseillée : sous chaque note, victoire comme défaite, le bouton ou
  // l'équipe et ses gestes.
  for (const [format, html] of [['ordinateur', rendre(<Ecrire />)], ['téléphone', auTelephone(() => rendre(<Ecrire />))]] as const) {
    const conseiller = boutons(html).filter((b) => b.texte === c.conseiller);
    ok(conseiller.length === 2 && conseiller[0].title === c.conseillerAide(1) && conseiller[1].title === c.conseillerAide(2), `${format} : « Conseiller une équipe » sous chacune des deux attaques`);
  }
  faussLocalStorage({ [CLE_COMPTES_RENDUS_SIEGE]: JSON.stringify({ [UN]: { [MOI]: { synthese: '', notes: {}, conseils: { [cleAttaque(premiere)]: [101, null, 103] } } } }) });
  for (const [format, html] of [['ordinateur', rendre(<Ecrire />)], ['téléphone', auTelephone(() => rendre(<Ecrire />))]] as const) {
    const b = boutons(html);
    const conseil = html.slice(html.indexOf('data-conseil="true"'), html.indexOf(`data-attaque="${cleAttaque(siege(true).attaques[1])}"`));
    ok((html.match(/data-conseil="true"/g) ?? []).length === 1 && conseil.includes('Gardien Un') && conseil.includes('Gardien Trois') && !conseil.includes('Gardien Deux'),
      `${format} : l’équipe conseillée de la première attaque, ses deux monstres`);
    ok(b.some((x) => x.ariaLabel === c.modifierConseil(1)) && b.some((x) => x.ariaLabel === c.retirerConseil(1)) && b.filter((x) => x.texte === c.conseiller).length === 1,
      `${format} : la modifier, la retirer ; la seconde attaque garde son bouton`);
  }

  // Discord, simulé : son état, et ce que la fenêtre en appelle.
  const discord = (statut: 'inactif' | 'code' | 'lecture' | 'connecte' | 'indisponible') => ({
    etat: { statut, utilisateur: null, sources: null, salons: [], luA: null, conservable: true },
    salonsEcriture: async () => ({ ok: true as const, valeur: [] }),
    publierCompteRendu: async () => ({ type: 'indisponible' as const }),
    connecter: () => {},
    validerCode: async () => 'connecte' as const,
    annulerCode: () => {},
  });

  // L'étape « Conseiller une équipe » : les offenses des recommandations contre la
  // défense attaquée, au-dessus des trois places de l'équipe.
  const recosConseil: Reco[] = [{
    id: 'r1', origin: 'mine', name: 'Siège GW', author: '', note: '',
    decks: [{ name: '', note: '', slots: [101, 102, 103].map((com2usId) => ({ com2usId, name: '', stats: {}, setOptions: [], artifacts: { element: [], archetype: [] } })),
      counters: [{ monsters: [203, 202, 201].map((com2usId) => ({ com2usId, name: '' })), note: 'si le chef est lent', fiabilite: 4 }] }],
  }];
  const conseil = (equipe: Conseil, attaque = premiere, recos: Reco[] = recosConseil, statut: Parameters<typeof discord>[0] = 'connecte') =>
    rendre(<CorpsConseil attaque={attaque} equipe={equipe} onEquipe={() => {}} recos={recos} monsters={MONSTRES} parCom2us={PAR_COM2US} discord={discord(statut)} />);
  for (const [format, html] of [['ordinateur', conseil([null, null, null])], ['téléphone', auTelephone(() => conseil([null, null, null]))]] as const) {
    const t = texteVisible(html);
    const possibles = boutons(html).filter((x) => x.title === c.depuisRecosAide('Gardien Un - Gardien Deux - Gardien Trois'));
    ok(possibles.length === 1 && possibles[0].texte.includes('Siège GW') && possibles[0].texte.includes('si le chef est lent') && possibles[0].presse === false,
      `${format} : l’offense de la recommandation qui bat cette défense (dans un autre ordre), sa reco, sa précision`);
    ok(html.indexOf('data-conseils-possibles') < html.indexOf('data-equipe-conseillee') && [1, 2, 3].every((n) => html.includes(`placeholder="${c.monstreN(n)}"`)),
      `${format} : les offenses au-dessus, puis trois places à composer`);
    ok(t.includes(c.equipeConseilleeAide), `${format} : le premier monstre est le chef`);
  }
  const choisie = conseil([101, 102, 103]);
  ok(boutons(choisie).find((x) => x.title?.startsWith(c.depuisRecosAide('')))?.presse === true && (choisie.match(/data-place-conseil=/g) ?? []).length === 3,
    'l’offense reprise : elle est marquée, et remplit les trois places');
  const partielle = conseil([101, null, null]);
  ok((partielle.match(/data-place-conseil=/g) ?? []).length === 1 && boutons(partielle).some((x) => x.ariaLabel === c.retirerMonstre('Gardien Un')) && partielle.includes(`placeholder="${c.monstreN(2)}"`),
    'une place remplie (le monstre, le retirer), les autres à composer');
  ok(texteVisible(conseil([null, null, null], siege(true).attaques[1])).includes(c.defenseInconnue), 'une défense aux monstres inconnus : composer l’équipe soi-même');
  ok(texteVisible(conseil([null, null, null], premiere, [])).includes(c.aucuneReco), 'aucune recommandation ne vise la défense : c’est dit');

  // Des recommandations ne sont parfois que sur Discord : sans connexion, c'est dit,
  // et l'on se connecte depuis l'étape, au-dessus des offenses.
  for (const [format, html] of [['ordinateur', conseil([null, null, null], premiere, [], 'inactif')], ['téléphone', auTelephone(() => conseil([null, null, null], premiere, [], 'inactif'))]] as const) {
    ok(texteVisible(html).includes(c.conseilHorsConnexion) && boutons(html).some((b) => b.texte === fr.recosDiscord.connexion.bouton)
      && html.indexOf('data-etat-discord-conseil') < html.indexOf('data-aucune-reco') && !html.includes('href="#/siege/recommandations"'),
      `${format} : pas connecté à Discord — c’est dit, « Se connecter à Discord » dans l’étape, au-dessus des offenses`);
  }
  ok(conseil([null, null, null], premiere, [], 'code').includes('data-code-discord'), 'la connexion en cours (application de bureau) : le code se colle dans l’étape');
  egal(
    (['lecture', 'connecte', 'indisponible'] as const).map((statut) => conseil([null, null, null], premiere, [], statut).includes('data-etat-discord-conseil')),
    [false, false, false],
    'connecté, en lecture ou Discord injoignable : rien n’en est dit — une zone qui disparaîtrait à la fin de la lecture ferait remonter les offenses'
  );
  faussLocalStorage({});

  // Le second temps : où publier, l'aperçu, l'issue.
  const p = c;
  const cr = { synthese: 'Bon siège dans l’ensemble', notes: { [cleAttaque(premiere)]: 'Belle victoire en tour 5★' } };
  const SERVEURS = [{ id: 'G1', nom: 'Ma guilde', icone: null, salons: [{ id: '1', nom: 'general' }, { id: '2', nom: 'comptes-rendus' }] }];
  const publier = (props: Partial<Parameters<typeof CorpsPublication>[0]> = {}) =>
    rendre(
      <CorpsPublication siege={siege(true)} joueur={MOI} maGuilde={10} guildes={new Map()} parCom2us={new Map()} nom="Moi-même" siegeLibelle="lun. 17 nov."
        discord={discord('connecte')} salon="2" onSalon={() => {}} envoi="repos" cr={cr} serveursDepart={SERVEURS} {...props} />
    );
  for (const [format, html] of [['ordinateur', publier()], ['téléphone', auTelephone(() => publier())]] as const) {
    const t = texteVisible(html);
    ok(html.includes('data-publication-compte-rendu') && t.includes(p.serveur) && t.includes(p.salon) && html.includes('#comptes-rendus'), `${format} : le serveur et le salon où publier`);
    ok((html.match(/data-apercu-attaque/g) ?? []).length === 2 && t.includes(p.enTete('Moi-même')) && t.includes('Bon siège dans l’ensemble') && t.includes('Belle victoire en tour 5★'),
      `${format} : l’aperçu — l’en-tête, la synthèse, puis chaque attaque et sa note`);
    ok(t.includes(p.monstresInconnus), `${format} : une attaque aux monstres inconnus le dit`);
  }
  const horsConnexion = publier({ discord: discord('inactif'), serveursDepart: undefined });
  const seConnecter = boutons(horsConnexion).find((b) => b.texte === fr.recosDiscord.connexion.bouton);
  ok(texteVisible(horsConnexion).includes(p.horsConnexion) && seConnecter !== undefined && !horsConnexion.includes('href="#/siege/recommandations"'),
    'pas connecté : « Se connecter à Discord », dans la fenêtre — jamais un lien vers la page Recommandations, qui ferait quitter le compte rendu');
  const code = publier({ discord: discord('code'), serveursDepart: undefined });
  ok(code.includes('data-code-discord') && boutons(code).some((b) => b.texte === fr.recosDiscord.codeBureau.valider) && texteVisible(code).includes(fr.recosDiscord.codeBureau.etapes[2]),
    'la connexion en cours : le code se colle dans la fenêtre');
  ok(texteVisible(publier({ serveursDepart: [] })).includes(p.aucunSalon), 'aucun salon où écrire : c’est dit');
  // Le salon au nom du joueur, choisi d'office tant que le membre n'en a pas choisi un autre,
  // sur n'importe lequel de ses serveurs.
  const AVEC_JOUEUR = [...SERVEURS, { id: 'G2', nom: 'Revues', icone: null, salons: [{ id: '3', nom: 'annonces' }, { id: '4', nom: '⚔️-moi-meme' }] }];
  const selectionne = (html: string, id: string) => new RegExp(`<option value="${id}" selected=""`).test(html);
  const deOffice = publier({ serveursDepart: AVEC_JOUEUR, salonDuJoueurActif: true });
  ok(selectionne(deOffice, 'G2') && selectionne(deOffice, '4'), 'le salon au nom du joueur, et son serveur, choisis d’office — malgré l’accent, l’emoji et les tirets');
  ok(selectionne(publier({ serveursDepart: AVEC_JOUEUR, salonDuJoueurActif: false }), '2'), 'un salon choisi dans la fenêtre : le choix du membre l’emporte');
  ok(selectionne(publier({ salonDuJoueurActif: true }), '2'), 'aucun salon au nom du joueur : le salon retenu');
  const fait = publier({ envoi: { type: 'publie', lien: 'https://discord.com/channels/1/2/3', salon: 'comptes-rendus', messages: 2 } });
  ok(texteVisible(fait).includes(p.publie('comptes-rendus', 2)) && fait.includes('href="https://discord.com/channels/1/2/3"'), 'publié : où, en combien de messages, et le lien');
  ok(texteVisible(publier({ envoi: { type: 'bot-sans-droit' } })).includes(p.erreurs.botSansDroit), 'le bot sans droit : c’est dit');
  ok(publier({ cr: { ...cr, publie: { date: Date.UTC(2026, 10, 18, 9), salon: 'general', lien: 'https://discord.com/channels/1/2/3' } } }).includes('data-deja-publie'), 'déjà publié : c’est rappelé');
  for (const [format, html] of [
    ['ordinateur', publier({ cr: { ...cr, conseils: { [cleAttaque(premiere)]: [101, null, 103] } }, parCom2us: PAR_COM2US })],
    ['téléphone', auTelephone(() => publier({ cr: { ...cr, conseils: { [cleAttaque(premiere)]: [101, null, 103] } }, parCom2us: PAR_COM2US }))],
  ] as const) {
    const apercu = html.slice(html.indexOf('data-apercu-conseil'));
    ok((html.match(/data-apercu-conseil/g) ?? []).length === 1 && html.indexOf('Belle victoire en tour 5★') < html.indexOf('data-apercu-conseil') && apercu.includes('Gardien Un') && apercu.includes('Gardien Trois'),
      `${format} : l’aperçu — sous la note, l’équipe conseillée`);
  }
  faussLocalStorage({});
}

const ANGLES_AIDES = ['duel', 'offense', 'defense'] as const;

export function testRenduSiegeFaceAFace() {
  titre('rendu · Siège › Statistiques — un combat cliqué : la même offense contre la même défense');
  const f = s.faceAFace;
  const un = siege(true);
  const gagne = un.attaques[0];
  // Le branchement : dans le détail, toute carte de combat s'ouvre, sauf une
  // équipe inconnue (le journal d'une défense ne donne pas l'attaque).
  const avecInconnu: SiegeReleve = {
    ...un,
    attaques: [...un.attaques, { ...gagne, t: gagne.t + 600, monstres: { attaque: [], defense: [201, 202, 203] } }],
  };
  for (const [angle, angleDepart] of [['la guilde', 'guilde'], ['un membre', 'membre']] as const) {
    const html = rendre(<Releves recos={RECOS} releves={{ ...releves(), sieges: [avecInconnu] }} monsters={MONSTRES} maintenant={APRES} angleDepart={angleDepart} vueDepart="detail" siegeDepart={UN} />);
    const cartes = html.match(/<div [^>]*data-face-a-face="[a-z]+"[^>]*>/g) ?? [];
    const ouvrables = cartes.filter((c) => c.includes('data-face-a-face="ouvrable"'));
    const inconnues = cartes.filter((c) => c.includes('data-face-a-face="inconnu"'));
    ok(ouvrables.length === 1 && ouvrables.every((c) => c.includes('role="button"') && c.includes('tabindex="0"') && c.includes(`title="${f.ouvrir}"`)),
      `le détail de ${angle} : toute la carte d’un combat s’ouvre, au clavier aussi`);
    // Le membre voit aussi son attaque sans journal (monstres inconnus).
    ok(inconnues.length === (angleDepart === 'guilde' ? 1 : 2) && inconnues.every((c) => !c.includes('role=') && !c.includes('tabindex') && c.includes(`title="${f.inconnu}"`)),
      `le détail de ${angle} : une équipe inconnue ne s’ouvre pas, et dit pourquoi`);
    ok((html.match(/data-ajout-reco/g) ?? []).length === cartes.length, `le détail de ${angle} : « Ajouter à une recommandation » reste sur chaque carte`);
  }
  ok(!rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} vueDepart="ensemble" siegeDepart={UN} />).includes('data-face-a-face'), 'la vue d’ensemble : aucune carte de combat à ouvrir');

  // La fenêtre : un second siège où l'allié a joué la même offense contre la même
  // défense (dans un autre ordre), et perdu.
  const deux: SiegeReleve = {
    ...un,
    siegeId: un.siegeId + 1,
    matchId: un.matchId + 1,
    attaques: [{ ...gagne, t: gagne.t + 86_400, attaquant: 2, victoire: false, monstres: { attaque: [103, 101, 102], defense: [202, 203, 201] } }],
  };
  const libelleSiege = (x: SiegeReleve) => `Siège ${x.matchId}`;
  const corps = (sieges: SiegeReleve[], props: Partial<Parameters<typeof FaceAFaceCorps>[0]> = {}) => (
    <FaceAFaceCorps combat={gagne} siege={un} sieges={sieges} maGuilde={10} guildes={new Map()} parCom2us={new Map(MONSTRES.map((m) => [m.com2usId!, m]))} libelleSiege={libelleSiege} {...props} />
  );
  for (const [format, rendu] of [['ordinateur', (x: JSX.Element) => rendre(x)], ['téléphone', (x: JSX.Element) => auTelephone(() => rendre(x))]] as const) {
    const tous = rendu(corps([deux, un]));
    const t = texteVisible(tous);
    ok(t.includes(f.guilde) && t.includes('WR 50 %') && t.includes(s.bilanCombats(2, 1, 1, null)), `${format} : la guilde — deux combats, une victoire, une défaite`);
    ok(t.includes('Moi-même') && t.includes('WR 100 %') && t.includes(s.bilanCombats(1, 1, 0, null)), `${format} : le joueur du combat ouvert — ses combats à lui`);
    ok(t.includes(f.combats(2)) && t.indexOf(`Siège ${deux.matchId}`) < t.indexOf(`Siège ${un.matchId}`), `${format} : tous les sièges d’abord, le plus récent en tête, sous leur nom`);
    ok((tous.match(/aria-current="true"/g) ?? []).length === 1, `${format} : le combat ouvert est marqué dans la liste`);
    ok(tous.includes('<div class="flex flex-col gap-3" data-face-a-face-combats="true">') &&!/overflow-y-auto[^"]*" data-face-a-face-combats/.test(tous),
      `${format} : la liste n’a pas de défilement à elle (la boîte a une hauteur fixe)`);
    ok((tous.match(/class="grid grid-cols-\[repeat\(auto-fill,minmax\(min\(19rem,100%\),1fr\)\)\] gap-2" data-face-a-face-grille/g) ?? []).length === 2,
      `${format} : les combats de chaque siège au pas des cartes du détail, jamais plus larges que la boîte`);

    const ceSiege = texteVisible(rendu(corps([deux, un], { porteeDepart: 'siege' })));
    ok(ceSiege.includes(f.combats(1)) && ceSiege.includes('WR 100 %') && !ceSiege.includes(`Siège ${deux.matchId}`), `${format} : « Ce siège » — ses combats seulement`);

    const seul = boutons(rendu(corps([un]))).find((b) => b.texte === f.portee.tous);
    ok(seul?.desactive === true && seul.title === f.unSeulSiege, `${format} : un seul siège relevé — « Tous les sièges » affiché, désactivé, et dit pourquoi`);

    // Vingt combats identiques : des pages de douze.
    const beaucoup: SiegeReleve = { ...deux, attaques: Array.from({ length: 19 }, (_, i) => ({ ...deux.attaques[0], t: deux.attaques[0].t + i })) };
    const pages = rendu(corps([beaucoup, un]));
    ok(FACE_A_FACE_PAR_PAGE === 12 && (pages.match(/title="Gardien Un"/g) ?? []).length === 1 + FACE_A_FACE_PAR_PAGE && texteVisible(pages).includes(f.combats(20)),
      `${format} : vingt combats, une page de douze — des rangées pleines à deux, trois ou quatre colonnes (et l’offense en tête)`);

    // Gagnés ou perdus : le filtre de la liste, jamais des chiffres.
    const filtre = (resultatDepart: 'victoires' | 'defaites', porteeDepart: 'siege' | 'tous' = 'tous') => texteVisible(rendu(corps([deux, un], { resultatDepart, porteeDepart })));
    const perdus = filtre('defaites');
    ok(perdus.includes(f.combats(1)) && perdus.includes('WR 50 %') && perdus.includes(s.bilanCombats(2, 1, 1, null)) && !perdus.includes(`Siège ${un.matchId}`),
      `${format} : « Défaites » — la seule défaite, dans son siège ; les chiffres restent ceux de tous les combats`);
    ok(filtre('victoires').includes(f.combats(1)) && !filtre('victoires').includes(`Siège ${deux.matchId}`), `${format} : « Victoires » — la seule victoire`);
    ok(filtre('defaites', 'siege').includes(s.filtres.aucunCombat), `${format} : aucun combat ne passe le filtre — la fenêtre le dit`);
    egal(boutons(rendu(corps([deux, un]))).filter((b) => Object.values(s.filtres.resultat).includes(b.texte)).map((b) => b.texte),
      [s.filtres.resultat.tous, s.filtres.resultat.victoires, s.filtres.resultat.defaites], `${format} : le filtre gagnés / perdus, à côté de la portée`);

    // Toute la guilde ou le membre : le filtre de la liste, jamais des chiffres.
    const guildeOuMembre = boutons(rendu(corps([deux, un])));
    const membre = guildeOuMembre.find((b) => b.texte === 'Moi-même');
    ok(guildeOuMembre.some((b) => b.texte === f.touteLaGuilde) && membre?.desactive === false && membre.title === f.sesCombats,
      `${format} : « Toute la guilde » ou le membre du combat ouvert, nommé`);
    const sesCombats = rendu(corps([deux, un], { membreDepart: 'joueur' }));
    const ts = texteVisible(sesCombats);
    ok(ts.includes(f.combats(1)) && !ts.includes(`Siège ${deux.matchId}`) && ts.includes('WR 50 %') && ts.includes(s.bilanCombats(2, 1, 1, null)),
      `${format} : le membre — ses combats seulement (pas ceux de l’allié) ; les chiffres de la guilde restent`);
    const enDefaites = texteVisible(rendu(corps([deux, un], { membreDepart: 'joueur', resultatDepart: 'defaites' })));
    ok(enDefaites.includes(s.filtres.aucunCombat), `${format} : le membre et le résultat se cumulent (aucune défaite pour lui)`);

    // Un attaquant inconnu : le choix du membre reste affiché, désactivé, et dit pourquoi ; pas de chiffres.
    const inconnu = rendu(corps([deux, un], { combat: { ...gagne, attaquant: INCONNU }, membreDepart: 'joueur' }));
    const choixInconnu = boutons(inconnu).find((b) => b.texte === s.joueurInconnu);
    ok(choixInconnu?.desactive === true && choixInconnu.title === f.attaquantInconnu, `${format} : attaquant inconnu — son choix désactivé, la raison en infobulle`);
    ok(texteVisible(inconnu).includes(f.attaquantInconnu) && texteVisible(inconnu).includes(f.combats(2)), `${format} : attaquant inconnu — pas de chiffres à lui, la liste reste celle de la guilde`);
  }
  ok(rendre(corps([un], { combat: { ...gagne, monstres: null } })) === '', 'un combat aux monstres inconnus : rien à montrer');

  // Les trois onglets : un troisième siège où la même offense a battu une autre
  // défense, et où une autre offense a perdu contre la même défense.
  const trois: SiegeReleve = {
    ...un,
    siegeId: un.siegeId + 2,
    matchId: un.matchId + 2,
    attaques: [
      { ...gagne, t: gagne.t + 2 * 86_400, monstres: { attaque: [101, 102, 103], defense: [201, 202, 999] } },
      { ...gagne, t: gagne.t + 2 * 86_400 + 60, victoire: false, monstres: { attaque: [102, 103, 998], defense: [201, 202, 203] } },
    ],
  };
  for (const [format, rendu] of [['ordinateur', (x: JSX.Element) => rendre(x)], ['téléphone', (x: JSX.Element) => auTelephone(() => rendre(x))]] as const) {
    const parAngle = (angleDepart: 'duel' | 'offense' | 'defense') => rendu(corps([trois, deux, un], { angleDepart }));
    const duel = parAngle('duel');
    egal(onglets(duel).map((o) => [o.texte, o.ouvert]), [[f.onglets.duel, true], [f.onglets.offense, false], [f.onglets.defense, false]], `${format} : trois onglets, « Offense et défense » ouvert d’abord`);
    ok(texteVisible(duel).includes(f.combats(2)) && !duel.includes('data-equipe-libre'), `${format} : « Offense et défense » — la même offense contre la même défense, les deux équipes en clair`);
    const offense = parAngle('offense');
    ok(texteVisible(offense).includes(f.combats(3)) && texteVisible(offense).includes(s.bilanCombats(3, 2, 1, null)) && offense.includes('data-equipe-libre="defense"'),
      `${format} : « Cette offense » — contre toute défense (une de plus), la défense pâlie`);
    const defense = parAngle('defense');
    ok(texteVisible(defense).includes(f.combats(3)) && texteVisible(defense).includes(s.bilanCombats(3, 1, 2, null)) && defense.includes('data-equipe-libre="attaque"'),
      `${format} : « Cette défense » — toute offense contre elle (une de plus, perdue), l’offense pâlie`);
    ok(ANGLES_AIDES.every((a) => duel.includes(f.aides[a])) && (duel.match(/aria-hidden="true">Les attaques de la guilde/g) ?? []).length === 2,
      `${format} : les trois aides dans la même case, une seule lisible — changer d’onglet ne décale rien`);
  }

  // Une collaboration jouée à la place de sa version SW : le même monstre.
  const collab = { ...monstre(901, 'Gardien Collab'), jumeauCollab: 101 };
  const avecCollab = new Map([...MONSTRES.map((m) => [m.com2usId!, m.com2usId === 101 ? { ...m, jumeauCollab: 901 } : m] as const), [901, collab]]);
  const enCollab: SiegeReleve = { ...deux, attaques: [{ ...deux.attaques[0], monstres: { attaque: [901, 102, 103], defense: [201, 202, 203] } }] };
  const t = texteVisible(rendre(corps([enCollab, un], { parCom2us: avecCollab })));
  ok(t.includes(f.combats(2)) && t.includes(s.bilanCombats(2, 1, 1, null)), 'la collaboration de Gardien Un, jouée contre la même défense : le même face-à-face');
  ok(rendre(corps([enCollab, un], { parCom2us: avecCollab })).includes('title="Gardien Collab"'), 'sa carte montre le monstre joué, la collaboration');
}

export function testRenduTelephoneSiegeStatistiques() {
  titre('rendu · Siège › Statistiques — les sièges relevés, au téléphone');
  verifierEnsemble(auTelephone(() => rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} siegeDepart={UN} />)), 'téléphone');
  verifier(auTelephone(() => rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} vueDepart="detail" siegeDepart={UN} />)), 'téléphone');
  verifierMembre(auTelephone(() => rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} angleDepart="membre" siegeDepart={TOUS_LES_SIEGES} />)), 'téléphone');
}

// Les sièges sur Discord (docs/02-app/siege/statistiques.md § « Les sièges sur
// Discord ») : lire sans le plugin, publier avec.
export function testRenduSiegesDiscord() {
  titre('rendu · Siège › Statistiques — les sièges sur Discord');
  const d = s.surDiscord;
  const discord = (statut: 'inactif' | 'code' | 'connecte') => ({
    etat: { statut, utilisateur: null, sources: null, salons: [], luA: null, conservable: true },
    connecter: () => {},
    validerCode: async () => 'connecte' as const,
    annulerCode: () => {},
  });
  const publie = { matchId: UN, debut: 0, completude: { combats: 2, connus: 1, suivi: 0 }, messageId: '9', date: 't9' };
  const salon = { id: '7', nom: 'blacksmith-siege', ecrire: true, sieges: [publie], serveur: 'Ma guilde' };
  const pret: IndexSieges = { etat: 'pret', serveurs: [{ id: 'G', nom: 'Ma guilde', icone: null, salons: [salon] }] };
  const vide = { releves: null, lus: 0, total: 0 };
  const zone = (statut: 'inactif' | 'code' | 'connecte', index: IndexSieges, choisi: typeof salon | null = null, duSalon = vide) =>
    rendre(<ZoneDiscord discord={discord(statut)} index={index} salon={choisi} duSalon={duSalon} onRelire={() => {}} />);

  for (const [format, rendu] of [['ordinateur', (f: () => string) => f()], ['téléphone', auTelephone]] as const) {
    const hors = rendu(() => zone('inactif', { etat: 'hors-connexion' }));
    ok(texteVisible(hors).includes(d.horsConnexion) && boutons(hors).some((b) => b.texte === fr.recosDiscord.connexion.bouton),
      `${format} : pas connecté — ce que Discord donnerait, et « Se connecter à Discord » sur la page`);
    ok(rendu(() => zone('code', { etat: 'hors-connexion' })).includes('data-code-discord'), `${format} : application de bureau, le code se colle ici`);
    ok(texteVisible(rendu(() => zone('connecte', { etat: 'lecture' }))).includes(d.lecture), `${format} : la lecture des salons s’annonce`);
    const limite = rendu(() => zone('connecte', { etat: 'echec', echec: 'limite' }));
    ok(texteVisible(limite).includes(d.limite) && boutons(limite).some((b) => b.texte === d.reessayer), `${format} : Discord qui limite — c’est dit, et on réessaie`);
    const sansSalon = rendu(() => zone('connecte', { etat: 'pret', serveurs: [] }));
    ok(texteVisible(sansSalon).includes(d.aucunSalon) && valeurs(sansSalon, 'href').includes('#/bot-discord'), `${format} : aucun salon lisible — le guide du bot`);
    ok(texteVisible(rendu(() => zone('connecte', pret, { ...salon, sieges: [] }))).includes(d.aucunSiege('blacksmith-siege')), `${format} : un salon sans siège`);
    ok(texteVisible(rendu(() => zone('connecte', pret, salon, { releves: null, lus: 0, total: 1 }))).includes(d.chargement(0, 1)), `${format} : les sièges en chargement`);
  }

  // Le choix de la source : seulement s'il y en a plusieurs.
  ok(rendre(<ChoixSource pluginDisponible salons={[]} valeur={SOURCE_PLUGIN} onChange={() => {}} />) === '', 'une seule source : pas de choix');
  const deux = texteVisible(rendre(<ChoixSource pluginDisponible salons={[salon]} valeur={SOURCE_PLUGIN} onChange={() => {}} />));
  ok(deux.includes(d.mesReleves) && deux.includes(d.salonSource('blacksmith-siege', 'Ma guilde')), 'le plugin et un salon : les deux au choix, le plugin d’abord');

  // La fenêtre de publication : ce que fera le clic, siège par siège.
  const autre = { ...siege(true), matchId: 5 };
  const corps = (props: Partial<Parameters<typeof CorpsPublicationSieges>[0]> = {}) =>
    rendre(
      <CorpsPublicationSieges sieges={[siege(true), autre]} etats={new Map([[UN, 'plus-complet'], [5, 'nouveau']])} issues={new Map()} discord={discord('connecte')}
        index={pret} salon="7" onSalon={() => {}} libelleSiege={(x) => `siège ${x.matchId}`} {...props} />
    );
  for (const [format, html] of [['ordinateur', corps()], ['téléphone', auTelephone(() => corps())]] as const) {
    const t = texteVisible(html);
    ok(t.includes(d.salon) && t.includes(d.salonSource('blacksmith-siege', 'Ma guilde')), `${format} : le salon où publier`);
    ok(t.includes(d.etats['plus-complet']) && t.includes(d.etats.nouveau), `${format} : chaque siège dit d’avance ce que fera la publication`);
    ok(t.includes(d.aidePublier), `${format} : un message par siège, le plus complet l’emporte — c’est dit`);
  }
  ok(texteVisible(corps({ etats: new Map([[UN, 'deja'], [5, 'deja']]) })).includes(d.etats.deja), 'déjà aussi complet sur Discord : dit, il ne partira pas');
  const hors = corps({ discord: discord('inactif') });
  ok(texteVisible(hors).includes(d.horsConnexionPublier) && boutons(hors).some((b) => b.texte === fr.recosDiscord.connexion.bouton), 'pas connecté : on se connecte dans la fenêtre');
  ok(texteVisible(corps({ index: { etat: 'pret', serveurs: [{ id: 'G', nom: 'Ma guilde', icone: null, salons: [{ ...salon, ecrire: false }] }] } })).includes(d.aucunSalonEcriture),
    'aucun salon où écrire : c’est dit, avec les droits du bot');
  const fait = corps({ issues: new Map([[UN, { type: 'publie', siege: publie, remplaces: 1, lien: 'https://discord.com/channels/1/7/9', salon: 'blacksmith-siege' }], [5, { type: 'moins-complet' }]]) });
  ok(texteVisible(fait).includes(d.issues.complete) && fait.includes('href="https://discord.com/channels/1/7/9"') && texteVisible(fait).includes(d.issues.moinsComplet),
    'l’issue : complété (l’ancien message remplacé), le lien ; un autre déjà plus complet sur Discord');

  // Le bouton : sur les relevés du plugin seulement.
  ok(rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} siegeDepart={UN} onPublier={() => {}} />).includes('data-publier-sieges'),
    'les relevés du plugin : « Publier sur Discord »');
  ok(!rendre(<Releves recos={RECOS} releves={releves()} monsters={MONSTRES} maintenant={APRES} siegeDepart={UN} />).includes('data-publier-sieges'), 'des sièges lus sur Discord : rien à republier');

  // Branché : sur le site, la page propose de lire les sièges de Discord.
  for (const [format, html] of [['ordinateur', rendreApp('#/siege/statistiques')], ['téléphone', auTelephone(() => rendreApp('#/siege/statistiques'))]] as const) {
    ok(html.includes('data-sieges-discord') && texteVisible(html).includes(d.horsConnexion) && texteVisible(html).includes(s.site),
      `${format} : #/siege/statistiques sur le site — le plugin, et les sièges de Discord en se connectant`);
  }
}
