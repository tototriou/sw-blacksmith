// Le seuil de la sélection des meilleurs, renvoyé à l'appariement : au-delà
// du plafond (`SearchParams.auDelaDuPlafond`), le consommateur du flux ne
// garde que les `plafond` meilleurs builds selon l'objectif lancé
// (`SelectionDesMeilleurs`). Dès qu'il en tient `plafond`, la note du dernier
// gardé est un seuil : un build trouvé ensuite n'entre que si sa note le
// dépasse strictement. L'appariement, qui reçoit ce seuil, saute sans les
// valider les paires dont la note ne peut pas le dépasser.
//
// Pourquoi le résultat ne change pas : le consommateur reçoit le flux dans
// l'ordre séquentiel, et son seuil ne tient compte que de builds déjà reçus.
// Une paire qu'un Worker n'a pas encore jugée vient après eux dans cet ordre ;
// si sa note ne dépasse pas le seuil, `plafond` builds reçus la précèdent
// tous au classement (note plus grande, ou égale et arrivés avant), et la
// sélection l'aurait écartée. Le seuil ne fait que monter : un seuil ancien
// reste valable, seulement moins utile.
// Voir docs/03-developpeur/optimizer/moteur/pipeline.md § Au-delà du plafond.

/**
 * Le seuil partagé entre celui qui le connaît (le consommateur du flux) et
 * l'appariement. `−Infinity` tant que la sélection ne tient pas son plafond.
 */
export class SeuilDeNote {
  private note = -Infinity;
  private readonly ecouteurs: ((valeur: number) => void)[] = [];

  get valeur(): number { return this.note; }

  /** Monte le seuil ; une valeur qui ne le dépasse pas (ou `NaN`) est ignorée. */
  relever(valeur: number): void {
    if (!(valeur > this.note)) return;
    this.note = valeur;
    for (const e of this.ecouteurs) e(valeur);
  }

  /** `ecouteur` est rappelé à chaque montée du seuil. */
  ecouter(ecouteur: (valeur: number) => void): void {
    this.ecouteurs.push(ecouteur);
  }
}

/**
 * Marge relative retirée au seuil d'une ligne : elle couvre l'arrondi des
 * sommes flottantes (la note du consommateur et la borne de l'appariement
 * additionnent les mêmes valeurs dans un ordre différent, à quelques unités
 * de dernière position près, soit ~1e-15 en relatif). Une paire dont la note
 * est à moins de cette marge sous le seuil n'est pas sautée : elle est
 * validée, transmise, et la sélection l'écarte.
 */
const MARGE_RELATIVE = 1e-9;

/**
 * Le plus grand `b` sous lequel une paire de la ligne ne peut pas dépasser le
 * seuil : `b ≤ seuilDeLigne(seuil, a)` garantit `a + b ≤ seuil`, arrondis
 * compris.
 */
export function seuilDeLigne(seuil: number, a: number): number {
  return seuil - a - MARGE_RELATIVE * (Math.abs(seuil) + Math.abs(a) + 1);
}

/**
 * Le seuil d'une borne en produit, ramené à une somme : quand
 * `note ≤ ((a + b) / 2)²`, une note qui dépasse `seuil` demande
 * `a + b > 2·√seuil`. Un seuil nul ou négatif n'écarte rien (`−Infinity`).
 */
export function seuilDeSomme(seuil: number): number {
  return seuil > 0 ? 2 * Math.sqrt(seuil) : -Infinity;
}

/**
 * Le seuil d'une clé en logarithme : quand `ln(note) ≤ a + b`, une note qui
 * dépasse `seuil` demande `a + b > ln(seuil)`. Un seuil nul ou négatif
 * n'écarte rien (`−Infinity`).
 */
export function seuilEnLog(seuil: number): number {
  return seuil > 0 ? Math.log(seuil) : -Infinity;
}

/**
 * Le plus grand produit `x·y` sous lequel une paire ne peut pas dépasser le
 * seuil quand `note ≤ x·y` : `x·y ≤ seuilDeProduit(seuil)` garantit
 * `note ≤ seuil`, arrondis compris (même marge que `seuilDeLigne`).
 */
export function seuilDeProduit(seuil: number): number {
  return seuil - MARGE_RELATIVE * (Math.abs(seuil) + 1);
}
