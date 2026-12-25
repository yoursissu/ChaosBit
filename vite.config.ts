import { readFileSync } from "node:fs";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// The app version shown by the in-app updater on the web build. The Android
// build reports its own versionName through App.getInfo() instead.
const appVersion = (() => {
  try {
    const raw = readFileSync(new URL("./package.json", import.meta.url), "utf8");
    return String((JSON.parse(raw) as { version?: string }).version ?? "0.0.0");
  } catch {
    return "0.0.0";
  }
})();

// The preview hostname is supplied per-process (it changes between VM restores),
// so it is read from the environment instead of being committed to this file.
const previewHosts = (process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);

// Supabase client settings are resolved inside defineConfig below, so that
// values from .env (and .env.local) are loaded through Vite's loadEnv.

/* -------------------------------------------------------------------------
   /api/geo — server-side country detection for ChaosBit.

   The browser never sends or receives an IP address. This endpoint reads the
   ISO country that the hosting edge already resolved (Cloudflare, Vercel,
   App Engine, Fly), and only if none is present does it perform the lookup
   itself from the socket address. The response carries a two-letter code and
   the method used — nothing else.

   In production, host the same route (or a `_middleware`/worker) so the edge
   header is present; otherwise a public-IP lookup runs server-side. On a LAN
   or loopback with no edge header the endpoint honestly reports "none" and
   the client falls back to the saved region preference, then the global
   catalog.
   ------------------------------------------------------------------------- */

type GeoSource = "edge" | "ip" | "none";

interface GeoResult {
  country: string | null;
  source: GeoSource;
  ttl: number;
}

const GEO_TTL_SECONDS = 6 * 60 * 60;

const EDGE_COUNTRY_HEADERS = [
  "cf-ipcountry",
  "x-vercel-ip-country",
  "x-country-code",
  "x-geo-country",
  "x-appengine-country",
  "x-client-country",
  "fly-country",
  "x-country",
];

const NON_COUNTRIES = new Set(["XX", "T1", "A1", "A2", "O1", "EU", "AP", "ZZ"]);

function normalizeCountry(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || NON_COUNTRIES.has(code)) return null;
  return code;
}

function edgeCountry(headers: Record<string, unknown>): string | null {
  for (const name of EDGE_COUNTRY_HEADERS) {
    const code = normalizeCountry(headers[name]);
    if (code) return code;
  }
  return null;
}

/** Strip IPv4-mapped IPv6 and refuse private / loopback addresses. */
function publicAddress(raw: string | undefined): string | null {
  if (!raw) return null;
  const ip = raw.replace(/^::ffff:/i, "").trim();
  if (!ip) return null;
  if (
    ip === "::1" ||
    ip.startsWith("127.") ||
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    ip.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    /^f[cd][0-9a-f]{2}:/i.test(ip) ||
    /^fe80:/i.test(ip)
  ) {
    return null;
  }
  return ip;
}

async function lookupCountry(ip: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/country/`, {
      signal: controller.signal,
      headers: { Accept: "text/plain", "User-Agent": "ChaosBit/1.0 geo" },
    });
    if (!res.ok) return null;
    return normalizeCountry(await res.text());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function geoMiddleware() {
  return async (
    req: { headers: Record<string, unknown>; socket?: { remoteAddress?: string } },
    res: {
      statusCode: number;
      setHeader: (name: string, value: string) => void;
      end: (body?: string) => void;
    }
  ) => {
    let result: GeoResult = { country: null, source: "none", ttl: GEO_TTL_SECONDS };

    const fromEdge = edgeCountry(req.headers ?? {});
    if (fromEdge) {
      result = { country: fromEdge, source: "edge", ttl: GEO_TTL_SECONDS };
    } else {
      const ip = publicAddress(req.socket?.remoteAddress);
      if (ip) {
        const country = await lookupCountry(ip);
        if (country) result = { country, source: "ip", ttl: GEO_TTL_SECONDS };
      }
    }

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    // Country only — cacheable, but never sharable across users by a proxy.
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "CF-IPCountry, X-Vercel-IP-Country");
    res.end(JSON.stringify(result));
  };
}

function geoEndpoint(): Plugin {
  return {
    name: "chaosbit-geo-endpoint",
    configureServer(server) {
      server.middlewares.use("/api/geo", geoMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use("/api/geo", geoMiddleware());
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const supabaseUrl =
    env.VITE_SUPABASE_URL || env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const supabaseAnonKey =
    env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "";
  return {
  plugins: [react(), geoEndpoint()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(supabaseUrl),
    "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(supabaseAnonKey),
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    strictPort: true,
    allowedHosts: [...previewHosts, ".freebuff.site"],
  },
  };
});
