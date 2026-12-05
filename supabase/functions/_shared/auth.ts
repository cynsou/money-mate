// Works out which signed-in MoneyMate user is calling an Edge Function.
// Deno only (Supabase provides SUPABASE_URL and SUPABASE_ANON_KEY
// to every Edge Function automatically).
import { createClient } from 'npm:@supabase/supabase-js@2';

/** Returns the user's id, or null if the request has no valid sign-in. */
export async function getUserIdFromRequest(req: Request): Promise<string | null> {
  const header = req.headers.get('Authorization') ?? '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length);

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}
