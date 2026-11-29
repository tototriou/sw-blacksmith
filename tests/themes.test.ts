// Les trois thèmes (docs/03-developpeur/interface/design/themes.md) : Cendre,
// le clair par défaut ; Atelier, le clair au choix ; Forge, le sombre.
//
// Les jetons se lisent dans la feuille elle-même : une couleur n'existe nulle
// part ailleurs, et c'est l'ORDRE des blocs qui décide lequel l'emporte quand
// deux attributs sont posés (`data-theme-clair="atelier"` sous un thème sombre).

import { readFileSync } from 'node:fs';
import { CLE_THEME_CLAIR, choixThemeClair, lireThemeClair, setThemeClair } from '../src/hooks/useTheme';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { egal, faussLocalStorage, ok, titre } from './outils';

type Jetons = Map<string, string>;

const BRUT = readFileSync('src/index.css', 'utf8');
const CSS = BRUT.replace(/\/\*[\s\S]*?\*\//g, '');

// Le corps du bloc qui s'ouvre par `entete`, à la n-ième occurrence. Les blocs
// de thème n'imbriquent rien d'autre que leurs déclarations.
function corps(entete: string, occurrence = 0): { texte: string; debut: number } {
  let debut = -1;
  for (let i = 0; i <= occurrence; i++) debut = CSS.indexOf(entete, debut + 1);
  if (debut < 0) throw new Error(`bloc « ${entete} » introuvable dans la feuille`);
  const ouverture = debut + entete.length;
  return { texte: CSS.slice(ouverture, CSS.indexOf('}', ouverture)), debut };
}

function jetons(texte: string): Jetons {
  return new Map([...texte.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const RACINE = corps('\n:root {');
const ATELIER = corps("\n:root[data-theme-clair='atelier'] {");
const VALEURS_FORGE = corps('\n:root {', 1);
const FORGE_SYSTEME = corps("\n  :root:not([data-theme='light']) {");
const FORGE_FORCE = corps("\n:root[data-theme='dark'] {");

const cendre = jetons(RACINE.texte);
const atelier = new Map([...cendre, ...jetons(ATELIER.texte)]);
// Forge tel qu'il s'applique : chaque jeton que le déclencheur renvoie à sa
// variable `--forge-*`, résolu.
const valeursForge = jetons(VALEURS_FORGE.texte);
const forge = new Map(cendre);
for (const [nom, valeur] of jetons(FORGE_FORCE.texte)) {
  const renvoi = valeur.match(/^var\(--(forge-[a-z0-9-]+)\)$/);
  forge.set(nom, renvoi ? (valeursForge.get(renvoi[1]) ?? valeur) : valeur);
}

const canaux = (valeur: string | undefined): number[] | null => {
  const m = valeur?.match(/^(\d+) (\d+) (\d+)$/);
  return m ? m.slice(1).map(Number) : null;
};
const lineaire = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (c: number[]) => 0.2126 * lineaire(c[0]) + 0.7152 * lineaire(c[1]) + 0.0722 * lineaire(c[2]);
function contraste(theme: Jetons, a: string, b: string): number {
  const [x, y] = [canaux(theme.get(a)), canaux(theme.get(b))];
  if (!x || !y) return 0;
  const [clair, fonce] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (clair + 0.05) / (fonce + 0.05);
}

const SURFACES = ['bg', 'panel', 'panel2'];
const TEXTE = ['ink', 'ink-dim', 'ink-dimmer', 'accent-lisible', 'good', 'warn', 'bad'];
const ELEMENTS = ['fire', 'water', 'wind', 'light', 'dark', 'unknown'];
const APLATS = ['star', 'pal-1', 'pal-2', 'pal-3', 'pal-4', 'pal-5', 'pal-6'];

export function testThemesBlocs() {
  titre('thèmes · Cendre par défaut, Atelier au choix, Forge par-dessus');

  const propres = jetons(ATELIER.texte);
  ok(propres.size > 0 && [...propres.values()].every((v) => canaux(v) !== null), 'Atelier ne pose que des couleurs, en canaux');
  egal([...propres.keys()].filter((nom) => !cendre.has(nom)), [], 'Atelier ne redéfinit que des jetons que Cendre définit');
  egal([...propres].filter(([nom, valeur]) => cendre.get(nom) === valeur).map(([nom]) => nom), [], 'Atelier ne répète pas une valeur que Cendre a déjà');

  // ⚠️ Les trois sélecteurs ont la même spécificité : c'est la place dans la
  // feuille qui fait gagner Forge quand `data-theme-clair="atelier"` reste
  // posé sous un thème sombre.
  ok(ATELIER.debut > RACINE.debut && ATELIER.debut < FORGE_SYSTEME.debut && ATELIER.debut < FORGE_FORCE.debut, 'le bloc d’Atelier vient avant les deux déclencheurs de Forge');
  const sombres = jetons(FORGE_FORCE.texte);
  egal([...propres.keys()].filter((nom) => !sombres.has(nom)), [], 'tout jeton d’Atelier est repris par Forge : aucun ne traverse en sombre');
  egal([...jetons(FORGE_SYSTEME.texte)], [...sombres], 'sombre du système et sombre forcé : les mêmes déclarations');
  egal([...sombres].filter(([, valeur]) => !/^var\(--forge-[a-z0-9-]+\)$/.test(valeur)).map(([nom]) => nom), [], 'Forge ne pose aucune valeur dans ses déclencheurs : chacune renvoie à une variable `--forge-*`');

  // L'application de bureau habille sa fenêtre de la PREMIÈRE déclaration de
  // ces trois jetons (scripts/construire-bureau.mjs) : celle du clair par défaut.
  for (const nom of ['bg', 'bar', 'ink']) {
    egal(BRUT.match(new RegExp(`--${nom}:\\s*(\\d+ \\d+ \\d+)\\s*;`))?.[1], cendre.get(nom), `première déclaration de --${nom} : celle de Cendre`);
  }
}

export function testThemesContrastes() {
  titre('thèmes · contrastes tenus par chaque thème');
  for (const [nom, theme] of [['Cendre', cendre], ['Atelier', atelier], ['Forge', forge]] as const) {
    const sous = (seuil: number, paires: [string, string][]) =>
      paires.filter(([a, b]) => contraste(theme, a, b) < seuil).map(([a, b]) => `${a} sur ${b} : ${contraste(theme, a, b).toFixed(2)}`);
    egal(sous(4.5, TEXTE.flatMap((t) => SURFACES.map((s): [string, string] => [t, s]))), [], `${nom} : le texte tient 4,5 sur les trois surfaces`);
    egal(
      sous(4.5, [...ELEMENTS.map((e): [string, string] => [`el-${e}`, 'panel']), ['star', 'panel']]),
      [],
      `${nom} : les éléments et le laiton tiennent 4,5 sur panel`,
    );
    egal(
      sous(4.5, [['accent-lisible', 'accent-soft'], ['good', 'good-soft'], ['warn', 'warn-soft'], ['bad', 'bad-soft'], ['accent-ink', 'accent'], ['accent-ink', 'accent-hover'], ['accent-ink', 'accent-appui'], ['bad-ink', 'bad']]),
      [],
      `${nom} : chaque couleur tient 4,5 sur son fond doux, chaque libellé sur son aplat`,
    );
    egal(sous(4.5, ELEMENTS.map((e): [string, string] => ['ink', `el-${e}-soft`])), [], `${nom} : l’encre tient 4,5 sur les fonds doux d’élément`);
    egal(
      sous(4.5, ['ink', 'ink-dim', 'ink-dimmer', 'warn'].flatMap((t) => ['equipe-a', 'equipe-b'].map((b): [string, string] => [t, b]))),
      [],
      `${nom} : les encres tiennent 4,5 sur les deux bandes d’équipes`,
    );
    ok(contraste(theme, 'panel2', 'panel') >= 1.1, `${nom} : panel2 se détache de panel (${contraste(theme, 'panel2', 'panel').toFixed(2)})`);
    // Le contour du monstre affiché porte un état : 3,0 sur sa bande d'équipe.
    egal(sous(3, [['equipe-a-trait', 'equipe-a'], ['equipe-b-trait', 'equipe-b']]), [], `${nom} : le contour du monstre affiché tient 3,0 sur sa bande d’équipe`);
  }
  // Ce qui fait de Cendre un autre thème qu'Atelier : la teinte chaude de Forge
  // (le rouge n'y est jamais sous le bleu), mais au plus moitié moins de
  // couleur que le papier d'Atelier.
  const teinte = (theme: Jetons, s: string) => {
    const c = canaux(theme.get(s))!;
    return c[0] - c[2];
  };
  for (const s of ['bg', 'bar', 'panel', 'panel2', 'border', 'border-soft']) {
    ok(teinte(cendre, s) >= 0 && teinte(cendre, s) <= teinte(atelier, s) / 2, `Cendre : ${s} est chaud, et au plus moitié moins teinté qu’en Atelier (${teinte(cendre, s)} pour ${teinte(atelier, s)})`);
  }
  // La braise vive : Atelier garde la valeur de Forge ; celle de Cendre est
  // compensée pour le fond clair, où le même orange paraît plus sombre et plus
  // rouge — plus claire, donc, et moins rouge (le vert monte, le rouge reste).
  egal(['accent', 'accent-appui'].map((j) => atelier.get(j)), ['accent', 'accent-appui'].map((j) => forge.get(j)), 'Atelier : la braise vive de Forge, et son appui');
  const [braise, braiseForge] = [canaux(cendre.get('accent'))!, canaux(forge.get('accent'))!];
  ok(luminance(braise) > luminance(braiseForge) && braise[0] === braiseForge[0] && braise[1] > braiseForge[1], `Cendre : une braise vive plus claire et moins rouge que celle de Forge (${cendre.get('accent')} pour ${forge.get('accent')})`);
  for (const [nom, theme] of [['Cendre', cendre], ['Atelier', atelier]] as const) {
    egal([theme.get('logo-cristal-clair'), theme.get('logo-cristal')], [theme.get('accent'), theme.get('accent-hover')], `${nom} : le cristal du logo suit la braise vive et son survol`);
  }
  // Les aplats (barres des résumés, interrupteurs) : en clair, la couleur du
  // TEXTE est trop foncée pour un aplat. Chaque `*-aplat` y est plus clair que
  // elle, et se détache encore de la piste des barres ; en Forge, c'est elle.
  for (const [nom, theme] of [['Cendre', cendre], ['Atelier', atelier]] as const) {
    egal(
      APLATS.filter((j) => contraste(theme, `${j}-aplat`, 'panel2') < 1.9 || luminance(canaux(theme.get(`${j}-aplat`))!) <= luminance(canaux(theme.get(j))!)),
      [],
      `${nom} : chaque aplat est plus clair que sa couleur de texte, et tient 1,9 sur panel2`,
    );
  }
  egal(APLATS.map((j) => forge.get(`${j}-aplat`)), APLATS.map((j) => forge.get(j)), 'Forge : un aplat a la valeur de sa couleur de texte');
  // Le doré des symboles de set : clair sur le charbon ; sur une carte claire,
  // il reste doré (au plus un dixième d'éclat en moins) et c'est un liseré qui
  // le détache. Accentué, il contraste un cran de plus avec son fond. Sur l'aplat
  // de braise, le même orange partout, c'est le doré de Forge dans les trois thèmes.
  const eclat = (theme: Jetons, jeton: string) => Number(theme.get(jeton)?.match(/brightness\(([\d.]+)\)/)?.[1]);
  const lisere = (theme: Jetons, jeton: string) => /drop-shadow\(/.test(theme.get(jeton) ?? '');
  for (const [nom, theme] of [['Cendre', cendre], ['Atelier', atelier]] as const) {
    ok(
      eclat(theme, 'filtre-glyphe-set') < eclat(forge, 'filtre-glyphe-set') && eclat(theme, 'filtre-glyphe-set-accentue') < eclat(theme, 'filtre-glyphe-set'),
      `${nom} : un symbole de set plus soutenu qu’en Forge, et plus soutenu encore accentué`,
    );
    ok(eclat(theme, 'filtre-glyphe-set') >= eclat(forge, 'filtre-glyphe-set') - 0.1, `${nom} : un symbole de set qui reste doré, pas un or foncé`);
    ok(lisere(theme, 'filtre-glyphe-set') && lisere(theme, 'filtre-glyphe-set-accentue'), `${nom} : un liseré détache le symbole du fond clair`);
  }
  ok(eclat(forge, 'filtre-glyphe-set-accentue') > eclat(forge, 'filtre-glyphe-set'), 'Forge : un symbole de set plus clair accentué');
  ok(!lisere(forge, 'filtre-glyphe-set') && !lisere(forge, 'filtre-glyphe-set-accentue'), 'Forge : pas de liseré, le charbon suffit');
  egal([cendre, atelier, forge].map((t) => t.get('filtre-glyphe-set-aplat')), Array(3).fill(forge.get('filtre-glyphe-set')), 'sur l’aplat de braise : le doré de Forge dans les trois thèmes');
}

export function testThemeClairReglage() {
  titre('thèmes · le réglage « Thème clair »');
  egal([null, '', 'cendre', 'atelier', 'forge', 'ATELIER'].map(lireThemeClair), ['cendre', 'cendre', 'cendre', 'atelier', 'cendre', 'cendre'], 'toute valeur autre qu’« atelier » vaut Cendre');
  egal(choixThemeClair(fr).map((c) => [c.key, c.label, c.hint]), [['cendre', 'Cendre', 'Pierre claire, encre charbon'], ['atelier', 'Atelier', 'Papier chaud, encre chaude']], 'deux choix, Cendre en premier');
  egal(choixThemeClair(en).map((c) => [c.key, c.label, c.hint]), [['cendre', 'Cendre', 'Pale stone, charcoal ink'], ['atelier', 'Atelier', 'Warm paper, warm ink']], 'en anglais : les mêmes noms, l’aide traduite');

  // Le script d'index.html pose l'attribut avant la première peinture, par la
  // même clé et la même valeur que le hook.
  const index = readFileSync('index.html', 'utf8');
  ok(index.includes(`localStorage.getItem('${CLE_THEME_CLAIR}') === 'atelier'`) && index.includes("setAttribute('data-theme-clair', 'atelier')"), 'index.html lit la même clé, et pose le même attribut');

  const mem = faussLocalStorage({});
  const attributs = new Map<string, string>();
  const avant = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    documentElement: {
      setAttribute: (nom: string, valeur: string) => void attributs.set(nom, valeur),
      removeAttribute: (nom: string) => void attributs.delete(nom),
    },
  };
  try {
    setThemeClair('atelier');
    egal([mem.get(CLE_THEME_CLAIR), attributs.get('data-theme-clair')], ['atelier', 'atelier'], 'Atelier : écrit, et posé sur la racine');
    setThemeClair('cendre');
    egal([mem.get(CLE_THEME_CLAIR), attributs.has('data-theme-clair')], ['cendre', false], 'Cendre : écrit, et l’attribut retiré (le `:root` nu)');
  } finally {
    (globalThis as { document?: unknown }).document = avant;
  }
}
