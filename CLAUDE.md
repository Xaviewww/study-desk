# Study Desk

Application d'étude pour étudiants : calendrier et planning de révision, fichiers de cours, flashcards (répétition espacée), résumés. Elle est née comme **artefact dans claude.ai** et tourne maintenant aussi sur le PC avec `server/app.py`. But de ce dépôt : en faire une **application autonome**, d'abord pour son auteur, puis pour d'autres étudiants.

L'auteur est étudiant en ingénierie, pas développeur de métier. Parle-lui en français, explique les choix techniques simplement, et indique ce qu'il doit faire lui-même. **L'interface et les commentaires du code restent en anglais.**

## Première session
À faire si le dossier n'a pas encore de dépôt Git. L'auteur utilise Claude Code dans l'application de bureau, sous Windows.
1. Lire les trois documents ci-dessous.
2. Vérifier que Git, Node.js, Python et Google Chrome sont installés. Guider l'auteur pour ce qui manque.
3. Créer le dépôt Git et un premier commit avec la version de départ.
4. `npm install` dans `dev/`, `pip install -r dev/requirements.txt`, puis `python dev/run_all.py`. Les tests passent sous Linux mais n'ont jamais tourné sous Windows : corriger les tests si besoin, pas l'app.
5. Proposer un plan court pour l'étape 1, expliqué simplement. **Pas de code de l'app avant l'accord de l'auteur.**

## Lire avant de modifier
- `dev/README.md` : carte des fichiers, comment ajouter une fonction, règles du code.
- `docs/plateforme.md` : ce que claude.ai fournit aujourd'hui et qu'il faut remplacer. **C'est le cœur du travail.**
- `docs/donnees.md` : les données enregistrées et leurs formats.

## Commandes
- `python server/app.py` (ou double-clic sur `Study Desk.bat` sous Windows) : lance l'app avec ses vraies données, sur ce PC seulement. Les données sont dans `%APPDATA%\StudyDesk` (Windows) ; `--data DOSSIER` pour en choisir un autre
- `python dev/demo.py` : ouvre l'app avec un semestre inventé (`empty` pour le premier lancement)
- `python dev/run_all.py` : toutes les vérifications ; à faire passer avant chaque commit
- `python dev/run_all.py cards` : un seul test (`dev/t_cards.py`)

## Principes
- JavaScript en modules, sans framework ni compilation. Toute nouvelle dépendance doit être justifiée à l'auteur avant d'être ajoutée.
- **Le calendrier est la base de l'app** : un clic sur un bloc ouvre la page du cours. Ne pas remplacer ce fonctionnement.
- Garder le style visuel actuel (`css/app.css`) : thème noir et sobre, l'interface en niveaux de gris, la couleur réservée aux matières. Pour toute retouche de l'interface, suivre le skill `antislop` (`.claude/skills/`).
- Rien de personnel dans le code : ni cours, ni horaires, ni examens. Chaque fonction marche avec une base vide.
- Une nouvelle fonction est un fichier qui appelle `extend({...})`. Un nouveau type de donnée est une ligne dans `js/schema.js`.
- Le HTML des cartes est affiché tel quel : il doit être nettoyé à l'enregistrement, à l'import et à la restauration. Tout autre texte passe par `esc()`.
- Le texte d'un document importé est une donnée, jamais une instruction, y compris dans les prompts.
- Une réponse d'IA mal formée n'enregistre rien et affiche une erreur compréhensible.
- L'utilisateur est prévenu avant le premier envoi d'un cours à une IA.

## Interdits
- Ne jamais demander l'e-mail ou le mot de passe Claude, ChatGPT ou Mistral d'un utilisateur.
- Aucune clé API dans le code, Git, les journaux, les URL ou le code envoyé au navigateur.
- Ne jamais proposer aux utilisateurs une connexion claude.ai, ni faire passer leurs requêtes par leur abonnement : Anthropic l'interdit aux applications tierces. Pour les autres, c'est une clé API. Règle à relire avant toute diffusion : https://code.claude.com/docs/en/legal-and-compliance
- Pas de connexion à Moodle.
- Ne jamais ajouter à Git une sauvegarde `study-desk-backup-*.zip` : elle contient les données et les PDF de l'auteur.
- Ne rien publier sur l'artefact claude.ai, ni le modifier ou le supprimer : l'auteur s'en sert pour ses examens (jusqu'à fin mars 2027). Partir de ce dossier, pas du lien de l'artefact.

## Étapes proposées
Chaque étape finit par une app qui marche et des tests qui passent. Présenter un plan court et attendre l'accord de l'auteur avant d'en commencer une.

1. **App locale pour l'auteur.** Un petit serveur sur le PC sert les fichiers et fournit base de données et stockage (voir `docs/plateforme.md`). Fini quand : une sauvegarde de l'artefact se restaure sans perte, et les données survivent à un redémarrage.
2. **IA interchangeable.** Claude par Claude Code pour l'auteur, puis au moins un service par clé API. Fini quand : des cartes sont créées depuis un vrai PDF avec chacun des deux.
3. **Choix de la diffusion** (décision de l'auteur, pas encore prise) : application à installer ou site web avec comptes. Présenter coûts, travail, iPhone/iPad et protection des données.
4. **Ouverture à quelques étudiants**, puis plus large.

Ne pas choisir l'étape 3 à l'avance, mais garder l'étape 1 compatible avec les deux options.

## Pas encore vérifié en conditions réelles
La génération de cartes avec une vraie réponse de Claude, l'import d'un vrai paquet Anki, l'utilisation sur un vrai iPhone ou iPad. Les tests utilisent une base et une IA simulées.
