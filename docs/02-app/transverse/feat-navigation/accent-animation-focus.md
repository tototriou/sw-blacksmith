# Navigation — accent contextuel, animation et focus

Partie de [Navigation](README.md).

## Accent contextuel — `--ctx`

**L'élément du monstre consulté teinte l'écran** : on sait de quel monstre on
parle avant d'avoir lu son nom.

```css
--ctx: var(--accent);        /* par défaut : l'accent de l'app */
[data-ctx='water'] { --ctx: var(--el-water); }
```

- ⚠️ **`--ctx` est un ALIAS, jamais une couleur.** Il pointe vers un token qui
  existe déjà — un élément, ou l'accent de l'app. Chaque teinte reste donc celle
  dont le contraste a été **mesuré** (voir [03-developpeur/interface/design/contraste.md](../../../03-developpeur/interface/design/contraste.md#contraste--mesuré-jamais-estimé) (design, « Contraste »)).
- ⚠️ **Valable dans les deux thèmes du seul fait qu'il est un alias** : sa cible
  change avec le thème, lui n'a pas à le savoir.
- L'attribut **`data-ctx`** se pose sur un conteneur ; toute sa sous-arborescence
  prend la teinte. Un composant n'a **rien à connaître** de l'élément courant :
  il écrit `text-ctx` ou `bg-ctx-soft`.
- Exposé à Tailwind : `bg-ctx`, `text-ctx`, `border-ctx`, `bg-ctx-soft`.

### Fonds doux par élément

`--el-*-soft` complète les six couleurs d'élément : la teinte **fondue dans la
surface**, exactement comme `--accent-soft` l'est pour l'accent. Ce sont des
**fonds**, jamais du texte.

⚠️ Comme tous les tokens, ils sont déclarés dans les **deux** blocs de thème
(media query *et* `[data-theme]`). Le fichier rappelle qu'une divergence est
déjà survenue entre ces deux blocs.

### Où il s'applique

- La **fiche d'un monstre** le pose à l'élément affiché — et le suit quand on
  bascule de forme sur un transformable.
- La **barre latérale** porte un liseré vertical à cette teinte, et l'entrée
  active un fond `ctx-soft`.

⚠️ **La pastille de lead ne suit PAS** ([LeadPill.tsx](src/components/siege/LeadPill.tsx)) :
elle reste dorée, y compris dans la fiche. Partagée avec le siège où aucun
élément ne fait contexte, la teinter ici la ferait diverger d'un écran à l'autre
pour la même donnée.

## Animation

En transitions CSS, comme toute l'app
([mouvement-et-gestes.md](../../../03-developpeur/interface/design/mouvement-et-gestes.md#mouvement)).

- **Au bureau**, la barre latérale déroule ses sous-sections sur place : rien
  n'y glisse. ⚠️ Le fond de l'entrée active change par une transition de
  couleur, il ne se déplace pas d'une ligne à l'autre.
- **Au téléphone**, le trait des onglets glisse de l'un à l'autre
  ([barre-onglets.md](barre-onglets.md)), et les deux temps du panneau de
  navigation se succèdent en glissant : on entre par la droite, on ressort par
  la gauche, comme on tourne une page. 8 px, 180 ms : la liste doit sembler
  *glisser*, pas voler à travers l'écran.
- ⚠️ **L'entrant n'attend pas que le sortant ait fini** : une navigation rapide
  interromprait la sortie, et l'entrant ne monterait jamais. Les deux se
  croisent, le sortant hors du flux.

## ⚠️ Un seul contour au focus

```css
.focus-within\:border-accent :focus-visible,
.focus-within\:border-ctx :focus-visible { outline: none; }
```

Un champ posé dans un cadre qui réagit déjà au focus ne porte **pas** son propre
anneau : on obtiendrait un contour **dans** un contour, à 2 px l'un de l'autre.
C'est le cadre qui marque le focus, le champ le remplit.

Règle **globale**, pas propre à un composant : elle vaut aussi pour
[NumberField](src/ui/NumberField.tsx).
