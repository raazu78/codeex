import { parseEvent, transcript, type ServerEvent } from "./events";
import { callSchema, dispatch } from "./tools";
import type {
  Mode,
  RealtimeState,
  UseRealtimeOptions,
  RealtimeError,
} from "./types";
import { vad } from "./instructions";

export const initial: RealtimeState = {
  connectionStatus: "idle",
  conversationStatus: "idle",
  messages: [],
  mode: "automatic",
  isMuted: false,
  isRecording: false,
  error: null,
};
function problem(
  code: string,
  message: string,
  recoverable = true,
): RealtimeError {
  return { code, message, recoverable };
}
export class Session {
  state = initial;
  private pc?: RTCPeerConnection;
  private channel?: RTCDataChannel;
  private audio?: HTMLAudioElement;
  private stream?: MediaStream;
  private life = new AbortController();
  private active?: string;
  private playing?: string;
  private requested = false;
  private cancelled = new Set<string>();
  private seen = new Set<string>();
  private chain = 0;
  private turn = 0;
  private pressed = 0;
  private pendingCommit?: ReturnType<typeof setTimeout>;
  private waitingForMicrophone = false;
  private clearCommit() {
    clearTimeout(this.pendingCommit);
    this.pendingCommit = undefined;
  }
  private updating?: { mode: Mode; finish: () => void };
  private ready?: () => void;
  private connecting?: Promise<void>;
  constructor(
    private publish: (s: RealtimeState) => void,
    private options: () => UseRealtimeOptions,
  ) {}
  private patch(next: Partial<RealtimeState>) {
    this.state = { ...this.state, ...next };
    this.publish(this.state);
  }
  private report(error: RealtimeError) {
    this.patch({ error });
    this.options().onError?.(error);
    return error;
  }
  private fail = (error: RealtimeError) => {
    if (this.life.signal.aborted) return;
    this.close(error);
    this.options().onError?.(error);
  };
  close(error?: RealtimeError) {
    if (this.life.signal.aborted) return;
    this.life.abort();
    this.clearCommit();
    this.ready?.();
    this.pressed = 0;
    this.patch({ connectionStatus: "disconnecting" });
    this.stream?.getTracks().forEach((t) => t.stop());
    this.channel?.close();
    this.pc?.close();
    this.options().onAudio?.(null);
    if (this.audio) {
      this.audio.pause();
      this.audio.srcObject = null;
    }
    this.patch({
      ...initial,
      connectionStatus: error ? "error" : "disconnected",
      error: error ?? null,
      messages: this.state.messages.map((m) =>
        m.status === "streaming" ? { ...m, status: "error" } : m,
      ),
    });
  }
  private async bounded<T>(work: Promise<T>, ms: number) {
    const { signal } = this.life;
    let abort = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const stop = new Promise<never>((_, reject) => {
        abort = () =>
          reject(this.state.error ?? problem("closed", "Session closed."));
        timer = setTimeout(
          () =>
            reject(
              problem(
                "timeout",
                this.waitingForMicrophone
                  ? "Microphone permission is still pending. Allow access in the browser and retry."
                  : "Realtime connection or update timed out.",
              ),
            ),
          ms,
        );
        signal.addEventListener("abort", abort);
        if (signal.aborted) abort();
      });
      return await Promise.race([work, stop]);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
  }
  connect() {
    if (this.connecting) return this.connecting;
    this.patch({ connectionStatus: "connecting" });
    this.connecting = this.bounded(this.open(), 30000).catch((e) => {
      const error =
        this.state.error ??
        (e?.name === "NotAllowedError"
          ? problem("permission", "Allow microphone access and retry.")
          : e?.name === "NotFoundError"
            ? problem("microphone", "No microphone found.")
            : typeof e?.recoverable === "boolean"
              ? e
              : problem("connection", "WebRTC negotiation failed."));
      this.fail(error);
      throw error;
    });
    return this.connecting;
  }
  private async open() {
    if (typeof window === "undefined" || !window.isSecureContext)
      throw problem("secure", "Use HTTPS or localhost.", false);
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof RTCPeerConnection === "undefined"
    )
      throw problem("browser", "WebRTC unavailable.", false);
    const { signal } = this.life;
    this.waitingForMicrophone = true;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } finally {
      this.waitingForMicrophone = false;
    }
    if (signal.aborted) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    const track = stream.getAudioTracks()[0];
    if (!track) throw problem("microphone", "Audio track missing.");
    track.enabled = false;
    const pc = (this.pc = new RTCPeerConnection());
    const lost = () =>
      this.fail(
        problem(
          "closed",
          "Realtime transport closed. Reconnect for a new session.",
        ),
      );
    track.addEventListener("ended", lost, { signal });
    pc.addEventListener(
      "track",
      (e) => {
        if (e.track.kind !== "audio") return;
        const { onAudio } = this.options();
        if (onAudio) return onAudio(e.track);
        const audio = (this.audio ??= new Audio());
        audio.srcObject = e.streams[0] ?? new MediaStream([e.track]);
        audio
          .play()
          .catch(() =>
            this.fail(
              problem("autoplay", "Allow audio playback and reconnect."),
            ),
          );
      },
      { signal },
    );
    pc.addTrack(track, stream);
    const dc = (this.channel = pc.createDataChannel("oai-events"));
    const ready = new Promise<void>((resolve) => {
      this.ready = resolve;
    });
    const check = () => {
      if (["failed", "closed", "disconnected"].includes(pc.connectionState))
        lost();
      else if (pc.connectionState === "connected" && dc.readyState === "open")
        this.ready?.();
    };
    pc.addEventListener("connectionstatechange", check, { signal });
    dc.addEventListener("open", check, { signal });
    dc.addEventListener("close", lost, { signal });
    dc.addEventListener("error", lost, { signal });
    dc.addEventListener(
      "message",
      (e) => {
        const event = parseEvent(e.data);
        if (event)
          this.receive(event).catch(() =>
            this.fail(problem("protocol", "Realtime event processing failed.")),
          );
      },
      { signal },
    );
    window.addEventListener("blur", () => this.discard(), { signal });
    window.addEventListener("pagehide", () => this.close(), { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) this.discard();
      },
      { signal },
    );
    const offer = await pc.createOffer();
    signal.throwIfAborted();
    await pc.setLocalDescription(offer);
    signal.throwIfAborted();
    // The calls endpoint receives a complete offer; it does not trickle
    // browser ICE candidates after the SDP exchange.
    await this.bounded(
      new Promise<void>((resolve) => {
        const check = () => {
          if (pc.iceGatheringState !== "complete") return;
          pc.removeEventListener("icegatheringstatechange", check);
          resolve();
        };
        pc.addEventListener("icegatheringstatechange", check, { signal });
        check();
      }),
      10000,
    );
    signal.throwIfAborted();
    const localSdp = pc.localDescription?.sdp;
    if (!localSdp)
      throw problem("sdp", "Could not prepare the WebRTC offer.");
    const res = await fetch("/api/realtime", {
      method: "POST",
      headers: { "Content-Type": "application/sdp" },
      body: localSdp,
      signal,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw typeof err?.code === "string" && typeof err.message === "string"
        ? problem(err.code, err.message, err.recoverable)
        : problem("exchange", "Session request failed.");
    }
    const sdp = await res.text();
    signal.throwIfAborted();
    await pc.setRemoteDescription({ type: "answer", sdp });
    await ready;
    signal.throwIfAborted();
    this.patch({ connectionStatus: "connected" });
    this.syncMic();
    if (this.options().greet)
      this.send({
        type: "response.create",
        response: {
          instructions: "Greet the user as Gym Coach and ask what they want to work on today in one short spoken sentence.",
        },
      });
  }
  private syncMic() {
    const t = this.stream?.getAudioTracks()[0];
    if (t)
      t.enabled =
        this.state.connectionStatus === "connected" &&
        !this.updating &&
        !this.state.isMuted &&
        (this.state.mode === "automatic" || !!this.pressed);
  }
  private check() {
    if (
      this.state.connectionStatus !== "connected" ||
      this.channel?.readyState !== "open"
    )
      throw this.report(problem("offline", "Connect first."));
    return this.channel;
  }
  private encode(event: object) {
    const dc = this.check();
    const data = JSON.stringify(event);
    const size = new TextEncoder().encode(data).length;
    if (size > Math.min(this.pc?.sctp?.maxMessageSize || 65536, 262144))
      throw this.report(
        problem(
          "size",
          "Message too large. Compress the image or shorten text.",
        ),
      );
    if (dc.bufferedAmount + size > 524288)
      throw this.report(problem("busy", "Channel busy. Retry shortly."));
    return { dc, data };
  }
  private send(event: object) {
    const { dc, data } = this.encode(event);
    try {
      dc.send(data);
    } catch {
      throw this.report(problem("send", "Could not send realtime event."));
    }
  }
  private request() {
    this.send({ type: "response.create" });
    this.requested = true;
    this.patch({ conversationStatus: "thinking" });
  }
  private finish(ids: string[], failed: boolean) {
    this.patch({
      messages: this.state.messages.map((m) =>
        ids.includes(m.id)
          ? { ...m, status: failed ? "error" : "complete" }
          : m,
      ),
    });
  }
  private async receive(e: ServerEvent) {
    const { type, response: r, response_id: id } = e;
    const messages = transcript(this.state.messages, e, Date.now());
    if (messages !== this.state.messages) this.patch({ messages });
    switch (type) {
      case "session.updated": {
        const vad = e.session?.audio?.input?.turn_detection;
        if (
          this.updating &&
          (this.updating.mode === "automatic"
            ? vad?.type === "server_vad"
            : vad === null)
        )
          this.updating.finish();
        break;
      }
      case "input_audio_buffer.committed":
        if (this.pendingCommit) {
          this.clearCommit();
          this.request();
        }
        break;
      case "input_audio_buffer.speech_started":
        if (this.state.mode !== "automatic" || this.updating) return;
        this.turn++;
        this.chain = 0;
        this.patch({ conversationStatus: "listening", isRecording: true });
        break;
      case "input_audio_buffer.speech_stopped":
        if (this.state.mode !== "automatic" || this.updating) return;
        this.patch({ conversationStatus: "thinking", isRecording: false });
        break;
      case "conversation.item.input_audio_transcription.failed":
        this.report(problem("transcription", "Voice transcription failed."));
        break;
      case "response.created":
        if (r) {
          this.active = r.id;
          this.requested = false;
          if (!this.state.isRecording)
            this.patch({ conversationStatus: "thinking" });
        }
        break;
      case "output_audio_buffer.started":
        this.playing = id;
        if (!this.state.isRecording)
          this.patch({ conversationStatus: "speaking" });
        break;
      case "output_audio_buffer.cleared":
      case "output_audio_buffer.stopped":
        if (!id || id === this.playing) {
          this.playing = undefined;
          if (this.state.conversationStatus === "speaking")
            this.patch({
              conversationStatus:
                this.active || this.requested ? "thinking" : "idle",
            });
        }
        break;
      case "response.done": {
        if (!r) return;
        if (this.active === r.id) this.active = undefined;
        const failed = this.cancelled.delete(r.id) || r.status !== "completed";
        const output = r.output ?? [];
        this.finish(
          output.flatMap((o) =>
            o && typeof o === "object" && "id" in o && typeof o.id === "string"
              ? [o.id]
              : [],
          ),
          failed,
        );
        if (r.status === "failed" || r.status === "incomplete")
          this.report(problem("response", "Coach response incomplete."));
        if (
          !this.playing &&
          !this.state.isRecording &&
          !this.requested &&
          !this.active
        )
          this.patch({ conversationStatus: "idle" });
        if (failed) return;
        const calls = output.flatMap((o) => {
          const c = callSchema.safeParse(o).data;
          if (!c || this.seen.has(c.call_id)) return [];
          this.seen.add(c.call_id);
          return [c];
        });
        if (!calls.length) return;
        const turn = this.turn;
        this.patch({ conversationStatus: "tool-running" });
        const capped = ++this.chain > 4;
        for (const c of calls) {
          const result = capped
            ? { success: false, error: "Tool limit reached." }
            : await dispatch(c, this.options(), this.life.signal);
          if (this.life.signal.aborted) return;
          if (!result.success)
            this.report(problem("tool", result.error ?? "Tool failed."));
          this.send({
            type: "conversation.item.create",
            item: {
              type: "function_call_output",
              call_id: c.call_id,
              output: JSON.stringify(result),
            },
          });
        }
        if (turn === this.turn && !this.active && !this.requested) {
          if (capped) this.patch({ conversationStatus: "idle" });
          else this.request();
        }
        break;
      }
      case "error": {
        this.clearCommit();
        const code = e.error?.code ?? "protocol";
        if (code === "session_expired" || this.updating)
          return this.fail(
            problem(code, "Session ended or mode change failed. Reconnect."),
          );
        this.requested = false;
        if (!this.playing && !this.state.isRecording)
          this.patch({ conversationStatus: "idle" });
        this.report(
          problem(code, "Realtime request rejected. Check input or retry."),
        );
        break;
      }
    }
  }
  interrupt() {
    this.check();
    this.clearCommit();
    this.turn++;
    this.chain = 0;
    if (this.active || this.requested) {
      this.send({ type: "response.cancel", response_id: this.active });
      if (this.active) this.cancelled.add(this.active);
      this.active = undefined;
      this.requested = false;
    }
    if (this.playing) {
      this.send({ type: "output_audio_buffer.clear" });
      this.playing = undefined;
    }
    if (!this.state.isRecording) this.patch({ conversationStatus: "idle" });
  }
  async setMode(mode: Mode) {
    this.check();
    if (this.updating)
      throw this.report(problem("busy", "Wait for the mode change."));
    if (this.state.mode === mode) return;
    this.discard();
    this.interrupt();
    const ack = new Promise<void>((finish) => {
      this.updating = { mode, finish };
    });
    this.syncMic();
    try {
      this.send({ type: "input_audio_buffer.clear" });
      this.send({
        type: "session.update",
        session: {
          type: "realtime",
          audio: {
            input: { turn_detection: mode === "automatic" ? vad : null },
          },
        },
      });
      await this.bounded(ack, 5000);
      this.life.signal.throwIfAborted();
      this.patch({ mode, isRecording: false, conversationStatus: "idle" });
    } catch (e) {
      this.fail(problem("mode", "Mode update failed. Reconnect."));
      throw e;
    } finally {
      this.updating = undefined;
      this.syncMic();
    }
  }
  mute(isMuted: boolean) {
    if (isMuted) this.discard();
    this.patch({ isMuted });
    this.syncMic();
  }
  start() {
    this.check();
    if (this.pressed) return;
    if (this.pendingCommit)
      throw this.report(
        problem("busy", "Wait for the previous recording to finish."),
      );
    if (
      this.state.mode !== "push-to-talk" ||
      this.state.isMuted ||
      this.updating
    )
      throw this.report(
        problem("mode", "Select push-to-talk and unmute first."),
      );
    this.interrupt();
    this.send({ type: "input_audio_buffer.clear" });
    this.pressed = Date.now();
    this.syncMic();
    this.patch({ isRecording: true, conversationStatus: "listening" });
  }
  discard(commit = false) {
    if (!this.pressed) return;
    const elapsed = Date.now() - this.pressed;
    this.pressed = 0;
    this.syncMic();
    this.patch({ isRecording: false, conversationStatus: "idle" });
    if (commit && elapsed >= 200) {
      this.send({ type: "input_audio_buffer.commit" });
      this.patch({ conversationStatus: "thinking" });
      // Empty buffers produce an error instead of a committed item.
      this.pendingCommit = setTimeout(
        () => this.fail(problem("commit", "Voice turn timed out. Reconnect.")),
        5000,
      );
    } else {
      this.send({ type: "input_audio_buffer.clear" });
      if (commit) this.report(problem("short", "Hold longer to speak."));
    }
  }
  submit(text: string, image?: string, reply = true) {
    this.check();
    if (this.updating || this.state.isRecording)
      throw this.report(problem("busy", "Finish the current turn first."));
    text = text.trim();
    if ((!text && image === undefined) || text.length > 4000)
      throw this.report(problem("text", "Use 1–4000 characters."));
    if (image !== undefined) {
      if (image.length > 262144)
        throw this.report(problem("size", "Compress the image."));
      if (!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(image))
        throw this.report(problem("image", "Use a JPEG or PNG data URL."));
      let bytes = "";
      try {
        bytes = atob(image.split(",")[1]);
      } catch {
        throw this.report(problem("image", "Invalid image encoding."));
      }
      if (
        !bytes.startsWith(
          image.startsWith("data:image/png")
            ? "\x89PNG\r\n\x1a\n"
            : "\xff\xd8\xff",
        )
      )
        throw this.report(problem("image", "Invalid image data."));
    }
    const id = crypto.randomUUID().replaceAll("-", "");
    const content = [
      ...(image ? [{ type: "input_image", image_url: image }] : []),
      ...(text ? [{ type: "input_text", text }] : []),
    ];
    const event = {
      type: "conversation.item.create",
      item: { type: "message", id, role: "user", content },
    };
    if (reply) {
      this.encode(event);
      this.interrupt();
    }
    this.send(event);
    this.patch({
      messages: [
        ...this.state.messages,
        {
          id,
          role: "user",
          inputType: image ? "image" : "text",
          content: image ? ("[Image] " + text).trim() : text,
          status: "complete",
          createdAt: Date.now(),
        },
      ],
    });
    if (reply) this.request();
  }
}
