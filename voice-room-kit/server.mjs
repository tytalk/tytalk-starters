import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadDotEnv(path.join(__dirname, '.env'));

// Load published @tytalk/server-sdk, with workspace fallback for monorepo testing
const serverSdk = await import('@tytalk/server-sdk').catch(
  () => import('../../sdk/server-node/index.js'),
);
const { TytalkServerClient, verifyWebhookSignature } = serverSdk;

const PORT = Number(process.env.PORT || 3001);
const API_URL = (process.env.TYTALK_API_URL || 'https://api.tytalk.cc').replace(/\/$/, '');
const APP_ID = process.env.TYTALK_APP_ID || '';
const APP_SECRET = process.env.TYTALK_APP_SECRET || '';
const WEBHOOK_SECRET = process.env.TYTALK_WEBHOOK_SECRET || '';

const hasCredentials =
  APP_ID && APP_SECRET && !APP_ID.includes('replace_me') && !APP_SECRET.includes('replace_me');

const tytalk = hasCredentials
  ? new TytalkServerClient({ baseUrl: API_URL, appId: APP_ID, appSecret: APP_SECRET })
  : null;

// In-memory room metadata cache (replace with Redis/DB in production)
const rooms = new Map();
const webhookEvents = [];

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
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function readJSON(req) {
  const raw = (await readBody(req)).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function requireClient(res) {
  if (tytalk) return true;
  sendJSON(res, 503, {
    error: 'Missing TYTALK_APP_ID / TYTALK_APP_SECRET in .env. Get free keys at https://console.tytalk.cc/',
  });
  return false;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function serveStatic(res, filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) return false;
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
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

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const p = url.pathname;

      if (req.method === 'GET' && p === '/api/health') {
        return sendJSON(res, 200, {
          ok: true,
          starter: 'voice-room-kit',
          configured: Boolean(tytalk),
          api_url: API_URL,
          recent_webhooks: webhookEvents.slice(0, 10),
        });
      }

      if (req.method === 'GET' && p === '/vendor/tytalk-sdk.js') {
        const sdkPath = resolveBrowserSdkFile();
        if (sdkPath && serveStatic(res, sdkPath)) return;
        res.writeHead(302, { Location: `${API_URL}/sdk/tytalk-sdk.js` });
        return res.end();
      }

      // Join or create a voice_pool room with server-authoritative grant_required mic control
      if (req.method === 'POST' && p === '/api/join') {
        if (!requireClient(res)) return;
        const body = await readJSON(req);
        const roomName = String(body.roomName || 'werewolf-lobby-1').trim().slice(0, 48);
        const uid = String(body.uid || `player-${Math.random().toString(36).slice(2, 6)}`).trim().slice(0, 32);
        const role = ['moderator', 'speaker', 'listener'].includes(body.role) ? body.role : 'listener';
        const seatPolicy = body.publishPolicy === 'open' ? 'open' : 'grant_required';

        const room = await tytalk.createRoom({
          roomName,
          profile: 'voice_pool',
          slotCount: 8,
          getOrCreate: true,
          publishPolicy: seatPolicy,
        });

        rooms.set(room.id, { roomName, phase: 'day', updatedAt: Date.now() });

        // Moderators & initial speakers automatically receive mic + stereo music publish grant
        if (seatPolicy === 'grant_required' && (role === 'moderator' || role === 'speaker')) {
          await tytalk.allowSpeaker(room.id, { uid, sources: ['mic', 'music'], ttlSec: 3600 });
        }

        const tok = await tytalk.mintToken(room.id, {
          uid,
          role,
          ttlSec: 3600,
          displayName: body.displayName || uid,
        });

        return sendJSON(res, 200, {
          apiUrl: API_URL,
          room,
          uid,
          role,
          roomToken: tok.room_token,
          iceServers: tok.ice_servers,
        });
      }

      // Host approves a listener to speak (mic + optional stereo BGM)
      if (req.method === 'POST' && p === '/api/speakers/allow') {
        if (!requireClient(res)) return;
        const { roomId, uid, allowMusic } = await readJSON(req);
        const sources = allowMusic ? ['mic', 'music'] : ['mic'];
        const out = await tytalk.allowSpeaker(roomId, { uid, sources, ttlSec: 3600 });
        return sendJSON(res, 200, out);
      }

      // Host revokes a speaker's mic immediately
      if (req.method === 'POST' && p === '/api/speakers/revoke') {
        if (!requireClient(res)) return;
        const { roomId, uid, reason } = await readJSON(req);
        const out = await tytalk.revokeSpeaker(roomId, { uid, reason: reason || 'host_revoked' });
        return sendJSON(res, 200, out);
      }

      // Werewolf Day/Night Phase atomic batch switch via syncSpeakers()
      if (req.method === 'POST' && p === '/api/phase') {
        if (!requireClient(res)) return;
        const { roomId, phase, allowedUids } = await readJSON(req);
        const speakers = (Array.isArray(allowedUids) ? allowedUids : [])
          .map((u) => String(u).trim())
          .filter(Boolean)
          .map((uid) => ({ uid, sources: ['mic', 'music'], ttlSec: 3600 }));
        const out = await tytalk.syncSpeakers(roomId, {
          speakers,
          reason: `phase_${phase || 'switch'}`,
        });
        const meta = rooms.get(roomId) || {};
        rooms.set(roomId, { ...meta, phase: phase || 'custom', updatedAt: Date.now() });
        return sendJSON(res, 200, { phase: phase || 'custom', ...out });
      }

      // List current authorized speakers
      if (req.method === 'GET' && p === '/api/speakers') {
        if (!requireClient(res)) return;
        const roomId = url.searchParams.get('roomId') || '';
        const out = await tytalk.listSpeakers(roomId);
        return sendJSON(res, 200, out);
      }

      // Kick disruptive user
      if (req.method === 'POST' && p === '/api/kick') {
        if (!requireClient(res)) return;
        const { roomId, uid, reason } = await readJSON(req);
        const out = await tytalk.kickUser(roomId, { uid, reason: reason || 'kicked_by_host' });
        return sendJSON(res, 200, out);
      }

      // HMAC-SHA256 Webhook Receiver (configure in TyTalk Console -> Project -> Webhook)
      if (req.method === 'POST' && p === '/api/webhook') {
        const raw = await readBody(req);
        const sig = String(req.headers['x-tytalk-signature'] || '');
        if (WEBHOOK_SECRET) {
          const valid = verifyWebhookSignature(WEBHOOK_SECRET, sig, raw);
          if (!valid) return sendJSON(res, 401, { error: 'invalid webhook signature' });
        }
        const payload = JSON.parse(raw.toString('utf8') || '{}');
        webhookEvents.unshift({ receivedAt: new Date().toISOString(), event: payload.event || 'unknown', payload });
        if (webhookEvents.length > 50) webhookEvents.length = 50;
        return sendJSON(res, 200, { ok: true });
      }

      // Static frontend files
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
    console.log(`\n🎙️  TyTalk Voice Room & Werewolf Kit running at http://localhost:${PORT}`);
    console.log(`    API Target : ${API_URL}`);
    console.log(`    Credentials: ${hasCredentials ? 'Configured (' + APP_ID + ')' : 'NOT SET — copy .env.example to .env'}\n`);
  });
}
