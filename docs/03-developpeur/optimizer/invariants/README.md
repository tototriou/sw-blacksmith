# Optimizer — invariants

Les contraintes critiques de l'Optimizer, un fichier par domaine. Une entrée = une règle qu'un
chantier qui l'ignore casse, avec sa source.

**Avant un chantier Optimizer** : repérer sa ligne ci-dessous, lire en entier les fichiers qu'elle
nomme, et eux seuls. Un chantier sur plusieurs lignes lit les fichiers de chacune.

**Puis chercher le nom de chaque fonction, type ou champ modifié dans tout ce dossier** : une règle
peut le citer depuis un autre domaine.

```bash
grep -rn 'nomDuSymbole' docs/03-developpeur/optimizer/invariants/
```

## Le changement touche…

| Le changement touche… | Lire |
| --- | --- |
| le calcul des stats, les conditions min/max, les buffs, les auras, les compétences d'invocateur | [stats-et-slots.md](stats-et-slots.md) |
| la recherche de runes : élagages, pré-filtrage, rétention, appariement, préréglages, diagnostic « 0 résultat » | [algorithme.md](algorithme.md), [stats-et-slots.md](stats-et-slots.md) ; [reliques.md](reliques.md) et [artefacts.md](artefacts.md) si une borne ou la validation change |
| la répartition entre Workers, le transport des candidats, le plafond de builds, l'arrêt d'une recherche | [workers.md](workers.md), [algorithme.md](algorithme.md) |
| le choix des artéfacts, les verrous de sous-propriétés, « Meilleurs artéfacts » | [artefacts.md](artefacts.md) |
| les reliques, la résolution exacte de l'équipement d'un build | [reliques.md](reliques.md), [artefacts.md](artefacts.md) |
| « Dégâts réels » : formules, passifs, contexte de combat, fenêtre du combat | [degats-reels.md](degats-reels.md) ; [stats-et-slots.md](stats-et-slots.md) si un buff, un lead ou une aura change |
| les cartes et le tableau de résultats, le tri, les filtres, la page, le classement, la file de résolution, les builds épinglés | [resultats.md](resultats.md) ; [workers.md](workers.md) si un Worker change |
| le choix du monstre, l'exemplaire, la disposition de l'écran, l'exclusion de runes, les runes imposées, la recette | [ecran.md](ecran.md) |
| les listes de travail, la réservation, les équipes et leurs leads, les mémoires des membres, le point de sauvegarde | [listes-et-equipes.md](listes-et-equipes.md) |
| l'import d'équipes (siège, prépa RTA, recommandation, speed tuning) | [import-equipes.md](import-equipes.md), [listes-et-equipes.md](listes-et-equipes.md) |
| le harnais de diagnostic, une mesure du moteur | [harnais.md](harnais.md) |

## Documents

| Document | Contenu |
| --- | --- |
| [stats-et-slots.md](stats-et-slots.md) | Calcul des stats, conditions, contextes de combat du monstre, sets d'aura. |
| [algorithme.md](algorithme.md) | Recherche des runes : élagages sûrs, rétention heuristique, appariement, budgets, near-miss. |
| [artefacts.md](artefacts.md) | Éligibilité, paire représentative, bornes, verrous, « Meilleurs artéfacts ». |
| [degats-reels.md](degats-reels.md) | Lecture des formules, passifs, critique, lignes d'artéfact dans les dégâts, fenêtre du combat. |
| [workers.md](workers.md) | Collecte et transport des candidats, plafond de builds, appariement parallèle, pannes. |
| [harnais.md](harnais.md) | Fidélité du harnais à la production, overrides, mesures de temps, verdicts. |
| [reliques.md](reliques.md) | Contexte relique, bornes, résolution exacte, règle de jeu R, dominance. |
| [resultats.md](resultats.md) | Classement, tri, filtres d'affichage, page, file de résolution, builds épinglés. |
| [ecran.md](ecran.md) | Choix du monstre et de l'exemplaire, disposition, critères, exclusion et runes imposées. |
| [listes-et-equipes.md](listes-et-equipes.md) | Listes et réservations, équipes et leads, mémoires, identités, point de sauvegarde. |
| [import-equipes.md](import-equipes.md) | Conversion des équipes importées, rapport d'import, navigation. |

## Statut des entrées

Ces fichiers ne sont pas normatifs : la règle vit dans sa source et **se modifie dans les deux, dans
le même commit**. Une règle locale à une section (agencement fin d'un bloc, largeur, duplication
bureau/mobile) reste dans sa section et n'est pas recopiée ici. `(doute : …)` marque une entrée que
la review doit trancher. Critère d'entrée et maintenance :
[Tenir les invariants](../README.md#tenir-les-invariants).
