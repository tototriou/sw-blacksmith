# Optimizer de donjon — les vagues des donjons

Ce que l'outil sait d'un donjon : ses vagues, les ennemis de chaque vague et
leurs stats. Code : [donjons.ts](../../../src/lib/donjon/donjons.ts), le script
[fetch-donjons.mjs](../../../scripts/fetch-donjons.mjs) et ce qu'il garde de
l'API ([vaguesDonjons.mjs](../../../scripts/lib/vaguesDonjons.mjs)). Vérifié
par [tests/donjon-combat.test.ts](../../../tests/donjon-combat.test.ts).

## Deux sources, jamais mêlées

- **Les stats viennent de SWARFARM**, figées dans
  [public/data/donjons.json](../../../public/data/donjons.json) : pour chaque
  ennemi, son monstre du bestiaire, son niveau, ses PV, ATQ, DEF, VIT, RES,
  PRÉ, son taux crit et les points de Dgts CRIT qu'il retire aux coups
  critiques reçus. Ce sont des stats au combat, relevées par les journaux de
  combat que SWARFARM agrège : rien ne s'y ajoute, ni lead, ni compétences
  d'invocateur.
- **Ce que SWARFARM ne dit pas est curé** dans `DONJONS_CONNUS` : quel ennemi
  de quelle vague est le mini-boss ou le boss (`cibles`, par indice de vague
  puis d'ennemi, à partir de 0).

`assemblerDonjon` réunit les deux et y ajoute le nom, l'image et l'élément du
bestiaire. Un ennemi absent du bestiaire garde ses stats, sans nom ni élément :
le calcul n'a besoin que d'elles.

| Donjon | Clé | Niveau SWARFARM | Vagues | Cibles |
| --- | --- | --- | --- | --- |
| « Castel du Géant · Abysses (Hard) » | `geant-abysses-hard` | 799 | 4 | mini-boss en vague 2, boss en vague 4 |
| « Antre du Dragon · Abysses (Hard) » | `dragon-abysses-hard` | 801 | 4 | mini-boss en vague 2, boss en vague 4 |

## Le rôle d'un ennemi

`RoleEnnemi` vaut `boss` pour la cible de la dernière vague, `miniBoss` pour
celle d'une autre vague, `normal` sinon. Deux lectures en dépendent :

- la cible d'une vague est visée par toute l'équipe tant que le joueur ne règle
  pas autre chose, et sa mort finit la vague
  ([feat-combat.md](feat-combat.md#la-cible)) ;
- le boss seul reçoit la règle de boss de Deborah
  ([feat-combat.md](feat-combat.md#deborah-et-le-boss)).

## Mise à jour

`npm run fetch-data` lance `fetch-donjons.mjs` après les données du bestiaire ;
le workflow mensuel de mise à jour des données le passe donc aussi. Le script
lit `https://swarfarm.com/api/v2/levels/<niveau>/` pour chaque niveau de
`NIVEAUX_SUIVIS`.

- Le fichier ne porte pas de date : relancé sans changement de SWARFARM, il
  reste identique octet pour octet, et le workflow n'ouvre pas de pull request.
- En cas d'échec (API injoignable, vague illisible, stat manquante), le
  fichier en place est gardé : des stats d'un mois valent mieux que pas de
  stats.
- À l'écran, le fichier est chargé une fois par session (`chargerDonjons`) ;
  absent ou illisible, l'outil le dit (« Les vagues des donjons ne sont pas
  disponibles pour le moment. ») au lieu de lever.

## Ajouter un donjon

⚠️ Un niveau s'ajoute à **deux** endroits, sans quoi il est téléchargé sans
être proposé, ou proposé sans données :

1. son identifiant SWARFARM dans `NIVEAUX_SUIVIS`
   ([vaguesDonjons.mjs](../../../scripts/lib/vaguesDonjons.mjs)) ; les niveaux
   d'un donjon se lisent dans `https://swarfarm.com/api/v2/dungeons/` ;
2. sa clé, son niveau et ses cibles dans `DONJONS_CONNUS`, la clé dans
   `CleDonjon`, et son nom dans les deux dictionnaires
   (`optimizerDonjon.donjon.noms`, le nom du jeu dans chaque langue).

Puis `npm run fetch-data`, et un passage par le test des données, qui compare
les vagues attendues au fichier.
