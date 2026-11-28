# Système visuel — trois thèmes

Partie de [Système visuel](README.md).

## Un sombre, deux clairs

| Thème | Nom | Quand |
|-------|-----|-------|
| Sombre | **Forge** | `prefers-color-scheme: dark` |
| Clair | **Cendre** | `prefers-color-scheme: light`, et défaut si non exprimé |
| Clair, au choix | **Atelier** | à la place de Cendre, pour qui l'a choisi |

Le thème suit le navigateur **par défaut**, et se force depuis le menu ⚙
(`Auto` / `Clair` / `Sombre`). Un second réglage, « Thème clair », dit lequel
des deux clairs s'applique quand le thème est clair (voir
[Réglage](reglage-du-theme.md#réglage-du-thème)).

⚠️ **Les deux choix se stockent comme des réglages, pas comme des données.**
Ils s'écrivent toujours dans `localStorage`, même persistance refusée — comme
le choix de conservation lui-même et la mesure de score (voir
[persistance.md](../../../02-app/transverse/feat-import-compte/persistance.md), « Un seul interrupteur pour toute l'app »). Un thème oublié à
chaque visite serait un bug, pas une protection.

### Pourquoi des directions nommées et pas une palette inversée

Une inversion mécanique produit un thème clair délavé : les gris qui portaient la
profondeur en sombre deviennent des gris sales sur blanc. Forge, Cendre et
Atelier sont **trois systèmes cohérents chacun**, qui partagent leur structure
de tokens mais pas leurs valeurs.

- **Forge** — charbon brun presque noir, **braise** (`#FF7A1A`) en accent
  unique, laiton pour les étoiles, données chiffrées en mono. La braise reste à
  distance du rouge de l'élément Feu : ΔE 9,7 (OKLab ×100).
- **Cendre** — le pendant clair de Forge : page pierre claire (`#F4F2EE`),
  cartes et barres blanc chaud, encre charbon. En aplat, la braise de Forge
  **compensée pour le fond clair** (`#FF8924`), et une **braise foncée**
  (`#A54A03`) pour tout ce qui se lit ou se trace : la vive tombe sous 2,4 sur
  fond clair (voir « Deux braises » dans
  [tokens-couleurs.md](tokens-couleurs.md)).
- **Atelier** — papier chaud, encre de l'atelier, la braise de Forge en aplat
  (`#FF7A1A`) et sa braise foncée (`#A64F11`).

### Ce que Cendre tient de Forge

Cendre n'inverse pas Forge : il en reprend la **famille de teintes** et la
**hiérarchie**, mesurées en OKLCH.

- **La teinte des neutres.** Les charbons de Forge sont tous dans la même
  teinte chaude, avec très peu de couleur (chroma 0,003 à 0,007), et son texte
  est une crème. Les surfaces et les encres de Cendre sont dans cette teinte.
- **Très peu de couleur dans les fonds.** Chroma 0,006 sur `bg`, contre 0,017
  en Atelier : c'est la dose, pas la teinte, qui fait le beige d'un papier.
- **Les mêmes couleurs, au même poids.** Vert, ocre et rouge gardent la teinte
  qu'ils ont dans Forge, et sont réglés avec la braise lisible au même
  contraste (4,75 à 4,78 sur `panel2`) : aucune ne pèse plus que les autres.
- **Un seul accent.** La braise vive reste l'aplat du bouton principal et du
  cran sélectionné, comme dans Forge.
- ⚠️ **La même braise à l'œil, pas la même valeur.** Entouré de clair, l'orange
  de Forge paraît plus sombre et plus rouge que sur le charbon (contraste
  simultané). La braise vive de Cendre est donc un peu plus claire et tirée de
  5° vers le jaune (`#FF8924` pour `#FF7A1A`), pour **paraître** la même ; son
  survol, son appui et le cristal du logo en découlent.
- **Des aplats au poids de la braise.** Une couleur foncée pour se lire en
  texte (le laiton, les paliers des résumés) est terne en barre ou en piste
  d'interrupteur : chacune a son jeton `-aplat`, dans sa teinte de Forge et au
  contraste de la braise vive (voir « Paliers des résumés du compte » dans
  [tokens-couleurs.md](tokens-couleurs.md)).
- **Un symbole de set à la recette de son thème.** Le doré clair qui ressort
  sur le charbon s'efface sur une carte claire : en clair, le symbole reste
  doré et un liseré bronze le détache du fond (voir « Symboles de sets » dans
  [tokens-couleurs.md](tokens-couleurs.md)).

### Ce que les deux clairs partagent

Cendre est le `:root` nu d'[index.css](../../../../src/index.css) ; Atelier
n'y redéfinit que ce qui fait sa chaleur : surfaces, bordures, encres, les
deux braises (la vive y garde la valeur de Forge) et le cristal du logo,
sémantique et fonds doux. Tout le reste est commun aux deux clairs —
l'encre posée sur la braise, les couleurs d'élément, le laiton, les séries et
les guildes des graphes, les raretés, les paliers du résumé de compte et les
aplats, les
rayons.

⚠️ **Un jeton commun se mesure sur les deux clairs** : la pierre de Cendre et le
papier d'Atelier ne lui donnent pas le même contraste
([contraste.md](contraste.md)).

### Trois blocs, un ordre

| Bloc d'`index.css` | Sélecteur | Porte |
|---|---|---|
| Cendre | `:root` | toutes les valeurs du clair par défaut |
| Atelier | `:root[data-theme-clair='atelier']` | les seuls jetons qui diffèrent de Cendre |
| Forge | `@media (prefers-color-scheme: dark)` sous `:root:not([data-theme='light'])`, et `:root[data-theme='dark']` | des renvois aux variables `--forge-*` |

⚠️ **Le bloc d'Atelier précède les déclencheurs de Forge.** Les trois
sélecteurs ont la même spécificité : c'est leur place dans la feuille qui fait
gagner Forge quand `data-theme-clair="atelier"` reste posé sous un thème
sombre. Forge redéfinit tout jeton qu'Atelier redéfinit, sinon une couleur
d'Atelier traverserait en sombre. Les deux règles sont vérifiées, avec les
contrastes de chaque thème, par `node tests/run.mjs themes`.
