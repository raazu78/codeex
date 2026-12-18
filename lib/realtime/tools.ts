import { z } from "zod";
import {
  workoutResponseSchema,
  bmiSchema,
  calculateBMI,
  profilePatchSchema,
  workoutRequestSchema,
  workoutArgsSchema,
  type WorkoutResponse,
} from "./fitness";
import type { UseRealtimeOptions } from "./types";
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
    case "get_fitness_context": {
      z.strictObject({}).parse(args);
      return {
        success: true,
        profile: profilePatchSchema.parse(options.getProfile?.() ?? {}),
        workout: options.getWorkout?.(),
      };
    }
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
        profile: {
          dietaryPreferences: [],
          allergies: [],
          ...options.getProfile(),
        },
      });
      const res = await fetch("/api/workout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal,
      });
      const result: WorkoutResponse = workoutResponseSchema.parse(
        await res.json(),
      );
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
