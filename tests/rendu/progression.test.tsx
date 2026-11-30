// La progression des objectifs, rendue : la vue Progression (l'arbre, le
// détail d'un palier et ses fiches au format des objectifs, les succès, ce que
// demande chaque rang), et le Résumé où elle tourne à côté des objectifs perso
// — ses cartes de branche et son bloc de « Où farmer ». Le calcul est vérifié
// par progression-objectifs.test.ts, le branchement dans l'app par app.test.tsx
// et navigation-adresses.test.ts.

import { RuneDetail } from '../../src/types';
import ObjectifsSection from '../../src/components/account/ObjectifsSection';
import ReglagesObjectifs from '../../src/components/ReglagesObjectifs';
import { setObjectifsCompte } from '../../src/hooks/useObjectifsCompte';
import { setChoixLangue } from '../../src/hooks/useLangue';
import { OBJECTIFS_DEFAUT } from '../../src/lib/objectifsCompte';
import { egal, ok, titre } from '../outils';
import { bouton, boutons, rendre, texteVisible } from './outils-rendu';

let id = 0;
// Un compte qui débute : une rune par emplacement des cinq sets du Castel, à
// plus de 70 % d'efficience et 7 de VIT en secondaire. Efficience et Vitesse à
// Challenger ★ (Challenger ★★ à 50 %), les artéfacts à Débutant.
const rune = (set: string, slot: number): RuneDetail => ({
  id: ++id,
  slot,
  set,
  rank: 6,
  rarity: 5,
  level: 15,
  main: { code: slot % 2 === 0 ? 4 : slot === 1 ? 3 : 1, value: 63 },
  subs: [{ code: 9, value: 30 }, { code: 10, value: 35 }, { code: 8, value: 7, grind: 0 }],
});
const runes = ['swift', 'energy', 'fatal', 'blade', 'despair'].flatMap((s) => [1, 2, 3, 4, 5, 6].map((e) => rune(s, e)));

export function testRenduProgression() {
  titre('Rendu — la progression des objectifs');
  setObjectifsCompte(OBJECTIFS_DEFAUT);
  const vue = (v: 'resume' | 'runes' | 'progression') => rendre(<ObjectifsSection vue={v} runes={runes} artifacts={[]} />);

  try {
    // ── La vue Progression ──
    let html = vue('progression');
    let t = texteVisible(html);
    ok(t.startsWith('Progression Des paliers d’objectifs pour tous les comptes, aux rangs de l’arène, du premier donjon à la fin de jeu.'), 'le titre de la vue et ce qu’elle montre');
    ok(t.includes('Débutant Challenger Combattant Conquérant Justicier Gardien Légende'), 'les rangs de l’arène en colonnes, Justicier compris');
    ok(t.includes('Runes Artéfacts Efficience Challenger ★ Vitesse Challenger ★ Attribut Débutant Type Débutant'), 'les deux domaines, et chaque branche avec son rang atteint');
    const noeuds = boutons(html).filter((b) => b.ariaLabel?.startsWith('Efficience, '));
    egal(noeuds.length, 15 * 2, 'quinze niveaux à étoiles par branche, à la souris et au doigt');
    egal(
      noeuds.slice(0, 3).map((b) => [b.ariaLabel, b.presse]),
      [
        ['Efficience, Challenger ★ : atteint', false],
        ['Efficience, Challenger ★★ : en cours, 50,0 %', true],
        ['Efficience, Challenger ★★★ : à venir', false],
      ],
      'chaque niveau dit son état ; le niveau visé de l’Efficience est ouvert d’office'
    );
    ok(!!bouton(html, 'Débutant : atteint') && !!bouton(html, 'Légende : à venir'), 'la racine et Légende se choisissent aussi');
    egal(
      [0, 1, 2, 3, 4, 5, 6].map((r) => html.includes(`data-insigne="${r}"`)),
      [true, true, true, true, true, true, true],
      'chaque rang a son insigne, d’après celui du jeu'
    );

    // Le détail du palier ouvert : l'étape du jeu, puis ses fiches, comme les
    // objectifs perso — une par set, deux runes à 50 % par emplacement.
    ok(
      t.includes('Challenger ★★ Efficience · Runes En cours · 50,0 % Géant et Dragon au B10, les sets du Castel · Le compte tel qu’il est : aucun « si max ».'),
      'le détail : le palier, sa branche, son état, l’étape du jeu qu’il prépare'
    );
    ok(t.includes('Les objectifs de ce palier Rapide 2 par emplacement · seuil 50 % 50,0 %'), 'une fiche par set : ce qu’elle vise par emplacement, son seuil, son score');
    ok(!t.includes('Max héro'), 'le compte tel qu’il est : pas de rangée « si max »');

    // Les succès, à part des rangs.
    ok(t.includes('Succès 1 paliers obtenus sur 57, à part des rangs'), 'les succès : leur compte de paliers (la Vitrine en bronze : six emplacements à 223)');
    ok(t.includes('Violente 10 runes Violente à : 105 % · 110 % · 115 % d’efficience 0 % / 105 %'), 'un succès de set : dix runes à une efficience, le palier est la qualité');
    ok(t.includes('Rune véloce Une rune à VIT en secondaire : 25 · 30 · 35 7 / 25'), 'un succès : son nom, ses paliers, la valeur face au prochain');

    // Ce que demande chaque rang, sous l'arbre : chaque palier résumé.
    ok(t.includes('Ce que demande chaque rang, à ★★★ Branche Challenger Géant et Dragon au B10, les sets du Castel Combattant'), 'le tableau des rangs, avec l’étape de chacun');
    ok(t.includes('Efficience Rapide, Énergie, Fatale, Lame, Désespoir : 3 par emplacement · 50 %'), 'Challenger : les sets du Castel, réunis');
    ok(t.includes('Violente : 12 par emplacement · 100 %'), 'Justicier : douze Violente par emplacement');

    // ── Le Résumé : les objectifs perso ET la progression ──
    html = vue('resume');
    t = texteVisible(html);
    ok(t.includes('Base') && t.includes('Premium'), 'les cartes des objectifs perso restent');
    ok(t.includes('Progression, branche par branche Runes · rang Challenger ★'), 'la progression : le rang d’un domaine, celui de sa branche la moins avancée');
    ok(t.includes('Efficience Challenger ★ Niveau 1 sur 16 Vers Challenger ★★ 50,0 %'), 'une carte par branche : le palier atteint, la jauge vers le suivant');
    ok(t.includes('Ce qui manque le plus Rapide 6 / 12'), 'les fiches qui manquent le plus');
    ok(!!bouton(html, 'Voir dans l’arbre'), 'une carte mène à son palier dans l’arbre');
    const perso = t.indexOf('Pour mes objectifs');
    const prog = t.indexOf('Pour la progression');
    ok(perso > 0 && prog > perso, '« Où farmer » : un bloc pour les objectifs perso, puis un pour la progression');
    ok(t.slice(prog).includes('Castel du Géant'), 'la progression : le Castel du Géant');

    // ── Les Runes et le Réglage restent aux objectifs perso ──
    t = texteVisible(vue('runes'));
    ok(t.includes('Profondeur par efficience · Base') && t.includes('Max héro'), 'les Runes : les paliers perso, avec leur « si max »');
    html = rendre(<ReglagesObjectifs />);
    ok(!boutons(html).some((b) => b.texte === 'Mes objectifs'), 'pas de mode à choisir dans le réglage');

    // ── En anglais ──
    setChoixLangue('en');
    try {
      t = texteVisible(vue('progression'));
      ok(t.includes('Beginner Challenger Fighter Conqueror Punisher Guardian Legend'), 'en anglais : les rangs de l’arène du client anglais');
      ok(t.includes('Efficiency Challenger ★ Speed Challenger ★ Element Beginner Archetype Beginner'), 'en anglais : les branches');
      ok(t.includes('Achievements') && t.includes('10 Violent runes at: 105% · 110% · 115% efficiency'), 'en anglais : les succès');
      t = texteVisible(vue('resume'));
      ok(t.includes('For my goals') && t.includes('For the progression'), 'en anglais : les deux blocs de « Où farmer »');
    } finally {
      setChoixLangue('auto');
    }
  } finally {
    setObjectifsCompte(OBJECTIFS_DEFAUT);
  }
}
