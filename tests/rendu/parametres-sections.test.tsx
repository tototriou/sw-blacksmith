// Tests de rendu — la page Paramètres rangée en sections
// (docs/02-app/transverse/feat-navigation/compte-et-parametres.md) : à la
// souris, un sommaire à gauche ; au doigt, la liste des sections puis la
// section ouverte avec un retour. La bascule est en classes `lg:`, donc les
// deux mises en page sont dans le même HTML : on y lit leurs classes.

import SettingsPage from '../../src/pages/SettingsPage';
import { ListeSalons } from '../../src/components/parametres/ParametresDiscord';
import { reunirSalons, PREFERENCES_VIDES } from '../../src/lib/salonsDiscord';
import { hashSectionParametres, sectionAuBureau, sectionParametresValide, SECTIONS_PARAMETRES } from '../../src/lib/sectionsParametres';
import { egal, ok, titre } from '../outils';
import { rendreApp } from './app.test';
import { rendre, texteVisible, valeurs } from './outils-rendu';

const rien = () => {};

// Le bloc (balise ouvrante comprise) qui porte l'attribut `data-…` donné.
function balise(html: string, attribut: string): string | undefined {
  return html.match(new RegExp(`<[a-z]+[^>]*\\s${attribut}(?:=[^>]*)?>`))?.[0];
}

// Le contenu d'un `<nav>` repéré par son attribut.
function nav(html: string, attribut: string): string {
  const debut = html.search(new RegExp(`<nav[^>]*\\s${attribut}`));
  return debut < 0 ? '' : html.slice(debut, html.indexOf('</nav>', debut) + 6);
}

export function testParametresSections() {
  titre('Paramètres — les sections et leur adresse');
  egal([...SECTIONS_PARAMETRES], ['general', 'donnees', 'discord'], 'trois sections, les mêmes sur le site et au bureau');
  egal(sectionParametresValide('application'), 'general', 'l’ancienne section Application : Général, qui porte son bloc');
  egal(sectionParametresValide('inconnue'), 'general', 'une section inconnue : Général');
  egal(hashSectionParametres('general'), '#/parametres/general', '« Général » garde son nom dans l’adresse : au téléphone, #/parametres est la liste');
  egal(sectionAuBureau(null), 'general', 'à la souris, sans section : Général');
  egal(sectionAuBureau('discord'), 'discord', 'à la souris, la section de l’adresse');
}

export function testRenduParametresSections() {
  titre('rendu · Paramètres — sans section : le sommaire (souris) et la liste (doigt)');
  const sans = rendre(<SettingsPage onImport={rien} accountName="Testeur" />);
  const sommaire = nav(sans, 'data-sommaire-parametres');
  egal(valeurs(sommaire, 'href'), ['#/parametres/general', '#/parametres/donnees', '#/parametres/discord'], 'sommaire : une destination par section');
  ok(/aria-current="page"[^>]*href="#\/parametres\/general"|href="#\/parametres\/general"[^>]*aria-current="page"/.test(sommaire), 'sommaire : Général marqué ouvert');
  ok(/class="hidden [^"]*lg:flex/.test(balise(sans, 'data-sommaire-parametres') ?? ''), 'sommaire : à la souris seulement');
  ok(sans.includes('lg:grid-cols-[minmax(200px,1fr)_minmax(0,620px)_minmax(0,1fr)]') && /lg:justify-self-end/.test(balise(sans, 'data-sommaire-parametres') ?? ''),
    'à la souris : la colonne centrée entre deux pistes égales, le sommaire calé à sa gauche');
  const liste = nav(sans, 'data-liste-parametres');
  ok(/lg:hidden/.test(balise(sans, 'data-liste-parametres') ?? ''), 'liste : au doigt seulement');
  egal(valeurs(liste, 'href'), ['#/parametres/general', '#/parametres/donnees', '#/parametres/discord'], 'liste : une ligne par section');
  const texteListe = texteVisible(liste);
  ok(texteListe.includes('Langue, thème, score, overcap'), 'liste : ce que contient Général');
  ok(texteListe.includes('Testeur · données'), 'liste : le compte chargé, sous Compte et données');
  ok(texteListe.includes('0 favori · 0 masqué'), 'liste : favoris et masqués, sous Discord');
  const section = balise(sans, 'data-section-parametres') ?? '';
  ok(section.includes('data-section-parametres="general"') && /class="hidden lg:block"/.test(section), 'la section Général, à la souris seulement');
  ok(!sans.includes('href="#/parametres"'), 'pas de retour : on est déjà sur la liste');

  titre('rendu · Paramètres — une section choisie');
  const donnees = rendre(<SettingsPage onImport={rien} section="donnees" accountName="Testeur" />);
  ok(!donnees.includes('data-liste-parametres'), 'plus de liste');
  ok(/<a[^>]*href="#\/parametres"[^>]*>/.test(donnees), 'au doigt, le retour à la liste');
  ok(/aria-current="page"[^>]*href="#\/parametres\/donnees"|href="#\/parametres\/donnees"[^>]*aria-current="page"/.test(nav(donnees, 'data-sommaire-parametres')), 'sommaire : Compte et données marqué ouvert');
  ok(texteVisible(donnees).includes('Garder mes données'), 'la section : ses réglages');
  ok(!texteVisible(donnees).includes('Overcap'), 'et seulement les siens');
  const discord = rendre(<SettingsPage onImport={rien} section="discord" />);
  ok(!discord.includes('data-parametres-discord'), 'Discord sans les recommandations : rien n’est monté');
  ok(!rendre(<SettingsPage onImport={rien} />).includes('data-parametres-discord'), 'sans section, Discord n’est jamais monté');

  titre('rendu · Paramètres › Discord — un interrupteur par serveur, les salons par catégorie');
  const serveurs = reunirSalons([{
    id: 'G', nom: 'Ma guilde', icone: null,
    salons: [{ id: 'general', nom: 'general', categorie: null }, { id: 'siege', nom: 'blacksmith-siege', categorie: 'Guerre de guilde', categorieId: 'gg' }],
  }], []);
  const salons = rendre(<ListeSalons serveurs={serveurs} reglages={PREFERENCES_VIDES} />);
  const interrupteur = salons.match(/<button[^>]*data-interrupteur-serveur="G"[^>]*>/)?.[0] ?? '';
  ok(interrupteur.includes('role="switch"') && interrupteur.includes('aria-checked="true"'), 'le serveur proposé : son interrupteur activé');
  ok(interrupteur.includes('aria-label="Proposer les salons de Ma guilde quand tu publies"'), 'l’interrupteur dit ce qu’il règle');
  ok(!texteVisible(salons).includes('Masquer le serveur'), 'plus de bouton « Masquer le serveur »');
  ok(salons.includes('data-categorie="Guerre de guilde"') && texteVisible(salons).includes('Guerre de guilde'), 'le nom de la catégorie, en intitulé');
  ok(salons.indexOf('data-salon="general"') < salons.indexOf('data-categorie="Guerre de guilde"'), 'les salons sans catégorie d’abord, sans intitulé');

  titre('rendu · Paramètres › Discord — un accordéon par serveur et par catégorie');
  ok(/<button[^>]*aria-expanded="true"[^>]*data-depli-serveur="G"/.test(salons) && texteVisible(salons).includes('2 salons'), 'un serveur seul : déplié, avec son nombre de salons');
  ok(/<button[^>]*aria-expanded="false"[^>]*data-depli-categorie="Guerre de guilde"/.test(salons) && !salons.includes('data-salon="siege"'),
    'une catégorie : repliée d’office, ses salons pas rendus');
  ok(!salons.includes('data-depli-categorie=""') && salons.includes('data-salon="general"'), 'les salons sans catégorie : sans accordéon, toujours là');
  const deux = rendre(<ListeSalons serveurs={[...serveurs, ...reunirSalons([{ id: 'H', nom: 'Autre guilde', icone: null, salons: [{ id: 'h1', nom: 'h1', categorie: null }] }], [])]} reglages={PREFERENCES_VIDES} />);
  ok(/aria-expanded="false"[^>]*data-depli-serveur="G"/.test(deux) && /aria-expanded="false"[^>]*data-depli-serveur="H"/.test(deux) && !deux.includes('data-salon='),
    'plusieurs serveurs : tous repliés, aucun salon rendu');
  ok(/<button[^>]*data-interrupteur-serveur="H"/.test(deux), 'replié, l’interrupteur du serveur reste à portée');

  titre('rendu · Paramètres › Discord — masquer une catégorie');
  const oeil = (html: string, nom = 'Guerre de guilde') => html.match(new RegExp(`<button[^>]*data-masquer-categorie="${nom}"[^>]*>`))?.[0] ?? '';
  ok(oeil(salons).includes('aria-label="Masquer la catégorie Guerre de guilde des listes de publication"') && !oeil(salons).includes(' disabled=""'),
    'l’œil de la catégorie, hors de son accordéon');
  const cachee = rendre(<ListeSalons serveurs={serveurs} reglages={{ ...PREFERENCES_VIDES, categoriesMasquees: ['gg'] }} />);
  ok(cachee.includes('data-categorie-masquee="true"') && texteVisible(cachee).includes('Masquée') && oeil(cachee).includes('aria-pressed="true"'),
    'masquée : dite dans son en-tête, l’œil enfoncé');
  ok(oeil(rendre(<ListeSalons serveurs={serveurs} reglages={{ ...PREFERENCES_VIDES, serveursMasques: ['G'] }} />)).includes(' disabled=""'),
    'serveur masqué : l’œil de la catégorie désactivé');
  const sansId = reunirSalons([{ id: 'G', nom: 'Ma guilde', icone: null, salons: [{ id: 's', nom: 's', categorie: 'Ancienne' }] }], []);
  ok(oeil(rendre(<ListeSalons serveurs={sansId} reglages={PREFERENCES_VIDES} />), 'Ancienne').includes(' disabled=""'), 'sans identifiant (service plus ancien) : l’œil désactivé');
  const masque = rendre(<ListeSalons serveurs={serveurs} reglages={{ ...PREFERENCES_VIDES, serveursMasques: ['G'] }} />);
  ok((masque.match(/<button[^>]*data-interrupteur-serveur="G"[^>]*>/)?.[0] ?? '').includes('aria-checked="false"'), 'le serveur masqué : son interrupteur éteint');

  titre('rendu · Paramètres — dans l’app de bureau, le bloc Application en fin de Général');
  const pont = globalThis as { swblacksmithBureau?: unknown };
  pont.swblacksmithBureau = { bureau: true, plateforme: 'win32' };
  try {
    const general = rendre(<SettingsPage onImport={rien} section="general" />);
    egal(valeurs(nav(general, 'data-sommaire-parametres'), 'href'), ['#/parametres/general', '#/parametres/donnees', '#/parametres/discord'], 'les trois mêmes sections');
    const texte = texteVisible(general);
    ok(texte.includes('Dossier SW Exporter') && texte.indexOf('Overcap') < texte.indexOf('Dossier SW Exporter'), 'Général : ses réglages, puis le bloc Application');
    ok(!texteVisible(rendre(<SettingsPage onImport={rien} section="donnees" />)).includes('Dossier SW Exporter'), 'et seulement dans Général');
  } finally {
    delete pont.swblacksmithBureau;
  }
  ok(!texteVisible(rendre(<SettingsPage onImport={rien} section="general" />)).includes('Dossier SW Exporter'), 'sur le site, pas de bloc Application');

  titre('rendu · Paramètres — dans l’app');
  ok(texteVisible(rendreApp('#/parametres/donnees')).includes('Garder mes données'), '#/parametres/donnees ouvre Compte et données');
  const app = rendreApp('#/parametres');
  ok(app.includes('data-liste-parametres') && app.includes('data-section-parametres="general"'), '#/parametres : la liste, et Général à la souris');
}
