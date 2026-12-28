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

Photo counting runs entirely on your device. Local-only games and photos are never uploaded. If you explicitly create a shared room, the app uploads the player names, recorded scores and room history to the dedicated Supabase project; no photos or unfinished score drafts are uploaded. Anyone with the private room link can view its scores, and only the separate host recovery key allows edits and deletion. Do not publish room links or recovery keys. Local-only games are stored per browser/site address; export a backup before clearing site data or switching hosts. Website and database hosts may receive normal request information.

## Shared rooms

1. Start a game, enter player names, and tap **Play together → Create shared room**.
2. Copy the invitation link or share the 12-character room code. Guests can open the live scoreboard without creating an account. The host records scores; guests receive updated standings when online (approximately every eight seconds).
3. Keep your **private host recovery key** separately from the invitation link. You can recover edit access on another device using the code and key.
4. Rematches in the same room retain the previous game and group win/average-score statistics (up to 100 previous games). The host can record offline and the app queues updates for reconnection; simultaneous host edits trigger a conflict prompt rather than silently overwriting.
5. Export local backups regularly. The host can delete a shared room in the Play together menu. Free Supabase plans can pause after inactivity, so set up or restore the database before relying on live play.

## Hosting

The static app does not need a build system. The optional cloud feature uses a dedicated Supabase database and Edge Function. SQL setup is in `supabase.sql`; the function source is `edge-room.ts`. Only a browser-safe publishable key is in `cloud-config.js`; never add service-role or secret keys to this public repository. The private tables have RLS enabled and no visitor grants; the Edge Function authorizes room access. Deployment hosts are explicitly allowed in the function. Host the files over HTTPS for PWA support. GitHub Pages deploys from the root of main. The two hosted versions can use the same cloud room code, but local history stays separate.
