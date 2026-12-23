// Tests de rendu — Ressources (Bestiaire, Mécaniques, Nouveautés), Paramètres
// et « Bientôt disponible ». Principe dans tests/rendu/outils-rendu.tsx : on
// vérifie que chaque fonctionnalité et chaque information sont présentes,
// jamais l'apparence : un changement de style doit les laisser verts sans
// qu'une assertion change.
//
// ⚠️ Aucun chiffre qui bouge avec les données : le nombre de monstres suit
// `monsters.json`, les versions suivent `data/releases.ts`. Les attendus en
// sont DÉDUITS, pas recopiés.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Trophy } from 'lucide-react';
import BestiaryPage, { TUILES_PAR_PAGE } from '../../src/pages/BestiaryPage';
import MechanicsPage from '../../src/pages/MechanicsPage';
import ReleasesPage from '../../src/pages/ReleasesPage';
import SettingsPage from '../../src/pages/SettingsPage';
import ComingSoon from '../../src/pages/ComingSoon';
import { libelleVersion } from '../../src/data/journal';
import { RELEASES } from '../../src/data/releases';
import { autreForme, filtrerFormesBestiaire, sansDoublonDeCollab, sansDoublonDeTransformation } from '../../src/lib/monsterForms';
import MonsterDetailDialog from '../../src/components/MonsterDetailDialog';
import { BoutonFiltresAvances, PanneauFiltresAvances, type EtatIndex } from '../../src/components/FiltresAvances';
import { FILTRES_AVANCES_VIDES, type FiltresAvances } from '../../src/lib/filtresBestiaire';
import type { IndexCompetences } from '../../src/lib/indexCompetences';
import { fr } from '../../src/i18n/fr';
import type { Monster } from '../../src/types';
import { egal, faussLocalStorage, monstersJson, ok, titre } from '../outils';
import { auTelephone, boutons, fichesOuvertes, onglets, rendre, texteVisible, valeurs } from './outils-rendu';

const MONSTRES = monstersJson() as Monster[];
const rien = () => {};
// Les tests se lancent depuis la racine du dépôt (`tests/run.mjs`).
const racine = process.cwd();

const rendreBestiaire = () => {
  faussLocalStorage({});
  return rendre(<BestiaryPage monsters={MONSTRES} loadState="live" menuOuvert={false} onFermerMenu={rien} />);
};
// La page est rangée en sections : « Général » (apparence, calculs) et
// « Données » (le compte, sa conservation, la session, la suppression).
const rendreParametres = (compte: string | null, section: 'general' | 'donnees') => {
  faussLocalStorage({});
  return rendre(
    <SettingsPage onClearData={rien} onSauvegarderSession={rien} onKeepAccount={rien} onImport={rien} accountExportedAt={null} accountName={compte} section={section} />,
  );
};

export function testRenduBestiaire() {
  titre('rendu · Bestiaire');
  const html = rendreBestiaire();
  const t = texteVisible(html);
  const b = boutons(html);
  ok(valeurs(html, 'placeholder').includes('Rechercher un monstre par nom…'), 'la recherche par nom');
  // ⚠️ « contient » au lieu de « commence par » — l'en-tête
  // « Bestiaire » précède désormais les filtres ; leur suite, tri compris, ne
  // change pas.
  ok(t.includes('Élément Feu Eau Vent Lumière Ténèbres Autre Étoiles 1★ 2★ 3★ 4★ 5★ 6★ Paramètres avancés Tri interne'), 'les filtres : élément, étoiles, paramètres avancés, tri');
  ok(!t.includes('Jouables uniquement'), 'les formes ne sont plus dans la barre : dans les paramètres avancés');
  // Les filtres avancés : un bouton qui déroule son panneau, fermé par défaut.
  ok(/<button[^>]*aria-expanded="false"[^>]*>(?:(?!<\/button>)[\s\S])*Paramètres avancés/.test(html), '« Paramètres avancés » : un bouton qui se déroule, fermé par défaut');
  ok(!t.includes('Stats de base'), 'le panneau fermé ne s’affiche pas');
  for (const f of ['Feu', 'Eau', 'Vent', 'Lumière', 'Ténèbres', 'Autre', '1★', '2★', '3★', '4★', '5★', '6★'])
    ok(b.some((x) => x.texte === f), `filtre « ${f} »`);
  ok(t.includes('Tri interne Étoiles ↓ puis nom Étoiles ↑ puis nom Nom (A→Z)'), 'les trois tris');
  // Le total de référence, dédupliqué comme l'écran le fait ; le compte
  // affiché, après les deux filtres de formes cochés par défaut, panneau fermé.
  const base = sansDoublonDeCollab(sansDoublonDeTransformation(MONSTRES));
  const total = base.length;
  const retenus = filtrerFormesBestiaire(base, { jouablesSeulement: true, eveilleesSeulement: true });
  const affiches = retenus.length;
  ok(affiches < total, 'témoin : les filtres de formes écartent des monstres');
  egal(TUILES_PAR_PAGE, 240, '240 tuiles par page');
  const pages = Math.ceil(affiches / TUILES_PAR_PAGE);
  ok(t.includes(`${affiches} monstres sur ${total} / ${pages}`), 'le compte filtré sur le total, puis la pagination');
  egal(b.filter((x) => x.ariaLabel === 'Page suivante').length, 2, 'pagination en haut et en bas');
  ok(b.some((x) => x.ariaLabel === 'Page précédente' && x.desactive), 'pas de page précédente sur la première');
  ok(valeurs(html, 'aria-label').includes('Aller à la page'), 'saisie directe du numéro de page');
  // Feu ouvre la liste : la première page en porte au plus une page pleine.
  const feu = Math.min(retenus.filter((m) => m.element === 'fire').length, TUILES_PAR_PAGE);
  ok(t.includes(`Feu ${feu} monstres`), 'la première page groupe par élément, avec son compte');
  // La tuile n'a que son portrait : le nom est dans son étiquette.
  const fiches = fichesOuvertes(html);
  egal(fiches.length, Math.min(affiches, TUILES_PAR_PAGE), 'une page : 240 tuiles');
  ok(fiches.includes('Bellenus'), 'chaque tuile ouvre la fiche du monstre');
  ok(fiches.includes('Aragorn, Night Fang'), 'une tuile de collaboration porte ses deux noms');
}

// Les cases à cocher (`src/ui/Case.tsx`) : leur texte, leur état, leur icône.
function cases(html: string) {
  return [...html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/g)].map(([, contenu]) => {
    const input = /<input\b[^>]*type="checkbox"[^>]*>/.exec(contenu)?.[0] ?? '';
    return {
      texte: texteVisible(contenu),
      coche: /\schecked=""/.test(input),
      desactive: /\sdisabled=""/.test(input),
      icone: /<img\b[^>]*src="([^"]*)"/.exec(contenu)?.[1] ?? null,
    };
  });
}

// Le panneau des filtres avancés : chaque famille, les libellés du jeu, l'état
// de l'index, et les deux mises en page.
export function testRenduFiltresAvances() {
  titre('rendu · Bestiaire — les filtres avancés');
  const index = JSON.parse(readFileSync(resolve(racine, 'public/data/competences-index.json'), 'utf8')) as IndexCompetences;
  const panneau = (filtres: FiltresAvances, etat: EtatIndex, disposition: 'bureau' | 'telephone' = 'bureau') =>
    rendre(<PanneauFiltresAvances id="p" filtres={filtres} onChange={rien} index={etat === 'pret' ? index : null} etatIndex={etat} disposition={disposition} />);

  const html = panneau({ ...FILTRES_AVANCES_VIDES, leadStats: ['Attack Speed'], effets: ['Stun'], zone: true, stats: { spd: { min: 100, max: null } } }, 'pret');
  const t = texteVisible(html);
  const b = boutons(html);
  ok(t.startsWith('Formes Jouables uniquement Formes éveillées Lead PV ATQ DEF VIT Tx critiq. Dgts critiq. RES Précision Général Élément Arène Guilde Donjon'), 'les formes, puis le lead : stats et zones, libellés du jeu');
  ok(b.some((x) => x.texte === 'VIT' && x.presse === true) && b.some((x) => x.texte === 'ATQ' && x.presse === false), 'le lead VIT coché, les autres non');
  ok(/<button[^>]*aria-pressed="true"[^>]*><img src="[^"]*leader-skills\/leader_skill_Attack_Speed\.png"/.test(html), 'le lead VIT : son icône de leader skill');
  egal([...html.matchAll(/leader-skills\/leader_skill_/g)].length, 8, 'une icône de lead par stat');
  ok(t.includes('Stats de base PV') && t.includes('Précision'), 'les stats de base');
  const libelles = valeurs(html, 'aria-label');
  for (const l of ['VIT minimum', 'VIT maximum', 'PV minimum', 'Précision maximum']) ok(libelles.includes(l), `champ « ${l} »`);
  ok(t.includes('Effets des compétences Tous Au moins un'), 'les effets : la logique ET / OU');
  for (const famille of ['Effets bénéfiques', 'Effets néfastes', 'Autres effets']) ok(libelles.includes(famille), `les « ${famille} », en encart`);
  // Comme en jeu : une case par effet, son icône, son nom.
  const c = cases(html);
  egal(c.filter((x) => x.icone?.includes('/buffs/')).length, index.effets.filter((e) => e.icone).length, 'une icône par effet qui en a une');
  egal(c.filter((x) => x.texte).length, index.effets.length + 5, 'une case par effet, plus les deux formes et les trois détails');
  for (const f of ['Jouables uniquement', 'Formes éveillées'])
    ok(c.some((x) => x.texte === f && x.coche && !x.desactive), `« ${f} » : une case, cochée par défaut`);
  ok(c.some((x) => x.texte === 'Étourdi' && x.coche && x.icone?.endsWith('debuff_stun.png')), 'Étourdissement coché : son icône, sous son nom du jeu (Stun → Étourdi)');
  ok(c.some((x) => x.texte === 'Gelé' && !x.coche), 'les autres effets décochés');
  egal(c.filter((x) => x.texte === 'Marque').map((x) => x.icone?.split('/').pop()), ['debuff_brand.png', 'debuff_mark.png'], 'deux « Marque » (Brand, Mark), distinguées par leur icône');
  // Les dégâts proportionnels : chaque grandeur de l'index, sous son libellé,
  // soi-même et la cible distingués.
  const proportions = index.proportions.map((k) => (fr.bestiaire.avances.proportions as Record<string, string>)[k] ?? `(sans libellé : ${k})`);
  ok(t.includes(`Détails des compétences Dégâts proportionnels ${proportions.join(' ')} Attaque de zone Compétence passive Effet sur coup critique`), 'les détails des compétences : dégâts proportionnels, puis zone, passif, critique');
  for (const p of ['ATQ', 'PV max (soi-même)', 'PV max (cible)', '% de PV restants (cible)', 'VIT comparée à la cible']) ok(proportions.includes(p), `dégâts proportionnels : « ${p} »`);
  ok(c.some((x) => x.texte === 'Attaque de zone' && x.coche && !x.desactive), 'attaque de zone cochée, disponible');
  ok(b.some((x) => x.texte === 'Réinitialiser' && !x.desactive), '« Réinitialiser » actif quand un filtre l’est');
  ok(!t.includes('Chargement des compétences'), 'index prêt : aucun message de chargement');

  const vide = panneau(FILTRES_AVANCES_VIDES, 'pret');
  ok(boutons(vide).some((x) => x.texte === 'Réinitialiser' && x.desactive), '« Réinitialiser » désactivé sans filtre, mais affiché');
  const toutesFormes = panneau({ ...FILTRES_AVANCES_VIDES, jouablesSeulement: false }, 'pret');
  ok(cases(toutesFormes).some((x) => x.texte === 'Jouables uniquement' && !x.coche), 'une forme décochée');
  ok(boutons(toutesFormes).some((x) => x.texte === 'Réinitialiser' && !x.desactive), '… « Réinitialiser » la recoche');

  const attente = panneau(FILTRES_AVANCES_VIDES, 'chargement');
  ok(texteVisible(attente).includes('Chargement des compétences…'), 'index en chargement : dit');
  ok(cases(attente).some((x) => x.texte === 'Attaque de zone' && x.desactive), '… et les filtres de compétences attendent, désactivés');
  ok(boutons(attente).some((x) => x.texte === 'VIT' && !x.desactive), '… le lead reste utilisable');
  ok(texteVisible(panneau(FILTRES_AVANCES_VIDES, 'indisponible')).includes('Les compétences n’ont pas pu être chargées'), 'index indisponible : dit');

  const tel = panneau(FILTRES_AVANCES_VIDES, 'pret', 'telephone');
  ok(texteVisible(tel).startsWith('Formes Jouables uniquement Formes éveillées Lead PV ATQ'), 'au téléphone : les mêmes filtres');
  ok(tel !== vide, 'au téléphone : sa propre mise en page');

  const bouton = (filtres: FiltresAvances) => boutons(rendre(<BoutonFiltresAvances filtres={filtres} ouvert={false} onBascule={rien} controle="p" />))[0];
  egal(bouton(FILTRES_AVANCES_VIDES).texte, 'Paramètres avancés', 'le bouton, sans filtre');
  egal(bouton({ ...FILTRES_AVANCES_VIDES, effets: ['Stun', 'Freeze'], passif: true }).texte, 'Paramètres avancés (3)', 'le bouton compte les choix actifs');
  egal(bouton({ ...FILTRES_AVANCES_VIDES, eveilleesSeulement: false }).texte, 'Paramètres avancés (1)', 'le bouton compte une forme décochée : la liste s’écarte du défaut');
}

// La fiche d'un monstre TRANSFORMABLE : ses deux formes en onglets, avec
// l'autre forme trouvée comme l'app la trouve (`autreForme`, bestiaire
// complet). Un monstre sans autre forme n'a pas d'onglets.
export function testRenduFicheFormes() {
  titre('rendu · fiche d’un monstre — les formes en onglets');
  const bellenus = MONSTRES.find((m) => m.name === 'Bellenus' && autreForme(m, MONSTRES));
  ok(!!bellenus, 'témoin : Bellenus a une seconde forme dans le bestiaire');
  if (!bellenus) return;
  const html = auTelephone(() =>
    rendre(<MonsterDetailDialog monster={bellenus} autre={autreForme(bellenus, MONSTRES)} onClose={rien} />)
  );
  const formes = onglets(html);
  egal(formes.map((o) => o.texte), ['Forme de base', 'Forme transformée'], 'deux vrais onglets (`Onglets`) : base, puis transformée');
  egal(formes.filter((o) => o.ouvert).map((o) => o.texte), ['Forme de base'], 'la forme de base ouverte à l’ouverture');
  ok(formes[1].title === 'Compétences de la forme transformée', 'chaque onglet dit ce qu’il montre');
  ok(/role="tablist"[^>]*aria-label="Forme du monstre"|aria-label="Forme du monstre"[^>]*role="tablist"/.test(html), 'la rangée est nommée');

  const simple = MONSTRES.find((m) => m.name === 'Lushen' && !autreForme(m, MONSTRES))!;
  egal(onglets(auTelephone(() => rendre(<MonsterDetailDialog monster={simple} autre={null} onClose={rien} />))).length, 0, 'sans autre forme : aucun onglet');
}

export function testRenduMecaniques() {
  titre('rendu · Mécaniques');
  const html = rendre(<MechanicsPage />);
  const t = texteVisible(html);
  const b = boutons(html);
  ok(t.startsWith('Mécaniques du jeu Les formules qui régissent Summoners War'), 'le titre et l\'introduction');
  ok(t.includes('Ce sont des modèles communautaires (prédictifs, pas le code du jeu) — très précis mais indicatifs.'), 'la réserve sur les modèles');
  const sommaire = ['Vitesse de combat', 'Barre d’action & ordre de tour', 'Équation finale des dégâts', 'Facteur de défense', 'Coups critiques', 'Variance', 'Cas particuliers'];
  egal(b.map((x) => x.texte), sommaire, 'le sommaire, une entrée cliquable par section');
  for (const f of [
    'Vitesse = ⌈ Base × (1 + Σ%vitesse) + Σvitesse_plate ⌉ × Slow × BuffVit',
    'ΔATB par tick = Vitesse_combat × 7 / 100',
    'Dégâts = ( Mult × Crit × DMG% × FacteurDéf × Variance + Additionnel ) × Réductions',
    'FacteurDéf = 1000 / (1142 + 3.572 × DEF)',
    'Mise à l’échelle sur stats : ±2.8 % → [0.972 , 1.028]',
  ]) ok(t.includes(f), `formule « ${f.slice(0, 40)}… »`);
  ok(t.includes('Les 7 % valent partout, sauf en raid (4,5 %) et en RTA (1,5 %).'), 'la taille du tick et ses deux exceptions');
  ok(t.endsWith('Ces effets ne sont pas modélisés dans SW Blacksmith (qui se concentre sur la vitesse, les ticks et les runes).'), 'ce qui n\'est pas modélisé');
}

export function testRenduNouveautes() {
  titre('rendu · Nouveautés');
  const html = rendre(<ReleasesPage />);
  const t = texteVisible(html);
  const liens = valeurs(html, 'href');
  ok(t.startsWith('Nouveautés Ce qui a changé à chaque version de SW Blacksmith. La version en cours est rappelée en bas de chaque page. Voir les releases sur GitHub'), 'le titre, l\'introduction, le lien GitHub');
  ok(liens.includes('https://github.com/tototriou/sw-forge/releases'), 'le lien vers toutes les releases');
  for (const r of RELEASES) ok(t.includes(`${libelleVersion(r.version, 'En préparation')}`) && t.includes(r.title), `version ${libelleVersion(r.version, 'En préparation')} : numéro et titre`);
  const enTete = RELEASES[0];
  if (enTete.version === null) ok(t.includes('En préparation Pas encore publiée'), 'la version en préparation, dite non publiée');
  else ok(t.includes('Version actuelle'), 'la version en tête, dite actuelle');
  const taguees = RELEASES.filter((r) => r.tag !== false && r.version !== null);
  egal(valeurs(html, 'title').filter((x) => x.startsWith('Release v')).length, taguees.length, 'un lien GitHub par version taguée, et seulement celles-là');
  ok(t.includes('Nouveau') && t.includes('Correction'), 'la nature de chaque changement');
}

export function testRenduParametres() {
  titre('rendu · Paramètres');
  const vide = rendreParametres(null, 'general');
  const donnees = rendreParametres(null, 'donnees');
  const avec = rendreParametres('Tototriou', 'donnees');
  const t = texteVisible(vide);
  const td = texteVisible(donnees);
  const b = boutons(vide);
  const bd = boutons(donnees);
  ok(t.includes('Ces réglages valent pour toute l\'application et restent sur cet appareil.'), 'l\'introduction');
  ok(td.includes('Compte Aucun compte chargé Importer un JSON'), 'Données, sans compte : « Aucun compte chargé », et l\'import');
  ok(texteVisible(avec).includes('Compte chargé Tototriou Importer un JSON'), 'Données, avec un compte : son nom');
  ok(bd.some((x) => x.texte === 'Importer un JSON' && x.title === 'Importer un export de compte SWEX (traité localement, rien n\'est envoyé)'), '« Importer un JSON », et ce qu\'il devient');
  ok(!t.includes('Importer un JSON') && !t.includes('Tout supprimer'), 'Général : ni l\'import ni la suppression, qui vivent dans Données');
  for (const [texte, info, presse] of [
    ['Auto', 'Suit le thème de ton navigateur', true],
    // « Clair » ne nomme plus un thème : il y en a deux, et le réglage
    // « Thème clair » dit lequel.
    ['Clair', 'Cendre ou Atelier — fond clair', false],
    ['Sombre', 'Forge — fond profond, accent braise', false],
    ['Cendre', 'Pierre claire, encre charbon', true],
    ['Atelier', 'Papier chaud, encre chaude', false],
    ['Efficience', 'Efficience communautaire (principale incluse, /2,8)', true],
    ['Score SW', 'Score affiché dans le jeu (stats secondaires uniquement)', false],
  ] as const) ok(b.some((x) => x.texte === texte && x.title === info && x.presse === presse), `« ${texte} », ce qu'il fait, son état`);
  const aria = valeurs(vide, 'aria-label');
  for (const i of ['Afficher le total au-delà de 100 % pour Taux Crit, RES et Précision', 'Toujours ajouter en face mon monstre le plus rapide'])
    ok(aria.includes(i), `Général : interrupteur « ${i} »`);
  ok(valeurs(donnees, 'aria-label').includes('Garder mes données sur cet appareil'), 'Données : interrupteur « Garder mes données sur cet appareil »');
  ok(t.indexOf('Thème clair') > t.indexOf('Thème') && t.indexOf('Thème clair') < t.indexOf('Score'), '« Thème clair » suit « Thème »');
  for (const intitule of ['Thème', 'Thème clair', 'Score', 'Overcap Taux Crit/RES/Précision', 'Adversaire de référence (speed tuning)'])
    ok(t.includes(intitule), `Général : réglage « ${intitule} »`);
  for (const intitule of ['Garder mes données', 'Mes données'])
    ok(td.includes(intitule), `Données : réglage « ${intitule} »`);
  ok(t.includes('Ces trois stats sont plafonnées à 100 % dans le jeu.') && t.includes('Sans ce réglage, il n\'est posé que si personne n\'est en face.') && td.includes('à éviter sur un ordinateur partagé.'), 'chaque réglage expliqué');
  ok(bd.some((x) => x.texte === 'Tout supprimer' && x.title === 'Efface la prépa RTA, les équipes de siège, les recommandations, les monstres perso et le compte importé'), '« Tout supprimer », et ce qu\'il efface');
  ok(bd.some((x) => x.texte === 'Sauvegarder' && x.title === 'Sauvegarder la session dans un fichier'), 'Session : « Sauvegarder », et ce qu\'il fait');
  ok(td.includes('Session') && td.includes('Tout l’état de l’app dans un fichier, enregistré où tu veux : le compte, ton travail, les réglages et l’état des outils.'), 'Session : son intitulé et son texte d\'aide');
  faussLocalStorage({});
  const sansAction = boutons(rendre(<SettingsPage onClearData={rien} onKeepAccount={rien} onImport={rien} accountExportedAt={null} accountName={null} section="donnees" />));
  ok(!sansAction.some((x) => x.texte === 'Sauvegarder'), 'Session : absente sans action de sauvegarde fournie');
}

export function testRenduBientot() {
  titre('rendu · Bientôt disponible');
  egal(texteVisible(rendre(<ComingSoon title="Arène" icon={Trophy} />)), 'Bientôt disponible Cet outil est en cours de construction.', 'le message d\'attente');
  const t = texteVisible(rendre(<ComingSoon title="Arène" icon={Trophy} description="Préparation des équipes d'arène classique (offense et défense)." />));
  egal(t, "Bientôt disponible Préparation des équipes d'arène classique (offense et défense).", 'une description dit ce qui est à venir, à la place du message générique');
}
