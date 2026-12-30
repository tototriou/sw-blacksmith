# Le travail par compte

Voir aussi : [feat-sauvegarde-session.md](feat-sauvegarde-session.md) (le format du travail rangé), [feat-import-compte/bouton-import.md](feat-import-compte/bouton-import.md#le-dossier-sw-exporter--lapp-de-bureau-seulement) (le dossier SW Exporter).

Chaque compte garde son propre travail : changer de compte range celui du compte
quitté et reprend celui du compte choisi, sans rien demander.

⚠️ **Dans l'application de bureau seulement.** Sur le site et dans
l'application Android, importer un autre compte remplace la prépa RTA, le siège
et la box.

## Ce qui change de compte

On change de compte en choisissant un autre invocateur du dossier SW Exporter
(carte du compte, Réglages, ou un dossier qui n'a qu'un export), ou en
important à la main le fichier d'un autre compte. Le compte est reconnu par son
identifiant (`wizard_id`, conservé dans `StoredAccount.wizardId`), jamais
affiché.

| Propre à chaque compte (`CLES_COMPTE`) | Commun à tous (`CLES_COMMUNES`) |
| --- | --- |
| prépa RTA et ses catégories, siège et ses comptes rendus, arènes, listes et objectifs de l'Optimizer | recommandations, monstres personnalisés |
| « Mes équipes », le compte importé, l'état des écrans | thème, langue, réglages d'affichage |

Les deux listes sont dans [session.ts](../../../src/lib/session.ts). Une clé de
stockage nouvelle entre dans l'une ou l'autre.

La **session en cours** (le fichier que Ctrl+S réécrit) est propre à chaque
compte (`parCompte` de `session.json`), comme les exports déjà lus
(`lusParCompte` de `swex.json`).

## Le changement

1. La page compose la session du compte affiché et demande le changement
   (`changerDeCompte`, `src/App.tsx`).
2. Le processus principal la range dans `comptes/<wizard_id>.json`, sous le dossier
   des données de l'app ([travaux.ts](../../../bureau/travaux.ts)).
   ⚠️ **Un échec d'écriture ne change rien** : la modale « Le compte n'a pas
   changé : ton travail n'a pas pu être gardé » le dit.
3. La page redémarre, et le travail du compte choisi s'applique avant le
   premier rendu, comme une session chargée
   ([feat-sauvegarde-session.md](feat-sauvegarde-session.md#charger-application-de-bureau)),
   clés communes exceptées (`appliquerTravailDuCompte`). La notification « Compte
   de <invocateur> : ton travail est repris » l'annonce.
4. Puis l'export du compte choisi, ou le fichier importé à la main, s'applique
   par-dessus comme un nouvel export
   ([bouton-import.md](feat-import-compte/bouton-import.md#le-dossier-sw-exporter--lapp-de-bureau-seulement)).
   Le premier export reçu n'efface pas les critères de l'Optimizer repris ; une
   rune imposée qui n'est plus dans l'inventaire est oubliée.

Un compte **sans travail rangé** ouvre une app vide, et son export s'importe en
entier. Un travail rangé illisible est signalé, et l'app repart de l'export.

Rien ne change de compte quand le compte choisi est celui affiché, ni quand
l'app est vide et qu'aucun travail n'est rangé à son nom : il s'installe sur
place. Un export du dossier qui n'est pas celui du compte affiché fait changer
de compte, jamais ne s'y mêle.

## Conservation et effacement

- **Gardé d'office**, comme tout au bureau
  ([persistance.md](feat-import-compte/persistance.md#dans-lapplication-de-bureau--gardé-doffice)).
- **Pour qui avait refusé « Garder mes données »** : rien ne s'écrit, le travail
  rangé reste en mémoire jusqu'à la fermeture. L'accepter l'écrit ; revenir au
  refus efface le dossier `comptes` et garde le travail en mémoire. Les
  recommandations et les monstres personnalisés, qui ne vivent alors que dans la
  page, traversent son redémarrage avec la demande (`communs`).
- **« Tout supprimer »** efface aussi le travail rangé de tous les comptes et
  leurs sessions en cours.

## Un compte sans identifiant

Un compte conservé sans `wizardId` est reconnu par l'invocateur suivi, si un de
ses exports a été appliqué. Sinon l'app ne peut pas le ranger : elle ouvre
« Sauvegarder ta session ? » avant de le remplacer, si son travail a changé
depuis la dernière sauvegarde
([feat-sauvegarde-session.md](feat-sauvegarde-session.md#changements-non-enregistrés-application-de-bureau)).

## Vérifier

```
node tests/run.mjs travailparcompte bureauswex bureausession chargementsession session renduchangementcompte
npm run bureau:preuve -- --swex   # le parcours dans l'app
```
