import { useCallback } from 'react';
import type { Dictionnaire } from '../../i18n';
import { useTraduction } from '../../hooks/useLangue';
import { nomSet } from '../../i18n/jeu';
import { familleArtefact } from '../../lib/artifactsTop';
import { CleBranche, Domaine, ObjectifsNiveau, Rang, positionNiveau } from '../../lib/progressionObjectifs';

// Les noms de la progression dans la langue affichée : un rang de l'arène, un
// niveau (« Combattant ★★ »), une branche, un domaine, un palier résumé.

export const nomRang = (t: Dictionnaire, rang: Rang) => t.objectifs.progression.rangs[rang];

export function nomNiveau(t: Dictionnaire, index: number): string {
  const { rang, etoiles } = positionNiveau(index);
  return etoiles === 0 ? nomRang(t, rang) : `${nomRang(t, rang)} ${'★'.repeat(etoiles)}`;
}

// Efficience et Vitesse sont des noms de l'app ; Attribut et Type, ceux du jeu.
export function nomBranche(t: Dictionnaire, b: CleBranche): string {
  if (b === 'attribut') return t.jeu.sortesArtefact.element;
  if (b === 'type') return t.jeu.sortesArtefact.archetype;
  return t.objectifs.progression.branches[b];
}

export const nomDomaine = (t: Dictionnaire, d: Domaine) => (d === 'runes' ? t.navigation.runes : t.navigation.artefacts);

// Un palier en quelques lignes, pour le tableau des rangs : les sets qui
// visent la même chose réunis (« Violente, Rapide : 6 par emplacement ·
// 110 % »), les secondaires d'artéfact par famille et par seuil, avec le
// total de pièces visées. Les sets et les familles sont les mots du jeu.
export function resumeObjectifs(t: Dictionnaire, o: ObjectifsNiveau): string[] {
  const te = t.objectifs.progression.exigence;
  const groupes = new Map<string, { noms: string[]; texte: (noms: string) => string }>();
  const ajouter = (cle: string, nom: string, texte: (noms: string) => string) => {
    const g = groupes.get(cle) ?? { noms: [], texte };
    if (!g.noms.includes(nom)) g.noms.push(nom);
    groupes.set(cle, g);
  };
  if (o.branche === 'efficience' || o.branche === 'vitesse') {
    const sets = o.branche === 'efficience' ? o.palier.sets : o.sets;
    for (const s of sets) {
      const { seuil, quantite } = s.cases[0];
      if (quantite <= 0) continue;
      const texte = o.branche === 'efficience' ? te.efficience(quantite, seuil) : te.vitesse(quantite, seuil);
      ajouter(`${seuil}:${quantite}`, nomSet(t.jeu, s.set), (noms) => `${noms} : ${texte}`);
    }
  } else {
    const parFamille = new Map<string, { famille: string; seuil: number; pieces: number }>();
    for (const l of o.lignes) {
      const famille = t.artefactsCompte.familles[familleArtefact(l.effet)];
      const pieces = l.quantites.flat().reduce((n, q) => n + q, 0);
      const cle = `${famille}:${l.seuil}`;
      const f = parFamille.get(cle) ?? { famille, seuil: l.seuil, pieces: 0 };
      f.pieces += pieces;
      parFamille.set(cle, f);
    }
    return [...parFamille.values()].filter((f) => f.pieces > 0).map((f) => te.artefacts(f.famille, f.seuil, f.pieces));
  }
  return [...groupes.values()].map((g) => g.texte(g.noms.join(', ')));
}

// Stable tant que la langue ne change pas.
export function useNomNiveau(): (index: number) => string {
  const t = useTraduction();
  return useCallback((index: number) => nomNiveau(t, index), [t]);
}
