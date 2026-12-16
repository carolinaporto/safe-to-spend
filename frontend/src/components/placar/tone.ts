import type { DefaultTheme } from "styled-components";

/** Fixed meanings, never decorative:
 *  success = within plan · warning = attention · danger = over the limit.
 *  neutral = plain information. */
export type Tone = "success" | "warning" | "danger" | "neutral";

/** Text colour for a tone (AA on every surface). */
export function toneText(theme: DefaultTheme, tone: Tone): string {
  return tone === "neutral" ? theme.color.text : theme.color[tone];
}

/** Fill colour for a tone (squares, bars, tags) and the text that sits on it. */
export function toneFill(
  theme: DefaultTheme,
  tone: Tone,
): { bg: string; fg: string } {
  switch (tone) {
    case "success":
      return { bg: theme.color.successFill, fg: theme.color.onSuccess };
    case "warning":
      return { bg: theme.color.warningFill, fg: theme.color.onWarning };
    case "danger":
      return { bg: theme.color.dangerFill, fg: theme.color.onDanger };
    default:
      return { bg: theme.color.surfaceRaised, fg: theme.color.text };
  }
}
