# Fitness integration

## Session state

```ts
import type { FitnessProfile, WorkoutPlan, WorkoutRequest, WorkoutResponse } from "@/types/fitness";
import { profileSchema } from "@/types/fitness";
import { emptyProfile, updateFitnessProfile, missingProfileFields } from "@/lib/fitness/profile";

let draft: Partial<FitnessProfile> = emptyProfile; // per client session
draft = updateFitnessProfile(draft, { goal: "strength" });
const nextQuestions = missingProfileFields(draft).slice(0, 2);
```

Ask only about missing fields. Confirm exclusions, restrictions and injury notes before setting empty arrays. An update replaces each supplied field, including arrays. Preserve existing restrictions unless removal is confirmed. Invalid patches throw a Zod error. After onboarding, validate with profileSchema.parse({ dietaryPreferences: [], allergies: [], ...draft }). Measurements default to null. Ask about dietary preferences and allergies before discussing meals.

## Request and rendering

```ts
async function workout(profile: FitnessProfile) {
  const response = await fetch("/api/workout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      profile,
      requestedMuscles: ["back", "biceps"],
      sessionMinutes: 25,
    } satisfies WorkoutRequest),
  });
  const data: WorkoutResponse = await response.json();
  if (!data.success) return { error: data.error };
  const plan: WorkoutPlan = data.workout;
  return {
    heading: plan.title,
    detail: plan.summary,
    minutes: plan.durationMinutes,
    badge: plan.source === "rules" ? "Local plan" : "AI selection",
    rows: plan.exercises.map(e =>
      [e.name, e.sets + " × " + e.reps, e.restSeconds + "s rest", e.techniqueCue]),
    notes: plan.safetyNotes,
  };
}
```

Render rows in order and show notes below the card. Catch fetch failures separately. POST accepts a complete profile and optional requestedMuscles and excludedMuscles (string arrays), sessionMinutes (integer 10–180), and userRequest (string). The duration is a time budget. Exclusions accumulate. Use exact equipment names from the catalog, including bodyweight if available. A dumbbell row requires dumbbell. A bench press needs both dumbbell and bench. Each requested group must be covered by a primary muscle, and two distinct exercises must qualify.

- 200 returns `{ success: true, workout: WorkoutPlan }`.
- Errors return `{ success: false, code: string, error: string }`. 400 uses INVALID_JSON or INVALID_INPUT, 422 uses CLARIFY or NO_PLAN, and 500 uses INTERNAL.

## Realtime dispatch

Import GYM_COACH_INSTRUCTIONS and fitnessTools from `@/lib/fitness/coach-prompt`. Set session instructions to the string and tools to `fitnessTools.map(t => ({ type: "function", ...t }))`. Developer 2 parses arguments, dispatches by name, and returns JSON results with the original call ID.

- update_fitness_profile calls updateFitnessProfile(draft, args). Save and return the validated result.
- generate_workout validates with workoutArgsSchema.parse(args). POST the parsed fields with the current validated profile attached last. Return the entire response. Send additionalRestrictedMovements and availableEquipment for temporary limits. The filter combines restrictions and intersects equipment with the profile. Never persist one-session changes.
- The Realtime `generate_workout` tool exposes only structured overrides. Its schema omits `userRequest` so the model cannot restate a structured request as unsupported free text. The standalone `/api/workout` route still accepts the limited free-text patterns below. Confirmed answers such as `injuryNotes: ["none"]` normalize to an empty list in profile updates; real injury notes and restrictions still require clarification.
- calculate_bmi validates with bmiSchema.parse(args) then calls calculateBMI(weightKg, heightCm) from `@/lib/fitness/bmi` locally. BMI cannot determine body composition or health.

Prefer structured overrides. The standalone route's free text accepts simple minute statements such as “I only have 25 minutes today and don't want to train shoulders.” Other text, unresolved injury notes and unknown restrictions require clarification. Never silently remove them to obtain a plan.

## Modules and verification

- types/fitness.ts exports FitnessProfile, Exercise, WorkoutExercise, WorkoutPlan, WorkoutRequest, WorkoutResponse and profileSchema, profilePatchSchema, bmiSchema, workoutArgsSchema, workoutRequestSchema, selectionSchema.
- lib/fitness/exercises.ts exports exercises. lib/fitness/constraints.ts exports normalizeTerm and filterExercises.
- Server only, lib/fitness/workout.ts exports generateWorkout. app/api/workout/route.ts exports POST. Only eligible IDs and primary muscles plus training preferences and session constraints go to the model. The server supplies all display text and dosage.
- Set OPENAI_API_KEY server-side for AI selection. OPENAI_WORKOUT_MODEL defaults to gpt-6.1-terra. Missing credentials, timeout, provider errors or invalid output use the same validated rules path. No database or retries.
- Run npm ci, npm run typecheck, npm run lint and npm run build. With tsx available run `node --import tsx --test tests/fitness.test.ts`. Tests use injected selectors and require no credentials.
