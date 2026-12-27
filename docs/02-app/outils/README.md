# Outils (`#/outils`)

Voir aussi : [../optimizer/](../optimizer/), [../speed-tuning/](../speed-tuning/),
[../calculateur-degats/](../calculateur-degats/), [../optimizer-donjon/](../optimizer-donjon/),
[../degats-reels/](../degats-reels/).

Boîte à outils de calcul, distincte de « Mon compte » (qui explore le
compte) et du Siège/RTA (qui préparent des équipes). Structurée pour
accueillir plusieurs outils sans retoucher la nav (ajouter une branche =
ajouter un outil).

Fichier racine : [OutilsPage.tsx](src/pages/OutilsPage.tsx). Données passées
en prop depuis [App.tsx](src/App.tsx) : `box` (6★), `runes`, `allMonsters`.
⚠️ **Speed tuning ne dépend pas d'un compte importé** (il lit `allMonsters`
et la vitesse se saisit) : il passe AVANT la garde « aucune donnée de compte »,
qui est propre à l'Optimizer. **Le Calculateur de dégâts non plus** : sans
compte, on y choisit deux monstres du bestiaire et on saisit leurs stats ; un
compte y ajoute ses builds (`importCommun`, `runes`, `artifacts`, `relics`).
**L'Optimizer de donjon, lui, demande un compte** (`box`, `runes`,
`artifacts`, `relics`) : il porte son propre écran « Aucun compte importé ».

## Navigation par dropdown

« Outils » est un **dropdown de nav**, même mécanique que « Mon compte » et
« Ressources », **inséré entre les deux** (voir
[transverse/feat-navigation/](../transverse/feat-navigation/README.md)).

| Sous-section | Route | Spec |
|--------------|-------|------|
| Optimizer | `#/outils/optimizer` | [optimizer/](../optimizer/) |
| Speed tuning | `#/outils/speed-tuning` | [speed-tuning/](../speed-tuning/) |
| Calculateur de dégâts | `#/outils/calculateur-degats` | [calculateur-degats/](../calculateur-degats/) |
| Optimizer de donjon | `#/outils/optimizer-donjon` | [optimizer-donjon/](../optimizer-donjon/) |

La sous-section courante est déduite du hash (`parseHash` dans
[App.tsx](src/App.tsx)) et passée en prop `sub`.

## Briques de calcul

Pas une page : un modèle de calcul partagé, documenté à part parce qu'il
dépasse l'écran qui le consomme aujourd'hui.

- [degats-reels/](../degats-reels/) — dégâts d'un **sort précis** contre un
  adversaire configuré ([damage.ts](src/lib/damage.ts)). Alimente l'objectif
  de recherche « Dégâts réels » de l'Optimizer, le Calculateur de dégâts et le
  combat simulé de l'Optimizer de donjon, et
  porte la **source unique** du facteur de défense pour toute l'app.

## État & persistance

La page elle-même ne garde rien. Chaque outil tient son état, décrit dans sa
fiche ; celui du Calculateur de dégâts (ses deux fiches et l'état du
défenseur) : [calculateur-degats/feat-fiches.md](../calculateur-degats/feat-fiches.md#relecture) ;
celui de l'Optimizer de donjon (équipe, scénario, conditions) :
[optimizer-donjon/feat-ecran.md](../optimizer-donjon/feat-ecran.md#létat-gardé).

## Confidentialité

Tout est calculé **côté navigateur**, jamais envoyé. L'outil ne modifie
jamais le compte importé : il est purement indicatif.
