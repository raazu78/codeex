"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  AudioLines,
  Camera as CameraIcon,
  Dumbbell,
  ImagePlus,
  LockKeyhole,
  ScanLine,
  Target,
  X,
} from "lucide-react";
import Image from "next/image";
import VoicePanel from "./VoicePanel";
import Orb from "./Orb";
import { MuscleSelector, Preferences } from "./Preferences";
import { Camera, HoldToTalk } from "./Media";

const actions = [
  ["workout", "Build my workout", Dumbbell],
  ["muscles", "Target muscles", Target],
  ["camera", "Preview my form", ScanLine],
] as const;

export default function Coach() {
  const [panel, setPanel] = useState<"workout" | "muscles" | "voice" | null>(
    null,
  );
  const [camera, setCamera] = useState(false);
  const [draft, setDraft] = useState("");
  const [notice, notify] = useState("");
  const [image, setImage] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const history = useRef<HTMLDivElement>(null);

  useEffect(
    () => () => {
      if (image) URL.revokeObjectURL(image);
    },
    [image],
  );
  useEffect(() => {
    const hide = () => setCamera(false);
    window.addEventListener("pagehide", hide);
    return () => window.removeEventListener("pagehide", hide);
  }, []);
  useEffect(() => {
    history.current?.scrollTo(0, 0);
  }, [panel]);
  function close() {
    setPanel(null);
  }
  const [targets, save] = useState({ choices: {}, avoid: "" });
  function send() {
    if (draft.trim())
      notify("Chat offline. Your draft is still here. Nothing was sent.");
  }
  return (
    <main className="flex flex-col h-dvh">
      <header className="flex items-center justify-between">
        <div className="brand flex items-center gap-3">
          <Dumbbell size={30} strokeWidth={2.5} />
          Gym Coach
        </div>
        <span className="status" role="status">
          Chat offline
        </span>
      </header>
      <div className={camera ? "workspace split" : "workspace"}>
        {camera && <Camera close={() => setCamera(false)} />}
        <div className="conversation">
          <div ref={history} className="history">
            {panel === "workout" ? (
              <Preferences targets={targets} save={save} close={close} />
            ) : panel === "muscles" ? (
              <MuscleSelector
                targets={targets}
                save={(value) => {
                  save(value);
                  setPanel("workout");
                }}
                close={close}
              />
            ) : panel === "voice" ? (
              <VoicePanel close={close} />
            ) : (
              <section className="welcome">
                <Orb />
                <h1>
                  Let’s get moving<span>.</span>
                </h1>
                <p>What would you like to work on today?</p>
                <div className="actions">
                  {actions.map(([key, title, Icon]) => (
                    <button
                      key={key}
                      onClick={() =>
                        key === "camera" ? setCamera(!camera) : setPanel(key)
                      }
                    >
                      <Icon />
                      <span>
                        {key === "camera" && camera ? "Close preview" : title}
                      </span>
                      <ArrowUpRight size={17} />
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
          <footer>
            <div className="notice" role="status">
              {notice}
            </div>
            <div className="composer">
              {image && (
                <div className="flex gap-2 items-center mb-2">
                  <Image
                    src={image}
                    alt="Selected attachment"
                    unoptimized
                    width={50}
                    height={50}
                    className="rounded-xl size-12 object-cover"
                    onError={() => {
                      setImage("");
                      notify("Cannot preview this image.");
                    }}
                  />
                  <small>Private preview only · Upload unavailable</small>
                  <button
                    aria-label="Remove image"
                    onClick={() => setImage("")}
                  >
                    <X />
                  </button>
                </div>
              )}
              <textarea
                rows={1}
                ref={input}
                placeholder="Message your coach…"
                aria-label="Message your coach"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <div className="toolbar flex items-center">
                <input
                  ref={file}
                  hidden
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    e.target.value = "";
                    if (!selected) return;
                    if (!selected.type.startsWith("image/") || !selected.size)
                      return notify("Choose a valid image.");
                    notify("");
                    setImage(URL.createObjectURL(selected));
                  }}
                />
                <button
                  aria-label="Preview image"
                  title="Preview image"
                  onClick={() => file.current?.click()}
                >
                  <ImagePlus />
                </button>
                <button
                  title="Camera"
                  aria-label="Camera"
                  aria-pressed={camera}
                  onClick={() => setCamera(!camera)}
                >
                  <CameraIcon />
                </button>
                <HoldToTalk notify={notify} />
                <button
                  className="voice ml-auto"
                  aria-pressed={panel === "voice"}
                  onClick={() => setPanel(panel === "voice" ? null : "voice")}
                >
                  <AudioLines />
                  Live voice
                </button>
                <button
                  className="send"
                  disabled={!draft.trim()}
                  aria-label="Send message"
                  onClick={send}
                >
                  <ArrowUp />
                </button>
              </div>
            </div>
            <small className="privacy">
              <LockKeyhole size={13} />
              Your drafts and media stay on this device
            </small>
          </footer>
        </div>
      </div>
    </main>
  );
}
