// Server-side Supabase connectivity check.
// Never return keys or raw Supabase responses from this endpoint.
export const config = { runtime: 'nodejs' };
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const anon = process.env.SUPABASE_ANON_KEY || '';
  const secret = process.env.SUPABASE_SECRET_KEY || '';

  if (!url || !anon || !secret) {
    return res.status(503).json({
      ok: false,
      authConfigured: Boolean(url && anon),
      databaseConfigured: Boolean(url && secret),
      error: 'Supabase environment variables are missing'
    });
  }

  try {
    const auth = await fetch(url + '/auth/v1/settings', {
      headers: { apikey: anon }
    });
    if (!auth.ok) {
      return res.status(502).json({ ok: false, authConfigured: false, databaseConfigured: false, error: 'Supabase Auth connection failed' });
    }

    const db = await fetch(url + '/rest/v1/player_profiles?select=user_id&limit=1', {
      headers: {
        apikey: secret,
        Authorization: 'Bearer ' + secret
      }
    });
    if (!db.ok) {
      let detail = {};
      try { detail = await db.json(); } catch (_) {}
      return res.status(502).json({
        ok: false,
        authConfigured: true,
        databaseConfigured: false,
        databaseStatus: db.status,
        databaseCode: typeof detail.code === 'string' ? detail.code : null,
        databaseMessage: typeof detail.message === 'string' ? detail.message : 'No error message returned',
        error: 'Supabase database request was rejected. No credentials are included in this diagnostic.'
      });
    }

    return res.status(200).json({
      ok: true,
      authConfigured: true,
      databaseConfigured: true,
      message: 'Supabase Auth and database are reachable from the server.'
    });
  } catch (error) {
    return res.status(502).json({
      ok: false,
      authConfigured: true,
      databaseConfigured: false,
      error: 'Could not reach Supabase from the server'
    });
  }
}
