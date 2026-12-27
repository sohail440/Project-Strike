import { authenticate, db, fail } from '../lib/supabase.js';
export const config={runtime:'nodejs'};
const enc=encodeURIComponent;
const code=()=>Math.random().toString(36).slice(2,8).toUpperCase();
async function member(room,user){return (await db('game_room_players?select=user_id,team,ready&room_id=eq.'+enc(room)+'&user_id=eq.'+enc(user)+'&limit=1'))[0]||null;}
async function room(id){return (await db('game_rooms?select=*&id=eq.'+enc(id)+'&status=neq.closed&limit=1'))[0]||null;}
async function members(id){return await db('game_room_players?select=user_id,team,ready,joined_at&room_id=eq.'+enc(id)+'&order=joined_at.asc');}
export default async function handler(req,res){
 if(!['GET','POST'].includes(req.method))return res.status(405).json({error:'Method not allowed.'});
 const auth=await authenticate(req);if(auth.error)return res.status(auth.status).json({error:auth.error});
 const uid=auth.user.id;
 try{
  if(req.method==='GET'){
   const mine=await db('game_room_players?select=room_id&user_id=eq.'+enc(uid));
   for(const m of mine){const r=await room(m.room_id);if(r){const ms=await members(r.id);return res.json({room:{...r,players:ms}})}}
   return res.json({room:null});
  }
  const b=req.body||{},action=String(b.action||'');
  if(action==='create'){
   const mode=b.mode==='COOP'?'COOP':'CUSTOM';
   const size=mode==='COOP'?5:Number(b.team_size);
   if(![1,2,3,5].includes(size))return res.status(400).json({error:'Team size must be 1, 2, 3 or 5.'});
   const created=(await db('game_rooms',{method:'POST',prefer:'return=representation',body:{room_code:code(),host_id:uid,mode,team_size:size,status:'open',settings:{map:'DUSTLINE'}}}))[0];
   await db('game_room_players',{method:'POST',prefer:'return=minimal',body:{room_id:created.id,user_id:uid,team:'alpha',ready:true}});
   return res.status(201).json({ok:true,room:{...created,players:await members(created.id)}});
  }
  if(action==='join'){
   const roomCode=String(b.room_code||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);
   if(!roomCode)return res.status(400).json({error:'Enter a room code.'});
   const r=(await db('game_rooms?select=*&room_code=eq.'+enc(roomCode)+'&status=eq.open&limit=1'))[0];
   if(!r)return res.status(404).json({error:'Room not found or already started.'});
   if(await member(r.id,uid))return res.json({ok:true,room:{...r,players:await members(r.id)}});
   const ms=await members(r.id),max=r.team_size*2;
   if(ms.length>=max)return res.status(409).json({error:'Room is full.'});
   const alpha=ms.filter(x=>x.team==='alpha').length,beta=ms.filter(x=>x.team==='bravo').length;
   const team=r.mode==='COOP'?'alpha':(alpha<=beta?'alpha':'bravo');
   await db('game_room_players',{method:'POST',prefer:'return=minimal',body:{room_id:r.id,user_id:uid,team,ready:false}});
   return res.json({ok:true,room:{...r,players:await members(r.id)}});
  }
  const roomId=String(b.room_id||'');
  const r=await room(roomId);if(!r)return res.status(404).json({error:'Room is no longer available.'});
  const me=await member(r.id,uid);if(!me)return res.status(403).json({error:'Join this room first.'});
  if(action==='ready'){
   await db('game_room_players?room_id=eq.'+enc(r.id)+'&user_id=eq.'+enc(uid),{method:'PATCH',body:{ready:!!b.ready}});
  }else if(action==='start'){
   if(r.host_id!==uid)return res.status(403).json({error:'Only the room host can start.'});
   const ms=await members(r.id);
   if(ms.length<2)return res.status(409).json({error:'At least 2 players are required.'});
   if(ms.some(x=>!x.ready))return res.status(409).json({error:'Everyone must be ready first.'});
   await db('game_rooms?id=eq.'+enc(r.id),{method:'PATCH',body:{status:'starting',started_at:new Date().toISOString()}});
   return res.json({ok:true,status:'starting'});
  }else if(action==='leave'){
   await db('game_room_players?room_id=eq.'+enc(r.id)+'&user_id=eq.'+enc(uid),{method:'DELETE'});
   const rest=await members(r.id);
   if(!rest.length||r.host_id===uid)await db('game_rooms?id=eq.'+enc(r.id),{method:'PATCH',body:{status:'closed'}});
   return res.json({ok:true,left:true});
  }else return res.status(400).json({error:'Unsupported room action.'});
  return res.json({ok:true,room:{...r,players:await members(r.id)}});
 }catch(e){return fail(res,e)}
}