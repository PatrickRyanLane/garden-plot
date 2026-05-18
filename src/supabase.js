import { createClient } from '@supabase/supabase-js';

// Vite exposes any env var prefixed with VITE_ to the client at build time.
// These come from .env (locally) or Vercel's env settings (in production).
// The anon key is intentionally a PUBLIC key — it's safe to ship to the
// browser. Actual access control happens via Row Level Security policies
// defined in supabase-setup.sql.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  // Fail loudly so we notice in dev instead of silently using undefined.
  throw new Error(
    'Missing Supabase env vars. Copy .env.example to .env and fill in ' +
      'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from your Supabase project ' +
      '(Project Settings → API).'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
