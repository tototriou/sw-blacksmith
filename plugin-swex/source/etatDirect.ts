// Le compte tenu à jour EN DIRECT par le plugin SWEX « SW Blacksmith Live » :
// on part de la réponse de connexion (`HubUserLogin`, exactement ce qu'écrit
// ProfileExport), puis on applique ce que le serveur renvoie à chaque commande
// — runes, artéfacts, monstres, pierres de meule et gemmes.
//
// Calcul PUR (aucun accès disque, aucun Electron) : le plugin l'assemble en un
// seul fichier (plugin-swex/), les tests le rejouent sur un journal fabriqué.
//
// ⚠️ **Un registre, pas l'arbre de l'export.** Le jeu renvoie une rune seule
// (meule, amélioration), un monstre complet avec ses runes (équipement,
// combat), ou une liste à retirer (vente). Tenir l'arbre (runes DANS les
// monstres, ou dans l'inventaire) obligerait chaque règle à chercher où vit
// l'objet. On tient donc un registre par identifiant, et c'est l'ÉCRITURE
// (`versExport`) qui range : une rune dont `occupied_type` vaut 1 et dont le
// monstre existe est portée par lui, toute autre est dans l'inventaire.
//
// ⚠️ **Une règle par commande pour ce qui DISPARAÎT, une lecture générale
// pour ce qui change ou arrive.** Le serveur renvoie l'état courant de tout
// objet touché : une rune, un monstre, un lot de pierres vus dans une réponse
// remplacent ceux du registre. Mais certaines réponses montrent des objets qui
// ne sont PAS l'état du compte :
//  - `SellRune` renvoie les runes VENDUES (pour le rachat), `SellArtifacts` les
//    artéfacts vendus : les reprendre les ressusciterait ;
//  - le siège, la guilde, la RTA, l'arène dimensionnelle montrent des
//    INSTANTANÉS de monstres (défense posée il y a trois jours, préréglages de
//    runes de la RTA, box dimensionnelle) : les reprendre écraserait les vrais.
// Ces commandes sont écartées de la lecture générale (`HORS_LECTURE`), et ce
// qu'elles retirent — ou rachètent — est appliqué par leur règle (`REGLES`).

export type Json = Record<string, any>;

export interface EtatDirect {
  wizardId: number;
  // La réponse de connexion, dont on remplace à l'écriture les listes tenues
  // ci-dessous. Jamais modifiée.
  connexion: Json;
  // Registres, dans l'ordre de la connexion (une Map garde l'ordre d'insertion,
  // et remplacer une clé garde sa place) : un objet nouveau va à la fin.
  runes: Map<number, Json>;
  artefacts: Map<number, Json>;
  unites: Map<number, Json>;
  crafts: Map<number, Json>;
  // ⚠️ Une relique n'est PAS exclusive : plusieurs monstres portent la même.
  // La liste du compte (`relics`) les contient TOUTES, portées ou non ; un
  // monstre en garde sa copie. Elle se tient donc à part, sans rangement.
  reliques: Map<number, Json>;
  // Les ÉQUIPES du jeu et les marqueurs, sous les entrées de l'export : un deck
  // enregistré (`deck_list`), une rune d'un build RTA
  // (`world_arena_rune_equip_list`), une liste de favoris
  // (`favorite_unit_list`), le marqueur d'une rune (`rune_lock_list`).
  decks: Map<number, Json>;
  runesRta: Map<number, Json>;
  favoris: Map<number, Json>;
  marqueurs: Map<number, Json>;
  // Les NOMS donnés aux marqueurs en jeu (`markers`), runes et monstres.
  nomsMarqueurs: Map<number, Json>;
  // Heure serveur de la dernière réponse appliquée : la fraîcheur affichée.
  tvalue: number | null;
  // Ce que la commande en cours a touché, par registre : l'objet final, ou
  // `null` s'il a disparu. Rempli par `mettre` et `oter`, rendu par `appliquer`.
  touches: Record<NomRegistre, Map<number, Json | null>> | null;
}

// Les registres, sous les noms du fichier écrit.
export const REGISTRES = ['runes', 'artefacts', 'unites', 'crafts', 'reliques', 'decks', 'runesRta', 'favoris', 'marqueurs', 'nomsMarqueurs'] as const;
export type NomRegistre = (typeof REGISTRES)[number];
// Ceux qui décrivent les équipes : un changement de l'un d'eux tient les pages
// de l'app à jour (bureau/swexEquipes.ts).
export const REGISTRES_EQUIPES: readonly NomRegistre[] = ['decks', 'runesRta', 'favoris'];

// La clé d'un deck : son type, et son rang dans ce type (101, 601… pour les
// contenus à étages).
const RANGS_PAR_TYPE = 1_000_000;
const cleDeck = (d: Json) => Number(d.deck_type) * RANGS_PAR_TYPE + Number(d.deck_seq);
// La clé d'un nom de marqueur : ce qu'il marque (1 : les runes) et son numéro.
const cleNom = (m: Json) => Number(m.type) * RANGS_PAR_TYPE + Number(m.sub_type);

// Ce qu'une commande a changé : l'état FINAL de chaque objet touché, et ce qui
// a disparu. Une ligne du fichier live (`type: 'changement'`).
export interface Changement {
  type: 'changement';
  t: number | null;
  commande: string;
  maj: Partial<Record<NomRegistre, Json[]>>;
  retires: Partial<Record<NomRegistre, number[]>>;
}

// ⚠️ **Une liste du jeu peut arriver en OBJET indexé** (`{"1": …, "3": …}`,
// une liste à trous). Parcourue telle quelle, elle levait une exception dès la
// connexion (« object is not iterable ») : le plugin ne suivait alors rien de
// la session. Toute liste lue dans une réponse ou une requête passe donc par
// `enListe` (ses valeurs, dans l'ordre), ou par `objets` quand elle contient
// des objets du compte ; une autre valeur ne donne rien.
export function enListe(x: unknown): unknown[] {
  if (Array.isArray(x)) return x;
  return x && typeof x === 'object' ? Object.values(x) : [];
}
export function objets(x: unknown): Json[] {
  return enListe(x).filter((o): o is Json => !!o && typeof o === 'object' && !Array.isArray(o));
}
// Un monstre dont les runes ou les artéfacts sont en objet : copié, avec des
// listes — l'export, et l'import de l'app qui le lit, n'en connaissent pas
// d'autre forme. Déjà en listes : le même objet.
function uniteEnListes(u: Json): Json {
  const aConvertir = ['runes', 'artifacts', 'relics'].filter((k) => k in u && !Array.isArray(u[k]));
  if (!aConvertir.length) return u;
  const copie = { ...u };
  for (const k of aConvertir) copie[k] = objets(u[k]);
  return copie;
}

function noter(etat: EtatDirect, nom: NomRegistre, id: number, objet: Json | null) {
  etat.touches?.[nom].set(id, objet);
}
function mettre(etat: EtatDirect, nom: NomRegistre, id: number, objet: Json) {
  const o = nom === 'runes' ? avecSousStatsCompletes(objet) : objet;
  etat[nom].set(id, o);
  noter(etat, nom, id, o);
}

// ⚠️ Une rune GAGNÉE en combat (`changed_item_list`) arrive avec des sous-stats
// en deux cases, `[type, valeur]` ; l'export les écrit en quatre,
// `[type, valeur, gemme, meule]`. Une rune qui vient de tomber n'est ni gemmée
// ni meulée : on complète par des zéros, comme le serveur à la connexion
// suivante (vérifié au rejeu d'un journal réel).
function avecSousStatsCompletes(r: Json): Json {
  if (!Array.isArray(r.sec_eff) || r.sec_eff.every((s: unknown) => !Array.isArray(s) || s.length >= 4)) return r;
  return { ...r, sec_eff: r.sec_eff.map((s: unknown) => (Array.isArray(s) && s.length < 4 ? [...s, 0, 0, 0, 0].slice(0, 4) : s)) };
}
function oter(etat: EtatDirect, nom: NomRegistre, id: number) {
  if (etat[nom].delete(id)) noter(etat, nom, id, null);
}

// Les clés qui ne doivent JAMAIS sortir dans le fichier écrit : la session du
// jeu (ProfileExport, lui, les écrit).
const SECRETS = ['session_key', 'session_key_node', 'reqid'];

// Commandes dont la réponse ne décrit pas l'état du compte (voir en tête).
// ⚠️ `RewardInfo` : l'aperçu des récompenses de l'arène serveur montre encore
// une rune reçue puis VENDUE dans la foulée — relue, elle revenait.
const HORS_LECTURE =
  /^(Sell|sell)|Repurchase|RewardInfo|dimensionarena|guild(?!maze)|siege|rival|rtpvp|worldarena|world_arena|snapshot|stats|visit|friend|draft|test|ranking|replay|getUnit/i;

// Clés d'une réponse à ne jamais lire, quelle que soit la commande : listes de
// rachat (objets vendus), états « avant » d'une modification, historiques.
// ⚠️ `reward_result` : l'arène serveur renvoie, à chaque récompense reçue,
// l'historique de TOUTES celles de la saison — une rune reçue puis vendue y
// figure encore. Seule l'entrée de la récompense reçue est lue
// (`LECTURES_CIBLEES`).
const CLES_IGNOREES = /repurchase|prev|before|history|reward_result/i;

// Commandes dont on ne lit QU'UNE partie de la réponse.
const LECTURES_CIBLEES: Record<string, (res: Json) => unknown> = {
  receiveServerArenaReward_v2: (res) =>
    objets(res.user_reward_info?.reward_result).filter((r) => Number(r.reward_id) === Number(res.reward_id)),
};

// Les objets DU COMPTE, reconnus à leur forme. ⚠️ Le `wizard_id` est exigé (et
// comparé, voir `parcourir`) : sans lui passaient les monstres ennemis d'un
// donjon et ceux des decks recommandés par la communauté. Une rune doit être
// portée (1) ou en inventaire (2) : `occupied_type` 3, c'est une rune EN VENTE
// au marché noir, au nom du joueur.
const estRune = (o: Json) =>
  'rune_id' in o && 'slot_no' in o && 'set_id' in o && Array.isArray(o.sec_eff) && [1, 2].includes(Number(o.occupied_type));
const estArtefact = (o: Json) => 'rid' in o && 'pri_effect' in o && Array.isArray(o.sec_effects) && 'natural_rank' in o;
// Un monstre COMPLET : ses runes sont des objets (un deck n'en donne que les
// identifiants), en liste ou en objet indexé (`enListe`), et il a son niveau.
const estUnite = (o: Json) =>
  'unit_id' in o &&
  'unit_master_id' in o &&
  'unit_level' in o &&
  !!o.runes &&
  typeof o.runes === 'object' &&
  enListe(o.runes).every((r: unknown) => !!r && typeof r === 'object');
const estCraft = (o: Json) => 'craft_item_id' in o && 'craft_type' in o && 'craft_type_id' in o && 'amount' in o;
const estRelique = (o: Json) => 'rid' in o && 'durability' in o && Array.isArray(o.sec_effect) && Array.isArray(o.pri_effect);

export function depuisConnexion(connexion: Json): EtatDirect {
  const etat: EtatDirect = {
    wizardId: Number(connexion.wizard_info?.wizard_id ?? connexion.wizard_id),
    connexion,
    runes: new Map(),
    artefacts: new Map(),
    unites: new Map(),
    crafts: new Map(),
    reliques: new Map(),
    decks: new Map(),
    runesRta: new Map(),
    favoris: new Map(),
    marqueurs: new Map(),
    nomsMarqueurs: new Map(),
    tvalue: typeof connexion.tvalue === 'number' ? connexion.tvalue : null,
    touches: null,
  };
  for (const u of objets(connexion.unit_list)) poserUnite(etat, u, false);
  for (const r of objets(connexion.runes)) etat.runes.set(r.rune_id, r);
  for (const a of objets(connexion.artifacts)) etat.artefacts.set(a.rid, a);
  for (const c of objets(connexion.rune_craft_item_list)) etat.crafts.set(c.craft_item_id, c);
  for (const r of objets(connexion.relics)) etat.reliques.set(r.rid, r);
  for (const [i, d] of objets(connexion.deck_list).entries()) {
    // Un deck sans rang garde sa place, après les autres de son type.
    const cle = cleDeck(d);
    etat.decks.set(Number.isFinite(cle) ? cle : (Number(d.deck_type) || 0) * RANGS_PAR_TYPE + RANGS_PAR_TYPE / 2 + i, d);
  }
  for (const r of objets(connexion.world_arena_rune_equip_list)) etat.runesRta.set(Number(r.rune_id), r);
  for (const f of objets(connexion.favorite_unit_list)) etat.favoris.set(Number(f.type), f);
  for (const m of objets(connexion.rune_lock_list)) etat.marqueurs.set(Number(m.rune_id), m);
  // Un nom sans numéro garde sa place, sous une clé que rien d'autre ne prend.
  for (const [i, m] of objets(connexion.markers).entries()) etat.nomsMarqueurs.set(Number.isFinite(cleNom(m)) ? cleNom(m) : -1 - i, m);
  return etat;
}

// Un monstre complet : il remplace l'ancien, et ses runes et artéfacts entrent
// au registre avec lui (ils disent qui les porte).
//
// ⚠️ Ce qu'il portait et ne porte plus est RENDU à l'inventaire : sans quoi
// une rune retirée garderait `occupied_id` = ce monstre et lui serait
// rattachée à l'écriture. Une rune passée à un autre monstre de la même
// réponse est reprise par lui, avant ou après : son objet dit son nouveau
// porteur, il ne correspond plus à celui-ci.
// `rendre` : faux à la connexion, où rien n'a encore été porté.
function poserUnite(etat: EtatDirect, brut: Json, rendre = true) {
  const u = uniteEnListes(brut);
  const id = Number(u.unit_id);
  if (rendre) {
    const runes = new Set(objets(u.runes).map((r) => Number(r.rune_id)));
    const artefacts = new Set(objets(u.artifacts).map((a) => Number(a.rid)));
    for (const [rid, r] of etat.runes)
      if (Number(r.occupied_type) === 1 && Number(r.occupied_id) === id && !runes.has(rid))
        mettre(etat, 'runes', rid, { ...r, occupied_type: 2, occupied_id: 0 });
    for (const [aid, a] of etat.artefacts)
      if (Number(a.occupied_id) === id && !artefacts.has(aid)) mettre(etat, 'artefacts', aid, { ...a, occupied_id: 0, slot: 0 });
  }
  mettre(etat, 'unites', id, u);
  for (const r of objets(u.runes)) mettre(etat, 'runes', r.rune_id, r);
  for (const a of objets(u.artifacts)) mettre(etat, 'artefacts', a.rid, a);
}

// Les objets du compte vus dans une réponse, en profondeur. Seuls ceux de
// l'invocateur suivi comptent : une réponse peut montrer ceux d'un autre
// (ami, adversaire).
interface Vus {
  runes: Json[];
  artefacts: Json[];
  unites: Json[];
  crafts: Json[];
  reliques: Json[];
}

function parcourir(x: unknown, moi: number, vus: Vus) {
  if (Array.isArray(x)) {
    for (const y of x) parcourir(y, moi, vus);
    return;
  }
  if (!x || typeof x !== 'object') return;
  const o = x as Json;
  // Un identifiant nul (`rune_id: 0`) : un APERÇU de récompense (passe de
  // combat), pas un objet du compte.
  const id = Number(o.rune_id ?? o.rid ?? o.unit_id ?? o.craft_item_id ?? 0);
  if (Number(o.wizard_id) === moi && id > 0) {
    if (estUnite(o)) {
      vus.unites.push(o);
      // Ses runes et artéfacts entrent avec lui ; ses reliques, copies de
      // celles du compte, en donnent l'état courant.
      for (const r of objets(o.relics)) if (estRelique(r)) vus.reliques.push(r);
      return;
    }
    if (estRelique(o)) {
      vus.reliques.push(o);
      return;
    }
    if (estRune(o)) {
      vus.runes.push(o);
      return;
    }
    if (estArtefact(o)) {
      vus.artefacts.push(o);
      return;
    }
    if (estCraft(o)) {
      vus.crafts.push(o);
      return;
    }
  }
  for (const [k, v] of Object.entries(o)) if (!CLES_IGNOREES.test(k)) parcourir(v, moi, vus);
}

// Ce que changent les commandes qui ont leur RÈGLE, appliquée qu'elles soient
// ou non hors lecture générale : ce qu'elles retirent du compte, lu dans la
// requête (ce que le joueur a vendu) ou dans la réponse (ce que le serveur dit
// avoir retiré) ; et le rachat.
const REGLES: Record<string, (etat: EtatDirect, req: Json, res: Json) => void> = {
  // ⚠️ Le rachat d'une rune vendue : hors lecture générale (les listes de
  // rachat montrent des runes VENDUES), mais sa réponse donne la rune rachetée,
  // revenue dans l'inventaire.
  RepurchaseRune: (e, _req, res) => {
    const r = res.rune;
    if (r && typeof r === 'object' && Number(r.wizard_id) === e.wizardId && estRune(r)) mettre(e, 'runes', Number(r.rune_id), r);
  },
  SellRune: (e, req) => {
    for (const id of enListe(req.rune_id_list)) oter(e, 'runes', Number(id));
  },
  SellArtifacts: (e, req) => {
    for (const id of enListe(req.artifact_ids)) oter(e, 'artefacts', Number(id));
  },
  // Une pierre vendue : la réponse donne le lot restant (lu plus bas, même
  // pour ces commandes hors lecture générale).
  SellRuneCraftItem_v2: (e, _req, res) => {
    if (res.rune_craft_item) poserCraft(e, res.rune_craft_item);
  },
  SellRuneCraftItemList: (e, req, res) => {
    const restants = new Map<number, Json>(objets(res.rune_craft_item_list).map((c) => [c.craft_item_id, c]));
    for (const c of objets(req.craft_item_list)) {
      const reste = restants.get(c.craft_item_id);
      if (reste) poserCraft(e, reste);
      else oter(e, 'crafts', Number(c.craft_item_id));
    }
  },
  // Les decks enregistrés d'un contenu (attaques de siège et d'arène, donjons).
  // ⚠️ La réponse donne TOUS ceux du type : un deck qui n'y est plus a été
  // supprimé, et les suivants sont renumérotés.
  setDeckList: (e, _req, res) => {
    const info = res.deck_info;
    const type = Number(info?.deck_type);
    if (!Number.isFinite(type) || !info.deck_list || typeof info.deck_list !== 'object') return;
    const recus = new Map<number, Json>();
    for (const d of objets(info.deck_list))
      if (Number(d.deck_type) === type && Number.isFinite(cleDeck(d))) recus.set(cleDeck(d), d);
    for (const [cle, d] of [...e.decks]) if (Number(d.deck_type) === type && !recus.has(cle)) oter(e, 'decks', cle);
    for (const [cle, d] of recus) if (JSON.stringify(e.decks.get(cle)) !== JSON.stringify(d)) mettre(e, 'decks', cle, d);
  },
  // Les runes d'un build RTA (`content_type` et `type` 1, les seuls relevés) :
  // celles posées quittent le build qui les avait, celles retirées n'en ont
  // plus. Ce que le monstre porte hors RTA ne bouge pas.
  UpdateRuneEquip: (e, req, res) => {
    if (Number(req.content_type) !== 1 || Number(req.type) !== 1) return;
    const monstre = Number(req.occupied_id);
    if (!(monstre > 0)) return;
    for (const id of enListe(res.unequip_rune_id_list)) oter(e, 'runesRta', Number(id));
    for (const id of enListe(res.equip_rune_id_list))
      if (Number(id) > 0) mettre(e, 'runesRta', Number(id), { rune_id: Number(id), occupied_id: monstre });
  },
  // Les favoris (type 1 : RTA), en entier dans la requête.
  updateFavoriteUnitIdList: (e, req) => {
    const type = Number(req.type);
    const liste = req.favorite_unit_id_list;
    if (!Number.isFinite(type) || !liste || typeof liste !== 'object') return;
    const avant = e.favoris.get(type);
    if (JSON.stringify(avant?.unit_id_list) === JSON.stringify(liste)) return;
    mettre(e, 'favoris', type, { ...(avant ?? { wizard_id: e.wizardId, type }), unit_id_list: liste });
  },
  // Le marqueur de runes ; 0 : retiré. ⚠️ Une rune demandée que la réponse ne
  // redit pas prend le marqueur de la requête : la commande a réussi.
  setRuneMarker: (e, req, res) => {
    const poses = new Map<number, Json>();
    if (Number.isInteger(Number(req.lock_type ?? NaN)))
      for (const id of enListe(req.rune_id_list))
        poses.set(Number(id), { wizard_id: e.wizardId, rune_id: Number(id), lock_type: Number(req.lock_type) });
    for (const m of objets(res.rune_lock_list)) poses.set(Number(m.rune_id), m);
    for (const [id, m] of poses) {
      if (!(id > 0)) continue;
      if (!(Number(m.lock_type) > 0)) oter(e, 'marqueurs', id);
      else if (Number(e.marqueurs.get(id)?.lock_type) !== Number(m.lock_type)) mettre(e, 'marqueurs', id, m);
    }
  },
};

// Les noms des marqueurs, changés en jeu. ⚠️ **Reconnus à leur FORME**, celle de
// `markers` à la connexion (`type`, `sub_type`, `description`) : la commande qui
// renomme n'a pas été relevée dans un journal réel. On lit donc la liste
// `markers` de toute réponse du compte et, pour une commande de marqueur, sa
// requête puis sa réponse à toute profondeur.
const estNomMarqueur = (o: Json) => Number(o.type) > 0 && Number(o.sub_type) > 0 && typeof o.description === 'string';
function lireNomsMarqueurs(etat: EtatDirect, commande: string, req: Json, res: Json) {
  const noms: Json[] = [];
  const chercher = (x: unknown) => {
    if (!x || typeof x !== 'object') return;
    if (!Array.isArray(x) && estNomMarqueur(x as Json)) {
      noms.push(x as Json);
      return;
    }
    for (const [k, v] of Object.entries(x)) if (!CLES_IGNOREES.test(k)) chercher(v);
  };
  if (/marker/i.test(commande)) {
    chercher(req);
    chercher(res);
  } else noms.push(...objets(res.markers).filter(estNomMarqueur));
  // La dernière forme lue l'emporte : la réponse, sur la requête.
  const derniers = new Map(noms.map((m) => [cleNom(m), m]));
  for (const [cle, m] of derniers) {
    const avant = etat.nomsMarqueurs.get(cle);
    if ((avant?.description ?? '') === m.description) continue;
    // Seuls ces champs : la requête porte aussi la session du jeu.
    mettre(etat, 'nomsMarqueurs', cle, { ...avant, type: Number(m.type), sub_type: Number(m.sub_type), description: m.description });
  }
}

function poserCraft(etat: EtatDirect, c: Json) {
  if (Number(c.amount) > 0) mettre(etat, 'crafts', Number(c.craft_item_id), c);
  else oter(etat, 'crafts', Number(c.craft_item_id));
}

// Les monstres que le serveur dit avoir retirés (sacrifiés, mis en stock,
// convertis), quelle que soit la commande.
// ⚠️ La liste peut être IMBRIQUÉE : rangés dans le stockage
// (`MoveStorageFromTo`), les monstres retirés sont dans
// `result_to.remove_unit_id_list`. On la cherche donc à toute profondeur.
function retirerUnites(etat: EtatDirect, req: Json, res: Json) {
  const ids: number[] = [];
  const chercher = (x: unknown) => {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return;
    for (const [k, v] of Object.entries(x as Json)) {
      if (k === 'remove_unit_id_list' || k === 'removed_unit_id_list') ids.push(...(enListe(v) as number[]));
      else if (!CLES_IGNOREES.test(k)) chercher(v);
    }
  };
  chercher(res);
  for (const s of enListe(req.source_unit_list)) ids.push(s && typeof s === 'object' ? (s as Json).unit_id : (s as number));
  for (const id of ids) oter(etat, 'unites', Number(id));
}

// Applique une commande réussie de l'invocateur suivi. Rend ce qu'elle a
// changé (le plugin l'ajoute au fichier live), ou `null` si rien n'a bougé.
export function appliquer(etat: EtatDirect, commande: string, req: Json, res: Json): Changement | null {
  if (!res || Number(res.ret_code) !== 0) return null;
  if (Number(req?.wizard_id ?? res.wizard_info?.wizard_id) !== etat.wizardId) return null;
  etat.touches = Object.fromEntries(REGISTRES.map((nom) => [nom, new Map()])) as NonNullable<EtatDirect['touches']>;

  REGLES[commande]?.(etat, req ?? {}, res);
  if (!HORS_LECTURE.test(commande)) {
    const vus: Vus = { runes: [], artefacts: [], unites: [], crafts: [], reliques: [] };
    parcourir(res, etat.wizardId, vus);
    const ciblee = LECTURES_CIBLEES[commande];
    if (ciblee) parcourir(ciblee(res), etat.wizardId, vus);
    // Monstres d'abord : les runes qu'ils portent disent où elles sont. Les
    // runes vues seules ensuite (meule, amélioration d'une rune portée), qui
    // gardent leur porteur dans `occupied_id`.
    for (const u of vus.unites) poserUnite(etat, u);
    for (const r of vus.runes) mettre(etat, 'runes', Number(r.rune_id), r);
    for (const a of vus.artefacts) mettre(etat, 'artefacts', Number(a.rid), a);
    for (const c of vus.crafts) poserCraft(etat, c);
    for (const r of vus.reliques) mettre(etat, 'reliques', Number(r.rid), r);
    retirerUnites(etat, req ?? {}, res);
    lireNomsMarqueurs(etat, commande, req ?? {}, res);
  }
  if (typeof res.tvalue === 'number') etat.tvalue = res.tvalue;

  const touches = etat.touches;
  etat.touches = null;
  const changement: Changement = { type: 'changement', t: etat.tvalue, commande, maj: {}, retires: {} };
  let vide = true;
  for (const nom of REGISTRES) {
    for (const [id, objet] of touches[nom]) {
      vide = false;
      if (objet) (changement.maj[nom] ??= []).push(nom === 'unites' ? sansEquipement(objet) : objet);
      else (changement.retires[nom] ??= []).push(id);
    }
  }
  return vide ? null : changement;
}

// Un monstre, sans les runes ni les artéfacts qu'il porte : ils sont dans le
// changement pour eux-mêmes (leur `occupied_id` dit qui les porte), et
// `versExport` les range. Un monstre équipé pèse ainsi ~1 Ko au lieu de ~5.
const sansEquipement = (u: Json): Json => ({ ...u, runes: [], artifacts: [] });

// ── Le fichier live, relu ────────────────────────────────────────────────
//
// `compte.live.jsonl` : une ligne `connexion` (l'export à la connexion), puis
// une ligne `changement` par commande qui a changé le compte. Le relire, c'est
// repartir de la connexion et poser chaque changement : l'état final est celui
// que tient le plugin. Pur, pour l'app de bureau et les tests.

export const FORMAT_COMPTE_LIVE = 'swblacksmith/compte-live';
export const VERSION_COMPTE_LIVE = 1;

export interface LigneConnexion {
  type: 'connexion';
  format: typeof FORMAT_COMPTE_LIVE;
  version: number;
  wizard_id: number;
  t: number | null;
  // La version du plugin qui écrit : l'app la compare à la sienne.
  plugin: string;
  compte: Json;
}

export function ligneConnexion(etat: EtatDirect, plugin: string): LigneConnexion {
  return {
    type: 'connexion',
    format: FORMAT_COMPTE_LIVE,
    version: VERSION_COMPTE_LIVE,
    wizard_id: etat.wizardId,
    t: etat.tvalue,
    plugin,
    compte: versExport(etat),
  };
}

// Pose un changement relu (l'état final de chaque objet touché).
export function poserChangement(etat: EtatDirect, c: Changement) {
  for (const nom of REGISTRES) {
    for (const id of c.retires?.[nom] ?? []) etat[nom].delete(Number(id));
    for (const o of c.maj?.[nom] ?? []) etat[nom].set(Number(cleDe(nom, o)), o);
  }
  if (typeof c.t === 'number') etat.tvalue = c.t;
}

const cleDe = (nom: NomRegistre, o: Json) => {
  switch (nom) {
    case 'runes':
    case 'runesRta':
    case 'marqueurs':
      return o.rune_id;
    case 'unites':
      return o.unit_id;
    case 'crafts':
      return o.craft_item_id;
    case 'decks':
      return cleDeck(o);
    case 'favoris':
      return o.type;
    case 'nomsMarqueurs':
      return cleNom(o);
    default:
      return o.rid;
  }
};

// Une ligne du fichier live qui change les ÉQUIPES du jeu. Illisible : non.
export function changeLesEquipes(ligne: string): boolean {
  let c: Json;
  try {
    c = JSON.parse(ligne);
  } catch {
    return false;
  }
  return c?.type === 'changement' && REGISTRES_EQUIPES.some((nom) => c.maj?.[nom]?.length || c.retires?.[nom]?.length);
}

// Les marqueurs changés depuis la connexion : rune → numéro (0 : retiré), et
// numéro → nom (vide : plus de nom). Ce qu'une ligne du fichier live y ajoute.
export interface MarqueursChanges {
  runes: Record<number, number>;
  noms: Record<number, string>;
}
export function marqueursDeLaLigne(ligne: string): MarqueursChanges | null {
  let c: Json;
  try {
    c = JSON.parse(ligne);
  } catch {
    return null;
  }
  if (c?.type !== 'changement') return null;
  const change: MarqueursChanges = { runes: {}, noms: {} };
  for (const id of c.retires?.marqueurs ?? []) change.runes[Number(id)] = 0;
  for (const m of c.maj?.marqueurs ?? []) change.runes[Number(m.rune_id)] = Number(m.lock_type);
  for (const m of c.maj?.nomsMarqueurs ?? []) if (Number(m.type) === 1) change.noms[Number(m.sub_type)] = String(m.description).trim();
  return Object.keys(change.runes).length || Object.keys(change.noms).length ? change : null;
}

// L'état tenu, relu depuis les lignes d'un fichier live. `null` si la première
// ligne n'est pas une connexion de ce format. Une ligne illisible (la
// dernière, à moitié écrite) arrête la lecture : ce qui précède vaut.
export function depuisLignesLive(lignes: string[]): EtatDirect | null {
  let etat: EtatDirect | null = null;
  for (const texte of lignes) {
    if (!texte.trim()) continue;
    let ligne: Json;
    try {
      ligne = JSON.parse(texte);
    } catch {
      break;
    }
    if (!etat) {
      if (ligne.type !== 'connexion' || ligne.format !== FORMAT_COMPTE_LIVE || ligne.version !== VERSION_COMPTE_LIVE) return null;
      etat = depuisConnexion(ligne.compte);
    } else if (ligne.type === 'changement') poserChangement(etat, ligne as Changement);
  }
  return etat;
}

// ── L'état allégé, archivé à chaque connexion ───────────────────────────
//
// Ce qu'il faut pour retracer l'évolution du compte (courbes de runes, score,
// stock de meules et de gemmes) : les objets BRUTS, pas un score calculé — un
// changement de formule dans l'app vaut alors pour toute la timeline. ~190 Ko
// compressé pour un gros compte, sans le détail des actions.

export const FORMAT_COMPTE_ARCHIVE = 'swblacksmith/compte-archive';
export const VERSION_COMPTE_ARCHIVE = 1;

export function versEtatArchive(etat: EtatDirect): Json {
  return {
    type: 'etat',
    format: FORMAT_COMPTE_ARCHIVE,
    version: VERSION_COMPTE_ARCHIVE,
    wizard_id: etat.wizardId,
    t: etat.tvalue,
    runes: [...etat.runes.values()],
    artefacts: [...etat.artefacts.values()],
    crafts: [...etat.crafts.values()],
    unites: [...etat.unites.values()].map((u) => ({
      unit_id: u.unit_id,
      unit_master_id: u.unit_master_id,
      class: u.class,
      unit_level: u.unit_level,
    })),
  };
}

// Le compte à écrire : la connexion, dont les listes tenues sont remplacées
// par le registre rangé, et sans les clés de session.
export function versExport(etat: EtatDirect): Json {
  const portees = new Map<number, { runes: Json[]; artefacts: Json[] }>();
  for (const id of etat.unites.keys()) portees.set(id, { runes: [], artefacts: [] });
  const runesInventaire: Json[] = [];
  for (const r of etat.runes.values()) {
    const p = Number(r.occupied_type) === 1 ? portees.get(Number(r.occupied_id)) : undefined;
    if (p) p.runes.push(r);
    else runesInventaire.push(Number(r.occupied_type) === 1 ? { ...r, occupied_type: 2, occupied_id: 0 } : r);
  }
  const artefactsInventaire: Json[] = [];
  for (const a of etat.artefacts.values()) {
    const p = Number(a.occupied_id) ? portees.get(Number(a.occupied_id)) : undefined;
    if (p) p.artefacts.push(a);
    else artefactsInventaire.push(a);
  }
  const unit_list = [...etat.unites.values()].map((u) => {
    const p = portees.get(u.unit_id)!;
    return {
      ...u,
      runes: p.runes.sort((a, b) => a.slot_no - b.slot_no),
      artifacts: p.artefacts.sort((a, b) => a.slot - b.slot),
    };
  });
  const sortie: Json = {
    ...etat.connexion,
    unit_list,
    runes: runesInventaire,
    artifacts: artefactsInventaire,
    rune_craft_item_list: [...etat.crafts.values()],
    relics: [...etat.reliques.values()],
  };
  // ⚠️ Une liste absente de la connexion (vieil export) et restée vide ne
  // s'écrit pas : l'import lirait « aucune » au lieu de l'ancienne forme.
  const listes: [string, Json[]][] = [
    // Dans l'ordre du serveur : par type, puis par rang.
    ['deck_list', [...etat.decks].sort((a, b) => a[0] - b[0]).map(([, d]) => d)],
    ['world_arena_rune_equip_list', [...etat.runesRta.values()]],
    ['favorite_unit_list', [...etat.favoris.values()]],
    ['rune_lock_list', [...etat.marqueurs.values()]],
    ['markers', [...etat.nomsMarqueurs.values()]],
  ];
  for (const [cle, liste] of listes) if (liste.length || etat.connexion[cle]) sortie[cle] = liste;
  if (etat.tvalue !== null) sortie.tvalue = etat.tvalue;
  for (const k of SECRETS) delete sortie[k];
  return sortie;
}
