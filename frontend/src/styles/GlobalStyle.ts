import { createGlobalStyle } from "styled-components";

export const GlobalStyle = createGlobalStyle`
  *, *::before, *::after {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  /* Everything is sized in rem; shrink the root on small screens so the
     whole UI scales down together. */
  :root {
    font-size: 16px;
    color-scheme: ${({ theme }) => theme.mode};

    /* The palette as CSS variables, for plain CSS / SVG that can't read the
       styled-components theme. Same names as theme.color.* in kebab-case. */
    --c-bg: ${({ theme }) => theme.color.bg};
    --c-surface: ${({ theme }) => theme.color.surface};
    --c-surface-raised: ${({ theme }) => theme.color.surfaceRaised};
    --c-border: ${({ theme }) => theme.color.border};
    --c-border-soft: ${({ theme }) => theme.color.borderSoft};
    --c-text: ${({ theme }) => theme.color.text};
    --c-text-muted: ${({ theme }) => theme.color.textMuted};
    --c-text-faint: ${({ theme }) => theme.color.textFaint};
    --c-primary: ${({ theme }) => theme.color.primary};
    --c-primary-text: ${({ theme }) => theme.color.primaryText};
    --c-success: ${({ theme }) => theme.color.success};
    --c-warning: ${({ theme }) => theme.color.warning};
    --c-danger: ${({ theme }) => theme.color.danger};
    --c-success-fill: ${({ theme }) => theme.color.successFill};
    --c-warning-fill: ${({ theme }) => theme.color.warningFill};
    --c-danger-fill: ${({ theme }) => theme.color.dangerFill};
    --c-day-done: ${({ theme }) => theme.color.dayDone};
    --c-day-future: ${({ theme }) => theme.color.dayFuture};
    --c-bar: ${({ theme }) => theme.color.bar};
    --font-body: ${({ theme }) => theme.font.body};
    --font-mono: ${({ theme }) => theme.font.mono};
  }
  @media (max-width: ${({ theme }) => theme.bp.md}) {
    :root { font-size: 15px; }
  }
  @media (max-width: 24em) {
    :root { font-size: 14px; }
  }

  html {
    background: ${({ theme }) => theme.color.bg};
  }

  html, body, #root {
    height: 100%;
  }

  body {
    background: ${({ theme }) => theme.color.bg};
    color: ${({ theme }) => theme.color.text};
    font-family: ${({ theme }) => theme.font.body};
    font-size: ${({ theme }) => theme.fontSize.md};
    line-height: ${({ theme }) => theme.lineHeight.normal};
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
    overflow-x: hidden;
    -webkit-tap-highlight-color: transparent;
  }

  /* Long unbroken strings (merchant names, URLs) must never widen the page. */
  p, span, strong, td, th, div, h1, h2, h3, h4, a, button {
    overflow-wrap: break-word;
  }

  img, svg, video, canvas {
    max-width: 100%;
    height: auto;
  }

  h1, h2, h3, h4 {
    line-height: ${({ theme }) => theme.lineHeight.tight};
    font-weight: ${({ theme }) => theme.fontWeight.bold};
    letter-spacing: -0.01em;
  }

  a {
    color: inherit;
    text-decoration: none;
  }

  button, input, select, textarea {
    font: inherit;
    color: inherit;
  }

  /* Money and dates line up in columns everywhere. */
  td, th, input, output, time {
    font-variant-numeric: tabular-nums;
  }

  /* iOS zooms a focused field whose text is < 16px — pin form text to 16px
     on small screens where the root is smaller. */
  @media (max-width: ${({ theme }) => theme.bp.md}) {
    input, select, textarea {
      font-size: 16px;
    }
  }

  :focus-visible {
    outline: 2px solid ${({ theme }) => theme.color.focusRing};
    outline-offset: 2px;
  }

  ::selection {
    background: ${({ theme }) => theme.color.primary};
    color: ${({ theme }) => theme.color.primaryText};
  }

  code, pre {
    font-family: ${({ theme }) => theme.font.mono};
  }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      scroll-behavior: auto !important;
    }
  }
`;
