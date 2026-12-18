import { useEffect, useRef } from "react";

// Draw the latitude rings once. CSS handles the gentle breathing motion.
export default function Orb() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 500, 500);
    for (let i = 0; i <= 76; i++) {
      const latitude = (i * Math.PI) / 76;
      const r = Math.sin(latitude);
      const n = Math.round(200 * r);
      for (let j = 0; j < n; j++) {
        const a = (2 * Math.PI * j) / n;
        const x = r * Math.cos(a);
        const z = r * Math.sin(a);
        const y = Math.cos(latitude);
        const wave = Math.sin(3 * a + 5 * y) * r * r;
        const light = (1 + z) / 2;
        ctx.fillStyle = `rgba(198,255,117,${0.13 + light * 0.8})`;
        ctx.beginPath();
        ctx.arc(
          250 + 210 * x,
          250 + 190 * y + 75 * z + 43 * wave,
          1 + light * 1.65,
          0,
          2 * Math.PI,
        );
        ctx.fill();
      }
    }
  }, []);
  return (
    <canvas
      aria-hidden="true"
      className="orb"
      ref={canvas}
      width="500"
      height="500"
    />
  );
}
