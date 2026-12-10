// Le point d'arrivée des interactions Discord (commandes slash) : Discord y
// envoie chaque `/speedtune`, signé par la clé de l'application. Sans état ;
// toutes les dépendances sont injectées, les tests rejouent la route sans
// réseau.
//
// Déroulé de `/speedtune capture:<image>` :
//   1. signature vérifiée (Ed25519), sinon 401 — Discord l'exige, et refuse un
//      point d'arrivée qui accepterait une requête non signée ;
//   2. réponse différée (« réfléchit… ») tout de suite : Discord n'attend que
//      3 s, la lecture d'une capture en prend 1 à 3 ;
//   3. en tâche de fond (`differer`, le `waitUntil` de Vercel) : téléchargement,
//      lecture de l'écran de préparation, analyse, puis le message est remplacé
//      par le résultat ;
//   4. si la capture ne suffit pas — un passif de vitesse qui se CUMULE
//      (Chilling, Miles…), un buff de VIT que reçoivent des alliés dont on ne
//      voit pas l'effet aug. VIT des artéfacts —, le message pose d'abord la
//      question : un menu par valeur manquante. Chaque choix revient ici
//      (interaction de composant, type 3) avec toute la lecture dans son
//      `custom_id` (etat.ts) ; le résultat remplace la question quand tout est
//      précisé ;
//   5. une VIT mal lue n'est jamais un refus : elle est demandée avant tout
//      calcul. Un bouton (composant, type 3) ouvre une modale de saisie
//      préremplie de la lecture la plus probable (réponse de type 9), dont la
//      soumission (type 5) revient avec l'état et recalcule ;
//   6. une capture SANS VIT (pas de pastille sous les cartes) n'est pas un
//      refus non plus : relue sans exiger les VIT, ses trois cartes font
//      l'équipe, et on demande la VIT des RUNES de chacun — le « +X » vert de
//      sa fiche, ce que le joueur trouve sans calcul (etat.ts, analyse.ts).

import { createPublicKey, verify } from 'node:crypto';
import type { Monster } from '../../../src/types';
import type { DetailMonstre } from '../../../src/lib/monsterSkills';
import { kitVitesse, sortsVitesse } from '../../../src/lib/speedTuneKit';
import { passifsVitesse, pointsDeGain, type PassifVitesse } from '../../../src/lib/speedTunePassif';
import { sortRetenu, sortSecondRetenu, type DonneesKit, type EntreeAuto } from '../../../src/lib/speedTuneAuto';
import { API, type Recuperer } from '../service/discordApi';
import { decoderImage } from '../capture/decodage';
import { imageTropGrande } from '../../../src/lib/capture/image';
import { ECART_DOUTE, SCORE_PORTRAIT_MIN, type Banque } from '../../../src/lib/capture/portraits';
import type { Gabarits } from '../../../src/lib/capture/chiffres';
import { lireEcranPreparation, type LectureEcran } from '../../../src/lib/capture/ecranPreparation';
import { analyserEquipe, combatsSelonRapide } from './analyse';
import {
  champSaisie, embedErreur, embedResultat, langueDe, messageQuestion, modaleSaisie, rangeeOutil, texteEphemere,
  type BoutonSaisie, type Demande, type Embed, type Langue, type Message, type Precision, type Saisie,
} from './message';
import { ARTE_MAX, CUMULS_MAX, RUNES_SAISIE_MAX, VIT_INCONNUE, VIT_SAISIE_MAX, decoderEtat, encoderEtat, type Etat } from './etat';
import type { Emojis } from './emojis';

export const COMMANDE = 'speedtune';
export const OPTION_CAPTURE = 'capture';
// Une capture PNG de deux écrans 4K chargés dépasse 10 Mo, et Discord Nitro
// permet de l'envoyer : 25 Mo au plus.
export const TAILLE_MAX_IMAGE = 25 * 1024 * 1024;
const CDN_DISCORD = /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//;
// Les seuils d'un portrait, partagés avec l'app (src/lib/capture/portraits.ts).
export { ECART_DOUTE, SCORE_PORTRAIT_MIN } from '../../../src/lib/capture/portraits';
// Sous cette confiance, la VIT lue est dite incertaine (sous 0,7, elle n'est
// pas lue du tout : CONFIANCE_VIT_PLANCHER).
export const CONFIANCE_VIT_MIN = 0.75;
const ATTENTE_AVANT_CALCUL_MS = 50;

export interface Ressources {
  banque: Banque;
  gabarits: Gabarits;
  monstre: (com2usId: number) => Monster | undefined;
  detail: (com2usId: number) => Promise<DetailMonstre | null>;
  // Les icônes des monstres en émojis du bot (emojis.ts) ; absent, le message
  // s'écrit sans icône.
  emojis?: Emojis;
}

export interface DependancesInteractions {
  clePublique: string; // DISCORD_PUBLIC_KEY, en hexadécimal
  applicationId: string;
  recuperer: Recuperer;
  differer: (travail: Promise<unknown>) => void;
  ressources: () => Promise<Ressources>;
}

// Préfixe DER d'une clé publique Ed25519 brute (32 octets).
const PREFIXE_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

export function signatureValide(clePublique: string, signature: string, horodatage: string, corps: string): boolean {
  try {
    if (!/^[0-9a-f]{64}$/i.test(clePublique) || !/^[0-9a-f]{128}$/i.test(signature)) return false;
    const cle = createPublicKey({ key: Buffer.concat([PREFIXE_ED25519, Buffer.from(clePublique, 'hex')]), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(horodatage + corps), cle, Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}

interface PieceJointe { url: string; proxy_url?: string; content_type?: string; size: number }

// Une image ni PNG ni JPEG (WebP — une image copiée ou enregistrée depuis
// Discord l'est —, GIF, AVIF…) : le proxy d'images de Discord la rend en PNG
// à la demande (`format=png`). `null` hors des adresses de Discord.
export function adresseEnPng(piece: PieceJointe): string | null {
  const base = piece.proxy_url && CDN_DISCORD.test(piece.proxy_url)
    ? piece.proxy_url
    : piece.url.replace(/^https:\/\/cdn\.discordapp\.com\//, 'https://media.discordapp.net/');
  if (!CDN_DISCORD.test(base)) return null;
  const u = new URL(base);
  u.searchParams.set('format', 'png');
  return u.toString();
}
interface Utilisateur { id: string }
interface Interaction {
  type: number;
  token: string;
  locale?: string;
  guild_locale?: string;
  member?: { user?: Utilisateur };
  user?: Utilisateur;
  data?: {
    name?: string;
    options?: { name: string; value: string }[];
    resolved?: { attachments?: Record<string, PieceJointe> };
    custom_id?: string;
    component_type?: number;
    values?: string[];
    components?: ComposantSoumis[]; // les champs d'une modale soumise (type 5)
  };
}
interface ComposantSoumis { type: number; custom_id?: string; value?: string; component?: ComposantSoumis; components?: ComposantSoumis[] }

// La valeur d'un champ d'une modale soumise. ⚠️ Discord la range dans une
// rangée (`components`) ou, pour les modales à libellés, dans `component` :
// on la cherche à toute profondeur.
export function valeurChamp(composants: ComposantSoumis[] | undefined, id: string): string | null {
  for (const c of composants ?? []) {
    if (c.custom_id === id && typeof c.value === 'string') return c.value;
    const dedans = valeurChamp([...(c.component ? [c.component] : []), ...(c.components ?? [])], id);
    if (dedans != null) return dedans;
  }
  return null;
}

const json = (corps: unknown, statut = 200) => Response.json(corps, { status: statut });

export function creerInteractions(d: DependancesInteractions) {
  async function remplacer(token: string, contenu: Embed | Message) {
    const message: Message = 'embeds' in contenu ? contenu : { embeds: [contenu], components: [] };
    const r = await d.recuperer(`${API}/webhooks/${d.applicationId}/${token}/messages/@original`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...message, allowed_mentions: { parse: [] } }),
    });
    // ⚠️ Un refus de Discord (corps invalide, jeton expiré, limite) n'est pas
    // une exception : sans ce contrôle, le message restait sur « réfléchit… »
    // sans rien dans le journal. L'erreur remonte aux appelants, qui
    // retombent sur le message de panne.
    if (!r.ok) throw new Error(`message Discord refusé : HTTP ${r.status} ${await r.text().catch(() => '')}`.trim());
  }

  // Un cumul choisi dans un menu : l'état revient complet, on le recalcule.
  async function traiterChoix(token: string, langue: Langue, etat: Etat) {
    await new Promise((ok) => setTimeout(ok, ATTENTE_AVANT_CALCUL_MS));
    try {
      await remplacer(token, await repondre(await d.ressources(), etat, langue));
    } catch (e) {
      console.error(e);
      await remplacer(token, embedErreur(langue, 'panne')).catch((e2) => console.error(e2));
    }
  }

  async function traiterCapture(token: string, langue: Langue, piece: PieceJointe | undefined, auteur: string) {
    // ⚠️ La lecture occupe le processeur 1 à 3 s d'un bloc : lancée tout de
    // suite, elle passait AVANT l'envoi de la réponse différée (mesuré : 2,3 s
    // de retard), et Discord abandonne l'interaction à 3 s. On rend d'abord la
    // main, le temps que la réponse parte.
    await new Promise((ok) => setTimeout(ok, ATTENTE_AVANT_CALCUL_MS));
    try {
      // ⚠️ Toute pièce jointe s'accepte, quel que soit son type annoncé (absent,
      // WebP, `application/octet-stream` d'une image collée…) : il ne dit pas
      // si on saura la lire, ses octets le disent — et sinon, la conversion
      // de Discord.
      if (!piece || !CDN_DISCORD.test(piece.url)) {
        console.error(`capture refusée : pièce ${piece ? `de type ${piece.content_type ?? 'inconnu'}` : 'absente'}`);
        return await remplacer(token, embedErreur(langue, 'pasImage'));
      }
      if (piece.size > TAILLE_MAX_IMAGE) return await remplacer(token, embedErreur(langue, 'tropLourde'));
      const r = await d.recuperer(piece.url);
      if (!r.ok) throw new Error(`pièce jointe HTTP ${r.status}`);
      const octets = new Uint8Array(await r.arrayBuffer());
      if (octets.length > TAILLE_MAX_IMAGE || imageTropGrande(octets)) return await remplacer(token, embedErreur(langue, 'tropLourde'));
      let img = decoderImage(octets);
      const enPng = img ? null : adresseEnPng(piece);
      if (enPng) {
        const rc = await d.recuperer(enPng);
        const converti = rc.ok ? new Uint8Array(await rc.arrayBuffer()) : null;
        if (converti && converti.length <= TAILLE_MAX_IMAGE) img = decoderImage(converti);
      }
      if (!img) {
        const debut = Array.from(octets.subarray(0, 12), (o) => o.toString(16).padStart(2, '0')).join(' ');
        console.error(`capture refusée : type ${piece.content_type ?? 'inconnu'}, ${octets.length} octets, début ${debut}`);
        return await remplacer(token, embedErreur(langue, 'pasImage'));
      }
      const res = await d.ressources();
      // ⚠️ D'abord la règle des VIT (seuls les attaquants en portent : elle
      // écarte la défense et la liste des monstres d'un écran entier) ; faute
      // de trois cartes qui en portent, la capture est relue SANS les exiger
      // (`vitFacultative`, la lecture de l'app) : une capture sans VIT, dont on
      // demandera la VIT des runes. Jamais l'inverse : une capture avec VIT
      // se lit toujours par ses VIT.
      const avecVit = lireEcranPreparation(img, res.banque, res.gabarits);
      const lecture = avecVit ?? lireEcranPreparation(img, res.banque, res.gabarits, { vitFacultative: true });
      const etat = etatDeLecture(res, lecture, auteur, !avecVit);
      return await remplacer(token, 'erreur' in etat ? embedErreur(langue, etat.erreur) : await repondre(res, etat, langue));
    } catch (e) {
      console.error(e);
      await remplacer(token, embedErreur(langue, 'panne')).catch((e2) => console.error(e2));
    }
  }

  return {
    async traiter(requete: Request): Promise<Response> {
      if (requete.method !== 'POST') return json({ erreur: 'methode' }, 405);
      const corps = await requete.text();
      const signature = requete.headers.get('x-signature-ed25519') ?? '';
      const horodatage = requete.headers.get('x-signature-timestamp') ?? '';
      if (!signatureValide(d.clePublique, signature, horodatage, corps)) return json({ erreur: 'signature' }, 401);
      const interaction = JSON.parse(corps) as Interaction;
      if (interaction.type === 1) return json({ type: 1 }); // PING
      if (interaction.type === 2 && interaction.data?.name === COMMANDE) {
        const id = interaction.data.options?.find((o) => o.name === OPTION_CAPTURE)?.value;
        const piece = id ? interaction.data.resolved?.attachments?.[id] : undefined;
        const auteur = interaction.member?.user?.id ?? interaction.user?.id ?? '';
        if (!/^\d{1,20}$/.test(auteur)) return json({ erreur: 'interaction' }, 400);
        d.differer(traiterCapture(interaction.token, langueDe(interaction.locale ?? interaction.guild_locale), piece, auteur));
        return json({ type: 5 }); // réponse différée
      }
      if (interaction.type === 3 || interaction.type === 5) {
        const langue = langueDe(interaction.locale ?? interaction.guild_locale);
        const ephemere = (quoi: 'pasAuteur' | 'perime' | 'vitInvalide' | 'runesInvalide' | 'arteInvalide') => json({ type: 4, data: { content: texteEphemere(langue, quoi), flags: 64 } });
        const lu = decoderEtat(interaction.data?.custom_id ?? '');
        if (!lu) return ephemere('perime');
        // ⚠️ Le message est public : seul celui qui a lancé la commande répond.
        // Son identifiant vient de l'état (etat.ts), jamais des métadonnées du
        // message, qui peuvent manquer — et rien ne passe sans lui.
        const qui = interaction.member?.user?.id ?? interaction.user?.id;
        if (qui !== lu.etat.auteur) return ephemere('pasAuteur');
        const sorte = lu.action[0];
        const cible = lu.action.length > 1 ? lu.etat.attaquants[Number(lu.action.slice(1))] : undefined;
        // Les boutons de saisie, chacun sa modale, qui revient avec l'état sous
        // l'action `m` :
        //   - `s` : un champ par VIT mal lue, prérempli de la lecture la plus
        //     probable (`s0`, `s1`… : les boutons d'un message de la 2.4.6, un
        //     par monstre — ils ouvrent la même modale) ;
        //   - `e<masque>` : un champ par monstre qui reçoit un buff de VIT (le
        //     masque de leurs places, porté par le bouton : la modale se
        //     répond en 3 s, sans relire les kits sur le site).
        if (interaction.type === 3 && (sorte === 's' || sorte === 'e')) {
          const res = await d.ressources();
          const champs = sorte === 's' ? champsVit(res, lu.etat) : champsArte(res, lu.etat, Number(lu.action.slice(1) || 0));
          if (!champs.length) return ephemere('perime');
          return json({ type: 9, data: modaleSaisie(langue, champs, encoderEtat('m', lu.etat)) });
        }
        // Les saisies : elles remplacent les lectures, et une VIT n'est plus à
        // demander. Une seule invalide : rien n'est pris.
        if (interaction.type === 5) {
          if (sorte !== 'm') return ephemere('perime');
          const lire = (id: string) => valeurChamp(interaction.data?.components, id)?.trim() ?? null;
          const ancienChamp = lire('vit'); // la modale de la 2.4.6, au seul champ `vit`
          const vits = lu.etat.attaquants.map((a, i) => lire(champSaisie('vit', i)) ?? (cible === a ? ancienChamp : null));
          // La VIT des runes, seulement pour un monstre dont la capture ne
          // montre pas la VIT : un champ `runes` ailleurs ne vient pas de nous.
          const runes = lu.etat.attaquants.map((a, i) => (a.vitAbsente ? lire(champSaisie('runes', i)) : null));
          const artes = lu.etat.attaquants.map((_, i) => lire(champSaisie('arte', i)));
          if ([...vits, ...runes, ...artes].every((s) => s == null)) return ephemere('perime');
          if (vits.some((s) => s != null && (!/^\d{1,3}$/.test(s) || Number(s) < 1 || Number(s) > VIT_SAISIE_MAX))) return ephemere('vitInvalide');
          if (runes.some((s) => s != null && (!/^\+?\d{1,3}$/.test(s) || Number(s.replace('+', '')) > RUNES_SAISIE_MAX))) return ephemere('runesInvalide');
          if (artes.some((s) => s != null && (!/^\d{1,2}$/.test(s) || Number(s) > ARTE_MAX))) return ephemere('arteInvalide');
          lu.etat.attaquants.forEach((a, i) => {
            if (vits[i] != null && !a.vitAbsente) { a.combat = Number(vits[i]); a.vitDouteuse = false; }
            if (runes[i] != null) { a.runes = Number(runes[i]!.replace('+', '')); a.vitDouteuse = false; }
            if (artes[i] != null) a.arte = Number(artes[i]);
          });
          d.differer(traiterChoix(interaction.token, langue, lu.etat));
          return json({ type: 6 });
        }
        // Les menus : les cumuls d'un passif ; `w` : le set Rapide d'une VIT des
        // runes saisie ; `a` : l'Effet aug. VIT des menus d'un message de la
        // 2.4.6.
        const valeur = interaction.data?.values?.[0] ?? '';
        // `w` : qui est en set Rapide, pour toute l'équipe d'un coup — les
        // places choisies le sont, les autres non ; « Aucun » (`x`) seul.
        if (sorte === 'w') {
          const choix = interaction.data?.values ?? [];
          const places = lu.etat.attaquants.map((a, i) => (a.vitAbsente && a.runes != null ? i : -1)).filter((i) => i >= 0);
          if (!places.length || !choix.length || choix.some((v) => v !== 'x' && !places.includes(Number(v)))) return ephemere('perime');
          for (const i of places) lu.etat.attaquants[i].swift = choix.includes(String(i));
          d.differer(traiterChoix(interaction.token, langue, lu.etat));
          return json({ type: 6 });
        }
        const max = sorte === 'c' ? CUMULS_MAX : ARTE_MAX;
        if (!cible || (sorte !== 'c' && sorte !== 'a') || !/^\d{1,2}$/.test(valeur) || Number(valeur) > max) return ephemere('perime');
        if (sorte === 'c') cible.cumuls = Number(valeur);
        else cible.arte = Number(valeur);
        d.differer(traiterChoix(interaction.token, langue, lu.etat));
        return json({ type: 6 }); // mise à jour différée du message
      }
      return json({ erreur: 'interaction' }, 400);
    },
  };
}

// La lecture → l'état : refus si l'écran n'est pas reconnu (`null` : les trois
// cartes des attaquants ne sont pas dans l'image).
//
// ⚠️ Ce qui compte d'abord, ce sont les MONSTRES : sans eux, rien. Une VIT
// n'est jamais une raison de refuser — la capture est celle qu'on a, en
// redemander une plus grande ne sert à rien. La VIT sûre est prise ; une VIT
// mal lue (pas sûre, ou d'une confiance sous CONFIANCE_VIT_MIN) est DEMANDÉE au
// joueur avant tout calcul, sa saisie préremplie de la plus probable des
// hypothèses du lecteur (ecranPreparation.ts) — VIT_INCONNUE sans hypothèse.
// Une VIT de combat n'est jamais sous la VIT de base du monstre (lead, tour
// et runes s'y ajoutent) : une hypothèse plus basse est écartée.
//
// `vitAbsente` : la capture ne montre pas les VIT (lue sans les exiger) ;
// chaque attaquant attend la VIT de ses runes, rien n'est prérempli.
export function etatDeLecture(res: Ressources, lecture: LectureEcran | null, auteur: string, vitAbsente = false): Etat | { erreur: 'illisible' } {
  if (!lecture) return { erreur: 'illisible' };
  const att = lecture.attaquants;
  if (att.some((a) => !a.portrait || a.portrait.meilleur.score < SCORE_PORTRAIT_MIN)) return { erreur: 'illisible' };
  const monstres = att.map((a) => res.monstre(a.portrait!.meilleur.com2usId));
  if (monstres.some((m) => !m)) return { erreur: 'illisible' };
  return {
    attaquants: att.map((a, i) => {
      const p = a.portrait!;
      const suivant = p.suivants[0];
      const base = monstres[i]!.stats.speed ?? 0;
      const probable = a.hypotheses.find((v) => v >= base) ?? VIT_INCONNUE;
      const autrePortrait = suivant && p.meilleur.score - suivant.score < ECART_DOUTE ? suivant.com2usId : null;
      if (vitAbsente) return { id: p.meilleur.com2usId, combat: VIT_INCONNUE, cumuls: null, arte: null, vitDouteuse: true, autrePortrait, vitAbsente: true as const };
      return {
        id: p.meilleur.com2usId,
        combat: a.vitesse ? a.vitesse.valeur : probable,
        cumuls: null,
        arte: null,
        vitDouteuse: !a.vitesse || a.vitesse.confiance < CONFIANCE_VIT_MIN,
        autrePortrait,
      };
    }),
    defense: lecture.defense
      .filter((x) => x.portrait && x.portrait.meilleur.score >= SCORE_PORTRAIT_MIN && res.monstre(x.portrait.meilleur.com2usId))
      .map((x) => x.portrait!.meilleur.com2usId),
    auteur,
  };
}

// Le passif de vitesse qui se cumule, s'il y en a un — celui que l'analyse
// retient (`passifDe` de speedTuneAuto.ts : le premier qui a un gain).
const passifCumulable = (passifs: PassifVitesse[]): PassifVitesse | null => {
  const p = passifs.find((x) => x.gain || x.amplifieBuff) ?? null;
  return p?.gain?.parCumul ? p : null;
};

// Le nombre de cumuls proposé : jusqu'au plafond du passif (Miles : 100 % par
// 5 %, 20 cumuls), sinon 10 ; jamais plus que ce qu'un menu contient. Un
// cumul déjà choisi reste proposé.
const cumulsProposes = (p: PassifVitesse, choisi: number | null) =>
  Math.max(choisi ?? 0, Math.min(CUMULS_MAX, p.gain!.plafond != null ? Math.ceil(p.gain!.plafond / p.gain!.valeur) : 10));

// Qui reçoit un buff de VIT, d'après les sorts que l'analyse retient (premier
// et second tour). Un buff « sur un allié » peut viser n'importe qui, le
// lanceur compris : tous le reçoivent alors.
function receveursDeBuff(etat: Etat, d: DonneesKit): Set<number> {
  const receveurs = new Set<number>();
  etat.attaquants.forEach((a, i) => {
    const e = { id: String(i), monster: { com2usId: a.id } } as EntreeAuto;
    for (const sort of [sortRetenu(e, d), sortSecondRetenu(e, d)]) {
      const effet = sort?.effet;
      if (!effet) continue;
      const tous = etat.attaquants.map((_, k) => k);
      const touches = effet.buffEquipe ? tous.filter((k) => !(effet.buffEquipeSansSoi && k === i))
        : effet.buffAllie ? tous
        : effet.buffSoi ? [i]
        : [];
      touches.forEach((k) => receveurs.add(k));
    }
  });
  return receveurs;
}

// Une VIT mal lue (ou inconnue) est à saisir avant tout calcul ; absente de
// la capture, c'est la VIT des runes qui l'est.
const aSaisir = (a: Etat['attaquants'][number]) => (a.vitAbsente ? a.runes == null : a.vitDouteuse || a.combat === VIT_INCONNUE);

// Les champs de la fenêtre des VIT : chaque VIT à saisir, préremplie de la
// lecture la plus probable ; la VIT des runes, vide (rien à proposer).
function champsVit(res: Ressources, etat: Etat): Saisie[] {
  return etat.attaquants.flatMap((a, index): Saisie[] => {
    const m = res.monstre(a.id);
    if (!aSaisir(a) || !m) return [];
    return a.vitAbsente
      ? [{ sorte: 'runes' as const, nom: m.name, index, valeur: null }]
      : [{ sorte: 'vit' as const, nom: m.name, index, valeur: a.combat === VIT_INCONNUE ? null : a.combat }];
  });
}

// Les champs de la fenêtre de l'Effet aug. VIT : chaque monstre du masque
// (bit k : la place k reçoit un buff de VIT), prérempli s'il est déjà donné.
function champsArte(res: Ressources, etat: Etat, masque: number): Saisie[] {
  return etat.attaquants.flatMap((a, index) => {
    const m = res.monstre(a.id);
    return masque & (1 << index) && m ? [{ sorte: 'arte' as const, nom: m.name, index, valeur: a.arte }] : [];
  });
}

// L'état → le message : la question tant qu'une valeur manque, sinon
// l'analyse, avec ce qui reste incertain dans la lecture.
export async function repondre(res: Ressources, etat: Etat, langue: Langue): Promise<Message> {
  const monstres = etat.attaquants.map((a) => res.monstre(a.id));
  if (monstres.some((m) => !m)) return { embeds: [embedErreur(langue, 'illisible')], components: [] };
  const douteux = etat.attaquants.flatMap((a, i) => (a.autrePortrait != null ? [`${monstres[i]!.name} / ${res.monstre(a.autrePortrait)?.name ?? '?'}`] : []));
  // Les VIT mal lues : un bouton les fait toutes saisir ; rien ne se calcule
  // avant qu'elles soient données.
  const vits = champsVit(res, etat);
  const equipeLue = etat.attaquants.map((a, i) => ({
    nom: monstres[i]!.name,
    // Une VIT des runes saisie s'affiche « +X » : ce n'est pas une VIT de combat.
    combat: aSaisir(a) ? null : a.vitAbsente ? null : a.combat,
    ...(a.vitAbsente ? { runes: true, ...(a.runes != null ? { saisie: `+${a.runes}` } : {}) } : {}),
  }));

  const donnees: DonneesKit = { kits: new Map(), sorts: new Map(), passifs: new Map() };
  await Promise.all(etat.attaquants.map(async (a) => {
    const detail = await res.detail(a.id);
    donnees.kits.set(a.id, kitVitesse(detail));
    donnees.sorts.set(a.id, sortsVitesse(detail));
    donnees.passifs.set(a.id, passifsVitesse(detail));
  }));

  const demandes: Demande[] = [];
  const precisions: Precision[] = [];
  // Le set Rapide des VIT des runes saisies, d'abord (c'est la VIT
  // elle-même) : UN menu pour toute l'équipe, toujours — une règle, pas une
  // exception par monstre (analyse.ts).
  const enRunes = etat.attaquants.map((a, i) => ({ a, i })).filter(({ a }) => a.vitAbsente && a.runes != null);
  if (!vits.length && enRunes.length) {
    const equipe = monstres.map((m) => m!);
    const repondu = enRunes.every(({ a }) => a.swift != null);
    demandes.push({
      sorte: 'rapide', nom: '', choisi: repondu ? true : null, customId: encoderEtat('w', etat),
      monstres: enRunes.map(({ a, i }) => ({ nom: equipe[i].name, index: i, swift: a.swift ?? null, ...combatsSelonRapide(equipe, i, a.runes!) })),
    });
    if (repondu) precisions.push({ sorte: 'rapide', noms: enRunes.filter(({ a }) => a.swift).map(({ i }) => equipe[i].name) });
  }
  etat.attaquants.forEach((a, i) => {
    const monster = monstres[i]!;
    const p = passifCumulable(donnees.passifs.get(a.id) ?? []);
    if (!p) return;
    const points = (n: number) => pointsDeGain(p.gain, monster.stats.speed ?? null, n);
    const options = Array.from({ length: cumulsProposes(p, a.cumuls) + 1 }, (_, n) => ({ valeur: n, points: points(n) }));
    demandes.push({ sorte: 'cumuls', nom: monster.name, passif: p.nom, texte: p.texte, options, choisi: a.cumuls, customId: encoderEtat(`c${i}`, etat) });
    if (a.cumuls != null) precisions.push({ sorte: 'cumuls', nom: monster.name, cumuls: a.cumuls, points: points(a.cumuls) });
  });
  // L'Effet aug. VIT des monstres qui reçoivent un buff de VIT : un second
  // bouton, sa fenêtre, un champ chacun.
  const receveurs = [...receveursDeBuff(etat, donnees)].sort((x, y) => x - y);
  for (const i of receveurs) {
    const a = etat.attaquants[i];
    if (a.arte != null) precisions.push({ sorte: 'arte', nom: monstres[i]!.name, arte: a.arte });
  }
  const arteManquant = receveurs.some((i) => etat.attaquants[i].arte == null);
  // Le set Rapide ne se demande pas : il ne change pas l'ordre (la VIT saisie
  // ou lue est celle du combat) ; la fiche est donnée au cas le plus
  // défavorable (analyse.ts).

  if (demandes.some((x) => x.choisi == null) || vits.length || arteManquant) {
    const boutons: BoutonSaisie[] = [
      ...(vits.length ? [{ sorte: vits.every((c) => c.sorte === 'runes') ? ('runes' as const) : ('vit' as const), noms: vits.map((c) => c.nom), customId: encoderEtat('s', etat) }] : []),
      ...(arteManquant ? [{
        sorte: 'arte' as const, noms: receveurs.map((i) => monstres[i]!.name),
        customId: encoderEtat(`e${receveurs.reduce((m, i) => m | (1 << i), 0)}`, etat),
      }] : []),
    ];
    return messageQuestion(langue, equipeLue, demandes, douteux, boutons);
  }

  const resultat = analyserEquipe(
    etat.attaquants.map((a, i) => ({ monster: monstres[i]!, combat: a.combat, runes: a.runes ?? null, swift: a.swift ?? false, cumuls: a.cumuls, arte: a.arte })),
    donnees
  );
  const defense = etat.defense.map((id) => res.monstre(id)).filter((m): m is Monster => m !== undefined);
  const icones = res.emojis ? await res.emojis([...monstres.map((m) => m!), ...defense]) : new Map<number, string>();
  return { embeds: [embedResultat(langue, resultat, defense, douteux, precisions, icones)], components: [rangeeOutil(langue)] };
}
