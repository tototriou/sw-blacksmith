// Tests de rendu — la page « Télécharger » (`#/telecharger`), applications de
// bureau et Android. Principe dans tests/rendu/outils-rendu.tsx :
// ce que la page dit et permet, jamais l'apparence.

import TelechargerPage from '../../src/pages/TelechargerPage';
import { libelleVersion } from '../../src/data/journal';
import { RELEASES } from '../../src/data/releases';
import { DEPOT, TELECHARGEMENTS } from '../../src/lib/bureau';
import { ok, titre } from '../outils';
import { rendre, texteVisible } from './outils-rendu';

export function testRenduTelecharger() {
  titre('rendu · Télécharger — ce que la page dit et permet');
  const html = rendre(<TelechargerPage />);
  const t = texteVisible(html);
  const ancres = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, attrs, contenu]) => ({
    href: attrs.match(/\shref="([^"]*)"/)?.[1] ?? '',
    texte: texteVisible(contenu),
    contenu,
    nouvelOnglet: /\starget="_blank"/.test(attrs),
  }));

  ok(t.startsWith('Télécharger'), 'titre « Télécharger »');
  ok(t.includes('SW Blacksmith existe en application pour Windows, Linux et Android : la même boîte à outils, hors du navigateur.'), 'la phrase d\'introduction');
  ok(/<ul class="[^"]*\bhidden\b[^"]*\blg:grid\b/.test(html), 'ce que l\'app de bureau apporte : à l\'ordinateur seulement');
  for (const s of ['Sa propre fenêtre', 'La mise à jour proposée', 'Local par défaut'])
    ok(t.includes(s), `ce que l'app apporte : « ${s} »`);
  ok(t.includes("C'est toi qui décides quand."), 'la mise à jour : c\'est lui qui décide');

  // Les deux téléchargements : le FICHIER, chacun avec le logo de son système.
  for (const [libelle, href, logo] of [
    ['Télécharger pour Windows', TELECHARGEMENTS.windows, 'windows'],
    ['Télécharger pour Linux (.deb)', TELECHARGEMENTS.linux, 'linux'],
  ]) {
    const a = ancres.find((x) => x.texte === libelle);
    ok(a?.href === href, `« ${libelle} » → ${href}`);
    ok(!!a && a.contenu.includes(`data-logo="${logo}"`), `« ${libelle} » : le logo ${logo}`);
  }
  ok(t.includes('Windows peut afficher « Windows a protégé votre ordinateur » : clique sur « Informations complémentaires », puis sur « Exécuter quand même ».'), 'la phrase SmartScreen, avec les libellés de Windows');
  ok(t.includes("Le .deb s'installe sur Debian, Ubuntu et leurs dérivées. Pour une autre distribution : l'AppImage"), 'Linux : à qui va le .deb, et l\'AppImage pour les autres');
  const appImage = ancres.find((a) => a.texte === "l'AppImage");
  ok(appImage?.href === TELECHARGEMENTS.linuxAppImage && !appImage.nouvelOnglet, '« l\'AppImage » → le fichier de la dernière release, dans la page');
  const apk = ancres.find((a) => a.texte === "l'APK");
  ok(t.includes("Sur un téléphone Android : l'APK") && apk?.href === TELECHARGEMENTS.android && !apk.nouvelOnglet, 'à l\'ordinateur : l\'APK en lien, sous les boutons');

  // Au téléphone : l'APK de l'application Android, et comment l'installer.
  const android = ancres.find((a) => a.texte === 'Télécharger pour Android');
  ok(android?.href === TELECHARGEMENTS.android && android.contenu.includes('data-logo="android"'), '« Télécharger pour Android » → l\'APK, avec le logo d\'Android');
  ok(/<div class="lg:hidden">[\s\S]*Télécharger pour Android/.test(html), '… au téléphone seulement');
  ok(t.includes("Android te demandera d'autoriser ton navigateur à installer des applications : accepte, puis ouvre le fichier téléchargé."), 'l\'installation, sans libellé de fabricant');
  ok(t.includes("L'application te propose ensuite ses mises à jour, et les installe par-dessus : tes données restent sur le téléphone."), 'la mise à jour : proposée par l\'app, sans perdre ses données');
  ok(t.includes("À l'ordinateur, l'application existe aussi pour Windows et Linux."), 'au téléphone : l\'ordinateur, en une ligne');

  const derniere = RELEASES.find((r) => r.version !== null) ?? RELEASES[0];
  ok(t.includes(`Version proposée : ${libelleVersion(derniere.version, 'En préparation')}`), `la version proposée : ${libelleVersion(derniere.version, 'En préparation')}`);
  const github = ancres.find((a) => a.texte === 'Toutes les versions sur GitHub');
  ok(github?.href === `${DEPOT}/releases` && github.nouvelOnglet, '« Toutes les versions sur GitHub », nouvel onglet');
}
