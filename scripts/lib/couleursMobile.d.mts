// Types de couleursMobile.mjs (écrit en JavaScript : les scripts de build le chargent par `node`).

type Couleurs = Record<'lancement_fond' | 'lancement_encre' | 'lancement_cristal_clair' | 'lancement_cristal', string>;

export declare function couleursLancement(css: string): { clair: Couleurs; sombre: Couleurs };
export declare function xmlCouleurs(couleurs: Couleurs): string;
