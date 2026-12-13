/**
 * App themes.
 *
 * A theme is a full UI design of the app, not a light or dark mode. The base
 * stylesheet is the previous design; a theme with `css` adds its own design
 * layer on top while it is active.
 *
 * To add a theme, add one entry here. It shows up in Settings → Theme.
 */

import compactCss from "../styles-compact.css?inline";

export interface AppTheme {
  id: string;
  name: string;
  /** Short line shown under the name. */
  note: string;
  /** Colours for the mini preview box. */
  swatch: { bg: string; card: string; accent: string; text: string; radius: number };
  /** Design layer injected while this theme is active. */
  css?: string;
}

export const DEFAULT_SKIN = "compact";

export const APP_THEMES: AppTheme[] = [
  {
    id: "classic",
    name: "Classic Glass",
    note: "Previous app design",
    swatch: { bg: "#06070b", card: "#161924", accent: "#1ed760", text: "#f3f5fa", radius: 7 },
  },
  {
    id: "compact",
    name: "Ember Noir",
    note: "Current app design",
    swatch: { bg: "#0a0909", card: "#171314", accent: "#ff5277", text: "#f4ecdd", radius: 2 },
    css: compactCss,
  },
];

/** The theme for an id. Unknown or old ids fall back to the current design. */
export function appThemeFor(id: string | undefined): AppTheme {
  return (
    APP_THEMES.find((t) => t.id === id) ??
    APP_THEMES.find((t) => t.id === DEFAULT_SKIN) ??
    APP_THEMES[0]
  );
}
