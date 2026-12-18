# Gym Coach agent map

Gym Coach is a Next.js App Router demo for spoken coaching, text chat, intentional camera snapshots and constrained workout plans. The main app uses one OpenAI Realtime WebRTC session for speech, text and images. A separate `camera-demo/` experiment is outside the main UI.

## Start here

- [AGENTS.md](AGENTS.md): development rules, ownership, required checks and installed Next.js guide requirement.
- [README.md](README.md): quick start.
- [docs/DEMO.md](docs/DEMO.md): local runbook, configuration, live rehearsal and limitations.
- [docs/realtime-integration.md](docs/realtime-integration.md): WebRTC API, client state, events and tool dispatch.
- [docs/fitness-integration.md](docs/fitness-integration.md): validated profile and workout contracts.

## Code map

| Area | Entry points |
| --- | --- |
| Page and interface | `app/page.tsx`, `app/Coach.tsx`, `app/VoicePanel.tsx`, `app/Media.tsx`, `app/Preferences.tsx`, `app/globals.css` |
| Realtime client | `hooks/use-realtime.ts`, `lib/realtime/session.ts`, `lib/realtime/events.ts`, `lib/realtime/tools.ts` |
| Camera and Live Form Coach | [Preview](hooks/use-camera.ts), [live session](hooks/use-live-form.ts), [controls](app/Media.tsx), [server](app/api/realtime/route.ts) |
| Realtime server | `app/api/realtime/route.ts`, `lib/realtime/instructions.ts` |
| Fitness server and contracts | `app/api/workout/route.ts`, `lib/fitness/`, `types/fitness.ts` |
| Verification | `tests/fitness.test.ts`, `tests/realtime/session.test.ts`, `camera-demo/tests/video.mjs` |

## Local configuration

Use Node 24 and npm. Run `npm ci`, then copy `.env.example` to `.env.local` and set `OPENAI_API_KEY` there for live features. Keep the key server-side. Next.js reads exported shell variables before `.env.local`; an inherited `OPENAI_API_KEY` can therefore override the file. On macOS, run `env -u OPENAI_API_KEY npm run dev -- --hostname 127.0.0.1` to use the file key, then open <http://127.0.0.1:3000>. Stop an existing dev server before restarting with a changed environment.

`OPENAI_REALTIME_MODEL` defaults to `gpt-realtime-2.1-mini`, `OPENAI_REALTIME_VOICE` to `marin`, and input transcription uses `gpt-transcribe`. `OPENAI_WORKOUT_MODEL` defaults to `gpt-6.1-terra`. Do not silently substitute models or commit `.env.local`.

## Verification status (2026-12-18)

With the valid `.env.local` key on this Mac, the configured model IDs returned HTTP 200 from `/v1/models/{id}`. A live `/v1/realtime/calls` exchange returned SDP, and ICE plus the data channel connected. Synthetic speech sent over WebRTC was transcribed and produced remote audio in automatic and manual turn modes. An image and follow-up text in one session produced answers referring to the image. A live typed conversation saved a profile, generated a 30-minute AI plan, revised it to 25 minutes with a temporary exclusion and declined a bodyweight-only request that could not meet the targets.

Physical microphone input, camera capture, mobile permissions and human assessment of playback remain live demo checks. Automated tests use simulated browser or provider events. See [docs/DEMO.md](docs/DEMO.md) for the exact acceptance script and current limitations.

## Live Form Coach

The optional form mode uses `OPENAI_LIVE_MODEL` (default `gpt-live-1.2`) with a separate Live WebRTC session. See the [runbook](docs/DEMO.md#live-form-coach) for consent, testing and device requirements. Keep local preview and regular voice snapshots separate from continuous sharing.

See [speaker, Home and motion overlay](docs/DEMO.md#speaker-home-and-motion-overlay), [audio playback](hooks/use-coach-audio.ts), [local pose overlay](app/Skeleton.tsx) and [asset preparation](scripts/prepare-pose.mjs).
