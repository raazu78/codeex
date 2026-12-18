import { test } from "node:test";
import assert from "node:assert/strict";
import { POST } from "@/app/api/workout/route";
import { calculateBMI } from "@/lib/fitness/bmi";
import { fitnessTools } from "@/lib/fitness/coach-prompt";
import {
  emptyProfile,
  missingProfileFields,
  updateFitnessProfile,
} from "@/lib/fitness/profile";
import { filterExercises } from "@/lib/fitness/constraints";
import { generateWorkout } from "@/lib/fitness/workout";
import type { FitnessProfile } from "@/types/fitness";
const profile: FitnessProfile = {
  age: null,
  heightCm: null,
  weightKg: null,
  goal: "strength",
  experience: "beginner",
  daysPerWeek: 3,
  sessionMinutes: 45,
  equipment: ["bodyweight", "dumbbell"],
  preferredMuscles: ["back"],
  excludedMuscles: [],
  restrictedMovements: [],
  injuryNotes: [],
  dietaryPreferences: [],
  allergies: [],
};
const request = {
  profile,
  sessionMinutes: 25,
  requestedMuscles: ["back", "biceps"],
  userRequest: "I only have 25 minutes today.",
};
test("BMI", () => {
  assert.equal(calculateBMI(76, 178), 24);
  for (const v of [0, -1, Infinity, NaN]) {
    assert.throws(() => calculateBMI(v, 178));
    assert.throws(() => calculateBMI(76, v));
  }
});
test("profile patches and tool definitions", () => {
  assert.equal(fitnessTools.length, 3);
  assert.doesNotMatch(
    JSON.stringify(fitnessTools.find((tool) => tool.name === "generate_workout")),
    /userRequest/,
  );
  assert.throws(() => updateFitnessProfile(profile, { daysPerWeek: 8 }));
  assert.throws(() => updateFitnessProfile(profile, { unknown: true }));
  const confirmedNone = updateFitnessProfile(profile, {
    injuryNotes: ["No injuries"],
    restrictedMovements: ["none"],
    excludedMuscles: ["No exclusions"],
  });
  assert.deepEqual(confirmedNone.injuryNotes, []);
  assert.deepEqual(confirmedNone.restrictedMovements, []);
  assert.deepEqual(confirmedNone.excludedMuscles, []);
  assert.deepEqual(
    updateFitnessProfile(profile, { injuryNotes: ["no restrictions"] }).injuryNotes,
    ["no restrictions"],
  );
  assert.deepEqual(missingProfileFields(profile), []);
  assert.ok(
    !missingProfileFields(
      updateFitnessProfile(emptyProfile, { goal: "strength" }),
    ).includes("goal"),
  );
});
test("equipment, primary and secondary muscles, movement aliases", () => {
  const result = filterExercises({
    profile: { ...profile, restrictedMovements: ["Shoulder press"] },
    excludedMuscles: ["Quads", "Abs"],
  });
  assert.ok(result.success);
  const ids = result.eligible.map((e) => e.id);
  assert.ok(ids.includes("curl"));
  for (const id of ["bench_press", "squat", "bridge", "overhead_press"])
    assert.ok(!ids.includes(id));
  const restricted = filterExercises({
    profile: { ...profile, restrictedMovements: ["shoulder press"] },
  });
  assert.ok(
    restricted.success &&
      !restricted.eligible.some((e) => e.id === "overhead_press"),
  );
});
test("clarify before model calls", async () => {
  let calls = 0;
  for (const input of [
    { profile, excludedMuscles: ["unknown"] },
    { profile, requestedMuscles: ["calves"] },
    { profile, userRequest: "my knee hurts" },
    { profile: { ...profile, injuryNotes: ["knee"] } },
    { profile: { ...profile, restrictedMovements: ["twist"] } },
  ]) {
    assert.equal(
      (await generateWorkout(input, async () => calls++)).success,
      false,
    );
  }
  assert.equal(calls, 0);
});
test("AI selection and verified fallback", async () => {
  const good = { durationMinutes: 25, exerciseIds: ["row", "curl"] };
  const ai = await generateWorkout(request, async () => good);
  assert.ok(ai.success && ai.workout.source === "ai");
  const fallback = await generateWorkout(request, async () => {
    throw Error();
  });
  assert.ok(fallback.success && fallback.workout.source === "rules");
  assert.equal(fallback.workout.durationMinutes, 25);
  assert.equal(profile.sessionMinutes, 45);
  for (const bad of [
    null,
    {},
    { ...good, durationMinutes: 50 },
    ...["fake", "pulldown", "curl", "squat"].map((id) => ({
      ...good,
      exerciseIds: [id, "curl"],
    })),
  ]) {
    assert.deepEqual(await generateWorkout(request, async () => bad), fallback);
  }
});
test("route JSON and status codes", async () => {
  delete process.env.OPENAI_API_KEY;
  for (const [body, status] of [
    ["{", 400],
    ["{}", 400],
    [JSON.stringify(request), 200],
    [JSON.stringify({ profile, userRequest: "avoid jumps" }), 422],
  ] as const) {
    const res = await POST(
      new Request("http://localhost/api/workout", { method: "POST", body }),
    );
    assert.equal(res.status, status);
    assert.equal((await res.json()).success, status === 200);
  }
});
test("today-only overrides are additive and leave state intact", () => {
  const result = filterExercises({
    profile,
    userRequest:
      "I only have 25 minutes today and don't want to train shoulders.",
  });
  assert.ok(result.success);
  assert.equal(result.minutes, 25);
  assert.ok(
    result.eligible.every(
      (e) =>
        ![...e.primaryMuscles, ...e.secondaryMuscles].includes("shoulders"),
    ),
  );
  assert.deepEqual(profile.excludedMuscles, []);
  assert.equal(profile.sessionMinutes, 45);
});

test("equipment and additional movement limits narrow one workout only", async () => {
  const result = filterExercises({
    profile,
    availableEquipment: ["bodyweight"],
    additionalRestrictedMovements: ["squat"],
  });
  assert.ok(result.success);
  assert.ok(
    result.eligible.every(
      (e) =>
        e.equipment.every((g) => g === "bodyweight") &&
        !e.movementTags.includes("squat"),
    ),
  );
  assert.deepEqual(profile.equipment, ["bodyweight", "dumbbell"]);
  assert.deepEqual(profile.restrictedMovements, []);
  const plan = await generateWorkout(
    { profile, requestedMuscles: ["back", "biceps"], sessionMinutes: 25 },
    async () => null,
  );
  assert.ok(plan.success);
  assert.equal(plan.workout.durationMinutes, 25);
  for (const name of ["back", "biceps"])
    assert.ok(plan.workout.targetMuscles.includes(name));
});
