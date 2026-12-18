"use client";
import { useRef, useState } from "react";
import { Camera as Lens, ImagePlus, Video, VideoOff, X } from "lucide-react";
import { jpeg, useCamera } from "../hooks/use-camera";
import "./camera.css";

type Props = { onCapture: (imageDataUrl: string) => void | Promise<void> };

export function Camera({ onCapture }: Props) {
  const { videoRef, start, stop, status, error } = useCamera();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const live = status === "live";
  const waiting = status === "starting";

  async function capture(photo?: File) {
    setMessage("");
    if (photo && (!/^image\/(jpeg|png|webp)$/.test(photo.type) || photo.size > 10485760)) {
      setMessage("Choose a JPEG, PNG or WebP up to 10 MB.");
      return;
    }
    setBusy(true);
    let bitmap: ImageBitmap | undefined;
    let data: string;
    try {
      if (photo) bitmap = await createImageBitmap(photo);
      data = jpeg(bitmap ?? videoRef.current!);
    } catch {
      setMessage("Unable to read this image. Try again.");
      setBusy(false);
      return;
    } finally {
      bitmap?.close();
    }
    try {
      await onCapture(data);
    } catch {
      setMessage("Could not send this image. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="gym-camera" aria-label="Camera">
    <div className="gc-screen">
      <video ref={videoRef} muted playsInline />
      <span className="gc-status" role="status"><i className={live ? "gc-live" : ""}/>
        {live ? "Live" : waiting ? "Connecting" : "Camera off"}
      </span>
      <div className="gc-frame" aria-hidden><i/><i/><i/><i/></div>
      {!live && <div className="gc-empty">
        <span><VideoOff size={32} strokeWidth={1.7}/></span>
        <strong>{waiting ? "Connecting…" : "Camera is off"}</strong>
        <small>{waiting ? "Allow camera access in your browser." : "Start the camera to see your preview."}</small>
      </div>}
      {live && <button className="gc-close" onClick={stop} aria-label="Stop camera" title="Stop camera"><X/></button>}
    </div>
    <div className="gc-buttons">
      <button disabled={busy} onClick={() => {
        setMessage("");
        if (live) void capture();
        else if (waiting) stop();
        else void start();
      }}>
        {live ? <Lens/> : waiting ? <X/> : <Video/>}
        {live ? "Look at me" : waiting ? "Cancel" : "Start camera"}
      </button>
      <button disabled={busy} onClick={() => file.current?.click()}><ImagePlus/> Upload photo</button>
      <input hidden ref={file} type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
        const photo = event.target.files?.[0];
        event.target.value = "";
        if (photo) void capture(photo);
      }}/>
    </div>
    {(message || error) && <p role="alert">{message || error}</p>}
  </section>;
}
export default Camera;
