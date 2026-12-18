# Gym Coach operator guide

## Run locally

Use Node 24 with npm from the repository root. Use a private device and a current browser with WebRTC and microphone permissions.

```sh
npm ci
cp -n .env.example .env.local
# Edit .env.local before starting
npm run dev -- --hostname 127.0.0.1
```

Open http://127.0.0.1:3000. Keep this local option available during the demo. To use the production build, stop the dev server and run the following.

```sh
npm run lint
npm run typecheck
npx tsx --test tests/fitness.test.ts tests/realtime/session.test.ts camera-demo/tests/video.mjs
npm run build
npm start -- --hostname 127.0.0.1
```

The test runner tsx is external. Tests simulate the provider. They cannot certify model access or physical devices.

## Server settings

| Variable | Use |
| --- | --- |
| OPENAI_API_KEY | Required for live voice, chat, shared snapshots and AI workout selection. Keep server-side. Without it, use the rules-based workout form. |
| OPENAI_REALTIME_MODEL | Defaults to gpt-realtime-2.1-mini. The session also requests gpt-transcribe for input transcripts. |
| OPENAI_REALTIME_VOICE | Defaults to marin. |
| OPENAI_WORKOUT_MODEL | Defaults to gpt-6.1-terra. A timeout, invalid selection or provider failure uses the validated rules fallback. |
| REALTIME_ALLOWED_ORIGIN | Leave empty on loopback. For a private host set the exact HTTPS origin without a trailing slash. Preserve Host in the reverse proxy. |
| OPENAI_VISION_MODEL | Standalone posture experiment only. Defaults to gpt-4.1-mini. |

Restart after changes. For remote use, run the production server behind an authenticated private HTTPS proxy with request body limits and quotas. Allow outbound OpenAI HTTPS and WebRTC media. Never publish the unauthenticated demo directly. Origin checks and per-process limits (8 sessions and 20 key-backed workout requests per minute) do not authenticate callers or enforce an account-wide budget.

## Integration contracts

- The client Coach owns the confirmed draft profile, current plan and UI. Profile updates write a validated ref immediately. A partial profile can contain unknown measurements. Confirm restrictions and injury notes before requesting a workout. Empty diet lists for workout validation do not establish dietary safety.
- [useRealtime](realtime-integration.md) owns a single WebRTC peer, microphone, remote playback, mode, tool dispatch and ordered messages. POST /api/realtime exchanges application/sdp. Text, speech and intentional snapshots share this session. Text and immediate images interrupt current playback. Reconnecting clears model history. The profile and plan remain available in memory until reload. get_fitness_context reads both on demand.
- [Fitness contracts](fitness-integration.md) live in types/fitness.ts. update_fitness_profile patches confirmed fields. generate_workout submits the complete profile and overrides to POST /api/workout. Both the guided builder and realtime use the same WorkoutResponse schema and card. Workout errors prompt clarification. availableEquipment narrows profile equipment and additionalRestrictedMovements adds limits for one request. calculate_bmi uses supplied measurements locally. BMI is a screening metric.
- useCamera in hooks/use-camera.ts owns video-only tracks, start, stop, status, error and videoRef. jpeg converts one video frame or ImageBitmap to a JPEG data URL under 48,000 characters for sendImage. The main app accepts JPEG/PNG files up to 12 MB. No continuous frames or second posture request. The camera-demo video experiment has mocked tests only and is unavailable in the main UI.

## Live rehearsal and acceptance checks

1. Reload for a fresh profile. Select Start voice, allow the microphone, check Connected and confirm you hear a response to “I want to build strength.” Check that each spoken turn has one transcript. Interrupt the reply by speaking and try Stop. Verify mute and unmute.
2. Say “I’m a beginner. I train three days a week for 30 minutes with dumbbells and bodyweight.” Answer missing questions honestly, including any injuries, exclusions or preferences. Ask for a workout. Verify that the spoken exercise names, sets and rest match the card. Local plan means deterministic selection.
3. Say “Only 25 minutes today. Avoid shoulders.” Check the replacement card, duration and exclusions. Ask for bodyweight only. Confirm permanent preferences have not changed. Expect clarification when targets cannot be covered.
4. Choose Camera, allow access, frame an exercise position and press Look at me. Check the image placeholder, spoken reply and matching transcript. The coach sees a single snapshot and cannot certify safe movement. Close camera and verify video capture stops. Optionally select a JPEG and press Send message.
5. Type “What should I watch for?” and check that the reply refers to the same context. Select Use push-to-talk. Hold to talk for at least one second and release. Verify one answer. A short tap, pointer cancellation or focus loss must discard the hold. Switch back to automatic.
6. End voice and verify that playback and browser capture indicators stop. Reconnect once and confirm no duplicate sound. Deny each permission separately and check the error and retry path. Repeat on the demo phone using private HTTPS.

## Troubleshooting

- If the connection fails, check microphone permission, secure origin, API billing, model and transcription access, and network policy. A proxy 403 before reaching OpenAI cannot establish whether the key works. No alternate voice model is selected.
- If sound is blocked, allow playback and reconnect with a user gesture. For missing camera access, close competing apps, check permissions or upload a photo.
- For a failed live rehearsal, use Build my workout while disconnected. Review the limits and select Confirm and build. This demonstrates validated planning and local preview only. Do not present it as live AI.
- No physical audio, visual assessment, live response quality or Astra analysis is certified by offline tests. Do not demonstrate recorded video without a separate successful live verification.
