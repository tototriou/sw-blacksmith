// Ce que scripts/fetch-donjons.mjs garde de l'API SWARFARM : les niveaux
// suivis, et la forme de chaque vague dans `public/data/donjons.json`.
// Sans réseau ni disque : vérifié par tests/donjon-combat.test.ts.
//
// ⚠️ **Un niveau s'ajoute ici ET dans `DONJONS_CONNUS`**
// (src/lib/donjon/donjons.ts) : ce fichier-ci ne dit que quoi télécharger,
// l'app dit quel ennemi est le boss et sous quel nom le donjon se présente.

// Identifiants SWARFARM des niveaux suivis (`/api/v2/dungeons/` liste ceux de
// chaque donjon : 9840 « Giant's Keep (Abyss) », 9841 « Dragon's Lair (Abyss) »,
// dont l'étage 2 est le mode Hard).
export const NIVEAUX_SUIVIS = [799, 801];

const entier = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Un ennemi de l'API, réduit à ce que l'app lit. `null` si une stat manque. */
export function normaliserEnnemi(brut) {
  const e = {
    monstre: entier(brut.monster),
    niveau: entier(brut.level),
    pv: entier(brut.hp),
    atq: entier(brut.attack),
    def: entier(brut.defense),
    vit: entier(brut.speed),
    res: entier(brut.resist),
    pre: entier(brut.accuracy_bonus),
    tc: entier(brut.crit_bonus),
    reductionDc: entier(brut.crit_damage_reduction),
  };
  return Object.values(e).some((v) => v === null) ? null : e;
}

/** Un niveau de l'API, réduit à ses vagues. Lève si une vague ou un ennemi est illisible. */
export function normaliserNiveau(brut) {
  const vagues = (brut.waves ?? []).map((v, i) => {
    const ennemis = (v.enemies ?? []).map(normaliserEnnemi);
    if (ennemis.length === 0 || ennemis.some((e) => e === null)) {
      throw new Error(`Niveau ${brut.id} : vague ${i + 1} illisible`);
    }
    return { ennemis };
  });
  if (vagues.length === 0) throw new Error(`Niveau ${brut.id} : aucune vague`);
  return { niveau: entier(brut.id), donjon: entier(brut.dungeon), etage: entier(brut.floor), vagues };
}
