# TyTalk Cloud — 5-Minute Open-Source Starter Kits

Official zero-bloat, production-ready starter kits powered by [`@tytalk/sdk`](https://www.npmjs.com/package/@tytalk/sdk) and [`@tytalk/server-sdk`](https://www.npmjs.com/package/@tytalk/server-sdk).

> **Why TyTalk Cloud?**
> - **50% lower list price than Agora / TRTC**: Pure voice `$0.49` / `¥3.50` per 1,000 min (`1:2:4:9` transparent voice-equivalent pool, **10,000 free min/month**).
> - **Multi-Region Edge Ingest (Multi-S)**: Optimal low-latency coverage across Greater China, Southeast Asia (`id / ms / vi / th / fil`), Central Asia (`ru / kk / uz`), and East Asia (`ja / ko`).
> - **Zero Third-Party Dependencies**: Pure Node.js 18+ server + native browser WebRTC SDK — run any starter in under 5 minutes without a bundler.

---

## Starter Matrix

| Starter | Best For | Key SDK Capabilities Demonstrated | Port |
| :--- | :--- | :--- | :---: |
| **[`voice-room-kit`](./voice-room-kit)** | Social Voice Rooms, **Werewolf / Board Games**, Live Audio Lobbies | `voice_pool`, `publishPolicy: 'grant_required'`, host seat approve/revoke, **Werewolf Day/Night batch `syncSpeakers`**, hand-raise, 48kHz stereo BGM, HMAC Webhook verifier | `3001` |
| **[`meeting-starter`](./meeting-starter)** | Team Conferencing (NebulaLoom / Lark-style), **1vN Online Classes** | `av_meeting`, `TytalkRoom.probeBestRegion`, Simulcast multi-camera grid, **1080p crisp document screen share**, live RTT/loss HUD, Cloud Audio Recording | `3002` |
| **[`ai-voice-agent`](./ai-voice-agent)** | **AI Voice Tutors**, Support Agents, Multilingual Voice Companions | Low-latency 1-on-1 `voice_pool`, VAD + Barge-In interruption, pluggable **OpenAI / Gemini / Zero-Key Demo** responder, 7 regional personas (`en`, `zh-CN`, `id`, `vi`, `ru`, `kk`, `uz`) | `3003` |

---

## 5-Minute Quick Start (Any Starter)

1. Get your free `App ID` & `App Secret` (10,000 voice-equiv min/month free) at **[console.tytalk.cc](https://console.tytalk.cc/)**.
2. Pick a starter and run:

```bash
cd voice-room-kit      # or meeting-starter / ai-voice-agent
npm install
cp .env.example .env   # fill in TYTALK_APP_ID & TYTALK_APP_SECRET
npm start
```

3. Open the printed `http://localhost:<port>` URL in two browser tabs (or share with a teammate) to test live audio/video immediately!

---

## Cost Comparison (1,000,000 Voice Minutes / Month)

| Platform | Monthly List Cost (1M Voice Min) | Annual Cost | Notes |
| :--- | :---: | :---: | :--- |
| Agora / TRTC Standard List | `~$990 / mo` | `~$11,880 / yr` | Standard list rate (`~$0.99/1k min`) |
| **TyTalk Cloud Enterprise** | **`$279 / mo`** (`¥1,999`) | **`$3,348 / yr`** | Includes 1M voice-equiv min, 10k/room, cloud recording — **save $8,500+/yr** |

---

## Links & Documentation
- 🌐 Website (13 Languages): https://tytalk.cc
- 🎧 10-Second Live Experience Room (No Code): https://console.tytalk.cc/demo
- 📚 Full Docs & 5-Platform SDK Center: https://tytalk.cc/docs#sdk-center
- ✉️ Contact & Enterprise Support: contact@tytalk.cc
