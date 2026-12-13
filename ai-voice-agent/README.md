# TyTalk Real-Time AI Voice Agent Starter (`ai-voice-agent`)

Build a low-latency **AI Voice Tutor, Customer Support Agent, or Multilingual Voice Companion** over TyTalk Cloud's 48kHz Opus + DTX WebRTC network (`$0.49` / `¥3.50` per 1,000 voice minutes — 50% cheaper than Agora/TRTC!).

## Highlights
1. **Zero-Key Out-of-the-Box Mode**: Works immediately even without an LLM key using the built-in multilingual demo responder; drop in `OPENAI_API_KEY` or `GEMINI_API_KEY` in `.env` for live LLM intelligence.
2. **7 Regional Voice Personas**: Pre-configured system prompts & speech locales for **English (`en`)**, **简体中文 (`zh-CN`)**, **Bahasa Indonesia (`id`)**, **Tiếng Việt (`vi`)**, **Русский (`ru`)**, **Қазақша (`kk`)**, and **Oʻzbekcha (`uz`)**.
3. **Real-Time WebRTC Transport + Barge-In**: Connects your microphone to an isolated 1-on-1 TyTalk `voice_pool` room (`slotCount: 2`), tracks live audio levels & RTT, and supports one-click **Interrupt / Barge-In** mid-sentence.
4. **Latency Telemetry**: Measures end-to-end turn latency (`LLM ms` + `WebRTC RTT ms`) on every spoken turn.

## Run in 5 Minutes

```bash
npm install
cp .env.example .env
# Add TYTALK_APP_ID & TYTALK_APP_SECRET (optional: OPENAI_API_KEY or GEMINI_API_KEY)
npm start
```

Open `http://localhost:3003`, pick a language persona, click **Start Voice Session**, and talk (or type a prompt) to test your AI Voice Agent!
