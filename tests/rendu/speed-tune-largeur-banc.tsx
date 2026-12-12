import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import SpeedTuningSection from '../../src/components/outils/SpeedTuningSection';
import { amorcerMemoire } from '../../src/hooks/useStickyState';
import { ligneVierge } from '../../src/lib/speedTuneLignes';
import type { Monster } from '../../src/types';

// Le speed tuning avec une équipe et un adversaire, monté dans la largeur de
// la page (16 px de marge de chaque côté, comme dans l'app) : ce que la page
// mesure au format mobile et à la souris (speed-tune-largeur.test.ts).

const monstres: Monster[] = [
  [1, 'Chilling', 101], [2, 'Tarq', 115], [3, 'Susano', 107], [4, 'Lushen', 103],
].map(([id, name, speed]) => ({ id: id as number, com2usId: 10200 + (id as number), name: name as string, element: 'water', archetype: 'attack',
  stars: 6, naturalStars: 5, secondAwaken: false, image: null,
  stats: { hp: 10000, attack: 800, defense: 700, speed: speed as number, critRate: 15, critDamage: 50, resistance: 15, accuracy: 0 }, leaderSkill: null }));

const pause = () => new Promise((r) => setTimeout(r, 80));
const visible = (e: Element) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
const carte = (titre: string) => [...document.querySelectorAll<HTMLElement>('section')]
  .find((s) => visible(s) && s.firstElementChild?.textContent?.trim().startsWith(titre));

export async function scenario(telephone: boolean): Promise<[boolean, string][]> {
  // Les valeurs les plus larges qu'une case porte : −100 % de barre, −30 % de vitesse.
  amorcerMemoire({ 'speedTune.lignes': [
    ...monstres.slice(0, 3).map((m, i) => ({ ...ligneVierge(m, 'allie'), ...(i === 0 ? { atbMod: { 2: -100 }, speedMod: { 2: -30 } } : {}) })),
    ligneVierge(monstres[3], 'ennemi'),
  ] });
  const hote = document.getElementById('racine')!;
  hote.className = 'px-4';
  // Au téléphone, la largeur du plus étroit des écrans visés (360 px), quelle
  // que soit la fenêtre du navigateur de test.
  if (telephone) hote.style.maxWidth = '360px';
  flushSync(() => createRoot(hote).render(
    <SpeedTuningSection allMonsters={monstres} siegeDefenseTeams={[]} siegeOffenseTeams={[]} />,
  ));
  for (let i = 0; i < 40 && document.querySelectorAll('table').length < 3; i++) await pause();
  await pause();

  const preuves: [boolean, string][] = [];
  const ecran = Math.min(document.documentElement.clientWidth, hote.getBoundingClientRect().right);
  const tables = [...document.querySelectorAll<HTMLTableElement>('table')];
  preuves.push([tables.length === 3, `les trois tableaux sont montés (${tables.length})`]);
  const ordre = carte('Ordre des sorts'), analyse = carte('Analyse');
  preuves.push([!!ordre && !!analyse, 'les cards « Ordre des sorts » et « Analyse » sont montées']);
  if (tables.length !== 3 || !ordre || !analyse) return preuves;
  const ro = ordre.getBoundingClientRect(), ra = analyse.getBoundingClientRect();
  const colonnes = tables.map((t) => Math.round(t.querySelector('thead th')!.getBoundingClientRect().width));
  const ticks = tables.map((t) => Math.round(t.querySelectorAll('thead th')[1].getBoundingClientRect().width));
  // Rien de rogné dans une case de tick : ni un nombre, ni une saisie, ni un contrôle.
  const rognes = tables.flatMap((t) => [...t.querySelectorAll('tbody td')].flatMap((td) => {
    const r = td.getBoundingClientRect();
    const pb: string[] = [];
    for (const champ of td.querySelectorAll('input')) if (champ.value && champ.scrollWidth > champ.clientWidth + 1) pb.push(`saisie rognée « ${champ.value} »`);
    for (const el of td.querySelectorAll('div, button, input')) {
      const b = el.getBoundingClientRect();
      if (b.width > 0 && (b.left < r.left - 0.5 || b.right > r.right + 0.5)) pb.push(`contrôle hors de sa case (${el.tagName.toLowerCase()})`);
    }
    const texte = td.firstChild?.nodeType === 3 ? td.firstChild : null;
    if (texte?.textContent?.trim()) {
      const plage = document.createRange();
      plage.selectNodeContents(texte);
      const rects = [...plage.getClientRects()].filter((x) => x.width > 0);
      if (rects.length > 1 || rects.some((x) => x.left < r.left + 1 || x.right > r.right - 1)) pb.push(`nombre à l’étroit « ${texte.textContent.trim()} »`);
    }
    return pb;
  }));
  const saisies = [...document.querySelectorAll<HTMLInputElement>('tbody td input')].map((c) => c.value).filter(Boolean);
  preuves.push([saisies.includes('-100') && saisies.includes('-30'), `les cases portent leurs valeurs les plus larges (${[...new Set(saisies)].join(', ')})`]);
  preuves.push([rognes.length === 0, `rien de rogné dans les cases de tick (${[...new Set(rognes)].slice(0, 3).join(' ; ') || 'aucun défaut'})`]);
  // Les colonnes de ticks ENTIÈRES dans le cadre de chaque tableau.
  const ticksVus = tables.map((t) => {
    const cadre = t.parentElement!.getBoundingClientRect();
    return [...t.querySelectorAll('thead th')].slice(1).filter((th) => th.getBoundingClientRect().right <= cadre.right + 0.5).length;
  });

  if (!telephone) {
    preuves.push([colonnes.every((c) => c === 210), `à la souris, la première colonne garde ses 210 px (${colonnes.join(', ')})`]);
    preuves.push([ticks.every((c) => c === 92), `à la souris, une colonne de tick garde ses 92 px (${ticks.join(', ')})`]);
    preuves.push([Math.abs(ro.top - ra.top) < 1 && ra.left >= ro.right, 'à la souris, « Ordre des sorts » et « Analyse » restent côte à côte']);
    preuves.push([ro.width >= 440 && ra.width >= 440, `à la souris, chacune garde sa largeur plancher (${Math.round(ro.width)}, ${Math.round(ra.width)})`]);
    return preuves;
  }

  const fenetre = document.documentElement.clientWidth;
  preuves.push([document.documentElement.scrollWidth <= fenetre && hote.scrollWidth <= hote.clientWidth, `la page n’est pas plus large que l’écran (${hote.scrollWidth} px pour ${hote.clientWidth})`]);
  preuves.push([ro.right <= ecran && ra.right <= ecran, `« Ordre des sorts » et « Analyse » tiennent dans l’écran (${Math.round(ro.right)}, ${Math.round(ra.right)} pour ${ecran})`]);
  preuves.push([ra.top >= ro.bottom, '« Analyse » passe sous « Ordre des sorts »']);
  preuves.push([colonnes.every((c) => c === 64), `la première colonne des trois tableaux fait 64 px (${colonnes.join(', ')})`]);
  preuves.push([ticks.every((c) => c === 65), `une colonne de tick fait 65 px, la même dans les trois tableaux (${ticks.join(', ')})`]);
  preuves.push([ticksVus.every((n) => n === 4), `quatre ticks entiers visibles dans chaque tableau, sur un écran de 360 px (${ticksVus.join(', ')})`]);
  // Rien ne sort de la première colonne : ni le nom, ni la ligne du camp.
  const hors = tables.flatMap((t) => [...t.querySelectorAll('tbody th')].flatMap((th) => {
    const r = th.getBoundingClientRect();
    return [...th.querySelectorAll('span, svg, img')].filter((e) => visible(e) && (e.getBoundingClientRect().right > r.right + 0.5 || e.getBoundingClientRect().left < r.left - 0.5))
      .map(() => th.textContent?.trim() ?? '');
  }));
  preuves.push([hors.length === 0, `rien ne sort de la première colonne (${[...new Set(hors)].join(', ') || 'aucun défaut'})`]);
  const noms = [...tables[1].querySelectorAll('tbody th')].map((th) => [...th.querySelectorAll('span.truncate')].filter(visible).map((s) => s.textContent?.trim()).join('|'));
  preuves.push([noms.join(' ; ') === 'Équipe ; Chilling ; Tarq ; Susano ; En face ; Lushen', `la colonne étroite nomme chaque ligne : ${noms.join(' ; ')}`]);
  // Dans l'ordre des sorts, le nom reste lisible : c'est le choix du sort qui passe à la ligne.
  const nomsOrdre = [...ordre.querySelectorAll<HTMLElement>('li > span.truncate')];
  preuves.push([nomsOrdre.length === 3 && nomsOrdre.every((n) => n.scrollWidth <= n.clientWidth && n.clientWidth >= 96),
    `ordre des sorts : chaque nom entier, sur 96 px au moins (${nomsOrdre.map((n) => n.clientWidth).join(', ')})`]);
  // L'explication d'une grille passe sous son titre.
  const tete = tables[1].parentElement!.previousElementSibling as HTMLElement;
  const [, titreGrille, explication] = [...tete.children].map((e) => e.getBoundingClientRect());
  preuves.push([explication.top >= titreGrille.bottom - 0.5, 'l’explication d’une grille passe sous son titre']);
  return preuves;
}
