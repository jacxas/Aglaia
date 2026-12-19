// ─── NEXUS v25 · Streaming Text ─────────────────────────────────────────────
// Paradigm 5: text appears character-by-character like LLM streaming,
// with natural variance in timing per character.

import { useEffect, useState } from "react";

interface Props {
  text: string;
  speed?: number;        // base ms per char
  variance?: number;     // randomness factor (0-1)
  className?: string;
  onDone?: () => void;
  active?: boolean;      // only stream when active
  keyId?: string;        // reset when keyId changes
}

export function StreamText({ text, speed = 18, variance = 0.6, className, onDone, active = true, keyId }: Props) {
  const [shown, setShown] = useState("");

  useEffect(() => {
    if (!active) { setShown(text); return; }
    setShown("");
    let i = 0;
    let cancelled = false;

    const tick = () => {
      if (cancelled || i >= text.length) {
        if (i >= text.length) onDone?.();
        return;
      }
      i++;
      setShown(text.slice(0, i));
      const pause = speed * (1 + (Math.random() - 0.5) * variance);
      // Punctuation pause
      const ch = text[i - 1];
      const mult = (ch === "." || ch === "," || ch === "。") ? 3 : ch === " " ? 0.5 : 1;
      setTimeout(tick, pause * mult);
    };

    const t = setTimeout(tick, 50);
    return () => { cancelled = true; clearTimeout(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, speed, active, keyId]);

  return (
    <span className={className}>
      {shown}
      {shown.length < text.length && active && (
        <span className="inline-block w-[2px] h-[1em] bg-cyan-400 ml-0.5 align-middle animate-pulse" />
      )}
    </span>
  );
}
