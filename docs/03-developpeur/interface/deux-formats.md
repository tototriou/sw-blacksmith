# Deux formats de premier rang

SW Blacksmith est **une seule application responsive** — une base de code, un
déploiement. Mais elle vise **deux plateformes** : le téléphone et
l'ordinateur, et **aucune des deux n'est le cas dégradé de l'autre**.

C'est la règle de cadre : **elle prime sur tout arbitrage d'interface**, et toute
spec de page se lit avec elle en tête. Pourquoi ce choix, et ce qu'il écarte :
[deux-formats-de-premier-rang.md](../../04-decisions/adr/deux-formats-de-premier-rang.md).

## La conséquence pratique

> **Une correction destinée à un format ne touche pas l'autre.**

Une seule base de code, donc, mais deux intentions distinctes à l'intérieur.

Quand on refait un écran pour le téléphone, le bureau garde le sien — et
réciproquement. Ce n'est pas de la prudence : c'est que les deux problèmes ne
sont pas les mêmes.

⚠️ **« L'autre format en profiterait aussi » est le raisonnement à éviter.** Il
paraît généreux et coûte cher : il déplace les repères d'un utilisateur qui ne
demandait rien, sur un écran qui ne souffrait de rien. Un changement ne se
justifie que par un défaut CONSTATÉ sur le format qu'on touche.

### Ce qui est global malgré tout

Trois catégories seulement, et elles se reconnaissent au fait qu'aucun des deux
formats ne les voudrait autrement :

| Catégorie | Exemple |
|-----------|---------|
| **Correction de bug** | Une popup qui sort de l'écran, un débordement horizontal, un calcul faux |
| **Donnée et logique métier** | Les vitesses, les paires de collaboration, les scores de rune |
| **Vocabulaire du jeu** | Les libellés viennent du jeu, dans les deux formats |

Tout le reste — disposition, densité, taille, ordre, choix d'un contrôle — est
**par format**.

## Où passe la frontière

Deux frontières, pour deux questions différentes.

### La NAVIGATION : `lg` (1024 px)

Barre latérale au-dessus, barre d'onglets en dessous. C'est une question de
largeur : une barre latérale de 224 px n'a pas sa place sur un écran de 400.

### La DENSITÉ : `compact:` — le POINTEUR, jamais la largeur

⚠️ **Tailles, écarts et rembourrages suivent le mode de pointage**, pas la
taille de l'écran. `compact:` vaut `@media (pointer: coarse)` — comme
`hoverable:` et `coarse:`, dont c'est le pendant pour la densité.

Deux raisons, toutes deux constatées :

- **L'ORIENTATION ne doit rien changer.** Avec un seuil sur `sm`, un iPhone
  basculerait d'un rendu à l'autre en le tournant : 390 px en portrait, 844 en
  paysage. Portraits, écarts et tailles changeraient d'un quart de tour, alors
  que c'est le même téléphone dans la même main.
- **La TABLETTE a la largeur d'un bureau mais les gestes d'un mobile.** Elle a
  donc les mêmes besoins de densité, et un seuil en pixels la classerait du
  mauvais côté.

⚠️ Un téléphone garde donc l'affichage resserré en paysage, **et** la navigation
de bureau si sa largeur dépasse `lg`. Ce n'est pas une incohérence : ce sont deux
questions distinctes, et chacune a la bonne réponse.

Le seuil `lg` (1024 px) reste celui de la barre latérale.

| | Sous `lg` — format MOBILE | Au-dessus — format BUREAU |
|---|---|---|
| Navigation | Barre d'onglets en bas (5 max) | Barre latérale repliable |
| Actions de page | Panneau montant « Options » | Barre d'outils en tête de page |
| Formulaire court | Panneau centré par-dessus | Popup ancrée à son déclencheur |
| Pointeur | Doigt : cibles à 40 px, pas de survol | Souris : cibles à 26-32 px, survol disponible |
| Largeur utile | ~348 px | 900 px et plus |

⚠️ **`lg` et non `sm`.** Une tablette en portrait fait 768 px : elle a la place
d'un bureau mais les gestes d'un mobile. C'est le mode d'interaction qui décide,
et à cette largeur c'est encore un doigt qui touche l'écran.

### La tablette

Pas un troisième format : la tablette prend la navigation de sa largeur
(onglets du bas en portrait sous 1 024 px, barre latérale au-delà) et la
densité de son pointeur (`compact:`). Ce qui lui est propre vient de l'iPad :

- ⚠️ **Safari sur iPad ignore la balise `viewport`.** Il ouvre les sites en
  « version ordinateur » par défaut (agent `Macintosh`, `navigator.platform`
  à `MacIntel`), et WebKit écarte alors toute la balise : `maximum-scale=1`
  et `viewport-fit=cover` n'y valent rien. La page se met en page à la
  largeur de la fenêtre comme sur un ordinateur.
- **Le double toucher y zoome.** Sans balise retenue, WebKit garde le zoom au
  double toucher sur tout ce qui n'est pas une cible cliquable (texte d'une
  fenêtre, marge d'une carte), et la page reste agrandie : il faut la
  rétrécir à la main pour la revoir en entière. Il est coupé par
  `touch-action: manipulation` sur tous les éléments (`src/index.css`), qui
  garde le défilement et le zoom à deux doigts. ⚠️ Sur tous les éléments et
  pas sur `html` seul : la norme repart de `auto` à chaque conteneur qui
  défile. Gardé par `testZoomDoubleToucher`.
- **Un champ ne zoome pas à la mise au point**, quelle que soit la taille de
  son texte : WebKit ne le fait que sur un petit écran (iPhone), où
  `maximum-scale=1` l'empêche déjà. Les champs gardent leurs 13 px.
- **Un débordement en largeur y coûte plus cher qu'ailleurs** : au chargement,
  WebKit élargit la mise en page jusqu'au contenu (jusqu'à 1 280 px) et
  rétrécit toute la page pour la faire tenir : tout y paraît plus petit.
  Le banc d'affichage mesure chaque écran sur deux tailles d'iPad :
  820 × 1180 au format téléphone, 1024 × 768 au format ordinateur,
  tactiles toutes deux
  ([tests/README.md](../../../tests/README.md), « Le banc d'affichage »).
  Il tourne dans Chromium : il voit ce qui déborde, pas les gestes de Safari,
  qu'aucun test ne reproduit hors d'un iPad ou d'un Mac.

## Comment l'écrire

Trois outils, du plus simple au plus lourd. **Prendre toujours le plus simple qui
suffise.**

### 1. Les variantes Tailwind — le cas ordinaire

```tsx
className="gap-1 compact:gap-0.5"   // resserré au DOIGT (toute largeur)
className="hidden lg:flex"          // navigation de bureau seulement
className="lg:hidden"               // navigation mobile seulement
```

⚠️ **La valeur de base est celle du BUREAU**, `compact:` porte celle du tactile —
et non l'inverse. Le contraire (`gap-0.5 sm:gap-1`) se lirait « petit par défaut,
grand si l'écran est large », ce qui redevient un raisonnement sur la largeur.

Aucun rendu supplémentaire, aucun état. C'est la réponse à « le même élément,
d'une taille ou d'un écart différent ».

⚠️ **Deux dessins d'un même geste se masquent par des conditions
complémentaires, jamais par deux axes différents.** Un bouton masqué par
`compact:hidden max-lg:hidden` (pointeur OU largeur) et son icône par
`lg:hidden` (largeur seule) laissaient la tablette en paysage, tactile et
large, sans l'un ni l'autre. L'icône porte la condition exacte du bouton :
`lg:[@media_not_all_and_(pointer:coarse)]:hidden` (« Publier dans… » d'une
recommandation, `RecoCard.tsx`).

### 2. `useMediaQuery(COMPACT)` ou `(SOUS_LG)` — quand une VALEUR change

Pour ce que le CSS ne peut pas exprimer : la taille d'un dessin calculée en
pixels, le nombre d'éléments d'une liste, **le choix d'un composant**.

```tsx
const surMobile = useMediaQuery(SOUS_LG); // navigation
const auDoigt = useMediaQuery(COMPACT); // densité
if (surMobile) return <MobileSheet …>{formulaire}</MobileSheet>;
return <Popover …>{formulaire}</Popover>;
```

⚠️ **Jamais pour masquer un bloc** : `lg:hidden` reste la bonne réponse à
« cacher sur mobile », et ne coûte pas de rendu.

`SOUS_2XL` répond à un écran d'ordinateur coupé en deux colonnes : sous `2xl`,
chacune n'a que la largeur d'un téléphone, et ses composants prennent leur
forme étroite (les deux fiches du Calculateur de dégâts).

⚠️ **Dans un volet de l'écran partagé, une requête de LARGEUR répond selon le
volet**, comme les variantes Tailwind de la page
([ecran-partage.md](../../02-app/transverse/feat-navigation/ecran-partage.md#les-pages-suivent-la-largeur-de-leur-volet)).
Une largeur lue autrement (`window.innerWidth`) ne le ferait pas : passer par
`useMediaQuery`.

### 3. Deux composants — en dernier recours

Seulement quand les deux formats n'ont plus rien de commun à partager. C'est
rare, et c'est un coût : deux fichiers à faire évoluer ensemble, dont l'un se
teste moins souvent que l'autre.

⚠️ **Le contenu ne se duplique jamais.** Le motif à suivre est *un seul JSX, deux
contenants* :

```tsx
const filtres = (<>…</>);                       // écrit UNE fois

<div className="hidden lg:flex">{filtres}</div> // dans la page, sur bureau
<MobileSheet …>{filtres}</MobileSheet>          // dans le panneau, sur mobile
```

Deux copies divergent au premier champ ajouté — et c'est le genre de divergence
qu'on ne voit pas, puisqu'on ne regarde jamais les deux largeurs en même temps.

## À vérifier avant de livrer

1. **Le format que je n'ai pas touché est-il identique à avant ?** Si le diff
   contient une classe sans préfixe (`gap-0` plutôt que `gap-0 sm:gap-1`), il
   s'applique aux deux — était-ce voulu ?
2. **Un contrôle a-t-il changé de nature ?** (popup → panneau, icône → puce) Si
   oui, l'autre format garde le sien, sauf défaut constaté là-bas aussi.
3. **Le contenu est-il écrit une seule fois ?**
4. **Les deux rendus sont-ils documentés** dans la spec de la page, avec la
   raison de leur différence ?
