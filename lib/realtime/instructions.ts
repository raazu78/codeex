import { GYM_COACH_INSTRUCTIONS, fitnessTools } from "./fitness";
export const instructions =
  GYM_COACH_INSTRUCTIONS +
  `
Keep spoken replies short and actionable. Do not initiate greetings.
You see only submitted snapshots, never live video. Admit when no image is available.
Never invent a plan when a tool fails. Ask for clarification and preserve all restrictions.`;
export const tools = fitnessTools.map((t) => ({
  type: "function" as const,
  ...t,
}));
export const vad = {
  type: "server_vad" as const,
  create_response: true,
  interrupt_response: true,
};
