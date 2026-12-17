import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import styled, { useTheme } from "styled-components";

import { useT, type TKey } from "../i18n";
import { ledgerPath } from "../lib/routes";
import { usePlan } from "../lib/queries";
import { useMediaQuery } from "../lib/useMediaQuery";
import { Button, GhostButton } from "./ui";

/* A short guided tour of the real pages, shown after the first-run wizard
 * (and again from the account menu). Each step goes to a page, highlights an
 * element marked `data-tour="<id>"` and explains it; the last one lists what
 * the app does on its own. A missing element just shows the card centred. */

const PENDING_KEY = "sts.tour";

/** Ask for the tour to start on the next page load (used by the wizard). */
export function queueTour() {
  try {
    window.localStorage.setItem(PENDING_KEY, "pending");
  } catch {
    // storage blocked: the tour is still reachable from the account menu
  }
}

function takeQueued(): boolean {
  try {
    if (window.localStorage.getItem(PENDING_KEY) !== "pending") return false;
    window.localStorage.removeItem(PENDING_KEY);
    return true;
  } catch {
    return false;
  }
}

interface Step {
  path: string;
  target?: string;
  title: TKey;
  body?: TKey;
  rules?: boolean;
}

function stepsFor(mode: "pot" | "monthly"): Step[] {
  const hero = mode === "pot" ? "heroPot" : "heroMonthly";
  return [
    {
      path: "/",
      target: "hero",
      title: `tour.steps.${hero}.title`,
      body: `tour.steps.${hero}.body`,
    },
    { path: "/", target: "add", title: "tour.steps.add.title", body: "tour.steps.add.body" },
    { path: "/insights", target: "money", title: "tour.steps.money.title", body: "tour.steps.money.body" },
    {
      path: "/transactions",
      target: "import",
      title: "tour.steps.import.title",
      body: "tour.steps.import.body",
    },
    {
      path: ledgerPath("review"),
      target: "review-tab",
      title: "tour.steps.review.title",
      body: "tour.steps.review.body",
    },
    {
      path: "/budget",
      target: "nav-/budget",
      title: "tour.steps.budget.title",
      body: "tour.steps.budget.body",
    },
    {
      path: "/settings",
      target: "nav-/settings",
      title: "tour.steps.settings.title",
      body: "tour.steps.settings.body",
    },
    {
      path: "/",
      target: "feedback",
      title: "tour.steps.feedback.title",
      body: "tour.steps.feedback.body",
    },
    { path: "/", title: "tour.steps.rules.title", rules: true },
  ];
}

const TourContext = createContext<() => void>(() => {});

/** Start the tour from anywhere inside the provider. */
export function useStartTour() {
  return useContext(TourContext);
}

export function TourProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(false);
  const start = useCallback(() => setActive(true), []);

  useEffect(() => {
    if (takeQueued()) setActive(true);
  }, []);

  return (
    <TourContext.Provider value={start}>
      {children}
      {active && <TourOverlay onClose={() => setActive(false)} />}
    </TourContext.Provider>
  );
}

/* --------------------------------------------------------------- overlay */

const PAD = 6;

const Hole = styled.div`
  position: fixed;
  z-index: 900;
  border-radius: ${({ theme }) => theme.radius.md};
  box-shadow:
    0 0 0 3px ${({ theme }) => theme.color.primary},
    0 0 0 9999px rgba(0, 0, 0, 0.6);
  pointer-events: none;
  transition: all 0.2s ease;

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

const Dim = styled.div`
  position: fixed;
  inset: 0;
  z-index: 900;
  background: rgba(0, 0, 0, 0.6);
`;

/** Keeps clicks off the page behind while the tour is open. */
const Blocker = styled.div`
  position: fixed;
  inset: 0;
  z-index: 899;
`;

const CardBox = styled.div`
  position: fixed;
  z-index: 901;
  width: min(24rem, calc(100vw - 2rem));
  background: ${({ theme }) => theme.color.surfaceRaised};
  color: ${({ theme }) => theme.color.text};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.lg};
  box-shadow: ${({ theme }) => theme.shadow.lg};
  padding: ${({ theme }) => theme.space.lg};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.md};

  &:focus {
    outline: none;
  }
`;

const Count = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
  letter-spacing: 0.08em;
  text-transform: uppercase;
`;

const Title = styled.h2`
  margin: 0;
  font-size: ${({ theme }) => theme.fontSize.lg};
`;

const Body = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.color.textMuted};
  line-height: 1.5;
`;

const Rules = styled.ul`
  margin: 0;
  padding-left: 1.1rem;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
  color: ${({ theme }) => theme.color.textMuted};
  line-height: 1.45;
  max-height: 55vh;
  overflow-y: auto;
`;

const Buttons = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};

  & > :first-child {
    margin-right: auto;
  }
`;

const Skip = styled.button`
  border: 0;
  background: none;
  padding: 0;
  font: inherit;
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};
  text-decoration: underline;
  cursor: pointer;
`;

/** The first visible element with this data-tour id (desktop and phone
 *  navs both exist in the DOM; only one is shown). */
function findTarget(id: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(id)}"]`);
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

function TourOverlay({ onClose }: { onClose: () => void }) {
  const t = useT();
  const plan = usePlan();
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const isPhone = useMediaQuery(`(max-width: ${theme.bp.md})`);
  const steps = stepsFor(plan.data?.mode === "monthly" ? "monthly" : "pot");
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const step = steps[index];
  const last = index === steps.length - 1;

  // Go to the step's page.
  useEffect(() => {
    const here = location.pathname + location.search;
    if (here !== step.path) navigate(step.path);
    // location is read, not watched: only a step change should navigate.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Find the element once the page has rendered it, then follow it.
  useLayoutEffect(() => {
    setRect(null);
    if (!step.target) return;
    let el: HTMLElement | null = null;
    let frame = 0;
    let tries = 0;
    const measure = () => {
      if (el) setRect(el.getBoundingClientRect());
    };
    const look = () => {
      el = findTarget(step.target!);
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
        measure();
        return;
      }
      if (tries++ < 60) frame = requestAnimationFrame(look); // ~1s
    };
    look();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step.target, location.pathname, location.search]);

  useEffect(() => {
    card.current?.focus();
  }, [index]);

  const next = useCallback(() => {
    if (last) onClose();
    else setIndex((i) => i + 1);
  }, [last, onClose]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") back();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [next, back, onClose]);

  // Card placement: under the element when there's room, else above it;
  // on a phone pinned to the top or bottom edge, away from the element.
  const style: React.CSSProperties = {};
  const gap = 12;
  if (!rect) {
    style.left = "50%";
    style.top = "50%";
    style.transform = "translate(-50%, -50%)";
  } else if (isPhone) {
    style.left = "50%";
    style.transform = "translateX(-50%)";
    if (rect.top + rect.height / 2 > window.innerHeight / 2) style.top = 16;
    else style.bottom = 16;
  } else {
    const width = Math.min(384, window.innerWidth - 32);
    style.left = Math.max(16, Math.min(rect.left, window.innerWidth - width - 16));
    if (window.innerHeight - rect.bottom > 260) style.top = rect.bottom + PAD + gap;
    else style.bottom = window.innerHeight - rect.top + PAD + gap;
  }

  const ruleKeys: TKey[] = [
    "tour.rules.learn",
    "tour.rules.bank",
    "tour.rules.cardPayment",
    "tour.rules.duplicates",
    "tour.rules.fx",
    "tour.rules.balance",
    plan.data?.mode === "monthly" ? "tour.rules.monthly" : "tour.rules.pot",
  ];

  return createPortal(
    <>
      <Blocker aria-hidden />
      {rect ? (
        <Hole
          aria-hidden
          style={{
            left: rect.left - PAD,
            top: rect.top - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
          }}
        />
      ) : (
        <Dim aria-hidden />
      )}
      <CardBox
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={style}
      >
        <Count>
          {t("tour.label")} · {t("tour.progress", { n: index + 1, total: steps.length })}
        </Count>
        <Title id={titleId}>{t(step.title)}</Title>
        {step.body && <Body>{t(step.body)}</Body>}
        {step.rules && (
          <Rules>
            {ruleKeys.map((k) => (
              <li key={k}>{t(k)}</li>
            ))}
          </Rules>
        )}
        <Buttons>
          {last ? <span /> : <Skip type="button" onClick={onClose}>{t("tour.skip")}</Skip>}
          {index > 0 && (
            <GhostButton type="button" onClick={back}>
              {t("tour.back")}
            </GhostButton>
          )}
          <Button type="button" onClick={next}>
            {last ? t("tour.finish") : t("tour.next")}
          </Button>
        </Buttons>
      </CardBox>
    </>,
    document.body,
  );
}
