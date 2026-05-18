// This file is the entire "backend" of the app — three small functions
// that talk to Supabase. The garden's state is stored as a single JSON
// blob in one row of the `gardens` table. That row's id is always 1.
//
// Why a single JSON blob instead of one row per plant? Two reasons:
//  1. The app already keeps the whole garden in one React state object,
//     so reading/writing a blob is a perfect mirror with zero mapping.
//  2. For 5 people and ~30 plants, the data is tiny. A relational
//     schema would be overkill. If this ever grows to 1000+ plants
//     edited by 100+ people, switching to a row-per-plant model would
//     be a sensible next refactor.

import { supabase } from './supabase.js';

const TABLE = 'gardens';
const ROW_ID = 1;

/** Fetch the current garden state, or null if it doesn't exist yet. */
export async function loadGarden() {
  const { data, error } = await supabase
    .from(TABLE)
    .select('data')
    .eq('id', ROW_ID)
    .maybeSingle();

  if (error) {
    console.error('[storage] loadGarden failed:', error);
    return null;
  }
  return data?.data ?? null;
}

/** Save (upsert) the garden state. */
export async function saveGarden(state) {
  const { error } = await supabase.from(TABLE).upsert({
    id: ROW_ID,
    data: state,
    updated_at: new Date().toISOString(),
  });
  if (error) console.error('[storage] saveGarden failed:', error);
}

/**
 * Listen for changes pushed by other clients. The callback fires whenever
 * any client updates the gardens row. Returns an unsubscribe function
 * that should be called in the useEffect cleanup.
 *
 * Supabase Realtime works by streaming Postgres change events over a
 * WebSocket. We filter to just the one row we care about.
 */
export function subscribeToGarden(onChange) {
  const channel = supabase
    .channel('gardens-changes')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: TABLE,
        filter: `id=eq.${ROW_ID}`,
      },
      (payload) => {
        if (payload.new?.data) onChange(payload.new.data);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
