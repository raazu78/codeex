import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import {
  selectionSchema,
  workoutRequestSchema,
  type WorkoutResponse,
  type Exercise,
} from "@/types/fitness";
import { filterExercises } from "./constraints";

type Context = {
  eligible: readonly Exercise[];
  minutes: number;
  targets: readonly string[];
  preferred: string[];
  experience: string;
  goal: string;
  limit: number;
};
async function selectWithAI(context: Context) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const client = new OpenAI({
    apiKey,
    logLevel: "off",
    maxRetries: 0,
    timeout: 6000,
  });
  const result = await client.responses.parse({
    model: process.env.OPENAI_WORKOUT_MODEL || "gpt-6.1-terra",
    store: false,
    instructions:
      "Choose 2 to limit distinct eligible IDs. Cover every target as a primary muscle, favor preferences and variety. Copy minutes to durationMinutes.",
    input: JSON.stringify({
      ...context,
      eligible: context.eligible.map(({ id, primaryMuscles }) => ({
        id,
        primaryMuscles,
      })),
    }),
    text: { format: zodTextFormat(selectionSchema, "workout_selection") },
  });
  return result.output_parsed;
}
export async function generateWorkout(
  input: unknown,
  select: (context: Context) => Promise<unknown> = selectWithAI,
): Promise<WorkoutResponse> {
  const parsed = workoutRequestSchema.safeParse(input);
  if (!parsed.success)
    return {
      success: false,
      code: "INVALID_INPUT",
      error:
        "Check workout fields: " +
        parsed.error.issues
          .slice(0, 3)
          .map((i) => i.path.join(".") || "request")
          .join(", "),
    };
  const filtered = filterExercises(parsed.data);
  if (!filtered.success) return filtered;
  const { minutes, eligible, targets, preferred } = filtered;
  const { goal, experience } = parsed.data.profile;
  const limit = Math.min(8, Math.floor(minutes / 5), eligible.length);
  function validate(raw: unknown) {
    const selection = selectionSchema.safeParse(raw);
    if (!selection.success) return null;
    const { exerciseIds: ids, durationMinutes } = selection.data;
    if (
      durationMinutes !== minutes ||
      ids.length > limit ||
      new Set(ids).size !== ids.length
    )
      return null;
    const chosen: Exercise[] = [];
    for (const id of ids) {
      const item = eligible.find((e) => e.id === id);
      if (!item) return null;
      chosen.push(item);
    }
    return targets.every((t) =>
      chosen.some((e) => e.primaryMuscles.includes(t)),
    )
      ? chosen
      : null;
  }
  let chosen: Exercise[] | null = null;
  try {
    chosen = validate(
      await select({
        eligible,
        minutes,
        targets,
        preferred,
        goal,
        experience,
        limit,
      }),
    );
  } catch {
    /* Provider errors use the same validated local plan. */
  }
  const source = chosen ? "ai" : "rules";
  if (!chosen) {
    const picks = new Set<Exercise>();
    const covered = new Set<string>();
    function add(e: Exercise) {
      picks.add(e);
      e.primaryMuscles.forEach((m) => covered.add(m));
    }
    for (const t of targets) {
      if (!covered.has(t))
        add(eligible.find((e) => e.primaryMuscles.includes(t))!);
    }
    for (const e of eligible) {
      if (picks.size >= limit) break;
      if (e.primaryMuscles.some((m) => !covered.has(m))) add(e);
    }
    for (const e of eligible) {
      if (picks.size >= limit) break;
      add(e);
    }
    chosen = validate({
      durationMinutes: minutes,
      exerciseIds: [...picks].map((e) => e.id),
    });
  }
  if (!chosen)
    return {
      success: false,
      code: "NO_PLAN",
      error: "Try a longer session or fewer target muscles.",
    };
  const strength = goal === "strength";
  const sets =
    minutes / chosen.length >= 7 && experience !== "beginner" ? 3 : 2;
  return {
    success: true,
    workout: {
      id: [source, minutes, goal, sets, ...chosen.map((e) => e.id)].join("-"),
      title: goal.replaceAll("_", " ") + " session",
      summary:
        "Allow up to " +
        minutes +
        " minutes including warm-up and breaks. Use a comfortable effort.",
      durationMinutes: minutes,
      targetMuscles: [...new Set(chosen.flatMap((e) => e.primaryMuscles))],
      exercises: chosen.map((e) => ({
        exerciseId: e.id,
        name: e.name,
        primaryMuscles: e.primaryMuscles,
        techniqueCue: e.techniqueCues[0],
        sets,
        reps: e.movementTags.includes("isometric")
          ? "15–25 seconds"
          : strength
            ? "6–8"
            : goal === "endurance"
              ? "12–15"
              : "8–12",
        restSeconds: strength ? 90 : 60,
      })),
      safetyNotes: [
        "Warm up gradually. Stop for pain or dizziness and seek professional advice.",
      ],
      source,
    },
  };
}
