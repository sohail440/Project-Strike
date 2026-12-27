(function(){
 const $=s=>document.querySelector(s);
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const status=s=>{const el=$('#roomState');if(el)el.textContent=s};
 const details=$('#roomDetails');
 async function call(action,extra={}){
  status(action==='create'?'CREATING ROOM…':action==='join'?'JOINING ROOM…':action==='refresh'?'REFRESHING…':'UPDATING…');
  try{
   if(!window.strikeApi)throw Error('Supabase client not loaded. Refresh the page.');
   const r=await window.strikeApi('/api/rooms',action==='refresh'?{}:{method:'POST',body:JSON.stringify({action,...extra})});
   const data=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(data.error||data.message||('Request failed ('+r.status+')'));
   const room=data.room;
   if(!room){if(details)details.innerHTML='<p class="muted">No active room. Create one or join with a code.</p>';status('NOT IN A ROOM');return}
   status(room.status==='starting'?'MATCH START SIGNAL SENT':'ROOM '+room.room_code);
   if(details)details.innerHTML='<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><b style="font-size:24px;letter-spacing:4px">'+esc(room.room_code)+'</b><span class="muted">'+esc(room.mode)+' · '+room.team_size+'v'+room.team_size+'</span><button id="roomCopyFix" class="ghost-btn">COPY CODE</button></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">'+(room.players||[]).map(p=>'<span style="padding:8px 12px;background:#18242b;border:1px solid #40515a">'+(p.user_id===window.strikeCurrentUserId?'YOU':esc(p.user_id.slice(0,8)))+' · '+esc(p.team)+' · '+(p.ready?'READY':'NOT READY')+'</span>').join('')+'</div><div style="display:flex;gap:10px;flex-wrap:wrap"><button id="roomReadyFix" class="secondary-btn">TOGGLE READY</button><button id="roomStartFix" class="primary-btn" '+(room.host_id!==window.strikeCurrentUserId?'disabled':'')+'>START ROOM</button><button id="roomLeaveFix" class="ghost-btn">LEAVE ROOM</button></div>';
   $('#roomCopyFix')?.addEventListener('click',()=>navigator.clipboard?.writeText(room.room_code).then(()=>status('ROOM CODE COPIED')).catch(()=>status('COPY FAILED')));
   $('#roomReadyFix')?.addEventListener('click',()=>call('ready',{room_id:room.id,ready:!(room.players||[]).find(p=>p.user_id===window.strikeCurrentUserId)?.ready}));
   $('#roomStartFix')?.addEventListener('click',()=>call('start',{room_id:room.id}));
   $('#roomLeaveFix')?.addEventListener('click',()=>call('leave',{room_id:room.id}));
  }catch(err){status('ERROR: '+err.message);if(details)details.innerHTML='<p style="color:#ff8e83">ROOM ERROR: '+esc(err.message)+'</p><p class="muted">Send this error message to support.</p>'}
 }
 document.addEventListener('click',e=>{
  const el=e.target.closest('#createCoop,#createCustom,#joinRoom,#refreshRoom');
  if(!el)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(el.id==='createCoop')call('create',{mode:'COOP'});
  else if(el.id==='createCustom')call('create',{mode:'CUSTOM',team_size:Number($('#customSize')?.value||1)});
  else if(el.id==='joinRoom')call('join',{room_code:$('#roomCodeInput')?.value||''});
  else call('refresh');
 },true);
 window.addEventListener('load',()=>call('refresh'));
 setInterval(()=>{if(!document.hidden&&$('#panel-custom')?.classList.contains('active'))call('refresh')},7000);
})();