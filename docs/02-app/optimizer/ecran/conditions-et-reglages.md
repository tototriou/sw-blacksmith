# Conditions, inventaire et réglages avancés

Ce document décrit les conditions, l'inventaire et les réglages avancés.

7. **Conditions** — les 8 stats (PV, ATQ, DEF, VIT, Tx critiq., Dgts critiq., RES,
   Précision), nommées comme dans le jeu. Chaque stat porte **deux champs, minimum et maximum**, tous
   deux facultatifs — champ vide = pas de contrainte. Sous « Précision », une
   rangée « Précision par sort » de trois pastilles (S1, S2, S3) porte le minimum de
   Précision sur les sorts cochés, ligne de précision de l'artéfact de type
   comprise : [../feat-precision-par-sort.md](../feat-precision-par-sort.md).
   Au téléphone, en bas
   de « Critères de recherche », sous le set et les principales ; au bureau,
   une section « Conditions » de 302 px de « Critères », sous le set, au-dessus
   des principales et d'« État de mon monstre » (`ConditionsBureau`). La
   colonne des libellés y prend la largeur du plus long d'entre eux et les
   colonnes s'écartent de 12 px. ⚠️ **« Min » et « Max » y sont des
   en-têtes de colonne posés une fois**, comme au téléphone : collés à
   chaque champ, ils faisaient déborder la grille des 302 px de la section.
   Les champs gardent leur largeur, et la grille est centrée dans la
   section (décision de l'utilisateur). « Artéfacts et relique » est une carte à
   part (voir artefacts.md § Place de la carte à l'écran).
   - **Interrupteur « Stats de base exclues »**, activé par défaut : n'affecte
     que PV, ATQ, DEF et VIT — ces 4 stats ont une base qui grandit avec le
     niveau/l'éveil ; activé, le champ porte sur ce que l'**équipement**
     (runes et artéfacts) doit apporter au-dessus de la base nue. Désactivé,
     il porte sur le total. Taux Crit/Dmg Crit/RES/Précision restent
     TOUJOURS en total, quel que soit ce réglage — elles partent d'une petite
     valeur d'éveil fixe plutôt que d'une base qui grandit ; leur champ
     **évolue selon la valeur d'éveil du monstre** (repère affiché en
     `placeholder`), pas selon ce réglage. « Bonus apporté par
     l'équipement » se lit comme en jeu : un monstre sans la moindre rune
     mais avec deux artéfacts ATQ +100 affiche déjà +200 de bonus ATQ, pas 0.
   - ⚠️ **La valeur stockée ne change jamais de nature** : c'est une lecture
     dérivée (`total − base`, `base` = la base NUE du monstre, jamais les
     artéfacts) recalculée à l'affichage, pas une conversion appliquée une
     fois puis oubliée. Désactiver l'interrupteur change donc immédiatement
     les 4 champs concernés (sans perte), et **saisir** une valeur pendant
     qu'il est activé l'enregistre convertie en total (`base + valeur
     saisie`) — la valeur saisie représente le bonus **équipement complet**
     (runes et artéfacts additionnés), pas les runes seules : soustraire
     aussi les artéfacts aurait mélangé deux référentiels (`base` reste la
     base nue dans la conversion, seul le PLANCHER ci-dessous change selon
     les artéfacts comptés). Sans monstre sélectionné, la base vaut 0 : les
     deux lectures coïncident.
   - ⚠️ **Aucun champ ne descend sous ce qui est garanti sans la moindre
     rune** — le plancher, pas la valeur de conversion ci-dessus. La
     contribution d'artéfact se calcule séparément par emplacement :
     l'artéfact réellement porté si le choix est « Comme
     équipé », la principale imposée si elle est choisie, et zéro si le
     choix est « Libre ». Pour la relique, seule une pièce réellement portée
     avec le choix « Comme équipée » garantit sa principale en
     PV %, ATQ % ou DEF % : `ceil(base × valeur / 100)`, comme dans
     `computeStats`. Une principale forcée, « Libre » ou l'absence de relique
     garantit zéro. La contribution de relique ne modifie jamais Taux Crit,
     Dmg Crit, RES ou Précision. L'optimisation coupée conserve les deux
     artéfacts portés. En lecture Total, le plancher ajoute ces contributions
     à la base nue ; en lecture « bonus », il garde seulement ces
     contributions. Les choix « Libre » ne garantissent donc aucun bonus
     d'artéfact ni de relique, même si une paire représentative en montre.
     « Stats de base
     exclues » ne s'applique qu'à PV/ATQ/DEF/VIT : Taux Crit, Dmg Crit, RES
     et Précision restent toujours des totaux. Affiché en `placeholder`
     tant que rien n'est saisi.
   - **La condition de VIT porte sur la VIT de la fiche** : base, runes et
     bonus de set, Swift compris, comme `computeStats` la calcule ; ni lead,
     ni compétence d'invocateur, ni buff de vitesse, ni amplification
     d'artéfact. Ne pas y proposer une « vitesse finale » visée, buff et
     amplification compris, parce que l'ordre des tours se joue tick par
     tick sur la vitesse de combat, sans buff : viser une vitesse finale ne
     garantit aucun speed tune. Les deux fonctions de conversion qui
     restent, sans appelant à l'écran, sont décrites dans
     [03-developpeur/optimizer/moteur/optimiseur-artefacts.md](../../../03-developpeur/optimizer/moteur/optimiseur-artefacts.md).
     Une vitesse de **combat** se vise par le tick ou l'ordre de tour de la carte du
     monstre, qui tiennent alors la VIT minimum à la place du champ
     ([../feat-ordre-et-tick.md](../feat-ordre-et-tick.md)).

## Grille des conditions

   - **Grille en `w-fit`**, un seul triplet (libellé/Min/Max) par rangée,
     même au-delà de `2xl` — **jamais DEUX stats par rangée** : le triplet
     Min/Max reste la lecture
     attendue, pas un doublement de densité. Cause du `w-fit` : un conteneur
     `grid` en BLOC prend toute la largeur de son parent, et des colonnes
     `auto` (Min/Max) sans aucune piste en `fr` **se partagent l'espace libre
     restant** — la phase « maximize tracks » de CSS Grid, pas un bug.
   - **Largeur des champs alignée pixel pour pixel** entre les 8 stats, via
     `NumberField`, prop `boxWidth` (`w-24` sur les 16 champs de la grille) :
     la largeur **totale** du contrôle (boutons + champ + suffixe compris)
     est fixée d'avance, et c'est le champ texte lui-même qui devient
     flexible (`flex-1`) pour absorber la différence quand un suffixe `%`
     est présent. ⚠️ Réduire seulement la largeur du champ texte ne suffit
     **pas** : le suffixe prend de la place
     EN PLUS dans le contrôle, donc à largeur de texte égale un champ avec
     `%` reste toujours plus large qu'un champ sans — seule une largeur
     totale fixée en amont garantit l'alignement.
   - Taux Crit, RES et Précision sont plafonnés à 100 % **sur la saisie**
     seulement — la recherche elle-même ne doit surtout pas exclure un build
     dont la somme brute dépasse 100 % (une marge de sécurité contre la
     précision/résistance adverse reste un résultat légitime).
   - ⚠️ **Un maximum saisi SOUS le minimum retombe au défaut de la case** :
     la condition serait insatisfaisable par construction,
     et la recherche renverrait « 0 build » sans que rien ne dise pourquoi.
     - À la **sortie du champ**, jamais à la frappe : on ne saurait pas
       distinguer un « 5 » définitif d'un « 50 » en cours d'écriture. C'est le
       même piège que celui que `NumberField` documente déjà pour le bornage par
       `min` — d'où un axe `onBlur` ajouté au composant, réservé aux règles qui
       lient DEUX champs (borner celui-ci reste le travail de `min`/`max`).
     - Le champ est **effacé**, pas remonté à la valeur du minimum : il retrouve
       ainsi son placeholder, donc son défaut (le plafond pour une stat bornée à
       100, « aucun maximum » sinon). Le corriger en « max = min » poserait une
       contrainte que personne n'a demandée, et qui ne laisse passer qu'une
       seule valeur.
   - Le modèle des auras accepte les auras des **autres** monstres de
     l'équipe dans `DamageSetup.setsAuraExternes`, 15 sets au plus (voir
     [effets d'équipe](../../degats-reels/)) ; une
     recette portant l'ancien total d'équipe `setsAura` non vide est refusée.
     Les activations propres des runes de chaque build s'y ajoutent dans le
     combat et le score (dégâts, PV effectifs, exclusives de relique, choix
     des artéfacts et de la relique, tri et comparaison).
     `compterAurasResPre`, activé par défaut, ajoute les points d'aura RES
     et PRE aux **minimums et maximums** : part externe et activations
     Tolerance/Accuracy propres du build, testées sur leur valeur réelle par
     les contrôles exacts (filtre final de l'appariement, filtres de paire et
     de relique) ; désactivé, aucune aura n'y compte, et il ne change pas les
     dégâts ni les PV effectifs. Les élagages sûrs de la recherche en
     tiennent compte : potentiel favorable pour un minimum,
     seul l'inévitable pour un maximum, sans jamais écarter un build valide ;
     le pré-filtrage et la rétention restent heuristiques et ne valorisent
     pas l'aura propre. Les auras PV/ATQ/DEF ne comptent dans aucune
     condition. Les auras externes se saisissent dans « État de mon
     monstre » au téléphone, dans la carte « Sets d'aura des autres
     monstres » de l'onglet « Options » au bureau (voir
     etat-de-mon-monstre.md § Sets d'aura des autres monstres) ;
     `compterAurasResPre` se règle dans
     « Réglages avancés » (point 9 ci-dessous).
   - **« Réinitialiser les conditions »**, en bas à droite de la grille, vide
     en un clic les 16 champs (les 8 minimums et les 8 maximums) et décoche
     les sorts de la précision par sort, sans
     toucher à « Stats de base exclues » ni aux autres réglages de l'écran
     (set, statistique principale, objectif…) — seules les VALEURS saisies
     sont concernées.

## Inventaire

8. **« Exclure les runes déjà utilisées »** — interrupteur, **désactivé par
   défaut** : la recherche porte alors sur tout l'inventaire. Il vit dans
   « Exclusion de runes » (voir ../feat-exclusion.md § Exclusion des runes déjà portées ailleurs).

## Réglages avancés

9. **« Réglages avancés »**. ⚠️ **Au bureau, en ligne** dans la colonne
   repliable « Aura, exclusion, avancés », section de 302 px de son panneau,
   **sans titre** (ni icône ni en-tête : le téléphone garde le sien dans le
   panneau « Options »), après « Exclusion de runes », sur une seule colonne : pré-filtrage, puis
   les interrupteurs (voir
   README.md § Réglages avancés et exclusion de runes). La section n'a ni
   hauteur fixe ni place réservée : elle suit son contenu. **« Profondeur de
   recherche »** — le pré-filtrage par emplacement du moteur, nommé par ce
   qu'il change pour le joueur (décision de l'utilisateur) —, en
   **presets** plutôt qu'un curseur libre — Bas / Moyen
   (défaut) / Haut / Extrême, du plus rapide au plus large (et donc plus
   lent, mais capable de retrouver un build sur un très gros compte),
   **séparés par un liseré vertical** (même patron que `Segmented.tsx`,
   PC et mobile). **Les préréglages sont emboîtés** : une recherche
   complète à un préréglage trouve au moins les builds valides de chaque
   préréglage plus à gauche (Moyen ceux de Bas, Haut ceux de Moyen et de
   Bas…), le moteur ajoutant à sa rétention celle des préréglages plus
   étroits
   ([elagages.md § Préréglages emboîtés](../../../03-developpeur/optimizer/moteur/elagages.md#préréglages-emboîtés)) ;
   arrêtée par le filet de temps, ou au-delà du plafond de builds (où elle
   ne garde que les meilleurs selon l'objectif), elle peut rendre d'autres
   builds. **« Exhaustif »**, cinquième cran après Extrême,
   **dans l'application de bureau seulement** (`profondeursOffertes`, aux deux
   formats de sa fenêtre), part d'Extrême, dont les résultats restent à
   l'écran, puis lance directement le palier le plus large, qui vise une
   recherche sans élimination heuristique ; coupé, il cède la place à
   Extrême, Extrême coupé garde ses builds, et un palier qui dépasse le
   plafond de builds clôt la série avec ses meilleurs ;
   sur le site, une valeur « Exhaustif » reçue se montre et cherche en Moyen
   ([feat-profondeur-exhaustive.md](../feat-profondeur-exhaustive.md)).
   ⚠️ **Au doigt, dans le panneau « Options »** (bouton de la barre de nav,
   voir App.tsx/`pageAPanneau` — même patron que la Liste et l'Optimisation
   de runes de « Mon compte », voir RunesOptim.tsx), **sous** « Exclusion de
   runes » — **jamais replié** dans ce panneau : ouvrir le panneau EST déjà
   le geste « je veux voir les options ». Chaque groupe dans son propre
   cadre, deux unités visuelles distinctes plutôt qu'un simple trait entre
   deux blocs de texte. ⚠️ **« Pool de runes = X » s'affiche à droite des
   presets**, dans le panneau SEULEMENT (pas la colonne du bureau, où
   l'estimation détaillée du point 10 est visible en tête du bloc
   « Objectif et Rechercher », sans qu'un panneau ne la masque) — sans ce rappel local, aucun moyen de
   voir l'effet du preset qu'on vient de toucher sans d'abord fermer le
   panneau. **Passe sous les presets si la largeur manque** (le message
   est assez long pour ne pas toujours tenir à côté sur un téléphone
   étroit) — adaptatif, jamais coupé ni superposé. Pour le moteur, un
   préréglage ne change que `slotFilterCap` (et ce qui en dérive :
   `bucketCap` et les préréglages plus étroits emboîtés). Sous ce réglage :
   - **Trois lignes de simulation**, désactivées par défaut, en tête des
     interrupteurs (rendues sans condition : rien au-dessus ne les
     décale), portées par un seul objet (`SimulationRunes`,
     [runesMaxees.ts](src/lib/runesMaxees.ts)). Activées, la recherche
     porte sur une copie MAXÉE du pool (`poolDeRecherche`, même
     producteur pour l'écran et le CLI) :
     - **« Simuler +15 »** : la principale d'une rune 6★, antique
       comprise, prend sa valeur à +15 (`MAINSTAT_MAX`) et son niveau
       passe à 15. Une rune de moins de 6★ garde sa principale et son
       niveau : l'app n'a pas de table de principale par étoile ;
     - **« Simuler max meules/gemmes »** (runes normales seulement) et
       **« Simuler max meules/gemmes antiques »** (runes antiques
       seulement), chacune avec son **grade**, « Héro » ou « Légend »
       (`Segmented` à deux crans, Légend par défaut, entre le libellé et
       le « ? », aux deux formats). TOUTE ligne meulable (PV, ATQ, DEF en
       plat ou en %, VIT), meulée ou non, gemmée comprise, prend la meule
       maximale de sa stat à ce grade, et une ligne déjà gemmée la base de
       gemme maximale à ce grade — tables antiques pour une rune antique,
       celles du potentiel de Mon compte → Runes → Optimisation
       (`meuleMax`, `gemmeMax`, runeOptim.ts). Exemple de la demande, en
       Légend : VIT gemmée 7 meulée +3 → 10 +5 ; une PV % jamais meulée
       prend +10. ⚠️ **Rien ne descend** (`Math.max`) : en Héro, une meule
       ou une gemme légendaire déjà posée reste telle quelle. ⚠️ Toujours
       meuler au max (décision de l'utilisateur), mais **ne PAS** gemmer
       une ligne qui ne l'est pas ni changer la stat d'une gemme : choisir
       la gemme serait le travail du plan d'optimisation, pas de ce
       réglage. ⚠️ **Le grade reste visible et modifiable interrupteur
       éteint** : le masquer ferait bouger la ligne sous le clic, le
       griser empêcherait de préparer son choix. Le libellé, seul à céder
       de la place, passe à la ligne.

     ⚠️ Les sous-propriétés d'une rune pas encore à +12 ne sont pas
     devinées (les améliorations tombent au hasard). La copie garde
     l'identifiant de la rune (réservation, verrous, exclusion la
     désignent comme la vraie) et porte `avantSimulation`, les valeurs
     réelles, que le détail de rune des résultats colore (resultats.md §
     Résultats). Le pool simulé alimente aussi l'estimation, les
     diagnostics avant recherche et les bornes du speed tune.
     **Photographié au clic « Rechercher »** dans le pool du contexte :
     basculer une ligne ou changer un grade ne change pas un résultat
     affiché. L'empreinte de ce qui est simulé (`empreinteSimulation`)
     entre dans la signature du cache de résolution (`signatureArtefacts`,
     `runesMaxees`) : les runes simulées gardent les identifiants qui en
     sont les clés ; un grade choisi sur une ligne éteinte n'y entre pas.
     Fait partie de la recette (champ optionnel `simulationRunes`) et de
     la session ; l'ancien interrupteur unique « Simuler +15 et max
     meules/gemmes » (`simulerRunesMaxees`) s'y relit comme les trois
     lignes activées, en Légend.
   - **« Interdire les broken sets »**, désactivé par défaut, sous les
     trois lignes de simulation et rendu sans condition : activé, chacune
     des six runes appartient à un set complet. Swift + Will est autorisé,
     Swift avec deux runes isolées ne l'est pas ; Will + Shield + Revenge
     est autorisé, Will + Shield avec deux runes isolées ne l'est pas.
     Quatre Will comptent pour deux sets complets ; six Swift sont refusés
     (deux pièces en trop) ; une Intangible est acceptée quand elle
     complète un set. La règle vaut aussi sans set demandé (4+2 ou 2+2+2).
     Quand les sets demandés prennent les six emplacements (4 + 2,
     2 + 2 + 2), tout build valide est déjà sans broken : le réglage s'y
     éteint en silence et la recherche reste celle d'avant, à l'identique
     (décision de l'utilisateur).
     Son aide donne ces exemples et prévient que la recherche peut être un
     peu plus lente. Lu au clic sur « Rechercher » (`avecInterdictionBroken`,
     au même étage que les auras : l'estimation et les diagnostics voient la
     même exigence) ; réglage global (`criteresOptimizer.ts`), gardé par
     `resetSearch`, dans la session et dans la recette (champ optionnel
     `interdireBroken`, voir lancer-la-recherche.md § Lancer la recherche).
     Le moteur :
     [elagages.md § Interdire les broken sets](../../../03-developpeur/optimizer/moteur/elagages.md#interdire-les-broken-sets).
   - **« Plafonner l'efficience »**, désactivé par défaut, sous « Interdire
     les broken sets » (demande de l'utilisateur) : activé, la mesure d'un
     build (Efficience comme Score SW) ne compte plus ce que Taux Crit et RES
     apportent au-delà de 100 %, ni la Précision au-delà de 85 % (tout
     monstre garde au moins 15 % de chance de résister). Le total jugé est
     celui de la fiche (base, runes, sets) **plus le lead** choisi dans « État
     de mon monstre » : un lead de 41 % de Précision laisse 44 points utiles
     au build (règle de l'utilisateur). Les auras Tolerance et Accuracy
     comptent aussi, comme pour les conditions RES/PRÉ et sous le même
     interrupteur « Compter les effets d'auras Tolerance et Précision dans
     les conditions » : 10 points par activation,
     celles d'« État de mon monstre » et celles des propres sets du build
     (règle de l'utilisateur). Aucune autre aura, aucune compétence
     d'invocateur. Les points en trop sont retirés au barème d'une sous-stat
     (TC /30, RES et PRÉ /40), jamais plus que ce que les six runes donnent à
     la stat dans la mesure : 120 % de Taux Crit retirent ≈ 4 points
     d'efficience moyenne par rune. La recherche classe et garde les builds
     sur cette mesure, au-delà du plafond de résultats compris ; cartes,
     tableau, bornes et tri l'affichent. Le réglage est figé avec la
     recherche lancée (`SearchParams.plafondEfficience`, produit par
     `plafondEfficienceDe`, efficiencePlafonnee.ts) : le changer demande une
     nouvelle recherche, et un build épinglé garde celui de sa recherche.
     Réglage global (`criteresOptimizer.ts`), gardé par `resetSearch`, dans
     la session et dans la recette (champ optionnel `plafonnerEfficience`,
     voir lancer-la-recherche.md § Lancer la recherche).
     Son aide donne les seuils, la raison des 85 %, le rôle du lead et des
     auras, et le barème.
   - ⚠️ **Pas de « Rechercher jusqu'à épuisement complet »** : le réglage,
     qui retirait le filet de temps de 10 minutes, est retiré (décision de
     l'utilisateur, 2026-11-23). Mesuré sur un compte réel au préréglage
     Extrême, en séquentiel, le cas le plus lourd trouvé (49 milliards de
     paires) s'achève en 30 s. Haut et Extrême n'activent plus rien
     d'autre que leur préréglage. Une recette ou une session qui porte
     encore `exhaustiveSearch` se lit sans erreur, le champ ignoré.
   - **« Diagnostic approfondi sur 0 résultat »**, décoché par défaut (plus
     coûteux qu'un diagnostic simple, voir resultats.md § Diagnostic sur 0 résultat).
   - ⚠️ **Aucun contrôle de pondération adaptative des stats** aux deux
     formats : `adaptiveTrancheWeighting` est retiré des paramètres, de
     l'état et des recettes exportées. Une recette ou une session qui le
     porte à vrai ou faux se lit sans erreur ni avertissement, le champ
     ignoré par son lecteur commun. Chaque stat garde la même part de la
     rétention
     ([retention-a-parts-egales.md](../../../04-decisions/adr/retention-a-parts-egales.md)).
   - **« Vérifier toutes les combinaisons trouvées »**, décoché par défaut :
     la file de résolution vérifie tous les
     builds trouvés au lieu de s'arrêter à 100 combinaisons confirmées (300
     en mode relique « recherche », voir
     ../../../03-developpeur/optimizer/moteur/artefacts.md § Quand ce choix a lieu) — le
     compte des confirmées devient complet, au prix de plusieurs minutes
     possibles ; son aide le dit. ⚠️ **Photographié au clic « Rechercher »**,
     comme les autres réglages : il ne change pas la recherche de runes,
     seulement jusqu'où la file vérifie, mais le changer après une recherche
     prépare la prochaine, sans lancer aucune vérification sur le résultat
     affiché (seul « Rechercher » lance une recherche ou un équipement).
     ⚠️ **Masqué quand l'optimisation d'artéfacts est désactivée** : sans
     file, rien n'est vérifié — une saisie sans effet est pire qu'une
     saisie absente. Fait partie des réglages exportés/importés dans une
     recette, champ optionnel `verifierToutesLesCombinaisons` (absent, il se
     relit désactivé), et le CLI le respecte (voir
     resultats.md § Valeur d'objectif affichée sur les cartes).
   - **« Compter les effets d'auras Tolerance et Précision dans les
     conditions »**, activé par défaut : le contrôle de `compterAurasResPre` (point 7
     ci-dessus) — activé, chaque set Tolerance ou Accuracy, externe ou
     propre au build, ajoute 10 points aux minimums ET aux maximums de RES
     et de Précision ; désactivé, ces deux conditions ignorent les auras,
     sans rien retirer des dégâts ni des PV effectifs. Son aide le dit.
     Il décide aussi si ces auras comptent dans le total que juge
     « Plafonner l'efficience » (ci-dessus), dont l'aide le nomme.
     Lu au clic sur « Rechercher », comme les autres réglages de la
     recherche, et déjà porté par la recette. Son aide nomme où se
     saisissent les auras des autres monstres : « Aura, exclusion, avancés »
     au bureau, « État de mon monstre » au téléphone. ⚠️ **Rendu sans condition**,
     en dernier de la colonne, même sans aucune aura RES/PRE saisie : les
     activations propres d'un build comptent aussi, et un réglage qui
     apparaîtrait avec la saisie d'une autre carte ne se retrouverait pas.
     Contenu commun aux deux formats (`ReglagesAvancesContenu`) : colonne
     « Aura, exclusion, avancés » au bureau, panneau « Options » au doigt.
     Dans le panneau, le libellé passe à la ligne en laissant à son aide
     sa largeur entière : l'enveloppe du bouton ne rétrécit pas sous lui.
     Fermés, ni l'une ni l'autre ne
     montre rien ; « toujours visible » porte sur leur contenu. Ajouter
     Accuracy ou Tolerance aux auras externes, ou le choisir comme set
     recherché, ouvre la surface du format et surligne cet interrupteur 3 s
     (voir
     etat-de-mon-monstre.md § Ouverture guidée vers l'interrupteur des auras RES/PRE).

   ⚠️ **Le seuil de niveau minimum de la relique N'EST PAS ICI** : il vit
   dans le bloc
   « Relique » de la carte « Artéfacts et relique » (« Niveau minimum »,
   voir relique.md § Relique), avec les deux autres réglages relique, pas dans
   « Réglages avancés ».
