import { authenticate, db, fail, isAdmin } from '../lib/supabase.js';
export const config = { runtime: 'nodejs' };
export default async function handler(req,res) {
  if (!['GET','POST'].includes(req.method)) return res.status(405).json({error:'Method not allowed.'});
  const auth=await authenticate(req);
  if(auth.error)return res.status(auth.status).json({error:auth.error});
  if(!isAdmin(auth.user))return res.status(403).json({error:'Admin access required.'});
  try {
    if(req.method==='GET') {
      const q=String(req.query?.q||'').trim().slice(0,60);
      const [profiles,matches,usersRes]=await Promise.all([
        db('player_profiles?select=user_id,display_name,player_tag,level,xp,credits,selected_agent,is_banned,ban_reason,created_at&order=created_at.desc&limit=100'),
        db('match_history?select=id,user_id,mode,map_name,result,kills,deaths,played_at&order=played_at.desc&limit=20'),
        fetch((process.env.SUPABASE_URL||'').replace(/\/+$/,'')+'/auth/v1/admin/users?page=1&per_page=100',{headers:{apikey:process.env.SUPABASE_SECRET_KEY||'',Authorization:'Bearer '+(process.env.SUPABASE_SECRET_KEY||'')}})
      ]);
      const ud=await usersRes.json().catch(()=>({}));
      if(!usersRes.ok)throw new Error('Could not retrieve account emails from Supabase Auth.');
      const emails=new Map((ud.users||[]).map(u=>[u.id,u.email||'']));
      const players=profiles.map(p=>({...p,email:emails.get(p.user_id)||''})).filter(p=>!q||[p.display_name,p.email,p.user_id].join(' ').toLowerCase().includes(q.toLowerCase()));
      const names=new Map(profiles.map(p=>[p.user_id,p.display_name]));
      return res.json({stats:{players:profiles.length,banned:profiles.filter(p=>p.is_banned).length,total_levels:profiles.reduce((s,p)=>s+Number(p.level||0),0)},players,recent_matches:matches.map(m=>({...m,display_name:names.get(m.user_id)||'Unknown'})),admin_email:auth.user.email});
    }
    const b=req.body||{},action=String(b.action||''),uid=String(b.user_id||'');
    if(!uid)return res.status(400).json({error:'Player ID is required.'});
    if(uid===auth.user.id&&['ban','unban'].includes(action))return res.status(400).json({error:'You cannot ban your own admin account.'});
    if(action==='ban'||action==='unban'){
      const reason=String(b.reason||'Admin action').trim().slice(0,240);
      const r=await db('player_profiles?user_id=eq.'+encodeURIComponent(uid),{method:'PATCH',prefer:'return=representation',body:{is_banned:action==='ban',ban_reason:action==='ban'?reason:null,banned_at:action==='ban'?new Date().toISOString():null,updated_at:new Date().toISOString()}});
      if(!r.length)return res.status(404).json({error:'Player not found.'});
      return res.json({ok:true,is_banned:r[0].is_banned});
    }
    if(action==='adjust'){
      const credits=Number(b.credits),xp=Number(b.xp);
      if(!Number.isInteger(credits)||!Number.isInteger(xp)||Math.abs(credits)>1000000||Math.abs(xp)>1000000)return res.status(400).json({error:'Enter valid whole-number adjustments (max ±1,000,000).'});
      const c=await db('player_profiles?select=credits,xp&user_id=eq.'+encodeURIComponent(uid)+'&limit=1');
      if(!c.length)return res.status(404).json({error:'Player not found.'});
      const nextXp=Math.max(0,Number(c[0].xp)+xp),nextCredits=Math.max(0,Number(c[0].credits)+credits);
      const r=await db('player_profiles?user_id=eq.'+encodeURIComponent(uid),{method:'PATCH',prefer:'return=representation',body:{credits:nextCredits,xp:nextXp,level:Math.max(1,1+Math.floor(nextXp/1000)),updated_at:new Date().toISOString()}});
      return res.json({ok:true,profile:r?.[0]||null});
    }
    return res.status(400).json({error:'Unsupported admin action.'});
  } catch(e) { return fail(res,e); }
}