"use client";

import { useRef, useState } from "react";

export function useCoachAudio() {
  const ref = useRef<HTMLAudioElement>(null);
  const [sound, setSound] = useState<"on" | "off" | "blocked">("on");

  function play(audio: HTMLAudioElement) {
    const source = audio.srcObject;
    audio.muted = false;
    setSound("on");
    void audio.play().catch(() => {
      if (audio.srcObject === source && !audio.muted) setSound("blocked");
    });
  }

  function attach(track: MediaStreamTrack | null) {
    const audio = ref.current;
    if (!audio) return;
    audio.pause();
    audio.srcObject = track ? new MediaStream([track]) : null;
    if (track) play(audio);
    else setSound("on");
  }

  function toggle() {
    const audio = ref.current;
    if (!audio?.srcObject) return;
    if (sound !== "on" || audio.paused) play(audio);
    else {
      audio.muted = true;
      setSound("off");
    }
  }

  return { ref, attach, sound, toggle };
}
