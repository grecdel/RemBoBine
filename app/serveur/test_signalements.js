// Test de « Signaler un problème » : node app/serveur/test_signalements.js
// Rapports rangés sur le serveur (capture, journaux, bloc du module opaque), liste, états, suppression, texte à copier,
// archive, place bornée, accès (appareil relié seulement, jamais un invité) ; envoi automatique vers un FAUX GitHub
// (aucun appel à internet) : clé jamais renvoyée ni écrite dans un journal, essai sans rien créer, image dans la branche
// « signalements » puis fiche du problème, file d'attente sans internet, limite de l'API respectée, clé refusée.
"use strict";
process.env.REMBOBINE_FICHES = "0";
const fs = require("fs"), path = require("path"), os = require("os"), http = require("http"), zlib = require("zlib");
const { createServer } = require("./serveur");

const T = fs.mkdtempSync(path.join(os.tmpdir(), "rbb-signal-"));
fs.mkdirSync(path.join(T, "media"), { recursive: true });
const lan = Object.values(os.networkInterfaces()).flat().find((a) => a && a.family === "IPv4" && !a.internal);
if (!lan) { console.log("PAS D'ADRESSE RÉSEAU : test impossible ici"); process.exit(1); }
const PORT = 19000 + Math.floor(Math.random() * 900), GH_PORT = PORT + 1000;
let ok = 0, ko = 0;
const check = (cond, what) => { if (cond) ok++; else { ko++; console.log("ÉCHEC :", what); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function req(p, { body, tok, method, raw } = {}) {
  return new Promise((resolve, reject) => {
    const h = {}; if (tok) h.Authorization = "Bearer " + tok; if (body !== undefined) h["Content-Type"] = "application/json";
    const r = http.request({ host: lan.address, port: PORT, path: p, method: method || (body !== undefined ? "POST" : "GET"), headers: h }, (res) => {
      const ch = []; res.on("data", (d) => ch.push(d)); res.on("end", () => { const b = Buffer.concat(ch); let json = null; if (!raw) { try { json = JSON.parse(b); } catch (_) {} } resolve({ status: res.statusCode, json, buf: b, headers: res.headers }); });
    });
    r.on("error", reject); if (body !== undefined) r.write(typeof body === "string" ? body : JSON.stringify(body)); r.end();
  });
}

// ---------- le faux GitHub ----------
const CLE = "github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123456789";
const GH = { appels: [], issues: [], fichiers: {}, refs: { main: "aaa111" }, panne: false, limite: 0, refuse: false, vide: false };
const gh = http.createServer((q, s) => {
  const ch = []; q.on("data", (d) => ch.push(d)); q.on("end", () => {
    const corps = ch.length ? JSON.parse(Buffer.concat(ch).toString()) : null;
    GH.appels.push({ m: q.method, u: q.url, auth: q.headers.authorization, ua: q.headers["user-agent"], corps });
    const rep = (code, j, hd = {}) => { s.writeHead(code, { "Content-Type": "application/json", "x-ratelimit-remaining": "4999", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 3600), ...hd }); s.end(JSON.stringify(j)); };
    if (GH.panne) { s.destroy(); return; }
    if (GH.limite) { GH.limite--; return rep(403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 2) }); }
    if (q.headers.authorization !== "Bearer " + CLE || GH.refuse) return rep(401, { message: "Bad credentials" });
    const u = q.url.split("?")[0];
    if (u === "/repos/moi/rapports" && q.method === "GET") return rep(200, { full_name: "moi/rapports", default_branch: "main", has_issues: true, permissions: { push: true, pull: true } });
    if (u.startsWith("/repos/autre/")) return rep(404, { message: "Not Found" });
    if (u === "/repos/moi/rapports/issues" && q.method === "GET") return rep(200, []);
    const ref = /^\/repos\/moi\/rapports\/git\/ref\/heads\/(.+)$/.exec(u);
    if (ref) return GH.vide ? rep(409, { message: "Git Repository is empty." }) : GH.refs[ref[1]] ? rep(200, { object: { sha: GH.refs[ref[1]] } }) : rep(404, { message: "Not Found" });
    if (u === "/repos/moi/rapports/git/refs" && q.method === "POST") { GH.refs[corps.ref.replace("refs/heads/", "")] = corps.sha; return rep(201, { ref: corps.ref }); }
    const ct = /^\/repos\/moi\/rapports\/contents\/(.+)$/.exec(u);
    if (ct && q.method === "PUT") { if (GH.fichiers[ct[1]]) return rep(422, { message: "sha wasn't supplied" }); GH.fichiers[ct[1]] = corps; return rep(201, { content: { path: ct[1] } }); }
    if (u === "/repos/moi/rapports/issues" && q.method === "POST") { const n = GH.issues.length + 1; GH.issues.push({ n, ...corps }); return rep(201, { number: n, html_url: "https://github.com/moi/rapports/issues/" + n }); }
    rep(404, { message: "?" });
  });
});

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7), Buffer.from([0xff, 0xd9])]);
const capture = "data:image/jpeg;base64," + JPEG.toString("base64");

(async () => {
  await new Promise((r) => gh.listen(GH_PORT, "127.0.0.1", r));
  const S = createServer({ port: PORT, webDir: path.join(__dirname, "..", "..", "web"), dataDir: path.join(T, "data"), mediaRoots: [path.join(T, "media")], retroarch: "/nonexistent", version: "test",
    githubApi: `http://127.0.0.1:${GH_PORT}` });
  await S.start(); await wait(300);
  const pair = async (name) => { await req("/api/pair/request", { body: { name } }); return (await req("/api/pair", { body: { code: S.pairing.code, name } })).json.token; };
  const tel = await pair("Téléphone");
  check(!!tel, "appairage");

  // ---- accès
  check((await req("/api/signalements")).status === 401, "sans appairage : refusé");
  check((await req("/api/signalements", { body: { phrase: "x" } })).status === 401, "envoi sans appairage : refusé");
  S.cfg.invites = [{ code: "AB12CD", until: Date.now() + 3600000 }];
  const guest = (await req("/api/pair", { body: { invite: "AB12CD", name: "Ami" } })).json;
  check(guest && guest.token, "invité relié");
  if (guest && guest.token) {
    check((await req("/api/signalements", { tok: guest.token })).status === 403, "invité : liste refusée");
    check((await req("/api/signalements", { tok: guest.token, body: { phrase: "x" } })).status === 403, "invité : envoi refusé");
    check((await req("/bugreport", { tok: guest.token, raw: true })).status === 403, "invité : rapport de bug refusé");
  } else console.log("(invitation non testée : route absente ou autre format)");

  // ---- un rapport complet
  check((await req("/api/signalements", { tok: tel, body: { phrase: "  " } })).status === 400, "sans phrase : refusé");
  const r1 = (await req("/api/signalements", { tok: tel, body: { phrase: "Le film saute à 12 min", source: "telecommande", capture,
    contexte: { version: "1.0.0+9", appareil: "Android 14", epoque: "Années 50", reglages: { anim: "normales" } }, journaux: { page: ["12:00 erreur x"], module: [] },
    module: { resume: "zone A", position: "1, 2, 3", vise: "porte" } } })).json;
  check(r1 && r1.ok && /^\d{8}-\d{6}-[0-9a-f]{6}$/.test(r1.id), "rapport rangé avec un identifiant daté");
  const l1 = (await req("/api/signalements", { tok: tel })).json;
  check(l1.ok && l1.items.length === 1 && l1.items[0].capture && l1.items[0].etat === "nouveau" && /télécommande/.test(l1.items[0].resume), "liste : état nouveau, capture, résumé");
  check(!JSON.stringify(l1).includes("journaux"), "la liste n'envoie pas les journaux");
  const d1 = (await req("/api/signalements/" + r1.id, { tok: tel })).json;
  check(d1.item.module.vise === "porte" && d1.item.journaux.serveur.length > 0 && d1.item.serveur.version, "détail : bloc du module gardé tel quel, journal du serveur ajouté");
  const im = await req(`/api/signalements/${r1.id}/capture`, { tok: tel, raw: true });
  check(im.status === 200 && im.headers["content-type"] === "image/jpeg" && im.buf.equals(JPEG), "capture rendue telle quelle");
  // une fausse image (pas du JPEG ni du WebP) : le rapport est gardé, sans image
  const r2 = (await req("/api/signalements", { tok: tel, body: { phrase: "Écran noir", capture: "data:image/jpeg;base64," + Buffer.from("<svg>").toString("base64") } })).json;
  check(r2.ok && !(await req("/api/signalements", { tok: tel })).json.items.find((e) => e.id === r2.id).capture, "image invalide : ignorée");
  // un rapport trop gros
  check((await req("/api/signalements", { tok: tel, body: { phrase: "gros", capture: "data:image/jpeg;base64," + "A".repeat(3.2 * 1024 * 1024) } })).status === 413, "corps trop gros : refusé");
  // plantage
  const r3 = (await req("/api/signalements", { tok: tel, body: { source: "plantage", plantage: "Rapport de plantage\nligne 2" } })).json;
  check(r3.ok, "rapport de plantage sans phrase : accepté");

  // ---- états, texte à copier, archive
  check((await req("/api/signalements/" + r2.id, { tok: tel, body: { etat: "corrige" } })).json.item.etat === "corrige", "état : corrigé");
  check((await req("/api/signalements/" + r2.id, { tok: tel, body: { etat: "nimporte" } })).status === 400, "état inconnu : refusé");
  const tx = (await req("/api/signalements/texte", { tok: tel, raw: true })).buf.toString();
  check(/En bref :/.test(tx) && tx.includes("Le film saute à 12 min") && tx.includes("Contexte du module") && tx.includes("vise : porte") && !tx.includes("base64"), "texte : résumé par rapport, sans image");
  const ar = await req("/api/signalements/archive", { tok: tel, raw: true });
  const tar = zlib.gunzipSync(ar.buf);
  check(ar.status === 200 && tar.includes(Buffer.from(`${r1.id}/capture.jpg`)) && tar.includes(JPEG) && tar.includes(Buffer.from("LISEZ-MOI.txt")), "archive : textes et images");
  const bug = await req("/bugreport", { tok: tel, raw: true });
  check(bug.status === 200 && zlib.gunzipSync(bug.buf).includes(Buffer.from("journal-serveur.txt")), "rapport de bug : archive du journal");
  check((await req("/api/signalements/" + r3.id, { tok: tel, body: { action: "supprimer" } })).json.ok && (await req("/api/signalements/" + r3.id, { tok: tel })).status === 404, "suppression");
  check((await req("/api/signalements/..%2f..%2fserveur", { tok: tel })).status === 404, "identifiant bizarre : rien");

  // ---- envoi automatique : réglage et clé
  check((await req("/api/signalements/github", { tok: tel, body: { depot: "pas un dépôt" } })).status === 400, "dépôt mal écrit : refusé");
  check((await req("/api/signalements/github", { tok: tel, body: { cle: "abc" } })).status === 400, "clé trop courte : refusée");
  const g1 = (await req("/api/signalements/github", { tok: tel, body: { depot: "https://github.com/moi/rapports", cle: CLE } })).json;
  check(g1.depot === "moi/rapports" && g1.aCle && !JSON.stringify(g1).includes(CLE) && g1.cle.endsWith(CLE.slice(-4)), "clé gardée, jamais renvoyée en entier");
  const gf = path.join(T, "data", "signalements", "github.json");
  check((fs.statSync(gf).mode & 0o777) === 0o600, "fichier de la clé : droits 600");
  check((await req("/api/signalements/github", { tok: guest && guest.token })).status !== 200, "invité : réglage refusé");
  // essai : rien n'est créé
  const n0 = GH.appels.length;
  const e1 = (await req("/api/signalements/github", { tok: tel, body: { action: "essai" } })).json;
  check(e1.resultat.ok && e1.resultat.depot && e1.resultat.fichiers && e1.resultat.fiches, "essai : clé et dépôt reconnus");
  check(GH.appels.slice(n0).every((a) => a.m === "GET") && GH.appels.slice(n0).every((a) => a.auth === "Bearer " + CLE && /^Rembobine\//.test(a.ua)), "essai : seulement des lectures, avec la clé");
  await req("/api/signalements/github", { tok: tel, body: { depot: "autre/depot" } });
  check(/introuvable/.test((await req("/api/signalements/github", { tok: tel, body: { action: "essai" } })).json.resultat.err), "essai : dépôt inconnu expliqué");
  await req("/api/signalements/github", { tok: tel, body: { depot: "moi/rapports" } });

  // ---- sans internet : rien ne se perd, nouvel essai plus tard
  GH.panne = true;
  await req("/api/signalements/github", { tok: tel, body: { actif: true } });
  await req("/api/signalements/github", { tok: tel, body: { action: "envoyer" } });
  let L = (await req("/api/signalements", { tok: tel })).json.items;
  const e1r = L.find((e) => e.id === r1.id);
  check(e1r.etat === "nouveau" && e1r.envoi && e1r.envoi.ok === false && e1r.envoi.prochain > Date.now() && /internet/.test(e1r.envoi.erreur), "sans internet : en attente, nouvel essai prévu");
  GH.panne = false;

  // ---- limite de l'API : on attend la fin de la période
  GH.limite = 1;
  await req("/api/signalements/github", { tok: tel, body: { action: "envoyer" } });
  const st = (await req("/api/signalements/github", { tok: tel })).json;
  check(st.pause > Date.now() && /limite/.test(st.erreur), "limite atteinte : pause jusqu'à la fin de la période");
  await wait(Math.max(0, st.pause - Date.now()) + 300);

  // ---- envoi : image dans la branche « signalements », puis la fiche
  await req("/api/signalements/github", { tok: tel, body: { action: "envoyer" } });
  L = (await req("/api/signalements", { tok: tel })).json.items;
  const ok1 = L.find((e) => e.id === r1.id);
  check(ok1.etat === "envoye" && /issues\/\d+$/.test(ok1.lien), "envoyé : état et lien de la fiche");
  check(GH.refs.signalements === "aaa111", "branche « signalements » créée depuis la principale");
  const fich = Object.keys(GH.fichiers);
  check(fich.length === 1 && fich[0] === `signalements/${r1.id}.jpg` && GH.fichiers[fich[0]].branch === "signalements" && Buffer.from(GH.fichiers[fich[0]].content, "base64").equals(JPEG), "image déposée dans la branche dédiée");
  const iss = GH.issues.find((i) => i.title === "Le film saute à 12 min");
  check(iss && iss.body.includes(`blob/signalements/signalements/${r1.id}.jpg?raw=true`) && iss.body.includes("vise : porte"), "fiche : titre = la phrase, corps = le rapport, image liée");
  check(L.find((e) => e.id === r2.id).etat === "corrige" && GH.issues.length === 1, "un rapport déjà corrigé ne part pas");
  // un nouveau rapport part tout seul (état « nouveau »)
  const r4 = (await req("/api/signalements", { tok: tel, body: { phrase: "Le son coupe" } })).json;
  for (let i = 0; i < 40 && GH.issues.length < 2; i++) await wait(200);
  check(GH.issues.length === 2 && GH.issues[1].title === "Le son coupe", "nouveau rapport : envoyé automatiquement");
  // la clé n'est jamais dans un journal ni dans un rapport
  const logs = (await req("/api/logs?n=400", { tok: tel })).json.text;
  const tout = fs.readdirSync(path.join(T, "data", "signalements")).filter((d) => d !== "github.json").map((d) => { try { return fs.readFileSync(path.join(T, "data", "signalements", d, "rapport.json"), "utf8"); } catch (_) { return fs.statSync(path.join(T, "data", "signalements", d)).isFile() ? fs.readFileSync(path.join(T, "data", "signalements", d), "utf8") : ""; } }).join("");
  check(!logs.includes(CLE) && !tout.includes(CLE) && !(await req("/api/signalements/texte", { tok: tel, raw: true })).buf.toString().includes(CLE) && !GH.issues.some((i) => i.body.includes(CLE)), "clé absente des journaux, rapports et fiches");
  // clé refusée (expirée) : l'envoi s'arrête avec un message clair
  GH.refuse = true;
  await req("/api/signalements", { tok: tel, body: { phrase: "Encore un souci" } });
  for (let i = 0; i < 30; i++) { await wait(200); if (!(await req("/api/signalements/github", { tok: tel })).json.actif) break; }
  const st2 = (await req("/api/signalements/github", { tok: tel })).json;
  check(!st2.actif && /refusée/.test(st2.erreur), "clé refusée : envoi automatique arrêté, message clair");
  GH.refuse = false;
  // effacer la clé
  const ef = (await req("/api/signalements/github", { tok: tel, body: { action: "effacer" } })).json;
  check(!ef.aCle && !ef.depot && !fs.existsSync(gf), "clé effacée");
  // dépôt vide : expliqué
  await req("/api/signalements/github", { tok: tel, body: { depot: "moi/rapports", cle: CLE, actif: true } });
  GH.vide = true; delete GH.refs.signalements;
  const r5 = (await req("/api/signalements", { tok: tel, body: { phrase: "Avec image", capture } })).json;
  for (let i = 0; i < 30; i++) { await wait(200); const e = (await req("/api/signalements", { tok: tel })).json.items.find((x) => x.id === r5.id); if (e.envoi) break; }
  const e5 = (await req("/api/signalements", { tok: tel })).json.items.find((x) => x.id === r5.id);
  check(e5.etat === "nouveau" && /vide/.test(e5.envoi.erreur), "dépôt vide : expliqué, gardé pour plus tard");
  GH.vide = false;

  // ---- place bornée : 300 rapports au plus
  const SG = S.signalements;
  for (let i = 0; i < 305; i++) SG.creer({ phrase: "n" + i });
  check((await req("/api/signalements", { tok: tel })).json.items.length === 300, "300 rapports au plus (les plus anciens partent)");

  await S.stop(); gh.close();
  fs.rmSync(T, { recursive: true, force: true });
  console.log(`${ko ? "ÉCHEC" : "OK"} : ${ok} vérifications réussies, ${ko} échecs (signalements)`);
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
