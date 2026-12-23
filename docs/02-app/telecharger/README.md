# Ressources · Télécharger (`#/telecharger`)

Page du **site** qui propose l'**application de bureau** (Windows, Linux)
et l'**application Android**. Rangée sous **Ressources**, sous
« Nouveautés ». **Absente de l'app de bureau** : ni entrée de navigation, ni
lien, et l'adresse y retombe sur l'accueil (`estBureau()`). **Présente dans
l'app Android** : son bouton est le moyen de la mettre à jour.

Fichiers : [TelechargerPage.tsx](src/pages/TelechargerPage.tsx) ·
[bureau.ts](src/lib/bureau.ts) (`TELECHARGEMENTS`, `DEPOT`) ·
[IconesSystemes.tsx](src/components/IconesSystemes.tsx) (logos) ·
[routes.ts](src/pages/routes.ts) (route) · [menus.tsx](src/components/menus.tsx) (`RESOURCES`). Application de bureau :
[bureau/](../bureau/) ; application Android : [mobile/](../mobile/).

## Contenu (de haut en bas)

- Titre « Télécharger », une phrase : l'app existe pour Windows, Linux et
  Android, la même boîte à outils hors du navigateur.
- **Ce que l'app de bureau apporte**, à l'ordinateur seulement, trois
  cartes : sa propre fenêtre ; la mise à
  jour proposée — « c'est toi qui décides quand » ; « Local par
  défaut », comme le site : rien ne quitte la machine sans un geste de
  l'utilisateur.
- **À l'ordinateur** : « Télécharger pour Windows » et « Télécharger pour
  Linux (.deb) », boutons principaux (`Bouton href`, le **logo du système**
  en icône), puis la phrase SmartScreen avec les libellés de Windows —
  « Windows a protégé votre ordinateur », « Informations complémentaires »,
  « Exécuter quand même » (installeur non signé) —, puis la ligne Linux :
  « Le .deb s'installe sur Debian, Ubuntu et leurs dérivées. Pour une autre
  distribution : l'AppImage », dont « l'AppImage » est le lien du fichier ;
  puis « Sur un téléphone Android : l'APK », dont « l'APK » est le lien du
  fichier.
- **Au téléphone, l'application Android** : « Télécharger pour Android »
  (bouton principal, logo d'Android), puis deux phrases — Android demande
  d'autoriser le navigateur à installer des applications (le geste, sans
  libellé : ceux du réglage changent d'un fabricant à l'autre) ; l'app
  propose ensuite ses mises à jour et les installe par-dessus, sans perdre
  ses données —, puis « À l'ordinateur, l'application existe aussi pour Windows
  et Linux. »
- « Version proposée : vX.Y.Z » (la dernière **publiée** de
  `src/data/releases.ts`, calculée au build) et « Toutes les versions sur GitHub » (nouvel onglet).

## Règles

- ⚠️ **Un clic télécharge le FICHIER**, pas la page de la release :
  `…/releases/latest/download/SW-Blacksmith-Setup.exe`,
  `…/SW-Blacksmith.deb`, `…/SW-Blacksmith.AppImage` et `…/SW-Blacksmith.apk`.
  Ces adresses ne sont fixes que parce que les fichiers n'ont **pas de numéro
  de version** (`artifactName` de `electron-builder.yml`,
  `scripts/construire-mobile.mjs --publication` pour l'APK) ;
  `tests/bureau-mise-a-jour.test.ts` vérifie qu'ils concordent.
- **Linux : le `.deb` en tête.** Il s'installe sans rien d'autre sur Debian
  et Ubuntu, où l'AppImage demande `libfuse2` et, sous Ubuntu 24.04, bute
  sur le bac à sable d'Electron ([bureau/](../bureau/) § « L'installeur »).
- Les liens répondent 404 tant que la dernière release publiée n'a pas
  d'installeur (avant la v2.0.0, ou les minutes où l'action GitHub les
  construit).
- Non retenus : expliquer la séparation des données site /
  app, l'aide Linux (installer le `.deb`, rendre l'AppImage exécutable).
- **Accueil** : le bouton du héros et la pastille des outils mènent ici, nommés
  par l'application qu'on peut installer sur l'appareil : « Application Windows
  et Linux » et « Application de bureau » à l'ordinateur, « Application
  Android » au téléphone — voir [accueil/](../accueil/).
