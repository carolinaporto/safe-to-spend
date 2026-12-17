import {
  ArrowsLeftRight,
  CaretDown,
  FileArrowUp,
  Minus,
  Plus,
  Compass,
  SignOut,
  UserCircle,
} from "@phosphor-icons/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import styled, { css } from "styled-components";

import { useAuth } from "../auth/AuthContext";
import { AddTransactionForm } from "../components/AddTransactionForm";
import { FeedbackButton } from "../components/Feedback";
import { LocaleSwitch } from "../components/LocaleSwitch";
import { Sheet } from "../components/Sheet";
import { ThemeSwitch } from "../components/ThemeSwitch";
import { TourProvider, useStartTour } from "../components/Tour";
import { useT } from "../i18n";
import { useMe } from "../lib/access";
import { useMeta } from "../lib/meta";
import { ledgerPath, settingsPath } from "../lib/routes";
import { navItems } from "./nav";

/* -------------------------------------------------------------- placement */


/* ---------------------------------------------------------- add sheet API */

type AddKind = "expense" | "income";
const AddSheetContext = createContext<(kind?: AddKind) => void>(() => {});

/** Open the quick add-transaction sheet from anywhere inside the shell. */
export function useOpenAddSheet() {
  return useContext(AddSheetContext);
}

/* ------------------------------------------------------------------ layout */

const Layout = styled.div`
  min-height: 100%;
  display: flex;
  flex-direction: column;
`;

const TopBar = styled.header`
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.lg};
  height: ${({ theme }) => theme.layout.topNavHeight};
  /* Lines the bar up with the centred content below. */
  padding: 0
    max(
      ${({ theme }) => theme.layout.gutter},
      calc((100% - ${({ theme }) => theme.layout.contentMax}) / 2 + ${({ theme }) => theme.layout.gutter})
    );
  background: ${({ theme }) => theme.color.bg};
  border-bottom: 1px solid ${({ theme }) => theme.color.borderSoft};

  @media (max-width: ${({ theme }) => theme.bp.md}) {
    height: 3.25rem;
    padding: 0 ${({ theme }) => theme.space.lg};
    padding-top: env(safe-area-inset-top);
    box-sizing: content-box;
  }
`;

const Brand = styled(NavLink)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.primary};
  white-space: nowrap;
`;

const BrandMark = styled.span`
  display: inline-grid;
  grid-template-columns: repeat(3, 0.3rem);
  align-items: end;
  gap: 2px;
  height: 0.9rem;

  i {
    display: block;
    border-radius: 1px;
    background: ${({ theme }) => theme.color.dayDone};
  }
  i:nth-child(1) { height: 40%; }
  i:nth-child(2) { height: 70%; }
  i:nth-child(3) { height: 100%; background: ${({ theme }) => theme.color.successFill}; }
`;

const DemoBadge = styled.span`
  padding: 0.2rem 0.4rem;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.color.warningFill};
  color: ${({ theme }) => theme.color.onWarning};
  font-size: 0.625rem;
  letter-spacing: 0.06em;
`;

const DesktopNav = styled.nav`
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  @media (max-width: ${({ theme }) => theme.bp.md}) {
    display: none;
  }
`;

const TopLink = styled(NavLink)`
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  border-radius: ${({ theme }) => theme.radius.md};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme }) => theme.color.textMuted};
  white-space: nowrap;
  transition: background ${({ theme }) => theme.transition.fast},
    color ${({ theme }) => theme.transition.fast};

  &:hover {
    color: ${({ theme }) => theme.color.text};
    background: ${({ theme }) => theme.color.surface};
  }

  &.active {
    color: ${({ theme }) => theme.color.text};
    background: ${({ theme }) => theme.color.surfaceRaised};
  }
`;

const Grow = styled.div`
  flex: 1;
`;

const AddGroup = styled.div`
  position: relative;
  display: inline-flex;

  @media (max-width: ${({ theme }) => theme.bp.md}) {
    display: none;
  }
`;

const AddCaret = styled.button`
  display: inline-grid;
  place-items: center;
  width: 2rem;
  height: 2.25rem;
  margin-left: 1px;
  border: 0;
  border-radius: 0 ${({ theme }) => `${theme.radius.md} ${theme.radius.md}`} 0;
  background: ${({ theme }) => theme.color.primary};
  color: ${({ theme }) => theme.color.primaryText};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.color.primaryHover};
  }
`;

const AddButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  height: 2.25rem;
  padding: 0 ${({ theme }) => theme.space.md};
  border: 0;
  border-radius: ${({ theme }) => `${theme.radius.md} 0 0 ${theme.radius.md}`};
  background: ${({ theme }) => theme.color.primary};
  color: ${({ theme }) => theme.color.primaryText};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.black};
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.color.primaryHover};
  }
`;

/* -------------------------------------------------------------- user menu */

const MenuWrap = styled.div`
  position: relative;
`;

const MenuButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  height: 2.25rem;
  padding: 0 ${({ theme }) => theme.space.sm};
  border: 1px solid ${({ theme }) => theme.color.borderSoft};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surface};
  color: ${({ theme }) => theme.color.textMuted};
  cursor: pointer;

  &:hover,
  &[aria-expanded="true"] {
    color: ${({ theme }) => theme.color.text};
    background: ${({ theme }) => theme.color.surfaceRaised};
  }
`;

const Avatar = styled.span`
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.color.surfaceRaised};
  color: ${({ theme }) => theme.color.text};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
`;

const Menu = styled.div`
  position: absolute;
  right: 0;
  top: calc(100% + 0.5rem);
  z-index: 30;
  width: 17rem;
  padding: ${({ theme }) => theme.space.sm};
  border: 1px solid ${({ theme }) => theme.color.borderSoft};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.color.surface};
  box-shadow: ${({ theme }) => theme.shadow.lg};
`;

const MenuWho = styled.div`
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.sm} ${theme.space.md}`};
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};
  overflow-wrap: anywhere;

  b {
    display: block;
    color: ${({ theme }) => theme.color.text};
  }
`;

const MenuSection = styled.div`
  padding: ${({ theme }) => theme.space.sm};
  border-top: 1px solid ${({ theme }) => theme.color.borderSoft};
`;

const SectionLabel = styled.div`
  margin-bottom: ${({ theme }) => theme.space.sm};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.textMuted};
`;

const menuItemCss = css`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.sm}`};
  border-radius: ${({ theme }) => theme.radius.md};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  color: ${({ theme }) => theme.color.text};
  background: none;
  border: 0;
  width: 100%;
  text-align: left;
  cursor: pointer;

  svg {
    color: ${({ theme }) => theme.color.textMuted};
  }

  &:hover,
  &.active {
    background: ${({ theme }) => theme.color.surfaceRaised};
  }
`;

const MenuLink = styled(NavLink)`
  ${menuItemCss}
`;

const MenuAction = styled.button`
  ${menuItemCss}
`;


/* ----------------------------------------------------------------- mobile */

const BottomNav = styled.nav`
  display: none;

  @media (max-width: ${({ theme }) => theme.bp.md}) {
    display: grid;
    grid-template-columns: 1fr 1fr 1.35fr 1fr 1fr;
    align-items: center;
    position: fixed;
    inset: auto 0 0 0;
    z-index: 20;
    height: calc(${({ theme }) => theme.layout.bottomNavHeight} + env(safe-area-inset-bottom));
    padding: 0 ${({ theme }) => theme.space.xs} env(safe-area-inset-bottom);
    background: ${({ theme }) => theme.color.bg};
    border-top: 1px solid ${({ theme }) => theme.color.borderSoft};
  }
`;

const tabStyles = `
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  height: 100%;
  min-width: 0;
  border: 0;
  background: none;
  cursor: pointer;
`;

const tabCss = css`
  ${tabStyles}
  font-size: 0.6875rem;
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme }) => theme.color.textMuted};

  &.active {
    color: ${({ theme }) => theme.color.primary};
  }
`;

const Tab = styled(NavLink)`
  ${tabCss}
`;



const PhoneAdd = styled.button`
  justify-self: center;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  width: 100%;
  max-width: 6rem;
  height: 3rem;
  border: 0;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.primary};
  color: ${({ theme }) => theme.color.primaryText};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.black};
  cursor: pointer;

  &:active {
    background: ${({ theme }) => theme.color.primaryHover};
  }
`;


const Main = styled.main`
  flex: 1;
  width: 100%;
  max-width: ${({ theme }) => theme.layout.contentMax};
  margin: 0 auto;
  padding: ${({ theme }) => `${theme.space.xl} ${theme.layout.gutter} ${theme.space.xxxl}`};
  min-width: 0;

  @media (max-width: ${({ theme }) => theme.bp.md}) {
    padding: ${({ theme }) => theme.space.lg};
    padding-bottom: calc(
      ${({ theme }) => theme.layout.bottomNavHeight} +
        env(safe-area-inset-bottom) + ${({ theme }) => theme.space.lg}
    );
  }
`;

/* -------------------------------------------------------------------- page */

/** Closes on outside click and Escape; shared by the account and add menus. */
function useDropdown() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname, location.search]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return { open, setOpen, wrap };
}

interface NewAction {
  key: string;
  icon: typeof Plus;
  label: string;
  hint?: string;
  run: () => void;
}

/** Gasto / Entrada / Transferência / Importar extrato. */
function useNewActions(openAdd: (kind?: AddKind) => void): NewAction[] {
  const t = useT();
  const meta = useMeta();
  const navigate = useNavigate();
  const actions: NewAction[] = [
    { key: "expense", icon: Minus, label: t("nav.addExpense"), hint: t("nav.addExpenseHint"), run: () => openAdd("expense") },
    { key: "income", icon: Plus, label: t("nav.addIncome"), run: () => openAdd("income") },
    {
      key: "transfer",
      icon: ArrowsLeftRight,
      label: t("nav.addTransfer"),
      run: () => navigate(ledgerPath("transfers", { new: "transfer" })),
    },
  ];
  if (meta.import_enabled) {
    actions.push({
      key: "import",
      icon: FileArrowUp,
      label: t("nav.importStatement"),
      run: () => navigate(ledgerPath("review", { import: "1" })),
    });
  }
  return actions;
}

function AddMenu({ openAdd }: { openAdd: (kind?: AddKind) => void }) {
  const t = useT();
  const { open, setOpen, wrap } = useDropdown();
  const actions = useNewActions(openAdd);
  return (
    <AddGroup ref={wrap} data-tour="add">
      <AddButton type="button" onClick={() => openAdd("expense")}>
        <Plus size={16} weight="bold" />
        {t("nav.add")}
      </AddButton>
      <AddCaret
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={t("nav.newMenu")}
        onClick={() => setOpen((o) => !o)}
      >
        <CaretDown size={14} weight="bold" />
      </AddCaret>
      {open && (
        <Menu>
          {actions.slice(1).map(({ key, icon: Icon, label, run }) => (
            <MenuAction
              key={key}
              type="button"
              onClick={() => {
                setOpen(false);
                run();
              }}
            >
              <Icon size={18} />
              {label}
            </MenuAction>
          ))}
        </Menu>
      )}
    </AddGroup>
  );
}

function UserMenu({ onSignOut }: { onSignOut: () => void }) {
  const me = useMe();
  const startTour = useStartTour();
  const t = useT();
  const { open, setOpen, wrap } = useDropdown();

  const initial = (me.data?.name || me.data?.email || "?").trim()[0]?.toUpperCase();

  return (
    <MenuWrap ref={wrap}>
      <MenuButton
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={t("nav.accountMenu")}
        onClick={() => setOpen((o) => !o)}
      >
        <Avatar aria-hidden>{initial}</Avatar>
        <CaretDown size={14} />
      </MenuButton>
      {open && (
        <Menu>
          {me.data && (
            <MenuWho>
              <b>{me.data.name || t("nav.signedIn")}</b>
              {me.data.email}
            </MenuWho>
          )}
          <MenuSection>
            <MenuLink to={settingsPath("access")}>
              <UserCircle size={18} />
              {t("nav.myAccess")}
            </MenuLink>
            <MenuAction
              type="button"
              onClick={() => {
                setOpen(false);
                startTour();
              }}
            >
              <Compass size={18} />
              {t("tour.restart")}
            </MenuAction>
          </MenuSection>
          <MenuSection>
            <SectionLabel>{t("common.theme")}</SectionLabel>
            <ThemeSwitch compact />
          </MenuSection>
          <MenuSection>
            <SectionLabel>{t("common.languageHint")}</SectionLabel>
            <LocaleSwitch />
          </MenuSection>
          <MenuSection>
            <MenuAction type="button" onClick={onSignOut}>
              <SignOut size={18} />
              {t("nav.signOut")}
            </MenuAction>
          </MenuSection>
        </Menu>
      )}
    </MenuWrap>
  );
}

const NewList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
`;

const NewHint = styled.span`
  display: block;
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

const HOLD_MS = 450;

export function AppShell() {
  const { logout } = useAuth();
  const meta = useMeta();
  const t = useT();
  const [adding, setAdding] = useState<AddKind | null>(null);
  const [choosing, setChoosing] = useState(false);
  const holdTimer = useRef<number | null>(null);
  const held = useRef(false);

  const openAdd = useCallback((kind: AddKind = "expense") => {
    setChoosing(false);
    setAdding(kind);
  }, []);
  const actions = useNewActions(openAdd);

  // Phone: tap = add an expense; press and hold (or right-click) = the menu.
  const startHold = () => {
    held.current = false;
    holdTimer.current = window.setTimeout(() => {
      held.current = true;
      setChoosing(true);
    }, HOLD_MS);
  };
  const endHold = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };

  const brand = (
    <Brand to="/" end aria-label={t("nav.homeLink")}>
      <BrandMark aria-hidden>
        <i />
        <i />
        <i />
      </BrandMark>
      safe-to-spend
      {meta.demo_mode && <DemoBadge>{t("common.demo")}</DemoBadge>}
    </Brand>
  );

  const phoneItems = navItems.filter((i) => !i.desktopOnly);
  const tab = ({ to, label, icon: Icon, end }: (typeof navItems)[number]) => (
    <Tab key={to} to={to} end={end} data-tour={`nav-${to}`}>
      <Icon size={22} />
      {t(label)}
    </Tab>
  );

  return (
    <AddSheetContext.Provider value={openAdd}>
      <TourProvider>
      <Layout>
        <TopBar>
          {brand}
          <DesktopNav aria-label={t("nav.main")}>
            {navItems.map(({ to, label, end }) => (
              <TopLink key={to} to={to} end={end} data-tour={`nav-${to}`}>
                {t(label)}
              </TopLink>
            ))}
          </DesktopNav>
          <Grow />
          <AddMenu openAdd={openAdd} />
          <FeedbackButton />
          <UserMenu onSignOut={logout} />
        </TopBar>

        <Main>
          <Outlet />
        </Main>

        <BottomNav aria-label={t("nav.main")}>
          {phoneItems.slice(0, 2).map(tab)}
          <PhoneAdd
            type="button"
            data-tour="add"
            aria-description={t("nav.holdHint")}
            onPointerDown={startHold}
            onPointerUp={endHold}
            onPointerLeave={endHold}
            onPointerCancel={endHold}
            onContextMenu={(e) => {
              e.preventDefault();
              endHold();
              setChoosing(true);
            }}
            onClick={() => {
              if (held.current) {
                held.current = false;
                return;
              }
              openAdd("expense");
            }}
          >
            <Plus size={16} weight="bold" />
            {t("nav.add")}
          </PhoneAdd>
          {phoneItems.slice(2).map(tab)}
        </BottomNav>

        <Sheet open={choosing} onClose={() => setChoosing(false)} title={t("nav.newTitle")}>
          <NewList>
            {actions.map(({ key, icon: Icon, label, hint, run }) => (
              <MenuAction
                key={key}
                type="button"
                onClick={() => {
                  setChoosing(false);
                  run();
                }}
              >
                <Icon size={20} />
                <span>
                  {label}
                  {hint && <NewHint>{hint}</NewHint>}
                </span>
              </MenuAction>
            ))}
          </NewList>
        </Sheet>

        <Sheet
          open={adding != null}
          onClose={() => setAdding(null)}
          title={t("nav.addTransaction")}
        >
          {adding != null && (
            <AddTransactionForm
              key={adding}
              variant="sheet"
              defaultKind={adding}
              onSaved={() => setAdding(null)}
            />
          )}
        </Sheet>
      </Layout>
      </TourProvider>
    </AddSheetContext.Provider>
  );
}
