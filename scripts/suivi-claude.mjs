// Le travail de Claude, suivi en direct dans le navigateur — outil local, hors de l'app.
//
//   node scripts/suivi-claude.mjs [--port 4747] [--sans-ouvrir]
//
// Un seul fichier, aucune dépendance : il peut se copier et se lancer hors du dépôt. Trois sources,
// toutes en LECTURE :
//   - les branches et les commits, par un miroir Git gardé dans le dossier temporaire (`git fetch`
//     n'est pas compté par GitHub : c'est la source rapide) ;
//   - les pull requests et leurs tests, par l'API de GitHub. Sans connexion, elle n'accepte que
//     60 appels par heure : la lecture s'espace. Avec `gh` connecté, elle suit de près ;
//   - les sessions Claude Code de ce PC, par leurs transcriptions (`~/.claude/projects`).
//
// ⚠️ Les transcriptions sont privées : le serveur n'écoute que sur 127.0.0.1, refuse un en-tête
// `Host` étranger (un site ouvert dans le navigateur ne peut pas lire la page) et n'envoie rien.

import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { open, readdir, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';

const DEPOT = 'tototriou/sw-blacksmith';
const MIROIR = join(tmpdir(), 'suivi-claude-miroir.git');
const args = process.argv.slice(2);
const PORT = Number(args[args.indexOf('--port') + 1]) || 4747;
const MINUTE = 60_000;
const RECENT = 20 * MINUTE; // au-delà, une branche sans test en cours n'est plus « en ce moment »
const JOURS_GARDES = 4 * 24 * 60 * MINUTE;

const lancer = promisify(execFile);
const git = async (...a) =>
  (
    await lancer('git', ['-c', 'credential.helper=', ...a], {
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
      timeout: 2 * MINUTE,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
  ).stdout;

const source = { git: { ok: false }, github: { ok: false }, pc: { ok: false } };
let branches = [];
let prs = [];
let runs = [];
let sessions = [];

/* ---------- Branches et commits ---------- */

const SEP = '\x1f';
const FIN_COMMIT = '\x1e';

async function lireGit() {
  if (!existsSync(join(MIROIR, 'HEAD'))) {
    await git('clone', '--bare', '--filter=tree:0', `https://github.com/${DEPOT}.git`, MIROIR);
  } else {
    await git('-C', MIROIR, 'fetch', '--prune', '--quiet', 'origin', '+refs/heads/*:refs/heads/*');
  }
  const refs = (
    await git('-C', MIROIR, 'for-each-ref', '--sort=-committerdate', '--format=%(refname:short) %(objectname) %(committerdate:unix)', 'refs/heads')
  )
    .trim()
    .split('\n')
    .map((l) => l.split(' '))
    .map(([nom, sha, date]) => ({ nom, sha, date: Number(date) * 1000 }));
  // Le tronc commun : ce qui y est déjà n'est plus « à faire » dans une branche.
  const tronc = refs.filter((r) => r.nom === 'main' || r.nom.startsWith('release/')).map((r) => r.nom);
  const suivies = [];
  for (const r of refs) {
    if (Date.now() - r.date > JOURS_GARDES || tronc.includes(r.nom)) continue;
    const brut = await git(
      '-C', MIROIR, 'log', '--no-merges', '-40', `--format=%H${SEP}%ct${SEP}%s${SEP}%B${FIN_COMMIT}`,
      `refs/heads/${r.nom}`, '--not', ...tronc.map((t) => `refs/heads/${t}`), '--'
    );
    const commits = brut
      .split(FIN_COMMIT)
      .map((c) => c.trim().split(SEP))
      .filter((c) => c.length === 4)
      .map(([sha, date, sujet, corps]) => ({
        sha,
        date: Number(date) * 1000,
        sujet,
        session: corps.match(/^Claude-Session: (https:\/\/claude\.ai\/code\/\S+)$/m)?.[1],
        claude: /^(Co-Authored-By: Claude|Claude-Session:)/im.test(corps),
      }));
    suivies.push({ ...r, commits });
  }
  branches = suivies;
}

/* ---------- Pull requests et tests ---------- */

let jeton = process.env.GITHUB_TOKEN || '';

async function api(chemin) {
  const r = await fetch(`https://api.github.com/repos/${DEPOT}/${chemin}`, {
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'suivi-local',
      ...(jeton && { authorization: `Bearer ${jeton}` }),
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (r.status === 403 || r.status === 429) {
    const reprise = Number(r.headers.get('x-ratelimit-reset')) * 1000;
    throw Object.assign(new Error('limite d’appels de GitHub atteinte'), { reprise });
  }
  if (!r.ok) throw new Error(`GitHub répond ${r.status}`);
  return r.json();
}

async function lireGithub() {
  const [p, a] = await Promise.all([
    api('pulls?state=all&sort=updated&direction=desc&per_page=40'),
    api('actions/runs?event=pull_request&per_page=60'),
  ]);
  prs = p.map((x) => ({
    numero: x.number,
    titre: x.title.trim(),
    url: x.html_url,
    ouverte: x.state === 'open',
    brouillon: x.draft,
    fusion: x.merged_at && Date.parse(x.merged_at),
    creation: Date.parse(x.created_at),
    branche: x.head.ref,
    sha: x.head.sha,
    base: x.base.ref,
    claude: /claude\.(ai|com)\/(code|claude-code)|Claude Code/.test(x.body ?? ''),
    fil: x.body?.match(/\[project thread\]\((https:\/\/claude\.ai\/code\/project\/[^\s)]+)\)/)?.[1],
  }));
  runs = a.workflow_runs.map((x) => ({
    sha: x.head_sha,
    branche: x.head_branch,
    nom: x.name,
    fini: x.status === 'completed',
    resultat: x.conclusion,
    debut: Date.parse(x.run_started_at),
    fin: Date.parse(x.updated_at),
    url: x.html_url,
  }));
}

/* ---------- Sessions Claude Code de ce PC ---------- */

const nomFichier = (p) => basename(String(p ?? '').replaceAll('\\', '/'));
const ACTIONS = {
  Edit: (i) => `Modifie ${nomFichier(i.file_path)}`,
  Write: (i) => `Écrit ${nomFichier(i.file_path)}`,
  Read: (i) => `Lit ${nomFichier(i.file_path)}`,
  Bash: (i) => i.description || 'Lance une commande',
  PowerShell: (i) => i.description || 'Lance une commande',
  Grep: () => 'Cherche dans le code',
  Glob: () => 'Cherche des fichiers',
  WebSearch: () => 'Cherche sur le web',
  WebFetch: () => 'Lit une page web',
  Agent: (i) => `Délègue : ${i.description ?? 'une recherche'}`,
  Skill: () => 'Relit une procédure',
};

async function morceau(fichier, debut, taille) {
  const f = await open(fichier);
  try {
    const { buffer, bytesRead } = await f.read(Buffer.alloc(taille), 0, taille, debut);
    return buffer.toString('utf8', 0, bytesRead);
  } finally {
    await f.close();
  }
}

// Une transcription dépasse vite 50 Mo : on ne lit que son début (la demande) et sa fin (l'action).
const lignes = (texte) =>
  texte.split('\n').flatMap((l) => {
    try {
      return [JSON.parse(l)];
    } catch {
      return []; // ligne coupée par la lecture partielle, ou en cours d'écriture
    }
  });

function texteDe(m) {
  const c = m.message?.content;
  const t = typeof c === 'string' ? c : c?.find?.((b) => b.type === 'text')?.text;
  return t && !t.startsWith('<') ? t.replace(/\s+/g, ' ').trim() : undefined;
}

async function lireSession(fichier, infos) {
  const tete = lignes(await morceau(fichier, 0, Math.min(infos.size, 128 * 1024)));
  const queue = lignes(await morceau(fichier, Math.max(0, infos.size - 256 * 1024), Math.min(infos.size, 256 * 1024)));
  const titre =
    [...queue, ...tete].findLast?.((m) => m.type === 'ai-title' || m.type === 'custom-title') ??
    undefined;
  const demande = tete.find((m) => m.type === 'user' && !m.isMeta && texteDe(m));
  const nom = titre?.customTitle ?? titre?.aiTitle ?? (demande && texteDe(demande));
  const dernier = queue.findLast((m) => (m.type === 'assistant' || m.type === 'user') && !m.isMeta);
  if (!nom || !dernier) return null;
  const actions = queue
    .filter((m) => m.type === 'assistant')
    .flatMap((m) =>
      (Array.isArray(m.message?.content) ? m.message.content : [])
        .filter((b) => b.type === 'tool_use')
        .map((b) => ({ date: Date.parse(m.timestamp), texte: (ACTIONS[b.name]?.(b.input ?? {}) ?? 'Utilise un outil').slice(0, 120) }))
    );
  const attend = dernier.type === 'assistant' && dernier.message?.stop_reason === 'end_turn';
  return {
    id: basename(fichier, '.jsonl'),
    titre: nom.slice(0, 110),
    dossier: nomFichier(dernier.cwd),
    date: infos.mtimeMs,
    attend,
    actions: actions.slice(-4).reverse(),
  };
}

async function lirePc() {
  const racine = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects');
  if (!existsSync(racine)) {
    sessions = [];
    return;
  }
  const trouvees = [];
  for (const d of await readdir(racine, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    for (const f of await readdir(join(racine, d.name))) {
      if (!f.endsWith('.jsonl')) continue;
      const chemin = join(racine, d.name, f);
      const infos = await stat(chemin);
      if (Date.now() - infos.mtimeMs < RECENT) trouvees.push(await lireSession(chemin, infos));
    }
  }
  sessions = trouvees.filter(Boolean).sort((a, b) => b.date - a.date);
}

/* ---------- Ce que la page affiche ---------- */

// Les portées de commit s'écrivent sans accent.
const ZONES = { siege: 'Siège', donnees: 'Données', competences: 'Compétences', arene: 'Arène', degats: 'Dégâts', rta: 'RTA' };

function lisible(sujet) {
  const m = sujet.trim().match(/^\w+(?:\(([^)]+)\))?!?:\s*(.+)$/s);
  const texte = m ? m[2] : sujet.trim();
  const zone = m?.[1]?.split(',')[0].trim();
  return {
    texte: m ? texte[0].toUpperCase() + texte.slice(1) : texte,
    zone: zone && (ZONES[zone] ?? zone[0].toUpperCase() + zone.slice(1)),
  };
}

// Un résultat par workflow : le dernier lancé sur CE commit. Un test annulé (remplacé par un
// commit plus récent) ne dit rien.
function etatTests(sha, tous) {
  const parNom = new Map();
  for (const r of tous.filter((x) => x.sha === sha && x.resultat !== 'cancelled'))
    if (!parNom.has(r.nom) || parNom.get(r.nom).debut < r.debut) parNom.set(r.nom, r);
  const l = [...parNom.values()];
  if (!l.length) return { etat: 'attente' };
  const rate = l.find((r) => r.fini && !['success', 'skipped', 'neutral'].includes(r.resultat));
  if (rate) return { etat: rate.resultat === 'action_required' ? 'accord' : 'echec', date: rate.fin, url: rate.url };
  const cours = l.find((r) => !r.fini);
  if (cours) return { etat: 'cours', date: cours.debut, url: cours.url };
  return { etat: 'ok', date: Math.max(...l.map((r) => r.fin)), url: l[0].url };
}

function composer({ branches, prs, runs, sessions }, maintenant) {
  const chantiers = [];
  const vues = new Set();
  const ajouter = (branche, pr) => {
    const nom = branche?.nom ?? pr.branche;
    if (vues.has(nom)) return;
    vues.add(nom);
    const commits = branche?.commits ?? [];
    if (!pr && !commits.length) return;
    if (!(pr?.claude || commits.some((c) => c.claude) || nom.startsWith('claude/'))) return;
    const tests = pr ? etatTests(branche?.sha ?? pr.sha, runs) : null;
    const dernier = commits[0]?.date ?? branche?.date ?? pr.creation;
    const { texte, zone } = lisible(pr?.titre ?? commits.at(-1).sujet);
    const recent = maintenant - dernier < RECENT;
    const groupe =
      tests?.etat === 'echec' || tests?.etat === 'accord'
        ? 'bloque'
        : recent || tests?.etat === 'cours'
          ? 'cours'
          : pr && !pr.brouillon && tests.etat === 'ok'
            ? 'relire'
            : 'pause';
    chantiers.push({
      id: nom,
      titre: texte,
      zone,
      groupe,
      recent,
      date: Math.max(dernier, tests?.date ?? 0),
      dernier,
      total: commits.length,
      commits: commits.slice(0, 3).map((c) => ({ date: c.date, texte: lisible(c.sujet).texte })),
      pr: pr && { numero: pr.numero, url: pr.url, brouillon: pr.brouillon, base: pr.base },
      tests,
      fil: pr?.fil ?? commits.find((c) => c.session)?.session,
    });
  };
  const ouvertes = prs.filter((p) => p.ouverte);
  for (const p of ouvertes) ajouter(branches.find((b) => b.nom === p.branche), p);
  // Une branche dont la pull request vient de fusionner peut garder des commits hors du tronc
  // (fusion par écrasement) : elle n'est un chantier que si elle a avancé depuis.
  for (const b of branches) {
    const close = prs.find((p) => !p.ouverte && p.branche === b.nom);
    if (close && b.date <= (close.fusion || Infinity)) continue;
    // La copie d'une branche déjà suivie (partie du même premier commit, rejoué ailleurs) n'est pas
    // un chantier de plus.
    const premier = b.commits.at(-1)?.sujet;
    const copie = branches.some((x) => vues.has(x.nom) && x.commits.some((c) => c.sujet === premier));
    if (copie) continue;
    ajouter(b, undefined);
  }
  chantiers.sort((a, b) => b.date - a.date);

  const livres = prs
    .filter((p) => p.fusion && p.claude && maintenant - p.fusion < JOURS_GARDES)
    .sort((a, b) => b.fusion - a.fusion)
    .map((p) => ({ numero: p.numero, url: p.url, date: p.fusion, base: p.base, ...lisible(p.titre) }));

  const journal = [
    ...branches.flatMap((b) => b.commits.filter((c) => c.claude).map((c) => ({ date: c.date, type: 'commit', texte: lisible(c.sujet).texte, cle: c.sha }))),
    ...prs.filter((p) => p.claude).map((p) => ({ date: p.creation, type: 'pr', texte: `PR ${p.numero} ouverte : ${lisible(p.titre).texte}`, cle: `o${p.numero}` })),
    ...livres.map((p) => ({ date: p.date, type: 'fusion', texte: `PR ${p.numero} fusionnée : ${p.texte}`, cle: `f${p.numero}` })),
    ...runs
      .filter((r) => r.fini && ['success', 'failure'].includes(r.resultat))
      .flatMap((r) => {
        const p = prs.find((x) => x.branche === r.branche);
        if (!p?.claude) return [];
        const ok = r.resultat === 'success';
        return [{ date: r.fin, type: ok ? 'ok' : 'echec', texte: `Tests ${ok ? 'réussis' : 'en échec'} sur la PR ${p.numero}`, cle: `t${r.sha}${r.nom}${r.debut}` }];
      }),
  ];
  const uniques = [...new Map(journal.map((j) => [j.cle, j])).values()].sort((a, b) => b.date - a.date);
  return { chantiers, livres, sessions, journal: uniques.slice(0, 14) };
}

/* ---------- Boucles de lecture ---------- */

function boucle(cle, lire, delai) {
  const tour = async () => {
    let attente = delai();
    try {
      await lire();
      source[cle] = { ok: true, date: Date.now() };
    } catch (e) {
      const message = e.code === 'ENOENT' ? `${e.path ?? 'programme'} introuvable` : String(e.message).split('\n')[0];
      source[cle] = { ...source[cle], ok: false, erreur: message };
      if (e.reprise > Date.now()) attente = e.reprise - Date.now() + 5000;
    }
    setTimeout(tour, attente);
  };
  return tour();
}

/* ---------- La page ---------- */

const PAGE = String.raw`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Claude en direct</title>
<style>
:root{color-scheme:light dark;
--bg:light-dark(#f4f2ee,#141312);--panel:light-dark(#fefdfb,#1e1c1a);--panel2:light-dark(#eae7e2,#2a2725);
--trait:light-dark(#e1ddd7,#35312e);--ink:light-dark(#1a1917,#f1eadf);--dim:light-dark(#423f3a,#c9c1b5);--dimmer:light-dark(#67635c,#a0988c);
--accent:light-dark(#ff8924,#ff7a1a);--accent-l:light-dark(#a54a03,#ff9a4d);--accent-s:light-dark(#ffece2,#3a2415);
--good:light-dark(#367131,#8fce86);--good-s:light-dark(#e4f1e2,#1f3020);--bad:light-dark(#af3c4f,#f58c9b);--bad-s:light-dark(#f8e4e5,#3d2025)}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}
main{max-width:1180px;margin:auto;padding:40px max(4vw,16px) 56px}
h1{font-size:clamp(30px,4.4vw,46px);line-height:1.1;letter-spacing:-.02em;margin:0;font-weight:650;text-wrap:balance}
h2{font-size:18px;font-weight:650;margin:0 0 14px}
h3{font-size:20px;line-height:1.3;font-weight:650;margin:0;text-wrap:pretty}
p{margin:0}a{color:inherit}a:focus-visible{outline:2px solid var(--accent-l);outline-offset:3px;border-radius:4px}
.sous{color:var(--dimmer);margin-top:10px;font-size:17px}
.corps{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:48px;margin-top:40px;align-items:start}
section+section{margin-top:40px}
.carte{background:var(--panel);border:1px solid var(--trait);border-radius:14px;padding:22px 24px}
.carte+.carte{margin-top:14px}
.haut{display:flex;justify-content:space-between;gap:16px;align-items:start}
.zone{color:var(--dimmer);font-size:14px;margin-bottom:2px}
.etat{flex:none;font-size:14px;font-weight:600;border-radius:99px;padding:4px 12px;background:var(--panel2);color:var(--dim);white-space:nowrap}
.etat.vif{background:var(--accent-s);color:var(--accent-l)}.etat.ok{background:var(--good-s);color:var(--good)}.etat.ko{background:var(--bad-s);color:var(--bad)}
.etat.vif::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--accent);margin-right:8px;animation:pouls 1.6s infinite}
@keyframes pouls{50%{opacity:.25}}
.now{margin-top:12px;font-size:17px;color:var(--dim);overflow-wrap:anywhere}
.pas{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;list-style:none;margin:20px 0 0;padding:0;font-size:14px;color:var(--dimmer)}
.pas li::before{content:"";display:block;height:6px;border-radius:3px;background:var(--panel2);margin-bottom:7px}
.pas .fait::before{background:var(--good)}.pas .ici::before{background:var(--accent)}.pas .ko::before{background:var(--bad)}
.pas .fait{color:var(--dim)}.pas .ici,.pas .ko{color:var(--ink);font-weight:600}
.faits{list-style:none;margin:18px 0 0;padding:14px 0 0;border-top:1px solid var(--trait);font-size:15px;color:var(--dim)}
.faits li,.livre li{display:flex;justify-content:space-between;gap:16px;padding:3px 0}
time{color:var(--dimmer);white-space:nowrap;font-variant-numeric:tabular-nums;font-size:14px;flex:none}
.liens{display:flex;flex-wrap:wrap;gap:6px 20px;margin-top:14px;font-size:15px}.liens a{color:var(--accent-l);text-underline-offset:3px;padding:4px 0}
.livre{list-style:none;margin:0;padding:0}.livre li{padding:10px 0;border-bottom:1px solid var(--trait)}.livre a{text-decoration:none}.livre a:hover{text-decoration:underline}
.fil{list-style:none;margin:0;padding:0;font-size:15px}
.fil li{display:grid;grid-template-columns:46px 10px 1fr;gap:10px;padding:7px 0;color:var(--dim);align-items:baseline}
.fil i{width:8px;height:8px;border-radius:50%;background:var(--dimmer)}.fil .fusion i,.fil .ok i{background:var(--good)}.fil .echec i{background:var(--bad)}.fil .pr i{background:var(--accent)}
.vide{color:var(--dimmer);padding:22px 24px;border:1px dashed var(--trait);border-radius:14px}
.alerte{margin-top:20px;background:var(--bad-s);color:var(--bad);border-radius:10px;padding:10px 16px;font-size:15px}
footer{margin-top:48px;color:var(--dimmer);font-size:14px;max-width:75ch}
@media(max-width:900px){.corps{grid-template-columns:minmax(0,1fr);gap:40px}}
@media(max-width:520px){.haut{flex-direction:column-reverse;gap:8px}.carte{padding:18px}.pas{font-size:13px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
</style></head><body><main><h1 id="titre">Lecture en cours…</h1><p class="sous" id="sous">La première lecture prend quelques secondes.</p><div id="alertes"></div>
<div class="corps"><div id="gauche"></div><aside><section><h2>Journal</h2><ul class="fil" id="fil"></ul></section></aside></div>
<footer id="pied"></footer></main>
<script>{
const $=id=>document.getElementById(id);
const e=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const lien=(u,t)=>/^https:\/\/(github\.com|claude\.ai)\//.test(u??'')?'<a href="'+e(u)+'" target="_blank" rel="noopener">'+e(t)+'</a>':'';
const depuis=d=>{const m=Math.max(0,Math.floor((Date.now()-d)/6e4));return m<1?"moins d'une minute":m<60?m+' min':m<1440?Math.floor(m/60)+' h':Math.floor(m/1440)+' j'};
const ilya=d=>"il y a "+depuis(d);
const heure=d=>{const x=new Date(d);return x.toDateString()===new Date().toDateString()?x.toLocaleTimeString('fr',{hour:'2-digit',minute:'2-digit'}):x.toLocaleDateString('fr',{day:'numeric',month:'short'})};
const n=(k,un,des)=>k+' '+(k>1?des:un);
function phrase(c){const t=c.tests?.etat;
 if(t==='echec')return['ko','Tests en échec','Un test échoue : à corriger avant de continuer.'];
 if(t==='accord')return['ko','Accord requis','GitHub attend ton accord pour lancer les tests.'];
 if(t==='cours')return['vif','Tests en cours','Les tests tournent depuis '+depuis(c.tests.date)+'.'];
 if(c.recent)return['vif','En cours',c.pr?'Dernier envoi '+ilya(c.dernier)+'.':'Le code s’écrit. Dernier envoi '+ilya(c.dernier)+'.'];
 if(c.pr?.brouillon)return['','Brouillon','Pull request en préparation'+(t==='ok'?', tests réussis.':'.')];
 if(t==='ok')return['ok','À relire','Tests réussis : il ne reste que ta relecture et la fusion.'];
 return['','En pause','Rien de nouveau depuis '+depuis(c.dernier)+'.']}
function pas(c){const t=c.tests?.etat,l=[['Code',c.pr?'fait':'ici'],['Pull request',!c.pr?'':c.pr.brouillon&&t!=='cours'&&t!=='echec'?'ici':'fait'],
 ['Tests',t==='ok'?'fait':t==='cours'?'ici':t==='echec'||t==='accord'?'ko':''],['Relecture',t==='ok'&&!c.pr.brouillon?'ici':'']];
 return'<ol class="pas">'+l.map(([x,k])=>'<li class="'+k+'">'+x+'</li>').join('')+'</ol>'}
function carte(c){const[k,et,ph]=phrase(c);return'<article class="carte"><div class="haut"><div>'+(c.zone?'<p class="zone">'+e(c.zone)+'</p>':'')+'<h3>'+e(c.titre)+'</h3></div><span class="etat '+k+'">'+et+'</span></div><p class="now">'+e(ph)+'</p>'+pas(c)
 +(c.commits.some(x=>x.texte!==c.titre)?'<ul class="faits">'+c.commits.map(x=>'<li><span>'+e(x.texte)+'</span><time>'+heure(x.date)+'</time></li>').join('')+'</ul>':'')
 +'<p class="liens">'+lien(c.fil,'Ouvrir la conversation')+lien(c.pr?.url,'Voir la PR '+(c.pr?.numero??''))+(c.tests?lien(c.tests.url,'Voir les tests'):'')+'</p></article>'}
function session(s){const a=s.actions[0];return'<article class="carte"><div class="haut"><div><p class="zone">Sur ce PC, dans '+e(s.dossier)+'</p><h3>'+e(s.titre)+'</h3></div><span class="etat '+(s.attend?'':'vif')+'">'+(s.attend?'A répondu':'En cours')+'</span></div><p class="now">'+(s.attend?'A terminé sa réponse '+ilya(s.date)+'.':e(a?a.texte:'Réfléchit')+'…')+'</p>'
 +(s.actions.length>1?'<ul class="faits">'+s.actions.slice(1).map(x=>'<li><span>'+e(x.texte)+'</span><time>'+heure(x.date)+'</time></li>').join('')+'</ul>':'')+'</article>'}
const bloc=(t,h)=>h?'<section><h2>'+t+'</h2>'+h+'</section>':'';
let d=null;
const poser=(id,h)=>{if($(id).dataset.h!==h){$(id).dataset.h=h;$(id).innerHTML=h}};
function dessiner(){if(!d)return;
 const g=k=>d.chantiers.filter(c=>c.groupe===k),pc=d.sessions.filter(s=>!s.attend),fini=d.sessions.filter(s=>s.attend);
 const actifs=g('cours').length+pc.length,pret=d.source.git.date;
 if(!pret&&!d.source.git.erreur)return;
 $('titre').textContent=actifs?'Claude avance sur '+n(actifs,'chantier','chantiers'):'Aucun chantier ne bouge en ce moment';
 const b=g('bloque').length,r=g('relire').length;
 $('sous').textContent=[b&&n(b,'chantier bloqué','chantiers bloqués'),r&&n(r,'pull request attend ta relecture','pull requests attendent ta relecture'),!b&&!r&&'Rien ne t’attend'].filter(Boolean).join(', ')+(d.journal[0]?'. Dernier événement '+ilya(d.journal[0].date)+'.':'.');
 document.title=(actifs?'('+actifs+') ':'')+'Claude en direct';
 poser('alertes',Object.entries({git:'Les commits',github:'Les pull requests et leurs tests',pc:'Les sessions de ce PC'}).filter(([k])=>d.source[k].erreur&&!d.source[k].ok).map(([k,t])=>'<p class="alerte">'+t+(d.source[k].date?' datent d’'+ilya(d.source[k].date):' ne se lisent pas')+' : '+e(d.source[k].erreur)+'</p>').join(''));
 poser('gauche',bloc('En ce moment',pc.map(session).join('')+g('cours').map(carte).join('')||'<p class="vide">Rien n’a bougé ces 20 dernières minutes.</p>')
 +bloc('Bloqué',g('bloque').map(carte).join(''))+bloc('T’attend pour relecture',g('relire').map(carte).join(''))
 +bloc('En pause',fini.map(session).join('')+g('pause').map(carte).join(''))
 +bloc('Livré ces derniers jours',d.livres.length?'<ul class="livre">'+d.livres.slice(0,10).map(l=>'<li><span>'+lien(l.url,l.texte)+'</span><time>'+heure(l.date)+'</time></li>').join('')+'</ul>':''));
 poser('fil',d.journal.map(j=>'<li class="'+j.type+'"><time>'+heure(j.date)+'</time><i></i><span>'+e(j.texte)+'</span></li>').join(''));
 $('pied').textContent='Mise à jour automatique : commits toutes les 10 secondes, pull requests et tests toutes les '+d.rythme+', sessions de ce PC toutes les 3 secondes. Un travail fait dans le cloud apparaît à son premier envoi sur GitHub.'}
async function lire(){try{d=await(await fetch('/etat')).json();dessiner()}catch{$('sous').textContent='Le serveur local est arrêté : relance suivi-claude.mjs.'}setTimeout(lire,3000)}
lire()}</script></body></html>`;

/* ---------- Démarrage ---------- */

async function demarrer() {
  if (!jeton) jeton = await lancer('gh', ['auth', 'token'], { windowsHide: true }).then((r) => r.stdout.trim(), () => '');
  const rythme = jeton ? '20 secondes' : '3 minutes';
  const hotes = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);

  const serveur = createServer((req, res) => {
    if (!hotes.has(req.headers.host)) return res.writeHead(403).end();
    res.setHeader('cache-control', 'no-store');
    if (req.url === '/etat') {
      res.setHeader('content-type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ source, rythme, ...composer({ branches, prs, runs, sessions }, Date.now()) }));
    }
    if (req.url !== '/') return res.writeHead(404).end();
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
    res.end(PAGE);
  });
  serveur.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Le port ${PORT} est pris : le suivi tourne peut-être déjà (http://localhost:${PORT}).` : e.message);
    process.exit(1);
  });
  serveur.listen(PORT, '127.0.0.1', () => {
    const url = `http://localhost:${PORT}`;
    console.log(`Claude en direct : ${url}  (Ctrl+C pour arrêter)`);
    if (!args.includes('--sans-ouvrir')) {
      const [cmd, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
      execFile(cmd, a, { windowsHide: true }, () => {});
    }
    boucle('git', lireGit, () => 10_000);
    boucle('github', lireGithub, () => (jeton ? 20_000 : 3 * MINUTE));
    boucle('pc', lirePc, () => 3000);
  });
}

await demarrer();
