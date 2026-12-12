// Test de l'« écran léger » : node app/serveur/test_ecran_leger.js (demande ffmpeg avec Theora et Vorbis)
// /media/<id>?mode=ogv&ss=<départ>&t=<durée> : un morceau du film en petite image Theora + son Vorbis (Ogg),
// pour un lecteur sans ffmpeg. Vérifie : format et taille de l'image, départ (ss), dernier morceau (X-Rembobine-Fin),
// après la fin (416), et la même sécurité que les autres adresses /media (lien signé ?lk=, sinon refusé).
"use strict";
process.env.REMBOBINE_FICHES = "0";
const fs = require("fs"), path = require("path"), os = require("os"), http = require("http");
const { spawnSync } = require("child_process");
const { createServer } = require("./serveur");
const V = require("./video");

const ff = V.bins().ffmpeg;
if (!ff || !/libtheora/.test(spawnSync(ff, ["-hide_banner", "-encoders"], { encoding: "utf8" }).stdout || "")) { console.log("ffmpeg (avec Theora) absent : test impossible ici"); process.exit(0); }
const T = fs.mkdtempSync(path.join(os.tmpdir(), "rbb-leger-"));
const M = path.join(T, "media"), DIR = path.join(M, "Films", "La Digue (2019)");
fs.mkdirSync(DIR, { recursive: true });
const FILM = path.join(DIR, "La Digue.mkv");
spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=5", "-f", "lavfi", "-i", "sine=frequency=440:duration=5",
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", FILM]);
const lan = Object.values(os.networkInterfaces()).flat().find((a) => a && a.family === "IPv4" && !a.internal);
const PORT = 22000 + Math.floor(Math.random() * 900);
let ok = 0, ko = 0;
const check = (cond, what) => { if (cond) ok++; else { ko++; console.log("ÉCHEC :", what); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function req(p, { host = "127.0.0.1", tok, body } = {}) {
  return new Promise((resolve, reject) => {
    const h = {}; if (tok) h.Authorization = "Bearer " + tok; if (body) h["Content-Type"] = "application/json";
    const r = http.request({ host, port: PORT, path: p, method: body ? "POST" : "GET", headers: h }, (res) => {
      const ch = []; res.on("data", (d) => ch.push(d)); res.on("end", () => { const buf = Buffer.concat(ch); let json = null; try { json = JSON.parse(buf); } catch (_) {} resolve({ status: res.statusCode, headers: res.headers, buf, json }); });
    });
    r.on("error", reject); if (body) r.write(JSON.stringify(body)); r.end();
  });
}
function probe(buf) {
  const f = path.join(T, "m" + Math.random().toString(36).slice(2) + ".ogv"); fs.writeFileSync(f, buf);
  const r = spawnSync(V.bins().ffprobe || "ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height:format=duration", "-of", "json", f], { encoding: "utf8" });
  try { return JSON.parse(r.stdout); } catch (_) { return null; }
}

(async () => {
  const S = createServer({ port: PORT, webDir: path.join(__dirname, "..", "..", "web"), dataDir: path.join(T, "data"), mediaRoots: [M], mpv: "/nonexistent", retroarch: "/nonexistent", version: "test", voisins: false });
  await S.start(); await wait(300);
  for (let i = 0; i < 50 && !S.lib.t; i++) await wait(100);
  const film = (await req("/api/library")).json.items.find((x) => x.kind === "film");
  check(!!film, "le film d'essai est dans la bibliothèque");

  const a = await req(`/media/${film.id}?mode=ogv&ss=0&t=2`);
  const pa = probe(a.buf), v = pa && pa.streams.find((s) => s.codec_name === "theora"), au = pa && pa.streams.find((s) => s.codec_name === "vorbis");
  check(a.status === 200 && a.headers["content-type"] === "video/ogg", "morceau Ogg servi");
  check(v && v.width === 426 && v.height === 240 && au, "image Theora 426 × 240 et son Vorbis");
  check(pa && Math.abs(Number(pa.format.duration) - 2) < 0.4, "durée du morceau = t (2 s)");
  check(a.headers["x-rembobine-fin"] === "0", "premier morceau : pas le dernier");
  const b = await req(`/media/${film.id}?mode=ogv&ss=4&t=2&q=low`), pb = probe(b.buf), vb = pb && pb.streams.find((s) => s.codec_name === "theora");
  check(b.status === 200 && b.headers["x-rembobine-fin"] === "1", "morceau qui va jusqu'au bout : marqué dernier");
  check(pb && Number(pb.format.duration) < 1.5 && vb && vb.width === 320, "départ à ss (reste 1 s), petite image (q=low)");
  check((await req(`/media/${film.id}?mode=ogv&ss=9`)).status === 416, "après la fin : 416");

  // sécurité : comme les autres adresses /media (un appareil relié, ou un lien de lecture signé)
  if (lan) {
    check((await req(`/media/${film.id}?mode=ogv&ss=0&t=1`, { host: lan.address })).status === 401, "sans clé depuis le réseau : refusé");
    await req("/api/pair/request", { body: { name: "Tablette" } }); await wait(100);
    const tok = (await req("/api/pair", { host: lan.address, body: { code: S.pairing.code, name: "Tablette" } })).json.token;
    const lk = (await req("/api/lien", { host: lan.address, tok })).json.lien;
    check((await req(`/media/${film.id}?mode=ogv&ss=0&t=1&lk=${lk}`, { host: lan.address })).status === 200, "avec le lien de lecture signé : servi");
    check((await req(`/media/${film.id}?mode=ogv&ss=0&t=1&lk=0000000000000000.1.00`, { host: lan.address })).status === 401, "lien faux : refusé");
  } else console.log("(pas d'adresse réseau : essais de sécurité sautés)");
  check(S.transcodes === 0, "conversions toutes terminées");

  await S.stop(); fs.rmSync(T, { recursive: true, force: true });
  console.log(`Écran léger : ${ok} OK, ${ko} échec(s)`);
  process.exit(ko ? 1 : 0);
})();
