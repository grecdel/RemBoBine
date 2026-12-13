// Rembobine — un jeu rétro joué « en flux » : le serveur de la maison fait tourner le jeu (petit hôte libretro
// sans fenêtre, app/retro/rbb_retro.c) et envoie ses images et son son à un écran, qui renvoie les touches.
// Rien ne s'ouvre en plein écran sur la machine : l'écran qui a demandé le jeu l'affiche où il veut.
//
//   WebSocket /api/retro/flux?id=<jeu>   (mêmes règles d'accès que le reste de l'API : la TV elle-même ou un appareil relié)
//   serveur → écran (binaire) : « I » + JSON {w, h, fps, rate, coeur} ; « V » + largeur, hauteur (u16) + taille (u32)
//     + pixels RGB 8 bits par couleur (3 octets par pixel), compressés (zlib) ; « A » + son 16 bits stéréo ; « E » + texte (erreur) ; « F » (fin)
//   écran → serveur : 3 octets « K » + u16 (touches de la manette 1) ou « P » + 1/0 (pause / reprise)
//   GET /api/retro?sys=<console> : ce que cette machine sait faire tourner (cœur trouvé ou non)
//
// Les cœurs libretro viennent de la machine (Rembobine OS : paquets libretro-* de l'image ; PC : RetroArch installé,
// ou dossier Rembobine/Emulateurs/cores). Les BIOS viennent du dossier BIOS du propriétaire : jamais téléchargés.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto"), zlib = require("zlib");
const { spawn } = require("child_process");

// console → cœurs essayés dans l'ordre (noms de fichiers sans « _libretro.so »)
const CORES = {
  nes: ["nestopia", "fceumm", "mesen", "quicknes"], snes: ["snes9x", "snes9x2010", "bsnes"], gb: ["gambatte", "sameboy", "gearboy", "mgba"],
  gbc: ["gambatte", "sameboy", "gearboy", "mgba"], gba: ["mgba", "vbam", "vba_next"], md: ["genesis_plus_gx", "picodrive"], sms: ["genesis_plus_gx", "picodrive"],
  gg: ["genesis_plus_gx", "picodrive"], "32x": ["picodrive"], pce: ["mednafen_pce_fast", "mednafen_pce"], a26: ["stella2014", "stella"], a78: ["prosystem"],
  ngp: ["mednafen_ngp"], ws: ["mednafen_wswan"], vb: ["mednafen_vb"]
};
const MAX_SESSIONS = 2;
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

function createRetro(o = {}) {
  const sessions = new Set();
  const ext = process.platform === "win32" ? ".dll" : process.platform === "darwin" ? ".dylib" : ".so";
  function coreDirs() {
    const d = [];
    if (process.env.REMBOBINE_RETRO_CORES) d.push(...process.env.REMBOBINE_RETRO_CORES.split(path.delimiter));
    if (o.coresDir) d.push(o.coresDir);
    for (const r of o.roots ? o.roots() : []) d.push(path.join(r, "Emulateurs", "cores"));
    if (process.platform === "linux") {
      const tri = process.arch === "arm64" ? "aarch64-linux-gnu" : process.arch === "x64" ? "x86_64-linux-gnu" : "";
      if (tri) d.push(`/usr/lib/${tri}/libretro`);
      d.push("/usr/lib/libretro", "/usr/local/lib/libretro", path.join(os.homedir(), ".config", "retroarch", "cores"));
    }
    return d;
  }
  function coreFor(sys) {
    for (const c of CORES[sys] || []) for (const d of coreDirs()) { const f = path.join(d, c + "_libretro" + ext); try { if (fs.statSync(f).isFile()) return { name: c, file: f }; } catch (_) {} }
    return null;
  }
  function helper() {
    const c = [process.env.REMBOBINE_RETRO, o.helper, path.join(__dirname, "..", "retro", process.arch === "arm64" ? "rbb-retro.arm64" : "rbb-retro"),
      process.resourcesPath ? path.join(process.resourcesPath, "retro", process.arch === "arm64" ? "rbb-retro.arm64" : "rbb-retro") : ""].filter(Boolean);
    return c.find((f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } }) || "";
  }
  function biosDir() {
    for (const r of o.roots ? o.roots() : []) { const d = path.join(r, "BIOS"); try { if (fs.statSync(d).isDirectory()) return d; } catch (_) {} }
    const d = path.join(o.dataDir || os.tmpdir(), "retro", "systeme"); fs.mkdirSync(d, { recursive: true }); return d;
  }
  function etat(sys) {
    const h = helper(), c = coreFor(sys);
    if (!h) return { ok: false, err: "Le lecteur de jeux en flux n'est pas installé sur cette machine." };
    if (!CORES[sys]) return { ok: false, err: "Cette console ne se joue pas encore en flux." };
    if (!c) return { ok: false, err: "Aucun émulateur (cœur libretro) pour cette console sur cette machine." };
    return { ok: true, coeur: c.name };
  }

  // ---------- WebSocket : le strict nécessaire (RFC 6455), sans bibliothèque ----------
  function wsSend(sock, buf) {
    if (sock.destroyed) return;
    const n = buf.length; let h;
    if (n < 126) h = Buffer.from([0x82, n]);
    else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x82; h[1] = 126; h.writeUInt16BE(n, 2); }
    else { h = Buffer.alloc(10); h[0] = 0x82; h[1] = 127; h.writeUInt32BE(0, 2); h.writeUInt32BE(n, 6); }
    sock.write(Buffer.concat([h, buf]));
  }
  function wsReader(sock, onMsg, onClose) {
    let b = Buffer.alloc(0);
    sock.on("data", (d) => {
      b = Buffer.concat([b, d]);
      while (b.length >= 2) {
        const op = b[0] & 0x0f, masked = b[1] & 0x80; let n = b[1] & 0x7f, i = 2;
        if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); i = 4; } else if (n === 127) { if (b.length < 10) return; n = b.readUInt32BE(6); i = 10; }
        if (!masked || n > 4096) return sock.destroy();   // un écran envoie toujours masqué, et seulement de petits messages
        if (b.length < i + 4 + n) return;
        const m = b.slice(i, i + 4), p = Buffer.from(b.slice(i + 4, i + 4 + n)); for (let k = 0; k < n; k++) p[k] ^= m[k & 3];
        b = b.slice(i + 4 + n);
        if (op === 8) { onClose(); return sock.end(Buffer.from([0x88, 0])); }
        if (op === 9) { sock.write(Buffer.concat([Buffer.from([0x8a, p.length]), p])); continue; }
        if (op === 2 || op === 1) onMsg(p);
      }
    });
  }

  // appelé par le serveur sur « upgrade » ; who = l'appareil reconnu (ou null)
  function upgrade(req, sock, url, W, game) {
    const refuse = (code, txt) => { sock.end(`HTTP/1.1 ${code} ${txt}\r\nConnection: close\r\n\r\n`); };
    if (!W) return refuse(401, "Unauthorized");
    const key = req.headers["sec-websocket-key"];
    if (!key || String(req.headers.upgrade || "").toLowerCase() !== "websocket") return refuse(400, "Bad Request");
    const acc = crypto.createHash("sha1").update(key + GUID).digest("base64");
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
    sock.setNoDelay(true);
    const fail = (t) => { wsSend(sock, Buffer.concat([Buffer.from("E"), Buffer.from(t)])); setTimeout(() => sock.end(), 100); };
    const it = game(url.searchParams.get("id"));
    if (!it) return fail("Jeu introuvable.");
    const e = etat(it.sys); if (!e.ok) return fail(e.err);
    if (sessions.size >= MAX_SESSIONS) return fail("Trop de jeux en flux en même temps sur cette machine.");
    const c = coreFor(it.sys), saves = path.join(o.dataDir || os.tmpdir(), "retro", "sauvegardes"); fs.mkdirSync(saves, { recursive: true });
    const srm = path.join(saves, String(it.id).replace(/[^\w.-]/g, "_") + ".srm");
    const p = spawn(helper(), [c.file, it.file, biosDir(), srm], { stdio: ["pipe", "pipe", "pipe"] });
    const s = { p, sock }; sessions.add(s);
    let buf = Buffer.alloc(0), err = "", fini = false;
    const stop = () => { if (fini) return; fini = true; sessions.delete(s); try { p.stdin.write("Q\0\0"); } catch (_) {} setTimeout(() => { try { p.kill("SIGKILL"); } catch (_) {} }, 3000); };
    p.stderr.on("data", (d) => { if (err.length < 2000) err += d; });
    p.stdin.on("error", () => {});
    p.stdout.on("data", (d) => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      while (buf.length >= 5) {
        const t = String.fromCharCode(buf[0]), n = buf.readUInt32LE(1); if (buf.length < 5 + n) break;
        const m = buf.slice(5, 5 + n); buf = buf.slice(5 + n);
        if (t === "I") wsSend(sock, Buffer.concat([Buffer.from("I"), Buffer.from(JSON.stringify({ w: m.readUInt16LE(0), h: m.readUInt16LE(2), fps: m.readUInt32LE(4) / 1000, rate: m.readUInt32LE(8), coeur: c.name, titre: it.title || "" }))]));
        else if (t === "V") {
          // (une seule image en attente : si l'écran ne suit pas, on saute des images plutôt que de prendre du retard)
          if (sock.writableLength > 600000) continue;
          // (RGB565 de l'hôte → RGB 3 octets : un format que tout écran lit pareil ; zlib le resserre)
          const np = (m.length - 4) >> 1, rgb = Buffer.allocUnsafe(np * 3);
          for (let i = 0, j = 0; i < np; i++, j += 3) { const q = m[4 + 2 * i] | (m[5 + 2 * i] << 8), r = q >> 11, g = (q >> 5) & 63, b = q & 31; rgb[j] = (r << 3) | (r >> 2); rgb[j + 1] = (g << 2) | (g >> 4); rgb[j + 2] = (b << 3) | (b >> 2); }
          const z = zlib.deflateSync(rgb, { level: 1 }), h = Buffer.alloc(9); h[0] = 86; m.copy(h, 1, 0, 4); h.writeUInt32LE(rgb.length, 5);
          wsSend(sock, Buffer.concat([h, z]));
        } else if (t === "A") { if (sock.writableLength < 1200000) wsSend(sock, Buffer.concat([Buffer.from("A"), m])); }
        else if (t === "E") fail(String(m));
      }
    });
    p.on("close", (code) => { const voulu = fini; stop(); if (!sock.destroyed) { wsSend(sock, Buffer.from(code && !voulu ? "E" + (err.trim().slice(-300) || "Le jeu s'est arrêté.") : "F")); setTimeout(() => sock.end(), 100); } });
    p.on("error", () => { stop(); fail("Le lecteur de jeux en flux n'a pas pu démarrer."); });
    wsReader(sock, (msg) => { if (msg.length === 3 && (msg[0] === 75 || msg[0] === 80)) { try { p.stdin.write(msg); } catch (_) {} } }, stop);
    sock.on("close", stop); sock.on("error", stop);
    if (o.log) o.log("info", `jeu en flux : ${it.title || it.id} (${c.name})`);
  }
  function stopAll() { for (const s of sessions) { try { s.p.kill("SIGKILL"); } catch (_) {} try { s.sock.destroy(); } catch (_) {} } sessions.clear(); }
  return { etat, upgrade, stopAll, coreFor, helper, sessions };
}
module.exports = { createRetro, CORES };
