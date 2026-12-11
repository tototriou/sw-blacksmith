// Les catégories de salons d'un serveur Discord, et l'ordre dans lequel Discord
// les affiche. Calcul pur (tests/discord-categories.test.ts).
//
// Une catégorie est un « salon » de type 4 ; un salon y est rangé par son
// `parent_id`. ⚠️ La `position` d'un salon ne vaut QU'À L'INTÉRIEUR de sa
// catégorie : trier sur elle seule mélangerait les catégories. Discord montre
// d'abord les salons sans catégorie, puis chaque catégorie à sa position, et
// dedans chaque salon à la sienne.

export const TYPE_CATEGORIE = 4;

export interface SalonPlace { id: string; name: string; type: number; position?: number; parent_id?: string | null }

// La catégorie d'un salon : son nom, à afficher, et son identifiant, qui la
// désigne même renommée (le membre la masque par lui). Les deux `null` hors
// catégorie (ou catégorie absente de la liste).
export interface CategorieSalon { categorie: string | null; categorieId: string | null }

export function categorieDe(tous: readonly SalonPlace[], salon: SalonPlace): CategorieSalon {
  const c = salon.parent_id ? tous.find((x) => x.id === salon.parent_id && x.type === TYPE_CATEGORIE) : undefined;
  return c ? { categorie: c.name, categorieId: c.id } : { categorie: null, categorieId: null };
}

export function ordreDuServeur<T extends SalonPlace>(tous: readonly SalonPlace[], salons: readonly T[]): T[] {
  const positionCategorie = new Map(tous.filter((c) => c.type === TYPE_CATEGORIE).map((c) => [c.id, c.position ?? 0]));
  const cle = (s: SalonPlace): [number, number] => {
    const p = s.parent_id ? positionCategorie.get(s.parent_id) : undefined;
    return [p === undefined ? -1 : p, s.position ?? 0];
  };
  return [...salons].sort((a, b) => {
    const [ca, pa] = cle(a);
    const [cb, pb] = cle(b);
    // À position égale, deux catégories restent chacune d'un bloc.
    return ca - cb || (a.parent_id ?? '').localeCompare(b.parent_id ?? '') || pa - pb;
  });
}
