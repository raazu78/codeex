import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Square } from "lucide-react";
import type { Realtime } from "@/lib/realtime/types";

export default function VoicePanel({ session: r }: { session: Realtime }) {
  const [changing, setChanging] = useState(false);
  const hold = r.mode === "push-to-talk";
  const pointer = useRef<number | null>(null);
  const cancel = r.cancelPushToTalk;
  useEffect(
    () => () => {
      void cancel().catch(() => {});
    },
    [cancel],
  );
  // The session reports rejected commands through onError.
  function run(command: Promise<void>) {
    return command.catch(() => {});
  }
  function release(id: number, submit: boolean) {
    if (pointer.current !== id) return;
    pointer.current = null;
    void run(submit ? r.stopPushToTalk() : cancel());
  }
  return (
    <div className="voice-controls">
      <button
        aria-label={r.isMuted ? "Unmute microphone" : "Mute microphone"}
        aria-pressed={r.isMuted}
        onClick={() => r.setMuted(!r.isMuted)}
      >
        {r.isMuted ? <MicOff /> : <Mic />}
      </button>
      <button
        disabled={changing || r.isRecording}
        onClick={() => {
          setChanging(true);
          void run(r.setMode(hold ? "automatic" : "push-to-talk")).finally(() =>
            setChanging(false),
          );
        }}
      >
        {changing ? "Switching…" : hold ? "Use auto" : "Use push-to-talk"}
      </button>
      {hold && (
        <button
          className="touch-none select-none"
          disabled={changing || r.isMuted}
          aria-pressed={r.isRecording}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            pointer.current = e.pointerId;
            void run(r.startPushToTalk());
          }}
          onPointerUp={(e) => release(e.pointerId, true)}
          onPointerCancel={(e) => release(e.pointerId, false)}
          onLostPointerCapture={(e) => release(e.pointerId, false)}
          onBlur={() => {
            pointer.current = null;
            void run(cancel());
          }}
          onKeyDown={(e) => {
            if ([" ", "Enter"].includes(e.key)) {
              e.preventDefault();
              if (!e.repeat) void run(r.startPushToTalk());
            }
          }}
          onKeyUp={(e) => {
            if ([" ", "Enter"].includes(e.key)) void run(r.stopPushToTalk());
          }}
        >
          {r.isRecording ? "Release" : "Hold to talk"}
        </button>
      )}
      {["speaking", "thinking"].includes(r.conversationStatus) && (
        <button aria-label="Interrupt coach" onClick={() => run(r.interrupt())}>
          <Square size={16} /> Stop
        </button>
      )}
    </div>
  );
}
