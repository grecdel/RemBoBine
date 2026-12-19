#!/usr/bin/env python3
"""Icône de Rembobine : un R rouge sur fond noir, dessinée en vectoriel puis rendue à toutes les tailles.

    python3 outils/icone/fabriquer.py            (depuis la racine du dépôt ; demande cairosvg et Pillow)

Écrit :
  outils/icone/icone.svg                 icône complète (carré arrondi noir, liseré rouge, R) — la source
  outils/icone/android_premier_plan.svg  Android 8+ (icône adaptative) : le R seul, dans la zone sûre
  outils/icone/android_fond.svg          Android 8+ : le fond noir
  outils/icone/android_monochrome.svg    Android 13+ (icônes à thème) : le R seul, en blanc
  app/icon.png (512), app/icon.ico (16 à 256), docs/icone.png (512)
  android/icone/*.png                    rendus pour Android (192 et 432 px), recopiés et réglés par ci/prepare_android.py

Le R est le glyphe « R » de DejaVu Sans Bold (licence libre de Bitstream Vera / DejaVu), recopié ici en tracé :
aucune police n'est nécessaire pour refaire l'icône.
Centrage : centrage OPTIQUE. Un R est plus lourd à gauche (la haste) qu'à droite : centré sur sa boîte, il paraît
décalé à gauche ; centré sur son centre de gravité, il paraît décalé à droite. On centre le milieu des deux.
En hauteur : la boîte du R est centrée (pas de jambage).
"""
import io, pathlib, sys

import cairosvg
from PIL import Image, ImageDraw

RACINE = pathlib.Path(__file__).resolve().parents[2]
ICI = RACINE / "outils" / "icone"

NOIR = "#14121a"
ROUGE = "#ff4a3d"

# glyphe « R » de DejaVu Sans Bold (unités de la police : 2048 par cadratin, y vers le haut)
R_TRACE = ("M735 831Q856 831 908.5 876.0Q961 921 961 1024Q961 1126 908.5 1170.0Q856 1214 735 1214H573V831Z"
           "M573 565V0H188V1493H776Q1071 1493 1208.5 1394.0Q1346 1295 1346 1081Q1346 933 1274.5 838.0Q1203 743 1059 698"
           "Q1138 680 1200.5 616.5Q1263 553 1327 424L1536 0H1126L944 371Q889 483 832.5 524.0Q776 565 682 565Z")
R_BOITE = (188, 0, 1536, 1493)   # x0, y0, x1, y1


def centre_gravite():
    """Centre de gravité de la surface du R (unités de la police), mesuré sur un rendu fin."""
    x0, y0, x1, y1 = R_BOITE
    w, h = x1 - x0, y1 - y0
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
           f'<path transform="translate({-x0},{y1}) scale(1,-1)" d="{R_TRACE}" fill="#000"/></svg>')
    im = Image.open(io.BytesIO(cairosvg.svg2png(bytestring=svg.encode()))).convert("RGBA")
    a = im.getchannel("A")
    sx = sy = n = 0
    px = a.load()
    for yy in range(0, im.height, 2):
        for xx in range(0, im.width, 2):
            v = px[xx, yy]
            if v:
                sx += xx * v; sy += yy * v; n += v
    return x0 + sx / n, y1 - sy / n


def r_place(cx, cy, hauteur, couleur):
    """Le R, haut de `hauteur`, centré optiquement sur (cx, cy) (coordonnées SVG, y vers le bas)."""
    x0, y0, x1, y1 = R_BOITE
    s = hauteur / (y1 - y0)
    gx, _ = centre_gravite()
    milieu = ((x0 + x1) / 2 + gx) / 2          # entre le milieu de la boîte et le centre de gravité
    tx = cx - milieu * s
    ty = cy + (y0 + y1) / 2 * s                # boîte centrée en hauteur (y retourné)
    return (f'<path transform="translate({tx:.3f},{ty:.3f}) scale({s:.6f},{-s:.6f})" '
            f'd="{R_TRACE}" fill="{couleur}"/>')


def svg_icone():
    """Icône complète, 512 × 512 : carré arrondi noir à liseré rouge, R au centre."""
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">\n'
            f'<rect x="16" y="16" width="480" height="480" rx="88" fill="{ROUGE}"/>\n'
            f'<rect x="27" y="27" width="458" height="458" rx="77" fill="{NOIR}"/>\n'
            f'{r_place(256, 256, 224, ROUGE)}\n</svg>\n')


# Icône adaptative d'Android : toile de 108 × 108 ; le lanceur en montre au plus 72 × 72 au centre (rond, carré
# arrondi, « écureuil »…) et seul le disque de 66 de diamètre est sûr. Le R (36 de haut, 32 de large) y tient
# largement : sa diagonale fait moins de 50.
def svg_premier_plan(couleur=ROUGE):
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="108" height="108" viewBox="0 0 108 108">\n'
            f'{r_place(54, 54, 36, couleur)}\n</svg>\n')


def svg_fond():
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="108" height="108" viewBox="0 0 108 108">\n'
            f'<rect width="108" height="108" fill="{NOIR}"/>\n</svg>\n')


def png(svg, taille):
    return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=svg.encode(), output_width=taille,
                                                  output_height=taille))).convert("RGBA")


def main():
    sources = {
        "icone.svg": svg_icone(),
        "android_premier_plan.svg": svg_premier_plan(),
        "android_fond.svg": svg_fond(),
        "android_monochrome.svg": svg_premier_plan("#ffffff"),
    }
    for nom, txt in sources.items():
        (ICI / nom).write_text(txt)
    ico = sources["icone.svg"]
    png(ico, 512).save(RACINE / "app" / "icon.png", optimize=True)
    png(ico, 512).save(RACINE / "docs" / "icone.png", optimize=True)
    # .ico : chaque taille rendue depuis le vectoriel (pas une réduction de la grande image)
    tailles = [16, 24, 32, 48, 64, 128, 256]
    images = [png(ico, t) for t in tailles]
    images[-1].save(RACINE / "app" / "icon.ico", format="ICO", sizes=[(t, t) for t in tailles],
                    append_images=images[:-1])
    dst = RACINE / "android" / "icone"
    dst.mkdir(parents=True, exist_ok=True)
    png(ico, 192).save(dst / "icone_192.png", optimize=True)
    png(sources["android_premier_plan.svg"], 432).save(dst / "premier_plan_432.png", optimize=True)
    png(sources["android_fond.svg"], 432).save(dst / "fond_432.png", optimize=True)
    png(sources["android_monochrome.svg"], 432).save(dst / "monochrome_432.png", optimize=True)
    print("icônes refaites")


if __name__ == "__main__":
    sys.exit(main())
