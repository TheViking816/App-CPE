import { peakScore } from '../../../src/recapPeak.js';

// The caller must present a live, single-use batch ticket generated inside Postgres.
// Never send payroll data or results back to the caller.
Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  try {
    const { ticket } = await req.json();
    if (typeof ticket !== 'string' || !/^([0-9a-f]{8}-)([0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(ticket))
      return new Response(null, { status: 403 });
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    async function batch(scores = null, attempt = 0) {
      const res = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/cpe_peak_batch_2026', {
        method: 'POST',
        headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_ticket: ticket, p_scores: scores }),
      });
      if (!res.ok) {
        const code = (await res.json().catch(() => ({})))?.code;
        console.error('Peak RPC status', scores ? 'publish' : 'load', res.status, String(code).slice(0, 12));
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 500 + Math.random() * 1800));
          return batch(scores, attempt + 1);
        }
        throw new Error('RPC ' + res.status);
      }
      return res.json();
    }
    const data = await batch();
    if (!data) return new Response(null, { status: 403 });
    const scores = data.workers.map((w) => peakScore(w, data.config, data.shared));
    if (!(await batch(scores))) return new Response(null, { status: 409 });
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error('Peak calculation failed', error.name, error.stack?.split('\n')[1]);
    return new Response(null, { status: 500 });
  }
});
