export function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) seconds = 0;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function formatLongTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) seconds = 0;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h} hr ${m} min`;
  return `${m} min`;
}

export function uid(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h << 5) - h + str.charCodeAt(i);
  return Math.abs(h);
}

export function trackKey(t: { title: string; artist: string }) {
  return `${t.title}::${t.artist}`.toLowerCase();
}

/** Extract a dominant + vibrant accent color from artwork using a canvas. */
const paletteCache = new Map<string, { accent: string; secondary: string; rgb: [number, number, number] }>();

export function extractPalette(url: string): Promise<{ accent: string; secondary: string; rgb: [number, number, number] }> {
  const cached = paletteCache.get(url);
  if (cached) return Promise.resolve(cached);
  return new Promise((resolve) => {
    const fallback = { accent: "#8b5cf6", secondary: "#22d3ee", rgb: [139, 92, 246] as [number, number, number] };
    if (!url) return resolve(fallback);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 32;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(fallback);
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        let best: [number, number, number] = [139, 92, 246];
        let bestScore = -1;
        let second: [number, number, number] = [34, 211, 238];
        let secondScore = -1;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
          if (a < 200) continue;
          const max = Math.max(r, g, b), min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          // prefer saturated, mid-bright colors
          const score = sat * 2.4 + (1 - Math.abs(lum - 0.55)) + (max / 255) * 0.4;
          if (score > bestScore) {
            second = best; secondScore = bestScore;
            best = [r, g, b]; bestScore = score;
          } else if (score > secondScore) {
            second = [r, g, b]; secondScore = score;
          }
        }
        const boost = (c: [number, number, number]): [number, number, number] => {
          const max = Math.max(...c);
          if (max < 90) {
            const k = 110 / Math.max(1, max);
            return [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
          }
          return c;
        };
        const a = boost(best), s = boost(second);
        const toHex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
        const pal = { accent: toHex(a), secondary: toHex(s), rgb: a };
        paletteCache.set(url, pal);
        resolve(pal);
      } catch {
        resolve(fallback);
      }
    };
    img.onerror = () => resolve(fallback);
    img.src = url;
  });
}
