import { Dumbbell } from "lucide-react";

export default function Home() {
  return (
    <main className="grid min-h-dvh place-items-center bg-zinc-950 text-white">
      <h1 className="flex items-center gap-3 text-3xl font-semibold">
        <Dumbbell aria-hidden="true" className="size-9 text-lime-400" />
        Gym Coach
      </h1>
    </main>
  );
}
