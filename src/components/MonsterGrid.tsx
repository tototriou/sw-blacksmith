import { useMemo } from 'react';
import { ElementKey, Monster } from '../types';
import MonsterCard from './MonsterCard';
import ElementIcon from './ElementIcon';
import { jumeauDeCollab } from '../lib/monsterForms';
import { useTraduction } from '../hooks/useLangue';

// Une tuile de la grille : le monstre, et ce que la box sait de lui.
export interface EntreeGrille {
  monster: Monster;
  // Exemplaires possédés (box seule).
  count?: number;
  // Faces possédées d'une paire de collaboration (box seule) ; absentes : les
  // deux en couleur.
  possede?: boolean;
  jumeauPossede?: boolean;
}

// Un bloc de la grille de monstres : un en-tête (icônes d'élément, titre,
// compte), puis ses portraits. Le Bestiaire en pose un par élément, la box un
// par section de rareté (`monsterSections.ts`).
//
// ⚠️ `content-visibility: auto` : un bloc hors de l'écran n'est ni mis en page
// ni peint — la box se montre en entier, sans page. La hauteur réservée
// (`contain-intrinsic-size`) tient lieu de la vraie jusqu'au premier rendu.
export default function MonsterGrid({
  id,
  titre,
  elements,
  entrees,
  onOpen,
  allMonsters,
}: {
  // Repère du bloc (`data-grille-monstres`) : la clé d'élément ou de section.
  id: string;
  titre: string;
  // Les éléments que nomme l'en-tête, en icônes.
  elements: ElementKey[];
  entrees: EntreeGrille[];
  onOpen: (m: Monster) => void;
  // Liste COMPLÈTE, pour retrouver le jumeau de collaboration d'un monstre
  // (Satoru Gojo ↔ Werner) : un filtre ou une page peut avoir retiré l'autre.
  allMonsters: Monster[];
}) {
  const t = useTraduction();
  // Les jumeaux de collaboration, trouvés une fois par bloc plutôt qu'une fois
  // par tuile : la grille se redessine à chaque frappe de la recherche.
  const jumeaux = useMemo(() => {
    const m = new Map<Monster, Monster | null>();
    for (const e of entrees) if (e.monster.jumeauCollab != null) m.set(e.monster, jumeauDeCollab(e.monster, allMonsters));
    return m;
  }, [entrees, allMonsters]);
  if (entrees.length === 0) return null;

  return (
    <section data-grille-monstres={id} className="mt-6 [content-visibility:auto] [contain-intrinsic-size:auto_12rem]">
      <div className="mb-3 flex items-center gap-2 border-b border-border pb-2">
        {elements.length > 0 && (
          <span className="flex items-center gap-0.5">
            {elements.map((e) => (
              <ElementIcon key={e} element={e} size={18} />
            ))}
          </span>
        )}
        <h2 className="font-display text-base tracking-wide">{titre}</h2>
        <span className="ml-auto font-mono text-xs text-ink-dim">{t.bestiaire.compte(entrees.length, null)}</span>
      </div>
      {/* ⚠️ Marge sous et à droite : le bloc, contenu, coupe ce qui dépasse de
          lui — la bulle « ×N » et le contour de focus débordent de la tuile. */}
      <div className="flex flex-wrap gap-1 pb-1 pr-1">
        {entrees.map((e) => (
          <MonsterCard
            key={e.monster.id}
            monster={e.monster}
            jumeau={jumeaux.get(e.monster) ?? null}
            possede={e.possede}
            jumeauPossede={e.jumeauPossede}
            count={e.count}
            onOpen={onOpen}
          />
        ))}
      </div>
    </section>
  );
}
