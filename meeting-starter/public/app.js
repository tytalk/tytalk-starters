import { TytalkRoom } from '/vendor/tytalk-sdk.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(window.location.search);
$('room-name').value = params.get('room') || `standup-${Math.random().toString(36).slice(2, 6)}`;
$('uid').value = `user-${Math.random().toString(36).slice(2, 6)}`;

let room = null;
let session = null;
let bestRegion = '';
let recordingActive = false;
const remoteVideoEls = new Map(); // slot -> { tile, video, info }

function logMsg(txt) {
  const el = document.createElement('div');
  el.textContent = `[${new Date().toLocaleTimeString()}] ${txt}`;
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

function renderVideoTiles() {
  const spotlight = $('screen-spotlight');
  const grid = $('video-grid');
  spotlight.innerHTML = '';
  grid.innerHTML = '';

  let hasScreen = false;
  const tracks = room?.videoTracks || [];

  for (const [slot, entry] of remoteVideoEls.entries()) {
    const meta = tracks.find((t) => t.slot === slot);
    const isScreen = meta?.source_kind === 'screen' || entry.kind === 'screen';
    const label = `${meta?.uid || entry.uid || 'Slot ' + slot}${isScreen ? ' · 1080p Screen' : ''}`;

    if (isScreen) {
      hasScreen = true;
      spotlight.appendChild(entry.video);
      const badge = document.createElement('div');
      badge.className = 'tile-lbl';
      badge.textContent = label;
      spotlight.appendChild(badge);
    } else {
      const tile = document.createElement('div');
      tile.className = 'tile';
      tile.appendChild(entry.video);
      const badge = document.createElement('div');
      badge.className = 'tile-lbl';
      badge.textContent = label;
      tile.appendChild(badge);
      grid.appendChild(tile);
    }
  }

  // Also show voice-only participants as clean avatar tiles
  const videoUids = new Set(tracks.map((t) => t.uid));
  for (const g of room?.grants || []) {
    if (videoUids.has(g.uid)) continue;
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.innerHTML = `<div style="text-align:center"><div style="font-size:28px">🎙️</div><div style="margin-top:6px;font-weight:600">${g.uid}</div></div>`;
    grid.appendChild(tile);
  }

  spotlight.classList.toggle('hidden', !hasScreen);
}

async function probeRegions(apiUrl) {
  try {
    const res = await fetch(`${apiUrl}/api/v1/regions`);
    const data = await res.json();
    const list = (data.regions || []).filter((r) => r.probe_url).map((r) => ({ code: r.code, endpoint: r.probe_url }));
    if (!list.length) return;
    const best = await TytalkRoom.probeBestRegion(list, { timeoutMs: 2500 });
    bestRegion = best.region || '';
    $('probe-note').textContent = best.region
      ? `Optimal edge probed: ${best.region} (${best.rttMs ?? '—'} ms RTT)`
      : 'Edge routing: auto';
  } catch {
    $('probe-note').textContent = 'Edge routing: automatic nearest region';
  }
}

$('join-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const roomName = $('room-name').value.trim();
    const uid = $('uid').value.trim();
    session = await api('/api/meeting/join', 'POST', { roomName, uid, role: 'moderator' });

    room = new TytalkRoom({
      baseUrl: session.apiUrl,
      roomToken: session.roomToken,
      uid: session.uid,
      slotCount: session.room.slot_count || 8,
      preferredRegion: bestRegion || undefined,
      iceServers: session.iceServers,
    });

    room.addEventListener('joined', async (ev) => {
      $('net-pill').classList.add('live');
      $('net-pill').textContent = `Live · ${ev.detail.region || ev.detail.nodeId}`;
      logMsg(`Joined ${roomName} via ${ev.detail.nodeId}`);
      await room.subscribeVideo().catch((err) => logMsg(`Video sub note: ${err.message}`));
      renderVideoTiles();
    });

    room.addEventListener('slots', renderVideoTiles);
    room.addEventListener('videoTracks', () => {
      const pref = $('layer-pref').value;
      for (const tr of room.videoTracks) {
        if (tr.source_kind === 'camera' && pref !== 'auto') {
          room.setVideoLayer(tr.uid, pref);
        }
      }
      renderVideoTiles();
    });

    room.addEventListener('videoTrack', (ev) => {
      const { slot, stream, track } = ev.detail;
      if (!stream) {
        remoteVideoEls.delete(slot);
        renderVideoTiles();
        return;
      }
      const video = document.createElement('video');
      video.autoplay = true;
      video.playsInline = true;
      video.muted = true;
      video.srcObject = stream;
      track.onended = () => {
        remoteVideoEls.delete(slot);
        renderVideoTiles();
      };
      remoteVideoEls.set(slot, { video, kind: 'camera' });
      renderVideoTiles();
    });

    room.addEventListener('cameraChange', (ev) => {
      $('btn-cam').textContent = ev.detail.active ? '⏹ Stop Camera' : '📷 Camera';
      if (ev.detail.active && ev.detail.stream) {
        const video = document.createElement('video');
        video.autoplay = true;
        video.playsInline = true;
        video.muted = true;
        video.srcObject = ev.detail.stream;
        remoteVideoEls.set('local-cam', { video, uid: `${session.uid} (You)`, kind: 'camera' });
      } else {
        remoteVideoEls.delete('local-cam');
      }
      renderVideoTiles();
    });

    room.addEventListener('screenChange', (ev) => {
      $('btn-screen').textContent = ev.detail.active ? '⏹ Stop Share' : '🖥️ Share 1080p Screen';
      if (ev.detail.active && ev.detail.stream) {
        const video = document.createElement('video');
        video.autoplay = true;
        video.playsInline = true;
        video.muted = true;
        video.srcObject = ev.detail.stream;
        remoteVideoEls.set('local-screen', { video, uid: `${session.uid} (You)`, kind: 'screen' });
      } else {
        remoteVideoEls.delete('local-screen');
      }
      renderVideoTiles();
    });

    room.addEventListener('speakingChange', (ev) => {
      $('btn-mic').textContent = ev.detail.speaking ? '⏹ Leave Audio' : '🎙️ Join Audio';
      $('btn-mute').disabled = !ev.detail.speaking;
    });

    room.addEventListener('stats', (ev) => {
      const s = ev.detail;
      const rtt = s.listenRttMs != null ? `${Math.round(s.listenRttMs)}ms` : '—';
      $('net-pill').textContent = `Live · RTT ${rtt} · Loss ${s.packetsLost}`;
    });

    room.addEventListener('chat', (ev) => logMsg(`${ev.detail.message.uid}: ${ev.detail.message.text}`));
    room.addEventListener('error', (ev) => logMsg(`⚠️ ${ev.detail.message}`));

    await room.unlockAudio();
    await room.join();
    await room.startSpeaking().catch((err) => logMsg(`Mic note: ${err.message}`));

    $('lobby-card').classList.add('hidden');
    $('meeting-view').classList.remove('hidden');
    $('btn-copy-invite').classList.remove('hidden');
  } catch (err) {
    alert(err.message);
  }
};

$('btn-mic').onclick = async () => {
  if (!room) return;
  if (room.speaking) await room.stopSpeaking();
  else await room.startSpeaking();
};

$('btn-mute').onclick = () => {
  if (!room || !room.speaking) return;
  room.setMuted(!room.micMuted);
  $('btn-mute').textContent = room.micMuted ? '🔊 Unmute' : '🔇 Mute';
};

$('btn-cam').onclick = async () => {
  if (!room) return;
  if (room.cameraActive) await room.stopCamera();
  else await room.startCamera({ simulcast: true });
};

$('btn-screen').onclick = async () => {
  if (!room) return;
  if (room.screenActive) await room.stopScreenShare();
  else await room.startScreenShare({ mode: 'document' });
};

$('btn-rec').onclick = async () => {
  if (!session) return;
  try {
    if (!recordingActive) {
      await api('/api/recordings/start', 'POST', { roomId: session.room.id });
      recordingActive = true;
      $('btn-rec').textContent = '⏹ Stop Record';
      logMsg('⏺ Cloud audio recording started');
    } else {
      await api('/api/recordings/stop', 'POST', { roomId: session.room.id });
      recordingActive = false;
      $('btn-rec').textContent = '⏺ Cloud Record';
      logMsg('⏹ Cloud audio recording archived (view in TyTalk Console)');
    }
  } catch (err) {
    logMsg(`Recording note (requires Pro/Enterprise plan): ${err.message}`);
  }
};

$('btn-copy-invite').onclick = async () => {
  const link = `${window.location.origin}/?room=${encodeURIComponent($('room-name').value.trim())}`;
  await navigator.clipboard.writeText(link).catch(() => {});
  logMsg(`🔗 Invite URL copied: ${link}`);
};

$('chat-form').onsubmit = async (e) => {
  e.preventDefault();
  const txt = $('chat-input').value.trim();
  if (!txt || !room) return;
  await room.sendChat(txt);
  $('chat-input').value = '';
};

$('btn-leave').onclick = async () => {
  if (room) await room.leave().catch(() => {});
  remoteVideoEls.clear();
  room = null;
  session = null;
  recordingActive = false;
  $('meeting-view').classList.add('hidden');
  $('lobby-card').classList.remove('hidden');
  $('btn-copy-invite').classList.add('hidden');
  $('net-pill').classList.remove('live');
  $('net-pill').textContent = 'Idle';
};

api('/api/health').then((h) => {
  if (!h.configured) $('cfg-warn').classList.remove('hidden');
  probeRegions(h.api_url);
}).catch(() => {});
