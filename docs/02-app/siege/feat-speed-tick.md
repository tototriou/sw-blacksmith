# Siège · Vitesse de combat, lead auto & ticks

Comment la vitesse de combat est calculée par slot, et comment les ticks guident
l'utilisateur (« speed tune »).

Fichiers : [SiegeTeam.tsx](src/components/siege/SiegeTeam.tsx) ·
[speed.ts](src/lib/speed.ts)

## Lead automatique (déduit du leader)

- Le lead **n'est pas saisi** : il est **déduit du leader** (slot 0) via
  `speedLeadOf(leaderMonster)`.
- Il est appliqué **par monstre** selon son élément via
  `siegeLeadFor(leadInfo, monster.element)` :
  - `General` / `Guild` → tous les alliés bénéficient du lead.
  - `Element` → seuls les alliés du **même élément** que le leader.
  - `Arena` / `Dungeon` → **inactif** en siège (contenu de guilde).
- Seul un lead **`Attack Speed`** compte comme lead de vitesse.

## Vitesse de combat (par slot rempli)

Modèle partagé — [../transverse/](../transverse/) :

```
combat = base + runes + ceil( base × (15 + lead) / 100 )
```

- `base` = SPD de base du monstre.
- `runes` = champ « SPD : » (Swift déjà inclus).
- `15` = totem toujours actif ; `lead` = lead auto effectif **pour ce monstre**.
- Affichée en **gros chiffre** (`star`) ; « base X » en dessous. `—` si pas de base.

## Ticks (speed tune) — **par monstre**

- Boutons dans **chaque slot** : **Rapide 286**, **Lent 239** (`SIEGE_TICKS`).
  Un tick **par monstre** (`slot.tick`, 0 = aucun), pas par équipe → on peut
  viser 2 monstres en tick rapide et 1 en tick lent dans la même équipe.
- ⚠️ **Recliquer sur le tick visé l'ENLÈVE** (retour à 0) : un bouton à deux
  états s'éteint là où on l'a allumé. L'infobulle le dit (« Ne plus viser le
  tick 239 » / « Viser le tick 286 »). À la souris, il n'y a pas de bouton
  **« Off »** ; au doigt, « Off » existe et le reclic marche aussi.
- **Par défaut à l'import** : chaque monstre reçoit le **tick le plus proche** de sa
  vitesse de combat (`nearestTick` dans [applyAccount.ts](src/lib/applyAccount.ts)),
  **sauf** si l'équipe contient **au moins un Swift** (équipe speed → pas de tick)
  ou **Leo** → tick 0. Un monstre ajouté à la main démarre à Off.
- **But : informer**, pas modifier. Le tick ne change aucune vitesse ; il sert de
  cible pour le retour manque/surplus de **ce** monstre.
- Réglé via `setSlotTick(teamId, idx, tick)` ([useSiegeState.ts](src/hooks/useSiegeState.ts)).
- Les mêmes ticks servent de **raccourci de saisie** dans une
  recommandation, sous les libellés « Tick rapide » / « Tick lent » : là, ils
  écrivent la VIT de fiche qui tombe sur le tick, et ne stockent aucun tick
  ([feat-recommandations/consignes.md](feat-recommandations/consignes.md), « Raccourci « Tick rapide / Tick
  lent » sur la VIT »).
- Migration : un tick enregistré au niveau de l'équipe est repris comme tick
  par défaut de chaque slot au chargement.

### « Buff VIT » : le tick d'un monstre sous un buff de vitesse

À côté des ticks, un bouton **par monstre** (`slot.buffVit`), éteint par défaut : l'**icône de
vitesse** seule, pâle éteinte, comme dans les grilles du speed tuning (« Buff VIT » est son nom
accessible). Allumé, tout ce que
la place dit des ticks se compte sous un buff de vitesse : l'écart, les deux boutons de tick,
« Vérifier mes speed » et son message (« Camille (Buff VIT) est entre… »).

| | tick 4 | tick 5 | tick 6 | tick 7 |
|---|---|---|---|---|
| sans buff | 358 | 286 | 239 | 205 |
| sous +30 % | 275 | 220 | 184 | 157 |

- ⚠️ **Le calcul suit le buff, l'affichage garde les vitesses connues** (358, 286, 239, 205) :
  boutons, infobulles, pastilles et message. Les écarts se comptent sur les seuils sous buff
  (`ticksDeCombat(buff)`), en points de vitesse à mettre sur les runes : « manque 13 pour 358
  (tick 4) » à 262. Un tick franchi se dit « tick 4 (358) atteint +25 ».
- ⚠️ **Sous buff, le tick 4 est toujours dit**, au tick visé ou loin sous tous les ticks compris.
- La ligne de la base donne aussi la vitesse sous buff (« Buff VIT +30 % : 341 »), arrondie au
  supérieur.
- **Même calcul que le speed tuning** ([feat-formule.md](../speed-tuning/feat-formule.md)) : vitesse
  buffée non arrondie, buff amplifié par l'équipe (Miriam), tronqué à l'entier. Le pourcentage
  compté s'affiche à côté de la vitesse de base.
- ⚠️ **L'artéfact « Effet aug. VIT » n'est pas compté** : on règle ses runes sur le buff normal, +30 %.
  « Voir le speed tune », lui, le compte.
- ⚠️ **Le buff est supposé actif dès le premier tick.** Posé en cours de route par un allié, il en
  faut davantage : « Voir le speed tune » le calcule. L'infobulle du bouton le dit.
- Dans une équipe avec un Swift ou Leo, le bouton suffit à faire apparaître l'écart ; le verdict
  d'une équipe Swift reste celui de son speed tune.
- Gardé avec l'équipe, par le suivi de l'export et dans un fichier d'équipes ; il part avec le
  monstre, et un réimport complet du compte le remet à zéro, comme les ticks.

⚠️ **La vitesse de combat affichée est celle de l'outil** (`combatAuto`) : elle
ajoute au calcul de base (runes + lead + Swift) le **gain du passif** du monstre —
Shumar +15 en permanence, Chilling +20 par buff porté. Sans ce gain, le siège
montrerait un nombre que l'outil corrige aussitôt : deux vitesses pour un même
monstre selon l'écran. La carte compacte et la carte dépliée lisent la même
valeur, calculée une seule fois.

## Statut d'une équipe (au tick / à corriger)

⚠️ **Le statut se dit par le CONTOUR et la PASTILLE.** Teinter toute la surface
ferait de la couleur le sujet : huit équipes empilées donneraient huit aplats
colorés, et le contenu — les monstres, les vitesses, ce qu'on vient vraiment
lire — passerait derrière. Le contour porte l'état ; la pastille le nomme pour
qui ne distingue pas les teintes (**une couleur seule ne se lit pas en niveaux
de gris**, règle de la charte).

⚠️ **La pastille est ÉCRITE** : à
côté du titre « Équipe N », un libellé court sur le fond doux du ton, un point
de la couleur du statut, le texte à l'encre (un texte `good`/`warn` sur son
propre fond doux manque de contraste en clair). Les libellés sont tirés des
phrases du pied ([pastilleStatut.ts](src/components/siege/pastilleStatut.ts),
testé par `tests/siege-pastille.test.ts`) :

| Cas | Pastille |
|---|---|
| runes manquantes (même équipe verte) | **Runes incomplètes** (rouge) |
| seulement des artéfacts manquants | **Artéfacts incomplets** (rouge) |
| rouge | **Pas au tick** |
| orange | **À vérifier** |
| vert, équipe normale / Swift | **Tous au tick** / **Speed tune** |
| vert validé à la main | **Tick validé** / **Speed tune validé** |
| neutre (mode éteint, équipe vide…) | pas de pastille |

⚠️ **Pas de fond coloré, dans aucun thème.** En clair, un contour d'un pixel
sur du blanc se distingue mal d'une carte neutre : c'est la pastille écrite,
lisible dans les deux thèmes, qui porte l'état. La phrase détaillée (quel
monstre, combien de VIT) est dans le pied.

⚠️ **Le pied non plus ne prend pas la teinte.** Un bandeau ambré pleine largeur
sous chaque équipe repeindrait la page à la place du contenu, et ferait passer
une simple correction de vitesse pour une avarie. Le **pictogramme d'alerte**,
lui, y est : c'est le porteur non coloré de l'information, celui qui distingue
un avertissement d'une note — la charte interdit qu'une couleur seule ait à le
dire.

> ⚠️ **Conditionnée au mode « Vérifier mes speed »** (bouton de la barre
> d'actions, éteint par défaut — voir [README.md](README.md)). Tant qu'il est
> éteint, le statut de **toute** équipe est forcé à `neutral`.
> ⚠️ **Mais une fois allumé, rien ne se demande** : statut, message et ordre
> d'une équipe Swift sont calculés d'office. Une équipe sans monstre, ou avec
> **Leo**, reste `neutral`.

Détection « mal calé sur un tick » par monstre, via `tickDanger(combat)`
([speed.ts](src/lib/speed.ts)) :

- Les ticks comparés sont ceux de `TICKS_DE_COMBAT` : **358** (tick 4), **286** (5), **239** (6),
  **205** (7). Un monstre très rapide ou très lent, mais au tick, est au tick.
- **« below »** : combat à **1–10 sous** un tick (raté de peu). Ex. 278 → 8 sous 286.
- **« above »** : combat qui **dépasse de plus de 15** le tick franchi le plus haut
  (overshoot / dead-zone). Ex. 302 → 16 au-dessus de 286 ; 260 → 21 au-dessus de 239.
- Tune propre = **pile sur un tick ou 0–15 au-dessus**, ou volontairement **sous
  tous les ticks** → pas d'alerte.

Chaque équipe a un **statut coloré** — ⚠️ **contour + pastille dans l'en-tête, et
RIEN D'AUTRE** :

**Tous les sets doivent viser un tick, SAUF si l'équipe contient au moins un
Swift** (équipe speed) — dans ce cas toute l'équipe est exemptée (orange). Statut
par équipe :

| Statut | Couleur | Condition | Message sous les monstres |
|--------|---------|-----------|---------------------------|
| Orange | `warn` | Équipe avec **≥1 Swift** qui **n'est PAS speed tune** | ⚠️ **RIEN QUE ce qui manque**, monstre par monstre (« Susano +14 VIT ») |
| — | neutre | Équipe Swift dont le speed tune **ne peut pas encore être calculé** (données en cours de chargement, un seul monstre renseigné) | la RAISON, et pas n'importe laquelle — voir ci-dessous |
| Rouge | `bad` | (Sans Swift) un monstre **pas au tick** (contour rouge et fond `bad-soft` sur le slot fautif) | une phrase par monstre fautif, voir ci-dessous |
| Vert | `good` | (Sans Swift) **tous au tick** · **ou** équipe Swift **speed tune** · **ou** recommandation ignorée | « ✓ Équipe speed : elle est speed tune » pour le cas Swift |
| — | neutre | Équipe **vide** ou avec **Leo** | — |
| Rouge | `bad` | **Équipement incomplet** (< 6 runes ou < 2 artéfacts sur un monstre importé) — prime sur tous les autres cas | une phrase par monstre, voir ci-dessous |

⚠️ **Rouge d'ÉTAT (`bad`), pas celui de l'élément Feu** : `fire` se confondrait
avec un monstre Feu, et la pastille de la même carte est en `bad`. Les couleurs
de ce tableau sont celles des jetons.

⚠️ **Le message orange n'a pas d'introduction.** Une amorce « Équipe speed : … »
redirait ce que le pictogramme d'alerte et le contour disent déjà : on relirait
la même amorce à chaque équipe pour arriver au seul morceau utile — le nom et
le chiffre qui manque. Le message EST ce qui ne va pas.

⚠️ **Sans verdict, la card dit POURQUOI — et la bonne raison.** Deux cas se
ressemblent et ne se disent pas pareil :

- **Données en cours de chargement** (au rechargement de la page, le catalogue de
  monstres n'est pas encore là) : les slots sont remplis, les monstres pas encore
  reconnus. → « Vitesses en cours de chargement… ». Rien à faire, ça se résout
  seul.
- **Équipe vraiment trop courte** (un seul monstre renseigné) → « il faut au
  moins deux monstres pour calculer le speed tune ».

⚠️ Les confondre dirait « il faut au moins deux monstres » à une équipe qui en a
**quatre** : le message accuserait l'utilisateur d'un défaut qui n'est pas le
sien et l'enverrait corriger ce qui est déjà bon. D'où **deux comptes** dans
`EntreeStatut`, `slotsRemplis` et `monstresConnus` — et non un seul.

### Équipement incomplet — avant toute question de vitesse

Un monstre importé qui porte **moins de 6 runes** ou **moins de 2 artéfacts**
rend l'équipe **rouge** (contour, pastille, pictogramme d'alerte), et le pied
nomme chaque monstre concerné : « X n'a pas toutes ses runes » / « … tous ses
artefacts » / « … toutes ses runes ni tous ses artefacts ».

- ⚠️ **Indépendant du mode « Vérifier mes speed ».** Ce n'est pas un réglage à
  vérifier, c'est une donnée manquante : elle fausse la vitesse de combat, donc
  tout ce que l'écran dit ensuite. On ne la découvre pas en activant un mode.
- ⚠️ **Ça passe AVANT le message de vitesse**, et le remplace. Dire « Susano
  +14 VIT » à un monstre à qui il manque deux runes envoie corriger un chiffre
  qui va bouger tout seul dès qu'il sera équipé.
- ⚠️ **Pas de bouton « Valider ».** Les alertes de tick et de speed tune en ont
  un — on prend la responsabilité d'un écart assumé. Ici il n'y a pas d'écart à
  assumer : l'équipement manque ou non, ça ne se décrète pas.
- ⚠️ **Seuls les slots AVEC `gear` sont contrôlés.** L'absence de `gear` veut
  dire « compte non importé », pas « monstre nu » : sans cette garde, un monstre
  ajouté à la main serait accusé de n'avoir aucune rune.

### ⚠️ Une équipe Swift ne se juge pas au tick : elle se SPEED TUNE

Elle n'a aucun tick à viser — **et on ne lui en parle jamais** : ni statut
rouge, ni anneau sur un slot, ni phrase de repli (« pas de tick à viser »).
Quand la réponse n'est pas encore calculable, la card reste **neutre** plutôt que
de dire quelque chose sur une question qu'on ne lui pose pas. Ce qui compte pour
elle, c'est que **toute l'équipe joue avant que l'adversaire ne s'intercale** —
la question de l'outil, pas celle des ticks. Afficher « Vérifier le speed
tuning » et s'arrêter là renverrait l'utilisateur faire à la main un calcul que
l'app sait faire.

⚠️⚠️ **MAIS LE SIÈGE NE TRANCHE PAS QUAND LA CIBLE DÉCIDE.** Un sort retenu qui
ne touche qu'**UN allié** (`atbAllie` / `buffAllie` — *Rabbit's Agility*,
*Resurge*…) donne un résultat différent selon qui on vise, et **ce
choix n'appartient qu'au joueur**. L'analyse retombe sur « la barre la plus
basse » : un défaut raisonnable pour **calculer**, jamais assez pour
**déclarer**. L'équipe reste donc **orange**, et la card dit seulement
« **Vérifier le speed tuning** » — « Voir le speed tune », juste à côté, ouvre
l'outil où la cible se désigne (`ResultatAuto.cibleIndecise`). Un tour ajouté
qui vise sans cible compte de même. Désignée, la cible reste à l'équipe et la
card tranche : voir « Les sorts et les cibles gardés avec l'équipe ».

⚠️ **Un sort dont le JEU choisit la cible ne laisse rien d'indécis** (*Breeze* :
« the ally with the lowest Attack Bar », `EffetSort.cibleDuJeu`). Personne ne
vise, la règle du jeu suffit : le siège tranche, comme pour un sort d'équipe
([feat-competences.md](../speed-tuning/feat-competences.md)).

⚠️ **L'orange vaut dans les DEUX sens.** Un « il manque +14 VIT » calculé sur une
cible devinée est aussi faux qu'un vert : on n'affiche donc **aucun chiffre**.
Ce n'est pas un verdict tiède, c'est l'**absence** de verdict.

⚠️ **Cette exception ne rouvre PAS la porte au renvoi systématique.** Afficher
« Vérifier le speed tuning » à toute équipe Swift renverrait l'utilisateur faire
à la main un calcul que l'app sait faire — c'est le défaut décrit plus haut.
Ici l'app ne le sait justement PAS : il lui manque une
décision qui n'est pas la sienne.

⚠️ Une équipe **sans Swift** se juge au **tick** : les sorts n'y changent rien,
donc l'indécision ne la concerne pas. Et dans l'**outil**, la question ne se pose
plus — la cible s'y désigne.

### Les sorts et les cibles gardés avec l'équipe

Ce qu'on choisit dans « Voir le speed tune » **reste à l'équipe**
(`SiegeTeam.sortsSpeedTune`, [sortsSpeedTune.ts](src/lib/sortsSpeedTune.ts)) :
la card juge avec, et la modale rouvre dessus. Vaut au siège comme en arène,
depuis la card ou la palette.

- **Gardé** : le sort de chacun (« Aucun sort » compris), celui du tour rendu, le
  ou les alliés visés, la valeur au choix (buffs retirés, barre équipe), les tours
  ajoutés et l'ordre **rangé à la main**.
- **Pas gardé** : Swift, « SPD buff effect », vitesse de runes, cases des grilles,
  adversaires, contenu. Ils viennent de l'équipe ou servent à un essai.
- **À chaque geste**, sans bouton : fermer la modale suffit.
- ⚠️ **Seulement ce que l'utilisateur a choisi** : l'analyse écrit aussi dans
  l'outil le sort qu'elle retient d'elle-même, et le garder figerait un choix que
  personne n'a fait. Ouvrir et fermer sans rien changer n'écrit donc rien.
- ⚠️ **Seulement tant que « Ton équipe » est cette équipe** : un monstre ajouté,
  retiré ou masqué, ou un autre deck importé dans l'outil, et rien ne s'écrit.
- ⚠️ **Rangés par monstre**, pas par place : déplacer un monstre n'y change rien.
  En changer un oublie **ses** choix et les cibles qui le visaient, pas ceux des
  autres.
- **Un réimport du compte les garde** pour une équipe qui a les mêmes monstres,
  même à un autre rang ou avec d'autres runes (`sortsApresReimport`). L'export
  **suivi** aussi ; un deck où le jeu a remplacé un monstre garde les choix des
  autres.
- **Un choix changé rend l'alerte** (`tickAlertDismissed`) : la validation à la
  main portait sur le verdict d'avant.
- Ils **ne partent pas** dans un fichier d'équipes exporté. La sauvegarde de
  session les porte, avec les équipes.

Testés par `sorts-speed-tune` (calcul) et, dans l'app entière aux deux formats,
par `SpeedTuneSortsGardes` (modale, card, rechargement, réimport).

La card affiche donc le **verdict** — quand elle en a un —, et sa couleur le
suit :
- **verte** quand l'équipe est speed tune — ⚠️ c'est sa façon d'être « au tick » à
  elle ; la laisser orange signalerait un problème qui n'existe pas. Le vert **se
  dit** (« ✓ Équipe speed : elle est speed tune »), sans quoi on ne sait pas si
  la vérification a tourné ou si l'app n'avait rien à dire ;
- **orange** sinon, avec ce qui manque monstre par monstre (« Bella +71 VIT »).

⚠️ **Et les MÊMES ENTRÉES** : l'équipe est passée à l'analyse par
`deckPourSpeedTune` — la fonction que l'outil utilise lui-même pour importer une
équipe de siège (vitesse de runes, artéfact « Effet aug. VIT » lu sur le gear,
Swift, sets) — avec le **lead de la même règle** (celui du leader s'il vaut pour
tout le monde). Reconstruire ces entrées à la main aurait fait répondre le siège
sur une équipe légèrement différente : un artéfact oublié, et le verdict change.

⚠️ **C'est le MÊME code que l'outil** — `analyseAutomatique`
([speedTuneAuto.ts](src/lib/speedTuneAuto.ts)), partagé par les deux écrans : la
réponse du siège est **exactement** celle qu'on obtiendrait en ouvrant le speed
tuning et en cliquant sur « Analyser ». Deux implémentations auraient donné deux
verdicts sur la même équipe, et c'est le genre d'écart qu'on ne voit qu'en le
cherchant. La suite d'étapes (vitesse Swift + passif → amplification d'équipe →
sort du kit → adversaire de référence → écriture des effets décalée d'un tick →
verdict) est **testée** dans [tests/speed-tune.test.ts](tests/speed-tune.test.ts).

### Le PIED de card

⚠️ **Un seul bloc**, pas trois empilés : un encadré d'alerte, une ligne de
validation et un bouton à part feraient trois objets pour une seule idée — *où
en est cette équipe, et qu'est-ce que j'en fais*. Réunis, ils se lisent d'un
coup : **l'état à gauche, les actions à droite**.

- Le pied **ne prend PAS la teinte du statut** (voir plus haut) et se cale sur les bords
  de la card (marges négatives, coins bas arrondis) : ⚠️ c'est une **bande**, pas
  une boîte dans une boîte — un cadre de plus à l'intérieur d'un cadre ferait
  deux contours concentriques, ce que la charte interdit.
- `flex-wrap` : le message peut nommer deux monstres ; sur un écran étroit il
  passe **au-dessus** des boutons plutôt que de se comprimer.
- **« Voir le speed tune » y est TOUJOURS**, quel que soit le statut. ⚠️ Ce n'est
  pas une réponse à une alerte : c'est une question qu'on se pose sur n'importe
  quel deck — y compris celui qui va bien, pour voir **de combien** il passe. En
  retrait (`fond="vide"`) : c'est une question qu'on ouvre, pas une action sur
  l'équipe.

Il ouvre l'outil **en modale par-dessus le deck**
([SpeedTuneModale.tsx](src/components/outils/SpeedTuneModale.tsx)), équipe
**déjà chargée** dans « Ton équipe » — l'identifiant lui est passé en simple
prop (`deckInitial`).

> ⚠️ **Une modale, pas un changement de page.** Envoyer sur
> `#/outils/speed-tuning` demanderait de déposer l'équipe dans
> `sessionStorage`, de la reprendre à l'arrivée, de retenir d'où l'on vient et
> d'ajouter un bouton « retour » — quatre mécanismes pour revenir à un écran
> qu'on n'a aucune raison de quitter. La page du siège reste là, dessous,
> avec son défilement et ses équipes dépliées : **fermer suffit**.

⚠️ **C'est tout l'outil, pas une version réduite** : le même composant, les
mêmes réglages persistants. Ce qu'on change dans la modale se retrouve dans la
page d'outil, et l'inverse — deux vues d'un seul état. Seul l'en-tête de page
tombe (`entete={false}`) : la modale porte déjà le titre et le rappel de la
règle des ticks.

⚠️ **L'analyse part toute seule à l'ouverture** — et seulement dans ce sens-là.
La question est déjà posée : on a cliqué « voir le speed tune » sur une équipe
précise, et la card vient d'y répondre. Faire recliquer « Analyser » pour
obtenir cette même réponse serait un geste pour rien.

⚠️ Elle **attend que les kits soient chargés** (lecture asynchrone) : analyser
avant donnerait une équipe sans ses sorts — donc sans ses boosts de barre ni ses
buffs de vitesse — et écrirait ce verdict faux dans les grilles comme s'il était
sûr.

⚠️ L'import d'un deck fait **DANS l'outil** ne relance rien, lui : décision
inchangée (on y compare des compositions, et une analyse qui repasse écrirait
par-dessus les grilles qu'on règle). Les deux gestes n'ont pas la même
intention.

### Le lead, une seule fois

⚠️ **La vitesse affichée sur un slot et celle du verdict sortent du MÊME lead.**
`deckPourSpeedTune` calcule, pour chaque monstre, le lead qui lui revient
(`siegeLeadFor` — le même appel que la card), et il voyage dans l'entrée
(`EntreeAuto.lead`) jusqu'au moteur. Deux calculs séparés donneraient deux
nombres pour un même monstre — la card avec le lead d'ÉLÉMENT, le speed tune
sans — et un « il manque X de VIT » portant sur une vitesse que personne n'a
sous les yeux.

### Le statut d'une équipe

⚠️ **La décision vit dans [siegeStatut.ts](src/lib/siegeStatut.ts)**, pas dans la
card : `statutEquipe` rend `neutre` / `vert` / `orange` / `rouge`, et chaque cas
est **testé** ([tests/siege-statut.test.ts](tests/siege-statut.test.ts)). En
ternaires imbriqués dans le composant, elle ne serait vérifiable qu'à l'œil, sur
ses propres équipes, en cliquant, et rien ne dirait quel cas répond quoi.

Dans l'ordre : mode éteint / équipe vide / **Leo** → neutre ; recommandation
**ignorée** → vert ; équipe **Swift** → son speed tune (vert si tune, orange
sinon), **jamais** le tick ; sinon le tick (rouge si un monstre est mal calé).

⚠️ **Le mode allumé RÉPOND toujours quelque chose** (`raisonSansVerdict`) : une
card qui reste grise et muette après qu'on a demandé une vérification, c'est
exactement « le bouton ne fait rien ». Quand il n'y a pas de verdict, elle dit
**pourquoi** — équipe vide, Leo, ou moins de deux monstres pour calculer un
speed tune.

**« Valider le speed tune » / « Valider le tick »** →
`dismissTickAlert(teamId, true)` : l'équipe passe au **vert**
(`SiegeTeam.tickAlertDismissed`), et affiche « ✓ Speed tune validé · rétablir »
ou « ✓ Tick validé · rétablir ». **Réinitialisé automatiquement** dès qu'un slot
change (rune, monstre, position…) : la validation vaut pour une composition
précise.

> ⚠️ **Le libellé nomme CE QU'ON VALIDE**, pas un conseil qu'on écarte. Une
> équipe Swift se juge sur son **speed tune**, les autres sur leur **tick** :
> « ignorer la recommandation » obligerait à remonter au message pour savoir de
> quoi il s'agit, et le même mot couvrirait deux questions différentes.
>
> ⚠️ **Le vert ne dit pas « c'est juste », il dit « tu as tranché »** —
> l'infobulle le formule (« tu prends la responsabilité de ce speed tune »).

### ⚠️ Le message NOMME chaque monstre fautif

`tickTeamMessage` ([speed.ts](src/lib/speed.ts)) — logique de tick, pas
d'affichage, et vérifiée à ce titre dans [tests/](tests/vitesse.test.ts).

Un message d'équipe (« Ton équipe n'est pas au tick ») décrirait le symptôme
sans dire s'il faut **accélérer** ou **libérer de la vitesse**, ni **qui** est
en cause. Il ne pourrait pas non plus décrire trois situations différentes : il
laisserait toujours un monstre dans l'ombre.

Une phrase par monstre fautif, à la suite. L'infobulle du monstre fautif dit la même
(`fautePhrase`) :

> Camille est entre le tick 6 (239) et le tick 7 (205) : il manque 14 pour le tick 6, 20 de trop
> pour le tick 7.

| Situation du monstre | Formulation |
|---|---|
| Entre deux ticks | « X est entre le tick 6 (239) et le tick 7 (205) : il manque 14 pour le tick 6, 20 de trop pour le tick 7. » |
| Juste sous le tick le plus lent | « X n'atteint pas le tick 7 (205) : il manque 5. » |
| Au-dessus du tick le plus rapide | « X dépasse le tick 4 (358) : 22 de trop. » |

> ⚠️ **Formulations sans accord de genre** — « est entre », « dépasse ». Les
> noms de monstres sont de tous genres et l'information n'existe pas dans les
> données : « Camille est trop lent » serait fautif une fois sur deux.
>
> ⚠️ **Nommer les deux ticks** quand le monstre est entre les deux n'est pas du
> bavardage : ne citer que le tick franchi laisse croire qu'il faut ralentir,
> alors qu'**accélérer jusqu'au tick du dessus** est souvent le bon geste.
>
> Le « de trop » se compte depuis la vitesse du tick (225 − 205 = 20), pas depuis la marge
> tolérée : c'est la vitesse qu'on peut mettre ailleurs.

Sets déterminés depuis `slot.sets` (renseigné à l'import).
Marges : `TICK_BELOW_MARGIN = 10`, `TICK_ABOVE_MARGIN = 15`.

### Retour par slot
`indicationsTick(combat, slot.tick)` ([speed.ts](src/lib/speed.ts)). L'écart au tick **visé**,
`diff = combat − slot.tick` :

| Cas | Affichage |
|-----|-----------|
| `diff < 0` | « manque `-diff` pour `tick` » (`bad` sur `bad-soft`) |
| `diff > 0` | « +`diff` au-dessus de `tick` » (bleu / `water`) |
| `diff = 0` | « pile au tick `tick` ✓ » (`good` sur `good-soft`) |

Les boutons ne visent que 286 et 239, mais la place dit aussi les **ticks 4 (358) et 7 (205)** :
on rune un monstre très rapide ou très lent, au tick.

| Vitesse de combat | Affichage |
|-----|-----------|
| au tick (0 à 15 au-dessus), sur un autre que celui visé | « tick 4 (358) atteint +5 » (`good`) |
| entre deux ticks | « +61 au-dessus de 286 », puis « manque 11 pour 358 (tick 4) » (`warn` sur `warn-soft`) |
| à 1–10 sous 205 | « manque 5 pour 205 (tick 7) » |
| plus de 15 au-dessus de 358 | « +22 au-dessus de 358 » |

- ⚠️ **Entre deux ticks, les deux écarts sur TOUTE la plage**, comme le message d'équipe :
  n'annoncer ce qui manque qu'à l'approche du tick ferait changer la place de discours d'un point
  à l'autre.
- **Rangées du tick le plus lent au plus rapide** : ce qui est franchi, puis ce qui reste à
  atteindre, tick visé compris (« tick 7 (205) atteint +5 », « manque 29 pour 239 »).
- **Sans tick visé**, elles s'affichent seules (c'est ainsi qu'on rune au 4 ou au 7), sauf dans une
  équipe avec un Swift ou Leo, qui ne se juge pas au tick.

« Manque » et « pile au tick » prennent les couleurs d'ÉTAT sur leur fond doux,
pas celles des éléments : l'or du Vent ne fait que 3,78:1 en Atelier.
« Au-dessus » est en bleu : aucune couleur d'état ne dit « plus que nécessaire,
sans faute ».

## Attendus

- Changer le **leader** (interversion vers le slot 0) recalcule le lead auto, donc
  toutes les vitesses de combat de l'équipe.
- Un lead d'élément ne booste que les monstres du bon élément → deux slots peuvent
  avoir des vitesses de combat différentes à SPD runes égale.
- Le totem +15 % est **toujours** compté, même sans lead.
- Arrondi **au supérieur** sur le bonus %.
- `runeSpeedForTarget(base, lead, tick)` existe dans `speed.ts` pour calculer la
  SPD de runes nécessaire à un tick (brique disponible, utile pour évolutions).
