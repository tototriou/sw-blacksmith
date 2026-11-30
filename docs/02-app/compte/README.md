# Mon compte (`#/compte`)

Explorer **tout son compte** importé : la box des monstres, l'inventaire des runes
(avec analyse) et des artéfacts. Alimenté par l'**import global** (voir
[../transverse/](../transverse/)).

Fichier racine : [AccountPage.tsx](src/pages/AccountPage.tsx). Données passées en
prop depuis [App.tsx](src/App.tsx) : `box` (6★), `runes`, `artifacts`.

## Le changement touche…

| Le changement touche… | Lire |
| --- | --- |
| `src/pages/AccountPage.tsx`, la navigation entre les sous-sections | ce README |
| `src/components/MonsterCard.tsx`, `src/components/MonsterDetailDialog.tsx`, `src/lib/monsterSkills.ts`, `src/lib/monsterSort.ts` | [feat-monstres.md](feat-monstres.md) |
| `src/components/account/` côté runes (`RunesSection`, `RunesSummary`, `BuildsRapides`, `RunesList`, `RunesCurve`, `RunesCompare`, `RunesOptim`, filtres), `src/lib/buildsRapides.ts` | [feat-runes/](feat-runes/README.md) |
| `src/components/account/ArtifactsSection.tsx`, `src/components/account/ArtifactsList.tsx`, `src/components/account/ArtifactsSummary.tsx`, `src/components/account/ArtifactsTop.tsx`, `src/lib/artifactsTop.ts` | [feat-artefacts.md](feat-artefacts.md) |
| `src/lib/runeOptim.ts`, `src/lib/stats.ts`, `src/lib/effects.ts`, une formule d'efficience ou le décodage SWEX | [feat-calcul-runes.md](feat-calcul-runes.md) |
| `src/lib/artifacts.ts`, le score ou l'efficience d'un artéfact | [feat-calcul-artefacts.md](feat-calcul-artefacts.md) |
| `src/lib/objectifsCompte.ts`, `src/lib/farmObjectifs.ts`, `src/hooks/useObjectifsCompte.ts`, `src/components/account/ObjectifsSection.tsx`, `src/components/account/VueObjectifs.tsx`, `src/components/ReglagesObjectifs.tsx`, `src/components/IconePrincipale.tsx` | [feat-objectifs.md](feat-objectifs.md) |
| `src/lib/progressionObjectifs.ts`, `src/lib/succesProgression.ts`, `src/lib/rangsArene.ts`, `src/components/account/ArbreProgression.tsx`, `src/components/account/ProgressionObjectifs.tsx`, `src/components/account/SuccesProgression.tsx`, `src/components/account/ExigencesRangs.tsx`, `src/components/account/nomsProgression.ts`, `src/components/EtoilesJeu.tsx`, l'arbre de progression et ses succès | [feat-progression.md](feat-progression.md) |
| `src/components/account/equipes/`, `src/lib/equipesEnregistrees.ts`, `src/lib/equipesStore.ts`, `src/lib/equipesFichier.ts`, `src/lib/importEquipesEnregistrees.ts`, `src/lib/sourcesEquipesEnregistrees.ts`, `src/hooks/useEquipesEnregistrees.ts` | [feat-equipes.md](feat-equipes.md) |

## Navigation par dropdown

« Mon compte » n'est **pas un onglet simple** mais un **dropdown de nav** (comme
« Ressources »), avec cinq sous-sections adressables par hash :

| Sous-section | Route | Spec |
|--------------|-------|------|
| Monstres (box 6★) | `#/compte` | [feat-monstres.md](feat-monstres.md) |
| Runes | `#/compte/runes` | [feat-runes/](feat-runes/README.md) |
| Artéfacts | `#/compte/artefacts` | [feat-artefacts.md](feat-artefacts.md) |
| Objectifs | `#/compte/objectifs` | [feat-objectifs.md](feat-objectifs.md) |
| Mes équipes | `#/compte/equipes` | [feat-equipes.md](feat-equipes.md) |

**Objectifs** est une section à part entière, pas une vue des inventaires : elle
mesure les runes ET les artéfacts face aux objectifs du joueur, qu'elle règle
elle-même (Résumé, Runes, Artéfacts, Monstres, Progression, Réglage). À côté
des objectifs perso tourne un arbre de progression aux rangs de l'arène
([feat-progression.md](feat-progression.md)).

**Référence de calcul** (auto-suffisante : formules, tables, décodage SWEX,
algorithme d'optimisation) : [feat-calcul-runes.md](feat-calcul-runes.md) ; pour
les artéfacts (score et efficience, sans lire le code) :
[feat-calcul-artefacts.md](feat-calcul-artefacts.md).

La sous-section courante est déduite du hash (`parseHash` dans
[App.tsx](src/App.tsx)) et passée en prop `sub` ; `AccountPage` rend la section
correspondante. Le bouton de nav reste **actif** sur n'importe quelle
sous-section.

## État & persistance

- **En mémoire** (`useState` dans [App.tsx](src/App.tsx)), donc ré-import à
  chaque session — **sauf** si l'utilisateur active « Garder mes données » dans
  les réglages : le compte est alors relu au démarrage depuis IndexedDB. Jamais
  `localStorage`. Voir
  [transverse/feat-import-compte/persistance.md](../transverse/feat-import-compte/persistance.md).
- Si rien n'est chargé (les trois vides) : écran d'invite « Aucune donnée de compte
  chargée — importe ton compte… ».
- ⚠️ Pendant la relecture, l'écran affiche **« Chargement de ton compte… »**, pas
  l'invite d'import : annoncer « aucune donnée » une fraction de seconde avant
  que tout apparaisse fait croire à une perte.

## En direct (application de bureau)

Avec le plugin SWEX « SW Blacksmith Live », l'interrupteur **« Direct »**
([InterrupteurDirect.tsx](src/components/account/InterrupteurDirect.tsx)) fait
suivre la partie à « Mon compte » : chaque meule, gemme, amélioration, vente
ou rune posée y arrive en quelques instants, sans notification.

- **Parmi les filtres de chaque vue**, en tête : la box (et son panneau au
  doigt), la liste, les courbes et l'optimisation des runes (`FiltresRunes` à
  la souris, la rangée ou le panneau au doigt), la liste des artéfacts. Les
  vues sans filtres (Résumé des runes et des artéfacts, Comparaison) le
  portent au bout de leur en-tête à la souris, seul sur une ligne au doigt.
- **Coupé par défaut**, le même pour toutes les vues, retenu par l'app.
  Absent sur le site, et sans plugin ni session.
- Activé, App.tsx donne à `AccountPage` le compte en direct
  (`useCompteDirect`) à la place du compte de l'app ; **les autres pages
  gardent le compte de l'app**, que seul « Mettre à jour mon compte » (page
  SW Exporter) change.

Détail : [bureau/feat-swex-direct.md](../bureau/feat-swex-direct.md) § « Dans
l'application de bureau ».

## Périmètre

- **Monstres** : uniquement les monstres **montés 6★** (grade actuel `class === 6`).
- **Runes / Artéfacts** : **tout** l'inventaire (possédés + équipés, dédupliqués).

## Confidentialité

Tout est traité **côté navigateur**, jamais envoyé. Idem pour l'import du JSON d'un
ami dans la comparaison de courbes de runes.
