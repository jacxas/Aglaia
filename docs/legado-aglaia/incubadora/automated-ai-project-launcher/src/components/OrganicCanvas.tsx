// ─── NEXUS v25 · Organic Living Canvas ──────────────────────────────────────
// Paradigm 5: Ambient reactive background. Not particles — fluid fields.
// Reacts to mouse position + time. Generates an ever-shifting mesh topology.

import { useEffect, useRef } from "react";
import { noise } from "../lib/spatial";

export function OrganicCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const mouse = useRef({ x: -9999, y: -9999 });

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0, t = 0;

    const resize = () => {
      canvas.width  = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const onMove = (e: MouseEvent) => {
      mouse.current.x = e.clientX;
      mouse.current.y = e.clientY;
    };
    window.addEventListener("mousemove", onMove);

    // Grid-based force field
    const GRID = 24; // cells per dimension (low-res grid)

    const draw = () => {
      t += 0.004;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const w = canvas.width;
      const h = canvas.height;
      const cellW = w / GRID;
      const cellH = h / GRID;

      // Draw field lines
      ctx.lineWidth = 0.5;
      for (let i = 0; i <= GRID; i++) {
        for (let j = 0; j <= GRID; j++) {
          const px = i * cellW;
          const py = j * cellH;

          // Dist to mouse
          const mdx = px - mouse.current.x;
          const mdy = py - mouse.current.y;
          const mDist = Math.sqrt(mdx * mdx + mdy * mdy);
          const mouseForce = mDist < 220 ? (1 - mDist / 220) : 0;

          const nx = noise(i * 0.15 + t, j * 0.15 + t * 0.7) - 0.5;
          const ny = noise(i * 0.17 + t * 0.8, j * 0.13 - t) - 0.5;

          const angle = Math.atan2(ny + mouseForce * (mdy / (mDist + 0.1)), nx + mouseForce * (mdx / (mDist + 0.1)));
          const len = 8 + 4 * Math.sin(t * 2 + i * 0.1 + j * 0.1);

          const ex = px + Math.cos(angle) * len;
          const ey = py + Math.sin(angle) * len;

          const hue = 185 + Math.sin(t * 0.5 + i * 0.05) * 30 + j * 0.5;
          const alpha = 0.06 + 0.08 * Math.sin(t + i * 0.1 + j * 0.08) + mouseForce * 0.3;

          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(ex, ey);
          ctx.strokeStyle = `hsla(${hue}, 85%, 65%, ${alpha})`;
          ctx.stroke();
        }
      }

      // Glow nodes at grid intersections that are near mouse
      for (let i = 0; i < GRID; i++) {
        for (let j = 0; j < GRID; j++) {
          const px = i * cellW;
          const py = j * cellH;
          const mdx = px - mouse.current.x;
          const mdy = py - mouse.current.y;
          const mDist = Math.sqrt(mdx * mdx + mdy * mdy);
          if (mDist < 140) {
            const intensity = 1 - mDist / 140;
            ctx.beginPath();
            ctx.arc(px, py, 1.5 * intensity + 0.3, 0, Math.PI * 2);
            ctx.fillStyle = `hsla(190, 90%, 70%, ${0.4 * intensity})`;
            ctx.fill();
          }
        }
      }

      raf = requestAnimationFrame(draw);
    };

    draw();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMove);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      className="fixed inset-0 z-0 pointer-events-none"
      style={{ opacity: 0.7, mixBlendMode: "screen" }}
    />
  );
}
