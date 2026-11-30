# Progression des objectifs — à reprendre

La vue Progression des objectifs du compte : l'arbre de paliers aux rangs de l'arène, les succès et
l'atelier des paliers. Le code, ses tests et sa fiche
([feat-progression.md](../02-app/compte/feat-progression.md)) sont sur la branche
`feat/progression-objectifs` ; la fonctionnalité est mise de côté, elle ne va pas dans une release
tant que ce registre n'est pas vidé.

| Sujet | Bloqué par |
| --- | --- |
| Écrire les paliers à la main | Thomas, dans l'atelier |
| Recaler les paliers et les succès sur d'autres comptes | des exports de comptes de niveaux variés, hors du dépôt |
| Relever en jeu les noms Débutant et Challenger | un relevé en jeu |
| L'atelier réécrit le fichier en boucle | rien |
| Remettre la branche à jour sur `main` | rien |

## Où en est la branche

- **Ce qui marche** : le calcul de l'arbre et des succès, la vue Progression aux deux formats, le
  Résumé, « Où farmer », l'atelier. Types, lint et vérifications ciblées (progression, objectifs,
  renvois, adresses, journal) passent sur la base de la branche, antérieure à la 2.6.0.
- **Ce qui n'est pas bon** : le **contenu** des paliers. La charpente tient (quatre branches, seize
  niveaux, un palier au format des objectifs perso) ; les 64 listes de
  [paliersProgression.json](../../src/lib/paliersProgression.json) sont une première version,
  générée, que Thomas a jugée à refaire à la main.

## Reprendre

1. `git switch feat/progression-objectifs`, puis fusionner `main` (la mise à jour est plus bas).
2. `npm ci`, aucun `npm run dev` ni `npm run bureau` ouvert ; puis `npm run dev`.
3. Ouvrir l'atelier : `http://localhost:5173/scripts/atelier-paliers/index.html`
   ([son mode d'emploi](../02-app/compte/feat-progression.md#latelier-des-paliers)). Il mesure le
   compte gardé par l'app, ou un export choisi dans la page.
4. Voir le résultat dans l'app : `#/compte/objectifs/progression`.
5. Vérifier : `node tests/run.mjs progression objectifs renvois`.

## Ce qui reste à faire

### Écrire les paliers à la main

Branche par branche (Efficience d'abord, proposé) : écrire le ★★★ de chaque rang, décliner ★ et ★★
avec le bouton de l'atelier, puis corriger. Pour chaque palier : quels sets, à quel seuil, combien
par emplacement ; l'étape du jeu du rang dit ce qu'il doit préparer. Repère : le compte de Thomas
se situe à « Justicier ★★ » en moyenne.

### Recaler les paliers et les succès

Les seuils des succès ([succesProgression.ts](../../src/lib/succesProgression.ts)) sont calés sur
ce seul compte, comme l'arbre. Il faut au moins un compte qui débute et un compte de milieu de jeu.
Un export ne va jamais dans le dépôt.

### Relever les noms de rangs

« Débutant » et « Challenger » ne sont pas relevés dans le jeu en français ; les autres le sont
([la fiche](../02-app/compte/feat-progression.md#larbre)).

### L'atelier réécrit le fichier en boucle

Atelier ouvert et sans rien toucher, `paliersProgression.json` est réécrit à l'identique toutes les
cinq secondes environ. Cause probable, non vérifiée : l'écriture fait recharger la page par Vite,
et au montage `React.StrictMode` rejoue l'effet d'enregistrement d'
[Atelier.tsx](../../scripts/atelier-paliers/Atelier.tsx), dont la garde `premier` ne saute que le
premier passage. N'enregistrer que si les paliers diffèrent de ceux du fichier. ⚠️ En attendant,
fermer l'atelier avant de changer de branche : il peut écrire dans l'arbre de travail.

### Remettre la branche à jour sur `main`

- Conflits avec la 2.6.0 : [releases.ts](../../src/data/releases.ts),
  [releases.en.ts](../../src/data/releases.en.ts) et
  [contraste.md](../03-developpeur/interface/design/contraste.md).
- ⚠️ La ligne de journal de la progression était écrite dans l'entrée devenue la 2.6.0, publiée
  sans elle : la sortir de cette entrée et la remettre dans celle de la version qui la livrera, en
  français et en anglais.
- Le thème Cendre est arrivé avec la 2.6.0 : vérifier les tokens `--rang-0..6` et leur contraste
  dans ce thème.

## Avant de proposer la fusion

La définition de fini ([definition-de-fini.md](../03-developpeur/definition-de-fini.md)), puis
retirer ce document et sa ligne de [la feuille de route](README.md).
