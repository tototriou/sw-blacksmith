// Applique `faire` à chaque élément, `max` à la fois au plus, et rend les
// résultats dans l'ordre reçu. Un échec fait échouer l'ensemble, comme
// `Promise.all`, et n'entame plus rien de nouveau.
export async function parLots<T, R>(max: number, elements: readonly T[], faire: (element: T) => Promise<R>): Promise<R[]> {
  const resultats = new Array<R>(elements.length);
  let suivant = 0;
  let echec = false;
  await Promise.all(Array.from({ length: Math.min(max, elements.length) }, async () => {
    while (!echec && suivant < elements.length) {
      const i = suivant++;
      try {
        resultats[i] = await faire(elements[i]);
      } catch (e) {
        echec = true;
        throw e;
      }
    }
  }));
  return resultats;
}
