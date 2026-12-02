# Reprise — tri des artéfacts (temporaire, à supprimer)

Notes de session du 2 décembre 2026, pour reprendre le travail sur un autre poste. La doc de
référence reste [feat-tri-artefacts.md](docs/02-app/compte/feat-tri-artefacts.md).

## Reprendre

Tout est sur la branche `feat/tri-artefacts`. Aucune pull request n'est ouverte.

```bash
git fetch origin
git switch feat/tri-artefacts
npm ci
node tests/run.mjs --silencieux tri-artefacts compte renvois   # 534 vérifications
npm run bureau                                               # ou npm run dev
```

- Le code : `src/lib/triArtefacts.ts` (tout le calcul), `src/components/account/ArtifactsTri.tsx`
  (l'écran), tests dans `tests/tri-artefacts.test.ts`.
- L'export de compte servant aux mesures n'est pas dans le dépôt : le recopier à la main. Les
  scripts de mesure étaient dans un dossier temporaire et sont perdus ; à réécrire si besoin.

## Le besoin

Aider n'importe quel joueur à se débarrasser de ses artéfacts obsolètes, sans tout vouloir vendre.
L'outil est public : il doit marcher sur un compte avancé comme sur un compte débutant. La
profondeur gardée est la même partout, seule sa qualité change. Chaque pièce reçoit un verdict :
**À garder**, **À voir** ou **À vendre**, avec une raison en une phrase.

## L'algorithme tel qu'il est

Chaque pièce est jugée par la première règle qui s'applique, dans cet ordre :

1. **Intangible** : gardé.
2. **Échelle** : parmi les meilleures de sa propriété, pour sa sorte (attribut ou type), sa cible
   **et sa principale** → gardée. Sinon, parmi les 3 meilleures du compte sur la propriété et la
   principale → gardée.
3. **Quad** (4 améliorations sur une ligne) : gardé.
4. **Multi** : au moins 2 lignes de dégâts proportionnels, battue de moins de 12 → à voir.
5. **Battue** par 6 pièces ou plus du même groupe → à vendre.
6. **Ligne principale** : une seule ligne utile, hors échelle → à vendre.
7. **Peu cohérente** : sous la médiane de son groupe → à vendre.
8. Sinon **cohérente** → à voir.

Deux corrections s'appliquent ensuite à une pièce à vendre :

- **Ex æquo** : à la valeur du seuil d'une échelle sur une ligne forte, la raison le dit (« N
  artéfacts ont la même valeur, celui-ci est moins cohérent »). Départage : 0,9 × cohérence + 0,1 ×
  score ramené au meilleur du compte.
- **Utilisée** : portée par un monstre ou dans un preset RTA → à voir, jamais à vendre, en tête de
  la liste « À voir ».

### Les échelles

- Nombre gardé = max(3, arrondi(profondeur de la propriété × part de la principale × demande de la
  cible × facteur)). Facteur : Serrée 0,6 · Normale 1 · Large 1,5.
- Part de la principale : la part d'ATQ, PV ou DEF parmi les pièces de la cible qui portent la
  propriété.
- Une ligne n'entre dans une échelle qu'à la moitié de son plafond ; à défaut, le top 3 se garde
  quand même.
- Profondeurs fixes, tirées de ce qui se joue : multi-coups (dégâts prop. 8 à 12) avant nuker (cible
  unique, crits de compétence 3 à 9), avant dégâts et réductions élémentaires (6).

### La cohérence

- Huit rôles : multi-coups, nuker, bruiser, tank, soigneur, débuffeur, buffeur, poseur de bombes. La
  pièce prend son meilleur rôle.
- Une ligne pas encore montée compte pour moitié. Un type qui exclut le rôle multiplie par 0,6.
- Une principale qui ne va pas avec le rôle, ou une ligne contredite, coûte **5 points**, sans
  exclure la ligne.
- Combinaisons voulues : lignes offensives ensemble (bruiser) ; soins et précision d'une compétence
  (support type Arella) ; dégâts de bombe avec précision S2 et S3, jamais S1 (principale ATQ
  attendue).

### Les pièces utilisées

Les presets RTA sont lus à l'import (`world_arena_artifact_equip_list`) et conservés avec le compte
(champ optionnel `artefactsRta`, sans changement de version du schéma). Le compte en direct (plugin
SWEX) les lit à la connexion.

## Les décisions de la session

| Décision | Pourquoi |
| --- | --- |
| Pièce portée ou dans un preset RTA : « à voir », jamais « à vendre » | Le joueur tranche ce qu'il utilise |
| Principale qui ne va pas avec les lignes : −5 points, pas d'exclusion | La pièce reste utilisable |
| Quads et meilleurs du compte toujours gardés | Pièces introuvables |
| Lignes offensives ensemble = cohérent (bruiser) | Elles servent le même monstre |
| Soins + précision d'une même compétence = cohérent | Supports type Arella |
| Bombe + précision S2/S3 = poseur de bombes, pas la S1 | Aucun monstre ne pose de bombe en S1 |
| Profondeur identique à tous les niveaux de compte | Seule la qualité gardée change |
| Profondeur calibrée sur ce qui se joue (siège, RTA, Cairos) | Multi-coups > nuker > élémentaire |
| Au minimum le top 3 de chaque propriété | Les meilleures d'une ligne ne partent jamais |
| Ex æquo départagés à 90 % cohérence + 10 % score, et dit clairement | Éviter une raison fausse |
| Principale différente = d'autres artéfacts ; profondeur **partagée** | Entière, elle triplait (91 % gardé) |
| Abandonné : un graphe pondéré par compétence | Trop compliqué |

## Mesures sur le compte de test

2 160 artéfacts, tous au +15 ; 265 ont une ligne convertie.

| Profondeur | À garder | À voir (dont utilisées) | À vendre |
| --- | --- | --- | --- |
| Serrée | 1 638 | 310 (109) | 212 |
| Normale | 1 693 | 283 (100) | 184 |
| Large | 1 799 | 231 (85) | 130 |

Avant la séparation par principale, la Normale vendait 255 pièces. 51 pièces portent une raison
« ex æquo ».

## Points ouverts

- [ ] **La pièce « Dgts CRIT 1re attaque +17 % » (Support, ATQ)** : à vendre en ex æquo, 3e sur 18,
  à égalité au seuil de 3 places avec une pièce plus cohérente (elle : 26 %, nuker). Jugée correcte :
  trancher entre une 4e place et un départage qui pèse plus le score.
- [ ] **« Une ligne pas montée peut l'être et gagner en cohérence »** : tous les artéfacts du compte
  de test sont au +15, aucune ligne ne peut plus monter ; une ligne pas montée compte déjà pour
  moitié. Préciser : conversion d'une ligne, ou pièces sous +15 d'autres comptes ?
- [ ] Continuer la revue de la liste « À vendre » dans l'app.
- [ ] Pas décidé : boutons Garder / Vendre qui se souviennent ; ne vendre d'office que les pièces
  dominées ; situer le compte et ses manques (page Objectifs).
- [ ] Avant la pull request : supprimer ce fichier, relire le diff, ouvrir la PR vers la release
  visée. Pas d'entrée `releases.ts` dans cette branche.
