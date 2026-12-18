"use client";
import { useEffect, useRef, useState } from "react";
import { Film, Upload, Sparkles } from "lucide-react";
import "./video-review.css";

export default function VideoReview({ offline }: { offline: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [clip, setClip] = useState<{file: File; url: string}>();
  const [exercise, setExercise] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [warning, setWarning] = useState(false);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);

  function select(file?: File) {
    setFeedback("");
    setWarning(false);
    setReady(false);
    setError("");
    setClip(undefined);
    if (!file) return;
    if (file.type !== "video/mp4" || file.size > 30 * 1024 * 1024) {
      setError("Choose an MP4 file up to 30 MB.");
      return;
    }
    setClip({file, url: URL.createObjectURL(file)});
  }

  async function review() {
    if (!ready || !clip || offline || busy) return;
    setBusy(true);
    setError("");
    setWarning(false);
    setFeedback("");
    const body = new FormData();
    body.set("video", clip.file, "exercise.mp4");
    body.set("exercise", exercise.trim());
    try {
      const response = await fetch("/api/video", { method: "POST", body });
      setWarning(response.headers.has("X-Video-Cleanup"));
      const data = await response.json();
      if (response.ok) setFeedback(data.feedback);
      else setError(data.error);
    } catch {
      setError("The server did not return a review. Check your connection or try a smaller clip.");
    } finally { setBusy(false); }
  }

  return <article className="review">
    <section>
      {clip ? <video key={clip.url} src={clip.url} controls muted playsInline preload="metadata"
        onLoadedMetadata={event => {
          const duration = event.currentTarget.duration;
          if (!(duration > 0 && duration <= 30)) setError("Choose a clip up to 30 seconds long.");
          else setReady(true);
        }}
        onError={() => { setReady(false); setError("Cannot play this clip. Try H.264 MP4."); }}/>
        : <div className="clip-empty"><Film size={44}/><strong>Show one complete rep</strong>
          <span>MP4 · Up to 30 seconds · 30 MB max</span></div>}
      <input hidden ref={input} type="file" accept="video/mp4" onChange={event => {
        const file = event.target.files?.[0];
        if (file) select(file);
        event.target.value = "";
      }}/>
      <div className="clip-buttons">
        <button disabled={busy} onClick={() => input.current?.click()}><Upload size={19}/>{clip ? "Replace video" : "Choose video"}</button>
        {clip && <button disabled={busy} onClick={() => select()}>Remove</button>}
      </div>
    </section>
    <aside>
      <h2><Sparkles/> Astra video review</h2>
      <label>Exercise<input placeholder="e.g. Barbell squat" maxLength={80} disabled={busy}
        value={exercise} onChange={e => { setExercise(e.target.value); setFeedback(""); }}/></label>
      <p>{offline ? "Offline preview only. Open the Next.js app for analysis." :
        "Analyze video sends the full clip, including audio, to OpenAI. API charges apply. We request deletion after review and set a one-hour file expiry."}</p>
      <button className="analyze" disabled={busy || offline || !ready || !exercise.trim()} onClick={review}>
        {busy ? "Reviewing movement…" : "Analyze video"}
      </button>
      <div aria-live="polite">
        {error && <p role="alert">{error}</p>}
        {warning && <p>File deletion unconfirmed. Check your OpenAI Files dashboard.</p>}
        {feedback && <><h3>Coach feedback</h3><p>{feedback}</p></>}
      </div>
    </aside>
  </article>;
}
