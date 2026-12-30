// Tests de rendu — Siège · Défense et Offense (`SiegeBoard`). Principe dans
// tests/rendu/outils-rendu.tsx : on vérifie que chaque fonctionnalité et chaque
// information sont présentes, jamais l'apparence. Écrits sur l'écran AVANT la
// refonte graphique : ils doivent rester verts après.

import SiegeBoard from '../../src/components/siege/SiegeBoard';
import SiegeTeam from '../../src/components/siege/SiegeTeam';
import { setChoixLangue } from '../../src/hooks/useLangue';
import { useSiegeState, SiegeSide } from '../../src/hooks/useSiegeState';
import { runeSpeedForTarget } from '../../src/lib/speed';
import type { GearSet, Monster, SiegeSlot } from '../../src/types';
import { egal, faussLocalStorage, monstersJson, ok, titre } from '../outils';
import { bouton, boutons, rendre, texteVisible, valeurs } from './outils-rendu';

const MONSTRES = monstersJson() as Monster[];
const id = (nom: string, el: string) =>
  String(MONSTRES.filter((m) => m.name === nom && m.element === el).sort((a, b) => (a.stats.speed ?? 0) - (b.stats.speed ?? 0))[0].id);

function Banc({ side }: { side: SiegeSide }) {
  const siege = useSiegeState(side);
  return (
    <SiegeBoard
      compteCharge={false}
      sourcesOptimizer={{ box: [], rtaEntries: {}, siegeDefenseTeams: [], siegeOffenseTeams: [], monsterById: new Map() }}
      onImporterEquipe={() => { throw new Error('Export désactivé sans compte.'); }}
      side={side}
      siege={siege}
      monsters={MONSTRES}
      siegeDefenseTeams={[]}
      siegeOffenseTeams={[]}
      loadState="live"
      onCreateMonster={() => MONSTRES[0]}
      customMonsters={[]}
      onDeleteMonster={() => {}}
      menuOuvert={false}
      onFermerMenu={() => {}}
    />
  );
}

const equipe = (noms: [string, string][], vit: (number | null)[], lead: number) => ({
  id: noms.map((n) => n[0]).join('-'),
  lead,
  tickAlertDismissed: false,
  slots: noms.map((n, i) => ({ monsterId: n[0] ? id(n[0], n[1]) : null, runeSpeed: vit[i], tick: 0, sets: ['swift'] })),
});

// Deux équipes : une complète avec lead, une avec un emplacement vide.
function rendreCamp(side: SiegeSide): string {
  faussLocalStorage({
    [`swblacksmith-siege-${side}-v1`]: JSON.stringify({
      teams: [
        equipe([['Lushen', 'wind'], ['Veromos', 'dark'], ['Chasun', 'wind']], [120, 130, 140], 24),
        equipe([['Galleon', 'water'], ['Belladeon', 'light'], ['', '']], [110, null, null], 0),
      ],
    }),
  });
  return rendre(<Banc side={side} />);
}

function verifierCamp(side: SiegeSide) {
  const html = rendreCamp(side);
  const texte = texteVisible(html);

  // Actions de la page — toujours présentes (un bouton ne disparaît jamais).
  ok(!!bouton(html, 'Ajouter une équipe'), 'bouton « Ajouter une équipe »');
  const verifier = bouton(html, 'Vérifier mes speed');
  ok(!!verifier, 'bouton « Vérifier mes speed »');
  ok(!!verifier?.title?.includes('speed tune'), 'son infobulle explique ce qu\'il colore');
  const creer = bouton(html, 'Créer un monstre');
  ok(!!creer && !!creer.title, 'bouton « Créer un monstre », avec son infobulle');
  ok(!!bouton(html, 'Tout effacer'), 'bouton « Tout effacer »');
  ok(texte.includes('2 équipes'), 'compteur « 2 équipes »');

  // Chaque équipe : titre, actions, monstres avec leur vitesse, speed tune.
  ok(texte.includes('Équipe 1') && texte.includes('Équipe 2'), 'les deux équipes sont titrées');
  egal(boutons(html).filter((b) => b.ariaLabel === "Éditer l'équipe").length, 2, '« Éditer l\'équipe » sur chaque équipe');
  egal(boutons(html).filter((b) => b.ariaLabel === "Supprimer l'équipe").length, 2, '« Supprimer l\'équipe » sur chaque équipe');
  const speedTune = boutons(html).filter((b) => b.texte.includes('Voir le speed tune'));
  egal(speedTune.length, 2, '« Voir le speed tune » sur chaque équipe');
  ok(speedTune.every((b) => !!b.title), 'avec son infobulle');

  // Informations calculées : vitesse de combat, bonus du leader.
  for (const m of ['Lushen', 'Veromos', 'Chasun', 'Galleon', 'Belladeon']) {
    ok(boutons(html).some((b) => new RegExp(`^${m} \\d{3}$`).test(b.texte)), `${m} affiché avec sa vitesse de combat`);
  }
  ok(/\+\d+%/.test(texte), 'bonus de vitesse du leader affiché');
  ok(!!bouton(html, '+ vide'), 'un emplacement vide reste choisissable');
}

export function testRenduSiegeDefense() {
  titre('rendu · Siège · Défense — fonctionnalités présentes');
  verifierCamp('defense');
}

export function testRenduSiegeOffense() {
  titre('rendu · Siège · Offense — fonctionnalités présentes');
  verifierCamp('offense');
}

// L'ÉDITION d'une équipe (vue dépliée) — les tests ci-dessus ne couvrent que
// la vue
// compacte. Il fixe ce que chaque slot doit garder : le choix d'un monstre,
// le retrait, la vitesse et sa base, le champ SPD, les ticks, l'écart au tick
// et la position.
export function testRenduSiegeEdition() {
  titre('rendu · Siège — une équipe en édition garde tous ses contrôles');
  faussLocalStorage();
  const team = {
    ...equipe([['Lushen', 'wind'], ['Veromos', 'dark'], ['', '']], [120, 130, null], 24),
    slots: equipe([['Lushen', 'wind'], ['Veromos', 'dark'], ['', '']], [120, 130, null], 24).slots.map((s, i) =>
      i === 0 ? { ...s, tick: 239 } : s
    ),
  };
  const monsterById = new Map(MONSTRES.map((m) => [String(m.id), m]));
  const rien = () => {};
  const html = rendre(
    <SiegeTeam
      onExporterOptimizer={rien}
      raisonExportOptimizer="Charge un compte pour exporter vers l’Optimizer."
      team={team}
      index={0}
      monsters={MONSTRES}
      monsterById={monsterById}
      expanded
      onToggleExpand={rien}
      onRemoveTeam={rien}
      onPickMonster={rien}
      onClearSlot={rien}
      onSlotRune={rien}
      onSlotTick={rien} onSlotBuffVit={rien}
      checkTicks={false}
      onDismissAlert={rien}
      onVoirSpeedTune={rien}
      onSwap={rien}
    />
  );
  const t = texteVisible(html);

  ok(!!bouton(html, "Terminer l'édition"), 'le bouton « Terminer l\'édition »');
  ok(valeurs(html, 'placeholder').includes('Choisir un monstre…'), 'le slot vide propose « Choisir un monstre… »');
  egal(boutons(html).filter((b) => b.ariaLabel === 'Retirer' || b.title === 'Retirer').length, 2, 'chaque monstre posé a sa croix « Retirer »');
  egal(valeurs(html, 'aria-label').filter((v) => v === 'VIT des runes').length, 2, 'chaque monstre posé a son champ « VIT des runes »');
  egal((t.match(/base \d+/g) ?? []).length, 2, 'chaque monstre posé affiche sa vitesse de base');
  egal(boutons(html).filter((b) => b.texte === 'Off').length, 2, 'chaque monstre posé a sa rangée de ticks (« Off » + les ticks)');
  ok(/manque \d+ pour 239|\+\d+ au-dessus de 239|pile au tick 239/.test(t), 'le monstre visant 239 affiche son écart au tick');
  ok(valeurs(html, 'title').filter((v) => v === 'Changer la position (intervertir les monstres)').length >= 2, 'chaque monstre posé a son sélecteur « Position »');
  ok(t.includes('1 · Leader'), 'la position « 1 · Leader » est proposée');

  // À la souris, les flèches ← → (demandées par le mainteneur). Aux bords,
  // affichées mais désactivées, et l'infobulle dit pourquoi.
  // Recliquer sur le tick visé l'enlève (demandé par le mainteneur) : l'infobulle
  // du tick actif le dit, celle des autres propose de le viser.
  ok(valeurs(html, 'title').includes('Ne plus viser le tick 239'), 'le tick visé (239) se désactive d\'un reclic — son infobulle le dit');
  ok(valeurs(html, 'title').includes('Viser le tick 286'), 'un tick non visé propose « Viser le tick 286 »');

  const premier = bouton(html, 'Déjà en première position');
  ok(!!premier && premier.desactive, 'slot 1 : « ← » désactivé — « Déjà en première position »');
  ok(!!bouton(html, 'Déplacer à gauche (devient le leader)'), 'slot 2 : « ← » annonce qu\'il devient le leader');
  ok(!!bouton(html, 'Déplacer à droite (le monstre suivant devient le leader)'), 'slot 1 : « → » annonce que le suivant devient le leader');
}

// Les ticks 4 et 7 se disent dans la place, sans bouton de plus.
export function testRenduSiegeTicksVoisins() {
  titre('rendu · Siège — la place dit les ticks 4 et 7');
  faussLocalStorage();
  const monsterById = new Map(MONSTRES.map((m) => [String(m.id), m]));
  const lushen = monsterById.get(id('Lushen', 'wind'))!;
  const rien = () => {};
  const html = (combat: number, tick: number, sets: string[] = [], plus: Partial<SiegeSlot> = {}, checkTicks = false) => {
    const seul = equipe([['Lushen', 'wind'], ['', ''], ['', '']], [runeSpeedForTarget(lushen.stats.speed, 0, combat, sets.includes('swift')), null, null], 0);
    const team = { ...seul, slots: seul.slots.map((s, i) => ({ ...s, tick: i === 0 ? tick : 0, sets: i === 0 ? sets : [], ...(i === 0 ? plus : {}) })) };
    return rendre(
      <SiegeTeam team={team} index={0} monsters={MONSTRES} monsterById={monsterById} expanded onToggleExpand={rien}
        onRemoveTeam={rien} onPickMonster={rien} onClearSlot={rien} onSlotRune={rien} onSlotTick={rien} onSlotBuffVit={rien}
        checkTicks={checkTicks} onDismissAlert={rien} onSwap={rien} />
    );
  };
  const texte = (...a: Parameters<typeof html>) => texteVisible(html(...a));
  const rapide = texte(363, 286);
  ok(rapide.includes('tick 4 (358) atteint +5') && !rapide.includes('au-dessus de 286'), '363 en visant 286 : « tick 4 (358) atteint +5 »');
  for (const v of [347, 348]) {
    const t = texte(v, 286);
    const surplus = t.indexOf(`+${v - 286} au-dessus de 286`);
    ok(surplus >= 0 && surplus < t.indexOf(`manque ${358 - v} pour 358 (tick 4)`), `${v} : le surplus sur 286, puis ce qui manque pour le tick 4`);
  }
  ok(texte(200, 0).includes('manque 5 pour 205 (tick 7)'), '200 sans tick visé : « manque 5 pour 205 (tick 7) »');
  ok(texte(205, 0).includes('tick 7 (205) atteint'), '205 sans tick visé : « tick 7 (205) atteint »');
  ok(!/tick 4 \(358\)/.test(texte(363, 0, ['swift'])), 'équipe Swift sans tick visé : on ne lui parle pas de tick');

  // « Buff VIT » : les mêmes repères, à la vitesse qu'il faut avant le buff.
  const sansBuff = bouton(html(262, 0), 'Buff VIT');
  ok(!!sansBuff && !texte(262, 0).includes('pour 358'), 'le bouton « Buff VIT » est là, éteint');
  ok(!texte(262, 0).includes('Buff VIT') && /aria-label="Buff VIT"[^>]*>\s*<img[^>]*stats\/spd\.png/.test(html(262, 0)), 'il montre l’icône de vitesse, pas son nom');
  const buff = texte(262, 0, [], { buffVit: true });
  ok(buff.includes('manque 13 pour 358 (tick 4)') && buff.includes('Buff VIT +30 % : 341'), '262 sous buff : « manque 13 pour 358 (tick 4) », 341 en combat');
  ok(buff.includes('Rapide 286') && buff.includes('Lent 239'), 'les ticks à viser gardent leurs vitesses connues');
  ok(texte(300, 0, [], { buffVit: true }).includes('tick 4 (358) atteint +25'), '300 sous buff : « tick 4 (358) atteint +25 »');
  ok(texte(225, 286, [], { buffVit: true }).includes('manque 50 pour 358 (tick 4)'), '225 en visant 286 : le tick 4 est encore dit');
  ok(texte(120, 0, [], { buffVit: true }).includes('manque 155 pour 358 (tick 4)'), '120 sans tick visé : « manque 155 pour 358 (tick 4) »');
  ok(!texte(120, 0).includes('(tick 4)') && texte(300, 286).includes('+14 au-dessus de 286'), 'sans buff, rien ne change');
  ok(texte(275, 0, ['swift'], { buffVit: true }).includes('tick 4 (358) atteint'), 'équipe Swift : le buff demandé montre son tick');
  const gear = { base: {}, runes: Array.from({ length: 6 }, (_, i) => ({ slot: i + 1 })), artifacts: [{ subs: [{ code: 206, value: 10 }] }, { subs: [] }], relic: null } as unknown as GearSet;
  ok(texte(262, 0, [], { buffVit: true, gear }).includes('Buff VIT +30 % : 341'), 'l’artéfact « Effet aug. VIT » n’est pas compté');
  ok(texte(280, 0, [], { buffVit: true }, true).includes('Tous au tick') && texte(280, 0, [], {}, true).includes('Pas au tick'), '« Vérifier mes speed » compte le buff');
  setChoixLangue('en');
  try {
    ok(texte(363, 286).includes('tick 4 (358) reached +5'), 'en anglais : « tick 4 (358) reached +5 »');
  } finally {
    setChoixLangue('auto');
  }
}

// L'équipement incomplet : 6 runes, aucun artéfact. Au siège, l'équipe le dit ;
// dans l'arène dimensionnelle, dont les artéfacts ne sont pas lus, non.
export function testRenduSiegeArtefactsDimension() {
  titre('rendu · Siège — artéfacts manquants : signalés, sauf dans l’arène dimensionnelle');
  faussLocalStorage();
  const base = equipe([['Lushen', 'wind'], ['Veromos', 'dark'], ['', '']], [120, 130, null], 0);
  const gear = { base: {}, runes: Array.from({ length: 6 }, (_, i) => ({ slot: i + 1 })), artifacts: [], relic: null } as unknown as GearSet;
  const team = { ...base, slots: base.slots.map((s) => (s.monsterId ? { ...s, gear } : s)) };
  const monsterById = new Map(MONSTRES.map((m) => [String(m.id), m]));
  const rien = () => {};
  const rendreEquipe = (avecArtefacts: boolean) =>
    texteVisible(
      rendre(
        <SiegeTeam
          avecArtefacts={avecArtefacts}
          team={team}
          index={0}
          monsters={MONSTRES}
          monsterById={monsterById}
          expanded={false}
          onToggleExpand={rien}
          onRemoveTeam={rien}
          onPickMonster={rien}
          onClearSlot={rien}
          onSlotRune={rien}
          onSlotTick={rien} onSlotBuffVit={rien}
          checkTicks={false}
          onDismissAlert={rien}
          onVoirSpeedTune={rien}
          onSwap={rien}
        />
      )
    );
  ok(rendreEquipe(true).includes('Artéfacts incomplets'), 'au siège : « Artéfacts incomplets »');
  ok(!rendreEquipe(false).includes('Artéfacts incomplets'), 'arène dimensionnelle : rien sur les artéfacts');
}

// L'en-tête bureau.
export function testRenduSiegeEnTete() {
  titre('rendu · Siège — l\'en-tête bureau et son menu « ⋯ »');
  for (const [side, nom] of [['defense', 'Decks de défense'], ['offense', 'Decks d’offense']] as const) {
    const html = rendreCamp(side);
    ok(texteVisible(html).includes(`${nom} 2 équipes`), `${nom} : le titre, puis le compteur`);
    ok(!!bouton(html, "Plus d'actions"), `${nom} : bouton « Plus d'actions »`);
    const menu = html.match(/<div[^>]*role="menu"[\s\S]*?<\/div><\/div>/)?.[0] ?? '';
    // (« Exporter » et « Importer » s'ajoutent en tête du menu.)
    egal(boutons(menu).map((b) => b.texte), ['Exporter', 'Importer', 'Créer un monstre', 'Tout effacer'], `${nom} : le menu porte Exporter, Importer, Créer un monstre, puis Tout effacer`);
    const exp = boutons(menu).find((b) => b.texte === 'Exporter');
    ok(!!exp && !exp.desactive && (exp.title ?? '').includes('.json'), `${nom} : « Exporter » actif, son infobulle parle du fichier .json`);
    ok((boutons(menu).find((b) => b.texte === 'Importer')?.title ?? '').includes('ne sont pas touchées'), `${nom} : « Importer » dit que les équipes existantes ne sont pas touchées`);
    ok(/aria-label="Chercher une équipe par monstre"/.test(html) && /placeholder="Nom du monstre…"/.test(html), `${nom} : le champ de recherche « Nom du monstre… »`);
    const hors = boutons(html.replace(menu, ''));
    ok(hors.some((b) => b.texte === 'Ajouter une équipe') && hors.some((b) => b.texte === 'Vérifier mes speed'), `${nom} : « Ajouter une équipe » et « Vérifier mes speed » restent visibles`);
  }
}
