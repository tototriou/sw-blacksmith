// Les phrases de l'ordre de tour et du tick (feat-ordre-et-tick.md) : la ligne
// d'état d'une carte, les phrases de la bande d'équipe, celles de l'encart et
// de la confirmation. Un seul endroit : une vitesse de combat y est TOUJOURS
// suivie du bonus de runes du monstre dont on parle (décision de l'utilisateur).
import type { Langue } from '../../../i18n/langue';
import type { Dictionnaire } from '../../../i18n/fr';
import { formatNombre } from '../../../i18n/format';
import { concerne, plageDuTick, plageLibre, type BorneOrdre, type Plage, type ProblemeTour } from '../../../lib/ordreEtTick';
import type { ContenuSpeedTune } from '../../../lib/speedTune';
import { bonusDuMembre, type GroupeTours, type TourMembre } from '../../../lib/toursOptimizer';

export interface EtatCarte {
  texte: string;
  ton: 'neutre' | 'good' | 'warn' | 'bad';
  // Le réglage en cause, marqué sur la carte.
  rang: boolean;
  tick: boolean;
}

export function textesTour(t: Dictionnaire, langue: Langue, groupe: GroupeTours, contenu: ContenuSpeedTune) {
  const o = t.optimizer.tour;
  const n = (v: number) => formatNombre(v, langue);
  const signe = (v: number) => (v < 0 ? `−${n(-v)}` : `+${n(v)}`);
  const membre = (cle: string) => groupe.membres.find((m) => m.cle === cle);
  const nom = (cle: string) => membre(cle)?.monster.name ?? t.optimizer.equipe.introuvable;
  const noms = (cles: readonly string[]) => cles.map(nom).join(cles.length === 2 ? o.raison.et : ', ');

  // Le build validé d'un membre donne son bonus exact ; toute autre vitesse se
  // traduit par sa plage. Kit en chargement : le chiffre seul.
  const vitesse = (m: TourMembre | undefined, v: number): string => {
    const b = m && (v === m.combat && m.entrees ? { min: m.entrees.runeSpeed, max: null } : bonusDuMembre(m, { min: v, max: null }));
    return b?.min != null ? o.vitesse(n(v), signe(b.min)) : n(v);
  };
  const plage = (m: TourMembre, p: Plage): string => {
    if (p.min !== null && p.min === p.max) return vitesse(m, p.min);
    const b = bonusDuMembre(m, p);
    const de = (v: number | null | undefined) => (v == null ? '…' : signe(v));
    if (p.min === null) return p.max === null ? '' : o.auPlus(n(p.max), de(b?.max));
    return p.max === null ? o.auMoins(n(p.min), de(b?.min)) : o.plage(n(p.min), n(p.max), de(b?.min), de(b?.max));
  };

  const etat = (m: TourMembre, validee: boolean): EtatCarte => {
    const de = (type: ProblemeTour['type']) => groupe.problemes.find((p) => p.type === type && concerne(p, m.cle));
    const bad = (texte: string, rang: boolean, tick: boolean): EtatCarte => ({ texte, ton: 'bad', rang, tick });
    const tick = de('tick');
    if (tick?.type === 'tick') {
      const v = vitesse(m, tick.combat);
      return bad(tick.manque > 0 ? o.court.tickBas(v, tick.manque, tick.tick) : o.court.tickHaut(v, tick.tickReel, tick.tick), false, true);
    }
    const ordre = de('ordre');
    if (ordre?.type === 'ordre') {
      return ordre.cle === m.cle ? bad(o.court.apres(vitesse(m, ordre.combat), nom(ordre.autre)), true, false)
        : bad(o.court.avant(vitesse(m, ordre.combatAutre), nom(ordre.cle)), true, false);
    }
    const reglages = de('reglages');
    if (reglages?.type === 'reglages') return bad(o.court.reglages(reglages.cle === m.cle ? reglages.tick : reglages.tickAutre), true, true);
    if (de('impossible')) return bad(o.court.impossible, m.rang !== null, m.tick !== null);
    const reste = { rang: false, tick: false };
    if (m.tickDeCote) return { texte: o.deCote(m.tickDeCote.n, o.contenus[m.tickDeCote.contenu]), ton: 'warn', ...reste };
    if (validee) return { texte: m.combat === null ? t.optimizer.validation.valide : o.valide(vitesse(m, m.combat)), ton: 'good', ...reste };
    if (plageLibre(m.plages.commune)) return { texte: o.pasValide, ton: 'neutre', ...reste };
    return { texte: m.decalage ? o.cherche(plage(m, m.plages.commune)) : o.kits, ton: 'neutre', ...reste };
  };

  // D'où vient chaque borne de la plage d'un membre.
  const raisons = (m: TourMembre): string[] => {
    const borne = (b: BorneOrdre | null, sens: 'apres' | 'avant') => {
      if (!b) return [];
      const limite = plage(m, sens === 'avant' ? { min: b.limite, max: null } : { min: null, max: b.limite });
      return [b.valide ? o.raison[sens](noms(b.cles), vitesse(membre(b.cles[0]), b.valeur), limite) : o.raison.garde(noms(b.cles), limite)];
    };
    return [...(m.tick !== null ? [o.raison.tick(m.tick, plage(m, plageDuTick(m.tick, contenu)))] : []),
      ...borne(m.plages.apres, 'apres'), ...borne(m.plages.avant, 'avant')];
  };

  const phrase = (p: ProblemeTour): string => {
    const q = o.probleme, m = membre(p.cle);
    if (p.type === 'reglages') return q.reglages(nom(p.cle), p.tick, nom(p.autre), p.tickAutre);
    if (p.type === 'impossible') return q.impossible(nom(p.cle), m ? raisons(m).join(' ') : '');
    if (p.type === 'tick') {
      return p.manque > 0 ? q.tickBas(nom(p.cle), vitesse(m, p.combat), p.manque, p.tick)
        : q.tickHaut(nom(p.cle), vitesse(m, p.combat), -p.manque, p.tickReel, p.tick);
    }
    const f = p.combat === p.combatAutre ? q.egalite : q.ordre;
    return f(nom(p.cle), vitesse(m, p.combat), nom(p.autre), vitesse(membre(p.autre), p.combatAutre));
  };

  return { nom, noms, vitesse, plage, etat, raisons, phrase };
}
export type TextesTour = ReturnType<typeof textesTour>;
