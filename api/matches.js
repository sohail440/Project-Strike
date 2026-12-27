import { authenticate, db, fail } from '../lib/supabase.js';
export const config = { runtime: 'nodejs' };
export default async function handler(req,res){
  if(req.method!=='POST')return res.status(405).json({error:'Method not allowed.'});
  const auth=await authenticate(req);if(auth.error)return res.status(auth.status).json({error:auth.error});
  try{
    const uid=auth.user.id,b=req.body||{};
    const p=(await db('player_profiles?select=is_banned&user_id=eq.'+uid+'&limit=1'))[0];
    if(p?.is_banned)return res.status(403).json({error:'Account suspended.'});
    const result=b.result==='WIN'?'WIN':'LOSS';
    const mode=['UNRANKED','COMPETITIVE','DEATHMATCH'].includes(b.mode)?b.mode:'UNRANKED';
    const map=String(b.map_name||'DUSTLINE').slice(0,30);
    const kills=Math.max(0,Math.min(100,Math.floor(Number(b.kills)||0)));
    const deaths=Math.max(0,Math.min(100,Math.floor(Number(b.deaths)||0)));
    const xp=(result==='WIN'?250:100)+kills*5;
    await db('match_history',{method:'POST',prefer:'return=minimal',body:{user_id:uid,mode,map_name:map,result,kills,deaths,assists:0}});
    const current=(await db('player_profiles?select=xp,credits&user_id=eq.'+uid+'&limit=1'))[0];
    if(current)await db('player_profiles?user_id=eq.'+uid,{method:'PATCH',body:{xp:Number(current.xp||0)+xp,level:1+Math.floor((Number(current.xp||0)+xp)/1000),credits:Number(current.credits||0)+(result==='WIN'?150:50),updated_at:new Date().toISOString()}});
    return res.status(201).json({ok:true,xp_earned:xp});
  }catch(e){return fail(res,e);}
}