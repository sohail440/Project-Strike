import { authenticate, db, fail } from './_lib/supabase.js';
export const config = { runtime: 'nodejs' };
const pair=(a,b)=>a<b?[a,b]:[b,a];
const enc=s=>encodeURIComponent(String(s));
async function profile(uid){return (await db('player_profiles?select=is_banned,ban_reason&user_id=eq.'+enc(uid)+'&limit=1'))[0]||null;}
async function profiles(ids){
  const unique=[...new Set(ids.filter(Boolean))];
  if(!unique.length)return new Map();
  const rows=await db('player_profiles?select=user_id,display_name,player_tag,game_id,level,last_seen_at&user_id=in.('+unique.join(',')+')');
  return new Map(rows.map(p=>[p.user_id,p]));
}
function online(p){return {...p,is_online:!!p.last_seen_at&&new Date(p.last_seen_at)>new Date(Date.now()-120000)};}
export default async function handler(req,res){
  if(!['GET','POST','DELETE'].includes(req.method))return res.status(405).json({error:'Method not allowed.'});
  const auth=await authenticate(req);if(auth.error)return res.status(auth.status).json({error:auth.error});
  const uid=auth.user.id;
  try{
    const own=await profile(uid);if(own?.is_banned)return res.status(403).json({error:'Account suspended.'});
    if(req.method==='GET'){
      const q=String(req.query?.q||'').trim().slice(0,32);
      await db('player_profiles?user_id=eq.'+enc(uid),{method:'PATCH',body:{last_seen_at:new Date().toISOString()}});
      const [friendRows,inRows,outRows,inviteRows,blockRows,membership]=await Promise.all([
        db('player_friends?select=user_low,user_high&or=(user_low.eq.'+uid+',user_high.eq.'+uid+')'),
        db('friend_requests?select=id,sender_id,created_at&recipient_id=eq.'+uid+'&status=eq.pending&order=created_at.desc'),
        db('friend_requests?select=id,recipient_id,created_at&sender_id=eq.'+uid+'&status=eq.pending&order=created_at.desc'),
        db('party_invites?select=id,party_id,sender_id,created_at&recipient_id=eq.'+uid+'&status=eq.pending&order=created_at.desc'),
        db('player_blocks?select=blocked_id&blocker_id=eq.'+uid),
        db('party_members?select=party_id&user_id=eq.'+uid)
      ]);
      const friendIds=friendRows.map(x=>x.user_low===uid?x.user_high:x.user_low);
      const [friendsMap,inMap,outMap,inviteMap,blockMap]=await Promise.all([
        profiles(friendIds),profiles(inRows.map(x=>x.sender_id)),profiles(outRows.map(x=>x.recipient_id)),profiles(inviteRows.map(x=>x.sender_id)),profiles(blockRows.map(x=>x.blocked_id))
      ]);
      const friends=friendIds.map(id=>friendsMap.get(id)).filter(Boolean).map(online);
      const incoming=inRows.map(x=>({...online(inMap.get(x.sender_id)||{}),id:x.id,sender_id:x.sender_id,created_at:x.created_at}));
      const outgoing=outRows.map(x=>({...online(outMap.get(x.recipient_id)||{}),id:x.id,created_at:x.created_at}));
      const invites=inviteRows.map(x=>({...online(inviteMap.get(x.sender_id)||{}),id:x.id,party_id:x.party_id,created_at:x.created_at}));
      const blocked=blockRows.map(x=>blockMap.get(x.blocked_id)).filter(Boolean);
      let party=null;
      for(const m of membership){
        const p=(await db('parties?select=id,leader_id&status=eq.open&id=eq.'+m.party_id+'&limit=1'))[0];
        if(p){
          const members=await db('party_members?select=user_id,joined_at&party_id=eq.'+p.id+'&order=joined_at.asc');
          const mp=await profiles(members.map(x=>x.user_id));
          party={id:p.id,leader_id:p.leader_id,members:members.map(x=>online(mp.get(x.user_id)||{})).filter(x=>x.user_id)};
          break;
        }
      }
      let search=[];
      if(q.length>=2){
        const params=new URLSearchParams({select:'user_id,display_name,player_tag,game_id,level,last_seen_at',user_id:'neq.'+uid,or:'(display_name.ilike.*'+q+'*,game_id.ilike.*'+q+'*,player_tag.ilike.*'+q+'*)',limit:'12',order:'display_name.asc'});
        search=(await db('player_profiles?'+params.toString())).map(online);
        const hidden=new Set([...friendIds,...blockRows.map(x=>x.blocked_id)]);
        search=search.filter(x=>!hidden.has(x.user_id));
      }
      return res.json({friends,incoming,outgoing,invites,blocked,party,search});
    }
    const b=req.body||{},action=String(b.action||''),target=String(b.target_id||'');
    if(req.method==='DELETE'){
      if(action!=='remove_friend'||!target||target===uid)return res.status(400).json({error:'Invalid player.'});
      const [lo,hi]=pair(uid,target);
      await db('player_friends?user_low=eq.'+lo+'&user_high=eq.'+hi,{method:'DELETE'});
      return res.json({ok:true});
    }
    if(action==='unblock'){
      await db('player_blocks?blocker_id=eq.'+uid+'&blocked_id=eq.'+enc(target),{method:'DELETE'});
      return res.json({ok:true});
    }
    if(action==='request'){
      if(!target||target===uid)return res.status(400).json({error:'Choose another player.'});
      if(!(await profile(target)))return res.status(404).json({error:'Player profile not found.'});
      const [blocks,friend]=await Promise.all([
        db('player_blocks?select=blocker_id&or=(and(blocker_id.eq.'+uid+',blocked_id.eq.'+target+'),and(blocker_id.eq.'+target+',blocked_id.eq.'+uid+'))'),
        db('player_friends?select=user_low&user_low=eq.'+pair(uid,target)[0]+'&user_high=eq.'+pair(uid,target)[1])
      ]);
      if(blocks.length)return res.status(403).json({error:'This player is unavailable.'});
      if(friend.length)return res.status(409).json({error:'You are already friends.'});
      const reverse=await db('friend_requests?select=id&sender_id=eq.'+target+'&recipient_id=eq.'+uid+'&status=eq.pending');
      if(reverse.length)return res.status(409).json({error:'This player already sent you a request. Accept it below.'});
      await db('friend_requests?on_conflict=sender_id,recipient_id',{method:'POST',prefer:'resolution=merge-duplicates,return=minimal',body:{sender_id:uid,recipient_id:target,status:'pending',created_at:new Date().toISOString()}});
      return res.json({ok:true});
    }
    if(action==='accept'||action==='decline'){
      const rid=Number(b.request_id),sender=String(b.sender_id||'');
      const filter=Number.isInteger(rid)&&rid>0?'id=eq.'+rid:'sender_id=eq.'+enc(sender);
      const changed=await db('friend_requests?'+filter+'&recipient_id=eq.'+uid+'&status=eq.pending',{method:'PATCH',prefer:'return=representation',body:{status:action==='accept'?'accepted':'declined'}});
      if(!changed.length)return res.status(404).json({error:'Request not found or already handled.'});
      if(action==='accept'){
        const [lo,hi]=pair(uid,changed[0].sender_id);
        await db('player_friends?on_conflict=user_low,user_high',{method:'POST',prefer:'resolution=merge-duplicates,return=minimal',body:{user_low:lo,user_high:hi}});
      }
      return res.json({ok:true});
    }
    if(action==='invite'){
      if(!target||target===uid)return res.status(400).json({error:'Choose another player.'});
      const [lo,hi]=pair(uid,target);
      const f=await db('player_friends?select=user_low&user_low=eq.'+lo+'&user_high=eq.'+hi);
      if(!f.length)return res.status(403).json({error:'Add this player as a friend first.'});
      const mine=await db('party_members?select=party_id&user_id=eq.'+uid);
      let party=null;
      for(const m of mine){party=(await db('parties?select=id,leader_id&status=eq.open&id=eq.'+m.party_id+'&limit=1'))[0];if(party)break;}
      let partyId;
      if(party){if(party.leader_id!==uid)return res.status(403).json({error:'Only the party leader can send invites.'});partyId=party.id;}
      else{
        const made=await db('parties',{method:'POST',prefer:'return=representation',body:{leader_id:uid,status:'open'}});
        partyId=made[0].id;
        await db('party_members?on_conflict=party_id,user_id',{method:'POST',prefer:'resolution=merge-duplicates,return=minimal',body:{party_id:partyId,user_id:uid}});
      }
      const members=await db('party_members?select=user_id&party_id=eq.'+partyId);
      if(members.length>=5)return res.status(409).json({error:'Party is full (5/5).'});
      if(members.some(x=>x.user_id===target))return res.status(409).json({error:'Player is already in your party.'});
      const pending=await db('party_invites?select=id&party_id=eq.'+partyId+'&recipient_id=eq.'+target+'&status=eq.pending');
      if(pending.length)return res.status(409).json({error:'Party invite already sent.'});
      await db('party_invites',{method:'POST',prefer:'return=minimal',body:{sender_id:uid,recipient_id:target,status:'pending',party_id:partyId}});
      return res.json({ok:true,party_id:partyId});
    }
    if(action==='block'){
      if(!target||target===uid)return res.status(400).json({error:'Invalid player.'});
      await db('player_blocks?on_conflict=blocker_id,blocked_id',{method:'POST',prefer:'resolution=merge-duplicates,return=minimal',body:{blocker_id:uid,blocked_id:target}});
      const [lo,hi]=pair(uid,target);
      await Promise.all([
        db('player_friends?user_low=eq.'+lo+'&user_high=eq.'+hi,{method:'DELETE'}),
        db('friend_requests?or=(and(sender_id.eq.'+uid+',recipient_id.eq.'+target+'),and(sender_id.eq.'+target+',recipient_id.eq.'+uid+'))',{method:'PATCH',body:{status:'blocked'}}),
        db('party_invites?or=(and(sender_id.eq.'+uid+',recipient_id.eq.'+target+'),and(sender_id.eq.'+target+',recipient_id.eq.'+uid+'))&status=eq.pending',{method:'PATCH',body:{status:'cancelled'}})
      ]);
      return res.json({ok:true});
    }
    if(action==='accept_invite'||action==='decline_invite'){
      const iid=Number(b.invite_id);
      if(!Number.isInteger(iid)||iid<1)return res.status(400).json({error:'Invalid invite.'});
      const inv=(await db('party_invites?select=id,sender_id,party_id&id=eq.'+iid+'&recipient_id=eq.'+uid+'&status=eq.pending'))[0];
      if(!inv)return res.status(404).json({error:'Invite not found.'});
      if(action==='decline_invite'){
        await db('party_invites?id=eq.'+iid,{method:'PATCH',body:{status:'declined'}});
        return res.json({ok:true});
      }
      const party=(await db('parties?select=id&id=eq.'+inv.party_id+'&status=eq.open'))[0];
      if(!party)return res.status(410).json({error:'Party is no longer active.'});
      const members=await db('party_members?select=user_id&party_id=eq.'+inv.party_id);
      if(members.length>=5)return res.status(409).json({error:'Party is full.'});
      await db('party_members?on_conflict=party_id,user_id',{method:'POST',prefer:'resolution=merge-duplicates,return=minimal',body:{party_id:inv.party_id,user_id:uid}});
      await db('party_invites?id=eq.'+iid,{method:'PATCH',body:{status:'accepted'}});
      return res.json({ok:true});
    }
    if(action==='leave_party'){
      const mine=await db('party_members?select=party_id&user_id=eq.'+uid);
      let party=null;
      for(const m of mine){party=(await db('parties?select=id,leader_id&status=eq.open&id=eq.'+m.party_id+'&limit=1'))[0];if(party)break;}
      if(!party)return res.json({ok:true});
      if(party.leader_id===uid){
        await db('parties?id=eq.'+party.id,{method:'PATCH',body:{status:'closed'}});
        await db('party_members?party_id=eq.'+party.id,{method:'DELETE'});
        await db('party_invites?party_id=eq.'+party.id+'&status=eq.pending',{method:'PATCH',body:{status:'cancelled'}});
      } else await db('party_members?party_id=eq.'+party.id+'&user_id=eq.'+uid,{method:'DELETE'});
      return res.json({ok:true});
    }
    return res.status(400).json({error:'Unsupported action.'});
  }catch(e){return fail(res,e);}
}