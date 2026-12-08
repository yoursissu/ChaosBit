import { useEffect, useRef } from "react";

interface Props {
  accent: string;
  secondary: string;
  className?: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.slice(0, 6);
  const num = parseInt(full || "8b5cf6", 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rotateHue([r, g, b]: [number, number, number], deg: number): string {
  // convert to hsl, shift hue, back to rgb
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  let h = 0;
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  h = (h + deg + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r1, g1, b1] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `rgb(${Math.round((r1 + m) * 255)}, ${Math.round((g1 + m) * 255)}, ${Math.round((b1 + m) * 255)})`;
}

const ALPHA = (a: number) => `rgba(255,255,255,${a})`;

/**
 * Dynamic mesh gradient: several large radial blobs in the artwork's palette,
 * drifting slowly and blended additively. Drawn on a tiny canvas and scaled up
 * with a CSS blur, which keeps it smooth and cheap.
 */
export function MeshGradient({ accent, secondary, className = "" }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = 96;
    const H = 64;
    canvas.width = W;
    canvas.height = H;

    const a = rotateHue(hexToRgb(accent), 0);
    const b = rotateHue(hexToRgb(secondary), 0);
    const c = rotateHue(hexToRgb(accent), -38);
    const d = rotateHue(hexToRgb(secondary), 46);

    const blobs = [
      { color: a, r: 0.55, sx: 0.21, sy: 0.17, px: 0.0, py: 1.1 },
      { color: b, r: 0.5, sx: 0.27, sy: 0.23, px: 2.1, py: 0.4 },
      { color: c, r: 0.46, sx: 0.33, sy: 0.19, px: 4.2, py: 2.6 },
      { color: d, r: 0.42, sx: 0.19, sy: 0.31, px: 1.4, py: 3.9 },
      { color: a, r: 0.34, sx: 0.39, sy: 0.29, px: 5.3, py: 1.8 },
    ];

    let raf = 0;
    const started = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const t = (now - started) / 1000;
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = "lighter";
      for (const blob of blobs) {
        const x = (0.5 + 0.4 * Math.sin(t * blob.sx + blob.px)) * W;
        const y = (0.5 + 0.4 * Math.cos(t * blob.sy + blob.py)) * H;
        const r = blob.r * W;
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, blob.color);
        grad.addColorStop(0.55, blob.color.replace("rgb", "rgba").replace(")", ", 0.45)"));
        grad.addColorStop(1, ALPHA(0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [accent, secondary]);

  return <canvas ref={ref} className={`mesh-gradient ${className}`} aria-hidden="true" />;
}
