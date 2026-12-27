import { authenticate, db, fail } from './_lib/supabase.js';
export const config = { runtime: 'nodejs' };
export default async function handler(req, res) {
  if (!['GET', 'PATCH'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed.' });
  const auth = await authenticate(req);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  const uid = auth.user.id;
  try {
    let rows = await db('player_profiles?select=*&user_id=eq.' + encodeURIComponent(uid) + '&limit=1');
    let profile = rows?.[0];
    if (!profile) {
      const name = String(auth.user.email || 'operator').split('@')[0].slice(0, 18) || 'Operator';
      const created = await db('player_profiles?on_conflict=user_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=representation', body: { user_id: uid, display_name: name, player_tag: uid.replace(/-/g, '').slice(0, 4).toUpperCase() } });
      profile = created?.[0];
    }
    if (profile?.is_banned) return res.status(403).json({ error: 'This account is suspended. ' + (profile.ban_reason || '') });
    if (req.method === 'PATCH') {
      const b = req.body || {}, name = String(b.display_name || '').trim();
      const gameId = b.game_id === undefined ? profile.game_id : String(b.game_id || '').trim();
      const dob = b.date_of_birth === undefined ? profile.date_of_birth : String(b.date_of_birth || '').trim();
      const agent = String(b.selected_agent || profile.selected_agent || 'VANGUARD').slice(0, 24);
      if (!name || name.length < 3 || name.length > 18) return res.status(400).json({ error: 'Nickname must be 3–18 characters.' });
      if (gameId && !/^[A-Za-z0-9_]{3,16}$/.test(gameId)) return res.status(400).json({ error: 'Game ID must be 3–16 letters, numbers or underscores.' });
      if (dob) {
        const birth = new Date(dob + 'T00:00:00Z');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(birth.getTime()) || birth.toISOString().slice(0,10) !== dob || birth >= new Date()) return res.status(400).json({ error: 'Enter a valid date of birth.' });
        let age = new Date().getUTCFullYear() - birth.getUTCFullYear();
        if (new Date().getUTCMonth() < birth.getUTCMonth() || (new Date().getUTCMonth() === birth.getUTCMonth() && new Date().getUTCDate() === birth.getUTCDate())) age--;
        if (age < 13) return res.status(400).json({ error: 'You must be at least 13 years old to play.' });
      }
      const updated = await db('player_profiles?user_id=eq.' + encodeURIComponent(uid), { method: 'PATCH', prefer: 'return=representation', body: { display_name: name, game_id: gameId || null, date_of_birth: dob || null, selected_agent: agent, updated_at: new Date().toISOString(), last_seen_at: new Date().toISOString() } });
      return res.json({ ok: true, profile: updated?.[0] || null });
    }
    await db('player_profiles?user_id=eq.' + encodeURIComponent(uid), { method: 'PATCH', body: { last_seen_at: new Date().toISOString() } });
    const [matches, all] = await Promise.all([
      db('match_history?select=id,mode,map_name,result,kills,deaths,assists,played_at&user_id=eq.' + encodeURIComponent(uid) + '&order=played_at.desc&limit=25'),
      db('match_history?select=result,kills,deaths,assists,mode&user_id=eq.' + encodeURIComponent(uid))
    ]);
    const n=all.length,wins=all.filter(x=>x.result==='WIN').length,losses=n-wins,kills=all.reduce((s,x)=>s+Number(x.kills||0),0),deaths=all.reduce((s,x)=>s+Number(x.deaths||0),0),assists=all.reduce((s,x)=>s+Number(x.assists||0),0),competitive=all.filter(x=>x.mode==='COMPETITIVE');
    const stats={matches:n,wins,losses,kills,deaths,assists,win_rate:n?Math.round(wins*1000/n)/10:0,kd:deaths?Math.round(kills/deaths*100)/100:kills,best_kills:all.reduce((m,x)=>Math.max(m,Number(x.kills||0)),0),avg_kills:n?Math.round(kills/n*10)/10:0,competitive_matches:competitive.length,competitive_wins:competitive.filter(x=>x.result==='WIN').length,competitive_losses:competitive.filter(x=>x.result==='LOSS').length};
    return res.json({ profile, matches, stats, email: auth.user.email });
  } catch (error) { return fail(res,error); }
}