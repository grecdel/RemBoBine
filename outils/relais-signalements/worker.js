// Rembobine — relais des signalements (Cloudflare Workers, plan gratuit).
//
// Reçoit POST /signalement (JSON) depuis l'appli Rembobine (serveur de la maison, appli Android) et en fait une fiche
// (« issue ») dans un dépôt GitHub PRIVÉ des développeurs ; la capture d'écran (facultative) est rangée dans ce dépôt,
// branche « signalements », et liée dans la fiche.
//
// Réglages (tableau de bord Cloudflare → le Worker → Settings → Variables and Secrets), JAMAIS dans ce fichier :
//   GITHUB_TOKEN  (secret)    clé GitHub « fine-grained » : Issues + Contents en lecture/écriture, sur CE SEUL dépôt
//   DEPOT         (variable)  le dépôt privé, sous la forme moi/mon-depot
//   MAX_JOUR      (variable, facultative)  signalements acceptés par jour, tous appareils confondus (60 par défaut)
//   MAX_HEURE_IP  (variable, facultative)  signalements acceptés par heure depuis une même adresse (6 par défaut)
//   LIMITES       (espace KV, facultatif mais conseillé)  compteurs des limites ci-dessus et signalements déjà reçus
//
// Ce qui est vérifié : taille (corps ≤ 1,6 Mo, image ≤ 1 Mo), en-tête X-Rembobine-Version, champs attendus seulement,
// textes tronqués ; clés, jetons, mots de passe, e-mails, noms d'utilisateur dans les chemins et adresses publiques sont
// retirés avant l'envoi. L'adresse IP n'est jamais gardée : seule une empreinte salée sert au compteur d'une heure.
// Les réponses ne donnent aucun détail interne (pas de message de GitHub, pas de nom de dépôt).

const MAX_CORPS = 1600 * 1024;
const MAX_IMAGE = 1024 * 1024;
const BRANCHE = "signalements";
const GH_API = "https://api.github.com";
const SOURCES = { page: "la page", telecommande: "la télécommande", module: "le module", plantage: "rapport de plantage" };
const CONTEXTE_OK = ["appareil", "source", "version", "plateforme", "navigateur", "ecran", "memoire", "epoque", "onglet", "langue", "serveur", "reglages"];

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

// ---------- lecture et contrôle du signalement ----------
const txt = (v, n) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/\u0000/g, "").slice(0, n);
function lignes(a, nMax, lMax) {
  if (typeof a === "string") a = a.split(/\r?\n/);
  if (!Array.isArray(a)) return [];
  return a.slice(-nMax).map((l) => nettoyer(txt(l, lMax)));
}
// image en « data: » : JPEG ou WebP seulement, ≤ MAX_IMAGE ; reste en base64 (GitHub la veut ainsi)
function image(dataUrl) {
  const m = /^data:image\/(jpeg|jpg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(dataUrl || ""));
  if (!m) return null;
  const b64 = m[2], taille = Math.floor((b64.length * 3) / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);
  if (!taille || taille > MAX_IMAGE) return null;
  let debut;
  try { debut = atob(b64.slice(0, 16)); } catch (_) { return null; }
  const o = (i) => debut.charCodeAt(i);
  if (o(0) === 0xff && o(1) === 0xd8) return { b64, ext: "jpg" };
  if (debut.slice(0, 4) === "RIFF" && debut.slice(8, 12) === "WEBP") return { b64, ext: "webp" };
  return null;
}
function lire(b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return null;
  const phrase = nettoyer(txt(b.phrase, 300).trim());
  const plantage = b.plantage ? nettoyer(txt(b.plantage, 120000).split(/\r?\n/).slice(-150).join("\n")) : "";
  if (!phrase && !plantage) return null;
  const c = b.contexte && typeof b.contexte === "object" ? b.contexte : {}, contexte = {};
  for (const k of CONTEXTE_OK) if (c[k] != null) contexte[k] = k === "reglages" ? nettoyerObjet(c[k], 1) : k === "serveur" ? nettoyer(txt(c[k], 60).replace(/\s*\(.*$/, "")) : nettoyer(txt(c[k], 240));
  const J = b.journaux && typeof b.journaux === "object" ? b.journaux : {};
  const id = /^[\w-]{6,40}$/.test(String(b.id || "")) ? String(b.id) : "";
  return {
    id, phrase: phrase || "Rapport de plantage", source: SOURCES[b.source] ? b.source : "page", contexte,
    serveur: nettoyerObjet(b.serveur, 1), module: nettoyerObjet(b.module, 1), plantage,
    journaux: { page: lignes(J.page, 80, 400), serveur: lignes(J.serveur, 80, 400), module: lignes(J.module, 80, 400) },
    capture: b.capture ? image(b.capture) : null, captureRefusee: !!b.capture && !image(b.capture)
  };
}
function valeur(v) { return v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); }
function bloc(titre, obj) {
  if (!obj || typeof obj !== "object" || !Object.keys(obj).length) return [];
  return ["", titre + " :", ...Object.entries(obj).map(([k, v]) => `- ${k} : ${valeur(v)}`)];
}
function texte(r, version, quand) {
  const L = [`Signalement ${r.id || ""} — ${quand} — version ${version}`, `Ce qui ne va pas : ${r.phrase}`, `Depuis : ${SOURCES[r.source]}`];
  if (r.capture) L.push("Capture : ci-dessous"); else if (r.captureRefusee) L.push("Capture : refusée par le relais (trop grosse ou format inconnu)");
  L.push(...bloc("Appareil et réglages", r.contexte), ...bloc("Serveur de la maison", r.serveur), ...bloc("Contexte du module", r.module));
  for (const [k, nom] of [["page", "Journal de la page"], ["serveur", "Journal du serveur"], ["module", "Journal du module"]]) {
    const l = r.journaux[k]; if (l.length) L.push("", `${nom} (${l.length} dernières lignes) :`, ...l.map((x) => "  " + x));
  }
  if (r.plantage) L.push("", "Rapport de plantage (fin) :", ...r.plantage.split("\n").map((x) => "  " + x));
  return L.join("\n");
}

// ---------- limites (gratuites) ----------
// 1. en mémoire, par instance du Worker (toujours là, mais chaque instance a la sienne) ;
// 2. avec l'espace KV « LIMITES » s'il est relié : compteur par heure et par empreinte d'adresse, compteur par jour.
//    Environ 3 écritures par signalement accepté : MAX_JOUR = 60 → ~180 écritures par jour (le plan gratuit en permet 1 000).
const memoire = new Map();
function compteMem(cle, ttlMs) {
  const t = Date.now();
  if (memoire.size > 5000) for (const [k, v] of memoire) if (v.fin < t) memoire.delete(k);
  const v = memoire.get(cle);
  if (!v || v.fin < t) return 0;
  return v.n;
}
function ajouteMem(cle, ttlMs) {
  const t = Date.now(), v = memoire.get(cle);
  if (!v || v.fin < t) memoire.set(cle, { n: 1, fin: t + ttlMs }); else v.n++;
}
async function empreinte(ip, sel) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sel + "|" + ip));
  return [...new Uint8Array(d)].slice(0, 12).map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function kvLire(env, cle) { try { return env.LIMITES ? Number(await env.LIMITES.get(cle)) || 0 : 0; } catch (_) { return 0; } }
async function kvPlus(env, cle, n, ttl) { try { if (env.LIMITES) await env.LIMITES.put(cle, String(n + 1), { expirationTtl: ttl }); } catch (_) {} }

// ---------- GitHub ----------
function gh(env, f) {
  return async (methode, chemin, corps) => {
    const res = await f(GH_API + chemin, {
      method: methode,
      headers: { Authorization: "Bearer " + env.GITHUB_TOKEN, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "Rembobine-relais",
        ...(corps ? { "Content-Type": "application/json" } : {}) },
      body: corps ? JSON.stringify(corps) : undefined
    });
    let j = null; try { j = await res.json(); } catch (_) {}
    return { status: res.status, j: j || {}, apres: Number(res.headers.get("retry-after")) || 0, reste: res.headers.get("x-ratelimit-remaining") };
  };
}
async function branche(api, depot) {
  const b = await api("GET", `/repos/${depot}/git/ref/heads/${BRANCHE}`);
  if (b.status === 200) return true;
  const d = await api("GET", `/repos/${depot}`);
  if (d.status !== 200) return false;
  const p = await api("GET", `/repos/${depot}/git/ref/heads/${encodeURIComponent(d.j.default_branch || "main")}`);
  if (p.status !== 200 || !p.j.object) return false;
  const c = await api("POST", `/repos/${depot}/git/refs`, { ref: "refs/heads/" + BRANCHE, sha: p.j.object.sha });
  return c.status === 201 || c.status === 422;
}

// ---------- réponses ----------
const ORIGINES = /^(null|https:\/\/rembobine\.app|https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+\.local)(:\d+)?)$/i;
function entetes(req) {
  const o = req.headers.get("Origin"), h = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (o && ORIGINES.test(o)) Object.assign(h, { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, X-Rembobine-Version", "Access-Control-Max-Age": "86400", Vary: "Origin" });
  return h;
}
const rep = (req, code, j, plus) => new Response(JSON.stringify(j), { status: code, headers: { ...entetes(req), ...(plus || {}) } });

// ---------- le Worker ----------
export async function traiter(req, env, f) {
  f = f || fetch;
  const url = new URL(req.url);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes(req) });
  if (url.pathname === "/" && req.method === "GET") return new Response("Relais des signalements Rembobine : en marche.\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  if (url.pathname !== "/signalement") return rep(req, 404, { ok: false });
  if (req.method !== "POST") return rep(req, 405, { ok: false }, { Allow: "POST, OPTIONS" });
  const o = req.headers.get("Origin");
  if (o && !ORIGINES.test(o)) return rep(req, 403, { ok: false, err: "origine refusée" });
  const version = req.headers.get("X-Rembobine-Version") || "";
  if (!/^[\w.+-]{1,40}$/.test(version)) return rep(req, 400, { ok: false, err: "appli inconnue" });
  if (!/^application\/json\b/i.test(req.headers.get("Content-Type") || "")) return rep(req, 415, { ok: false, err: "JSON attendu" });
  if (Number(req.headers.get("Content-Length") || 0) > MAX_CORPS) return rep(req, 413, { ok: false, err: "trop gros" });
  if (!env.GITHUB_TOKEN || !/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(env.DEPOT || "") || /\.\./.test(env.DEPOT)) return rep(req, 503, { ok: false, err: "relais pas encore réglé" });

  // limites : par adresse (empreinte salée, jamais l'adresse elle-même) et pour tout le monde
  const jour = new Date().toISOString().slice(0, 10), heure = new Date().toISOString().slice(0, 13);
  const maxJour = Math.max(1, Number(env.MAX_JOUR) || 60), maxIp = Math.max(1, Number(env.MAX_HEURE_IP) || 6);
  const ip = req.headers.get("CF-Connecting-IP") || "?";
  const qui = await empreinte(ip, (env.GITHUB_TOKEN || "").slice(-12) + heure);
  const cIp = "ip:" + heure + ":" + qui, cJour = "jour:" + jour;
  const nIp = Math.max(compteMem(cIp), await kvLire(env, cIp)), nJour = Math.max(compteMem(cJour), await kvLire(env, cJour));
  if (nIp >= maxIp) return rep(req, 429, { ok: false, err: "trop de signalements depuis cette adresse, réessaie dans une heure" }, { "Retry-After": "3600" });
  if (nJour >= maxJour) return rep(req, 429, { ok: false, err: "trop de signalements aujourd'hui, réessaie demain" }, { "Retry-After": "21600" });

  // lecture bornée du corps (même si Content-Length manque ou ment)
  let brut = "";
  try {
    const rd = req.body ? req.body.getReader() : null, dec = new TextDecoder(); let n = 0;
    if (rd) for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > MAX_CORPS) { try { await rd.cancel(); } catch (_) {} return rep(req, 413, { ok: false, err: "trop gros" }); } brut += dec.decode(value, { stream: true }); }
    brut += dec.decode();
  } catch (_) { return rep(req, 400, { ok: false, err: "illisible" }); }
  let b; try { b = JSON.parse(brut); } catch (_) { return rep(req, 400, { ok: false, err: "illisible" }); }
  const r = lire(b);
  if (!r) return rep(req, 400, { ok: false, err: "il manque la phrase" });

  // déjà reçu (l'appli a réessayé après une coupure) : même réponse, rien de créé
  if (r.id && env.LIMITES) { try { const deja = await env.LIMITES.get("vu:" + r.id); if (deja) return rep(req, 200, { ok: true, ref: deja }); } catch (_) {} }

  ajouteMem(cIp, 3600e3); ajouteMem(cJour, 86400e3);
  await kvPlus(env, cIp, nIp, 3700); await kvPlus(env, cJour, nJour, 90000);

  const api = gh(env, f), depot = env.DEPOT;
  try {
    let lienImage = "";
    if (r.capture && await branche(api, depot)) {
      const nom = `signalements/${r.id || Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8)}.${r.capture.ext}`;
      const u = await api("PUT", `/repos/${depot}/contents/${nom}`, { message: "Capture d'un signalement", content: r.capture.b64, branch: BRANCHE });
      if (u.status === 201 || u.status === 200 || u.status === 422) lienImage = `https://github.com/${depot}/blob/${BRANCHE}/${nom}?raw=true`;
    }
    const quand = new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC";
    const corps = "```text\n" + texte(r, version, quand).replace(/```/g, "'''").slice(0, 60000) + "\n```" + (lienImage ? `\n\n![Capture](${lienImage})\n` : "") + "\n\n_Reçu par le relais des signalements._";
    const fi = await api("POST", `/repos/${depot}/issues`, { title: r.phrase.slice(0, 120), body: corps });
    if (fi.status === 403 || fi.status === 429) return rep(req, 503, { ok: false, err: "service occupé, réessaie plus tard" }, { "Retry-After": String(fi.apres || 600) });
    if (fi.status !== 201) return rep(req, 502, { ok: false, err: "envoi impossible pour l'instant" }, { "Retry-After": "900" });
    const ref = "#" + fi.j.number;
    if (r.id && env.LIMITES) { try { await env.LIMITES.put("vu:" + r.id, ref, { expirationTtl: 7 * 86400 }); } catch (_) {} }
    return rep(req, 201, { ok: true, ref });
  } catch (_) {
    return rep(req, 502, { ok: false, err: "envoi impossible pour l'instant" }, { "Retry-After": "900" });
  }
}

export default { fetch: (req, env) => traiter(req, env) };
export { nettoyer, nettoyerObjet, lire };
// (essais seulement : oublie les compteurs en mémoire)
export function _oublier() { memoire.clear(); }
