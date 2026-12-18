import { allowedDemoOrigin } from "@/lib/demo-origin";
let requests: number[] = [];
import { generateWorkout } from "@/lib/fitness/workout";
import type { WorkoutResponse } from "@/types/fitness";
export async function POST(request: Request) {
  if (process.env.OPENAI_API_KEY) {
    if (!allowedDemoOrigin(request))
      return Response.json(
        {
          success: false,
          code: "ORIGIN",
          error: "Open the protected demo link to build a workout.",
        },
        { status: 403 },
      );
    const now = Date.now();
    requests = requests.filter((time) => now - time < 60000);
    if (requests.length >= 20)
      return Response.json(
        { success: false, code: "RATE", error: "Please retry in a minute." },
        { status: 429 },
      );
    requests.push(now);
  }
  if (Number(request.headers.get("content-length")) > 65536)
    return Response.json(
      { success: false, code: "SIZE", error: "Workout request too large." },
      { status: 413 },
    );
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
