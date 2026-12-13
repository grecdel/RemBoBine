(() => {
  // ===== Noël : guirlandes interactives (8 programmes, puce musicale) et Père Noël animé, cliquables =====
  // Les mélodies sont des airs de Noël du DOMAINE PUBLIC, écrits note à note (« nom+octave:durée », R = silence) et
  // joués par une petite puce synthétisée (son de guirlande musicale). Volume modéré, tout se tait pendant un film,
  // un disque ou une fenêtre ouverte. Le programme choisi est gardé pour la journée (stockage local).
  const MEL = [
    ["Vive le vent", 0.3, "E5:1 E5:1 E5:2 E5:1 E5:1 E5:2 E5:1 G5:1 C5:1.5 D5:0.5 E5:4 F5:1 F5:1 F5:1.5 F5:0.5 F5:1 E5:1 E5:1 E5:0.5 E5:0.5 E5:1 D5:1 D5:1 E5:1 D5:2 G5:2 E5:1 E5:1 E5:2 E5:1 E5:1 E5:2 E5:1 G5:1 C5:1.5 D5:0.5 E5:4 F5:1 F5:1 F5:1 F5:1 F5:1 E5:1 E5:1 E5:0.5 E5:0.5 G5:1 G5:1 F5:1 D5:1 C5:4"],
    ["Douce nuit", 0.24, "G5:1.5 A5:0.5 G5:1 E5:3 G5:1.5 A5:0.5 G5:1 E5:3 D6:2 D6:1 B5:3 C6:2 C6:1 G5:3 A5:2 A5:1 C6:1.5 B5:0.5 A5:1 G5:1.5 A5:0.5 G5:1 E5:3 A5:2 A5:1 C6:1.5 B5:0.5 A5:1 G5:1.5 A5:0.5 G5:1 E5:3 D6:2 D6:1 F6:1.5 D6:0.5 B5:1 C6:3 E6:3 C6:1 G5:1 E5:1 G5:1.5 F5:0.5 D5:1 C5:6"],
    ["Mon beau sapin", 0.42, "D5:1 G5:0.75 G5:0.25 G5:1.5 A5:0.5 B5:0.75 B5:0.25 B5:1.5 B5:0.5 A5:0.5 B5:0.5 C6:1 F#5:1 A5:1 G5:1 D5:1 G5:0.75 G5:0.25 G5:1.5 A5:0.5 B5:0.75 B5:0.25 B5:1.5 B5:0.5 A5:0.5 B5:0.5 C6:1 F#5:1 A5:1 G5:2"],
    ["We wish you a merry Christmas", 0.36, "D5:1 G5:1 G5:0.5 A5:0.5 G5:0.5 F#5:0.5 E5:1 E5:1 E5:1 A5:1 A5:0.5 B5:0.5 A5:0.5 G5:0.5 F#5:1 D5:1 D5:1 B5:1 B5:0.5 C6:0.5 B5:0.5 A5:0.5 G5:1 E5:1 D5:0.5 D5:0.5 E5:1 A5:1 F#5:1 G5:3"],
    ["Noël gallois", 0.3, "C6:1.5 A#5:0.5 A5:1 G5:1 F5:1 G5:1 A5:1 F5:1 G5:0.5 A5:0.5 A#5:0.5 G5:0.5 A5:1.5 G5:0.5 F5:1 E5:1 F5:2 C6:1.5 A#5:0.5 A5:1 G5:1 F5:1 G5:1 A5:1 F5:1 G5:0.5 A5:0.5 A#5:0.5 G5:0.5 A5:1.5 G5:0.5 F5:1 E5:1 F5:2"]];
  const DEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const notes = (i) => { const [, u, s] = MEL[i % MEL.length];
    return s.split(" ").map(tk => { const [n, d] = tk.split(":"); if (n === "R") return [-1, d * u]; const sh = n[1] === "#"; return [12 * (+n.slice(sh ? 2 : 1) + 1) + DEMI[n[0]] + (sh ? 1 : 0), d * u]; }); };
  const PROGS = ["Fixe", "Clignotant", "Scintillement", "Vague", "Chenillard", "Lent fondu", "Étoiles filantes", "Combinaison"];
  const CLE = "rembobine.noelGuirlande";
  const jour = () => new Date().toDateString();
  // air : 0..4 = cet air-là en boucle, 5 = tous les airs à la suite en boucle (k = celui qui joue) ; gardé pour la journée
  const lire = () => { try { const v = JSON.parse(localStorage.getItem(CLE) || "{}"); if (v.j === jour()) { if (v.v !== 2) { v.v = 2; v.air = 5; v.k = 0; } return v; } } catch (_) {} return { j: jour(), v: 2, p: 2, on: true, mus: false, air: 0, k: 0 }; };
  const ecrire = (v) => { try { localStorage.setItem(CLE, JSON.stringify(v)); } catch (_) {} };
  let st = lire();
  const appliquer = () => { const s = document.getElementById("salon"); if (!s) return;
    for (let k = 0; k < PROGS.length; k++) s.classList.toggle("nj-p" + k, st.on && st.p === k);
    s.classList.toggle("nj-off", !st.on); };

  // --- la puce musicale : une note carrée à la fois (comme une vraie guirlande musicale) ---
  const puce = { tm: 0, i: 0, seq: null, voix: "puce", fin: null };
  const silence = () => (typeof overlayOpen === "function" && overlayOpen()) || (typeof music !== "undefined" && music.on) || document.hidden || !document.getElementById("salon");
  function jouer(air, voix, fin) {
    arreter(); const ctx = roomCtx(); if (!ctx) return;
    puce.seq = notes(air); puce.i = 0; puce.voix = voix; puce.fin = fin || null;
    const pas = () => {
      if (!puce.seq) return;
      if (silence()) { puce.tm = setTimeout(pas, 600); return; }
      if (puce.i >= puce.seq.length) { const f = puce.fin; puce.seq = null; if (f) f(); return; }
      const [m, d] = puce.seq[puce.i++]; const v = C("soundVol", 50) / 100;
      if (m >= 0) { const t = ctx.currentTime + 0.01, f = 440 * Math.pow(2, (m - 69) / 12);
        if (puce.voix === "puce") tone(ctx, t, f, d * 0.85, "square", v * 0.022);
        else { tone(ctx, t, f, d * 0.9, "triangle", v * 0.05); tone(ctx, t, f * 2, d * 0.5, "square", v * 0.008); } }
      puce.tm = setTimeout(pas, d * 1000);
    };
    pas();
  }
  function arreter() { clearTimeout(puce.tm); puce.seq = null; }
  const TOUS = MEL.length;
  const nomAir = (a) => a >= TOUS ? "tous à la suite" : `« ${MEL[a][0]} »`;
  const boucle = () => { if (!(st.mus && st.on)) return;
    const a = st.air >= TOUS ? (st.k || 0) % TOUS : st.air;
    jouer(a, "puce", () => { if (st.air >= TOUS) { st.k = (a + 1) % TOUS; ecrire(st); } puce.tm = setTimeout(boucle, 1600); }); };

  // --- les gestes (cliquer sur le sapin, sur le boîtier, sur le Père Noël) ---
  FETES2D_ACT["sapin"] = () => {
    if (!st.on) { st.on = true; st.p = 0; } else if (st.p < PROGS.length - 1) st.p++; else st.on = false;
    ecrire(st); appliquer(); playRoom("switch");
    toast(st.on ? `Guirlandes : programme ${st.p + 1} sur 8, « ${PROGS[st.p]} ». Clique encore pour le suivant.` : "Guirlandes éteintes. Clique sur le sapin pour les rallumer.");
    if (!st.on) arreter(); else if (st.mus && !puce.seq) boucle();
  };
  // la puce : choisir l'air (5 airs puis « tous à la suite », en boucle) ; elle se met à jouer si elle était coupée
  FETES2D_ACT["puce"] = () => {
    if (!st.on) { toast("Les guirlandes sont éteintes : allume-les d'abord (clic sur le sapin)."); return; }
    if (st.mus) { st.air = (st.air + 1) % (TOUS + 1); st.k = 0; }
    st.mus = true; ecrire(st); playRoom("switch"); boucle();
    toast(`Air : ${nomAir(st.air)}, en boucle`);   // (court : sur téléphone, un message plus long couvrait la puce)
  };
  // le petit interrupteur : couper / remettre la musique (l'air choisi est gardé)
  FETES2D_ACT["pucestop"] = () => {
    if (!st.on) { toast("Les guirlandes sont éteintes : allume-les d'abord (clic sur le sapin)."); return; }
    st.mus = !st.mus; ecrire(st); playRoom("switch");
    if (st.mus) { boucle(); toast(`Musique : ${nomAir(st.air)}`); } else { arreter(); toast("Musique coupée"); }
  };
  let pn = 0;
  FETES2D_ACT["perenoel"] = (el) => {
    if (el.classList.contains("nj-go")) return;
    el.classList.add("nj-go"); playRoom("bells");
    const bulle = el.querySelector(".nj-bulle"); if (bulle) bulle.style.opacity = 1;
    setTimeout(() => { arreter(); jouer(pn++ % MEL.length, "jouet", null); }, 1400);
    setTimeout(() => { arreter(); el.classList.remove("nj-go"); if (bulle) bulle.style.opacity = 0; if (st.mus && st.on) boucle(); }, 9500);
  };
  setTimeout(() => { appliquer(); if (st.mus && st.on) boucle(); }, 800);

  // --- dessins ---
  const boitier = () => `<g ${hsAttrs("fx:pucestop", 1630, 598, 574, "Couper ou remettre la musique des guirlandes")}><g transform="translate(1630 604)"><rect x="-14" y="-24" width="28" height="30" fill="transparent"/>
      <path d="M10 -4 Q24 -6 33 -8" stroke="#1e3a22" stroke-width="1.6" fill="none"/>
      <rect x="-10" y="-11" width="20" height="11" rx="2" fill="#e9e6df" stroke="#9a968e"/><rect x="-3" y="-15" width="6" height="6" rx="1" fill="#2a2d33"/></g></g>
    <g ${hsAttrs("fx:puce", 1676, 596, 570, "La puce musicale des guirlandes : choisir l'air")}><g transform="translate(1676 604)"><rect x="-22" y="-30" width="44" height="36" fill="transparent"/>
      <path d="M8 -6 Q40 -14 70 -26" stroke="#1e3a22" stroke-width="1.6" fill="none"/>
      <rect x="-13" y="-17" width="26" height="17" rx="3" fill="#2a2d33" stroke="#555a62"/><circle cx="-5" cy="-9" r="3.4" fill="#d4142a" class="nj-led"/><rect x="2" y="-12" width="7" height="6" rx="1" fill="#e8c15a"/><path d="M3 -3 h5" stroke="#8a8d94"/></g></g>`;
  const pereNoel = () => {
    const r = "#b3121f", b = "#f4f1ea", p = "#f2d2b6";
    return `<g ${hsAttrs("fx:perenoel", 856, 552, 500, "Le Père Noël animé : appuyer sur son bouton")}><g transform="translate(856 602)"><rect x="-40" y="-118" width="80" height="124" fill="transparent"/><g class="nj-rock">
      <path d="M-34 0 Q0 10 34 0" stroke="#6b3f22" stroke-width="4" fill="none"/><rect x="-26" y="-34" width="4" height="34" fill="#7a4a2e"/><rect x="22" y="-34" width="4" height="34" fill="#7a4a2e"/>
      <rect x="-28" y="-38" width="56" height="6" rx="2" fill="#8a5632"/><rect x="18" y="-92" width="8" height="58" rx="3" fill="#7a4a2e"/>
      <ellipse cx="0" cy="-54" rx="18" ry="20" fill="${r}"/><rect x="-18" y="-50" width="36" height="5" fill="#1a1414"/><rect x="-4" y="-51" width="8" height="7" fill="#e8c15a"/>
      <path d="M-14 -38 l-14 2 l0 16 l7 0 l1 -12 Z M6 -38 l-12 2 l-2 16 l7 0 l2 -12 Z" fill="${r}"/><rect x="-32" y="-22" width="11" height="7" rx="2" fill="#1a1414"/><rect x="-12" y="-22" width="11" height="7" rx="2" fill="#1a1414"/>
      <g class="nj-bras"><path d="M-14 -66 q-12 10 -10 24" stroke="${r}" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="-24" cy="-40" r="4.5" fill="${b}"/></g>
      <path d="M14 -66 q10 10 6 22" stroke="${r}" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="20" cy="-42" r="4.5" fill="${b}"/>
      <g class="nj-tete"><circle cx="0" cy="-80" r="11" fill="${p}"/><path d="M-11 -80 Q-12 -62 0 -60 Q12 -62 11 -80 Q6 -73 0 -74 Q-6 -73 -11 -80 Z" fill="${b}"/>
        <circle cx="-4" cy="-82" r="1.4" fill="#222"/><circle cx="4" cy="-82" r="1.4" fill="#222"/><circle cx="0" cy="-78" r="2.2" fill="#e8907c"/>
        <path d="M-12 -86 Q-2 -108 16 -96 L10 -88 Z" fill="${r}"/><rect x="-13" y="-89" width="25" height="5" rx="2.5" fill="${b}"/><circle cx="16" cy="-96" r="3.4" fill="${b}"/></g>
      <circle cx="-18" cy="-36" r="3" fill="#2fa86a"/></g>
      <g class="nj-bulle" style="opacity:0"><rect x="-104" y="-132" width="90" height="26" rx="8" fill="#fffdf6" stroke="#c4122f"/><path d="M-30 -106 l14 10 l-6 -10 Z" fill="#fffdf6" stroke="#c4122f"/>
        <text x="-59" y="-123" text-anchor="middle" font-size="9" font-weight="700" fill="#8f1d24">Ho ho ho !</text><text x="-59" y="-111" text-anchor="middle" font-size="8.5" fill="#8f1d24">Joyeux Noël !</text></g></g></g>`;
  };

  FETES2D["saison:noel"] = {
    replaces: false,
    css: `#salon.nj-off .bulb,#salon.nj-off .twk,#salon.nj-off .wave{animation:none!important;opacity:.12}
      #salon.nj-p0 .bulb,#salon.nj-p0 .twk,#salon.nj-p0 .wave{animation:none!important;opacity:1}
      #salon.nj-p1 .bulb,#salon.nj-p1 .twk,#salon.nj-p1 .wave{animation:bulb 1.1s steps(1) infinite!important}
      #salon.nj-p2 .bulb,#salon.nj-p2 .wave{animation:twk 2.4s ease-in-out infinite!important}
      #salon.nj-p3 .bulb,#salon.nj-p3 .twk,#salon.nj-p3 .wave{animation:wave 2.4s linear infinite!important}
      #salon.nj-p4 .bulb,#salon.nj-p4 .twk,#salon.nj-p4 .wave{animation:wave .9s linear infinite!important}
      #salon.nj-p5 .bulb,#salon.nj-p5 .twk,#salon.nj-p5 .wave{animation:njFonde 5s ease-in-out infinite!important}
      #salon.nj-p6 .bulb,#salon.nj-p6 .twk,#salon.nj-p6 .wave{animation:njFile 3.2s ease-in infinite!important}
      @keyframes njFonde{0%,100%{opacity:.25}50%{opacity:1}}@keyframes njFile{0%,80%,100%{opacity:.3}85%{opacity:1}}
      #salon.nj-off .starglow{opacity:.15}.nj-led{animation:bulb 1.6s steps(1) infinite}#salon.nj-off .nj-led{animation:none;opacity:.25}
      .nj-rock{transform-box:view-box;transform-origin:856px 602px}.nj-go .nj-rock{animation:njRock 1.6s ease-in-out 5 alternate}
      .nj-tete{transform-box:fill-box;transform-origin:50% 90%}.nj-go .nj-tete{animation:njTete 2.2s ease-in-out 4 alternate}
      .nj-bras{transform-box:fill-box;transform-origin:80% 0}.nj-go .nj-bras{animation:njSalut .45s ease-in-out 16 alternate}
      .nj-bulle{transition:opacity .4s}
      @keyframes njRock{from{transform:rotate(-4deg)}to{transform:rotate(4deg)}}@keyframes njTete{from{transform:rotate(-12deg)}to{transform:rotate(12deg)}}
      @keyframes njSalut{from{transform:rotate(100deg)}to{transform:rotate(150deg)}}
      @media (prefers-reduced-motion: reduce){.nj-go .nj-rock,.nj-go .nj-tete,.nj-go .nj-bras,.nj-led{animation:none!important}}`,
    wall: (c) => (setTimeout(appliquer, 0), xmasTreeHere()) ? `<g ${hsAttrs("fx:sapin", 1790, 380, 130, "Le sapin : changer l'éclairage des guirlandes")}><rect x="1700" y="140" width="178" height="450" fill="transparent"/></g>` : "",
    front: (c) => xmasTreeHere() ? boitier() + pereNoel() : ""
  };
})();
