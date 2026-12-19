// ─── NEXUS v25 · Magnetic Parallax Element ───────────────────────────────────
// Paradigm 5: Spatial UI — elements that react to cursor with physical feel.

import { useEffect, useRef, useState } from "react";
import { magneticOffset, easings } from "../lib/spatial";
import { cn } from "../utils/cn";

interface Props {
  children: React.ReactNode;
  className?: string;
  strength?: number;
  rotate?: boolean;
}

export function Magnetic({ children, className, strength = 0.4, rotate = true }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0, rx: 0, ry: 0 });
  const rafRef = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let target = { x: 0, y: 0, rx: 0, ry: 0 };
    let current = { x: 0, y: 0, rx: 0, ry: 0 };

    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const { x, y } = magneticOffset(cx, cy, e.clientX, e.clientY, strength);
      target = { x, y, rx: -y * 1.5, ry: x * 1.5 };
    };

    const onLeave = () => {
      target = { x: 0, y: 0, rx: 0, ry: 0 };
    };

    const loop = () => {
      current.x += (target.x - current.x) * 0.12;
      current.y += (target.y - current.y) * 0.12;
      current.rx += (target.rx - current.rx) * 0.1;
      current.ry += (target.ry - current.ry) * 0.1;
      setOffset({ ...current });
      rafRef.current = requestAnimationFrame(loop);
    };

    el.addEventListener("mousemove", onMove);
    el.addEventListener("mouseleave", onLeave);
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      el.removeEventListener("mousemove", onMove);
      el.removeEventListener("mouseleave", onLeave);
      cancelAnimationFrame(rafRef.current);
    };
  }, [strength]);

  const style = rotate
    ? {
        transform: `translate(${offset.x}px, ${offset.y}px) rotateX(${offset.rx}deg) rotateY(${offset.ry}deg)`,
        transition: "none",
      }
    : {
        transform: `translate(${offset.x}px, ${offset.y}px)`,
        transition: "none",
      };

  // Use _easings to keep the import (future extension)
  void easings;

  return (
    <div ref={ref} className={cn("will-change-transform", className)} style={style}>
      {children}
    </div>
  );
}
