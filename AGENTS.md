# AGENTS.md — méthode de reprise
Mise à jour : 28 décembre 2026. Document de travail versionné, pas une autorisation de publier.

## Avant toute intervention
1. Lire les consignes et décisions du dépôt, puis la section État ci-dessous. Relever `git status`, branche/HEAD, moteur et versions, référence réellement testée. Ne jamais écraser une modification locale ou les sauvegardes. Une base incertaine = à vérifier avant de coder.
2. Cadrer en français le problème, le résultat observable et son test d'acceptation. Séparer faits, hypothèses, choix validés et choix restant à approuver. Réutiliser les décisions et ressources existantes ; ne pas relancer un audit déjà prouvé.
3. Un intégrateur coordonne les lots indépendants (architecture, gameplay/graphismes, interface, performances, validation); les autres agents travaillent sur des copies ou périmètres non concurrents, avec une seule version d'intégration autorisée.
4. Reproduire le défaut sur le vrai point d'entrée ; test rouge → hypothèse falsifiable → changement minimal → test vert → comparaison avec la référence → revue indépendante. Chaque régression corrigée reçoit un invariant et un test durable. Aucune réécriture opportuniste.
5. Contexte léger : lire l'index, chercher symbole/chemin avec `rg`/ripgrep, ast-grep (si installé et pertinent), puis ouvrir les seuls fichiers nécessaires ; pas de logs massifs, garder résumés, tests et liens relatifs au dépôt. Aider repo map seulement comme orientation, jamais substitut au code.
6. Garde-fous : données/fixtures synthétiques, secrets hors Git/logs, provenance et licences des assets, réseau et API facturables désactivés pendant les tests, dépendances épinglées et contrôlées. Ni publication, merge main, dépenses, collecte excessive, ni installation de scripts tiers improvisée. Respecter les ressources protégées ; pas d'usage de musique protégée non autorisée.

## Skills et outils
- `gstack-workflows` : cadrage produit, revue de plan, design, code review, build-check, QA, sécurité, CI, préparation de livraison, rétrospective. Adaptation documentaire, pas une installation de binaires/hooks.
- `matt-pocock-skills` : diagnosing-bugs, TDD, domain-modeling, codebase-design, specs→tickets→implémentation, review et handoff. Choisir la méthode utile à la tranche.
- `karpathy-guidelines` : expliciter les hypothèses, simplicité et changements chirurgicaux, boucler sur les critères mesurables.
- `conception-jeux-protegee`, `audit-projets`, `audit-interface`, `optimisation-moteur`, et, pour le jeu 3D, `audit-3d`, `animation-3d`, `gameplay-qa`. `sound-design-toolkit` pour bruitages (Openverse CC0/licences prouvées, Earshot, Clipwing évalué séparément, Sound pour musique originale selon workflow). Les noms sont des méthodes consultables si disponibles ; à défaut appliquer les règles de ce fichier sans prétendre les avoir installées.
- Conseiller un outil seulement si son bénéfice, compatibilité, version/licence et coût sont mesurables. Jolt, Recast, Terrain3D, Voxel Tools, Effekseer, Sculta : évaluations ciblées, jamais installation systématique.

## Contrôle des 12 axes
1. Vision, public et contraintes ; 2. architecture et modularité ; 3. invariants et fonctionnalité/boucle ; 4. DA/assets ; 5. animations/feedback ; 6. UI/UX et accessibilité ; 7. interactions et entrées ; 8. sauvegardes et récupération ; 9. sécurité/confidentialité/licences ; 10. performances et stabilité (temps d'image p50/p95/p99, mémoire, démarrage selon cible) ; 11. tests et régressions ; 12. packaging, reproductibilité, validation de l'artefact et préparation de diffusion.
Adapter chaque axe à la nature du produit, N/A justifié. Statuts PROUVÉ, SIMULÉ, PROTOTYPE, À VÉRIFIER, BLOQUÉ, NON APPLICABLE. Une compilation ou un test headless n'est pas une validation visuelle / téléphone réel.

## Livraison et continuité
Une seule référence privée testable mise à jour après validation, pas une forêt de démos ni checkpoint présenté comme livraison. Comparaison même révision/caméra; vérifier l'entrée réellement servie, parcours, persistance, version/empreinte, rollback et appareil cible. Conserver l'état précédent sain. Pas de modification main ni diffusion sans décision explicite.
À chaque fin de lot, mettre à jour **État de progression** (date, branche, commit précis, candidat et SHA-256 si pertinent, tests et environnement, limites, décision, prochain test). Pointer les preuves plutôt que copier des journaux, et noter les règles anti-régression. Toute nouvelle IA doit lire ce fichier et reprendre le premier contrôle non satisfait, sans répéter les audits. Les revues et tests physiques/prix/publication restent clairement distincts.

## RemBoBine — médiathèque publique
- Référence Git au 28/12 : `main` **2144a570bd7dfd50420ccb8296b2cf3ed1a659bc** (PR #2, séparation documentation/assemblage). L'application web salon 2D et les emballages Android, Electron et Pi sont documentés dans README.md et CLAUDE.md. Le module facultatif est réservé à sa propre documentation et à l'environnement autorisé : pas d'information privée dans ce dépôt public.
- Commencer par CLAUDE.md, `outils/fetes/LISEZMOI.md`, `ci/`, `app/serveur/`, `web/index.html`. Respecter les parts de fêtes, les marqueurs EXT et contrats des lecteurs/sauvegardes, le jingle validé et les données de l'utilisateur.
- Outils natifs : JS/HTML/SVG, Python et Node, Playwright, Electron, Godot côté emballage/module, ffmpeg/mpv pour lecture locale; ROMs de test maison exclusivement. Utiliser les versions épinglées par le dépôt.
- Contrôles existants à exécuter sur copie : `node app/serveur/test_serveur.js`, `node app/serveur/test_codecs.js`; captures de thèmes via `outils/fetes/tools/shot2d.js` selon CLAUDE.md. Préserver fonctionnement hors ligne et appairage local. Vérifier la vraie lecture, retour, rotation, SAF et deux pouces sous Android, distinct de Chromium; mesurer Pi 5 et PC séparément.
- Ne pas déclencher `.github/workflows/build.yml` (push main/tags v* ou manuel = fabrication avec release). Les références de l'assemblage doivent être immuables, manifests et provenance contrôlés. Éviter les scripts CI qui publient même temporairement.
## État de progression
PROUVÉ : HEAD Git ci-dessus et consignes de build présentes. À VÉRIFIER : dernier artefact réellement servi, route de lecture universelle, interface portrait/paysage, SAF/reprise, sauvegardes et limites mémoire/décodage par appareil. Pour les preuves privées consulter le référentiel autorisé, pas les déduire du présent dépôt. Aucun test applicatif exécuté dans ce changement documentaire. Prochaine étape : reprendre le candidat autorisé après sa qualification, auditer la structure et les entrées/sorties sans substituer une maquette, puis corriger par tranches.
