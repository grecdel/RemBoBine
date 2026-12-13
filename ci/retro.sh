#!/bin/bash
# Petit hôte libretro sans fenêtre (app/retro/rbb_retro.c) pour les jeux rétro joués en flux (app/serveur/retro.js).
#   bash ci/retro.sh <dossier de l'application> <x64|arm64>
# Il est posé dans <dossier>/retro/ (rbb-retro, ou rbb-retro.arm64). Sans compilateur pour cette architecture :
# un avertissement, et l'écran dit simplement que le jeu en flux n'est pas installé sur cette machine (rien d'autre ne change).
set -u
d="$1"; arch="$2"; src="$(dirname "$0")/../app/retro/rbb_retro.c"
mkdir -p "$d/retro"
if [ "$arch" = arm64 ] && ! command -v aarch64-linux-gnu-gcc >/dev/null && [ "${GITHUB_ACTIONS:-}" = true ]; then
  sudo apt-get install -y -q gcc-aarch64-linux-gnu >/dev/null 2>&1 || true   # (compilateur croisé pour le Raspberry)
fi
if [ "$arch" = arm64 ]; then cc=$(command -v aarch64-linux-gnu-gcc || true); out="$d/retro/rbb-retro.arm64"
  [ -z "$cc" ] && [ "$(uname -m)" = aarch64 ] && cc=$(command -v cc || true)
else cc=$(command -v cc || command -v gcc || true); out="$d/retro/rbb-retro"; fi
if [ -z "$cc" ]; then echo "AVERTISSEMENT : pas de compilateur C pour $arch, jeu en flux non livré"; exit 0; fi
"$cc" -O2 -s -o "$out" "$src" -ldl && chmod +x "$out" && echo "jeu en flux : $(basename "$out") ($(stat -c %s "$out") octets)"
