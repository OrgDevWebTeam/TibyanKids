import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router";
import { LOGOS } from "@/shared/utils/brand-logos";
import { useI18n } from "@/shared/i18n/locale-data";
import { childPage } from "@/shared/utils/child-address";
import {
  BellIcon,
  CalendarIcon,
  ChevronDownIcon,
  CircleAlertIcon,
  CloseIcon,
  CreditCardIcon,
  EyeIcon,
  LockIcon,
  PlusIcon,
  QrCodeIcon,
  RocketIcon,
  UserIcon,
  UsersIcon,
} from "./dashboard-icons";
import {
  FOCUS_RING,
  ROW_STATES,
  OUTLINE,
  CHILD_MENU_ITEM,
  Avatar,
  LanguagePill,
  type ThemeProps,
  ThemeToggle,
} from "./frame-look";

/** A child in the sidebar: the page works out the details line ("Age 7"). */
export type SidebarChild = {
  id: string;
  name: string;
  details: string;
  photo?: string;
  /** The family's plan has no place for this child: the row shows a lock and opens nothing. */
  locked?: boolean;
};

type SidebarProps = {
  kids: SidebarChild[];
  selectedId?: string;
  onSelect: (childId: string) => void;
  /** Child menu → QR code: the page shows the child's sign-in QR. */
  onShowQr?: (child: SidebarChild) => void;
  /** The way to the plans, when the plan has no place for another child: its label. */
  subscribe?: string | undefined;
};

/** The family's own pages under the children, with their design icons (secondary, 24px). */
const PARENT_PAGES = [
  { key: "sessions", path: "dashboard/sessions", Icon: CalendarIcon },
  { key: "notifications", path: "dashboard/notifications", Icon: BellIcon },
  { key: "report", path: "dashboard/report", Icon: CircleAlertIcon },
  { key: "subscription", path: "dashboard/subscription", Icon: CreditCardIcon },
  { key: "parentProfile", path: "dashboard/parent-profile", Icon: UserIcon },
] as const;

const PARENT_PAGE_ROW = `flex min-h-14 w-full items-center gap-3 rounded-control px-3 py-2 text-start ${FOCUS_RING}`;

/**
 * Sessions, Notifications, Report, Subscription and Parent profile (PD/Sidebar items:
 * 56px, radius/md, 8px by 12px, 12px between the icon and Body). The current page is a
 * secondary pill with a 3px primary bar at its start, a bold label and a brand icon (Item ·
 * Sessions, State Current).
 */
function ParentPages() {
  const { dict, locale } = useI18n();
  const t = dict.dashboard;

  return (
    <nav aria-label={t.parentPagesLabel}>
      <ul className="flex flex-col gap-1">
        {PARENT_PAGES.map(({ key, path, Icon }) => (
          <li key={key}>
            <NavLink
              to={`/${locale}/${path}`}
              className={({ isActive }) =>
                [
                  PARENT_PAGE_ROW,
                  "relative",
                  isActive
                    ? "bg-secondary leading-5 font-bold text-on-secondary before:absolute before:start-0 before:h-6 before:w-[3px] before:rounded-full before:bg-primary"
                    : `leading-6 font-medium text-ink ${ROW_STATES}`,
                ].join(" ")
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`size-6 shrink-0 ${isActive ? "text-primary" : "text-ink-muted"}`}
                  />
                  {t.parentPages[key]}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A child the plan has no place for: nothing to press, only who it is and why. */
function LockedChild({ child }: { child: SidebarChild }) {
  const { dict } = useI18n();
  return (
    <li className="flex h-15 items-center gap-3 rounded-2xl border-[1.5px] border-transparent px-3 py-1 text-ink-muted">
      <span className="shrink-0 opacity-60">
        <Avatar name={child.name} size="sidebar" photo={child.photo} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <bdi className="max-w-full self-start truncate leading-6 font-bold">{child.name}</bdi>
        <span className="text-caption">{dict.planLimit.childLocked}</span>
      </span>
      <LockIcon className="size-5 shrink-0" />
    </li>
  );
}

/**
 * PD/Sidebar's content: the children youngest first, the chosen child's menu open under its card,
 * "Add child" (only that, before the family has a child), a divider, then the family's pages.
 * A child's photo and name open that child's dashboard (Osama, 14/12); the arrow opens and folds
 * the menu, and on another child chooses them on the same page.
 */
export function ParentSidebar({ kids, selectedId, onSelect, onShowQr, subscribe }: SidebarProps) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard;
  // The chosen child's menu: open on arrival (the design's Child menu open); then only the arrow
  // opens and folds it (Osama, 14/12). Choosing a child by their name leaves it folded.
  const [menuOpen, setMenuOpen] = useState(true);

  function press(childId: string) {
    if (childId === selectedId) {
      setMenuOpen((open) => !open);
      return;
    }
    onSelect(childId);
    setMenuOpen(true);
  }

  return (
    <div className="flex flex-col gap-1">
      <nav aria-label={t.childrenLabel} className="flex flex-col gap-1">
        <div className="flex h-10 items-center gap-2 px-3 text-ink-muted">
          <UsersIcon />
          <span className="flex-1 leading-6 font-bold">{t.children}</span>
          {kids.length > 0 && <span className="text-caption">{t.byAge}</span>}
        </div>

        <ul className="flex flex-col gap-1 empty:hidden">
          {kids.map((child) => {
            const selected = child.id === selectedId;
            if (child.locked) return <LockedChild key={child.id} child={child} />;
            return (
              <li key={child.id} className="flex flex-col gap-1">
                <div
                  className={[
                    "flex h-15 w-full items-center gap-1 rounded-2xl border-[1.5px] p-1",
                    selected ? "border-primary bg-secondary" : `border-transparent ${ROW_STATES}`,
                  ].join(" ")}
                >
                  <Link
                    to={childPage(locale, "", child.id)}
                    aria-current={selected ? "true" : undefined}
                    // The name only opens the child's dashboard: their menu opens from the arrow.
                    onClick={() => {
                      if (!selected) setMenuOpen(false);
                    }}
                    className={`flex h-full min-w-0 flex-1 items-center gap-3 rounded-xl px-2 text-start ${FOCUS_RING}`}
                  >
                    <Avatar name={child.name} size="sidebar" photo={child.photo} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <bdi
                        className={`max-w-full self-start truncate leading-6 font-bold ${selected ? "text-link" : "text-ink"}`}
                      >
                        {child.name}
                      </bdi>
                      <span className="text-caption text-ink-muted">
                        {child.details}
                        {selected && ` · ${t.selected}`}
                      </span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    aria-label={t.childMenu.replace("{name}", child.name)}
                    aria-expanded={selected ? menuOpen : false}
                    onClick={() => press(child.id)}
                    className={`grid size-10 shrink-0 place-items-center rounded-xl text-ink-muted ${FOCUS_RING}`}
                  >
                    <ChevronDownIcon
                      className={`size-4 transition-transform motion-reduce:transition-none ${selected && menuOpen ? "rotate-180" : ""}`}
                    />
                  </button>
                </div>
                {selected && menuOpen && (
                  <ul className="flex flex-col gap-1 rounded-2xl border border-line bg-background p-1">
                    {/* QR code ("tibyan v2", Child menu) opens the child's sign-in QR
                        (docs/contracts/child-login.md). Enter child interface opens the child's
                        PIN screen (FE-06) on the profile picker. */}
                    <li>
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => onShowQr?.(child)}
                        className={`${CHILD_MENU_ITEM} text-ink ${ROW_STATES}`}
                      >
                        <QrCodeIcon className="size-5 shrink-0 text-ink-muted" />
                        {t.qrCode}
                      </button>
                    </li>
                    <li>
                      <NavLink
                        to={childPage(locale, "profile", child.id)}
                        className={({ isActive }) =>
                          [
                            "relative",
                            CHILD_MENU_ITEM,
                            // Active: the violet tint, a 3px primary bar at its start, and the
                            // label and icon in brand.
                            isActive
                              ? "bg-secondary text-link before:absolute before:start-0 before:h-5 before:w-[3px] before:rounded-[2px] before:bg-primary"
                              : `text-ink ${ROW_STATES}`,
                          ].join(" ")
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <EyeIcon
                              className={`size-5 shrink-0 ${isActive ? "text-link" : "text-ink-muted"}`}
                            />
                            {t.viewProfile}
                          </>
                        )}
                      </NavLink>
                    </li>
                    <li>
                      <Link
                        to={`/${locale}/child-pin`}
                        state={{ childId: child.id }}
                        className={`${CHILD_MENU_ITEM} text-ink ${ROW_STATES}`}
                      >
                        <RocketIcon className="size-5 shrink-0 text-ink-muted" />
                        {t.enterChildInterface}
                      </Link>
                    </li>
                  </ul>
                )}
              </li>
            );
          })}
        </ul>

        <Link
          to={`/${locale}/dashboard/${subscribe ? "subscription/plans" : "add-child"}`}
          className={`flex h-12 items-center gap-2 rounded-2xl border-[1.5px] border-dashed border-[var(--tibyan-border)] px-3 leading-6 font-bold text-link ${ROW_STATES} ${FOCUS_RING}`}
        >
          {!subscribe && <PlusIcon />}
          {subscribe ?? t.addChild}
        </Link>
      </nav>
      {/* Gap (12px), Divider (1px, border/subtle) and Gap, with the sidebar's 4px between rows. */}
      <div aria-hidden="true" className="my-4 h-px bg-line" />
      <ParentPages />
    </div>
  );
}

type DrawerProps = ThemeProps & {
  id: string;
  /** The menu's name for assistive tech; the family's says "Your children". */
  label?: string;
  open: boolean;
  onClose: () => void;
  /** Where the logo leads, under the language: the area's home, as in the top bar. */
  homePath?: string;
  children: ReactNode;
};

/**
 * The sidebar on phones (States · Mobile menu open), opened from the top bar's menu button: 320px,
 * Elevation/4; the logo and the close button, then the language switch and the theme toggle
 * (which have no room in the phone's top bar), then the sidebar. A modal dialog, so focus stays
 * inside and Escape closes it.
 */
export function SidebarDrawer({
  id,
  label,
  open,
  onClose,
  homePath = "dashboard",
  theme,
  onThemeChange,
  children,
}: DrawerProps) {
  const { dict, locale } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const logo = LOGOS[theme][locale];

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      id={id}
      aria-label={label ?? dict.dashboard.childrenLabel}
      onClose={onClose}
      className="m-0 h-dvh max-h-none w-80 max-w-[85vw] bg-surface p-0 text-ink shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent),0_4px_12px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)] lg:hidden"
    >
      {/* 16px around and between the rows. */}
      <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
        <div className="flex items-center gap-2">
          {/* Home, as in the top bar; already there, it only closes the menu. The product name is
              the logo's text for screen readers. */}
          <Link
            to={`/${locale}/${homePath}`}
            onClick={onClose}
            className={`inline-flex min-h-11 items-center rounded-control ${FOCUS_RING}`}
          >
            <img
              src={logo.src}
              alt={dict.meta.title}
              width={logo.width}
              height={logo.height}
              className="h-[21px] w-auto"
            />
          </Link>
          <span className="flex-1" />
          <button
            type="button"
            aria-label={dict.header.closeMenu}
            onClick={onClose}
            className={`grid size-12 shrink-0 place-items-center rounded-full text-ink ${OUTLINE} ${FOCUS_RING}`}
          >
            <CloseIcon />
          </button>
        </div>
        <div className="flex items-center gap-4">
          <LanguagePill look="outline" />
          <ThemeToggle theme={theme} onThemeChange={onThemeChange} look="outline" />
        </div>
        {/* PD/Sidebar inside the menu: 24px above and below, 16px at the sides. */}
        <div className="px-4 py-6">{children}</div>
      </div>
    </dialog>
  );
}
