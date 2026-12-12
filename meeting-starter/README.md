# TyTalk HD Video Meeting & 1080p Screen Share Starter (`meeting-starter`)

A sleek, zero-bundler team video conferencing starter (NebulaLoom / Lark-style) built on `@tytalk/sdk` and `@tytalk/server-sdk`.

## Features Demonstrated
1. **Multi-Region Latency Probe**: Automatically selects the lowest-RTT edge region (`ap-guangzhou`, `ap-hongkong`, `ap-singapore`, etc.) via `TytalkRoom.probeBestRegion()`.
2. **Simulcast Multi-Camera Grid**: Adaptive `q / h / f` layer switching (`room.setVideoLayer`).
3. **1080p Crisp Document Screen Sharing**: Uses `room.startScreenShare({ mode: 'document' })` for razor-sharp code/slides readability.
4. **Cloud Audio Recording**: One-click `startRecording` / `stopRecording` / `listRecordings` (Pro & Enterprise plans).
5. **Shareable Meeting URL**: Copy `?room=<roomName>` link to invite colleagues immediately.

## Run in 5 Minutes

```bash
npm install
cp .env.example .env
# Fill in TYTALK_APP_ID & TYTALK_APP_SECRET from https://console.tytalk.cc/
npm start
```

Open `http://localhost:3002` in two browser tabs (or copy the invite URL) to test voice, cameras, and 1080p screen sharing!
