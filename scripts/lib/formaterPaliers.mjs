// Le texte de src/lib/paliersProgression.json : une branche par clé, un niveau
// par tableau, un objectif (un set, une secondaire) par ligne — lisible dans un
// diff, et identique qu'il vienne de l'atelier des paliers ou d'un script.
// Voir docs/02-app/compte/feat-progression.md.

/** @param {Record<string, unknown[][]>} donnees */
export function formaterPaliers(donnees) {
  const branches = Object.entries(donnees).map(([branche, niveaux]) => {
    const texteNiveaux = niveaux.map((objectifs) =>
      objectifs.length === 0 ? '    []' : `    [\n${objectifs.map((o) => `      ${JSON.stringify(o)}`).join(',\n')}\n    ]`
    );
    return `  ${JSON.stringify(branche)}: [\n${texteNiveaux.join(',\n')}\n  ]`;
  });
  return `{\n${branches.join(',\n')}\n}\n`;
}
