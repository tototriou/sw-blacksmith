# Données monstres & monstres perso (transverse)

Comment les monstres arrivent dans l'app, leur modèle, et les monstres créés à
la main.

## Modèle `Monster`

Défini dans [types.ts](src/types.ts).

```ts
interface Monster {
  id: number | string;      // string "custom-…" pour un monstre perso
  com2usId: number | null;  // = unit_master_id des exports SWEX (clé d'import)
  name: string;
  element: ElementKey;      // fire | water | wind | light | dark | unknown
  stars: number | null;        // grade obtenable (base_stars) — utilisé par le Bestiaire
  naturalStars: number | null; // rareté naturelle réelle (nat 1..5), SWARFARM natural_stars
  secondAwaken: boolean;       // monstre à second éveil (awaken_level ≥ 2)
  obtainable?: boolean;        // forme qu'un joueur peut posséder (SWARFARM obtainable)
  image: string | null;
  stats: MonsterStats;      // hp, attack, defense, speed, critRate, critDamage, resistance, accuracy
  leaderSkill: LeaderSkill | null;
}

interface LeaderSkill {
  stat: string | null;     // ex. "Attack Speed", "Attack Power"…
  amount: number;          // en %
  area: string;            // General | Element | Arena | Guild | Dungeon
  element: ElementKey | null; // null => toutes cibles
}
```

`stats.speed` = **SPD de base**, fixe dans SW ; c'est LA valeur réutilisée par
RTA et Siège.

## Origine des données (SWARFARM)

- Récupérées côté CI (Node, pas de navigateur → **pas de CORS**) par
  [fetch-monsters.mjs](scripts/fetch-monsters.mjs) depuis l'API SWARFARM
  (`/api/v2/monsters/`), paginée.
- Écrites dans `public/data/monsters.json` (`{ meta, monsters }`). Le chemin de
  sortie passe par `fileURLToPath` : sous **Windows**, `URL.pathname` donne
  `/C:/…` et `mkdir` fabriquerait un `C:\C:\…` — le script se lance donc aussi en
  local, pas seulement en CI Linux.
- **Fallback démo** : si l'API échoue, un jeu de démo déterministe est généré
  (labellisé `source: 'demo'`) pour que le site reste déployable et testable.
- Rafraîchissement planifié via GitHub Actions (cron mensuel, le 1er du mois,
  + manuel) → **PR** ouverte sur `chore/donnees-swarfarm` → redéploiement
  Vercel à la fusion.
  ⚠️ **Une PR, pas un commit sur `main`** : la branche est protégée, un job
  qui y pousserait directement échouerait à chaque exécution. Le job
  n'ouvre **que** la PR — il ne fusionne rien : quelqu'un l'approuve et la
  fusionne. Il l'ouvre avec `GITHUB_TOKEN`, ce que le dépôt doit autoriser
  (« Allow GitHub Actions to create and approve pull requests », réglages
  Actions) ; cette PR ne déclenchant aucun workflow, le job lance lui-même
  « Tests » sur la branche.
- ⚠️ **Le corps de la PR est un RAPPORT de ce qui a changé**
  ([rapport-donnees.mjs](scripts/rapport-donnees.mjs)) : les **vitesses de base
  modifiées d'abord** — ce sont elles qui déplacent des ticks et peuvent décaler
  un speed tune réglé au point près —, puis les monstres ajoutés, puis les
  disparus, signalés comme **suspects** (SWARFARM n'en retire pas : c'est plus
  vraisemblablement une moisson partielle). Sans lui, la PR est un diff JSON de
  milliers de lignes où personne ne voit qu'une collaboration est arrivée.

### Index des compétences du bestiaire

Les filtres de compétences du bestiaire (effets, dégâts proportionnels, zone,
passif, effet sur critique) lisent **un seul fichier**,
`public/data/competences-index.json`, et non les 3 000 fiches de
`public/data/skills` (14 Mo). [index-competences.mjs](scripts/index-competences.mjs)
le construit **sans réseau** à partir des fiches, après `fetch-skills`, dans
`npm run fetch-data` comme dans le workflow mensuel.

- ⚠️ **Ce que l'app retient, pas les champs bruts** :
  - un sort **frappe** si l'app lui calcule des dégâts : actif avec un profil
    de dégâts (`skillDamageProfile`, qui écarte soins et sorts sans attaque),
    passif offensif (`monsterOffensivePassives`). Un soin proportionnel aux PV
    (Synergy) n'est pas un dégât proportionnel aux PV ;
  - ses **dégâts proportionnels** se lisent dans la formule retenue
    (`formuleRetenueAvecOrigine`, qui prend le ratio de l'auxiliaire quand la
    fiche est vide) : chaque grandeur `{…}` devient une clé
    (`PROPORTION_DU_JETON`). ⚠️ **Soi-même ou la cible** : `{MAX HP}` et
    `{Target MAX HP}` sont deux clés, jamais un seul « PV ». Deux jetons de même
    sens partagent la leur (`{Living Ally %}`, `{Alive Allies %}` : les alliés
    en vie) ;
  - sa zone dans la portée retenue (`porteeRetenue`).
- ⚠️ **Ne rien oublier** : le test échoue si une grandeur des formules
  retenues n'a pas de clé — une régénération qui en apporte une nouvelle
  demande sa clé, son rang (`ORDRE_PROPORTIONS`) et son libellé.
- ⚠️ **SWARFARM contre la formule retenue** : le test compare, sort par sort,
  les grandeurs retenues à celles que SWARFARM déclare (`scales_with`, celui
  de l'auxiliaire quand la formule en vient) et échoue sur tout écart absent
  de sa liste d'écarts connus (`ECARTS_CONNUS`, un par formule curée, avec sa
  raison). Après un patch, un sort curé dont SWARFARM change la proportion
  ressort donc de lui-même, au lieu de rester filtré sur l'ancienne version ;
  un écart connu qui disparaît signale une curation peut-être devenue inutile.
- Les effets sont ceux des compétences du monstre, pas de leurs auxiliaires :
  ceux qu'affiche sa fiche.
- Une ligne par effet et par monstre, pour une régénération lisible en revue ;
  [index-competences.test.ts](tests/index-competences.test.ts) échoue si le
  fichier ne suit plus les fiches.
- Côté app, [indexCompetences.ts](src/lib/indexCompetences.ts) le charge **à la
  demande** (une fois par session) et décode le profil d'un monstre.

### Option Fast Pace de l'Homunculus lumière

La compétence *Fast Pace* (10243010) est fournie par l'API sans monstre associé.
`fetch-skills.mjs` la rattache aux deux formes lumière (1000204 et 1000214),
en complément des compétences initiales. La liste est dédoublonnée si l'API
la rattache elle-même. Une option absente de la moisson fait échouer le script
**avant** l'effacement des fiches existantes. Le speed tuning permet de la
sélectionner explicitement ; l'analyse automatique ne la choisit pas par
défaut sans connaître le chemin d'évolution en jeu.

### ⚠️ La pagination de l'API : une moisson incomplète échoue

L'API **plafonne une page à 100** résultats quel que soit le `limit` demandé, et
elle **truque le lien `next` de la première page** (`?limit=1&page=2`) : le
`limit` de l'URL ne veut rien dire, seul `page` compte. On ne peut donc pas
déduire le nombre de pages de la taille demandée.

Le garde-fou anti-boucle du script ne doit pas borner la moisson sous le
nombre de pages de l'API : à 30 pages — 3 000 monstres, quand l'API en sert
3 089 —, la **dernière page ne serait jamais lue**, et les monstres ajoutés en
dernier manqueraient (une collaboration entière). Un compte qui les possède
afficherait des monstres inconnus, et le speed tuning n'aurait ni leur vitesse
de base ni leur kit.

⚠️ **Une moisson incomplète ÉCHOUE**, elle ne se publie pas : si la boucle
s'arrête alors que l'API annonce une suite, ou si le nombre de monstres lus
est inférieur au `count` annoncé, le script lève. Un fichier partiel est pire
qu'un fichier vieux d'un mois : il fait disparaître des monstres que les
comptes possèdent. Les résultats sont en outre **dédoublonnés par
`com2us_id`**, pour qu'une page servie deux fois ne masque pas le trou.

Normalisations notables dans le script :
- ⚠️ **PV / ATQ / DEF = `max_lvl_*`**, c'est-à-dire les stats du monstre **6★
  niveau max, nu**. Le champ `base_*` de SWARFARM est la valeur au **grade
  d'invocation** et **ne doit pas** être utilisé : ex. Trevor (nat 4, base 5) →
  `base_hp` 7 380 (en 5★) contre `max_lvl_hp` **10 050** (en 6★). Pour un
  monstre déjà base★6 (Bella, Leo), les deux champs sont identiques. Ces valeurs
  **coïncident avec le `con × 15`** lu dans les exports SWEX, ce qui rend les
  deux sources cohérentes (indispensable pour les stats recommandées du siège,
  voir [siege/](../siege/)).
- **VIT / taux crit / dégâts crit / RES / précision** ne dépendent ni du niveau
  ni des étoiles dans SW : les champs directs font foi.
- `element` mappé vers les 5 éléments (sinon `unknown`).
- `com2usId` extrait de `com2us_id` (clé de jointure avec les exports de compte).
- `leaderSkill.element = null` s'il n'y a pas d'élément (→ toutes cibles).
- `stars` = `base_stars` (grade obtenable) ; **`naturalStars` = `natural_stars`**
  (vraie rareté naturelle, distincte : ex. Racuni base_stars 4 mais nat 3, Tractor
  2A base_stars 6 mais nat 3) ; `secondAwaken` = `awaken_level ≥ 2`. Ces deux
  derniers alimentent les filtres **Nat** et **2A** de la box « Mon compte ».
- `obtainable` = `obtainable` de SWARFARM : `false` pour ce qu'aucun joueur ne
  possède — formes de boss, anciens doublons (les Ifrit éveillés `17111` à
  `17115`, doublons de `19211` à `19215`), formes transformées, placeholders à
  nom coréen. C'est lui qui dit qu'une forme est **jouable**
  ([monsterForms.ts](src/lib/monsterForms.ts)) ; absent (monstre perso, données
  antérieures au champ), la forme compte comme obtenable.

## Portrait d'un monstre — `MonsterAvatar`

[MonsterAvatar.tsx](src/components/MonsterAvatar.tsx) : hexagone dégradé selon
l'élément + image `monster.image` (repli sur les **initiales** si le monstre n'a
pas d'image — cas des monstres perso). C'est le **seul** composant qui dessine
un portrait de monstre ; seule la fiche de monstre (`MonsterDetailDialog`) a
son propre cadre, sans pastille.

**Pastilles**, une par coin, chacune nommée par une prop :

| Coin | Pastille | Prop |
|---|---|---|
| haut droite | élément | `element`, `tailleElement` |
| bas droite | exemplaires « ×N » (au-delà de 1) | `exemplaires` |
| bas gauche | badge de lead (`LeadBadge`) | `lead`, `tailleLead` |
| haut gauche | couronne du leader sans lead | `couronne` |

Une pastille peut toucher son portrait, jamais le reste ni une autre pastille.

**Deux gabarits de DOM** (`gabarit`), parce que les portraits factorisés
avaient chacun le leur et que le DOM ne devait pas changer : `span` (défaut :
taille `size` en style en ligne, `title` = le nom) et `div` (taille portée par
le cadre en classes, `compact:` possible, sans `title` par défaut — cartes de
la box, du RTA et du siège). Une paire de collab passe par `collab` (portrait
partagé `CollabPortrait`, repli sur les initiales si l'image casse).

**Repères dans le DOM**, pour le banc d'affichage : `data-portrait` sur la
racine ; `data-pastille="element" | "exemplaires" | "lead" | "couronne"` sur
l'élément positionné de chaque pastille, jamais sur une enveloppe.

⚠️ **Toute liste où l'on sélectionne un monstre doit afficher son portrait** :
le **nom ne suffit pas à l'identifier**. Plusieurs entrées partagent nom *et*
élément (formes 2A, variantes) — chercher « Tarq » en renvoie trois. Sans le
portrait, on ne peut pas choisir la bonne. C'est le cas du `MonsterPicker`
(siège, recos) et de `RtaSearch`.

## Icônes de leader skill

Servies **en local** depuis `public/leader-skills/` (comme les icônes
d'éléments/runes/stats : jamais de hotlink vers SWARFARM). Ce sont les images
officielles du jeu, récupérées une fois depuis
`swarfarm.com/static/herders/images/skills/leader/`.

Nom de fichier : `leader_skill_{Attribut}[_{Portée}].png`, l'attribut avec des
`_` à la place des espaces (`Attack_Speed`, `Critical_Rate`…). Deux règles à
connaître, sinon on tombe sur des 404 :
- la portée **n'est suffixée que pour `Arena` / `Dungeon` / `Guild`** ; en
  portée **`General`** l'icône n'a **aucun suffixe** (`leader_skill_Attack_Speed.png`) ;
- **`Critical DMG`** et la portée **`Element`** n'ont **pas** de déclinaison :
  ils réutilisent l'icône de base de l'attribut.

29 fichiers couvrent les **29 combinaisons** réellement présentes dans
`monsters.json` (aucune manquante, aucune inutilisée). La résolution du nom vit
dans [LeadPill.tsx](src/components/siege/LeadPill.tsx) (`leadIconUrl`).

## Chargement côté app

[useMonsters.ts](src/hooks/useMonsters.ts) : `fetch` de
`public/data/monsters.json` (même origine). Expose
`monsters`, `loadState` (`loading | live | demo | error`), `generatedAt`.

⚠️ **`cache: 'no-cache'`** (`chargerMonstres`) : le navigateur garde le fichier
et demande au serveur s'il a changé. Inchangé, la réponse est un 304 sans
corps ; après une actualisation, les nouveaux monstres arrivent à l'ouverture
suivante. `no-store` retéléchargerait tout à chaque lancement ; le cache par
défaut pourrait servir une version périmée.

**Le fichier reste indenté, avec l'adresse complète des portraits** : la PR
mensuelle se relit ainsi, et l'alléger ne ferait presque rien gagner. Mesuré le
2026-12-23 : 64 Ko compressés en Brotli, 59 Ko sans indentation ni préfixe
d'adresse, pour une analyse d'environ 6 ms sous Node.

⚠️ **Dans l'application de bureau, les données sont celles de son
installeur** : le build Vite, et
donc `public/data/`, est empaqueté avec l'app, et servi par son protocole
`app://swblacksmith/` — même `fetch`, même chemin, aucun réseau. Elles se
rafraîchissent **à chaque version publiée**, avec la mise à jour de l'app.
Conséquence : une actualisation SWARFARM (PR de `update-data.yml`) atteint le
site à sa fusion, mais l'app seulement à la version suivante — un monstre
sorti entre deux versions y manque d'ici là (les monstres perso, plus bas,
comblent le trou).

## Monstres perso (créés à la main)

Les tout derniers monstres sortis peuvent manquer dans SWARFARM. L'utilisateur
peut donc **créer un monstre** utilisable comme les autres, en **RTA et en Siège**.

- Hook : [useCustomMonsters.ts](src/hooks/useCustomMonsters.ts) — persiste dans
  `localStorage` (`swblacksmith-custom-monsters-v1`), fusionné aux monstres officiels
  dans [App.tsx](src/App.tsx) (`allMonsters`).
- Formulaire : [CreateMonster.tsx](src/components/CreateMonster.tsx). Son bouton
  déclencheur, « Créer un monstre », est un `Bouton` de la librairie, au même
  gabarit que les autres boutons d'action de RTA et du siège ; dans le panneau
  mobile, où il n'a qu'un tiers de la largeur, son libellé court est
  « Monstre ». Son infobulle dit à quoi il sert : « Créer un monstre qui
  n'existe pas dans les données chargées ».
  - Champs : **nom**, **élément**, **SPD base** (obligatoires) ; **lead optionnel**.
  - Lead : n'importe quel type de stat (Vitesse/Attaque/PV/Déf/crit/Précision/
    Résistance) + montant % + portée (Toutes cibles = `General` / Même élément =
    `Element`). Seul un lead **Vitesse** alimente le tick en siège ; les autres
    sont affichés à titre indicatif.
  - Le formulaire s'ouvre dans une **modale**, « Nouveau monstre », la même aux
    deux formats : titre à gauche, croix à droite, « Créer » en bas à droite.
    ⚠️ Pas une popup ancrée au bouton : posée dans le flux, elle serait rognée
    dans le panneau « Options », qui défile.
  - Liste « Mes monstres perso » sous le formulaire ; la suppression passe par
    un dialogue de confirmation, qui rappelle que le monstre devra être
    ressaisi en entier.
- Un monstre perso a `id = "custom-…"`, `com2usId = null`, images/stats
  secondaires à `null` (seule `speed` est renseignée).

## Distinction d'affichage

- **Bestiaire** : monstres **officiels uniquement** ; filtre étoiles sur `stars`
  (grade obtenable).
- **RTA / Siège** : officiels **+** perso (`allMonsters`).
- **Mon compte** (box) : monstres du compte importé (6★) ; filtres sur
  `naturalStars` (Nat) et `secondAwaken` (2A).
