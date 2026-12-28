# Mexican Train Scorekeeper

A mobile-friendly, free-to-use scorekeeper for Mexican Train dominoes. Keep track of rounds and running scores, find the lowest total, and count leftover domino pips using an on-device photo scan.

## Play

- ChatGPT-hosted app: https://mexican-train-scorekeeper-matt.breezyjellyfish.chatgpt.site
- GitHub Pages: https://yogs199-19.github.io/mexican-train-scorekeeper/

Open the app in Chrome on Android or Safari on iPhone, then use **Install app** or **Add to Home Screen** from the browser menu if available. Load it online at least once before relying on offline access.

## Features

- Automatic score totals and leaderboards
- Manual scoring and photo-based pip counting; review and correct photo estimates
- Local game history, rematches and score export/backup
- Installable, offline-capable progressive web app

## Privacy

The app runs in the browser, and photo pip counting is performed on your device. The app does not upload your scores or photos. Saved games are local to the device and browser/site address; export a backup before clearing site data or switching between hosts. The website host may receive ordinary request information when you load the app.

## Hosting

The repository contains the self-contained static app; no server, API key, build system or external JavaScript libraries are needed. Host the files on HTTPS (or use a local development web server at localhost) for full PWA support. GitHub Pages can deploy directly from the root of the main branch.
