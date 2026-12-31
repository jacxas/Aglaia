import { useEffect, useRef } from 'react';
import type { OrbMaterial, OrbShape } from '../appearance';

export type OrbeMaterial = OrbMaterial;

interface VisualOrbeProps {
  isThinking: boolean;
  isSpeaking: boolean;
  mood?: string;
  material?: OrbeMaterial;
  shape?: OrbShape;
}

export default function VisualOrbe({
  isThinking,
  isSpeaking,
  mood,
  material = 'gold_liquid',
  shape = 'sphere',
}: VisualOrbeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeMaterial: OrbeMaterial = (() => {
    if (material) return material;
    if (mood === 'focused') return 'gold_liquid';
    if (mood === 'cheeky') return 'opal';
    if (mood === 'surprised') return 'bronze';
    return 'graphite';
  })();

  const activeShape: OrbShape = shape || 'sphere';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationId: number;
    let time = 0;

    const dpr = window.devicePixelRatio || 1;
    const size = 200;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const buildMaterialGradient = (
      cx: number,
      cy: number,
      baseR: number,
      t: number
    ): CanvasGradient => {
      const grad = ctx.createRadialGradient(
        cx - baseR * 0.25,
        cy - baseR * 0.25,
        baseR * 0.05,
        cx,
        cy,
        baseR * 1.18
      );

      switch (activeMaterial) {
        case 'graphite':
          grad.addColorStop(0, '#71717a');
          grad.addColorStop(0.32, '#27272a');
          grad.addColorStop(0.75, '#18181b');
          grad.addColorStop(1, '#09090b');
          break;
        case 'bronze':
          grad.addColorStop(0, '#fbe0c4');
          grad.addColorStop(0.3, '#cd7f32');
          grad.addColorStop(0.7, '#8c4f1c');
          grad.addColorStop(1, '#3b1d11');
          break;
        case 'opal': {
          const hueShift = (t * 15) % 360;
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.28, `hsla(${(hueShift + 55) % 360}, 70%, 88%, 0.92)`);
          grad.addColorStop(0.6, `hsla(${(hueShift + 195) % 360}, 72%, 82%, 0.88)`);
          grad.addColorStop(0.88, `hsla(${(hueShift + 285) % 360}, 65%, 76%, 0.85)`);
          grad.addColorStop(1, '#93c5fd');
          break;
        }
        case 'ivory':
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.38, '#f5f0e6');
          grad.addColorStop(0.78, '#d6cfc2');
          grad.addColorStop(1, '#9a9285');
          break;
        case 'gold_liquid':
        default:
          grad.addColorStop(0, '#fffcf3');
          grad.addColorStop(0.25, '#fddf8a');
          grad.addColorStop(0.65, '#d4af37');
          grad.addColorStop(1, '#8c681b');
          break;
      }
      return grad;
    };

    const auraStrokeColor = (() => {
      switch (activeMaterial) {
        case 'graphite':
          return 'rgba(148, 163, 184, 0.14)';
        case 'bronze':
          return 'rgba(205, 127, 50, 0.16)';
        case 'opal':
          return 'rgba(147, 197, 253, 0.2)';
        case 'ivory':
          return 'rgba(214, 207, 194, 0.22)';
        case 'gold_liquid':
        default:
          return 'rgba(212, 175, 55, 0.15)';
      }
    })();

    const traceShapePath = (
      cx: number,
      cy: number,
      baseR: number,
      ampMult: number,
      t: number
    ) => {
      if (activeShape === 'prism') {
        const sides = 6;
        const rot = t * 0.22;
        ctx.beginPath();
        for (let i = 0; i < sides; i++) {
          const angle = rot + (i / sides) * Math.PI * 2;
          const r = baseR * 1.06 + Math.sin(t * 2 + i * 1.4) * 2.5 * ampMult;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        return;
      }

      if (activeShape === 'monolith') {
        const wobble = Math.sin(t * 1.4) * 2.5 * ampMult;
        const w = baseR * 0.78 + wobble * 0.4;
        const h = baseR * 1.18 + wobble * 0.7;
        const bevel = baseR * 0.22;
        ctx.beginPath();
        ctx.moveTo(cx, cy - h);
        ctx.lineTo(cx + w, cy - bevel);
        ctx.lineTo(cx + w * 0.72, cy + h * 0.85);
        ctx.lineTo(cx, cy + h);
        ctx.lineTo(cx - w * 0.72, cy + h * 0.85);
        ctx.lineTo(cx - w, cy - bevel);
        ctx.closePath();
        return;
      }

      if (activeShape === 'bloom') {
        const points = 140;
        const petals = 6;
        ctx.beginPath();
        for (let i = 0; i <= points; i++) {
          const angle = (i / points) * Math.PI * 2;
          const petal = Math.cos(angle * petals + t * 0.8) * 11 * (0.75 + 0.25 * ampMult);
          const breathe = Math.sin(angle * 3 - t * 1.5) * 2.5 * ampMult;
          const r = baseR * 0.94 + petal + breathe;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        return;
      }

      // Default: organic multi-wave sphere
      const points = 120;
      ctx.beginPath();
      for (let i = 0; i <= points; i++) {
        const angle = (i / points) * Math.PI * 2;
        let w1 = Math.sin(angle * 3 + t * 1.8) * 5 * ampMult;
        let w2 = Math.cos(angle * 5 - t * 1.3) * 3 * ampMult;
        let w3 = Math.sin(angle * 8 + t * 2.5) * 1.5 * ampMult;

        if (activeMaterial === 'opal') {
          w1 = Math.sin(angle * 4 + t * 2.2) * 6 * ampMult;
          w2 = Math.cos(angle * 6 - t * 1.7) * 4 * ampMult;
          w3 = Math.sin(angle * 10 + t * 3.3) * 2 * ampMult;
        }
        const r = baseR + w1 + w2 + w3;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    const render = () => {
      ctx.clearRect(0, 0, size, size);

      let speed = 0.018;
      let baseRadius = 54;
      let ampMult = 0.8;

      if (isThinking) {
        speed = 0.06;
        ampMult = 1.5;
      } else if (isSpeaking) {
        speed = 0.04;
        ampMult = 1.2;
        baseRadius += Math.sin(time * 5) * 3.5;
      }

      if (activeMaterial === 'graphite') {
        speed *= 0.55;
        ampMult *= 0.4;
      } else if (activeMaterial === 'bronze') {
        speed *= 0.35;
        ampMult *= 0.25;
      } else if (activeMaterial === 'opal') {
        speed *= 1.15;
        ampMult *= 1.05;
      } else if (activeMaterial === 'ivory') {
        speed *= 0.65;
        ampMult *= 0.5;
      }

      time += speed;

      const cx = size / 2;
      const cy = size / 2;

      // Delicate orbital frame
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius + 19 + Math.sin(time * 1.3) * 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = auraStrokeColor;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius + 31 + Math.cos(time * 0.9) * 2, 0, Math.PI * 2);
      ctx.strokeStyle = auraStrokeColor;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.globalAlpha = 1;

      const grad = buildMaterialGradient(cx, cy, baseRadius, time);

      if (activeShape === 'ring') {
        // Minimal concentric luminous ring with orbital arc
        ctx.save();
        ctx.strokeStyle = grad;
        ctx.lineWidth = 14 + Math.sin(time * 2) * 1.6 * ampMult;
        ctx.beginPath();
        ctx.arc(cx, cy, baseRadius * 0.96, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = activeMaterial === 'ivory' ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, baseRadius * 0.96, time * 0.8, time * 0.8 + Math.PI * 0.65);
        ctx.stroke();

        ctx.strokeStyle = auraStrokeColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, cy, baseRadius * 0.56, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else {
        traceShapePath(cx, cy, baseRadius, ampMult, time);
        ctx.fillStyle = grad;
        ctx.fill();

        // Subtle shape-specific internal geometry
        ctx.save();
        if (activeShape === 'prism') {
          const rot = time * 0.22;
          ctx.strokeStyle = activeMaterial === 'ivory' ? 'rgba(90,82,70,0.24)' : 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 1;
          for (let i = 0; i < 6; i++) {
            const angle = rot + (i / 6) * Math.PI * 2;
            const r = baseRadius * 1.06 + Math.sin(time * 2 + i * 1.4) * 2.5 * ampMult;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
            ctx.stroke();
          }
        } else if (activeShape === 'monolith') {
          ctx.strokeStyle = activeMaterial === 'ivory' ? 'rgba(90,82,70,0.22)' : 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx, cy - baseRadius * 1.15);
          ctx.lineTo(cx, cy + baseRadius * 1.15);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(cx - baseRadius * 0.72, cy - baseRadius * 0.2);
          ctx.lineTo(cx + baseRadius * 0.72, cy - baseRadius * 0.2);
          ctx.stroke();
        } else if (activeShape === 'bloom') {
          ctx.strokeStyle = activeMaterial === 'ivory' ? 'rgba(90,82,70,0.18)' : 'rgba(255,255,255,0.24)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(cx, cy, baseRadius * 0.42, 0, Math.PI * 2);
          ctx.stroke();
        } else if (activeMaterial === 'graphite') {
          ctx.strokeStyle = 'rgba(245, 215, 127, 0.35)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx - 24, cy - 22);
          ctx.lineTo(cx - 8, cy - 12);
          ctx.lineTo(cx + 8, cy - 24);
          ctx.lineTo(cx + 24, cy - 8);
          ctx.stroke();
        } else if (activeMaterial === 'bronze') {
          ctx.strokeStyle = 'rgba(59, 29, 17, 0.4)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(cx, cy, baseRadius * 0.62, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(cx - baseRadius * 0.22, cy - baseRadius * 0.22, baseRadius * 0.28, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
          ctx.fill();
        }
        ctx.restore();
      }

      animationId = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(animationId);
  }, [isThinking, isSpeaking, activeMaterial, activeShape]);

  const shadowColor = (() => {
    switch (activeMaterial) {
      case 'graphite':
        return 'rgba(113, 113, 122, 0.18)';
      case 'bronze':
        return 'rgba(180, 105, 42, 0.24)';
      case 'opal':
        return 'rgba(147, 197, 253, 0.28)';
      case 'ivory':
        return 'rgba(214, 207, 194, 0.28)';
      case 'gold_liquid':
      default:
        return 'rgba(212, 175, 55, 0.25)';
    }
  })();

  const radius = isThinking ? '32px' : isSpeaking ? '24px' : '14px';

  return (
    <div className="relative flex items-center justify-center mx-auto">
      <div
        className={`absolute inset-0 rounded-full blur-3xl transition-transform duration-700 ${
          isThinking ? 'scale-120 opacity-60' : isSpeaking ? 'scale-110 opacity-45' : 'scale-95 opacity-25'
        }`}
        style={{ backgroundColor: shadowColor }}
      />
      <canvas
        ref={canvasRef}
        style={{
          filter: `drop-shadow(0 0 ${radius} ${shadowColor})`,
          transition: 'filter 0.45s ease-in-out',
        }}
        className="z-10 relative"
      />
    </div>
  );
}
