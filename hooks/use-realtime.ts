"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Session, initial } from "@/lib/realtime/session";
import type {
  Realtime,
  UseRealtimeOptions,
  RealtimeState,
} from "@/lib/realtime/types";

export function useRealtime(options: UseRealtimeOptions = {}): Realtime {
  const latest = useRef(options);
  const current = useRef<Session | null>(null);
  const [state, setState] = useState(initial);
  useEffect(() => {
    latest.current = options;
  }, [options]);
  useEffect(
    () => () => {
      const old = current.current;
      current.current = null;
      old?.close();
    },
    [],
  );
  const actions = useMemo<Omit<Realtime, keyof RealtimeState>>(() => {
    function session() {
      if (!current.current) {
        const next: Session = new Session(
          (s) => {
            if (current.current === next) setState(s);
          },
          () => latest.current,
        );
        current.current = next;
      }
      return current.current;
    }
    return {
      connect() {
        if (
          ["disconnected", "error"].includes(session().state.connectionStatus)
        )
          current.current = null;
        return session().connect();
      },
      async disconnect() {
        current.current?.close();
      },
      async sendText(text) {
        session().submit(text);
      },
      async sendImage(url, prompt = "", opts) {
        session().submit(prompt, url, opts?.requestResponse);
      },
      setMode(mode) {
        return session().setMode(mode);
      },
      async startPushToTalk() {
        session().start();
      },
      async stopPushToTalk() {
        session().discard(true);
      },
      async cancelPushToTalk() {
        session().discard();
      },
      setMuted(muted) {
        session().mute(muted);
      },
      async interrupt() {
        session().interrupt();
      },
    };
  }, []);
  return { ...state, ...actions };
}
