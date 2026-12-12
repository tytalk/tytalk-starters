import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadDotEnv(path.join(__dirname, '.env'));

const serverSdk = await import('@tytalk/server-sdk').catch(
  () => import('../../sdk/server-node/index.js'),
);
const { TytalkServerClient } = serverSdk;

const PORT = Number(process.env.PORT || 3003);
const API_URL = (process.env.TYTALK_API_URL || 'https://api.tytalk.cc').replace(/\/$/, '');
const APP_ID = process.env.TYTALK_APP_ID || '';
const APP_SECRET = process.env.TYTALK_APP_SECRET || '';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const OPENAI_BASE_URL = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

const hasCredentials =
  APP_ID && APP_SECRET && !APP_ID.includes('replace_me') && !APP_SECRET.includes('replace_me');

const tytalk = hasCredentials
  ? new TytalkServerClient({ baseUrl: API_URL, appId: APP_ID, appSecret: APP_SECRET })
  : null;

const PERSONAS = {
  en: {
    name: 'English AI Coach',
    speechLang: 'en-US',
    system: 'You are a concise, friendly real-time voice assistant running on TyTalk Cloud WebRTC. Keep answers under 2 short sentences suitable for speech.',
    demoReply: (txt) => `Got it! You said: "${txt}". TyTalk Cloud is streaming your 48kHz voice with smart silence saving — add OPENAI_API_KEY or GEMINI_API_KEY in .env for live LLM answers.`,
  },
  'zh-CN': {
    name: '中文实时语音助手',
    speechLang: 'zh-CN',
    system: '你是运行在 TyTalk Cloud 低延迟语音网络上的 AI 语音助手。请用自然口语回答，每次回复控制在两句以内。',
    demoReply: (txt) => `收到啦，你刚才说的是：“${txt}”。当前为免 Key 演示模式，在 .env 填入 OPENAI_API_KEY 或 GEMINI_API_KEY 即可接入真实大模型实时对话。`,
  },
  id: {
    name: 'Asisten Suara AI (Indonesia)',
    speechLang: 'id-ID',
    system: 'Anda adalah asisten suara real-time di TyTalk Cloud. Jawab dengan ramah dan singkat (maksimal 2 kalimat) dalam Bahasa Indonesia.',
    demoReply: (txt) => `Baik, saya mendengar: "${txt}". Mode demo aktif — tambahkan OPENAI_API_KEY atau GEMINI_API_KEY di .env untuk jawaban AI penuh.`,
  },
  vi: {
    name: 'Trợ lý Giọng nói AI (Việt Nam)',
    speechLang: 'vi-VN',
    system: 'Bạn là trợ lý giọng nói thời gian thực trên TyTalk Cloud. Trả lời ngắn gọn, tự nhiên tối đa 2 câu bằng tiếng Việt.',
    demoReply: (txt) => `Tôi đã nghe rõ: "${txt}". Đây là chế độ demo không cần API key — hãy thêm OPENAI_API_KEY hoặc GEMINI_API_KEY vào .env để kích hoạt LLM.`,
  },
  ru: {
    name: 'Голосовой ИИ-ассистент (СНГ)',
    speechLang: 'ru-RU',
    system: 'Ты голосовой ИИ-помощник на базе TyTalk Cloud WebRTC. Отвечай кратко и естественно, максимум 2 предложения на русском языке.',
    demoReply: (txt) => `Принято! Вы сказали: «${txt}». Сейчас активен демо-режим — укажите OPENAI_API_KEY или GEMINI_API_KEY в .env для подключения живой LLM.`,
  },
  kk: {
    name: 'Қазақша AI дауыстық көмекші',
    speechLang: 'kk-KZ',
    system: 'Сіз TyTalk Cloud платформасындағы нақты уақыттағы AI дауыстық көмекшісіз. Қазақ тілінде қысқа әрі түсінікті (2 сөйлемге дейін) жауап беріңіз.',
    demoReply: (txt) => `Түсіндім! Сіз айттыңыз: «${txt}». Толық AI жауаптары үшін .env файлына OPENAI_API_KEY немесе GEMINI_API_KEY қосыңыз.`,
  },
  uz: {
    name: 'Oʻzbekcha AI ovozli yordamchi',
    speechLang: 'uz-UZ',
    system: 'Siz TyTalk Cloud WebRTC tarmogʻida ishlaydigan real vaqtli AI ovozli yordamchisiz. Oʻzbek tilida qisqa va tabiiy (2 jumlagacha) javob bering.',
    demoReply: (txt) => `Tushundim! Siz aytdingiz: "${txt}". Haqiqiy LLM ulash uchun .env fayliga OPENAI_API_KEY yoki GEMINI_API_KEY kiriting.`,
  },
};

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!(k in process.env)) process.env[k] = v;
  }
}

function sendJSON(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

async function readJSON(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

function serveStatic(res, filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) return false;
  res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

function resolveBrowserSdkFile() {
  const candidates = [
    path.join(__dirname, 'node_modules/@tytalk/sdk/tytalk-sdk.js'),
    path.join(__dirname, '../../web/sdk/tytalk-sdk.js'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || '';
}

async function generateAgentReply(text, locale = 'en', history = []) {
  const persona = PERSONAS[locale] || PERSONAS.en;
  const t0 = Date.now();

  if (OPENAI_API_KEY) {
    const messages = [
      { role: 'system', content: persona.system },
      ...history.slice(-6).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.text || '') })),
      { role: 'user', content: text },
    ];
    const r = await fetch(`${OPENAI_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({ model: OPENAI_MODEL, messages, max_tokens: 160, temperature: 0.6 }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || `OpenAI HTTP ${r.status}`);
    return {
      provider: `openai:${OPENAI_MODEL}`,
      reply: j.choices?.[0]?.message?.content?.trim() || '...',
      latencyMs: Date.now() - t0,
    };
  }

  if (GEMINI_API_KEY) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: persona.system }] },
        contents: [{ role: 'user', parts: [{ text }] }],
      }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || `Gemini HTTP ${r.status}`);
    const reply = j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim() || '...';
    return { provider: `gemini:${GEMINI_MODEL}`, reply, latencyMs: Date.now() - t0 };
  }

  return {
    provider: 'demo-zero-key',
    reply: persona.demoReply(text),
    latencyMs: Date.now() - t0,
  };
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const p = url.pathname;

      if (req.method === 'GET' && p === '/api/health') {
        const provider = OPENAI_API_KEY
          ? `openai:${OPENAI_MODEL}`
          : GEMINI_API_KEY
            ? `gemini:${GEMINI_MODEL}`
            : 'demo-zero-key';
        return sendJSON(res, 200, {
          ok: true,
          starter: 'ai-voice-agent',
          rtc_configured: Boolean(tytalk),
          llm_provider: provider,
          personas: Object.entries(PERSONAS).map(([code, v]) => ({ code, name: v.name, speechLang: v.speechLang })),
        });
      }

      if (req.method === 'GET' && p === '/vendor/tytalk-sdk.js') {
        const sdkPath = resolveBrowserSdkFile();
        if (sdkPath && serveStatic(res, sdkPath)) return;
        res.writeHead(302, { Location: `${API_URL}/sdk/tytalk-sdk.js` });
        return res.end();
      }

      // Create an isolated 1-on-1 TyTalk low-latency voice room for the AI agent session
      if (req.method === 'POST' && p === '/api/session/start') {
        const body = await readJSON(req);
        const uid = String(body.uid || `human-${Math.random().toString(36).slice(2, 6)}`).trim().slice(0, 32);
        const locale = PERSONAS[body.locale] ? body.locale : 'en';

        // If TyTalk credentials aren't set yet, allow pure local AI voice preview so devs can still test immediately
        if (!tytalk) {
          return sendJSON(res, 200, {
            rtcConnected: false,
            uid,
            locale,
            note: 'Running in local AI preview mode (set TYTALK_APP_ID & TYTALK_APP_SECRET in .env to stream over TyTalk Cloud WebRTC).',
          });
        }

        const roomName = `ai-agent-${uid}-${Date.now().toString(36)}`;
        const room = await tytalk.createRoom({
          roomName,
          profile: 'voice_pool',
          slotCount: 2,
          getOrCreate: true,
          publishPolicy: 'open',
          maxDurationSec: 3600,
        });

        const tok = await tytalk.mintToken(room.id, {
          uid,
          role: 'speaker',
          ttlSec: 3600,
          displayName: uid,
        });

        return sendJSON(res, 200, {
          rtcConnected: true,
          apiUrl: API_URL,
          room,
          uid,
          locale,
          roomToken: tok.room_token,
          iceServers: tok.ice_servers,
        });
      }

      // Voice Turn -> Pluggable LLM (OpenAI / Gemini / Zero-Key Demo)
      if (req.method === 'POST' && p === '/api/agent/reply') {
        const { text, locale, history } = await readJSON(req);
        const cleanText = String(text || '').trim();
        if (!cleanText) return sendJSON(res, 400, { error: 'text is required' });
        const result = await generateAgentReply(cleanText, locale, Array.isArray(history) ? history : []);
        return sendJSON(res, 200, result);
      }

      const safeRel = path.normalize(p === '/' ? 'index.html' : p.replace(/^\/+/, ''));
      if (!safeRel.startsWith('..')) {
        const full = path.join(__dirname, 'public', safeRel);
        if (serveStatic(res, full)) return;
      }
      sendJSON(res, 404, { error: 'not found' });
    } catch (err) {
      sendJSON(res, err.status || 500, { error: err.message || 'internal error' });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const srv = createServer();
  srv.listen(PORT, () => {
    console.log(`\n🤖  TyTalk Real-Time AI Voice Agent Starter running at http://localhost:${PORT}`);
    console.log(`    TyTalk RTC : ${hasCredentials ? 'Configured (' + APP_ID + ')' : 'Preview mode — add keys in .env for WebRTC'}`);
    console.log(`    LLM Engine : ${OPENAI_API_KEY ? 'OpenAI (' + OPENAI_MODEL + ')' : GEMINI_API_KEY ? 'Gemini (' + GEMINI_MODEL + ')' : 'Zero-Key Multilingual Demo'}\n`);
  });
}
