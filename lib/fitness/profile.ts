import { profilePatchSchema, type FitnessProfile } from "@/types/fitness";
export const emptyProfile: Readonly<Partial<FitnessProfile>> = Object.freeze({
  age: null,
  heightCm: null,
  weightKg: null,
});
export function updateFitnessProfile(
  current: Partial<FitnessProfile>,
  patch: unknown,
) {
  const fields = profilePatchSchema.parse(patch);
  if (Object.values(fields).some((v) => v === undefined))
    throw new Error("Omit unknown fields");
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
