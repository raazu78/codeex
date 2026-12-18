import { ArrowDown, Dumbbell } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import type { Plan as Workout } from "./workout";
type Message = { side: "prompt" | "user"; text: string; workout?: Workout };

function WorkoutCard({ plan }: { plan: Workout }) {
  return (
    <article className="rounded-2xl bg-[#161a20] p-4">
      <small>
        {plan.source === "rules" ? "Local plan" : "AI selection"} ·{" "}
        {plan.durationMinutes} min
      </small>
      <h3 className="font-semibold">{plan.title}</h3>
      {plan.summary && <small>{plan.summary}</small>}
      <ol>
        {plan.exercises.map((exercise, index) => (
          <li key={index} className="py-3 border-b border-white/10">
            <strong>
              {index + 1}. {exercise.name}
            </strong>
            <div>
              {exercise.sets} × {exercise.reps} · {exercise.restSeconds}s rest
            </div>
            {exercise.techniqueCue && (
              <details>
                <summary>Technique</summary>
                {exercise.techniqueCue}
              </details>
            )}
          </li>
        ))}
      </ol>
      {plan.safetyNotes.map((note, i) => (
        <p key={i}>{note}</p>
      ))}
    </article>
  );
}

export default function Conversation({
  messages,
  children,
}: {
  messages: Message[];
  children: ReactNode;
}) {
  const log = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  useLayoutEffect(() => {
    const element = log.current;
    if (following && element) element.scrollTop = element.scrollHeight;
  }, [following, messages]);
  return (
    <div className="relative min-h-0 flex flex-col">
      <div
        className="overflow-auto p-2"
        ref={log}
        onScroll={(e) => {
          const el = e.currentTarget;
          setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < 60);
        }}
      >
        <div role="log" aria-label="Conversation">
          {messages.map(({ side, text, workout }, index) => (
            <div key={index} className="mb-4 whitespace-pre-wrap wrap-anywhere">
              {side === "user" ? (
                <div className="ml-auto bg-[#26331e] px-4 py-2 w-fit max-w-4/5 rounded-2xl">
                  {text}
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <Dumbbell size={19} className="text-[#c1ff72] shrink-0" />
                  {text}
                </div>
              )}
              {workout && <WorkoutCard plan={workout} />}
            </div>
          ))}
        </div>
        {children}
      </div>
      {!following && (
        <button
          className="absolute right-2 bottom-2 bg-zinc-700"
          aria-label="Latest message"
          onClick={() => setFollowing(true)}
        >
          <ArrowDown />
        </button>
      )}
    </div>
  );
}
