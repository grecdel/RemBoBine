# Relais des signalements

Quand quelqu'un appuie sur « Signaler un problème » dans Rembobine, son signalement peut partir **tout seul** vers
une fiche (« issue ») dans **ton dépôt GitHub privé**, sans que la personne ait quoi que ce soit à régler. Le petit
programme qui fait le lien s'appelle le **relais**. Il tourne gratuitement chez Cloudflare (offre « Free »).

- Rien ne part sans l'accord de la personne : la question est posée une fois sur chaque appareil, au premier envoi.
- Avant l'envoi, l'appli puis le relais retirent les noms de profils, adresses, e-mails, codes, clés et mots de passe.
- Le relais ne garde pas l'adresse internet des gens.
- Si tu ne fais rien de tout ça, Rembobine marche comme avant (signalements gardés à la maison).

**Règle d'or : ne colle jamais ta clé GitHub dans une conversation (ni avec Claude, ni ailleurs).**
Elle va seulement dans la case « Secret » de Cloudflare (étape 4).

Tout se fait dans un navigateur, sur PC ou sur téléphone. Il n'y a rien à installer. Compte environ 20 minutes.

---

## Étape 1 — Le dépôt privé qui recevra les signalements (GitHub)

1. Sur **github.com**, connecte-toi.
2. Bouton **+** en haut à droite → **New repository**.
3. Nom : par exemple `rembobine-signalements`. Choisis **Private**. Coche **Add a README file**.
4. **Create repository**.

## Étape 2 — La clé GitHub du relais

1. Clique sur ta photo (en haut à droite) → **Settings** → tout en bas à gauche **Developer settings**
   → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. **Token name** : « Relais signalements Rembobine ». **Expiration** : un an (tu referas une clé à ce moment-là ; mets
   un rappel dans ton agenda).
3. **Repository access** : **Only select repositories** → choisis `rembobine-signalements`, et lui seul.
4. **Permissions** → **Repository permissions** : **Issues** → **Read and write** ; **Contents** → **Read and write**.
   Ne touche à rien d'autre.
5. Tout en bas : **Generate token**. GitHub montre la clé **une seule fois** (elle commence par `github_pat_`).
   Laisse cet onglet ouvert : tu vas la coller à l'étape 4.

## Étape 3 — Créer le relais (Cloudflare)

1. Va sur **dash.cloudflare.com** et crée un compte (ou connecte-toi). Choisis l'offre **Free**.
   **Si Cloudflare demande une carte bancaire ou propose un abonnement payant : arrête-toi là**, ce n'est pas
   nécessaire pour le relais.
2. Dans le menu de gauche : **Compute (Workers)** → **Workers & Pages** → **Create** → **Create Worker**
   (ou « Start with Hello World! »). Les noms des menus changent parfois un peu ; cherche « Workers ».
3. Nom du Worker : `rembobine-signalements`. Bouton **Deploy**.
4. Puis **Edit code**. Efface tout le code qui est affiché, et colle à la place tout le contenu du fichier
   [`worker.js`](worker.js) de ce dossier (sur GitHub : ouvre le fichier, bouton « Copy raw file »).
5. Bouton **Deploy** (en haut à droite).

## Étape 4 — Donner au relais la clé et le nom du dépôt

Dans la page du Worker : **Settings** → **Variables and Secrets** → **Add**.

1. **Type : Secret** — Nom : `GITHUB_TOKEN` — Valeur : colle la clé de l'étape 2. **Deploy** / **Save**.
   (Cloudflare ne la remontrera plus jamais ; tu peux maintenant fermer l'onglet de GitHub.)
2. **Type : Text** — Nom : `DEPOT` — Valeur : `ton-nom-github/rembobine-signalements`. **Save**.

## Étape 5 (conseillée) — Les compteurs qui empêchent les abus

Sans cette étape le relais marche, mais il limite moins bien les envois répétés.

1. Menu de gauche : **Storage & Databases** → **KV** → **Create** (ou « Create namespace ») → nom : `rembobine-limites`.
2. Retourne dans le Worker : **Settings** → **Bindings** → **Add** → **KV namespace** →
   **Variable name** : `LIMITES` → namespace : `rembobine-limites` → **Deploy** / **Save**.

Réglages facultatifs (même endroit qu'à l'étape 4, type **Text**) : `MAX_JOUR` (signalements acceptés par jour pour
tout le monde, 60 par défaut) et `MAX_HEURE_IP` (par heure depuis une même connexion, 6 par défaut).

## Étape 6 — L'adresse du relais

1. En haut de la page du Worker, Cloudflare affiche son adresse, du genre
   `https://rembobine-signalements.ton-nom.workers.dev`.
2. Essai : ouvre cette adresse dans le navigateur. Tu dois lire « Relais des signalements Rembobine : en marche. »

## Étape 7 — Dire à la fabrication de Rembobine où est le relais

1. Sur **github.com**, ouvre le dépôt **RemBoBine** → **Settings** → **Secrets and variables** → **Actions**.
2. Onglet **Variables** (pas « Secrets » : cette adresse n'est pas secrète) → **New repository variable**.
3. Nom : `RBB_RELAIS_URL` — Valeur : l'adresse de l'étape 6 (`https://….workers.dev`, sans rien après). **Add variable**.

La prochaine fabrication mettra cette adresse dans l'appli de bureau, le Raspberry et l'appli Android. Au premier
signalement, chaque appareil demandera « Envoyer aussi aux développeurs ? ». Les fiches arrivent dans
`rembobine-signalements` → onglet **Issues** ; les captures d'écran sont rangées sur la branche `signalements`.

---

## Bon à savoir

- **Limites de l'offre gratuite de Cloudflare** (d'après la documentation de Cloudflare que je connais ; **à confirmer**
  sur developers.cloudflare.com → Workers → Platform → Limits, je n'ai pas pu ouvrir la page pour vérifier) :
  100 000 appels par jour, 10 ms de calcul par appel ; espace KV : 100 000 lectures et 1 000 écritures par jour.
  Le relais fait environ 3 écritures par signalement accepté : avec `MAX_JOUR` = 60, on reste très loin des limites.
  Si un jour les captures d'écran étaient refusées pour « temps de calcul dépassé », le signalement reste gardé à la
  maison et repart plus tard ; il faudrait alors réduire la taille des captures.
- **Arrêter le relais** : supprime la variable `RBB_RELAIS_URL` (les prochaines versions n'enverront plus rien), et/ou
  supprime le Worker dans Cloudflare, et/ou supprime la clé sur GitHub (même page qu'à l'étape 2, bouton **Delete**).
- **Changer la clé** (chaque année) : refais l'étape 2, puis à l'étape 4 remplace la valeur de `GITHUB_TOKEN`.
- Dans l'appli, **Paramètres → Mes signalements** : la case « Envoyer mes signalements aux développeurs » (choix de cet
  appareil). L'ancienne façon (chacun sa propre clé GitHub) reste possible sous **Avancé**.
- Sans internet, les signalements attendent (sur le serveur de la maison, ou sur le téléphone) et partent plus tard.

## Pour les développeurs

- `worker.js` : le relais (un seul fichier, sans dépendance). `wrangler.toml` : pour qui préfère l'outil `wrangler`
  (`npx wrangler deploy`, puis `npx wrangler secret put GITHUB_TOKEN`) ; aucun identifiant de compte dedans.
- Ce que l'appli envoie : `POST /signalement`, JSON `{ id, phrase, source, contexte, serveur, journaux, plantage, capture }`, en-tête `X-Rembobine-Version`. Réponses : `201 { ok, ref: "#12" }`, `200` (déjà reçu), `400/413/415`
  (refusé tel quel), `429/502/503` (+ `Retry-After` : à refaire plus tard).
- Le bloc `NETTOYAGE` est le même dans `worker.js`, `app/serveur/signalements.js` et `web/index.html`.
- Essai sans internet (faux GitHub, aucun appel à Cloudflare) : `node app/serveur/test_relais.js`.
