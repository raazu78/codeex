import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../../lib/realtime/session";
import { parseEvent, transcript } from "../../lib/realtime/events";
import { dispatch } from "../../lib/realtime/tools";
import { POST } from "../../app/api/realtime/route";

test("transcripts accumulate by item and reject malformed events", () => {
  assert.equal(parseEvent("{"), undefined);
  assert.equal(parseEvent('{"type":"unknown","delta":3}'), undefined);
  const event = {
    type: "response.output_audio_transcript.delta",
    item_id: "a",
    delta: "go",
  };
  const messages = transcript(transcript([], event, 1), event, 2);
  assert.equal(messages[0].content, "gogo");
  const done = transcript(
    messages,
    {
      ...event,
      type: "response.output_audio_transcript.done",
      transcript: "Go!",
    },
    3,
  );
  assert.deepEqual(transcript(done, event, 4), done);
  assert.equal(done.length, 1);
  assert.equal(done[0].status, "complete");
});
const sdp =
  "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=fingerprint:sha-256 AB\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
test("route validates requests, sends SDK multipart and hides authentication errors", async (t) => {
  const request = (body = sdp) =>
    new Request("http://localhost/api/realtime", {
      method: "POST",
      headers: {
        origin: "http://localhost",
        host: "localhost",
        "content-type": "application/sdp",
      },
      body,
    });
  const env = { ...process.env };
  t.after(() => {
    process.env = env;
  });
  delete process.env.REALTIME_ALLOWED_ORIGIN;
  delete process.env.OPENAI_API_KEY;
  assert.equal((await POST(request("bad"))).status, 400);
  assert.equal((await POST(request())).status, 503);
  process.env.OPENAI_API_KEY = "test-secret";
  let status = 200;
  let upstreamCode = "invalid_api_key";
  let payload = "";
  const logged: unknown[][] = [];
  t.mock.method(console, "error", (...args: unknown[]) => logged.push(args));
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const req = new Request(url, init);
    payload = await req.text();
    return new Response(
      status === 200
        ? sdp
        : JSON.stringify({
            error: { code: upstreamCode, message: "test-secret" },
          }),
      {
        status,
        headers: {
          "Content-Type":
            status === 200 ? "application/sdp" : "application/json",
        },
      },
    );
  });
  const res = await POST(request());
  assert.equal(await res.text(), sdp);
  assert.match(payload, /name="sdp"/);
  assert.match(payload, /name="session"/);
  assert.match(payload, /server_vad/);
  status = 401;
  const denied = await POST(request());
  assert.equal(denied.status, 503);
  const deniedBody = await denied.text();
  assert.match(deniedBody, /exported OPENAI_API_KEY/);
  assert.doesNotMatch(deniedBody, /test-secret/);
  status = 403;
  upstreamCode = "permission_denied";
  assert.equal((await (await POST(request())).json()).code, "access");
  status = 400;
  upstreamCode = "invalid_offer";
  assert.equal((await (await POST(request())).json()).code, "offer");
  assert.doesNotMatch(JSON.stringify(logged), /test-secret/);
});
test("form mode requires H.264 and returns only a negotiated Live answer", async (t) => {
  const env = { ...process.env };
  t.after(() => {
    process.env = env;
  });
  delete process.env.REALTIME_ALLOWED_ORIGIN;
  delete process.env.OPENAI_LIVE_MODEL;
  delete process.env.OPENAI_BASE_URL;
  process.env.OPENAI_API_KEY = "test-secret";
  const video =
    sdp + "m=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 H264/90000\r\n";
  const request = (body: string) =>
    POST(
      new Request("http://localhost/api/realtime?mode=form", {
        method: "POST",
        headers: {
          origin: "http://localhost",
          host: "localhost",
          "content-type": "application/sdp",
        },
        body,
      }),
    );
  let answer = video;
  const upstream = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init: RequestInit) => {
      const req = new Request(url, init);
      assert.equal(new URL(req.url).pathname, "/v1/live/sessions");
      const data = await req.json();
      assert.equal(data.session.model, "gpt-live-1.2");
      assert.equal(data.session.store, false);
      assert.deepEqual(data.transport, { type: "webrtc", sdp: video });
      return Response.json(
        {
          session: { id: "private" },
          transport: { type: "webrtc", sdp: answer },
        },
        { status: 201 },
      );
    },
  );
  assert.equal((await request(sdp)).status, 400);
  assert.equal((await request(video.replace("H264", "VP8"))).status, 400);
  assert.equal(upstream.mock.callCount(), 0);
  assert.equal(await (await request(video)).text(), video);
  answer = video.replace("m=video 9", "m=video 0");
  const rejected = await request(video);
  assert.equal(rejected.status, 502);
  assert.doesNotMatch(await rejected.text(), /private|fingerprint|test-secret/);
});
test("invalid arguments and unknown tools are rejected", async () => {
  for (const name of ["calculate_bmi", "unknown", "update_fitness_profile"]) {
    const result = await dispatch(
      {
        name,
        call_id: "x",
        type: "function_call",
        arguments: '{"heightCm":-1}',
      },
      { onProfileUpdate: () => assert.fail() },
      new AbortController().signal,
    );
    assert.equal(result.success, false);
  }
});
class Channel extends EventTarget {
  readyState = "open";
  bufferedAmount = 0;
  events: string[] = [];
  send(data: string) {
    this.events.push(data);
  }
  close() {
    this.readyState = "closed";
  }
  emit(type: string, fields: object = {}) {
    this.dispatchEvent(
      new MessageEvent("message", {
        data: JSON.stringify({ type, ...fields }),
      }),
    );
  }
  count(type: string) {
    return this.events.filter((s) => JSON.parse(s).type === type).length;
  }
}
test("negotiation, voice, manual turns, images, tool batch, cleanup and reconnect", async (t) => {
  const channel = new Channel();
  let stops = 0,
    opens = 0,
    closed = 0;
  const track = Object.assign(new EventTarget(), {
    enabled: true,
    stop() {
      stops++;
    },
  });
  class Peer extends EventTarget {
    connectionState = "connected";
    iceGatheringState = "gathering";
    localDescription?: { sdp: string };
    addTrack() {}
    createDataChannel() {
      channel.readyState = "open";
      return channel;
    }
    createOffer() {
      return { sdp };
    }
    setLocalDescription() {
      setTimeout(() => {
        this.localDescription = { sdp: sdp + "a=candidate:local-test\r\n" };
        this.iceGatheringState = "complete";
        this.dispatchEvent(new Event("icegatheringstatechange"));
      }, 0);
    }
    setRemoteDescription() {
      channel.dispatchEvent(new Event("open"));
    }
    close() {
      closed++;
    }
  }
  const win = Object.assign(new EventTarget(), { isSecureContext: true });
  const globals = {
    window: win,
    document: new EventTarget(),
    RTCPeerConnection: Peer,
    Audio: class {
      pause() {}
    },
    navigator: {
      mediaDevices: {
        async getUserMedia() {
          opens++;
          return { getTracks: () => [track], getAudioTracks: () => [track] };
        },
      },
    },
  };
  for (const [key, value] of Object.entries(globals)) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (prev) Object.defineProperty(globalThis, key, prev);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  let workouts = 0,
    updates = 0;
  const profile = {
    age: null,
    heightCm: null,
    weightKg: null,
    goal: "strength" as const,
    experience: "beginner" as const,
    daysPerWeek: 3,
    sessionMinutes: 30,
    equipment: ["bodyweight"],
    preferredMuscles: [],
    excludedMuscles: [],
    restrictedMovements: [],
    injuryNotes: [],
    dietaryPreferences: [],
    allergies: [],
  };
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/realtime") {
      assert.match(String(init.body), /a=candidate:local-test/);
      return new Response(sdp);
    }
    assert.equal(url, "/api/workout");
    assert.equal(JSON.parse(String(init.body)).profile.sessionMinutes, 25);
    return Response.json({
      success: true,
      workout: {
        id: "w",
        title: "A",
        summary: "B",
        durationMinutes: 25,
        targetMuscles: [],
        safetyNotes: [],
        source: "rules",
        exercises: [
          {
            exerciseId: "a",
            name: "row",
            sets: 2,
            reps: "8",
            restSeconds: 30,
            primaryMuscles: ["back"],
            techniqueCue: "slow",
          },
        ],
      },
    });
  });
  const create = (greet = false) =>
    new Session(
      () => {},
      () => ({
        greet,
        getProfile: () => profile,
        onProfileUpdate: (patch) => {
          updates++;
          return Object.assign(profile, patch);
        },
        onWorkoutGenerated: () => {
          workouts++;
        },
      }),
    );
  const session = create();
  await Promise.all([session.connect(), session.connect()]);
  assert.equal(opens, 1);
  assert.equal(session.state.connectionStatus, "connected");
  channel.emit("input_audio_buffer.speech_started");
  assert.ok(session.state.isRecording);
  channel.emit("input_audio_buffer.speech_stopped");
  channel.emit("response.created", { response: { id: "a" } });
  channel.emit("output_audio_buffer.started", { response_id: "a" });
  channel.emit("response.done", { response: { id: "a", status: "completed" } });
  assert.equal(session.state.conversationStatus, "speaking");
  session.submit("hello");
  assert.equal(channel.count("output_audio_buffer.clear"), 1);
  assert.equal(channel.count("response.create"), 1);
  channel.emit("conversation.item.added", {
    item: { id: session.state.messages[0].id },
  });
  assert.equal(session.state.messages.length, 1);
  const mode = session.setMode("push-to-talk");
  assert.equal(session.state.mode, "automatic");
  assert.equal(track.enabled, false);
  channel.emit("session.updated", {
    session: { audio: { input: { turn_detection: null } } },
  });
  await mode;
  session.start();
  assert.ok(track.enabled);
  win.dispatchEvent(new Event("blur"));
  assert.equal(track.enabled, false);
  session.start();
  session.discard(true);
  assert.equal(channel.count("input_audio_buffer.commit"), 0);
  session.start();
  await new Promise((resolve) => setTimeout(resolve, 220));
  session.discard(true);
  session.discard(true);
  assert.equal(channel.count("input_audio_buffer.commit"), 1);
  assert.equal(channel.count("response.create"), 1);
  channel.emit("input_audio_buffer.committed", { item_id: "voice" });
  channel.emit("conversation.item.input_audio_transcription.completed", {
    item_id: "voice",
    transcript: "hello",
  });
  assert.equal(channel.count("response.create"), 2);
  session.submit("check", "data:image/jpeg;base64,/9j/AA==", false);
  assert.equal(channel.count("response.create"), 2);
  assert.doesNotMatch(JSON.stringify(session.state.messages), /base64/);
  assert.throws(() => session.submit("", "data:image/gif;base64,AAAA"));
  channel.emit("response.created", { response: { id: "r" } });
  const output = [
    "update_fitness_profile",
    "generate_workout",
    "calculate_bmi",
  ].map((name, i) => ({
    name,
    type: "function_call",
    call_id: String(i),
    arguments: [
      '{"sessionMinutes":25}',
      "{}",
      '{"weightKg":80,"heightCm":180}',
    ][i],
  }));
  for (let i = 0; i < 2; i++)
    channel.emit("response.done", {
      response: { id: "r", status: "completed", output },
    });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(updates, 1);
  assert.equal(workouts, 1);
  assert.equal(channel.count("conversation.item.create"), 5);
  assert.equal(channel.count("response.create"), 3);
  session.close();
  session.close();
  assert.equal(stops, 1);
  assert.equal(closed, 1);
  const beforeGreeting = channel.count("response.create");
  const next = create(true);
  await next.connect();
  assert.equal(channel.count("response.create"), beforeGreeting + 1);
  assert.equal(next.state.messages.length, 0);
  channel.dispatchEvent(new Event("close"));
  assert.equal(next.state.connectionStatus, "error");
  assert.equal(stops, 2);
});

test("context reads current profile and BMI uses the shared calculation", async () => {
  const signal = new AbortController().signal;
  const call = {
    type: "function_call" as const,
    call_id: "context",
    name: "get_fitness_context",
    arguments: "{}",
  };
  assert.deepEqual(
    await dispatch(
      call,
      { getProfile: () => ({ sessionMinutes: 25 }) },
      signal,
    ),
    { success: true, profile: { sessionMinutes: 25 }, workout: undefined },
  );
  assert.deepEqual(
    await dispatch(
      {
        ...call,
        name: "calculate_bmi",
        arguments: '{"heightCm":180,"weightKg":80}',
      },
      {},
      signal,
    ),
    { success: true, bmi: 24.7 },
  );
});

test("protected preview trusts only its own HTTPS hosts and configured alias", async (t) => {
  const { allowedDemoOrigin } = await import("../../lib/demo-origin");
  const env = { ...process.env };
  t.after(() => {
    process.env = env;
  });
  process.env.REALTIME_ALLOWED_ORIGIN = "https://demo.example.org";
  process.env.VERCEL_ENV = "preview";
  process.env.VERCEL_URL = "project-123.vercel.app";
  process.env.VERCEL_BRANCH_URL = "branch.vercel.app";
  const allowed = (origin: string, host = new URL(origin).host) =>
    allowedDemoOrigin(
      new Request("https://" + host, { headers: { origin, host } }),
    );
  assert.ok(allowed("https://demo.example.org"));
  assert.ok(allowed("https://project-123.vercel.app"));
  assert.ok(allowed("https://branch.vercel.app"));
  assert.ok(!allowed("https://other.vercel.app"));
  assert.ok(!allowed("http://project-123.vercel.app"));
  assert.ok(!allowed("https://demo.example.org", "other.vercel.app"));
  process.env.VERCEL_ENV = "production";
  assert.ok(!allowed("https://project-123.vercel.app"));
});
