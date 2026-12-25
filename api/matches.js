import { db } from 'hatchable';
export const access = 'user';
export const methods = ['POST'];
export default async function(req,res){
 const status=await db.query('SELECT is_banned FROM player_profiles WHERE user_id=$1',[req.user.id]);if(status.rowCount&&status.rows[0].is_banned)return res.status(403).json({error:'Account suspended.'});
 const b=req.body||{},result=b.result==='WIN'?'WIN':'LOSS',mode=String(b.mode||'UNRANKED').slice(0,20),map=String(b.map_name||'DUSTLINE').slice(0,30),kills=Math.max(0,Math.min(1000,Number(b.kills)||0)),deaths=Math.max(0,Math.min(1000,Number(b.deaths)||0));
 const xp=(result==='WIN'?250:100)+kills*5;
 await db.query('INSERT INTO match_history(mode,map_name,result,kills,deaths,assists) VALUES($1,$2,$3,$4,$5,$6)',[mode,map,result,kills,deaths,0]);
 await db.query('UPDATE player_profiles SET xp=xp+$1,level=1+((xp+$1)/1000)::int,credits=credits+$2,updated_at=now() WHERE user_id=$3',[xp,result==='WIN'?150:50,req.user.id]);
 return res.status(201).json({ok:true,xp_earned:xp});
}
