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

const PORT = Number(process.env.PORT || 3002);
const API_URL = (process.env.TYTALK_API_URL || 'https://api.tytalk.cc').replace(/\/$/, '');
const APP_ID = process.env.TYTALK_APP_ID || '';
const APP_SECRET = process.env.TYTALK_APP_SECRET || '';

const hasCredentials =
  APP_ID && APP_SECRET && !APP_ID.includes('replace_me') && !APP_SECRET.includes('replace_me');

const tytalk = hasCredentials
  ? new TytalkServerClient({ baseUrl: API_URL, appId: APP_ID, appSecret: APP_SECRET })
  : null;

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

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const p = url.pathname;

      if (req.method === 'GET' && p === '/api/health') {
        return sendJSON(res, 200, {
          ok: true,
          starter: 'meeting-starter',
          configured: Boolean(tytalk),
          api_url: API_URL,
        });
      }

      if (req.method === 'GET' && p === '/vendor/tytalk-sdk.js') {
        const sdkPath = resolveBrowserSdkFile();
        if (sdkPath && serveStatic(res, sdkPath)) return;
        res.writeHead(302, { Location: `${API_URL}/sdk/tytalk-sdk.js` });
        return res.end();
      }

      // Create or join an av_meeting room
      if (req.method === 'POST' && p === '/api/meeting/join') {
        if (!requireClient(res)) return;
        const body = await readJSON(req);
        const roomName = String(body.roomName || 'daily-standup').trim().slice(0, 48);
        const uid = String(body.uid || `member-${Math.random().toString(36).slice(2, 6)}`).trim().slice(0, 32);
        const role = body.role === 'moderator' ? 'moderator' : 'speaker';

        const room = await tytalk.createRoom({
          roomName,
          profile: 'av_meeting',
          slotCount: 8,
          getOrCreate: true,
          publishPolicy: 'open',
        });

        const tok = await tytalk.mintToken(room.id, {
          uid,
          role,
          ttlSec: 7200,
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

      // Cloud Audio Recording (Pro / Enterprise)
      if (req.method === 'POST' && p === '/api/recordings/start') {
        if (!requireClient(res)) return;
        const { roomId } = await readJSON(req);
        const rec = await tytalk.startRecording(roomId);
        return sendJSON(res, 200, rec);
      }

      if (req.method === 'POST' && p === '/api/recordings/stop') {
        if (!requireClient(res)) return;
        const { roomId } = await readJSON(req);
        const rec = await tytalk.stopRecording(roomId);
        return sendJSON(res, 200, rec);
      }

      if (req.method === 'GET' && p === '/api/recordings') {
        if (!requireClient(res)) return;
        const list = await tytalk.listRecordings();
        return sendJSON(res, 200, { recordings: list });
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
    console.log(`\n📹  TyTalk HD Meeting & Screen Share Starter running at http://localhost:${PORT}`);
    console.log(`    API Target : ${API_URL}`);
    console.log(`    Credentials: ${hasCredentials ? 'Configured (' + APP_ID + ')' : 'NOT SET — copy .env.example to .env'}\n`);
  });
}
