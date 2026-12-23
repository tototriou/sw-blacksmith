// Les polices sont servies avec l'app (src/polices.css) : aucune requête vers
// un tiers, et le même aspect sans réseau.
//
// ⚠️ Une police absente ne casse rien de visible au développement (le navigateur
// prend une police de secours) : c'est ce que ces vérifications rattrapent.

import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { egal, ok, titre } from './outils';

// Par `require` : la configuration de Tailwind n'est pas typée.
const tailwind = require('../tailwind.config.js').default as { theme: { extend: { fontFamily: Record<string, string[]> } } };

interface Face { famille: string; graisses: string; fichier: string; alphabet: string }

function faces(): Face[] {
  const css = readFileSync('src/polices.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, bloc]) => {
    const lire = (nom: string) => bloc.match(new RegExp(`${nom}:\\s*([^;]+);`))?.[1].trim() ?? '';
    return {
      famille: lire('font-family').replace(/'/g, ''),
      graisses: lire('font-weight'),
      fichier: bloc.match(/url\('([^']+)'\)/)?.[1] ?? '',
      alphabet: lire('unicode-range'),
    };
  });
}

export function testPolicesHebergees() {
  titre('polices — servies avec l’app, jamais par un tiers');
  const declarees = faces();

  // Chaque famille que Tailwind emploie en premier est déclarée.
  const familles = Object.values(tailwind.theme.extend.fontFamily).map(([f]) => f.replace(/"/g, ''));
  for (const f of familles) ok(declarees.some((d) => d.famille === f), `« ${f} » est déclarée`);

  for (const d of declarees) {
    if (!existsSync(resolve('node_modules', d.fichier))) ok(false, `${d.famille} : fichier absent, ${d.fichier}`);
    if (!d.alphabet) ok(false, `${d.famille} : ${d.fichier} sans unicode-range, donc toujours téléchargé`);
  }
  ok(declarees.every((d) => /^@fontsource/.test(d.fichier)), 'tous les fichiers viennent des paquets @fontsource');

  const page = readFileSync('index.html', 'utf8');
  ok(!/googleapis|gstatic/.test(page), 'index.html ne demande rien à Google Fonts');
}

export function testPolicesGraisses() {
  titre('polices — les graisses déclarées décident de la graisse rendue');
  const de = (famille: string) => [...new Set(faces().filter((d) => d.famille === famille).map((d) => d.graisses))];
  egal(de('Source Sans 3'), ['400 700'], 'texte : de 400 à 700');
  egal(de('JetBrains Mono'), ['400 500', '700'], 'chiffres : pas de 600, un demi-gras sort en 700');
  egal(de('Cinzel'), ['500', '700', '900'], 'titres : pas de 400, un titre sans graisse sort en 500');
  egal(de('Saira'), ['700'], 'nom de l’app : 700 seulement');
}
