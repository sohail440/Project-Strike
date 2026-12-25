import { db } from 'hatchable';
export const access = 'user';
export const methods = ['GET','POST'];
const ADMIN_EMAIL = 'sohailwork343@gmail.com';
function isAdmin(req){return String(req.user?.email||'').trim().toLowerCase()===ADMIN_EMAIL;}
export default async function(req,res){
 if(!isAdmin(req)) return res.status(403).json({error:'Admin access required.'});
 if(req.method==='GET'){
  const q=String((req.query||{}).q||'').trim().slice(0,60);
  const [counts,players,matches]=await Promise.all([
   db.query("SELECT count(*)::int AS players,count(*) FILTER(WHERE is_banned)::int AS banned,coalesce(sum(level),0)::int AS total_levels FROM player_profiles"),
   db.query("SELECT p.user_id,p.display_name,p.player_tag,p.level,p.xp,p.credits,p.selected_agent,p.is_banned,p.ban_reason,p.created_at,u.email FROM player_profiles p LEFT JOIN users u ON u.id=p.user_id WHERE ($1='' OR p.display_name ILIKE $2 OR u.email ILIKE $2 OR p.user_id ILIKE $2) ORDER BY p.created_at DESC LIMIT 100",[q,q?'%'+q+'%':'']),
   db.query("SELECT m.id,m.user_id,p.display_name,m.mode,m.map_name,m.result,m.kills,m.deaths,m.played_at FROM match_history m LEFT JOIN player_profiles p ON p.user_id=m.user_id ORDER BY m.played_at DESC LIMIT 20")
  ]);
  return res.json({stats:counts.rows[0],players:players.rows,recent_matches:matches.rows,admin_email:ADMIN_EMAIL});
 }
 const b=req.body||{},action=String(b.action||''),uid=String(b.user_id||'');
 if(!uid)return res.status(400).json({error:'Player ID is required.'});
 if(uid===req.user.id && ['ban','unban'].includes(action))return res.status(400).json({error:'You cannot ban your own admin account.'});
 if(action==='ban'||action==='unban'){
  const reason=String(b.reason||'Admin action').trim().slice(0,240);
  const r=await db.query('UPDATE player_profiles SET is_banned=$1,ban_reason=$2,banned_at=$3,updated_at=now() WHERE user_id=$4 RETURNING user_id,is_banned',[action==='ban',action==='ban'?reason:null,action==='ban'?new Date().toISOString():null,uid]);
  if(!r.rowCount)return res.status(404).json({error:'Player not found.'});
  return res.json({ok:true,is_banned:r.rows[0].is_banned});
 }
 if(action==='adjust'){
  const credits=Number(b.credits),xp=Number(b.xp);
  if(!Number.isInteger(credits)||!Number.isInteger(xp)||Math.abs(credits)>1000000||Math.abs(xp)>1000000)return res.status(400).json({error:'Enter valid whole-number adjustments (max ±1,000,000).'});
  const r=await db.query('UPDATE player_profiles SET credits=GREATEST(0,credits+$1),xp=GREATEST(0,xp+$2),level=GREATEST(1,1+(GREATEST(0,xp+$2)/1000)::int),updated_at=now() WHERE user_id=$3 RETURNING credits,xp,level',[credits,xp,uid]);
  if(!r.rowCount)return res.status(404).json({error:'Player not found.'});
  return res.json({ok:true,profile:r.rows[0]});
 }
 return res.status(400).json({error:'Unsupported admin action.'});
}
