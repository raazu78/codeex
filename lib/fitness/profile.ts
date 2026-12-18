import { profilePatchSchema, type FitnessProfile } from "@/types/fitness";
export const emptyProfile: Readonly<Partial<FitnessProfile>> = Object.freeze({
  age: null,
  heightCm: null,
  weightKg: null,
});
const emptyAnswers = {
  preferredMuscles: ["none", "no preferences"],
  excludedMuscles: ["none", "no exclusions"],
  restrictedMovements: ["none", "no movement restrictions", "no restrictions"],
  injuryNotes: ["none", "no injuries", "no injury"],
  dietaryPreferences: ["none", "no preferences"],
  allergies: ["none", "no allergies"],
} as const;
export function updateFitnessProfile(
  current: Partial<FitnessProfile>,
  patch: unknown,
) {
  const fields = profilePatchSchema.parse(patch);
  if (Object.values(fields).some((v) => v === undefined))
    throw new Error("Omit unknown fields");
  for (const field of Object.keys(emptyAnswers) as (keyof typeof emptyAnswers)[]) {
    const values = fields[field];
    if (
      values?.length === 1 &&
      (emptyAnswers[field] as readonly string[]).includes(
        values[0].trim().toLowerCase(),
      )
    )
      fields[field] = [];
  }
  return profilePatchSchema.parse({ ...current, ...fields });
}
const essentials = [
  "goal",
  "experience",
  "sessionMinutes",
  "daysPerWeek",
  "equipment",
  "preferredMuscles",
  "excludedMuscles",
  "restrictedMovements",
  "injuryNotes",
] as const;
export function missingProfileFields(profile: Partial<FitnessProfile>) {
  return essentials.filter((key) => profile[key] === undefined);
}
