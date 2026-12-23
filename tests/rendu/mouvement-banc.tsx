import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import MobileSheet from '../../src/ui/MobileSheet';
import MobileNavSheet from '../../src/components/MobileNavSheet';
import MobileTabs, { OngletMobile } from '../../src/components/MobileTabs';
import type { SidebarSection } from '../../src/components/Sidebar';
import HomePage from '../../src/pages/HomePage';
import ComingSoon from '../../src/pages/ComingSoon';

// Les entrées et les sorties de l'app, jouées au téléphone (mouvement.test.ts).
// ⚠️ On lit les transitions que le navigateur a lancées (`getAnimations()`),
// jamais une position après tant de millisecondes : une machine lente en
// donnerait une autre.

const image = () => new Promise((r) => requestAnimationFrame(r));
const attendre = async (lire: () => boolean) => {
  for (let i = 0; i < 100 && !lire(); i++) await new Promise((r) => setTimeout(r, 30));
  return lire();
};
const dialogues = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')];
const panneau = () => dialogues()[0] ?? null;
const voile = () => document.querySelector<HTMLElement>('body > [role="presentation"]');
// « opacity 150 » : ce qui bouge sur l'élément, et en combien de temps.
const mouvements = (e: Element | null) =>
  (e?.getAnimations() ?? [])
    .map((a) => `${(a as CSSTransition).transitionProperty ?? (a as CSSAnimation).animationName} ${Math.round(Number(a.effect!.getTiming().duration))}`)
    .sort().join(', ');
const finir = (e: Element | null) => e?.getAnimations().forEach((a) => a.finish());
const haut = (e: Element) => Math.round(e.getBoundingClientRect().top);
const decalageX = (e: Element) => new DOMMatrix(getComputedStyle(e).transform).e;

const lien = (key: string) => ({ key, label: key, hash: `#/${key}`, icon: null, actif: false });
const COMPTE = {
  titre: 'Compte', icon: null,
  groupes: [
    { titre: 'Runes', icone: null, liens: ['Liste', 'Résumé', 'Courbes', 'Sets', 'Meules'].map(lien) },
    { titre: 'Artéfacts', icone: null, liens: ['Box', 'Tops'].map(lien) },
  ],
} as unknown as SidebarSection;

export async function scenario(reduit: boolean): Promise<[boolean, string][]> {
  const preuves: [boolean, string][] = [];
  const egaux = (vu: unknown, voulu: unknown, m: string) => preuves.push([JSON.stringify(vu) === JSON.stringify(voulu), `${m} (${JSON.stringify(vu)})`]);
  const racine = createRoot(document.getElementById('racine')!);
  const rendre = (e: React.ReactNode) => flushSync(() => racine.render(e));
  try {
    // ── Le panneau montant ──────────────────────────────────────────────────
    const feuille = (ouvert: boolean, titre: string, lignes: number, centre = false) => (
      <MobileSheet ouvert={ouvert} onFermer={() => {}} titre={titre} centre={centre}>
        {Array.from({ length: lignes }, (_, i) => <p key={i} style={{ height: 40 }}>{titre} {i}</p>)}
      </MobileSheet>
    );
    rendre(feuille(false, 'A', 5));
    egaux(dialogues().length, 0, 'fermé, le panneau n’est pas dans la page');
    rendre(feuille(true, 'A', 5));
    egaux(mouvements(voile()), 'opacity 150', 'à l’ouverture, le voile fond en 150 ms');
    egaux(mouvements(panneau()), reduit ? 'transform 0' : 'transform 240', reduit ? 'le panneau est là d’emblée' : 'le panneau monte en 240 ms');
    if (!reduit) egaux(haut(panneau()!), innerHeight, 'il part du bas de l’écran');
    finir(panneau()); finir(voile());
    const hauteur = panneau()!.getBoundingClientRect().height;
    egaux(Math.round(panneau()!.getBoundingClientRect().bottom), innerHeight, 'il finit posé sur le bas de l’écran');
    egaux(panneau()!.style.height, `${hauteur}px`, 'sa hauteur est figée');
    egaux(hauteur > 200, true, 'mesurée sur le contenu entier');
    egaux(document.body.style.position, 'fixed', 'ouvert, la page derrière ne défile plus');

    // La sortie : l'appelant n'a plus ni titre ni contenu à donner.
    rendre(feuille(false, '', 0));
    await image();
    egaux([panneau()?.getAttribute('aria-label'), panneau()?.querySelectorAll('p').length], ['A', 5], 'refermé, il sort avec son titre et son contenu');
    egaux(panneau()!.getBoundingClientRect().height, hauteur, 'et sa hauteur');
    egaux(document.body.style.position, '', 'la page défile dès la fermeture');
    egaux(getComputedStyle(panneau()!).pointerEvents, 'none', 'le panneau qui sort ne prend plus les appuis');
    egaux(getComputedStyle(voile()!).pointerEvents, 'auto', 'le voile couvre encore la page');

    // Rouvert en pleine sortie.
    const noeud = panneau();
    rendre(feuille(true, 'B', 3));
    egaux(panneau() === noeud && dialogues().length === 1, true, 'rouvert pendant la sortie, c’est le même panneau');
    await new Promise((r) => setTimeout(r, 400));
    egaux([dialogues().length, panneau()?.getAttribute('aria-label'), panneau()?.querySelectorAll('p').length], [1, 'B', 3], 'il reste ouvert, sur son nouveau contenu');
    egaux([Math.round(panneau()!.getBoundingClientRect().bottom), getComputedStyle(panneau()!).pointerEvents, getComputedStyle(voile()!).opacity], [innerHeight, 'auto', '1'], 'à sa place, et il répond');
    egaux(Math.round(hauteur - panneau()!.getBoundingClientRect().height), 80, 're-mesuré sur ses deux lignes de moins');
    rendre(feuille(false, 'B', 3));
    egaux(await attendre(() => dialogues().length === 0 && !voile()), true, 'la sortie finie, plus rien dans la page');
    rendre(feuille(true, 'B', 3));
    finir(panneau());
    egaux(panneau()!.style.height !== '', true, 'rouvert à la même hauteur, elle est figée de nouveau');
    rendre(feuille(false, 'B', 3));
    await attendre(() => dialogues().length === 0);

    // ── Le panneau centré ───────────────────────────────────────────────────
    const ecart = () => { const r = panneau()!.getBoundingClientRect(); return Math.round(Math.abs(r.top + r.height / 2 - innerHeight / 2)); };
    rendre(feuille(true, 'C', 3, true));
    egaux(ecart(), 0, 'le panneau centré paraît au centre');
    egaux(mouvements(panneau()).split(', ').filter((m) => !reduit || !m.startsWith('transform')), reduit ? ['opacity 240'] : ['opacity 240', 'transform 240'], reduit ? 'en fondu seul' : 'en fondu et à l’échelle, en 240 ms');
    const large = panneau()!.offsetWidth;
    egaux(Math.round(100 * panneau()!.getBoundingClientRect().width / large), reduit ? 100 : 96, 'l’échelle de départ');
    finir(panneau());
    egaux([ecart(), Math.round(panneau()!.getBoundingClientRect().width)], [0, large], 'il y reste, à sa taille');
    rendre(feuille(false, 'C', 3, true));
    finir(panneau());
    egaux(ecart(), 0, 'et en sort');
    egaux(await attendre(() => dialogues().length === 0), true, 'puis disparaît');

    // ── Les deux temps du panneau de navigation ────────────────────────────
    rendre(<MobileNavSheet section={COMPTE} onFermer={() => {}} />);
    const niveaux = () => [...panneau()!.querySelectorAll('nav')].map((n) => n.parentElement!);
    const entree = (nom: string, dans: Element = panneau()!) => [...dans.querySelectorAll<HTMLElement>('nav a, nav button')].find((e) => e.textContent === nom)!;
    egaux(niveaux().map(mouvements), [''], 'à l’ouverture, la liste ne glisse pas');
    finir(panneau());
    const premiere = panneau()!.getBoundingClientRect().height;
    flushSync(() => entree('Runes').click());
    const [racineListe, groupe] = niveaux();
    egaux(niveaux().length, 2, 'en descendant, les deux listes sont là');
    egaux([getComputedStyle(racineListe).position, getComputedStyle(groupe).position], ['absolute', 'static'], 'la sortante hors du flux');
    egaux(Math.round(panneau()!.getBoundingClientRect().height - premiere), 4 * 52, 'le panneau prend la hauteur de la seule entrante (six rangées contre deux)');
    const opacites = (e: Element) => mouvements(e).split(', ').filter((m) => !reduit || !m.startsWith('transform'));
    egaux([opacites(racineListe), opacites(groupe)], Array(2).fill(reduit ? ['opacity 180'] : ['opacity 180', 'transform 180']), 'elles se croisent en 180 ms');
    egaux(decalageX(groupe), reduit ? 0 : 8, reduit ? 'sans déplacement' : 'l’entrante vient de la droite, à 8 px');
    finir(racineListe);
    egaux(decalageX(racineListe), reduit ? 0 : -8, reduit ? 'la sortante non plus' : 'la sortante part vers la gauche');
    // Remonter avant la fin.
    flushSync(() => entree('Compte', groupe).click());
    egaux(niveaux()[0] === racineListe && niveaux()[1] === groupe, true, 'remonter aussitôt reprend les mêmes listes');
    egaux(panneau()!.getBoundingClientRect().height, premiere, 'le panneau revient à sa première hauteur');
    egaux(await attendre(() => niveaux().length === 1), true, 'une seule liste à la fin');
    await image();
    finir(niveaux()[0]);
    egaux([getComputedStyle(niveaux()[0]).opacity, decalageX(niveaux()[0]), !!entree('Artéfacts')], ['1', 0, true], 'la première, à sa place');
    // Fermé depuis le second temps : l'appelant passe `null`.
    flushSync(() => entree('Runes').click());
    await attendre(() => niveaux().length === 1);
    rendre(<MobileNavSheet section={null} onFermer={() => {}} />);
    await image();
    egaux([panneau()?.getAttribute('aria-label'), !!entree('Courbes')], ['Runes', true], 'refermé au second temps, il sort sur le second temps');
    await attendre(() => dialogues().length === 0);

    // ── Le trait des onglets ───────────────────────────────────────────────
    const barre = (actif: number | null) => (
      <MobileTabs onglets={['Un', 'Deux', 'Trois', 'Quatre', 'Cinq'].map((label, i): OngletMobile => ({ key: label, label, hash: `#/${label}`, icon: null, actif: i === actif }))} />
    );
    const trait = () => document.querySelector<HTMLElement>('[data-trait-onglet]');
    const surOnglet = () => {
      const r = trait()!.getBoundingClientRect();
      return [...document.querySelectorAll('nav a')].findIndex((o) => Math.abs(o.getBoundingClientRect().left - r.left) < 1 && Math.abs(o.getBoundingClientRect().width - r.width) < 1);
    };
    rendre(barre(0));
    egaux([surOnglet(), mouvements(trait())], [0, ''], 'le trait paraît sur l’onglet actif, sans glisser');
    const memeTrait = trait();
    rendre(barre(3));
    egaux(mouvements(trait()), reduit ? 'transform 0' : 'transform 200', reduit ? 'il y va d’un coup' : 'il glisse vers le suivant en 200 ms');
    finir(trait());
    egaux([trait() === memeTrait, surOnglet()], [true, 3], 'un seul trait, arrivé sur sa colonne');
    rendre(barre(null));
    egaux(trait(), null, 'hors des cinq sections, pas de trait');
    rendre(barre(1));
    egaux([surOnglet(), mouvements(trait())], [1, ''], 'de retour, il reparaît en place');

    // ── L'accueil et la page à venir ───────────────────────────────────────
    const accueil = (recos: number) => <HomePage stats={{ rta: 0, defense: 0, offense: 0, recos }} onImport={() => {}} />;
    rendre(accueil(1));
    const blocs = [...document.querySelector('#features')!.parentElement!.children];
    const entrees = blocs.map((b) => { const a = b.getAnimations()[0]; const { delay, duration } = a.effect!.getTiming(); return `${(a as CSSAnimation).animationName} ${Math.round(Number(duration))} après ${Math.round(delay!)}`; });
    egaux(entrees, [40, 110, 180, 250, 320].map((d) => `${reduit ? 'voile' : 'montee'} 400 après ${d}`), 'les blocs de l’accueil entrent l’un après l’autre');
    egaux(getComputedStyle(blocs[blocs.length - 1]).opacity, '0', 'le dernier attend son tour, caché');
    blocs.forEach(finir);
    egaux(blocs.map((b) => `${getComputedStyle(b).opacity} ${getComputedStyle(b).transform}`), blocs.map(() => '1 none'), 'puis tous sont là, sans transformation');
    const flottants = [...document.querySelectorAll('#depot div')].flatMap((e) => e.getAnimations()).filter((a) => (a as CSSAnimation).animationName === 'flottement').map((a) => a.effect!.getTiming());
    if (reduit) egaux(flottants.every((t) => t.iterations === 1), true, 'les éléments ne flottent pas');
    else egaux(flottants.map((t) => [Math.round(t.delay!), Math.round(Number(t.duration)), t.iterations === Infinity]), [0, 180, 360, 540, 720].map((d) => [d, 2600, true]), 'les cinq éléments flottent en boucle, décalés');
    rendre(<ComingSoon title="Arène" icon={() => null} />);
    egaux(mouvements(document.querySelector('#racine > div > div')), `${reduit ? 'voile' : 'montee'} 400`, 'la page à venir entre en 400 ms');
  } finally {
    racine.unmount();
  }
  return preuves;
}
