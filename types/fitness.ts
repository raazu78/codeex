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
  availableEquipment: list.min(1).optional(),
  additionalRestrictedMovements: list.optional(),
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
const strings = z.array(z.string());
export const workoutResponseSchema = z.discriminatedUnion("success", [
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
export type WorkoutResponse = z.infer<typeof workoutResponseSchema>;
export type WorkoutPlan = Extract<
  WorkoutResponse,
  { success: true }
>["workout"];
export type WorkoutExercise = WorkoutPlan["exercises"][number];
