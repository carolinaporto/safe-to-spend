import { Coins } from "@phosphor-icons/react";

import { GhostButton } from "../ui";

/** Marks an income as added to (or taken out of) a stated-amount pot.
 *  Presentational: the caller decides when to show it and what to do. */
export function PotToggle({
  inPot,
  onToggle,
  disabled,
}: {
  inPot: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <GhostButton
      type="button"
      disabled={disabled}
      aria-pressed={inPot}
      title={inPot ? "Counted in the pot — click to take it out" : "Add this income to the pot"}
      onClick={onToggle}
    >
      <Coins size={14} /> {inPot ? "In the pot" : "Add to pot"}
    </GhostButton>
  );
}
