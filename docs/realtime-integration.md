# Realtime integration

Developer 1 imports `useRealtime` from `@/hooks/use-realtime` in a client component. Developer 3 passes a user-selected JPEG or PNG data URL to `await realtime.sendImage(url, prompt, { requestResponse: true })`. Set requestResponse to false to wait for a later question. Target under 60 KiB including encoding. Never send a blob URL or continuous frames.

The integrated app imports the shared fitness definitions directly. getWorkout optionally returns the current WorkoutPlan for get_fitness_context.

## Server

Set OPENAI_API_KEY in the server environment. Optional OPENAI_REALTIME_MODEL defaults to gpt-realtime-2.1-mini and OPENAI_REALTIME_VOICE defaults to marin. Input transcription uses gpt-transcribe. No model fallback. For a private HTTPS demo set REALTIME_ALLOWED_ORIGIN to the exact origin without trailing slash and preserve Host. Otherwise only localhost and 127.0.0.1 origins are accepted. Keep the server private. Origin checks and eight attempts per minute per process cannot authenticate callers or enforce a distributed quota.

POST /api/realtime accepts a browser SDP offer up to 64 KiB with Content-Type application/sdp and matching Origin and Host. The client waits for ICE gathering and sends `pc.localDescription.sdp`, including candidates. The server uses OpenAI's unified multipart calls endpoint with sdp and session, a 15 second upstream timeout and no retries. Success is 200 application/sdp. Failures return JSON `{code, message, recoverable}` with 4xx or 5xx. Server diagnostics log only upstream status, a fixed error category and a safe request ID. Audio travels via WebRTC. Session data stays in memory on the client and inputs are sent to OpenAI. Avoid logging payloads.

## Developer 1

Use one hook per coach. Import Realtime, RealtimeState, UseRealtimeOptions, RealtimeMessage, RealtimeError, Mode, FitnessProfile and WorkoutPlan types from `@/lib/realtime/types`.

```tsx
import { useRealtime } from "@/hooks/use-realtime";
import type { FitnessProfile, WorkoutPlan } from "@/lib/realtime/types";
import { useRef, useState } from "react";

function useCoach() {
  const profileRef = useRef<Partial<FitnessProfile>>({
    age: null, weightKg: null, heightCm: null
  });
  const [profile, setProfile] = useState(profileRef.current);
  const [workout, setWorkout] = useState<WorkoutPlan>();
  const realtime = useRealtime({
    getProfile: () => profileRef.current,
    onProfileUpdate(patch) {
      const updated = { ...profileRef.current, ...patch };
      profileRef.current = updated;
      setProfile(updated);
      return updated;
    },
    onWorkoutGenerated: setWorkout,
    onError: error => { /* display error.message in the UI */ }
  });
  return { realtime, profile, workout };
}
```

Update the same ref on form edits before setting state. All callbacks are optional. onProfileUpdate may also return a promise. Keep updates synchronous where possible and guard asynchronous UI changes after unmount. Confirm lasting changes and preserve existing restrictions. During onboarding the getter and updater support partial profiles. Supply every required field before workout generation, including confirmed empty lists.

Call `await realtime.connect()` on a user gesture with microphone permission on HTTPS or localhost. Await it before enabling controls. Catch rejected commands and display error.message. A new connection starts automatic server VAD with interruption enabled. No greeting is sent. Call `await realtime.sendText("What should I do next?")` for 1–4000 trimmed characters. Text and immediate image questions interrupt playback. Finish recording first. Use `await realtime.interrupt()` to cancel generation and clear playback. `realtime.setMuted(true)` disables the microphone and discards a manual hold. Pass false to unmute.

Await `realtime.setMode("push-to-talk")` before enabling the hold button. Capture the pointer on down and call startPushToTalk(). On release call stopPushToTalk(). On pointer cancellation or lost capture call cancelPushToTalk(). These return promises. Blur and hidden documents discard holds. Holds under 200 ms are discarded. Wait for commit acknowledgment before pressing again. Use `await realtime.setMode("automatic")` to restore VAD.

Call `await realtime.disconnect()` on exit. Unmount and pagehide release resources. A reconnect starts with empty model context and messages. No automatic reconnect. Modern browser support for WebRTC, AbortSignal.any, media capture and remote playback is required. Allow audio and retry after autoplay errors.

- connectionStatus is idle, connecting, connected, disconnecting, disconnected or error.
- conversationStatus is idle, listening, thinking, speaking or tool-running. Playback can continue after generation ends.
- mode is automatic or push-to-talk. isMuted and isRecording are booleans. In automatic mode recording indicates detected speech. An unmuted automatic microphone transmits between turns too.
- Render messages in array order with `messages.map(m => <p key={m.id} data-status={m.status}>{m.content}</p>)`. Each has id, role (user or assistant), content, inputType (text, image or voice), status (streaming, complete or error) and createdAt in epoch milliseconds. Interrupted responses use error. Local text and image entries are optimistic. error is null or the last RealtimeError with string code, string message and boolean recoverable.

## Developer 3

```ts
const url = await camera.captureFrame();
await realtime.sendImage(url, "Review my visible exercise position.");
// Alternatively, send just the snapshot for a later voice or text question.
await realtime.sendImage(url, undefined, { requestResponse: false });
```

Choose one action per snapshot. Only send after consent. The entire JSON event must fit the negotiated SCTP limit and 256 KiB cap (64 KiB fallback). Reduce dimensions or JPEG quality on size errors. Retry after buffered data drains on busy errors. The transcript retains a placeholder. Camera capture, release and video analysis remain with Developer 3.

## Developer 4

The dispatcher consumes completed response.done calls in order, validates profile patches and BMI locally, and posts workout overrides plus the latest complete profile to /api/workout. It validates the returned plan before delivery. Failures and clarification requests go back to the model. Tool operations have a 15 second timeout and four rounds per turn.

## Verification

Run npm ci, npm run lint, npm run typecheck, npm run build and `npx tsx --test tests/realtime/*.ts` (tsx is external). Tests simulate browser transport and upstream calls. The installed openai 7.77.0 SDK's multipart call was checked against the [current OpenAI WebRTC guide](https://developers.openai.com/api/docs/guides/voice-webrtc) and [calls reference](https://developers.openai.com/api/reference/resources/realtime/subresources/calls/methods/create/). On 2026-12-18, a live call with the configured models and voice completed SDP, ICE, synthetic speech transcription, remote audio, manual turns and an image plus text follow-up on this Mac. Verify the physical microphone, barge-in, mobile hold/release, camera capture, playback quality and audio teardown on the demo device. This is interruptible speech with snapshots, without continuous video or simultaneous GPT-Live conversation.

## Live video

[Live Form Coach](DEMO.md#live-form-coach) uses `POST /api/realtime?mode=form` with the same origin, size, timeout and rate limits. The handler requires H.264 and calls `client.live.create` at [OpenAI Live sessions](https://developers.openai.com/api/docs/guides/voice-webrtc?api=live). Only the negotiated answer SDP goes back to the browser. The client waits for `session.started` and a send-only video transceiver before attaching the camera and enabling the mic. Captions use `session.output_transcript.delta`. Closing the session releases both devices. The form coach receives no saved profile or workout tools.
