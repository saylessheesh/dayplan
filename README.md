# Dayplan

A day planner that installs on your phone and works offline. No build step, no account, no server: your plans stay in your phone's storage.

## Put it online

1. Create a new **public** repository on GitHub (Pages needs a paid plan for private ones).
2. Choose **Add file > Upload files**, drag in every file from this folder (the files themselves, not the folder), and commit.
3. Open **Settings > Pages**. Under **Branch**, pick `main` and `/ (root)`, then **Save**.
4. After a minute or two the app is at `https://YOUR-NAME.github.io/YOUR-REPO/`.

Only the app's code is public. What you enter in the app never goes to GitHub.

## Install it

- **Android (Chrome):** open the address, then browser menu > **Install app** or **Add to Home screen**.
- **iPhone (Safari):** open the address, then **Share > Add to Home Screen**. Start entering plans in the installed app, because it doesn't share storage with Safari.

Open it once while online. After that it starts without a connection.

## What needs a connection

- **Maps:** areas you've viewed while online stay available offline (up to 1,500 map tiles). New areas need a connection.
- **Find address:** sends the text you typed to OpenStreetMap's search.
- **Open in Google Maps:** hands over to Google Maps.

## Backups

Deleting the app or clearing browser data deletes your plans. Use **Settings > Save backup** regularly. Don't upload backup files to the public repository: they contain your notes and pictures.

## Changing the app

After editing any file, raise `VERSION` at the top of `sw.js`, or installed phones keep the old version. They'll then offer an update the next time the app is opened online.

## Credits

Map: [Leaflet](https://leafletjs.com) (BSD-2-Clause) with data from [OpenStreetMap](https://www.openstreetmap.org/copyright). Typeface: Archivo (SIL Open Font License).
