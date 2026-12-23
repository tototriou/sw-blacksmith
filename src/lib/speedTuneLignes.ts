// Le MODÈLE de l'écran de speed tuning : une « ligne » (un monstre posé dans un
// camp) et tout ce qu'on en calcule.
//
// ⚠️ **L'écran n'est qu'un RENDU.** Tout ce qui décide — quelle vitesse a un
// monstre, quel sort il lance, ce que l'analyse écrit, qui sert d'adversaire de
// référence — vit ICI, en fonctions pures et testables. Cette logique a vécu
// dans le composant, où elle était invérifiable : c'est exactement là que se
// sont logés les écarts entre le siège et l'outil (un constructeur de
// `TuneMonstre` sur deux qui oubliait l'amplification de Miriam, une sélection
// de sort qui n'existait qu'à l'écran…).

import { Monster } from '../types';
import { LeadInfo, combatSpeed, isSiegeLeadActive, siegeLeadFor, speedLeadOf } from './speed';
import { Camp, ContenuSpeedTune, ModParTick, TuneMonstre, cleOccurrence, litOccurrence, tickDeVitesse } from './speedTune';
import { SortVitesse } from './speedTuneKit';
import { PassifVitesse, pointsDeGain } from './speedTunePassif';
import {
  ChoixSorts,
  DonneesKit,
  ModsAuto,
  CasesAuto,
  EntreeAuto,
  cumulsEstimes,
  plateauAvecSorts,
  rejoueEnGrilles,
  sortRetenu,
  sortSecondRetenu,
} from './speedTuneAuto';
import { DeckImporte } from './speedTuneDeck';

// Une ligne : un monstre ajouté, sa vitesse de runes, son camp, et ses deux
// grilles de modificateurs indexées par tick. `uid = camp:id` → un même monstre
// peut figurer des DEUX côtés, pas deux fois dans le même camp.
export interface Ligne {
  uid: string;
  monster: Monster;
  runeSpeed: number | null;
  camp: Camp;
  atbMod: ModParTick;
  atbAuto?: ModParTick; // cases adverses issues de l’analyse, recalculables
  // Provenance des cases des deux grilles, dans les deux camps (voir
  // `CasesAuto`). Absent sur une ligne enregistrée avant ce champ.
  casesAuto?: CasesAuto;
  speedMod: ModParTick;
  // Bonus d'artéfact « augmente l'effet du buff de vitesse » (%). Renseigné pour
  // les alliés seulement (on ne connaît pas les artéfacts d'en face).
  artefactBuff: number | null;
  // Le monstre porte le set RAPIDITÉ (Swift). ⚠️ Ce n'est pas un détail : ses
  // 25 % entrent dans la somme des pourcentages (totem + lead + swift) alors que
  // la « SPD runes » saisie les porte déjà à plat — d'où un écart d'UN point sur
  // la vitesse de combat, et un point suffit à rater un tick.
  swift?: boolean;
  // Les sets du monstre, quand ils viennent d'un deck importé : la Volonté et le
  // Bouclier posent des buffs, que certains passifs comptent (Chilling).
  sets?: string[];
  // Combien de fois le gain de son PASSIF s'est déclenché (buffs portés, tours
  // adverses passés, attaques…). ⚠️ La VALEUR du gain est lue dans son kit ; ce
  // qui dépend du combat, c'est le nombre de fois — c'est donc la seule chose
  // qu'on demande.
  cumulsPassif?: number | null;
  // Le gain du passif est-il pris en compte ? Actif par défaut (`undefined`) :
  // un passif est toujours en vigueur en jeu.
  passifActif?: boolean;
  // Adversaire de RÉFÉRENCE posé par l'analyse automatique (copie du monstre le
  // plus rapide de l'équipe au moment du clic).
  //
  // ⚠️ **L'analyse est un INSTANTANÉ, pas un abonnement.** Changer de deck
  // l'ARRÊTE : la référence est retirée et il faut recliquer sur « Lancer
  // l'analyse » — un adversaire copié d'une équipe qu'on vient de remplacer ne
  // veut plus rien dire, et le verdict aurait l'air juste sans l'être.
  //
  // Le premier réglage à la main retire aussi le drapeau : la ligne devient un
  // adversaire ordinaire, qu'on garde tel quel.
  reference?: boolean;
  // Masqué : gardé dans la liste (avec sa config) mais retiré des calculs et des
  // tableaux — pour tester une composition sans perdre le réglage d'un monstre.
  masque: boolean;
}
// `uid = camp:id` : un même monstre peut figurer des DEUX côtés, jamais deux
// fois dans le même camp.
export const uidDe = (camp: Camp, id: string | number) => `${camp}:${id}`;

// ⚠️⚠️ **L'ADVERSAIRE DE RÉFÉRENCE A SON PROPRE ESPACE DE NOMS.** Il portait
// l'uid ordinaire de son monstre (`ennemi:123`) — exactement celui qu'aurait une
// VRAIE ligne adverse pour ce même monstre. Quand le plus rapide de ton équipe
// se retrouvait aussi en face (le cas courant d'un miroir), poser la référence
// SUPPRIMAIT le vrai adverse et le remplaçait par une copie de ton allié : le
// verdict portait alors sur un plateau qui n'était pas le tien, sans un mot.
//
// ⚠️ **Un seul constructeur**, utilisé par `ligneReference` ET par l'écran qui
// passe `idReference` à l'analyse : écrits séparément, les deux divergeraient et
// ce que l'analyse écrit n'atterrirait nulle part.
export const uidReference = (id: string | number) => uidDe('ennemi', `ref:${id}`);
export const estUidReference = (uid: string) => uid.startsWith(uidReference(''));

export function ligneVierge(monster: Monster, camp: Camp): Ligne {
  return {
    uid: uidDe(camp, String(monster.id)),
    monster,
    runeSpeed: null,
    camp,
    atbMod: {},
    speedMod: {},
    casesAuto: { atb: {}, speed: {} },
    artefactBuff: null,
    masque: false,
  };
}

// Les lignes d'un deck importé. ⚠️ Elles REMPLACENT la composition du camp : un
// deck est une équipe, pas une liste de monstres à empiler.
export function lignesDeDeck(deck: DeckImporte, camp: Camp): Ligne[] {
  return deck.monstres.map(({ monster, runeSpeed, artefactBuff, swift, sets }) => ({
    ...ligneVierge(monster, camp),
    runeSpeed,
    artefactBuff,
    swift,
    sets,
  }));
}

// Une ligne, vue par le calcul partagé (speedTuneAuto).
export const entreeDe = (l: Ligne): EntreeAuto => ({
  id: l.uid,
  monster: l.monster,
  runeSpeed: l.runeSpeed,
  swift: l.swift,
  sets: l.sets,
  artefactBuff: l.artefactBuff,
  cumulsPassif: l.cumulsPassif,
  passifActif: l.passifActif,
  camp: l.camp,
  // ⚠️ Les grilles voyagent, mais l'analyse ne les lit QUE pour le camp d'en
  // face : elle écrit celles de ton camp, les lui redonner compterait deux fois
  // ce que les sorts posent. Voir `EntreeAuto`.
  atbMod: l.atbMod,
  atbAuto: l.atbAuto,
  speedMod: l.speedMod,
  casesAuto: l.casesAuto,
});

// ⚠️ **L'ORDRE DE L'ÉQUIPE EST UNE DONNÉE DU CALCUL, pas une présentation.**
// Deux monstres à la MÊME vitesse de combat sont départagés par leur place dans
// l'équipe (`placement`, voir `simuler`) : le premier de la liste joue le
// premier. C'est exactement le levier qu'on cherche quand un réglage fait finir
// deux monstres à la même vitesse — sans lui, le départage était subi.
//
// L'échange se fait avec le voisin DU MÊME CAMP, tel qu'il est affiché (masqués
// compris) : ce qu'on voit bouger est ce qui bouge. Au bout de la liste, rien ne
// bouge — c'est le bouton qui est désactivé, pas la fonction qui invente un tour.
export function deplacerDansCamp(lignes: Ligne[], uid: string, sens: -1 | 1): Ligne[] {
  const ligne = lignes.find((l) => l.uid === uid);
  if (!ligne) return lignes;
  const duMemeCamp = lignes.filter((l) => l.camp === ligne.camp);
  const i = duMemeCamp.findIndex((l) => l.uid === uid);
  const voisin = duMemeCamp[i + sens];
  if (!voisin) return lignes;
  return lignes.map((l) => (l.uid === uid ? voisin : l.uid === voisin.uid ? ligne : l));
}

export const visibles = (lignes: Ligne[]) => lignes.filter((l) => !l.masque);
export const duCamp = (lignes: Ligne[], camp: Camp) => visibles(lignes).filter((l) => l.camp === camp);

export function passifDe(l: Ligne, d: DonneesKit): PassifVitesse | null {
  if (l.monster.com2usId == null) return null;
  return (
    (d.passifs.get(l.monster.com2usId) ?? []).find((p) => p.gain || p.inconnu || p.amplifieBuff) ?? null
  );
}

export const passifActifDe = (l: Ligne) => l.passifActif !== false;

export function gainPassifDe(l: Ligne, d: DonneesKit): number {
  const p = passifDe(l, d);
  if (!p?.gain || !passifActifDe(l)) return 0;
  return pointsDeGain(p.gain, l.monster.stats.speed, l.cumulsPassif ?? 0);
}

// ⚠️ L'amplification des buffs d'un CAMP (Miriam) ne s'empile pas : on garde la
// plus forte. Elle s'AJOUTE au bonus d'artéfact de chacun plutôt que d'ouvrir un
// second chemin dans le moteur — deux mécaniques pour un même effet divergent.
export function ampliDe(lignes: Ligne[], camp: Camp, d: DonneesKit): number {
  let max = 0;
  for (const l of duCamp(lignes, camp)) {
    if (!passifActifDe(l)) continue;
    const a = passifDe(l, d)?.amplifieBuff;
    if (a?.equipe && a.valeur > max) max = a.valeur;
  }
  return max;
}

export function combatDe(l: Ligne, lead: LeadInfo | null, d: DonneesKit): number | null {
  // ⚠️ `combatSpeed` ne rend `null` que sur un `null` franc : une base absente
  // (monstre sans stats) le traverse et ressort en NaN, que le moteur avalerait
  // comme une vitesse valable. On refuse tout ce qui n'est pas un nombre.
  const base = combatSpeed(
    l.monster.stats.speed ?? null,
    l.runeSpeed,
    leadPour(lead, l),
    l.swift ?? false
  );
  if (base == null || !Number.isFinite(base)) return null;
  return base + gainPassifDe(l, d);
}

export const sortsDe = (l: Ligne, d: DonneesKit): SortVitesse[] =>
  (l.monster.com2usId != null ? d.sorts.get(l.monster.com2usId) : null) ?? [];

// Le sort effectivement lancé : celui qu'on a désigné, sinon celui du kit.
export function sortActif(l: Ligne, d: DonneesKit, choix: ChoixSorts): SortVitesse | null {
  const nom = choix.sort?.[l.uid];
  if (nom === '') return null;
  if (nom != null) return sortsDe(l, d).find((x) => x.nom === nom) ?? null;
  return sortRetenu(entreeDe(l), d);
}

export function sortSecondDe(l: Ligne, d: DonneesKit, choix: ChoixSorts): SortVitesse | null {
  const nom = choix.sort2?.[l.uid];
  if (nom === '') return null;
  if (nom != null) return sortsDe(l, d).find((x) => x.nom === nom) ?? null;
  return sortSecondRetenu(entreeDe(l), d);
}

// ⚠️ **Le lead d'un camp est un LEAD DE JEU, pas un pourcentage.** Il porte sa
// PORTÉE : « +33 % pour tous » et « +33 % pour les alliés Eau » ne se disent pas
// avec le même nombre, et un deck peut imposer l'un comme l'autre.
//
// Une version antérieure ne gardait que le nombre : les leads d'élément étaient
// alors soit perdus (le speed tune calculait plus lent que la card de siège, qui
// les comptait), soit recopiés sur chaque monstre — ce qui rendait le sélecteur
// du camp décoratif. `null` = aucun lead.
export interface Leads {
  allie: LeadInfo | null;
  ennemi: LeadInfo | null;
}

export const leadDe = (leads: Leads, camp: Camp) => (camp === 'allie' ? leads.allie : leads.ennemi);

// Ce que le lead d'un camp donne à CE monstre : tout, ou rien s'il n'est pas du
// bon élément. ⚠️ `siegeLeadFor` — la fonction qu'emploie la card de siège, pour
// que les deux écrans ne puissent pas répondre deux nombres différents.
export const leadPour = (lead: LeadInfo | null, l: Ligne) =>
  siegeLeadFor(lead, l.monster.element);

// ⚠️ **L'ENTRÉE DE L'ANALYSE, en un seul endroit** — le pendant de `tuneDe`, et
// pour la même raison : écrite au fil de l'eau chez l'appelant, elle finit par
// oublier un champ que personne ne voit manquer.
//
// ⚠️⚠️ **LE LEAD EN FAIT PARTIE.** `EntreeAuto.lead` n'était rempli nulle part
// dans l'écran, et le hook passait `lead: 0` : l'analyse calculait donc TOUTES
// les vitesses **sans le lead**, quand l'affichage, lui, l'appliquait. Les deux
// simulations ne parlaient pas des mêmes monstres — un lead de +28 % suffit à
// décaler un tour d'un tick, et l'effet écrit dans les grilles partait alors un
// tick trop loin. C'est le défaut qui a survécu à deux corrections : chacune
// visait le décalage, aucune ne voyait que les vitesses elles-mêmes divergeaient.
//
// ⚠️ **Le camp voyage aussi** : un adverse occupe des ticks, et l'analyse doit
// les voir (voir `analyseAutomatique`).
export function plateauDeLignes(lignes: Ligne[], leads: Leads): EntreeAuto[] {
  return visibles(lignes).map((l) => ({
    ...entreeDe(l),
    camp: l.camp,
    // Exactement ce que l'affichage applique (`combatDe`) : le lead du camp,
    // filtré par l'élément du monstre.
    lead: leadPour(leadDe(leads, l.camp), l),
  }));
}

// ⚠️ **L'ENTRÉE DU MOTEUR, en un seul endroit.** Elle a été écrite deux fois dans
// l'écran (une pour les tableaux, une pour l'analyse) et les deux ont divergé :
// l'amplification de Miriam n'entrait que dans l'une — l'outil en tenait compte
// pour remplir les grilles, mais pas pour dire si le combo passe.
//
// ⚠️ **Aucun effet chiffré de sort ici** : ce que les sorts posent a été ÉCRIT
// dans les grilles par l'analyse ; le rappliquer le compterait deux fois. Seul le
// tour rendu reste — c'est une structure (qui joue, combien de fois), pas une
// valeur.
// Les sorts des tours AJOUTÉS d'une ligne (index 0 = son 1ᵉʳ tour, laissé vide :
// il suit `sortActif`). `undefined` = tour sans choix, qui relance le 1ᵉʳ sort ;
// « Aucun sort » donne un effet vide. Rien quand aucun tour n'est ajouté.
function sortsDesTours(l: Ligne, d: DonneesKit, choix: ChoixSorts) {
  let dernier = 1;
  for (const cle of Object.keys(choix.sort ?? {})) {
    const { id, n } = litOccurrence(cle);
    if (id === l.uid && n > dernier) dernier = n;
  }
  if (dernier <= 1) return undefined;
  return Array.from({ length: dernier }, (_, i) => {
    if (i === 0) return undefined;
    const nom = choix.sort?.[cleOccurrence(l.uid, i + 1)];
    if (nom === '') return { rejoue: false, cooldown: 0 };
    if (nom == null) return undefined;
    const x = sortsDe(l, d).find((s) => s.nom === nom);
    return x ? { rejoue: x.rejoue, cooldown: x.cooldown } : undefined;
  });
}

// Regroupement par tick NATUREL (vitesse seule, sans modificateur) : le repère
// des ticks pose chaque portrait dans la case qui correspond à sa vitesse.
// ⚠️ Le gain de passif (`d`) en fait partie, comme dans la card et le tableau.
// ⚠️ Le tick naturel dépend de la taille du tick, donc du contenu (`contenu`).
export function parTickNaturel(
  lignes: Ligne[],
  leads: Leads,
  d: DonneesKit,
  contenu: ContenuSpeedTune = 'siege'
): Map<number, Ligne[]> {
  const map = new Map<number, Ligne[]>();
  for (const l of visibles(lignes)) {
    const c = combatDe(l, leadDe(leads, l.camp), d);
    if (c == null || c <= 0) continue;
    const n = tickDeVitesse(c, contenu);
    (map.get(n) ?? map.set(n, []).get(n)!).push(l);
  }
  return map;
}

export function tuneDe(lignes: Ligne[], leads: Leads, d: DonneesKit, choix: ChoixSorts): TuneMonstre[] {
  const out: TuneMonstre[] = [];
  // ⚠️ L'amplification d'un camp entre dans `artefactBuff` — le moteur ne connaît
  // qu'une somme — ET se garde à part dans `ampliBuff` : c'est ce qui empêche le
  // plafond de l'artéfact PROPOSÉ de mordre sur une part que le joueur ne
  // choisit pas (voir `plafondDe`).
  const ampli: Record<Camp, number> = {
    allie: ampliDe(lignes, 'allie', d),
    ennemi: ampliDe(lignes, 'ennemi', d),
  };
  for (const l of visibles(lignes)) {
    const c = combatDe(l, leadDe(leads, l.camp), d);
    if (c == null || c <= 0) continue;
    out.push({
      id: l.uid,
      combat: c,
      gainApresBuffs: passifDe(l, d)?.gain?.apresBuffs ? gainPassifDe(l, d) : 0,
      camp: l.camp,
      atbMod: l.atbMod,
      speedMod: l.speedMod,
      artefactBuff: (l.artefactBuff ?? 0) + ampli[l.camp],
      ampliBuff: ampli[l.camp],
      rejoue: sortActif(l, d, choix)?.rejoue ?? false,
      ...rejoueEnGrilles(sortActif(l, d, choix), sortsDesTours(l, d, choix)),
    });
  }
  return out;
}

// Le lead de vitesse PRÉSENT dans un camp : celui qu'un de ses monstres porte
// vraiment. Le plus fort quand plusieurs en ont un — un seul leader agit, et
// c'est celui-là qu'on placerait.
//
// ⚠️ **Un défaut, pas une contrainte.** Poser un monstre à lead de vitesse dans
// une équipe et devoir ensuite aller le redire dans l'encart était une saisie
// pour rien : l'information est déjà là. Le choix de l'utilisateur, lui, n'est
// jamais recouvert (voir `leadChoisi` dans useSpeedTune).
export function leadPresent(lignes: Ligne[], camp: Camp): LeadInfo | null {
  let meilleur: LeadInfo | null = null;
  for (const l of duCamp(lignes, camp)) {
    const info = speedLeadOf(l.monster);
    if (!isSiegeLeadActive(info) || !info) continue;
    if (!meilleur || info.amount > meilleur.amount) meilleur = info;
  }
  return meilleur;
}

// Le monstre le plus rapide de l'équipe : le modèle de l'adversaire de référence.
export function plusRapideAllie(lignes: Ligne[], leads: Leads, d: DonneesKit): Ligne | null {
  // ⚠️ **On compare sur les lignes DONT LES CUMULS SONT ESTIMÉS**, pas sur les
  // lignes telles quelles.
  //
  // `gainPassifDe` lit `cumulsPassif ?? 0` : tant que le compte de buffs n'est
  // pas écrit, un monstre à passif de vitesse vaut sa vitesse SANS son gain.
  // Chilling à 404 se lisait donc 364, et Ciri à 375 lui passait devant — la
  // référence copiait le mauvais monstre.
  //
  // ⚠️ Et le compte s'écrit par un EFFET (`estimerCumuls`), donc au rendu
  // SUIVANT : l'analyse, elle, part dans le même rendu. Le résultat dépendait
  // alors de l'ordre d'arrivée des données — bonne référence quand les kits
  // étaient déjà en cache, mauvaise à la première ouverture. Un bug « une fois
  // sur deux » qui n'était pas aléatoire du tout.
  //
  // ⚠️ **`estimerCumuls`, pas un calcul recopié** : c'est lui qui porte la règle
  // (une case JAMAIS touchée s'estime, une case vidée à la main reste vide). Deux
  // écritures de cette règle, et le modèle cesserait de suivre l'écran.
  const avecCumuls = estimerCumuls(lignes, d);
  let meilleur: Ligne | null = null;
  let vitesse = 0;
  for (const l of duCamp(avecCumuls, 'allie')) {
    const c = combatDe(l, leadDe(leads, 'allie'), d);
    if (c != null && c > vitesse) {
      vitesse = c;
      meilleur = l;
    }
  }
  return meilleur;
}

// L'adversaire de référence : une COPIE du plus rapide, posée en face.
//
// ⚠️ Elle recopie tout ce qui fait sa vitesse — runes, Swift, artéfact, sets et
// **compte de buffs effectif**. Dans l'autre camp, l'estimation des buffs ne
// verrait que lui : il serait plus lent que le monstre qu'il copie, et l'équipe
// passerait devant à tort.
export function ligneReference(modele: Ligne, lignes: Ligne[], d: DonneesKit): Ligne {
  return {
    ...ligneVierge(modele.monster, 'ennemi'),
    // ⚠️ Après `ligneVierge`, qui pose l'uid ordinaire du monstre.
    uid: uidReference(modele.monster.id),
    runeSpeed: modele.runeSpeed,
    artefactBuff: modele.artefactBuff,
    swift: modele.swift,
    sets: modele.sets,
    cumulsPassif:
      modele.cumulsPassif ??
      cumulsEstimes(entreeDe(modele), duCamp(lignes, modele.camp).map(entreeDe), d),
    passifActif: modele.passifActif,
    reference: true,
  };
}

// La COPIE d'une ligne dans le camp d'en face — un adversaire à part entière,
// pas un repère.
//
// ⚠️ **Elle recopie tout ce qui fait sa VITESSE**, comme `ligneReference` :
// runes, Swift, artéfact, sets et compte de buffs effectif. Ce dernier est
// ESTIMÉ depuis le camp d'origine quand il n'est pas déjà posé — dans son
// nouveau camp, l'estimation ne verrait que lui, il serait donc plus lent que le
// monstre qu'il copie et la comparaison ne voudrait plus rien dire. C'est
// exactement le piège que la référence documente.
//
// ⚠️ **Les GRILLES ne se recopient pas** (`atbMod`, `speedMod`). Elles disent ce
// qu'un sort a posé sur ce monstre DANS SON CAMP, tick par tick : transportées
// telles quelles, elles décriraient des boosts que personne n'a lancés en face.
// La copie repart donc de grilles vides, et l'analyse écrira les siennes.
//
// ⚠️ **Ce n'est PAS une référence** : elle ne suit pas l'équipe et n'est pas
// remplacée à chaque analyse. Poser un vrai adversaire fait d'ailleurs
// disparaître le repère automatique — c'est voulu : on ne compare plus à un
// étalon, on affronte quelqu'un.
export function ligneCopiee(modele: Ligne, lignes: Ligne[], d: DonneesKit): Ligne {
  const cible: Camp = modele.camp === 'allie' ? 'ennemi' : 'allie';
  return {
    ...ligneVierge(modele.monster, cible),
    runeSpeed: modele.runeSpeed,
    artefactBuff: modele.artefactBuff,
    swift: modele.swift,
    sets: modele.sets,
    cumulsPassif:
      modele.cumulsPassif ??
      cumulsEstimes(entreeDe(modele), duCamp(lignes, modele.camp).map(entreeDe), d),
    passifActif: modele.passifActif,
  };
}

// ⚠️ Toute saisie sur une ligne lui retire le drapeau « référence » : dès qu'on
// la règle, ce n'est plus une copie qui suit l'équipe mais un adversaire à part
// entière, et l'écraser serait une perte de travail.
export const aLaMain = (l: Ligne): Ligne => (l.reference ? { ...l, reference: false } : l);

// ⚠️ **0 est une VALEUR, pas un effacement** : une case à 0 annule ce que la
// compétence pose à ce tick. Seule une case VIDE (`null`) rend la main.
export function majMod(m: ModParTick, tick: number, v: number | null): ModParTick {
  const next = { ...m };
  if (v == null) delete next[tick];
  else next[tick] = v;
  return next;
}

// Une correction explicite devient manuelle, même si elle reprend le même
// chiffre qu'une case automatique : la relance doit respecter ce choix.
export function modifierMod(
  l: Ligne,
  champ: 'atbMod' | 'speedMod',
  tick: number,
  v: number | null
): Ligne {
  return {
    ...aLaMain(l),
    [champ]: majMod(l[champ], tick, v),
    ...(champ === 'atbMod' && l.atbAuto ? { atbAuto: majMod(l.atbAuto, tick, null) } : {}),
    ...(l.casesAuto
      ? {
          casesAuto: {
            ...l.casesAuto,
            [champ === 'atbMod' ? 'atb' : 'speed']: majMod(l.casesAuto[champ === 'atbMod' ? 'atb' : 'speed'], tick, null),
          },
        }
      : {}),
  };
}

// La provenance des cases d'une ligne : `null` quand elle est inconnue (grilles
// non vides sans `casesAuto`, état enregistré avant ce marquage).
export function casesSaisies(l: Ligne): { atb: ModParTick; speed: ModParTick } | null {
  const vide = Object.keys(l.atbMod).length === 0 && Object.keys(l.speedMod).length === 0;
  if (!l.casesAuto) return vide ? { atb: {}, speed: {} } : null;
  const garder = (m: ModParTick, auto: ModParTick) =>
    Object.fromEntries(Object.entries(m).filter(([t, v]) => auto[Number(t)] !== v));
  return { atb: garder(l.atbMod, l.casesAuto.atb), speed: garder(l.speedMod, l.casesAuto.speed) };
}

// Le plateau où l'écran cherche les vitesses (et artéfacts) REQUIS, une fois
// l'analyse passée : les sorts choisis, qui suivent leur lanceur, et les cases
// SAISIES des alliés à leur tick — jamais les cases que l'analyse a écrites,
// figées aux vitesses du moment (voir `plateauAvecSorts`). `null` quand la
// provenance d'une grille alliée est inconnue : les grilles restent alors la
// seule source sûre.
export function plateauDesRequis(lignes: Ligne[], leads: Leads, d: DonneesKit, choix: ChoixSorts): TuneMonstre[] | null {
  const saisies = new Map<string, { atb: ModParTick; speed: ModParTick }>();
  for (const l of visibles(lignes)) {
    if (l.camp !== 'allie') continue;
    const s = casesSaisies(l);
    if (!s) return null;
    saisies.set(l.uid, s);
  }
  return plateauAvecSorts(plateauDeLignes(lignes, leads), 0, d, { choix, deviner: false, saisiesAllies: saisies });
}

// Ce que l'analyse a écrit, reporté sur les lignes.
export function appliquerMods(
  lignes: Ligne[],
  mods: Map<string, ModsAuto>
): Ligne[] {
  return lignes.map((l) => {
    const m = mods.get(l.uid);
    return m ? { ...l, ...m } : l;
  });
}

// ⚠️ Le compte de buffs se pose tout seul (Chilling : +20 par buff porté), mais
// SEULEMENT sur une case jamais touchée. Une case vidée à la main (`null`) est
// un choix, et l'estimation ne repasse pas dessus.
export function estimerCumuls(lignes: Ligne[], d: DonneesKit): Ligne[] {
  let change = false;
  const next = lignes.map((l) => {
    if (l.cumulsPassif !== undefined || l.masque) return l;
    const p = passifDe(l, d);
    if (!p?.gain?.parCumul) return l;
    const n = cumulsEstimes(entreeDe(l), duCamp(lignes, l.camp).map(entreeDe), d);
    if (n <= 0) return l;
    change = true;
    return { ...l, cumulsPassif: n };
  });
  return change ? next : lignes;
}

// Les sorts choisis d'un camp s'en vont avec sa composition : rangés par
// monstre, ils survivraient sinon à un import et rejoueraient le choix fait pour
// l'équipe précédente.
export const oublierCamp = <T>(m: Record<string, T>, camp: Camp): Record<string, T> =>
  Object.fromEntries(Object.entries(m).filter(([uid]) => !uid.startsWith(`${camp}:`)));

// L'ordre voulu (« Ordre des sorts ») après l'import d'un deck dans `camp`.
//
// ⚠️ **Importer dans « Ton équipe » rend l'ordre aux VITESSES.** Rangé à la
// main (`range`), il ne suivait plus que la composition : les monstres du deck
// entraient en fin de liste dans l'ordre de leurs slots, leader en tête, et un
// monstre lent passait « premier » — l'analyse poussée jugeait alors un ordre
// que personne n'a choisi pour cette équipe. Le rangement portait sur l'équipe
// précédente, il s'en va avec elle. L'ordre ne range que des alliés : un import
// en face n'y touche pas.
export function ordreApresImport(
  camp: Camp,
  ordre: { voulu: string[]; range: boolean }
): { voulu: string[]; range: boolean } {
  return camp === 'allie' ? { voulu: [], range: false } : ordre;
}
