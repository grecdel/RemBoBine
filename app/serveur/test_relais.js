// Test du relais des signalements (outils/relais-signalements/worker.js) : node app/serveur/test_relais.js
// Aucun appel réel : ni à Cloudflare, ni à GitHub (faux GitHub en mémoire, faux espace KV).
//  1. le relais seul : CORS, en-tête de l'appli, tailles, champs, nettoyage (jetons, e-mails, chemins, adresses),
//     capture rangée sur la branche « signalements » et liée dans la fiche, limites par adresse et par jour,
//     doublon après une coupure, réponses sans détail interne ;
//  2. le serveur de la maison → relais (faux relais local qui fait tourner le vrai code du Worker) : seulement avec
//     l'accord de l'appareil, file d'attente sans réseau, clé GitHub personnelle prioritaire ;
//  3. le bloc NETTOYAGE identique dans la page, le serveur et le relais ; la fabrication passe RBB_RELAIS_URL.
"use strict";
process.env.REMBOBINE_FICHES = "0";
const fs = require("fs"), path = require("path"), os = require("os"), http = require("http");
const { pathToFileURL } = require("url");
const R = path.join(__dirname, "..", "..");
let ok = 0, ko = 0;
const check = (cond, what) => { if (cond) ok++; else { ko++; console.log("ÉCHEC :", what); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- faux GitHub (une fonction fetch) ----------
function fauxGitHub() {
  const G = { appels: [], issues: [], fichiers: {}, refs: { main: "aaa111" }, panne: 0, occupe: false };
  G.fetch = async (url, init) => {
    const u = new URL(url), m = (init && init.method) || "GET", corps = init && init.body ? JSON.parse(init.body) : null;
    G.appels.push({ m, p: u.pathname, auth: init.headers.Authorization, corps });
    const rep = (code, j) => new Response(JSON.stringify(j), { status: code, headers: { "Content-Type": "application/json" } });
    if (u.host !== "api.github.com") return rep(599, {});
    if (G.panne) { G.panne--; return rep(500, { message: "Internal secret detail moi/rapports-prives" }); }
    if (G.occupe) return rep(403, { message: "rate limit" });
    const p = u.pathname;
    if (p === "/repos/moi/rapports-prives" && m === "GET") return rep(200, { default_branch: "main", has_issues: true });
    const ref = /^\/repos\/moi\/rapports-prives\/git\/ref\/heads\/(.+)$/.exec(p);
    if (ref) return G.refs[ref[1]] ? rep(200, { object: { sha: G.refs[ref[1]] } }) : rep(404, { message: "Not Found" });
    if (p === "/repos/moi/rapports-prives/git/refs" && m === "POST") { G.refs[corps.ref.replace("refs/heads/", "")] = corps.sha; return rep(201, {}); }
    const ct = /^\/repos\/moi\/rapports-prives\/contents\/(.+)$/.exec(p);
    if (ct && m === "PUT") { G.fichiers[ct[1]] = corps; return rep(201, {}); }
    if (p === "/repos/moi/rapports-prives/issues" && m === "POST") { const n = G.issues.length + 1; G.issues.push({ n, ...corps }); return rep(201, { number: n, html_url: "https://github.com/moi/rapports-prives/issues/" + n }); }
    return rep(404, { message: "?" });
  };
  return G;
}
function fauxKV() { const m = new Map(); return { m, get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, String(v)); } }; }

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7), Buffer.from([0xff, 0xd9])]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 1)]);
const JETON = "github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123456789";

(async () => {
  const W = await import(pathToFileURL(path.join(R, "outils", "relais-signalements", "worker.js")).href);
  const ENV = (plus) => ({ GITHUB_TOKEN: "jeton-de-test-du-relais-0123456789", DEPOT: "moi/rapports-prives", ...plus });
  let ipN = 0;
  const demande = (corps, o = {}) => {
    const h = { "X-Rembobine-Version": "1.0.0+42", "Content-Type": "application/json", "CF-Connecting-IP": o.ip || "203.0.113." + (++ipN % 250), ...(o.h || {}) };
    for (const k of Object.keys(h)) if (h[k] === null) delete h[k];
    return new Request("https://relais.exemple.workers.dev" + (o.chemin || "/signalement"), { method: o.methode || "POST", headers: h, body: o.methode === "GET" || o.methode === "OPTIONS" ? undefined : typeof corps === "string" ? corps : JSON.stringify(corps) });
  };
  const jsonDe = async (res) => { try { return await res.clone().json(); } catch (_) { return null; } };

  // ================= 1. le relais seul =================
  let G = fauxGitHub();
  let r = await W.traiter(new Request("https://relais.exemple.workers.dev/"), ENV(), G.fetch);
  check(r.status === 200 && /en marche/.test(await r.text()), "GET / : le relais répond (pour vérifier dans un navigateur)");
  r = await W.traiter(demande(null, { methode: "OPTIONS", h: { Origin: "null", "Access-Control-Request-Method": "POST" } }), ENV(), G.fetch);
  check(r.status === 204 && r.headers.get("Access-Control-Allow-Origin") === "null" && /X-Rembobine-Version/.test(r.headers.get("Access-Control-Allow-Headers")), "CORS : la page de l'appli (origine « null ») est permise");
  r = await W.traiter(demande(null, { methode: "OPTIONS", h: { Origin: "https://site-pirate.example" } }), ENV(), G.fetch);
  check(!r.headers.get("Access-Control-Allow-Origin"), "CORS : un autre site n'est pas permis");
  r = await W.traiter(demande({ phrase: "x" }, { h: { Origin: "https://site-pirate.example" } }), ENV(), G.fetch);
  check(r.status === 403 && G.appels.length === 0, "envoi depuis un autre site : refusé, rien à GitHub");
  r = await W.traiter(demande({ phrase: "x" }, { h: { "X-Rembobine-Version": null } }), ENV(), G.fetch);
  check(r.status === 400, "sans en-tête X-Rembobine-Version : refusé");
  r = await W.traiter(demande("phrase=x", { h: { "Content-Type": "text/plain" } }), ENV(), G.fetch);
  check(r.status === 415, "pas du JSON : refusé");
  r = await W.traiter(demande({ phrase: "x" }, { methode: "GET" }), ENV(), G.fetch);
  check(r.status === 405, "GET /signalement : refusé");
  r = await W.traiter(demande({ phrase: "x" }, { chemin: "/autre" }), ENV(), G.fetch);
  check(r.status === 404, "autre adresse : 404");
  r = await W.traiter(demande({ phrase: "x", capture: "data:image/jpeg;base64," + "A".repeat(1700 * 1024) }), ENV(), G.fetch);
  check(r.status === 413 && G.appels.length === 0, "corps trop gros : refusé");
  r = await W.traiter(demande("{pas du json"), ENV(), G.fetch);
  check(r.status === 400, "JSON cassé : refusé");
  r = await W.traiter(demande({ phrase: "   " }), ENV(), G.fetch);
  check(r.status === 400, "sans phrase ni plantage : refusé");
  r = await W.traiter(demande({ phrase: "x" }), { DEPOT: "moi/rapports-prives" }, G.fetch);
  check(r.status === 503 && !JSON.stringify(await jsonDe(r)).includes("GITHUB"), "relais pas réglé : 503, sans détail");
  check(G.appels.length === 0, "aucun appel à GitHub pour une demande refusée");

  // un vrai signalement, avec des choses personnelles à retirer
  const sale = {
    id: "k3x9a-abcdef12", phrase: "Le film saute, mon e-mail est jean.dupont@exemple.fr", source: "telecommande",
    contexte: { appareil: "appli Android", version: "1.0.0+42", epoque: "Années 50", profil: "Léa", serveur: "relié (Maison de Jean)", navigateur: "Mozilla/5.0",
      reglages: { anim: "normales", nomMaison: "Chez Jean", serveurUrl: "http://192.168.1.5:8080", decoPays: "France" }, cleSecrete: "zzz" },
    journaux: { page: ["12:00 erreur fetch https://x/api/lien?lk=abcdef123456&f=1", "12:01 " + JETON, "chemin /home/jean/Films/vacances.mkv", "public 81.2.69.160 privé 192.168.1.20", "Authorization: Bearer abcdefghijklmnop1234"],
      module: ["password=hunter2hunter2"], serveur: ["C:\\Users\\Jean\\AppData\\Roaming\\rembobine"] },
    plantage: "trace\n-----BEGIN PRIVATE KEY-----\nMIIEv\n-----END PRIVATE KEY-----\nfin",
    capture: "data:image/jpeg;base64," + JPEG.toString("base64"), champInconnu: "ignoré"
  };
  const KV = fauxKV();
  r = await W.traiter(demande(sale), ENV({ LIMITES: KV }), G.fetch);
  const j1 = await jsonDe(r);
  check(r.status === 201 && j1.ok && j1.ref === "#1", "signalement accepté : référence de la fiche");
  check(!JSON.stringify(j1).includes("moi/rapports-prives") && !JSON.stringify(j1).includes("github.com"), "réponse sans nom de dépôt ni adresse interne");
  const fiche = G.issues[0] || {};
  check(G.refs.signalements === "aaa111", "branche « signalements » créée depuis la branche principale");
  const img = Object.keys(G.fichiers)[0] || "";
  check(img === "signalements/k3x9a-abcdef12.jpg" && G.fichiers[img].branch === "signalements" && Buffer.from(G.fichiers[img].content, "base64").equals(JPEG), "capture déposée telle quelle sur la branche « signalements »");
  check(fiche.body && fiche.body.includes(`https://github.com/moi/rapports-prives/blob/signalements/${img}?raw=true`), "capture liée dans la fiche");
  check(G.appels.every((a) => a.auth === "Bearer jeton-de-test-du-relais-0123456789"), "le jeton du relais sert seulement vers GitHub");
  const B = (fiche.title || "") + "\n" + (fiche.body || "");
  check(!B.includes("jean.dupont") && B.includes("[e-mail retiré]"), "e-mail retiré (phrase comprise)");
  check(!B.includes(JETON) && !B.includes("abcdef123456") && !B.includes("hunter2") && !B.includes("abcdefghijklmnop1234"), "jetons, paramètres secrets et mots de passe retirés");
  check(!B.includes("MIIEv") && B.includes("[clé privée retirée]"), "clé privée retirée du rapport de plantage");
  check(!/\/home\/jean|Users\\Jean/.test(B) && B.includes("/home/…/Films"), "nom d'utilisateur retiré des chemins");
  check(!B.includes("81.2.69.160") && B.includes("81.2.x.x") && B.includes("192.168.1.20"), "adresse publique masquée, adresse de la maison gardée");
  check(!B.includes("Léa") && !B.includes("Chez Jean") && !B.includes("cleSecrete") && !B.includes("serveurUrl") && !B.includes("Maison de Jean") && B.includes("decoPays") && B.includes("Années 50"), "contexte : profil, noms, adresses et champs inconnus retirés ; réglages simples gardés");
  check(!B.includes("champInconnu") && B.includes("version 1.0.0+42"), "champs inconnus ignorés, version de l'appli notée");
  check(![...KV.m.keys()].some((k) => k.includes("203.0.113")) && ![...KV.m.values()].some((v) => v.includes("203.0.113")), "l'adresse IP n'est jamais gardée (seulement une empreinte)");

  // même signalement renvoyé (l'appli a réessayé après une coupure) : rien de créé en double
  const n0 = G.issues.length;
  r = await W.traiter(demande(sale), ENV({ LIMITES: KV }), G.fetch);
  check(r.status === 200 && (await jsonDe(r)).ref === "#1" && G.issues.length === n0, "doublon reconnu : même référence, pas de deuxième fiche");

  // image refusée (PNG) : fiche créée sans image ; image trop grosse : idem
  G = fauxGitHub();
  r = await W.traiter(demande({ phrase: "Image PNG", capture: "data:image/png;base64," + PNG.toString("base64") }), ENV(), G.fetch);
  check(r.status === 201 && !Object.keys(G.fichiers).length && /refusée par le relais/.test(G.issues[0].body), "image PNG : refusée, fiche quand même");
  r = await W.traiter(demande({ phrase: "Image JPEG piégée", capture: "data:image/jpeg;base64," + PNG.toString("base64") }), ENV(), G.fetch);
  check(r.status === 201 && !Object.keys(G.fichiers).length, "fausse image JPEG : refusée");

  // panne de GitHub : réponse neutre, à refaire plus tard
  G = fauxGitHub(); G.panne = 9;
  r = await W.traiter(demande({ phrase: "panne" }), ENV(), G.fetch);
  const jp = await jsonDe(r);
  check(r.status === 502 && Number(r.headers.get("Retry-After")) > 0 && !JSON.stringify(jp).includes("secret") && !JSON.stringify(jp).includes("rapports"), "panne de GitHub : 502 sans détail, « réessaie plus tard »");
  G = fauxGitHub(); G.occupe = true;
  r = await W.traiter(demande({ phrase: "occupé" }), ENV(), G.fetch);
  check(r.status === 503 && Number(r.headers.get("Retry-After")) > 0, "GitHub limite : 503 avec délai");

  // limites : par adresse (6 par heure) puis pour tout le monde (MAX_JOUR)
  G = fauxGitHub(); const KV2 = fauxKV();
  const codes = [];
  for (let i = 0; i < 8; i++) codes.push((await W.traiter(demande({ phrase: "flot " + i }, { ip: "198.51.100.7" }), ENV({ LIMITES: KV2 }), G.fetch)).status);
  check(codes.slice(0, 6).every((c) => c === 201) && codes[6] === 429 && codes[7] === 429 && G.issues.length === 6, "même adresse : 6 par heure, puis 429");
  W._oublier(); const KV3 = fauxKV(); G = fauxGitHub(); const c2 = [];
  for (let i = 0; i < 4; i++) c2.push((await W.traiter(demande({ phrase: "jour " + i }, { ip: "198.51.100." + (20 + i) }), ENV({ LIMITES: KV3, MAX_JOUR: "3" }), G.fetch)).status);
  check(c2.join() === "201,201,201,429", "limite du jour pour tout le monde (MAX_JOUR)");
  check([...KV3.m.keys()].length <= 8, "peu d'écritures dans l'espace KV (plan gratuit : 1 000 par jour)");

  W._oublier();
  // ================= 2. serveur de la maison → relais =================
  const lan = Object.values(os.networkInterfaces()).flat().find((a) => a && a.family === "IPv4" && !a.internal);
  if (!lan) { console.log("PAS D'ADRESSE RÉSEAU : partie serveur non testée"); ko++; }
  else {
    const { createServer } = require("./serveur");
    const T = fs.mkdtempSync(path.join(os.tmpdir(), "rbb-relais-"));
    fs.mkdirSync(path.join(T, "media"), { recursive: true });
    const PORT = 21000 + Math.floor(Math.random() * 900), RP = PORT + 1000;
    // le faux relais : un petit serveur local qui fait tourner le VRAI code du Worker, avec un faux GitHub
    const GR = fauxGitHub(), RL = { recus: [], panne: false, kv: fauxKV() };
    const relais = http.createServer((q, s) => {
      const ch = []; q.on("data", (d) => ch.push(d)); q.on("end", async () => {
        if (RL.panne) { s.destroy(); return; }
        const h = new Headers(); for (const [k, v] of Object.entries(q.headers)) h.set(k, String(v));
        RL.recus.push({ p: q.url, h: Object.fromEntries(h), corps: Buffer.concat(ch).toString() });
        const res = await W.traiter(new Request("http://127.0.0.1:" + RP + q.url, { method: q.method, headers: h, body: ch.length ? Buffer.concat(ch) : undefined }), ENV({ LIMITES: RL.kv, MAX_HEURE_IP: "50" }), GR.fetch);
        s.writeHead(res.status, Object.fromEntries(res.headers)); s.end(Buffer.from(await res.arrayBuffer()));
      });
    });
    await new Promise((ok2) => relais.listen(RP, "127.0.0.1", ok2));
    const S = createServer({ port: PORT, webDir: path.join(R, "web"), dataDir: path.join(T, "data"), mediaRoots: [path.join(T, "media")], retroarch: "/nonexistent", version: "test",
      relais: "http://127.0.0.1:" + RP, githubApi: "http://127.0.0.1:9" });
    await S.start(); await wait(300);
    const req = (p, { body, tok } = {}) => new Promise((resolve, reject) => {
      const h = {}; if (tok) h.Authorization = "Bearer " + tok; if (body !== undefined) h["Content-Type"] = "application/json";
      const x = http.request({ host: lan.address, port: PORT, path: p, method: body !== undefined ? "POST" : "GET", headers: h }, (res) => {
        const c = []; res.on("data", (d) => c.push(d)); res.on("end", () => { let json = null; try { json = JSON.parse(Buffer.concat(c)); } catch (_) {} resolve({ status: res.statusCode, json }); });
      });
      x.on("error", reject); if (body !== undefined) x.write(JSON.stringify(body)); x.end();
    });
    await req("/api/pair/request", { body: { name: "Tel" } });
    const tel = (await req("/api/pair", { body: { code: S.pairing.code, name: "Tel" } })).json.token;
    const item = async (id) => (await req("/api/signalements", { tok: tel })).json.items.find((e) => e.id === id);
    const attendre = async (id, f) => { for (let i = 0; i < 40; i++) { const e = await item(id); if (f(e)) return e; await wait(150); } return item(id); };

    const g0 = (await req("/api/signalements/github", { tok: tel })).json;
    check(g0.relais === true && !JSON.stringify(g0).includes("127.0.0.1:" + RP), "le serveur annonce le relais, sans donner son adresse");
    // sans accord : rien ne part
    const a = (await req("/api/signalements", { tok: tel, body: { phrase: "Sans accord", envoiDev: false, contexte: { profil: "Léa" } } })).json;
    await wait(2600);
    check(RL.recus.length === 0 && (await item(a.id)).etat === "nouveau", "sans l'accord de l'appareil : rien n'est envoyé aux développeurs");
    // avec accord : part au relais, nettoyé
    const b = (await req("/api/signalements", { tok: tel, body: { phrase: "Avec accord, écrire à moi@exemple.fr", envoiDev: true, capture: "data:image/jpeg;base64," + JPEG.toString("base64"),
      contexte: { profil: "Léa", epoque: "Gothique", reglages: { nomMaison: "Chez Jean", anim: "normales" } }, journaux: { page: ["/home/jean/x " + JETON] } } })).json;
    const eb = await attendre(b.id, (e) => e && e.etat === "envoye");
    check(eb.etat === "envoye" && eb.envoi.par === "relais" && eb.envoi.ref === "#1" && !eb.lien, "avec accord : envoyé par le relais (fiche n° 1), état « envoyé »");
    const recu = RL.recus[RL.recus.length - 1] || { corps: "", h: {} };
    check(/^1\.0\.0|^test/.test(recu.h["x-rembobine-version"] || "") && recu.p === "/signalement", "le serveur envoie l'en-tête de l'appli");
    check(!recu.corps.includes("moi@exemple.fr") && !recu.corps.includes(JETON) && !recu.corps.includes("Léa") && !recu.corps.includes("Chez Jean") && !recu.corps.includes("/home/jean"), "nettoyé dès le serveur de la maison (avant même le relais)");
    check(Object.keys(GR.fichiers).length === 1 && GR.issues.length === 1 && GR.issues[0].body.includes("Gothique"), "capture et fiche arrivées dans le (faux) dépôt des développeurs");
    // pas de réseau : gardé, repart plus tard
    RL.panne = true;
    const c = (await req("/api/signalements", { tok: tel, body: { phrase: "Sans réseau", envoiDev: true } })).json;
    const ec = await attendre(c.id, (e) => e && e.envoi);
    check(ec.etat === "nouveau" && ec.envoi.ok === false && /internet|injoignable/.test(ec.envoi.erreur), "sans réseau : gardé sur le serveur, à refaire");
    RL.panne = false;
    await req("/api/signalements/github", { tok: tel, body: { action: "envoyer" } });
    check((await attendre(c.id, (e) => e && e.etat === "envoye")).etat === "envoye", "le réseau revient : il part");
    // l'appareil change d'avis : ses signalements « nouveau » suivent
    const d = (await req("/api/signalements", { tok: tel, body: { phrase: "Changement d'avis", envoiDev: false } })).json;
    const gd = (await req("/api/signalements/github", { tok: tel, body: { envoiDev: true, ids: [d.id] } })).json;
    check(gd.relais && (await attendre(d.id, (e) => e && e.etat === "envoye")).etat === "envoye", "accord donné après coup : le signalement de cet appareil part");
    check((await item(a.id)).etat === "nouveau", "… mais pas ceux pour lesquels on n'a rien dit");
    // clé GitHub personnelle active : elle passe avant le relais (faux GitHub injoignable ici : on vérifie juste que le relais n'est pas appelé)
    await req("/api/signalements/github", { tok: tel, body: { depot: "moi/perso", cle: JETON, actif: true } });
    const n1 = RL.recus.length;
    const e2 = (await req("/api/signalements", { tok: tel, body: { phrase: "Clé perso", envoiDev: true } })).json;
    await attendre(e2.id, (e) => e && e.envoi);
    check(RL.recus.length === n1 && (await item(e2.id)).etat === "nouveau", "clé GitHub personnelle active : le relais n'est pas utilisé (pas de doublon)");
    check(GR.issues.length === 3, "3 fiches en tout chez les développeurs");
    await S.stop(); relais.close();
    // sans relais (fabrication sans RBB_RELAIS_URL) : comme avant
    const S2 = createServer({ port: PORT + 1, webDir: path.join(R, "web"), dataDir: path.join(T, "data2"), mediaRoots: [path.join(T, "media")], retroarch: "/nonexistent", version: "test" });
    await S2.start(); await wait(200);
    check(S2.signalements.github.etat().relais === false, "sans adresse de relais : pas d'envoi aux développeurs (comme avant)");
    await S2.stop();
    fs.rmSync(T, { recursive: true, force: true });
  }

  // ================= 3. les mêmes règles partout ; la fabrication =================
  const blocDe = (f) => { const s = fs.readFileSync(path.join(R, f), "utf8"); const i = s.indexOf("/*<NETTOYAGE>*/"), j = s.indexOf("/*</NETTOYAGE>*/"); return i < 0 || j < 0 ? null : s.slice(i, j).split("\n").map((l) => l.trim()).join("\n"); };
  const bw = blocDe("outils/relais-signalements/worker.js");
  check(bw && bw === blocDe("app/serveur/signalements.js") && bw === blocDe("web/index.html"), "bloc NETTOYAGE identique dans le relais, le serveur et la page");
  const sg = require("./signalements");
  check(sg.nettoyer("x " + JETON + " a@b.fr /home/zoe/f") === W.nettoyer("x " + JETON + " a@b.fr /home/zoe/f") && !sg.nettoyer(JETON).includes("github_pat_11"), "nettoyage du serveur = nettoyage du relais");
  const wr = fs.readFileSync(path.join(R, "outils/relais-signalements/worker.js"), "utf8") + fs.readFileSync(path.join(R, "outils/relais-signalements/wrangler.toml"), "utf8");
  check(!/account_id\s*=|github_pat_[A-Za-z0-9]|ghp_[A-Za-z0-9]{10}/.test(wr), "relais : aucun identifiant de compte ni clé dans ses fichiers");
  const yml = fs.readFileSync(path.join(R, ".github/workflows/build.yml"), "utf8");
  check((yml.match(/RBB_RELAIS_URL: \$\{\{ vars\.RBB_RELAIS_URL \}\}/g) || []).length === 2 && !/secrets\.RBB_RELAIS/.test(yml), "fabrication : RBB_RELAIS_URL (variable, pas un secret) donnée au bureau et à Android");
  check(/"relais":"%s"/.test(fs.readFileSync(path.join(R, "ci/build_desktop.sh"), "utf8")) && /"relais": relais/.test(fs.readFileSync(path.join(R, "ci/prepare_android.py"), "utf8")), "build.json (bureau) et rbb_build.json (Android) : champ « relais »");
  const J = fs.readFileSync(path.join(R, "android/src/fr/rembobine/app/RembobineActivity.java"), "utf8");
  check(/public void relaisEnvoyer\(String k/.test(J) && /optString\("relais"/.test(J) && /X-Rembobine-Version/.test(J) && /if \(!ok\(k\) \|\| u\.isEmpty\(\)/.test(J), "Android : envoi au relais par l'appli, adresse lue dans rbb_build.json seulement, clé du pont vérifiée");

  console.log(`${ko ? "ÉCHEC" : "OK"} : ${ok} vérifications réussies, ${ko} échecs (relais des signalements)`);
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
