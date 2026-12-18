import { bmiSchema } from "@/types/fitness";
export function calculateBMI(weightKg: number, heightCm: number): number {
  bmiSchema.parse({ weightKg, heightCm });
  const value = weightKg / (heightCm / 100) ** 2;
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError("Check measurements");
  return Number(value.toFixed(1));
}
