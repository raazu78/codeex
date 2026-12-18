import { z } from "zod";
import {
  bmiSchema,
  calculateBMI,
  profilePatchSchema,
  workoutRequestSchema,
  workoutArgsSchema,
  type WorkoutResponse,
} from "./fitness";
import type { UseRealtimeOptions } from "./types";
const strings = z.array(z.string());
const responseSchema = z.discriminatedUnion("success", [
  z.object({ success: z.literal(false), code: z.string(), error: z.string() }),
  z.object({
    success: z.literal(true),
    workout: z.object({
      id: z.string(),
      title: z.string(),
      summary: z.string(),
      durationMinutes: z.int().positive(),
      targetMuscles: strings,
      safetyNotes: strings,
      source: z.enum(["ai", "rules"]),
      exercises: z
        .array(
          z.object({
            exerciseId: z.string(),
            name: z.string(),
            sets: z.int().positive(),
            reps: z.string(),
            restSeconds: z.int().nonnegative(),
            primaryMuscles: strings,
            techniqueCue: z.string(),
          }),
        )
        .min(1),
    }),
  }),
]);
export const callSchema = z.object({
  type: z.literal("function_call"),
  call_id: z.string().min(1),
  name: z.string(),
  arguments: z.string(),
  status: z.literal("completed").optional(),
});
type Call = z.infer<typeof callSchema>;
async function execute(
  call: Call,
  options: UseRealtimeOptions,
  signal: AbortSignal,
) {
  const args: unknown = JSON.parse(call.arguments);
  switch (call.name) {
    case "calculate_bmi": {
      const { weightKg, heightCm } = bmiSchema.parse(args);
      return { success: true, bmi: calculateBMI(weightKg, heightCm) };
    }
    case "update_fitness_profile": {
      if (!options.onProfileUpdate) break;
      const profile = await options.onProfileUpdate(
        profilePatchSchema.parse(args),
      );
      return { success: true, profile: profilePatchSchema.parse(profile) };
    }
    case "generate_workout": {
      if (!options.getProfile) break;
      const request = workoutRequestSchema.parse({
        ...workoutArgsSchema.parse(args),
        profile: options.getProfile(),
      });
      const res = await fetch("/api/workout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal,
      });
      const result: WorkoutResponse = responseSchema.parse(await res.json());
      signal.throwIfAborted();
      if (result.success) {
        if (!res.ok) throw Error();
        options.onWorkoutGenerated?.(result.workout);
      }
      return result;
    }
    default:
      return { success: false, error: "Unknown tool." };
  }
  return { success: false, error: "Profile integration unavailable." };
}
export async function dispatch(
  call: Call,
  options: UseRealtimeOptions,
  parent: AbortSignal,
) {
  const controller = new AbortController();
  const signal = AbortSignal.any([parent, controller.signal]);
  const timer = setTimeout(() => controller.abort(), 15000);
  let rejectAbort: () => void = () => {};
  try {
    signal.throwIfAborted();
    const aborted = new Promise<never>((_, reject) => {
      rejectAbort = () => reject(Error());
      signal.addEventListener("abort", rejectAbort);
    });
    return await Promise.race([execute(call, options, signal), aborted]);
  } catch (e) {
    return {
      success: false,
      error: signal.aborted
        ? "Tool cancelled or timed out."
        : e instanceof z.ZodError || e instanceof SyntaxError
          ? "Check arguments and complete the profile."
          : "Fitness operation failed. Ask for clarification.",
    };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", rejectAbort);
  }
}
