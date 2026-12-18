import { useEffect, useState } from "react";
import { SwitchCamera, X } from "lucide-react";
import { useCamera, jpeg } from "@/hooks/use-camera";
export function Camera({
  close,
  send,
  canSend,
}: {
  close: () => void;
  send: (url: string) => void;
  canSend: boolean;
}) {
  const { videoRef, start, status, error } = useCamera();
  const [next, setNext] = useState("");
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
          {error ||
            captureError ||
            (status === "live" ? "Local preview" : "Requesting camera…")}
        </span>
        {next && status === "live" && (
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
      <video
        hidden={!!error}
        aria-label="Local preview"
        muted
        playsInline
        ref={videoRef}
      />
      {error ? (
        <button onClick={() => start()}>Retry camera</button>
      ) : (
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
          {canSend
            ? "Look at me · Send snapshot"
            : "Start voice to send a snapshot"}
        </button>
      )}
    </aside>
  );
}
