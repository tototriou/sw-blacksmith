# Optimizer de donjon — l'écran

Ce que l'écran montre et garde. Code :
[OptimizerDonjonSection.tsx](../../../src/components/outils/donjon/OptimizerDonjonSection.tsx)
(l'écran), [ResultatDonjon.tsx](../../../src/components/outils/donjon/ResultatDonjon.tsx)
(le résultat), [etat.ts](../../../src/lib/donjon/etat.ts) (l'état et son passage
à la recherche), [useOptimizerDonjon.ts](../../../src/hooks/useOptimizerDonjon.ts)
(persistance, chargements, Worker) et
[optimizerDonjon.worker.ts](../../../src/workers/optimizerDonjon.worker.ts).
Vérifié par
[tests/rendu/optimizer-donjon.test.tsx](../../../tests/rendu/optimizer-donjon.test.tsx),
au navigateur par
[tests/rendu/optimizer-donjon-stabilite.test.ts](../../../tests/rendu/optimizer-donjon-stabilite.test.ts)
et, pour l'état, [tests/donjon-recherche.test.ts](../../../tests/donjon-recherche.test.ts)
et [tests/donjon-niveaux.test.ts](../../../tests/donjon-niveaux.test.ts).

## Place dans l'app

Quatrième sous-section d'« Outils », après le Calculateur de dégâts : barre
latérale, panneau du téléphone, palette et page d'accueil la listent
([../outils/](../outils/README.md)). Sans compte importé, l'écran le dit
(« Aucun compte importé ») : l'outil cherche dans les runes, les artéfacts et
les reliques du compte.

`OptimizerDonjonSection` porte les chargements et le Worker ;
`OptimizerDonjonVue` est l'écran sans eux, à qui tout est donné, ce qui le
rend vérifiable par un rendu.

## Les cartes de l'écran

Dans l'ordre, sur une colonne au téléphone ; à l'ordinateur, « Équipe » et
« Donjon » se partagent la largeur, comme les vagues du scénario.

- **« Équipe »** : cinq places dans l'ordre de jeu voulu, le premier étant le
  leader. Un monstre se choisit dans la box équipée ; deux exemplaires se
  distinguent par leur vitesse. L'ordre se change par un bouton par place,
  « Échanger les places 2 et 3 », qui l'échange avec la suivante. Chaque place
  a ses réglages, repliés par défaut : ses conditions (`ConditionsDuMembre` :
  « Sets imposés », puis un minimum et un maximum par stat de la fiche, en
  totaux comme dans l'Optimizer), puis le « Niveau des sorts »
  (`NiveauxDuMembre`) : une liste par sort que le jeu améliore, au maximum
  d'office, et à sa suite la recharge du sort à ce niveau et les améliorations
  qu'il n'a plus ([feat-combat.md](feat-combat.md#le-niveau-des-sorts)). Le
  titre du repli compte ce qui est posé, conditions et sorts baissés
  (« Réglages (3) »).
- **« Donjon »** : le choix du donjon, puis ses vagues, chaque ennemi avec son
  portrait, ses PV, sa vitesse et son rôle (« Mini-boss », « Boss »).
- **« Scénario »** : le mode (« Scénario figé » ou « Aléatoire ») avec ce qu'il
  compte, puis une carte par vague : l'échéance (« Vague finie au plus tard »),
  les tours d'ennemis tolérés, la « Cible de l'équipe », et les tours imposés,
  repliés par défaut (un sort, une cible, « Effets posés » en scénario figé).
- **« Recherche »** : « Chercher aussi les artéfacts et la relique »,
  « Essayer des sets Fight si un objectif échoue », « Ne pas prendre les runes
  des monstres hors de l'équipe », le temps de recherche par monstre (5, 10 ou
  20 s), puis les actions « Chercher les builds » et « Simuler l'équipement
  porté ». « Arrêter » paraît à leur suite pendant une recherche ; la ligne
  d'état garde sa hauteur, pour que lancer une recherche ne déplace pas les
  boutons.
- **« Résultat »** : voir ci-dessous.
- **« Ce que le calcul ne fait pas »** : les limites de l'outil
  ([README.md](README.md#limites)).

### Rien ne bouge sous le doigt

Un geste ne déplace pas ce qu'on vient de toucher : ce qu'il change est sous
le contrôle touché, jamais au-dessus.

- **L'ordre de jeu** : une place n'a qu'un bouton, qui l'échange avec la
  SUIVANTE. ⚠️ Ne pas ajouter de bouton « plus tôt » : il changerait la place
  du dessus, dont la hauteur varie (vide, pleine, conditions dépliées), et
  partirait avec sa propre place. La dernière place garde la largeur du
  bouton, pour que les cinq listes s'alignent.
- **Les réglages d'un monstre et les tours imposés** s'ouvrent sous leur
  titre. L'état ouvert appartient à la place, pas au monstre.
- **Le niveau d'un sort** : ce que le niveau retire s'écrit à la suite de la
  liste, ou sous elle quand la ligne est pleine ; la liste ne bouge pas.
- **Les sets imposés** : la rangée des jetons garde, vide, la hauteur d'un
  jeton (`reserverJetons` du sélecteur de sets de l'Optimizer) ; le premier
  set choisi ne fait pas descendre la grille.
- **Le lancement** : la ligne d'état garde sa hauteur, « Arrêter » paraît à la
  suite des deux actions, et le résultat arrive sous la carte « Recherche ».

Le test au navigateur touche tous les contrôles de la page (boutons, listes,
cases, champs), ceux qu'un geste fait apparaître compris, dans trois
situations : l'équipe complète, une équipe à trous, un combat simulé.

## Le résultat

`ResultatDonjon` montre, pour une recherche ou pour une simple simulation de
l'équipement porté :

- le verdict : en scénario figé, « Tous les objectifs sont tenus. » ou « Au
  moins un objectif échoue. » ; en mode aléatoire, la probabilité de tenir tous
  les objectifs, dite calculée sur les issues du combat, ou « environ »,
  estimée sur des combats tirés ([feat-scenario.md](feat-scenario.md#la-probabilité-de-réussite)).
  Après une recherche, le verdict de l'équipement porté suit (« Avant la
  recherche : … ») ;
- chaque vague : objectif tenu, manqué ou vague non jouée, sa marge de kill, et
  ce qui a manqué (« pas finie à l'échéance », « un ennemi a joué avant la
  fin ») ;
- ce que la recherche a fait : les vitesses de combat visées, les sets Fight
  ajoutés, les échanges de runes retenus, une recherche écourtée, l'équipement
  porté gardé ;
- les cinq builds, avec les cartes de runes, d'artéfacts et de relique de
  l'app, la vitesse de combat, le coup sur lequel la recherche a été notée, et
  ce que le bilan du monstre signale (conditions levées, runes prises à
  d'autres, sets Fight, seuil de vitesse relevé, recherche arrêtée par le
  temps) ;
- le déroulé du combat, vague par vague, replié sauf la première vague : qui
  lance quoi, pourquoi (« IA parfaite à 100 % de PV », « tiré au hasard »…),
  sur qui, pour combien, avec quels effets. En mode aléatoire, il est présenté
  comme un exemple parmi toutes les issues.

Un résultat dont l'équipe, le donjon, le scénario, les conditions ou le
niveau des sorts ne sont plus ceux de l'écran est dit périmé (`signatureDeLEtat`) ; les options de la
recherche n'entrent pas dans cette signature.

## L'état gardé

`EtatDonjon` porte le donjon, les cinq places, le mode, puis par donjon les
objectifs, les tours imposés et la cible de l'équipe (changer de donjon ne
perd pas ceux de l'autre), les conditions et les sorts baissés par monstre,
et les options de la recherche. Il ne garde que ce que le joueur a posé : un champ vidé disparaît.

Il est conservé par `saveLocal` sous la clé `swblacksmith-optimizer-donjon-v1`,
seulement si l'utilisateur a accepté de garder ses données
([persistance.md](../transverse/feat-import-compte/persistance.md)), et relu au
montage par `lireEtatDonjon` : tout champ absent ou mal formé reprend son
défaut, jamais une exception. Le résultat d'une recherche n'est pas gardé.

Cette clé est de celles qu'emporte une sauvegarde de session (`CLES_SESSION`,
[feat-sauvegarde-session.md](../transverse/feat-sauvegarde-session.md)) :
l'équipe, les objectifs et les conditions reviennent avec la session
rechargée.

`entreeDeLEtat` fait de l'état l'entrée de la recherche. Les objectifs et les
tours imposés qui nomment un monstre sorti de l'équipe sont écartés. Avec « Ne
pas prendre les runes des monstres hors de l'équipe », les runes que portent
les autres monstres du compte sont retirées de l'inventaire ; sans elle, la
recherche prend dans tout le compte.

## Le Worker

La recherche tourne dans un Worker (`optimizerDonjon.worker.ts`), sur un seul
fil : il déroule le générateur `rechercherEquipe` et envoie chaque étape, que
la ligne d'état écrit (« Julie : recherche des runes (1/5)… », « Échanges de
runes entre les monstres… »). Une demande à la fois : en lancer une autre, ou
« Arrêter », termine le Worker en cours, et ce qu'il avait trouvé est perdu.
« Simuler l'équipement porté » passe par le même Worker, sans recherche.

Les fiches de compétences des ennemis et des monstres de l'équipe sont chargées
avant (`useDetailsMonstres`) ; les actions restent inactives tant qu'elles ne
sont pas toutes là, ou que l'équipe n'a pas ses cinq monstres.
