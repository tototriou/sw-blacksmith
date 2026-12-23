// Un cache en mémoire de l'instance, borné : la durée et le nombre d'entrées.
//
// ⚠️ Une fonction Vercel garde son instance d'une requête à l'autre, parfois des
// heures : une entrée expirée que personne ne redemande (un membre parti, un
// salon demandé une fois) y resterait jusqu'à la fin. Chaque écriture retire
// donc tout ce qui a expiré.

export const ENTREES_MAX = 500;

export class Cache<T> {
  // ⚠️ Dans l'ordre d'écriture, donc d'expiration : la durée est la même pour
  // toutes. Les expirées sont en tête, et la plus ancienne est la première.
  private valeurs = new Map<string, { expire: number; valeur: Promise<T> }>();
  constructor(private maintenant: () => number, private duree: number, private max = ENTREES_MAX) {}

  get taille() {
    return this.valeurs.size;
  }

  obtenir(cle: string, calculer: () => Promise<T>): Promise<T> {
    const maintenant = this.maintenant();
    const v = this.valeurs.get(cle);
    if (v && v.expire > maintenant) return v.valeur;
    // Retirée avant d'être réécrite : sans quoi elle garderait son ancien rang.
    this.valeurs.delete(cle);
    for (const [k, e] of this.valeurs) {
      if (e.expire > maintenant && this.valeurs.size < this.max) break;
      this.valeurs.delete(k);
    }
    const entree = { expire: maintenant + this.duree, valeur: calculer() };
    this.valeurs.set(cle, entree);
    // Un échec ne reste pas en cache : la requête suivante réessaie. Seulement
    // le sien : l'entrée a pu être remplacée pendant l'attente.
    entree.valeur.catch(() => {
      if (this.valeurs.get(cle) === entree) this.valeurs.delete(cle);
    });
    return entree.valeur;
  }
}
