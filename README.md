# Onondaga Park Garden Plot

A shared, real-time garden mapping app. Built with React + Vite + Supabase, deploys to Vercel.

## What's in here

```
garden-plot/
├── src/
│   ├── App.jsx         # The garden component (map, drag, zoom, modals)
│   ├── main.jsx        # React entry point
│   ├── index.css       # Tailwind import
│   ├── supabase.js     # Supabase client setup
│   └── storage.js      # loadGarden / saveGarden / subscribeToGarden
├── supabase-setup.sql  # Run once in Supabase to create the table
├── .env.example        # Template for your local .env file
├── index.html          # Vite entry HTML
├── package.json
├── vite.config.js
└── README.md           # This file
```

---

## Setup — about 20 minutes the first time

### Step 1: Create a Supabase project

1. Go to https://supabase.com and sign in (free tier is plenty).
2. Click **New project**. Pick a name like `garden-plot`, generate a strong DB password, choose a region close to Syracuse (e.g. `us-east-1`).
3. Wait ~2 min for the project to provision.

### Step 2: Set up the database

1. In the Supabase dashboard, open **SQL Editor** (left sidebar).
2. Click **New query**.
3. Open `supabase-setup.sql` from this repo, copy the whole thing, paste into the editor, click **Run**.
4. You should see "Success. No rows returned." If you see "already exists" warnings on the realtime line, that's fine.
5. (Optional sanity check) Open **Table Editor** → you should see a `gardens` table with no rows yet.

### Step 3: Grab your project credentials

1. In Supabase, go to **Project Settings → API**.
2. Copy two values:
   - **Project URL** (looks like `https://abc123xyz.supabase.co`)
   - **anon public** key (a long JWT string under "Project API keys")

### Step 4: Run locally

1. Make sure you have Node 18+ installed. Check with `node --version`.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your local `.env` file:
   ```bash
   cp .env.example .env
   ```
4. Edit `.env` and paste in the URL and anon key from Step 3.
5. Start the dev server:
   ```bash
   npm run dev
   ```
6. Open the URL it prints (usually http://localhost:5173). You should see the garden, fully populated with the default plants. Edits should save to Supabase — verify by refreshing the page; data should persist.

### Step 5: Push to GitHub

```bash
git init
git add .
git commit -m "Initial commit"
# create a new repo on github.com, then:
git remote add origin git@github.com:YOUR_USERNAME/garden-plot.git
git branch -M main
git push -u origin main
```

### Step 6: Deploy to Vercel

1. Go to https://vercel.com and sign in with GitHub.
2. Click **Add New → Project**, pick your `garden-plot` repo.
3. Vercel auto-detects Vite. Don't change the build settings.
4. **Crucial step:** before clicking Deploy, expand **Environment Variables** and add:
   - `VITE_SUPABASE_URL` = your Supabase URL
   - `VITE_SUPABASE_ANON_KEY` = your anon key
5. Click **Deploy**. After ~1 minute you'll get a URL like `garden-plot-xyz.vercel.app`.
6. Open the URL on your phone, verify the garden loads.

### Step 7: Share with your team

Send the Vercel URL to your 4-5 teammates. They open it in any mobile browser. No accounts, no installs. Edits sync between everyone's phones in real time (the small green "live" dot at the top confirms the WebSocket connection).

---

## How real-time sync works

When anyone edits a plant, the React state updates. After 500ms of no changes, the new state is upserted to Supabase via `saveGarden()`. Supabase's realtime engine (a Postgres replication stream over WebSocket) notifies every subscribed client. Each client receives the update via `subscribeToGarden()` and updates its own state.

The trick to avoid an infinite save loop: each client tracks the JSON of the last state it saved or received. When a realtime event comes in, we compare it to that ref — if it's our own echo, we ignore it; otherwise, we apply it.

## Common gotchas

- **"Missing Supabase env vars" error on startup.** You need a `.env` file with both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. After editing `.env`, restart `npm run dev`.
- **Edits don't sync between devices.** Check the realtime indicator (top of header). If it's gray ("offline"), the WebSocket isn't connecting. Verify in Supabase: Database → Replication → make sure `gardens` is included in the `supabase_realtime` publication.
- **Vercel deploy succeeds but app shows env var error.** You added the env vars to Vercel *after* deploying. Trigger a redeploy from the Vercel dashboard.
- **Anyone with the URL can edit.** That's by design (no auth). Don't post the URL publicly. If you need access control, add Supabase Auth — happy to walk through it.

## Modifying the code

The garden state shape lives at the top of `src/App.jsx` (look for `DEFAULT_STATE`). Plants are objects with `id`, `name`, `species`, `x`, `y`, `size`, `type`, `status`, `notes`, `plantedDate`. To add a new plant type (e.g. "tree"), edit the `PLANT_TYPES` map in the same file — color and label changes there flow through automatically.

Storage logic is in `src/storage.js`. If you ever want to migrate to a different backend (Firebase, a custom API, etc.), it should be a single-file change.
