// Un module chargé à la demande : `import()` une seule fois, puis lu de façon
// SYNCHRONE. ⚠️ C'est ce que `React.lazy` ne donne pas : une page déjà chargée
// s'y affiche quand même après un passage par l'écran d'attente, et le rendu
// serveur des tests n'en voit jamais le contenu.
//
// Pur, sans React ni réglage lu au chargement : src/main.tsx l'importe avant
// d'avoir appliqué une session chargée.

export interface ModuleALaDemande<T> {
  // Le module, ou `null` tant qu'il n'est pas arrivé.
  lire(): T | null;
  // Le demande. Deux demandes en cours n'en font qu'une ; un échec (réseau
  // coupé) s'oublie, pour que la demande suivante réessaie.
  charger(): Promise<T>;
}

export function moduleALaDemande<T>(importer: () => Promise<T>): ModuleALaDemande<T> {
  let module: T | null = null;
  let enCours: Promise<T> | null = null;
  return {
    lire: () => module,
    charger: () => {
      enCours ??= importer().then(
        (m) => (module = m),
        (erreur) => {
          enCours = null;
          throw erreur;
        }
      );
      return enCours;
    },
  };
}
