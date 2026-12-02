# Tri des artéfacts — pistes futures

Le tri de Mon compte › Artéfacts juge chaque pièce : à garder, à voir, à vendre
([feat-tri-artefacts.md](../02-app/compte/feat-tri-artefacts.md), qui décrit l'algorithme, ses
règles de cohérence et ses mesures). Une piste est ce qui n'est pas fait : avant de s'y fier,
vérifier dans le code qu'elle ne l'a pas été depuis. Une piste réalisée quitte ce registre ; ce
qu'elle produit se décrit dans la fiche.

| Piste | Bloquée par | Fiche à compléter |
| --- | --- | --- |
| Ex æquo au seuil d'une échelle | un arbitrage | [feat-tri-artefacts.md](../02-app/compte/feat-tri-artefacts.md) |
| Lignes encore améliorables | un arbitrage | [feat-tri-artefacts.md](../02-app/compte/feat-tri-artefacts.md) |
| Revue de la liste « À vendre » | rien | [feat-tri-artefacts.md](../02-app/compte/feat-tri-artefacts.md) |
| Garder ou vendre à la main, mémorisé | une décision | [feat-tri-artefacts.md](../02-app/compte/feat-tri-artefacts.md) |
| Ne vendre d'office que les pièces dominées | une décision | [feat-tri-artefacts.md](../02-app/compte/feat-tri-artefacts.md) |
| Situer le compte et ses manques | une décision | la fiche des Objectifs du compte |

## Reprise (temporaire)

État au 2 décembre 2026, à retirer quand la branche `feat/tri-artefacts` est proposée à la
relecture. Rien n'est ouvert en pull request.

```bash
git fetch origin && git switch feat/tri-artefacts && npm ci
node tests/run.mjs --silencieux tri-artefacts compte renvois
```

L'export de compte des mesures n'est pas dans le dépôt : le recopier à la main. Les scripts de
mesure sont à réécrire (ils vivaient hors du dépôt). Dernier changement : les échelles, les rangs et
les meilleurs du compte se comptent par principale, la profondeur se partageant entre ATQ, PV et
DEF.

## Ex æquo au seuil d'une échelle

Cas relevé : « Dgts CRIT 1re attaque +17 % » (type Support, principale ATQ), 3e sur 18, à égalité
au seuil d'une échelle de 3 places avec une pièce plus cohérente. Elle part en vente (cohérence
26 %, nuker) alors que le joueur la juge correcte. À trancher : une place de plus pour les ex æquo
d'une ligne montée, ou un départage où le score pèse plus que 10 % (`POIDS_SCORE_DEPARTAGE`).

## Lignes encore améliorables

Une ligne pas encore montée compte pour moitié dans la cohérence. Remarque du joueur : une pièce
dont les lignes n'ont pas été montées peut l'être et gagner en cohérence. Sur le compte de mesure,
les 2 160 artéfacts sont au +15 : plus aucune ligne n'y monte. À préciser : les pièces sous +15
d'autres comptes, ou la conversion d'une ligne (265 pièces du compte en ont une).

## Revue de la liste « À vendre »

Le joueur parcourt la liste dans l'app et relève les pièces qu'il garderait ; chaque cas relevé
devient une règle ou un test de `tests/tri-artefacts.test.ts`.

## Garder ou vendre à la main, mémorisé

Des boutons Garder / Vendre sur la tuile, dont le choix survit à un nouvel import. Proposé, pas
décidé ; demande une clé conservée par `usePersistence`.

## Ne vendre d'office que les pièces dominées

Réserver « À vendre » aux pièces battues sur toutes leurs lignes, le reste passant « À voir ».
Proposé, pas décidé.

## Situer le compte et ses manques

Dire où se situe le compte (avancé ou non) et ce qui lui manque, par exemple dans les Objectifs.
Proposé, pas décidé.
