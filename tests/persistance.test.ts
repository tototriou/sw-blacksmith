// L'interrupteur de conservation, qui gouverne TOUTE l'app.
//
// ⚠️ Deux défaillances possibles, toutes deux silencieuses : écrire alors que
// l'utilisateur a refusé (promesse trahie), ou cesser d'écrire pour quelqu'un
// d'installé de longue date (perte de son travail sans qu'il ait rien demandé).

import { faussLocalStorage } from './outils';

// Le module lit `localStorage` à son chargement : le faux stockage doit être en
// place AVANT l'import, d'où l'import dynamique.
export default async function testPersistance() {
  const { egal, ok, titre } = await import('./outils');
  titre('Conservation des données (interrupteur global)');

  const mem = faussLocalStorage({});
  (globalThis as any).indexedDB = null;
  // ⚠️ Pas une affectation directe : Node ≥ 22 expose son propre `navigator`
  // (accesseur en lecture seule, aligné sur l'API navigateur), et
  // `globalThis.navigator = {}` y échoue avec « has only a getter ». Le
  // redéfinir via `defineProperty` fonctionne dans les deux cas (Node avec ou
  // sans `navigator` natif).
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true, writable: true });
  const P = await import('../src/hooks/usePersistence');

  ok(!P.persistenceEnabled(), 'navigateur vierge → on ne conserve rien');
  ok(!P.dialogueMasque(), 'navigateur vierge → la question sera posée');

  /* --- Refus : plus rien ne doit atteindre le disque -------------------- */

  // Activer d'abord : un autre test du même processus peut avoir laissé le
  // refus en mémoire du module, et un refus répété n'écrit rien.
  P.setPersistence(true);
  P.setPersistence(false);
  P.saveLocal('swblacksmith-rta-v1', '{"entries":{}}');
  P.saveLocal('swblacksmith-siege-defense-v1', '{"teams":[]}');
  egal(mem.get('swblacksmith-rta-v1'), undefined, 'refus → la prépa RTA n’est pas écrite');
  egal(mem.get('swblacksmith-siege-defense-v1'), undefined, 'refus → le siège n’est pas écrit');
  egal(mem.get('swblacksmith-persist-v1'), '0', 'le choix lui-même reste mémorisé');
  // La sauvegarde de session lit le travail dans le miroir : refusé, il
  // n'est que là.
  egal(P.lireTravail('swblacksmith-rta-v1'), '{"entries":{}}', 'refus → la session lit quand même la prépa RTA (miroir)');
  egal(P.lireTravail('swblacksmith-recos-inconnues-v1'), null, 'une clé jamais écrite → rien');
  P.oublierLocal('swblacksmith-siege-defense-v1');
  egal(P.lireTravail('swblacksmith-siege-defense-v1'), null, 'oublierLocal vide aussi le miroir');

  /* --- Acceptation ------------------------------------------------------ */

  P.setPersistence(true);
  P.saveLocal('swblacksmith-rta-v1', '{"entries":{"a":1}}');
  P.saveLocal('swblacksmith-rune-metric-v1', 'score');
  egal(mem.get('swblacksmith-rta-v1'), '{"entries":{"a":1}}', 'acceptation → la prépa RTA est écrite');

  /* --- Stockage plein : retenu, et levé dès que l'écriture passe -------- */

  const vrai = (globalThis as any).localStorage;
  const refuse = (erreur: unknown) => {
    (globalThis as any).localStorage = new Proxy(vrai, {
      get: (c, p) => (p === 'setItem' ? () => { throw erreur; } : c[p]),
    });
  };
  const quota = Object.assign(new Error('plein'), { name: 'QuotaExceededError' });
  refuse(Object.assign(new Error('bloqué'), { name: 'SecurityError' }));
  P.saveLocal('swblacksmith-siege-recos-v1', '{"recos":[]}');
  ok(!P.stockagePlein(), 'stockage bloqué → ce n’est pas un stockage plein');
  refuse(quota);
  P.saveLocal('swblacksmith-rta-v1', '{"entries":{"a":2}}');
  P.saveLocal('swblacksmith-siege-recos-v1', '{"recos":[1]}');
  ok(P.stockagePlein(), 'écriture refusée faute de place → stockage plein');
  egal(mem.get('swblacksmith-rta-v1'), '{"entries":{"a":1}}', 'la valeur d’avant reste sur le disque');
  egal(P.lireTravail('swblacksmith-rta-v1'), '{"entries":{"a":2}}', 'la nouvelle est en mémoire');
  (globalThis as any).localStorage = vrai;
  P.saveLocal('swblacksmith-rta-v1', '{"entries":{"a":1}}');
  ok(P.stockagePlein(), 'une autre clé attend encore → toujours plein');
  P.oublierLocal('swblacksmith-siege-recos-v1');
  ok(!P.stockagePlein(), 'plus rien n’attend → plus plein');
  refuse(quota);
  P.saveLocal('swblacksmith-rta-v1', '{"entries":{"a":3}}');
  (globalThis as any).localStorage = vrai;
  await P.purgeDonneesConservees(false);
  ok(!P.stockagePlein(), 'une purge lève l’alerte');
  P.saveLocal('swblacksmith-rta-v1', '{"entries":{"a":1}}');
  ok(P.estErreurDeQuota({ name: 'NS_ERROR_DOM_QUOTA_REACHED' }) && P.estErreurDeQuota({ code: 22 }) && !P.estErreurDeQuota(null), 'Firefox et anciens moteurs reconnus');

  /* --- Retour en arrière : purge des DONNÉES, pas des RÉGLAGES ---------- */

  P.setPersistence(false);
  await new Promise((r) => setTimeout(r, 20));
  egal(mem.get('swblacksmith-rta-v1'), undefined, 'refus après coup → la prépa RTA est effacée');
  egal(mem.get('swblacksmith-rune-metric-v1'), 'score', 'le réglage de score survit à la purge');
  // Les autres réglages s'écrivent par leur propre hook : la purge d'un refus
  // ne doit pas les emporter non plus.
  for (const [cle, valeur] of [
    ['swblacksmith-theme-v1', 'dark'],
    ['swblacksmith-theme-clair-v1', 'atelier'],
    ['swblacksmith-overcap-display-v1', '0'],
    ['swblacksmith-adversaire-reference-v1', '1'],
    ['swblacksmith-builds-rapides-v1', '{"combos":[],"nombre":3}'],
  ]) {
    mem.set(cle, valeur);
  }
  await P.purgeDonneesConservees(false);
  egal(mem.get('swblacksmith-theme-v1'), 'dark', 'le thème survit à la purge');
  egal(mem.get('swblacksmith-theme-clair-v1'), 'atelier', 'le thème clair choisi survit à la purge');
  egal(mem.get('swblacksmith-overcap-display-v1'), '0', 'l’overcap survit à la purge');
  egal(mem.get('swblacksmith-adversaire-reference-v1'), '1', 'l’adversaire de référence survit à la purge');
  egal(mem.get('swblacksmith-builds-rapides-v1'), '{"combos":[],"nombre":3}', 'les builds les plus rapides survivent à la purge');
  egal(mem.get('swblacksmith-persist-v1'), '0', 'le choix survit à la purge');

  /* --- « Ne plus me montrer » : la SESSION, et rien de plus ------------- */

  P.setDialogueMasque(true);
  ok(P.dialogueMasque(), 'case cochée → plus de fenêtre dans cette session');
  ok(
    [...mem.keys()].every((k) => !/hide|masqu/i.test(k)),
    'la case n’est écrite nulle part : elle doit disparaître au rechargement'
  );

  /* --- Reprise d'un navigateur déjà utilisé ---------------------------- */

  // ⚠️ Le cas qui compte : quelqu'un d'installé avant l'existence du réglage.
  // Sans reprise, la mise à jour lui retirerait en silence une conservation
  // dont il dispose depuis toujours.
  const cas: [string, Record<string, string>, boolean][] = [
    ['navigateur vierge → on ne conserve pas', {}, false],
    ['siège déjà sur le disque → consentement repris', { 'swblacksmith-siege-defense-v1': '{}' }, true],
    ['ancien réglage compte = oui → repris', { 'swblacksmith-keep-account-v1': '1' }, true],
    ['ancien réglage compte = non → repris', { 'swblacksmith-keep-account-v1': '0' }, false],
    [
      'choix récent prioritaire sur les deux autres',
      { 'swblacksmith-persist-v1': '0', 'swblacksmith-keep-account-v1': '1', 'swblacksmith-rta-v1': '{}' },
      false,
    ],
    ['un réglage seul ne vaut pas consentement', { 'swblacksmith-rune-metric-v1': 'score' }, false],
    ['le thème seul ne vaut pas consentement', { 'swblacksmith-theme-v1': 'dark' }, false],
    ['le thème clair seul ne vaut pas consentement', { 'swblacksmith-theme-clair-v1': 'atelier' }, false],
    ['l’overcap seul ne vaut pas consentement', { 'swblacksmith-overcap-display-v1': '0' }, false],
    ['l’adversaire de référence seul ne vaut pas consentement', { 'swblacksmith-adversaire-reference-v1': '1' }, false],
    ['les builds les plus rapides seuls ne valent pas consentement', { 'swblacksmith-builds-rapides-v1': '{}' }, false],
    [
      'des réglages et une donnée → consentement repris',
      { 'swblacksmith-theme-v1': 'dark', 'swblacksmith-rta-v1': '{}' },
      true,
    ],
  ];
  for (const [libelle, stockage, attendu] of cas) {
    egal(P.etatDepuisStockage(stockage).actif, attendu, libelle);
  }

  /* --- Application de bureau : active par défaut ------------------------ */

  egal(P.etatDepuisStockage({}, true), { actif: true, choisi: true }, 'bureau, premier lancement → on conserve, sans poser la question');
  egal(P.etatDepuisStockage({ 'swblacksmith-theme-v1': 'dark' }, true).actif, true, 'bureau, jamais tranché → on conserve');
  egal(P.etatDepuisStockage({ 'swblacksmith-persist-v1': '0' }, true), { actif: false, choisi: true }, 'bureau, déjà refusé → le refus reste');
  egal(P.etatDepuisStockage({ 'swblacksmith-keep-account-v1': '0' }, true).actif, false, 'bureau, refusé par l’ancien réglage → le refus reste');
  P.setDialogueMasque(false);
  P.setPersistence(true);
  ok(!P.dialogueMasque(), 'site : la question revient à chaque import');
  const globales = globalThis as { swblacksmithBureau?: unknown };
  globales.swblacksmithBureau = { bureau: true };
  try {
    ok(P.dialogueMasque(), 'bureau, conservation active : la question n’est pas posée à l’import');
    P.setPersistence(false);
    ok(!P.dialogueMasque(), 'bureau, conservation refusée : elle l’est');
  } finally {
    delete globales.swblacksmithBureau;
  }
}
