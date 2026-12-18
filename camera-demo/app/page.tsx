"use client";
import { useState } from "react";
import { ShieldCheck, LockKeyhole, ScanLine, Trash2, CircleCheck } from "lucide-react";
import Camera from "../components/camera";
import VideoReview from "../components/video-review";
import "./page.css";

export default function Page() {
  const [video, setVideo] = useState(false);
  const [photo, setPhoto] = useState("");
  const offline = typeof document !== "undefined" && !!document.querySelector("main-root");
  const [feedback, setFeedback] = useState("");
  const [pending, setPending] = useState(false);

  async function analyze(image: string) {
    setPhoto(image);
    if (offline) return;
    setPending(true);
    setFeedback("Checking your posture…");
    try {
      const response = await fetch("/api/posture", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({image})
      });
      const result = await response.json();
      setFeedback(response.ok ? result.feedback : result.error);
    } catch {
      setFeedback("Unable to reach the coach. Check your server and retry.");
    } finally {
      setPending(false);
    }
  }
  return <>
    <header><div><b><i/>GYM AI</b><span><ShieldCheck size={17}/> {video ? "Video" : "Single frame"}</span></div></header>
    <main>
      <h1>Form check<span>.</span></h1>
      <div className="modes"><button aria-pressed={!video} onClick={() => setVideo(false)}>Camera</button><button aria-pressed={video} disabled={pending} onClick={() => setVideo(true)}>Video review</button></div>
      {video ? <VideoReview offline={offline}/> : <>
      <p>{offline ? "Offline preview only. Run the Next.js app for AI feedback." : "Look at me and Upload photo each send one image to OpenAI for posture feedback. API charges apply."}</p>
      <article>
        <Camera onCapture={analyze}/>
        <aside aria-live="polite">
          {photo ? <>
            <h2><CircleCheck/> {offline ? "Preview" : "Coach feedback"}</h2>
            {/* Local data URL in the offline HTML build cannot use Next image optimization. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo} alt="Captured frame" />
            <p>{feedback}</p>
            <button disabled={pending} onClick={() => setPhoto("")}><Trash2 size={17}/> Clear result</button>
          </> : <>
            <h2><ScanLine/> Camera setup</h2>
            <svg className="guide" viewBox="0 0 300 164" aria-hidden="true">
              <path d="M56 145h188" stroke="#e5c4b8"/>
              <path d="M85 45V22h23m84 0h23v23m0 73v23h-23m-84 0H85v-23" stroke="#f86332" fill="none" strokeWidth="2.5"/>
              <g fill="#28272b" stroke="#28272b" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="150" cy="33" r="10"/>
                <path d="M150 58v25" strokeWidth="28"/>
                <path d="M150 53h-16l-23 32m39-32h16l23 32" strokeWidth="11"/>
                <path d="M143 86l-9 24-5 25m28-49 9 24 5 25" strokeWidth="14"/>
                <path d="M130 138h-9m49 0h9" strokeWidth="9"/>
              </g>
              <path d="M111 85l23-32h32l23 32m-55-32 9 33h14l9-33m-23 33-9 24-5 25m28-49 9 24 5 25" stroke="#ff926e" fill="none" strokeWidth="1.5"/>
              {[[134,53],[166,53],[143,86],[157,86],[134,110],[166,110]].map(([x,y])=><circle key={x} cx={x} cy={y} r="3" fill="#ff6735"/>)}
            </svg>
            <ol>
              <li>Place your camera on a stable surface at hip height.</li>
              <li>Keep your whole body in view, including your feet.</li>
              <li><div>Press <strong>Look at me</strong> to capture a single frame.</div></li>
            </ol>
          </>}
        </aside>
      </article>
      </>}
      <footer><LockKeyhole size={16}/> {video ? "Use a stable side view with your whole body in frame. Only share footage you have permission to use." : "The live preview stays on your device. A snapshot cannot assess a full movement or diagnose injuries."}</footer>
    </main>
  </>;
}
