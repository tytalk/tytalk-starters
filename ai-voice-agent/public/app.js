import { TytalkRoom } from '/vendor/tytalk-sdk.js';

const $ = (id) => document.getElementById(id);
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;

let room = null;
let recognizer = null;
let sessionActive = false;
let personas = [];
const history = [];

function addMsg(role, text) {
  const el = document.createElement('div');
  el.className = `msg ${role}`;
  el.textContent = text;
  $('transcript').appendChild(el);
  $('transcript').scrollTop = $('transcript').scrollHeight;
}

function setOrb(mode, label) {
  const orb = $('orb');
  orb.className = 'orb' + (mode ? ` ${mode}` : '');
  $('orb-state').textContent = label;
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

function stopSpeakingTTS() {
  try { window.speechSynthesis?.cancel(); } catch {}
  setOrb(sessionActive ? 'listening' : '', sessionActive ? 'Interrupted — listening for your next turn...' : 'Idle');
}

function speakTTS(text, speechLang) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = speechLang || 'en-US';
  utter.onstart = () => setOrb('speaking', 'AI Agent speaking (click Interrupt to barge-in)...');
  utter.onend = () => setOrb(sessionActive ? 'listening' : '', sessionActive ? 'Listening on TyTalk WebRTC...' : 'Ready');
  window.speechSynthesis.speak(utter);
}

async function handleTurn(userText) {
  const clean = userText.trim();
  if (!clean) return;
  stopSpeakingTTS();
  addMsg('user', clean);
  history.push({ role: 'user', text: clean });
  setOrb('', 'Thinking...');

  const locale = $('persona-sel').value || 'en';
  const persona = personas.find((p) => p.code === locale);
  try {
    const out = await api('/api/agent/reply', 'POST', { text: clean, locale, history });
    addMsg('ai', out.reply);
    history.push({ role: 'assistant', text: out.reply });
    $('telemetry').textContent = `LLM (${out.provider}): ${out.latencyMs}ms`;
    speakTTS(out.reply, persona?.speechLang || 'en-US');
    if (room) room.sendChat(`[AI] ${out.reply}`).catch(() => {});
  } catch (err) {
    addMsg('sys', `Error: ${err.message}`);
    setOrb('', 'Ready');
  }
}

$('btn-start').onclick = async () => {
  try {
    const locale = $('persona-sel').value || 'en';
    const data = await api('/api/session/start', 'POST', { locale });
    sessionActive = true;

    if (data.rtcConnected) {
      room = new TytalkRoom({
        baseUrl: data.apiUrl,
        roomToken: data.roomToken,
        uid: data.uid,
        slotCount: 2,
        iceServers: data.iceServers,
      });
      room.addEventListener('joined', (ev) => {
        $('rtc-pill').classList.add('ok');
        $('rtc-pill').textContent = `WebRTC · ${ev.detail.region || ev.detail.nodeId}`;
        addMsg('sys', `Connected 48kHz Opus stream via ${ev.detail.nodeId}`);
      });
      room.addEventListener('stats', (ev) => {
        if (ev.detail.publishRttMs != null) {
          $('rtc-pill').textContent = `WebRTC · RTT ${Math.round(ev.detail.publishRttMs)}ms`;
        }
      });
      await room.unlockAudio();
      await room.join();
      await room.startSpeaking().catch((err) => addMsg('sys', `Mic note: ${err.message}`));
    } else {
      $('rtc-pill').textContent = 'Local Preview (no RTC keys)';
      addMsg('sys', data.note);
    }

    $('btn-start').classList.add('hidden');
    $('btn-stop').classList.remove('hidden');
    $('btn-barge').classList.remove('hidden');
    if (SpeechRec) $('btn-listen').classList.remove('hidden');
    setOrb('listening', 'Voice session active — speak or type below');
  } catch (err) {
    alert(err.message);
  }
};

$('btn-listen').onclick = () => {
  if (!SpeechRec) return;
  stopSpeakingTTS();
  const locale = $('persona-sel').value || 'en';
  const persona = personas.find((p) => p.code === locale);
  recognizer = new SpeechRec();
  recognizer.lang = persona?.speechLang || 'en-US';
  recognizer.interimResults = false;
  recognizer.onstart = () => setOrb('listening', `Listening (${recognizer.lang})...`);
  recognizer.onresult = (ev) => {
    const transcript = ev.results?.[0]?.[0]?.transcript || '';
    if (transcript) void handleTurn(transcript);
  };
  recognizer.onerror = (ev) => addMsg('sys', `Speech recognition: ${ev.error}`);
  recognizer.start();
};

$('btn-barge').onclick = stopSpeakingTTS;

$('btn-stop').onclick = async () => {
  sessionActive = false;
  stopSpeakingTTS();
  try { recognizer?.stop(); } catch {}
  if (room) await room.leave().catch(() => {});
  room = null;
  $('btn-start').classList.remove('hidden');
  $('btn-stop').classList.add('hidden');
  $('btn-barge').classList.add('hidden');
  $('btn-listen').classList.add('hidden');
  $('rtc-pill').classList.remove('ok');
  $('rtc-pill').textContent = 'RTC Idle';
  setOrb('', 'Session ended');
};

$('prompt-form').onsubmit = async (e) => {
  e.preventDefault();
  const val = $('prompt-input').value.trim();
  if (!val) return;
  $('prompt-input').value = '';
  await handleTurn(val);
};

api('/api/health').then((h) => {
  $('llm-pill').textContent = `LLM: ${h.llm_provider}`;
  $('llm-pill').classList.add('ok');
  personas = h.personas || [];
  const sel = $('persona-sel');
  sel.innerHTML = '';
  for (const p of personas) {
    const opt = document.createElement('option');
    opt.value = p.code;
    opt.textContent = `🌐 ${p.name} (${p.code})`;
    sel.appendChild(opt);
  }
  addMsg('sys', `Ready (${h.rtc_configured ? 'TyTalk WebRTC enabled' : 'Zero-Key Local Preview'}). Click "Start Voice Session" or type a prompt!`);
}).catch(() => {});
