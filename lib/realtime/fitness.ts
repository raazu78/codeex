// Temporary snapshot of feat/fitness-engine e3e4cbb. See docs/realtime-integration.md.
import { z } from "zod";
const label = z.string().trim().min(1).max(100);
const list = z.array(label).max(40);
const minutes = z.int().min(10).max(180);
const positive = z.number().positive();
export const bmiSchema = z.strictObject({
  weightKg: positive,
  heightCm: positive,
});
export const profileSchema = z.strictObject({
  age: z.int().positive().max(125).nullable(),
  heightCm: positive.nullable(),
  weightKg: positive.nullable(),
  goal: z.enum(["build_muscle", "strength", "endurance", "general_fitness"]),
  experience: z.enum(["beginner", "intermediate", "advanced"]),
  daysPerWeek: z.int().min(1).max(7),
  sessionMinutes: minutes,
  equipment: list.min(1),
  preferredMuscles: list,
  excludedMuscles: list,
  restrictedMovements: list,
  injuryNotes: list,
  dietaryPreferences: list,
  allergies: list,
});
export const profilePatchSchema = profileSchema.partial();
export const workoutArgsSchema = z.strictObject({
  requestedMuscles: list.optional(),
  excludedMuscles: list.optional(),
  sessionMinutes: minutes.optional(),
  userRequest: z.string().trim().max(500).optional(),
});
export const workoutRequestSchema = workoutArgsSchema.extend({
  profile: profileSchema,
});
export const selectionSchema = z.strictObject({
  durationMinutes: minutes,
  exerciseIds: z.array(label).min(2).max(8),
});
export type FitnessProfile = z.infer<typeof profileSchema>;
export type WorkoutRequest = z.infer<typeof workoutRequestSchema>;
export interface Exercise {
  id: string;
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string[];
  difficulty: FitnessProfile["experience"];
  movementTags: string[];
  techniqueCues: string[];
}
export interface WorkoutExercise {
  exerciseId: string;
  name: string;
  sets: number;
  reps: string;
  restSeconds: number;
  primaryMuscles: string[];
  techniqueCue: string;
}
export interface WorkoutPlan {
  id: string;
  title: string;
  summary: string;
  durationMinutes: number;
  targetMuscles: string[];
  exercises: WorkoutExercise[];
  safetyNotes: string[];
  source: "ai" | "rules";
}
export type WorkoutResponse =
  | { success: true; workout: WorkoutPlan }
  | { success: false; code: string; error: string };
export function calculateBMI(weightKg: number, heightCm: number): number {
  bmiSchema.parse({ weightKg, heightCm });
  const value = weightKg / (heightCm / 100) ** 2;
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError("Check measurements");
  return Number(value.toFixed(1));
}
export const GYM_COACH_INSTRUCTIONS = `
Be a warm, concise gym coach for adults. Ask one or two unanswered questions at a time about goals, experience, minutes, training days, equipment (include bodyweight), preferred groups, exclusions, movement restrictions and injuries. Confirm important restrictions. Measurements are optional. Never guess missing details. Only record confirmed lasting changes with update_fitness_profile and wait for the returned state.
Use generate_workout for every new or revised workout. Convert "25 minutes today, skip shoulders" into sessionMinutes 25 and excludedMuscles ["shoulders"] for this call only. Send confirmed structured fields. Omit redundant userRequest. Never discard an unrepresented restriction. For temporary movement limits ask the client to apply them to a session copy first. Clarify ambiguity before calling. Respect errors, report rules fallback honestly and briefly explain choices.
Stop recommendations for pain or worrying symptoms and suggest appropriate professional evaluation. Never diagnose, clear exercise, prescribe rehab or guarantee safety or form. Only describe visuals actually received, acknowledge uncertainty and never infer measurements, body fat or judge appearance. Use calculate_bmi only with supplied measurements. BMI does not measure body fat, muscle or overall health.
Offer balanced meals, training-time snacks and practical substitutions. Ask about dietary preferences and allergies when relevant and exclude allergens. Avoid calorie tracking, restrictive diets and medical nutrition therapy.`;
function tool(name: string, description: string, schema: z.ZodObject) {
  return {
    name,
    description,
    parameters: z.toJSONSchema(schema, { target: "draft-7" }),
  };
}
export const fitnessTools = [
  tool(
    "update_fitness_profile",
    "Save confirmed lasting profile fields.",
    profilePatchSchema,
  ),
  tool(
    "generate_workout",
    "Request a workout using session overrides.",
    workoutArgsSchema,
  ),
  tool(
    "calculate_bmi",
    "Calculate adult BMI from supplied measurements.",
    bmiSchema,
  ),
];
