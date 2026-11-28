# Le lettrage du propriétaire, rendu en pièces de FER FORGÉ (relief, grain martelé, arêtes cuivrées, ombre portée, rivets) :
# neuf images avec transparence, une par lettre, éclairées depuis le bas à droite (la lanterne). Et les deux maillons de chaîne
# répétables, découpés dans la plaque du propriétaire.   python3 outils/demarrage/fer_forge.py <lettrage.png> <plaque.webp> <sortie.json> (images du propriétaire, hors du dépôt)
import sys, io, json, base64, numpy as np
from PIL import Image
from scipy import ndimage as nd
im = np.array(Image.open(sys.argv[1]).convert("L")).astype(float); b = im < 128
plq = np.array(Image.open(sys.argv[2]).convert("RGBA")).astype(float)
lab, n = nd.label(b); sz = nd.sum(b, lab, range(1, n + 1))
gros = [i for i in range(n) if sz[i] > 5000]; gros.sort(key=lambda i: nd.center_of_mass(lab == i + 1)[1]); assert len(gros) == 9
disque = np.hypot(*np.mgrid[-3:4, -3:4]) <= 3.2
X0, Y0, LW = 42, 68, 2096                                  # le mot dans l'image ; LW = sa largeur
ECH = 803 / LW                                             # rendu final : le mot fait 803 px de large (1,5 fois sa taille à l'écran sur une plaque de 800 px)
rng = np.random.default_rng(7)
g = plq[425:515, 170:630, :3].mean(2); g = g / g.mean()    # le grain de la pierre du bandeau, pour que le fer ait la même matière
grain = np.array(Image.fromarray(np.clip(g * 128, 0, 255).astype(np.uint8)).resize((im.shape[1], im.shape[0]), Image.BICUBIC)).astype(float) / 128
bosse = nd.gaussian_filter(rng.standard_normal(im.shape), 7) * 7 * 0.10 + nd.gaussian_filter(rng.standard_normal(im.shape), 2.2) * 2.2 * 0.03   # le martelage
Lx, Ly, Lz = np.array([0.74, 0.30, 0.60]) / np.linalg.norm([0.74, 0.30, 0.60])   # la lumière vient de la droite, un peu par en dessous (la lanterne)
def webp(a, q=82):
    o = io.BytesIO(); Image.fromarray(a.astype(np.uint8), "RGBA").save(o, "WEBP", quality=q, alpha_quality=92, method=6); return "data:image/webp;base64," + base64.b64encode(o.getvalue()).decode()
out = {"L": [], "ch": []}; tot = 0
for k, i in enumerate(gros):
    m = lab == i + 1
    for j in range(n):
        if j not in gros and sz[j] > 150 and int(np.argmin([abs(nd.center_of_mass(lab == j + 1)[1] - nd.center_of_mass(lab == q + 1)[1]) for q in gros])) == k: m |= lab == j + 1
    m = nd.binary_closing(np.pad(m, 6), disque)[6:-6, 6:-6] | m
    m = nd.gaussian_filter(m.astype(float), 0.8) > 0.5
    ys, xs = np.where(m); P = 34; x0, x1, y0, y1 = max(0, xs.min() - P), min(im.shape[1], xs.max() + P), max(0, ys.min() - P), min(im.shape[0], ys.max() + P)
    M = m[y0:y1, x0:x1]; d = nd.distance_transform_edt(M); R = 17.0
    u = np.clip(d / R, 0, 1); h = np.sqrt(1 - (1 - u) ** 2) * R * 1.15 + np.clip(d / 45, 0, 1) * 6        # un biseau arrondi, puis un léger bombé
    h += bosse[y0:y1, x0:x1] * M * R
    # deux rivets : au plus épais de la pièce, dans sa moitié haute et dans sa moitié basse
    riv = []; hh = M.shape[0]; yy, xx = np.mgrid[0:M.shape[0], 0:M.shape[1]]
    for a, c in ((0, hh // 2), (hh // 2, hh)):
        dd = d[a:c]; 
        if dd.max() < 9: continue
        ry, rx = np.unravel_index(np.argmax(dd), dd.shape); ry += a; riv.append((rx, ry))
        r2 = (xx - rx) ** 2 + (yy - ry) ** 2; h = np.where(r2 < 49, h + np.sqrt(np.maximum(49 - r2, 0)) * 0.9, h); h = np.where((r2 >= 49) & (r2 < 81), h - 1.6, h)
    h = nd.gaussian_filter(h, 0.9); gy, gx = np.gradient(h); nz = 1 / np.sqrt(gx ** 2 + gy ** 2 + 1); dif = np.clip((-gx * Lx - gy * Ly + Lz) * nz, 0, 1)
    arete = np.clip(1 - d / (R * 1.1), 0, 1) ** 0.6 * M                                                        # les arêtes : c'est là que le fer est usé et accroche la lumière
    gr = (0.7 + 0.3 * grain[y0:y1, x0:x1])[..., None]
    lum = np.clip((dif - 0.5) / 0.5, 0, 1)                                                                     # le côté tourné vers la lanterne
    col = np.array([54, 45, 40.0]) * gr * (0.22 + 1.15 * dif[..., None] ** 1.5) \
        + np.array([214, 104, 44.0]) * (arete * lum ** 1.1)[..., None] * 1.15 \
        + np.array([170, 86, 40.0]) * (np.clip(1 - np.abs(d - 2.5) / 2.5, 0, 1) * M * (0.25 + 0.75 * lum))[..., None] * 0.42
    col = np.clip(col, 0, 255)
    sh = np.clip(nd.gaussian_filter(nd.shift(M.astype(float), (-6, -13), order=1), 5) * 1.25, 0, 0.92)                             # l'ombre portée, courte, à l'opposé de la lumière
    A = M + (1 - M) * sh; rgba = np.dstack([col * M[..., None], A * 255])
    w2, h2 = round(M.shape[1] * ECH), round(M.shape[0] * ECH)
    pm = np.dstack([rgba[..., :3] * (rgba[..., 3:] / 255), rgba[..., 3:]])                                     # (réduction en couleurs prémultipliées : pas de liseré)
    r = np.dstack([np.array(Image.fromarray(pm[..., c].astype(np.float32)).resize((w2, h2), Image.LANCZOS)) for c in range(4)]); al = np.clip(r[..., 3:], 1e-3, 255)
    r = np.dstack([np.clip(r[..., :3] / (al / 255), 0, 255), np.clip(r[..., 3], 0, 255)])
    u8 = webp(r); tot += len(u8)
    # l'empreinte que la pièce laisse si elle tombe : sa forme seule (sans l'ombre), en petit, bords adoucis
    mk = np.array(Image.fromarray((M * 255).astype(np.uint8)).resize((max(1, w2 // 2), max(1, h2 // 2)), Image.LANCZOS))
    m8 = webp(np.dstack([np.full(mk.shape, 255), np.full(mk.shape, 255), np.full(mk.shape, 255), mk]), 60); tot += len(m8)
    out["L"].append([round((x0 - X0) / LW, 4), round((y0 - Y0) / LW, 4), round(M.shape[1] / LW, 4), round(M.shape[0] / LW, 4), [[round(rx / M.shape[1], 3), round(ry / M.shape[0], 3)] for rx, ry in riv], u8, m8])
    print("RemBoBine"[k], w2, h2, len(u8), riv)
# les maillons : dans la plaque (800 px de large), chaque chaîne sort par le haut au milieu d'un maillon vu de profil, et un autre
# milieu de maillon de profil se trouve 63 px plus bas : ce morceau se répète donc tel quel (les 3 dernières lignes fondues dans les premières)
for xa in (139, 608):
    t = plq[3:66, xa:xa + 51].copy()
    for q in range(3): w = (q + 1) / 4; t[60 + q] = t[60 + q] * (1 - w) + plq[q, xa:xa + 51] * w
    u8 = webp(t, 88); tot += len(u8); out["ch"].append([xa, u8]); print("maillons", xa, len(u8))
json.dump(out, open(sys.argv[3], "w"), separators=(",", ":")); print("total", tot, "octets")
