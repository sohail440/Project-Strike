(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const state = $('#roomState');
  const details = $('#roomDetails');
  if (!state || !details) return;

  let busy = false;
  let poll = null;
  const say = (s) => { state.textContent = s; };

  function render(room) {
    if (!room) {
      say('NOT IN A ROOM');
      details.innerHTML = '<p class="muted">No active room. Create one or join with a code.</p>';
      return;
    }
    say(room.status === 'starting' ? 'MATCH START SIGNAL SENT' : 'ROOM ' + room.room_code);
    details.innerHTML =
      '<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">' +
      '<b style="font-size:24px;letter-spacing:4px">' + esc(room.room_code) + '</b>' +
      '<span class="muted">' + esc(room.mode) + ' · ' + Number(room.team_size) + 'v' + Number(room.team_size) + '</span>' +
      '<button id="roomCopyFix" class="ghost-btn" type="button">COPY CODE</button></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">' +
      (room.players || []).map(p => '<span style="padding:8px 12px;background:#18242b;border:1px solid #40515a">' +
        (p.user_id === window.strikeCurrentUserId ? 'YOU' : esc(String(p.user_id).slice(0,8))) +
        ' · ' + esc(p.team) + ' · ' + (p.ready ? 'READY' : 'NOT READY') + '</span>').join('') +
      '</div><div style="display:flex;gap:10px;flex-wrap:wrap">' +
      '<button id="roomReadyFix" class="secondary-btn" type="button">TOGGLE READY</button>' +
      '<button id="roomStartFix" class="primary-btn" type="button" ' +
      (room.host_id !== window.strikeCurrentUserId ? 'disabled' : '') + '>START ROOM</button>' +
      '<button id="roomLeaveFix" class="ghost-btn" type="button">LEAVE ROOM</button></div>';

    $('#roomCopyFix').onclick = async () => {
      try { await navigator.clipboard.writeText(room.room_code); say('ROOM CODE COPIED'); }
      catch (_) { say('COPY FAILED — CODE: ' + room.room_code); }
    };
    $('#roomReadyFix').onclick = () => run('ready', {
      room_id: room.id,
      ready: !(room.players || []).find(p => p.user_id === window.strikeCurrentUserId)?.ready
    });
    $('#roomStartFix').onclick = () => run('start', { room_id: room.id });
    $('#roomLeaveFix').onclick = () => run('leave', { room_id: room.id });
  }

  async function request(action, extra) {
    if (typeof window.strikeApi !== 'function') {
      throw new Error('Game API client did not load. Check /supabase-client.js and reload.');
    }
    const options = action === 'refresh'
      ? {}
      : { method: 'POST', body: JSON.stringify({ action, ...(extra || {}) }) };
    const response = await window.strikeApi('/api/rooms', options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || ('Server returned HTTP ' + response.status));
    return data;
  }

  async function run(action, extra) {
    if (busy) return;
    busy = true;
    say(action === 'create' ? 'CREATING ROOM…' :
         action === 'join' ? 'JOINING ROOM…' :
         action === 'refresh' ? 'CHECKING ROOM…' :
         action === 'ready' ? 'UPDATING READY…' :
         action === 'start' ? 'STARTING ROOM…' : 'LEAVING ROOM…');
    details.innerHTML = '<p class="muted">Please wait…</p>';
    try {
      const data = await request(action, extra);
      if (action === 'start' && !data.room) {
        say('MATCH START SIGNAL SENT');
        details.innerHTML = '<p class="muted">Room start signal sent. Live synchronized combat is not connected yet.</p>';
        return;
      }
      render(data.room || null);
    } catch (error) {
      say('ROOM ERROR');
      details.innerHTML = '<div style="padding:12px;border:1px solid #9d4949;color:#ffaaa0">ERROR: ' +
        esc(error.message || 'Unknown error') + '</div><p class="muted">Send me this exact error.</p>';
    } finally {
      busy = false;
    }
  }

  // Immediate visible confirmation that this script is running.
  say('ROOM CONTROLS READY');
  details.innerHTML = '<p class="muted">Room controls loaded. Choose CREATE CO-OP or CREATE CUSTOM ROOM.</p>';

  document.addEventListener('pointerdown', (event) => {
    const button = event.target.closest && event.target.closest('#createCoop,#createCustom,#joinRoom,#refreshRoom');
    if (button) say('BUTTON PRESSED — CONNECTING…');
  }, true);

  document.addEventListener('click', (event) => {
    const button = event.target.closest && event.target.closest('#createCoop,#createCustom,#joinRoom,#refreshRoom');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (button.id === 'createCoop') run('create', { mode: 'COOP' });
    else if (button.id === 'createCustom') run('create', { mode: 'CUSTOM', team_size: Number($('#customSize')?.value || 1) });
    else if (button.id === 'joinRoom') run('join', { room_code: $('#roomCodeInput')?.value || '' });
    else run('refresh');
  }, true);

  document.addEventListener('click', (event) => {
    if (event.target.closest && event.target.closest('[data-tab="custom"]')) {
      say('ROOM CONTROLS READY');
      if (poll) clearInterval(poll);
      run('refresh');
      poll = setInterval(() => {
        if (!document.hidden && $('#panel-custom')?.classList.contains('active') && !busy) run('refresh');
      }, 8000);
    }
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && $('#panel-custom')?.classList.contains('active') && !busy) run('refresh');
  });
})();