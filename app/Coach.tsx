"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  AudioLines,
  Camera as CameraIcon,
  Dumbbell,
  House,
  Volume2,
  VolumeX,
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
import { Camera } from "./Media";
import Conversation from "./Conversation";
import { useRealtime } from "@/hooks/use-realtime";
import { useCoachAudio } from "@/hooks/use-coach-audio";
import { useLiveForm } from "@/hooks/use-live-form";
import { jpeg } from "@/hooks/use-camera";
import { emptyProfile, updateFitnessProfile } from "@/lib/fitness/profile";
import type { FitnessProfile, WorkoutPlan } from "@/types/fitness";
import type { Targets } from "./workout";

const actions = [
  ["workout", "Build my workout", Dumbbell],
  ["muscles", "Target muscles", Target],
  ["camera", "Live Form Coach", ScanLine],
] as const;

export default function Coach() {
  const [panel, setPanel] = useState<"workout" | "muscles" | null>(null);
  const [camera, setCamera] = useState(false);
  const [draft, setDraft] = useState("");
  const [notice, notify] = useState("");
  const [home, setHome] = useState(false);
  const { ref: audioRef, sound, attach, toggle } = useCoachAudio();
  const form = useLiveForm((message) => {
    setCamera(false);
    notify(message);
  }, attach);
  const coaching = form.phase !== "off";
  const [image, setImage] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const history = useRef<HTMLDivElement>(null);

  const profile = useRef<Partial<FitnessProfile>>(emptyProfile);
  const latestPlan = useRef<WorkoutPlan | undefined>(undefined);
  const [position, setPosition] = useState(0);
  const [plan, setPlan] = useState<WorkoutPlan>();
  const [targets, save] = useState<Targets>({ choices: {}, avoid: "" });
  const [preparing, setPreparing] = useState(false);
  const selection = useRef(0);
  function showPlan(value: WorkoutPlan) {
    notify("");
    setHome(false);
    setPosition(realtime.messages.length);
    latestPlan.current = value;
    setPlan(value);
    setPanel(null);
  }
  const realtime = useRealtime({
    onAudio: attach,
    greet: true,
    getProfile: () => profile.current,
    getWorkout: () => latestPlan.current,
    onProfileUpdate: (patch) => {
      const updated = updateFitnessProfile(profile.current, patch);
      notify("");
      profile.current = updated;
      const choices: Record<string, string> = {};
      for (const m of updated.preferredMuscles ?? [])
        choices[m[0].toUpperCase() + m.slice(1)] = "Focus on";
      for (const m of updated.excludedMuscles ?? [])
        choices[m[0].toUpperCase() + m.slice(1)] = "Avoid";
      save({ choices, avoid: updated.restrictedMovements?.join(", ") ?? "" });
      return updated;
    },
    onWorkoutGenerated: showPlan,
    onError: (e) => notify(e.message),
  });
  const connected = realtime.connectionStatus === "connected";
  const connecting = realtime.connectionStatus === "connecting";
  const status = connected
    ? realtime.conversationStatus === "idle"
      ? "Connected"
      : realtime.conversationStatus === "tool-running"
        ? "Running fitness tool"
        : realtime.conversationStatus
    : realtime.connectionStatus === "idle"
      ? "Disconnected"
      : realtime.connectionStatus;
  const canSend = connected && !realtime.isRecording && !preparing;
  useEffect(() => {
    const hide = () => {
      selection.current++;
      setCamera(false);
      setImage("");
      setPreparing(false);
    };
    window.addEventListener("pagehide", hide);
    const invalidate = () => {
      selection.current++;
    };
    return () => {
      invalidate();
      window.removeEventListener("pagehide", hide);
    };
  }, []);
  useEffect(() => {
    history.current?.scrollTo(0, 0);
  }, [panel]);
  function close() {
    setPanel(null);
  }
  function goHome() {
    selection.current++;
    form.stop();
    void realtime.disconnect();
    close();
    setCamera(false);
    setImage("");
    setPreparing(false);
    setDraft("");
    notify("");
    setHome(true);
  }
  async function toggleVoice() {
    setHome(false);
    notify("");
    close();
    if (!connected && !connecting) setPosition(0);
    if (connected || connecting) {
      selection.current++;
      setImage("");
      setPreparing(false);
      setCamera(false);
      await realtime.disconnect();
      return;
    }
    try {
      await realtime.connect();
    } catch {
      /* onError displays the reason */
    }
  }
  async function selectPhoto(file: File) {
    if (
      !file.size ||
      file.size > 12 * 1024 * 1024 ||
      !["image/png", "image/jpeg"].includes(file.type)
    )
      return notify("Choose a JPEG or PNG up to 12 MB.");
    const id = ++selection.current;
    setPreparing(true);
    notify("");
    setImage("");
    try {
      const bitmap = await createImageBitmap(file);
      try {
        if (selection.current === id) setImage(jpeg(bitmap));
      } finally {
        bitmap.close();
      }
    } catch {
      if (selection.current === id)
        notify("Could not read this photo. Try a smaller JPEG.");
    } finally {
      if (selection.current === id) setPreparing(false);
    }
  }
  async function send(snapshot?: string) {
    if (!canSend)
      return notify("Start voice and finish speaking before sending.");
    notify("");
    const url = snapshot || image;
    const prompt = snapshot
      ? "Review my visible exercise position in this snapshot."
      : draft;
    if (!url && !prompt.trim()) return;
    try {
      if (url)
        await realtime.sendImage(
          url,
          prompt || "Review my visible exercise position.",
        );
      else await realtime.sendText(prompt);
      if (!snapshot) {
        setDraft("");
        setImage("");
      }
      close();
    } catch {
      /* onError keeps drafts intact */
    }
  }
  const messages: {
    side: "user" | "prompt";
    text: string;
    workout?: WorkoutPlan;
  }[] = realtime.messages.map((m) => ({
    side: m.role === "user" ? ("user" as const) : ("prompt" as const),
    text:
      (m.content || "…") +
      (m.status === "error" ? " · Interrupted or unavailable" : ""),
  }));
  if (plan)
    messages.splice(position, 0, {
      side: "prompt",
      text: "Current workout",
      workout: plan,
    });
  const showHistory = !home && messages.length > 0;
  return (
    <main className="flex flex-col h-dvh">
      <audio ref={audioRef} playsInline />
      <header className="flex items-center justify-between">
        {camera || panel || connected || connecting || showHistory ? (
          <button
            className="brand flex items-center gap-2"
            onClick={goHome}
            title="Return home and end any active call"
          >
            <House size={21} /> Home
          </button>
        ) : (
          <div className="brand flex items-center gap-3">
            <Dumbbell size={30} strokeWidth={2.5} />
            Gym Coach
          </div>
        )}
        {(connected || form.phase === "sharing") && (
          <button
            className="speaker"
            onClick={toggle}
            aria-label={sound === "on" ? "Mute coach" : "Enable coach audio"}
            data-blocked={sound === "blocked"}
          >
            {sound === "on" ? <Volume2 size={18} /> : <VolumeX size={18} />}
            {sound === "blocked"
              ? "Enable sound"
              : sound === "on"
                ? "Sound on"
                : "Sound off"}
          </button>
        )}
        <span
          className="status capitalize"
          data-connected={connected || form.phase === "sharing"}
          role="status"
        >
          {coaching
            ? form.phase === "sharing"
              ? "Sharing video + mic"
              : "Connecting"
            : status}
          {connected && realtime.isMuted ? " · Muted" : ""}
        </span>
      </header>
      <div
        className={
          coaching
            ? "workspace coaching"
            : camera
              ? "workspace split"
              : "workspace"
        }
      >
        {camera && (
          <Camera
            form={form}
            voiceActive={connected || connecting}
            canSend={canSend}
            send={(url) => void send(url)}
            close={() => (coaching ? form.stop() : setCamera(false))}
          />
        )}
        <div className="conversation" inert={coaching}>
          <div ref={history} className="history">
            {panel === "workout" ? (
              <Preferences
                onPlan={(value, workout) => {
                  const current = profile.current;
                  profile.current = updateFitnessProfile(current, {
                    ...value,
                    age: current.age ?? null,
                    heightCm: current.heightCm ?? null,
                    weightKg: current.weightKg ?? null,
                    dietaryPreferences: current.dietaryPreferences ?? [],
                    allergies: current.allergies ?? [],
                  });
                  showPlan(workout);
                }}
                current={profile}
                targets={targets}
                save={save}
                close={close}
              />
            ) : panel === "muscles" ? (
              <MuscleSelector
                targets={targets}
                save={(value) => {
                  save(value);
                  setPanel("workout");
                }}
                close={close}
              />
            ) : showHistory ? (
              <Conversation messages={messages}>
                {!connected && !connecting && (
                  <button
                    className="primary mt-3"
                    onClick={() => setPanel("workout")}
                  >
                    Build another workout
                  </button>
                )}
              </Conversation>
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
                      disabled={
                        key !== "camera" && (connecting || realtime.isRecording)
                      }
                      onClick={() =>
                        key === "camera"
                          ? setCamera(!camera)
                          : connected
                            ? void realtime
                                .sendText(
                                  key === "workout"
                                    ? "Help me build a workout."
                                    : "Help me choose target muscles.",
                                )
                                .catch(() => {})
                            : setPanel(key)
                      }
                    >
                      <Icon />
                      <span>
                        {key === "camera"
                          ? camera
                            ? "Close preview"
                            : connected
                              ? "Preview my form"
                              : title
                          : title}
                      </span>
                      <ArrowUpRight size={17} />
                    </button>
                  ))}
                </div>
                {home && messages.length > 0 && (
                  <button
                    className="mt-3 underline"
                    onClick={() => setHome(false)}
                  >
                    View previous session
                  </button>
                )}
              </section>
            )}
          </div>
          <footer>
            {connected && <VoicePanel session={realtime} />}
            <div className="notice" role="status">
              {preparing ? "Preparing photo…" : notice}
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
                  <small>Ready to send · Snapshot</small>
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
                maxLength={4000}
                placeholder={
                  connected
                    ? "Message your coach…"
                    : "Start voice to chat, or draft a message…"
                }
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
                  accept="image/jpeg,image/png"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    e.target.value = "";
                    if (!selected) return;
                    void selectPhoto(selected);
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

                <button
                  className="voice ml-auto"
                  aria-pressed={connected}
                  onClick={toggleVoice}
                >
                  <AudioLines />
                  {connecting
                    ? "Cancel"
                    : connected
                      ? "End voice"
                      : "Start voice"}
                </button>
                <button
                  className="send"
                  disabled={!canSend || (!draft.trim() && !image)}
                  aria-label="Send message"
                  onClick={() => void send()}
                >
                  <ArrowUp />
                </button>
              </div>
            </div>
            <small className="privacy">
              <LockKeyhole size={13} />
              Voice streams to OpenAI · Photos leave only when sent
            </small>
          </footer>
        </div>
      </div>
    </main>
  );
}
