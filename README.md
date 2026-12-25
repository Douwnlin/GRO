# GRO

Planner for tasks, notes, mail, calendar and money. Your data stays on your device, encrypted with your passphrase.

- Web app (install from the link): open the GitHub Pages address of this repo, then "Install" / "Add to Home Screen".
- `desktop/update.json` is the update address for the Windows app (Settings > Updates).

This repo holds only app code. No user data is ever stored here.

## Sync

See `sync-server/README.md` (Cloudflare Worker or Docker).

## Adding a language

All text is written in English in the code; `lang.js` translates it at runtime.

1. In `lang.js`, set `pack: true` for the language in `LANGS`.
2. Add a column for it to the translation rows in `tools/rows3*.py` (English | de | es | fr | it | pt | ru | zh | new) and run `python3 tools/genlang.py lang.js tools/rows3a.py ...`, or call `registerPack(code, {English: 'Translated', ...})`. Use `{0}` for any text and `{#0}` for a number inside a sentence.
3. Run `tools/audit3.py` (serve the app locally first). It opens every page and dialog, and lists strings that stay untranslated.
4. Dates, weekdays and months follow the browser locale automatically.

Translations were written by Claude and have not been checked by native speakers.
