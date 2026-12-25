import { db } from 'hatchable';
export const access = 'user';
export const methods = ['GET','PATCH'];
export default async function(req,res){
 const uid=req.user.id;
 const status=await db.query('SELECT is_banned,ban_reason FROM player_profiles WHERE user_id=$1',[uid]);
 if(status.rowCount && status.rows[0].is_banned)return res.status(403).json({error:'This account is suspended. '+(status.rows[0].ban_reason||'')});
 if(req.method==='GET'){
  await db.query("INSERT INTO player_profiles(display_name,player_tag,last_seen_at) VALUES($1,$2,now()) ON CONFLICT(user_id) DO UPDATE SET last_seen_at=now()",[(req.user.email||'operator').split('@')[0].slice(0,18),'0000']);
  const p=await db.query('SELECT display_name,player_tag,game_id,date_of_birth,level,xp,credits,selected_agent,created_at FROM player_profiles WHERE user_id=$1',[uid]);
  const m=await db.query('SELECT id,mode,map_name,result,kills,deaths,assists,played_at FROM match_history WHERE user_id=$1 ORDER BY played_at DESC LIMIT 25',[uid]);
  const s=await db.query("SELECT count(*)::int AS matches,count(*) FILTER(WHERE result='WIN')::int AS wins,count(*) FILTER(WHERE result='LOSS')::int AS losses,coalesce(sum(kills),0)::int AS kills,coalesce(sum(deaths),0)::int AS deaths,coalesce(sum(assists),0)::int AS assists,coalesce(round(100.0*count(*) FILTER(WHERE result='WIN')/NULLIF(count(*),0),1),0)::float AS win_rate,coalesce(round(sum(kills)::numeric/NULLIF(sum(deaths),0),2),sum(kills)::numeric)::float AS kd,coalesce(max(kills),0)::int AS best_kills,coalesce(round(avg(kills),1),0)::float AS avg_kills,count(*) FILTER(WHERE mode='COMPETITIVE')::int AS competitive_matches,count(*) FILTER(WHERE mode='COMPETITIVE' AND result='WIN')::int AS competitive_wins,count(*) FILTER(WHERE mode='COMPETITIVE' AND result='LOSS')::int AS competitive_losses FROM match_history WHERE user_id=$1",[uid]);
  return res.json({profile:p.rows[0],matches:m.rows,stats:s.rows[0],email:req.user.email});
 }
 await db.query("INSERT INTO player_profiles(display_name,player_tag,last_seen_at) VALUES($1,$2,now()) ON CONFLICT(user_id) DO UPDATE SET last_seen_at=now()",[(req.user.email||'operator').split('@')[0].slice(0,18),'0000']);
 const b=req.body||{},current=await db.query('SELECT game_id,date_of_birth FROM player_profiles WHERE user_id=$1',[uid]);
 const name=String(b.display_name||'').trim(),gameId=String(b.game_id||current.rows[0]?.game_id||'').trim(),dob=String(b.date_of_birth||current.rows[0]?.date_of_birth||'').trim(),agent=String(b.selected_agent||'VANGUARD').slice(0,24);
 if(!name || name.length<3 || name.length>18)return res.status(400).json({error:'Nickname must be 3–18 characters.'});
 if(gameId&&!/^[A-Za-z0-9_]{3,16}$/.test(gameId))return res.status(400).json({error:'Game ID must be 3–16 letters, numbers or underscores.'});
 if(dob){const birth=new Date(dob+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(dob)||Number.isNaN(birth.getTime())||birth.toISOString().slice(0,10)!==dob||birth>=new Date())return res.status(400).json({error:'Enter a valid date of birth.'});let age=new Date().getUTCFullYear()-birth.getUTCFullYear();if(new Date().getUTCMonth()<birth.getUTCMonth()||(new Date().getUTCMonth()===birth.getUTCMonth()&&new Date().getUTCDate()<birth.getUTCDate()))age--;if(age<13)return res.status(400).json({error:'You must be at least 13 years old to play.'});}
 try{await db.query('UPDATE player_profiles SET display_name=$1,game_id=COALESCE($2,game_id),date_of_birth=COALESCE($3::date,date_of_birth),selected_agent=$4,updated_at=now(),last_seen_at=now() WHERE user_id=$5',[name,gameId||null,dob||null,agent,uid]);}
 catch(e){if(String(e.message||'').toLowerCase().includes('unique'))return res.status(409).json({error:'That Game ID is already taken. Choose another.'});throw e;}
 return res.json({ok:true});
}