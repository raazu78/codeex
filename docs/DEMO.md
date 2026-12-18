# Gym Coach operator guide

## Run locally

Use Node 24 with npm from the repository root. Use a private device and a current browser with WebRTC and microphone permissions.

```sh
npm ci
cp -n .env.example .env.local
# Edit .env.local before starting
env -u OPENAI_API_KEY npm run dev -- --hostname 127.0.0.1
```

Open http://127.0.0.1:3000. Keep this local option available during the demo. To use the production build, stop the dev server and run the following.

```sh
npm run lint
npm run typecheck
npx tsx --test tests/fitness.test.ts tests/realtime/session.test.ts camera-demo/tests/video.mjs
npm run build
env -u OPENAI_API_KEY npm start -- --hostname 127.0.0.1
```

The test runner tsx is external. Tests simulate the provider. They cannot certify model access or physical devices.

Next.js uses an exported `OPENAI_API_KEY` before `.env.local`. If you want the file key, stop any running dev server and use the `env -u` command above. If you instead intend to use an exported key, verify that exact key. Seeing `.env.local` in the Next.js startup banner does not prove which value won. Never print a key while debugging.

## Server settings

| Variable | Use |
| --- | --- |
| OPENAI_API_KEY | Required for live voice, chat, shared snapshots and AI workout selection. Keep server-side. Without it, use the rules-based workout form. |
| OPENAI_REALTIME_MODEL | Defaults to gpt-realtime-2.1-mini. The session also requests gpt-transcribe for input transcripts. |
| OPENAI_LIVE_MODEL | Defaults to gpt-live-1.2 for Live Form Coach only. Requires Live access and H.264. |
| OPENAI_REALTIME_VOICE | Defaults to marin. |
| OPENAI_WORKOUT_MODEL | Defaults to gpt-6.1-terra. A timeout, invalid selection or provider failure uses the validated rules fallback. |
| REALTIME_ALLOWED_ORIGIN | Leave empty on loopback. For a private host set the exact HTTPS origin without a trailing slash. Preserve Host in the reverse proxy. |
| OPENAI_VISION_MODEL | Standalone posture experiment only. Defaults to gpt-4.1-mini. |

Restart after changes. For remote use, run the production server behind an authenticated private HTTPS proxy with request body limits and quotas. Allow outbound OpenAI HTTPS and WebRTC media. Never publish the unauthenticated demo directly. Origin checks and per-process limits (8 sessions and 20 key-backed workout requests per minute) do not authenticate callers or enforce an account-wide budget.

## Integration contracts

- The client Coach owns the confirmed draft profile, current plan and UI. Profile updates write a validated ref immediately. A partial profile can contain unknown measurements. Confirm restrictions and injury notes before requesting a workout. Empty diet lists for workout validation do not establish dietary safety.
- [useRealtime](realtime-integration.md) owns a single WebRTC peer, microphone, remote playback, mode, tool dispatch and ordered messages. POST /api/realtime exchanges application/sdp. Text, speech and intentional snapshots share this session. Text and immediate images interrupt current playback. Reconnecting clears model history. The profile and plan remain available in memory until reload. get_fitness_context reads both on demand.
- [Fitness contracts](fitness-integration.md) live in types/fitness.ts. update_fitness_profile patches confirmed fields. generate_workout submits the complete profile and overrides to POST /api/workout. Both the guided builder and realtime use the same WorkoutResponse schema and card. Workout errors prompt clarification. availableEquipment narrows profile equipment and additionalRestrictedMovements adds limits for one request. calculate_bmi uses supplied measurements locally. BMI is a screening metric.
- useCamera in hooks/use-camera.ts owns video-only tracks, start, stop, status, error and videoRef. jpeg converts one video frame or ImageBitmap to a JPEG data URL under 48,000 characters for sendImage. The main app accepts JPEG/PNG files up to 12 MB. Regular voice sends only explicit snapshots. The camera-demo video experiment has mocked tests only and is unavailable in the main UI.

## Live rehearsal and acceptance checks

1. Reload for a fresh profile. Select Start voice, allow the microphone, check Connected and confirm you hear a response to “I want to build strength.” Check that each spoken turn has one transcript. Interrupt the reply by speaking and try Stop. Verify mute and unmute.
2. Say “I’m a beginner. I train three days a week for 30 minutes with dumbbells and bodyweight.” Answer missing questions honestly, including any injuries, exclusions or preferences. Ask for a workout. Verify that the spoken exercise names, sets and rest match the card. Local plan means deterministic selection.
3. Say “Only 25 minutes today. Avoid shoulders.” Check the replacement card, duration and exclusions. Ask for bodyweight only. Confirm permanent preferences have not changed. Expect clarification when targets cannot be covered.
4. Choose Camera, allow access, frame an exercise position and press Look at me. Check the image placeholder, spoken reply and matching transcript. The coach sees a single snapshot and cannot certify safe movement. Close camera and verify video capture stops. Optionally select a JPEG and press Send message.
5. Type “What should I watch for?” and check that the reply refers to the same context. Select Use push-to-talk. Hold to talk for at least one second and release. Verify one answer. A short tap, pointer cancellation or focus loss must discard the hold. Switch back to automatic.
6. End voice and verify that playback and browser capture indicators stop. Reconnect once and confirm no duplicate sound. Deny each permission separately and check the error and retry path. Repeat on the demo phone using private HTTPS.

## Troubleshooting

- If the connection fails, check microphone permission, secure origin, API billing, model and transcription access, and network policy. A proxy 403 before reaching OpenAI cannot establish whether the key works. No alternate voice model is selected.
- A `credentials` error means OpenAI rejected server authentication. In this repository, an inherited shell key returned `401 invalid_api_key` while the `.env.local` key authenticated. Check shell precedence and restart. A successful `/v1/models` request proves only that the key used for that particular request worked; compare it with the key source of the running Next.js process. Server logs include only upstream status, a fixed error category and a safe request ID.
- An `access` error points to project permissions or a blocking proxy; `model` to model access; `offer` to SDP/ICE gathering; `session` to model, voice or transcription settings; `network` to outbound connectivity. The browser never receives upstream error bodies.
- If sound is blocked, allow playback and reconnect with a user gesture. For missing camera access, close competing apps, check permissions or upload a photo.
- For a failed live rehearsal, use Build my workout while disconnected. Review the limits and select Confirm and build. This demonstrates validated planning and local preview only. Do not present it as live AI.
- No physical audio, visual assessment, live response quality or Astra analysis is certified by offline tests. Do not demonstrate recorded video without a separate successful live verification.

## Verified on this Mac, 2026-12-18

- The `.env.local` key returned HTTP 200 for `gpt-realtime-2.1-mini`, `gpt-transcribe` and `gpt-6.1-terra` model lookups. The inherited shell key returned `401 invalid_api_key` for the same lookups. Network access to OpenAI was available.
- A real `/api/realtime` request using a gathered WebRTC offer returned HTTP 200 with an SDP answer. ICE and the data channel connected. A typed request produced transcript deltas and remote audio frames.
- Synthetic speech sent as WebRTC audio in automatic mode triggered VAD, produced an accurate input transcript and remote audio. Manual mode accepted a committed speech turn and returned an answer. One realtime session answered a test image question and a text follow-up about that image.
- A real `/api/workout` request returned an AI-selected 25-minute plan with the requested muscles. Requests with insufficient eligible exercises returned `CLARIFY` as designed.
- A live three-turn typed conversation saved a beginner strength profile, produced a 30-minute AI workout, revised it to 25 minutes while excluding chest without changing the saved preferences, then explained why bodyweight alone could not cover both requested muscle groups. Tool dispatch used the app's profile and workout logic. This test used generated inputs, not a physical microphone.

These are transport and model checks with generated speech and a test image. A physical microphone, camera, mobile device, playback quality and the full conversational onboarding rehearsal still need hands-on verification on the demo device.

## Live Form Coach

1. End regular voice if active. Select **Live Form Coach** or the camera icon. Allow camera access and frame the entire movement in the local preview.
2. Select **Start Live Form Coach** and allow microphone access. Once **Sharing video + mic** appears, OpenAI receives continuous camera and microphone input. Ask for one visible cue at a time. If the view is unclear, the coach should request a better angle. Feedback cannot certify exercise safety.
3. Select **Stop sharing**. Check both device indicators turn off. Switching away from the tab also ends sharing. Check your previous workout is still visible. Start regular voice for plan changes, push-to-talk, text or single snapshots.

Live sessions incur API charges. The server requests `store: false`. There is no recorded video upload or automatic model fallback. A real API rehearsal with generated speech and H.264 video identified a red scene and returned audio. A browser rehearsal identified blue and released both generated tracks. Test human movement, cue accuracy and physical devices separately.

### Speaker, Home and motion overlay

Start voice requests a short spoken greeting. Live Form Coach uses its own audio
stream. Use **Sound on** to mute the coach without muting your microphone.
If the browser blocks playback, tap **Enable sound** and ask the coach to repeat.
**Home** ends sharing and returns to the start screen. **View previous session**
shows the last chat and workout until a new voice session starts or you reload.

Camera preview shows a local MediaPipe Pose Landmarker Lite skeleton for one
person. Tap the overlay label to hide or restore it. The lines are estimates
and can disappear with occlusion or poor lighting. They are drawn separately
from the camera track and are absent from sent images and video.
The first dev or build run fetches the pinned model from Google storage and
checks its SHA-256. If unavailable, camera and voice still work. Retry with
`npm run predev` and reopen the preview. Serve generated `public/pose` with
the rest of the public assets.

### Private Vercel demo

Set the sensitive OpenAI key and exact REALTIME_ALLOWED_ORIGIN on Preview only.
The preview also accepts same-origin calls from its Vercel deployment and
branch URLs. On Production set DEMO_REDIRECT_ORIGIN to the protected preview
origin so visitors to the public homepage sign in before starting a session.
After a connection failure, the microphone is released and the local preview
stays open for retry. Close the camera or go Home to stop it.
