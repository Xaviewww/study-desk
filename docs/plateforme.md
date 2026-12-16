# Ce que claude.ai fournit, et qu'il faut remplacer

**État (étape 1) :** `server/app.py` (serveur local) et `js/lib/local.js` (côté page) fournissent `db`, `assets`, `downloads` et `/_blob/{id}` avec le contrat ci-dessous. `js/db.js` utilise `window.claude` s'il existe (claude.ai, tests), sinon le serveur local. Étape 2 : `server/ai.py` fournit les services d'IA (service `ai` de `local.js`, voir plus bas). Claude Code et les services par clé API (Anthropic, Mistral, OpenAI) sont faits.

- Base : SQLite, une ligne par document (`docs(path, parent, data)`), fichier `study-desk.sqlite3` du dossier de données. Fichiers : sous-dossier `files/`.
- Une autre fenêtre ou un autre onglet est tenu à jour par `/api/events` (Server-Sent Events) : la page relit la collection modifiée.
- Sécurité : 127.0.0.1 seulement ; lien secret ouvert au démarrage, échangé contre un cookie `HttpOnly; SameSite=Strict` ; `Host`, `Origin` et `Sec-Fetch-Site` vérifiés ; écriture seulement avec l'en-tête `X-Requested-With: StudyDesk` ; seuls `index.html`, `css/`, `js/` et `vendor/` sont servis ; les fichiers stockés sont servis avec `CSP: sandbox`.
- Test : `dev/t_server.py`.

L'app ne parle à la plateforme que par `window.claude.use(nom)`, qui renvoie un service ou `null`. Le plus simple est de fournir **les mêmes services avec le même contrat** : les écrans n'ont alors presque pas à changer. `dev/mock.js` et `dev/mock_ai.js` en sont des versions simulées, utiles comme modèles.

| Service | Utilisé dans | Rôle |
|---|---|---|
| `db` | `js/db.js` surtout, aussi `save.js`, `files.js`, `library.js`, `data.js`, `blocks.js` | Base de documents |
| `assets` | `files.js`, `cards-edit.js`, `data.js`, `db.js` | PDF et images |
| adresse `/_blob/{id}` | `library.js`, `data.js`, images des cartes | Lecture d'un fichier stocké |
| `downloads` | `data.js` | Enregistrer la sauvegarde |
| `sample` | `js/lib/providers.js` | Claude, avec le compte de l'utilisateur |

## `db`
Un chemin est `collection/id`, ou `materials/{id}/parts/{n}` pour le texte d'un fichier.

- `db.doc(chemin).get()` → `{ id, exists, data() }`
- `.set(objet)` remplace tout, `.update(champs)` modifie, `.delete()` supprime
- `db.collection(nom).onSnapshot(suite, erreur)` appelle `suite({ docs: [{ id, data() }], metadata: { fromCache } })` au début, puis à chaque changement. `fromCache: false` veut dire « données à jour » : l'app attend ce signal pour démarrer.
- Erreurs : objets avec `code`. L'app connaît `quota_exceeded`, `rate_limited`, `resource_exhausted` et `unavailable` (elle réessaie pour les trois derniers).

Limites actuelles : 256 Ko par document, 25 000 documents, pas de transaction, la dernière écriture gagne. `save.js` et `data.js` compensent en annulant ce qui a été écrit. Avec SQLite, de vraies transactions seraient plus sûres.

## `assets`
- `upload(blob, { type })` → `{ id }`, `list()` → `{ assets: [{ id }] }`, `delete(id)`
- Erreurs connues : `quota_or_state`, `too_large`, `unsupported_type`
- L'identifiant ne contient que des lettres, des chiffres et `_` (vérifié à la restauration).

## `downloads`
`save({ filename, data })`. Rejet avec `code: 'declined'` si l'utilisateur refuse. Hors de claude.ai, un téléchargement normal du navigateur suffit.

## `sample`, et les autres IA
Le reste de l'app ne connaît que la forme décrite en tête de `js/lib/providers.js`. **Ajouter un service = ajouter une entrée dans `FACTORIES`.** Les prompts et la vérification des réponses sont dans `js/lib/generate.js` et ne dépendent d'aucun service.

**Côté serveur (`server/ai.py`).** Chaque service est une classe (`Service`) listée dans `SERVICES` ; la page les reçoit tous par le même chemin (`onThisComputer` dans `providers.js`). Un service par clé API, ou plus tard un service « hébergé » payé via Study Desk, est une classe de plus : les écrans ne changent pas.
- `GET /api/ai` : la liste (`on`, `ready`, `problem`, `agreed`, `model`…) ; `PATCH /api/ai/{id}` : `{on, model, agreed: true}` ; `POST /api/ask?s={id}` avec `{prompt, images}` : réponse en lignes JSON (`{text}` au fil de l'eau, puis `{done, text, truncated}` ou `{error}`). Une ligne vide chaque seconde : si la page est partie, le programme est arrêté.
- Réglages dans `ai.json` du dossier de données. Rien de ce qu'on étudie n'est écrit dans un journal.
- L'utilisateur confirme avant le premier envoi à chaque service (`agreed`) ; le serveur refuse sinon.
- Test : `dev/t_ai.py`, avec un faux Claude Code (`dev/fake_claude.py`).

**Claude par l'abonnement de l'auteur (usage personnel seulement, fait).** Désactivé par défaut, à activer dans ··· > AI services. Le serveur local lance Claude Code, installé et connecté sur le PC, avec `claude -p` :
- prompt par l'entrée standard, `--output-format stream-json --verbose --include-partial-messages` pour suivre la réponse ;
- **sans `--bare`** : ce mode ignore l'abonnement et exige une clé API. La documentation annonce qu'il deviendra le mode par défaut de `-p` : vérifier à ce moment-là comment garder la connexion par abonnement ;
- depuis un dossier vide, avec `--tools "" --strict-mcp-config --restricted --disable-slash-commands --no-session-persistence` : un PDF de cours ne doit rien pouvoir faire exécuter ;
- sans `ANTHROPIC_API_KEY` dans l'environnement du programme, pour que ce soit bien l'abonnement qui serve ;
- commencer par le texte seul (`pictures: 0`), ajouter les images de pages ensuite.

Documentation : https://code.claude.com/docs/en/headless

**Services par clé API (fait) :** `AnthropicKey`, `MistralKey`, `OpenAIKey` dans `server/ai.py`. L'appel part du serveur, jamais de la page, en HTTP simple (`urllib`) pour rester sans dépendance. La clé va dans le Gestionnaire d'identification de Windows (`wincred`), ailleurs dans `keys.json` (droits 600) ; jamais dans `ai.json`, la base, une sauvegarde ou une réponse à la page. Le modèle est modifiable dans ··· > AI services (avec la liste des modèles de la clé), car les noms changent souvent : les valeurs par défaut sont à revérifier avant une diffusion. Images : Anthropic et OpenAI oui (10 par partie), Mistral pas encore.

## Sécurité du serveur local
- Écouter sur `127.0.0.1` uniquement.
- Vérifier les en-têtes `Host` et `Origin`, et exiger un jeton créé au démarrage. Sinon, n'importe quel site ouvert dans le navigateur pourrait lire les données ou consommer l'abonnement.
- Lancer Claude Code avec une liste d'arguments, jamais en construisant une ligne de commande avec du texte.
- Garder une politique CSP stricte ; celle de `dev/harness.py` est un bon point de départ.

## Autres restes de claude.ai
- `index.html` : fait, les polices Barlow sont dans `css/fonts/` (licence OFL jointe).
- `js/main.js`, `js/maker.js`, `js/data.js` et `js/lib/providers.js` : textes qui citent claude.ai, l’app Claude ou l’abonnement.
- `js/more.js` : l'échange manuel avec un chat (« Copy snapshot »).

## Bibliothèques incluses (`vendor/`)
pdf.js 4.10.38, JSZip 3.10.1, KaTeX 0.19.1, sql.js 1.17.0 et fzstd 0.1.1. Avant une diffusion, vérifier leurs versions et joindre leurs licences.
