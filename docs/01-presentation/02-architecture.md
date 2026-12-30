# Architecture

Comment l'app est construite, et quels fichiers ouvrir pour une demande donnée. Le comportement
attendu de chaque page est dans [02-app/](../02-app/README.md) : ici on dit *où*, pas *quoi*.

## Les modules

```mermaid
flowchart TD
  main["src/main.tsx<br/>migration du stockage, thème"] --> App["src/App.tsx<br/>shell : routage, nav, états remontés"]
  App --> Pages["src/pages/<br/>une page par route"]
  Pages --> Comp["src/components/<br/>composants par page"]
  Comp --> UI["src/ui/<br/>librairie d'interface"]
  App --> Hooks["src/hooks/<br/>état et persistance"]
  Pages --> Hooks
  Comp --> Lib["src/lib/<br/>calcul pur, testé"]
  Hooks --> Lib
  Hooks --> Workers["src/workers/<br/>recherche et classement de l'Optimizer"]
  Workers --> Lib
  Hooks --> Stockage[("localStorage<br/>IndexedDB")]
  Donnees[("public/data/<br/>données SWARFARM")] --> Hooks
```

- **Le calcul vit dans `src/lib/`**, en fonctions pures, sans React : il se vérifie isolément.
  Jamais de logique dans un composant.
- **L'état partagé entre pages est instancié dans `src/App.tsx`** puis passé en prop : c'est ce qui
  permet à un import de compte d'alimenter RTA, siège et compte d'un seul geste.
- **Le calcul lourd tourne hors du fil principal**, dans les Web Workers de `src/workers/`.
- **Les textes affichés viennent de `src/i18n/`**, un dictionnaire par langue lu par
  `useTraduction()` : [feat-langues.md](../02-app/transverse/feat-langues.md).

## Le chemin d'un import de compte

```mermaid
flowchart LR
  Export["export SW Exporter<br/>(.json)"] --> Bouton["src/components/<br/>AccountImportControl.tsx"]
  Bouton --> Orchestre["importAccount<br/>(src/App.tsx)"]
  Orchestre --> Parse["src/lib/importAccount.ts<br/>parseurs"]
  Parse --> Applique["src/lib/applyAccount.ts<br/>vers les états"]
  Applique --> RTA["prépa RTA"]
  Applique --> Siege["équipes de siège"]
  Applique --> Compte["Mon compte"]
  RTA --> Persist["usePersistence<br/>si « Garder mes données »"]
  Siege --> Persist
  Compte --> Persist
  Persist --> LS[("localStorage<br/>prépa, équipes")]
  Persist --> IDB[("IndexedDB<br/>compte")]
```

Détail : [transverse/feat-import-compte/](../02-app/transverse/feat-import-compte/README.md).

## Le site et les applications

```mermaid
flowchart LR
  Src["src/"] -->|"vite build"| Dist["dist/"]
  Dist -->|"main, à chaque fusion"| Site["site sur Vercel"]
  Dist --> Bureau["bureau/ (Electron)<br/>protocole app://swblacksmith/"]
  Dist -->|"cap sync"| Mobile["mobile/android (Capacitor)<br/>WebView d'Android"]
  Mobile -->|"Gradle"| Apk["APK de débogage"]
  Bureau -->|"electron-builder, au tag v*"| Installeurs["installeurs Windows et Linux<br/>(releases GitHub)"]
  Swex[("dossier SW Exporter")] -->|"bureau/swex.ts"| Bureau
```

La même app sert les trois. Le code propre au bureau vit dans `bureau/`, hors de `src/` : il tourne
dans Node. Côté page, `src/lib/bureau.ts` (`estBureau()`) dit si l'on est au bureau. Détail :
[bureau/](../02-app/bureau/README.md).

Le code propre à l'application Android vit dans `mobile/android`, hors de `src/` : un projet
Android que Capacitor remplit du build. Côté page, `src/lib/mobile.ts` (`estMobile()`) dit si l'on
est dans l'application, et porte ce qu'elle fait autrement que le site. Détail :
[mobile/](../02-app/mobile/README.md).

Le plugin SWEX du dépôt, **`plugin-swex/`**, tient le compte à jour pendant la partie
(`plugin-swex/source/etatDirect.ts` : le moteur, pur et testé), archive l'état du compte à chaque
connexion (`plugin-swex/source/archive.ts`), garde le contenu des combats de guilde
(`plugin-swex/source/guilde.ts`) et tient la saison de l'arène dimensionnelle
(`plugin-swex/source/dimension.ts`). L'app de bureau lit son fichier live (`bureau/swexLive.ts`) :
« Mon compte » en direct (`src/lib/compteDirect.ts`, `src/hooks/useCompteDirect.ts`) et « Mettre à
jour mon compte » (page SW Exporter) ; les équipes du jeu qui changent pendant la partie
(`bureau/swexEquipes.ts`) actualisent la prépa RTA, le siège et l'arène. Elle lit aussi ses fichiers de guilde (`bureau/swexGuilde.ts`) :
les sièges, relevés par `src/lib/siegeStatistiques.ts` ; l'archive du compte
(`bureau/swexHistorique.ts`) : l'historique des runes de Comparaison › Historique (hook
`useHistoriqueSwex`, `src/lib/historiqueRunes.ts`) ; et sa saison dimensionnelle
(`bureau/swexDimension.ts`) : la box, la défense et les attaques de l'arène dimensionnelle. Détail :
[feat-swex-direct.md](../02-app/bureau/feat-swex-direct.md),
[statistiques.md](../02-app/siege/statistiques.md).

## Le service Discord

```mermaid
flowchart LR
  Page["page Recommandations"] -->|"/api/discord/*"| Fonction["api/discord.mjs<br/>(fonction Vercel, Paris)"]
  Source["api/_source/ + src/lib/recoShare.ts"] -->|"npm run build (esbuild)"| Fonction
  Fonction -->|"API REST, jeton du bot ou du membre"| Discord[("salons blacksmith-reco…")]
  Fonction -->|"lecture d'un salon, 15 s"| CDN["CDN Vercel"]
```

Seule voie réseau de l'app, et seulement sur demande : se connecter à Discord, lire et publier les
recommandations d'une guilde, publier le compte rendu de siège d'un membre (n'importe quel salon
de texte ; `api/_source/service/compteRendu.ts` met le message en forme comme `/speedtune`, les
monstres en émojis du bot). Le service ne garde rien ; la session vit dans un cookie chiffré.
Détail : [service-discord.md](../02-app/siege/feat-recommandations/service-discord.md) ; décisions :
[local-par-defaut.md](../04-decisions/adr/local-par-defaut.md).

**Prototype** : une seconde fonction, `api/interactions.mjs`, répond à la commande Discord
`/speedtune` — la lecture d'une capture de l'écran de préparation de siège
(`src/lib/capture/`, partagée avec l'app ; le décodage Node dans `api/_source/capture/`), puis le
moteur de speed tuning de l'app (`api/_source/speedtune/`). Elle ne touche pas l'app : c'est le
joueur qui envoie sa capture à Discord. Détail :
[feat-discord-capture.md](../02-app/speed-tuning/feat-discord-capture.md).

## Le shell — `src/App.tsx`

Fichier central, gros et volontairement : il tient tout ce qui doit être partagé entre pages.

- **Routage** : `parseHash()` sur `window.location.hash`, sans router externe — table des adresses
  et garde-fou : [feat-navigation/barre-laterale-et-adresses.md](../02-app/transverse/feat-navigation/barre-laterale-et-adresses.md).
- **Nav** : barre latérale (`Sidebar`), barre supérieure (`TopBar`), onglets mobiles
  (`MobileTabs`), recherche de nav (`SidebarSearch`).
- **Écran partagé** (bureau) : l'adresse décrit le volet actif, l'état des volets
  (`useStickyState`, `src/lib/volets.ts`) tient l'autre ; `pageDe()` rend une page par
  volet, dans un `VoletEcran` (en-tête, verrou, « Options »), les deux posés dans
  `DeuxVolets`. Le responsive des pages suit leur volet par le plugin PostCSS
  `scripts/lib/postcssVolets.ts` : [ecran-partage.md](../02-app/transverse/feat-navigation/ecran-partage.md).
- **États instanciés ici puis passés en prop** : `useRtaState`, `useSiegeState`, `useSiegeRecos`,
  `useOptimizerState`, `useMonsters`, `useCustomMonsters`.
- **Fusion des monstres officiels et des monstres perso** (`allMonsters`), passée aux pages qui
  en ont besoin (RTA, Siège, Mon compte, Outils).
- **Import de compte global** (`importAccount`) et **`clearAllData()`**.
- **Sauvegarde de session** (`sauvegarderSession`, `sauvegarderSessionSous`, Ctrl+S) :
  [transverse/feat-sauvegarde-session.md](../02-app/transverse/feat-sauvegarde-session.md).

⚠️ **Cycle d'imports** : `src/pages/AccountPage.tsx` et `src/pages/OutilsPage.tsx` importent des
types depuis `src/App.tsx`. Un parcours automatique des dépendances depuis ces deux pages remonte
donc **toute la codebase** : se fier à la table « Par écran », pas à un arbre calculé.

⚠️ **`src/ui/index.ts` est un baril** : importer un seul composant depuis `src/ui/` fait apparaître
tous les autres dans n'importe quelle analyse de dépendances.

## Par écran — quoi ouvrir

| Écran | Route | Page | Composants propres | Fiche |
| --- | --- | --- | --- | --- |
| Accueil | `#/` | `src/pages/HomePage.tsx` | `src/components/accueil/ExemplesAccueil.tsx` (les vrais composants des outils en exemple), `src/lib/demoAccueil.ts` (leurs équipes de démo), `ElementIcon`, `src/data/releases.ts` | [accueil/](../02-app/accueil/README.md) |
| **RTA** | `#/rta`, `#/rta/ami` | `src/pages/RtaPage.tsx` | tout `src/components/rta/` | [rta/](../02-app/rta/README.md) |
| **Siège** | `#/siege/defense`, `/offense`, `/recommandations`, `/statistiques` | `src/pages/SiegePage.tsx` | tout `src/components/siege/` | [siege/](../02-app/siege/README.md) |
| **Mon compte** | `#/compte`, `/runes`, `/artefacts`, `/objectifs`, `/equipes` | `src/pages/AccountPage.tsx` ; « Objectifs » et « Mes équipes » : `ObjectifsSection` et `EquipesSection`, rendues par `App.tsx` avant elle | tout `src/components/account/` | [compte/](../02-app/compte/README.md) |
| **Outils** | `#/outils/optimizer`, `/speed-tuning`, `/calculateur-degats`, `/optimizer-donjon` | `src/pages/OutilsPage.tsx` | tout `src/components/outils/` | [outils/](../02-app/outils/README.md), [optimizer/](../02-app/optimizer/README.md), [speed-tuning/](../02-app/speed-tuning/README.md), [calculateur-degats/](../02-app/calculateur-degats/README.md), [optimizer-donjon/](../02-app/optimizer-donjon/README.md), [degats-reels/](../02-app/degats-reels/README.md) |
| Bestiaire | `#/bestiary` | `src/pages/BestiaryPage.tsx` | `MonsterGrid` (un bloc de tuiles), `MonsterCard` (la tuile), `FilterBar`, `FiltresAvances` (les paramètres avancés), `SearchBar`, `MonsterDetailDialog`, `Pager` | [bestiaire/](../02-app/bestiaire/README.md) |
| Paramètres | `#/parametres`, `/general`, `/donnees`, `/discord` | `src/pages/SettingsPage.tsx` ; les sections : `src/lib/sectionsParametres.ts` | `SettingsMenu`, `AccountImportControl`, `BlocApplication` (bureau) ; Discord : `src/components/parametres/ParametresDiscord.tsx`, `src/lib/salonsDiscord.ts`, `src/hooks/useReglagesDiscord.ts` | [feat-navigation/compte-et-parametres.md](../02-app/transverse/feat-navigation/compte-et-parametres.md), [parametres-discord.md](../02-app/transverse/feat-navigation/parametres-discord.md) |
| Mécaniques | `#/mecaniques` | `src/pages/MechanicsPage.tsx` | `src/i18n/articles/mecaniques.*.tsx` (l'article, un par langue), `src/components/mecaniques/blocs.tsx` | [mecaniques/](../02-app/mecaniques/README.md) |
| Nouveautés | `#/releases` | `src/pages/ReleasesPage.tsx` | `src/data/releases.ts`, `src/data/releases.en.ts` (un journal par langue) | [nouveautes/](../02-app/nouveautes/README.md) |
| Bot Discord | `#/bot-discord` | `src/pages/BotDiscordPage.tsx` | `src/lib/botDiscord.ts` (captures, étapes), `public/bot-discord/` (les captures), `inviterLeBot` de `DialoguesDiscord.tsx` | [bot-discord/](../02-app/bot-discord/README.md) |
| SW Exporter | `#/sw-exporter` | `src/pages/SwExporterPage.tsx` | `src/lib/pluginSwex.ts` (adresse du plugin), `src/components/MiseAJourPlugin.tsx` (notification d'un plugin à remplacer), `plugin-swex/` | [sw-exporter/](../02-app/sw-exporter/README.md) |
| Télécharger (site seulement) | `#/telecharger` | `src/pages/TelechargerPage.tsx` | `src/lib/bureau.ts` (`TELECHARGEMENTS`), `src/components/IconesSystemes.tsx` | [telecharger/](../02-app/telecharger/README.md) |
| Arène | `#/arene/defense`, `/offense`, `/interserveur` | `src/pages/ArenePage.tsx` | `SiegeBoard` et `SiegeTeam` en mode arène, `useEquipesArene` | [arene/](../02-app/arene/README.md) |
| Arène dimensionnelle | `#/arene-dimensionnelle/defense`, `/offense`, `/runes` | `src/pages/ArenePage.tsx` | `SiegeBoard` en mode arène, `useEquipesArene('dimension-defense' \| 'dimension-offense')` ; `RunesDimensionPage` (`RunesList`, `useRunesDimension`) | [arene-dimensionnelle/](../02-app/arene-dimensionnelle/README.md) |

### Détail des écrans denses

**RTA** — `src/pages/RtaPage.tsx`, puis dans `src/components/rta/` :

| Fichier | Rôle |
| --- | --- |
| `RtaSection.tsx` | une section (groupe classé) et ses cartes |
| `RtaCard.tsx` | la carte d'un monstre : vitesse, tick, équipement |
| `CategoryBar.tsx` | barre des catégories, création et édition, choix des monstres |
| `CategoryRing.tsx` | l'anneau de couleurs d'une carte |
| `TurnOrder.tsx` | ordre de tour calculé |
| `RtaSearch.tsx` | ajout d'un monstre à la prépa |
| `RtaBackupBar.tsx` | sauvegarde, restauration, partage, import |
| `RtaAmiSection.tsx` | le sous-onglet « Ami » : ouvre le fichier (prépa exportée **ou** export SWEX), ou l'invite |
| `RtaFriendView.tsx` | lecture d'une prépa partagée |
| `RtaValidationReport.tsx` | rapport de lecture d'un fichier, **partagé** par la barre de sauvegarde et le sous-onglet Ami |
| `DesyncBadge.tsx` | la vitesse saisie ≠ les runes importées |

Hooks : `useRtaState`, `useRtaCategories`, `useRtaBackup`, `useRuneMetric`, `useOvercapDisplay`,
`useStickyState`. Lib : `rtaShare`, `speed`, `stats`, `gearSync`, `artifacts`, `monsterForms`.

**Siège** — dans `src/components/siege/` : `SiegeBoard.tsx` (défense et offense), `SiegeStatistiques.tsx`
(les sièges joués, hook `useSiegesSwex` ; ses vues d'ensemble `SiegeVueEnsemble.tsx` pour la guilde
et `SiegeVueMembre.tsx` pour un membre, leurs pièces de graphe `SiegeGraphes.tsx`, le comparatif des
guildes d'un siège `SiegeComparatif.tsx`, l'onglet « Carte » `SiegeEnDirect.tsx` (la carte
`SiegeCarte.tsx`, la frise `SiegeFrise.tsx`, le journal `SiegeJournal.tsx` ; une tour et un joueur :
`SiegeTour.tsx` ; un combat, ici et dans le détail : `SiegeCombat.tsx`), une offense contre une
défense (trois onglets : les deux, l'offense seule, la défense seule), ouverte d'un combat du détail
`SiegeFaceAFace.tsx`, l'ajout d'un combat gagné à une recommandation
`AjoutOffenseReco.tsx`, le compte rendu d'un membre `SiegeCompteRendu.tsx` — hook
`useComptesRendusSiege`, lib `compteRenduSiege` ; les sièges sur Discord : la source et l'état de
Discord `SiegeSourcesDiscord.tsx`, la publication `SiegePublication.tsx` — hook `useSiegesDiscord`,
lib `siegePublie`), `SiegeTeam.tsx`,
`RecoBoard.tsx` (recommandations : la page et ses deux vues), `VoletDefenses.tsx` (la vue Défenses),
`ListeRecos.tsx` (la liste de la vue Decks), `RecoCard.tsx` (le volet d'une recommandation, la ligne
d'un deck), `AjoutCounter.tsx` (« + Ajouter un counter » : capture, mes decks et équipes, deck
vide), `ChoixFusionRecos.tsx` (fusionner ou ajouter à part un import qui complète une
recommandation), `EtoilesFiabilite.tsx` (la fiabilité d'un deck contre une défense, en étoiles),
`LeadPill.tsx`. Hooks `useSiegeState`, `useSiegeRecos`. Lib `recoMatch`, `recoSearch`, `recoShare`,
`recoFromSiege` (un deck depuis un deck d'offense ou une équipe de Mes équipes), `ajoutOffenseReco`
(une offense venue d'ailleurs — un combat gagné des statistiques, une équipe de Mes équipes — ajoutée à
une recommandation en un geste, sans doublon), `recoDefenses` (les
défenses visées de toutes les recommandations, calculées à partir des decks, et la clé d'une équipe
que la fusion reprend), `src/lib/capture/` (la lecture de capture du bot, partagée avec l'app : un counter lu
sur une capture, dans un Web Worker), `recoFusion` (la fusion d'un import), `pagesRecos` (une page de decks à la fois), `ownedBuilds`, **`siegeStatut`** (le statut
vert / orange / rouge d'une équipe en mode « Vérifier mes tick ATB » — pur et testé, il ne vit pas
dans la carte).

**Mon compte** — dans `src/components/account/`, `RunesSection.tsx` et `ArtifactsSection.tsx`
sont les deux racines ; dessous : `RunesList`, `RunesSummary` + `BuildsRapides`, `RunesCurve` +
`CurveChart` + `curveColors`, `RunesCompare`, `RunesOptim` + `FenetreRunesExclues`, `SetFilter`, `SlotFilter`,
`SubSearchBar` + `SubSearchDialog`, `Pager`, `SummaryBits`, `ArtifactsList`, `ArtifactsSummary`,
`ArtifactsTop`, `ObjectifsSection` (la section Objectifs : ses vues Résumé, Runes et Artéfacts
dans `VueObjectifs`, son Réglage dans `src/components/ReglagesObjectifs.tsx`) ; « Mes équipes » dans `src/components/account/equipes/` : `EquipesSection` (racine), `CarteEquipe`,
`DetailEquipe`, `AjoutMonstreModale` ; la fenêtre « Importer » est `src/components/FenetreImport.tsx`,
partagée avec l'Optimizer (modèle pur `src/lib/fenetreImport.ts`).
Lib `accountStore` (IndexedDB), `accountViews`, `runeSort`, `runeOptim`, `runeCourbes`, `buildsRapides`,
`objectifsCompte` (objectifs du compte : défauts, fichier, scores), `farmObjectifs` (où farmer :
les drops des donjons de Cairos, le Raid des mondes pour les meules, la part acquise et le manque de chacun),
`artifactsTop`, `monsterSort`, `crafts`, `historiqueRunes` (un état de l'archive du plugin, pour
Comparaison › Historique ; hook `useHistoriqueSwex`) ; « Mes équipes » : `equipesEnregistrees`
(modèle pur), `equipesStore` (sa base IndexedDB), `equipesFichier`, `sourcesEquipesEnregistrees`
(équipement d'un monstre ajouté, imports), `importEquipesEnregistrees` (aller-retour avec
l'Optimizer) ; hook `useEquipesEnregistrees`.

**Optimizer** — dans `src/components/outils/` : `OptimizerSection.tsx` (racine),
`MonsterSourcePicker` (recherche — deux modes, bestiaire ou compte réel), `OptimizerListPicker`
(listes de travail), `SetComboPicker`, `BuildCandidateCard`, `SaisieAdversaire` (l'adversaire des
dégâts réels en parties, calcul dans `src/lib/saisieAdversaire.ts`), `TableauStatsEnParties` (le
tableau Base, Runes, Lead, Invoc., Total, partagé avec le Calculateur de dégâts) — fiche :
[optimizer/ecran/](../02-app/optimizer/ecran/README.md). Hooks `useOptimizerState` +
`useBuildOptimSearch` (saisie et recherche, jamais persistées) et `useOptimizerLists` (listes de
travail créées par l'utilisateur + runes validées scopées par liste — seul état PERSISTÉ de
l'écran — fiche : [optimizer/feat-listes-et-reservation.md](../02-app/optimizer/feat-listes-et-reservation.md)).
Moteur `src/lib/runeBuildOptim.ts`, ses noyaux sur tableaux typés (`constructionRapide.ts`,
`appariementRapide.ts`, `validationRapide.ts`, `appariementRapideParallele.ts`, `travailleurAppariement.ts`) et son orchestration hors Worker
(`rechercheRunes.ts`), exécuté dans `src/workers/runeBuildOptim.worker.ts`,
`src/workers/buildHalf.worker.ts` et, au-delà du seuil, `src/workers/appariementRapide.worker.ts`
— [03-developpeur/optimizer/](../03-developpeur/optimizer/README.md).
Les demi-builds de l'écran restent en colonnes typées
(`src/lib/demiBuildsTypes.ts`) de la construction à l'appariement ; les
adaptateurs objets servent le CLI et les références de contrôle.
⚠️ Disposition mobile dédiée pour « Monstre & équipement » seul — le reste de l'écran n'est pas
encore audité en mobile.

Les cartes de la grille des réglages du téléphone vivent dans `src/components/outils/optimizer/`,
une par fichier, sans état propre : `OptimizerSection` garde l'état et la logique et les leur
passe par props. « Monstre & équipement » (`MonstreEquipement`, avec
`MonstreEquipementTelephone`, `BandeauBuildValide`, `BoutonValiderBuild` ; la liste de travail
`MonstresDeLaListe` — zone C —, le
sélecteur de listes `SelecteurListes`), « Critères de recherche » (`CriteresRecherche` :
`SetDeRunes`, `StatPrincipaleImposee`, `Conditions`), « Artéfacts et relique »
(`ArtefactsEtReliques`, `MeilleursArtefacts`, `Relique`), `CarteEtatMonstre`, l'estimation
(`EstimationPool`), et le panneau « Options de recherche » (`OptionsRechercheTelephone`), qui
porte « Exclusion de runes » (`ExclusionRunesContenu`, `RunesDejaUtilisees`,
`ExclusionMonstrePrecis`, `RunesImposees`, `TitreExclusionRunes`) et « Réglages avancés »
(`ReglagesAvancesContenu`, `TitreReglagesAvances`). Le bureau reprend une partie de ces cartes
dans ses propres boîtes (ci-dessous), dont l'exemplaire et sa fiche (`ExemplaireEtFiche`). Les gestes restent dans
`OptimizerSection`, nommés et passés aux cartes (`choisirMembreDeLaListe`,
`choisirExemplaireZoneD`, `choisirSetsRecherches`). Constantes
partagées : `src/components/outils/optimizer/constantes.ts` ; types :
`src/components/outils/optimizer/types.ts`.

Au format bureau, `OptimizerSection` rend la page en colonnes
([02-app/optimizer/ecran/](../02-app/optimizer/ecran/README.md)) par `PageBureau`
(`src/components/outils/optimizer/bureau/PageBureau.tsx`) : largeur de conteneur mesurée,
trois configurations (« Monstre », le groupe des trois onglets de réglages, large ou non, et
les résultats ; ou « Monstre » et un groupe de quatre onglets, les résultats en dernier), page
à hauteur de fenêtre partout. Le cadre de chaque colonne reste fixe, son contenu défile seul
dedans ;
les places, les seuils calculés et la résolution de l'onglet ouvert viennent de
`src/lib/optimizerColonnes.ts`. Le groupe utilise `Onglets` de `src/ui/`, et son état reste
local à `OptimizerSection`, guidages vers Critères et Options compris. Le téléphone
garde la grille des cartes ci-dessus. Les boîtes de cette page vivent dans
`src/components/outils/optimizer/bureau/` : la liste de
travail (`ListeDeTravailBureau`) puis la fiche repliée (`ExemplaireBureau`) dans « Monstre »,
en onglets quand la place verticale manque (`hauteurListe.ts` : la hauteur laissée à la
liste) ;
dans l'onglet « Critères », le set de runes compact ou déplié (`SetDeRunesCompact`), les principales
imposées (`PrincipalesImposeesBureau`), les conditions (`ConditionsBureau`), l'état du monstre
réduit aux buffs et au lead (`EtatMonstreEssentiels`) ; dans l'onglet
« Artéfacts », la carte des artéfacts et de la relique (`ArtefactsEtReliqueBureau`) et
celle des meilleurs artéfacts (`MeilleursArtefactsBureau`) ; dans l'onglet « Options »,
les sets d'aura (`SetsAuraBureau`), l'exclusion de runes (`ExclusionRunesBureau`) et les
réglages avancés (`ReglagesAvancesBureau`), en ligne ; dans la colonne ou l'onglet des résultats,
le bloc « Objectif et Rechercher » à une forme (`ObjectifEtRechercherBureau`),
puis les résultats (`ResultatsBureau`, autour des composants des
résultats plus bas). Elles se voient seules et assemblées dans les trois configurations
dans la vue de développement `#/outils/optimizer/gabarits`
(`src/components/outils/optimizer/gabarits/`, adresse dans `src/lib/optimizerGabarits.ts`) :
[03-developpeur/vue-des-gabarits.md](../03-developpeur/vue-des-gabarits.md).

Sous la grille, même dossier, même règle : « Objectif de recherche » et les actions
(`ObjectifEtActions` : Rechercher, Exporter, Importer, Arrêter), la progression, l'échec et le
refus, avec la barre d'appariement (`ProgressionRecherche`), le message d'import d'une recette
(`MessageImportRecette`), l'en-tête des résultats — compte confirmé,
tri, ligne de la file de vérification ou avis de page interrompue, choix cartes / tableau,
« Filtrer l'affichage », ligne de comptes, ligne de raison — (`EnteteResultats`), la grille
Min / Max des filtres d'affichage (`FiltresResultats`, flottant au bureau, panneau au
téléphone), la bande des têtes de tri (`TetesDeTri`), le tableau des résultats
(`TableauResultats`), les blocs de 0 résultat (`DiagnosticsSansResultat` : `DiagnosticFaisabilite`,
`DiagnosticApprofondi`, `QuasiSucces`), `AvisRechercheTronquee`, la grille des cartes
(`GrilleResultats`), les lignes compactes des builds épinglés au-dessus d'elle (`ListeEpingles`),
`PaginationResultats` et les confirmations de libération
(`ConfirmationsLiberation`). Ce que reçoit chaque carte (`proprietesCarte`) et la création
d'une liste depuis sa fenêtre (`creerListeDepuisDialogue`) restent calculés par l'écran.

Autour de la liste, dans le même dossier : `OptimizerBackupBar` (point de sauvegarde des listes :
sauvegarder, reprendre), `OptimizerCreateListDialog` (création d'une liste et choix de son contenu
Guilde / Donjon / Arène / Autre), `OptimizerEquipeDialog` (édition des membres et du leader d'une équipe
de la liste), `OptimizerImportButton` (« Importer une équipe ou un monstre avec ses runes » : la fenêtre d'import commune, sur Mes équipes,
les decks du jeu et les recommandations, vers la liste active ou une nouvelle liste), `OptimizerImportRapport` (modale du rapport d'un import,
montée par `App`), `OptimizerLeadInactif` (l'icône ⚠ qui dit pourquoi le lead d'un membre ne
s'applique pas).

**Speed tuning** — `src/components/outils/SpeedTuningSection.tsx` (racine) ne fait que **rendre** :
aucune règle métier n'y vit. Le modèle de l'écran (une `Ligne` = un monstre posé dans un camp, et
tout ce qu'on en déduit — vitesse de combat, sort actif, entrée du moteur, référence, estimations)
est dans `src/lib/speedTuneLignes.ts` ; l'état, les actions et les dérivées sont dans
`src/hooks/useSpeedTune.ts`. Un champ qui manque à l'un des deux écrans se voit donc en test, pas à
l'œil. Les vues de résultat (repère des ticks, ordre de tour, barre d'action par tick) sont dans
`src/components/outils/speedTune/VuesSpeedTune.tsx`, partagées avec l'accueil. Calcul pur `src/lib/speedTune.ts` (règle des ticks, simulation « un seul monstre par tick »
et verdict de chaîne « le combo passe-t-il ? » + vitesses requises), vitesse de combat via
`src/lib/speed.ts`. S'ouvre aussi **en modale depuis un deck de siège**
(`src/components/outils/SpeedTuneModale.tsx`, monté par `src/components/siege/SiegeBoard.tsx`) :
même composant, mêmes réglages — la page dessous ne bouge pas, fermer rend sa place. Ouverte depuis une
équipe de l'Optimizer, elle travaille sur un état à part (clés `speedTune.optimizer.`). Ne dépend pas
d'un compte importé — mais sait **importer une équipe de siège** dans « Ton équipe »
(`src/lib/speedTuneDeck.ts`) et **lire le kit** des monstres pour en déduire boosts de barre et
buffs de vitesse (`src/lib/speedTuneKit.ts`, d'après `public/data/skills`). Analyse poussée (ordre
imposé + sort de chacun) dans le même moteur. Tout est testé dans `tests/speed-tune.test.ts`.

**Calculateur de dégâts** — `src/components/outils/calculateur/CalculateurSection.tsx` (racine : elle
porte l'état, charge les fiches de compétences, rassemble les équipements connus ; `CalculateurVue`
rend l'écran) ne fait que **rendre**, avec `FicheMonstre.tsx` (la fiche d'un des deux monstres),
`EtatDefenseur.tsx` (PV restants, boucliers, réductions, allié, buff Renvoi de dégâts) et
`ResultatCoup.tsx` (le résultat, au téléphone et à l'ordinateur). L'état est dans
`src/lib/calculateurFiche.ts` et `src/hooks/useCalculateurDegats.ts`, le calcul dans
`src/lib/calculateurDegats.ts`, ce que l'écran en écrit dans `src/lib/calculateurAffichage.ts`. Il
reprend la carte « Dégâts réels » et la carte « État de mon monstre » de l'Optimizer, la fenêtre
d'import commune et le choix d'équipement de Mes équipes. Ne dépend pas d'un compte importé
([calculateur-degats/feat-ecran.md](../02-app/calculateur-degats/feat-ecran.md)).

**Optimizer de donjon** — `src/components/outils/donjon/OptimizerDonjonSection.tsx` (racine : elle
porte l'état, charge les vagues et les fiches de compétences, pilote le Worker ;
`OptimizerDonjonVue` rend l'écran) et `ResultatDonjon.tsx` (verdict, builds, déroulé du combat) ne
font que **rendre**. Tout le calcul est dans `src/lib/donjon/` : les vagues (`donjons.ts`, d'après
`public/data/donjons.json`), ce que la fiche d'un monstre apporte au combat (`kit.ts`), le niveau de
ses sorts (`niveauxSorts.ts`), le combat simulé (`combat.ts`), les objectifs et leur verdict
(`scenario.ts`), le jeu de vitesses (`vitesses.ts`), la recherche des builds de l'équipe
(`recherche.ts`) et l'état de l'écran (`etat.ts`). La recherche tourne dans `src/workers/optimizerDonjon.worker.ts`. Il ne porte ni
formule de dégâts ni moteur : il enchaîne le Calculateur de dégâts, le speed tuning et la recherche
de l'Optimizer. Demande un compte importé
([optimizer-donjon/](../02-app/optimizer-donjon/README.md)).

## `src/ui/` — la librairie partagée

**Rien ne se redessine ailleurs.** Ces composants combinent des **axes** (`ton` × `fond` × `trait` ×
`forme` × `taille`) plutôt que des variantes nommées. Règles et choix :
[03-developpeur/interface/librairie-ui/](../03-developpeur/interface/librairie-ui/README.md).

| Fichier | Ce que c'est |
| --- | --- |
| `Bouton.tsx` | **la fondation** — tous les axes, la constante `PRESSION` |
| `BoutonGroupe.tsx` | le bouton des **rangées** : libellé + icône optionnelle à gauche + actions optionnelles à droite |
| `BoutonIcone.tsx` | préréglage carré, `libelle` obligatoire (→ `aria-label` + `title`) |
| `Vignette.tsx` | case **sélectionnable** d'une grille ; la `teinte` vient de l'appelant |
| `Pastille.tsx` | **pilule de filtre** à deux états d'une rangée de critères (élément, rareté, doublons) ; teinte optionnelle fournie par l'appelant |
| `Onglets.tsx` | de **vrais onglets** côte à côte au-dessus d'un contenu, un seul ouvert, fondu dans la ligne de base ; clavier ← → |
| `ZoneCliquable.tsx` | une **surface** rendue cliquable (ligne dépliante, poignée) |
| `Champ.tsx` / `NumberField.tsx` | saisie texte / numérique (⚠️ jamais `type="number"`) |
| `ZoneTexte.tsx` | saisie sur **plusieurs lignes**, trimée à la sortie comme `Champ` |
| `Selecteur.tsx` | liste déroulante |
| `SelecteurMultiple.tsx` | liste à **choix multiples** : fermée, le résumé des choix ; ouverte, une `Case` par option dans un flottant |
| `Case.tsx` / `Interrupteur.tsx` | à cocher / à glissière |
| `Option.tsx` | choix riche : icône + titre + explication ; action optionnelle juste à droite du titre (`actionTitre`, hors du bouton principal : le « ? » d'une prose de sort) |
| `Dialogs.tsx` | `Modale` (portalisée), `ConfirmDialog`, `PromptDialog`, `KeepAccountDialog` |
| `PiedDeDialogue.tsx` | la rangée d'actions d'un dialogue |
| `Flottant.tsx` / `FlottantAuto.tsx` | surface ancrée ; la variante **mesure et choisit son côté avant peinture** |
| `MobileSheet.tsx` | panneau d'actions mobile (`data-tiroir`) ; aussi au bureau, ouvert depuis un volet étroit de l'écran partagé |
| `DeuxVolets.tsx` | les deux zones de l'écran partagé et le séparateur qu'on glisse entre elles (`react-resizable-panels`) |
| `index.ts` | baril de réexport |

**Hors librairie mais partagés** (`src/components/`) : `Segmented`, `Switch`, `SearchBar`,
`FilterBar`, `MonsterCard`, `MonsterGrid`, `MonsterPicker`, `MonsterAvatar` (⚠️ **le seul
dessin** du portrait de monstre et de ses pastilles en coin, repères `data-portrait` /
`data-pastille` compris), `MonsterGear`, `MonsterDetailDialog`, `CreateMonster`, `AccordionGrid`, `StatPanel`, `PieceDetail` (⚠️ **la
coquille unique** des fiches de rune ET d'artéfact), `RuneIcon`, `SetsPortes` (⚠️ **la seule
rangée** des sets portés par un monstre : taille, espacement et marge par écran, et l'option
`troisSetsSerres`, trois sets à 10 px collés au doigt), `RuneSlotIcon`, `RuneWheel`,
`ArtifactIcon`, `ArtifactFrameIcon`, `ArtifactSlots`, `BoutonSensTri`, `ElementIcon`,
`IconePrincipale` (l'icône en couleur de la principale d'un artéfact : Top 10 par propriété,
objectifs), `InventaireIcon`, `CollabPortrait`, `HelpPopover`, `BoutonVueEntiere` (« Revenir à
la vue entière » d'un graphe zoomable, toujours affiché, désactivé à la vue entière).

⚠️ **Frontière interface / jeu** : les composants de `src/ui/` suivent la règle du contour unique de
1 px. Runes, artéfacts et reliques se marquent **comme dans le jeu** (halo, éclat) et en sont
exemptés.

## Hooks — `src/hooks/`

| Hook | Rôle |
| --- | --- |
| `useMonsters` / `useCustomMonsters` | données SWARFARM / monstres créés à la main |
| `useRtaState`, `useRtaCategories`, `useRtaBackup` | état de la prépa RTA |
| `useSiegeState`, `useSiegeRecos`, `useGestesDeck` | défense/offense, recommandations, édition d'un deck recommandé |
| `useOptimizerState`, `useBuildOptimSearch` | réglages et recherche de l'Optimizer |
| `useOptimizerLists` | listes de travail + runes validées — SEUL état de l'Optimizer qui persiste sur disque, contrairement à `useOptimizerState` |
| `usePersistence` | **un seul interrupteur** pour toute conservation ; ⚠️ aucun hook n'appelle `localStorage.setItem` directement ; clés préfixées `swblacksmith-`, migrées depuis l'ancien nom par `src/lib/migrationStockage.ts` (premier import de `src/main.tsx`) |
| `useStickyState` | état conservé en mémoire à travers la navigation, sans persister |
| `useSessionEnCours`, `useEtatSession` | la session en cours de l'application de bureau (`null` sur le site), redit « Garder mes données » au bureau ; l'état complet, dossier SW Blacksmith compris |
| `useRuneMetric`, `useOvercapDisplay`, `useTheme` | réglages globaux (menu ⚙) |
| `useLangue`, `useTraduction` | réglage global de la langue ; la langue affichée et ses textes (dictionnaires de `src/i18n/`) : [feat-langues.md](../02-app/transverse/feat-langues.md) |
| `useMediaQuery` | une media query lue depuis React ; ⚠️ dans un volet de l'écran partagé, une requête de largeur répond selon le volet (`LargeurVolet`) |
| `useScrollBloque` | ⚠️ **compteur de verrous** — blocage du défilement, verrou `position: fixed` sur `body` (iOS ignore `overflow: hidden` au toucher) ; `remonterEnHaut` ramène la page en haut à chaque changement d'écran, verrou compris |
| `useZoomGraphe` | zoom et déplacement d'un graphe : la vue (`useVueGraphe`) et les gestes (`useGestesGraphe` : molette, glisser à la souris, pincement si l'appelant le permet), calcul dans `src/lib/zoomGraphe.ts` ; « Revenir à la vue entière » est `src/components/BoutonVueEntiere.tsx`. Branché sur `CurveChart` et les graphes du Siège ([courbes.md](../02-app/compte/feat-runes/courbes.md), [statistiques.md](../02-app/siege/statistiques.md)) |
| `useClavierOuvert` | clavier virtuel déployé ? via `visualViewport` |
| `useComboboxNav` | ↑/↓/Entrée/Échap des barres de recherche à suggestions |
| `useSpeedTune` | ⚠️ **tout** l'état, les actions et les dérivées du speed tuning — la page ne fait que rendre |
| `useCalculateurDegats`, `useDetailMonstre` | l'état gardé du Calculateur de dégâts (relu par `lireEtatCalculateur`) ; la fiche de compétences d'un monstre, jamais celle d'un autre pendant le chargement |
| `useOptimizerDonjon.ts` | l'Optimizer de donjon : `useEtatDonjon` (l'état gardé, relu par `lireEtatDonjon`), `useDonneesDonjons` (les vagues), `useDetailsMonstres` (les fiches de compétences d'une liste d'espèces), `useRechercheDonjon` (le Worker : une demande à la fois, étapes, arrêt) |
| `useDonneesKit` | charge kits, sorts et passifs d'une poignée de monstres (outil **et** siège, un seul chemin) |
| `useAdversaireReference` | réglage global : toujours poser l'adversaire de référence en face |
| `useBuildsRapides` | réglage global : les combinaisons et le nombre de builds du bloc « Builds les plus rapides » (Résumé des runes) |
| `useObjectifsCompte` | réglage global : les objectifs du compte (Mon compte › Objectifs › Réglage), lus par les vues de la section |
| `useFormeResultats` | réglage : les résultats de l'Optimizer en cartes ou en tableau (bureau) |
| `useEtatSwex` | l'état du dossier SW Exporter au bureau, lu par les Réglages et par `SidebarCompte` |
| `useCompteDirect` | le compte en direct du plugin SWEX au bureau, pour « Mon compte » seulement ; l'interrupteur « Direct » et « Mettre à jour mon compte » par `DirectSwexContext` |

## Calcul — `src/lib/`

Fonctions **pures**, testables sans rendu. C'est ici que va toute logique, jamais dans un composant.

| Domaine | Fichiers |
| --- | --- |
| Vitesse & stats | `speed.ts` (source de vérité), `stats.ts` |
| Speed tuning | `speedTune.ts` (moteur de ticks), `speedTuneLignes.ts` (modèle de l'écran), `speedTuneAuto.ts` (analyse partagée outil/siège), `speedTuneKit.ts` + `speedTunePassif.ts` (lecture des kits), `speedTuneDeck.ts` (import d'un deck), `sortsSpeedTune.ts` (sorts et cibles gardés avec une équipe), `siegeStatut.ts` (statut d'une équipe de siège) |
| Runes | `runeOptim.ts`, `runeCourbes.ts` (les trois distributions de l'onglet Courbes), `runesMaxees.ts` (inventaire maxé des lignes « Simuler +15 » et « Simuler max meules/gemmes »), `runeBuildOptim.ts` (moteur, référence), `rechercheRunes.ts` (orchestration : `searchBuilds`, `construireMoitie`, `apparier`), `constructionRapide.ts`, `appariementRapide.ts` et `validationRapide.ts` (noyaux sur tableaux typés), `retentionEmboitee.ts` (union des rétentions des préréglages emboîtés) et `constructionEmboitee.ts` (un Worker de construction par moitié et par préréglage), `constructionTriee.ts` (chaque préréglage trie d'abord ses demi-builds utiles et ne se construit que si ce tri renonce), `profondeurExhaustive.ts` (la profondeur « Exhaustif » : une étape ou deux, la taille des compartiments selon la mémoire, la règle d'arrêt, réservée au bureau ; partagé par le Worker de recherche et le CLI), `demiBuildsUtiles.ts` (le tri des demi-builds qui peuvent atteindre tous les minimums, commun à toutes les profondeurs), `appariementRapideParallele.ts` (appariement parallèle) et `travailleurAppariement.ts` (ce que fait chacun de ses Workers), `runeSort.ts`, `runeCurveShare.ts` |
| Résultats Optimizer | `contexteResultat.ts` (photographie pure partagée Node), `plafondBuilds.ts` (plafond de builds gardés : un million, au bureau selon la mémoire de la machine), `selectionMeilleurs.ts` (au-delà du plafond, les meilleurs builds selon l'objectif lancé, au classeur et au CLI), `seuilDeNote.ts` (le seuil d'entrée de cette sélection, renvoyé à l'appariement qui saute ce qui ne peut pas y entrer), `tableDeMajorants.ts` (ce qu'une paire peut valoir au plus en « Dégâts réels », lu dans une table), `tranchesDeNote.ts` (au-delà du plafond, en PV effectifs et en Dégâts réels, les paires les mieux notées parcourues d'abord), `progressionEspace.ts` (l'avancement de ce rangement et du compte des combinaisons, avant la recherche), `candidatsCompacts.ts` (stockage), `classementCompact.ts` (index et corps propriétaire), `cacheResolutionCompact.ts` (cache typé), `cession.ts` (cession entre deux tranches), `colonnesResultats.ts` (les onze colonnes des résultats, et la lecture d'un objectif ou d'un tri enregistré comme colonne), `filtresResultats.ts` (bornes min/max par colonne : validation, valeur comparée, catégorie de chaque ligne), `valeursAffichees.ts` (ce qu'une carte de résultat écrit d'une valeur, en nombre : la moyenne par rune et ses chiffres, l'entier des PV effectifs et des dégâts), `filtresAffichage.ts` (ce que l'écran écrit des onze colonnes : libellés, unités, résumé des bornes, ligne de comptes), `epinglesOptimizer.ts` (les builds épinglés : dix au plus par membre, ordre et numéros, libération) ; `classement.worker.ts` et `classementDistant.ts` (transport, versions et instantané de la page) ; `useBuildOptimSearch` garde les Workers vivants pendant la navigation et reçoit l'instantané de la vue |
| Reliques | `relicOptim.ts` (choix de la meilleure relique pour un build, pertinence et dominance structurelle) ; `relicQueue.ts` (résolution EXACTE de l'équipement d'un build — paire d'artéfacts ET relique, ensemble — la partie pure de la file du classeur, et l'état de la relique d'un candidat pour l'écran) ; `resolutionRapide.ts` (la résolution de l'app, appelée par `relicQueue.ts` : elle ne note que les paires faisables) ; `resolutionExhaustive.ts` (la même résolution, toutes les paires notées : référence des tests et diagnostic d'un build rejeté, à la demande) |
| Tri | `tri.ts` (le SENS d'un tri, partagé par toutes les listes) |
| Graphes | `zoomGraphe.ts` (la fenêtre visible d'un axe : zoom autour d'un point, déplacement, bornes ; graduations rondes), lu par `src/hooks/useZoomGraphe.ts` |
| Artéfacts | `artifacts.ts` |
| Dégâts réels | `damage.ts`, `contexteDegats.ts` (ce que la fiche d'un monstre apporte au calcul et le contexte de note qui en sort : un seul producteur pour l'écran et la ligne de commande), `saisieAdversaire.ts` (l'adversaire saisi en parties, qui écrit ses totaux) ([degats-reels/](../02-app/degats-reels/README.md)) |
| Calculateur de dégâts | `calculateurDegats.ts` (un monstre en frappe un autre : combattant tiré d'un build ou d'une saisie, défenseur au combat, boucliers, sort encaissé coup par coup, fourchette de variance, verdict), `calculateurFiche.ts` (les fiches des deux monstres, l'état de l'écran, sa relecture, son passage au calcul), `reductionsSubies.ts` (ce que le défenseur oppose aux dégâts : lignes d'artéfact de dégâts reçus, passifs de réduction et de protection lus par identifiant, allié qui réduit les dégâts, sort qui ignore les effets de réduction), `calculateurAffichage.ts` (ce que l'écran écrit du calcul : parts, états, phrases), sur les fonctions des dégâts réels ([calculateur-degats/](../02-app/calculateur-degats/README.md)) |
| Optimizer de donjon | `src/lib/donjon/donjons.ts` (les donjons suivis, la cible de chaque vague, le rôle d'un ennemi), `src/lib/donjon/kit.ts` (les sorts et les passifs qu'un combat de donjon lit dans une fiche de compétences), `src/lib/donjon/niveauxSorts.ts` (le niveau des sorts d'un monstre : la fiche où un sort baissé ne garde que ses améliorations acquises), `src/lib/donjon/combat.ts` (le combat tour par tour : barres, recharges, choix du sort et de la cible, effets, hasard), `src/lib/donjon/scenario.ts` (objectif par vague, scénario figé ou aléatoire, probabilité de réussite, marge de kill, note d'un combat), `src/lib/donjon/vitesses.ts` (le jeu de vitesses de l'équipe), `src/lib/donjon/recherche.ts` (les builds des cinq monstres : coup noté, relances, partages et échanges de runes), `src/lib/donjon/etat.ts` (l'état de l'écran, sa relecture, son passage à la recherche) ([optimizer-donjon/](../02-app/optimizer-donjon/README.md)) |
| Import de compte | `importAccount.ts` (parse SWEX, decks enregistrés compris), `journalSwex.ts` (journal complet de SWEX : la box de l'arène dimensionnelle), `compteDirect.ts` (« Mon compte » en direct : le fichier live du plugin SWEX converti objet par objet par les fonctions de l'import), `applyAccount.ts` (→ états), `suiviExport.ts` (un nouvel export du compte suivi sur une page pleine), `accountStore.ts` (IndexedDB), `accountViews.ts` |
| Mes équipes | `equipesEnregistrees.ts` (modèle, comparaison au compte, opérations), `equipesStore.ts` (IndexedDB `swblacksmith-equipes`), `equipesFichier.ts` (format `swblacksmith/equipes`), `sourcesEquipesEnregistrees.ts` (sources d'équipement et d'import), `importEquipesEnregistrees.ts` (export vers l'Optimizer et mise à jour au retour), `fenetreImport.ts` (filtres, sélection et produits de la fenêtre d'import commune) |
| Monstres | `monsterForms.ts`, `monsterSkills.ts`, `monsterSort.ts`, `monsterSections.ts` (les sections de la box : nat5 Lumière/Ténèbres de parchemin, nat5, nat4 Lumière/Ténèbres, nat4, le reste), `indexCompetences.ts` (l'index des compétences que filtre le bestiaire, chargé à la demande), `filtresBestiaire.ts` (les paramètres avancés du bestiaire), `collabPairs.ts` |
| Siège / statistiques | `siegeStatistiques.ts` (les sièges tirés des fichiers de guilde du plugin SWEX : combats, défenses, résultat, saison, bilan par joueur), `siegeDirect.ts` (les combats vus par la suite des cartes du siège, entre deux ouvertures du journal), `siegeEnDirect.ts` (un siège en direct ou à une heure passée : scores, tours, journal, récapitulatif), `siegeReconstitue.ts` (un siège reconstitué d'après ses combats quand sa carte n'a pas été vue), `siegeCarte.ts` (la place des tours et leurs chemins sur les cartes du siège), `siegePublie.ts` (le fichier d'un siège publié sur Discord : sa relecture méfiante, sa complétude, les relevés d'un salon) |
| Siège / recos | `recoMatch.ts`, `recoSearch.ts`, `recoShare.ts`, `recoFromSiege.ts`, `ajoutOffenseReco.ts` (un combat gagné des statistiques ou une équipe de Mes équipes ajoutés à une recommandation), `recoModifies.ts` (« Modifiés » : les decks d'une recommandation de salon pas encore publiés), `recoDefenses.ts`, `recoOrdre.ts` (l'ordre de tour d'un deck), `recoRunage.ts` (le runage d'une offense contre une défense visée : la base et ses ajustements), `recosMasquees.ts` (les recommandations masquées : une reco, un salon, un serveur — hook `useRecosMasquees`), `recoFusion.ts` (import qui fusionne dans la recommandation qu'il complète), `pagesRecos.ts` (pagination des decks, des listes et de la vue Défenses), `src/lib/capture/` (lecture d'une capture de siège : `counterDepuisCapture.ts`, `lectureNavigateur.ts`, lue dans `src/workers/lectureCapture.worker.ts`), `ownedBuilds.ts`, `annulerEdition.ts` (« Annuler les modifications » d'une reco ou d'un deck en édition), `reinsererA.ts` (« Annuler » une suppression : l'élément revient à sa place, équipes et recos) |
| Optimizer — listes et équipes | `optimizerMemberStorage.ts` (stockage indépendant des membres, de leurs identités et des équipes ; contenu de liste), `equipesOptimizer.ts` (équipes, lead effectif d'un membre selon le contenu), `criteresOptimizer.ts` (classement des champs en critères personnels du membre ou globaux), `optimizerCriteriaOwner.ts` (à quel membre appartiennent les critères affichés), `optimizerRattachement.ts` (re-rattachement des membres et revérification au réimport du compte), `optimizerBackup.ts` (point de sauvegarde des listes), `optimizerListNames.ts` (premier nom « Liste N » libre), `combatListeOptimizer.ts` + `competencesInvocateur.ts` (le contenu de la liste décide des compétences d'invocateur ; lecture commune de ce réglage) |
| Optimizer — import d'équipes | `importEquipes.ts` (import commun : rapport, création de liste et d'équipes), `actionImportOptimizer.ts` (action d'import et navigation après acceptation), `importRecoOptimizer.ts` (deck recommandé → membres), `importSpeedTuneOptimizer.ts` (lignes du speed tuning → membres), `deckCompositionOptimizer.ts` (retrouve le deck de siège d'une recommandation ou d'un speed tuning) |
| Optimizer — speed tune | `planSpeedTune.ts` (le plan photographié à l'export : plateau, verdict, zone d'un membre, sets des cumuls), `contrainteSpeedTune.ts` (la contrainte telle que la recherche la lit : enveloppe des runes, plages de 206 d'un build), `speedTuneEquipe.ts` (le speed tune stocké sur l'équipe, ses liens lignes ↔ membres), `speedTuneMembre.ts` (lignes de l'équipe, bornes du membre, verdict, écarts, Recalculer et Restaurer) ; `src/hooks/useZoneSpeedTune.ts` et `src/workers/zoneSpeedTune.worker.ts` (kits du plan, zone hors du fil de l'interface), `src/hooks/useSpeedTuneMembre.ts` (assemblage sur l'état de l'Optimizer), `src/components/outils/optimizer/SpeedTuneEncart.tsx` (l'encart) — [feat-contrainte-speed-tune.md](../02-app/optimizer/feat-contrainte-speed-tune.md) ; `src/lib/speedTuneDepuisPlan.ts` (l'outil rouvert sur un plan ou sur les membres, « Appliquer à l'équipe » jugé, liens et replis reconstruits) et `src/hooks/useSpeedTuneDepuisOptimizer.ts` (la modale de l'outil ouverte sur une équipe, `SpeedTuneModale.tsx` en mode « appliquer ») — [feat-speed-tune-depuis-optimizer.md](../02-app/optimizer/feat-speed-tune-depuis-optimizer.md) |
| Optimizer — ordre de tour et tick | `ordreEtTick.ts` (rang et tick d'un membre : plages de vitesse de combat, ce qui ne tient pas), `toursOptimizer.ts` (toute une liste : vitesses des builds validés, plages, speed tune), `exigenceTour.ts` (la VIT de fiche que la recherche reçoit) ; `src/hooks/useOrdreEtTick.ts`, `src/components/outils/optimizer/RangEtTick.tsx`, `VitesseEncart.tsx`, `textesTour.ts` — [feat-ordre-et-tick.md](../02-app/optimizer/feat-ordre-et-tick.md) |
| Optimizer — précision par sort | `precisionParSort.ts` (le minimum de Précision porté sur S1 à S3 : relâchement des runes, lignes bornées d'un build, sorts disponibles) — [feat-precision-par-sort.md](../02-app/optimizer/feat-precision-par-sort.md) |
| Session | `session.ts` (format `swblacksmith/session` : composer, écrire, relire), `sessionOptimizer.ts` (photo de l'Optimizer, et sa reprise), `chargementSession.ts` (une session chargée, appliquée avant le premier rendu), `telechargement.ts` (un texte téléchargé en fichier) |
| Fichiers exportés | `formatsExport.ts` (identifiant `swblacksmith/<nom>` écrit, l'ancien `sw-forge/<nom>` relu — lu par `rtaShare`, `recoShare`, `siegeShare`, `runeCurveShare`) |
| Bureau | `bureau.ts` (`estBureau()`, couleurs du thème, mise à jour, `TELECHARGEMENTS`) |
| Écran partagé | `volets.ts` (les transitions des deux volets : navigation, verrou, volet vide ; plancher, seuil et correspondance des seuils de largeur dans un volet) — [ecran-partage.md](../02-app/transverse/feat-navigation/ecran-partage.md) |
| Divers | `effects.ts` (codes com2us → libellés), `crafts.ts`, `gearSync.ts`, `detecteurDebordement.ts` (dev seulement ; `src/components/MarqueurDev.tsx`, le cadre « DEV », de même), `migrationStockage.ts` (clés de stockage de l'ancien nom), `formatBig.ts` (un grand nombre de l'Optimizer, lisible) |
