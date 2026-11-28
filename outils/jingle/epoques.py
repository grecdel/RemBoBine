# Les sons de démarrage par époque (réglage « Époque du salon ») : web/demarrage/<époque>.ogg.
# Tous gardent la charpente du jingle d'origine (note.py, époque « Aujourd'hui », qui ne change pas) :
#   un bruit d'objet de l'époque qui se met en route → LA MÊME NOTE (mi 3, 164,8 Hz), très fondue, qui enfle jusqu'à son
#   plein (2,70 s) → tenue → fin lisse ; 5,15 s ; −14 LUFS. Seul le timbre de la note change d'une époque à l'autre.
# Règles du propriétaire : UNE seule hauteur à la fois (la note = une fondamentale et ses harmoniques exactes, jamais d'accord
# ni de voix désaccordée, pas de glissando) ; les bruits d'objets sont des bruits SANS hauteur (les tintements aigus des
# enregistrements sont coupés par un filtre) ; ni trou, ni clac parasite ; entrée de la note imperceptible.
#
#   python3 outils/jingle/epoques.py <dossier des enregistrements> [époque…]
# (TOUJOURS nommer les époques à refaire : chaumiere, annees50 et cyberpunk sont validés, leurs fichiers ne doivent plus changer)
# (variantes à faire écouter : ESSAIS=<dossier> python3 … <enregistrements> troubadour_1 troubadour_2 troubadour_3)
# Le dossier contient les enregistrements CC0, sous leur nom d'origine : BigSoundBank par numéro (0359, 1093, 1715, 2545,
# 0193, 0587, 2876, 2191) et VSCO-2-CE (Oboe_Sus_F3_v3_Main, Oboe_Sus_A#3_v3_Main ; pour les variantes d'écoute seulement :
# LDFlute_susNV_E3_v3_1, LDFlute_susNV_A3_v3_1, KSHarp_E3_mf, KSHarp_G3_mf,
# KSHarp_B3_mf, rtomtom_frame2 ; pour les dix autres époques : 3061, 0065, 0540, 2134, 0312, 2965, 2966, 0078, 2146, 2690,
# 2691, 2654, 2651, 2650, 0036, 0004, 2143, 0779, 0360, Rode_Man3Open_04/16/19/22/28/31/34/40/43/46, Rode_Pedal_04, DCClar_susLong_D2_v2_rr1_sum, Rode_Blower) : voir ci/licences/Jingle-CREDITS.txt. Écrit web/demarrage/<époque>.ogg et affiche les mesures
# (plein de la note = « franc » de la table DEM de web/index.html, sonie, crête, pureté : part de l'énergie tonale qui tombe
# sur les harmoniques du mi). Avec SPECTRO=<dossier>, dessine aussi le spectrogramme de chaque son.
import subprocess, sys, os, re, glob, wave
import numpy as np
from scipy import signal

SR = 48000
MI3 = 164.814
TD, GONFLE, TENUE, FIN = 0.95, 1.75, 0.9, 1.5        # la note naît à 0,95 s, plein à 2,70 s, tenue, extinction (comme l'origine)
TF, FIN_T = TD + GONFLE, TD + GONFLE + TENUE
N = int((TD + GONFLE + TENUE + FIN + 0.05) * SR)
T = np.arange(N) / SR
ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.normpath(os.path.join(ICI, "..", "..", "web", "demarrage"))


def lisse(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def filt(x, f, sorte="low", ordre=2):
    return signal.sosfiltfilt(signal.butter(ordre, f, sorte, fs=SR, output="sos"), x, axis=0)


def lire(dossier, num):
    f = (glob.glob(os.path.join(dossier, glob.escape(num) + ".*")) or [None])[0]
    if not f:
        sys.exit("enregistrement absent : " + num)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def seg(x, a, b, fin_in=0.005, fin_out=0.03):
    y = x[int(a * SR):int(b * SR)].copy()
    i, o = int(fin_in * SR), int(fin_out * SR)
    y[:i] *= np.sin(np.linspace(0, np.pi / 2, i)) ** 2
    y[-o:] *= np.cos(np.linspace(0, np.pi / 2, o)) ** 2
    return y


def niveau(y, crete):
    return y * (crete / (np.abs(y).max() + 1e-9))


def poser(p, y, t, pan=0.5):
    i = int(t * SR)
    y = y[:max(0, len(p) - i)]
    p[i:i + len(y), 0] += y * np.cos(pan * np.pi / 2) * 1.414
    p[i:i + len(y), 1] += y * np.sin(pan * np.pi / 2) * 1.414


def note(poids, fc0, fc1, souffle=0.0, tremolo=0.0, graine=4, forme=None, grain=0.0):
    """LA note : mi 3, hauteur fixe ; poids(k) = niveau de l'harmonique k (le timbre de l'époque) ; le filtre s'ouvre de fc0 à
    fc1 pendant qu'elle enfle. Phases fixes, la même chose à gauche et à droite (rien ne s'annule sur un haut-parleur unique)."""
    n = int((GONFLE + TENUE + FIN) * SR)
    t = np.arange(n) / SR
    x = np.clip(t / GONFLE, 0, 1)
    u = np.clip((t - GONFLE - TENUE) / FIN, 0, 1)
    ph = 2 * np.pi * MI3 * t
    fc = (fc0 * (fc1 / fc0) ** (lisse(x) ** 1.4)) * (1 - 0.55 * lisse(u))
    r = np.random.default_rng(graine)
    y = np.zeros((n, 2))
    for k in range(1, int(5200 / MI3) + 1):
        w = poids(k)
        if w <= 0:
            continue
        a = w / (1 + (k * MI3 / fc) ** 2)
        if forme:                                               # la caisse ou la bouche : des bosses dans le timbre (jamais une autre hauteur)
            a = a * forme(k * MI3, x)
        y += (a * np.sin(k * ph + r.uniform(0, 2 * np.pi)))[:, None]
    env = lisse(x) ** 2.4 * np.cos(u * np.pi / 2) ** 2          # entrée très fondue (courbe en S partie de rien), tenue, extinction
    if tremolo:                                                 # un léger battement de VOLUME (jamais de hauteur), qui vient avec le plein
        env = env * (1 + tremolo * lisse((t - GONFLE * 0.6) / GONFLE) * np.sin(2 * np.pi * 5.6 * t))
    if grain:                                                   # le grain d'une corde frottée : le VOLUME frémit, lentement et au hasard
        env = env * (1 + grain * filt(r.standard_normal(n), 9, "low") * 12)
    y = np.tanh(y / np.abs(y).max() * 1.2)
    y *= env[:, None]
    y /= np.sqrt((y[int((GONFLE + 0.2) * SR):int((GONFLE + 0.8) * SR)] ** 2).mean())
    y *= 0.14
    if souffle:                                                 # le souffle de l'instrument : du bruit, sans hauteur
        b = filt(filt(r.standard_normal(n), 500, "high"), 3800) * souffle * env
        y += b[:, None]
    return y


def sortie_douce():
    return np.cos(np.clip((T - FIN_T) / FIN, 0, 1) * np.pi / 2) ** 2


def sous_la_note(depuis=TD + 0.5, reste=0.3):
    """les bruits d'objets se retirent sous la note qui enfle"""
    return 1 - (1 - reste) * lisse((T - depuis) / (GONFLE - 0.4))


def lufs(p):
    tmp = os.path.join(SORTIE, "_tmp.wav")
    ecrire_wav(tmp, p)
    o = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", tmp, "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True).stderr
    os.remove(tmp)
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", o)[-1])


def ecrire_wav(f, p):
    w = wave.open(f, "wb")
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((np.clip(p, -1, 1) * 32767).astype(np.int16).tobytes())
    w.close()


def purete(p, depuis=0.0):
    """Pendant la tenue, entre 100 et 3000 Hz : part de l'énergie des raies (ce qui dépasse le fond de bruit) qui tombe sur une
    harmonique du mi (à la largeur de la fenêtre d'analyse près : ±26 Hz). Et, sur tout le fichier, les raies étrangères qui durent (une hauteur concurrente)."""
    m = p.mean(1)
    fr, tt, S = signal.spectrogram(m, SR, window="blackmanharris", nperseg=8192, noverlap=8192 - 512, nfft=16384)
    ok = (fr >= 100) & (fr <= 3000)
    fr, S = fr[ok], S[ok]
    fond = signal.medfilt2d(S, [41, 1]) + 1e-16
    raie = S > fond * 30                                           # une raie = 15 dB au-dessus du fond voisin
    harm = np.abs(fr / MI3 - np.round(fr / MI3)) * MI3 < 26
    k = (tt >= TF) & (tt <= FIN_T)
    e_h = (S[harm][:, k] * raie[harm][:, k]).sum()
    e_x = (S[~harm][:, k] * raie[~harm][:, k]).sum()
    # raies étrangères tenues (≥ 0,15 s d'affilée) et audibles (à moins de 40 dB du plus fort), partout dans le fichier
    fortes = raie & (S > S.max() * 1e-4) & ~harm[:, None] & (tt >= depuis)[None, :]
    duree = 512 / SR
    pires = []
    for i in np.where(fortes.sum(1) * duree >= 0.15)[0]:
        run = best = 0
        for v in fortes[i]:
            run = run + 1 if v else 0
            best = max(best, run)
        if best * duree >= 0.15:
            pires.append((round(float(fr[i])), round(best * duree, 2)))
    return e_h / (e_h + e_x + 1e-30), pires


def finir(nom, p, note_st, dossier=None, quand=TD, melodie=False):
    i0 = int(FIN_T * SR)
    p[i0:] *= sortie_douce()[i0:, None]                            # tout s'éteint avec la note, sur la même courbe
    p = 0.2 * np.tanh(p / 0.2)                                      # les chocs les plus secs sont arrondis : rien ne claque plus fort que la note
    poser_st(p, note_st, quand)
    p = filt(p, 9000)
    k = int(0.12 * SR)
    p[-k:] *= (np.cos(np.linspace(0, np.pi / 2, k)) ** 2)[:, None]
    p[-8:] = 0
    k = int(0.02 * SR)
    p[:k] *= (np.sin(np.linspace(0, np.pi / 2, k)) ** 2)[:, None]
    os.makedirs(SORTIE, exist_ok=True)
    if dossier:
        os.makedirs(dossier, exist_ok=True)
    p *= 10 ** ((-14.0 - lufs(p)) / 20)
    brut = 20 * np.log10(np.abs(p).max())
    p = np.clip(p, -0.89, 0.89)
    tmp = os.path.join(SORTIE, "_" + nom + ".wav")
    ecrire_wav(tmp, p)
    ogg = os.path.join(dossier or SORTIE, nom + ".ogg")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp, "-c:a", "libopus", "-b:a", "56k", "-map_metadata", "-1", "-bitexact", ogg], check=True)
    os.remove(tmp)
    pu, pires = purete(p, 2.35 if melodie else 0.0)             # (un motif : on ne regarde les raies étrangères qu'une fois le mi posé)
    # l'entrée de la note : niveau de la bande du mi (140-190 Hz) juste avant et pendant le début du gonflement
    print("%-10s plein (franc) %d ms ; durée %.2f s ; %.1f LUFS ; crête %.1f dBFS (avant écrêtage %.1f) ; %d octets ; pureté pendant la tenue %.1f %% ; raies étrangères tenues : %s"
          % (nom, round(TF * 1000), len(p) / SR, lufs(p), 20 * np.log10(np.abs(p).max()), brut, os.path.getsize(ogg), pu * 100, pires or "aucune"))
    if os.environ.get("SPECTRO"):
        spectro(p, os.path.join(os.environ["SPECTRO"], "spectro_" + nom + ".png"), nom)
    return p


def poser_st(p, y, t):
    i = int(t * SR)
    y = y[:len(p) - i]
    p[i:i + len(y)] += y


def spectro(p, out, titre):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    x = signal.resample_poly(p.mean(1), 1, 3)
    fr, t, S = signal.spectrogram(x, 16000, window="blackmanharris", nperseg=2048, noverlap=2048 - 96, nfft=8192)
    m = (fr >= 40) & (fr <= 8000)
    D = 10 * np.log10(S[m] + 1e-14)
    D -= D.max()
    fig, ax = plt.subplots(figsize=(14, 7), dpi=100)
    im = ax.pcolormesh(t, fr[m], D, vmin=-80, vmax=0, cmap="magma", shading="auto")
    ax.set_yscale("log")
    ticks = [50, 100, MI3, 2 * MI3, 3 * MI3, 4 * MI3, 1000, 2000, 4000, 8000]
    ax.set_yticks(ticks)
    ax.set_yticklabels(["50", "100", "165 (mi 3)", "330 (×2)", "494 (×3)", "659 (×4)", "1000", "2000", "4000", "8000"])
    ax.axvline(TF, color="w", lw=0.6, ls=":")
    ax.set_xlabel("temps (s) — pointillé : le plein de la note")
    ax.set_ylabel("fréquence (Hz)")
    ax.set_title("Démarrage « %s » : une seule famille de traits horizontaux (le mi et ses harmoniques) ; le reste est du bruit sans hauteur" % titre)
    fig.colorbar(im, label="dB")
    fig.tight_layout()
    fig.savefig(out)
    plt.close(fig)


# ------------------------------------------------------------------ Chaumière (Moyen Âge)
# Demandes du propriétaire, dans l'ordre : de VRAIS sons, pour l'instrument comme pour les objets (rien n'est imité par
# synthèse : tout vient d'enregistrements libres CC0) ; plus de chute, l'enseigne SE BALANCE à sa potence ; et pas de note
# tenue toute droite (« trop juste ») mais un court motif de troubadour qui se pose sur le mi (voir plus bas).
# « chaumiere » (le fichier de l'appli) = le motif au HAUTBOIS (choix du propriétaire : « garde hautbois ») ; les variantes
# d'écoute (troubadour_1 = le même motif à la flûte, l'ancien son) s'écrivent dans
# ESSAIS=<dossier> (troubadour_1, troubadour_2, troubadour_3). vraie_note() (une note tenue ramenée au mi) reste pour d'autres époques.
def _f0(x, vers):
    """la hauteur exacte d'une note tenue (Hz), cherchée autour de « vers »"""
    n = 1 << 16
    s = x[:n] * np.hanning(min(n, len(x[:n])))
    S = np.abs(np.fft.rfft(s, n * 4))
    pas = SR / (n * 4)
    c = np.arange(vers * 0.94, vers * 1.06, 0.02)
    v = [sum(np.log(S[int(round(k * f / pas))] + 1e-12) for k in (1, 2, 3, 4)) for f in c]
    return float(c[int(np.argmax(v))])


def vraie_note(d, num, debut, vers, cible=MI3, sombre=420.0, stable=None):
    """Une vraie note tenue (fichier « num », à partir de « debut » s, autour de « vers » Hz) ramenée à « cible » et mise dans
    notre progression. Le timbre reste celui de l'instrument : au début on n'en entend que le grave (il s'éclaircit en enflant)."""
    x = lire(d, num)[int(debut * SR):]
    f = _f0(x[int(0.2 * SR):], vers)
    pos = np.arange(0, len(x) - 2, f and cible / f)             # lecture à la vitesse qui donne exactement le mi
    y = np.interp(pos, np.arange(len(x)), x)
    y = filt(y, cible * 0.62, "high", 4)                         # (le ronflement de la salle, sous la note, est retiré)
    n = int((GONFLE + TENUE + FIN) * SR)
    if stable:                                                  # la partie stable est trop courte (ici : avant le changement de coup
        per = SR / cible                                        # d'archet) : on la boucle, fondue, sur un nombre entier de périodes
        fondu = int(0.3 * SR)
        boucle = int(round(int((stable * SR - fondu) / per) * per))
        out = np.zeros(n + boucle + fondu)
        w = np.ones(boucle + fondu)
        w[:fondu] = np.linspace(0, 1, fondu)
        w[-fondu:] = np.linspace(1, 0, fondu)
        for k in range(0, n + boucle, boucle):
            m = min(boucle + fondu, len(out) - k)
            out[k:k + m] += (y[:boucle + fondu] * w)[:m]
        y = out[fondu:]
    if len(y) < n:
        sys.exit("note trop courte : " + num)
    y = y[:n]
    # son propre niveau est aplani (une note tenue respire toujours un peu), puis vient notre enveloppe
    e = np.sqrt(np.maximum(filt(y * y, 6, "low"), 0) + 1e-12)
    y = y / np.maximum(e, e.max() * 0.2)
    t = np.arange(n) / SR
    x_ = np.clip(t / GONFLE, 0, 1)
    u = np.clip((t - GONFLE - TENUE) / FIN, 0, 1)
    ouv = lisse(x_) ** 1.3 * (1 - 0.5 * lisse(u))               # de sombre à ouvert, puis il se referme un peu
    y = filt(y, sombre, "low", 2) * (1 - ouv) + y * ouv
    env = lisse(x_) ** 2.4 * np.cos(u * np.pi / 2) ** 2
    y *= env
    y /= np.sqrt((y[int((GONFLE + 0.2) * SR):int((GONFLE + 0.8) * SR)] ** 2).mean())
    return np.stack([y, y], 1) * 0.14, f


def _arrivee(d, rng):
    """Le fond de la Chaumière : l'enseigne ballotte légèrement à sa potence, dans le brouillard (décisions du propriétaire :
    ni chute, ni grand balancement). Elle grince à peine à chaque aller-retour (0,18 s, 0,81 s, 1,44 s, 2,07 s, de moins en
    moins), ses chaînes cliquettent à peine, un petit vent."""
    ch, ba, ve = lire(d, "0359"), lire(d, "1093"), lire(d, "1715")
    p = np.zeros((N, 2))
    for i, (a, b, quand, g, pan) in enumerate(((2.55, 3.20, 0.18, 0.055, 0.4), (5.35, 5.95, 0.81, 0.045, 0.6), (8.15, 8.72, 1.44, 0.035, 0.45), (10.95, 11.45, 2.07, 0.022, 0.55))):
        c = filt(filt(seg(ba, a, b, 0.05, 0.15), 4800, "low", 4), 220, "high")
        poser(p, niveau(c, g), quand, pan)
        # (les maillons tintent vers 5,8 et 9,4 kHz dans l'enregistrement : coupés, il reste le cliquetis)
        m = filt(filt(seg(ch, 0.95 + 0.2 * i, 1.22 + 0.2 * i, 0.03, 0.08), 4300, "low", 6), 480, "high", 4)
        poser(p, niveau(m, g * 0.5), quand + 0.3, 1 - pan)
    # un petit vent dans la ruelle, continu
    v = filt(filt(ve[int(2 * SR):int(2 * SR) + N].copy(), 2500, "low"), 120, "high")
    v = filt(v, [215, 300], "bandstop", 3)                         # (un léger sifflement du vent retiré : rien ne doit tenir une hauteur)
    v = v / (np.sqrt((v ** 2).mean()) + 1e-9) * 0.034
    eg = lisse(T / 0.25)
    p[:, 0] += v * eg
    p[:, 1] += np.roll(v, 211) * eg
    return p


# ---- Le motif de troubadour (demande du propriétaire : « les notes sont trop justes, il faut adapter au style plus troubadour »)
# Un court geste de musicien, à UNE voix, en mode ancien (dorien de mi), qui se pose sur le mi final ; celui-ci enfle un peu
# et s'éteint. Joué « à la main » : durées inégales, nuances, un ornement, la hauteur de chaque note respire de quelques
# centièmes de ton (elle arrive un peu par en dessous), rien n'est calé sur une grille. Chaque note est un vrai enregistrement
# (VSCO-2-CE, CC0) lu à la vitesse qui donne sa hauteur (deux demi-tons d'écart au plus).
def _joue(d, num, f_src, f_note, dur, force, rng, tenue=False, pince=False, lie=False):
    """une note : (échantillons, niveau) — attaque naturelle de l'enregistrement, hauteur vivante, fin relâchée"""
    x = lire(d, num)
    i0 = int(np.argmax(np.abs(x) > 0.06 * np.abs(x).max()))
    x = x[max(0, i0 + int((0.09 if lie else -0.012) * SR)):]      # (note liée à la précédente : sans son début de souffle)
    n = int(dur * SR)
    t = np.arange(n) / SR
    vit = (4.0 * np.sin(2 * np.pi * 1.3 * t + rng.uniform(0, 6.28)) + 3.0 * np.sin(2 * np.pi * 2.9 * t + rng.uniform(0, 6.28))) * (0.5 if tenue else 1)
    cents = -14 * np.exp(-t / 0.05) + vit + rng.uniform(-5, 5) * (0 if tenue else 1)   # la note arrive par en dessous, respire, n'est jamais tout à fait « au cordeau »
    if tenue:
        cents *= 1 - lisse((t - 0.25) / 0.5) * 0.85               # le mi final se pose, juste
    pos = np.cumsum(f_note / f_src * 2 ** (cents / 1200))
    y = np.interp(pos, np.arange(len(x)), x)
    y = filt(y, f_note * 0.6, "high", 4)
    ref = np.sqrt((y[int(0.08 * SR):int(min(dur, 0.5) * SR)] ** 2).mean()) + 1e-9
    y = y / ref * force
    if lie:
        k = int(0.03 * SR)
        y[:k] *= np.sin(np.linspace(0, np.pi / 2, k)) ** 2
    k = int((0.07 if pince else 0.09) * SR)                     # (la corde est étouffée du doigt, sans claquer)
    y[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    return y


# Demande du propriétaire : pas de musique sur un écran encore vide. L'enseigne est lisible vers 0,5 s (voir « arrive » de la
# Chaumière dans web/index.html) : le motif entier est donc décalé de DEPART, sa première note part à 0,72 s ; avant, il n'y a
# que le vent et le premier grincement. Le plein du mi final ne bouge pas (2,70 s) : il enfle simplement un peu plus vite.
DEPART = 0.20


def _troubadour(d, nom, notes, finale, dossier, tambour=False, graine=None):
    """notes : [(début s, fichier, hauteur du fichier, hauteur jouée, durée, force)] ; finale : la même chose pour le mi final
    (sa durée court jusqu'au bout). Le mi final enfle jusqu'au plein (2,70 s), tient, s'éteint."""
    rng = np.random.default_rng(graine or len(nom) * 7 + 3)
    p = _arrivee(d, rng)
    p *= (1 - 0.5 * lisse((T - 0.5 - DEPART) / 0.6))[:, None]         # le fer et le vent laissent la place à la musique
    m = np.zeros(N)
    notes = [(n_[0] + DEPART,) + tuple(n_[1:]) for n_ in notes]
    finale = (finale[0] + DEPART,) + tuple(finale[1:])
    for k_, (t0, num, fs_, fn, dur, force) in enumerate(notes):
        y = _joue(d, num, fs_, fn, dur + 0.07, force, rng, pince=finale[-1], lie=k_ > 0 and not finale[-1])
        i = int(t0 * SR)
        m[i:i + len(y)] += y[:N - i]
    t0, num, fs_, fn, force, pince = finale
    y = _joue(d, num, fs_, fn, N / SR - t0 - 0.02, 1.0, rng, tenue=True, pince=pince, lie=not pince)
    t = np.arange(len(y)) / SR + t0
    if not pince:                                                   # un souffle tenu : il enfle, tient, s'éteint
        y *= (force + (1 - force) * lisse((t - t0) / (TF - t0))) * np.cos(np.clip((t - FIN_T) / FIN, 0, 1) * np.pi / 2) ** 2
    else:                                                           # une corde pincée : elle sonne et s'éteint d'elle-même, la fin est adoucie
        y *= np.cos(np.clip((t - FIN_T - 0.3) / (FIN - 0.3), 0, 1) * np.pi / 2) ** 2
    i = int(t0 * SR)
    m[i:i + len(y)] += y[:N - i]
    k = (T >= TF + 0.1) & (T <= TF + 0.7)
    m *= 0.14 / np.sqrt((m[k] ** 2).mean())
    if pince:
        m = 0.2 * np.tanh(m / np.abs(m).max() * 2.2)                # (une corde pincée se règle sur ses attaques, un peu arrondies, pas sur sa tenue)
    if tambour:                                                     # un tout petit tambourin sur cadre, trois coups légers
        tb = lire(d, "rtomtom_frame2")
        j = int(np.argmax(np.abs(tb) > 0.1 * np.abs(tb).max()))
        coup = filt(tb[max(0, j - 200):j + int(0.5 * SR)].copy(), 5000)
        coup *= np.exp(-np.arange(len(coup)) / (0.16 * SR))
        for (q, g) in tambour:
            ii = int((q + DEPART) * SR)
            m[ii:ii + len(coup)] += niveau(coup, g)[:N - ii]
    return finir(nom, p, np.stack([m, m], 1), dossier, quand=0.0, melodie=True)


FL_E, FL_A = ("LDFlute_susNV_E3_v3_1", 329.63), ("LDFlute_susNV_A3_v3_1", 440.0)
SOL4, LA4, SI4, FAD4, MI4 = 392.0, 440.0, 493.88, 369.99, 2 * MI3
MOTIF_FLUTE = [(0.52, *FL_A, SOL4, 0.36, 0.62), (0.85, *FL_A, LA4, 0.38, 0.78), (1.20, *FL_A, SI4, 0.12, 0.6), (1.30, *FL_A, LA4, 0.25, 0.7),
               (1.52, *FL_E, FAD4, 0.17, 0.72), (1.67, *FL_A, SOL4, 0.09, 0.55), (1.745, *FL_E, FAD4, 0.30, 0.66)]   # (… fa♯ avec son mordant)


# Le hautbois (retenu par le propriétaire) : deux vraies notes tenues sans vibrato, fa 4 et si bémol 4 (VSCO-2-CE, CC0), lues à
# la vitesse qui donne chaque hauteur du motif (deux demi-tons d'écart au plus).
HB_F, HB_B = ("Oboe_Sus_F3_v3_Main", 349.6), ("Oboe_Sus_A#3_v3_Main", 466.6)
MOTIF_HAUTBOIS = [(t, *(HB_F if fn < 400 else HB_B), fn, dur, force) for (t, _a, _b, fn, dur, force) in MOTIF_FLUTE]


def chaumiere(d, dossier=None, nom="chaumiere"):                  # le son de l'appli : hautbois, sur le fer, les chaînes et le vent
    return _troubadour(d, nom, MOTIF_HAUTBOIS, (2.01, *HB_F, MI4, 0.62, False), dossier, graine=227)   # (la prise écoutée et retenue)


def troubadour_1(d, dossier=None):                                 # 1) le même motif à la flûte (l'ancien son)
    return _troubadour(d, "troubadour_1", MOTIF_FLUTE, (2.01, *FL_E, MI4, 0.62, False), dossier)


def troubadour_2(d, dossier=None):                                 # 2) corde pincée seule (harpe : la plus proche d'un luth en vrai son libre)
    h = lambda n, f: ("KSHarp_%s_mf" % n, f)
    motif = [(0.50, *h("G3", 195.3), 196.0, 0.40, 0.8), (0.86, *h("B3", 245.4), 246.94, 0.38, 1.0), (1.21, *h("B3", 245.4), 220.0, 0.36, 0.8),
             (1.50, *h("G3", 195.3), 196.0, 0.10, 0.6), (1.585, *h("G3", 195.3), 185.0, 0.50, 0.85)]
    return _troubadour(d, "troubadour_2", motif, (2.04, *h("E3", 164.2), MI3, 1.0, True), dossier)


def troubadour_3(d, dossier=None):                                 # 3) flûte et tout petit tambourin
    return _troubadour(d, "troubadour_3", MOTIF_FLUTE, (2.01, *FL_E, MI4, 0.62, False), dossier, tambour=((0.50, 0.035), (0.85, 0.02), (1.30, 0.024), (2.01, 0.04)))


# ------------------------------------------------------------------ Années 50
# Le juke-box : une pièce tombe dans la fente (0,05 s), roule, bascule le mécanisme (0,38 s) ; il tourne et cliquette, le bras
# se pose sur le disque (1,25 s), le sillon souffle et craque doucement jusqu'à la fin ; la note (un orgue électrique chaud,
# léger battement de volume) enfle dessous. Repères pour l'image (ms) : pièce 50, mécanisme 380, bras posé 1250.
def annees50(d):
    rng = np.random.default_rng(12)
    pi, th, vi, si = lire(d, "0193"), lire(d, "2191"), lire(d, "0587"), lire(d, "2876")
    p = np.zeros((N, 2))
    # la pièce : un seul petit choc de métal (tintement aigu coupé), puis elle roule dans la glissière (bruit haché)
    i0 = int(np.argmax(np.abs(pi[:SR]) > 0.2 * np.abs(pi[:SR]).max()))
    choc = filt(filt(pi[max(0, i0 - 96):i0 + int(0.07 * SR)].copy(), 5200, "low", 4), 700, "high")
    choc *= np.exp(-np.arange(len(choc)) / (0.022 * SR))
    poser(p, niveau(choc, 0.20), 0.05, 0.4)
    dd = int(0.26 * SR)
    tt = np.arange(dd) / SR
    roule = filt(filt(rng.standard_normal(dd), 1100, "high"), 3600) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * np.cumsum(38 - 60 * tt + rng.standard_normal(dd) * 6) / SR))) * np.sin(np.pi * tt / 0.26) ** 1.5
    poser(p, niveau(roule, 0.10), 0.10, 0.45)
    # le mécanisme bascule : un déclic (thermostat) lu plus grave et un choc sourd
    clic = signal.resample_poly(th, 2, 1)
    clic = filt(filt(clic, 4800, "low", 4), 150, "high")
    clic *= np.exp(-np.arange(len(clic)) / (0.02 * SR))           # (sans la petite résonance du boîtier : un déclic sec)
    poser(p, niveau(clic, 0.19), 0.375, 0.5)
    dd = int(0.10 * SR)
    sourd = filt(filt(rng.standard_normal(dd), 260, "low", 3), 60, "high") * np.sin(np.pi * np.arange(dd) / dd) ** 2
    poser(p, niveau(sourd, 0.10), 0.37)
    # il tourne : un frottement haché, irrégulier (aucune hauteur), deux petits déclics
    dd = int(0.95 * SR)
    tt = np.arange(dd) / SR
    crans = np.zeros(dd)
    jj = np.cumsum(rng.uniform(0.03, 0.07, 60))
    for q in jj[jj < 0.93]:
        j = int(q * SR)
        e = rng.standard_normal(int(0.012 * SR)) * np.exp(-np.arange(int(0.012 * SR)) / (0.003 * SR))
        crans[j:j + len(e)] += e[:dd - j] * rng.uniform(0.5, 1)
    meca = filt(filt(crans, 500, "high"), 3400) * 1.0 + filt(filt(rng.standard_normal(dd), 350, "high"), 1900) * 0.22
    meca *= lisse(tt / 0.10) * (1 - lisse((tt - 0.72) / 0.23))
    poser(p, niveau(meca, 0.15), 0.42, 0.55)
    poser(p, niveau(filt(filt(th, 5000, "low", 4), 300, "high") * np.exp(-np.arange(len(th)) / (0.012 * SR)), 0.15), 0.93, 0.6)
    # le bras se pose : le petit choc du diamant, puis le sillon (souffle et craquements) jusqu'au bout
    pose = filt(filt(seg(vi, 0.42, 1.30, 0.004, 0.5), 5600, "low", 4), 90, "high")
    poser(p, niveau(pose, 0.17), 1.245, 0.5)
    n2 = N - int(1.6 * SR)
    sillon = filt(filt(si[int(1.0 * SR):int(1.0 * SR) + n2].copy(), 6000, "low", 4), 450, "high")
    sillon = niveau(np.tanh(sillon / (np.abs(sillon).max() * 0.25)), 0.075) * lisse(np.arange(n2) / SR / 0.5) + filt(filt(rng.standard_normal(n2), 400, "high"), 5000) * 0.004
    p[N - n2:, 0] += sillon
    p[N - n2:, 1] += np.roll(sillon, 173)
    p *= np.where(T < 1.6, sous_la_note(), 1)[:, None] * (1 - 0.45 * lisse((T - 1.6) / 1.0))[:, None]
    orgue = lambda k: {1: 1.0, 2: 0.55, 3: 0.32, 4: 0.22, 6: 0.10, 8: 0.06}.get(k, 0.0)
    return finir("annees50", p, note(orgue, 170, 2400, tremolo=0.05))


# ------------------------------------------------------------------ Cyberpunk
# L'hologramme se compose : des parasites numériques (paquets de bruit haché, 0,03 → 0,6 s), un balayage (un souffle large
# qui monte, 0,5 → 1,7 s), un grésillement de données très fin en fond ; la note (un synthé froid, creux, qui s'ouvre) enfle
# dessous. Tout est fabriqué par synthèse. Repères pour l'image (ms) : parasites 30-600, balayage 500-1700.
def cyberpunk(d=None):
    rng = np.random.default_rng(13)
    p = np.zeros((N, 2))

    def hache(n, pas):                                             # bruit « numérique » : valeurs tenues sur des durées inégales
        y = np.zeros(n)
        i = 0
        while i < n:
            k = int(rng.uniform(0.4, 1.8) * pas) + 1
            y[i:i + k] = rng.uniform(-1, 1)
            i += k
        return y
    # les parasites : des paquets brefs, serrés puis espacés
    t0 = 0.03
    for k in range(11):
        dd = int(rng.uniform(0.018, 0.055) * SR)
        e = filt(filt(hache(dd, rng.uniform(3, 14)), 700, "high"), 7500) * np.sin(np.pi * np.arange(dd) / dd) ** 0.5
        poser(p, niveau(e, rng.uniform(0.08, 0.16)), t0, rng.uniform(0.2, 0.8))
        t0 += dd / SR + rng.uniform(0.004, 0.05) * (1 + k * 0.12)
    # le balayage : du bruit dans une bande LARGE dont le centre monte (un souffle, pas un sifflement)
    dd = int(1.25 * SR)
    tt = np.arange(dd) / SR
    b = rng.standard_normal(dd)
    bal = np.zeros(dd)
    blocs = 64
    L = dd // blocs
    for q in range(blocs):                                         # (filtre recalculé par petits blocs fondus)
        fcq = 260 * (5200 / 260) ** ((q + 0.5) / blocs)
        y = signal.sosfiltfilt(signal.butter(1, [fcq / 1.9, min(fcq * 1.9, 20000)], "band", fs=SR, output="sos"), b)
        w = np.zeros(dd)
        a, z = max(0, q * L - L // 2), min(dd, (q + 1) * L + L // 2)
        w[a:z] = np.hanning(z - a)
        bal += y * w
    bal *= np.sin(np.pi * tt / 1.25) ** 1.6 * (1 + 0.25 * hache(dd, 900))
    poser(p, niveau(bal, 0.10), 0.48, 0.5)
    # le grésillement de données, en fond
    c = filt(filt(hache(N, 5), 2400, "high"), 8500) * 0.010 * (0.6 + 0.4 * np.abs(hache(N, 2600)))
    eg = lisse(T / 0.4) * np.where(T < TF, 0.6 + 0.4 * np.clip(T / TF, 0, 1) ** 2, 0.5 + 0.5 * np.exp(-(T - TF) / 0.5))
    p[:, 0] += c * eg
    p[:, 1] += np.roll(c, 149) * eg
    p *= sous_la_note(reste=0.45)[:, None]
    froid = lambda k: abs(np.sin(k * np.pi * 0.30)) / k ** 0.9      # une onde rectangulaire étroite : creuse, un peu nasale
    return finir("cyberpunk", p, note(froid, 140, 4200, graine=7))


# ------------------------------------------------------------------ Les dix autres époques
# Même charpente que les trois premières : un vrai bruit d'objet de l'époque (enregistrements CC0, voir
# ci/licences/Jingle-CREDITS.txt) qui se met en route → la note (mi 3) qui enfle → fin lisse. Les enregistrements de machines
# ont souvent un sifflement ou un ronflement (une hauteur à eux) : sans_raies() le retire, il ne reste que le bruit.
def sans_raies(x, seuil=2.0, larg=41):
    """Retire d'un enregistrement tout ce qui tient une hauteur (sifflement de moteur, ronflement du secteur) : dans chaque
    tranche de temps, aucune fréquence ne dépasse « seuil » fois le niveau de ses voisines. Le grain du bruit reste."""
    f, t, Z = signal.stft(x, SR, window="hann", nperseg=2048, noverlap=1536)
    A = np.abs(Z)
    fond = signal.medfilt2d(A, [larg, 1]) + 1e-12
    Z = Z * np.minimum(1.0, seuil * fond / (A + 1e-12))
    return signal.istft(Z, SR, window="hann", nperseg=2048, noverlap=1536)[1][:len(x)]


def debut(x, part=0.2):
    """l'instant (en échantillons) où un enregistrement commence vraiment"""
    return int(np.argmax(np.abs(x) > part * np.abs(x).max()))


def efficace(y, v):
    return y * (v / (np.sqrt((y ** 2).mean()) + 1e-9))


def fond(p, y, quand, larg=173):
    """un bruit continu, un peu élargi entre la gauche et la droite"""
    i = int(quand * SR)
    y = y[:N - i]
    p[i:i + len(y), 0] += y
    p[i:i + len(y), 1] += np.roll(y, larg)


def gresil(n, rng, par_s=700, bas=2600, haut=9000):
    """un grésillement fin et continu (bruit sans hauteur), comme celui du néon du jingle d'origine"""
    c = np.zeros(n)
    ii = rng.integers(0, n - 10, int(par_s * n / SR))
    c[ii] += rng.choice([-1, 1], len(ii)) * rng.uniform(0.2, 0.5, len(ii))
    return filt(filt(c, bas, "high"), haut)


# ---- Années 1930-40 : le cinéma de quartier. Le gros interrupteur de la cabine (0,05 s), le projecteur qui se lance (il prend
# sa vitesse en 0,9 s) et ronronne jusqu'au bout ; la note est une VRAIE clarinette (VSCO-2-CE), ramenée au mi 3.
# Repères pour l'image (ms) : interrupteur 50, projecteur lancé 1050.
def annees30(d):
    p = np.zeros((N, 2))
    sw = lire(d, "3061")
    i0 = debut(sw)
    c = filt(filt(sw[max(0, i0 - 96):i0 + int(0.45 * SR)].copy(), 5000, "low", 4), 150, "high")
    c *= np.exp(-np.arange(len(c)) / (0.07 * SR))
    poser(p, niveau(c, 0.19), 0.05, 0.45)
    pr = sans_raies(lire(d, "0065")[int(5.5 * SR):int(12.5 * SR)], 1.8)
    n = N - int(0.16 * SR)
    tt = np.arange(n) / SR
    v = 0.3 + 0.7 * (1 - (1 - np.clip(tt / 0.9, 0, 1)) ** 2.0)     # la mécanique a de l'inertie : elle prend sa vitesse
    y = np.interp(np.cumsum(v), np.arange(len(pr)), pr)
    y = filt(filt(y, 320, "high", 4), 5200)
    y = efficace(y, 0.034) * lisse(tt / 0.3)
    fond(p, y, 0.16, 97)
    p *= sous_la_note(reste=0.34)[:, None]
    n_, f = vraie_note(d, "DCClar_susLong_D2_v2_rr1_sum", 0.7, 146.83)
    return finir("annees30", p, n_)


# ---- Années 60 : le poste de télévision à lampes. Le gros bouton des chaînes, trois crans (0,06 / 0,40 / 0,74 s), une bouffée
# de neige entre deux chaînes après chacun, puis un petit crépitement d'ondes qui se calme ; la note (fabriquée : creuse et
# ronde, harmoniques impaires seulement) enfle dessous. Repères pour l'image (ms) : crans 60, 400, 740.
def annees60(d):
    rng = np.random.default_rng(60)
    p = np.zeros((N, 2))
    sw, za, ra = lire(d, "0540"), lire(d, "2134"), lire(d, "0312")
    for k, (src, quand, g) in enumerate(((0.15, 0.06, 0.18), (3.0, 0.40, 0.15), (4.5, 0.74, 0.17))):
        a = int(src * SR)
        s = sw[a:a + int(0.6 * SR)]
        i0 = debut(s, 0.3)
        c = filt(filt(s[max(0, i0 - 96):i0 + int(0.16 * SR)].copy(), 4800, "low", 4), 180, "high")
        c *= np.exp(-np.arange(len(c)) / (0.035 * SR))
        poser(p, niveau(c, g), quand, 0.5)
        dd = int((0.11, 0.09, 0.16)[k] * SR)
        j = int((0.05 + 0.1 * k) * SR)
        b = filt(filt(za[j:j + dd].copy(), 6000, "low", 4), 600, "high") * np.sin(np.pi * np.arange(dd) / dd) ** 0.7
        poser(p, niveau(b, (0.075, 0.06, 0.085)[k]), quand + 0.035, 0.5)
    cr = sans_raies(np.tile(ra, 2)[:N - int(0.9 * SR)], 1.8)
    cr = filt(filt(cr, 5200, "low", 4), 500, "high")
    cr = filt(np.tanh(cr / (np.abs(cr).max() * 0.3)), 500, "high", 4)       # (ses plus gros craquements arrondis, sans coup sourd)
    tc = np.arange(len(cr)) / SR
    cr = efficace(cr, 0.02) * lisse(tc / 0.25) * (1 - 0.8 * lisse((tc - 0.6) / 1.6))   # il se calme quand la note arrive
    fond(p, cr, 0.9, 131)
    p *= sous_la_note(reste=0.3)[:, None]
    creux = lambda k: 1.0 / k ** 1.7 if k % 2 else 0.0
    return finir("annees60", p, note(creux, 160, 3000, graine=6))


# ---- Années 70 : le projecteur de diapositives. Le panier avance (un vrai « clac-clac », 0,06 → 1,2 s), le ventilateur
# tourne, une seconde vue passe (1,30 s) ; la note (fabriquée : ronde, avec une bosse dans le timbre qui monte lentement, sans
# changer de hauteur) enfle dessous. Repères pour l'image (ms) : première vue 100 → 1000, seconde vue 1300.
def annees70(d):
    p = np.zeros((N, 2))
    a, b, ve = lire(d, "2965"), lire(d, "2966"), lire(d, "0078")
    c = filt(filt(seg(a, 0.28, 1.5, 0.01, 0.12), 5500, "low", 4), 120, "high")
    poser(p, niveau(np.tanh(c / (np.abs(c).max() * 0.45)), 0.2), 0.06, 0.45)
    c = filt(filt(seg(b, 0.36, 0.64, 0.01, 0.08), 5500, "low", 4), 120, "high")
    poser(p, niveau(c, 0.13), 1.30, 0.55)
    v = sans_raies(ve[int(0.5 * SR):int(0.5 * SR) + N - int(0.25 * SR)], 1.8)
    v = filt(filt(v, 300, "high", 4), 3400)
    v = efficace(v, 0.02) * lisse(np.arange(len(v)) / SR / 0.6)
    fond(p, v, 0.25, 157)
    p *= sous_la_note(reste=0.4)[:, None]

    def bosse(f, x):                                               # une bosse dans le timbre, qui monte de 420 à 1500 Hz
        fr = 420 * (1500 / 420) ** lisse(x)
        return 1 + 2.4 * np.exp(-np.log2(f / fr) ** 2 / (2 * 0.4 ** 2))
    return finir("annees70", p, note(lambda k: 1.0 / k ** 1.25, 200, 2600, graine=17, forme=bosse))


# ---- Années 80 : le néon qu'on branche. Trois petits chocs de l'amorçage (vrais tintements d'ampoule, le tintement aigu
# retiré : 0,08 / 0,42 / 0,80 s), chacun suivi d'une bouffée de grésillement, puis le grésillement s'installe ; la note
# (fabriquée : un synthé en dents de scie dont le filtre s'ouvre grand) enfle dessous. Repères (ms) : 80, 420, 800.
def annees80(d):
    rng = np.random.default_rng(80)
    p = np.zeros((N, 2))
    am = lire(d, "2146")
    for k, (a, b, quand, g) in enumerate(((0.05, 0.27, 0.08, 0.19), (0.35, 0.62, 0.42, 0.17), (0.93, 1.2, 0.80, 0.19))):
        c = filt(filt(seg(am, a, b, 0.002, 0.08), 2100, "low", 8), 350, "high")
        c *= np.exp(-np.arange(len(c)) / (0.045 * SR))
        poser(p, niveau(c, g), quand, 0.35 + 0.15 * k)
        dd = int((0.09, 0.13, 0.2)[k] * SR)
        e = gresil(dd, rng, 1100, 1800) * np.sin(np.pi * np.arange(dd) / dd) ** 0.6
        poser(p, niveau(e, (0.10, 0.12, 0.14)[k]), quand + 0.03, 0.65 - 0.15 * k)
    c = gresil(N, rng) * 0.4 + filt(filt(rng.standard_normal(N), 3000, "high"), 8000) * 0.003
    eg = lisse((T - 0.95) / 0.5) * np.where(T < TF, 0.6 + 0.4 * np.clip(T / TF, 0, 1) ** 2, 0.45 + 0.55 * np.exp(-(T - TF) / 0.5))
    p[:, 0] += c * eg * 0.9
    p[:, 1] += np.roll(c, 137) * eg * 0.9
    p *= sous_la_note(reste=0.45)[:, None]
    return finir("annees80", p, note(lambda k: 1.0 / k, 220, 5200, graine=9))


# ---- Années 90 : le magnétoscope. La cassette vidéo avalée par l'appareil (vrai enregistrement, 0,05 → 0,9 s), la mécanique
# qui charge la bande, trois bandes de neige du réglage de l'image (0,95 → 1,65 s), le souffle de la bande ; la note
# (fabriquée : sombre, un peu granuleuse) enfle dessous. Repères (ms) : cassette 50-900, neige 950-1650.
def annees90(d):
    rng = np.random.default_rng(90)
    p = np.zeros((N, 2))
    ins, me, za = lire(d, "2690"), lire(d, "2691"), lire(d, "2134")
    c = filt(filt(seg(ins, 1.08, 1.98, 0.01, 0.12), 5500, "low", 4), 100, "high")
    poser(p, niveau(c, 0.2), 0.05, 0.5)
    m = sans_raies(me[int(1.5 * SR):int(3.5 * SR)], 1.35)
    m = filt(filt(m, 300, "high", 4), 4200)
    tt = np.arange(len(m)) / SR
    m = efficace(m, 0.03) * lisse(tt / 0.3) * (1 - lisse((tt - 1.2) / 0.8))
    fond(p, m, 0.85, 113)
    for k, (quand, dur, g) in enumerate(((0.95, 0.15, 0.075), (1.22, 0.12, 0.06), (1.48, 0.17, 0.045))):
        dd = int(dur * SR)
        j = int((0.04 + 0.08 * k) * SR)
        b = filt(filt(za[j:j + dd].copy(), 6000, "low", 4), 900, "high") * np.sin(np.pi * np.arange(dd) / dd) ** 0.6
        b *= 0.6 + 0.4 * np.sign(np.sin(2 * np.pi * np.cumsum(55 + rng.standard_normal(dd) * 14) / SR))   # (haché, irrégulier)
        poser(p, niveau(b, g), quand, 0.3 + 0.2 * k)
    s = filt(filt(rng.standard_normal(N), 400, "high"), 6000) * 0.0045 * lisse((T - 0.9) / 0.5)
    fond(p, s, 0.0, 149)
    p *= sous_la_note(reste=0.4)[:, None]
    return finir("annees90", p, note(lambda k: 1.0 / k ** 1.2, 150, 1700, graine=19, grain=0.02))


# ---- Années 2000 : le lecteur de disques. Le tiroir se referme (vrai enregistrement, 0,05 s), un second déclic (0,62 s), le
# disque prend sa vitesse (vrai enregistrement, privé de son sifflement) ; la note (fabriquée : le mi et ses octaves
# seulement, claire et lisse) enfle dessous. Repères (ms) : tiroir 50-450, déclic 620, disque lancé 750 → 2000.
def annees2000(d):
    p = np.zeros((N, 2))
    ti, di = lire(d, "2654"), lire(d, "2651")
    c = sans_raies(seg(ti, 0.2, 0.66, 0.008, 0.1), 1.6)
    c = filt(filt(c, 5200, "low", 4), 380, "high", 4)
    poser(p, niveau(c, 0.19), 0.05, 0.5)
    c = sans_raies(seg(ti, 1.03, 1.34, 0.008, 0.1), 1.6)
    c = filt(filt(c, 5200, "low", 4), 380, "high", 4)
    poser(p, niveau(c, 0.12), 0.62, 0.55)
    y = sans_raies(di[int(0.7 * SR):int(0.7 * SR) + N - int(0.75 * SR)], 1.5)
    y = filt(filt(y, 450, "high", 4), 3200, "low", 4)             # (sans ses bouffées aiguës, qui vont et viennent d'un coup)
    tt = np.arange(len(y)) / SR
    y = y / (np.sqrt(np.maximum(filt(y * y, 5, "low"), 0)) + np.abs(y).max() * 0.05)   # (ses à-coups aplanis : un souffle régulier)
    y = efficace(y, 0.032) * lisse(tt / 0.9)
    fond(p, y, 0.75, 127)
    p *= sous_la_note(reste=0.3)[:, None]
    octaves = lambda k: {1: 1.0, 2: 0.55, 4: 0.32, 8: 0.16, 16: 0.07}.get(k, 0.0)
    return finir("annees2000", p, note(octaves, 180, 6500, graine=21))


# ---- Années 2010 : l'appli. Un doigt qui touche l'écran (vrai enregistrement, 0,06 s), un souffle d'air quand la tuile
# s'ouvre (0,2 → 1,1 s) ; la note (fabriquée : presque pure, avec un rien de souffle) enfle dessous.
# Repères (ms) : doigt 60, ouverture 200 → 1100.
def annees2010(d):
    rng = np.random.default_rng(2010)
    p = np.zeros((N, 2))
    do = lire(d, "2650")
    s = do[int(6.3 * SR):int(7.2 * SR)]
    i0 = debut(s, 0.3)
    c = filt(filt(s[max(0, i0 - 96):i0 + int(0.1 * SR)].copy(), 4500, "low", 4), 150, "high")
    c *= np.exp(-np.arange(len(c)) / (0.03 * SR))
    poser(p, niveau(c, 0.16), 0.06, 0.5)
    dd = int(0.9 * SR)
    tt = np.arange(dd) / SR
    a = filt(filt(rng.standard_normal(dd), 700, "high"), 3600) * np.sin(np.pi * tt / 0.9) ** 2.2
    g = niveau(a, 0.085)
    i = int(0.2 * SR)
    pan = np.linspace(0.3, 0.7, dd)
    p[i:i + dd, 0] += g * np.cos(pan * np.pi / 2) * 1.414
    p[i:i + dd, 1] += g * np.sin(pan * np.pi / 2) * 1.414
    pur = lambda k: {1: 1.0, 2: 0.2, 3: 0.06}.get(k, 0.0)
    return finir("annees2010", p, note(pur, 200, 2400, souffle=0.004, graine=23))


# ---- Minimaliste : presque rien. Un interrupteur (vrai enregistrement, 0,06 s), le silence de la pièce, et la note la plus
# nue de toutes (fabriquée : la fondamentale, à peine deux harmoniques). Repère (ms) : interrupteur 60.
def minimaliste(d):
    rng = np.random.default_rng(1)
    p = np.zeros((N, 2))
    sw = lire(d, "0036")
    i0 = debut(sw, 0.3)
    c = filt(filt(sw[max(0, i0 - 96):i0 + int(0.14 * SR)].copy(), 4800, "low", 4), 160, "high")
    c *= np.exp(-np.arange(len(c)) / (0.03 * SR))
    poser(p, niveau(c, 0.15), 0.06, 0.5)
    fond(p, filt(filt(rng.standard_normal(N), 200, "high"), 3000) * 0.0016 * lisse(T / 0.3), 0.0, 163)
    nu = lambda k: {1: 1.0, 2: 0.07, 3: 0.02}.get(k, 0.0)
    return finir("minimaliste", p, note(nu, 250, 1200, graine=29))


# ---- Gothique : l'orgue d'église. TROIS sons, tirés au hasard à chaque lancement (décision du propriétaire, qui a refusé la
# note d'orgue filtrée d'avant : « ça ne sonne pas orgue »). L'orgue est le VRAI plein jeu enregistré de la banque VSCO-2-CE
# (Keys/Organ/Loud : clavier « Rode_Man3Open », pédalier « Rode_Pedal », CC0), chaque note à sa hauteur d'origine ou montée d'un
# ou deux demi-tons au plus, SANS AUCUN FILTRE : attaque naturelle des tuyaux, son tenu droit, coupure nette, puis une
# réverbération de nef faite par code (prédélai, 3,5 s). Ces sons ne suivent donc pas la charpente des autres époques (pas de
# note qui enfle, durée de 6 s et plus) ; le fond reste, discret : une allumette (0,05 s), les bougies qui prennent
# (0,75 / 1,15 / 1,55 s), deux cliquetis de chaîne, la soufflerie. Tout est en mi (des mi seuls, ou une ligne à l'octave).
#   gothique1 : l'accord tenu — la pédale et le mi grave entrent (0,95 s), le plein jeu sur trois octaves attaque (2,70 s).
#   gothique2 : un geste À LA MANIÈRE de l'ouverture d'une toccata du XVIIIe siècle (œuvre du domaine public ; exécution
#               originale, aucun enregistrement existant n'est repris), monté d'un ton pour finir sur le mi : mordant, silence
#               où la nef résonne, descente, mi tenu. Rythme posé : 1,15 fois plus lent que le premier essai (réglé avec le propriétaire).
#   gothique3 : un geste à nous, lent : sol, fa dièse (en octaves), puis le mi en plein jeu avec la pédale.
# « plein » de chacun (table DEM de web/index.html) = l'instant où le mi tenu arrive ; affiché à la fabrication.
_org = {}


def _tuyau(d, fam, touche, dur):
    """la touche « touche » (1 = do) : l'échantillon de cette touche, ou celui d'un ou deux demi-tons plus bas lu plus vite"""
    n = touche - (touche - 1) % 3
    nom = "%s_%02d" % (fam, n)
    if nom not in _org:
        x = lire(d, nom)
        _org[nom] = x[max(0, debut(x, 0.04) - 240):]
    x = _org[nom]
    r = 2 ** ((touche - n) / 12)
    y = np.interp(np.arange(0, min(len(x) - 2, (dur + 0.1) * SR * r), r), np.arange(len(x)), x)[:int(dur * SR)]
    y = y / np.sqrt((y[int(0.1 * SR):int(min(dur, 1.0) * SR)] ** 2).mean() + 1e-12)
    k = int(0.045 * SR)
    y[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2          # la touche relâchée : net, sans clic
    y[:96] *= np.linspace(0, 1, 96)
    return y


def _orgue(d, nom, notes, plein, tenue=1.35, dossier=None):
    """notes : [(début s, durée s, touches du clavier, touche du pédalier ou None)] ; le mi final (plein jeu, pédale) part à « plein »"""
    n = int((plein + tenue + 1.95) * SR)
    t = np.arange(n) / SR
    m = np.zeros(n)
    for t0, dur, touches, ped in list(notes) + [(plein, tenue, [5, 17, 29, 41], 5)]:
        i = int(t0 * SR)
        for q in touches:
            y = _tuyau(d, "Rode_Man3Open", q, dur)
            m[i:i + len(y)] += y[:n - i]
        if ped:
            y = _tuyau(d, "Rode_Pedal", ped, dur)
            m[i:i + len(y)] += 0.9 * y[:n - i]
    st = []
    for g in (5, 6):                                               # la nef : deux queues différentes, gauche et droite
        r = np.random.default_rng(g)
        nh = int(3.9 * SR)
        th = np.arange(nh) / SR
        h = r.standard_normal(nh) * 10 ** (-3 * th / 3.5)
        h = filt(h, 6000, "low", 1) * 0.5 + filt(h, 1800, "low", 1)
        h[:int(0.03 * SR)] *= np.linspace(0, 1, int(0.03 * SR))
        h /= np.sqrt((h ** 2).sum())
        w = np.concatenate([np.zeros(int(0.045 * SR)), signal.fftconvolve(m, h)])[:n]
        st.append(m + 0.5 * w)
    st = np.stack(st, 1)
    st *= 0.2 / np.sqrt((st[int((plein + 0.2) * SR):int((plein + 1.2) * SR)] ** 2).mean())
    # le fond (les mêmes bruits qu'avant), discret, qui s'efface sous l'orgue
    rng = np.random.default_rng(13)
    p = np.zeros((n, 2))
    al, so, ch = lire(d, "0004"), lire(d, "Rode_Blower"), lire(d, "0360")
    i0 = debut(al, 0.25)
    c = filt(filt(al[max(0, i0 - int(0.03 * SR)):i0 + int(1.3 * SR)].copy(), 6000, "low", 4), 220, "high")
    k = int(0.5 * SR)
    c[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    c[:int(0.01 * SR)] *= np.linspace(0, 1, int(0.01 * SR))
    poser(p, niveau(np.tanh(c / (np.abs(c).max() * 0.22)), 0.15), 0.03, 0.45)
    for quand, g, pan in ((0.75, 0.05, 0.3), (1.15, 0.045, 0.7), (1.55, 0.04, 0.5)):
        dd = int(0.2 * SR)
        e = filt(filt(rng.standard_normal(dd), 900, "low", 3), 140, "high") * np.sin(np.pi * np.arange(dd) / dd) ** 2
        poser(p, niveau(e, g), quand, pan)
    for a, quand, g, pan in ((0.36, 0.42, 0.03, 0.6), (0.62, 1.34, 0.02, 0.4)):
        poser(p, niveau(filt(filt(seg(ch, a, a + 0.26, 0.03, 0.08), 4300, "low", 6), 480, "high", 4), g), quand, pan)
    b = sans_raies(so[int(6 * SR):int(6 * SR) + n - int(0.3 * SR)], 1.7)
    b = filt(filt(b, 1300, "low", 3), 95, "high", 4)
    b = efficace(b, 0.016) * lisse(np.arange(len(b)) / SR / 0.6)
    i = int(0.3 * SR)
    p[i:i + len(b), 0] += b
    p[i:i + len(b), 1] += np.roll(b, 211)
    p *= (np.cos(np.clip((t - 3.2) / 1.9, 0, 1) * np.pi / 2) ** 2)[:, None]
    p += st
    k = int(0.5 * SR)
    p[-k:] *= (np.cos(np.linspace(0, np.pi / 2, k)) ** 2)[:, None]
    p[-8:] = 0
    p[:960] *= np.linspace(0, 1, 960)[:, None]
    os.makedirs(dossier or SORTIE, exist_ok=True)
    for _ in range(3):                                             # −14 LUFS, et aucune pointe au-dessus de −3 dBFS (les plus hautes sont arrondies)
        p *= 10 ** ((-14.0 - lufs(p)) / 20)
        p = np.where(np.abs(p) > 0.5, np.sign(p) * (0.5 + 0.2 * np.tanh((np.abs(p) - 0.5) / 0.2)), p)
    tmp = os.path.join(SORTIE, "_" + nom + ".wav")
    ecrire_wav(tmp, p)
    ogg = os.path.join(dossier or SORTIE, nom + ".ogg")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp, "-c:a", "libopus", "-b:a", "72k", "-map_metadata", "-1", "-bitexact", ogg], check=True)
    os.remove(tmp)
    print("%-10s plein (franc) %d ms ; durée %.2f s (duree %d ms) ; %.1f LUFS ; crête %.1f dBFS ; %d octets"
          % (nom, round(plein * 1000), n / SR, round(n / SR * 1000), lufs(p), 20 * np.log10(np.abs(p).max()), os.path.getsize(ogg)))
    if os.environ.get("SPECTRO"):
        spectro(p, os.path.join(os.environ["SPECTRO"], "spectro_" + nom + ".png"), nom)
    return p


def gothique1(d, dossier=None):
    return _orgue(d, "gothique1", [(0.95, 3.10, [5], 5)], 2.70, dossier=dossier)


def _toccata(lent):
    """le geste, joué « lent » fois plus posément (1 = le premier essai) : mordant si-la-si tenu, silence, descente la-sol-fa dièse-mi-ré dièse"""
    oc = lambda q: [q, q + 12, q + 24]
    c, t = 0.10 * lent, 0.45
    notes = [(t, c + 0.012, oc(24), None), (t + c, c + 0.012, oc(22), None), (t + 2 * c, 0.80 * lent, oc(24), None)]
    t += 2 * c + 0.80 * lent + 0.48 * lent                        # le silence : la nef résonne
    for k, q in enumerate((22, 20, 19, 17)):
        notes.append((t + k * c, c + 0.012, oc(q), None))
    notes.append((t + 4 * c, 0.27 * lent + 0.012, oc(16), None))
    return notes, round(t + 4 * c + 0.27 * lent, 2)


def gothique2(d, dossier=None, lent=1.15, nom="gothique2"):       # rythme retenu (retours du propriétaire : « ralentis », puis « accélère un chouïa »)
    notes, plein = _toccata(lent)
    return _orgue(d, nom, notes, plein, dossier=dossier)


# variantes d'écoute du rythme (hors de l'appli) : 1 = le premier essai ; 1,25 ; 1,38 ; 1,54
def gothique2_r100(d, dossier=None):
    return gothique2(d, dossier, 1.0, "gothique2_rythme_x1_00")


def gothique2_r125(d, dossier=None):
    return gothique2(d, dossier, 1.25, "gothique2_rythme_x1_25")


def gothique2_r138(d, dossier=None):
    return gothique2(d, dossier, 1.38, "gothique2_rythme_x1_38")


def gothique2_r154(d, dossier=None):
    return gothique2(d, dossier, 1.54, "gothique2_rythme_x1_54")


def gothique3(d, dossier=None):
    return _orgue(d, "gothique3", [(0.95, 0.83, [20, 32], None), (1.78, 0.93, [19, 31], None)], 2.70, dossier=dossier)


# ---- Post-apocalyptique : le vieux panneau de tôle. Il pivote sur son boulon en grinçant (vrai frottement de métal, privé
# de son cri : 0,05 → 0,85 s) et vient buter contre son poteau (un choc sourd de tôle, 0,86 s) ; un groupe électrogène prend
# au loin (0,95 s), s'emballe un instant puis tourne au ralenti jusqu'au bout ; la lampe de chantier tinte en s'allumant
# (1,30 / 1,62 s) ; la note (fabriquée : rêche, comme sortie d'un petit haut-parleur de récupération) enfle dessous.
# Repères pour l'image (ms) : grincement 50-850, butée 860, moteur 950, lampe 1300 et 1620.
def postapo(d):
    rng = np.random.default_rng(77)
    p = np.zeros((N, 2))
    mo, am, gr = lire(d, "2545"), lire(d, "2143"), lire(d, "0779")
    c = sans_raies(gr[int(3.3 * SR):int(4.5 * SR)], 1.25, 61)[int(0.1 * SR):int(0.9 * SR)]
    c = filt(filt(c, 4200, "low", 4), 260, "high", 4)
    tt = np.arange(len(c)) / SR
    c = c / (np.sqrt(np.maximum(filt(c * c, 8, "low"), 0)) + np.abs(c).max() * 0.08)   # (un frottement continu, sans à-coups)
    c *= np.sin(np.pi * np.clip(tt / 0.8, 0, 1)) ** 0.8 * (0.75 + 0.25 * np.sin(2 * np.pi * 3.1 * tt))
    poser(p, niveau(c, 0.11), 0.05, 0.45)
    dd = int(0.22 * SR)                                            # la butée : un choc sourd et un court frémissement de tôle (du bruit)
    tt = np.arange(dd) / SR
    e = filt(filt(rng.standard_normal(dd), 520, "low", 3), 90, "high") * np.exp(-tt / 0.03) + filt(filt(rng.standard_normal(dd), 900, "high"), 3000) * np.exp(-tt / 0.05) * 0.35
    e[:48] *= np.linspace(0, 1, 48)
    poser(p, niveau(e, 0.17), 0.86, 0.5)
    r = sans_raies(mo[int(3.85 * SR):int(5.2 * SR)], 1.6)
    r = filt(filt(r, 5000, "low", 4), 120, "high", 4)
    tt = np.arange(len(r)) / SR
    r = efficace(r, 0.05) * lisse(tt / 0.06) * (1 - lisse((tt - 0.55) / 0.75))
    fond(p, r, 0.95, 89)
    ra = sans_raies(mo[int(8.7 * SR):int(12.1 * SR)], 1.6)
    ra = filt(filt(ra, 4500, "low", 4), 120, "high", 4)
    ra = np.concatenate([ra, ra[::-1]])[:N - int(1.55 * SR)]
    tt = np.arange(len(ra)) / SR
    ra = efficace(ra, 0.03) * lisse(tt / 0.7)
    fond(p, ra, 1.55, 101)
    for quand, g, pan in ((1.30, 0.06, 0.3), (1.62, 0.05, 0.7)):
        e = filt(filt(seg(am, 0.05, 0.25, 0.002, 0.08), 2100, "low", 8), 400, "high")
        e *= np.exp(-np.arange(len(e)) / (0.04 * SR))
        poser(p, niveau(e, g), quand, pan)
    p *= sous_la_note(reste=0.5)[:, None]
    petit_hp = lambda f, x: 1.0 / (1 + (380.0 / f) ** 3) / (1 + (f / 2300.0) ** 4) * 3
    return finir("postapo", p, note(lambda k: 1.0 / k ** 0.9, 300, 3000, graine=31, forme=petit_hp, grain=0.035))


EPOQUES = {"chaumiere": chaumiere, "annees50": annees50, "cyberpunk": cyberpunk, "annees30": annees30, "annees60": annees60, "annees70": annees70,
           "annees80": annees80, "annees90": annees90, "annees2000": annees2000, "annees2010": annees2010, "minimaliste": minimaliste,
           "gothique1": gothique1, "gothique2": gothique2, "gothique3": gothique3, "postapo": postapo}
ESSAIS = {"troubadour_1": troubadour_1, "troubadour_2": troubadour_2, "troubadour_3": troubadour_3, "gothique2_r100": gothique2_r100, "gothique2_r125": gothique2_r125, "gothique2_r138": gothique2_r138, "gothique2_r154": gothique2_r154}
if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__ or "python3 outils/jingle/epoques.py <dossier des enregistrements> [époque…]")
    for e in (sys.argv[2:] or list(EPOQUES)):
        if e in ESSAIS:                                            # une variante à faire écouter : hors de l'appli
            ESSAIS[e](sys.argv[1], os.environ.get("ESSAIS") or sys.exit("ESSAIS=<dossier> pour les variantes"))
        else:
            EPOQUES[e](sys.argv[1])
