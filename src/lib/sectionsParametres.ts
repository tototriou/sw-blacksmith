// Les sections de la page Paramètres (`#/parametres/<section>`), dans l'ordre
// de leur sommaire. Les mêmes sur le site et dans l'application de bureau :
// celle-ci ajoute son bloc « Application » (version, mise à jour) en fin de
// « Général ». Une section inconnue retombe sur « Général » — dont
// `#/parametres/application`, l'ancienne adresse de ce bloc.
// L'écran : docs/02-app/transverse/feat-navigation/compte-et-parametres.md.

export const SECTIONS_PARAMETRES = ['general', 'donnees', 'discord'] as const;
export type SectionParametres = (typeof SECTIONS_PARAMETRES)[number];

// Les sections de la liste des réglages (`SettingsList`) ; Discord a sa page.
export type SectionReglages = Exclude<SectionParametres, 'discord'>;

export function sectionParametresValide(v: string | undefined): SectionParametres {
  return SECTIONS_PARAMETRES.find((s) => s === v) ?? 'general';
}

// ⚠️ **Toujours la section dans l'adresse**, « Général » compris : au
// téléphone, `#/parametres` seul est la LISTE des sections, et choisir
// « Général » doit l'ouvrir, pas rouvrir la liste.
export const hashSectionParametres = (s: SectionParametres): string => `#/parametres/${s}`;

// La section affichée À LA SOURIS : sans section dans l'adresse, « Général »
// — le sommaire est là pour aller ailleurs.
export const sectionAuBureau = (s: SectionParametres | null): SectionParametres => s ?? 'general';
