// ─── NEXUS v25 · Ambient Cursor Orb ─────────────────────────────────────────
// Paradigm 5: soft physical orb that trails cursor with spring damping.
// Used as ambient light source on the dark UI.

import { useEffect, useRef } from "react";
import { easings } from "../lib/spatial";

export function CursorOrb() {
  const orb  = useRef<HTMLDivElement>(null);
  const pos  = useRef({ tx: -999, ty: -999, cx: -999, cy: -999 });
  const raf  = useRef(0);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      pos.current.tx = e.clientX;
      pos.current.ty = e.clientY;
    };

    const loop = () => {
      const p = pos.current;
      const k = 0.08;
      p.cx += (p.tx - p.cx) * k;
      p.cy += (p.ty - p.cy) * k;
      if (orb.current) {
        orb.current.style.transform = `translate3d(${p.cx - 180}px, ${p.cy - 180}px, 0)`;
      }
      raf.current = requestAnimationFrame(loop);
    };

    raf.current = requestAnimationFrame(loop);
    window.addEventListener("mousemove", onMove);
    return () => {
      cancelAnimationFrame(raf.current);
      window.removeEventListener("mousemove", onMove);
    };
  }, []);

  void easings;

  return (
    <div
      ref={orb}
      className="fixed top-0 left-0 pointer-events-none z-0 will-change-transform"
      style={{ width: 360, height: 360 }}
    >
      <div
        className="w-full h-full rounded-full"
        style={{
          background: `
            radial-gradient(circle,
              rgba(34,211,238,0.15) 0%,
              rgba(139,92,246,0.08) 35%,
              transparent 70%
            )
          `,
          filter: "blur(40px)",
        }}
      />
    </div>
  );
}
