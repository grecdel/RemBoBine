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
  // Le balancement est piloté ici (et non en CSS) : vu de face, le fauteuil bascule VERS NOUS et EN ARRIÈRE. Basculer
  // vers nous rapproche le haut (il paraît plus bas et un peu plus large, la pièce étant vue d'un peu au-dessus) ;
  // basculer en arrière l'éloigne (plus haut, un peu plus étroit). Les patins restent au sol (pivot : le sol, y = 0).
  const DUREE = 8200, VUE = 0.45;
  function bercer(el) {
    const rock = el.querySelector(".nj-rock"), tete = el.querySelector(".nj-tete"), bras = el.querySelector(".nj-bras"), avbras = el.querySelector(".nj-avbras");
    if (!rock || calme()) return;
    const t0 = performance.now();
    const pas = (now) => {
      const t = (now - t0) / 1000;
      if (!el.isConnected || t * 1000 >= DUREE) { rock.removeAttribute("transform"); if (tete) tete.removeAttribute("transform"); if (bras) bras.removeAttribute("transform"); if (avbras) avbras.removeAttribute("transform"); return; }
      const env = Math.max(0, Math.min(1, t / 0.9, (DUREE / 1000 - t) / 1.4));
      const a = 9 * env * Math.sin(2 * Math.PI * t / 2.4) * Math.PI / 180;      // + = vers nous
      const sy = Math.cos(a) - VUE * Math.sin(a), sx = 1 + 0.16 * Math.sin(a);
      rock.setAttribute("transform", `matrix(${sx.toFixed(4)} 0 0 ${sy.toFixed(4)} 0 0)`);
      if (tete) tete.setAttribute("transform", `rotate(${(3 * env * Math.sin(2 * Math.PI * t / 1.2)).toFixed(2)})`);
      // le salut : le bras se lève sur le côté (épaule), l'avant-bras se dresse et la main fait « coucou » (coude)
      if (bras && avbras) { const k = Math.max(0, Math.min(1, (t - 0.3) / 0.7, (DUREE / 1000 - 0.6 - t) / 0.8)), lev = k * k * (3 - 2 * k);
        bras.setAttribute("transform", `rotate(${(lev * 62).toFixed(2)})`);
        avbras.setAttribute("transform", `rotate(${(lev * (134 + 16 * Math.sin(2 * Math.PI * Math.max(0, t - 0.9) / 0.8))).toFixed(2)})`); }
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
  // Le Père Noël animé dans son fauteuil à bascule, vu DE FACE (décision du propriétaire) : à l'échelle du canapé dessiné
  // (assise à hauteur de la sienne), dessiné à 1/1,9 puis agrandi ; sol à y = 0. Patins vus de face : un sous chaque
  // côté, qui vient vers nous et se relève. La tête et le bras ont leur pivot (cou, épaule) à l'origine de leur groupe.
  const pereNoel = () => {
    const r = "#b3121f", rf = "#86101a", b = "#f4f1ea", bo = "#d9d3c7", p = "#f2d2b6", w = "#7a4a2e", wf = "#5a341f", wc = "#9a6238";
    const fuseaux = [-15, -7.5, 0, 7.5, 15].map(x => `<rect x="${x - 1.6}" y="-104" width="3.2" height="62" rx="1.4" fill="${wc}"/>`).join("");
    return `<g ${hsAttrs("fx:perenoel", 836, 500, 380, "Le Père Noël animé : appuyer sur son bouton")}><g transform="translate(836 604)"><rect x="-80" y="-232" width="160" height="240" fill="transparent"/><ellipse cx="0" cy="8" rx="66" ry="7" fill="#000" opacity=".2"/><g class="nj-rock"><g transform="scale(1.9)">
      <rect x="-25" y="-38" width="4" height="30" rx="1.5" fill="${wf}"/><rect x="21" y="-38" width="4" height="30" rx="1.5" fill="${wf}"/>
      <path d="M-23 -9 L-27.5 0 Q-29.5 5.5 -26.5 7.5 Q-24.6 8.4 -24.4 6" stroke="${wf}" stroke-width="3.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M23 -9 L27.5 0 Q29.5 5.5 26.5 7.5 Q24.6 8.4 24.4 6" stroke="${wf}" stroke-width="3.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M-23.4 -8.2 L-27.4 -0.4" stroke="${wc}" stroke-width="1.1" stroke-linecap="round" opacity=".7"/><path d="M23.4 -8.2 L27.4 -0.4" stroke="${wc}" stroke-width="1.1" stroke-linecap="round" opacity=".7"/>
      <path d="M-24 -110 Q0 -122 24 -110 L24 -104 Q0 -114 -24 -104 Z" fill="${w}" stroke="${wf}" stroke-width=".8"/>${fuseaux}
      <rect x="-27" y="-112" width="5" height="76" rx="2" fill="${w}"/><rect x="22" y="-112" width="5" height="76" rx="2" fill="${w}"/>
      <circle cx="-24.5" cy="-113" r="3.2" fill="${wc}"/><circle cx="24.5" cy="-113" r="3.2" fill="${wc}"/>
      <rect x="-30" y="-36" width="5" height="36" rx="1.5" fill="${w}"/><rect x="25" y="-36" width="5" height="36" rx="1.5" fill="${w}"/><rect x="-30.5" y="-2" width="6" height="3" rx="1" fill="${wf}"/><rect x="24.5" y="-2" width="6" height="3" rx="1" fill="${wf}"/>
      <rect x="-27" y="-22" width="54" height="2.6" rx="1" fill="${wf}"/>
      <rect x="-32" y="-42" width="64" height="7" rx="2.5" fill="${wc}" stroke="${wf}" stroke-width=".8"/>
      <rect x="-26" y="-47" width="52" height="7" rx="3" fill="#8f1d24"/><path d="M-20 -47 v7 M-8 -47 v7 M4 -47 v7 M16 -47 v7 M-26 -43.5 h52" stroke="#2f6b3c" stroke-width="1.2" opacity=".8"/>
      <rect x="-40" y="-68" width="17" height="5" rx="2.4" fill="${wc}" stroke="${wf}" stroke-width=".7"/><rect x="23" y="-68" width="17" height="5" rx="2.4" fill="${wc}" stroke="${wf}" stroke-width=".7"/>
      <rect x="-37" y="-64" width="4" height="25" rx="1.5" fill="${w}"/><rect x="33" y="-64" width="4" height="25" rx="1.5" fill="${w}"/>
      <path d="M-25 -92 Q-12 -101 0 -100 Q12 -101 25 -92 L27 -50 Q0 -44 -27 -50 Z" fill="${r}"/>
      <path d="M-25 -92 Q-28 -70 -27 -50" stroke="${rf}" stroke-width="2" fill="none"/><path d="M25 -92 Q28 -70 27 -50" stroke="${rf}" stroke-width="2" fill="none"/>
      <rect x="-27" y="-56" width="54" height="7" rx="1.5" fill="#1a1414"/><rect x="-5.5" y="-57.5" width="11" height="10" rx="1.5" fill="none" stroke="#e8c15a" stroke-width="2.2"/><rect x="-1" y="-54" width="2" height="3" fill="#e8c15a"/>
      <path d="M-3.5 -88 Q-4.5 -70 -3.5 -57 L3.5 -57 Q4.5 -70 3.5 -88 Z" fill="${b}"/><circle cx="0" cy="-76" r="1.2" fill="${bo}"/><circle cx="0" cy="-66" r="1.2" fill="${bo}"/>
      <path d="M-27 -50 Q0 -43 27 -50 L28 -44 Q0 -37 -28 -44 Z" fill="${b}" stroke="${bo}" stroke-width=".6"/>
      <path d="M-24 -46 Q-28 -30 -21 -18 L-9 -18 Q-6 -32 -3 -44 Z M24 -46 Q28 -30 21 -18 L9 -18 Q6 -32 3 -44 Z" fill="${r}"/>
      <path d="M-22 -24 Q-15 -27 -8 -24 M22 -24 Q15 -27 8 -24" stroke="${rf}" stroke-width="1.4" fill="none"/>
      <rect x="-23" y="-20" width="15" height="5" rx="2.4" fill="${b}"/><rect x="8" y="-20" width="15" height="5" rx="2.4" fill="${b}"/>
      <path d="M-22 -15 L-9 -15 L-9 -6 Q-9 -2 -14 -2 L-27 -2 Q-29 -6 -22 -9 Z M22 -15 L9 -15 L9 -6 Q9 -2 14 -2 L27 -2 Q29 -6 22 -9 Z" fill="#1a1414"/>
      <path d="M-27 -2 h18 M27 -2 h-18" stroke="#3a3030" stroke-width="1.4"/><path d="M-20 -12 q2 -2 5 -1 M20 -12 q-2 -2 -5 -1" stroke="#5a5050" stroke-width="1" fill="none"/>
      <path d="M17 -88 Q30 -80 30 -64 Q30 -54 22 -50" stroke="${r}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M28 -60 l-8 5" stroke="${b}" stroke-width="5" stroke-linecap="round"/>
      <path d="M17 -48 q6 -5 11 0 q2 5 -3 7 q-6 2 -8 -2 Z" fill="${b}" stroke="${bo}" stroke-width=".6"/>
      <g transform="translate(-18 -87)"><g class="nj-bras"><g transform="translate(18 87)">
        <path d="M-18 -87 Q-27 -80 -29 -66" stroke="${r}" stroke-width="9.5" fill="none" stroke-linecap="round"/>
        <g transform="translate(-29 -66)"><g class="nj-avbras"><g transform="translate(29 66)">
          <path d="M-29 -66 Q-28.5 -58.5 -23.5 -54.5" stroke="${r}" stroke-width="9" fill="none" stroke-linecap="round"/>
          <path d="M-28.4 -54.8 L-21.4 -58" stroke="${b}" stroke-width="5" stroke-linecap="round"/>
          <ellipse cx="-21.5" cy="-49.8" rx="5.6" ry="5.2" fill="${b}" stroke="${bo}" stroke-width=".6"/><path d="M-26.4 -51.5 q-3 -3 -.6 -5.6" stroke="${b}" stroke-width="2.6" stroke-linecap="round" fill="none"/><path d="M-23.5 -46 q2 1.2 4 0" stroke="${bo}" stroke-width=".7" fill="none"/></g></g></g></g></g></g>
      <g transform="translate(0 -93)"><g class="nj-tete"><g transform="translate(0 93)">
        <path d="M-14 -112 Q-20 -98 -19 -84 Q-16 -80 -12 -86 Z M14 -112 Q20 -98 19 -84 Q16 -80 12 -86 Z" fill="${b}" stroke="${bo}" stroke-width=".6"/>
        <ellipse cx="0" cy="-106" rx="12" ry="13" fill="${p}"/><circle cx="-7" cy="-102" r="3.2" fill="#eda9a0" opacity=".7"/><circle cx="7" cy="-102" r="3.2" fill="#eda9a0" opacity=".7"/>
        <path d="M-12 -103 Q-15 -86 -9 -77 Q-5 -70 0 -69 Q5 -70 9 -77 Q15 -86 12 -103 Q9 -96 5 -97 Q0 -95 -5 -97 Q-9 -96 -12 -103 Z" fill="${b}" stroke="${bo}" stroke-width=".6"/>
        <path d="M-8 -90 q3 4 0 9 M-3 -88 q2 5 0 11 M3 -88 q-2 5 0 11 M8 -90 q-3 4 0 9" stroke="${bo}" stroke-width=".8" fill="none"/>
        <path d="M0 -99 Q-5 -102 -10 -98 Q-12 -95 -9 -94 Q-5 -97 0 -96 Q5 -97 9 -94 Q12 -95 10 -98 Q5 -102 0 -99 Z" fill="#fbfaf6" stroke="${bo}" stroke-width=".5"/>
        <ellipse cx="0" cy="-101.5" rx="2.6" ry="2.2" fill="#e8907c"/>
        <ellipse cx="-4.6" cy="-107" rx="1.6" ry="1.9" fill="#2a1f1a"/><ellipse cx="4.6" cy="-107" rx="1.6" ry="1.9" fill="#2a1f1a"/><circle cx="-4.1" cy="-107.6" r=".55" fill="#fff"/><circle cx="5.1" cy="-107.6" r=".55" fill="#fff"/>
        <path d="M-8 -111 q3 -3 6 -1 M8 -111 q-3 -3 -6 -1" stroke="${b}" stroke-width="2.2" stroke-linecap="round" fill="none"/>
        <path d="M-12 -114 Q-6 -136 12 -128 Q22 -122 21 -110 L15 -114 Z" fill="${r}"/><path d="M-2 -127 Q8 -130 15 -122" stroke="${rf}" stroke-width="1.2" fill="none"/>
        <rect x="-14" y="-118" width="28" height="6.5" rx="3.2" fill="${b}" stroke="${bo}" stroke-width=".6"/><circle cx="21" cy="-108" r="4" fill="${b}" stroke="${bo}" stroke-width=".6"/></g></g></g>
      <ellipse cx="-35" cy="-70" rx="3.4" ry="1.8" fill="#2fa86a" stroke="#1d6b42" stroke-width=".6"/></g></g>
      <g class="nj-bulle" style="opacity:0"><rect x="-150" y="-312" width="126" height="40" rx="10" fill="#fffdf6" stroke="#c4122f" stroke-width="1.5"/><path d="M-56 -272 l22 14 l-6 -14 Z" fill="#fffdf6" stroke="#c4122f" stroke-width="1.5"/>
        <text x="-87" y="-295" text-anchor="middle" font-size="13" font-weight="700" fill="#8f1d24">Ho ho ho !</text><text x="-87" y="-279" text-anchor="middle" font-size="12" fill="#8f1d24">Joyeux Noël !</text></g></g></g>`;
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
