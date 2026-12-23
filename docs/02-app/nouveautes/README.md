# Ressources · Nouveautés (`#/releases`)

Journal des versions, **destiné aux joueurs** : ce qui a changé, version par
version. Rangé sous **Ressources**, après les Mécaniques.

Fichiers : [ReleasesPage.tsx](src/pages/ReleasesPage.tsx) ·
[releases.ts](src/data/releases.ts) (le contenu, en français) ·
[releases.en.ts](src/data/releases.en.ts) (le même, en anglais) ·
[routes.ts](src/pages/routes.ts) (route) · [PiedDePage.tsx](src/components/PiedDePage.tsx) (lien).

## Un journal par langue

⚠️ **Le journal existe en français ET en anglais** (décision de l'utilisateur) :
`RELEASES` dans releases.ts, `RELEASES_EN` dans releases.en.ts, de **même forme
entrée pour entrée** — mêmes versions, dates, tags, même nombre de points mis en
avant, mêmes changements dans le même ordre ; seuls les textes changent.
La page charge à la demande celui de la
langue affichée ([journal.ts](src/data/journal.ts), `useJournal`) ; un échec (hors ligne) s'y dit,
avec « Réessayer ». L'accueil et « Télécharger » ne
le téléchargent pas : ils lisent `__DERNIERE_PUBLICATION__`, la dernière version publiée et son
titre, calculée au build ([vite.config.ts](vite.config.ts)).
Une version ou une ligne ajoutée à l'un s'ajoute à l'autre, au même rang :
`testJournalAligne` ([journal-langues.test.ts](tests/journal-langues.test.ts))
refuse un journal désaligné, un texte vide ou resté en français. Les mots du jeu
sont ceux de chaque langue (Swift / Rapide) ; les noms de monstres et de sorts
restent tels quels. Le numéro de version et l'alignement avec `package.json` ne
se lisent que dans le français (`testAlignementVersion`) : l'anglais suit par
construction.

## Pourquoi une page dans l'app

Un joueur qui utilise le site ne va pas lire GitHub. S'il ne voit pas ce qui
bouge, une correction de calcul passe inaperçue — or c'est exactement le genre de
changement qu'il doit connaître (« ma vitesse de combat a changé, pourquoi ? »).

## Contenu — tenu à la MAIN, pas dérivé de GitHub

⚠️ `RELEASES` dans [releases.ts](src/data/releases.ts) est la **source de vérité**
de ce qui s'affiche. **Ne pas** appeler l'API GitHub :

- le site est **statique et doit rester lisible hors ligne** ;
- une dépendance réseau à un tiers ajoute quotas, CORS et pannes, pour afficher
  un contenu qui change une fois par version ;
- surtout, un message de commit n'est **pas** une note de version : le journal
  dit ce que ça change **pour le joueur**, pas comment c'est implémenté.

```ts
interface Release {
  version: string | null; // « 1.1.0 » — null = numéro pas encore tranché
  date: string;           // ISO court
  title: string;          // résumé en une ligne
  highlights?: string[];  // 1 à 3 points mis en avant
  changes: { kind: 'feat'|'fix'|'docs'; scope: string; text: string }[];
  tag?: boolean;          // false = aucun tag Git → lien GitHub masqué
}
```

⚠️ **À la souris, une version = une rangée à deux colonnes** : à gauche le
numéro, le statut (« Version actuelle », « Pas encore publiée »), la date et
« GitHub ↗ » ; à droite le titre, les points mis en avant et les changements.
Pas de carte : un filet sépare les versions, la pastille dit laquelle tourne.
Libellés : « Nouveau », « Correction ». **Au doigt**, le même filet entre les
versions ; la ligne numéro · statut · date est au-dessus du titre, faute de
place pour deux colonnes.

### ⚠️ `version: null` — la version en préparation

Une version se développe **sans savoir** si elle sortira en corrective ou en
mineure : c'est ce qu'elle contient à la fin qui tranche. Écrire un numéro
d'avance obligerait à le corriger en route, dans `package.json`, dans `releases.ts`
**et** dans le nom de la branche.

`version: null` dit « pas encore fixé ». La page affiche alors **« En
préparation »** et une pastille « Pas encore publiée », au lieu du numéro. Le
numéro s'écrit **au moment de publier**, en même temps que `package.json` et le
tag — un seul geste, un seul endroit où se tromper.

`libelleVersion()` ([journal.ts](src/data/journal.ts)) porte le préfixe `v` :
écrit en dur par l'appelant, il donnerait « vEn préparation ». Les deux pages qui
affichent une version (**Nouveautés** et l'**accueil**) passent par elle.

⚠️ **Le bandeau « Quoi de neuf » de l'accueil montre la dernière version
PUBLIÉE**, pas `RELEASES[0]`. Il sert à donner une raison de revenir : annoncer
une version en préparation promettrait des nouveautés absentes de l'app.

⚠️ **La pastille « Version actuelle » ne s'affiche pas sur une version en
préparation**, même en tête de liste : elle désigne ce qui **tourne**. La
montrer sur une version non déployée ferait croire au joueur qu'il l'utilise.

### ⚠️ Le lien « GitHub ↗ » n'est pas systématique

Chaque entrée affiche un lien vers `/releases/tag/vX.Y.Z`, sauf la **1.0.0** :
publiée avant que le dépôt existe, elle n'a pas de tag, et le lien mènerait à
un **404**.

Le lien est masqué dans deux cas :

| Cas | Marqueur | Pourquoi |
|-----|----------|----------|
| Version antérieure au dépôt | `tag: false` | Aucun tag ne lui correspondra jamais (1.0.0) |
| Version **en préparation** | `version: null` | Pas de numéro → pas d'URL de tag à construire |

Le second **ne demande aucun `tag: false`** : sans numéro il n'y a rien à
pointer, la page le déduit. Écrire le numéro à la publication fait donc
réapparaître le lien tout seul — une chose de moins à ne pas oublier.

Un lien mort est pire que pas de lien : il donne l'impression que le site est
cassé, sur la page même qui sert à montrer qu'il est entretenu.

- **La plus récente en premier** — c'est l'ordre d'affichage, et la première est
  mise en avant (cadre coloré + pastille « Version actuelle »).
- ⚠️ **Style : une phrase courte, lisible par un joueur.** Ce qui change **pour
  lui**, jamais comment c'est fait. Pas de nom de fonction, pas de formule, pas
  de détail d'implémentation — tout ça vit dans les commits et dans `docs/`.
  Repère : au-delà d'une quinzaine de mots, la ligne raconte l'implémentation.
- `scope` en **français**, comme l'interface (« Siège », « Mon compte »…).
- Les changements sont triés **nouveautés → corrections → doc** à l'affichage,
  quel que soit l'ordre de saisie.

## Version affichée

Le **pied de page** montre `v{__APP_VERSION__}`, injecté au build depuis
`package.json` ([vite.config.ts](vite.config.ts)), et **cliquable** vers cette
page. Une seule source de version, celle qu'incrémente la release.

⚠️ `package.json` et l'entrée en tête de `RELEASES` doivent **rester alignés** :
c'est le même geste, dans la même branche de release. La vérification
`alignement-version` ([alignement-version.test.ts](tests/alignement-version.test.ts))
le contrôle : la dernière version publiée du journal porte le numéro de
`package.json` (et de `package-lock.json`), une version en préparation n'existe
qu'en tête et une seule fois, aucun numéro n'apparaît deux fois.

## Modèle de branches et processus de release

`main` est **toujours la version stable en ligne**. On n'y développe pas
directement.

⚠️ **Et on n’y pousse pas non plus.** Une règle du dépôt refuse tout push
direct sur `main` (« at least 1 approving review by reviewers with write
access ») : le passage obligé est une **pull request approuvée**. Ce n’est pas
une convention d’équipe qu’on pourrait contourner — c’est le serveur qui
refuse, avec `GH013`.

```
main ──●─────────────────────────●──────────► (stable, déployée sur Vercel)
        \                       /
         └── <type>/<sujet> ───┘   (développement d'une version)
```

### ⚠️ Une branche porte un SUJET, pas un numéro

`release/1.3.1` deviendrait faux dès qu'on y ajoute une fonctionnalité : il
faudrait renommer la branche **et** supprimer l'ancien nom sur le dépôt, sinon
elle y figurerait deux fois. On nommerait la version avant de savoir ce
qu'elle sera.

Une branche s'appelle donc **`<type>/<sujet>`**, comme un message de commit : le
**type** dit ce que la branche va faire, avec les mots des commits (`feat`,
`fix`, `docs`, `refactor`, `perf`, `test`, `style`, `build`, `ci`, `chore`,
`revert`), et le **sujet** ce qu'elle contient, en deux ou trois mots, en
français : `feat/prepa-rta`, `fix/import-artefacts`, `refactor/listes-optimizer`.
**Le numéro se décide à la fusion**, quand on voit ce qu'il y a dedans. C'est le
pendant, côté Git, du `version: null` ci-dessus. Le hook `pre-commit` avertit
sur une branche hors de cette forme, sans la refuser.

Si le sujet lui-même dérive au point que le nom ment (la branche « filtres »
finit par refondre le bestiaire), renommer reste possible — mais c'est rare,
alors qu'un numéro deviendrait faux au premier `feat`.

### ⚠️ Plusieurs sujets pour une même version : la branche d'intégration

Une version qui réunit plusieurs sujets se prépare dans une **branche
d'intégration `release/vX.Y.Z`**, créée depuis `origin/main`. Chaque sujet a
sa propre branche `<type>/<sujet>`, qui part de cette release et y revient ;
on n'empile pas les branches de sujet l'une sur l'autre. Pour elles, la
release tient le rôle que `main` tient d'ordinaire.

- **On ne travaille jamais sur la release** : on en part
  (`git switch -c <type>/<sujet> origin/release/vX.Y.Z`), et on n'y pousse
  rien qui n'ait été vérifié.
- **Chaque sujet y revient par une PR** (`--base release/vX.Y.Z`), en merge
  commit : sa CI tourne sur la fusion avec la release. La règle d'approbation
  ne porte que sur `main`.
- On ne fusionne la release dans une branche de sujet que si on a besoin de
  ce qu'elle contient, ou pour résoudre des conflits de fusion.
- **L'étape 4 se fait une seule fois, sur la release** (entrée unique dans
  `releases.ts` — deux entrées `version: null` deviennent une, pas deux
  entrées au même numéro — numéro dans `package.json`, `tsc`, lint,
  `build`), et c'est **elle** qui part en PR vers `main` (étape 5), dont
  la CI passe la suite complète.

### Les cinq étapes

1. **Créer la branche** sur son sujet, depuis la release en préparation s'il y
   en a une, sinon depuis `main` :
   `git fetch origin && git switch -c feat/prepa-rta origin/release/vX.Y.Z`
   (ou `origin/main`)
2. **Développer dessus**, commits conventionnels (`feat(scope):`, `fix(scope):`,
   `docs(spec):`).
3. **Dès le début**, ajouter l'entrée **en tête** de
   [`src/data/releases.ts`](src/data/releases.ts) **et** de sa version anglaise
   [`src/data/releases.en.ts`](src/data/releases.en.ts) — c'est ce que les joueurs
   liront sur la page **Nouveautés** — avec **`version: null`** : le numéro
   n'est pas encore tranché, la page affiche « En préparation » et masque le
   lien « GitHub ↗ » qui mènerait à un **404**.
4. **Avant de fermer la version**, dans la même branche :
   - **choisir le numéro** d'après ce que contient la branche (voir la table de
     numérotation ci-dessous) ;
   - l'écrire dans `version` de [`package.json`](package.json) **et** dans
     l'entrée de `releases.ts` et de `releases.en.ts`, à la place du `null` ;
   - vérifier `npx tsc --noEmit`, `npm run lint` et `npm run build` ; la
     suite complète tourne dans la CI de la PR, pas en local (sauf demande).

   ⚠️ **ENTIÈREMENT avant d’ouvrir la PR, et l’ordre n’est pas indicatif.**
   Tout commit poussé après l’ouverture fait TOMBER les approbations déjà
   données : la revue repart de zéro, et il faut redemander à quelqu’un —
   pour un commit d’une seule ligne que l’étape 4 demande de faire AVANT.

   ⚠️ Le coût ne se voit pas sur soi : il tombe sur la personne à qui il faut
   redemander une revue déjà faite.

   ⚠️ Rien ne doit rester à pousser après cette étape — voir l’avertissement
   ci-dessus.

5. **Ouvrir la PR**, la faire approuver, fusionner en **merge commit**, taguer,
   publier :
   ```bash
   gh pr create --base main --head feat/prepa-rta --title "…" --body-file …
   # … puis, une fois approuvée par QUELQU’UN D’AUTRE (voir ci-dessous) :
   gh pr merge <n> --merge --subject "Merge feat/prepa-rta — v1.5.0 …"
   git fetch origin && git switch main && git merge --ff-only origin/main
   git tag -a v1.5.0 <commit de merge> -m "…" && git push origin v1.5.0
   gh release create v1.5.0 --title "v1.5.0 — …" --notes "…"
   # la branche est conservée : elle reste sur origin, rien à supprimer
   ```

   ⚠️ **Le push direct sur `main` est REFUSÉ par le dépôt.** Une règle exige
   « at least 1 approving review by reviewers with write access » : un
   `git push origin main` échoue sur `GH013: Repository rule violations`,
   même après un `merge --no-ff` local parfaitement valide. On passe donc par
   la PR, qui est le seul chemin que la règle laisse ouvert.

   ⚠️ **L’émetteur de la PR ne peut pas l’approuver.** Quand elle est ouverte
   depuis le compte du propriétaire (ce que fait `gh pr create`), c’est un
   **autre contributeur disposant du droit d’écriture** qui doit approuver —
   l’approbation de l’émetteur ne compte pas et apparaît `DISMISSED`. Sans
   cela, `gh pr view` rend `reviewDecision: REVIEW_REQUIRED` et
   `mergeStateStatus: BLOCKED`, et le merge reste impossible.

   ⚠️ **Le tag se pose sur le commit de merge produit par GitHub**, pas sur un
   merge local. Un merge local jamais poussé ne sera jamais sur `main` : un
   tag posé dessus part quand même sur le dépôt (le push d’un tag emporte ses
   objets) et désigne alors un commit hors de toute branche — `gh release`
   publierait une version pointant vers du code absent de `main`. Vérifier
   avant de publier :
   ```bash
   git rev-list -n1 v1.5.0        # doit égaler…
   git rev-parse origin/main      # …ceci
   ```

   ⚠️ **`--merge`, jamais `--squash`** — voir la note ci-dessous : la raison
   vaut à l’identique pour le bouton de l’interface GitHub.

⚠️ **Le message de merge fait le lien** entre le sujet et le numéro : c'est la
seule trace qui relie `feat/prepa-rta` à `v1.5.0`. Sans lui, retrouver la
branche d'une version demande de fouiller les dates.

⚠️ **Un MERGE COMMIT, jamais un squash** — `gh pr merge --merge`, ou « Create a
merge commit » dans l’interface, jamais « Squash and merge ». Un squash
**recopie le contenu sans enregistrer la parenté** : Git ignore alors que la
branche a été fusionnée. Elle
n'apparaît pas dans `git branch --merged`, et `git log main..<type>/<sujet>`
ressort ses commits comme s'ils manquaient — alors que tout est bien dans `main`.
On ne peut plus distinguer une branche publiée d'une branche oubliée. Le merge
classique enregistre ce lien : c'est ce qui rend l'état vérifiable.

**Les branches sont conservées** — elles montrent d'un coup d'œil ce qui a été
livré, sujet par sujet, et le détail des commits reste accessible sans dérouler
l'historique de `main`. Le point de retour est le **tag**.

Les branches `release/1.3.0`, `release/1.4.0`, `release/1.5.0` et les branches
`forge/…` gardent leur nom : la convention `<type>/<sujet>` vaut pour les
branches créées après elle.

### Numérotation

SemVer, lue **du point de vue du joueur** — choisie à l'**étape 4**, une fois la
branche terminée, en regardant ce qu'elle contient (`git log main..<type>/<sujet>`) :

| Incrément | Quand |
|---|---|
| **majeure** `2.0.0` | refonte, ou changement qui casse un format d'export |
| **mineure** `1.2.0` | nouvelle section, nouvelle fonctionnalité |
| **corrective** `1.1.1` | correction seule, aucune nouveauté |

⚠️ **`package.json`, l'entrée de `releases.ts` et le tag portent le même
numéro.** Le pied de page affiche la version de `package.json` et pointe vers la
page Nouveautés : trois valeurs désalignées, et le joueur lit un journal qui ne
correspond pas à ce qu'il utilise.
