// Preuves au navigateur des filtres d'affichage des résultats de l'Optimizer,
// sur le vrai écran (vrais hooks, vrais composants) : mémorisés par membre
// comme le tri (conservés après une recherche, effacés au changement de
// monstre, rétablis au retour), et branchés jusqu'au classeur.
import { cleMemoireMembre } from '../../src/lib/optimizerMemberStorage';
import { attendreDemandeTest, observerRechercheTest } from './optimizer-classement-banc';
import type { DemandeDeRecherche } from '../../src/workers/runeBuildOptim.worker';
import type { BancEcran } from './optimizer-ecran-preuves';
import type { GearSet } from '../../src/types';
import { computeStats } from '../../src/lib/stats';
import { ajouterObjetCandidat, creerColonnesCandidats, extraireBlocs } from '../../src/lib/candidatsCompacts';
import { setRuneMetric } from '../../src/hooks/useRuneMetric';
import { setFormeResultats } from '../../src/hooks/useFormeResultats';
import { SEUIL_TABLEAU_PX } from '../../src/components/outils/optimizer/TableauResultats';

type Preuves = [boolean, string][];
const visible = (e: Element) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
const bouton = (nom: string, racine: ParentNode = document) => [...racine.querySelectorAll<HTMLButtonElement>('button:not([role="switch"])')]
  .find((e) => visible(e) && (e.textContent?.trim() === nom || e.getAttribute('aria-label') === nom));
const json = (v: unknown) => JSON.stringify(v);

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
const candidatSecond = { runeIds: [101, 102, 103, 104, 105, 106], effTotal: 0,
  stats: [{ key: 'atk', label: 'ATQ', suffix: '', base: 800, bonus: 0, total: 800 }] };
const resultatSecond = { status: 'done', progress: null,
  result: { candidates: [candidatSecond], explored: 1, truncated: false, nearMissByCondition: [], globalNearMiss: null } };
const moyenneDeLaCarte = () => [...document.querySelectorAll<HTMLElement>('[data-carte-resultat] span')]
  .find((s) => visible(s) && s.children.length === 0 && /^Efficience moyenne :/.test(s.textContent?.trim() ?? ''))?.textContent?.trim() ?? '';

/**
 * La carte lit les runes du contexte de la recherche, celles que la borne
 * juge : l'inventaire vivant peut changer sous elle sans changer ce qu'elle
 * écrit.
 */
export async function preuvesCarteContexte(b: BancEcran & { changerRunes: (runes: never[]) => void }): Promise<Preuves> {
  const preuves: Preuves = [];
  await b.geste(() => b.etat().choisirMembre('a', b.second));
  await b.geste(() => b.forcerRecherche(resultatSecond));
  for (let t = 0; t < 100 && !moyenneDeLaCarte(); t++) await attendre(100);
  const avant = moyenneDeLaCarte();
  preuves.push([/Efficience moyenne : \d/.test(avant) && !/: 0\.0%/.test(avant), `carte affichée avec sa mesure (${avant})`]);
  await b.geste(() => b.changerRunes([]));
  await attendre(200);
  const apres = moyenneDeLaCarte();
  preuves.push([apres === avant, `inventaire vidé sous la carte : elle écrit toujours la mesure de ses runes du contexte (${avant} → ${apres})`]);
  return preuves;
}

export async function preuvesFiltresMemoire(b: BancEcran): Promise<Preuves> {
  const preuves: Preuves = [];
  const memoire = () => b.listes().memories.get(cleMemoireMembre('a', b.premier))?.criteres;
  const bornes = { spd: { min: 200, max: null }, cr: { min: null, max: 90 } };
  await b.geste(() => b.etat().setBornesResultats(bornes));
  await b.geste(() => b.etat().setSensTri('asc'));
  preuves.push([json(memoire()?.bornesResultats) === json(bornes) && memoire()?.sensTri === 'asc',
    `saisie : bornes et sens écrits dans la mémoire du membre (${json(memoire()?.bornesResultats)}, ${memoire()?.sensTri})`]);

  await b.geste(() => b.etat().choisirMembre('a', b.second));
  preuves.push([json(b.etat().bornesResultats) === '{}' && b.etat().sensTri === 'desc',
    `changement de monstre : filtres effacés (${json(b.etat().bornesResultats)}, ${b.etat().sensTri})`]);
  await b.geste(() => b.etat().choisirMembre('a', b.premier));
  preuves.push([json(b.etat().bornesResultats) === json(bornes) && b.etat().sensTri === 'asc',
    `retour au monstre : filtres rétablis (${json(b.etat().bornesResultats)}, ${b.etat().sensTri})`]);

  // Une nouvelle recherche : le tri repart de l'objectif en décroissant, les bornes restent.
  const envois: DemandeDeRecherche[] = [], restaurer = observerRechercheTest(envois);
  try {
    await b.geste(() => bouton('Rechercher')!.click());
    await attendreDemandeTest(envois, 1);
    preuves.push([envois.length === 1, 'recherche lancée']);
    preuves.push([json(b.etat().bornesResultats) === json(bornes) && b.etat().sensTri === 'desc' && b.etat().sortBy === 'efficience',
      `après la recherche : bornes conservées, tri de l'objectif en décroissant (${json(b.etat().bornesResultats)}, ${b.etat().sortBy} ${b.etat().sensTri})`]);
  } finally {
    await b.geste(() => b.etat().effacerResultats());
    restaurer();
  }

  // Changement de monstre hors de la liste (bestiaire) : `resetSearch`.
  await b.geste(() => b.etat().resetSearch());
  preuves.push([json(b.etat().bornesResultats) === '{}' && b.etat().sensTri === 'desc',
    `changement de monstre au bestiaire : filtres effacés (${json(b.etat().bornesResultats)})`]);
  preuves.push([json(memoire()?.bornesResultats) === json(bornes),
    'la mémoire du membre garde ses filtres pour son retour']);
  return preuves;
}

// ── L'écran des filtres, dans un état posé ─────────────────────────────────
const enAvant = (e: Element | null | undefined) => !!e && !(e as HTMLElement).className.includes('invisible');
const champ = (nom: string) => [...document.querySelectorAll<HTMLInputElement>(`input[aria-label="${nom}"]`)].find(visible);
const encadreBad = (i: HTMLInputElement | undefined) => !!i && i.closest('div')!.className.includes('border-bad');
const texteDe = (selecteur: string) => [...document.querySelectorAll<HTMLElement>(selecteur)].find(visible)?.textContent?.trim() ?? '';
const telephone = () => innerWidth < 1024;

/**
 * La forme CARTES aux deux formats, dans un état posé par une vraie
 * publication du classeur : bornes contradictoires (minimum de VIT au-dessus
 * de son maximum), et « Dégâts réels » sans sort calculable.
 */
export async function preuvesFiltresEcran(b: BancEcran): Promise<Preuves> {
  const preuves: Preuves = [];
  const format = telephone() ? 'téléphone' : 'bureau';
  await b.geste(() => b.etat().choisirMembre('a', b.second));
  await b.geste(() => b.etat().setBornesResultats({ spd: { min: 220, max: 200 }, degats_reels: { min: 1000, max: null } }));
  await b.geste(() => b.forcerRecherche(resultatSecond));
  for (let t = 0; t < 100 && !texteDe('[data-vue-vide]'); t++) await attendre(100);
  preuves.push([texteDe('[data-vue-vide]') === 'Vue vide : le minimum de VIT (220) dépasse son maximum (200).',
    `${format} : minimum > maximum, vue vide dite à la place des cartes (« ${texteDe('[data-vue-vide]')} »)`]);
  // Espaces de milliers (fine insécable) ramenées à l'espace simple.
  const comptes = texteDe('[data-ligne-comptes]').replace(/\s/g, ' ');
  preuves.push([/^Filtres : 0 visible · 1 masquée/.test(comptes) && comptes.includes('Dégâts réels ≥ 1 000 (inactive)'),
    `${format} : ligne de comptes et résumé, borne sans sort dite inactive (« ${comptes} »)`]);
  const filtrer = bouton("Filtrer l'affichage (2)");
  preuves.push([!!filtrer, `${format} : « Filtrer l'affichage (2) », le nombre de colonnes bornées`]);
  if (telephone()) {
    preuves.push([!document.querySelector('[role="group"][aria-label="Trier les résultats"]') && !bouton('Tableau')
      && !!document.querySelector('select[aria-label="Trier les résultats"]') && !!bouton('Trier du plus petit au plus grand'),
      'téléphone : pas de bande ni de choix cartes / tableau ; la liste de tri et son sens']);
  } else {
    const bande = document.querySelector('[role="group"][aria-label="Trier les résultats"]');
    const tetes = [...(bande?.querySelectorAll('button') ?? [])];
    const vit = tetes.find((t) => t.getAttribute('aria-label')?.startsWith('VIT'));
    const degats = tetes.find((t) => t.getAttribute('aria-label')?.startsWith('Dégâts réels'));
    preuves.push([tetes.length === 11 && enAvant(vit?.querySelector('[data-marque-borne]')) && !enAvant(tetes[0].querySelector('[data-marque-borne]')),
      `bureau : bande de onze têtes, le point « borne posée » sur VIT seulement (${tetes.length} têtes)`]);
    preuves.push([!!degats?.disabled && degats.title === 'Aucun sort calculable pour ce monstre', 'bureau : tête « Dégâts réels » grisée sans sort calculable']);
    preuves.push([!bouton('Cartes') && !bouton('Tableau'), 'bureau : plus de choix cartes / tableau au-dessus des résultats (il est dans les Paramètres)']);
  }
  if (!filtrer) return preuves;
  await b.geste(() => filtrer.click());
  await attendre(300);
  const dialogue = [...document.querySelectorAll('[role="dialog"]')].find((d) => visible(d) && d.textContent?.includes('Masque des builds déjà trouvés'));
  preuves.push([!!dialogue, `${format} : « Filtrer l'affichage » ouvre ${telephone() ? 'le panneau' : 'le flottant'} de la grille Min / Max`]);
  preuves.push([encadreBad(champ('VIT minimum affiché')) && encadreBad(champ('VIT maximum affiché')) && !encadreBad(champ('PV minimum affiché')),
    `${format} : les deux champs de VIT en ton « bad », les autres neutres`]);
  preuves.push([!!champ('Dégâts réels minimum affiché')?.disabled && champ('Dégâts réels minimum affiché')?.value === '1000',
    `${format} : borne de Dégâts réels gardée, inactive (champ grisé)`]);
  // « Stats de base exclues » de la grille : le réglage d'affichage du
  // tableau, parti de celui des conditions ; la borne reste en total dans le classeur.
  const BASE_FILTRES = 'Stats de base exclues des filtres PV/ATQ/DEF/VIT';
  const interrupteur = () => interrupteurNomme(BASE_FILTRES);
  const coche = () => interrupteur()?.getAttribute('aria-checked') === 'true';
  const vitMinCartes = () => champ('VIT minimum affiché')?.value ?? '';
  const exclueRecherche = b.etat().excludeBase;
  preuves.push([!!interrupteur() && coche() === exclueRecherche,
    `${format}, cartes : « Stats de base exclues » dans la grille, au départ comme les conditions (${coche()})`]);
  if (coche()) await b.geste(() => interrupteur()!.click());
  preuves.push([!coche() && vitMinCartes() === '220', `${format}, cartes : désactivé, VIT ≥ 220 écrite en total (« ${vitMinCartes()} »)`]);
  await b.geste(() => interrupteur()!.click());
  const enBonusCartes = vitMinCartes(), baseVitCartes = 220 - Number(enBonusCartes);
  preuves.push([coche() && enBonusCartes !== '' && baseVitCartes > 0,
    `${format}, cartes : activé, la même borne écrite sans la base (« ${enBonusCartes} »)`]);
  preuves.push([json(b.etat().bornesResultats.spd) === json({ min: 220, max: 200 }), `${format}, cartes : la borne du classeur reste en total`]);
  await b.geste(() => saisirChamp(champ('VIT minimum affiché')!, '130'));
  await attendre(100);
  preuves.push([json(b.etat().bornesResultats.spd) === json({ min: 130 + baseVitCartes, max: 200 }),
    `${format}, cartes : 130 saisi sans la base, le classeur garde ${130 + baseVitCartes} — ${json(b.etat().bornesResultats.spd)}`]);
  await b.geste(() => saisirChamp(champ('VIT minimum affiché')!, enBonusCartes));
  await attendre(100);
  preuves.push([b.etat().excludeBase === exclueRecherche, `${format}, cartes : « Stats de base exclues » des conditions inchangé`]);
  if (coche() !== exclueRecherche) await b.geste(() => interrupteur()!.click());
  if (!telephone()) {
    // Le choix de forme : un réglage des Paramètres, écrit dans sa clé, relu
    // par la page (qui range ses réglages pour lui laisser la place).
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await attendre(100);
    await b.geste(() => setFormeResultats('tableau'));
    await attendre(300);
    const tableauVu = [...document.querySelectorAll('[data-tableau-resultats]')].some(visible);
    const racine = document.querySelector('[data-forme-resultats]');
    const largeurResultats = racine?.getBoundingClientRect().width ?? 0;
    preuves.push([largeurResultats > 0 && tableauVu === (largeurResultats >= SEUIL_TABLEAU_PX),
      `bureau : tableau visible exactement quand sa colonne atteint ${SEUIL_TABLEAU_PX} px (${Math.round(largeurResultats)} px)`]);
    preuves.push([racine?.getAttribute('data-forme-resultats') === 'tableau' && localStorage.getItem('swblacksmith-optimizer-resultats-forme-v1') === 'tableau',
      `bureau : « Tableau » choisi et mémorisé (${localStorage.getItem('swblacksmith-optimizer-resultats-forme-v1')})`]);
    // La colonne des résultats peut être étroite même dans une fenêtre de
    // bureau : le tableau choisi garde alors les cartes et dit pourquoi.
    // Le même scénario est rejoué à 2560 px pour les contrôles du tableau.
    if (!tableauVu) {
      preuves.push([[...document.querySelectorAll('[data-tableau-trop-etroit]')].some(visible)
        && !bouton('Stats totales') && !bouton('Stats bonus'), 'colonne étroite : cartes et raison visibles, aucun contrôle propre au tableau']);
      await b.geste(() => setFormeResultats('cartes'));
      await b.geste(() => b.forcerRecherche(null));
      return preuves;
    }
    // « Stats totales / Stats bonus » : deux choix exclusifs, avec le tableau seulement ;
    // la borne, gardée en total par le classeur, s'écrit dans le choix courant.
    const presse = (nom: string) => bouton(nom)?.getAttribute('aria-pressed') === 'true';
    const vitMin = () => champ('VIT minimum affiché')?.value ?? '';
    // Le départ suit « Stats de base exclues » (exclues par défaut : Stats bonus).
    const depart = b.etat().excludeBase ? 'Stats bonus' : 'Stats totales';
    preuves.push([!!bouton('Stats totales') && !!bouton('Stats bonus') && presse(depart) && presse('Stats bonus') !== presse('Stats totales'),
      `bureau, tableau : deux choix exclusifs, « ${depart} » au départ comme « Stats de base exclues » (${b.etat().excludeBase})`]);
    await b.geste(() => bouton('Stats totales')!.click());
    preuves.push([presse('Stats totales') && !presse('Stats bonus') && vitMin() === '220',
      `bureau, tableau : « Stats totales » choisi, VIT ≥ 220 écrite en total (« ${vitMin()} »)`]);
    await b.geste(() => bouton('Stats bonus')!.click());
    const enBonus = vitMin();
    preuves.push([presse('Stats bonus') && !presse('Stats totales') && enBonus !== '' && Number(enBonus) < 220,
      `bureau, tableau : « Stats bonus » choisi, la même borne écrite sans la base (« ${enBonus} »)`]);
    preuves.push([json(b.etat().bornesResultats.spd) === json({ min: 220, max: 200 }), 'bureau, tableau : la borne du classeur reste en total']);
    // Une saisie au clavier en Stats bonus : le classeur reçoit la saisie + la base.
    const baseVit = 220 - Number(enBonus);
    await b.geste(() => saisirChamp(champ('VIT minimum affiché')!, '130'));
    await attendre(100);
    preuves.push([baseVit > 0 && json(b.etat().bornesResultats.spd) === json({ min: 130 + baseVit, max: 200 }),
      `bureau, tableau : 130 saisi en Stats bonus, le classeur garde ${130 + baseVit} (130 + base ${baseVit}) — ${json(b.etat().bornesResultats.spd)}`]);
    await b.geste(() => saisirChamp(champ('VIT minimum affiché')!, enBonus));
    await attendre(100);
    preuves.push([json(b.etat().bornesResultats.spd) === json({ min: 220, max: 200 }), `bureau, tableau : ${enBonus} ressaisi, la borne revient à 220`]);
    await b.geste(() => bouton('Stats totales')!.click());
    preuves.push([presse('Stats totales') && vitMin() === '220', `bureau, tableau : retour à « Stats totales » (« ${vitMin()} »)`]);
    preuves.push([b.etat().excludeBase === (depart === 'Stats bonus'), 'bureau, tableau : « Stats de base exclues » (recherche) inchangé']);
    await b.geste(() => setFormeResultats('cartes'));
    await attendre(300);
    preuves.push([!bouton('Stats totales') && !bouton('Stats bonus'), 'bureau, cartes : pas de choix Stats totales / Stats bonus']);
    preuves.push([localStorage.getItem('swblacksmith-optimizer-resultats-forme-v1') === 'cartes', 'bureau : retour aux cartes, mémorisé']);
  }
  await b.geste(() => b.forcerRecherche(null));
  return preuves;
}

// ── Branchement de bout en bout : écran, classeur, et retour ──────────────
function saisirChamp(i: HTMLInputElement, valeur: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, valeur);
  i.dispatchEvent(new Event('input', { bubbles: true }));
}
const cartesVisibles = () => [...document.querySelectorAll('[data-carte-resultat]')].filter(visible).length;
const interrupteurNomme = (nom: string) => [...document.querySelectorAll<HTMLButtonElement>('button[role="switch"]')]
  .find((e) => visible(e) && e.getAttribute('aria-label') === nom);

/**
 * testFiltresBranchementApp : la vraie recherche est observée, le vrai
 * classeur (Worker) reçoit le build par le port que l'écran lui a ouvert ; une
 * borne posée au clavier dans « Filtrer l'affichage » masque le build, son
 * relâchement le rend, sans relancer la recherche ni rien résoudre.
 */
export async function preuvesFiltresBranchement(b: BancEcran & { fiche: () => GearSet }): Promise<Preuves> {
  const preuves: Preuves = [];
  const format = telephone() ? 'téléphone' : 'bureau';
  await b.geste(() => b.etat().choisirMembre('a', b.second));
  await b.geste(() => b.etat().setComboSets(['energy']));
  await b.geste(() => b.etat().setOptimiserArtefacts(false));
  // « Stats totales / Stats bonus » part de « Stats de base exclues » tel qu'il
  // est AU LANCEMENT : basculé avant la recherche, le choix du tableau suit.
  const EXCLURE = 'Stats de base exclues des conditions PV/ATQ/DEF/VIT';
  const excluAuMontage = b.etat().excludeBase;
  if (!telephone()) {
    await b.geste(() => interrupteurNomme(EXCLURE)!.click());
    preuves.push([b.etat().excludeBase === !excluAuMontage, `bureau : « Stats de base exclues » basculé avant la recherche (${excluAuMontage} → ${b.etat().excludeBase})`]);
  }
  const envois: DemandeDeRecherche[] = [], restaurer = observerRechercheTest(envois);
  try {
    await b.geste(() => bouton('Rechercher')!.click());
    await attendreDemandeTest(envois, 1);
    const demande = envois[0];
    preuves.push([!!demande?.classement, `${format} : recherche lancée, port du classeur ouvert`]);
    if (!demande?.classement) return preuves;
    const fiche = b.fiche();
    const candidat = { runeIds: fiche.runes.map((r) => r.id), stats: computeStats(fiche), effTotal: 0 };
    const colonnes = creerColonnesCandidats(); ajouterObjetCandidat(colonnes, candidat);
    const [bloc] = extraireBlocs(colonnes);
    const { port, idRecherche } = demande.classement;
    port.postMessage({ type: 'candidats', idRecherche, sequence: 0, bloc });
    port.postMessage({ type: 'sceller', idRecherche, nombre: 1, derniereSequence: 0,
      bilan: { explored: 1, truncated: false, nearMissByCondition: [], globalNearMiss: null } });
    for (let t = 0; t < 100 && cartesVisibles() === 0; t++) await attendre(100);
    const cle = () => [...document.querySelectorAll('[data-carte-resultat]')].find(visible)?.textContent ?? '';
    const avant = cle();
    preuves.push([cartesVisibles() === 1 && texteDe('[data-ligne-comptes]').startsWith('Aucun filtre'),
      `${format} : le build publié par le classeur, « Aucun filtre » (${texteDe('[data-ligne-comptes]')})`]);

    await b.geste(() => bouton("Filtrer l'affichage")!.click());
    await attendre(200);
    await b.geste(() => saisirChamp(champ('VIT minimum affiché')!, '999'));
    for (let t = 0; t < 100 && cartesVisibles() > 0; t++) await attendre(100);
    preuves.push([cartesVisibles() === 0 && texteDe('[data-vue-vide]') === 'Aucune combinaison confirmée ne passe ces filtres.',
      `${format} : VIT ≥ 999 saisie, le classeur masque le build (« ${texteDe('[data-vue-vide]')} »)`]);
    preuves.push([/^Filtres : 0 visible · 1 masquée/.test(texteDe('[data-ligne-comptes]')), `${format} : comptes de la vue publiés (${texteDe('[data-ligne-comptes]')})`]);
    // La grille suit « Stats de base exclues » du lancement : sans la base, le classeur garde 999 + base.
    const sansBase = interrupteurNomme('Stats de base exclues des filtres PV/ATQ/DEF/VIT')?.getAttribute('aria-checked') === 'true';
    const attendue = 999 + (sansBase ? fiche.base.spd ?? 0 : 0);
    preuves.push([sansBase === b.etat().excludeBase && json(b.etat().bornesResultats) === json({ spd: { min: attendue, max: null } }),
      `${format} : la borne est celle du membre, ${sansBase ? 'saisie sans la base' : 'saisie en total'} (${json(b.etat().bornesResultats)})`]);

    await b.geste(() => saisirChamp(champ('VIT minimum affiché')!, ''));
    for (let t = 0; t < 100 && cartesVisibles() === 0; t++) await attendre(100);
    preuves.push([cartesVisibles() === 1 && cle() === avant, `${format} : borne relâchée, le même build revient, identique`]);
    preuves.push([envois.length === 1, `${format} : aucun filtre n'a relancé de recherche (${envois.length} demande)`]);

    if (!telephone()) {
      const presse = (nom: string) => bouton(nom)?.getAttribute('aria-pressed') === 'true';
      const attendu = excluAuMontage ? 'Stats totales' : 'Stats bonus';
      await b.geste(() => setFormeResultats('tableau'));
      await attendre(300);
      preuves.push([presse(attendu) && !presse(attendu === 'Stats bonus' ? 'Stats totales' : 'Stats bonus'),
        `bureau, tableau : « ${attendu} », comme « Stats de base exclues » au lancement (${!excluAuMontage}), pas comme au montage`]);
      // La ligne de la fiche : le build publié EST la fiche, ses onze valeurs sont donc celles de la ligne 1.
      const cellules = (ligne: Element | null) => [...(ligne?.querySelectorAll('td[data-colonne-tableau]') ?? [])].map((td) => td.textContent?.trim() ?? '');
      const ligneFiche = cellules(document.querySelector('[data-tableau-resultats] [data-ligne-fiche]'));
      const ligneBuild = cellules(document.querySelector('[data-tableau-resultats] tbody tr'));
      preuves.push([texteDe('[data-ligne-fiche-titre]') === "Build d'origine" && ligneFiche.length === 11 && json(ligneFiche) === json(ligneBuild),
        `bureau, tableau : ligne « ${texteDe('[data-ligne-fiche-titre]')} » de la fiche, mêmes valeurs que le build identique (${ligneFiche.join(' | ')})`]);
      // Rebasculé sans relancer : le choix ne bouge pas (une photographie du lancement).
      await b.geste(() => interrupteurNomme(EXCLURE)!.click());
      preuves.push([b.etat().excludeBase === excluAuMontage && presse(attendu),
        `bureau, tableau : « Stats de base exclues » rebasculé sans recherche, « ${attendu} » reste`]);
      await b.geste(() => setFormeResultats('cartes'));
    }
  } finally {
    await b.geste(() => b.etat().effacerResultats());
    restaurer();
  }
  return preuves;
}

/**
 * testRenduFiltresResultatsMesure : une borne d'Efficience garde sa mesure,
 * sur deux membres. « Second » la pose au clavier sous Efficience, avec la
 * vraie recherche et le vrai classeur ; sous Score SW, elle ne filtre rien et
 * le champ ne la montre pas ; au retour, elle revient telle quelle.
 * « Premier » porte une borne écrite sans mesure (mémoire d'avant) : au
 * changement, sa mémoire prend la mesure qui s'achève, et la borne est mise
 * de côté sous l'autre comme celle de « Second ».
 */
export async function preuvesFiltresMesure(b: BancEcran & { fiche: () => GearSet }): Promise<Preuves> {
  const preuves: Preuves = [];
  const memoire = (selector: typeof b.premier) => b.listes().memories.get(cleMemoireMembre('a', selector))?.criteres.bornesResultats;
  await b.geste(() => setRuneMetric('eff'));
  await b.geste(() => b.etat().choisirMembre('a', b.premier));
  const ancienne = { efficience: { min: 999, max: null } };
  await b.geste(() => b.etat().setBornesResultats(ancienne));
  preuves.push([json(memoire(b.premier)) === json(ancienne), `Premier : borne d'Efficience écrite sans mesure, comme une mémoire d'avant (${json(memoire(b.premier))})`]);

  await b.geste(() => b.etat().choisirMembre('a', b.second));
  await b.geste(() => b.etat().setComboSets(['energy']));
  await b.geste(() => b.etat().setOptimiserArtefacts(false));
  const envois: DemandeDeRecherche[] = [], restaurer = observerRechercheTest(envois);
  try {
    await b.geste(() => bouton('Rechercher')!.click());
    await attendreDemandeTest(envois, 1);
    const demande = envois[0];
    preuves.push([!!demande?.classement, 'recherche lancée, port du classeur ouvert']);
    if (!demande?.classement) return preuves;
    const fiche = b.fiche();
    const colonnes = creerColonnesCandidats();
    ajouterObjetCandidat(colonnes, { runeIds: fiche.runes.map((r) => r.id), stats: computeStats(fiche), effTotal: 0 });
    const [bloc] = extraireBlocs(colonnes);
    const { port, idRecherche } = demande.classement;
    port.postMessage({ type: 'candidats', idRecherche, sequence: 0, bloc });
    port.postMessage({ type: 'sceller', idRecherche, nombre: 1, derniereSequence: 0,
      bilan: { explored: 1, truncated: false, nearMissByCondition: [], globalNearMiss: null } });
    for (let t = 0; t < 100 && cartesVisibles() === 0; t++) await attendre(100);
    preuves.push([cartesVisibles() === 1, 'le build publié par le classeur']);

    await b.geste(() => bouton("Filtrer l'affichage")!.click());
    await attendre(200);
    await b.geste(() => saisirChamp(champ('Efficience minimum affiché')!, '999'));
    for (let t = 0; t < 100 && cartesVisibles() > 0; t++) await attendre(100);
    const posee = { efficience: { min: 999, max: null, mesure: 'eff' } };
    preuves.push([cartesVisibles() === 0 && json(b.etat().bornesResultats) === json(posee) && json(memoire(b.second)) === json(posee),
      `Second, sous Efficience : Efficience ≥ 999 saisie, le build masqué ; la borne retient « eff », dans l'état et la mémoire (${json(b.etat().bornesResultats)})`]);

    await b.geste(() => setRuneMetric('score'));
    for (let t = 0; t < 100 && cartesVisibles() === 0; t++) await attendre(100);
    const champScore = champ('Score SW minimum affiché');
    preuves.push([cartesVisibles() === 1 && texteDe('[data-ligne-comptes]').startsWith('Aucun filtre'),
      `Second, sous Score SW : la borne ne filtre rien, le build revient (« ${texteDe('[data-ligne-comptes]')} »)`]);
    preuves.push([!!champScore && champScore.value === '' && !!bouton("Filtrer l'affichage") && !bouton("Filtrer l'affichage (1)"),
      `Second, sous Score SW : le champ ne montre aucune borne (« ${champScore?.value} »), « Filtrer l'affichage » sans compte`]);
    preuves.push([json(b.etat().bornesResultats) === json(posee) && json(memoire(b.second)) === json(posee),
      `Second, sous Score SW : la borne mise de côté, intacte dans l'état et la mémoire (${json(b.etat().bornesResultats)})`]);
    preuves.push([json(memoire(b.premier)) === json({ efficience: { min: 999, max: null, mesure: 'eff' } }),
      `Premier : sa mémoire d'avant a pris la mesure qui s'achève, « eff » (${json(memoire(b.premier))})`]);

    await b.geste(() => setRuneMetric('eff'));
    for (let t = 0; t < 100 && cartesVisibles() > 0; t++) await attendre(100);
    preuves.push([cartesVisibles() === 0 && champ('Efficience minimum affiché')?.value === '999' && json(b.etat().bornesResultats) === json(posee),
      `Second, de retour sous Efficience : la borne revient telle quelle (« ${champ('Efficience minimum affiché')?.value} »), le build masqué de nouveau`]);
    preuves.push([envois.length === 1, `aucun changement de mesure n'a relancé de recherche (${envois.length} demande)`]);
  } finally {
    await b.geste(() => b.etat().effacerResultats());
    restaurer();
  }

  // Les deux membres, sous Score SW puis de retour sous Efficience.
  await b.geste(() => setRuneMetric('score'));
  await b.geste(() => b.etat().choisirMembre('a', b.premier));
  const dePremier = { efficience: { min: 999, max: null, mesure: 'eff' } };
  preuves.push([json(b.etat().bornesResultats) === json(dePremier), `Premier, choisi sous Score SW : sa borne restaurée telle quelle, mise de côté (${json(b.etat().bornesResultats)})`]);
  await b.geste(() => setRuneMetric('eff'));
  preuves.push([json(b.etat().bornesResultats) === json(dePremier) && json(memoire(b.premier)) === json(dePremier),
    `Premier, de retour sous Efficience : la borne intacte (${json(b.etat().bornesResultats)})`]);
  return preuves;
}
