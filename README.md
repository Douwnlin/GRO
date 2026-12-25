# GRO

Planner for calendar, mail, notes, tasks, tracking and money. Web and phone app, plus a Windows app.
Sign-in with username and passphrase on every device. Data is encrypted and saved on the device.

This repo holds only app code. No user data, usernames or passphrases are ever stored here.

## Layout

| Folder | What is in it |
| --- | --- |
| `source/app` | Pages and logic shared by all devices |
| `source/web` | Web and phone only: sign-in screen (`vault.js`, also used by Windows), service worker, manifest, icons |
| `source/desktop` | Windows app shell and installer |
| `source/build` | Build script |
| `source/tests` | Account and Windows app tests |
| `source/tools` | Translation and food-data tools |
| `desktop` | Built Windows release: update package, `update.json` (the app's update address), installer |
| `sync-server` | Optional sync (Cloudflare Worker or Docker), see its README |
| repo root | Built web app, served by Cloudflare. Do not edit by hand |

## Build

    python3 source/build/build.py 1.41.0              # web app and Windows update package
    python3 source/build/build.py 1.41.0 --installer  # also the Windows installer (needs npm and makensis)

Edit files in `source/`, build, then commit and push. Cloudflare deploys the web app, and the Windows app picks up the update.

## Adding a language

All text is written in English in the code; `lang.js` translates it at runtime. The sign-in screen has its own small table in `vault.js`.

1. In `source/app/lang.js`, set `pack: true` for the language in `LANGS`.
2. Add a column for it to the translation rows in `source/tools/rows3*.py` (English | de | es | fr | it | pt | ru | zh | new) and run `python3 source/tools/genlang.py source/app/lang.js source/tools/rows3a.py ...`, or call `registerPack(code, {English: 'Translated', ...})`. Use `{0}` for any text and `{#0}` for a number inside a sentence.
3. Run `source/tools/audit3.py` (serve the app locally first). It opens every page and dialog, and lists strings that stay untranslated.
4. Dates, weekdays and months follow the browser locale automatically.

Translations were written by Claude and have not been checked by native speakers.
