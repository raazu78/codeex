import { exercises } from "./exercises";
import type { WorkoutRequest } from "@/types/fitness";
const aliases = new Map(
  Object.entries({
    quads: "quadriceps",
    quad: "quadriceps",
    abs: "core",
    abdominals: "core",
    pecs: "chest",
    delts: "shoulders",
    shoulder: "shoulders",
    bicep: "biceps",
    tricep: "triceps",
    calf: "calves",
    hamstring: "hamstrings",
    glute: "glutes",
    dumbbells: "dumbbell",
    db: "dumbbell",
    body_weight: "bodyweight",
    none: "bodyweight",
    no_equipment: "bodyweight",
    shoulder_press: "overhead_press",
    overhead_presses: "overhead_press",
    hip_hinge: "hinge",
    squats: "squat",
    lunges: "lunge",
    pushups: "push_up",
    push_ups: "push_up",
    pushup: "push_up",
    rows: "row",
    lat_pulldown_machine: "lat_pulldown",
    leg_press_machine: "leg_press",
    leg_curl_machine: "leg_curl",
    seated_cable_row: "cable_row",
    cable_machine: "cable",
  }),
);
export function normalizeTerm(value: string) {
  const key = value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return aliases.get(key) ?? key;
}
const muscles = new Set(
  exercises.flatMap((e) => [...e.primaryMuscles, ...e.secondaryMuscles]),
);
const movements = new Set(exercises.flatMap((e) => e.movementTags));
export function filterExercises(request: WorkoutRequest) {
  const { profile: p, userRequest = "" } = request;
  const excluded = [
    ...p.excludedMuscles,
    ...(request.excludedMuscles ?? []),
  ].map(normalizeTerm);
  const restricted = [
    ...p.restrictedMovements,
    ...(request.additionalRestrictedMovements ?? []),
  ].map(normalizeTerm);
  const targets = [...new Set(request.requestedMuscles?.map(normalizeTerm))];
  const preferred = p.preferredMuscles.map(normalizeTerm);

  const clarify = (error: string) =>
    ({ success: false, code: "CLARIFY", error }) as const;
  if (p.age !== null && p.age < 18)
    return clarify("This workout demo is for adults.");
  if (
    p.injuryNotes.length ||
    /\b(pain|hurts?|dizzy|faint|injured|breathless)\b/i.test(userRequest)
  )
    return clarify(
      "Stop exercise for pain or concerning symptoms and seek professional evaluation. Seek urgent help for severe symptoms. Which movements must be avoided?",
    );
  const match =
    /^(?:i (?:only )?have )?(\d+) (?:minutes?|mins?)(?: today)?(?: and (?:don't want to train|avoid|skip) ([a-z ]+))?[.!]?$/i.exec(
      userRequest,
    );
  const minutes =
    request.sessionMinutes ?? (match ? Number(match[1]) : p.sessionMinutes);
  if (
    userRequest &&
    (!match || Number(match[1]) !== minutes || minutes < 10 || minutes > 180)
  )
    return clarify(
      "Please confirm the duration and restrictions as structured fields before generating.",
    );
  if (match?.[2]) excluded.push(normalizeTerm(match[2]));
  if (
    [...excluded, ...targets, ...preferred].some((m) => !muscles.has(m)) ||
    restricted.some((m) => !movements.has(m))
  )
    return clarify(
      "Please specify supported muscle groups and movement patterns.",
    );
  const available = request.availableEquipment?.map(normalizeTerm);
  const gear = p.equipment
    .map(normalizeTerm)
    .filter((g) => !available || available.includes(g));
  const eligible = exercises.filter(
    (e) =>
      (p.experience !== "beginner" || e.difficulty === "beginner") &&
      e.equipment.every((g) => gear.includes(g)) &&
      ![...e.primaryMuscles, ...e.secondaryMuscles].some((m) =>
        excluded.includes(m),
      ) &&
      !e.movementTags.some((t) => restricted.includes(t)) &&
      (!targets.length || e.primaryMuscles.some((m) => targets.includes(m))),
  );
  const score = (e: (typeof eligible)[number]) =>
    Number(e.primaryMuscles.some((m) => preferred.includes(m)));
  eligible.sort((a, b) => score(b) - score(a));
  if (
    eligible.length < 2 ||
    targets.some((t) => !eligible.some((e) => e.primaryMuscles.includes(t)))
  )
    return clarify(
      "Too few matching exercises. Confirm equipment or broaden the target muscles.",
    );
  return { success: true, eligible, minutes, targets, preferred } as const;
}
