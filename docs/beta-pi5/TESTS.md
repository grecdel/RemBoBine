# Bêta utilisateur Raspberry Pi 5 — logiciel multimédia, lot 1
29/12/2026. Référence main : 2144a570bd7dfd50420ccb8296b2cf3ed1a659bc, version 1.0.0, 203 fichiers. Candidat sur branche indépendante ; pas de publication, d'intégration au module facultatif ou de fusion.
## Reproductions et invariants
- Démarrage hors réseau : Node 24, Linux x86_64, l'énumération des interfaces est interdite (EPERM) dans l'environnement de test. Avant, l'annonce UDP provoque une exception non gérée et arrête le serveur. Après, l'énumération est facultative ; routes info, système et télécommande répondent (3 contrôles). Ne jamais dépendre du réseau pour ouvrir la médiathèque locale.
- Disque USB déjà connecté : /api/usb répondait avec le disque, mais la connexion SSE nouvellement ouverte ne recevait aucun événement USB. Avant : 19/20. Après : proposition initiale pour chaque disque non ajouté, uniquement à la maison ; l'utilisateur choisit, aucun scan automatique. File des demandes, suppression exacte du disque débranché, déduplication pendant une session, nouvelle proposition à la réinsertion, pas de demande périmée d'un autre serveur. Bouton « Disques USB » dans les réglages existants pour retrouver/choisir les disques à tout moment. Aucune refonte de DA.
- Fichier illisible : après indexation d'un vrai court MP4 synthétique, droits ramenés à 000. Avant : EACCES asynchrone non gérée, processus Node terminé. Après : 403 explicite, serveur vivant ; lecture seule 0444, plages 206 exactes, HEAD, plage 416 et fermeture côté lecteur. Descripteur ouvert et stat avant l'envoi des en-têtes, pipeline avec fermeture sur erreur ou interruption. Pas de modification des médias.
- Confidentialité : un invité fictif recevait le chemin USB à chaud (22/23 avant). Après l'invitation reste possible, l'invité reçoit hello mais pas les événements USB, tandis que la maison reçoit le nouveau disque. 23/23 après. Scénario local simulé ; ne remplace pas un audit réseau complet.
- Thème aléatoire : la différence depuis le 1er janvier en millisecondes fait basculer le thème à 1 h en heure d'été ; 190 dates sur 336 changeaient entre minuit/midi/soir dans Europe/Paris. Jour civil local encodé en UTC au démarrage et dans le salon, puis même résultat sur les 336 dates et les deux points d'entrée. Paramètre désactivable, liste limitée aux thèmes cochés, choix manuel prioritaire jusqu'au lendemain ; réduction système prioritaire sur les animations. 17/17 vérifications de logique/DOM simulé, pas de rendu.
## Reproduction
```
node app/serveur/test_beta_pi5_usb.js    # 3 sous-processus : 3 + 7 + 23 = 33 contrôles réels
node outils/essai/test_beta_pi5_ui.cjs  # 17 contrôles (VM des fonctions exactes du HTML ; DOM minimal)
node app/serveur/test_codecs.js         # 14 vérifications réelles ffmpeg
node app/serveur/test_lecteur_seul.js   # 78 vérifications de logique
node app/serveur/test_consoles.js       # 28 vérifications
node app/serveur/test_memoire.js        # 53 vérifications avec boucle locale simulée dans cet environnement
```
Node >=18, Python 3, FFmpeg (encodeurs H264, AAC, PCM, PNG). Médias générés localement, ROM NES de test du générateur du dépôt. PDF de fixture structurel pour index seulement. Aucun film, musique, ROM ou BIOS commercial. Environnement : Linux x86_64, Node 24.24.0, dossiers temporaires. Pas de Raspberry Pi, HDMI, CEC, périphérique USB ou Android physique. Pas de mpv, Electron, cœur libretro NES ni Chromium utilisable. L'installation officielle du navigateur de test et l'accès CUA local n'ont pas abouti. Option `node app/serveur/test_beta_pi5_usb.js usb` sur poste Playwright compatible : réel écran /?kiosk=1, clic Scanner, captures (ne pas remplacer par maquette).
## Matrice du parcours bêta
| Fonction réelle | Ce lot | Reste |
|---|---|---|
| Installer Raspberry Pi OS / image SD / lancement kiosque | Script/documentation inspectés, serveur local lancé | Arm64, démarrage physique, copie/extraction du paquet, carte SD, permissions automount |
| Disques externes reconnus et scan | USB simulé avec 2 dossiers, SSE à froid/chaud, titres et noms Unicode | Détection USB matérielle, démontage/veille, disque NTFS/exFAT/ext4, UI réelle |
| Lecture films/séries | octets MP4/épisode, ffprobe, sous-titre externe, codecs réel, plage/lecture seule/erreur | mpv réel sur TV, démarrage, seek, audio multiples, synchro, lecture 4K/HDR, pause/reprise |
| Musique / photos | WAV PNG réellement servis | lecture audio/photo/diaporama, album, égaliseur, reprise, UI, matériel |
| Jeux | ROM NES maison créée, indexée et servie ; détection de consoles via banc | lancement/précision du cœur, manette, changement de disque, sauvegardes réelles, performances |
| Livres / PDF | index (fixture), banc d'intégration du lecteur PDF | rendu PDF valide/EPUB/CBZ et navigation |
| Images/STL/ROM/son par « Ouvrir avec » | lecteur seul 78 tests de son/vidéo/jeux (arguments et reprise) ; image et STL non reconnus par genre du lecteur de référence | extension demandée et intégration native, pas qualifiée |
| Retrait/réinsertion et relance | hors ligne puis redémarrage sans disque et retour même identifiant (titres conservés) ; mémoire 53 contrôles | vrai montage démonté, panne d'alimentation, reprise émission active |
| Favoris, recherche, liste de soirée, profils, historique | fonctions présentes dans le code ; bancs partiels | parcours UI complet, persistance par profil, enfants et invité |
| Télécommande / manette / NFC / appairage | accès externe refusé, invité fictif et confidentialité USB, repli réseau | contrôleur physique, NFC, LAN, Wi-Fi réel, lecture à distance/sessions |
| Bandeau, animations, calendrier et thèmes | stabilité des dates et mode réduit, liste de choix ; code source | captures, confort, touches, animations visuelles, fréquence, p95 CPU/GPU Pi |
| Mise à jour, sauvegarde, restauration, sécurité et système | bancs existants repérés, tests partiels sans déploiement | paquet signé, install/rollback isolés, mémoire, arrêt propre, permissions réelles, sauvegarde |
| Performance | pas de mesure matérielle | temps d'index initial 1 000/10 000 titres sur disque externe, débit, mémoire et p95 Pi5 (appareil requis) |
## Avis bêta
Le salon peut être un accueil distinctif, mais la première action doit être « Disque détecté → scanner → retrouver le film ou jeu ». Une proposition ne doit ni masquer un menu important ni forcer une analyse : la retrouver dans les réglages, limiter les doublons, conserver les titres hors ligne, signaler la permission refusée sans arrêter l'application sont prioritaires. Le bandeau doit aider à naviguer, les éléments d'ambiance restent décoratifs, le choix manuel reste stable et les animations doivent pouvoir se couper. Ne pas modifier le style sans un vrai contrôle visuel.
## Suite à exécuter
P0 : qualification écran réel, relecture du même média de bout en bout sur Raspberry Pi 5 et contrôle du démarrage hors réseau ; jeu NES maison à la manette et sauvegarde ; refuser un BIOS corrompu et vérifier les firmware légaux selon leurs sources officielles. P1 : compléter parcours de navigation des lecteurs et télécommande, tests d'installation/rollback dans environnement autorisé, mesure de l'indexation réelle. Ne pas extrapoler à partir d'un navigateur simulé ou du serveur x86_64.
