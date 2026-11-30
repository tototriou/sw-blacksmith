# Mon compte — Progression (`#/compte/objectifs/progression`)

Des **paliers d'objectifs fixés par l'app, pour tous les comptes**, du tout
premier donjon à la fin de jeu : un **arbre aux rangs de l'arène** dont chaque
niveau est un palier **au format des objectifs perso**. Chaque joueur y trouve
son palier et, au suivant, ses objectifs d'amélioration, sans avoir à régler
les siens. Des **succès** à part. La progression tourne **à côté des objectifs
perso**, sans mode à choisir. Une vue de la section Objectifs
([feat-objectifs.md](feat-objectifs.md)) ; le Résumé de la section en montre
les branches, et « Où farmer » y ajoute un bloc pour elle.

Fichiers : les paliers [paliersProgression.json](src/lib/paliersProgression.json),
écrits dans l'atelier ([scripts/atelier-paliers/](scripts/atelier-paliers/Atelier.tsx)) ·
calcul pur [progressionObjectifs.ts](src/lib/progressionObjectifs.ts)
(l'arbre) et [succesProgression.ts](src/lib/succesProgression.ts) (les succès) ·
couleurs du jeu [rangsArene.ts](src/lib/rangsArene.ts) · arbre et succès mesurés
pour la section [ArbreProgression.tsx](src/components/account/ArbreProgression.tsx) ·
vue et résumé [ProgressionObjectifs.tsx](src/components/account/ProgressionObjectifs.tsx) ·
fiches des paliers `FichesRunes` et `FichesArtefacts`, celles des objectifs perso
([VueObjectifs.tsx](src/components/account/VueObjectifs.tsx)) ·
succès [SuccesProgression.tsx](src/components/account/SuccesProgression.tsx) ·
tableau des rangs [ExigencesRangs.tsx](src/components/account/ExigencesRangs.tsx) ·
étoiles [EtoilesJeu.tsx](src/components/EtoilesJeu.tsx) · noms et résumé des
paliers [nomsProgression.ts](src/components/account/nomsProgression.ts).

## L'arbre

- **Quatre branches**, les blocs des objectifs perso : Efficience et Vitesse
  pour les runes, Attribut et Type pour les artéfacts (les deux derniers, noms
  du jeu : `sortesArtefact`).
- **Les rangs de l'arène** : Débutant, la racine, sans objectif ; puis
  Challenger, Combattant, Conquérant, Justicier et Gardien, de ★ à ★★★ chacun ;
  puis Légende. **Seize paliers par branche** : quinze à étoiles, et Légende.
  Justicier (Punisher) est le rang ajouté au jeu en v8.1.9, entre Conquérant 3
  et Gardien 1.
- ⚠️ Les noms français Combattant, Conquérant, Gardien et Légende sont relevés
  sur un guide français, Justicier donné par Thomas ; **Débutant et Challenger
  restent à relever en jeu**. En anglais, ceux du client : Beginner,
  Challenger, Fighter, Conqueror, Punisher, Guardian, Legend.
- **Chaque rang prépare une étape du jeu** (`etapes`, affichée avec le
  palier) :

  | Rang | Étape |
  | --- | --- |
  | Challenger | Géant et Dragon au B10, les sets du Castel |
  | Combattant | Farm des B10, arène, premières 6★ |
  | Conquérant | B12, failles, débuts du RTA et du Siège |
  | Justicier | Abysses, RTA régulier |
  | Gardien | Haut du RTA et du Siège |
  | Légende | Fin de jeu |

- **Un palier est un objectif au format perso** (`objectifsNiveau`) :
  - Efficience : un `Palier` — par set, une quantité de runes par emplacement
    à une efficience ;
  - Vitesse : par set, une quantité de runes par emplacement (sans le 2, qui
    porte la VIT en principale) à une VIT en secondaire ;
  - Attribut et Type : des `LigneArtefact` — une secondaire à un seuil, une
    quantité par élément (ou style) et par principale.
- ⚠️ **Les paliers sont écrits à la main, niveau par niveau**, dans
  [paliersProgression.json](src/lib/paliersProgression.json) : quatre branches
  de seize listes d'objectifs. Aucune règle ne les déduit — un niveau demande
  ce qui y est écrit ; la vue les affiche rang par rang.
- ⚠️ **Chaque set visé doit tomber dans un donjon de Cairos** : « Où farmer »
  sait où aller chercher ce qui manque.
- ⚠️ **Le point de calage** : un compte de fin de jeu très fourni (le compte
  de Thomas, qui le situe à « Justicier ★★ » en moyenne, pas forcément dans
  chaque branche). Le bas de l'échelle reste celui d'un compte qui débute.
  **Les paliers et les étapes restent provisoires**, à recaler sur d'autres
  comptes.

## L'atelier des paliers

Un outil de développement pour écrire les paliers en les voyant mesurés :
`npm run dev`, puis `http://localhost:5173/scripts/atelier-paliers/index.html`.
Jamais construit pour le site.

- **La carte** : une ligne par branche, une case par niveau, le score du compte
  dedans, aux couleurs des objectifs perso ; le premier niveau manqué est
  cerclé, et « Ton compte » dit où tombe chaque branche. Un clic ouvre le
  niveau.
- **Le niveau ouvert** : à gauche, l'éditeur des objectifs perso (`ListeSets`,
  `LignesArtefacts` de [ReglagesObjectifs.tsx](src/components/ReglagesObjectifs.tsx)) ;
  à droite, les fiches du compte face au palier. Trois aides : copier le niveau
  précédent, décliner le ★★★ d'un rang en ★ et ★★ (un tiers puis deux tiers
  des quantités, `quantiteEtoiles`), vider.
- **Chaque changement s'enregistre seul** dans le fichier (plugin
  `atelierPaliers` de [vite.config.ts](vite.config.ts), qui refuse toute autre
  forme que quatre branches de seize listes), écrit par
  [formaterPaliers.mjs](scripts/lib/formaterPaliers.mjs) : un objectif par
  ligne. L'app ouverte à côté le relit aussitôt. « Annuler » revient en
  arrière, geste par geste.
- ⚠️ **Le compte reste sur la machine** : celui que l'app a gardé (IndexedDB,
  même origine), ou un export choisi dans l'atelier, lu dans la page.

## La mesure

- **Un palier se mesure comme un palier des objectifs perso**
  (`mesurerNiveau` : `profondeurPalier`, `profondeurVitesse`,
  `profondeurArtefacts`) : son score est le rapport des totaux, case par case
  plafonnée, au-delà de 100 % seulement quand tout est atteint. **Il est
  atteint quand chaque case l'est.**
- ⚠️ **Le compte tel qu'il est : aucun « si max ».** Une rune compte par son
  efficience actuelle (`mesurerCompte` lui donne un potentiel égal à son
  efficience), jamais par ce que la meule en ferait. La VIT en secondaire
  compte la meule et l'innée.
- ⚠️ **Les paliers se suivent** : une branche en est au premier palier qu'elle
  n'a pas (`EtatBranche.atteints`), même si un palier plus loin est atteint —
  une rune par case de tous les sets de Combattant donne Combattant ★, pas
  Challenger ★★, qui en veut deux des sets du Castel.
- **Le rang d'une branche** : celui de son dernier palier atteint ; Débutant
  tant qu'elle n'en a aucun. **Le rang d'un domaine** (Runes, Artéfacts) :
  celui de sa branche la moins avancée (`brancheMoinsAvancee`).
- **Légende** (le sommet) : les quatre branches au bout, Légende comprise.
- ⚠️ L'arbre se mesure sur les runes ET les artéfacts, les succès aussi sur la
  box : `ObjectifsSection` pose leur contexte (`FournisseurArbre`) au-dessus de
  toutes ses vues. Sans lui (le Réglage, une vue rendue seule), pas d'arbre.

## Les succès

Des badges **à part des rangs** (ils n'en conditionnent aucun), sous l'arbre de
la vue Progression, par domaine — `evaluerSucces`,
[succesProgression.ts](src/lib/succesProgression.ts).

- ⚠️ **La qualité, jamais la quantité** : les trois paliers (bronze, argent,
  or) sont des seuils de QUALITÉ — efficience, score du jeu, VIT, secondaire
  d'artéfact — que doit atteindre un nombre FIXE de pièces : « dix runes
  Violente à 110 % », « une rune à 280 de score ». La valeur d'un succès est
  la qualité de sa n-ième meilleure pièce (`nieme`) : entasser des pièces
  moyennes n'y change rien, et il en manque une, la valeur tombe à 0.

| Domaine | Succès | Pièces | Qualité (bronze · argent · or) |
| --- | --- | --- | --- |
| Runes | Violente, Rapide, Désespoir, Volonté, Protection, Destruction, Némésis, Sceau — un par set | 10 runes du set | efficience 105 · 110 · 115 % |
| Runes | Rune d'élite | la meilleure | score du jeu 260 · 280 · 300 |
| Runes | Rune d'exception | la meilleure | efficience 125 · 135 · 145 % |
| Runes | Rune véloce | la meilleure | VIT en secondaire 25 · 30 · 35 |
| Runes | Vitrine | le meilleur set | somme du meilleur score de chaque emplacement 1 300 · 1 450 · 1 600 |
| Artéfacts | Artéfact d'élite | le meilleur | score du jeu 190 · 210 · 230 |
| Artéfacts | Rempart | 10 artéfacts d'attribut | réduction des dégâts reçus d'un élément 20 · 23 · 26 % |
| Artéfacts | Assaut | 10 artéfacts d'attribut | augmentation des dégâts infligés à un élément 16 · 19 · 22 % |
| Artéfacts | Frappe critique | 10 artéfacts de type | dégâts CRIT d'une compétence 18 · 22 · 26 % |
| Artéfacts | Soutien | 10 artéfacts de type | soins ou précision d'une compétence 18 · 22 · 26 % |
| Monstres équipés | Éclair | le plus rapide | VIT d'un monstre 6★ équipé (`computeStats`) 250 · 300 · 350 |
| Monstres équipés | Escouade | les 10 plus rapides | VIT 220 · 250 · 280 |

- **Calés comme l'arbre** : le compte du point de calage a l'argent presque
  partout, l'or en Violente, le bronze sur les sets qu'il monte moins.
- **Le score du jeu** (`runeScore`, `artifactScore`), qui porte la Rune et
  l'Artéfact d'élite et la Vitrine, retombe sur celui que le jeu mesure pour
  sa Maîtrise d'invocateur : le meilleur score par emplacement d'un set, à
  l'unité, sur le compte du point de calage.
- **La médaille d'un badge prend le métal de son dernier palier** : bronze,
  argent, or, les teintes des insignes de Challenger, Combattant et Conquérant ;
  sans palier, le brun des crans éteints. Trois pastilles disent les paliers
  obtenus ; la jauge mène au suivant (« 112,5 % / 115 % »), « Complet » au
  bout. Un succès de set porte le nom du set dans le jeu.
- ⚠️ **Les paliers sont provisoires**, comme ceux de l'arbre.

## Avec les objectifs perso

- **Les deux tournent ensemble** : Résumé, Runes, Artéfacts, Monstres et le
  Réglage restent ceux des objectifs perso, « si max » compris ; l'arbre ne
  change rien à leurs chiffres et n'a pas de réglage.
- **Au Résumé**, après les cartes des objectifs perso, « Progression, branche
  par branche » : un bloc par domaine, son rang en tête (« Runes · rang
  Challenger ★ ») ; une carte par branche — son insigne, son palier atteint,
  « Niveau 1 sur 16 », la jauge vers le palier suivant à la couleur de son
  niveau, les deux fiches (un set, une secondaire) qui manquent le plus
  (`manquesNiveau`), et « Voir dans l'arbre », qui ouvre ce palier dans la vue
  Progression.
- **« Où farmer » a deux blocs** : « Pour mes objectifs » (les objectifs perso,
  Raid des mondes compris), puis « Pour la progression » : le manque du
  **palier visé** de chaque branche, cumulé par donjon (`recosProgression`,
  par `recosFarm` comme les objectifs perso), sans « si max », donc sans Raid
  des mondes.

## La vue Progression

Dans la navigation de la section, entre Monstres et Réglage.

- **À la souris, l'arbre de gauche à droite** : la racine Débutant, une ligne
  par branche (son nom et son rang atteint, sous « Runes » ou « Artéfacts »),
  les rangs en colonnes, Légende au bout, où les quatre branches convergent.
  Un palier atteint est teinté du métal de son rang, le palier en cours porte
  son pourcentage sur un anneau, les suivants restent en retrait ; les liens
  s'allument jusqu'au dernier palier atteint. Le cadre défile de côté quand la
  fenêtre est trop étroite.
- **Les couleurs et insignes du jeu**, relevés sur les insignes de rang de
  l'arène (`RANG_META`, [rangsArene.ts](../../../src/lib/rangsArene.ts)) :
  Débutant un médaillon de fer et son losange, Challenger un médaillon de
  bronze, Combattant un octogone d'argent, Conquérant un médaillon d'or
  festonné, Justicier un hexagone turquoise serti d'or sur des lauriers,
  Gardien une étoile rouge dans un anneau d'or, Légende une étoile
  magenta aux ailes d'or. Le dessin garde les teintes du jeu dans les deux
  thèmes ; le nom du rang, toujours écrit, prend le token `--rang-0..6`.
- **Les crans sont les étoiles du jeu** (`EtoilesRang`) : trois étoiles sous
  le rang, celles du palier dans son métal (bronze, argent, or, turquoise,
  rouge), les autres en brun sombre. Sur un nœud, celles d'un palier à venir
  sont en retrait ; dans chaque nom de palier affiché (`TexteEtoiles` : arbre,
  détail, Résumé), elles suivent le rang nommé devant. Le « ★ » reste dans le
  texte, hors de la vue, pour la lecture d'écran.
- **Un clic sur un palier ouvre son détail sous l'arbre**, à une place
  toujours occupée (le palier visé de l'Efficience d'office) : rien ne bouge.
- **Au doigt, une branche à la fois** (un `Segmented`) sur un fil, de Débutant
  à Légende, des paliers à 44 px ; le détail monte dans un panneau
  (`MobileSheet`).
- **Le détail d'un palier** : son nom, sa branche, son état (« Atteint », « En
  cours · 50,0 % », « À venir · 12,0 % »), l'étape du jeu qu'il prépare, puis
  « Les objectifs de ce palier » : **les fiches des objectifs perso**, une par
  set (runes) ou par secondaire rangées par famille (artéfacts) — l'histogramme
  par emplacement (ou élément, style, et principale), le compte face au visé,
  le score de la fiche ; sans la rangée « si max ».
- La racine dit « Le point de départ, sans objectif. » ; Légende, le rang
  atteint de chaque branche.
- **Sous l'arbre, les succès**, puis **ce que demande chaque rang** à ★★★,
  branche par branche, chaque palier résumé en quelques lignes
  (`resumeObjectifs` : les sets qui visent la même chose réunis, les
  secondaires par famille avec le total de pièces), avec l'étape de chaque
  rang (`ExigencesRangs`), aux deux formats.

## Vérifié par

`tests/progression-objectifs.test.ts` (les paliers et leur format, tous les
sets à des seuils différents, un donjon par set, les étoiles des artéfacts qui
montent le seuil, la mesure sans « si max », les paliers qui se suivent, ce qui
manque le plus, « Où farmer » pour la progression, les succès et leurs paliers,
le score du jeu, la VIT d'un monstre équipé), `tests/rendu/progression.test.tsx`
(la vue, les insignes et les crans, le détail d'un palier et ses fiches, les
succès, le tableau des rangs, le Résumé et ses deux blocs de « Où farmer », les
Runes et le Réglage restés perso, en français et en anglais),
`tests/rendu/objectifs.test.tsx` (« Où farmer » des objectifs perso),
`tests/rendu/app.test.tsx` et `tests/navigation-adresses.test.ts` (la route).
