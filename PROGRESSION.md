# RemBoBine — reprise de la médiathèque publique

Dernière vérification : 29 décembre 2026.

## État de référence

- Source publique de référence : `main` à `2144a570bd7dfd50420ccb8296b2cf3ed1a659bc`. Aucune fusion ni modification de ce commit dans cette passation documentaire.
- Méthodologie et commandes : `docs/agent-handoff`, lire [AGENTS.md](AGENTS.md) et [CLAUDE.md](CLAUDE.md).
- Cette branche est un journal de reprise, pas une livraison d'exécutable ni une validation sur appareil. Les travaux qui nécessitent un module privé restent dans leur environnement autorisé; aucune référence privée ni preuve de cet environnement n'est publiée ici.

## Démarrer depuis un checkout neuf

```bash
git clone https://github.com/grecdel/RemBoBine.git
cd RemBoBine
git fetch origin docs/agent-handoff
git switch --detach 2144a570bd7dfd50420ccb8296b2cf3ed1a659bc
node app/serveur/test_serveur.js
node app/serveur/test_codecs.js
node app/serveur/test_lecteur_seul.js
```

Consulter le README et les prérequis locaux avant exécution. Ces commandes sont les bancs ciblés prévus par les sources ; aucun nouveau résultat de test n'est revendiqué par cette mise à jour documentaire. Les points d'entrée publics comprennent `web/index.html`, `app/serveur/`, `app/lecteur/seul.html`, `android/release/AndroidManifest.xml`, `android/src/fr/rembobine/app/LecteurActivity.java` et `ci/prepare_android.py`. Ne pas utiliser le workflow de fabrication comme test local : il peut créer une publication provisoire.

## Prochaine tranche

Priorité au parcours lecteur universel, au retour et à la persistance, à la lisibilité portrait/paysage et aux interactions tactiles. Vérifier les sauvegardes et la reprise avec des données synthétiques, sans réseau payant. Pour toute composition facultative, valider le couple exact de révisions et le manifeste avant build, en environnement autorisé. Toute correction indépendante validée doit être enregistrée, suivie d'un test de non-régression circonscrit et d'une mise à jour de la référence d'essai autorisée, sans attendre un lot global. Documenter les sources non encore récupérables, les limites et le prochain test. Les tests Android réels, PC et Raspberry Pi restent des validations distinctes, pas déduites d'un navigateur logiciel.

Aucun changement de visibilité, publication, dépense ou fusion sur main.
