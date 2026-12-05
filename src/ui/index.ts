// Librairie UI de SW Blacksmith — le vocabulaire visuel commun à toute l'app
// (docs/04-decisions/adr/librairie-ui-par-axes.md).
//
// ⚠️ **Un composant dessiné ici ne se redessine nulle part ailleurs.** C'est la
// raison d'être de ce dossier : un changement demandé sur un bouton mobile doit
// se faire UNE fois et se voir sur les neuf pages, pas être repris fichier par
// fichier. L'app avait déjà tenté le coup avec un fichier de constantes de
// classes ([buttonStyles.ts](../components/buttonStyles.ts)) — sept fichiers
// l'importaient sur quarante qui dessinaient des boutons, parce qu'une constante
// se contourne d'un `className` sans que rien ne s'y oppose.
//
// ⚠️ **Un composant monte ici au DEUXIÈME usage, jamais au premier.** Remonter
// trop tôt fabrique une abstraction taillée pour un seul appelant, que le second
// fait éclater en options. C'est le trajet qu'ont suivi `Segmented` et
// `elementStyles` avant ce dossier.
//
// ⚠️ **Ces composants ne connaissent AUCUNE couleur en dur.** Ils ne parlent
// qu'en tokens (`bg-panel`, `text-ink-dim`, `border-accent`), donc les deux
// thèmes et les deux formats suivent sans qu'ils aient à les distinguer. Voir
// docs/03-developpeur/interface/, qui reste la source de vérité de ces valeurs.

// ⚠️ **Des AXES, pas un catalogue.** `ton` (couleur), `fond` (remplissage),
// `trait` (contour), `forme`, `taille` se choisissent SÉPARÉMENT : un bouton
// d'ajout en pointillés, un retrait plein en rouge et un filtre creux sont trois
// combinaisons, pas trois entrées à ajouter ici. Une librairie qui nomme ses
// styles par intention grossit d'une variante à chaque écran neuf ; celle-ci ne
// grossit que si un AXE manque.
export { default as Bouton, PRESSION } from './Bouton';
export type {
  BoutonProps,
  TonBouton,
  FondBouton,
  TraitBouton,
  FormeBouton,
  TailleBouton,
} from './Bouton';

// Bouton portant des ACTIONS ACCOLÉES à sa droite (une pilule de catégorie, une
// pilule de lead). ⚠️ Ce n'est pas un bouton de plus : c'est la forme que trois
// endroits redessinaient déjà à la main, dont deux avec le même bug de hauteur
// tactile.
export { default as BoutonGroupe } from './BoutonGroupe';
export type { BoutonGroupeProps } from './BoutonGroupe';

export { default as BoutonIcone } from './BoutonIcone';
export type { BoutonIconeProps } from './BoutonIcone';

export { default as Champ } from './Champ';
export type { ChampProps } from './Champ';

// Saisie sur PLUSIEURS lignes, trimée à la sortie comme `Champ` : l'axe que
// `Champ` (une ligne) ne couvre pas. Montée au deuxième usage : les consignes
// des recommandations, puis les notes du compte rendu de siège.
export { default as ZoneTexte } from './ZoneTexte';
export type { ZoneTexteProps } from './ZoneTexte';

// Surface qui FLOTTE au-dessus de la page, ancrée à ce qui l'a ouverte : popup,
// menu, liste de résultats. ⚠️ La seule chose de l'app qui ait droit à une ombre
// — et le seul endroit où se règle son `z-index`, qui est un ordre et non un
// nombre libre.
export { default as Flottant } from './Flottant';
export type { FlottantProps } from './Flottant';

// Le même, mais qui CHOISIT SON CÔTÉ en mesurant la place autour de son ancre.
// ⚠️ Pour ce qui est ancré à un élément dont la position varie — une tuile dans
// une grille, un badge au bout d'une ligne : ces ancres vont jusqu'aux bords de
// la page, où un flottant posé toujours du même côté se fait couper.
export { default as FlottantAuto } from './FlottantAuto';
export { default as Menu, HAUTEUR_EN_TETE } from './Menu';
export { default as BarreActions } from './BarreActions';
export type { BarreActionsProps } from './BarreActions';
export type { MenuProps, ElementMenu } from './Menu';
export type { FlottantAutoProps } from './FlottantAuto';

// Saisie NUMÉRIQUE bornée, avec ses deux flèches. ⚠️ Vivait dans `components/`
// alors que sept écrans l'utilisaient : sa place est ici.
export { default as NumberField } from './NumberField';

export { default as Selecteur } from './Selecteur';
export type { SelecteurProps } from './Selecteur';

// Liste À CHOIX MULTIPLES : fermée, le résumé de ce qui est choisi ; ouverte, une
// `Case` par option dans un flottant. ⚠️ L'axe que `Selecteur` (choix unique) ne
// couvre pas, sans la ligne entière que prend une rangée de `Pastille`.
export { default as SelecteurMultiple } from './SelecteurMultiple';
export type { SelecteurMultipleProps, OptionChoixMultiple } from './SelecteurMultiple';

export { default as Option } from './Option';
export type { OptionProps } from './Option';

// Choix UNIQUE en cadre : des options côte à côte dont une seule est enfoncée.
// ⚠️ L'axe que ni `Selecteur` (liste déroulante) ni `Option` (choix riche
// empilé) ne couvraient — à préférer à une rangée de `Pastille` quand les choix
// s'EXCLUENT, ce que le cadre commun dit sans un mot. Vivait dans `components/`
// avec neuf appelants.
export { default as Segmented } from './Segmented';

// De VRAIS onglets au-dessus d'un contenu : celui qui est ouvert se fond dans
// la ligne de base. ⚠️ Pas un `Segmented` (un mode dans une rangée de
// réglages) : les onglets disent quel contenu on regarde.
export { default as Onglets } from './Onglets';
export type { OngletOption, OngletsProps } from './Onglets';

export { default as Interrupteur } from './Interrupteur';
export type { InterrupteurProps } from './Interrupteur';

export { default as Vignette } from './Vignette';
export type { VignetteProps } from './Vignette';

// PASTILLE de filtre : la pilule à deux états d'une rangée de critères (élément,
// rareté, doublons). ⚠️ Distincte d'un `Bouton actif` — voir le composant : un
// bouton dit un mode, une pastille pose un filtre et vit en rangée. C'est la
// brique que `Bouton` annonçait sans qu'elle existe encore.
export { default as Pastille } from './Pastille';
export type { PastilleProps } from './Pastille';

// JETON : la pilule qui nomme un choix AJOUTÉ, avec sa croix pour le défaire (un
// set d'un combo, un monstre exclu). ⚠️ Distinct de `Pastille` — un filtre à
// deux états qu'on relâche en place — : un jeton n'existe que tant qu'il est là.
export { default as Jeton } from './Jeton';
export type { JetonProps } from './Jeton';

// NOTIFICATION « … · Annuler » : un geste qui se défait
// au lieu de se confirmer. Un fournisseur monté par App.tsx, `useNotifier()`
// pour annoncer. Voir docs/03-developpeur/interface/ § Notification « Annuler ».
export { FournisseurNotification, useNotifier } from './Notification';
export type { Annonce } from './Notification';

// SURFACE rendue cliquable (ligne de carte, poignée de glissement) : un
// <button> volontairement NU. Voir le composant — la nudité y est la règle, pas
// un oubli.
export { default as ZoneCliquable } from './ZoneCliquable';

// Tableau de données triable, tiré du tableau des résultats de l'Optimizer :
// en-têtes `Bouton`, colonne triée teintée, colonne du nom fixée, barre de taux.
export { default as Tableau, triApresClic } from './Tableau';
export type { TableauProps, ColonneTableau, ValeurTri, TriTableau } from './Tableau';
export type { ZoneCliquableProps } from './ZoneCliquable';

export { default as Case } from './Case';
export type { CaseProps } from './Case';

export { default as PiedDeDialogue } from './PiedDeDialogue';

// ⚠️ **`Modale` est la coquille de TOUTE boîte modale de l'app**, et elle vivait
// dans `components/` alors que deux écrans la recopiaient au lieu de l'importer.
// Ces copies perdaient EN SILENCE le piège à focus, le retour du focus à
// l'ouvreur, la fermeture à Échap et le blocage du défilement — rien ne le
// signalait à l'écran. C'est précisément ce qu'une coquille partagée existe pour
// empêcher, et le mettre ici est ce qui rend la copie moins tentante que
// l'import.
export { Modale, ConfirmDialog, PromptDialog, KeepAccountDialog } from './Dialogs';

// Panneau montant du TÉLÉPHONE. ⚠️ Ce n'est pas une modale : il coexiste avec la
// page, monte du bas et se pose SOUS les dialogues dans l'échelle des `z-index`.
export { default as MobileSheet } from './MobileSheet';

// Écran partagé, au BUREAU : deux zones et le séparateur qu'on glisse entre
// elles (react-resizable-panels), bornées chacune par une largeur minimale.
export { default as DeuxVolets } from './DeuxVolets';
export type { DeuxVoletsProps } from './DeuxVolets';
