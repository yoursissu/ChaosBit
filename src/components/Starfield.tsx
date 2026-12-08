import { useEffect, useRef } from "react";

interface Star {
  x: number;
  y: number;
  z: number;
  r: number;
  hue: number;
  phase: number;
  speed: number;
}

export function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let stars: Star[] = [];
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const build = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(320, Math.round((w * h) / 5200));
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        z: Math.random() * 0.8 + 0.2,
        r: Math.random() * 1.3 + 0.25,
        hue: Math.random() < 0.22 ? 190 : Math.random() < 0.4 ? 280 : 0,
        phase: Math.random() * Math.PI * 2,
        speed: Math.random() * 0.0012 + 0.0004,
      }));
    };

    build();
    const resize = () => build();
    window.addEventListener("resize", resize);

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const s of stars) {
        const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(t * s.speed + s.phase));
        s.y += s.z * 0.045;
        if (s.y > h + 2) s.y = -2;
        ctx.beginPath();
        ctx.fillStyle =
          s.hue === 0
            ? `rgba(255,255,255,${twinkle * s.z})`
            : `hsla(${s.hue}, 90%, 78%, ${twinkle * s.z})`;
        ctx.arc(s.x, s.y, s.r * (0.7 + twinkle * 0.5), 0, Math.PI * 2);
        ctx.fill();
        if (s.r > 1.1) {
          ctx.fillStyle = `rgba(255,255,255,${twinkle * 0.05})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r * 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div className="starfield" aria-hidden="true">
      <div className="nebula nebula-1" />
      <div className="nebula nebula-2" />
      <div className="nebula nebula-3" />
      <canvas ref={ref} />
    </div>
  );
}
