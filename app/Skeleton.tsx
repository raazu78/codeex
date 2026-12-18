import { useEffect, useRef, useState, type RefObject } from "react";
import type {
  NormalizedLandmark,
  PoseLandmarker,
} from "@mediapipe/tasks-vision";

const limbs = [
  [11, 12, 24, 23, 11],
  [11, 13, 15, 19],
  [12, 14, 16, 20],
  [23, 25, 27, 29, 31, 27],
  [24, 26, 28, 30, 32, 28],
];

function draw(
  ctx: CanvasRenderingContext2D,
  points: NormalizedLandmark[] = [],
) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  const visible = (i: number) => points[i]?.visibility >= 0.6;
  ctx.lineWidth = Math.max(2, Math.min(width, height) / 140);
  ctx.lineCap = "round";
  ctx.strokeStyle = "#c1ff72";
  ctx.beginPath();
  for (const chain of limbs) {
    for (let j = 1; j < chain.length; j++) {
      const a = chain[j - 1],
        b = chain[j];
      if (!visible(a) || !visible(b)) continue;
      ctx.moveTo(points[a].x * width, points[a].y * height);
      ctx.lineTo(points[b].x * width, points[b].y * height);
    }
  }
  ctx.stroke();
  ctx.fillStyle = "white";
  ctx.strokeStyle = "#18351b";
  ctx.lineWidth /= 2;
  for (const i of new Set(limbs.flat())) {
    if (!visible(i)) continue;
    ctx.beginPath();
    ctx.arc(
      points[i].x * width,
      points[i].y * height,
      ctx.lineWidth * 3,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
  }
}

export default function Skeleton({
  videoRef,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [enabled, setEnabled] = useState(true);
  const [label, setLabel] = useState("Loading skeleton…");
  useEffect(() => {
    const video = videoRef.current;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!enabled || !video || !canvas || !ctx) return;
    let closed = false;
    let pose: PoseLandmarker | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let previous = -1;
    const run = async () => {
      try {
        const { FilesetResolver, PoseLandmarker } =
          await import("@mediapipe/tasks-vision");
        const files = await FilesetResolver.forVisionTasks("/pose");
        if (closed) return;
        pose = await PoseLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: "/pose/lite.task" },
          runningMode: "VIDEO",
          numPoses: 1,
        });
        if (closed) return pose.close();
        const tick = () => {
          if (closed || !pose) return;
          try {
            if (
              !document.hidden &&
              video.readyState >= 2 &&
              video.currentTime !== previous
            ) {
              previous = video.currentTime;
              if (
                canvas.width !== video.videoWidth ||
                canvas.height !== video.videoHeight
              ) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
              }
              canvas.style.transform = video.style.transform;
              const points = pose.detectForVideo(video, performance.now())
                .landmarks[0];
              draw(ctx, points);
              setLabel(points ? "Skeleton on" : "Step into view");
            }
            timer = setTimeout(tick, 80);
          } catch {
            draw(ctx);
            setLabel("Skeleton unavailable");
          }
        };
        tick();
      } catch {
        if (!closed) setLabel("Skeleton unavailable");
      }
    };
    void run();
    return () => {
      closed = true;
      clearTimeout(timer);
      pose?.close();
      draw(ctx);
    };
  }, [enabled, videoRef]);
  return (
    <>
      <canvas
        aria-hidden="true"
        ref={ref}
        className="absolute inset-0 w-full h-full object-contain pointer-events-none"
      />
      <button
        className="absolute left-2 top-2 bg-black/80 rounded-full text-xs px-3 py-2 text-lime-200"
        aria-label="Show skeleton"
        aria-pressed={enabled}
        onClick={() => {
          setEnabled(!enabled);
          setLabel("Loading skeleton…");
        }}
      >
        {enabled ? label : "Skeleton off"}
      </button>
    </>
  );
}
