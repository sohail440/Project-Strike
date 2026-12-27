const base = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const anon = process.env.SUPABASE_ANON_KEY || '';
const secret = process.env.SUPABASE_SECRET_KEY || '';
export async function authenticate(req) {
  const h = req.headers?.authorization || req.headers?.Authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token) return { error: 'Sign in required.', status: 401 };
  const r = await fetch(base + '/auth/v1/user', { headers: { apikey: anon, Authorization: 'Bearer ' + token } });
  const user = await r.json().catch(() => ({}));
  if (!r.ok || !user.id) return { error: 'Session expired. Please sign in again.', status: 401 };
  return { user };
}
export async function db(path, options = {}) {
  if (!base || !secret) throw new Error('Database service is not configured.');
  const r = await fetch(base + '/rest/v1/' + path, {
    method: options.method || 'GET',
    headers: { apikey: secret, ...(options.prefer ? { Prefer: options.prefer } : {}), ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {})
  });
  const raw = await r.text(); let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!r.ok) { const e = new Error(data?.message || 'Database request failed.'); e.status = r.status; throw e; }
  return data;
}
export function fail(res, error) {
  const status = Number(error?.status) || 500;
  return res.status(status).json({ error: status >= 500 ? 'Server error. Please try again.' : (error.message || 'Request failed.') });
}
export function isAdmin(user) { return String(user?.email || '').trim().toLowerCase() === 'sohailwork343@gmail.com'; }
