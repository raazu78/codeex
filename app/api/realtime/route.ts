import OpenAI from "openai";
import { instructions, tools, vad } from "@/lib/realtime/instructions";

const limit = 65536;
let attempts: number[] = [];
function fail(status: number, code: string, message: string) {
  return Response.json(
    { code, message, recoverable: status !== 503 },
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
  const origin = req.headers.get("origin");
  const allowed = process.env.REALTIME_ALLOWED_ORIGIN;
  if (
    !origin ||
    (allowed
      ? origin !== allowed
      : !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) ||
    URL.parse(origin)?.host !== req.headers.get("host")
  )
    return fail(403, "origin", "Use the configured demo origin.");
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
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return fail(503, "credentials", "Configure server credentials.");
  const now = Date.now();
  attempts = attempts.filter((t) => now - t < 60000);
  if (attempts.length >= 8)
    return fail(429, "rate", "Demo busy. Retry in a minute.");
  attempts.push(now);
  try {
    const client = new OpenAI({
      apiKey,
      timeout: 15000,
      maxRetries: 0,
      logLevel: "off",
    });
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
    const answer = await result.text();
    if (valid(answer))
      return new Response(answer, {
        headers: {
          "Content-Type": "application/sdp",
          "Cache-Control": "no-store",
        },
      });
  } catch (e) {
    if (e instanceof OpenAI.APIConnectionTimeoutError)
      return fail(504, "timeout", "Session initialization timed out.");
    if (e instanceof OpenAI.APIError) {
      if (e.status === 429)
        return fail(429, "rate", "Realtime rate limit reached.");
      if (e.status === 401)
        return fail(503, "credentials", "Server credentials rejected.");
      if ([400, 403, 404].includes(e.status ?? 0))
        return fail(
          502,
          "session",
          "Check model access, voice configuration and offer.",
        );
    }
  }
  return fail(502, "exchange", "Could not obtain an SDP answer.");
}
