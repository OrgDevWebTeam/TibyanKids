import { buttonClasses } from "@tibyan/ui";
import { Link, NavLink, Outlet } from "react-router";
import { childPicture } from "@/shared/utils/avatars";
import { BAND_KEYS, childAge } from "@/features/parent/utils/child-profile";
import { childPage } from "@/shared/utils/child-address";
import { ChevronDownIcon } from "@/shared/components/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useDashboard, useSelectedChild } from "@/features/parent/utils/dashboard-context";

// The chosen child above the child's pages, with tabs between them (Figma "Parent Dashboard":
// Child context). "Enter child interface" opens the child's PIN screen on the profile picker
// (FE-06). "Week 12 of the journey" shows once the API sends the week. On phones the header is a
// pill with the child's name and age that opens the menu of children (Dashboard · Mobile).

/** The frame of one child's pages. */
export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.dashboard;
  const context = useDashboard();
  const child = useSelectedChild();

  const age = childAge(child.dateOfBirth, new Date());
  const band = child.ageBand && dict.landing.ages[BAND_KEYS[child.ageBand]].name;
  const week =
    child.journeyWeek && t.journeyWeek.replace("{week}", formatNumber(locale, child.journeyWeek));
  const details = [age === undefined ? undefined : plural(locale, age, t.age), band, week]
    .filter(Boolean)
    .join(" · ");
  const photo = childPicture(context.photos.urls.get(child.id), child.avatarId);
  // Each tab keeps the child in the address.
  const tab = (page: string) => childPage(locale, page, child.id);

  return (
    <>
      <section aria-label={child.name} className="flex flex-col gap-4">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-controls={context.menuId}
          onClick={context.openChildren}
          className={`inline-flex h-12 items-center gap-2 self-start rounded-full border-[1.5px] border-line bg-surface ps-1.5 pe-4 leading-6 font-bold text-ink lg:hidden ${FOCUS_RING}`}
        >
          <Avatar name={child.name} size="top" photo={photo} />
          <bdi className="max-w-48 truncate">{child.name}</bdi>
          {age !== undefined && (
            <span aria-hidden="true">{["", formatNumber(locale, age)].join("· ")}</span>
          )}
          <ChevronDownIcon className="size-4 shrink-0 text-ink-muted" />
          <span className="sr-only">{t.chooseChild}</span>
        </button>
        <div className="flex items-center gap-4 max-lg:hidden">
          <Avatar name={child.name} size="header" photo={photo} />
          <div className="flex min-w-0 flex-1 flex-col">
            <bdi className="max-w-full self-start truncate text-2xl leading-8 font-bold text-ink">
              {child.name}
            </bdi>
            <span className="text-sm leading-[22px] font-medium text-ink-muted">{details}</span>
          </div>
          <Link
            to={`/${locale}/child-pin`}
            state={{ childId: child.id }}
            className={`${buttonClasses("secondary")} shrink-0`}
          >
            {t.enterChildInterface}
          </Link>
        </div>
        {/* Child navigation: the chosen tab's label in brand with a 3px underline; the others
            with a 1px baseline, all over the tabs' 1px baseline. */}
        <nav aria-label={t.tabsLabel} className="border-b border-line">
          {/* On phones the tabs stay on one line and the row scrolls sideways without a bar
              (Dashboard · Mobile). */}
          <ul className="-mb-px flex [scrollbar-width:none] gap-1 overflow-x-auto [&::-webkit-scrollbar]:hidden">
            <Tab to={tab("")} end label={t.tabs.home} />
            <Tab to={tab("growth")} label={t.tabs.growth} />
            <Tab to={tab("tasks")} label={t.tabs.tasks} />
            <Tab to={tab("weekly")} label={t.tabs.weekly} />
            <Tab to={tab("quran")} label={t.tabs.quran} />
          </ul>
        </nav>
      </section>
      <Outlet context={context} />
    </>
  );
}

/** One tab of the child's pages. */
function Tab({ to, end, label }: { to: string; end?: boolean; label: string }) {
  return (
    <li className="shrink-0">
      <NavLink
        to={to}
        end={end}
        className={({ isActive }) =>
          [
            "flex min-h-11 items-center rounded-t-sm px-4 py-3 whitespace-nowrap focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
            isActive
              ? "border-b-3 border-primary leading-5 font-bold text-link"
              : "border-b border-line leading-6 font-medium text-ink-muted hover:text-ink",
          ].join(" ")
        }
      >
        {label}
      </NavLink>
    </li>
  );
}
