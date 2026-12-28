# TerraPulse Atlas

An offline-first travel atlas built with React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Express, and optional Firebase Authentication/Cloud Firestore.

## Run locally

```sh
npm install
cp .env.example .env
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Without Firebase credentials the atlas works locally and stores trips, country progress, and preferences in browser storage. The PWA caches the app shell and Google Fonts for offline use.

## Optional cloud and place search

Add Firebase web-app values to `.env` (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID`) to enable Google sign-in and per-user Firestore sync. Add the deployed hostname to Firebase Authentication's **Authorized domains** list. First-account sample trips are seeded only after server reads confirm a newly created account has no adventures and has not previously seeded samples.

Deploy `firestore.rules` to the Firebase project before enabling cloud sync. Google Maps web-service credentials are server-only: set `GOOGLE_MAPS_API_KEY` and enable Places API and Geocoding API. The Express proxy provides autocomplete, place details, reverse geocoding, an in-memory cache, and per-IP rate limiting. No Maps key is sent to the browser.

## Commands

```sh
npm run dev       # Express + Vite middleware on port 3000
npm run build     # TypeScript check and PWA production build
npm run preview   # Serve dist/ through Express on port 3000
npm audit         # Check dependency advisories
```

Set `PORT` to change the server port. `MAPS_DEFAULT_REGION` defaults to `IN`.

## Current starter scope

The starter includes the Explore, Bucket list, Journal, Photos, and Milestones workspaces; draggable canvas globe/flat projection; adventure and country tracking; local backup/restore; share-card export; theme persistence; optional Firebase sign-in/sync; legal pages; and ISS telemetry proxy. The canvas uses illustrative continent shapes and a small set of country inspection points. Moon illumination/ephemeris, full-resolution country geometry, media upload and story-reel editing, stays/meals dossier management, and cloud account deletion are not yet implemented.
