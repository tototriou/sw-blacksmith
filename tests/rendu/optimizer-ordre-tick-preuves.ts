// Branchement — l'ordre de tour et le tick réglés sur les cartes : les gestes,
// ce que la recherche reçoit vraiment, le blocage et sa correction, la
// confirmation avant de valider un build qui casse un réglage.
// Spec : docs/02-app/optimizer/feat-ordre-et-tick.md.
import type { OptimizerState } from '../../src/hooks/useOptimizerState';
import type { UseOptimizerLists } from '../../src/hooks/useOptimizerLists';
import { exclusionSelectorKey, type ExclusionSelector } from '../../src/lib/optimizerExclusion';
import type { SearchParams } from '../../src/lib/runeBuildOptim';
import { fr } from '../../src/i18n/fr';

interface Banc {
  etat: () => OptimizerState;
  listes: () => UseOptimizerLists;
  geste: (faire: () => void) => Promise<void>;
  premier: ExclusionSelector;
  second: ExclusionSelector;
  // Remplace le lancement de la recherche : ses paramètres sont gardés.
  intercepterRecherche: (f: ((p: SearchParams) => void) | null) => void;
  forcerRecherche: (r: Record<string, unknown> | null) => void;
}
const visible = (e: Element) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
const trouver = <T extends Element = HTMLElement>(selecteur: string, texte?: string, racine: ParentNode = document) =>
  [...racine.querySelectorAll<T>(selecteur)].filter((e) => visible(e) && (texte === undefined || e.textContent?.trim() === texte || e.getAttribute('aria-label') === texte));

export async function preuvesOrdreEtTick(b: Banc): Promise<[boolean, string][]> {
  const preuves: [boolean, string][] = [];
  const verifier = (oui: boolean, texte: string, vu?: unknown) => preuves.push([oui, oui || vu === undefined ? texte : `${texte} — ${JSON.stringify(vu)}`]);
  const o = fr.optimizer.tour;
  const jusqua = async (cond: () => boolean) => {
    for (let i = 0; i < 100 && !cond(); i++) await b.geste(() => {}).then(() => new Promise((r) => setTimeout(r, 30)));
    return cond();
  };
  const lancees: SearchParams[] = [];
  b.intercepterRecherche((p) => lancees.push(p));
  const pli = trouver<HTMLButtonElement>('button', 'Gérer mes listes')[0];
  if (pli) await b.geste(() => pli.click());
  await b.geste(() => { b.listes().setListContent('a', 'guilde'); b.listes().setTeams([{ id: 'ea', listId: 'a', members: [b.premier, b.second], lead: null }]); });
  await b.geste(() => b.etat().choisirMembre('a', b.premier));

  // Les membres « Premier » de l'équipe et hors équipe ont le même nom : la
  // carte de l'équipe est dans sa section.
  const equipe = () => trouver('section[aria-label="Équipe 1"]')[0];
  const choisir = async (libelle: string, option: string) => {
    const select = trouver<HTMLSelectElement>('select', libelle, equipe())[0];
    const valeur = [...select.options].find((x) => x.textContent === option)?.value;
    if (valeur === undefined) throw new Error(`« ${option} » absent de « ${libelle} »`);
    await b.geste(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, valeur);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };
  const tours = () => [b.premier, b.second].map((s) => b.listes().members.find((m) => m.listId === 'a' && exclusionSelectorKey(m.selector) === exclusionSelectorKey(s))?.tour ?? null);
  const texte = (e?: Element) => (e?.textContent ?? '').replace(/\s+/g, ' ');
  const bande = () => texte(trouver('[data-bande-tours]')[0]);
  const rechercher = () => b.geste(() => trouver<HTMLButtonElement>('button', fr.optimizer.actions.rechercher)[0].click());

  verifier(!bande() && !trouver('[data-encart-vitesse]').length, 'rien de réglé : ni bande ni encart');
  await rechercher();
  verifier(lancees.length === 1 && lancees[0].requirement.minStats.spd === 230, 'rien de réglé : la VIT min saisie part telle quelle', lancees[0]?.requirement);

  // Le tick seul : 100 de base, 15 % de totem.
  await choisir(o.tickDe('Premier'), 'Tick rapide, 5 (286 à 357)');
  verifier(await jusqua(() => texte(equipe()).includes('Cherche 286 à 357 (+171 à +242)')), 'tick 5 : la carte dit la vitesse cherchée et son bonus de runes', texte(equipe()));
  await rechercher();
  verifier(lancees.length === 2 && lancees[1].requirement.minStats.spd === 271 && lancees[1].requirement.maxStats?.spd === 342, 'la recherche reçoit la plage du tick 5 en VIT totale', lancees[1]?.requirement);
  await b.geste(() => b.etat().setMinStats({ spd: 300 }));
  await rechercher();
  verifier(lancees[2]?.requirement.minStats.spd === 300 && lancees[2].requirement.maxStats?.spd === 342, 'une VIT min saisie dans la plage relève le minimum', lancees[2]?.requirement);
  const retirer = () => trouver<HTMLButtonElement>('button', o.encart.retirerMinimum)[0];
  // Au téléphone comme au bureau, l'encart vit avec les conditions.
  if (retirer()) {
    await b.geste(() => retirer().click());
    verifier(b.etat().minStats.spd === undefined, '« Retirer la VIT min saisie »');
  } else await b.geste(() => b.etat().setMinStats({}));
  await b.geste(() => b.etat().setMaxStats({ spd: 250 }));
  await rechercher();
  verifier(lancees.length === 3, 'VIT max sous le tick : la recherche ne part pas');
  await b.geste(() => b.etat().setMaxStats({}));

  // Deux réglages qui se contredisent, et leur correction.
  await choisir(o.rangDe('Premier'), o.numeroter);
  await choisir(o.tickDe('Premier'), 'Tick lent, 6 (239 à 285)');
  await choisir(o.tickDe('Second'), 'Tick rapide, 5 (286 à 357)');
  verifier(JSON.stringify(tours()) === JSON.stringify([{ rang: 1, tick: { n: 6, contenu: 'siege' } }, { rang: 2, tick: { n: 5, contenu: 'siege' } }]), 'rangs et ticks écrits sur les membres', tours());
  verifier(bande().includes(o.probleme.reglages('Premier', 6, 'Second', 5)), 'contradiction dite dans la bande', bande());
  await rechercher();
  verifier(lancees.length === 3, 'réglages contradictoires : la recherche ne part pas');
  await b.geste(() => trouver<HTMLButtonElement>('button', o.corriger.auTick('Premier', 5))[0].click());
  verifier(tours()[0]?.tick?.n === 5 && bande().includes(o.bande.reste('Premier et Second')), '« Premier au tick 5 » règle la contradiction', bande());

  // Le build d'origine du second (157 en combat) casse son tick : confirmation.
  await b.geste(() => b.etat().choisirMembre('a', b.second));
  const valider = () => trouver<HTMLButtonElement>('button', fr.optimizer.validation.validerBuild)[0];
  await b.geste(() => valider().click());
  const dialogue = () => { const d = trouver('[role="alertdialog"], [role="dialog"]'); return d[d.length - 1]; };
  const phrase = o.probleme.tickBas('Second', '157 (+42)', 129, 5);
  verifier(texte(dialogue()).includes(phrase), 'valider un build hors du tick : la confirmation dit de combien', texte(dialogue()));
  await b.geste(() => trouver<HTMLButtonElement>('button', fr.commun.annuler, dialogue())[0].click());
  verifier(!b.listes().validated.length, '« Annuler » ne valide rien');
  await b.geste(() => valider().click());
  await b.geste(() => trouver<HTMLButtonElement>('button', fr.optimizer.speedTune.validerQuandMeme, dialogue())[0].click());
  verifier(b.listes().validated.length === 1 && bande().includes(phrase), '« Valider quand même » : le build est gardé et la bande dit ce qui ne tient pas', bande());
  verifier(texte(equipe()).includes(o.court.tickBas('157 (+42)', 129, 5)), 'sa carte aussi', texte(equipe()));

  // Sans réglage, la validation ne demande rien.
  await b.geste(() => b.listes().releaseBuild('a', b.second));
  await choisir(o.tickDe('Second'), o.retirerTicks);
  await choisir(o.rangDe('Second'), o.retirerRangs);
  verifier(tours().every((t) => t === null) && !bande(), 'tous les réglages retirés d’un geste', tours());
  await b.geste(() => valider().click());
  verifier(!dialogue() && b.listes().validated.length === 1, 'rien de réglé : la validation se fait sans question', [texte(dialogue()), b.listes().validated.length, texte(valider())]);

  // Une carte de résultat, d'une recherche lancée avant le réglage, passe par
  // le même contrôle.
  await b.geste(() => b.listes().releaseBuild('a', b.second));
  b.intercepterRecherche(null);
  await b.geste(() => b.forcerRecherche({ status: 'done', progress: null, result: { explored: 1, truncated: false, nearMissByCondition: [], globalNearMiss: null,
    candidates: [{ runeIds: [101, 102, 103, 104, 105, 106], effTotal: 0, stats: [{ key: 'atk', label: 'ATQ', suffix: '', base: 800, bonus: 0, total: 800 }] }] } }));
  await choisir(o.tickDe('Second'), 'Tick rapide, 5 (286 à 357)');
  const deLaCarte = () => trouver('[data-carte-resultat], [data-tableau-resultats] tbody tr').flatMap((c) => trouver<HTMLButtonElement>('button', undefined, c))
    .find((x) => /^Valider/.test(x.textContent?.trim() || x.getAttribute('aria-label') || ''));
  verifier(await jusqua(() => !!deLaCarte()), 'une carte de résultat à valider');
  await b.geste(() => deLaCarte()?.click());
  verifier(texte(dialogue()).includes(phrase) && !b.listes().validated.length, 'valider une carte de résultat hors du tick : même confirmation', texte(dialogue()));
  if (dialogue()) await b.geste(() => trouver<HTMLButtonElement>('button', fr.commun.annuler, dialogue())[0].click());

  // La place dans l'équipe se change dans « Modifier l'équipe ».
  await b.geste(() => trouver<HTMLButtonElement>('button', fr.optimizer.equipe.modifier)[0].click());
  await b.geste(() => trouver<HTMLButtonElement>('button', o.place.echanger('Premier', 'Second'))[0].click());
  await b.geste(() => trouver<HTMLButtonElement>('button', fr.optimizer.listes.enregistrer, dialogue())[0].click());
  verifier(exclusionSelectorKey(b.listes().teams[0].members[0]) === exclusionSelectorKey(b.second)
    && texte(equipe()).indexOf('Second') < texte(equipe()).indexOf('Premier'), 'places échangées : l’équipe et sa liste suivent');
  verifier(document.documentElement.scrollWidth <= window.innerWidth, 'écran sans débordement horizontal');
  return preuves;
}
