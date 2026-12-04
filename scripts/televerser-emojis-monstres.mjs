// Téléverse d'avance les icônes des monstres en émojis de l'application Discord :
// `/speedtune` et le compte rendu de siège les mettent dans leur texte
// (api/_source/speedtune/emojis.ts). Sans ce passage, elles se créent à la
// demande, et Discord en limite le rythme : un compte rendu de siège en demande des
// dizaines d'un coup. Une fois suffit par application (test, puis production) :
// Discord les garde.
//
//   DISCORD_CLIENT_ID=… DISCORD_BOT_TOKEN=… node scripts/televerser-emojis-monstres.mjs [--simulation]
//
// Les monstres ÉVEILLÉS des données (`public/data/monsters.json`), obtenables :
// ceux qu'on joue. Une application porte 2 000 émojis au plus ; les monstres non
// éveillés n'y tiendraient pas. Le nom d'un émoji est `m<com2usId>`, comme dans
// emojis.ts. Ceux qui existent déjà sont laissés. Les deux variables sont celles de
// l'application visée (Vercel : `vercel env pull`), jamais écrites dans le dépôt.
// `--simulation` : compte ce qui manque, sans rien téléverser.

import { readFileSync } from 'node:fs';

const API = 'https://discord.com/api/v10';
const LIMITE_APPLICATION = 2000;
const TAILLE_MAX = 256 * 1024; // limite de Discord pour l'image d'un émoji
const simulation = process.argv.includes('--simulation');
const { DISCORD_CLIENT_ID: app, DISCORD_BOT_TOKEN: jeton } = process.env;
if (!app || !jeton) {
  console.error('DISCORD_CLIENT_ID et DISCORD_BOT_TOKEN sont requis.');
  process.exit(1);
}
const entetes = { Authorization: `Bot ${jeton.trim()}`, 'Content-Type': 'application/json' };
const url = `${API}/applications/${app.trim()}/emojis`;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// L'éveil se lit dans le `com2usId` : famille, éveil, attribut (12302 : famille 123,
// non éveillé, Feu). 0 : non éveillé.
const eveille = (id) => Math.floor(id / 10) % 10 !== 0;
const { monsters } = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const vus = new Set();
const voulus = monsters.filter((m) => {
  if (m.com2usId == null || !m.image || m.obtainable === false || !eveille(m.com2usId) || vus.has(m.com2usId)) return false;
  vus.add(m.com2usId);
  return true;
});

// ⚠️ Le code de sortie par `process.exitCode`, jamais `process.exit()` après un
// `fetch` : sous Windows, Node s'arrête alors sur une assertion (connexions encore
// ouvertes).
process.exitCode = await televerser();

async function televerser() {
const liste = await fetch(url, { headers: entetes });
if (!liste.ok) {
  console.error(`Liste des émojis refusée par Discord (HTTP ${liste.status}) :`, await liste.text());
  return 1;
}
const existants = new Set((await liste.json()).items.map((e) => e.name));
const manquants = voulus.filter((m) => !existants.has(`m${m.com2usId}`));
console.log(`${voulus.length} monstres éveillés ; ${existants.size} émojis déjà sur l'application ; ${manquants.length} à téléverser.`);
if (existants.size + manquants.length > LIMITE_APPLICATION) {
  console.error(`Au-delà des ${LIMITE_APPLICATION} émojis d'une application : rien n'est fait.`);
  return 1;
}
if (simulation || manquants.length === 0) return 0;

let faits = 0;
const echecs = [];
for (const m of manquants) {
  const image = await fetch(m.image).catch(() => null);
  if (!image?.ok) {
    echecs.push(`${m.com2usId} ${m.name} : portrait introuvable`);
    continue;
  }
  const octets = Buffer.from(await image.arrayBuffer());
  if (octets.length > TAILLE_MAX) {
    echecs.push(`${m.com2usId} ${m.name} : portrait trop lourd`);
    continue;
  }
  const corps = JSON.stringify({ name: `m${m.com2usId}`, image: `data:image/png;base64,${octets.toString('base64')}` });
  // Discord limite le rythme : on attend ce qu'il demande, puis on recommence.
  for (;;) {
    const r = await fetch(url, { method: 'POST', headers: entetes, body: corps });
    if (r.status === 429) {
      const { retry_after } = await r.json().catch(() => ({}));
      const s = Number.isFinite(retry_after) ? retry_after : Number(r.headers.get('retry-after') ?? 5);
      console.log(`… Discord demande d'attendre ${Math.ceil(s)} s`);
      await attendre(Math.ceil(s * 1000) + 250);
      continue;
    }
    if (r.ok) faits++;
    else echecs.push(`${m.com2usId} ${m.name} : HTTP ${r.status} ${(await r.text()).slice(0, 120)}`);
    break;
  }
  if ((faits + echecs.length) % 25 === 0) console.log(`${faits + echecs.length}/${manquants.length} (${faits} téléversés)`);
}
console.log(`Terminé : ${faits} téléversés, ${echecs.length} en échec.`);
for (const e of echecs) console.log(`  ${e}`);
return echecs.length ? 1 : 0;
}
