import { useEffect, useRef } from "react";
import { engine } from "../audio/engine";
import { useApp } from "../state/store";

interface Props {
  bars?: number;
  className?: string;
  mode?: "bars" | "wave";
}

/** Real-time FFT visualizer driven by the audio engine's analyser node. */
export function Visualizer({ bars = 64, className = "", mode = "bars" }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { settings } = useApp();
  const reduceMotion = !!settings.reduceMotion;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const smoothed = new Float32Array(bars);
    const accent = () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#8b5cf6";
    const accent2 = () => getComputedStyle(document.documentElement).getPropertyValue("--accent-2").trim() || "#22d3ee";

    const osReduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const reduced = reduceMotion || osReduced;

    const draw = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) return;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      ctx.clearRect(0, 0, w, h);
      const spectrum = engine.getSpectrum();
      if (!spectrum.length) return;
      const step = Math.max(1, Math.floor(spectrum.length / bars));
      for (let i = 0; i < bars; i++) {
        let sum = 0;
        for (let j = 0; j < step; j++) sum += spectrum[i * step + j] ?? 0;
        const value = sum / step / 255;
        smoothed[i] = Math.max(value, smoothed[i] * 0.86);
      }
      const grad = ctx.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0, accent());
      grad.addColorStop(1, accent2());
      const bw = w / bars;
      for (let i = 0; i < bars; i++) {
        const value = smoothed[i];
        const bh = Math.max(h * 0.02, value * h);
        if (mode === "wave") {
          const x = i * bw;
          ctx.fillStyle = grad;
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.roundRect(x + bw * 0.25, (h - bh) / 2, bw * 0.5, bh, bw * 0.25);
          ctx.fill();
        } else {
          ctx.fillStyle = grad;
          ctx.globalAlpha = 0.35 + value * 0.65;
          ctx.beginPath();
          ctx.roundRect(i * bw + bw * 0.12, h - bh, bw * 0.76, bh, bw * 0.38);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    if (reduced) {
      // Draw one static frame and never animate.
      draw();
      return;
    }

    let raf = 0;
    const loop = () => {
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [bars, mode, reduceMotion]);

  return <canvas ref={ref} className={`visualizer ${className}`} role="img" aria-label="Audio visualizer" />;
}