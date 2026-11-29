import plugin from 'tailwindcss/plugin';
import conteneurs from '@tailwindcss/container-queries';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Cinzel', 'serif'],
        // Source Sans 3 remplace Inter (rebranding « SW Blacksmith », R1). Les
        // TAILLES ne bougent pas : voir `fontSize` plus bas.
        body: ['"Source Sans 3"', 'system-ui', 'sans-serif'],
        // Le NOM de l'app seulement, dans le logo (rebranding R2 bis, choix de
        // Le mainteneur : Saira 700). Les titres restent en Cinzel (`display`).
        marque: ['Saira', 'sans-serif'],
        // ⚠️ Réservée aux CHIFFRES (efficiences, vitesses, ticks, compteurs) :
        // c'est ce qui doit s'aligner en colonnes. Les libellés en capitales
        // sont dans la police du texte — voir `.label` dans index.css.
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },

      // ⚠️ Toutes les couleurs pointent vers les variables CSS de index.css,
      // déclarées en CANAUX RGB et consommées avec `<alpha-value>`. C'est ce qui
      // fait marcher `bg-panel/50`, `bg-bg/80`, `border-fire/60` — 144 classes
      // dans l'app. Écrites `var(--panel)` en hexadécimal, Tailwind ne pouvait
      // pas composer l'opacité et n'émettait AUCUNE règle : voile de modale
      // absent, détail de rune transparent.
      // Source de vérité : docs/03-developpeur/interface/
      colors: {
        bg: 'rgb(var(--bg) / <alpha-value>)',
        // Barres de l'application (latérale, du haut).
        bar: 'rgb(var(--bar) / <alpha-value>)',
        panel: 'rgb(var(--panel) / <alpha-value>)',
        panel2: 'rgb(var(--panel2) / <alpha-value>)',
        'equipe-a': 'rgb(var(--equipe-a) / <alpha-value>)',
        'equipe-b': 'rgb(var(--equipe-b) / <alpha-value>)',
        'equipe-a-trait': 'rgb(var(--equipe-a-trait) / <alpha-value>)',
        'equipe-b-trait': 'rgb(var(--equipe-b-trait) / <alpha-value>)',
        border: 'rgb(var(--border) / <alpha-value>)',
        'border-soft': 'rgb(var(--border-soft) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        'ink-dim': 'rgb(var(--ink-dim) / <alpha-value>)',
        'ink-dimmer': 'rgb(var(--ink-dimmer) / <alpha-value>)',

        // Accent UNIQUE : actif, focus, lien. Distinct de la sémantique.
        // ⚠️ Ici, la braise VIVE : celle des APLATS (`bg-accent`, `from-accent`,
        // `accent-accent`). Le texte et les traits la remplacent par la braise
        // lisible — voir `textColor` / `borderColor` plus bas.
        accent: 'rgb(var(--accent) / <alpha-value>)',
        // Survol et appui de l'APLAT de braise (bouton principal) — R3a.
        'accent-hover': 'rgb(var(--accent-hover) / <alpha-value>)',
        'accent-appui': 'rgb(var(--accent-appui) / <alpha-value>)',
        'accent-soft': 'rgb(var(--accent-soft) / <alpha-value>)',
        // Texte posé SUR un aplat d'accent (bouton principal plein) : blanc en
        // Atelier, fond sombre en Forge — mesurés, voir index.css.
        'accent-ink': 'rgb(var(--accent-ink) / <alpha-value>)',

        // Sémantique : un état des DONNÉES, jamais « ceci est sélectionné ».
        good: 'rgb(var(--good) / <alpha-value>)',
        // Fond doux de `good` : avec `bad-soft`, la paire qui oppose deux camps
        // dans le speed tuning.
        'good-soft': 'rgb(var(--good-soft) / <alpha-value>)',
        warn: 'rgb(var(--warn) / <alpha-value>)',
        'warn-soft': 'rgb(var(--warn-soft) / <alpha-value>)',
        bad: 'rgb(var(--bad) / <alpha-value>)',
        // Fond doux de `bad` : le pendant de `accent-soft`. Le speed tuning s'en
        // sert pour opposer « en face » à « ton équipe » d'un coup d'œil.
        'bad-soft': 'rgb(var(--bad-soft) / <alpha-value>)',
        // Encre posée SUR un aplat de `bad` (bouton danger plein) : blanc en
        // Atelier, sombre en Forge, où le rouge est clair — le pendant
        // d'`accent-ink`.
        'bad-ink': 'rgb(var(--bad-ink) / <alpha-value>)',
        // Séries des graphes : identité, dans cet ordre (index.css).
        'serie-1': 'rgb(var(--serie-1) / <alpha-value>)',
        'serie-2': 'rgb(var(--serie-2) / <alpha-value>)',
        'serie-3': 'rgb(var(--serie-3) / <alpha-value>)',
        // Les guildes d'un siège, aux couleurs de la carte du jeu (index.css).
        'guilde-bleue': 'rgb(var(--guilde-bleue) / <alpha-value>)',
        'guilde-rouge': 'rgb(var(--guilde-rouge) / <alpha-value>)',
        'guilde-jaune': 'rgb(var(--guilde-jaune) / <alpha-value>)',
        // Les niveaux d'un objectif du compte, du rouge au vert (index.css).
        'niveau-0': 'rgb(var(--niveau-0) / <alpha-value>)',
        'niveau-1': 'rgb(var(--niveau-1) / <alpha-value>)',
        'niveau-2': 'rgb(var(--niveau-2) / <alpha-value>)',
        'niveau-3': 'rgb(var(--niveau-3) / <alpha-value>)',
        'niveau-4': 'rgb(var(--niveau-4) / <alpha-value>)',
        'niveau-ink': 'rgb(var(--niveau-ink) / <alpha-value>)',

        // Éléments — vocabulaire Summoners War. Deux valeurs par élément
        // (voir docs/03-developpeur/interface/design/tokens-couleurs.md) : le Vent et la Lumière sont illisibles sur clair.
        fire: 'rgb(var(--el-fire) / <alpha-value>)',
        water: 'rgb(var(--el-water) / <alpha-value>)',
        wind: 'rgb(var(--el-wind) / <alpha-value>)',
        light: 'rgb(var(--el-light) / <alpha-value>)',
        dark: 'rgb(var(--el-dark) / <alpha-value>)',
        unknown: 'rgb(var(--el-unknown) / <alpha-value>)',

        // Fonds doux par élément — pour les surfaces qui portent une teinte
        // sans la crier (pastille active, en-tête d'écran).
        'fire-soft': 'rgb(var(--el-fire-soft) / <alpha-value>)',
        'water-soft': 'rgb(var(--el-water-soft) / <alpha-value>)',
        'wind-soft': 'rgb(var(--el-wind-soft) / <alpha-value>)',
        'light-soft': 'rgb(var(--el-light-soft) / <alpha-value>)',
        'dark-soft': 'rgb(var(--el-dark-soft) / <alpha-value>)',
        'unknown-soft': 'rgb(var(--el-unknown-soft) / <alpha-value>)',

        // ⚠️ Accent CONTEXTUEL : `bg-ctx`, `text-ctx`, `border-ctx`. Sa valeur
        // dépend du `data-ctx` de l'ancêtre le plus proche — l'élément du
        // monstre affiché, ou l'accent de l'app par défaut. Un composant n'a
        // donc RIEN à savoir de l'élément courant : il écrit `text-ctx`.
        ctx: 'rgb(var(--ctx) / <alpha-value>)',
        'ctx-soft': 'rgb(var(--ctx-soft) / <alpha-value>)',

        star: 'rgb(var(--star) / <alpha-value>)',
        // Le laiton en APLAT (piste et curseur d'un interrupteur) : en clair,
        // `star` est foncé pour se lire en texte. Jamais `text-star-aplat`.
        'star-aplat': 'rgb(var(--star-aplat) / <alpha-value>)',
      },

      // ⚠️ **Deux braises, un seul nom de classe**. En Atelier, la braise vive
      // tombe à 2.11-2.57 comme texte ou comme
      // contour : ces utilitaires-là lisent `--accent-lisible` (4.52 au pire),
      // les aplats gardent la vive via `colors` ci-dessus. En Forge, les deux
      // valent la même chose.
      // Pourquoi ici plutôt qu'une classe `text-accent-lisible` à écrire sur
      // place : 70 usages auraient été à renommer, et chaque `text-accent` écrit
      // plus tard serait redevenu illisible sans que rien ne le signale. Ici,
      // la bonne braise vient d'office.
      // `divideColor` suit `borderColor` (défaut de Tailwind), l'opacité
      // (`border-accent/50`) aussi. Même partage pour `ctx`, dont la valeur
      // par défaut EST l'accent.
      textColor: {
        accent: 'rgb(var(--accent-lisible) / <alpha-value>)',
        ctx: 'rgb(var(--ctx-lisible) / <alpha-value>)',
      },
      borderColor: {
        accent: 'rgb(var(--accent-lisible) / <alpha-value>)',
        ctx: 'rgb(var(--ctx-lisible) / <alpha-value>)',
      },
      ringColor: {
        accent: 'rgb(var(--accent-lisible) / <alpha-value>)',
        ctx: 'rgb(var(--ctx-lisible) / <alpha-value>)',
      },
      outlineColor: {
        accent: 'rgb(var(--accent-lisible) / <alpha-value>)',
        ctx: 'rgb(var(--ctx-lisible) / <alpha-value>)',
      },

      // Six paliers, plancher à 11 px. ⚠️ Ni demi-pixel, ni valeur en dessous
      // de 11 px : l'écart ne crée pas de hiérarchie, il crée du flou.
      fontSize: {
        // ⚠️ **`nano` est le cran de secours des rendus CONTRAINTS**, pas une
        // taille de l'échelle générale. Il sert aux mentions qui accompagnent
        // une valeur sans être lues pour elles-mêmes (« base 107 », un libellé
        // de pastille), là où 11 px les faisait rivaliser avec le nom du
        // monstre à côté. En dessous, on ne lit plus.
        // Trois emplois, et trois seulement : sous `compact:` (tactile), le
        // rendu ÉTROIT de la carte de pièce — la liste de runes à deux
        // colonnes sur téléphone (voir PieceDetail, `etroit`) — et
        // `Segmented` en mode `dense` (4 options à libellé long sur une
        // seule ligne, panneau mobile resserré).
        nano: ['10px', { lineHeight: '1.4' }],
        micro: ['11px', { lineHeight: '1.45' }],
        xs: ['12px', { lineHeight: '1.5' }],
        sm: ['13px', { lineHeight: '1.5' }],
        // ⚠️ **`md` est un palier de NAVIGATION, pas un cran de plus dans
        // l'échelle générale.** L'échelle en compte volontairement peu : deux
        // valeurs trop voisines ne créent pas de hiérarchie, elles créent du
        // flou (voir docs/03-developpeur/interface/). Il existe parce que la barre
        // latérale du BUREAU se lisait serrée à 13 et trop appuyée à 15 — une
        // colonne de neuf entrées qu'on parcourt du regard, pas du texte de
        // lecture. Un `text-[14px]` posé sur place aurait été une valeur en dur,
        // et la première d'une série : le cran manquant le serait resté.
        //
        // ⚠️ **Ne pas s'en servir pour du CORPS de texte.** Entre `sm` et
        // `base`, il ne sert qu'à caler une densité, jamais à marquer un niveau
        // d'information — deux blocs voisins en `sm` et `md` se liraient comme
        // une hésitation, pas comme une hiérarchie.
        md: ['14px', { lineHeight: '1.5' }],
        base: ['15px', { lineHeight: '1.6' }],
        lg: ['17px', { lineHeight: '1.4' }],
        xl: ['clamp(22px, 3vw, 30px)', { lineHeight: '1.15' }],
      },

      borderRadius: {
        DEFAULT: 'var(--radius)',
        lg: 'var(--radius-lg)',
        // ⚠️ `xl` et `2xl` REDÉFINIS, hors des valeurs figées de Tailwind (12 et
        // 16 px) : cartes 14 px, fenêtres 20 px — voir index.css et
        // docs/03-developpeur/interface/design/typographie-et-rayons.md § Rayons.
        xl: 'var(--radius-xl)',
        '2xl': 'var(--radius-2xl)',
        // ⚠️ Rayon INTÉRIEUR d'un panneau `rounded-lg` à contour 1 px : un
        // enfant collé au bord doit rentrer d'un pixel, sinon son fond déborde
        // dans l'arrondi et le coin redevient carré. Cas typique : le bandeau
        // de titre teinté d'une carte. Un `rounded-lg` sur l'enfant laisse
        // dépasser un cheveu ; `overflow-hidden` sur le parent réglerait le
        // coin mais couperait les menus flottants, qui sont en `absolute`.
        'lg-inner': 'calc(var(--radius-lg) - 1px)',
      },

      transitionTimingFunction: {
        out: 'var(--ease-out)',
        'in-out': 'var(--ease-in-out)',
      },

      boxShadow: {
        glow: '0 8px 24px -8px var(--tw-shadow-color)',
      },
    },
  },
  plugins: [
    plugin(function ({ addVariant }) {
      // ⚠️ `hoverable:` remplace `hover:` sur tout ce qui est cliquable.
      // Un `hover:` nu reste allumé après un tap au tactile : on croit avoir
      // sélectionné quelque chose. Voir docs/03-developpeur/interface/.
      addVariant('hoverable', '@media (hover: hover) and (pointer: fine) { &:hover }');
      addVariant('group-hoverable', '@media (hover: hover) and (pointer: fine) { :merge(.group):hover & }');
      // Complément : ce qui doit rester visible quand il n'y a pas de survol.
      addVariant('no-hover', '@media (hover: none)');
      // ⚠️ `coarse:` = pointeur GROSSIER (doigt), pas « petit écran ». Une
      // tablette au stylet garde les tailles fines, un téléphone en paysage les
      // agrandit quand même : c'est le doigt qui est gros, pas l'écran qui est
      // petit. Même logique que `hoverable`, pour la taille des cibles.
      // Voir la règle globale des 40 px dans index.css.
      addVariant('coarse', '@media (pointer: coarse)');
      // ⚠️ `compact:` = **l'affichage resserré du tactile**, quel que soit
      // l'appareil et quelle que soit son orientation.
      //
      // C'est le POINTEUR seul qui décide, jamais la largeur. Une condition sur
      // `sm:` faisait basculer un iPhone d'un rendu à l'autre en le tournant
      // (390 px en portrait, 844 en paysage) : portraits, écarts et tailles
      // changeaient d'un quart de tour, alors que c'est le même téléphone dans
      // la même main. Une tablette, elle, a la largeur d'un bureau mais les
      // gestes d'un mobile — et donc les mêmes besoins de densité.
      //
      // Même logique que `hoverable` et `coarse` : ce n'est pas l'écran qui est
      // petit, c'est le doigt qui est gros. `coarse:` traite les CIBLES,
      // `compact:` traite la DENSITÉ — deux conséquences du même fait.
      addVariant('compact', '@media (pointer: coarse)');
    }),
    // Requêtes de conteneur (`@container`, `@md:`) : seuils sur la largeur
    // d'un conteneur, pas de l'écran. ⚠️ `container-type: inline-size` annule
    // la largeur intrinsèque de l'élément qui porte `@container`.
    conteneurs,
  ],
};
