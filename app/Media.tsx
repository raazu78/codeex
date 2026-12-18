import Skeleton from "./Skeleton";
import { useEffect, useState } from "react";
import { Square, SwitchCamera, Video, X } from "lucide-react";
import type { useLiveForm } from "@/hooks/use-live-form";
import { useCamera, jpeg } from "@/hooks/use-camera";
export function Camera({
  form,
  voiceActive,
  close,
  send,
  canSend,
}: {
  form: ReturnType<typeof useLiveForm>;
  voiceActive: boolean;
  close: () => void;
  send: (url: string) => void;
  canSend: boolean;
}) {
  const { videoRef, start, status, error } = useCamera();
  const coaching = form.phase !== "off";
  const [next, setNext] = useState("");
  const [startError, setStartError] = useState("");
  const [captureError, setError] = useState("");
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void start();
    });
    return () => {
      active = false;
    };
  }, [start]);
  useEffect(() => {
    if (status !== "live") return;
    let active = true;
    const video = videoRef.current;
    const stream = video?.srcObject;
    if (!(stream instanceof MediaStream) || !video) return;
    const settings = stream.getVideoTracks()[0].getSettings();
    video.style.transform =
      settings.facingMode === "environment" ? "" : "scaleX(-1)";
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        const cameras = devices.filter((d) => d.kind === "videoinput");
        const i = cameras.findIndex((d) => d.deviceId === settings.deviceId);
        if (active && cameras.length > 1)
          setNext(cameras[(i + 1) % cameras.length].deviceId);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [status, videoRef]);
  return (
    <aside className="camera">
      <div className="flex items-center gap-1">
        <span className="mr-auto" role="status">
          {coaching
            ? "Live Form Coach"
            : error ||
              captureError ||
              (status === "live" ? "Local preview" : "Requesting camera…")}
        </span>
        {!coaching && next && status === "live" && (
          <button
            aria-label="Switch camera"
            onClick={() => {
              void start(next);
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
      <div className="relative shrink-0">
        <video
          hidden={!!error}
          aria-label="Local preview"
          muted
          playsInline
          ref={videoRef}
        />
        {status === "live" && <Skeleton videoRef={videoRef} />}
      </div>
      {coaching ? (
        <>
          <div className="form-caption" role="status">
            {form.phase === "connecting"
              ? "Connecting to OpenAI…"
              : form.caption ||
                "Tell me which exercise to watch. Keep your whole movement in view."}
          </div>
          <button className="primary" onClick={form.stop}>
            <Square size={16} />
            {form.phase === "connecting" ? "Cancel" : "Stop sharing"}
          </button>
        </>
      ) : error ? (
        <button onClick={() => start()}>Retry camera</button>
      ) : !voiceActive ? (
        <>
          {startError && (
            <p role="alert" className="text-amber-200">
              {startError} Preview only. Nothing is being shared.
            </p>
          )}
          <small>
            Share continuous video and mic audio with OpenAI for spoken cues.
            Keep your full movement in view.
          </small>
          <button
            className="primary"
            disabled={status !== "live"}
            onClick={() => {
              const stream = videoRef.current?.srcObject;
              const track =
                stream instanceof MediaStream && stream.getVideoTracks()[0];
              if (track) void form.start(track, setStartError);
            }}
          >
            <Video size={18} />{" "}
            {startError ? "Retry Live Form Coach" : "Start Live Form Coach"}
          </button>
          <small>For a single snapshot, start voice instead.</small>
        </>
      ) : (
        <>
          <button
            className="primary"
            disabled={!canSend || status !== "live"}
            onClick={() => {
              try {
                setError("");
                send(jpeg(videoRef.current!));
              } catch {
                setError("Could not capture. Retry.");
              }
            }}
          >
            {canSend ? "Look at me · Send snapshot" : "Waiting for voice"}
          </button>
          <small>End voice to switch to Live Form Coach.</small>
        </>
      )}
    </aside>
  );
}
