# Transverse

Les fonctionnalités partagées par plusieurs pages, documentées une seule fois ; chaque page y
renvoie au lieu de les redécrire.

## Le changement touche…

| Le changement touche… | Lire |
| --- | --- |
| `src/lib/speed.ts`, la vitesse de combat, un lead de vitesse | [feat-calcul-vitesse.md](feat-calcul-vitesse.md) |
| `src/hooks/useMonsters.ts`, `src/hooks/useCustomMonsters.ts`, `src/components/CreateMonster.tsx`, `src/components/MonsterAvatar.tsx`, le modèle `Monster` de `src/types.ts`, `scripts/fetch-monsters.mjs` | [feat-donnees-monstres.md](feat-donnees-monstres.md) |
| `src/lib/importAccount.ts`, `src/lib/applyAccount.ts`, `src/lib/accountStore.ts`, `src/components/AccountImportControl.tsx`, `src/components/AccountFreshness.tsx` | [feat-import-compte/](feat-import-compte/README.md) |
| `src/components/Sidebar.tsx`, `src/components/TopBar.tsx`, `src/components/MobileTabs.tsx`, `src/components/Palette.tsx`, `src/pages/SettingsPage.tsx`, le routage par hash de `src/App.tsx`, l'écran partagé (`src/lib/volets.ts`, `src/components/VoletEcran.tsx`, `src/ui/DeuxVolets.tsx`, `scripts/lib/postcssVolets.ts`) | [feat-navigation/](feat-navigation/README.md) |
| `src/hooks/useComboboxNav.ts`, une barre de recherche à suggestions | [feat-recherche-clavier.md](feat-recherche-clavier.md) |
| `src/components/FenetreImport.tsx`, `src/lib/fenetreImport.ts`, la fenêtre « Importer » de Mes équipes et de l'Optimizer | [feat-fenetre-import.md](feat-fenetre-import.md) |
| `src/i18n/`, `src/hooks/useLangue.ts`, `scripts/lib/regleTexteEnDur.mjs`, un texte affiché, le réglage « Langue » | [feat-langues.md](feat-langues.md) |
| `src/lib/session.ts`, `src/lib/sessionOptimizer.ts`, `src/hooks/useSessionEnCours.ts`, « Sauvegarder la session » | [feat-sauvegarde-session.md](feat-sauvegarde-session.md) |
| `bureau/travaux.ts`, le changement de compte dans l'application de bureau | [feat-travail-par-compte.md](feat-travail-par-compte.md) |

## Documents

| Document | Contenu |
| --- | --- |
| [feat-calcul-vitesse.md](feat-calcul-vitesse.md) | Le modèle de vitesse SW (base, runes, totem, lead, ticks) et son API `speed.ts`. **Source de vérité** pour RTA et Siège. |
| [feat-donnees-monstres.md](feat-donnees-monstres.md) | D'où viennent les monstres (SWARFARM), leur normalisation, le modèle `Monster`, les portraits et les monstres perso créés à la main. |
| [feat-import-compte/](feat-import-compte/README.md) | L'import d'un export de compte SWEX : box RTA, équipes de siège, **et** box 6★ + inventaire runes/artéfacts (page « Mon compte ») ; la persistance optionnelle du compte. |
| [feat-navigation/](feat-navigation/README.md) | La **barre latérale**, la barre supérieure, les **onglets mobiles**, la palette Ctrl K, la page Paramètres, l'**accent contextuel** (`--ctx`) qui prend la couleur de l'élément du monstre consulté, et l'**écran partagé** au bureau (deux pages côte à côte). |
| [feat-langues.md](feat-langues.md) | Les **langues de l'interface** (français, anglais) : le réglage « Langue » et la langue du navigateur au premier lancement, les dictionnaires de `src/i18n/`, les formats de nombres et de dates, ce qui est déjà traduit, et comment écrire un texte nouveau. |
| [feat-fenetre-import.md](feat-fenetre-import.md) | La **fenêtre d'import** partagée par Mes équipes et l'Optimizer : sources (decks du jeu, Mes équipes, Optimizer, recommandations), filtre par contenu, sélection d'équipes, de blocs ou de monstres, conflits, ce que produit l'import. |
| [feat-recherche-clavier.md](feat-recherche-clavier.md) | La navigation au clavier des **barres de recherche à suggestions** (↑/↓, Entrée sur l'élément surligné, Échap). Implémentation unique dans [useComboboxNav.ts](../../../src/hooks/useComboboxNav.ts), partagée par tous les champs de recherche. |
| [feat-sauvegarde-session.md](feat-sauvegarde-session.md) | La **sauvegarde de session** : ses accès (barre du haut, Ctrl+S, Paramètres, palette), la session en cours de l'application de bureau, le format `swblacksmith/session` (compte, travail, réglages, état des outils), ce qu'il refuse à la relecture, et où déclarer une clé nouvelle. |
| [feat-travail-par-compte.md](feat-travail-par-compte.md) | Dans l'application de bureau, **chaque compte garde son travail** : ce qui est propre à un compte ou commun, le rangement et la reprise au changement de compte, la conservation. |

Voir aussi, hors de ce dossier :

- [../bureau/](../bureau/README.md) — l'**application de bureau** (Electron, Windows et Linux) :
  ce qui diffère du site, la fenêtre, l'installeur, la publication au tag, la mise à jour, les
  données — et comment la vérifier (`bureau:preuve`).
- [../mobile/](../mobile/README.md) — l'**application Android** (Capacitor) : la construction de
  l'APK, ce qui diffère du site, le pont vers le code natif, le projet Android.
- [../compte/feat-calcul-runes.md](../compte/feat-calcul-runes.md) §6 — le
  moteur de recherche de builds (branch-and-bound, Web Worker) qu'utilise
  [../optimizer/](../optimizer/README.md).
- [03-developpeur/interface/](../../03-developpeur/interface/README.md) — mobile et bureau, le
  système visuel et les composants partagés.
