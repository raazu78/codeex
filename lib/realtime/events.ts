import type { RealtimeMessage } from "./types";
import { z } from "zod";
export const eventSchema = z.object({
  type: z.string(),
  item_id: z.string().optional(),
  response_id: z.string().optional(),
  delta: z.string().optional(),
  text: z.string().optional(),
  transcript: z.string().optional(),
  response: z
    .object({
      id: z.string(),
      status: z.string().optional(),
      output: z.array(z.unknown()).optional(),
    })
    .optional(),
  session: z
    .object({
      audio: z
        .object({
          input: z
            .object({
              turn_detection: z
                .object({ type: z.string() })
                .nullable()
                .optional(),
            })
            .optional(),
        })
        .optional(),
    })
    .optional(),
  error: z.object({ code: z.string().nullable().optional() }).optional(),
});
export type ServerEvent = z.infer<typeof eventSchema>;
export function parseEvent(raw: string) {
  try {
    return eventSchema.safeParse(JSON.parse(raw)).data;
  } catch {
    return undefined;
  }
}
export function transcript(
  messages: RealtimeMessage[],
  e: ServerEvent,
  now: number,
) {
  const user = e.type.startsWith(
    "conversation.item.input_audio_transcription.",
  );
  const text = e.type.startsWith("response.output_text.");
  const id = e.item_id;
  if (
    !id ||
    !/^(conversation\.item\.input_audio_transcription\.(delta|completed|failed)|response\.output_(text|audio_transcript)\.(delta|done)|input_audio_buffer\.committed)$/.test(
      e.type,
    )
  )
    return messages;
  const old = messages.find((m) => m.id === id);
  if (old && old.status !== "streaming") return messages;
  const failed = e.type.endsWith(".failed");
  const delta = e.type.endsWith(".delta");
  const committed = e.type === "input_audio_buffer.committed";
  const content = failed
    ? "Transcription unavailable"
    : committed
      ? (old?.content ?? "")
      : delta
        ? (old?.content ?? "") + (e.delta ?? "")
        : (e.transcript ?? e.text ?? old?.content ?? "");
  const m: RealtimeMessage = {
    id,
    role: user || committed ? "user" : "assistant",
    inputType: text ? "text" : "voice",
    createdAt: old?.createdAt ?? now,
    content,
    status: failed ? "error" : delta || committed ? "streaming" : "complete",
  };
  return old ? messages.map((x) => (x.id === id ? m : x)) : [...messages, m];
}
