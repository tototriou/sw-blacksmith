// Répartition de la suite en lots, un par machine de la CI
// (`node tests/run.mjs --lot <i>/<n>`, .github/workflows/tests.yml).
//
// À tour de rôle dans l'ordre du registre : aucun relevé de durées à tenir à
// jour, et les entrées voisines, souvent de même durée, se partagent d'elles-mêmes.
//
// ⚠️ Invariant : les n lots forment une partition de la liste (chaque
// entrée dans un lot et un seul), et une entrée va dans le même lot que ses
// prérequis d'ordre (`PREREQUIS`, tests/selection.ts). Le lot garde l'ordre reçu.

export interface Lot { numero: number; total: number }

/** « 2/4 » → le deuxième lot sur quatre ; `null` si la forme ou les bornes sont fausses. */
export function lireLot(valeur: string): Lot | null {
  const m = /^([1-9]\d{0,2})\/([1-9]\d{0,2})$/.exec(valeur);
  if (!m) return null;
  const numero = Number(m[1]), total = Number(m[2]);
  return numero <= total ? { numero, total } : null;
}

export function nomsDuLot(noms: string[], { numero, total }: Lot, prerequis: Record<string, string[]>): string[] {
  // Chaque entrée désigne la tête de son groupe ; un prérequis réunit deux groupes.
  const tete = new Map(noms.map((n) => [n, n]));
  const teteDe = (n: string): string => {
    const t = tete.get(n)!;
    return t === n ? n : teteDe(t);
  };
  for (const n of noms) for (const p of prerequis[n] ?? []) if (tete.has(p)) tete.set(teteDe(n), teteDe(p));
  const lotDe = new Map<string, number>();
  for (const n of noms) {
    const t = teteDe(n);
    if (!lotDe.has(t)) lotDe.set(t, (lotDe.size % total) + 1);
  }
  return noms.filter((n) => lotDe.get(teteDe(n)) === numero);
}
