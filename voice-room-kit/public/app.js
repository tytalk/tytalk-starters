import { TytalkRoom } from '/vendor/tytalk-sdk.js';

const $ = (id) => document.getElementById(id);
$('uid').value = `player-${Math.random().toString(36).slice(2, 6)}`;

let room = null;
let session = null;
let bgmCtx = null;

function logLine(text) {
  const el = document.createElement('div');
  el.textContent = `[${new Date().toLocaleTimeString()}] ${text}`;
  $('chat-log').appendChild(el);
  $('chat-log').scrollTop = $('chat-log').scrollHeight;
}

async function api(path, method = 'GET', body = null) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function renderSeats() {
  const grants = room?.grants || [];
  const wrap = $('seats');
  wrap.innerHTML = '';
  for (let slot = 1; slot <= 8; slot++) {
    const g = grants.find((x) => x.slot === slot);
    const card = document.createElement('div');
    card.className = 'seat' + (g ? ' live' : '');
    const label = g ? g.uid : `Seat #${slot}`;
    const sub = g ? (g.source_kind === 'music' ? '🎵 Stereo BGM' : '🎙️ Live') : 'Empty';
    card.innerHTML = `
      <div class="avatar">${g ? g.uid.slice(0, 2).toUpperCase() : slot}</div>
      <div style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis">${label}</div>
      <div class="muted" style="font-size:12px">${sub}</div>
    `;
    if (g && session?.role === 'moderator' && g.uid !== session.uid) {
      const btn = document.createElement('button');
      btn.textContent = 'Revoke Mic';
      btn.className = 'danger';
      btn.style.cssText = 'margin-top:8px;padding:4px 8px;font-size:11px';
      btn.onclick = async () => {
        await api('/api/speakers/revoke', 'POST', { roomId: session.room.id, uid: g.uid });
        logLine(`Revoked mic from ${g.uid}`);
        await refreshAuthorizedSpeakers();
      };
      card.appendChild(btn);
    }
    wrap.appendChild(card);
  }
}

function renderHands() {
  const hands = room?.hands || [];
  const box = $('hands-list');
  if (!hands.length) {
    box.textContent = 'No raised hands yet.';
    return;
  }
  box.innerHTML = '<strong>Raised Hands:</strong> ';
  for (const h of hands) {
    const btn = document.createElement('button');
    btn.className = 'ok';
    btn.style.cssText = 'margin:2px 6px 2px 0;padding:4px 10px;font-size:12px';
    btn.textContent = `✓ Approve ${h.uid}`;
    btn.onclick = async () => {
      await api('/api/speakers/allow', 'POST', { roomId: session.room.id, uid: h.uid, allowMusic: false });
      await room.approveHand(h.uid).catch(() => {});
      logLine(`Approved ${h.uid} to speak`);
      await refreshAuthorizedSpeakers();
    };
    box.appendChild(btn);
  }
}

async function refreshAuthorizedSpeakers() {
  if (!session || session.role !== 'moderator') return;
  try {
    const data = await api(`/api/speakers?roomId=${encodeURIComponent(session.room.id)}`);
    const names = (data.speakers || []).map((s) => `${s.uid} [${(s.sources || []).join(',')}]`);
    $('grants-list').textContent = `Authorized speakers: ${names.length ? names.join(', ') : '(none)'}`;
  } catch (err) {
    $('grants-list').textContent = `Grants check failed: ${err.message}`;
  }
}

// Synthesize a gentle 48kHz stereo demo chord so anyone can test startMusic() without an MP3 file
function createDemoStereoStream() {
  const ctx = new AudioContext({ sampleRate: 48000 });
  const dest = ctx.createMediaStreamDestination();
  const gain = ctx.createGain();
  gain.gain.value = 0.08;
  gain.connect(dest);
  [261.63, 329.63, 392.0].forEach((freq) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    osc.connect(gain);
    osc.start();
  });
  bgmCtx = ctx;
  return dest.stream;
}

$('join-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    session = await api('/api/join', 'POST', {
      roomName: $('room-name').value.trim(),
      uid: $('uid').value.trim(),
      role: $('role').value,
      publishPolicy: 'grant_required',
    });

    room = new TytalkRoom({
      baseUrl: session.apiUrl,
      roomToken: session.roomToken,
      uid: session.uid,
      slotCount: session.room.slot_count || 8,
      iceServers: session.iceServers,
    });

    room.addEventListener('joined', (ev) => {
      $('status-pill').textContent = `Live · ${ev.detail.region || ev.detail.nodeId}`;
      $('stage-meta').textContent = `Room ID: ${session.room.id} · Role: ${session.role} · Edge: ${ev.detail.nodeId}`;
      renderSeats();
      logLine(`Connected to ${ev.detail.nodeId} (${ev.detail.region || 'auto'})`);
    });
    room.addEventListener('slots', renderSeats);
    room.addEventListener('hands', renderHands);
    room.addEventListener('chat', (ev) => logLine(`${ev.detail.message.uid}: ${ev.detail.message.text}`));
    room.addEventListener('speakingChange', (ev) => {
      $('btn-speak').textContent = ev.detail.speaking ? '⏹ Leave Mic' : '🎙️ Take Mic';
      $('btn-mute').disabled = !ev.detail.speaking;
      renderSeats();
    });
    room.addEventListener('publishGrantRevoked', () => {
      logLine('⚠️ Your mic permission was revoked by the host (e.g., Night Phase)');
    });
    room.addEventListener('handApproved', () => {
      logLine('✅ Host approved your hand! Click "Take Mic" to start speaking.');
    });
    room.addEventListener('error', (ev) => logLine(`⚠️ ${ev.detail.message}`));

    await room.unlockAudio();
    await room.join();
    await room.fetchInteractions().catch(() => {});

    $('stage-title').textContent = session.room.room_name;
    $('join-card').classList.add('hidden');
    $('stage-view').classList.remove('hidden');
    $('host-panel').classList.toggle('hidden', session.role !== 'moderator');
    if (session.role === 'moderator') {
      $('phase-uids').value = session.uid;
      await refreshAuthorizedSpeakers();
    }
  } catch (err) {
    alert(err.message);
  }
};

$('btn-speak').onclick = async () => {
  if (!room) return;
  try {
    if (room.speaking) await room.stopSpeaking();
    else await room.startSpeaking();
  } catch (err) {
    logLine(`Mic blocked (${err.message}) — click "Raise Hand" for Host approval.`);
  }
};

$('btn-mute').onclick = () => {
  if (!room || !room.speaking) return;
  room.setMuted(!room.micMuted);
  $('btn-mute').textContent = room.micMuted ? '🔊 Unmute' : '🔇 Mute';
};

$('btn-hand').onclick = async () => {
  if (!room) return;
  if (room.handRaised) {
    await room.lowerHand();
    $('btn-hand').textContent = '✋ Raise Hand';
  } else {
    await room.raiseHand();
    $('btn-hand').textContent = '👇 Lower Hand';
  }
};

$('btn-bgm').onclick = async () => {
  if (!room) return;
  try {
    if (room.musicActive) {
      await room.stopMusic();
      bgmCtx?.close().catch(() => {});
      bgmCtx = null;
      $('btn-bgm').textContent = '🎵 Stereo BGM';
    } else {
      await room.startMusic({ stream: createDemoStereoStream() });
      $('btn-bgm').textContent = '⏹ Stop BGM';
      logLine('🎵 Broadcasting 48kHz stereo demo chord');
    }
  } catch (err) {
    logLine(`BGM error: ${err.message}`);
  }
};

$('btn-night').onclick = async () => {
  const allowedUids = $('phase-uids').value.split(',').map((s) => s.trim()).filter(Boolean);
  const out = await api('/api/phase', 'POST', { roomId: session.room.id, phase: 'night', allowedUids });
  logLine(`🌙 Night Phase synced: allowed [${allowedUids.join(', ')}], revoked [${(out.revoked_uids || []).join(', ')}]`);
  await refreshAuthorizedSpeakers();
};

$('btn-day').onclick = async () => {
  const allowedUids = Array.from(new Set([session.uid, ...(room?.hands || []).map((h) => h.uid)]));
  const out = await api('/api/phase', 'POST', { roomId: session.room.id, phase: 'day', allowedUids });
  logLine(`☀️ Day Phase synced: allowed [${allowedUids.join(', ')}]`);
  await refreshAuthorizedSpeakers();
};

$('btn-refresh-spk').onclick = refreshAuthorizedSpeakers;

$('chat-form').onsubmit = async (e) => {
  e.preventDefault();
  const txt = $('chat-input').value.trim();
  if (!txt || !room) return;
  await room.sendChat(txt);
  $('chat-input').value = '';
};

$('btn-leave').onclick = async () => {
  bgmCtx?.close().catch(() => {});
  if (room) await room.leave().catch(() => {});
  room = null;
  session = null;
  $('stage-view').classList.add('hidden');
  $('join-card').classList.remove('hidden');
  $('status-pill').textContent = 'Offline';
};

api('/api/health').then((h) => {
  if (!h.configured) $('cfg-warn').classList.remove('hidden');
}).catch(() => {});
