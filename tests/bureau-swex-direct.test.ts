// Le direct de l'application de bureau : le fichier live du plugin SWEX
// trouvé, jugé et lu (bureau/swexPur.ts, bureau/swexLive.ts), et le plugin
// installé comparé à celui que sert l'app — par l'empreinte de son code.
//
// ⚠️ Ce qui se joue ici : suivre le fichier d'un AUTRE invocateur, ou un
// fichier périmé (plugin retiré), montrerait un faux compte ; relire une
// ligne deux fois, ou couper une ligne à moitié écrite, le fausserait.

import { appendFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appliquer, depuisConnexion, ligneConnexion, versExport } from '../plugin-swex/source/etatDirect';
import {
  COMPTE_LIVE as COMPTE_LIVE_PLUGIN,
  DOSSIER_PLUGIN as DOSSIER_PLUGIN_PLUGIN,
} from '../plugin-swex/source/fichiers';
import {
  CHEMIN_PLUGIN_SERVI,
  COMPTE_LIVE,
  DOSSIER_PLUGIN,
  comparerVersions,
  dossierDeLInvocateur,
  enteteLive,
  liveAJour,
  lirePlugin,
  pluginAMontrer,
  statutPlugin,
} from '../bureau/swexPur';
import { cheminLive, enteteDuLive, heureExport, lireLive, lirePluginDe, pluginsInstalles } from '../bureau/swexLive';
import { suivreMarqueurs } from '../bureau/swexMarqueurs';
import { cleEquipes, exportDuLive, suivreEquipes } from '../bureau/swexEquipes';
import { CHEMIN_PLUGIN, texteDuPluginSwex } from '../scripts/lib/construirePluginSwex.mjs';
import { connexion, connexionEquipes, PARTIE, PARTIE_EQUIPES } from './plugin-swex.test';
import { egal, ok, titre } from './outils';

export async function testBureauSwexDirect() {
  titre('bureau · direct — trouver et juger le fichier live');
  egal([DOSSIER_PLUGIN, COMPTE_LIVE], [DOSSIER_PLUGIN_PLUGIN, COMPTE_LIVE_PLUGIN], 'les noms lus par l’app sont ceux qu’écrit le plugin');
  egal(
    dossierDeLInvocateur(
      [
        { nom: 'tototriou-12889591', modifie: 1000 },
        { nom: 'AncienPseudo-12889591', modifie: 2000 },
        { nom: 'Autre-1', modifie: 9000 },
        { nom: 'Vide-12889591', modifie: null },
        { nom: 'x112889591', modifie: 9999 },
      ],
      '12889591'
    ),
    'AncienPseudo-12889591',
    'parmi les dossiers de l’identifiant : le fichier live le plus récent ; jamais un autre invocateur'
  );
  egal(dossierDeLInvocateur([{ nom: '-42', modifie: 1 }], '42'), null, 'un dossier sans nom devant l’identifiant : écarté');

  const ligne = JSON.stringify(ligneConnexion(depuisConnexion(connexion()), '2.4.4'));
  egal(enteteLive(ligne.slice(0, 300)), { wizardId: 100, t: 1000, plugin: '2.4.4' }, 'l’en-tête se lit dans les premiers octets de la connexion');
  egal(enteteLive('{"type":"changement"}'), null, 'pas une connexion : rien');
  ok(liveAJour(1000, 1000), 'connexion à la même heure que l’export : à jour');
  ok(liveAJour(1200, 1000), 'connexion plus récente que l’export : à jour');
  ok(!liveAJour(900, 1000), 'export plus récent (plugin retiré) : périmé');
  ok(liveAJour(900, null), 'export sans heure : le fichier live fait foi');
  ok(!liveAJour(null, 1000), 'connexion sans heure : périmé');

  titre('bureau · direct — la version du plugin');
  egal(CHEMIN_PLUGIN_SERVI, CHEMIN_PLUGIN, 'le plugin servi : l’adresse où Vite l’émet');
  const { texte, version, code } = await texteDuPluginSwex();
  ok(/^[0-9a-f]{12}$/.test(code), 'l’empreinte du code : 12 chiffres hexadécimaux');
  const autre = await texteDuPluginSwex('9.9.9');
  egal([autre.code, lirePlugin(autre.texte)?.version], [code, '9.9.9'], 'le même code construit sous un autre numéro : même empreinte');
  egal(lirePlugin(texte.slice(0, 200)), { version, code }, 'la bannière du plugin construit donne sa version et son empreinte');
  egal(
    lirePlugin('// SW Blacksmith Live 2.5.1 — plugin SW Exporter. Source : plugin-swex/ du dépôt SW Blacksmith.\n'),
    { version: '2.5.1', code: null },
    'un plugin d’avant l’empreinte : sa version seule'
  );
  egal(lirePlugin('// un autre plugin\n'), null, 'un autre plugin : rien');
  ok(comparerVersions('2.4.10', '2.4.9') > 0 && comparerVersions('2.4', '2.4.0') === 0 && comparerVersions('2.3.9', '2.4.0') < 0, 'versions comparées nombre par nombre');

  const servi = { version: '2.6.1', code: 'aaaaaaaaaaaa' };
  egal(
    [
      statutPlugin(null, servi),
      statutPlugin({ version: '2.6.1', code: 'aaaaaaaaaaaa' }, servi),
      statutPlugin({ version: '2.6.0', code: 'aaaaaaaaaaaa' }, servi),
      statutPlugin({ version: '2.6.0', code: 'bbbbbbbbbbbb' }, servi),
      statutPlugin({ version: '2.6.1', code: 'bbbbbbbbbbbb' }, servi),
      statutPlugin({ version: '2.7.0', code: 'bbbbbbbbbbbb' }, servi),
    ],
    ['absent', 'a-jour', 'a-jour', 'ancien', 'ancien', 'plus-recent'],
    'même code : à jour, même d’une version précédente ; code différent : ancien, sauf numéro plus récent que l’app'
  );
  egal(
    [
      statutPlugin({ version: '2.5.1', code: null }, servi),
      statutPlugin({ version: '2.6.1', code: null }, servi),
      statutPlugin({ version: '2.6.0', code: 'bbbbbbbbbbbb' }, { version: '2.6.0', code: null }),
      statutPlugin({ version: '2.7.0', code: null }, servi),
    ],
    ['ancien', 'a-jour', 'a-jour', 'plus-recent'],
    'sans empreinte d’un côté (plugin d’avant elle, app sans fichier servi) : le numéro décide'
  );
  egal(pluginAMontrer([], servi), { installe: null, statut: 'absent' }, 'aucune copie : absent');
  egal(
    pluginAMontrer(
      [
        { version: '2.6.1', code: 'aaaaaaaaaaaa' },
        { version: '2.5.0', code: null },
        { version: '2.4.0', code: null },
        { version: '2.7.0', code: 'cccccccccccc' },
      ],
      servi
    ),
    { installe: { version: '2.4.0', code: null }, statut: 'ancien' },
    'plusieurs copies : la plus ancienne des anciennes, celle qu’il faut remplacer'
  );
  egal(
    pluginAMontrer([{ version: '2.6.1', code: 'aaaaaaaaaaaa' }, { version: '2.7.0', code: 'cccccccccccc' }], servi).statut,
    'plus-recent',
    'une copie à jour et une plus récente : la plus récente est montrée'
  );

  titre('bureau · direct — sur le disque');
  const swex = mkdtempSync(join(tmpdir(), 'swex-direct-'));
  try {
    egal(await cheminLive(swex, '100'), null, 'sans dossier SWBlacksmith : rien');
    egal(await pluginsInstalles(swex), [], 'sans dossier plugins : rien');
    mkdirSync(join(swex, 'plugins'));
    writeFileSync(join(swex, 'plugins', 'SWBlacksmithLive.js'), texte);
    writeFileSync(join(swex, 'plugins', 'AutrePlugin.js'), '// autre\n');
    egal(await pluginsInstalles(swex), [{ version, code }], 'le plugin installé, sa version et son empreinte ; un autre plugin : écarté');
    egal(await lirePluginDe(join(swex, 'plugins', 'SWBlacksmithLive.js')), { version, code }, 'un fichier lu sur le disque');
    egal(await lirePluginDe(join(swex, 'absent.js')), null, 'un fichier absent (le plugin servi, en développement) : rien');
    writeFileSync(join(swex, 'plugins', 'copie.js'), '// SW Blacksmith Live 1.0.0 — plugin SW Exporter.\n');
    egal(
      pluginAMontrer(await pluginsInstalles(swex), { version, code }),
      { installe: { version: '1.0.0', code: null }, statut: 'ancien' },
      'une ancienne copie à côté : c’est elle qu’on montre'
    );

    const dossier = join(swex, DOSSIER_PLUGIN, 'Essai-100');
    mkdirSync(dossier, { recursive: true });
    mkdirSync(join(swex, DOSSIER_PLUGIN, 'Autre-200'));
    writeFileSync(join(swex, DOSSIER_PLUGIN, 'Autre-200', COMPTE_LIVE), 'x\n');
    const live = join(dossier, COMPTE_LIVE);
    egal(await cheminLive(swex, '100'), null, 'dossier sans fichier live : rien');
    writeFileSync(live, `${ligne}\n`);
    egal(await cheminLive(swex, '100'), live, 'le fichier live de l’invocateur');
    egal(await enteteDuLive(live), { wizardId: 100, t: 1000, plugin: '2.4.4' }, 'son en-tête, lu sur le disque');

    const exporte = join(swex, 'Essai-100.json');
    writeFileSync(exporte, JSON.stringify({ ...connexion(), tvalue: 1500 }));
    egal(await heureExport(exporte), 1500, 'l’heure serveur de l’export');
    writeFileSync(exporte, '{"tvalue": 16');
    utimesSync(exporte, new Date(), new Date(Date.now() + 5000));
    egal(await heureExport(exporte), null, 'export à moitié écrit : pas d’heure');

    // La lecture : tout, puis la suite seulement.
    const r1 = await lireLive(live, null);
    egal([r1.debut, r1.lignes.length], [true, 1], 'première lecture : le fichier entier');
    const r2 = await lireLive(live, r1.lecture);
    egal([r2.debut, r2.lignes], [false, []], 'rien d’ajouté : aucune ligne');
    appendFileSync(live, '{"type":"changement","n":1}\n{"type":"changement","n":2}\n{"type":"chan');
    const r3 = await lireLive(live, r2.lecture);
    egal([r3.debut, r3.lignes], [false, ['{"type":"changement","n":1}', '{"type":"changement","n":2}']], 'les lignes ajoutées, sans la dernière à moitié écrite');
    appendFileSync(live, 'gement","n":3,"nom":"é');
    const r4 = await lireLive(live, r3.lecture);
    egal(r4.lignes, [], 'la ligne n’est toujours pas finie : elle attend');
    appendFileSync(live, 'té"}\n');
    const r5 = await lireLive(live, r4.lecture);
    egal(r5.lignes, ['{"type":"changement","n":3,"nom":"été"}'], 'finie : elle arrive entière, accents compris');

    // Nouvelle connexion : le plugin réécrit le fichier (autre fichier).
    const tmp = `${live}.tmp`;
    writeFileSync(tmp, `${ligne}\n`);
    renameSync(tmp, live);
    const r6 = await lireLive(live, r5.lecture);
    egal([r6.debut, r6.lignes.length], [true, 1], 'fichier réécrit à la connexion : relu en entier');
    // Plus court qu'à la dernière lecture (même fichier tronqué) : tout.
    writeFileSync(live, '');
    const r7 = await lireLive(live, r6.lecture);
    egal([r7.debut, r7.lignes], [true, []], 'fichier tronqué : relu en entier');

    titre('bureau · équipes — ce que le fichier live change aux équipes du jeu');
    const etat = depuisConnexion(connexionEquipes());
    const ecrire = (n: number, lignes: string[]) => {
      writeFileSync(tmp, lignes.map((l) => `${l}\n`).join(''));
      renameSync(tmp, live);
      return n;
    };
    ecrire(0, [JSON.stringify(ligneConnexion(etat, '9.9.9'))]);
    let s = await suivreEquipes(live, null);
    egal(cleEquipes(s), null, 'la connexion seule : rien à donner, l’export dit tout');
    const ajouter = (partie: typeof PARTIE) => {
      for (const [commande, rq, rs] of partie) {
        const c = appliquer(etat, commande, rq, rs);
        if (c) appendFileSync(live, `${JSON.stringify(c)}\n`);
      }
    };
    ajouter(PARTIE.slice(0, 3));
    s = await suivreEquipes(live, s);
    egal(cleEquipes(s), null, 'meule, vente : toujours rien');
    ajouter(PARTIE_EQUIPES.slice(0, 1));
    s = await suivreEquipes(live, s);
    egal(cleEquipes(s), '1000:1', 'un deck changé : une clé, la connexion et le rang du changement');
    ajouter(PARTIE_EQUIPES.slice(1));
    s = await suivreEquipes(live, s);
    egal(cleEquipes(s), '1000:3', 'deux changements d’un coup : la clé avance ; les marqueurs ne comptent pas');
    egal(cleEquipes(await suivreEquipes(live, null)), '1000:3', 'le fichier entier (app relancée) : la même clé');
    // Les marqueurs, sur le même fichier : seulement ce qui a changé depuis la connexion.
    let m = await suivreMarqueurs(live, null);
    egal(m.changes, { runes: { 11: 3, 12: 0 }, noms: {} }, 'marqueurs : posé (3), retiré (0)');
    const m0 = m;
    m = await suivreMarqueurs(live, m);
    ok(m.changes === m0.changes, 'aucune ligne de marqueur : le même objet, rien ne part à la page');
    const renomme = depuisConnexion(connexionEquipes());
    const c = appliquer(renomme, 'setRuneMarker', { wizard_id: 100, rune_id_list: [11], lock_type: 4 }, { ret_code: 0, markers: [{ type: 1, sub_type: 4, description: 'neuf ' }] });
    appendFileSync(live, `${JSON.stringify(c)}\n`);
    m = await suivreMarqueurs(live, m);
    egal(m.changes, { runes: { 11: 4, 12: 0 }, noms: { 4: 'neuf' } }, 'une ligne de plus s’ajoute aux précédentes, noms compris');
    ecrire(0, [JSON.stringify(ligneConnexion(etat, '9.9.9'))]);
    egal((await suivreMarqueurs(live, m)).changes, { runes: {}, noms: {} }, 'nouvelle connexion : l’export dit tout, on repart de rien');
    ecrire(0, [JSON.stringify(ligneConnexion(depuisConnexion(connexionEquipes()), '9.9.9'))]);
    const refaits = depuisConnexion(connexionEquipes());
    for (const [commande, rq, rs] of [...PARTIE.slice(0, 3), ...PARTIE_EQUIPES]) {
      const l = appliquer(refaits, commande, rq, rs);
      if (l) appendFileSync(live, `${JSON.stringify(l)}\n`);
    }
    const lu = await exportDuLive(live);
    egal([JSON.parse(lu!.texte), lu!.t], [versExport(etat), 1440], 'le compte du fichier live, sous la forme d’un export');
    ecrire(0, [JSON.stringify(ligneConnexion(depuisConnexion({ ...connexionEquipes(), tvalue: 2000 }), '9.9.9'))]);
    s = await suivreEquipes(live, s);
    egal([s.connexion, cleEquipes(s)], [2000, null], 'nouvelle connexion : le compte repart de zéro');
    writeFileSync(live, 'x\n');
    egal(await exportDuLive(live), null, 'un fichier qui n’est pas un live : rien');
  } finally {
    rmSync(swex, { recursive: true, force: true });
  }
}
