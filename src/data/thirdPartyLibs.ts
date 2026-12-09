import pkg from "../../package.json";

export interface ThirdPartyLib {
  name: string;
  version: string;
  license: string;
  url: string;
}

const LICENSES: Record<string, string> = {
  react: "MIT",
  "react-dom": "MIT",
  "lucide-react": "ISC",
  "@capacitor/app": "MIT",
  "@capacitor/browser": "MIT",
  "@capacitor/core": "MIT",
  "@capacitor/filesystem": "MIT",
  "@capacitor/splash-screen": "MIT",
  "@capawesome-team/capacitor-file-opener": "MIT",
  vite: "MIT",
  typescript: "Apache-2.0",
  "@capacitor/android": "MIT",
  "@capacitor/cli": "MIT",
  "@types/react": "MIT",
  "@types/react-dom": "MIT",
  "@vitejs/plugin-react": "MIT",
};

export function thirdPartyLibs(): ThirdPartyLib[] {
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  return Object.keys(deps)
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({
      name,
      version: String((deps as Record<string, string>)[name]).replace(/^[\^~]/, ""),
      license: (LICENSES as Record<string, string>)[name] ?? "Unknown",
      url: `https://www.npmjs.com/package/${name}`,
    }));
}
