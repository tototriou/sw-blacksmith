// Les catégories de salons Discord (api/_source/service/categories.ts) : le nom
// et l'identifiant de la catégorie d'un salon, et l'ordre du serveur tel que Discord l'affiche.
// Données fabriquées.

import { categorieDe, ordreDuServeur, TYPE_CATEGORIE, type SalonPlace } from '../api/_source/service/categories';
import { egal, titre } from './outils';

const cat = (id: string, name: string, position: number): SalonPlace => ({ id, name, type: TYPE_CATEGORIE, position });
const salon = (id: string, position: number, parent_id: string | null = null): SalonPlace => ({ id, name: `s${id}`, type: 0, position, parent_id });

export function testDiscordCategories() {
  titre('Service Discord — catégories des salons et ordre du serveur');
  const tous = [cat('C2', 'Siège', 1), cat('C1', 'Général', 0), salon('a', 0, 'C2'), salon('b', 0, 'C1'), salon('c', 1, 'C1'), salon('d', 5), salon('e', 0, 'absente')];
  egal(categorieDe(tous, tous[2]), { categorie: 'Siège', categorieId: 'C2' }, 'un salon : le nom et l’identifiant de sa catégorie');
  egal(categorieDe(tous, tous[5]), { categorie: null, categorieId: null }, 'hors catégorie : null');
  egal(categorieDe(tous, tous[6]), { categorie: null, categorieId: null }, 'une catégorie absente de la liste : null');
  egal(categorieDe([salon('x', 0), salon('y', 0, 'x')], salon('y', 0, 'x')), { categorie: null, categorieId: null }, 'un parent qui n’est pas une catégorie : null');

  const textes = tous.filter((s) => s.type === 0);
  egal(ordreDuServeur(tous, textes).map((s) => s.id), ['d', 'e', 'b', 'c', 'a'],
    'les salons sans catégorie d’abord, puis chaque catégorie à SA position, et dedans chaque salon à la sienne');
  egal(ordreDuServeur([cat('X', 'X', 0), cat('Y', 'Y', 0)], [salon('y1', 0, 'Y'), salon('x2', 1, 'X'), salon('y2', 1, 'Y'), salon('x1', 0, 'X')]).map((s) => s.id), ['x1', 'x2', 'y1', 'y2'],
    'deux catégories à la même position restent chacune d’un bloc');
}
