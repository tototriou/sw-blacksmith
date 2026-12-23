# Mon compte — Monstres (box 6★) (`#/compte`)

Affiche **tous les monstres montés 6★** du compte importé. Composant :
`MonsterBoxSection` dans [AccountPage.tsx](src/pages/AccountPage.tsx).

## Contenu

- **Déduplication par monstre** (même `com2usId`) : chaque monstre apparaît **une
  seule fois**, avec une **bulle « ×N »** en bas à droite du portrait si plusieurs
  exemplaires sont possédés.
- ⚠️ **Toute la box d'un coup d'œil, en sections**, ce qui compte en tête —
  [monsterSections.ts](src/lib/monsterSections.ts), vérifié par
  [monstre-sections.test.ts](tests/monstre-sections.test.ts) :

  | Section | Contenu |
  |---------|---------|
  | Nat 5★ · Lumière / Ténèbres | les nat5 Lumière et Ténèbres qu'on n'obtient **que par parchemin** |
  | Nat 5★ | les autres nat5, nat5 Lumière/Ténèbres **gratuits** compris |
  | Nat 4★ · Lumière / Ténèbres | les nat4 Lumière et Ténèbres |
  | Nat 4★ | les autres nat4 |
  | Le reste | nat3 et moins, les raretés et les éléments inconnus |

  - ⚠️ **La rareté NATURELLE (`naturalStars`)**, pas le grade : une 2A reste
    dans la section de sa rareté. La section **découpe sans réordonner** : à
    l'intérieur, l'ordre du tri choisi. Une section vide ne s'affiche pas.
  - ⚠️ **Un nat5 Lumière/Ténèbres gratuit va dans les nat5** : les **fusions**
    (Veromos, Jeanne, Gapsoo), les monstres de la boutique des **pièces
    antiques** (Elsharion, Eirgar, Frederic), ceux qu'un **événement de collab**
    donne (Ryomen Sukuna, par les doigts de la collab Jujutsu Kaisen) et les
    homonculus (craft). La
    règle ne vaut que pour les nat5 : les nat4 Lumière/Ténèbres restent tous
    dans leur section.
  - ⚠️ **Les deux faces d'une collaboration suivent la même règle** : Altaïr
    est Frederic, Hayato est Ryomen Sukuna. La box garde la face au plus petit `com2usId`, souvent celle
    de la collab ; la table est donc consultée pour le monstre ET pour son
    jumeau (`jumeauCollab`). Une collab dont la face Summoners War vient des
    parchemins (Satoru Gojo, Werner) reste dans les nat5 Lumière/Ténèbres.
  - C'est une **table curée** (`NAT5_LD_GRATUITS`, par famille et élément : la
    2A suit sa forme éveillée), pas un champ : SWARFARM donne la provenance d'un
    monstre (`source`), mais pas à ceux sortis ces dernières années — 122 des
    189 nat5 Lumière/Ténèbres jouables n'en ont aucune — et jamais la boutique
    des pièces antiques. Les fusions viennent de sa liste de fusions
    (`/api/v2/fusions/`), les pièces antiques d'un guide de septembre 2024 : à
    compléter si la boutique change. Un monstre absent de la table est
    **supposé de parchemin**.
- ⚠️ **La MÊME tuile et le MÊME bloc que le Bestiaire**
  ([MonsterCard.tsx](src/components/MonsterCard.tsx),
  [MonsterGrid.tsx](src/components/MonsterGrid.tsx)) : le portrait seul, 48 px,
  le nom dans l'infobulle. Le bestiaire en pose un bloc par élément, la box un
  par section.
  - Ce qui les distingue, ce sont des **options** : la bulle **« ×N »**
    d'exemplaires et la moitié grisée d'une paire de collaboration dont on n'a
    qu'une face (box seule — le bestiaire ne sait pas ce qu'on possède).
- En-tête : « N monstres différents · M au total · 6★ ».
  - ⚠️ **À la SOURIS** : précédé du titre « Ma box », le compte est en
    pastille. Au doigt, il tient sur une ligne sous la barre du haut.

## Sans page

- ⚠️ **La box n'est PAS paginée** : un compte fait quelques centaines de 6★, et
  on veut tout voir d'un coup. Ce qui la garde fluide :
  - **aucune animation de grille** : la tuile est un bouton ordinaire, son survol
    se fait en CSS — une animation de disposition (FLIP) saccaderait sur des centaines de
    tuiles à chaque filtre ;
  - **`content-visibility: auto` sur chaque section** : hors de l'écran, elle
    n'est ni mise en page ni peinte. Sa hauteur réservée
    (`contain-intrinsic-size: auto 12rem`) tient lieu de la vraie jusqu'à son
    premier rendu : la barre de défilement ne bouge qu'à la première apparition
    d'une grande section ;
  - portraits chargés **à la demande** (`loading="lazy"`), tuile **mémoïsée**
    (`React.memo`), jumeaux de collaboration cherchés **une fois par section** :
    la grille se redessine à chaque frappe de la recherche.

## Tri

Un contrôle **à cran** (`Segmented`) à côté de la recherche : **Sortie**
(défaut) · **A → Z**. Calcul pur dans
[monsterSort.ts](src/lib/monsterSort.ts), vérifié par
[monstre-tri.test.ts](tests/monstre-tri.test.ts).

### ⚠️ La SECTION, puis l'ÉLÉMENT, groupent toujours

Quel que soit le mode, les monstres sont d'abord rangés par **section** (voir
« Contenu »), puis, dans chaque section, par élément —
**Feu → Eau → Vent → Lumière → Ténèbres**, l'ordre du jeu. C'est le regroupement
que le jeu impose partout : une liste qui les mêle oblige à balayer tout l'écran
pour rassembler ses monstres d'un même élément.

Le mode ne décide donc que de ce qui se passe **à l'intérieur** d'un élément
d'une section :

| Mode | Dans l'élément |
|------|----------------|
| **Sortie** | par catégorie — **2A**, puis la rareté (nat3 → nat2… dans le reste) — et dans chacune les **derniers sortis en premier** |
| **A → Z** | par **nom** |

- ⚠️ **Un 2A passe devant les autres monstres de sa section et de son élément** :
  c'est l'aboutissement d'un monstre, ce qu'on veut voir en premier. Il reste
  dans la section de sa rareté naturelle : un nat4 2A est dans les nat4.
- ⚠️ **Les derniers sortis en premier** : ce sont les nouveautés, celles dont on
  ne sait pas encore si on les a. Les anciennes, on les connaît par cœur.
- ⚠️ **La rareté prime sur la date** : un nat5 ancien reste devant un nat4
  récent — ils sont d'ailleurs dans deux sections.
- ⚠️ **La date de sortie se lit dans le `com2usId`** : `famille × 100 + suffixe`
  (`12302` = famille 123, suffixe 02). La **famille croît avec l'ordre de
  sortie**, ce qui donne cet ordre **sans aucune date** dans les données. Le
  suffixe dit l'élément et l'éveil : `1..5` non éveillé, `11..15` éveillé,
  `31..35` **second éveil**.
  - Cette régularité n'est écrite nulle part — c'est une observation sur
    l'export réel. Les tests la **figent** : si elle se révélait fausse, on le
    verrait là plutôt qu'à l'œil sur 300 monstres.
- ⚠️ Un 2A se reconnaît au **champ `secondAwaken` OU au suffixe 31..35** : le
  champ vient de SWARFARM et peut manquer sur une entrée incomplète, alors que le
  suffixe est porté par l'identifiant lui-même. L'un rattrape l'autre.
- Une **rareté inconnue** passe derrière les raretés connues, plutôt qu'assimilée
  à un nat0 qui la mettrait en tête. Un monstre **sans `com2usId`** (perso) finit
  sa catégorie.
- Les deux modes **départagent par nom** en dernier recours : sans ça, deux
  monstres de même rang s'échangeraient d'un rendu à l'autre et la liste
  paraîtrait bouger toute seule.
- ⚠️ Le contrôle est posé **à côté de la recherche**, pas dans la rangée de
  filtres : **trier n'est pas filtrer**, et le mêler aux pastilles le ferait lire
  comme un critère de plus.
- ⚠️ Les libellés disent **ce qui varie** — la date ou le nom — et non « ordre du
  jeu » : les deux modes groupent par section et par élément, donc les deux sont
  l'ordre du jeu. Leur aide le dit : « Dans chaque section, par élément, puis… ».

## Fiche d'un monstre — au clic sur sa carte

Une **modale** ([MonsterDetailDialog.tsx](src/components/MonsterDetailDialog.tsx))
porte tout ce que SWARFARM sait du monstre : ses **stats 6★ nu**, son **lead**,
et surtout le **détail de ses compétences** — coefficient, cooldown, nombre de
coups, effets appliqués, et ce qu’apporte chaque amélioration.

- ⚠️ **En modale, pas en panneau sous la grille.** Trois ou quatre compétences
  avec chacune sa formule, ses effets et ses sept niveaux d'amélioration
  repousseraient la grille de plusieurs écrans — on perdrait le monstre qu'on
  vient de cliquer.
- ⚠️ **DEUX COLONNES** : ce que le monstre **est** à gauche (**lead**, puis
  stats), ce qu'il **fait** à droite (compétences). Les deux se lisent ensemble —
  on juge un coefficient à l'aune de l'ATQ du monstre — et empilés, il faudrait
  faire défiler pour passer de l'un à l'autre.
  - Le **lead passe en premier** : c'est ce qu'on vient vérifier le plus souvent
    (« a-t-il un lead VIT ? »), et il tient en une ligne là où les stats en
    prennent huit.
  - La colonne de gauche est **fixe (200 px)** : elle ne porte que des nombres
    courts, la place gagnée revient aux descriptions de compétences. La modale
    fait **820 px** pour que celles-ci gardent leur largeur — sans quoi les
    placer à droite les rétrécirait d'un tiers.
  - Sous `sm`, retour à la **pile** : deux colonnes de 100 px ne sont lisibles ni
    l'une ni l'autre.
  - ⚠️ `min-w-0` sur la colonne de droite : sans lui, une cellule flex refuse de
    descendre sous la largeur de son contenu, et une description longue
    déborderait sur les stats.
- ⚠️ Les **stats sont EN COLONNE**, une par ligne, et non en grille 2×4 : les
  valeurs s'alignent alors les unes **sous** les autres, ce qui permet de les
  comparer d'un monstre à l'autre et de repérer un ordre de grandeur d'un coup
  d'œil. En grille, « 10 050 » et « 107 » tomberaient dans des colonnes
  différentes et l'œil devrait sauter.
  - Même grammaire que la table de stats du panneau d'équipement : lignes
    séparées d'un filet, libellé terne à gauche, valeur **mono `tabular-nums`**
    alignée à droite, milliers séparés (« 10 050 »).
- Le **lead** est la **pastille des decks**, sans rien de plus
  ([LeadPill.tsx](src/components/siege/LeadPill.tsx)) : l'icône officielle du
  jeu, le montant, et c'est tout.
  - ⚠️ **Aucun texte.** L'icône du jeu **encode déjà** la stat et la portée,
    et c'est à elle qu'un joueur reconnaît un lead VIT d'un lead ATQ. Des mots
    (« +33 % Attack Speed · Arène ») n'apprendraient rien à qui lit l'icône et
    prendraient deux lignes là où une suffit. Le détail est dans
    l'**infobulle**.
  - ⚠️ **Le même composant qu'en siège**, pas un rendu jumeau : deux pastilles
    de lead divergeraient. Ce qui diffère, ce sont des **options** —
    `size="lg"` (icône 32 px) et `pleineLargeur`.
  - **Agrandie et alignée sur la largeur des stats** qu'elle surmonte : à taille
    de siège elle flotterait, minuscule, au-dessus d'un bloc. En siège elle reste
    petite — il y en a une par équipe, à côté des portraits.
  - Un lead **élémentaire** ajoute l'icône de son élément — celle du jeu ne dit
    pas lequel.
- ⚠️ **Le COEFFICIENT passe avant la description** : c'est la donnée qu'on vient
  chercher, celle qui décide d'un build. La description la raconte en mots.
- ⚠️ **Le rechargement montre TOUS ses paliers** — « 6 → 5 → 4 tours », le
  dernier en évidence. `paliersRechargement`
  ([monsterSkills.ts](src/lib/monsterSkills.ts)), vérifié par
  [rechargement.test.ts](tests/rechargement.test.ts).
  - Le champ `cooldown` de SWARFARM est celui du **niveau 1**, alors qu'on joue
    une compétence **maxée**. Affiché brut, il serait faux pour **3 258
    compétences sur 3 815** — la grande majorité.
  - Les paliers se reconstituent en **comptant** les lignes `Cooltime Turn -1`
    des améliorations : leur nombre varie d'une compétence à l'autre, une
    constante serait fausse quelque part.
  - ⚠️ Le libellé est comparé **après `trim()`** : 12 lignes du corpus traînent
    un `\r`, et sans lui la réduction disparaîtrait en silence.
  - ⚠️ Les lignes de rechargement **restent dans la liste des améliorations** :
    elle retranscrit les skill-ups dans l'ordre du jeu, et en retirer fausserait
    le compte (« 3 améliorations » quand il en faut 5). Le sablier résume, la
    liste détaille.
  - ⚠️ L'icône est un **SABLIER**, pas un éclair : l'éclair dit la puissance,
    pas l'attente — on lirait « 3 tours » comme une durée d'effet.
- Les formules sont **traduites** pour leurs noms de stats (`3.6*{ATK}` →
  `3.6 × ATQ`) mais **pas réécrites** : « 360 % de l'ATQ » ferait perdre la forme
  qu'on retrouve sur les sites de référence, et introduirait une source d'erreur
  sur les formules composées.
- Les **effets** reprennent le code couleur du jeu : buffs en vert, debuffs en
  rouge. Les **améliorations** sont repliées — sept lignes par compétence font un
  mur si les quatre s'ouvrent d'un coup.
- ⚠️ **On n'invente aucun chiffre : la description fait foi**, telle que
  SWARFARM l'écrit. La pastille d'effet ne porte donc que le **nom** de l'effet.
  - Pas de **taux** (« Increase ATB · 100 % ») : le champ `chance` est la
    **probabilité d'application**, qu'on lirait comme la quantité de barre
    remplie. Deux nombres en pourcent : la confusion ne se verrait pas.
  - Pire, SWARFARM écrit **`chance: 0` pour un effet GARANTI** (`quantite: 25`
    pour +25 % de barre). Affiché tel quel, un effet certain annoncerait
    « 0 % », soit l'exact contraire de ce qu'il fait.
  - Seuls restent des champs lus **tels quels** : coefficient, nombre de coups,
    rechargement. La formule est **transcrite** (`3.6*{ATK}` → `3.6 × ATQ`),
    jamais recalculée.
- Le message d'absence dit **pourquoi** c'est vide : « aucune compétence » se
  lirait comme une affirmation sur le monstre, alors que c'est notre donnée qui
  manque (un monstre perso n'a pas de fiche SWARFARM).

### ⚠️ Un monstre transformable montre SES DEUX formes

La grille n'affiche qu'une carte par monstre transformable (voir
[bestiaire/README.md](../bestiaire/README.md#%EF%B8%8F-un-monstre-transformable-na-quune-fiche) (« Un monstre transformable n'a qu'une fiche »)) —
mais **leurs compétences diffèrent** : Bellenus voit son S2 passer de
**3.0 à 2.0 × ATQ** et son passif changer entièrement. Dédupliquer sans plus
ferait donc perdre la moitié de l'information.

La fiche porte deux **onglets** (`Onglets`, la librairie UI) — « Forme de
base » / « Forme transformée » — qui rechargent stats, lead et compétences :
l'onglet ouvert coiffe la fiche du dessous, qui change avec lui.

- Les libellés sont **« base » / « transformée »**, pas les noms : ils sont
  **identiques** des deux côtés. C'est le rang qui distingue, comme dans le jeu
  où l'une se transforme en l'autre.
- ⚠️ L'autre forme est cherchée dans le **bestiaire complet**, jamais dans ce qui
  est affiché : la grille l'a justement écartée, et la **box** ne la contient pas
  forcément (d'où la prop `allMonsters` passée par `App`).
- Rouvrir la fiche sur un autre monstre **remet la forme de base** : sans ça, on
  garderait la forme transformée du monstre précédent.
- Si l'autre forme est introuvable, **aucun sélecteur** n'apparaît — un contrôle
  à un seul cran ne sert à rien.

### ⚠️ Un fichier par monstre, pré-généré

[fetch-skills.mjs](scripts/fetch-skills.mjs) écrit
`public/data/skills/<com2usId>.json` (~3 Ko chacun, ~2 980 fichiers), lus par
l'unique point d'entrée [monsterSkills.ts](src/lib/monsterSkills.ts).

| Choix | Pourquoi |
|-------|----------|
| **Un fichier par monstre** | le détail complet pèse ~13 Mo ; tout embarquer ferait télécharger 13 Mo à qui vient consulter **un** monstre. Découpé, on ne charge que ce qu'on ouvre. |
| **Pré-généré en CI** | interroger SWARFARM depuis le navigateur ajouterait réseau, CORS et panne possible sur un contenu qui change une fois par patch. Même raisonnement que `monsters.json` et le journal des versions. |
| **Un seul point d'entrée** | ces données **vivront en base** plus tard ; tout appelant qui lirait le JSON lui-même rendrait la bascule invasive. |

- Le répertoire est **vidé avant écriture** : un monstre retiré de SWARFARM
  laisserait sinon son fichier derrière lui, et l'app servirait indéfiniment des
  données qui n'existent plus.
- Le script tourne **après** `fetch-monsters.mjs` dans la CI : il ne génère que
  pour les monstres présents dans `monsters.json`, donc lancé avant il manquerait
  les nouveaux.
- **Les compétences auxiliaires** sont rangées sous la compétence à laquelle
  elles se rattachent (`Competence.auxiliaires`). SWARFARM les relie par
  `other_skill` sans les lister sur aucun monstre ; elles portent le ratio d'une
  seconde phase, d'un coup en plus, d'une riposte, de la forme archer des anges
  jumeaux. Le sens du lien est gardé (`versCeSort`, `depuisCeSort`, `mutuel`) ;
  ce qu'elles valent pour les dégâts est décidé dans `damage.ts`.
- `chargerDetail` **ne lève jamais** : une fiche indisponible n'est pas une
  erreur d'application. Les absences (404) sont **mémorisées** aussi — sans quoi
  un monstre sans fiche relancerait une requête vouée au 404 à chaque ouverture.
  ⚠️ **Un échec ne l'est jamais** (réseau coupé, serveur en erreur) : rouvrir la
  fiche la redemande.
- `suivreDetails` est l'entrée des **calculs** qui se tromperaient sans la fiche
  (les vitesses lues dans les kits) : une fiche en échec n'est pas rendue comme
  un kit vide, elle est redemandée toutes les 5 s jusqu'à arriver. D'ici là, le
  speed tuning, le siège et l'Optimizer disent que la lecture est en cours.

## Recherche & filtres

Recherche et pastilles passent par la **librairie partagée** (voir
[../../03-developpeur/interface/](../../03-developpeur/interface/)) : la recherche est un
`Champ`, chaque filtre une `Pastille`. Aucun `<input>` ni `<button>` dessiné à la
main — le même JSX sert dans la page (desktop) et dans le tiroir « Options »
(mobile).

⚠️ **Liste BLANCHE, tout coché par défaut** (Élément et Nat) — même règle que
les filtres de runes ([feat-runes/filtres-set-et-slot.md](feat-runes/filtres-set-et-slot.md)) : une chip cochée est **affichée**,
n'en cocher **aucune** revient à **ne rien vouloir voir**. Les interrupteurs
**Doublons** et **2A**, eux, restent des restrictions qu'on ajoute.

- **Recherche** par nom (insensible à la casse).
- **Élément** : chips multi-sélection (Eau/Feu/Vent/Lumière/Ténèbres ; « Autre »
  exclu du filtre).
- **Nat** (rareté naturelle) : chips **5★ · 4★ · 3★ · 2★**. Utilise
  `monster.naturalStars` — la **vraie** rareté naturelle SWARFARM, distincte de
  `stars` (grade obtenable / `base_stars`). Ex. Racuni = nat 3 même si base_stars 4.
  - ⚠️ Un monstre **sans rareté naturelle** échappe à ce filtre : aucune chip ne
    peut le désigner, le masquer le rendrait introuvable.
- **Doublons** : ne montre que les monstres possédés en plusieurs exemplaires
  (`count ≥ 2`).
- **2A** : ne montre que les monstres à **second éveil** (`monster.secondAwaken`,
  dérivé de `awaken_level ≥ 2` côté données SWARFARM). Ex. Tractor 2A.

Les filtres se combinent avec la recherche.

**« Effacer les filtres »** (le même bouton que les runes,
`feat-runes/filtres-set-et-slot.md`) : au bout des filtres, à la
souris comme dans le panneau « Filtrer ma box ». Il remet **tous les
éléments, toutes les étoiles**, et coupe **Doublons** et **2A**. Il ne touche
ni à la recherche ni au tri. ⚠️ **Toujours affiché, désactivé** quand rien
n'est filtré (« Aucun filtre posé ») : un bouton qui apparaît au premier
filtre ne s'explique pas.

⚠️ **À la SOURIS, trois lignes fixes** : la recherche à largeur fixe (288 px),
puis élément · Nat, Doublons, 2A sur une ligne, puis **le tri à la suite des
filtres**, juste au-dessus de la grille. Cette ligne reste là sans résultat :
le tri ne disparaît jamais avec les données.
Pas de barre unique : à 1 000 px, elle écraserait la recherche et renverrait
le tri seul à la ligne. Les filtres sont **visibles**, pas dans des menus :
même choix que pour les runes.

> ⚠️ **Une chip active se reconnaît à sa couleur, sans lire son libellé.**
>
> - **Élément** : fond **teinté de l'élément à 25 %** (rouge pour Feu, bleu pour
>   Eau…), texte dans sa version claire. Style partagé avec le Bestiaire —
>   [elementStyles.ts](src/components/elementStyles.ts).
>   ⚠️ **Une teinte, pas un aplat plein** : sur des chips de 12 px, du texte
>   sombre sur rouge ou violet vif devient illisible. Ce sont la bordure et le
>   texte colorés qui portent l'information, le fond ne fait que la confirmer.
> - **Nat, Doublons, 2A** : **un seul** style actif, l'**accent de l'app** (le
>   défaut d'une `Pastille` sans `couleurs`). Une couleur par bouton donnerait
>   trois surbrillances différentes côte à côte, qui se liraient comme trois
>   **natures** de filtre différentes, alors qu'ils font tous la même chose.
>   L'accent tient ici : ces
>   filtres n'ont pas de couleur propre à respecter, et c'est le marqueur d'état
>   commun au reste des contrôles enclenchables.

## Données sous-jacentes

- Champs `naturalStars` et `secondAwaken` ajoutés au modèle `Monster` et remplis
  par le script de fetch (voir [../transverse/](../transverse/)).
- La box provient de `parseAccountBox` + `mapBoxMonsters` (voir
  [../transverse/](../transverse/)). Un monstre dont le
  `com2usId` est absent des données chargées est ignoré.
