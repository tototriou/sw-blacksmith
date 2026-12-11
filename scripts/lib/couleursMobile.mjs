// Les couleurs de l'écran de lancement de l'application Android
// (docs/02-app/mobile/), tirées des jetons de `src/index.css` : Android
// l'affiche avant que la page soit chargée, donc avant ses jetons.
//
// ⚠️ LUES, jamais recopiées à la main : un thème retouché dans `index.css`
// change l'écran de lancement à la synchronisation suivante. Le clair est
// Cendre (la PREMIÈRE déclaration de chaque jeton, celle de `:root`), le
// sombre est Forge (`--forge-*`). Android choisit entre les deux d'après le
// thème du système — ce que fait l'app tant que son thème est « Auto ».

// Nom de la ressource Android → jeton du clair ; le sombre porte le préfixe `forge-`.
const JETONS = {
  lancement_fond: 'bg',
  lancement_encre: 'ink',
  lancement_cristal_clair: 'logo-cristal-clair',
  lancement_cristal: 'logo-cristal',
};

// `--bg: 244 242 238;` → `#FFF4F2EE` (Android : alpha en tête).
function jeton(css, nom) {
  const m = css.match(new RegExp(`--${nom}:\\s*([0-9]+)\\s+([0-9]+)\\s+([0-9]+)\\s*;`));
  if (!m) throw new Error(`jeton --${nom} introuvable dans src/index.css`);
  const octets = m.slice(1, 4).map(Number);
  if (octets.some((n) => n > 255)) throw new Error(`jeton --${nom} hors de 0–255 dans src/index.css`);
  return `#FF${octets.map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

// { clair: { lancement_fond: '#FF…', … }, sombre: { … } }
export function couleursLancement(css) {
  const lire = (prefixe) => Object.fromEntries(Object.entries(JETONS).map(([ressource, nom]) => [ressource, jeton(css, prefixe + nom)]));
  return { clair: lire(''), sombre: lire('forge-') };
}

// Le fichier de ressources Android d'un thème (dossier `values` ou `values-night`).
export function xmlCouleurs(couleurs) {
  const lignes = Object.entries(couleurs).map(([nom, hex]) => `    <color name="${nom}">${hex}</color>`);
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<!-- Écrit par scripts/synchroniser-mobile.mjs depuis src/index.css : ne pas modifier à la main. -->',
    '<resources>',
    ...lignes,
    '</resources>',
    '',
  ].join('\n');
}
