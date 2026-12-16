# Study Desk: how the code is organised

No build step: the files the browser loads are the source.

## Map
| File | What it holds |
|---|---|
| `js/schema.js` | Every kind of record, in one table |
| `js/extend.js` | The places where features plug in |
| `js/features.js` | The list of features: loaded at the start, or at the first click (`LATER`) |
| `js/main.js` | Start, clicks, keyboard |
| `js/core.js` `js/db.js` `js/ui.js` `js/nav.js` | State and dates · saving and Undo · sheets, forms, full-screen layer · views |
| `js/plan.js` | Planning rules and warnings |
| `js/today.js` `week.js` `month.js` `exams.js` `progress.js` | One tab each |
| `js/course.js` `cards.js` `library.js` `milestones.js` `blocks.js` `courses.js` | The course page and what it shows |
| `js/setup.js` `data.js` `more.js` `files.js` `reader.js` `summaries.js` `cards-edit.js` `maker.js` `ask.js` `save.js` `text.js` | Opened on a click, loaded then |
| `js/lib/` | Work without a screen: `import.js` (file formats), `anki.js`, `generate.js` (prompts, reply checks), `providers.js` (AI services), `backup.js` |
| `js/lib/local.js` | The services (db, assets, downloads, ai) when the app runs with `server/app.py` |
| `js/ai.js` | ··· > AI services: which AI services may be used |
| `server/app.py` | The local server: serves the app, SQLite database, file store. Python standard library only |
| `server/ai.py` | The AI services the server can ask (Claude Code now). One class per service |
| `vendor/` | pdf.js, JSZip, KaTeX, sql.js, fzstd. Loaded only when needed |

## To add…
- **a tab, a block or tile on the course page, a choice in "+ Add" or ···, a warning**: write `js/<name>.js` with `extend({...})` (all places are described in `extend.js`) and add it to `features.js`. Nothing else changes.
- **a kind of record**: one line in `schema.js`. Live sync, backup, restore check, erase and course deletion follow.
- **a button**: `<button data-act="name" data-x="…">` and `extend({ actions: { name: d => … } })`. From code: `run('name', {x})`.
- **a form that adds, edits and deletes one record**: `editor({...})` in `ui.js`. A question: `ask()`. A form of another shape: `sheet()`, with `on('x', f)` for `<button data-do="x">`.
- **an AI service**: with the local server, one class in `SERVICES` of `server/ai.py`; otherwise one entry in `FACTORIES` of `lib/providers.js`. **A file format**: `SOURCES` in `lib/import.js`.

## Rules
- Text from people, files or the database goes through `esc()`. Card HTML is cleaned when it is saved, imported, pasted or restored.
- Save with `write()` (one record), `saveSet()` (cards and a summary) or `pool()` + `dbTry()` (many).
- Nothing about one person's courses belongs in the code; every feature works from an empty database.
- Only its own file may change an exported variable; others call a function of that file.

## Checks
Once: `npm install` in `dev/`, then `pip install -r dev/requirements.txt`. Google Chrome must be installed (or set `CHROME` to another Chromium).
- `python dev/run_all.py`: every check. `python dev/run_all.py cards`: one test.
- `python server/app.py`: the real app with its real data (Windows: `Study Desk.bat`). `--data FOLDER` for another data folder, `--port N`.
- `python dev/demo.py`: the app with an invented semester, in a window. Add `empty` to see the first start.

`dev/check.mjs` also writes the import lines and the preload list, so never edit those by hand. It finds missing names, unused exports and buttons without an action.
Tests drive the real app with a pretend database (`mock.js`) and a pretend Claude (`mock_ai.js`); `t_ai.py` uses a pretend Claude Code (`fake_claude.py`).
In the browser console, `StudyDesk` gives access to the data, `run()` and `extend()` for quick trials.
