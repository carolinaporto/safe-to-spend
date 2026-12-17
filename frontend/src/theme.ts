// The single source of truth for every colour, spacing, radius, shadow and
// type value in the app. No styled component may hardcode a hex or a length
// value that could live here instead.
//
// Visual direction "Placar" (docs/design/directions/c2 + c3): a scoreboard
// for your money. Two palettes share one token shape:
//   dark  = "Placar suave"  (graphite, warm off-white, soft chartreuse)
//   light = "Placar claro"  (warm stone, charcoal ink, olive)
// Status colours have fixed meanings in both: success = within plan,
// warning = attention, danger = over the limit. Never decorative.
//
// Every text colour below meets WCAG AA (4.5:1) on bg, surface and
// surfaceRaised of its own palette; see the contrast notes per token.
//
// Spacing and type are in `rem`, so the whole UI scales with the root
// font-size — which GlobalStyle shrinks on small screens.

export type ThemeMode = "light" | "dark";

interface Palette {
  color: {
    bg: string;
    surface: string;
    surfaceRaised: string;
    /** Control outlines (inputs, ghost buttons): ≥3:1 against surface. */
    border: string;
    /** Dividers and grid lines: deliberately faint. */
    borderSoft: string;

    text: string;
    textMuted: string;
    textFaint: string;

    // Brand / interactive. "primary" is the scoreboard green.
    primary: string;
    primaryHover: string;
    primaryText: string;

    // Status — text tones (AA on every surface)…
    success: string;
    warning: string;
    danger: string;
    // …and fill tones (day squares, bars, badges) with their on-colour.
    successFill: string;
    warningFill: string;
    dangerFill: string;
    onSuccess: string;
    onWarning: string;
    onDanger: string;
    /** A past day that stayed within plan — quieter than "today". */
    dayDone: string;
    /** A future day / empty track. */
    dayFuture: string;
    /** Neutral chart bars (never pure white on dark). */
    bar: string;

    inflow: string;
    outflow: string;

    focusRing: string;
    scrim: string;
  };
  nature: {
    essential: string;
    discretionary: string;
    setup: string;
    fee: string;
    income: string;
    /** Bills taken off the top in the monthly budget mode. */
    fixed: string;
  };
  allocation: {
    reserve: string;
    committed: string;
    recurring: string;
    free: string;
  };
  chartPalette: readonly string[];
  shadow: { sm: string; md: string; card: string; lg: string };
}

const dark: Palette = {
  color: {
    bg: "#1E2227",
    surface: "#262B31",
    surfaceRaised: "#30363D",
    border: "#717985",
    borderSoft: "#363C44",

    text: "#D9D5CC", //       10.9:1 on bg, 8.3:1 on raised
    textMuted: "#B8B5AD", //  7.6:1 on bg
    textFaint: "#A3A19A", //  4.7:1 on raised

    primary: "#B9D46A", //    9.7:1 on bg
    primaryHover: "#C8E07E",
    primaryText: "#1E2227",

    success: "#B9D46A",
    warning: "#E0AE62", //    7.9:1 on bg
    danger: "#E8968A", //     6.9:1 on bg, 5.3:1 on raised
    successFill: "#B9D46A",
    warningFill: "#E0AE62",
    dangerFill: "#D98376",
    onSuccess: "#1E2227",
    onWarning: "#1E2227",
    onDanger: "#1E2227",
    dayDone: "#4A5636",
    dayFuture: "#30363D",
    bar: "#BDB9B0",

    inflow: "#B9D46A",
    outflow: "#E8968A",

    focusRing: "#B9D46A",
    scrim: "rgba(14, 16, 19, 0.6)",
  },
  nature: {
    essential: "#8FB3E0",
    discretionary: "#B9A3E0",
    setup: "#E0AE62",
    fee: "#D9C26A",
    income: "#B9D46A",
    fixed: "#7FC8C0",
  },
  allocation: {
    reserve: "#7FC8C0",
    committed: "#E0AE62",
    recurring: "#B9A3E0",
    free: "#B9D46A",
  },
  chartPalette: [
    "#8FB3E0",
    "#E0AE62",
    "#B9D46A",
    "#B9A3E0",
    "#E3A0C4",
    "#7FC8C0",
    "#D9C26A",
    "#E8968A",
    "#9CCFA8",
    "#C9B79C",
    "#A8C4D9",
    "#D4A5E0",
    "#BDB9B0",
    "#E6C08F",
  ],
  shadow: {
    sm: "0 1px 2px rgba(0, 0, 0, 0.3)",
    md: "0 6px 16px rgba(0, 0, 0, 0.3)",
    card: "none",
    lg: "0 18px 40px rgba(0, 0, 0, 0.45)",
  },
};

const light: Palette = {
  color: {
    bg: "#ECE9E3",
    surface: "#F6F4F0",
    surfaceRaised: "#E4E0D8",
    border: "#8C867B",
    borderSoft: "#D5D0C6",

    text: "#2A2B2E", //       11.7:1 on bg
    textMuted: "#4A4945", //  7.4:1 on bg
    textFaint: "#5C5B55", //  5.1:1 on raised

    primary: "#4F6B12", //    5.0:1 on bg, 4.6:1 on raised (large/bold use)
    primaryHover: "#425A0F",
    primaryText: "#F6F4F0",

    success: "#46600E", //    5.9:1 on bg
    warning: "#7E5200", //    5.6:1 on bg
    danger: "#A03C30", //     5.4:1 on bg, 4.9:1 on raised
    successFill: "#4F6B12",
    warningFill: "#E3B15A",
    dangerFill: "#B34B3B",
    onSuccess: "#F6F4F0",
    onWarning: "#2A2B2E",
    onDanger: "#F6F4F0",
    dayDone: "#B7C38E",
    dayFuture: "#DDD8CE",
    bar: "#55544E",

    inflow: "#46600E",
    outflow: "#A03C30",

    focusRing: "#4F6B12",
    scrim: "rgba(42, 43, 46, 0.42)",
  },
  nature: {
    essential: "#2F5E8C",
    discretionary: "#6A4A9C",
    setup: "#8A5A00",
    fee: "#6E6400",
    income: "#46600E",
    fixed: "#2E7A72",
  },
  allocation: {
    reserve: "#2E7A72",
    committed: "#C08A2E",
    recurring: "#7E63B0",
    free: "#5F7F1A",
  },
  chartPalette: [
    "#2F5E8C",
    "#C08A2E",
    "#5F7F1A",
    "#7E63B0",
    "#B0517F",
    "#2E7A72",
    "#8C7A16",
    "#B0463A",
    "#3E8A5A",
    "#8A6E4E",
    "#4E7896",
    "#9A5CB0",
    "#55544E",
    "#B07436",
  ],
  shadow: {
    sm: "0 1px 2px rgba(60, 50, 40, 0.08)",
    md: "0 6px 16px rgba(60, 50, 40, 0.1)",
    card: "none",
    lg: "0 18px 40px rgba(60, 50, 40, 0.18)",
  },
};

export const palettes: Record<ThemeMode, Palette> = { dark, light };

const shared = {
  // Spacing scale, in rem (0.25rem = 4px at a 16px root).
  space: {
    none: "0",
    xxs: "0.125rem",
    xs: "0.25rem",
    sm: "0.5rem",
    md: "0.75rem",
    lg: "1rem",
    xl: "1.5rem",
    xxl: "2rem",
    xxxl: "3rem",
  },

  // Chart geometry (Recharts takes numbers, not CSS lengths).
  chart: {
    height: 260,
    heightSm: 200,
    axisFont: 11,
    axisWidth: 64,
  },

  // Scoreboard: small corners, no shadows, 1px grids.
  radius: {
    sm: "0.25rem",
    md: "0.375rem",
    lg: "0.75rem",
    pill: "999px",
  },

  font: {
    body: '"Inter Tight Variable", "Inter Tight", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    mono: '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  },

  fontSize: {
    xs: "0.75rem",
    sm: "0.8125rem",
    md: "0.9375rem",
    lg: "1.125rem",
    xl: "1.5rem",
    xxl: "2rem",
    display: "2.75rem",
    /** The scoreboard figure ("free today"). */
    score: "clamp(4.5rem, 16vw, 7.5rem)",
  },

  fontWeight: {
    regular: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
    black: 800,
  },

  lineHeight: {
    tight: 1.2,
    normal: 1.5,
  },

  layout: {
    // Wide, with a small margin: full width felt too stretched (owner, 12/2026).
    contentMax: "1600px",
    gutter: "clamp(1.5rem, 4vw, 4rem)",
    sidebarWidth: "13.5rem",
    asideWidth: "23rem",
    topNavHeight: "3.75rem",
    bottomNavHeight: "4.5rem",
  },

  // Media-query breakpoints, in em (respect the user's zoom / font settings).
  bp: {
    sm: "37.5em", // ~600px — collapse multi-column forms
    md: "48em", //   ~768px — switch to the mobile nav
    lg: "64em", //   ~1024px — collapse the dashboard side column
    xl: "90em", //   ~1440px — wide: side panels next to the main column
    xxl: "120em", // ~1920px — very wide: a third, fixed column
  },

  transition: {
    fast: "120ms ease",
    base: "200ms ease",
  },
} as const;

export function buildTheme(mode: ThemeMode) {
  const p = palettes[mode];
  return {
    mode,
    ...shared,
    color: p.color,
    nature: p.nature,
    allocation: p.allocation,
    chartPalette: p.chartPalette,
    shadow: p.shadow,
  };
}

export type Theme = ReturnType<typeof buildTheme>;
