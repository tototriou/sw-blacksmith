# Navigation — pied de page

Partie de [Navigation](README.md). Le pied de page vit dans [PiedDePage.tsx](../../../../src/components/PiedDePage.tsx).

- **À l'ordinateur, une rangée** de 79 px de haut : logo à gauche, mentions au
  centre (données locales ; © Com2uS, source SWARFARM, projet non officiel),
  liens à droite, **en colonne** (GitHub, version, Discord). La colonne de
  liens se cale à droite mais ses lignes s'alignent à gauche, pour que les
  icônes restent dans l'axe.
- **Au téléphone, une colonne centrée** : logo, liens sur une ligne en libellés
  courts (« GitHub », « Discord »), mentions.
- Police du texte, pas la mono. Liens en encre secondaire, braise au survol ;
  mentions en encre tertiaire. Le lien Discord porte le logo de Discord
  (`LogoDiscord`) et l'adresse partagée `LIEN_DISCORD` (`src/marque.ts`), la
  même que l'accueil ([accueil/](../../accueil/README.md)).
- Rappel « données 100 % locales » ; crédit Com2uS / source SWARFARM.
- **Absent en écran partagé**, et **sur l'Optimizer au format bureau** : la
  page y tient dans la fenêtre et chaque colonne défile seule, jusqu'au bas
  de la fenêtre
  ([optimizer/ecran/](../../optimizer/ecran/README.md#défilement)). La page le
  signale (`data-page-fenetre`) et [index.css](../../../../src/index.css)
  masque le pied (`data-pied-de-page`). L'Optimizer au téléphone défile
  comme les autres pages et le garde.
