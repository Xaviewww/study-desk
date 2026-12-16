# Données

Dates `AAAA-MM-JJ`, heures `HH:MM`, jours de la semaine de 1 (lundi) à 7 (dimanche). La liste des collections fait foi dans `js/schema.js`.

| Collection | Contenu |
|---|---|
| `subjects` | `code, name, color, order`. `gen` est réservé aux tâches légères |
| `exams` | `subject, date, time, durationMin, status, effortH, effortText, notes`. Un `status` qui commence par « Postponed » sort l'examen des décomptes |
| `classes` | `subject, title, weekday, start, end, firstDate, lastDate, location, exceptions [{date, type: cancel}` ou `{date, type: move, toDate, start, end}]` |
| `blocks` | `subject, topic, date, start, end, plannedH, actualH, status (planned, done, partial, skipped), note, override, series` |
| `topics` | `subject, title, order, status (todo, doing, done), note` |
| `milestones` | `title, short, date, endDate, status (open, done), order, note, subjects[], doneFor[]` |
| `commitments` | `kind (sport, rest, leisure), title, weekday, start, end` |
| `periods` | `start, end, plan` |
| `log`, `reviews` | Journal de travail ; bilan de chaque semaine (identifiant = date du lundi) |
| `decks` | `name, subject, order, cardCount, source, origin (generated, manual, imported)` |
| `cards` | `deck, subject, topic, order, front, back, years[], examCount, highYield, source, pages[], material`. `front` et `back` sont du HTML nettoyé |
| `cardstate` | Progression d'une carte, même identifiant : `reps, lapses, ease, intervalDays, due, known…` (méthode SM-2) |
| `summaries` | `subject, title, order`, puis `sections [{heading, content, source, pages}]` et/ou `url` |
| `materials` | Un fichier de cours : `subject, name, kind, format, unit, unitCount, textStatus, bytes, hash, assetId, parts` |
| `materials/{id}/parts/{n}` | Son texte : `units [{n, label, text}]` |
| `history` | Une ligne par changement, avec l'état avant et après : sert à Undo |
| `meta/settings` | Heures d'étude, seuils d'alerte, règles en cas de retard |

Formules dans les cartes : `<span class="texi">` dans le texte, `<div class="tex">` sur sa ligne, dessinées par KaTeX.

## Reprendre les données de l'artefact
Dans l'artefact : **··· > Backup and data > Back up now**. Le fichier .zip contient `data.json` et les PDF et images. `js/lib/backup.js` sait le lire : dès que la base et le stockage locaux fonctionnent, **Restore a backup** suffit. Les fichiers restaurés reçoivent de nouveaux identifiants, et l'app corrige les liens.

Garder ce format lisible : c'est aussi la façon de revenir en arrière.
