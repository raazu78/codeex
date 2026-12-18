import type { FitnessProfile } from "@/types/fitness";
import Conversation from "./Conversation";
import { Check, X } from "lucide-react";
import { useState, useRef, useEffect } from "react";

import {
  goals,
  gear,
  invalid,
  profileFrom,
  requestPlan,
  type Plan,
  type Targets,
} from "./workout";
const questions = [
  ["What’s your goal?", ...Object.keys(goals)],
  [
    "How much time do you have?",
    "15 minutes",
    "30 minutes",
    "45 minutes",
    "60 minutes",
  ],
  ["How experienced are you?", "Beginner", "Intermediate", "Advanced"],
  ["What equipment do you have?", ...Object.keys(gear)],
  [
    "How often can you train?",
    "1 day a week",
    "2 days a week",
    "3 days a week",
    "4 days a week",
  ],
  ["Any injuries or discomfort to mention?", "None"],
];
const groups = [
  "Chest",
  "Back",
  "Shoulders",
  "Biceps",
  "Triceps",
  "Forearms",
  "Core",
  "Glutes",
  "Quadriceps",
  "Hamstrings",
  "Calves",
];
type Props = {
  close: () => void;
  targets: Targets;
  save: (value: Targets) => void;
};
export function Preferences({
  close,
  targets,
  save,
  onPlan,
  current,
}: Props & {
  current: React.RefObject<Partial<FitnessProfile>>;
  onPlan: (profile: ReturnType<typeof profileFrom>, plan: Plan) => void;
}) {
  const [answers, setAnswers] = useState<string[]>([]);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);

  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const [title, ...options] = questions[answers.length] ?? [];
  function answer(value: string) {
    const text = value.trim();
    if (!text) return;
    if (invalid(answers.length, text) || text.length > 100) {
      setError(
        [
          "Choose a listed goal.",
          "Enter 10 to 180 minutes.",
          "Choose a listed level.",
          "Choose a listed equipment option.",
          "Enter 1 to 7 days.",
          "Use up to 100 characters.",
        ][answers.length],
      );
      return;
    }
    setError("");
    setAnswers([...answers, text]);
    setCustom("");
  }
  const profile = title ? null : profileFrom(answers, targets);
  async function submit() {
    if (!profile || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      const confirmed = {
        ...profile,
        age: current.current.age ?? null,
        heightCm: current.current.heightCm ?? null,
        weightKg: current.current.weightKg ?? null,
      };
      const result = await requestPlan(
        confirmed,
        AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
      );
      if (!controller.signal.aborted) {
        if (typeof result === "string") setError(result);
        else onPlan(profile, result);
      }
    } catch {
      if (!controller.signal.aborted)
        setError("Workout request failed or timed out. Please retry.");
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  if (editing)
    return (
      <MuscleSelector
        targets={targets}
        close={() => setEditing(false)}
        save={(value) => {
          save(value);
          setEditing(false);
          setError("");
        }}
      />
    );
  const messages = answers.flatMap((text, index) => [
    { side: "prompt" as const, text: questions[index][0] },
    { side: "user" as const, text },
  ]);
  return (
    <section className="panel flex flex-col min-h-0">
      <div>
        <button
          className="float-right"
          aria-label="Close preferences"
          onClick={close}
        >
          <X />
        </button>
        <small>
          Workout preferences ·{" "}
          {title ? answers.length + 1 + " of " + questions.length : "Review"}
        </small>
      </div>
      <Conversation messages={messages}>
        {profile ? (
          <>
            <h2>Review your limits</h2>
            <div>Focus on · {profile.preferredMuscles.join(", ") || "Any"}</div>
            <div>
              Avoid ·{" "}
              {[
                ...profile.excludedMuscles,
                ...profile.restrictedMovements,
              ].join(", ") || "None"}
            </div>
            <div>Injuries or discomfort · {answers[5]}</div>
            <button disabled={busy} onClick={() => setEditing(true)}>
              Edit muscles and movements
            </button>
            <p>
              Confirm these limits and send your answers to the workout service.
              Chat drafts and media stay private.
            </p>
            <button className="primary mt-3" disabled={busy} onClick={submit}>
              {busy ? "Building…" : "Confirm and build"}
            </button>
          </>
        ) : (
          <>
            <h2 aria-live="polite">{title}</h2>
            <div className="chips">
              {options.map((option) => (
                <button key={option} onClick={() => answer(option)}>
                  {option}
                </button>
              ))}
            </div>
            <form
              className="flex gap-2 mt-4"
              onSubmit={(e) => {
                e.preventDefault();
                answer(custom);
              }}
            >
              <input
                aria-label="Your own answer"
                placeholder="Type your own answer"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
              />
              <button className="primary" disabled={!custom.trim()}>
                Next
              </button>
            </form>
          </>
        )}
        <div role="alert" className="text-red-300">
          {error}
        </div>
      </Conversation>
      {answers.length > 0 && !busy && (
        <button
          onClick={() => {
            setError("");
            setCustom(answers.at(-1) ?? "");
            setAnswers(answers.slice(0, -1));
          }}
        >
          Back
        </button>
      )}
    </section>
  );
}

export function MuscleSelector({ close, targets, save }: Props) {
  const [choices, setChoices] = useState(targets.choices);
  const [notice, setNotice] = useState("");
  const [avoid, setAvoid] = useState(targets.avoid);
  const categories = ["Focus on", "Avoid"];
  return (
    <section className="panel">
      <button
        className="float-right"
        aria-label="Close muscle selection"
        onClick={close}
      >
        <X />
      </button>
      {categories.map((category) => (
        <fieldset key={category}>
          <legend>{category}</legend>
          <div className="chips">
            {groups.map((name) => {
              const checked = choices[name] === category;
              return (
                <button
                  key={name}
                  aria-pressed={checked}
                  onClick={() => {
                    setNotice(
                      !checked && choices[name]
                        ? name + " moved to " + category
                        : "",
                    );
                    setChoices({ ...choices, [name]: checked ? "" : category });
                  }}
                >
                  {checked && <Check size={16} />}
                  {name}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <input
        placeholder="Other movements to avoid"
        aria-label="Other movements to avoid"
        value={avoid}
        onChange={(e) => setAvoid(e.target.value)}
      />
      <div role="status">{notice}</div>
      <button
        className="primary mt-4"

        onClick={() => {
          const limits = avoid
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean);
          if (limits.length > 40 || limits.some((x) => x.length > 100))
            return setNotice("Use up to 40 movements of 100 characters each.");
          save({ choices, avoid });
        }}
      >
        Save preferences
      </button>
    </section>
  );
}
