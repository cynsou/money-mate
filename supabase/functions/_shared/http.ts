// Shared response helpers for MoneyMate Edge Functions.
// No imports and no Deno globals, so handlers can be tested in Node.

// The web app calls these functions from the browser, so they must
// answer the browser's CORS "preflight" check.
export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** A friendly message for the app to show. Never includes raw Plaid errors. */
export function errorResponse(status: number, message: string): Response {
  return json({ error: message }, status);
}

export function preflight(): Response {
  return new Response('ok', { headers: corsHeaders });
}
