// Table des écrans et des états du banc d'affichage (tests/banc/run.mjs).
//
// Un écran = une adresse de l'app. Un état = ce que l'écran montre après une
// PRÉPARATION courte et déclarée : ouvrir un panneau, une modale. La
// préparation est une suite d'étapes, interprétées par la session du banc
// (session.mjs) ; elle ne simule pas un usage, elle amène l'écran dans l'état
// à mesurer.
//
// ⚠️ Ce fichier n'importe ni Playwright ni la session : il est lu par Node
// (le lanceur, qui exécute le TypeScript directement) et par esbuild (les
// vérifications). D'où : aucun import, aucun `enum`, rien que des types
// effaçables.
//
// Chaque état part d'une page neuve sur le compte importé, sans rien hériter
// de l'état mesuré avant lui : la session restaure, pour chaque état, le
// stockage pris juste après l'import.

export type Format = 'telephone' | 'ordinateur';

export interface DefinitionFormat {
  libelle: string;
  largeur: number;
  hauteur: number;
  /** Pointeur grossier et écran tactile (contexte Playwright `isMobile` et `hasTouch`). */
  tactile: boolean;
}

// Les deux formats de premier rang (docs/04-decisions/adr/deux-formats-de-premier-rang.md). Le téléphone est tactile :
// les variantes `coarse:`, `compact:`, `no-hover:` et `hoverable:` de l'app
// dépendent du pointeur, pas de la largeur (tailwind.config.js).
export const FORMATS: Record<Format, DefinitionFormat> = {
  telephone: { libelle: 'téléphone', largeur: 360, hauteur: 800, tactile: true },
  ordinateur: { libelle: 'ordinateur', largeur: 1400, hauteur: 1000, tactile: false },
};

export const ORDRE_FORMATS: Format[] = ['telephone', 'ordinateur'];

/** Une taille de fenêtre ; le format continue de décider du pointeur et des étapes. */
export interface Taille extends DefinitionFormat {
  id: string;
  format: Format;
  preparation?: Etape[];
  /**
   * Taille d'une tablette : elle suit les restrictions d'états de cette autre
   * taille de l'écran (un état réservé à l'ordinateur l'est aussi à l'iPad en
   * paysage), sans être nommée dans chaque restriction.
   */
  comme?: string;
  optimizer?: {
    configuration: 'groupe-large' | 'groupe' | 'quatre-onglets';
    conteneur: [number, number];
    groupe: string[];
    set?: 'compact' | 'deplie';
    volet?: true;
    /** La configuration que la page choisit quand les résultats sont en tableau. */
    enTableau?: { configuration: 'groupe-large' | 'groupe' | 'quatre-onglets'; groupe: string[] };
  };
}

export const TAILLES_PAR_DEFAUT: Taille[] = ORDRE_FORMATS.map((format) => ({ id: format, format, ...FORMATS[format] }));

// Les tablettes, mesurées à chaque passe sur chaque écran : entre les deux
// formats, elles ont trouvé ce qu'aucun des deux ne montrait (une page de
// bureau tenue au doigt, autour de 1 024 px). Tactiles toutes deux ; en
// portrait, sous `lg`, l'app prend le format téléphone, en paysage celui de
// l'ordinateur (docs/03-developpeur/interface/deux-formats.md, « La tablette »).
// Les tailles sont celles d'un iPad Air (ou d'un iPad de 10e génération) en
// portrait et d'un iPad de 9,7 pouces (ou d'un iPad mini) en paysage : la plus
// étroite des pages de bureau tenues au doigt.
export const TAILLES_TABLETTE: Taille[] = [
  { id: 'tablette-portrait', libelle: 'iPad 820×1180', format: 'telephone', largeur: 820, hauteur: 1180, tactile: true, comme: 'telephone' },
  { id: 'tablette-paysage', libelle: 'iPad 1024×768', format: 'ordinateur', largeur: 1024, hauteur: 768, tactile: true, comme: 'ordinateur' },
];

/**
 * Rôles ARIA qu'une étape peut viser, ou `texte` : un élément dont le texte est
 * exactement `nom` (ce que le contenu montre sans rôle : ligne d'artéfact, note).
 */
export type Role = 'button' | 'dialog' | 'switch' | 'tab' | 'link' | 'heading' | 'combobox' | 'option' | 'textbox' | 'texte' | 'repere';

/**
 * Un élément visé par son rôle et son nom accessible, comme Playwright
 * `getByRole`. Le nom est comparé EXACTEMENT. Une cible doit désigner un seul
 * élément visible : zéro ou plusieurs, et l'état est déclaré non atteint,
 * plutôt que de cliquer le premier venu.
 */
export interface Cible {
  role: Role;
  /** Pour `repere`, sélecteur CSS des attributs de repérage de l'app. */
  nom: string;
  /** Contenant CSS unique et visible : une option de la liste ouverte, par exemple. */
  dans?: string;
  /** `aria-expanded` exigé (Playwright `expanded`). */
  etendu?: boolean;
  /**
   * Deux éléments portent le même rôle et le même nom : on garde celui qui
   * partage le plus petit contenant avec ce REPÈRE (lui-même une cible
   * unique). Égalité : ambiguïté, état non atteint.
   */
  pres?: Cible;
}

export type Etape =
  /** Cliquer la cible ; avec `siPresse`, seulement dans cet état aria-pressed. */
  | { cliquer: Cible; siPresse?: boolean; sinonPresent?: Cible }
  /** Ajuster la fenêtre jusqu'à la largeur réelle du conteneur Optimizer. */
  | { largeurOptimizer: number }
  /** Remplacer le texte d'un champ. */
  | { saisir: Cible; texte: string }
  /**
   * Choisir l'option `option` (son libellé) d'un `<select>` (`Selecteur`).
   * ⚠️ Pas de clic sur une entrée de la liste ouverte : au téléphone, la
   * liste est celle du système, que le Chromium sans tête ne dessine pas.
   */
  | { choisir: Cible; option: string }
  /** Faire défiler jusqu'à la cible pour que la capture montre ce qui est mesuré. */
  | { montrer: Cible }
  /**
   * Charger un fichier par le bouton d'import de l'interface (sélecteur de
   * fichier de la page). `fichier` est un nom de `tests/fixtures/`. Un import
   * que l'app refuse rend l'état non atteint, avec la cause. `confirme`
   * remplace le compte rendu générique par une postcondition propre au fichier.
   */
  | { importer: Cible; fichier: string; confirme?: Cible }
  /** Attendre que la cible soit visible (bornée). */
  | { attendre: Cible; delaiMs?: number };

/** Un format où l'état n'est pas exercé, avec son motif. */
export interface NonExerce {
  nonExerce: string;
}

export interface Etat {
  id: string;
  libelle: string;
  /** Étapes communes aux deux formats, ou une suite par format. */
  preparation: Etape[] | Record<Format, Etape[] | NonExerce>;
  /**
   * Postcondition : ce que l'état doit montrer une fois la page posée, chaque
   * cible unique et visible — sinon l'état est « non atteint » et rien n'est
   * mesuré. Liste vide : l'état n'ouvre rien ; le lanceur vérifie toujours
   * que le compte est chargé.
   */
  atteint: Cible[] | Record<Format, Cible[]>;
  /** Restriction explicite à certaines tailles, sans multiplier les écrans. */
  tailles?: string[];
  /** Optimizer en tableau : la page choisit sa configuration pour lui laisser la place. */
  tableau?: true;
  /**
   * L'écran tel que l'application de bureau le montre (ce qu'elle seule
   * propose, sa barre de fenêtre) : la page reçoit, avant son chargement, un
   * pont de bureau simulé (`PONT_BUREAU_SIMULE`, run.mjs), sans processus
   * principal derrière.
   */
  appBureau?: true;
}

export interface Ecran {
  id: string;
  libelle: string;
  /** Adresse dans l'app (routage par `#`). */
  hash: string;
  /**
   * Autres adresses qui mènent au MÊME écran (route tronquée, retombée par
   * défaut de `parseHash`). Documentaire : un écran = une route distincte,
   * ses alias ne sont pas mesurés deux fois. Les entrées de navigation qui
   * portent le même hash (`#/rta` dans `NAV` et `RTA_SUBS`, `#/siege/defense`
   * dans `NAV` et `SIEGE_SUBS`) sont fusionnées sans alias à écrire.
   */
  alias?: string[];
  /**
   * Motifs de chemins (depuis la racine du dépôt, séparateur `/`) dont la
   * modification peut changer cet écran. Un fichier sélectionne TOUS les
   * écrans dont un motif le couvre : un motif partagé (une page qui sert
   * plusieurs écrans, un dossier de composants commun) est écrit dans chacun
   * d'eux, et `motifsPartages()` (selection.ts) les liste. Forme d'un motif :
   * `dossier/` (tout ce qui est dessous), `chemin/nom` (ce fichier, sans son
   * extension), `chemin/prefixe*` (les fichiers dont le nom commence ainsi).
   */
  motifs: string[];
  tailles?: Taille[];
  /**
   * La taille dont une tablette suit les restrictions d'états sur cet écran,
   * quand ce n'est pas celle de son format (l'Optimizer : l'iPad en paysage a
   * le conteneur de 752 px, quatre onglets et pas de colonne de résultats).
   */
  commeTablette?: Record<string, string>;
  etats: Etat[];
}

/** Les tailles mesurées d'un écran : les siennes (ou les deux formats), puis les deux tablettes. */
export function taillesPour(ecran: Ecran): Taille[] {
  const tailles = ecran.tailles ?? TAILLES_PAR_DEFAUT;
  return [...tailles, ...TAILLES_TABLETTE.map((t) => ({ ...t, comme: ecran.commeTablette?.[t.id] ?? t.comme }))];
}

/** Un état est mesuré à cette taille : sans restriction, ou la taille (ou celle qu'elle suit) y figure. */
export function tailleAdmise(etat: Etat, taille: Taille): boolean {
  return !etat.tailles || etat.tailles.includes(taille.id) || (!!taille.comme && etat.tailles.includes(taille.comme));
}

const DEFAUT: Etat = { id: 'defaut', libelle: 'à l’ouverture', preparation: [], atteint: [] };
// Les trois lignes de simulation des runes maxées activées, et la ligne des
// runes normales passée en Héro (réglages avancés de l'Optimizer).
const SIMULATION_TOUT_ACTIVE: Etape[] = [
  { cliquer: { role: 'switch', nom: 'Simuler +15' } },
  { cliquer: { role: 'switch', nom: 'Simuler max meules/gemmes' } },
  { cliquer: { role: 'switch', nom: 'Simuler max meules/gemmes antiques' } },
  { cliquer: { role: 'button', nom: 'Héro', pres: { role: 'switch', nom: 'Simuler max meules/gemmes' } } },
];

/**
 * Motifs qui sélectionnent TOUS les écrans : la librairie d'interface, la
 * feuille de style, la configuration Tailwind et le coquillage (App, barres
 * et panneaux de navigation, palette) enveloppent chaque page.
 */
export const MOTIFS_TOUS: string[] = [
  'src/ui/',
  'src/index.css',
  'tailwind.config.js',
  'src/App',
  'src/components/Sidebar',
  'src/components/TopBar',
  'src/components/MobileTabs',
  'src/components/MobileNavSheet',
  'src/components/Palette',
  'src/components/palette/',
];

/** Écran sans état préparé : l'état unique « à l'ouverture ». */
function ouverture(id: string, libelle: string, hash: string, motifs: string[], alias?: string[]): Ecran {
  return { id, libelle, hash, ...(alias ? { alias } : {}), motifs, etats: [DEFAUT] };
}

// Motifs communs à plusieurs écrans (docs/01-presentation/02-architecture.md
// § Par écran : une page, un dossier de composants et des hooks pour
// plusieurs routes).
const MOTIFS_RTA = ['src/pages/RtaPage', 'src/components/rta/', 'src/hooks/useRta*', 'src/lib/rtaShare'];
const MOTIFS_SIEGE = [
  'src/pages/SiegePage',
  'src/components/siege/',
  // Le siège monte la modale de speed tuning (SiegeBoard) : elle change ses écrans.
  'src/components/outils/SpeedTuneModale',
  'src/hooks/useSiege*',
  'src/lib/reco*',
  'src/lib/ownedBuilds',
  'src/lib/siegeStatut',
];
const MOTIFS_COMPTE = [
  'src/pages/AccountPage',
  'src/components/account/',
  'src/lib/accountStore',
  'src/lib/accountViews',
  'src/lib/runeSort',
  'src/lib/runeOptim',
  'src/lib/monsterSort',
  'src/lib/monsterSections',
  'src/components/MonsterGrid',
  'src/components/MonsterCard',
  'src/lib/crafts',
];
const MOTIFS_OUTILS = ['src/pages/OutilsPage', 'src/components/outils/'];
// Les destinations « Nouveautés » et « Accueil » lisent le même journal.
const MOTIF_RELEASES = 'src/data/releases';

// « Dégâts réels » existe deux fois une fois un monstre choisi : objectif de
// recherche et critère des artéfacts. Le bouton d'aide « Objectif de
// recherche » sert de repère au premier.
const OBJECTIF_DEGATS_REELS: Cible = {
  role: 'button',
  nom: 'Dégâts réels',
  pres: { role: 'button', nom: 'Objectif de recherche' },
};

const repere = (nom: string): Cible => ({ role: 'repere', nom });
const bouton = (nom: string): Cible => ({ role: 'button', nom });
// L'Optimizer de donjon : l'équipe de donjon du compte du banc (unités 106 à
// 110), dans son ordre de jeu, et la vague 1 à finir au premier tour de Julie.
const DONJON_PLACE = (place: number, option: string): Etape => ({ choisir: { role: 'combobox', nom: `Place ${place}` }, option });
const DONJON_EQUIPE: Etape[] = [
  DONJON_PLACE(1, 'Frodo · VIT 249'),
  DONJON_PLACE(2, 'Julie · VIT 147'),
  DONJON_PLACE(3, 'Prilea · VIT 236'),
  DONJON_PLACE(4, 'Luna · VIT 146'),
  DONJON_PLACE(5, 'Deborah · VIT 201'),
  { choisir: { role: 'combobox', nom: 'Vague finie au plus tard', dans: '[data-donjon-vague="0"]' }, option: 'Julie, tour 1' },
];
// Le Calculateur de dégâts : un attaquant et un défenseur hors de la Box du
// compte du banc (aucune fenêtre d'équipement ne s'ouvre), puis un allié du
// défenseur qui porte un set Shield.
const CALCULATEUR_ONGLET = (nom: string): Cible => ({ role: 'tab', nom, dans: '[role="tablist"][aria-label="Fiche affichée"]' });
const CALCULATEUR_ATTAQUANT: Etape[] = [
  { saisir: { role: 'combobox', nom: "Choisir l'attaquant…" }, texte: 'Lushen' },
  { cliquer: { role: 'option', nom: 'Lushen wind Lushen SPD 103' } },
];
const CALCULATEUR_DEFENSEUR: Etape[] = [
  { saisir: { role: 'combobox', nom: 'Choisir le défenseur…' }, texte: 'Xing Zhe' },
  { cliquer: { role: 'option', nom: 'Xing Zhe wind Xing Zhe SPD 117' } },
  { saisir: { role: 'combobox', nom: 'Ajouter un allié…' }, texte: 'Chasun' },
  { cliquer: { role: 'option', nom: 'Chasun wind Chasun SPD 101' } },
];
// Les stats des deux fiches : un lead de chaque côté, et des PV de runes qui
// portent le total du défenseur à six chiffres. Le tableau montre alors ses
// nombres les plus longs, et sa colonne Lead une part.
const CALCULATEUR_STATS_ATTAQUANT: Etape[] = [
  { choisir: { role: 'combobox', nom: 'Type de leader skill', dans: '[data-fiche="attaquant"]' }, option: 'ATQ' },
  { saisir: { role: 'textbox', nom: 'ATQ : bonus des runes', dans: '[data-fiche="attaquant"]' }, texte: '1900' },
];
const CALCULATEUR_STATS_DEFENSEUR: Etape[] = [
  { choisir: { role: 'combobox', nom: 'Type de leader skill', dans: '[data-fiche="defenseur"]' }, option: 'PV' },
  { saisir: { role: 'textbox', nom: 'PV : bonus des runes', dans: '[data-fiche="defenseur"]' }, texte: '99999' },
];
const CALCULATEUR_LEAD_DU_DEFENSEUR: Cible = { role: 'combobox', nom: 'Valeur du leader skill', dans: '[data-fiche="defenseur"]' };
// La relique du défenseur : une Ténacité sur les PV au niveau +15, dont la
// tranche est dite supposée. C'est le texte le plus long du bloc de la relique.
const CALCULATEUR_RELIQUE_DEFENSEUR: Etape[] = [
  { choisir: { role: 'combobox', nom: 'Propriété unique de la relique', dans: '[data-fiche="defenseur"]' }, option: 'DGTS reçus en fonction du max des PV' },
  { cliquer: { role: 'button', nom: '+15', dans: '[data-fiche="defenseur"]' } },
];
const CALCULATEUR_ALLIE_ET_RENVOI: Etape[] = [
  { choisir: { role: 'combobox', nom: 'Allié du défenseur dont le passif réduit les dégâts reçus' }, option: 'Darion' },
  { cliquer: { role: 'switch', nom: 'Réfléchir DEG (−30 %)' } },
];
// Laika et son sort qui ignore les effets de réduction, puis Darion (second
// éveil) sous le buff de renvoi : son passif augmente les dégâts qu'il reçoit.
// ⚠️ Justice est le sort retenu à l'arrivée de Laika : `siPresse` ne le touche
// que s'il ne l'était plus. Au doigt, sur une case étroite (l'iPad en paysage),
// la zone de 44 px du « ? » d'un sort couvre le centre de sa case, et un clic
// au centre ouvrirait sa description au lieu de le choisir
// (docs/05-feuille-de-route/dette.md).
const CALCULATEUR_SORT_QUI_IGNORE: Etape[] = [
  { saisir: { role: 'combobox', nom: "Choisir l'attaquant…" }, texte: 'Laika' },
  { cliquer: { role: 'option', nom: 'Laika fire Laika SPD 100' } },
  { cliquer: bouton('S2 Justice ATQ × (13.5 - 5.5 × {Living Ally %}) · 1 coup · Cible unique · +30 % (compétence maxée)'), siPresse: false },
];
const CALCULATEUR_DARION_SOUS_RENVOI: Etape[] = [
  { saisir: { role: 'combobox', nom: 'Choisir le défenseur…' }, texte: 'Darion' },
  { cliquer: { role: 'option', nom: 'Darion light Darion SPD 98' } },
  { cliquer: { role: 'switch', nom: 'Réfléchir DEG (−30 %)' } },
];
const onglet = (nom: string): Cible => ({ role: 'tab', nom, dans: '[role="tablist"][aria-label="Réglages de recherche"]' });
const choisirReglage = (nom: string, colonne: string): Etape => ({
  cliquer: onglet(nom), sinonPresent: repere(`[data-colonne="${colonne}"]`),
});
// Quatre onglets : l'objectif, « Rechercher » et les résultats sont dans
// l'onglet « Résultats » ; ailleurs, dans leur colonne, déjà à l'écran.
const VOIR_RESULTATS: Etape = { cliquer: onglet('Résultats'), sinonPresent: repere('[data-zone="resultats"]') };
const OPT_LISTE: Etape[] = [
  { cliquer: bouton('Aucune liste — choisir ou créer') },
  { cliquer: bouton('Nouvelle liste…') },
  { saisir: { role: 'textbox', nom: 'Nom de la liste' }, texte: 'Banc Optimizer' },
  { choisir: { role: 'combobox', nom: 'Contenu de la liste' }, option: 'Arène' },
  { cliquer: bouton('Créer') },
  { saisir: { role: 'combobox', nom: 'Rechercher un monstre…' }, texte: 'Vanessa' },
  { cliquer: { role: 'option', nom: 'Vanessa fire Vanessa' } },
  { saisir: { role: 'combobox', nom: 'Rechercher un monstre…' }, texte: 'Cassie' },
  { cliquer: { role: 'option', nom: 'Cassie dark Cassie' } },
];
// Importer Chasun comme adversaire, dans la fenêtre « Dégâts réels ».
const IMPORT_ADVERSAIRE: Etape[] = [
  { saisir: { role: 'combobox', nom: "Importer les stats de base d'un monstre adverse" }, texte: 'Chasun' },
  { cliquer: { role: 'option', nom: 'Chasun wind Chasun SPD 101' } },
];
// La même liste en contenu Guilde : le speed tune s'y règle depuis l'équipe.
const OPT_LISTE_GUILDE: Etape[] = OPT_LISTE.map((e) => ('choisir' in e && e.option === 'Arène'
  ? { ...e, option: 'Guilde' } : e));
const OPT_SPEED_TUNE: Etape[] = [
  { cliquer: bouton('Lier une équipe') },
  { cliquer: { role: 'texte', nom: 'Vanessa', dans: '[role="dialog"]' } },
  { cliquer: { role: 'texte', nom: 'Cassie', dans: '[role="dialog"]' } },
  { cliquer: { role: 'button', nom: 'Lier', dans: '[role="dialog"]' } },
  { cliquer: bouton('Régler le speed tune') },
  // Cassie n'est pas possédée : sa vitesse de runes se saisit, au-dessus de
  // l'adversaire de référence (la copie de Vanessa) que l'analyse a posé.
  { saisir: { role: 'textbox', nom: 'Vitesse des runes de Cassie' }, texte: '120' },
  { cliquer: bouton("Appliquer à l'équipe") },
];
// Vanessa, par son nom : le centre de la carte tombe sur son statut au doigt.
const OPT_MEMBRE_TUNE: Etape = { cliquer: repere('[data-membre-optimizer="13812"] > :first-child') };
const OPT_ZONE_TUNE = repere('[data-zone-speed-tune]');
const OPT_PREPA_TUNE = {
  telephone: [{ cliquer: bouton('Gérer mes listes') }, ...OPT_LISTE_GUILDE, ...OPT_SPEED_TUNE, OPT_MEMBRE_TUNE,
    { attendre: OPT_ZONE_TUNE, delaiMs: 20000 }],
  ordinateur: [...OPT_LISTE_GUILDE, ...OPT_SPEED_TUNE, OPT_MEMBRE_TUNE, choisirReglage('Critères', 'criteres'),
    { attendre: OPT_ZONE_TUNE, delaiMs: 20000 }],
};
// Ordre de tour et ticks, sur les cartes de la même équipe (sans speed tune).
const OPT_EQUIPE: Etape[] = OPT_SPEED_TUNE.slice(0, 4);
const choisirRang = (nom: string, option: string): Etape => ({ choisir: { role: 'combobox', nom: `Rang de ${nom} dans l’ordre de tour` }, option });
const choisirTick = (nom: string, option: string): Etape => ({ choisir: { role: 'combobox', nom: `Tick de ${nom}` }, option });
const preparationTours = (reglages: Etape[]) => ({
  telephone: [{ cliquer: bouton('Gérer mes listes') } as Etape, ...OPT_LISTE_GUILDE, ...OPT_EQUIPE, OPT_MEMBRE_TUNE, ...reglages],
  ordinateur: [...OPT_LISTE_GUILDE, ...OPT_EQUIPE, OPT_MEMBRE_TUNE, ...reglages, choisirReglage('Critères', 'criteres')],
});
// Stats de base exclues : 20 de bonus, sous le bas de la zone.
const OPT_VIT_MAX: Etape[] = [
  { saisir: { role: 'textbox', nom: 'VIT maximum' }, texte: '20' },
  { cliquer: { role: 'texte', nom: 'Conditions' } },
  { montrer: repere('[data-conflit-vitesse]') },
];
const OPT_MEMBRES = [repere('[data-membre-optimizer="13812"]'), repere('[data-membre-optimizer="19315"]')];
const OPT_IMPORT: Etape = {
  importer: bouton('Importer les paramètres de recherche'), fichier: 'optimizer-banc-recette.json',
  confirme: { role: 'texte', nom: 'Réglages importés pour Cassie — monstre sélectionné automatiquement.' },
};
const OPT_RESULTATS: Etape[] = [
  ...OPT_LISTE, VOIR_RESULTATS, OPT_IMPORT,
  { cliquer: bouton('Rechercher') },
  { attendre: repere('[data-carte-resultat]:nth-child(2)'), delaiMs: 30000 },
  { attendre: bouton('Rechercher'), delaiMs: 30000 },
  { montrer: repere('[data-carte-resultat]:first-child') },
];
// Les mêmes résultats dans l'une ou l'autre forme : le tableau quand il tient,
// les cartes sinon.
const RESULTAT_2 = '[data-carte-resultat]:nth-child(2), [data-tableau-resultats] tbody tr:nth-child(2)';
const OPT_RESULTATS_FORME: Etape[] = [
  ...OPT_LISTE, VOIR_RESULTATS, OPT_IMPORT,
  { cliquer: bouton('Rechercher') },
  { attendre: repere(RESULTAT_2), delaiMs: 30000 },
  { attendre: bouton('Rechercher'), delaiMs: 30000 },
];
const OPT_CARTES = [...OPT_MEMBRES, repere('[data-carte-resultat]:first-child'), repere('[data-carte-resultat]:nth-child(2)')];

function tailleOptimizer(id: string, largeur: number, hauteur: number, optimizer: Taille['optimizer']): Taille {
  return {
    id, libelle: `${largeur}×${hauteur}${optimizer?.volet ? ' volet' : ''}`, format: 'ordinateur',
    largeur, hauteur, tactile: false, optimizer,
    ...(optimizer?.volet ? { preparation: [{ cliquer: bouton('Écran partagé') }] } : {}),
  };
}

// Les cinq repères de la spec, navigation dépliée ; les seuils se jugent
// sur le conteneur. Les cas de frontière ajustent la fenêtre par mesure.
// Les trois réglages sont toujours en onglets : le groupe large dès 1 164,
// le groupe dès 1 100, sinon les quatre onglets (l'objectif et les résultats
// en quatrième) ; en tableau, la configuration la plus large qui laisse 687 px
// aux résultats (1 491, 1 427, 1 089), sinon celle de la largeur seule
// (tests/banc/contrats.ts confronte ces seuils à
// `configurationBureau(largeur, true)`).
type Configuration = NonNullable<Taille['optimizer']>['configuration'];
const groupeDe = (configuration: Configuration) =>
  configuration === 'quatre-onglets' ? ['Critères', 'Artéfacts', 'Options', 'Résultats'] : ['Critères', 'Artéfacts', 'Options'];
function attenduOptimizer(largeur: number, volet = false): NonNullable<Taille['optimizer']> {
  const configuration = largeur >= 1164 ? 'groupe-large' : largeur >= 1100 ? 'groupe' : 'quatre-onglets';
  const tableau = largeur >= 1491 ? 'groupe-large' : largeur >= 1427 ? 'groupe' : largeur >= 1089 ? 'quatre-onglets' : configuration;
  return {
    configuration, conteneur: [largeur, largeur + 1],
    groupe: groupeDe(configuration),
    // Le set se déplie selon la hauteur, dans toutes les configurations.
    ...(volet ? { volet: true as const } : {}),
    enTableau: { configuration: tableau, groupe: groupeDe(tableau) },
  };
}
export const TAILLES_OPTIMIZER: Taille[] = [
  TAILLES_PAR_DEFAUT[0],
  tailleOptimizer('ordinateur', 1400, 1000, attenduOptimizer(1128)),
  tailleOptimizer('bureau-portable', 1536, 730, attenduOptimizer(1264)),
  tailleOptimizer('bureau-1920', 1920, 940, attenduOptimizer(1648)),
  tailleOptimizer('bureau-2560', 2560, 1300, attenduOptimizer(2288)),
  tailleOptimizer('volet-quatre-onglets', 1920, 940, attenduOptimizer(792, true)),
  tailleOptimizer('volet-groupe', 2560, 1300, attenduOptimizer(1112, true)),
  ...[752, 753, 1099, 1100, 1101, 1163, 1164, 1165].map(largeur => ({
    ...tailleOptimizer(`conteneur-${largeur}`, largeur + 272, 940, attenduOptimizer(largeur)),
    preparation: [{ largeurOptimizer: largeur }],
  })),
];
const OPT_BUREAU = TAILLES_OPTIMIZER.filter(t => t.format === 'ordinateur').map(t => t.id);
// Les tailles où les résultats ont leur colonne, à côté des réglages ouverts.
const OPT_COLONNE_RESULTATS = TAILLES_OPTIMIZER.filter(t => t.format === 'ordinateur' && t.optimizer?.configuration !== 'quatre-onglets').map(t => t.id);
// Le set compact : « Critères » trop basse pour le déplier (fenêtre de 730 px).
const OPT_COMPACTS = ['bureau-portable'];

// Écran des recommandations rempli : le fichier synthétique
// `tests/fixtures/recommandations-banc.json` (3 listes, 6 decks), chargé par le
// bouton « Importer » de l'interface. Au téléphone, ce bouton vit dans le
// panneau « Actions — recommandations », que l'import laisse ouvert : on le ferme.
const RECO_FICHIER = 'recommandations-banc.json';
const RECO_LISTES_NOMS = [
  "Défenses de guilde — banc d'affichage",
  "Offenses de siège — banc d'affichage",
  'Idées à tester',
];
const RECO_IMPORT: Etape = { importer: { role: 'button', nom: 'Importer' }, fichier: RECO_FICHIER };
const RECO_OPTIONS: Cible = { role: 'button', nom: 'Filtres et actions de la page' };
const RECO_FERMER_PANNEAU: Etape = {
  cliquer: { role: 'button', nom: 'Fermer', pres: { role: 'heading', nom: 'Actions — recommandations' } },
};
const RECO_IMPORT_TELEPHONE: Etape[] = [{ cliquer: RECO_OPTIONS }, RECO_IMPORT, RECO_FERMER_PANNEAU];
// La vue Decks : la liste des recommandations à gauche, celle qu'on touche
// dans le volet de droite (la première, à l'arrivée sur une fenêtre large).
const RECO_VUE_DECKS: Etape = { cliquer: { role: 'button', nom: 'Decks' }, siPresse: false };
const RECO_VUE_DEFENSES: Etape = { cliquer: { role: 'button', nom: 'Défenses' }, siPresse: false };
const RECO_ITEM = (n: number): Cible => ({ role: 'repere', nom: `:nth-match([data-reco-liste], ${n})` });
const RECO_CONSULTER: Etape[] = [RECO_VUE_DECKS, { cliquer: RECO_ITEM(1) }];
// La première a plusieurs decks : « Déplier tous les decks ».
const RECO_DEPLIER: Etape[] = [{ cliquer: { role: 'button', nom: 'Déplier tous les decks' } }];
const RECO_IMPORTEES: Cible = { role: 'texte', nom: '3 recommandation(s) · 6 deck(s) · 18 monstre(s) importés.' };
// La liste des trois recommandations (masquée au doigt quand une est ouverte)
// et le titre de celle qu'on regarde.
const RECO_LISTES: Cible[] = [{ role: 'heading', nom: RECO_LISTES_NOMS[0] }];
const RECO_LA_LISTE: Cible[] = [RECO_ITEM(1), RECO_ITEM(2), RECO_ITEM(3)];
// Réimport du même fichier : le choix de la fusion, puis son rapport.
const RECO_FUSION_TITRE: Cible = { role: 'heading', nom: 'Ce fichier complète tes recommandations' };
// Les options du choix se repèrent par leur attribut : leur nom accessible
// porte toute leur description.
const RECO_FUSIONNER: Cible = { role: 'repere', nom: '[data-choix-fusion="fusionner"]' };
const RECO_A_PART: Cible = { role: 'repere', nom: '[data-choix-fusion="a-part"]' };
const RECO_REIMPORT: Etape = { ...RECO_IMPORT, confirme: RECO_FUSION_TITRE };
const RECO_FUSION_FAITE: Cible = {
  role: 'texte',
  nom: "Fusion : rien de nouveau, tous ses decks et leurs défenses étaient déjà là. Rien n'a été retiré ni modifié.",
};
// Lignes d'artéfacts propres à un seul deck du fichier.
// Une propriété d'artéfact d'un deck de la première recommandation, ouverte.
const RECO_DETAIL: Cible[] = [
  { role: 'texte', nom: 'Dgts de bombe +X%' },
];
// La vue Défenses : la liste des défenses visées et le volet de la première.
const RECO_CONTRES: Cible[] = [
  { role: 'repere', nom: '[data-liste-defenses]' },
  { role: 'repere', nom: '[data-volet-defense]' },
];
const RECO_CONFRONTER: Cible = { role: 'switch', nom: 'Confronter à mon compte' };
// « + Ajouter un counter » : le deck ajouté s'ouvre en édition, sans éditer
// la recommandation. Dans la vue Défenses, la première défense du banc est
// visée par deux recommandations : un menu demande laquelle.
const RECO_AJOUTER_COUNTER: Cible = { role: 'repere', nom: ':nth-match([data-ajouter-counter], 1)' };
const RECO_COUNTER_EDITE: Cible = { role: 'repere', nom: '[data-deck-ligne][data-edition]' };
// La fenêtre d'ajout : « Deck vide » ajoute directement ; la capture se lit
// dans le navigateur. ⚠️ Aucune vraie capture dans le dépôt (public) : une
// image synthétique, refusée par la lecture, exerce la chaîne entière
// (décodage, Worker, banque de portraits) — une panne afficherait un autre
// message.
const RECO_FENETRE_AJOUT: Cible = { role: 'dialog', nom: 'Ajouter un counter' };
const RECO_DECK_VIDE: Cible = { role: 'button', nom: 'Deck vide', dans: '[role="dialog"]' };
const RECO_ONGLET_MES_DECKS: Cible = { role: 'tab', nom: 'Mes decks et équipes' };
const RECO_CAPTURE_REFUSEE: Etape = {
  importer: { role: 'repere', nom: '[data-zone-capture]' },
  fichier: 'capture-non-reconnue.png',
  confirme: { role: 'texte', nom: "Écran non reconnu : il faut trois attaquants côte à côte, seuls ou sur l'écran de préparation d'un combat de siège." },
};
// La fiabilité notée depuis la ligne d'un deck : les étoiles (ou « Noter »)
// ouvrent le choix dans un flottant, sans éditer le deck.
const RECO_NOTER_DECKS: Cible = { role: 'repere', nom: ':nth-match([data-volet-reco] [data-fiabilite-rapide] button, 1)' };
const RECO_NOTER_DEFENSES: Cible = { role: 'repere', nom: ':nth-match([data-volet-defense] [data-fiabilite-rapide] button, 1)' };
const RECO_CHOIX_FIABILITE: Cible = { role: 'repere', nom: '[data-choix-fiabilite]' };
// La première offense du volet, ouverte sur place.
const RECO_OFFENSE_VOLET: Cible = { role: 'repere', nom: ':nth-match([data-volet-defense] [data-deck-ligne] button[aria-expanded], 1)' };
// Au téléphone, le volet s'ouvre en touchant une défense de la liste.
const RECO_PREMIERE_DEFENSE: Cible = { role: 'repere', nom: ':nth-match([data-defense-liste], 1)' };

// « Mes équipes » remplie par ses propres imports : la défense de siège 1 du
// compte du banc (deux monstres).
const EQ_SOURCES: Cible = { role: 'dialog', nom: 'Importer' };
// La fenêtre d'import s'ouvre sur l'onglet ouvert (Arène) : « Tous les
// contenus », puis la case de la défense et « Importer ». L'import ouvre
// l'onglet de l'équipe et dit ce qu'il a créé, dans une modale qu'on ferme.
const EQ_TOUS_CONTENUS: Etape[] = [
  { choisir: { role: 'combobox', nom: 'Contenu' }, option: 'Tous les contenus' },
];
const EQ_IMPORTER: Etape = { cliquer: bouton('Importer') };
const EQ_SOURCE_DEFENSE: Etape[] = [...EQ_TOUS_CONTENUS, { cliquer: repere('[role="dialog"] label:has-text("Défense 1")') }, EQ_IMPORTER];
const EQ_FERMER_RAPPORT: Etape = { cliquer: repere('[role="dialog"]:has-text("créée dans") button:has-text("Fermer")') };
const EQ_IMPORT: Record<Format, Etape[]> = {
  telephone: [{ cliquer: bouton('Importer une équipe') }, ...EQ_SOURCE_DEFENSE, EQ_FERMER_RAPPORT],
  ordinateur: [{ cliquer: bouton('Importer une équipe') }, ...EQ_SOURCE_DEFENSE, EQ_FERMER_RAPPORT],
};
const EQ_CARTE: Cible = { role: 'button', nom: 'Ouvrir Défense 1' };
// L'onglet RTA, puis la prépa de la page RTA importée en une prépa enregistrée.
// Ouverte sur l'onglet RTA, la fenêtre montre la prépa parmi les decks du jeu.
const EQ_PREPA_SOURCE: Etape[] = [{ cliquer: repere('[role="dialog"] label:has-text("Prépa de la page RTA")') }, EQ_IMPORTER];
const EQ_PREPA: Record<Format, Etape[]> = {
  telephone: [{ cliquer: repere('[role="tab"]:has-text("RTA")') }, { cliquer: bouton('Importer une équipe') }, ...EQ_PREPA_SOURCE, EQ_FERMER_RAPPORT],
  ordinateur: [{ cliquer: repere('[role="tab"]:has-text("RTA")') }, { cliquer: bouton('Importer une équipe') }, ...EQ_PREPA_SOURCE, EQ_FERMER_RAPPORT],
};
// L'équipe envoyée à l'Optimizer : la bande de son équipe de liste porte le
// bouton de Mes équipes, entre son numéro et le speed tune, grisé tant qu'aucun
// de ses membres n'a de runes validées (ils n'en ont pas à l'export).
// Au téléphone, les équipes de la liste vivent dans « Gérer mes listes », replié.
const EQ_LISTES_TELEPHONE: Etape = { cliquer: { role: 'button', nom: 'Gérer mes listes', etendu: false } };
const EQ_A_VALIDER: Cible = { role: 'button', nom: 'Valide d’abord les runes d’un monstre de l’équipe' };
// Le retour vers Mes équipes, par le menu de sa carte (le bouton de la bande
// attend des runes validées, qu'aucune étape du banc ne produit).
const EQ_METTRE_A_JOUR: Etape[] = [
  { cliquer: { role: 'button', nom: 'Actions de l’équipe', pres: EQ_CARTE } },
  { cliquer: repere('[role="menuitem"]:has-text("Mettre à jour depuis l’Optimizer")') },
];
const EQ_NOMMER: Etape[] = [{ cliquer: bouton('Nouvelle équipe') }];
const EQ_RENOMMER: Etape[] = [
  { cliquer: { role: 'button', nom: 'Actions de l’équipe', pres: EQ_CARTE } },
  { cliquer: repere('[role="menuitem"]:has-text("Renommer")') },
];
// L'équipe importée mise dans un nouveau groupe depuis son détail, puis la
// grille : l'en-tête du groupe au-dessus de sa carte.
const EQ_GROUPER: Etape[] = [
  { cliquer: EQ_CARTE },
  { choisir: { role: 'combobox', nom: 'Groupe' }, option: 'Nouveau groupe…' },
  { cliquer: repere('[role="dialog"] button:has-text("Créer")') },
  { cliquer: bouton('Toutes les équipes') },
];
// L'équipe importée et sa copie, réunies dans un groupe : elles portent les
// mêmes monstres et les mêmes pièces, que l'en-tête détaille.
const EQ_CONFLITS: Etape[] = [
  { cliquer: { role: 'button', nom: 'Actions de l’équipe', pres: EQ_CARTE } },
  { cliquer: repere('[role="menuitem"]:has-text("Dupliquer")') },
  { cliquer: bouton('Nouveau groupe') },
  { cliquer: repere('[role="dialog"] span:text-is("Défense 1")') },
  { cliquer: repere('[role="dialog"] span:text-is("Défense 1 (copie)")') },
  { cliquer: repere('[role="dialog"] button:has-text("Créer")') },
];
const EQ_EXPORTER: Etape[] = [
  { cliquer: { role: 'button', nom: 'Actions de l’équipe', pres: EQ_CARTE } },
  { cliquer: repere('[role="menuitem"]:has-text("Exporter vers l’Optimizer")') },
  // Le compte rendu de l'export, sur l'Optimizer, se ferme : on mesure la page, pas lui.
  { attendre: repere('[role="dialog"]:has-text("Export vers l")') },
  { cliquer: repere('[role="dialog"]:has-text("Export vers l") button[aria-label="Fermer"]') },
];
// Depuis l'Optimizer : la barre latérale au bureau, l'onglet « Compte » au téléphone.
const EQ_ALLER: Record<Format, Etape[]> = {
  telephone: [{ cliquer: { role: 'button', nom: 'Compte' } }, { cliquer: { role: 'link', nom: 'Mes équipes' } }],
  ordinateur: [{ cliquer: { role: 'link', nom: 'Mes équipes' } }],
};
const EQ_LIEE: Record<Format, Etape[]> = {
  telephone: [...EQ_ALLER.telephone, ...EQ_IMPORT.telephone, ...EQ_EXPORTER, EQ_LISTES_TELEPHONE],
  ordinateur: [...EQ_ALLER.ordinateur, ...EQ_IMPORT.ordinateur, ...EQ_EXPORTER],
};

export const ECRANS: Ecran[] = [
  {
    id: 'accueil',
    libelle: 'Accueil',
    hash: '#/',
    motifs: ['src/pages/HomePage', 'src/components/ElementIcon', MOTIF_RELEASES],
    etats: [DEFAUT],
  },
  {
    id: 'optimizer',
    libelle: 'Optimizer',
    hash: '#/outils/optimizer',
    alias: ['#/outils'],
    tailles: TAILLES_OPTIMIZER,
    commeTablette: { 'tablette-paysage': 'conteneur-752' },
    motifs: [
      ...MOTIFS_OUTILS,
      'src/lib/runeBuildOptim',
      'src/workers/',
      'src/hooks/useOptimizer*',
      'src/hooks/useBuildOptimSearch',
      'src/lib/optimizerColonnes',
      'tests/fixtures/optimizer-banc-recette',
    ],
    etats: [
      DEFAUT,
      {
        id: 'equipe-liee',
        libelle: 'équipe exportée depuis Mes équipes : le bouton de Mes équipes grisé dans sa bande, runes à valider',
        // Pas en écran partagé : la barre latérale y mène le volet principal.
        tailles: ['telephone', 'ordinateur', 'bureau-portable', 'bureau-2560', 'conteneur-752', 'conteneur-1100'],
        preparation: { telephone: EQ_LIEE.telephone, ordinateur: EQ_LIEE.ordinateur },
        atteint: [EQ_A_VALIDER],
      },
      {
        id: 'import',
        libelle: 'fenêtre d’import ouverte : Mes équipes, decks du jeu, recommandations ; liste active ou nouvelle liste',
        tailles: ['telephone', 'ordinateur'],
        preparation: { telephone: [{ cliquer: bouton('Importer une équipe ou un monstre avec ses runes') }], ordinateur: [{ cliquer: bouton('Importer une équipe ou un monstre avec ses runes') }] },
        atteint: [{ role: 'dialog', nom: 'Importer' }, bouton('Nouvelle liste')],
      },
      {
        id: 'reglages-avances',
        libelle: 'réglages avancés ouverts',
        // Au téléphone, « Réglages avancés » vit dans le panneau « Options de
        // recherche », ouvert par le bouton de la barre d'onglets ; à
        // l'ordinateur, en ligne dans la colonne repliable « Aura, exclusion,
        // avancés », ouverte par son onglet.
        preparation: {
          telephone: [{ cliquer: { role: 'button', nom: 'Filtres et actions de la page' } }],
          ordinateur: [choisirReglage('Options', 'complements')],
        },
        atteint: {
          telephone: [{ role: 'dialog', nom: 'Options de recherche' }, { role: 'switch', nom: 'Simuler max meules/gemmes antiques' },
            { role: 'switch', nom: 'Plafonner l’efficience' }],
          ordinateur: [{ role: 'switch', nom: 'Simuler +15' }, { role: 'switch', nom: 'Simuler max meules/gemmes antiques' },
            { role: 'switch', nom: 'Plafonner l’efficience' }],
        },
      },
      {
        // L'application de bureau ajoute le cran « Exhaustif » après Extrême : cinq
        // crans dans le panneau du téléphone et dans la colonne de 314 px.
        id: 'reglages-avances-bureau',
        libelle: 'réglages avancés ouverts, dans l’application de bureau : profondeur « Exhaustif » en plus',
        appBureau: true,
        preparation: {
          telephone: [{ cliquer: { role: 'button', nom: 'Filtres et actions de la page' } }],
          ordinateur: [choisirReglage('Options', 'complements')],
        },
        atteint: [{ role: 'button', nom: 'Exhaustif' }, { role: 'switch', nom: 'Simuler max meules/gemmes antiques' }],
      },
      {
        // Les trois lignes de simulation activées, la ligne des runes normales
        // en Héro : le sélecteur de grade, entre le libellé et le « ? », ne
        // doit rien pousser hors de la colonne de 314 px ni du panneau.
        id: 'simulation-heroique',
        libelle: 'réglages avancés, trois lignes de simulation activées, meules normales en Héro',
        preparation: {
          telephone: [{ cliquer: { role: 'button', nom: 'Filtres et actions de la page' } }, ...SIMULATION_TOUT_ACTIVE],
          ordinateur: [choisirReglage('Options', 'complements'), ...SIMULATION_TOUT_ACTIVE],
        },
        atteint: [{ role: 'switch', nom: 'Simuler max meules/gemmes antiques' }, { role: 'button', nom: 'Héro', pres: { role: 'switch', nom: 'Simuler max meules/gemmes' } }],
      },
      {
        id: 'degats-reels',
        libelle: 'modale « Dégâts réels » ouverte',
        // Choisir l'objectif « Dégâts réels » ouvre la fenêtre du combat
        // (OptimizerSection.tsx, `setSetupOuvert(true)`). Sans monstre
        // choisi, elle ne dit que « aucun sort calculable ».
        preparation: {
          telephone: [{ cliquer: OBJECTIF_DEGATS_REELS }],
          ordinateur: [VOIR_RESULTATS, { cliquer: OBJECTIF_DEGATS_REELS }],
        },
        atteint: [{ role: 'dialog', nom: 'Dégâts réels' }],
      },
      {
        id: 'degats-reels-rempli',
        libelle: 'modale « Dégâts réels » remplie (Cassie)',
        // Cassie est le monstre du compte d'exemple qui a des sorts ; la
        // fenêtre montre alors le sort, l'adversaire et le critique.
        preparation: {
          telephone: [{ cliquer: bouton('Gérer mes listes') }, ...OPT_LISTE, { cliquer: OBJECTIF_DEGATS_REELS }],
          ordinateur: [...OPT_LISTE, VOIR_RESULTATS, { cliquer: OBJECTIF_DEGATS_REELS }],
        },
        // « Non critique » n'existe que dans la fenêtre remplie (choix du
        // traitement du critique) : sans sort, elle n'en a pas.
        atteint: [
          { role: 'dialog', nom: 'Dégâts réels' },
          { role: 'button', nom: 'Non critique' },
        ],
      },
      {
        id: 'degats-reels-adversaire',
        libelle: 'modale « Dégâts réels », adversaire importé (Chasun)',
        // La saisie de l'adversaire en parties (SaisieAdversaire.tsx) : le
        // portrait, le nom et le tableau remplis par l'import d'un monstre.
        preparation: {
          telephone: [{ cliquer: bouton('Gérer mes listes') }, ...OPT_LISTE, { cliquer: OBJECTIF_DEGATS_REELS }, ...IMPORT_ADVERSAIRE],
          ordinateur: [...OPT_LISTE, VOIR_RESULTATS, { cliquer: OBJECTIF_DEGATS_REELS }, ...IMPORT_ADVERSAIRE],
        },
        atteint: [
          { role: 'dialog', nom: 'Dégâts réels' },
          { role: 'repere', nom: '[data-saisie-adversaire] [data-portrait]' },
        ],
      },
      {
        // La rangée « Précision par sort » sous « Précision » : S1 et S3 cochés, le
        // minimum de Précision porte sur eux (feat-precision-par-sort.md).
        id: 'precision-par-sort', libelle: 'conditions, précision par sort sur S1 et S3',
        preparation: [
          { cliquer: { role: 'button', nom: 'Précision minimum sur le sort 1' } },
          { cliquer: { role: 'button', nom: 'Précision minimum sur le sort 3' } },
        ],
        atteint: [{ role: 'button', nom: 'Précision minimum sur le sort 3' }],
      },
      {
        id: 'liste-remplie', libelle: 'liste de travail : Vanessa et Cassie', tailles: OPT_BUREAU,
        preparation: OPT_LISTE, atteint: OPT_MEMBRES,
      },
      {
        id: 'resultats', libelle: 'recherche Rapide terminée, cartes de résultats', tailles: OPT_BUREAU,
        preparation: OPT_RESULTATS, atteint: OPT_CARTES,
      },
      {
        // Le tableau, choisi dans les Paramètres avant la recherche : la page
        // range ses réglages pour lui laisser sa largeur, les cartes restent
        // quand il ne tient pas. La ligne de comptes est dans les deux formes.
        id: 'resultats-tableau', libelle: 'résultats en tableau (cartes sous la largeur du tableau)', tailles: OPT_BUREAU, tableau: true,
        preparation: [{ cliquer: bouton('Paramètres') }, { cliquer: bouton('Tableau') }, { cliquer: bouton('Fermer les paramètres') }, ...OPT_RESULTATS_FORME],
        atteint: [...OPT_MEMBRES, repere('[data-ligne-comptes]'), repere('[data-forme-resultats="tableau"]')],
      },
      {
        id: 'resultats-filtres', libelle: 'résultats, flottant « Filtrer l’affichage » ouvert', tailles: OPT_BUREAU,
        preparation: [...OPT_RESULTATS, { cliquer: bouton("Filtrer l'affichage") }],
        atteint: [...OPT_CARTES, { role: 'dialog', nom: "Filtrer l'affichage" }],
      },
      {
        // Deux builds épinglés depuis les deux premières cartes : deux lignes
        // compactes au-dessus de la grille, qui garde ses cartes (leur bouton
        // devenu « Libérer »).
        id: 'resultats-epingles', libelle: 'résultats, deux builds épinglés en lignes au-dessus des cartes', tailles: OPT_BUREAU,
        preparation: [...OPT_RESULTATS,
          { cliquer: repere('[data-carte-resultat]:nth-child(1) button[aria-label="Épingler ce build"]') },
          { cliquer: repere('[data-carte-resultat]:nth-child(2) button[aria-label="Épingler ce build"]') },
          { montrer: repere('[data-liste-epingles]') }],
        atteint: [...OPT_CARTES, repere('[data-liste-epingles] li:nth-child(2)'),
          repere('button[data-liberer-epingles]:not([disabled])')],
      },
      {
        // En tableau : la première ligne ouverte, épinglée depuis sa modale ;
        // la ligne épinglée passe en tête, au-dessus des résultats.
        // Seulement aux tailles où le tableau paraît : en dessous (1920
        // scindé, conteneurs de 752 et 753 px), les cartes le remplacent, et
        // `resultats-epingles` les mesure.
        id: 'resultats-tableau-epingles', libelle: 'résultats en tableau, un build épinglé en tête', tableau: true,
        tailles: OPT_BUREAU.filter((t) => !['volet-quatre-onglets', 'conteneur-752', 'conteneur-753'].includes(t)),
        preparation: [{ cliquer: bouton('Paramètres') }, { cliquer: bouton('Tableau') }, { cliquer: bouton('Fermer les paramètres') }, ...OPT_RESULTATS_FORME,
          { cliquer: { role: 'button', nom: 'Détail du build n° 1' } },
          { cliquer: { role: 'button', nom: 'Épingler ce build', dans: '[role="dialog"]' } },
          { cliquer: { role: 'button', nom: 'Fermer', dans: '[role="dialog"]' } }],
        atteint: [...OPT_MEMBRES, repere('[data-forme-resultats="tableau"]'), repere('[data-ligne-epinglee]'),
          repere('button[data-liberer-epingles]:not([disabled])')],
      },
      {
        id: 'artefacts', libelle: 'résultats et onglet Artéfacts ouvert', tailles: OPT_COLONNE_RESULTATS,
        preparation: [...OPT_RESULTATS, choisirReglage('Artéfacts', 'artefacts')],
        atteint: [...OPT_CARTES, repere('[data-colonne="artefacts"]')],
      },
      {
        id: 'complements', libelle: 'résultats et onglet Options ouvert', tailles: OPT_COLONNE_RESULTATS,
        preparation: [...OPT_RESULTATS, choisirReglage('Options', 'complements')],
        atteint: [...OPT_CARTES, repere('[data-colonne="complements"]'), { role: 'switch', nom: "Rechercher jusqu'à épuisement complet" }],
      },
      {
        // « Simuler +15 et max meules/gemmes » activé APRÈS l'import (la
        // recette du banc ne porte pas le champ, son import le remet à
        // `false`) : le détail d'une rune simulée, violet et gain « (+X) »
        // à droite des lignes, dans son flottant de 260 px.
        id: 'rune-simulee', libelle: 'résultats sous « Simuler +15 », détail d’une rune simulée ouvert', tailles: OPT_COLONNE_RESULTATS,
        preparation: [
          ...OPT_LISTE, VOIR_RESULTATS, OPT_IMPORT, choisirReglage('Options', 'complements'),
          { cliquer: { role: 'switch', nom: 'Simuler +15' } },
          { cliquer: { role: 'switch', nom: 'Simuler max meules/gemmes' } },
          { cliquer: bouton('Rechercher') },
          { attendre: repere('[data-carte-resultat]:nth-child(2)'), delaiMs: 30000 },
          { attendre: bouton('Rechercher'), delaiMs: 30000 },
          { cliquer: repere('[data-carte-resultat]:first-child [title^="Slot 2"]') },
        ],
        atteint: [...OPT_CARTES, repere('[data-gain-simule]')],
      },
      {
        id: 'guidage-set', libelle: 'Rechercher sans set ouvre Critères et montre le set', tailles: OPT_BUREAU,
        preparation: [...OPT_LISTE, choisirReglage('Options', 'complements'), VOIR_RESULTATS, { cliquer: bouton('Rechercher') }],
        atteint: [repere('[data-colonne="criteres"]'), { role: 'texte', nom: 'Sélectionne au moins un set avant de lancer la recherche.' }],
      },
      {
        // Speed tune appliqué depuis l'Optimizer : le tableau des vitesses du
        // membre est replié par défaut, son titre et le verdict restent.
        id: 'speed-tune-replie', libelle: 'membre attaché au speed tune : tableau des vitesses replié par défaut',
        tailles: ['telephone', 'ordinateur'],
        preparation: OPT_PREPA_TUNE,
        atteint: [repere('[data-zone-speed-tune][aria-expanded="false"]')],
      },
      {
        id: 'speed-tune-deplie', libelle: 'membre attaché au speed tune : tableau des vitesses déplié par son titre',
        tailles: ['telephone', 'ordinateur'],
        preparation: {
          telephone: [...OPT_PREPA_TUNE.telephone, { cliquer: OPT_ZONE_TUNE }],
          ordinateur: [...OPT_PREPA_TUNE.ordinateur, { cliquer: OPT_ZONE_TUNE }],
        },
        atteint: [repere('[data-zone-speed-tune][aria-expanded="true"]'), { role: 'texte', nom: 'VIT. combat' }],
      },
      {
        // VIT maximum sous le bas de la zone : le champ en rouge et le message.
        id: 'vitesse-max-speed-tune', libelle: 'membre attaché au speed tune, VIT maximum sous la zone : champ rouge et message',
        tailles: ['telephone', 'ordinateur'],
        preparation: {
          telephone: [...OPT_PREPA_TUNE.telephone, ...OPT_VIT_MAX],
          ordinateur: [...OPT_PREPA_TUNE.ordinateur, ...OPT_VIT_MAX],
        },
        atteint: [repere('[data-conflit-vitesse]')],
      },
      {
        id: 'ordre-tick', libelle: 'ordre de tour et tick 5 pour l’équipe : cartes, bande, encart de la vitesse cherchée',
        tailles: ['telephone', 'ordinateur', 'bureau-portable'],
        preparation: preparationTours([choisirRang('Vanessa', 'Numéroter dans l’ordre de la liste'), choisirTick('Vanessa', 'Toute l’équipe au tick 5')]),
        atteint: [repere('[data-bande-tours]'), repere('[data-encart-vitesse]')],
      },
      {
        id: 'ordre-tick-contraire', libelle: 'ordre et ticks contradictoires : cartes en rouge, corrections dans la bande',
        tailles: ['telephone', 'ordinateur', 'bureau-portable'],
        preparation: preparationTours([choisirRang('Vanessa', 'Numéroter dans l’ordre de la liste'),
          choisirTick('Vanessa', 'Tick lent, 6 (239 à 285)'), choisirTick('Cassie', 'Tick rapide, 5 (286 à 357)')]),
        atteint: [bouton('Vanessa au tick 5'), bouton('Échanger leurs rangs')],
      },
      {
        id: 'equipe-places', libelle: 'modifier une équipe : places des monstres et bouton qui les échange',
        tailles: ['telephone', 'ordinateur'],
        preparation: {
          telephone: [{ cliquer: bouton('Gérer mes listes') }, ...OPT_LISTE_GUILDE, ...OPT_EQUIPE, { cliquer: bouton('Modifier l’équipe') }, { montrer: bouton('Placer Cassie avant Vanessa') }],
          ordinateur: [...OPT_LISTE_GUILDE, ...OPT_EQUIPE, { cliquer: bouton('Modifier l’équipe') }],
        },
        atteint: [bouton('Placer Cassie avant Vanessa')],
      },
      {
        // Quatre onglets : depuis Options, l'onglet Résultats montre l'objectif et « Rechercher ».
        id: 'onglet-resultats', libelle: 'quatre onglets, onglet Résultats ouvert', tailles: TAILLES_OPTIMIZER.filter(t => t.optimizer?.configuration === 'quatre-onglets').map(t => t.id),
        preparation: [...OPT_LISTE, choisirReglage('Options', 'complements'), VOIR_RESULTATS],
        atteint: [repere('[data-zone="resultats"]'), bouton('Rechercher')],
      },
      {
        id: 'set-flottant', libelle: 'liste remplie et coffre du set compact ouvert', tailles: OPT_COMPACTS,
        preparation: [...OPT_LISTE, choisirReglage('Critères', 'criteres'), { cliquer: bouton('Set de runes recherché : Aucun') }],
        atteint: [...OPT_MEMBRES, repere('[data-set-optimizer="compact"] button[aria-expanded="true"]'), { role: 'texte', nom: 'Set principal' }],
      },
    ],
  },
  {
    id: 'speed-tuning',
    libelle: 'Speed tuning',
    hash: '#/outils/speed-tuning',
    motifs: [...MOTIFS_OUTILS, 'src/lib/speedTune*', 'src/hooks/useSpeedTune'],
    etats: [
      DEFAUT,
      {
        // Sans monstre, l'écran ne montre ni l'ordre des sorts, ni l'analyse,
        // ni les trois tableaux : ce sont eux qui débordaient au téléphone.
        id: 'equipe', libelle: 'deux alliés et un adversaire : ordre des sorts, analyse et tableaux',
        preparation: [
          { saisir: { role: 'combobox', nom: 'Ajouter un monstre à ton équipe…' }, texte: 'Vanessa' },
          { cliquer: { role: 'option', nom: 'Vanessa fire Vanessa SPD 101' } },
          { saisir: { role: 'combobox', nom: 'Ajouter un monstre à ton équipe…' }, texte: 'Cassie' },
          { cliquer: { role: 'option', nom: 'Cassie dark Cassie SPD 102' } },
          { saisir: { role: 'combobox', nom: 'Ajouter un monstre adverse…' }, texte: 'Chasun' },
          { cliquer: { role: 'option', nom: 'Chasun wind Chasun SPD 101' } },
        ],
        atteint: [bouton('Analyser'), bouton('Retirer Chasun')],
      },
    ],
  },
  {
    id: 'calculateur-degats',
    libelle: 'Calculateur de dégâts',
    hash: '#/outils/calculateur-degats',
    motifs: [
      ...MOTIFS_OUTILS,
      'src/lib/calculateur*',
      'src/lib/reductionsSubies',
      'src/lib/contexteDegats',
      'src/hooks/useCalculateurDegats',
      'src/components/FenetreImport',
      'src/components/account/equipes/AjoutMonstreModale',
    ],
    etats: [
      DEFAUT,
      {
        // Vanessa est dans la Box du compte du banc : la fenêtre du choix
        // d'équipement s'ouvre dès qu'elle est choisie.
        id: 'equipement', libelle: 'un attaquant de la Box : le choix de son équipement',
        preparation: [
          { saisir: { role: 'combobox', nom: "Choisir l'attaquant…" }, texte: 'Vanessa' },
          { cliquer: { role: 'option', nom: 'Vanessa fire Vanessa SPD 101' } },
        ],
        atteint: [{ role: 'dialog', nom: 'Équipement de Vanessa' }],
      },
      {
        // Lushen et Xing Zhe ne sont pas dans la Box : les fiches se saisissent.
        // Xing Zhe porte un passif de réduction ; Chasun lui pose un set Shield.
        id: 'affrontement', libelle: 'Lushen sur Xing Zhe : les deux fiches, leurs stats et leur lead, la relique du défenseur, un allié porteur de Shield, le résultat',
        preparation: {
          telephone: [
            ...CALCULATEUR_ATTAQUANT, ...CALCULATEUR_STATS_ATTAQUANT, { cliquer: CALCULATEUR_ONGLET('Défenseur') }, ...CALCULATEUR_DEFENSEUR,
            ...CALCULATEUR_STATS_DEFENSEUR, ...CALCULATEUR_RELIQUE_DEFENSEUR,
          ],
          ordinateur: [
            ...CALCULATEUR_ATTAQUANT, ...CALCULATEUR_DEFENSEUR, ...CALCULATEUR_STATS_ATTAQUANT, ...CALCULATEUR_STATS_DEFENSEUR,
            ...CALCULATEUR_RELIQUE_DEFENSEUR,
          ],
        },
        atteint: {
          telephone: [
            repere('[data-resume-resultat] [data-coup="critique"]'), bouton('Retirer Chasun'), CALCULATEUR_LEAD_DU_DEFENSEUR,
            repere('[data-fiche="defenseur"] [data-tranche-supposee]'),
          ],
          ordinateur: [
            repere('[data-detail-resultat] [data-defenseur-au-combat]'), bouton('Retirer Chasun'), CALCULATEUR_LEAD_DU_DEFENSEUR,
            repere('[data-fiche="defenseur"] [data-tranche-supposee]'),
          ],
        },
      },
      {
        // Darion (30 %) passe derrière le passif de Xing Zhe (35 %) : sa règle
        // se lit sous le sélecteur, à la place qui lui est réservée.
        id: 'allie', libelle: 'Lushen sur Xing Zhe : un allié qui réduit les dégâts, le buff de renvoi de dégâts',
        preparation: {
          telephone: [
            ...CALCULATEUR_ATTAQUANT, { cliquer: CALCULATEUR_ONGLET('Défenseur') }, ...CALCULATEUR_DEFENSEUR,
            ...CALCULATEUR_ALLIE_ET_RENVOI,
          ],
          ordinateur: [...CALCULATEUR_ATTAQUANT, ...CALCULATEUR_DEFENSEUR, ...CALCULATEUR_ALLIE_ET_RENVOI],
        },
        atteint: [repere('[data-regle-de-l-allie] span >> nth=0'), { role: 'switch', nom: 'Réfléchir DEG (−30 %)' }],
      },
      {
        // La remarque la plus longue du résultat (le sort ignore les effets de
        // réduction), et la ligne d'un passif qui augmente les dégâts reçus.
        id: 'ignore', libelle: 'Laika sur Darion : un sort qui ignore les effets de réduction, un passif qui augmente les dégâts reçus',
        preparation: {
          telephone: [...CALCULATEUR_SORT_QUI_IGNORE, { cliquer: CALCULATEUR_ONGLET('Défenseur') }, ...CALCULATEUR_DARION_SOUS_RENVOI],
          ordinateur: [...CALCULATEUR_SORT_QUI_IGNORE, ...CALCULATEUR_DARION_SOUS_RENVOI],
        },
        atteint: {
          telephone: [repere('[data-hausse-subie] b')],
          ordinateur: [
            repere('[data-hausse-subie] b'), repere('[data-detail-resultat] [data-oppose]'),
            repere('[data-detail-resultat] [data-remarques] p:has-text("Ce sort ignore les effets bénéfiques qui réduisent les dégâts")'),
          ],
        },
      },
      {
        id: 'import', libelle: '« Importer un build » : la fenêtre d’import, limitée à un monstre',
        preparation: [{ cliquer: repere('[data-fiche="attaquant"] button:has-text("Importer un build")') }],
        atteint: [{ role: 'dialog', nom: "Importer le build de l'attaquant" }],
      },
      {
        id: 'resultat', libelle: 'Lushen sur Xing Zhe : l’onglet « Résultat » du téléphone',
        tailles: ['telephone'],
        preparation: {
          telephone: [
            ...CALCULATEUR_ATTAQUANT, { cliquer: CALCULATEUR_ONGLET('Défenseur') }, ...CALCULATEUR_DEFENSEUR,
            { cliquer: CALCULATEUR_ONGLET('Résultat') },
          ],
          ordinateur: { nonExerce: 'à l’ordinateur, le résultat est en tête de page (état « affrontement »)' },
        },
        atteint: [repere('[data-resultat] [data-defenseur-au-combat]')],
      },
    ],
  },
  {
    id: 'optimizer-donjon',
    libelle: 'Optimizer de donjon',
    hash: '#/outils/optimizer-donjon',
    motifs: [...MOTIFS_OUTILS, 'src/lib/donjon/', 'src/hooks/useOptimizerDonjon', 'src/workers/optimizerDonjon.worker', 'src/components/MonsterGear'],
    etats: [
      DEFAUT,
      {
        id: 'equipe', libelle: 'l’équipe de donjon du compte du banc, une échéance sur la vague 1 : les tours imposés',
        preparation: [...DONJON_EQUIPE, { cliquer: repere('[data-donjon-vague="0"] [data-donjon-tours-imposes]') }],
        atteint: [repere('[data-donjon-tour="0:107:1"]'), repere('[data-donjon-tour="0:110:1"]')],
      },
      {
        id: 'conditions', libelle: 'les réglages d’un monstre dépliés : sets imposés, minimums et maximums, un sort baissé d’un niveau',
        preparation: [
          ...DONJON_EQUIPE, { cliquer: repere('[data-donjon-place="1"] [data-donjon-conditions]') },
          { choisir: { role: 'combobox', nom: 'Niveau de Thousand Shots', dans: '[data-donjon-place="1"]' }, option: 'Niv. 3' },
        ],
        atteint: [repere('[data-donjon-place="1"] [data-donjon-conditions-ouvertes]'), repere('[data-donjon-place="1"] [data-donjon-borne="spd"]'), repere('[data-donjon-place="1"] [data-donjon-niveau="5511"]')],
      },
      {
        id: 'simulation', libelle: '« Simuler l’équipement porté » : le verdict, les cinq builds, le déroulé du combat',
        preparation: [...DONJON_EQUIPE, { cliquer: bouton("Simuler l'équipement porté") }, { attendre: repere('[data-donjon-resultat]'), delaiMs: 20_000 }],
        atteint: [repere('[data-donjon-verdict]'), repere('[data-donjon-build="110"]'), repere('[data-donjon-deroule]')],
      },
      {
        id: 'aleatoire', libelle: 'mode aléatoire : la probabilité de tenir chaque objectif',
        preparation: [
          ...DONJON_EQUIPE, { cliquer: { role: 'button', nom: 'Aléatoire' } },
          { cliquer: bouton("Simuler l'équipement porté") }, { attendre: repere('[data-donjon-resultat]'), delaiMs: 30_000 },
        ],
        atteint: [repere('[data-donjon-verdict]'), repere('[data-donjon-verdict-vague="3"]')],
      },
      {
        id: 'recherche', libelle: '« Chercher les builds » : les builds trouvés et le bilan de chaque recherche',
        preparation: [...DONJON_EQUIPE, { cliquer: bouton('Chercher les builds') }, { attendre: repere('[data-donjon-resultat]'), delaiMs: 120_000 }],
        atteint: [repere('[data-donjon-verdict]'), repere('[data-donjon-build="106"]'), repere('[data-donjon-build="110"]')],
      },
    ],
  },
  ouverture('rta', 'RTA — Ma prépa', '#/rta', MOTIFS_RTA),
  ouverture('rta-ami', 'RTA — Ami', '#/rta/ami', MOTIFS_RTA),
  ouverture('siege-defense', 'Siège — Decks de défense', '#/siege/defense', MOTIFS_SIEGE, ['#/siege']),
  ouverture('siege-offense', 'Siège — Decks d’offense', '#/siege/offense', MOTIFS_SIEGE),
  {
    id: 'siege-recommandations',
    libelle: 'Siège — Recommandations',
    hash: '#/siege/recommandations',
    // La vue Défenses range ses deux volets selon la place du CONTENEUR : à
    // 1 100, la liste puis le volet ; à 1 920, côte à côte, le volet large.
    tailles: [...TAILLES_PAR_DEFAUT,
      { id: 'bureau-1100', libelle: '1100×900', format: 'ordinateur', largeur: 1100, hauteur: 900, tactile: false },
      { id: 'bureau-1920', libelle: '1920×940', format: 'ordinateur', largeur: 1920, hauteur: 940, tactile: false }],
    motifs: [...MOTIFS_SIEGE, 'tests/fixtures/recommandations-banc'],
    etats: [
      DEFAUT,
      {
        id: 'reco-decks-liste',
        libelle: 'vue Decks à l’arrivée : la liste des recommandations (et, sur une fenêtre large, la première ouverte)',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, RECO_VUE_DECKS],
          ordinateur: [RECO_IMPORT, RECO_VUE_DECKS],
        },
        atteint: [RECO_IMPORTEES, ...RECO_LA_LISTE],
      },
      {
        id: 'reco-attaque-repliee',
        libelle: 'vue Decks, la première recommandation ouverte, ses decks repliés',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, ...RECO_CONSULTER],
          ordinateur: [RECO_IMPORT, ...RECO_CONSULTER],
        },
        atteint: [RECO_IMPORTEES, ...RECO_LISTES],
      },
      {
        id: 'reco-attaque',
        libelle: 'vue Decks, la première recommandation ouverte, ses decks dépliés',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, ...RECO_CONSULTER, ...RECO_DEPLIER],
          ordinateur: [RECO_IMPORT, ...RECO_CONSULTER, ...RECO_DEPLIER],
        },
        atteint: [RECO_IMPORTEES, ...RECO_LISTES, ...RECO_DETAIL],
      },
      {
        id: 'reco-ajout-fenetre',
        libelle: 'vue Decks, « + Ajouter un counter » : la fenêtre d\'ajout, onglet capture',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, ...RECO_CONSULTER, { cliquer: RECO_AJOUTER_COUNTER }],
          ordinateur: [RECO_IMPORT, ...RECO_CONSULTER, { cliquer: RECO_AJOUTER_COUNTER }],
        },
        atteint: [RECO_FENETRE_AJOUT, { role: 'repere', nom: '[data-zone-capture]' }],
      },
      {
        id: 'reco-ajout-capture-refusee',
        libelle: 'fenêtre d\'ajout : une image qui n\'est pas l\'écran de préparation, lue dans le navigateur et refusée',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, ...RECO_CONSULTER, { cliquer: RECO_AJOUTER_COUNTER }, RECO_CAPTURE_REFUSEE],
          ordinateur: [RECO_IMPORT, ...RECO_CONSULTER, { cliquer: RECO_AJOUTER_COUNTER }, RECO_CAPTURE_REFUSEE],
        },
        atteint: [RECO_FENETRE_AJOUT],
      },
      {
        id: 'reco-ajout-mes-decks',
        libelle: 'fenêtre d\'ajout, onglet « Mes decks et équipes » : les decks d\'offense du compte (Mes équipes, vide au banc)',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, ...RECO_CONSULTER, { cliquer: RECO_AJOUTER_COUNTER }, { cliquer: RECO_ONGLET_MES_DECKS }],
          ordinateur: [RECO_IMPORT, ...RECO_CONSULTER, { cliquer: RECO_AJOUTER_COUNTER }, { cliquer: RECO_ONGLET_MES_DECKS }],
        },
        atteint: [RECO_FENETRE_AJOUT],
      },
      {
        id: 'reco-ajout-counter',
        libelle: 'vue Decks, « Deck vide » : le deck ajouté, ouvert en édition',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, ...RECO_CONSULTER, { cliquer: RECO_AJOUTER_COUNTER }, { cliquer: RECO_DECK_VIDE }],
          ordinateur: [RECO_IMPORT, ...RECO_CONSULTER, { cliquer: RECO_AJOUTER_COUNTER }, { cliquer: RECO_DECK_VIDE }],
        },
        atteint: [RECO_IMPORTEES, ...RECO_LISTES, RECO_COUNTER_EDITE],
      },
      {
        id: 'reco-noter',
        libelle: 'vue Decks, la fiabilité notée depuis la ligne : la première défense du deck, ses étoiles en flottant',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, ...RECO_CONSULTER, { cliquer: RECO_NOTER_DECKS }],
          ordinateur: [RECO_IMPORT, ...RECO_CONSULTER, { cliquer: RECO_NOTER_DECKS }],
        },
        atteint: [RECO_IMPORTEES, ...RECO_LISTES, RECO_CHOIX_FIABILITE],
      },
      {
        id: 'reco-confrontee',
        libelle: 'vue Decks, decks dépliés, « Confronter à mon compte » allumé : bilan, verdicts et leurs causes',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, { cliquer: RECO_OPTIONS }, { cliquer: RECO_CONFRONTER }, RECO_FERMER_PANNEAU, ...RECO_CONSULTER, ...RECO_DEPLIER],
          ordinateur: [RECO_IMPORT, { cliquer: RECO_CONFRONTER }, ...RECO_CONSULTER, ...RECO_DEPLIER],
        },
        atteint: [RECO_IMPORTEES, ...RECO_LISTES, { role: 'repere', nom: ':nth-match([data-bilan-analyse], 1)' }],
      },
      {
        id: 'reco-defense',
        libelle: 'recommandations importées, vue Défenses : la liste et le volet de la première',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, RECO_VUE_DEFENSES, { cliquer: RECO_PREMIERE_DEFENSE }],
          // Dans une fenêtre étroite, le volet s'ouvre aussi en touchant la défense.
          ordinateur: [RECO_IMPORT, RECO_VUE_DEFENSES, { cliquer: RECO_PREMIERE_DEFENSE }],
        },
        atteint: [RECO_IMPORTEES, RECO_CONTRES[1]],
      },
      {
        id: 'reco-defense-offense',
        libelle: 'vue Défenses, la première offense du volet ouverte sur place',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, RECO_VUE_DEFENSES, { cliquer: RECO_PREMIERE_DEFENSE }, { cliquer: RECO_OFFENSE_VOLET }],
          ordinateur: [RECO_IMPORT, RECO_VUE_DEFENSES, { cliquer: RECO_PREMIERE_DEFENSE }, { cliquer: RECO_OFFENSE_VOLET }],
        },
        atteint: [RECO_IMPORTEES, RECO_CONTRES[1]],
      },
      {
        id: 'reco-defense-ajout-counter',
        libelle: 'vue Défenses, « + Ajouter un counter » : l\'offense ajoutée contre la défense, ouverte en édition',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, RECO_VUE_DEFENSES, { cliquer: RECO_PREMIERE_DEFENSE }, { cliquer: RECO_AJOUTER_COUNTER }, { cliquer: RECO_DECK_VIDE }],
          ordinateur: [RECO_IMPORT, RECO_VUE_DEFENSES, { cliquer: RECO_PREMIERE_DEFENSE }, { cliquer: RECO_AJOUTER_COUNTER }, { cliquer: RECO_DECK_VIDE }],
        },
        atteint: [RECO_IMPORTEES, RECO_CONTRES[1], RECO_COUNTER_EDITE],
      },
      {
        id: 'reco-defense-ajout-fenetre',
        libelle: 'vue Défenses, la fenêtre d\'ajout : la défense visée par deux recommandations, laquelle choisir',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, RECO_VUE_DEFENSES, { cliquer: RECO_PREMIERE_DEFENSE }, { cliquer: RECO_AJOUTER_COUNTER }],
          ordinateur: [RECO_IMPORT, RECO_VUE_DEFENSES, { cliquer: RECO_PREMIERE_DEFENSE }, { cliquer: RECO_AJOUTER_COUNTER }],
        },
        atteint: [RECO_FENETRE_AJOUT, { role: 'texte', nom: 'Dans la recommandation' }],
      },
      {
        id: 'reco-defense-noter',
        libelle: 'vue Défenses, la fiabilité de la première offense notée sur place : le choix des étoiles en flottant',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, RECO_VUE_DEFENSES, { cliquer: RECO_PREMIERE_DEFENSE }, { cliquer: RECO_NOTER_DEFENSES }],
          ordinateur: [RECO_IMPORT, RECO_VUE_DEFENSES, { cliquer: RECO_PREMIERE_DEFENSE }, { cliquer: RECO_NOTER_DEFENSES }],
        },
        atteint: [RECO_IMPORTEES, RECO_CONTRES[1], RECO_CHOIX_FIABILITE],
      },
      // Le même fichier importé deux fois : il complète les trois listes (même
      // auteur, même nom), l'import propose de fusionner ou d'ajouter à part.
      {
        id: 'reco-fusion-choix',
        libelle: 'même fichier réimporté, choix « fusionner » ou « ajouter à part »',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, { cliquer: RECO_OPTIONS }, RECO_REIMPORT],
          ordinateur: [RECO_IMPORT, RECO_REIMPORT],
        },
        atteint: [RECO_FUSION_TITRE, RECO_FUSIONNER, RECO_A_PART],
      },
      {
        id: 'reco-fusion-faite',
        libelle: 'même fichier réimporté puis fusionné : rien de nouveau, rien de doublé',
        preparation: {
          telephone: [...RECO_IMPORT_TELEPHONE, { cliquer: RECO_OPTIONS }, RECO_REIMPORT, { cliquer: RECO_FUSIONNER }, RECO_FERMER_PANNEAU, RECO_VUE_DECKS],
          ordinateur: [RECO_IMPORT, RECO_REIMPORT, { cliquer: RECO_FUSIONNER }, RECO_VUE_DECKS],
        },
        atteint: [RECO_FUSION_FAITE, ...RECO_LA_LISTE],
      },
    ],
  },
  ouverture('compte-monstres', 'Mon compte — Monstres, Ma box', '#/compte/monstres/liste', MOTIFS_COMPTE, [
    '#/compte',
    '#/compte/monstres',
  ]),
  ouverture('compte-runes-resume', 'Mon compte — Runes, Résumé', '#/compte/runes/resume', MOTIFS_COMPTE, ['#/compte/runes']),
  ouverture('compte-runes-liste', 'Mon compte — Runes, Liste', '#/compte/runes/liste', MOTIFS_COMPTE),
  ouverture('compte-runes-courbes', 'Mon compte — Runes, Courbes', '#/compte/runes/courbes', MOTIFS_COMPTE),
  ouverture('compte-runes-comparaison', 'Mon compte — Runes, Comparaison', '#/compte/runes/comparaison', MOTIFS_COMPTE),
  ouverture('compte-runes-optimisation', 'Mon compte — Runes, Optimisation', '#/compte/runes/optimisation', MOTIFS_COMPTE),
  ouverture('compte-runes-meules', 'Mon compte — Runes, Meules', '#/compte/runes/meules', MOTIFS_COMPTE),
  ouverture('compte-runes-gemmes', 'Mon compte — Runes, Gemmes', '#/compte/runes/gemmes', MOTIFS_COMPTE),
  ouverture('compte-artefacts-resume', 'Mon compte — Artéfacts, Résumé', '#/compte/artefacts/resume', MOTIFS_COMPTE, [
    '#/compte/artefacts',
  ]),
  ouverture('compte-artefacts-liste', 'Mon compte — Artéfacts, Liste', '#/compte/artefacts/liste', MOTIFS_COMPTE),
  {
    id: 'compte-equipes',
    libelle: 'Mon compte — Mes équipes',
    hash: '#/compte/equipes/liste',
    alias: ['#/compte/equipes'],
    // Le détail d'une équipe : à 1 920, les cartes de runes en grille de
    // 3 × 2 à droite de la relique ; à 2 560, sur une seule rangée.
    tailles: [...TAILLES_PAR_DEFAUT,
      { id: 'bureau-1920', libelle: '1920×940', format: 'ordinateur', largeur: 1920, hauteur: 940, tactile: false },
      { id: 'bureau-2560', libelle: '2560×1300', format: 'ordinateur', largeur: 2560, hauteur: 1300, tactile: false }],
    motifs: [...MOTIFS_COMPTE, 'src/lib/equipes*', 'src/lib/sourcesEquipesEnregistrees', 'src/hooks/useEquipesEnregistrees'],
    etats: [
      DEFAUT,
      {
        id: 'imports',
        libelle: 'fenêtre d’import ouverte, sur l’onglet ouvert',
        preparation: {
          telephone: [{ cliquer: bouton('Importer une équipe') }],
          ordinateur: [{ cliquer: bouton('Importer une équipe') }],
        },
        atteint: [EQ_SOURCES],
      },
      {
        id: 'equipe-importee',
        libelle: 'une défense de siège importée, dans son onglet',
        preparation: EQ_IMPORT,
        atteint: [EQ_CARTE],
      },
      {
        id: 'detail',
        libelle: 'détail d’une équipe ouvert',
        preparation: { telephone: [...EQ_IMPORT.telephone, { cliquer: EQ_CARTE }], ordinateur: [...EQ_IMPORT.ordinateur, { cliquer: EQ_CARTE }] },
        atteint: [{ role: 'textbox', nom: 'Note' }, bouton('Toutes les équipes')],
      },
      {
        id: 'groupe',
        libelle: 'une équipe dans un groupe : l’en-tête du groupe dans la grille',
        preparation: { telephone: [...EQ_IMPORT.telephone, ...EQ_GROUPER], ordinateur: [...EQ_IMPORT.ordinateur, ...EQ_GROUPER] },
        atteint: [repere('[role="group"][aria-label="Groupe 1"]'), bouton('Exporter le groupe vers l’Optimizer')],
      },
      {
        id: 'groupe-conflits',
        libelle: 'un groupe dont deux équipes portent les mêmes monstres et pièces : le détail sous l’en-tête',
        preparation: { telephone: [...EQ_IMPORT.telephone, ...EQ_CONFLITS], ordinateur: [...EQ_IMPORT.ordinateur, ...EQ_CONFLITS] },
        atteint: [repere('[aria-label="Détail des conflits du groupe"]')],
      },
      {
        id: 'prepa-rta',
        libelle: 'onglet RTA : la prépa de la page RTA enregistrée',
        preparation: EQ_PREPA,
        atteint: [repere('article[aria-label="Prépa de la page RTA"]'), bouton('Nouvelle prépa')],
      },
      {
        id: 'import-groupe',
        libelle: 'fenêtre d’import : une défense et une offense de siège cochées, « Importer en groupe » et ce qu’elles portent à la fois',
        preparation: {
          telephone: [{ cliquer: bouton('Importer une équipe') }, ...EQ_TOUS_CONTENUS, { cliquer: repere('[role="dialog"] label:has-text("Défense 1")') }, { cliquer: repere('[role="dialog"] label:has-text("Offense 1")') }],
          ordinateur: [{ cliquer: bouton('Importer une équipe') }, ...EQ_TOUS_CONTENUS, { cliquer: repere('[role="dialog"] label:has-text("Défense 1")') }, { cliquer: repere('[role="dialog"] label:has-text("Offense 1")') }],
        },
        atteint: [bouton('Importer en groupe'), bouton('Importer séparément')],
      },
      {
        id: 'import-monstres',
        libelle: '« Importer des monstres » depuis une équipe ouverte : les portraits se choisissent',
        preparation: {
          telephone: [...EQ_IMPORT.telephone, { cliquer: EQ_CARTE }, { cliquer: bouton('Importer des monstres') }],
          ordinateur: [...EQ_IMPORT.ordinateur, { cliquer: EQ_CARTE }, { cliquer: bouton('Importer des monstres') }],
        },
        atteint: [{ role: 'dialog', nom: 'Importer des monstres' }],
      },
      {
        id: 'nouveau-groupe',
        libelle: '« Nouveau groupe » depuis la grille : le nom et les équipes de l’onglet à cocher',
        preparation: {
          telephone: [...EQ_IMPORT.telephone, { cliquer: bouton('Nouveau groupe') }],
          ordinateur: [...EQ_IMPORT.ordinateur, { cliquer: bouton('Nouveau groupe') }],
        },
        atteint: [{ role: 'dialog', nom: 'Nouveau groupe' }, { role: 'textbox', nom: 'Nom du groupe' }],
      },
      {
        id: 'renommer',
        libelle: '« Renommer » depuis le menu d’une carte : le nom actuel, prérempli',
        preparation: {
          telephone: [...EQ_IMPORT.telephone, ...EQ_RENOMMER],
          ordinateur: [...EQ_IMPORT.ordinateur, ...EQ_RENOMMER],
        },
        atteint: [{ role: 'dialog', nom: 'Renommer l’équipe' }, { role: 'textbox', nom: 'Nom de l’équipe' }],
      },
      {
        id: 'nouvelle',
        libelle: '« Nouvelle équipe » : le nom demandé, prérempli',
        preparation: { telephone: EQ_NOMMER, ordinateur: EQ_NOMMER },
        atteint: [{ role: 'dialog', nom: 'Nouvelle équipe' }, { role: 'textbox', nom: 'Nom de l’équipe' }],
      },
      {
        id: 'brouillon',
        libelle: '« Nouvelle équipe » : le brouillon, avant son deuxième monstre',
        preparation: {
          telephone: [...EQ_NOMMER, { cliquer: repere('[role="dialog"] button:has-text("Créer")') }],
          ordinateur: [...EQ_NOMMER, { cliquer: repere('[role="dialog"] button:has-text("Créer")') }],
        },
        atteint: [repere('[role="status"]:has-text("deux monstres")'), bouton('Ajouter un monstre')],
      },
      {
        id: 'retour-optimizer',
        libelle: 'exportée, puis « Mettre à jour depuis l’Optimizer » de retour dans Mes équipes',
        preparation: {
          telephone: [...EQ_IMPORT.telephone, ...EQ_EXPORTER, ...EQ_ALLER.telephone, ...EQ_METTRE_A_JOUR],
          ordinateur: [...EQ_IMPORT.ordinateur, ...EQ_EXPORTER, ...EQ_ALLER.ordinateur, ...EQ_METTRE_A_JOUR],
        },
        atteint: [{ role: 'dialog', nom: 'Mettre à jour depuis l’Optimizer ?' }],
      },
    ],
  },
  ouverture('bestiaire', 'Bestiaire', '#/bestiary', [
    'src/pages/BestiaryPage',
    'src/components/MonsterGrid',
    'src/components/FilterBar',
    'src/components/SearchBar',
    'src/components/MonsterDetailDialog',
    'src/components/MonsterCard',
    'src/components/FiltresAvances',
    'src/lib/filtresBestiaire',
    'src/components/account/Pager',
  ]),
  ouverture('mecaniques', 'Mécaniques', '#/mecaniques', ['src/pages/MechanicsPage']),
  ouverture('nouveautes', 'Nouveautés', '#/releases', ['src/pages/ReleasesPage', MOTIF_RELEASES]),
  ouverture('telecharger', 'Télécharger (site seulement)', '#/telecharger', [
    'src/pages/TelechargerPage',
    'src/lib/bureau',
    'src/components/IconesSystemes',
  ]),
  ouverture('parametres', 'Paramètres', '#/parametres', [
    'src/pages/SettingsPage',
    'src/lib/sectionsParametres',
    'src/components/SettingsMenu',
    'src/components/AccountImportControl',
  ]),
  {
    id: 'arene', libelle: 'Arène', hash: '#/arene/defense',
    motifs: ['src/pages/ArenePage', 'src/components/siege/SiegeBoard', 'src/components/siege/SiegeTeam'],
    etats: [
      DEFAUT,
      // L'onglet du bas « Arène » fait choisir l'arène : le panneau de
      // navigation à deux temps, sur ses deux groupes.
      {
        id: 'onglet', libelle: 'panneau de l’onglet du bas',
        preparation: {
          telephone: [{ cliquer: bouton('Arène') }],
          ordinateur: { nonExerce: 'la barre d’onglets n’existe qu’au format téléphone' },
        },
        atteint: {
          telephone: [{ role: 'dialog', nom: 'Arène' }, bouton('Arène dimensionnelle')],
          ordinateur: [],
        },
      },
    ],
  },
  ouverture('arene-dimensionnelle', 'Arène dimensionnelle', '#/arene-dimensionnelle/defense', ['src/pages/ArenePage']),
];

/** La suite d'étapes d'un état pour un format, ou son motif de non-exercice. */
export function preparationPour(etat: Etat, format: Format): Etape[] | NonExerce {
  return Array.isArray(etat.preparation) ? etat.preparation : etat.preparation[format];
}

/** La postcondition d'un état pour un format. */
export function atteintPour(etat: Etat, format: Format): Cible[] {
  return Array.isArray(etat.atteint) ? etat.atteint : etat.atteint[format];
}
