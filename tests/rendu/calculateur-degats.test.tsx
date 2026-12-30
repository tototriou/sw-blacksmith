// Tests de rendu — l'écran du Calculateur de dégâts (Outils) : l'état du
// défenseur (EtatDefenseur.tsx), le résultat (ResultatCoup.tsx) et la page
// (CalculateurVue, CalculateurSection.tsx), aux deux formats et dans les deux
// langues.
//
// Chaque rendu part d'un vrai calcul (`calculDeLEtat`) sur les monstres et les
// fiches de compétences du dépôt : ce que le calcul dit doit se LIRE à l'écran.
//
// Ce qui serait GRAVE ET INVISIBLE :
//  - un allié choisi que le sélecteur montrerait « Aucun », alors que le calcul
//    compte sa réduction ;
//  - un passif dit « compte pour ce sort » quand il est verrouillé ou dépassé
//    par celui d'un allié ;
//  - un coup annulé ou plafonné, un critique impossible, un sort qui passe les
//    boucliers, que le résultat tairait ;
//  - un format ou une langue qui perdrait un bloc de l'écran.

import type { ReactElement } from 'react';
import EtatDefenseur from '../../src/components/outils/calculateur/EtatDefenseur';
import ResultatCoup, { BandeResultat, DetailResultat, ResumeResultat } from '../../src/components/outils/calculateur/ResultatCoup';
import { CalculateurVue } from '../../src/components/outils/calculateur/CalculateurSection';
import { DEFAULT_DAMAGE_SETUP, majInterrupteurDEtat } from '../../src/lib/damage';
import { modificateursDuMonstre } from '../../src/lib/contexteDegats';
import { entier, resumeDesCoups } from '../../src/lib/calculateurAffichage';
import {
  ETAT_CALCULATEUR_INITIAL,
  avecSaisie,
  calculDeLEtat,
  ficheDeLEspece,
  type CalculDeLEtat,
  type EtatCalculateur,
  type MonstreDuCalcul,
} from '../../src/lib/calculateurFiche';
import { relicUniqueAuNiveau } from '../../src/lib/effects';
import type { Monster, RelicUnique } from '../../src/types';
import { fr } from '../../src/i18n/fr';
import { en } from '../../src/i18n/en';
import { setChoixLangue } from '../../src/hooks/useLangue';
import { loadMonstersList } from '../../scripts/lib/monstersData';
import { loadMonsterSkills } from '../../scripts/lib/skillsData';
import { egal, ok, titre } from '../outils';
import { aLOrdinateur, auTelephone, bouton, boutons, onglets, rendre, texteVisible, valeurs } from './outils-rendu';

const LUSHEN = 13413;
const FLYING_CARDS = 4703; // un coup
const AMPUTATION_MAGIC = 4713; // trois coups, qui ignorent la DEF
const XING_ZHE = 16813; // −35 % de dégâts reçus, toujours
const BYUNGCHUL = 28913; // une réduction qui suit ses PV
const GARO = 13512; // le premier coup mortel est annulé
const LAIKA = 16612; // un coup plafonné à 24 % de ses PV max
const DRAGONS_MIGHT = 7817; // ignore les effets bénéfiques qui réduisent les dégâts
const CAMILLA = 13811; // coup critique reçu × 0,5
const DARION_2A = 15234; // −30 % pour ses alliés, pas pour lui
const SEARA = 15713;
const FATE_OF_DESTRUCTION = 7108; // une bombe : jamais critique
const THEOMARS = 19211; // Endurer : une survie à un coup mortel que le calcul ne lit pas
const TREVOR = 20012; // Brawler's Will : une réduction dont le jeu n'écrit pas l'échelle
const BRAWLERS_WILL = 10812;
const VIOLENT_SWING = 18603; // S1 de Byungchul : le bonus de dégâts de son passif n'est pas compté
const SURTR = 18812; // Berserk : un état qui baisse sa DEF, partagé avec une condition de dégâts
const SUMMARY_CONVICTION = 9612; // S3 de Surtr : ignore les effets qui résistent à la mort
const JAARA = 14515; // son passif Fiery Path : ses attaques n'activent pas les passifs des ennemis
const ARCANE_BLAST = 3205;
const KINKI = 25114; // ne reçoit pas de coup critique
const CIRI_EAU = 29311; // ne reçoit pas de coup critique d'un attaquant plus lent
const HELENA = 21512; // −50 % de dégâts reçus d'un attaquant Eau
const SONORA = 20312; // +30 % de dégâts reçus
const HALPHAS = 16314; // invincible quand ses PV passent sous 50 % : hors calcul
const WOLYUNG = 18315;
const DAGGER_OF_GRUDGE = 9115; // quatre coups qui ignorent les effets bénéfiques qui réduisent les dégâts
const RINA = 15311; // un bouclier posé par son passif : hors calcul
const VARUS = 11515; // à l'éveil simple, sa DEF +50 % n'est pas lue : hors calcul
const MIHO_2A = 15035; // ne meurt pas d'un coup critique : hors calcul

const MONSTRES = loadMonstersList();
const PAR_ID: ReadonlyMap<string, Monster> = new Map(MONSTRES.map((m) => [String(m.id), m]));
const monstreDe = (monstreId: string) => PAR_ID.get(monstreId) ?? null;

function espece(com2usId: number): Monster {
  const m = MONSTRES.find((x) => x.com2usId === com2usId);
  if (!m) throw new Error(`${com2usId} absent de monsters.json`);
  return m;
}
const duCalcul = (com2usId: number): MonstreDuCalcul => ({ monstre: espece(com2usId), detail: loadMonsterSkills(com2usId) });

interface Scene {
  etat: EtatCalculateur;
  attaquant: MonstreDuCalcul;
  defenseur: MonstreDuCalcul;
  calcul: CalculDeLEtat;
  allie: Monster | null;
}

// Un attaquant, son sort, un défenseur : l'état de l'écran et son calcul.
function scene(attaquantId: number, sort: number, defenseurId: number, extra: Partial<EtatCalculateur> = {}, atk = 1700): Scene {
  const attaquant = duCalcul(attaquantId);
  const defenseur = duCalcul(defenseurId);
  const etat: EtatCalculateur = {
    ...ETAT_CALCULATEUR_INITIAL,
    attaquant: avecSaisie(ficheDeLEspece(String(attaquant.monstre.id)), { bonus: { atk, spd: 60, cr: 70, cd: 120 } }),
    defenseur: avecSaisie(ficheDeLEspece(String(defenseur.monstre.id)), { bonus: { hp: 9000, def: 500 } }),
    reglageAttaquant: { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: sort },
    ...extra,
  };
  const calcul = calculDeLEtat(etat, attaquant, defenseur, monstreDe);
  const allie = calcul.pret && calcul.reductionDeLAllie && etat.allieReducteur ? monstreDe(etat.allieReducteur) : null;
  return { etat, attaquant, defenseur, calcul, allie };
}

const etatDefenseur = (s: Scene): string =>
  rendre(
    <EtatDefenseur
      etat={s.etat}
      setEtat={() => {}}
      detail={s.defenseur.detail}
      chargement={s.defenseur.chargement ?? false}
      combatStats={modificateursDuMonstre(s.defenseur.detail).combatStats}
      monstres={MONSTRES}
      monstreParId={PAR_ID}
      calcul={s.calcul}
    />
  );
const duResultat = (s: Scene) => ({ calcul: s.calcul, attaquant: s.attaquant.monstre, defenseur: s.defenseur.monstre, allie: s.allie });
const resultatTelephone = (s: Scene): string => rendre(<ResultatCoup {...duResultat(s)} />);
const resultatOrdinateur = (s: Scene): string =>
  rendre(<><BandeResultat {...duResultat(s)} /><DetailResultat calcul={s.calcul} allie={s.allie} /></>);
const vue = (s: Scene): ReactElement => (
  <CalculateurVue
    etat={s.etat}
    setEtat={() => {}}
    monstres={MONSTRES}
    monstreParId={PAR_ID}
    attaquant={s.attaquant}
    defenseur={s.defenseur}
    ctx={null}
    sourcesImport={[]}
  />
);

// Un nombre tel que `texteVisible` le rend : ses espaces insécables deviennent des espaces.
const lisible = (s: string) => s.replace(/\s+/g, ' ');
// La ligne repérée par son attribut (`data-passif-reduction="7913"`), en texte ;
// une ligne absente ne se confond pas avec une ligne vide.
const ABSENTE = '(ligne absente)';
const ligne = (html: string, attribut: string, valeur?: number): string => {
  const cible = valeur === undefined ? `\\s${attribut}="[^"]*"` : `\\s${attribut}="${valeur}"`;
  const m = html.match(new RegExp(`<(li|p|div)\\b[^>]*${cible}[^>]*>([\\s\\S]*?)</\\1>`));
  return m ? texteVisible(m[2]) : ABSENTE;
};
const interrupteurs = (html: string) =>
  [...html.matchAll(/<button\b([^>]*role="switch"[^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, contenu]) => ({
    nom: texteVisible(contenu),
    actif: /aria-checked="true"/.test(attrs),
  }));
// Les options d'un sélecteur nommé, et celle qu'il montre.
function selecteur(html: string, nom: string): { options: string[]; choisie: string | null } {
  const m = html.match(new RegExp(`<select\\b[^>]*aria-label="${nom}"[^>]*>([\\s\\S]*?)</select>`));
  const options = [...(m?.[1] ?? '').matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)].map(([, attrs, contenu]) => ({
    texte: texteVisible(contenu),
    choisie: /\sselected(=""|\s|$)/.test(attrs),
  }));
  return { options: options.map((o) => o.texte), choisie: options.find((o) => o.choisie)?.texte ?? null };
}

const ALLIE_ARIA = fr.calculateur.defenseur.reductions.allieAria;

export function testRenduCalculateurEtatDefenseur() {
  titre('Calculateur · rendu — l’état du défenseur : son passif de réduction et ce qu’il devient sur le sort');
  const surXingZhe = scene(LUSHEN, FLYING_CARDS, XING_ZHE);
  ok(surXingZhe.calcul.pret, 'précondition : le calcul est prêt');
  if (!surXingZhe.calcul.pret) return;
  const passif = surXingZhe.calcul.reductions.passifs[0];
  const html = etatDefenseur(surXingZhe);
  const texte = texteVisible(html);
  egal(ligne(html, 'data-passif-reduction', passif.skillCom2usId), `${passif.nom} −35 % de dégâts reçus compte pour ce sort : −35 %`,
    'Xing Zhe : le passif est nommé, sa règle est dite, et il compte pour ce sort');
  ok(texte.includes('État du défenseur') && texte.includes('PV restants') && texte.includes('Boucliers') && texte.includes('Réductions de dégâts'),
    'les blocs de l’état : PV restants, boucliers, réductions');
  egal(interrupteurs(html), [{ nom: 'Passifs verrouillés (Oubli)', actif: false }, { nom: 'Réfléchir DEG (−30 %)', actif: false }],
    'deux interrupteurs, nommés par les effets du jeu : Oubli et Réfléchir DEG, éteints');

  const verrouille = etatDefenseur(scene(LUSHEN, FLYING_CARDS, XING_ZHE, { passifDesactive: true, renvoiDeDegats: true }));
  egal(ligne(verrouille, 'data-passif-reduction', passif.skillCom2usId), `${passif.nom} −35 % de dégâts reçus verrouillé`,
    'passifs verrouillés : le passif reste nommé, et il est dit verrouillé');
  egal(interrupteurs(verrouille).map((i) => i.actif), [true, true], '… et les deux interrupteurs se lisent allumés');
  egal(interrupteurs(etatDefenseur(scene(LUSHEN, FLYING_CARDS, XING_ZHE, { passifDesactive: true }))).map((i) => i.actif), [true, false], 'Oubli seul : son interrupteur seul');
  egal(interrupteurs(etatDefenseur(scene(LUSHEN, FLYING_CARDS, XING_ZHE, { renvoiDeDegats: true }))).map((i) => i.actif), [false, true], 'Réfléchir DEG seul : son interrupteur seul');

  const sansCalcul = etatDefenseur({ ...surXingZhe, calcul: { pret: false, manque: 'attaquant' } });
  egal(ligne(sansCalcul, 'data-passif-reduction', passif.skillCom2usId), `${passif.nom} −35 % de dégâts reçus`,
    'sans attaquant : la règle du passif, sans rien dire d’un sort qui n’existe pas');

  const sansPassif = texteVisible(etatDefenseur(scene(LUSHEN, FLYING_CARDS, LUSHEN)));
  ok(sansPassif.includes('Ce monstre ne porte aucun passif de réduction de dégâts.'), 'un défenseur sans passif de réduction : c’est dit');

  titre('Calculateur · rendu — l’allié qui réduit les dégâts : choisi dans une liste, sa règle et son effet sous le sélecteur');
  const sansAllie = selecteur(html, ALLIE_ARIA);
  egal(sansAllie.options[0], 'Aucun', 'la liste commence par « Aucun »');
  egal(sansAllie.choisie, 'Aucun', '… qui est montré tant qu’aucun allié n’est choisi');
  ok(sansAllie.options.includes('Darion') && sansAllie.options.includes('Dias') && sansAllie.options.length === 8, `… puis les alliés qui réduisent (${sansAllie.options.join(', ')})`);
  egal(sansAllie.options.slice(1), [...sansAllie.options.slice(1)].sort((a, b) => a.localeCompare(b, 'fr')), '… par ordre alphabétique');
  egal(ligne(html, 'data-regle-de-l-allie'), '', 'sans allié : la ligne de sa règle est vide');

  const darion = espece(DARION_2A);
  const avecDarion = scene(LUSHEN, FLYING_CARDS, LUSHEN, { allieReducteur: String(darion.id) });
  const htmlDarion = etatDefenseur(avecDarion);
  egal(selecteur(htmlDarion, ALLIE_ARIA).choisie, 'Darion', 'Darion choisi : le sélecteur le montre');
  egal(ligne(htmlDarion, 'data-regle-de-l-allie'), '−30 % de dégâts reçus compte pour ce sort : −30 %', '… sa règle est dite, et elle compte');

  const darionDerriere = scene(LUSHEN, FLYING_CARDS, XING_ZHE, { allieReducteur: String(darion.id) });
  const htmlDerriere = etatDefenseur(darionDerriere);
  egal(ligne(htmlDerriere, 'data-regle-de-l-allie'), '−30 % de dégâts reçus sans effet sur ce sort', 'derrière le passif de Xing Zhe (35 %) : l’allié est sans effet');
  ok(ligne(htmlDerriere, 'data-passif-reduction', passif.skillCom2usId).endsWith('compte pour ce sort : −35 %'), '… et le passif de Xing Zhe compte');

  // Verrouiller les passifs du défenseur ne coupe pas celui de l'allié.
  const allieSeul = etatDefenseur(scene(LUSHEN, FLYING_CARDS, XING_ZHE, { allieReducteur: String(darion.id), passifDesactive: true }));
  egal(ligne(allieSeul, 'data-regle-de-l-allie'), '−30 % de dégâts reçus compte pour ce sort : −30 %', 'passifs du défenseur verrouillés : l’allié compte');
  ok(ligne(allieSeul, 'data-passif-reduction', passif.skillCom2usId).endsWith('verrouillé'), '… le passif de Xing Zhe est verrouillé');

  // Une attaque qui n'active pas les passifs des ennemis (Jaara) les ignore d'elle-même, celui de l'allié compris.
  const sousJaara = etatDefenseur(scene(JAARA, ARCANE_BLAST, XING_ZHE, { allieReducteur: String(darion.id) }));
  egal(
    [ligne(sousJaara, 'data-passif-reduction', passif.skillCom2usId), ligne(sousJaara, 'data-regle-de-l-allie')],
    [`${passif.nom} −35 % de dégâts reçus ignoré par ce sort`, '−30 % de dégâts reçus ignoré par ce sort'],
    'sous l’attaque de Jaara : le passif de Xing Zhe et celui de l’allié sont dits ignorés par ce sort',
  );
  egal(interrupteurs(sousJaara).find((i) => i.nom.startsWith('Passifs verrouillés'))?.actif, false, '… sans que l’interrupteur de l’écran change : il reste celui de l’utilisateur');

  egal(selecteur(etatDefenseur(scene(LUSHEN, FLYING_CARDS, LUSHEN, { allieReducteur: 'inconnu' })), ALLIE_ARIA).choisie, 'Aucun',
    'un allié gardé que le bestiaire ne connaît plus se lit « Aucun »');

  titre('Calculateur · rendu — une réduction qui suit les PV, des protections, des passifs hors calcul');
  const surByungchul = scene(LUSHEN, AMPUTATION_MAGIC, BYUNGCHUL);
  ok(surByungchul.calcul.pret, 'précondition : le calcul sur Byungchul est prêt');
  if (!surByungchul.calcul.pret) return;
  const fullOfSpirit = surByungchul.calcul.reductions.passifs[0];
  const phraseByungchul = ligne(etatDefenseur(surByungchul), 'data-passif-reduction', fullOfSpirit.skillCom2usId);
  ok(/compte pour ce sort : entre −[\d,]+ % et −30 % selon le coup$/.test(phraseByungchul), `Byungchul sous trois coups : la réduction se dit en fourchette (${phraseByungchul})`);

  const surGaro = scene(LUSHEN, AMPUTATION_MAGIC, GARO, { pvRestantsPct: 5 });
  ok(surGaro.calcul.pret && resumeDesCoups(surGaro.calcul.affrontement.critique).annules === 1, 'précondition : un coup annulé sur Garo à 5 % de PV');
  if (!surGaro.calcul.pret) return;
  const protectionGaro = surGaro.calcul.reductions.protections[0];
  egal(ligne(etatDefenseur(surGaro), 'data-passif-protection', protectionGaro.skillCom2usId),
    `${protectionGaro.nom} le premier coup qui devait le tuer est annulé annule un coup de ce sort`, 'Garo : sa protection est dite, et elle annule un coup');
  egal(ligne(etatDefenseur(scene(LUSHEN, FLYING_CARDS, GARO, {}, 100)), 'data-passif-protection', protectionGaro.skillCom2usId),
    `${protectionGaro.nom} le premier coup qui devait le tuer est annulé sans effet sur ce sort`, '… sans effet quand aucun coup ne devait le tuer');
  egal(ligne(etatDefenseur(scene(LUSHEN, AMPUTATION_MAGIC, GARO, { pvRestantsPct: 5, passifDesactive: true })), 'data-passif-protection', protectionGaro.skillCom2usId),
    `${protectionGaro.nom} le premier coup qui devait le tuer est annulé verrouillé`, '… verrouillée avec ses passifs');
  egal(ligne(etatDefenseur(scene(SURTR, SUMMARY_CONVICTION, GARO, { pvRestantsPct: 5 })), 'data-passif-protection', protectionGaro.skillCom2usId),
    `${protectionGaro.nom} le premier coup qui devait le tuer est annulé ignoré par ce sort`, '… ignorée par un sort qui ignore les effets de survie (Summary Conviction, Surtr)');

  const surLaika = scene(LUSHEN, AMPUTATION_MAGIC, LAIKA, {}, 3000);
  ok(surLaika.calcul.pret && resumeDesCoups(surLaika.calcul.affrontement.critique).plafonnes > 0, 'précondition : un coup plafonné sur Laika');
  if (!surLaika.calcul.pret) return;
  const protectionLaika = surLaika.calcul.reductions.protections[0];
  egal(ligne(etatDefenseur(surLaika), 'data-passif-protection', protectionLaika.skillCom2usId),
    `${protectionLaika.nom} un coup ne lui retire pas plus de 24 % de ses PV max plafonne un coup de ce sort`, 'Laika : son plafond est dit, et il plafonne un coup');

  const surCamilla = scene(LUSHEN, FLYING_CARDS, CAMILLA);
  ok(surCamilla.calcul.pret, 'précondition : le calcul sur Camilla est prêt');
  if (!surCamilla.calcul.pret) return;
  const protectionCamilla = surCamilla.calcul.reductions.protections[0];
  egal(ligne(etatDefenseur(surCamilla), 'data-passif-protection', protectionCamilla.skillCom2usId),
    `${protectionCamilla.nom} les dégâts d'un coup critique reçu sont multipliés par 0,5 compte sur le coup critique`, 'Camilla : le critique reçu est réduit');
  const bombe = scene(SEARA, FATE_OF_DESTRUCTION, CAMILLA);
  ok(bombe.calcul.pret && !bombe.calcul.critPossible, 'précondition : la bombe de Seara ne peut pas être critique');
  ok(ligne(etatDefenseur(bombe), 'data-passif-protection', protectionCamilla.skillCom2usId).endsWith('sans effet sur ce sort'),
    '… sans effet sous un sort qui ne peut pas être critique');

  // Un coup critique interdit : la ligne dit la règle du passif, et ce qu'il fait de ce sort.
  const surKinki = scene(LUSHEN, FLYING_CARDS, KINKI);
  ok(surKinki.calcul.pret && surKinki.calcul.critiqueInterdit?.skillCom2usId === 15014, 'précondition : Kinki interdit le coup critique de Flying Cards');
  egal(ligne(etatDefenseur(surKinki), 'data-passif-protection', 15014),
    'Banging Head Against A Brick Wall ne reçoit pas de coup critique retire à ce sort son coup critique', 'Kinki : sa protection est dite, et elle retire au sort son coup critique');
  egal(ligne(etatDefenseur(scene(SEARA, FATE_OF_DESTRUCTION, KINKI)), 'data-passif-protection', 15014),
    'Banging Head Against A Brick Wall ne reçoit pas de coup critique sans effet sur ce sort', '… sans effet sous un sort qui n’avait pas de coup critique');
  egal(ligne(etatDefenseur(scene(LUSHEN, FLYING_CARDS, CIRI_EAU)), 'data-passif-protection', 19011),
    "Lady of Space and Time ne reçoit pas de coup critique d'un attaquant plus lent que lui au combat sans effet sur ce sort", 'Ciri face à un Lushen plus rapide : sa condition est dite, et elle est sans effet');

  // Les passifs que seul le texte du jeu signale : comptés (Helena, Sonora) ou dits non comptés, avec leur raison.
  egal(ligne(etatDefenseur(scene(LUSHEN, FLYING_CARDS, HELENA)), 'data-passif-reduction', 12312),
    "Eternal Flame −50 % de dégâts reçus d'un attaquant Eau sans effet sur ce sort", 'Helena face à Lushen (Vent) : sa réduction face à l’Eau est dite, sans effet ici');
  egal(ligne(etatDefenseur(scene(LUSHEN, FLYING_CARDS, SONORA)), 'data-hausse-subie', 11112),
    'Burning Body +30 % de dégâts reçus compte pour ce sort : +30 %', 'Sonora : ses 30 % de dégâts reçus en plus sont dits, et comptés');
  const nonCompte = (defenseurId: number, skillCom2usId: number) => ligne(etatDefenseur(scene(LUSHEN, FLYING_CARDS, defenseurId)), 'data-reduction-hors-calcul', skillCom2usId);
  egal(
    [nonCompte(HALPHAS, 7514), nonCompte(RINA, 6711), nonCompte(VARUS, 2515), nonCompte(MIHO_2A, 6165)],
    [
      "Endless Attachment non compté : le rend invincible quand ses PV passent sous un seuil : le verdict n'en tient pas compte",
      'Mana Shield non compté : peut poser un bouclier sur lui : à saisir dans « Autre bouclier »',
      'Dark Guardian non compté : hausse sa DEF ou ses PV max : le calcul ne lit pas cette hausse',
      "Eye For An Eye non compté : fait survivre à un coup mortel : le verdict n'en tient pas compte",
    ],
    'Halphas, Rina, Varus à l’éveil simple et Miho au second éveil : chacun est dit non compté, avec sa raison',
  );

  // La fiche de compétences du défenseur porte ses passifs : en route, le calcul
  // l'attend ; absente, l'écran dit que rien n'en est compté.
  const avecFicheDuDefenseur = (fiche: Pick<MonstreDuCalcul, 'detail' | 'chargement'>): Scene => {
    const defenseur: MonstreDuCalcul = { ...surXingZhe.defenseur, ...fiche };
    return { ...surXingZhe, defenseur, calcul: calculDeLEtat(surXingZhe.etat, surXingZhe.attaquant, defenseur, monstreDe) };
  };
  const enRoute = avecFicheDuDefenseur({ detail: null, chargement: true });
  egal(enRoute.calcul, { pret: false, manque: 'chargement' }, 'fiche du défenseur en route : le calcul attend, il ne calcule pas sans ses passifs');
  egal(texteVisible(rendre(<ResumeResultat calcul={enRoute.calcul} />)), 'Chargement des compétences…', '… et le résultat dit qu’il charge');
  const reductionsEnRoute = texteVisible(etatDefenseur(enRoute));
  ok(reductionsEnRoute.includes('Chargement des compétences…') && !reductionsEnRoute.includes(fr.calculateur.defenseur.reductions.aucune),
    '… la fiche du défenseur aussi, sans dire qu’il ne porte aucun passif');
  const sansFiche = avecFicheDuDefenseur({ detail: null, chargement: false });
  ok(sansFiche.calcul.pret && sansFiche.calcul.ficheDefenseurAbsente && sansFiche.calcul.reductions.passifs.length === 0,
    'fiche du défenseur absente : le calcul se fait sans ses passifs, et le sait');
  ok(surXingZhe.calcul.pret && !surXingZhe.calcul.ficheDefenseurAbsente, '… quand elle est là, rien n’est signalé');
  for (const [format, resultat] of [['téléphone', resultatTelephone], ['ordinateur', resultatOrdinateur]] as const) {
    egal(ligne(resultat(sansFiche), 'data-fiche-absente'), "Les compétences du défenseur sont indisponibles : aucun de ses passifs n'est compté.",
      `${format} · le résultat prévient que les passifs du défenseur ne sont pas comptés`);
    egal(ligne(resultat(surXingZhe), 'data-fiche-absente'), ABSENTE, `${format} · aucun avertissement quand la fiche est là`);
  }
  egal(ligne(etatDefenseur(sansFiche), 'data-fiche-absente'), "Les compétences de ce monstre sont indisponibles : aucun de ses passifs n'est compté.",
    '… et sa fiche le dit à la place de « aucun passif »');
  ok(!texteVisible(etatDefenseur(sansFiche)).includes(fr.calculateur.defenseur.reductions.aucune), '… jamais « ce monstre ne porte aucun passif », que rien ne fonde');

  const surDarion = scene(LUSHEN, FLYING_CARDS, DARION_2A);
  ok(surDarion.calcul.pret && surDarion.calcul.reductions.horsCalcul.length === 1, 'précondition : le passif de Darion est hors calcul pour lui-même');
  if (!surDarion.calcul.pret) return;
  const horsCalcul = surDarion.calcul.reductions.horsCalcul[0];
  egal(ligne(etatDefenseur(surDarion), 'data-reduction-hors-calcul', horsCalcul.skillCom2usId),
    `${horsCalcul.nom} non compté : protège ses alliés, pas lui`, 'Darion en défenseur : la réduction de son passif est signalée non comptée, avec la raison');
  // Les 15 % de dégâts qu'il reçoit en plus, eux, sont comptés : sa fiche et le résultat le disent.
  egal(ligne(etatDefenseur(surDarion), 'data-hausse-subie', horsCalcul.skillCom2usId),
    `${horsCalcul.nom} +15 % de dégâts reçus compte pour ce sort : +15 %`, '… et les 15 % de dégâts reçus en plus sont dits comptés');
  egal(lisible(ligne(resultatOrdinateur(surDarion), 'data-oppose')), `Il oppose : ${horsCalcul.nom} +15 %`, '… le résultat les cite, sous le nom du passif');
  const darionSeul = surDarion.calcul.affrontement.normal.degats;
  const darionVerrouille = scene(LUSHEN, FLYING_CARDS, DARION_2A, { passifDesactive: true });
  ok(darionVerrouille.calcul.pret && Math.abs(darionSeul / darionVerrouille.calcul.affrontement.normal.degats - 1.15) < 1e-9,
    '… ils pèsent × 1,15 sur les dégâts, et plus rien une fois ses passifs verrouillés');
  egal(ligne(etatDefenseur(darionVerrouille), 'data-hausse-subie', horsCalcul.skillCom2usId),
    `${horsCalcul.nom} +15 % de dégâts reçus verrouillé`, '… la ligne le dit alors verrouillé');
  egal(lisible(ligne(resultatOrdinateur(darionVerrouille), 'data-oppose')), 'Il oppose : rien', '… et le résultat ne le cite plus');
  egal(ligne(etatDefenseur(scene(LUSHEN, FLYING_CARDS, XING_ZHE)), 'data-hausse-subie'), ABSENTE, 'un défenseur sans ce passif : aucune ligne de hausse');

  // Un passif dont le jeu n'écrit pas l'échelle : dit non compté, avec cette raison.
  const surTrevor = scene(LUSHEN, FLYING_CARDS, TREVOR);
  const sansEchelle = surTrevor.calcul.pret ? surTrevor.calcul.reductions.horsCalcul.find((r) => r.skillCom2usId === BRAWLERS_WILL) : undefined;
  ok(sansEchelle?.raison === 'courbe', 'précondition : Brawler’s Will (Trevor) est hors calcul, faute d’échelle');
  egal(ligne(etatDefenseur(surTrevor), 'data-reduction-hors-calcul', BRAWLERS_WILL),
    `${sansEchelle?.nom} non compté : sa valeur suit une échelle que le jeu ne donne pas`, 'Trevor en défenseur : sa réduction est dite non comptée, et pourquoi');

  // L'interrupteur d'un état que le passif partage avec une condition de dégâts
  // (Berserk) : sur un défenseur, c'est le seul endroit qui le pose.
  titre('Calculateur · rendu — l’interrupteur d’état d’un défenseur agit sur ses stats de combat');
  const berserk = modificateursDuMonstre(loadMonsterSkills(SURTR)).combatStats.find((p) => p.source === 'toggle' && p.togglePartageCondition);
  ok(berserk?.defPct === -30, 'précondition : Surtr porte un état Berserk (−30 % de DEF) partagé avec une condition de dégâts');
  if (!berserk) return;
  const surSurtr = scene(LUSHEN, FLYING_CARDS, SURTR);
  const surSurtrBerserk = scene(LUSHEN, FLYING_CARDS, SURTR, {
    reglageDefenseur: { ...DEFAULT_DAMAGE_SETUP, ...majInterrupteurDEtat(berserk, DEFAULT_DAMAGE_SETUP, true) },
  });
  ok(surSurtr.calcul.pret && surSurtrBerserk.calcul.pret, 'précondition : les deux calculs sont prêts');
  if (!surSurtr.calcul.pret || !surSurtrBerserk.calcul.pret) return;
  const etatDe = (s: Scene) => interrupteurs(etatDefenseur(s)).find((i) => i.nom === berserk.label)?.actif;
  egal([etatDe(surSurtr), etatDe(surSurtrBerserk)], [false, true], 'l’interrupteur « Berserk déjà actif » se lit éteint, puis allumé une fois posé');
  const defDe = (s: Scene) => (s.calcul.pret ? s.calcul.affrontement.defenseur.def : 0);
  ok(Math.abs(defDe(surSurtrBerserk) / defDe(surSurtr) - 0.7) < 1e-9, `… et allumé, la DEF de combat du défenseur perd 30 % (${Math.round(defDe(surSurtr))} → ${Math.round(defDe(surSurtrBerserk))})`);
  ok(surSurtrBerserk.calcul.affrontement.normal.degats > surSurtr.calcul.affrontement.normal.degats, '… donc le même sort lui retire plus de PV');

  titre('Calculateur · rendu — l’état du défenseur en anglais');
  setChoixLangue('en');
  try {
    const anglais = etatDefenseur(scene(LUSHEN, FLYING_CARDS, XING_ZHE, { allieReducteur: String(darion.id) }));
    egal(ligne(anglais, 'data-passif-reduction', passif.skillCom2usId), `${passif.nom} −35% damage taken counts for this skill: −35%`, 'le passif, sa règle et son état');
    egal(interrupteurs(anglais).map((i) => i.nom), ['Passives locked (Oblivion)', 'Reflect DMG (−30%)'], 'les interrupteurs portent les noms anglais du jeu');
    egal(selecteur(anglais, en.calculateur.defenseur.reductions.allieAria).options[0], 'None', '« None » en tête de la liste des alliés');
    egal(ligne(anglais, 'data-regle-de-l-allie'), '−30% damage taken no effect on this skill', 'la règle et l’état de l’allié');
  } finally {
    setChoixLangue('auto');
  }
}

export function testRenduCalculateurResultat() {
  titre('Calculateur · rendu — le résultat : qui frappe qui, les dégâts de chaque coup et leur verdict');
  const s = scene(LUSHEN, FLYING_CARDS, XING_ZHE, { renvoiDeDegats: true });
  ok(s.calcul.pret, 'précondition : le calcul est prêt');
  if (!s.calcul.pret) return;
  const a = s.calcul.affrontement;
  const passif = s.calcul.reductions.passifs[0];
  for (const [format, html] of [['téléphone', resultatTelephone(s)], ['ordinateur', resultatOrdinateur(s)]] as const) {
    const texte = texteVisible(html);
    ok(texte.includes('Lushen, Flying Cards, sur Xing Zhe'), `${format} · qui frappe qui, avec quel sort`);
    ok(texte.includes(`Coup normal ${fr.calculateur.resultat.verdicts[a.normal.verdict]} ${lisible(entier(a.normal.degats, fr))}`),
      `${format} · le coup normal : son verdict et ses dégâts`);
    ok(texte.includes(`Coup critique ${fr.calculateur.resultat.verdicts[a.critique.verdict]} ${lisible(entier(a.critique.degats, fr))}`),
      `${format} · le coup critique : son verdict et ses dégâts`);
    egal(valeurs(html, 'data-verdict'), [a.normal.verdict, a.critique.verdict], `${format} · un verdict par coup, celui du calcul`);
    ok(texte.includes(`de ${lisible(entier(a.critique.degatsMin, fr))} à ${lisible(entier(a.critique.degatsMax, fr))}`), `${format} · la fourchette de la variance`);
    ok(texte.includes('% des PV max'), `${format} · la part des PV max`);
    ok(texte.includes('Coups du sort 1') && texte.includes('Réduction du passif 35 %'), `${format} · les coups du sort et la réduction du passif`);
    ok(texte.includes(`PV restants ${lisible(entier(a.critique.pvRestants, fr))}`) && texte.includes('Absorbé par le bouclier') && texte.includes('PV perdus'),
      `${format} · le bouclier, les PV perdus et les PV restants`);
    ok(texte.includes(`Défenseur au combat PV ${lisible(entier(a.pvActuels, fr))} / ${lisible(entier(a.pvMax, fr))} DEF ${lisible(entier(a.defenseur.def, fr))}`),
      `${format} · le défenseur tel que le coup le trouve`);
    ok(texte.includes(`Il oppose : ${passif.nom} −35 % · Réfléchir DEG −30 %`), `${format} · ce qu’il oppose : son passif et le buff Réfléchir DEG`);
  }
  egal(valeurs(resultatOrdinateur(s), 'aria-label').filter((v) => v === 'Résultat' || v === 'Détail du résultat'), ['Résultat', 'Détail du résultat'],
    'à l’ordinateur : la bande et le détail sont deux régions nommées');
  egal(valeurs(resultatTelephone(s), 'aria-label').filter((v) => v === 'Résultat'), ['Résultat'], 'au téléphone : une région « Résultat »');

  titre('Calculateur · rendu — le résumé du téléphone : deux lignes, une par coup');
  const resume = texteVisible(rendre(<ResumeResultat calcul={s.calcul} />));
  egal(resume, `Coup normal ${lisible(entier(a.normal.degats, fr))} ${fr.calculateur.resultat.verdicts[a.normal.verdict]} Coup critique ${lisible(entier(a.critique.degats, fr))} ${fr.calculateur.resultat.verdicts[a.critique.verdict]}`,
    'dégâts et verdict de chaque coup');

  titre('Calculateur · rendu — ce qui manque pour calculer est dit à la place du résultat');
  const rien: Scene = { ...s, calcul: { pret: false, manque: 'attaquant' } };
  for (const [format, html] of [['téléphone', resultatTelephone(rien)], ['ordinateur', resultatOrdinateur(rien)]] as const) {
    const texte = texteVisible(html);
    ok(texte.includes('Choisis un attaquant pour lancer le calcul.'), `${format} · sans attaquant : c’est dit`);
    ok(texte.includes('Coups du sort — Réduction du passif — Absorbé par le bouclier — PV perdus — PV restants —'), `${format} · les lignes gardent leur place, sans valeur`);
    egal(valeurs(html, 'data-verdict'), [], `${format} · aucun verdict`);
  }
  egal(texteVisible(rendre(<ResumeResultat calcul={{ pret: false, manque: 'defenseur' }} />)), 'Choisis un défenseur pour lancer le calcul.', 'résumé sans défenseur');
  egal(texteVisible(rendre(<ResumeResultat calcul={{ pret: false, manque: 'chargement' }} />)), 'Chargement des compétences…', 'résumé pendant le chargement des compétences');
  egal(texteVisible(rendre(<ResumeResultat calcul={{ pret: false, manque: 'sort' }} />)), "Aucun sort de cet attaquant n'inflige de dégâts que le calcul sait lire.",
    'résumé d’un attaquant sans sort de dégâts');

  titre('Calculateur · rendu — ce que le sort devient coup par coup');
  const surByungchul = scene(LUSHEN, AMPUTATION_MAGIC, BYUNGCHUL);
  ok(/Coups du sort 3 Réduction du passif de 30 % à [\d,]+ %/.test(texteVisible(resultatOrdinateur(surByungchul))), 'Byungchul : la réduction du passif du premier coup au dernier');
  // Amputation Magic ignore la DEF, pas les effets qui réduisent les dégâts : aucune remarque.
  ok(!texteVisible(resultatOrdinateur(surByungchul)).includes('Ce sort ignore'), 'un sort qui ignore la DEF seule : pas de remarque « ignore les effets »');

  const surGaro = scene(LUSHEN, AMPUTATION_MAGIC, GARO, { pvRestantsPct: 5 });
  ok(surGaro.calcul.pret, 'précondition : le calcul sur Garo est prêt');
  if (!surGaro.calcul.pret) return;
  const garo = surGaro.calcul.affrontement;
  ok(garo.pvActuels < garo.pvMax, 'précondition : Garo est entamé');
  for (const [format, html] of [['téléphone', resultatTelephone(surGaro)], ['ordinateur', resultatOrdinateur(surGaro)]] as const) {
    ok(texteVisible(html).includes('Coups du sort 3, dont 1 annulé'), `${format} · Garo : le coup annulé est dit`);
    egal(valeurs(html, 'data-verdict'), ['tue', 'tue'], `${format} · … et le coup suivant le tue : « Tue »`);
    ok(texteVisible(html).includes(`Défenseur au combat PV ${lisible(entier(garo.pvActuels, fr))} / ${lisible(entier(garo.pvMax, fr))}`), `${format} · ses PV restants, puis ses PV max`);
  }
  const surLaika = scene(LUSHEN, AMPUTATION_MAGIC, LAIKA, {}, 3000);
  ok(surLaika.calcul.pret, 'précondition : le calcul sur Laika est prêt');
  if (!surLaika.calcul.pret) return;
  const plafonnes = resumeDesCoups(surLaika.calcul.affrontement.critique).plafonnes;
  ok(texteVisible(resultatOrdinateur(surLaika)).includes(`Coups du sort 3, dont ${plafonnes} plafonné${plafonnes > 1 ? 's' : ''}`), 'Laika : les coups plafonnés sont dits');
  // Une ligne du détail ne se replie pas : son libellé peut être coupé, et se lit alors en infobulle.
  const infobulles = valeurs(resultatOrdinateur(surLaika), 'title');
  for (const libelle of ['Coups du sort', 'Réduction du passif', 'Absorbé par le bouclier']) {
    ok(infobulles.includes(libelle), `le libellé « ${libelle} » du détail se lit en entier en infobulle`);
  }

  // Tous les coups plafonnés, critiques ou non : les deux coups se valent, et c'est dit.
  const toutPlafonne = scene(LUSHEN, AMPUTATION_MAGIC, LAIKA, {}, 9000);
  ok(toutPlafonne.calcul.pret && Math.round(toutPlafonne.calcul.affrontement.normal.degats) === Math.round(toutPlafonne.calcul.affrontement.critique.degats),
    'précondition : sous le plafond de Laika, coup normal et coup critique infligent les mêmes dégâts');
  ok(texteVisible(resultatOrdinateur(toutPlafonne)).includes('Coup normal et coup critique infligent ici les mêmes dégâts.'), '… la remarque le dit');
  ok(!texteVisible(resultatOrdinateur(s)).includes('infligent ici les mêmes dégâts'), '… et se tait quand ils diffèrent');

  // Theomars : son Endurer est hors calcul. L'écran le signale quand un coup peut le tuer, et seulement alors.
  const theomarsMenace = scene(LUSHEN, AMPUTATION_MAGIC, THEOMARS, { pvRestantsPct: 5 });
  ok(theomarsMenace.calcul.pret && theomarsMenace.calcul.affrontement.critique.verdict === 'tue', 'précondition : Theomars à 5 % de PV meurt sous le sort');
  if (!theomarsMenace.calcul.pret) return;
  const endurer = theomarsMenace.calcul.reductions.horsCalcul.find((r) => r.raison === 'coupMortel');
  ok(endurer !== undefined, 'précondition : son passif est hors calcul, pour survie à un coup mortel');
  const avertissement = `${endurer?.nom} peut faire survivre le défenseur à un coup mortel : le verdict n'en tient pas compte.`;
  ok(texteVisible(resultatOrdinateur(theomarsMenace)).includes(avertissement), 'Theomars menacé : l’avertissement paraît');
  ok(texteVisible(resultatTelephone(theomarsMenace)).includes(avertissement), '… au téléphone aussi');
  const theomarsSauf = scene(LUSHEN, FLYING_CARDS, THEOMARS, {}, 100);
  ok(theomarsSauf.calcul.pret && theomarsSauf.calcul.affrontement.critique.verdict === 'survit', 'précondition : Theomars à pleins PV survit à un coup faible');
  ok(!texteVisible(resultatOrdinateur(theomarsSauf)).includes('peut faire survivre'), '… et l’avertissement se tait');
  // À l'ordinateur les remarques ont une hauteur fixe et défilent au-delà : l'avertissement, écrit le premier, reste en vue.
  const laikaSurTheomars = scene(LAIKA, DRAGONS_MIGHT, THEOMARS, { pvRestantsPct: 5 });
  const remarques = texteVisible(resultatOrdinateur(laikaSurTheomars));
  const [rangAvertissement, rangPrecision] = [remarques.indexOf(avertissement), remarques.indexOf('Ce sort ignore les effets bénéfiques qui réduisent les dégâts')];
  ok(rangAvertissement >= 0 && rangPrecision >= 0, 'précondition : Dragon’s Might sur Theomars menacé porte un avertissement de survie et la remarque du sort qui ignore');
  ok(rangAvertissement < rangPrecision, '… l’avertissement se lit avant la précision');

  // Summary Conviction (Surtr) ignore les effets de survie : l'écran dit ce que le sort ignore, et n'avertit plus.
  const surtrSurGaro = scene(SURTR, SUMMARY_CONVICTION, GARO, { pvRestantsPct: 5 });
  ok(
    surtrSurGaro.calcul.pret && surtrSurGaro.calcul.affrontement.critique.verdict === 'tue' && resumeDesCoups(surtrSurGaro.calcul.affrontement.critique).annules === 0,
    'précondition : Garo à 5 % de PV meurt sous Summary Conviction, sans coup annulé',
  );
  const narrowEscape = surGaro.calcul.reductions.protections[0];
  for (const [format, html] of [['téléphone', resultatTelephone(surtrSurGaro)], ['ordinateur', resultatOrdinateur(surtrSurGaro)]] as const) {
    ok(
      texteVisible(html).includes(`Ce sort ignore ce qui fait survivre à un coup mortel : ${narrowEscape.nom} ne l'arrête pas.`),
      `${format} · Summary Conviction sur Garo : la remarque nomme le passif que le sort ignore`,
    );
  }
  ok(!texteVisible(resultatOrdinateur(surGaro)).includes('ignore ce qui fait survivre'), '… et se tait sous un sort qui ne l’ignore pas (Amputation Magic)');
  const surtrSurTheomars = texteVisible(resultatOrdinateur(scene(SURTR, SUMMARY_CONVICTION, THEOMARS, { pvRestantsPct: 5 })));
  ok(
    surtrSurTheomars.includes(`Ce sort ignore ce qui fait survivre à un coup mortel : ${endurer?.nom} ne l'arrête pas.`) && !surtrSurTheomars.includes('peut faire survivre'),
    'Summary Conviction sur Theomars : son Endurer est nommé comme ignoré, et l’avertissement « le verdict n’en tient pas compte » ne paraît plus',
  );

  // L'attaque de Jaara n'active pas les passifs des ennemis : le résultat le dit, et n'avertit plus d'une survie qui ne joue pas.
  const NON_ACTIVES = "Cette attaque n'active pas les passifs des ennemis : ceux du défenseur et de son allié ne comptent pas.";
  const jaaraSurTheomars = scene(JAARA, ARCANE_BLAST, THEOMARS, { pvRestantsPct: 5 });
  ok(jaaraSurTheomars.calcul.pret && jaaraSurTheomars.calcul.affrontement.critique.verdict === 'tue', 'précondition : Theomars à 5 % de PV meurt sous Arcane Blast de Jaara');
  for (const [format, html] of [['téléphone', resultatTelephone(jaaraSurTheomars)], ['ordinateur', resultatOrdinateur(jaaraSurTheomars)]] as const) {
    ok(texteVisible(html).includes(NON_ACTIVES), `${format} · l’attaque de Jaara : la remarque dit que les passifs ne comptent pas`);
    ok(!texteVisible(html).includes('peut faire survivre'), `${format} · … et l’avertissement de survie se tait : Endurer ne s’active pas`);
  }
  ok(!texteVisible(resultatOrdinateur(theomarsMenace)).includes("n'active pas les passifs"), 'sous un sort ordinaire : pas de remarque');
  const theomarsSousOubli = texteVisible(resultatOrdinateur(scene(LUSHEN, AMPUTATION_MAGIC, THEOMARS, { pvRestantsPct: 5, passifDesactive: true })));
  ok(
    !theomarsSousOubli.includes('peut faire survivre') && !theomarsSousOubli.includes("n'active pas les passifs"),
    'passifs verrouillés par l’écran : l’avertissement de survie se tait aussi, sans la remarque de l’attaque',
  );

  const surCamilla = scene(LUSHEN, FLYING_CARDS, CAMILLA);
  ok(surCamilla.calcul.pret, 'précondition : le calcul sur Camilla est prêt');
  if (!surCamilla.calcul.pret) return;
  const firstAid = surCamilla.calcul.reductions.protections[0];
  ok(texteVisible(resultatOrdinateur(surCamilla)).includes(`Il oppose : ${firstAid.nom} : coup critique × 0,5`), 'Camilla : le facteur sur le coup critique est cité');

  const bombe = scene(SEARA, FATE_OF_DESTRUCTION, XING_ZHE);
  for (const [format, html] of [['téléphone', resultatTelephone(bombe)], ['ordinateur', resultatOrdinateur(bombe)]] as const) {
    ok(texteVisible(html).includes('Ce sort ne peut pas être critique.'), `${format} · la bombe de Seara : le critique impossible est dit`);
    egal(valeurs(html, 'data-verdict').length, 1, `${format} · … un seul verdict, celui du coup normal`);
  }
  ok(texteVisible(rendre(<ResumeResultat calcul={bombe.calcul} />)).includes('Coup critique Ce sort ne peut pas être critique.'), 'résumé : de même');

  // Un défenseur qui ne reçoit pas de coup critique : l'écran dit que c'est lui qui l'interdit, pas le sort.
  const surKinki = scene(LUSHEN, FLYING_CARDS, KINKI);
  for (const [format, html] of [['téléphone', resultatTelephone(surKinki)], ['ordinateur', resultatOrdinateur(surKinki)]] as const) {
    const texte = texteVisible(html);
    ok(texte.includes('Critique interdit par le défenseur.') && !texte.includes('Ce sort ne peut pas être critique.'), `${format} · Flying Cards sur Kinki : le critique est dit interdit par le défenseur`);
    egal(valeurs(html, 'data-verdict').length, 1, `${format} · … un seul verdict, celui du coup normal`);
  }
  ok(texteVisible(rendre(<ResumeResultat calcul={surKinki.calcul} />)).includes('Coup critique Critique interdit par le défenseur.'), 'résumé : de même');
  ok(
    texteVisible(resultatOrdinateur(scene(SEARA, FATE_OF_DESTRUCTION, KINKI))).includes('Ce sort ne peut pas être critique.'),
    'la bombe de Seara sur Kinki : c’est le sort qui n’a pas de coup critique, l’écran ne l’impute pas au défenseur',
  );

  // Halphas devient invincible quand ses PV passent sous 50 % : le calcul ne le lit pas, et le verdict d'un sort
  // à plusieurs coups qui peut tuer le dit.
  const INVINCIBLE = "Endless Attachment peut rendre le défenseur invincible au milieu du sort : le verdict n'en tient pas compte.";
  const halphasMenace = scene(LUSHEN, AMPUTATION_MAGIC, HALPHAS, { pvRestantsPct: 60 }, 6000);
  ok(
    halphasMenace.calcul.pret && halphasMenace.calcul.affrontement.critique.verdict === 'tue' && halphasMenace.calcul.affrontement.critique.coups.length === 3,
    'précondition : Halphas à 60 % de PV meurt sous les trois coups d’Amputation Magic',
  );
  for (const [format, html] of [['téléphone', resultatTelephone(halphasMenace)], ['ordinateur', resultatOrdinateur(halphasMenace)]] as const) {
    ok(texteVisible(html).includes(INVINCIBLE), `${format} · Amputation Magic sur Halphas : l’avertissement dit que le verdict ne compte pas son invincibilité`);
    egal(valeurs(html, 'data-survie-non-comptee'), ['invincible'], `${format} · … et lui seul`);
  }
  ok(
    !texteVisible(resultatOrdinateur(scene(LUSHEN, FLYING_CARDS, HALPHAS, { pvRestantsPct: 5 }))).includes('invincible'),
    'un sort d’un seul coup qui tue : pas d’avertissement, l’invincibilité viendrait après',
  );
  ok(
    !texteVisible(resultatOrdinateur(scene(LUSHEN, AMPUTATION_MAGIC, HALPHAS, { pvRestantsPct: 60 }, 100))).includes('invincible'),
    'un sort qui ne tue pas : pas d’avertissement',
  );
  ok(
    !texteVisible(resultatOrdinateur(scene(LUSHEN, AMPUTATION_MAGIC, HALPHAS, { pvRestantsPct: 60, passifDesactive: true }, 6000))).includes('invincible'),
    'passifs verrouillés : pas d’avertissement',
  );
  // Règle donnée par l'utilisateur : un sort qui « ignore les effets qui réduisent les dégâts » passe l'invincibilité.
  const halphasSousIgnore = scene(WOLYUNG, DAGGER_OF_GRUDGE, HALPHAS, { pvRestantsPct: 60 }, 6000);
  ok(
    halphasSousIgnore.calcul.pret &&
      halphasSousIgnore.calcul.ignoreLesReductions &&
      halphasSousIgnore.calcul.affrontement.critique.verdict === 'tue' &&
      halphasSousIgnore.calcul.affrontement.critique.coups.length === 4,
    'précondition : les quatre coups de Dagger of Grudge ignorent les réductions et tuent Halphas à 60 % de PV',
  );
  egal(valeurs(resultatOrdinateur(halphasSousIgnore), 'data-survie-non-comptee'), [], '… sans avertissement : ce sort passe l’invincibilité');

  const ignore = scene(LAIKA, DRAGONS_MIGHT, XING_ZHE, { defenseur: avecSaisie(ficheDeLEspece(String(espece(XING_ZHE).id)), { bonus: { hp: 9000, def: 500 }, setsShield: 2 }) });
  ok(ignore.calcul.pret && ignore.calcul.ignoreLesReductions, 'précondition : Dragon’s Might ignore les effets qui réduisent les dégâts');
  if (!ignore.calcul.pret) return;
  const texteIgnore = texteVisible(resultatOrdinateur(ignore));
  ok(texteIgnore.includes('il passe les boucliers, le buff de DEF et le buff Réfléchir DEG du défenseur. Ses passifs, ses artéfacts et sa relique comptent.'),
    'un sort qui ignore : la remarque dit ce qu’il passe et ce qui compte encore');
  ok(texteIgnore.includes('Absorbé par le bouclier 0') && texteIgnore.includes('Réduction du passif 35 %'), '… le bouclier n’absorbe rien, le passif compte');
  // Le buff de renvoi posé : un sort ordinaire le subit, celui qui ignore le passe.
  const opposeA = (s: Scene) => lisible(ligne(resultatOrdinateur(s), 'data-oppose'));
  const xingZheSousBuff = { defenseur: ignore.etat.defenseur, renvoiDeDegats: true };
  egal(opposeA(scene(LUSHEN, FLYING_CARDS, XING_ZHE, xingZheSousBuff)), 'Il oppose : Stone Monkey −35 % · Réfléchir DEG −30 %', 'sort ordinaire sur un défenseur sous Réfléchir DEG : le buff est compté');
  egal(opposeA(scene(LAIKA, DRAGONS_MIGHT, XING_ZHE, xingZheSousBuff)), 'Il oppose : Stone Monkey −35 %', 'sort qui ignore : le buff n’est plus dans ce que le défenseur oppose');

  titre('Calculateur · rendu — l’allié dans le résultat');
  const darion = espece(DARION_2A);
  const avecAllie = scene(LUSHEN, FLYING_CARDS, LUSHEN, { allieReducteur: String(darion.id) });
  ok(texteVisible(resultatOrdinateur(avecAllie)).includes('Il oppose : Darion −30 %'), 'la réduction de l’allié porte son nom');
  ok(texteVisible(resultatTelephone(avecAllie)).includes('Il oppose : Darion −30 %'), '… au téléphone aussi');
  ok(texteVisible(resultatOrdinateur(scene(LUSHEN, FLYING_CARDS, LUSHEN))).includes('Il oppose : rien'), 'sans rien : « rien »');

  titre('Calculateur · rendu — le résultat en anglais');
  setChoixLangue('en');
  try {
    const texte = texteVisible(resultatOrdinateur(surGaro));
    ok(texte.includes('Lushen, Amputation Magic, on Garo'), 'qui frappe qui');
    ok(texte.includes('Hits of the skill 3, 1 cancelled') && texte.includes('Passive reduction'), 'les coups du sort');
    ok(texte.includes('Critical hit Kills'), 'le verdict');
    ok(texteVisible(resultatOrdinateur(ignore)).includes('This skill ignores beneficial effects that reduce damage: it goes through shields, the defender’s DEF buff and its Reflect DMG buff.'), 'la remarque du sort qui ignore');
    egal(valeurs(resultatOrdinateur(surGaro), 'aria-label').filter((v) => v.startsWith('Result')), ['Result', 'Result detail'], 'les régions nommées');
  } finally {
    setChoixLangue('auto');
  }
}

export function testRenduCalculateurVue() {
  titre('Calculateur · rendu — la page à l’ordinateur : le résultat en tête, les deux fiches côte à côte');
  const s = scene(LUSHEN, FLYING_CARDS, XING_ZHE);
  const ordinateur = rendre(vue(s));
  const texte = texteVisible(ordinateur);
  ok(texte.startsWith('Calculateur de dégâts Un monstre frappe, un autre reçoit'), 'le titre et la phrase de la page');
  ok(texte.includes('Contenu Contenu normal Contenu de guilde'), 'le contenu du combat, pour les deux monstres');
  egal(valeurs(ordinateur, 'aria-label').filter((v) => ['Attaquant', 'Défenseur', 'Résultat', 'Détail du résultat'].includes(v)),
    ['Résultat', 'Détail du résultat', 'Attaquant', 'Défenseur'], 'le résultat, son détail, puis les deux fiches');
  egal(onglets(ordinateur).filter((o) => ['Attaquant', 'Défenseur', 'Résultat'].includes(o.texte)), [], 'aucun onglet de fiche à l’ordinateur');
  ok(texte.includes('Lushen, Flying Cards, sur Xing Zhe'), 'le résultat dit qui frappe qui');
  ok(texte.includes('Le coup') && texte.includes('État du défenseur'), 'le coup dans la fiche de l’attaquant, l’état dans celle du défenseur');
  ok(texte.includes('Ses stats, son élément et ses PV restants viennent de la fiche du défenseur.'), 'le coup ne redemande pas l’adversaire : c’est la fiche du défenseur');
  ok(!texte.includes('Non critique'), '… ni le mode de critique : les deux coups sont calculés');
  const darion = espece(DARION_2A);
  ok(texteVisible(rendre(vue(scene(LUSHEN, FLYING_CARDS, LUSHEN, { allieReducteur: String(darion.id) })))).includes('Il oppose : Darion −30 %'),
    'un allié qui réduit les dégâts est nommé dans le résultat de la page');
  // Un sort dont le total omet une part connue du jeu le dit sur la fiche de l'attaquant.
  const texteByungchul = texteVisible(rendre(vue(scene(BYUNGCHUL, VIOLENT_SWING, XING_ZHE))));
  egal(texteByungchul.split('Calcul partiel').length - 1, 2,
    'Byungchul en attaque : ses deux sorts portent « Calcul partiel » (le bonus de dégâts de son passif n’est pas compté)');
  ok(!texte.includes('Calcul partiel'), '… Lushen, dont le total est complet, ne le porte pas');
  ok(texte.includes("Ce que l'équipe de l'attaquant lui apporte") && texte.includes("Ce que l'équipe du défenseur lui apporte"), 'ce que chaque équipe apporte');
  ok(texte.includes('Stats') && texte.includes('Sets portés') && texte.includes('Relique'), 'les stats, les sets et la relique de chaque fiche');
  egal(valeurs(ordinateur, 'data-set-fiche'), ['fight', 'determination', 'enhance', 'fight', 'determination', 'enhance', 'shield'],
    'les sets de chaque fiche : les sets d’aura, et Shield pour le défenseur seul');
  egal((texte.match(/0 \/ 3/g) ?? []).length, 2, 'le compteur de sets de chaque fiche : 0 / 3');
  const avecSets = scene(LUSHEN, FLYING_CARDS, XING_ZHE, {
    defenseur: avecSaisie(ficheDeLEspece(String(espece(XING_ZHE).id)), { bonus: { hp: 9000, def: 500 }, setsAura: { fight: 1 }, setsShield: 2 }),
  });
  const texteSets = texteVisible(rendre(vue(avecSets)));
  egal([(texteSets.match(/0 \/ 3/g) ?? []).length, (texteSets.match(/3 \/ 3/g) ?? []).length], [1, 1],
    'un set Fight et deux sets Shield en défense : son compteur dit 3 / 3, celui de l’attaquant 0 / 3');
  // La provenance d'une fiche : celle qu'on lit, et elle seule. La place gardée aux deux autres textes ne se lit pas.
  const provenances = (t: string) => ['Sans équipement', 'Saisie à la main', 'Build importé, modifiable'].map((p) => t.split(p).length - 1);
  egal(provenances(texte), [0, 2, 0], 'deux fiches saisies : chacune dit « Saisie à la main », et rien d’autre');
  const sansEquipement = scene(LUSHEN, FLYING_CARDS, XING_ZHE, { attaquant: ficheDeLEspece(String(espece(LUSHEN).id)) });
  egal(provenances(texteVisible(rendre(vue(sansEquipement)))), [1, 1, 0], 'un attaquant sans équipement le dit, le défenseur reste saisi');
  const importe = scene(LUSHEN, FLYING_CARDS, XING_ZHE, { attaquant: { ...s.etat.attaquant, source: 'box' } });
  egal(provenances(texteVisible(rendre(vue(importe)))), [0, 1, 1], 'un attaquant venu d’un build le dit');
  egal([bouton(ordinateur, 'Importer un build')?.desactive, bouton(ordinateur, 'Équipement connu')?.desactive], [true, true],
    'hors de l’app, sans équipement connu : les deux boutons restent à leur place, désactivés');
  ok(valeurs(ordinateur, 'title').includes("L'app ne connaît aucun équipement de ce monstre : importe un compte, ou saisis ses stats."), '… avec la raison en infobulle');

  titre('Calculateur · rendu — la relique d’une fiche : une propriété et un niveau, rien à recopier');
  // Les crans de niveau des deux fiches, attaquant puis défenseur : six chacun.
  const niveaux = (html: string) => boutons(html).filter((b) => b.title?.startsWith('Relique +'));
  const allumes = (html: string) => niveaux(html).map((b, i) => (b.presse ? `${i < 6 ? 'attaquant' : 'défenseur'} ${b.texte}` : '')).filter(Boolean);
  egal(niveaux(ordinateur).map((b) => b.texte), ['+0', '+3', '+6', '+9', '+12', '+15', '+0', '+3', '+6', '+9', '+12', '+15'],
    'chaque fiche propose les six niveaux où la tranche change');
  ok(niveaux(ordinateur).every((b) => b.desactive && !b.presse), 'sans propriété unique : les niveaux restent à leur place, éteints');
  egal(texte.split('Sans propriété unique, la relique ne compte que par la stat saisie').length - 1, 2, '… et chaque fiche le dit');
  const avecRelique = (attaquant: RelicUnique | undefined, defenseur: RelicUnique | undefined) => rendre(vue(scene(LUSHEN, FLYING_CARDS, XING_ZHE, {
    attaquant: avecSaisie(s.etat.attaquant, { relique: attaquant }),
    defenseur: avecSaisie(s.etat.defenseur, { relique: defenseur }),
  })));
  const plus9 = avecRelique(relicUniqueAuNiveau(1, 9), undefined);
  egal(allumes(plus9), ['attaquant +9'], 'une Conquête · ATQ +9 en attaque : son niveau est allumé, rien chez le défenseur');
  egal(niveaux(plus9).map((b) => b.desactive), [false, false, false, false, false, false, true, true, true, true, true, true],
    'les niveaux de la fiche qui porte une propriété se règlent, ceux de l’autre non');
  ok(lisible(texteVisible(plus9)).includes('DGTS infligés +1% tous les 1 000 pts d\'ATQ au début du combat'), 'la phrase du jeu, avec la tranche du niveau et le pourcentage de la propriété');
  ok(!texteVisible(plus9).includes('Tranche supposée'), 'une tranche lue sur des pièces n’est pas dite supposée');
  const plus15 = avecRelique(undefined, relicUniqueAuNiveau(6, 15));
  egal(allumes(plus15), ['défenseur +15'], 'une Ténacité · PV +15 en défense');
  ok(lisible(texteVisible(plus15)).includes('DGTS reçus -1% tous les 9 000 pts du max des PV au début du combat Tranche supposée : jamais relevée sur une relique.'),
    'HYPOTHÈSE (PV à +15) : l’écran dit que la tranche est supposée');
  const horsEchelle = avecRelique({ type: 1, tranche: 1234, percent: 1 }, undefined);
  egal(allumes(horsEchelle), [], 'une pièce importée hors de l’échelle connue : aucun niveau allumé');
  ok(lisible(texteVisible(horsEchelle)).includes('DGTS infligés +1% tous les 1 234 pts d\'ATQ'), '… et la phrase garde ce que la pièce porte');
  ok(niveaux(horsEchelle).slice(0, 6).every((b) => !b.desactive), '… ses niveaux restent proposés : en choisir un la ramène à l’échelle');

  titre('Calculateur · rendu — la page au téléphone : une fiche à la fois, le résumé du résultat sous les onglets');
  const telephone = auTelephone(() => rendre(vue(s)));
  const texteTel = texteVisible(telephone);
  egal(onglets(telephone).filter((o) => ['Attaquant', 'Défenseur', 'Résultat'].includes(o.texte)).map((o) => [o.texte, o.ouvert]),
    [['Attaquant', true], ['Défenseur', false], ['Résultat', false]], 'trois onglets, la fiche de l’attaquant ouverte');
  egal(valeurs(telephone, 'aria-label').filter((v) => ['Attaquant', 'Défenseur', 'Résultat', 'Détail du résultat'].includes(v)), ['Attaquant'],
    'la fiche de l’attaquant seule');
  ok(texteTel.includes('Coup normal') && texteTel.includes('Coup critique') && !texteTel.includes('Défenseur au combat'), 'le résumé du résultat, sans son détail');
  ok(texteTel.includes('Le coup') && !texteTel.includes('État du défenseur'), 'le coup de l’attaquant, pas l’état du défenseur');
  ok(texteTel.startsWith('Calculateur de dégâts'), 'le titre de la page');

  titre('Calculateur · rendu — les stats d’une fiche : le lead au-dessus, puis Base, Runes, Lead, Invoc., Total');
  // Le bloc des stats de chaque fiche, de son titre à la fin de son tableau.
  const blocsStats = (html: string) => html.split(' data-stats-fiche').slice(1).map((b) => b.slice(0, b.indexOf('</table>')));
  const rangee = (bloc: string, stat: string) =>
    lisible(texteVisible(bloc.match(new RegExp(`<tr\\b[^>]*data-stat-fiche="${stat}"[^>]*>([\\s\\S]*?)</tr>`))?.[1] ?? ABSENTE));
  const menusLead = (html: string, nom = 'Type de leader skill') => [...html.matchAll(new RegExp(`<select\\b[^>]*aria-label="${nom}"[^>]*>([\\s\\S]*?)</select>`, 'g'))]
    .map(([, contenu]) => [...contenu.matchAll(/<option\b[^>]*>([\s\S]*?)<\/option>/g)].map(([, option]) => texteVisible(option)));
  const enTetes = (bloc: string) => [...bloc.matchAll(/<th\b[^>]*data-colonne="[^"]*"[^>]*>([\s\S]*?)<\/th>/g)].map(([, nom]) => texteVisible(nom));
  const champs = (bloc: string) => [...bloc.matchAll(/<input\b[^>]*>/g)].map(([balise]) => `${valeurs(balise, 'aria-label')[0]} = ${valeurs(balise, 'value')[0]}`);
  const phrasesStats = (html: string) => [...html.matchAll(/<p\b[^>]*\sdata-phrase-stats[^>]*>([\s\S]*?)<\/p>/g)].map(([, phrase]) => lisible(texteVisible(phrase)));
  const pas = (bloc: string) => boutons(bloc).filter((b) => b.ariaLabel === 'Augmenter' || b.ariaLabel === 'Diminuer').length;
  const COLONNES = ['Base', 'Runes', 'Lead', 'Invoc.', 'Total'];
  const [statsAttaquant, statsDefenseur] = blocsStats(ordinateur);
  egal(blocsStats(ordinateur).length, 2, 'un bloc de stats par fiche');
  ok([statsAttaquant, statsDefenseur].every((b) => b.includes(' data-lead-fiche') && b.indexOf(' data-lead-fiche') < b.indexOf('<table')),
    'le lead se choisit dans le bloc des stats, au-dessus du tableau');
  egal([menusLead(statsAttaquant), menusLead(statsDefenseur)],
    [[['Aucun', 'PV', 'ATQ', 'DEF', 'VIT', 'Tx critiq.', 'Dgts critiq.']], [['Aucun', 'PV', 'ATQ', 'DEF', 'VIT']]],
    'les leads proposés sont ceux des stats de la fiche : six pour l’attaquant, quatre pour le défenseur');
  egal(menusLead(ordinateur).length, 2, '… et la page n’a pas d’autre choix de lead : il a quitté « Ce que l’équipe apporte »');
  egal([enTetes(statsAttaquant), enTetes(statsDefenseur)], [COLONNES, COLONNES], 'les colonnes de la fenêtre « Dégâts réels » : Base, Runes, Lead, Invoc., Total');
  egal([valeurs(statsAttaquant, 'data-stat-fiche'), valeurs(statsDefenseur, 'data-stat-fiche')], [['hp', 'atk', 'def', 'spd', 'cr', 'cd'], ['hp', 'atk', 'def', 'spd']],
    'six lignes pour l’attaquant, quatre pour le défenseur');
  egal(champs(statsAttaquant),
    ['PV : bonus des runes = 0', 'ATQ : bonus des runes = 1700', 'DEF : bonus des runes = 0', 'VIT : bonus des runes = 60',
      'Tx critiq. : total de la fiche, en % = 85', 'Dgts critiq. : total de la fiche, en % = 170'],
    'un champ par ligne, et un seul : le « + » des runes, ou le total pour Tx critiq. et Dgts critiq. ; la base se lit, elle ne se saisit pas');
  egal(['hp', 'atk', 'def', 'spd', 'cr', 'cd'].map((stat) => rangee(statsAttaquant, stat)),
    ['PV 9 225 — +1 845 11 070', 'ATQ 900 — +369 2 969', 'DEF 461 — +92 554', 'VIT 103 — +15 179', 'Tx critiq. % — — 85 %', 'Dgts critiq. % — +25 % 195 %'],
    'Lushen sans lead : sa base, la part des compétences d’invocateur et le total au début du combat ; les runes sont dans leur champ (le « % » seul est celui du champ)');
  egal(['hp', 'def'].map((stat) => rangee(statsDefenseur, stat)), ['PV 11 700 — +2 340 23 040', 'DEF 659 — +132 1 291'], 'Xing Zhe : ses PV et sa DEF au début du combat');
  egal(phrasesStats(ordinateur), [
    "Total au début du combat : le lead et les compétences d'invocateur (Contenu normal : +20 % PV, +20 % DEF, +41 % ATQ (élément compris), +15 % VIT, +25 % Dgts critiq.) portent sur la base, sets d'aura compris. Les buffs, les passifs et la relique s'ajoutent ensuite.",
    "Total au début du combat : le lead et les compétences d'invocateur (Contenu normal : +20 % PV, +20 % DEF, +41 % ATQ (élément compris), +15 % VIT) portent sur la base, sets d'aura compris. Les buffs, les passifs et la relique s'ajoutent ensuite.",
  ], 'sous chaque tableau, ce que le total compte : les Dgts critiq. pour l’attaquant seul');
  // Un lead et le contenu de guilde : les parts changent de colonne, et le total avec elles.
  const avecLeads = rendre(vue(scene(LUSHEN, FLYING_CARDS, XING_ZHE, {
    reglageAttaquant: { ...DEFAULT_DAMAGE_SETUP, skillCom2usId: FLYING_CARDS, summonerSkills: 'guilde', leaderSkill: { stat: 'Attack Power', pct: 33 } },
    reglageDefenseur: { ...DEFAULT_DAMAGE_SETUP, summonerSkills: 'guilde', leaderSkill: { stat: 'HP', pct: 44 } },
  })));
  const [leadAttaquant, leadDefenseur] = blocsStats(avecLeads);
  egal([selecteur(leadAttaquant, 'Type de leader skill').choisie, selecteur(leadAttaquant, 'Valeur du leader skill').choisie,
    selecteur(leadDefenseur, 'Type de leader skill').choisie, selecteur(leadDefenseur, 'Valeur du leader skill').choisie].map((v) => v && lisible(v)),
  ['ATQ', '33 %', 'PV', '44 %'], 'chaque fiche montre son lead : ATQ 33 % en attaque, PV 44 % en défense');
  egal(['hp', 'atk', 'cd'].map((stat) => rangee(leadAttaquant, stat)), ['PV 9 225 — +3 690 12 915', 'ATQ 900 +297 +549 3 446', 'Dgts critiq. % — +50 % 220 %'],
    'lead ATQ 33 % en contenu de guilde : 297 dans la colonne Lead de l’ATQ seule, les parts de guilde dans la colonne Invoc.');
  egal(rangee(leadDefenseur, 'hp'), 'PV 11 700 +5 148 +4 680 30 528', 'lead PV 44 % du défenseur : sa part et son total');
  ok(phrasesStats(avecLeads)[0].includes('(Contenu de guilde : +40 % PV, +40 % DEF, +61 % ATQ (élément compris), +15 % VIT, +50 % Dgts critiq.)'),
    '… et la phrase dit le contenu de guilde');
  // Un lead posé avant que la liste ne se réduise (un état gardé) : il reste lisible, sans ligne où compter.
  const [, ancienLead] = blocsStats(rendre(vue(scene(LUSHEN, FLYING_CARDS, XING_ZHE, {
    reglageDefenseur: { ...DEFAULT_DAMAGE_SETUP, leaderSkill: { stat: 'Critical Rate', pct: 24 } },
  }))));
  egal([menusLead(ancienLead), selecteur(ancienLead, 'Type de leader skill').choisie], [[['Aucun', 'PV', 'ATQ', 'DEF', 'VIT', 'Tx critiq.']], 'Tx critiq.'],
    'un lead Tx critiq. déjà posé sur le défenseur reste dans son menu, après les quatre proposés');
  egal(['hp', 'atk', 'def', 'spd'].map((stat) => rangee(ancienLead, stat)), ['hp', 'atk', 'def', 'spd'].map((stat) => rangee(statsDefenseur, stat)),
    '… et ne change aucune de ses lignes');
  // Le format : mêmes colonnes ; les boutons − et + cèdent leur largeur aux nombres quand la fiche est étroite.
  const [statsTel] = blocsStats(telephone);
  egal([blocsStats(telephone).length, menusLead(statsTel).length, enTetes(statsTel), champs(statsTel)], [1, 1, COLONNES, champs(statsAttaquant)],
    'au téléphone, la fiche ouverte seule : le même lead, les mêmes colonnes, les mêmes champs');
  // ⚠️ La largeur est fixée ici : `ordinateur`, rendu sans fenêtre, hérite de celle qu'un test précédent a pu laisser.
  const large = blocsStats(aLOrdinateur(1920, () => rendre(vue(s))));
  const etroite = blocsStats(aLOrdinateur(1280, () => rendre(vue(s))));
  egal([large.length, pas(large[0]), etroite.length, pas(etroite[0]), pas(statsTel)], [2, 12, 2, 0, 0],
    'dans une fenêtre large, chaque champ a ses boutons − et + ; sous 1 536 px (deux fiches côte à côte) comme au téléphone, le champ seul');

  titre('Calculateur · rendu — la page sans monstre');
  const vide: Scene = { ...s, etat: ETAT_CALCULATEUR_INITIAL, calcul: { pret: false, manque: 'attaquant' } };
  const pageVide = rendre(
    <CalculateurVue etat={ETAT_CALCULATEUR_INITIAL} setEtat={() => {}} monstres={MONSTRES} monstreParId={PAR_ID} attaquant={null} defenseur={null}
      ctx={null} sourcesImport={[]} />
  );
  const texteVide = texteVisible(pageVide);
  ok(texteVide.includes('Aucun attaquant choisi') && texteVide.includes('Aucun défenseur choisi'), 'les deux fiches disent qu’aucun monstre n’est choisi');
  ok(texteVide.includes('Choisis un attaquant pour lancer le calcul.'), 'le résultat dit ce qui manque');
  ok(texteVide.includes('Choisis un monstre : ses stats de base se remplissent'), 'chaque fiche dit par où commencer');
  egal(valeurs(pageVide, 'aria-label').filter((v) => v === "Choisir l'attaquant…" || v === 'Choisir le défenseur…').length, 2, 'une recherche de monstre par fiche');
  ok(!vide.calcul.pret, 'précondition : rien à calculer');

  titre('Calculateur · rendu — la page en anglais, aux deux formats');
  setChoixLangue('en');
  try {
    const anglais = rendre(vue(s));
    const texteEn = texteVisible(anglais);
    ok(texteEn.startsWith('Damage Calculator One monster hits, another takes it'), 'le titre et la phrase');
    egal(valeurs(anglais, 'aria-label').filter((v) => ['Attacker', 'Defender', 'Result', 'Result detail'].includes(v)), ['Result', 'Result detail', 'Attacker', 'Defender'],
      'le résultat, son détail, puis les deux fiches');
    ok(texteEn.includes('Lushen, Flying Cards, on Xing Zhe'), 'qui frappe qui');
    const [statsEn, statsDefEn] = blocsStats(anglais);
    egal([enTetes(statsEn), menusLead(statsEn, 'Leader skill type'), menusLead(statsDefEn, 'Leader skill type')],
      [['Base', 'Runes', 'Lead', 'Summ.', 'Total'], [['None', 'HP', 'ATK', 'DEF', 'SPD', 'CRI Rate', 'CRI Dmg']], [['None', 'HP', 'ATK', 'DEF', 'SPD']]],
      'les colonnes et les leads des stats, dans les mots du jeu');
    egal(champs(statsEn).filter((c) => !c.includes(': rune bonus = ')), ['CRI Rate: sheet total, in % = 85', 'CRI Dmg: sheet total, in % = 170'],
      'les champs : quatre « rune bonus », et les deux totaux');
    egal([rangee(statsEn, 'atk'), rangee(statsEn, 'cd')], ['ATK 900 — +369 2,969', 'CRI Dmg % — +25% 195%'], 'les lignes : nombres et pourcentages à l’anglaise');
    ok(phrasesStats(anglais)[0].startsWith('Total at the start of the battle: the leader skill and the summoner skills (Normal content: +20% HP, +20% DEF, +41% ATK (element included), +15% SPD, +25% CRI Dmg)'),
      'la phrase sous le tableau');
    const telEn = auTelephone(() => rendre(vue(s)));
    egal(onglets(telEn).filter((o) => ['Attacker', 'Defender', 'Result'].includes(o.texte)).map((o) => o.texte), ['Attacker', 'Defender', 'Result'], 'les trois onglets du téléphone');
  } finally {
    setChoixLangue('auto');
  }
}
