// Les sections de la page Paramètres (`#/parametres/<section>`), dans l'ordre
// de leurs onglets. « Application » n'existe que dans l'application de bureau :
// sur le site, son adresse retombe sur « Général », comme une section inconnue.
// L'écran : docs/02-app/transverse/feat-navigation/compte-et-parametres.md.

export const SECTIONS_PARAMETRES = ['general', 'donnees', 'discord', 'application'] as const;
export type SectionParametres = (typeof SECTIONS_PARAMETRES)[number];

// Les sections de la liste des réglages (`SettingsList`) ; Discord a sa page.
export type SectionReglages = Exclude<SectionParametres, 'discord'>;

export function sectionsDisponibles(bureau: boolean): SectionParametres[] {
  return SECTIONS_PARAMETRES.filter((s) => s !== 'application' || bureau);
}

export function sectionParametresValide(v: string | undefined, bureau: boolean): SectionParametres {
  return sectionsDisponibles(bureau).find((s) => s === v) ?? 'general';
}

export const hashSectionParametres = (s: SectionParametres): string => (s === 'general' ? '#/parametres' : `#/parametres/${s}`);
