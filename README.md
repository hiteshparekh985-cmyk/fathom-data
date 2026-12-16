# Fathom Data

Copies the team's Fathom meeting recordings into Supabase so everyone can browse and watch them in one place.

- `frontend/` - Next.js app. The only part the browser talks to (port 3000).
- `backend/` - Express API. Called only by the frontend's server, never by the browser (port 4000).

Both run on the same server, so the app uses a single public URL: the frontend's.

## Setup

1. Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`, then fill in the values.
2. Install packages:

   ```
   npm install
   npm run install:all
   ```

## Run

| Command | What it does |
|---|---|
| `npm run dev` | Starts both for development, with auto-reload |
| `npm run build` | Builds both for production |
| `npm start` | Starts both in production mode (run `npm run build` first) |

Stop `npm start` before running `npm run build` again: rebuilding breaks the running server.

## Deploy

Use a server that stays on (a VPS, Railway, Render). Not Vercel: the backend syncs on a timer and keeps thumbnails on disk.

- Only the frontend gets a public URL. The backend stays on `http://localhost:<PORT>`. The port is `PORT` in `backend/.env`.
- `backend/.env`: set `FATHOM_OAUTH_REDIRECT_URI` to `https://<domain>/fathom/callback`. Register that same address in the Fathom app.
- `frontend/.env`: set `NEXT_PUBLIC_API_URL=http://localhost:<PORT>` with the same port as `PORT` in `backend/.env`.
