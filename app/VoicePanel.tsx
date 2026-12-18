import Orb from "./Orb";

type VoiceControls = {
  status:
    | "Connecting"
    | "Listening"
    | "Thinking"
    | "Speaking"
    | "Disconnected"
    | "Requesting permission"
    | "Connection failed";
  muted: boolean;
  toggleMute: () => void;
  end: () => void;
};

export default function VoicePanel({
  session,
  close,
}: {
  session?: VoiceControls;
  close: () => void;
}) {
  function leave() {
    session?.end();
    close();
  }
  return (
    <section className="welcome">
      <Orb />
      <h2 role="status">{session?.status ?? "Live voice unavailable"}</h2>
      {session ? (
        <div className="flex justify-center gap-4">
          <button aria-pressed={session.muted} onClick={session.toggleMute}>
            {session.muted ? "Unmute" : "Mute"}
          </button>
          <button className="text-red-300" onClick={leave}>
            End conversation
          </button>
        </div>
      ) : (
        <p>Your coach is offline. No voice session is connected.</p>
      )}
      <button className="primary mt-6" onClick={leave}>
        Return to text
      </button>
    </section>
  );
}
