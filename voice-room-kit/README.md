# TyTalk Voice Room & Werewolf Mic-Control Starter (`voice-room-kit`)

A zero-dependency Node.js + WebRTC starter demonstrating **server-authoritative mic gating (`publishPolicy: 'grant_required'`)** — ideal for **Werewolf / Mafia games, social voice chatrooms (语聊房), and live audio stages** across China, Southeast Asia, and Central Asia.

## What It Demonstrates
1. **Strict Server Mic Control (`grant_required`)**: Listeners cannot hijack mic slots from the client; only the backend (`allowSpeaker` / `revokeSpeaker` / `syncSpeakers`) controls who can publish audio.
2. **Werewolf Day / Night Phase Switch (`syncSpeakers`)**: One-click atomic speaker roster switch (e.g., Night Phase = only Wolf players can talk; Day Phase = open stage to alive players).
3. **Hand Raise & Host Approval**: Listeners raise hands (`room.raiseHand()`), host approves or revokes seats in real time.
4. **48kHz Stereo BGM Broadcast**: Built-in Web Audio synth demo or local MP3 broadcast via `room.startMusic()`.
5. **HMAC-SHA256 Webhook Endpoint (`/api/webhook`)**: Verifies `X-Tytalk-Signature` using `verifyWebhookSignature`.

## Run in 5 Minutes

```bash
npm install
cp .env.example .env
# Edit .env with your TYTALK_APP_ID & TYTALK_APP_SECRET from https://console.tytalk.cc/
npm start
```

Open **two tabs** at `http://localhost:3001`:
- Tab 1: Join as **Moderator (Host)** — approve hands, toggle Day/Night Werewolf phase, kick or mute seats.
- Tab 2: Join as **Listener / Player** — raise hand, wait for Host grant, then click **Speak**.
