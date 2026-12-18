import {
  workoutResponseSchema,
  profileSchema,
  type WorkoutPlan as Plan,
} from "@/types/fitness";
export type { Plan };
export type Targets = { choices: Record<string, string>; avoid: string };
export const goals = {
  "Build strength": "strength",
  "Improve endurance": "endurance",
  "Build muscle": "build_muscle",
  "Stay active": "general_fitness",
};
export const gear = {
  "Bodyweight only": ["bodyweight"],
  "Bodyweight + dumbbells": ["bodyweight", "dumbbell"],
  "Bodyweight + dumbbells + bench": ["bodyweight", "dumbbell", "bench"],
};
function lookup(options: Record<string, unknown>, answer: string) {
  return Object.entries(options).find(
    ([key]) => key.toLowerCase() === answer.toLowerCase(),
  )?.[1];
}
export function invalid(index: number, answer: string) {
  return [
    () => !lookup(goals, answer),
    () =>
      !/^\d{2,3}( minutes?)?$/i.test(answer) ||
      parseInt(answer) < 10 ||
      parseInt(answer) > 180,
    () => !/^(beginner|intermediate|advanced)$/i.test(answer),
    () => !lookup(gear, answer),
    () => !/^[1-7]( days? a week)?$/i.test(answer),
  ][index]?.();
}
export function profileFrom(
  [goal, time, level, equipment, days, notes]: string[],
  { choices, avoid }: Targets,
) {
  const muscles = (category: string) =>
    Object.keys(choices)
      .filter((k) => choices[k] === category)
      .map((k) => k.toLowerCase());
  return profileSchema.parse({
    age: null,
    heightCm: null,
    weightKg: null,
    goal: lookup(goals, goal),
    experience: level.toLowerCase(),
    daysPerWeek: parseInt(days),
    sessionMinutes: parseInt(time),
    equipment: lookup(gear, equipment),
    preferredMuscles: muscles("Focus on"),
    excludedMuscles: muscles("Avoid"),
    restrictedMovements: avoid
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    injuryNotes: notes === "None" ? [] : [notes],
    dietaryPreferences: [],
    allergies: [],
  });
}
export async function requestPlan(
  profile: ReturnType<typeof profileFrom>,
  signal: AbortSignal,
) {
  const response = await fetch("/api/workout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile }),
    signal,
  });
  if (response.status === 404)
    return "Workout service missing on this branch. Your answers are still here.";
  if (response.status === 429)
    return "Too many requests. Please try again later.";
  const result = workoutResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  if (!result.success) return "Couldn’t read this plan. Please retry.";
  if (!result.data.success) return result.data.error;
  return response.ok
    ? result.data.workout
    : "Workout unavailable. Please retry.";
}
