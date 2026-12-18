import { generateWorkout } from "@/lib/fitness/workout";
import type { WorkoutResponse } from "@/types/fitness";
export async function POST(request: Request) {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json(
      {
        success: false,
        code: "INVALID_JSON",
        error: "Send a valid JSON body.",
      } satisfies WorkoutResponse,
      { status: 400 },
    );
  }
  try {
    const result = await generateWorkout(input);
    return Response.json(result, {
      status: result.success
        ? 200
        : result.code === "INVALID_INPUT"
          ? 400
          : 422,
    });
  } catch {
    return Response.json(
      {
        success: false,
        code: "INTERNAL",
        error: "Workout unavailable. Please try again.",
      } satisfies WorkoutResponse,
      { status: 500 },
    );
  }
}
