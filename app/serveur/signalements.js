// Rembobine — « Signaler un problème » : les rapports de la maison, rangés sur le serveur.
//   POST /api/signalements                 → un nouveau rapport { phrase, source, contexte, journaux, module, plantage, capture }
//   GET  /api/signalements                 → la liste (sans les images)
//   GET  /api/signalements/texte           → tout le texte, prêt à coller dans une conversation (sans images)
//   GET  /api/signalements/archive         → archive .tar.gz (textes + images)
//   GET  /api/signalements/<id>            → un rapport complet ; …/<id>/capture → son image
//   POST /api/signalements/<id>            → { etat: "nouveau"|"envoye"|"corrige" } ou { action: "supprimer" }
//   GET/POST /api/signalements/github      → envoi automatique (dépôt + clé de l'utilisateur, « essai », « effacer », « envoyer »)
// Envoi aux développeurs (relais) : si la fabrication a donné l'adresse du relais (build.json, champ « relais ») et que
// l'appareil a dit oui (champ « envoiDev » du rapport, demandé une fois sur chaque appareil), le rapport, nettoyé
// (voir NETTOYAGE), part au relais ; sans internet il attend et repart plus tard. Une clé GitHub de l'utilisateur
// réglée et active passe avant le relais (pas de doublon).
//   GET  /bugreport                        → archive du journal du serveur (bouton « Télécharger un rapport de bug »)
// Appareils reliés seulement (jamais les invités). La clé GitHub n'est JAMAIS renvoyée en entier, ni écrite dans un
// journal ou un rapport ; elle est gardée dans un fichier lisible par ce seul utilisateur (droits 600).
// Le bloc « module » d'un rapport est rangé tel quel (contenu opaque pour ce fichier).
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const zlib = require("zlib");
const crypto = require("crypto");

const MAX_RAPPORTS = 300;                 // au-delà : les plus anciens (corrigés d'abord) partent
const MAX_OCTETS = 60 * 1024 * 1024;      // place prise par tous les rapports (images comprises)
const MAX_CAPTURE = 1500 * 1024;          // une image (JPEG ou WebP déjà réduite par l'appareil)
const MAX_CORPS = 3 * 1024 * 1024;        // une demande (image en base64 comprise)
const ETATS = ["nouveau", "envoye", "corrige"];
const BRANCHE = "signalements";           // branche du dépôt où partent les images

// ---------- petits outils ----------
const txt = (v, n) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/\u0000/g, "").slice(0, n);
function lignes(a, nMax, lMax) {
  if (typeof a === "string") a = a.split(/\r?\n/);
  if (!Array.isArray(a)) return [];
  return a.slice(-nMax).map((l) => txt(l, lMax));
}
// un petit objet « clé → valeur » (contexte, bloc du module) : textes courts, profondeur limitée
function propre(o, prof = 0) {
  if (o == null) return null;
  if (typeof o === "number" || typeof o === "boolean") return o;
  if (typeof o === "string") return txt(o, 2000);
  if (prof > 3) return txt(JSON.stringify(o), 2000);
  if (Array.isArray(o)) return o.slice(0, 60).map((x) => propre(x, prof + 1));
  if (typeof o === "object") { const r = {}; for (const k of Object.keys(o).slice(0, 80)) r[txt(k, 60)] = propre(o[k], prof + 1); return r; }
  return null;
}
function lireCorps(req, limite) {
  return new Promise((resolve) => {
    const ch = []; let n = 0, fini = false;
    // trop gros : on lit jusqu'au bout sans rien garder (réponse « trop gros » propre), coupé net au-delà de 5 fois la limite
    req.on("data", (d) => { if (fini) return; n += d.length; if (n > limite * 5) { fini = true; resolve(null); req.destroy(); } else if (n <= limite) ch.push(d); else ch.length = 0; });
    req.on("end", () => { if (fini) return; fini = true; if (n > limite) return resolve(null); try { const t = Buffer.concat(ch).toString("utf8"); resolve(t ? JSON.parse(t) : {}); } catch (_) { resolve(null); } });
    req.on("error", () => { if (!fini) { fini = true; resolve(null); } });
  });
}
// image envoyée en « data: » : seulement du JPEG ou du WebP, pas trop grosse
function image(dataUrl) {
  const m = /^data:image\/(jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dataUrl || ""));
  if (!m) return null;
  const b = Buffer.from(m[2], "base64");
  if (!b.length || b.length > MAX_CAPTURE) return null;
  if (b[0] === 0xff && b[1] === 0xd8) return { b, ext: "jpg", mime: "image/jpeg" };
  if (b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP") return { b, ext: "webp", mime: "image/webp" };
  return null;
}
// archive .tar (format ustar) en mémoire, puis gzip
function tarGz(fichiers) {
  const blocs = [];
  for (const f of fichiers) {
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data), "utf8");
    const h = Buffer.alloc(512);
    h.write(f.name.slice(0, 99), 0, "utf8");
    h.write("0000644\0", 100); h.write("0000000\0", 108); h.write("0000000\0", 116);
    h.write(data.length.toString(8).padStart(11, "0") + "\0", 124);
    h.write(Math.floor((f.t || Date.now()) / 1000).toString(8).padStart(11, "0") + "\0", 136);
    h.write("        ", 148); h.write("0", 156); h.write("ustar\0", 257); h.write("00", 263);
    let s = 0; for (const x of h) s += x;
    h.write(s.toString(8).padStart(6, "0") + "\0 ", 148);
    blocs.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  blocs.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(blocs));
}
const dateFr = (t) => { try { return new Date(t).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }); } catch (_) { return new Date(t).toISOString(); } };
/*<NETTOYAGE>*/
// Ce qui ne doit jamais partir d'un signalement : clés, jetons, mots de passe, e-mails, noms d'utilisateur dans les
// chemins, adresses publiques. (Même bloc dans web/index.html, app/serveur/signalements.js et le relais :
// app/serveur/test_relais.js vérifie qu'ils sont identiques.)
const NET_CLES = /nom|name|anniv|mail|pin|pass|tok|key|secret|cle|addr|url|user|path|dir|folder|chemin|card|roms|ip/i;
const NET_MOTIFS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[clé privée retirée]"],
  [/\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{8,}/g, "[jeton retiré]"],
  [/\b(?:sk|pk|rk)[-_](?:live|test|ant|proj)?[-_]?[A-Za-z0-9_-]{16,}/g, "[clé retirée]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[clé retirée]"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, "[jeton retiré]"],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[jeton retiré]"],
  [/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+\/=-]{8,}/gi, "$1 [retiré]"],
  [/([?&;](?:tok|lk|token|access_token|key|api_key|apikey|cle|code|pin|pass|password|mdp|sig|signature|secret|auth)=)[^&\s"'<>]+/gi, "$1[retiré]"],
  [/((?:password|passwd|mot de passe|mdp|secret|token|jeton|api[_-]?key)\s*[:=]\s*)["']?[^\s"',;]{4,}/gi, "$1[retiré]"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[e-mail retiré]"],
  [/(\/(?:home|Users|var\/home)\/)[^\/\s"'<>]+/g, "$1…"],
  [/([A-Za-z]:\\(?:Users|Documents and Settings)\\)[^\\\s"'<>]+/gi, "$1…"],
  [/\b[0-9a-fA-F]{32,}\b/g, "[empreinte retirée]"]
];
function netIp(m, a, b, c) {
  a = +a; b = +b;
  const privee = a === 10 || a === 127 || a === 0 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  return privee || a > 255 || b > 255 || +c > 255 ? m : a + "." + b + ".x.x";
}
function nettoyer(s) {
  let x = String(s == null ? "" : s);
  for (const [re, par] of NET_MOTIFS) x = x.replace(re, par);
  return x.replace(/\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g, netIp);
}
// un petit objet « clé → valeur » : clés personnelles retirées, textes nettoyés et tronqués, profondeur limitée
function nettoyerObjet(o, prof) {
  prof = prof || 0;
  if (o == null) return null;
  if (typeof o === "number") return Number.isFinite(o) ? o : null;
  if (typeof o === "boolean") return o;
  if (typeof o === "string") return nettoyer(o.slice(0, 2000));
  if (prof > 3) return null;
  if (Array.isArray(o)) return o.slice(0, 60).map((v) => nettoyerObjet(v, prof + 1));
  if (typeof o === "object") {
    const r = {};
    for (const k of Object.keys(o).slice(0, 80)) if (!NET_CLES.test(k)) r[nettoyer(k.slice(0, 60))] = nettoyerObjet(o[k], prof + 1);
    return r;
  }
  return null;
}
/*</NETTOYAGE>*/

const SOURCES = { page: "la page", telecommande: "la télécommande", module: "le module", plantage: "rapport de plantage" };

// ---------- le texte d'un rapport (copier, archive, fiche GitHub) ----------
function valeur(v) { return v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); }
function bloc(titre, obj) {
  if (!obj || typeof obj !== "object" || !Object.keys(obj).length) return [];
  return ["", titre + " :", ...Object.entries(obj).map(([k, v]) => `- ${k} : ${valeur(v)}`)];
}
function resume(r) {
  const c = r.contexte || {}, sv = r.serveur || {};
  const bouts = [SOURCES[r.source] || r.source, sv.version ? "version " + sv.version : "", c.appareil || c.plateforme || "", c.epoque ? "époque " + c.epoque : c.theme ? "thème " + c.theme : ""];
  const m = r.module && typeof r.module === "object" ? r.module : null;
  if (m && m.resume) bouts.push(String(m.resume));
  return bouts.filter(Boolean).join(" · ");
}
function texte(r, o = {}) {
  const L = [`${o.titre || "Signalement"} ${r.id} — ${dateFr(r.t)} — ${r.etat}${r.lien ? " — " + r.lien : ""}`, `Ce qui ne va pas : ${r.phrase || "(pas de phrase)"}`, `Résumé : ${resume(r)}`];
  if (r.capture) L.push(`Capture : ${o.capture || "oui (dans l'archive téléchargée)"}`);
  L.push(...bloc("Appareil et réglages", r.contexte), ...bloc("Serveur de la maison", r.serveur), ...bloc("Contexte du module", r.module));
  const J = r.journaux || {}, nj = o.court ? 25 : 60;
  for (const [k, nom] of [["page", "Journal de la page"], ["serveur", "Journal du serveur"], ["module", "Journal du module"]]) {
    const l = (J[k] || []).slice(-nj); if (l.length) L.push("", `${nom} (${l.length} dernières lignes) :`, ...l.map((x) => "  " + x));
  }
  if (r.plantage) L.push("", "Rapport de plantage (fin) :", ...String(r.plantage).split(/\r?\n/).slice(o.court ? -40 : -120).map((x) => "  " + x));
  return L.join("\n");
}

function createSignalements(o) {
  // o : { dataDir, version(), build(), log(level, msg), journal(n) → lignes du serveur, emit(ev), fetch, githubApi, now }
  const dir = path.join(o.dataDir, "signalements");
  const ghFile = path.join(dir, "github.json");
  const idxFile = path.join(dir, "index.json");
  const now = () => (o.now ? o.now() : Date.now());
  const log = (lv, m) => { try { o.log && o.log(lv, m); } catch (_) {} };
  fs.mkdirSync(dir, { recursive: true });

  // ---- index : la liste des rapports (sans images ni journaux), relue au démarrage
  let index = [];
  try { const j = JSON.parse(fs.readFileSync(idxFile, "utf8")); if (Array.isArray(j)) index = j; } catch (_) {}
  index = index.filter((e) => e && /^[\w-]{6,40}$/.test(e.id) && fs.existsSync(path.join(dir, e.id, "rapport.json")));
  const saveIdx = () => { try { fs.writeFileSync(idxFile + ".tmp", JSON.stringify(index)); fs.renameSync(idxFile + ".tmp", idxFile); } catch (_) {} };
  const lire = (id) => { if (!/^[\w-]{6,40}$/.test(id)) return null; try { return JSON.parse(fs.readFileSync(path.join(dir, id, "rapport.json"), "utf8")); } catch (_) { return null; } };
  const ecrire = (r) => { const d = path.join(dir, r.id); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, "rapport.json.tmp"), JSON.stringify(r)); fs.renameSync(path.join(d, "rapport.json.tmp"), path.join(d, "rapport.json")); };
  const entree = (r) => ({ id: r.id, t: r.t, phrase: r.phrase, source: r.source, etat: r.etat, lien: r.lien || "", capture: !!r.capture, resume: resume(r), envoi: r.envoi || null, taille: r.taille || 0, dev: !!r.dev });
  const majIdx = (r) => { const i = index.findIndex((e) => e.id === r.id); if (i >= 0) index[i] = entree(r); else index.push(entree(r)); saveIdx(); };
  function supprimer(id) {
    try { fs.rmSync(path.join(dir, id), { recursive: true, force: true }); } catch (_) {}
    index = index.filter((e) => e.id !== id); saveIdx();
  }
  // place bornée : les plus anciens partent d'abord (corrigés, puis envoyés, puis les autres)
  function menage() {
    const rang = (e) => (e.etat === "corrige" ? 0 : e.etat === "envoye" ? 1 : 2);
    let total = index.reduce((a, e) => a + (e.taille || 0), 0);
    const ordre = index.slice().sort((a, b) => rang(a) - rang(b) || a.t - b.t);
    while ((index.length > MAX_RAPPORTS || total > MAX_OCTETS) && ordre.length > 1) {
      const e = ordre.shift(); total -= e.taille || 0; supprimer(e.id);
    }
  }

  function serveurInfo() {
    const b = (o.build && o.build()) || null;
    return { version: (b && (b.label || b.version)) || (o.version && o.version()) || "", plateforme: `${process.platform} ${process.arch}`,
      memoire: `${Math.round((os.totalmem() - os.freemem()) / 1048576)} Mo utilisés sur ${Math.round(os.totalmem() / 1048576)} Mo`,
      "en marche depuis": `${Math.round(os.uptime() / 60)} min` };
  }

  function creer(b) {
    if (!b || typeof b !== "object") return { ok: false, err: "Rapport illisible." };
    const phrase = txt(b.phrase, 300).trim();
    const source = SOURCES[b.source] ? b.source : "page";
    if (!phrase && !b.plantage) return { ok: false, err: "Écris une phrase pour dire ce qui ne va pas." };
    const t = Number.isFinite(Number(b.t)) && Number(b.t) > 0 && Number(b.t) <= now() + 60000 ? Number(b.t) : now();
    const d = new Date(t), p2 = (n) => String(n).padStart(2, "0");
    const id = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}-${crypto.randomBytes(3).toString("hex")}`;
    const J = b.journaux && typeof b.journaux === "object" ? b.journaux : {};
    const r = { v: 1, id, t, recu: now(), phrase: phrase || "Rapport de plantage", source, etat: "nouveau", lien: "", dev: b.envoiDev === true,
      contexte: propre(b.contexte) || {}, module: propre(b.module), plantage: b.plantage ? txt(b.plantage, 120000) : "",
      journaux: { page: lignes(J.page, 120, 400), module: lignes(J.module, 120, 400), serveur: lignes((o.journal && o.journal(80)) || [], 80, 400) },
      serveur: serveurInfo(), capture: "" };
    const img = image(b.capture);
    fs.mkdirSync(path.join(dir, id), { recursive: true });
    if (img) { r.capture = "capture." + img.ext; fs.writeFileSync(path.join(dir, id, r.capture), img.b); }
    r.taille = (img ? img.b.length : 0) + JSON.stringify(r).length;
    ecrire(r); majIdx(r); menage();
    log("info", `signalement reçu (${SOURCES[source]})${img ? " avec capture" : ""}`);
    if (o.emit) o.emit({ type: "signalements" });
    GH.planifier(2000);
    return { ok: true, id };
  }

  function texteTout() {
    const L = index.slice().sort((a, b) => b.t - a.t).map((e) => lire(e.id)).filter(Boolean);
    if (!L.length) return "Aucun signalement.";
    const tete = [`Signalements Rembobine (${L.length}) — copiés le ${dateFr(now())}`, "", "En bref :",
      ...L.map((r, i) => `${i + 1}. [${r.etat}] ${r.phrase} — ${dateFr(r.t)} — ${resume(r)}`)];
    return tete.concat(L.flatMap((r, i) => ["", "=".repeat(60), texte(r, { titre: `${i + 1}. Signalement`, court: true })])).join("\n");
  }
  function archive() {
    const F = [{ name: "LISEZ-MOI.txt", data: texteTout() }];
    for (const e of index) {
      const r = lire(e.id); if (!r) continue;
      F.push({ name: `${r.id}/rapport.txt`, data: texte(r), t: r.t }, { name: `${r.id}/rapport.json`, data: JSON.stringify(r, null, 1), t: r.t });
      if (r.capture) { try { F.push({ name: `${r.id}/${r.capture}`, data: fs.readFileSync(path.join(dir, r.id, r.capture)), t: r.t }); } catch (_) {} }
    }
    return tarGz(F);
  }

  // =====================================================================
  //  Envoi automatique vers un dépôt GitHub de l'utilisateur (sa clé « fine-grained », un seul dépôt)
  // =====================================================================
  // adresse du relais des signalements (donnée par la fabrication) ; "" = pas de relais
  const relaisUrl = () => {
    let u = ""; try { u = String((o.relais && o.relais()) || ""); } catch (_) {}
    return /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~\/-]*)?$/.test(u) || /^http:\/\/127\.0\.0\.1:\d+(\/[A-Za-z0-9._~\/-]*)?$/.test(u) ? u.replace(/\/+$/, "") : "";
  };

  const GH = (() => {
    const api = () => String(o.githubApi || process.env.REMBOBINE_GITHUB_API || "https://api.github.com").replace(/\/$/, "");
    const doFetch = (...a) => (o.fetch || fetch)(...a);
    let cfg = { depot: "", cle: "", actif: false, erreur: "", essai: null, t: 0 };
    try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(ghFile, "utf8")) }; } catch (_) {}
    let pauseJusqua = 0, minuterie = null, enCours = false, dernierEcrit = 0, pauseRelais = 0, relaisErreur = "";
    const actifGh = () => !!(cfg.actif && cfg.cle && depotOk(cfg.depot));
    const save = () => {
      try {
        fs.writeFileSync(ghFile + ".tmp", JSON.stringify(cfg), { mode: 0o600 }); fs.chmodSync(ghFile + ".tmp", 0o600);
        fs.renameSync(ghFile + ".tmp", ghFile); fs.chmodSync(ghFile, 0o600);
      } catch (_) {}
    };
    // la clé n'apparaît jamais dans un message (erreur d'un appel, journal)
    const net = (s) => { let x = String(s || ""); if (cfg.cle) x = x.split(cfg.cle).join("…"); return x.replace(/(gh[pousr]_|github_pat_)[A-Za-z0-9_]{8,}/g, "…").slice(0, 300); };
    const masque = (c) => (c ? (c.startsWith("github_pat_") ? "github_pat_…" : c.slice(0, 4) + "…") + c.slice(-4) : "");
    const etat = () => ({ ok: true, depot: cfg.depot, cle: masque(cfg.cle), aCle: !!cfg.cle, actif: !!cfg.actif, erreur: cfg.erreur || "", essai: cfg.essai || null,
      attente: index.filter((e) => e.etat === "nouveau").length, pause: pauseJusqua > now() ? pauseJusqua : 0,
      relais: !!relaisUrl(), relaisAttente: index.filter((e) => e.etat === "nouveau" && e.dev).length, relaisErreur, relaisPause: pauseRelais > now() ? pauseRelais : 0 });
    const depotOk = (d) => /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(d) && !/\.\./.test(d);
    const attendre = (ms) => new Promise((r) => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });

    async function appel(methode, chemin, corps) {
      // GitHub demande d'espacer les créations (fiches, fichiers) : une par seconde au plus
      if (methode !== "GET") { const d = dernierEcrit + 1100 - now(); if (d > 0) await attendre(d); dernierEcrit = now(); }
      let res;
      try {
        res = await doFetch(api() + chemin, { method: methode, headers: { Authorization: "Bearer " + cfg.cle, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": `Rembobine/${(o.version && o.version()) || "1"}`, ...(corps ? { "Content-Type": "application/json" } : {}) }, body: corps ? JSON.stringify(corps) : undefined, signal: AbortSignal.timeout(30000) });
      } catch (e) { const x = new Error("pas d'internet (" + net(e.message) + ")"); x.reseau = true; throw x; }
      let j = null; try { j = await res.json(); } catch (_) {}
      // limites de l'API : on attend la fin de la période (ou le délai demandé)
      const reste = Number(res.headers.get("x-ratelimit-remaining")), fin = Number(res.headers.get("x-ratelimit-reset")) * 1000, apres = Number(res.headers.get("retry-after"));
      if (res.status === 429 || ((res.status === 403) && (reste === 0 || apres > 0))) {
        pauseJusqua = apres > 0 ? now() + apres * 1000 : fin > now() ? fin + 1000 : now() + 60000;
        const x = new Error("limite de GitHub atteinte, nouvel essai à " + new Date(pauseJusqua).toLocaleTimeString("fr-FR")); x.limite = true; throw x;
      }
      if (reste === 0 && fin > now()) pauseJusqua = fin + 1000;
      return { status: res.status, j: j || {} };
    }
    const msg = (r) => net((r.j && r.j.message) || "réponse " + r.status);

    // « Essayer l'envoi » : la clé et le dépôt, sans rien créer
    async function essayer() {
      if (!cfg.cle || !depotOk(cfg.depot)) return { ok: false, err: "Mets d'abord le nom du dépôt (moi/mon-depot) et la clé." };
      const res = { depot: false, fichiers: false, fiches: false, branche: false };
      try {
        const d = await appel("GET", `/repos/${cfg.depot}`);
        if (d.status === 401) return fin({ ok: false, err: "La clé est refusée par GitHub (mal copiée ou expirée)." });
        if (d.status === 404) return fin({ ok: false, err: "Dépôt introuvable avec cette clé : vérifie son nom et que la clé donne accès à CE dépôt." });
        if (d.status !== 200) return fin({ ok: false, err: "GitHub répond : " + msg(d) });
        res.depot = true;
        res.fichiers = !!(d.j.permissions && (d.j.permissions.push || d.j.permissions.admin));
        if (d.j.has_issues === false) return fin({ ok: false, ...res, err: "Les « Issues » sont désactivées sur ce dépôt (Settings → Features → Issues)." });
        const i = await appel("GET", `/repos/${cfg.depot}/issues?per_page=1&state=all`);
        res.fiches = i.status === 200;
        const b = await appel("GET", `/repos/${cfg.depot}/git/ref/heads/${BRANCHE}`);
        res.branche = b.status === 200;
        const ok = res.depot && res.fichiers && res.fiches;
        return fin({ ok, ...res, err: ok ? "" : !res.fichiers ? "La clé peut lire le dépôt mais pas y écrire : donne-lui « Contents : Read and write »." : "La clé ne peut pas lire les « Issues » : donne-lui « Issues : Read and write »." });
      } catch (e) { return fin({ ok: false, err: net(e.message) }); }
      function fin(r) { cfg.essai = { t: now(), ...r }; save(); return r; }
    }

    // la branche des images : créée depuis la branche principale si elle n'existe pas encore
    async function branche() {
      const b = await appel("GET", `/repos/${cfg.depot}/git/ref/heads/${BRANCHE}`);
      if (b.status === 200) return;
      const d = await appel("GET", `/repos/${cfg.depot}`);
      if (d.status !== 200) throw new Error("dépôt inaccessible : " + msg(d));
      const p = await appel("GET", `/repos/${cfg.depot}/git/ref/heads/${encodeURIComponent(d.j.default_branch || "main")}`);
      if (p.status !== 200) throw new Error(p.status === 409 || p.status === 404 ? "le dépôt est vide : ajoute-lui d'abord un fichier (README)" : "branche principale illisible : " + msg(p));
      const c = await appel("POST", `/repos/${cfg.depot}/git/refs`, { ref: "refs/heads/" + BRANCHE, sha: p.j.object.sha });
      if (c.status !== 201 && c.status !== 422) throw new Error("création de la branche « " + BRANCHE + " » impossible : " + msg(c));
    }

    async function envoyerUn(r) {
      r.gh = r.gh || {};
      // 1. l'image, déposée dans le dépôt (branche « signalements »)
      if (r.capture && !r.gh.capture) {
        await branche();
        const chemin = `signalements/${r.id}.${r.capture.split(".").pop()}`;
        const contenu = fs.readFileSync(path.join(dir, r.id, r.capture)).toString("base64");
        const u = await appel("PUT", `/repos/${cfg.depot}/contents/${chemin}`, { message: `Capture du signalement ${r.id}`, content: contenu, branch: BRANCHE });
        if (u.status !== 201 && u.status !== 200 && u.status !== 422) throw erreurHttp(u, "dépôt de l'image");
        r.gh.capture = chemin; ecrire(r);
      }
      // 2. la fiche du problème
      if (!r.gh.numero) {
        const img = r.gh.capture ? `\n\n![Capture](https://github.com/${cfg.depot}/blob/${BRANCHE}/${r.gh.capture}?raw=true)\n` : "";
        const corps = "```text\n" + texte(r, { capture: r.gh.capture ? "ci-dessous" : "" }).replace(/```/g, "'''").slice(0, 60000) + "\n```" + img + "\n\n_Envoyé automatiquement par Rembobine._";
        const f = await appel("POST", `/repos/${cfg.depot}/issues`, { title: (r.phrase || "Signalement").slice(0, 120), body: corps });
        if (f.status !== 201) throw erreurHttp(f, "création de la fiche");
        r.gh.numero = f.j.number; r.lien = f.j.html_url || "";
      }
      r.etat = "envoye"; r.envoi = { t: now(), ok: true }; ecrire(r); majIdx(r);
    }
    function erreurHttp(x, quoi) {
      const e = new Error(`${quoi} : ${msg(x)}`);
      if (x.status === 401) { e.cle = true; e.message = "la clé est refusée par GitHub (expirée ?)"; }
      if (x.status === 404 || x.status === 403) e.acces = true;
      return e;
    }

    // ---- envoi aux développeurs, par le relais (aucune clé ici : le relais a la sienne) ----
    async function envoyerRelais(r) {
      const u = relaisUrl();
      const c = { ...(r.contexte || {}) }; delete c.profil;
      const p = { id: r.id, t: r.t, phrase: nettoyer(r.phrase), source: r.source, contexte: nettoyerObjet(c), serveur: nettoyerObjet(r.serveur), module: nettoyerObjet(r.module),
        plantage: r.plantage ? nettoyer(String(r.plantage).slice(-20000)) : "",
        journaux: Object.fromEntries(["page", "serveur", "module"].map((k) => [k, ((r.journaux || {})[k] || []).slice(-80).map((l) => nettoyer(l))])) };
      if (r.capture) {
        try { const im = fs.readFileSync(path.join(dir, r.id, r.capture)); if (im.length <= 1024 * 1024) p.capture = `data:image/${r.capture.endsWith(".webp") ? "webp" : "jpeg"};base64,` + im.toString("base64"); } catch (_) {}
      }
      const b = (o.build && o.build()) || {}, ver = String(b.label || (o.version && o.version()) || "1").replace(/[^\w.+-]/g, "").slice(0, 40) || "1";
      let res;
      try {
        res = await doFetch(u + "/signalement", { method: "POST", headers: { "Content-Type": "application/json", "X-Rembobine-Version": ver, "User-Agent": "Rembobine/" + ver }, body: JSON.stringify(p), signal: AbortSignal.timeout(60000) });
      } catch (e) { const x = new Error("pas d'internet ou relais injoignable"); x.reseau = true; throw x; }
      let j = null; try { j = await res.json(); } catch (_) {}
      if (res.status === 429 || res.status === 503) {
        const apres = Number(res.headers.get("retry-after")) || 900; pauseRelais = now() + Math.min(apres, 86400) * 1000;
        const x = new Error("le relais est occupé (" + txt((j && j.err) || res.status, 100) + "), nouvel essai à " + new Date(pauseRelais).toLocaleTimeString("fr-FR")); x.limite = true; x.relais = true; throw x;
      }
      if (res.status !== 200 && res.status !== 201) throw new Error("le relais répond " + res.status + (j && j.err ? " (" + txt(j.err, 100) + ")" : ""));
      r.etat = "envoye"; r.envoi = { t: now(), ok: true, par: "relais", ref: txt(j && j.ref, 20) }; ecrire(r); majIdx(r);
    }

    async function vider() {
      const gh = actifGh(), rel = relaisUrl();
      if (enCours || (!gh && !rel)) return;
      const pause = gh ? pauseJusqua : pauseRelais;
      if (pause > now()) { planifier(pause - now() + 500); return; }
      enCours = true;
      try {
        const file = index.filter((e) => e.etat === "nouveau" && (gh || e.dev) && (!e.envoi || !e.envoi.prochain || e.envoi.prochain <= now())).sort((a, b) => a.t - b.t).slice(0, 20);
        for (const e of file) {
          const r = lire(e.id); if (!r || r.etat !== "nouveau") continue;
          try { if (gh) { await envoyerUn(r); cfg.erreur = ""; } else { await envoyerRelais(r); relaisErreur = ""; } }
          catch (err) {
            const n = ((r.envoi && r.envoi.essais) || 0) + 1, attente = err.limite ? (gh ? pauseJusqua : pauseRelais) - now() : [60, 300, 900, 3600][Math.min(3, n - 1)] * 1000;
            r.envoi = { t: now(), ok: false, essais: n, erreur: net(err.message), prochain: now() + attente }; ecrire(r); majIdx(r);
            if (gh) cfg.erreur = net(err.message); else relaisErreur = net(err.message);
            if (err.cle) { cfg.actif = false; cfg.erreur = "Envoi automatique arrêté : " + cfg.erreur; }
            log("warn", "envoi d'un signalement : " + net(err.message));
            if (err.reseau || err.limite || err.cle) break;   // pas d'internet, limite, clé refusée : inutile d'essayer les suivants
          }
        }
        save();
        if (o.emit) o.emit({ type: "signalements" });
      } finally { enCours = false; }
      const prochain = index.filter((e) => e.etat === "nouveau" && (actifGh() || e.dev) && e.envoi && e.envoi.prochain).map((e) => e.envoi.prochain).sort((a, b) => a - b)[0];
      if (prochain) planifier(Math.max(5000, prochain - now()));
    }
    function planifier(ms) {
      if (!actifGh() && !relaisUrl()) return;
      clearTimeout(minuterie); minuterie = setTimeout(() => { vider().catch(() => {}); }, Math.max(200, ms)); if (minuterie.unref) minuterie.unref();
    }

    async function route(req, res, h) {
      if (req.method === "GET") return h.send(res, 200, etat());
      const b = (await lireCorps(req, 20000)) || {};
      if (b.action === "effacer") { cfg = { depot: "", cle: "", actif: false, erreur: "", essai: null, t: now() }; try { fs.rmSync(ghFile, { force: true }); } catch (_) {} return h.send(res, 200, etat()); }
      if (b.action === "essai") { const r = await essayer(); return h.send(res, 200, { ...etat(), resultat: r }); }
      if (b.action === "envoyer") { for (const e of index) if (e.etat === "nouveau" && e.envoi) { e.envoi.prochain = 0; } pauseJusqua = Math.min(pauseJusqua, now()); pauseRelais = Math.min(pauseRelais, now()); await vider(); return h.send(res, 200, etat()); }
      // l'appareil change d'avis sur l'envoi aux développeurs : ses rapports encore « nouveau » suivent (seulement ceux qu'il désigne)
      if (typeof b.envoiDev === "boolean" && Array.isArray(b.ids)) {
        for (const id of b.ids.slice(0, 300)) { const r = lire(String(id)); if (r && r.etat === "nouveau") { r.dev = b.envoiDev; ecrire(r); majIdx(r); } }
        if (b.envoiDev) planifier(500);
        return h.send(res, 200, etat());
      }
      // réglage : dépôt, clé (seulement si une nouvelle est donnée), actif
      if (typeof b.depot === "string") {
        const d = b.depot.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/, "").replace(/\/+$/, "");
        if (d && !depotOk(d)) return h.send(res, 400, { ok: false, err: "Nom de dépôt à écrire ainsi : moi/mon-depot" });
        if (d !== cfg.depot) cfg.essai = null;
        cfg.depot = d;
      }
      if (typeof b.cle === "string" && b.cle.trim()) {
        const c = b.cle.trim();
        if (!/^[A-Za-z0-9_]{20,255}$/.test(c)) return h.send(res, 400, { ok: false, err: "Cette clé ne ressemble pas à une clé GitHub (elle commence en général par github_pat_)." });
        cfg.cle = c; cfg.essai = null;
      }
      if (typeof b.actif === "boolean") cfg.actif = b.actif && !!cfg.cle && depotOk(cfg.depot);
      cfg.erreur = ""; cfg.t = now(); save();
      planifier(500);
      return h.send(res, 200, etat());
    }
    // au démarrage : ce qui attend part un peu plus tard (le serveur a le temps de démarrer)
    planifier(20000);
    const tour = setInterval(() => planifier(100), 15 * 60000); if (tour.unref) tour.unref();
    return { route, planifier, vider, essayer, etat, stop: () => { clearTimeout(minuterie); clearInterval(tour); } };
  })();

  // ---------- les routes ----------
  async function route(req, res, p, url, W, h) {
    if (p !== "/bugreport" && p !== "/api/signalements" && !p.startsWith("/api/signalements/")) return false;
    if (!W || W.guest) return h.send(res, 403, { ok: false, err: "Réservé à la maison (accès invité)." });
    if (p === "/bugreport") {
      const t = (o.journal && o.journal(400)) || [];
      const data = tarGz([{ name: "journal-serveur.txt", data: t.join("\n") }, { name: "serveur.json", data: JSON.stringify(serveurInfo(), null, 1) }]);
      res.writeHead(200, { "Content-Type": "application/gzip", "Content-Disposition": 'attachment; filename="rapport-rembobine.tar.gz"', "Cache-Control": "no-store" });
      return res.end(data);
    }
    const rest = p.slice("/api/signalements".length);
    if (rest === "/github") return GH.route(req, res, h);
    if (rest === "" || rest === "/") {
      if (req.method === "POST") { const b = await lireCorps(req, MAX_CORPS); if (!b) return h.send(res, 413, { ok: false, err: "Rapport trop gros." }); const r = creer(b); return h.send(res, r.ok ? 200 : 400, r); }
      return h.send(res, 200, { ok: true, items: index.slice().sort((a, b) => b.t - a.t), github: GH.etat() });
    }
    if (rest === "/texte") { res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }); return res.end(texteTout()); }
    if (rest === "/archive") {
      const data = archive(), d = new Date(now()).toISOString().slice(0, 10);
      res.writeHead(200, { "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="signalements-rembobine-${d}.tar.gz"`, "Cache-Control": "no-store" });
      return res.end(data);
    }
    const m = /^\/([\w-]{6,40})(\/capture)?$/.exec(rest);
    if (!m) return h.send(res, 404, { ok: false });
    const r = lire(m[1]); if (!r) return h.send(res, 404, { ok: false, err: "Signalement introuvable." });
    if (m[2]) {
      if (!r.capture) return h.send(res, 404, { ok: false });
      const im = fs.readFileSync(path.join(dir, r.id, r.capture));
      res.writeHead(200, { "Content-Type": r.capture.endsWith(".webp") ? "image/webp" : "image/jpeg", "Cache-Control": "private, no-store" });
      return res.end(im);
    }
    if (req.method === "POST") {
      const b = (await lireCorps(req, 20000)) || {};
      if (b.action === "supprimer") { supprimer(r.id); if (o.emit) o.emit({ type: "signalements" }); return h.send(res, 200, { ok: true }); }
      if (ETATS.includes(b.etat)) { r.etat = b.etat; if (b.etat === "nouveau") r.envoi = null; ecrire(r); majIdx(r); if (o.emit) o.emit({ type: "signalements" }); if (b.etat === "nouveau") GH.planifier(1000); return h.send(res, 200, { ok: true, item: entree(r) }); }
      return h.send(res, 400, { ok: false });
    }
    return h.send(res, 200, { ok: true, item: r, texte: texte(r) });
  }

  return { route, creer, texteTout, archive, github: GH, stop: () => GH.stop() };
}

module.exports = { createSignalements, tarGz, texte, nettoyer, nettoyerObjet };
