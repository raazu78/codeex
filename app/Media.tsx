import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, SwitchCamera, X } from "lucide-react";

function stop(stream?: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

function mediaError(kind: string, error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError")
      return kind + " blocked. Check browser permissions.";
    if (error.name === "NotFoundError")
      return "No " + kind.toLowerCase() + " found.";
    if (error.name === "NotReadableError")
      return kind + " may be in use by another app.";
  }
  return kind + " unavailable. Use a supported browser on HTTPS or localhost.";
}

export function Camera({ close }: { close: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [device, setDevice] = useState("");
  const [next, setNext] = useState("");
  const [status, setStatus] = useState("Requesting camera…");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let disposed = false;
    let stream: MediaStream | undefined;
    const player = video.current!;
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: device
            ? { deviceId: { exact: device } }
            : { facingMode: "user" },
        });
        if (disposed) return stop(stream);
        const track = stream.getVideoTracks()[0];
        track.onended = () => setStatus("Camera disconnected.");
        const settings = track.getSettings();
        player.style.transform =
          settings.facingMode === "environment" ? "" : "scaleX(-1)";
        player.srcObject = stream;
        await player.play();
        if (disposed) return;
        setStatus("Camera active");
        const cameras = (
          await navigator.mediaDevices.enumerateDevices().catch(() => [])
        ).filter((item) => item.kind === "videoinput");
        const index = cameras.findIndex(
          (item) => item.deviceId === settings.deviceId,
        );
        if (!disposed && cameras.length > 1)
          setNext(cameras[(index + 1) % cameras.length].deviceId);
      } catch (error) {
        stop(stream);
        if (!disposed) setStatus(mediaError("Camera", error));
      }
    }
    // Skip the discarded effect during development Strict Mode replay.
    queueMicrotask(() => { if (!disposed) void open(); });
    return () => {
      disposed = true;
      stop(stream);
      player.srcObject = null;
    };
  }, [device, attempt]);
  return (
    <aside className="camera">
      <div className="flex items-center gap-1">
        <span className="mr-auto" role="status">
          {status}
        </span>
        {next && (
          <button
            aria-label="Switch camera"
            onClick={() => {
              setStatus("Requesting camera…");
              setDevice(next);
              setNext("");
            }}
          >
            <SwitchCamera />
          </button>
        )}
        <button aria-label="Close camera" onClick={close}>
          <X />
        </button>
      </div>
      <video aria-label="Local preview" muted playsInline ref={video} />
      {status !== "Camera active" && !status.startsWith("Requesting") && (
        <button
          onClick={() => {
            setDevice("");
            retry(attempt + 1);
            setStatus("Requesting camera…");
          }}
        >
          Retry camera
        </button>
      )}
      <small>Private preview · Form analysis unavailable</small>
    </aside>
  );
}

type Capture = { recorder?: MediaRecorder; stream?: MediaStream };

export function HoldToTalk({ notify }: { notify: (text: string) => void }) {
  const current = useRef<Capture | null>(null);
  const [active, setActive] = useState(false);
  const finish = useCallback(
    (cancelled: boolean) => {
      const capture = current.current;
      if (!capture) return;
      current.current = null;
      if (capture.recorder?.state === "recording") capture.recorder.stop();
      stop(capture.stream);
      setActive(false);
      notify(
        cancelled || !capture.recorder
          ? "Recording cancelled."
          : "Voice offline. Recording discarded.",
      );
    },
    [notify],
  );
  useEffect(() => {
    const cancel = () => finish(true);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    window.addEventListener("offline", cancel);
    window.addEventListener("pagehide", cancel);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("offline", cancel);
      window.removeEventListener("pagehide", cancel);
      stop(current.current?.stream);
      current.current = null;
    };
  }, [finish]);

  async function begin() {
    if (current.current) return;
    const capture: Capture = {};
    current.current = capture;
    notify("Requesting microphone… Voice offline. Audio stays local.");
    try {
      capture.stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      if (current.current !== capture) return stop(capture.stream);
      capture.recorder = new MediaRecorder(capture.stream);
      const cancel = () => {
        if (current.current === capture) finish(true);
      };
      capture.recorder.onerror = cancel;
      capture.stream.getAudioTracks()[0].onended = cancel;
      capture.recorder.start(1000);
      setActive(true);
      notify("Recording locally · Esc cancels · Release discards audio");
    } catch (error) {
      if (current.current !== capture) return;
      finish(true);
      notify(mediaError("Microphone", error));
    }
  }
  return (
    <button
      className="touch-none select-none"
      title="Hold to talk · Local only"
      aria-label="Hold to talk, local only"
      aria-pressed={active}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.button || !e.isPrimary || current.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        begin();
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) finish(false);
      }}
      onPointerCancel={() => finish(true)}
      onLostPointerCapture={() => finish(true)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if ([" ", "Enter"].includes(e.key)) {
          e.preventDefault();
          if (!e.repeat) begin();
        }
      }}
      onKeyUp={(e) => {
        if ([" ", "Enter"].includes(e.key)) finish(false);
      }}
    >
      <Mic />
    </button>
  );
}
