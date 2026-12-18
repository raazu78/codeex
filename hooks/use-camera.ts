"use client";

import { useCallback, useEffect, useRef, useState } from "react";

function release(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

export function useCamera() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const request = useRef(0);
  const [status, setStatus] = useState<"off" | "starting" | "live">("off");
  const [error, setError] = useState("");

  const stop = useCallback(() => {
    request.current++;
    release(stream.current);
    stream.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus("off");
  }, []);

  useEffect(() => {
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [stop]);

  const start = useCallback(
    async (device?: string) => {
      stop();
      setError("");
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Use HTTPS or localhost in Chrome or Safari.");
        return;
      }
      const token = request.current;
      setStatus("starting");
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: device
            ? { deviceId: { exact: device } }
            : { facingMode: "user", width: { ideal: 1280 } },
        });
        const video = videoRef.current;
        // The permission prompt can outlive the component or a cancellation.
        if (token !== request.current || !video) return release(media);
        stream.current = media;
        media.getVideoTracks()[0].onended = () => {
          if (token !== request.current) return;
          stop();
          setError("Camera disconnected. Try again.");
        };
        video.srcObject = media;
        await video.play();
        if (token === request.current) setStatus("live");
      } catch (e) {
        if (token !== request.current) return;
        stop();
        const name = e instanceof Error ? e.name : "";
        setError(
          name === "NotAllowedError"
            ? "Allow camera access in your browser settings and retry."
            : name === "NotFoundError"
              ? "No camera found. Try uploading a photo."
              : "Close other apps using your camera and try again.",
        );
      }
    },
    [stop],
  );

  return { videoRef, start, stop, status, error };
}

export function jpeg(source: HTMLVideoElement | ImageBitmap) {
  const [w, h] =
    source instanceof HTMLVideoElement
      ? [source.videoWidth, source.videoHeight]
      : [source.width, source.height];
  if (!w || !h) throw new Error("Empty frame");
  for (const size of [960, 720, 540, 400, 300, 224]) {
    const ratio = Math.min(1, size / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * ratio));
    canvas.height = Math.max(1, Math.round(h * ratio));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", 0.76);
    if (url.length < 48000) return url;
  }
  throw Error("Frame too large");
}
