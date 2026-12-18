"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";

const eventSchema = z.object({
  type: z.string(),
  delta: z.string().optional(),
});
const serverError = z.object({ message: z.string().max(250) });

export function useLiveForm(
  onEnd: (message: string) => void,
  onAudio: (track: MediaStreamTrack | null) => void,
) {
  const [phase, setPhase] = useState<"off" | "connecting" | "sharing">("off");
  const [caption, setCaption] = useState("");
  const current = useRef<((message?: string) => void) | null>(null);
  useEffect(() => () => current.current?.(), []);

  async function start(
    camera: MediaStreamTrack,
    setStartError: (message: string) => void,
  ) {
    if (current.current) return;
    setStartError("");
    let sharing = false;
    const controller = new AbortController();
    const { signal } = controller;
    let peer: RTCPeerConnection | undefined;
    let events: RTCDataChannel | undefined;
    let mic: MediaStream | undefined;
    const timer = setTimeout(
      () =>
        end(
          mic
            ? "Live connection timed out. Check your network and retry."
            : "Allow microphone access and try again.",
        ),
      30000,
    );

    function end(message = "") {
      if (signal.aborted) return;
      controller.abort();
      clearTimeout(timer);
      current.current = null;
      mic?.getTracks().forEach((track) => track.stop());
      const retry =
        !!message &&
        !sharing &&
        camera.readyState === "live" &&
        !document.hidden;
      if (!retry) camera.stop();
      onAudio(null);
      try {
        if (events?.readyState === "open")
          events.send(JSON.stringify({ type: "session.close" }));
      } catch {
        // The channel may close during teardown.
      }
      peer?.close();
      setPhase("off");
      setCaption("");
      if (retry) setStartError(message);
      else onEnd(message);
    }

    current.current = end;
    setPhase("connecting");
    const lost = () => end("Live connection lost. Please try again.");
    const stop = () => end();
    window.addEventListener("pagehide", stop, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) stop();
      },
      { signal },
    );
    camera.addEventListener("ended", lost, { signal });
    try {
      if (
        camera.readyState !== "live" ||
        typeof RTCPeerConnection === "undefined"
      )
        return end("Live coaching requires a working camera and WebRTC.");
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (signal.aborted) {
        mic.getTracks().forEach((track) => track.stop());
        return;
      }
      const track = mic.getAudioTracks()[0];
      if (!track || track.readyState !== "live") return lost();
      track.enabled = false;
      track.addEventListener("ended", lost, { signal });
      const pc = (peer = new RTCPeerConnection());
      pc.addTrack(track, mic);
      const video = pc.addTransceiver("video", { direction: "sendonly" });
      pc.onconnectionstatechange = () => {
        if (["disconnected", "failed", "closed"].includes(pc.connectionState))
          lost();
      };
      pc.ontrack = ({ track }) => {
        if (signal.aborted || track.kind !== "audio") return;
        onAudio(track);
      };
      const channel = (events = pc.createDataChannel("oai-events"));
      channel.onclose = lost;
      channel.onerror = lost;
      channel.onmessage = async ({ data }) => {
        if (signal.aborted || typeof data !== "string") return;
        try {
          const event = eventSchema.parse(JSON.parse(data));
          if (event.type === "session.started") {
            if (video.currentDirection !== "sendonly")
              return end(
                "Video unavailable. Try a browser with H.264 support.",
              );
            await video.sender.replaceTrack(camera);
            if (signal.aborted) return;
            sharing = true;
            track.enabled = true;
            clearTimeout(timer);
            setPhase("sharing");
          } else if (event.type === "session.input_transcript.delta") {
            setCaption("");
          } else if (
            event.type === "session.output_transcript.delta" &&
            event.delta
          ) {
            setCaption((previous) => (previous + event.delta).slice(-180));
          } else if (
            event.type === "session.closed" ||
            event.type === "error"
          ) {
            end("Live session ended. Please try again.");
          }
        } catch {
          end("Could not start or maintain live video.");
        }
      };
      await pc.setLocalDescription(await pc.createOffer());
      signal.throwIfAborted();
      if (pc.iceGatheringState !== "complete") {
        await new Promise<void>((resolve) => {
          signal.addEventListener("abort", () => resolve(), { once: true });
          pc.addEventListener(
            "icegatheringstatechange",
            () => {
              if (pc.iceGatheringState === "complete") resolve();
            },
            { signal },
          );
        });
      }
      signal.throwIfAborted();
      const sdp = pc.localDescription?.sdp;
      if (!sdp || !/^a=rtpmap:\d+ H264\/90000/im.test(sdp))
        return end(
          "Live video needs H.264. Try another browser or use snapshots.",
        );
      const res = await fetch("/api/realtime?mode=form", {
        method: "POST",
        headers: { "Content-Type": "application/sdp" },
        body: sdp,
        signal,
      });
      if (!res.ok) {
        const error = serverError.safeParse(await res.json()).data;
        return end(error?.message ?? "Could not start Live Form Coach.");
      }
      const answer = await res.text();
      signal.throwIfAborted();
      await pc.setRemoteDescription({ type: "answer", sdp: answer });
    } catch {
      end(
        mic
          ? "Live video connection failed. Check your network and retry."
          : "Check microphone access and try again.",
      );
    }
  }
  return { phase, caption, start, stop: () => current.current?.() };
}
