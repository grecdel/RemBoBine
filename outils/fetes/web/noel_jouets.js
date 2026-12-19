(() => {
  // ===== Noël : guirlandes interactives (8 programmes, puce musicale) et Père Noël animé, cliquables =====
  // Le sapin lui-même n'est PAS cliquable (décision du propriétaire : il recouvrait l'interrupteur du meuble à jeux) ;
  // on clique sur la guirlande (tracés dorés du sapin) et sur son boîtier posé au sol.
  // Boîtier : « lumière + musique » → « lumière seule » → « éteint ». Avec la musique, les lumières suivent les notes
  // de l'air joué (chaque note allume doucement un groupe d'ampoules, fondu court : pas d'effet stroboscope) ; en
  // lumière seule, le programme choisi sert de rythme (doux). « Réduire les animations » : lumières fixes.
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
  // mode : "mus" (lumière + musique), "lum" (lumière seule), "off" (éteint) ; st.on / st.mus en découlent
  const MODES = ["mus", "lum", "off"];
  const regle = (v) => { v.on = v.mode !== "off"; v.mus = v.mode === "mus"; return v; };
  const lire = () => { try { const v = JSON.parse(localStorage.getItem(CLE) || "{}"); if (v.j === jour()) { if (!(v.v >= 2)) { v.air = 5; v.k = 0; } if (!(v.v >= 3)) v.mode = v.on === false ? "off" : v.mus ? "mus" : "lum"; v.v = 3; if (!MODES.includes(v.mode)) v.mode = "lum"; return regle(v); } } catch (_) {} return regle({ j: jour(), v: 3, p: 2, mode: "lum", air: 0, k: 0 }); };
  const ecrire = (v) => { try { localStorage.setItem(CLE, JSON.stringify(regle(v))); } catch (_) {} };
  let st = lire();
  const calme = () => document.body.classList.contains("reduce-motion") || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const appliquer = () => { const s = document.getElementById("salon"); if (!s) return;
    for (let k = 0; k < PROGS.length; k++) s.classList.toggle("nj-p" + k, st.on && st.p === k);
    s.classList.toggle("nj-off", !st.on); if (!st.on) rythme(null); };
  // les lumières en rythme : une note = un groupe d'ampoules (selon sa hauteur) qui s'allume en fondu, les autres
  // restent à mi-lueur ; un silence = tout à mi-lueur ; null = fin du rythme (le programme reprend)
  let groupe = 0;
  function rythme(m, d) { const s = document.getElementById("salon"); if (!s) return;
    if (m === null || !st.on || calme()) { s.classList.remove("nj-beat"); return; }
    s.classList.add("nj-beat");
    const fondu = Math.max(0.08, Math.min(0.3, (d || 0.3) * 0.45)).toFixed(2) + "s";
    s.style.setProperty("--njF", fondu);
    if (m < 0) { ["--njA", "--njB", "--njC"].forEach(k => s.style.setProperty(k, ".5")); return; }
    groupe = (groupe + 1 + (m % 2)) % 3;
    ["--njA", "--njB", "--njC"].forEach((k, i) => s.style.setProperty(k, i === groupe ? "1" : ".38"));
    s.style.setProperty("--njS", (0.55 + Math.min(1, d / 1.2) * 0.45).toFixed(2)); }

  // --- la puce musicale : une note carrée à la fois (comme une vraie guirlande musicale) ---
  const puce = { tm: 0, i: 0, seq: null, voix: "puce", fin: null };
  // muet aussi pour un invité et en télécommande (comme les autres sons fabriqués par la page)
  const muet = () => { try { return jingleGuest() || jingleRemote(); } catch (_) { return false; } };
  const silence = () => (typeof overlayOpen === "function" && overlayOpen()) || (typeof music !== "undefined" && music.on) || document.hidden || !document.getElementById("salon") || muet();
  function jouer(air, voix, fin) {
    arreter(); const ctx = roomCtx(); if (!ctx) return;
    puce.seq = notes(air); puce.i = 0; puce.voix = voix; puce.fin = fin || null;
    const pas = () => {
      if (!puce.seq) return;
      if (silence()) { rythme(null); puce.tm = setTimeout(pas, 600); return; }
      if (puce.i >= puce.seq.length) { const f = puce.fin; puce.seq = null; rythme(null); if (f) f(); return; }
      // volume : « Volume des sons » × « Volume général »
      const [m, d] = puce.seq[puce.i++]; const v = C("soundVol", 50) / 100 * Math.max(0, Math.min(100, +C("vol", 80) || 0)) / 100;
      rythme(m, d);
      if (m >= 0) { const t = ctx.currentTime + 0.01, f = 440 * Math.pow(2, (m - 69) / 12);
        if (puce.voix === "puce") tone(ctx, t, f, d * 0.85, "square", v * 0.022);
        else { tone(ctx, t, f, d * 0.9, "triangle", v * 0.05); tone(ctx, t, f * 2, d * 0.5, "square", v * 0.008); } }
      puce.tm = setTimeout(pas, d * 1000);
    };
    pas();
  }
  function arreter() { clearTimeout(puce.tm); puce.seq = null; rythme(null); }
  const TOUS = MEL.length;
  const nomAir = (a) => a >= TOUS ? "tous à la suite" : `« ${MEL[a][0]} »`;
  const boucle = () => { if (!(st.mus && st.on)) return;
    const a = st.air >= TOUS ? (st.k || 0) % TOUS : st.air;
    jouer(a, "puce", () => { if (st.air >= TOUS) { st.k = (a + 1) % TOUS; ecrire(st); } puce.tm = setTimeout(boucle, 1600); }); };

  // --- les gestes (la guirlande, le boîtier au sol et sa puce, le Père Noël) ---
  const mode = (m) => { st.mode = m; ecrire(st); appliquer(); if (st.mus) { if (!puce.seq) boucle(); } else arreter(); };
  // le boîtier : lumière + musique → lumière seule → éteint
  FETES2D_ACT["pucestop"] = () => {
    mode(MODES[(MODES.indexOf(st.mode) + 1) % MODES.length]); playRoom("switch");
    toast(st.mus ? `Guirlande : lumière + musique, ${nomAir(st.air)}` : st.on ? "Guirlande : lumière seule, sans son" : "Guirlande éteinte");
  };
  // la guirlande : allumée en musique = air suivant ; en lumière seule = programme suivant ; éteinte = on l'allume (sans son)
  FETES2D_ACT["guirlande"] = () => {
    playRoom("switch");
    if (!st.on) { mode("lum"); toast(`Guirlande allumée, sans son : « ${PROGS[st.p]} »`); return; }
    if (st.mus) { st.air = (st.air + 1) % (TOUS + 1); st.k = 0; ecrire(st); arreter(); boucle(); toast(`Air : ${nomAir(st.air)}`); return; }
    st.p = (st.p + 1) % PROGS.length; ecrire(st); appliquer(); toast(`Lumières : « ${PROGS[st.p]} » (${st.p + 1} sur 8)`);
  };
  FETES2D_ACT["sapin"] = FETES2D_ACT["guirlande"];   // (ancien nom du geste)
  // la puce : choisir l'air (5 airs puis « tous à la suite », en boucle) ; elle passe en « lumière + musique »
  FETES2D_ACT["puce"] = () => {
    if (st.mus) { st.air = (st.air + 1) % (TOUS + 1); st.k = 0; arreter(); }
    mode("mus"); playRoom("switch");
    toast(`Air : ${nomAir(st.air)}, en boucle`);   // (court : sur téléphone, un message plus long couvrait la puce)
  };
  let pn = 0;
  // Le balancement est piloté ici (et non en CSS) : chaque pièce tourne autour de son vrai pivot, en coordonnées du
  // dessin. Le fauteuil, vu de profil, roule sur ses patins : il tourne autour du centre du cercle des patins
  // (R = 120 sous l'assise) et avance d'autant (R × angle), donc les patins restent posés au sol.
  const R_PATIN = 120, DUREE = 8200;
  function bercer(el) {
    const rock = el.querySelector(".nj-rock"), tete = el.querySelector(".nj-tete"), bras = el.querySelector(".nj-bras");
    if (!rock || calme()) return;
    const t0 = performance.now();
    const pas = (now) => {
      const t = (now - t0) / 1000;
      if (!el.isConnected || t * 1000 >= DUREE) { rock.removeAttribute("transform"); if (tete) tete.removeAttribute("transform"); if (bras) bras.removeAttribute("transform"); return; }
      const env = Math.max(0, Math.min(1, t / 0.9, (DUREE / 1000 - t) / 1.4));
      const a = 6 * env * Math.sin(2 * Math.PI * t / 2.4);                       // + = vers l'avant
      rock.setAttribute("transform", `translate(${(R_PATIN * a * Math.PI / 180).toFixed(2)} 0) rotate(${a.toFixed(2)} 0 -120)`);
      if (tete) tete.setAttribute("transform", `rotate(${(-2.5 * env * Math.sin(2 * Math.PI * (t - 0.25) / 2.4) + 3 * env * Math.sin(2 * Math.PI * t / 1.2)).toFixed(2)})`);
      if (bras) { const lev = Math.max(0, Math.min(1, (t - 0.3) / 0.6, (DUREE / 1000 - 0.6 - t) / 0.7));
        bras.setAttribute("transform", `rotate(${(-lev * (48 + 13 * Math.sin(2 * Math.PI * t / 0.9))).toFixed(2)})`); }
      requestAnimationFrame(pas);
    };
    requestAnimationFrame(pas);
  }
  FETES2D_ACT["perenoel"] = (el) => {
    if (el.classList.contains("nj-go")) return;
    el.classList.add("nj-go"); playRoom("bells"); bercer(el);
    const bulle = el.querySelector(".nj-bulle"); if (bulle) bulle.style.opacity = 1;
    setTimeout(() => { arreter(); jouer(pn++ % MEL.length, "jouet", null); }, 1400);
    setTimeout(() => { arreter(); el.classList.remove("nj-go"); if (bulle) bulle.style.opacity = 0; if (st.mus && st.on) boucle(); }, 9500);
  };
  setTimeout(() => { appliquer(); if (st.mus && st.on) boucle(); }, 800);

  // --- dessins ---
  const boitier = () => `<g ${hsAttrs("fx:pucestop", 1630, 598, 574, "Le boîtier de la guirlande : lumière et musique, lumière seule, éteint")}><g transform="translate(1630 604)"><rect x="-14" y="-24" width="28" height="30" fill="transparent"/>
      <path d="M10 -4 Q24 -6 33 -8" stroke="#1e3a22" stroke-width="1.6" fill="none"/>
      <rect x="-10" y="-11" width="20" height="11" rx="2" fill="#e9e6df" stroke="#9a968e"/><rect x="-3" y="-15" width="6" height="6" rx="1" fill="#2a2d33"/></g></g>
    <g ${hsAttrs("fx:puce", 1676, 596, 570, "La puce musicale des guirlandes : choisir l'air")}><g transform="translate(1676 604)"><rect x="-22" y="-30" width="44" height="36" fill="transparent"/>
      <path d="M8 -6 Q40 -14 70 -26" stroke="#1e3a22" stroke-width="1.6" fill="none"/>
      <rect x="-13" y="-17" width="26" height="17" rx="3" fill="#2a2d33" stroke="#555a62"/><circle cx="-5" cy="-9" r="3.4" fill="#d4142a" class="nj-led"/><rect x="2" y="-12" width="7" height="6" rx="1" fill="#e8c15a"/><path d="M3 -3 h5" stroke="#8a8d94"/></g></g>`;
  // Le Père Noël animé dans son fauteuil à bascule, vu de PROFIL (tourné vers le milieu du salon) : ainsi le balancement
  // se voit d'avant en arrière. À l'échelle du canapé dessiné, dessiné à 1/1,9 puis agrandi ; sol à y = 0.
  // La tête et le bras ont leur pivot (cou, épaule) placé à l'origine de leur groupe : ils tournent sans se détacher.
  const pereNoel = () => {
    const r = "#b3121f", rf = "#86101a", b = "#f4f1ea", bo = "#d9d3c7", p = "#f2d2b6", w = "#7a4a2e", wf = "#5a341f", wc = "#9a6238", n = "#1a1414";
    const patin = (c, l) => `<path d="M-53 -16 Q-50 -10 -46 -9.2 A120 120 0 0 0 44 -8.4 Q47 -8.6 47 -11" stroke="${c}" stroke-width="${l}" fill="none" stroke-linecap="round"/>`;
    // côté lointain du fauteuil (décalé, plus sombre), puis le Père Noël, puis le côté proche
    const loin = `<g transform="translate(5 -3)">${patin("#3f2414", 3.4)}
      <path d="M-24 -2.4 L-22 -40 M24 -2.4 L22 -40" stroke="${wf}" stroke-width="4.2" stroke-linecap="round"/>
      <path d="M-26 -42 L-36 -122" stroke="${wf}" stroke-width="4.6" stroke-linecap="round"/>
      <rect x="-30" y="-75" width="58" height="5" rx="2.5" fill="${wf}"/><path d="M22 -42 L23 -72" stroke="${wf}" stroke-width="3.6" stroke-linecap="round"/></g>
      <path d="M-28 -50 L-24 -53 M-30 -66 L-26 -69 M-32 -82 L-28 -85 M-34 -98 L-30 -101 M-35 -112 L-31 -115" stroke="${wf}" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M-24 -20 L23 -20" stroke="${wf}" stroke-width="2.4" stroke-linecap="round"/>
      <rect x="-28" y="-45" width="58" height="5.5" rx="2" fill="${wc}" stroke="${wf}" stroke-width=".8"/>
      <rect x="-24" y="-49.5" width="50" height="5" rx="2.4" fill="#8f1d24"/><path d="M-16 -49.5 v5 M-4 -49.5 v5 M8 -49.5 v5 M20 -49.5 v5" stroke="#2f6b3c" stroke-width="1.1" opacity=".8"/>`;
    const jambe = (c, cb) => `<path d="M25 -54 L37 -54 L40 -16 L28 -16 Z" fill="${c}"/><rect x="26.5" y="-21" width="15" height="6" rx="3" fill="${cb}"/>
      <path d="M27 -15 L41 -15 Q53 -14 54 -7.5 Q54 -3.5 49 -3.5 L27 -3.5 Z" fill="${n}"/><path d="M27 -3.5 h22" stroke="#3a3030" stroke-width="1.3"/><path d="M30 -13 Q44 -12.5 50 -8" stroke="#5a4a4a" stroke-width="1.2" fill="none"/>`;
    const corps = `<g transform="translate(4 -2)" opacity=".92"><path d="M-18 -63 L26 -63 Q35 -62 35 -55 Q35 -47 26 -47 L-18 -47 Z" fill="${rf}"/>${jambe(rf, bo)}</g>
      <path d="M-25 -50 Q-31 -76 -23 -98 Q-12 -105 0 -101 Q12 -97 17 -83 Q25 -68 19 -54 Q10 -46 -4 -47 Z" fill="${r}"/>
      <path d="M-25 -52 Q-29 -74 -23 -96" stroke="${rf}" stroke-width="2" fill="none"/>
      <path d="M8 -98 Q19 -85 21 -71 Q22 -61 18 -54" stroke="${b}" stroke-width="5" fill="none" stroke-linecap="round"/>
      <path d="M-29 -70 L22.5 -70 Q23.5 -65 22.5 -60.5 L-28.5 -60.5 Z" fill="${n}"/><rect x="19" y="-71.5" width="5" height="12" rx="1" fill="#e8c15a"/><rect x="20.5" y="-68" width="2" height="5" fill="${n}"/>
      <path d="M-18 -63 L26 -63 Q35 -62 35 -55 Q35 -47 26 -47 L-18 -47 Z" fill="${r}"/><path d="M-10 -56 Q10 -59 30 -56" stroke="${rf}" stroke-width="1.3" fill="none"/>
      <path d="M-28 -52 Q-2 -44 19 -55 Q22 -51 19 -48 Q-2 -40 -28 -46 Z" fill="${b}" stroke="${bo}" stroke-width=".6"/>${jambe(r, b)}`;
    const tete = `<g transform="translate(-4 -100)"><g class="nj-tete"><g transform="translate(4 100)">
        <path d="M-12 -114 Q-18 -103 -14 -95 Q-9 -96 -8 -104 Z" fill="${b}" stroke="${bo}" stroke-width=".6"/>
        <ellipse cx="-2" cy="-111" rx="11.5" ry="12.5" fill="${p}"/><circle cx="4" cy="-106" r="3" fill="#eda9a0" opacity=".7"/>
        <ellipse cx="-5" cy="-109" rx="2.3" ry="3.2" fill="${p}" stroke="#dcae92" stroke-width=".7"/>
        <path d="M-7 -106 Q-9 -93 -3 -85 Q5 -79 12 -85 Q17 -94 13 -104 Q10 -101 7 -102 Q3 -100 -1 -103 Z" fill="${b}" stroke="${bo}" stroke-width=".6"/>
        <path d="M2 -97 q2 5 0 9 M7 -97 q1 5 -1 9" stroke="${bo}" stroke-width=".8" fill="none"/>
        <path d="M3 -104 Q8 -108 14 -104 Q13 -100 8 -101 Q5 -100 3 -102 Z" fill="#fbfaf6" stroke="${bo}" stroke-width=".5"/>
        <ellipse cx="10" cy="-108.5" rx="3" ry="2.6" fill="#e8907c"/>
        <ellipse cx="4.5" cy="-113" rx="1.5" ry="1.9" fill="#2a1f1a"/><circle cx="5" cy="-113.6" r=".55" fill="#fff"/>
        <path d="M1.5 -117.5 q3 -2.4 6.5 -.6" stroke="${b}" stroke-width="2.2" stroke-linecap="round" fill="none"/>
        <path d="M-13 -117 Q-8 -135 6 -133 Q13 -129 12 -120 Z" fill="${r}"/>
        <path d="M-5 -132 Q-21 -136 -27 -121 L-22 -119 Q-18 -128 -3 -127 Z" fill="${r}"/><path d="M-6 -129 Q-15 -131 -21 -123" stroke="${rf}" stroke-width="1.1" fill="none"/>
        <circle cx="-26" cy="-117.5" r="4.2" fill="${b}" stroke="${bo}" stroke-width=".6"/>
        <path d="M-15 -118 Q0 -124 14 -122 L14 -115.5 Q0 -117.5 -15 -111.5 Z" fill="${b}" stroke="${bo}" stroke-width=".6"/></g></g></g>`;
    const proche = `${patin(wf, 3.6)}${patin(w, 2.6)}
      <path d="M-24 -2.4 L-22 -40 M24 -2.4 L22 -40" stroke="${w}" stroke-width="4.6" stroke-linecap="round"/>
      <path d="M-26 -42 L-36 -122" stroke="${w}" stroke-width="5" stroke-linecap="round"/><circle cx="-36.5" cy="-124" r="3.4" fill="${wc}"/>
      <path d="M22 -42 L23 -72" stroke="${w}" stroke-width="4" stroke-linecap="round"/>
      <rect x="-31" y="-75.5" width="59" height="5" rx="2.5" fill="${wc}" stroke="${wf}" stroke-width=".7"/><circle cx="27" cy="-73" r="3.2" fill="${wc}" stroke="${wf}" stroke-width=".6"/>
      <ellipse cx="17" cy="-76.6" rx="3.4" ry="1.7" fill="#2fa86a" stroke="#1d6b42" stroke-width=".6"/>`;
    const bras = `<g transform="translate(-9 -92)"><g class="nj-bras"><g transform="translate(9 92)">
        <path d="M-9 -92 Q-7 -78 -5 -70 Q6 -68 17 -71" stroke="${r}" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M13 -75.5 L13 -66.5" stroke="${b}" stroke-width="5" stroke-linecap="round"/>
        <ellipse cx="20.5" cy="-71" rx="5.6" ry="4.6" fill="${b}" stroke="${bo}" stroke-width=".6"/><path d="M19 -75 q2 -3 5 -1" stroke="${b}" stroke-width="2.4" stroke-linecap="round" fill="none"/></g></g></g>`;
    return `<g ${hsAttrs("fx:perenoel", 836, 500, 380, "Le Père Noël animé : appuyer sur son bouton")}><g transform="translate(836 604)"><rect x="-104" y="-262" width="188" height="270" fill="transparent"/><g transform="scale(1.9)"><g class="nj-rock">
      ${loin}${corps}${tete}${proche}${bras}</g></g>
      <g class="nj-bulle" style="opacity:0"><rect x="44" y="-318" width="126" height="40" rx="10" fill="#fffdf6" stroke="#c4122f" stroke-width="1.5"/><path d="M62 -278 l-28 22 l14 -22 Z" fill="#fffdf6" stroke="#c4122f" stroke-width="1.5"/>
        <text x="107" y="-301" text-anchor="middle" font-size="13" font-weight="700" fill="#8f1d24">Ho ho ho !</text><text x="107" y="-285" text-anchor="middle" font-size="12" fill="#8f1d24">Joyeux Noël !</text></g></g></g>`;
  };

  FETES2D["saison:noel"] = {
    replaces: false,
    css: `#salon.nj-beat.nj-beat .bulb,#salon.nj-beat.nj-beat .twk,#salon.nj-beat.nj-beat .wave{animation:none!important;transition:opacity var(--njF,.2s) ease-out}
      #salon.nj-beat.nj-beat .bulb{opacity:var(--njA,.5)}#salon.nj-beat.nj-beat .twk{opacity:var(--njB,.5)}#salon.nj-beat.nj-beat .wave{opacity:var(--njC,.5)}
      #salon.nj-beat.nj-beat .starglow{animation:none!important;opacity:var(--njS,.8);transition:opacity .3s ease-out}
      .salon .hs .gl-hl{opacity:0;transition:opacity .2s}.salon .hs.on .gl-hl{opacity:.85}
      #salon.nj-off .bulb,#salon.nj-off .twk,#salon.nj-off .wave{animation:none!important;opacity:.12}
      #salon.nj-p0 .bulb,#salon.nj-p0 .twk,#salon.nj-p0 .wave{animation:none!important;opacity:1}
      #salon.nj-p1 .bulb,#salon.nj-p1 .twk,#salon.nj-p1 .wave{animation:bulb 1.1s steps(1) infinite!important}
      #salon.nj-p2 .bulb,#salon.nj-p2 .wave{animation:twk 2.4s ease-in-out infinite!important}
      #salon.nj-p3 .bulb,#salon.nj-p3 .twk,#salon.nj-p3 .wave{animation:wave 2.4s linear infinite!important}
      #salon.nj-p4 .bulb,#salon.nj-p4 .twk,#salon.nj-p4 .wave{animation:wave .9s linear infinite!important}
      #salon.nj-p5 .bulb,#salon.nj-p5 .twk,#salon.nj-p5 .wave{animation:njFonde 5s ease-in-out infinite!important}
      #salon.nj-p6 .bulb,#salon.nj-p6 .twk,#salon.nj-p6 .wave{animation:njFile 3.2s ease-in infinite!important}
      @keyframes njFonde{0%,100%{opacity:.25}50%{opacity:1}}@keyframes njFile{0%,80%,100%{opacity:.3}85%{opacity:1}}
      #salon.nj-off .starglow{opacity:.15}.nj-led{animation:bulb 1.6s steps(1) infinite}#salon.nj-off .nj-led{animation:none;opacity:.25}
      .nj-bulle{transition:opacity .4s}
      @media (prefers-reduced-motion: reduce){.nj-led{animation:none!important}
        #salon.salon[class*="nj-p"] .bulb,#salon.salon[class*="nj-p"] .twk,#salon.salon[class*="nj-p"] .wave{animation:none!important;opacity:1}}
      body.reduce-motion #salon.salon[class*="nj-p"] .bulb,body.reduce-motion #salon.salon[class*="nj-p"] .twk,body.reduce-motion #salon.salon[class*="nj-p"] .wave{animation:none!important;opacity:1}`,
    // (le sapin n'a plus de zone cliquable : la guirlande cliquable est posée par le dessin du sapin, xmasSvg)
    wall: (c) => (setTimeout(appliquer, 0), ""),
    front: (c) => xmasTreeHere() ? boitier() + pereNoel() : ""
  };
})();
