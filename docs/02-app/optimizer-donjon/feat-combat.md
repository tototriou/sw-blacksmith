# Optimizer de donjon — le combat simulé

Un donjon joué tour par tour : vague après vague, les barres d'attaque
montent, un monstre joue, son sort entame les ennemis. Code :
[combat.ts](../../../src/lib/donjon/combat.ts), ce qu'il lit de la fiche de
compétences d'un monstre ([kit.ts](../../../src/lib/donjon/kit.ts)) et le niveau
de ses sorts ([niveauxSorts.ts](../../../src/lib/donjon/niveauxSorts.ts)).
Vérifié par [tests/donjon-combat.test.ts](../../../tests/donjon-combat.test.ts)
et, pour le niveau des sorts,
[tests/donjon-niveaux.test.ts](../../../tests/donjon-niveaux.test.ts).

D'où vient chaque règle (donnée par l'utilisateur, supposée, lue dans le texte
du jeu) : [README.md](README.md#règles-du-jeu--ce-qui-est-donné-ce-qui-est-supposé).

## Rien n'est réécrit

- **Un coup** vaut ce que le Calculateur de dégâts en dit : `coupsDuCombattant`
  pour les dégâts de chaque coup du sort, `encaisser` pour ce que la cible en
  garde, coup après coup ([../calculateur-degats/](../calculateur-degats/README.md)).
  Chaque coup est calculé sur les PV que la cible a vraiment avant lui, son
  passif de réduction jugé à ce moment ([Les dégâts](#les-dégâts)).
  `reglageDuCoup` est le seul producteur du réglage de dégâts d'un sort sur un
  ennemi à un instant du combat : la simulation frappe avec lui, et la
  recherche le donne au moteur de l'Optimizer pour noter le même coup.
- **Une barre** monte de 7 % de la vitesse par tick, et un seul monstre joue par
  tick, comme au speed tuning (`atbParTick`,
  [../speed-tuning/](../speed-tuning/README.md)).
- **L'équipe** est assemblée par un seul producteur, `equipeAuCombat`
  ([recherche.ts](../../../src/lib/donjon/recherche.ts)) : la simulation
  affichée et la recherche jouent la même.

## Ce que l'équipe apporte

Pour chaque allié, `equipeAuCombat` pose le réglage commun à tous ses sorts :

- les compétences d'invocateur du contenu normal ;
- le lead du premier monstre, tel qu'il vaut en donjon (`leadEnDonjon`) : un
  lead général ou de donjon vaut pour tous, un lead d'élément pour les monstres
  de cet élément ; ceux d'arène et de guilde ne valent pas ;
- les sets d'aura (Fight, Determination, Enhance, Accuracy, Tolerance) que
  portent ses quatre alliés ; les siens se lisent sur son build.

Les stats d'un ennemi sont celles du fichier, déjà au combat.

## Ce que la fiche d'un monstre apporte

`kitDuCombat` rend ses sorts lançables et les passifs que la simulation lit.
Chaque part vient de la source qui la porte déjà dans l'app :

| Part du sort | Source |
| --- | --- |
| profil de dégâts, sort de zone | `monsterDamageSkills` ([damage.ts](../../../src/lib/damage.ts)) |
| recharge (au niveau du sort), barre d'attaque, buff de vitesse, tour rendu | `sortsVitesse` ([speedTuneKit.ts](../../../src/lib/speedTuneKit.ts)) |
| attaque qui n'active pas les passifs des ennemis (`sansPassifsEnnemis`), coup qui ignore les effets de survie (`passeLaSurvie`) | `coupVerrouilleLesPassifs`, `coupsQuiPassentLaSurvie` ([reductionsSubies.ts](../../../src/lib/reductionsSubies.ts)) |
| baisse de DEF, Marque, ralentissement, étourdissement (gel et sommeil compris), buff d'ATQ de zone | les effets de la fiche, lus ici |

Le taux d'activation d'un effet est celui du sort à son niveau (`tauxMaxe`) :
la donnée porte celui du niveau 1, et les améliorations « Effect Rate +N% » de
la fiche s'y ajoutent. Un taux absent, nul ou de 100 est un effet garanti. Un sort dont le modèle ne sait pas calculer les dégâts
(`degatsNonCalcules`) frappe pour zéro.

Cinq tables sont curées par identifiant de compétence, d'après un balayage du
corpus (`node scripts/inventaire-competences.mjs --prose …`) ; chaque
identifiant est vérifié contre le corpus par le test :

| Table | Entrées | Règle |
| --- | --- | --- |
| `BUFF_ATQ_DEBUT_DE_TOUR_CONNUS` | « Will of The Shire » (Frodon) et « Will of the Deep Woods » (Silver Tail, son jumeau de collaboration) | buff d'ATQ de 2 tours sur toute l'équipe au début de chacun de ses tours. Le texte ne le donne que si aucun effet nocif n'a été retiré : la simulation n'en pose aucun sur l'équipe, il part donc à chaque tour |
| `AMPLIFIE_BAISSES_CONNUS` | « Blacksmith's Discernment » (Deborah) | +30 % sur les baisses d'ATQ, de DEF et de VIT reçues par les ennemis, +15 % sur un boss |
| `SORT_IMPOSE_A_PLEINS_PV_CONNUS` | le sort 3 des cinq Pierrettes | lancé d'office à 100 % de PV (règle donnée par l'utilisateur) |
| `SANS_RECHARGE_A_PLEINS_PV_CONNUS` | « Rapid Fire » (Eva) | le sort n'a pas de recharge à 100 % de PV, où la simulation laisse l'équipe (lu dans le texte du jeu) |
| `DUREE_NOCIVE_CONNUE` | « Harmful Hammering » (Deborah, Susan) | baisse de DEF de 2 tours : la donnée porte les 3 tours du coup « GREAT », que la simulation ne joue pas |

Ce qu'un sort fait d'autre n'est pas simulé
([README.md](README.md#limites)).

## Le niveau des sorts

Règle donnée par l'utilisateur : les sorts sont comptés améliorés au maximum,
et le joueur peut en baisser un, pour retirer par exemple une réduction de
recharge. `EtatDonjon.niveaux` garde, par monstre, les seuls sorts baissés
(`NiveauxSorts` : l'identifiant du sort, son niveau).

Un sort de niveau n a acquis ses n − 1 premières améliorations
(`Competence.ameliorations`, une par niveau, dans l'ordre du jeu : lu dans la
donnée, sans relevé en jeu ; le test le contrôle sur tout le corpus).
`detailAuxNiveaux` rend la fiche du monstre où chaque sort ne garde que
celles-là, et `membresDe` ([etat.ts](../../../src/lib/donjon/etat.ts)) la donne
à l'équipe. Le combat et la recherche ne lisent pas d'autre fiche : la
recharge, les dégâts (« Damage +N% »), le taux d'un effet (« Effect Rate
+N% ») et le gain de barre suivent donc le niveau, sans réglage de plus à
passer aux fonctions de dégâts ou de vitesse.

⚠️ Un niveau ne retire pas une amélioration au choix : baisser un sort pour
perdre sa réduction de recharge lui retire aussi ce que le jeu donne après
elle. Elle est le plus souvent la dernière ; l'écran dit ce qui manque au
niveau choisi.

Les niveaux ne sont pas lus dans le compte : tout reste au maximum tant que le
joueur n'y touche pas.

## Une vague

`jouerVague` joue une vague depuis les recharges que l'équipe y apporte. Rien
d'autre ne passe d'une vague à la suivante : les barres repartent de zéro, les
effets bénéfiques et nocifs tombent. Une nouvelle vague rend un tour de
recharge à chaque sort (`rechargesDeNouvelleVague`).

À chaque tick, la barre de chacun monte, puis un seul monstre joue : la barre
la plus haute au-dessus de 100 ; à barre égale la vitesse la plus haute, puis
l'équipe avant les ennemis, puis la place dans l'équipe. Une vague qui dépasse
`TICKS_MAX_PAR_VAGUE` ticks est dite non finie.

### Le tour d'un allié

1. Son passif de début de tour pose le buff d'ATQ ; ses recharges baissent
   d'un tour.
2. **Le sort** : celui que le joueur impose à ce tour, s'il est disponible ;
   sinon le sort imposé à 100 % de PV (l'équipe y reste, puisque les ennemis ne
   frappent pas) ; sinon, si un ennemi est à 30 % de PV ou moins
   (`SEUIL_IA_PARFAITE_PCT`), le sort disponible le plus haut ; sinon un sort
   tiré à parts égales entre les sorts disponibles. Le déroulé dit pourquoi le
   sort est parti (`RaisonDuSort`).
3. **La cible** d'un sort qui en vise un : voir [La cible](#la-cible).
4. **Les dégâts**, sur la cible ou sur tous les ennemis en vie pour un sort de
   zone : voir [Les dégâts](#les-dégâts).
5. **Les effets**, après les dégâts : le sort qui pose une baisse de DEF n'en
   profite pas lui-même. Un effet passe avec la chance `chanceDePose` : le taux
   du sort, puis la résistance de la cible moins la précision du lanceur, jamais
   sous 15 % (`RESISTANCE_MIN_PCT`). Rien n'est tenté sur un mort.
6. Sa barre repart de zéro, puis reçoit ce que le sort lui rend ; un sort qui
   rend un tour le fait jouer aussitôt, sans qu'un tick passe.

Un monstre dont le sort lui rend 100 % de barre rejoue donc au tick suivant si
aucune barre, alliée ou ennemie, ne dépasse alors la sienne : c'est le cas de
Luna après son sort 3, que la recherche tient par les vitesses
([feat-recherche.md](feat-recherche.md#le-jeu-de-vitesses)).

### Les dégâts

Sur chaque cible, le sort est encaissé coup après coup (`encaisser`) :

- **chaque coup est calculé sur les PV que la cible a avant lui**, tels que
  les coups précédents les ont laissés. Une ligne d'artéfact, une formule ou
  un passif qui lit les PV de la cible suit donc le sort à mesure qu'il la
  creuse, et d'un sort au suivant : c'est le combat qui départage deux lignes
  de Dgts CRIT selon l'état des PV de l'ennemi
  ([feat-recherche.md](feat-recherche.md#le-juge)) ;
- **le passif de réduction de la cible** est jugé avant chaque coup
  (`passifOppose`) : le golem d'eau, qui retire 40 % des dégâts sous 50 % de
  PV, ne réduit que les coups portés sous ce seuil ;
- **le jet de dégâts est le plus bas** (−2,8 %), à chaque coup ;
- **ce que la fiche de la cible oppose encore** vient du Calculateur de dégâts
  (`reductionsDuMonstre`) : un plafond par coup, un coup mortel annulé, un
  coup critique reçu réduit ou interdit, une hausse des dégâts reçus. Une
  attaque qui n'active pas les passifs des ennemis ne se voit rien opposer de
  tout cela, et un coup qui ignore les effets de survie n'est pas annulé.

Un passif qui compare les stats de combat de l'attaquant à celles de la cible
n'est pas jugé : aucun ennemi des donjons connus n'en porte. Les ennemis ne
jouant pas leurs sorts, ils n'ont ni bouclier ni effet bénéfique.

Les passes du modèle de dégâts sont gardées d'un combat à l'autre pour une
équipe et ses builds (`CombatPrepare.memoire`), jusqu'à `PASSES_GARDEES_MAX`.

### Le tour d'un ennemi

Il est relevé (`ennemisAyantJoue`), ses effets nocifs perdent un tour, sa barre
repart de zéro : son sort n'est pas simulé. Étourdi, gelé ou endormi, il passe
son tour, qui ne compte pas parmi les tours d'ennemis.

### La cible

Dans l'ordre :

1. celle que le joueur impose à ce tour (`DecisionTour.cible`), si elle est en
   vie ;
2. la cible de l'équipe dans cette vague (`EntreeCombat.visees`) : par défaut
   le mini-boss ou le boss, que le joueur peut remplacer par un autre ennemi ou
   par « IA (avantage d'élément) » ;
3. sinon l'ennemi le plus entamé parmi ceux à 30 % de PV ou moins ;
4. sinon un ennemi tiré parmi ceux sur qui le lanceur a le meilleur avantage
   d'élément (`avantageElementaire`).

La vague finit à la mort de sa cible d'office (`EntreeCombat.cibles` :
mini-boss, boss), ou de tous ses ennemis quand elle n'en a pas.

### Deborah et le boss

`reglageDuCoup` pose `DamageSetup.cibleBoss` quand la cible est le boss : la
baisse de DEF y est amplifiée de 15 % au lieu de 30 %
(`DEBORAH_AMPLIFY_BOSS`,
[../degats-reels/feat-effets-equipe-et-leaders.md](../degats-reels/feat-effets-equipe-et-leaders.md)).
Le ralentissement suit la même règle (`vitesseDeLEnnemi`). Le mini-boss n'est
pas tenu pour un boss : c'est une lecture du texte du jeu, sans relevé.

`cibleBoss` a un seul écrivain (`reglageDuCoup`) et un seul lecteur
(`termesDuReglage`) ; aucun autre écran ne le pose, et il n'entre pas dans une
recette de l'Optimizer.

## Scénario figé, ou hasard

Sans hasard, le combat est figé et rien n'est tiré : le sort disponible le
plus haut, la première cible de plus haute priorité, un effet nocif raté sauf
décision contraire du joueur (`DecisionTour.effetsPoses`), un coup critique à
100 % de taux crit au combat seulement.

Avec un hasard (`Hasard.choisir`), le sort, la cible, la pose de chaque effet
et les coups critiques en viennent. Le combat ne demande que les aléas qui
changent quelque chose : ni celui dont l'issue est certaine, ni l'effet tenté
sur un mort. Les coups critiques d'un sort sur une cible sont demandés en une
fois, entre les seules issues qui laissent des PV différents : un sort qui tue
de toute façon n'en a qu'une. Le nombre d'issues à dérouler en dépend
([feat-scenario.md](feat-scenario.md#la-probabilité-de-réussite)).

Dans les deux cas le jet de dégâts n'est jamais tiré : chaque coup vaut son
jet le plus bas.

## Ce que le combat rend

`IssueCombat` porte une issue par vague commencée, et le combat s'arrête à la
première vague non finie. Pour chaque vague : si elle est finie, les tours
d'ennemis joués avant sa fin, et après chaque tour d'allié ce qui reste à
abattre et la marge de kill (`ResteApresTour`). Le déroulé tour par tour
(`TourJoue` : sort, raison, cibles, dégâts, critiques, effets tentés) n'est
produit que sur demande, pour l'écran et pour la lecture qu'en fait la
recherche.
