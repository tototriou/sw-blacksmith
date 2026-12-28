// Le niveau des sorts d'un monstre de l'équipe. Calcul pur.
//
// ⚠️ Règle DONNÉE PAR L'UTILISATEUR (2026-12-28) : les sorts sont comptés
// améliorés au maximum, et le joueur peut en baisser un (retirer par exemple
// ses réductions de recharge).
//
// Un sort de niveau n a acquis ses n − 1 premières améliorations, dans l'ordre
// de sa fiche (`Competence.ameliorations` : ce qu'apporte chaque niveau, dans
// l'ordre du jeu). La fiche rendue ne garde que celles-là : la recharge
// (`paliersRechargement`), les dégâts (`skillDamageProfile`, damage.ts), le
// taux d'un effet (`tauxMaxe`, kit.ts) et la barre d'attaque (`sortsVitesse`,
// speedTuneKit.ts) les y relisent, sans réglage de plus à leur passer.
import { paliersRechargement, type Competence, type DetailMonstre } from '../monsterSkills';

/**
 * Par sort (son identifiant du jeu, `Competence.com2usId`), le niveau que le
 * joueur a baissé. Un sort absent est à son niveau maximal.
 */
export type NiveauxSorts = Readonly<Record<string, number>>;

/** Le niveau le plus haut d'une compétence : une amélioration par niveau au-delà du premier. */
export const niveauMaxDe = (c: Competence): number => c.ameliorations.length + 1;

/** Le niveau d'une compétence sous ces réglages, ramené entre 1 et son maximum. */
export function niveauDuSort(c: Competence, niveaux: NiveauxSorts | undefined): number {
  const voulu = c.com2usId != null ? niveaux?.[String(c.com2usId)] : undefined;
  const max = niveauMaxDe(c);
  return voulu === undefined || !Number.isFinite(voulu) ? max : Math.max(1, Math.min(max, Math.floor(voulu)));
}

/** La compétence à ce niveau : elle ne garde que les améliorations acquises. */
export function competenceAuNiveau(c: Competence, niveau: number): Competence {
  const acquises = Math.max(0, Math.min(c.ameliorations.length, Math.floor(niveau) - 1));
  return acquises === c.ameliorations.length ? c : { ...c, ameliorations: c.ameliorations.slice(0, acquises) };
}

/** Les améliorations qu'une compétence n'a pas à ce niveau, dans l'ordre du jeu. */
export function ameliorationsManquantes(c: Competence, niveau: number): string[] {
  return c.ameliorations.slice(competenceAuNiveau(c, niveau).ameliorations.length).map((a) => a.trim());
}

/** La recharge d'une compétence à ce niveau, en tours ; `null` : elle n'en a pas. */
export function rechargeAuNiveau(c: Competence, niveau: number): number | null {
  const paliers = paliersRechargement(competenceAuNiveau(c, niveau));
  return paliers.length > 0 ? paliers[paliers.length - 1] : null;
}

/** Les compétences dont le niveau se règle : celles que le jeu améliore, passifs compris. */
export function sortsARegler(detail: DetailMonstre | null): Competence[] {
  return (detail?.competences ?? []).filter((c) => c.com2usId != null && c.ameliorations.length > 0);
}

/** Le nombre de sorts que ces réglages tiennent sous leur niveau maximal. */
export function sortsBaisses(detail: DetailMonstre | null, niveaux: NiveauxSorts | undefined): number {
  return sortsARegler(detail).filter((c) => niveauDuSort(c, niveaux) < niveauMaxDe(c)).length;
}

/**
 * La fiche de compétences d'un monstre sous les niveaux du joueur. Sans sort
 * baissé, la fiche revient telle quelle (la même référence).
 */
export function detailAuxNiveaux(detail: DetailMonstre | null, niveaux: NiveauxSorts | undefined): DetailMonstre | null {
  if (!detail || !niveaux) return detail;
  let baisse = false;
  const competences = detail.competences.map((c) => {
    const reglee = competenceAuNiveau(c, niveauDuSort(c, niveaux));
    if (reglee !== c) baisse = true;
    return reglee;
  });
  return baisse ? { ...detail, competences } : detail;
}

/**
 * Les niveaux d'un monstre après le choix d'un niveau pour un sort : l'état ne
 * garde que ce qui est sous le maximum, un sort remis au maximum en sort.
 */
export function niveauxApresChoix(niveaux: NiveauxSorts | undefined, c: Competence, niveau: number): NiveauxSorts {
  const { [String(c.com2usId)]: _retire, ...reste } = niveaux ?? {};
  const borne = Math.max(1, Math.min(niveauMaxDe(c), Math.floor(niveau)));
  return borne < niveauMaxDe(c) ? { ...reste, [String(c.com2usId)]: borne } : reste;
}
