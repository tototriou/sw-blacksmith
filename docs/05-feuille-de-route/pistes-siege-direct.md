# Siège suivi et rejoué — à reprendre

L'onglet « Carte » de Siège › Statistiques et ce qui le suit. Le code, ses tests et sa fiche
([statistiques-carte.md](../02-app/siege/statistiques-carte.md)) sont sur la branche
`feat/siege-direct`, partie de `release/v2.7.0` et destinée à elle. Aucune pull request n'est
ouverte : l'onglet attend la validation de Thomas.

| Sujet | Bloqué par |
| --- | --- |
| Valider l'onglet « Carte » et son rejeu | Thomas, dans l'application de bureau |
| Revoir le direct | un siège en cours, jeu ouvert |
| Le numéro d'un tag, le mot de la « marque » | un relevé en jeu |
| Compléter l'histoire d'un siège | rien |
| Préparer ses attaques | rien |
| Le bilan de la guilde | rien |

## Où en est la branche

- **Le direct** : les combats, les prises et les attaques restantes suivent la carte ouverte en jeu
  ([statistiques.md](../02-app/siege/statistiques.md), « Le direct »).
- **L'onglet « Carte »** : scores, frise, carte de saison et de tournoi, journal, toutes les
  défenses, récapitulatif, lecture à quatre vitesses.
- **Le cadre « DEV »** de l'application de bureau lancée par `npm run bureau`.
- Types, lint, build et vérifications ciblées passent ; la lecture a été essayée dans un navigateur
  sur un siège réel, en thème sombre, sans tâche longue ni erreur.
- La version en préparation des journaux ([releases.ts](../../src/data/releases.ts),
  [releases.en.ts](../../src/data/releases.en.ts)) porte les lignes de l'onglet et du direct.

## Reprendre

1. `git fetch origin && git switch feat/siege-direct`, puis `npm ci`.
2. ⚠️ Les relevés ne sont pas dans le dépôt : il faut le dossier `SWBlacksmith` de SW Exporter, dans
   le dossier d'exports que lit l'application. Sans lui, aucun siège à rejouer. SW Exporter n'est pas
   nécessaire : le dossier se choisit dans Réglages › Application. Sur la machine de reprise, un dossier
   `reprise` ignoré par Git, à la racine, le porte avec son mode d'emploi.
3. `npm run bureau`, puis `#/siege/statistiques` › **Carte**. ⚠️ Après une mise à jour du code, fermer
   toute l'application avant de la relancer : le processus principal lit les sièges, un simple
   rechargement de la page garde l'ancien.
4. Vérifier : `node tests/run.mjs --silencieux siege-statistiques swex-guilde langues renvois`.

## Ce qui reste à faire

### Valider l'onglet « Carte »

- Lecture à ×120 puis ×600 : les tours changent de couleur, le journal se remplit, les blocs sous la
  carte évoluent ; à ×1, les minuteries descendent à la seconde.
- Glisser la frise, toucher une ligne du journal, « Aller à la fin », toucher une tour.
- « Toutes les défenses » et « Récapitulatif », les thèmes clairs, une fenêtre étroite, un téléphone.

Validé : ouvrir la pull request vers `release/v2.7.0`, en commit de fusion. Aucun numéro n'est écrit
dans `package.json` avant la fermeture de la version.

### Revoir le direct

Le rejeu ne l'exerce pas. Jeu ouvert sur la carte du siège, sans ouvrir ni l'état du siège ni les
journaux : un combat de la guilde doit s'ajouter au journal, une prise changer la couleur de sa tour.
Un combat fini apparaît à la carte suivante, que le jeu redemande toutes les 30 secondes sur l'écran
de siège seulement.

### Relever en jeu

- **Le numéro d'un tag** : poser les tags 1 et 2 sur deux tours, retirer le 1. L'autre affiche-t-il
  2 ou 1 ? S'il reste 2, le rang dans `ping` n'est pas son numéro, et la carte se trompe.
- **Le mot du jeu** pour la marque posée sur une défense (`defense_deck_mark_info`).
- **Le décalage des tours 1 et 3** du territoire de la place 1 en saison : SUPPOSÉ suivre le
  territoire (un siège relevé, notre guilde en place 3).

### Compléter l'histoire d'un siège

- La **courbe des scores** des guildes au fil du siège ; `HistoriqueSiege.scores` la porte déjà.
- Le **face-à-face des deux autres guildes** d'un siège à trois : le comparatif ne montre que les
  nôtres. ⚠️ Un de leurs combats peut rester anonyme tant que le journal n'est pas ouvert.

### Préparer ses attaques

Ce que les relevés permettent, et qu'aucun écran ne montre :

- mes monstres **déjà utilisés** dans ce siège, et les offenses des recommandations encore jouables ;
- les défenses adverses **encore debout et atteignables**, et les offenses qui les ont déjà battues,
  d'après nos combats et les recommandations.

### Le bilan de la guilde

- Le bilan **officiel** de chaque membre au fil de la saison, sa contribution (attaques, points) ;
- l'**équipement des défenses alliées**, quand le jeu le donne : à vérifier sur les relevés.

### Limites à connaître

- Un siège dont les journaux de combat n'ont pas été ouverts en jeu se rejoue sans sa carte : la tour de
  ses combats n'est pas connue.
- Le bonus de score du tournoi (`special_base_rule_info`) n'est pas modélisé : le score reconstitué de la
  guilde qui l'a est trop bas.
- Les attaques restantes du tableau des scores comptent les attaques finies ; le bloc « Attaques
  restantes » compte aussi les attaques entamées. Les deux peuvent différer.
- Le score affiché ignore les combats gagnés depuis la dernière carte.

## Avant de proposer la fusion

La définition de fini ([definition-de-fini.md](../03-developpeur/definition-de-fini.md)). À la
fusion, sortir d'ici « Valider » et « Revoir le direct » ; le document quitte
[la feuille de route](README.md) quand il n'y reste rien à faire.
