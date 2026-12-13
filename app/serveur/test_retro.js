// Test du jeu rétro en flux : node app/serveur/test_retro.js (demande un compilateur C et le cœur NES libretro « nestopia »
// ou « fceumm » de la machine ; sinon le test le dit et s'arrête). Fabrique le petit hôte (app/retro/rbb_retro.c), un jeu
// NES de test qui bouge, répond à la touche A et joue une note (outils/emulateurs/roms_test.py), puis vérifie par le
// WebSocket /api/retro/flux : informations, images qui changent, touche A (fond vert), son, pause, fin propre, accès refusé
// sans appareil relié, jeu inconnu, console sans cœur.
"use strict";
process.env.REMBOBINE_FICHES = "0";
const fs = require("fs"), path = require("path"), os = require("os"), http = require("http"), net = require("net"), crypto = require("crypto"), zlib = require("zlib");
const { spawnSync } = require("child_process");
const { createServer } = require("./serveur");
const { createRetro } = require("./retro");

const T = fs.mkdtempSync(path.join(os.tmpdir(), "rbb-retro-"));
const HELPER = path.join(T, "rbb-retro");
const cc = spawnSync("cc", ["-O2", "-o", HELPER, path.join(__dirname, "..", "retro", "rbb_retro.c"), "-ldl"], { encoding: "utf8" });
if (cc.status !== 0) { console.log("compilateur C absent ou erreur de compilation : test impossible ici\n" + (cc.stderr || "")); process.exit(cc.error ? 0 : 1); }
if (!createRetro({}).coreFor("nes")) { console.log("aucun cœur NES libretro sur cette machine (paquet libretro-nestopia) : test impossible ici"); process.exit(0); }
const M = path.join(T, "media"), ROMS = path.join(T, "roms");
spawnSync("python3", [path.join(__dirname, "..", "..", "outils", "emulateurs", "roms_test.py"), ROMS]);
fs.mkdirSync(path.join(M, "Jeux", "NES"), { recursive: true }); fs.mkdirSync(path.join(M, "Jeux", "N64"), { recursive: true });
fs.copyFileSync(path.join(ROMS, "anime.nes"), path.join(M, "Jeux", "NES", "Essai anime.nes"));
fs.writeFileSync(path.join(M, "Jeux", "N64", "Vide.z64"), Buffer.alloc(4096));
const lan = Object.values(os.networkInterfaces()).flat().find((a) => a && a.family === "IPv4" && !a.internal);
const PORT = 23000 + Math.floor(Math.random() * 900);
let ok = 0, ko = 0;
const check = (cond, what) => { if (cond) ok++; else { ko++; console.log("ÉCHEC :", what); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (p) => new Promise((resolve) => http.get({ host: "127.0.0.1", port: PORT, path: p }, (r) => { const c = []; r.on("data", (d) => c.push(d)); r.on("end", () => resolve(JSON.parse(Buffer.concat(c)))); }));

// un petit client WebSocket (masqué, comme un navigateur ou Godot)
function ws(p, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const s = net.connect(PORT, host), key = crypto.randomBytes(16).toString("base64"), msgs = [];
    let buf = Buffer.alloc(0), head = true, status = 0;
    s.write(`GET ${p} HTTP/1.1\r\nHost: 127.0.0.1:${PORT}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    const c = {
      msgs, closed: false, get status() { return status; },
      send(b) { const m = crypto.randomBytes(4), x = Buffer.from(b); for (let i = 0; i < x.length; i++) x[i] ^= m[i & 3]; s.write(Buffer.concat([Buffer.from([0x82, 0x80 | x.length]), m, x])); },
      close() { s.end(Buffer.from([0x88, 0x80, 0, 0, 0, 0])); }
    };
    s.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      if (head) { const i = buf.indexOf("\r\n\r\n"); if (i < 0) return; status = Number(/HTTP\/1\.1 (\d+)/.exec(buf.slice(0, i).toString())[1]); buf = buf.slice(i + 4); head = false; resolve(c); }
      while (buf.length >= 2) {
        let n = buf[1] & 0x7f, i = 2;
        if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); i = 4; } else if (n === 127) { if (buf.length < 10) return; n = buf.readUInt32BE(6); i = 10; }
        if (buf.length < i + n) return;
        if ((buf[0] & 0x0f) === 2) msgs.push(buf.slice(i, i + n));
        buf = buf.slice(i + n);
      }
    });
    s.on("close", () => { c.closed = true; if (head) resolve(c); });
    s.on("error", () => {});
  });
}
const kinds = (c) => c.msgs.map((m) => String.fromCharCode(m[0]));
function lastPixel(c) {
  const v = c.msgs.filter((m) => m[0] === 86).pop(); if (!v) return null;
  const w = v.readUInt16LE(1), h = v.readUInt16LE(3), px = zlib.inflateSync(v.slice(9)), q = px.readUInt16LE(2 * ((h >> 1) * w + (w >> 1)));
  return [((q >> 11) & 31) << 3, ((q >> 5) & 63) << 2, (q & 31) << 3];
}

(async () => {
  const S = createServer({ port: PORT, webDir: path.join(__dirname, "..", "..", "web"), dataDir: path.join(T, "data"), mediaRoots: [M], mpv: "/nonexistent", retroarch: "/nonexistent", version: "test", voisins: false, retroHelper: HELPER });
  await S.start(); await wait(300);
  for (let i = 0; i < 50 && !S.lib.t; i++) await wait(100);
  const items = (await get("/api/library")).items, jeu = items.find((x) => x.kind === "game" && x.sys === "nes"), n64 = items.find((x) => x.kind === "game" && x.sys === "n64");
  check(jeu && n64, "les deux jeux d'essai sont dans la bibliothèque");
  const e = await get("/api/retro?sys=nes");
  check(e.ok && e.coeur, "/api/retro : un cœur NES trouvé sur cette machine (" + e.coeur + ")");
  check((await get("/api/retro?sys=n64")).ok === false, "/api/retro : pas de jeu en flux pour la Nintendo 64");

  const c = await ws(`/api/retro/flux?id=${jeu.id}`);
  check(c.status === 101, "WebSocket ouvert (la TV elle-même)");
  await wait(1500);
  const info = c.msgs[0] && c.msgs[0][0] === 73 ? JSON.parse(c.msgs[0].slice(1)) : null;
  check(info && info.rate > 8000 && info.fps > 50, "informations : images/s et fréquence du son");
  const nv = kinds(c).filter((k) => k === "V").length, na = kinds(c).filter((k) => k === "A").length;
  check(nv > 40, `des images arrivent (${nv} en 1,5 s)`);
  const p1 = lastPixel(c); await wait(400); const p2 = lastPixel(c);
  check(p1 && p2 && JSON.stringify(p1) !== JSON.stringify(p2), `l'image bouge (couleur qui change : ${JSON.stringify(p1)} → ${JSON.stringify(p2)})`);
  const sons = Buffer.concat(c.msgs.filter((m) => m[0] === 65).map((m) => m.slice(1)));
  let fort = 0; for (let i = 0; i + 1 < sons.length; i += 2) fort = Math.max(fort, Math.abs(sons.readInt16LE(i)));
  check(na > 20 && fort > 1000, `le son arrive et n'est pas silencieux (crête ${fort})`);
  c.send(Buffer.from([75, 0, 1]));   // « K » : bit 8 = A
  await wait(300); const pv = lastPixel(c);
  check(pv && pv[1] > pv[0] && pv[1] > pv[2], `la touche A répond : fond vert ${JSON.stringify(pv)}`);
  c.send(Buffer.from([75, 0, 0]));
  c.send(Buffer.from([80, 1, 0])); await wait(300); const avant = c.msgs.length; await wait(500);
  check(c.msgs.length - avant <= 1, "pause : plus d'images");
  c.send(Buffer.from([80, 0, 0])); await wait(400);
  check(c.msgs.length - avant > 10, "reprise : les images reviennent");
  c.close(); await wait(800);
  check(spawnSync("pgrep", ["-f", HELPER]).status !== 0, "fermeture : le jeu s'arrête (plus de processus)");

  const inconnu = await ws(`/api/retro/flux?id=nimporte`); await wait(300);
  check(inconnu.msgs.length && inconnu.msgs[0][0] === 69, "jeu inconnu : message d'erreur");
  const sans = await ws(`/api/retro/flux?id=${n64.id}`); await wait(300);
  check(sans.msgs.length && sans.msgs[0][0] === 69 && /flux/.test(String(sans.msgs[0].slice(1))), "console sans cœur : message clair (" + (sans.msgs[0] ? String(sans.msgs[0].slice(1)) : "") + ")");
  if (lan) {
    const dehors = await ws(`/api/retro/flux?id=${jeu.id}`, lan.address);
    check(dehors.status === 401, "depuis le réseau sans appareil relié : refusé (401)");
  }
  await S.stop(); fs.rmSync(T, { recursive: true, force: true });
  console.log(`Jeux en flux : ${ok} OK, ${ko} échec(s)`);
  process.exit(ko ? 1 : 0);
})();
