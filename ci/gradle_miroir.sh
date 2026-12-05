#!/usr/bin/env bash
# Gradle (fabrication de l'APK) : la copie de Maven Central tenue par Google passe AVANT les dépôts habituels.
# Maven Central limite les machines de GitHub (réponse 429 « trop de demandes ») : la fabrication échouait au hasard.
# Les dépôts habituels restent derrière, en secours. Le contenu est le même : Gradle vérifie les fichiers de la même façon.
set -euo pipefail
M="https://maven-central.storage-download.googleapis.com/maven2/"
mkdir -p "${GRADLE_USER_HOME:-$HOME/.gradle}/init.d"
cat > "${GRADLE_USER_HOME:-$HOME/.gradle}/init.d/rbb-miroir.gradle" <<FIN
def rbbMiroir = { r -> r.maven { url '$M'; name 'MirroirCentral' } }
beforeSettings { s -> rbbMiroir(s.pluginManagement.repositories) }
allprojects {
    rbbMiroir(buildscript.repositories)
    rbbMiroir(repositories)
}
FIN
echo "Gradle : copie de Maven Central de Google utilisée en premier"
