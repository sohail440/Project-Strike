import { db, events } from 'hatchable';
export const access = 'user';
export const methods = ['GET','POST','DELETE'];
const pair=(a,b)=>a<b?[a,b]:[b,a];
const notify=async(uid,type,data={})=>{try{await events.publish('user:'+uid,'social_update',{type,...data})}catch{}};
const presence="CASE WHEN p.last_seen_at > now() - interval '2 minutes' THEN true ELSE false END AS is_online";
export default async function(req,res){
 const uid=req.user.id;
 const status=await db.query('SELECT is_banned FROM player_profiles WHERE user_id=$1',[uid]);
 if(status.rowCount&&status.rows[0].is_banned)return res.status(403).json({error:'Account suspended.'});
 if(req.method==='GET'){
  const q=String((req.query||{}).q||'').trim().slice(0,32);
  await db.query('UPDATE player_profiles SET last_seen_at=now() WHERE user_id=$1',[uid]);
  const friends=await db.query('SELECT p.user_id,p.display_name,p.player_tag,p.game_id,p.level,'+presence+' FROM player_friends f JOIN player_profiles p ON p.user_id=CASE WHEN f.user_low=$1 THEN f.user_high ELSE f.user_low END WHERE f.user_low=$1 OR f.user_high=$1 ORDER BY p.display_name',[uid]);
  const incoming=await db.query("SELECT r.id,r.sender_id,r.created_at,p.display_name,p.player_tag,p.game_id,p.level,"+presence+" FROM friend_requests r JOIN player_profiles p ON p.user_id=r.sender_id WHERE r.recipient_id=$1 AND r.status='pending' AND NOT EXISTS(SELECT 1 FROM player_blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=r.sender_id) OR (b.blocker_id=r.sender_id AND b.blocked_id=$1)) ORDER BY r.created_at DESC",[uid]);
  const outgoing=await db.query("SELECT r.id,r.created_at,p.display_name,p.player_tag,p.game_id,p.level,"+presence+" FROM friend_requests r JOIN player_profiles p ON p.user_id=r.recipient_id WHERE r.sender_id=$1 AND r.status='pending' ORDER BY r.created_at DESC",[uid]);
  const invites=await db.query("SELECT i.id,i.party_id,i.created_at,p.display_name,p.player_tag,p.game_id,p.level,"+presence+" FROM party_invites i JOIN player_profiles p ON p.user_id=i.sender_id WHERE i.recipient_id=$1 AND i.status='pending' ORDER BY i.created_at DESC",[uid]);
  const blocked=await db.query('SELECT p.user_id,p.display_name,p.player_tag,p.game_id,p.level FROM player_blocks b JOIN player_profiles p ON p.user_id=b.blocked_id WHERE b.blocker_id=$1 ORDER BY p.display_name',[uid]);
  const mine=await db.query("SELECT p.id,p.leader_id FROM parties p JOIN party_members m ON m.party_id=p.id WHERE m.user_id=$1 AND p.status='open' LIMIT 1",[uid]);
  let party=null;
  if(mine.rowCount){const members=await db.query('SELECT p.user_id,p.display_name,p.player_tag,p.game_id,p.level,'+presence+' FROM party_members m JOIN player_profiles p ON p.user_id=m.user_id WHERE m.party_id=$1 ORDER BY m.joined_at',[mine.rows[0].id]);party={id:mine.rows[0].id,leader_id:mine.rows[0].leader_id,members:members.rows};}
  let search=[];
  if(q.length>=2){const s=await db.query("SELECT user_id,display_name,player_tag,game_id,level,"+presence+" FROM player_profiles p WHERE user_id<>$1 AND (display_name ILIKE $2 OR COALESCE(game_id,'') ILIKE $2 OR player_tag ILIKE $2) AND NOT EXISTS(SELECT 1 FROM player_blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$1)) ORDER BY display_name LIMIT 12",[uid,'%'+q+'%']);search=s.rows;}
  return res.json({friends:friends.rows,incoming:incoming.rows,outgoing:outgoing.rows,invites:invites.rows,blocked:blocked.rows,party,search});
 }
 const b=req.body||{},action=String(b.action||'');
 if(req.method==='DELETE'){
  if(action==='remove_friend'&&typeof b.target_id==='string'){const target=b.target_id;if(!target||target===uid)return res.status(400).json({error:'Invalid player'});const [lo,hi]=pair(uid,target);await db.query('DELETE FROM player_friends WHERE user_low=$1 AND user_high=$2',[lo,hi]);await notify(target,'friend_removed');return res.json({ok:true});}
  return res.status(400).json({error:'Unsupported action'});
 }
 if(action==='unblock'){const target=String(b.target_id||'');await db.query('DELETE FROM player_blocks WHERE blocker_id=$1 AND blocked_id=$2',[uid,target]);return res.json({ok:true});}
 if(action==='request'){
  const target=String(b.target_id||'');if(!target||target===uid)return res.status(400).json({error:'Choose another player'});
  const exists=await db.query('SELECT 1 FROM player_profiles WHERE user_id=$1',[target]);if(!exists.rowCount)return res.status(404).json({error:'Player profile not found. Ask them to open the game lobby once.'});
  const blocked=await db.query('SELECT 1 FROM player_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)',[uid,target]);if(blocked.rowCount)return res.status(403).json({error:'This player is unavailable'});
  const [lo,hi]=pair(uid,target);const f=await db.query('SELECT 1 FROM player_friends WHERE user_low=$1 AND user_high=$2',[lo,hi]);if(f.rowCount)return res.status(409).json({error:'You are already friends'});
  const reverse=await db.query("SELECT id FROM friend_requests WHERE sender_id=$1 AND recipient_id=$2 AND status='pending'",[target,uid]);if(reverse.rowCount)return res.status(409).json({error:'This player already sent you a request. Accept it below.'});
  await db.query("INSERT INTO friend_requests(sender_id,recipient_id,status) VALUES($1,$2,'pending') ON CONFLICT(sender_id,recipient_id) DO UPDATE SET status='pending',created_at=now()",[uid,target]);await notify(target,'friend_request');return res.json({ok:true});
 }
 if(action==='accept'||action==='decline'){
  const rid=Number(b.request_id),sender=String(b.sender_id||'');if(!Number.isInteger(rid)&&!sender)return res.status(400).json({error:'Invalid request'});
  const r=Number.isInteger(rid)&&rid>0?await db.query("UPDATE friend_requests SET status=$1 WHERE recipient_id=$2 AND id=$3 AND status='pending' RETURNING sender_id",[action==='accept'?'accepted':'declined',uid,rid]):await db.query("UPDATE friend_requests SET status=$1 WHERE recipient_id=$2 AND sender_id=$3 AND status='pending' RETURNING sender_id",[action==='accept'?'accepted':'declined',uid,sender]);
  if(!r.rowCount)return res.status(404).json({error:'Request not found or already handled'});
  if(action==='accept'){const [lo,hi]=pair(uid,r.rows[0].sender_id);await db.query('INSERT INTO player_friends(user_low,user_high) VALUES($1,$2) ON CONFLICT DO NOTHING',[lo,hi]);await notify(r.rows[0].sender_id,'friend_accepted');}
  return res.json({ok:true});
 }
 if(action==='invite'){
  const target=String(b.target_id||'');if(!target||target===uid)return res.status(400).json({error:'Choose another player'});
  const f=await db.query('SELECT 1 FROM player_friends WHERE user_low=$1 AND user_high=$2',[...pair(uid,target)]);if(!f.rowCount)return res.status(403).json({error:'Add this player as a friend first'});
  const blocked=await db.query('SELECT 1 FROM player_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)',[uid,target]);if(blocked.rowCount)return res.status(403).json({error:'This player is unavailable'});
  const current=await db.query("SELECT p.id,p.leader_id FROM parties p JOIN party_members m ON m.party_id=p.id WHERE m.user_id=$1 AND p.status='open' LIMIT 1",[uid]);
  let partyId;
  if(current.rowCount){if(current.rows[0].leader_id!==uid)return res.status(403).json({error:'Only the party leader can send invites'});partyId=current.rows[0].id;}
  else{const created=await db.query("INSERT INTO parties(leader_id,status) VALUES($1,'open') RETURNING id",[uid]);partyId=created.rows[0].id;await db.query('INSERT INTO party_members(party_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[partyId,uid]);}
  const count=await db.query('SELECT count(*)::int AS n FROM party_members WHERE party_id=$1',[partyId]);if(count.rows[0].n>=5)return res.status(409).json({error:'Party is full (5/5)'});
  const duplicate=await db.query("SELECT 1 FROM party_members WHERE party_id=$1 AND user_id=$2",[partyId,target]);if(duplicate.rowCount)return res.status(409).json({error:'Player is already in your party'});
  const pending=await db.query("SELECT 1 FROM party_invites WHERE party_id=$1 AND recipient_id=$2 AND status='pending'",[partyId,target]);if(pending.rowCount)return res.status(409).json({error:'Party invite already sent'});
  await db.query("INSERT INTO party_invites(sender_id,recipient_id,status,party_id) VALUES($1,$2,'pending',$3)",[uid,target,partyId]);await notify(target,'party_invite');return res.json({ok:true,party_id:partyId});
 }
 if(action==='block'){
  const target=String(b.target_id||'');if(!target||target===uid)return res.status(400).json({error:'Invalid player'});
  await db.query('INSERT INTO player_blocks(blocker_id,blocked_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[uid,target]);const [lo,hi]=pair(uid,target);await db.query('DELETE FROM player_friends WHERE user_low=$1 AND user_high=$2',[lo,hi]);await db.query("UPDATE friend_requests SET status='blocked' WHERE (sender_id=$1 AND recipient_id=$2) OR (sender_id=$2 AND recipient_id=$1)",[uid,target]);await db.query("UPDATE party_invites SET status='cancelled' WHERE ((sender_id=$1 AND recipient_id=$2) OR (sender_id=$2 AND recipient_id=$1)) AND status='pending'",[uid,target]);await notify(target,'friend_removed');return res.json({ok:true});
 }
 if(action==='accept_invite'||action==='decline_invite'){
  const iid=Number(b.invite_id);if(!Number.isInteger(iid)||iid<1)return res.status(400).json({error:'Invalid invite'});
  const inv=await db.query("SELECT sender_id,party_id FROM party_invites WHERE id=$1 AND recipient_id=$2 AND status='pending'",[iid,uid]);if(!inv.rowCount)return res.status(404).json({error:'Invite not found'});
  if(action==='decline_invite'){await db.query("UPDATE party_invites SET status='declined' WHERE id=$1",[iid]);await notify(inv.rows[0].sender_id,'party_invite_declined');return res.json({ok:true});}
  const party=await db.query("SELECT id FROM parties WHERE id=$1 AND status='open'",[inv.rows[0].party_id]);if(!party.rowCount)return res.status(410).json({error:'Party is no longer active'});
  const count=await db.query('SELECT count(*)::int AS n FROM party_members WHERE party_id=$1',[inv.rows[0].party_id]);if(count.rows[0].n>=5)return res.status(409).json({error:'Party is full'});
  await db.query('INSERT INTO party_members(party_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[inv.rows[0].party_id,uid]);await db.query("UPDATE party_invites SET status='accepted' WHERE id=$1",[iid]);await notify(inv.rows[0].sender_id,'party_joined');return res.json({ok:true});
 }
 if(action==='leave_party'){
  const mine=await db.query("SELECT p.id,p.leader_id FROM parties p JOIN party_members m ON m.party_id=p.id WHERE m.user_id=$1 AND p.status='open' LIMIT 1",[uid]);if(!mine.rowCount)return res.json({ok:true});
  const members=await db.query('SELECT user_id FROM party_members WHERE party_id=$1',[mine.rows[0].id]);
  if(mine.rows[0].leader_id===uid){await db.query("UPDATE parties SET status='closed' WHERE id=$1",[mine.rows[0].id]);await db.query('DELETE FROM party_members WHERE party_id=$1',[mine.rows[0].id]);await db.query("UPDATE party_invites SET status='cancelled' WHERE party_id=$1 AND status='pending'",[mine.rows[0].id]);}
  else await db.query('DELETE FROM party_members WHERE party_id=$1 AND user_id=$2',[mine.rows[0].id,uid]);
  for(const m of members.rows)if(m.user_id!==uid)await notify(m.user_id,'party_changed');return res.json({ok:true});
 }
 return res.status(400).json({error:'Unsupported action'});
}