import { allowedDemoOrigin } from "@/lib/demo-origin";
import OpenAI from "openai";
import { instructions, tools, vad } from "@/lib/realtime/instructions";

const limit = 65536;
const formInstructions = `You are Live Form Coach, an AI exercise coach for adults.
Open with a brief spoken greeting. Listen and respond aloud without delegating. Ask which exercise to watch and help
frame the whole movement. Only describe what is clearly visible on the current camera.
If the view is unclear or missing, say so and ask for a better angle. Give one short
spoken cue at a time, then pause. Avoid guessing joint angles, counting uncertain reps,
judging appearance, or assuring safety. Never diagnose or prescribe rehab. If pain or
dizziness is reported, advise stopping and seeking appropriate professional help.
For workout changes, direct the user back to Gym Coach.`;
let attempts: number[] = [];
function fail(
  status: number,
  code: string,
  message: string,
  recoverable = true,
) {
  return Response.json(
    { code, message, recoverable },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
async function offer(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) return "";
  const bytes = new Uint8Array(limit);
  let offset = 0;
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    void reader.cancel().catch(() => {});
  }, 5000);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (expired) return "";
      if (done) break;
      if (offset + value.length > limit) {
        void reader.cancel().catch(() => {});
        return null;
      }
      bytes.set(value, offset);
      offset += value.length;
    }
    return new TextDecoder().decode(bytes.subarray(0, offset));
  } finally {
    clearTimeout(timer);
  }
}
function valid(s: string) {
  return (
    /^v=0\r?\n/.test(s) &&
    /^m=audio \d+ /m.test(s) &&
    /^m=application \d+ /m.test(s) &&
    /^a=fingerprint:/m.test(s)
  );
}
export async function POST(req: Request) {
  if (!allowedDemoOrigin(req))
    return fail(
      403,
      "origin",
      "This address cannot start coaching. Open the protected demo link.",
    );
  if (
    req.headers.get("content-type")?.split(";")[0].trim() !== "application/sdp"
  )
    return fail(415, "format", "Expected application/sdp.");
  const sdp =
    Number(req.headers.get("content-length")) > limit
      ? null
      : await offer(req).catch(() => "");
  if (sdp === null) return fail(413, "size", "Offer too large.");
  if (!valid(sdp)) return fail(400, "sdp", "Invalid WebRTC offer.");
  const form = new URL(req.url).searchParams.get("mode") === "form";
  if (
    form &&
    (!/^m=video [1-9]\d* /m.test(sdp) ||
      !/^a=rtpmap:\d+ H264\/90000/im.test(sdp))
  )
    return fail(400, "video", "Live form coaching requires H.264 video.");
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey)
    return fail(
      503,
      "credentials",
      "Configure OPENAI_API_KEY on the server.",
      false,
    );
  const now = Date.now();
  attempts = attempts.filter((t) => now - t < 60000);
  if (attempts.length >= 8)
    return fail(429, "rate", "Demo busy. Retry in a minute.");
  attempts.push(now);
  let stage = "client";
  try {
    const client = new OpenAI({
      apiKey,
      timeout: 15000,
      maxRetries: 0,
      logLevel: "off",
    });
    stage = form ? "live" : "realtime";
    let answer: string;
    if (form) {
      const live = await client.live.create(
        {
          session: {
            model: process.env.OPENAI_LIVE_MODEL || "gpt-live-1.2",
            instructions: formInstructions,
            store: false,
          },
          transport: { type: "webrtc", sdp },
        },
        { signal: req.signal },
      );
      answer = live.transport?.sdp;
      if (typeof answer !== "string" || !/^m=video [1-9]\d* /m.test(answer))
        return fail(
          502,
          "video",
          "Live video was unavailable. Check model access and browser support.",
        );
    } else {
      const result = await client.realtime.calls.create(
        {
          sdp,
          session: {
            type: "realtime",
            model: process.env.OPENAI_REALTIME_MODEL || "gpt-realtime-2.1-mini",
            instructions,
            tools,
            output_modalities: ["audio"],
            audio: {
              input: {
                turn_detection: vad,
                transcription: { model: "gpt-transcribe" },
              },
              output: { voice: process.env.OPENAI_REALTIME_VOICE || "marin" },
            },
          },
        },
        { signal: req.signal },
      );
      answer = await result.text();
    }
    if (valid(answer))
      return new Response(answer, {
        headers: {
          "Content-Type": "application/sdp",
          "Cache-Control": "no-store",
        },
      });
    console.error("Realtime session returned an invalid SDP answer");
  } catch (e) {
    if (e instanceof OpenAI.APIConnectionTimeoutError)
      return fail(504, "timeout", "Session initialization timed out.");
    if (e instanceof OpenAI.APIConnectionError) {
      console.error("Realtime session transport failed", {
        kind: "connection",
      });
      return fail(
        502,
        "network",
        "Could not reach OpenAI realtime. Check network and proxy access.",
      );
    }
    if (e instanceof OpenAI.APIError) {
      // SDK messages and upstream response bodies can contain request data.
      // Record only fixed categories, never credentials, SDP or audio.
      const upstreamCode =
        e.code === "invalid_api_key" || e.code === "invalid_offer"
          ? e.code
          : "other";
      console.error("Realtime session failed", {
        mode: form ? "form" : "voice",
        status: e.status ?? null,
        code: upstreamCode,
        requestId: /^[A-Za-z0-9_-]{1,128}$/.test(e.requestID ?? "")
          ? e.requestID
          : null,
      });
      if (e.status === 429)
        return fail(429, "rate", "Realtime rate limit reached.");
      if (e.status === 401)
        return fail(
          503,
          "credentials",
          upstreamCode === "invalid_api_key"
            ? "OpenAI rejected the server API key. An exported OPENAI_API_KEY overrides .env.local; check it and restart the server."
            : "OpenAI rejected server authentication. Check the API key and project settings, then restart the server.",
          false,
        );
      if (e.status === 403)
        return fail(
          502,
          "access",
          "OpenAI blocked realtime access. Check project permissions and any network proxy.",
          false,
        );
      if (e.status === 404)
        return fail(
          502,
          "model",
          form
            ? "Live model unavailable to this project."
            : "Realtime model unavailable to this project.",
          false,
        );
      if (e.status === 400)
        return fail(
          502,
          upstreamCode === "invalid_offer" ? "offer" : "session",
          upstreamCode === "invalid_offer"
            ? "OpenAI rejected the WebRTC offer. Check ICE gathering and network access."
            : form
              ? "OpenAI rejected the Live session settings. Check the model and video format."
              : "OpenAI rejected the realtime session settings. Check model, voice and transcription configuration.",
          false,
        );
      if ((e.status ?? 0) >= 500)
        return fail(502, "upstream", "OpenAI realtime service unavailable.");
    }
    const reason = e instanceof Error ? e.message : "";
    const kind = /header|ByteString/i.test(reason)
      ? "header"
      : /module|package/i.test(reason)
        ? "module"
        : /not a function|undefined/i.test(reason)
          ? "runtime"
          : /credential|apiKey|auth/i.test(reason)
            ? "auth"
            : e instanceof TypeError
              ? "type"
              : "unknown";
    console.error("Realtime session transport failed", { stage, kind });
  }
  return fail(502, "exchange", "Could not obtain an SDP answer.");
}
