# Calculateur de dégâts — l'écran

Voir aussi : [README.md](README.md) (le calcul), [feat-fiches.md](feat-fiches.md)
(l'état), [feat-reductions-subies.md](feat-reductions-subies.md),
[../outils/](../outils/README.md).

L'écran d'« Outils › Calculateur de dégâts » : un attaquant, un défenseur, et
ce que le sort de l'un fait à l'autre.

⚠️ **L'écran ne calcule rien.** Ses composants rendent ce que
`calculDeLEtat` ([feat-fiches.md](feat-fiches.md#de-létat-au-calcul)) leur
donne ; les parts, les états et les phrases qu'ils écrivent viennent de
[calculateurAffichage.ts](../../../src/lib/calculateurAffichage.ts), pur et
testé.

| Fichier | Rôle |
| --- | --- |
| [CalculateurSection.tsx](../../../src/components/outils/calculateur/CalculateurSection.tsx) | la page : elle porte l'état, charge les fiches de compétences et rassemble ce que l'app connaît des équipements ; `CalculateurVue` rend l'écran |
| [FicheMonstre.tsx](../../../src/components/outils/calculateur/FicheMonstre.tsx) | la fiche d'un des deux monstres |
| [EtatDefenseur.tsx](../../../src/components/outils/calculateur/EtatDefenseur.tsx) | l'état du défenseur au moment du sort |
| [ResultatCoup.tsx](../../../src/components/outils/calculateur/ResultatCoup.tsx) | le résultat, sous ses formes de téléphone et d'ordinateur |
| [calculateurAffichage.ts](../../../src/lib/calculateurAffichage.ts) | ce que l'écran écrit du calcul |

## Où il se trouve

Troisième outil d'« Outils », après l'Optimizer et le Speed tuning : barre
latérale, panneau « Outils » du téléphone, recherche, et une pastille sur
l'accueil. Il s'ouvre **sans compte importé** : on y choisit deux monstres du
bestiaire et on saisit leurs stats ; un compte y ajoute ses builds
([../outils/README.md](../outils/README.md)).

## Deux formats

| | Téléphone (sous `lg`) | Ordinateur |
| --- | --- | --- |
| Fiches | une à la fois, par trois onglets : Attaquant, Défenseur, Résultat | côte à côte |
| Résultat | un résumé de deux lignes (`ResumeResultat`) reste sous les onglets pendant qu'on règle une fiche ; l'onglet « Résultat » montre tout (`ResultatCoup`) | l'essentiel reste en tête de page (`BandeResultat`) ; son détail, juste dessous, défile avec les fiches (`DetailResultat`) |

Sous `2xl`, chaque fiche de l'ordinateur a la largeur d'un téléphone : ses
tableaux et la carte du sort prennent leur forme étroite (`SOUS_2XL`,
[useMediaQuery.ts](../../../src/hooks/useMediaQuery.ts)).

Le contenu du combat (normal ou guilde), en tête de page, vaut pour les deux
monstres : il fixe leurs compétences d'invocateur.

### Rien ne bouge sous le doigt

Un réglage qui change le résultat ne déplace pas ce qu'on vient de toucher :
tout ce qui est placé au-dessus d'un contrôle garde sa hauteur, quel que soit
le calcul.

- **Le résumé, la bande et le détail** : chaque ligne a sa place, tenue par un
  tiret tant que rien n'est calculé. Dans le résumé du téléphone, la ligne
  d'un coup critique absent a la hauteur d'une ligne qui porte son verdict.
- **Une ligne du détail tient sur une ligne** : sa valeur ne se replie pas
  (« de 0 % à 30 % », « 3, dont 1 annulé »), c'est le libellé qui cède, par
  des points de suspension, son texte entier en infobulle.
- **Les remarques, à l'ordinateur**, occupent cinq lignes, ni plus ni moins :
  les fiches sont dessous. Au-delà, le bloc défile sans grandir, et les
  avertissements, écrits les premiers, restent en vue. Au téléphone, rien ne
  se règle sous le résultat : trois lignes sont réservées et le bloc grandit.
- **La provenance de la fiche** réserve la place du plus long de ses trois
  textes : passer de « Sans équipement » à « Saisie à la main » ne renvoie
  rien à la ligne.
- **Le tableau des stats** a des colonnes de largeur fixe : un total qui passe
  à six chiffres, ou la part du lead qu'on vient de choisir, ne déplace pas le
  champ où l'on tape. Le choix du lead tient ses quatre places d'avance
  (`LeaderSkillPicker`), comme dans l'Optimizer.

Seul un navigateur mesure une position : la page est touchée contrôle par
contrôle dans
[tests/rendu/calculateur-stabilite.test.ts](../../../tests/rendu/calculateur-stabilite.test.ts),
et le tableau des stats est mesuré pendant qu'on y tape et qu'on y choisit un
lead dans
[tests/rendu/tableau-stats.test.ts](../../../tests/rendu/tableau-stats.test.ts).

## La fiche d'un monstre

De haut en bas, pour l'attaquant comme pour le défenseur :

1. **Le monstre** : sa recherche (`MonsterPicker`), puis « Importer un build »
   et « Équipement connu ». Les deux boutons et la provenance de la fiche
   (saisie à la main, build importé, sans équipement) gardent leur place d'un
   monstre à l'autre, et d'une provenance à l'autre.
2. **Stats** : le **lead** d'abord, choisi comme dans la fenêtre « Dégâts
   réels » de l'Optimizer (`LeaderSkillPicker`, réduit aux leads que le calcul
   lit), puis le tableau de cette même fenêtre (`TableauStatsEnParties`) :
   Base, Runes, Lead, Invoc., Total. La base se lit ; la colonne « Runes » est
   le « + » de la fiche du jeu, seul champ de la ligne ; Tx crit et Dgts crit
   de l'attaquant se saisissent en total, dans un champ à cheval sur Base et
   Runes. Le total est la stat au début du combat, celle que le calcul lit
   ([feat-fiches.md](feat-fiches.md#ce-que-la-fiche-saisit)). Quand la fiche
   est étroite (au téléphone, ou deux fiches côte à côte dans une fenêtre
   d'environ 1 150 px ou moins), les colonnes Lead et Invoc. se retirent : le
   tableau mesure sa propre largeur (requête de conteneur, 400 px), et la
   phrase placée dessous dit ce que le total compte. Sous `2xl`, les champs
   perdent leurs boutons − et + au profit des nombres.
3. **Sets portés** : les sets d'aura, et les sets Shield du défenseur.
4. **Lignes d'artéfact** (`ArtifactLinesEditor`, usage « saisie ») et
   **relique** : seules celles que le calcul lit pour ce rôle. La relique se
   règle par sa propriété unique, puis par son niveau (+0, +3, +6, +9, +12,
   +15) : la phrase du jeu se relit dessous, à place réservée, avec la mention
   « Tranche supposée » aux niveaux dont la tranche n'a jamais été relevée.
5. **Ce que son équipe lui apporte** : la carte « État de mon monstre » de
   l'Optimizer (`EtatMonstre`, sous son propre titre), sans son choix du lead
   (`sansLead`), monté au-dessus des stats : buffs et sets d'aura des alliés.
6. **Le coup** (attaquant) : la carte « Dégâts réels » de l'Optimizer
   (`DamageSetupCard`), sans son bloc « Adversaire » (`adversaireFourni` : la
   fiche du défenseur le remplace) ni son mode de critique
   (`sansModeCritique` : les deux coups sont calculés).
   **L'état du défenseur** (défenseur) : voir plus bas.

**Remplir une fiche par un build.** Choisir un monstre pose sa fiche sans
équipement ; si l'app lui connaît un équipement (Box, decks du jeu, Mes
équipes), le choix s'ouvre aussitôt, par le composant de Mes équipes
(`ChoixEquipement`). « Équipement connu » le rouvre. « Importer un build »
ouvre la fenêtre d'import commune
([feat-fenetre-import.md](../transverse/feat-fenetre-import.md)) sur Mes
équipes et les decks du jeu, limitée à un monstre. Sans compte, les deux
boutons restent visibles, désactivés, avec la raison en infobulle.

## L'état du défenseur

- **PV restants** et **passifs verrouillés** : l'interrupteur porte le nom de
  l'effet du jeu (Oubli).
- **Boucliers** : les alliés qui portent des sets Shield (un monstre, un nombre
  de sets, l'apport en points), et un autre bouclier en points.
- **Réductions de dégâts** : chaque passif de la fiche du défenseur, avec sa
  règle dite en une phrase et ce qu'il devient **sur ce sort** ; puis l'allié
  qui réduit les dégâts, choisi dans une liste, et le buff Renvoi de dégâts,
  nommé par le lexique du jeu.
- **Stats acquises en combat** : le bloc de la carte « Dégâts réels »
  (`StatsCombatSaisie`). L'interrupteur d'un état que le passif partage avec
  une condition de dégâts (« Berserk déjà actif » de Surtr, d'Aegir…) n'a, sur
  un défenseur, que ce bloc pour le poser : il écrit dans le champ que le
  calcul lit (`majInterrupteurDEtat` et `interrupteurDEtatActif`, damage.ts).

Tant que la fiche de compétences du défenseur se charge, le bloc des
réductions dit « Chargement des compétences… ». Si elle n'existe pas (monstre
perso, fiche indisponible), il dit que ses compétences sont indisponibles et
qu'aucun de ses passifs n'est compté, jamais qu'il n'en porte aucun.

Ce qu'un passif devient sur le sort se lit sur les coups reçus, coup normal et
coup critique confondus :

| État | Quand | Dit |
| --- | --- | --- |
| `compte` | au moins un coup l'a reçu | « compte pour ce sort : −35 % », ou la fourchette d'un coup à l'autre |
| `sansEffet` | sa condition n'est remplie pour aucun coup, ou une réduction plus forte passe devant lui | « sans effet sur ce sort » |
| `ignore` | le coup mortel annulé (Garo), quand tous les coups du sort ignorent les effets de survie ; tout passif du défenseur et celui de son allié, sous une attaque qui n'active pas les passifs des ennemis (Jaara) | « ignoré par ce sort » |
| `coupe` | les passifs du défenseur sont verrouillés | « verrouillé » |

Une protection compte quand un coup a buté sur son plafond, quand un coup a
été annulé, pour un coup critique réduit quand le sort peut être critique, et
pour un coup critique interdit (Kinki, Ciri, Rigna) quand c'est ce passif qui
retire au sort son coup critique : elle dit alors « retire à ce sort son coup
critique », et « sans effet sur ce sort » sous un sort qui n'en avait pas. Un
passif qui augmente les dégâts que reçoit le défenseur (Darion au second
éveil, Sonora) a sa ligne, « +15 % de dégâts reçus », et compte pour tout
sort tant que ses passifs ne sont pas verrouillés. Une réduction hors du
calcul est signalée « non compté », avec sa raison : un passif dont le jeu
n'écrit pas l'échelle (Trevor, Stark…) le dit ainsi, un passif qui peut poser
un bouclier renvoie au champ « Autre bouclier », une hausse de DEF ou de PV
max que le calcul ne lit pas est dite telle. La ligne de l'allié garde sa
place sous le sélecteur : le choisir ne pousse rien.

## Le résultat

- **Qui frappe qui**, avec quel sort ; ou ce qui manque pour calculer (un
  monstre, un sort que le calcul sait lire, les compétences en cours de
  chargement).
- **Pour chaque coup**, normal et critique : le verdict (`tue`, `incertain`,
  `survit`, dit par un mot, une icône et une teinte), les dégâts, leur part des
  PV max, la fourchette de la variance. Un sort qui ne peut pas être critique
  le dit à la place du coup critique ; quand c'est un passif du défenseur qui
  l'interdit, l'écran dit « Critique interdit par le défenseur. ».
- **Le détail de chaque coup** : les coups du sort (« 3, dont 1 annulé »), la
  réduction du passif du premier coup au dernier, la part absorbée par le
  bouclier, les PV perdus, les PV restants.
- **Le défenseur au combat** : ses PV, sa DEF, le bouclier posé sur lui.
- **Ce qu'il oppose** au premier coup, part par part (`partsOpposees`) : la
  réduction d'un allié porte le nom de l'allié ; un passif qui augmente les
  dégâts reçus vient en dernier, sous son nom, avec un « + ». Le buff Renvoi
  de dégâts n'y paraît pas face à un sort qui l'ignore.
- **Les remarques**, les avertissements d'abord : les compétences du
  défenseur indisponibles (aucun de ses passifs n'est alors compté) ; une
  survie à un coup mortel que le calcul ne lit pas, signalée dès qu'un coup
  peut tuer (`survieAuCoupMortel`), sauf quand le coup qui tue ignore les
  effets de survie ou que les passifs du défenseur sont verrouillés ;
  l'invincibilité qu'un passif donne au défenseur au milieu du sort (Halphas),
  signalée quand un sort à plusieurs coups peut le tuer, sauf s'il ignore les
  effets de réduction. Les précisions ensuite : coup normal et coup critique
  de mêmes dégâts ; un sort qui ignore les effets de réduction, avec ce qu'il
  passe (les boucliers et le buff Renvoi de dégâts, nommé par le lexique) et
  ce qui compte encore ; une attaque qui n'active pas les passifs des ennemis
  (`verrouDesPassifs`) ; un sort dont un coup ignore les effets de survie, en
  nommant les passifs du défenseur qu'il passe (`survieIgnoree`).

Sur la fiche de l'attaquant, la carte « Dégâts réels » garde son étiquette
« Calcul partiel » : un sort dont le total omet une part connue du jeu le dit
ici comme dans l'Optimizer (les deux sorts de Byungchul, dont le bonus de
dégâts selon ses PV perdus n'est pas compté).

## Textes

Tout vient du dictionnaire (`calculateur`, dans `fr.ts` et `en.ts`). Les noms
du jeu viennent du lexique : sets (`nomSet`), effets Oubli et Renvoi de dégâts
(`nomEffet`), stats, éléments, ligne d'artéfact « Dgts CRIT reçus ». Les noms
des passifs sont ceux de la donnée, sans le suffixe « (Passive) ».

## Vérification

- [tests/calculateur-affichage.test.ts](../../../tests/calculateur-affichage.test.ts) :
  les parts, les états et les phrases, dans les deux langues.
- [tests/rendu/calculateur-degats.test.tsx](../../../tests/rendu/calculateur-degats.test.tsx) :
  l'état du défenseur, le résultat et la page, rendus depuis de vrais calculs
  sur le corpus, aux deux formats et dans les deux langues.
- [tests/rendu/calculateur-stabilite.test.ts](../../../tests/rendu/calculateur-stabilite.test.ts) :
  la page montée dans un navigateur sur trois duels, à 430 px et dans une
  fenêtre d'ordinateur de 1 100 px ; chaque contrôle des deux fiches est
  touché, et aucun n'a bougé après le clic.
- [tests/rendu/tableau-stats.test.ts](../../../tests/rendu/tableau-stats.test.ts) :
  le tableau des stats des deux fiches, mesuré au téléphone et dans trois
  fenêtres d'ordinateur (ses trois formes) : chaque nom de colonne est centré
  sur son champ ou son nombre, et ni les champs ni le menu du lead ne bougent
  quand on tape 99 999 de PV puis qu'on choisit chaque lead.
- Le banc d'affichage (`node tests/banc/run.mjs --ecrans calculateur-degats`) :
  la page vide, le choix d'équipement, un affrontement, un allié qui réduit
  les dégâts sous le buff Renvoi de dégâts, un sort qui ignore les effets de
  réduction sur un défenseur dont le passif augmente les dégâts reçus, la
  fenêtre d'import, le résultat.
