import { buttonClasses } from "@tibyan/ui";
import { Link } from "react-router";
import planetUrl from "@/assets/dashboard/planet-rose.webp";
import { PageTitle } from "@/shared/components/page-title";
import { useI18n } from "@/shared/i18n/locale-data";
import { ChartColumnIcon, HeartIcon, ShieldCheckIcon } from "@/shared/components/dashboard-icons";

const POINT_ICONS = [HeartIcon, ChartColumnIcon, ShieldCheckIcon];

/**
 * The dashboard before the family has a child (Figma "tibyan v2", States · Dashboard empty (no
 * child yet)): a card in the middle with the planet, the heading, what the dashboard will show,
 * "Add child", and three lines about the product. 720px wide on desktop, the page's width on phones.
 */
export function EmptyDashboard() {
  const { dict, locale } = useI18n();
  const t = dict.dashboard.empty;

  return (
    // Centered: 8px above and below on phones, 48px on desktop (under Main's own padding).
    <div className="flex justify-center pt-0 lg:pt-12">
      <PageTitle title={dict.screens.dashboard} />
      {/* Card: card/radius (28px), border/subtle, 24px padding (32px on desktop), 12px between its
          parts, Elevation/1. */}
      <section
        aria-labelledby="empty-dashboard-title"
        className="flex w-full max-w-[720px] flex-col items-center gap-3 rounded-card border border-line bg-surface p-6 text-center shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] lg:p-8"
      >
        {/* Illustration · planet: 120px on phones, 140px on desktop. Decorative. */}
        <img
          src={planetUrl}
          alt=""
          width={140}
          height={140}
          className="size-30 shrink-0 lg:size-35"
        />
        {/* Mobile H3 (22/28) on phones, H2 (32/40) on desktop, over Body, which keeps the page's
            line height. Arabic lines are taller, as in the design's other Arabic headings (32, 48). */}
        <div className="flex flex-col gap-1">
          <h1
            id="empty-dashboard-title"
            className="text-[1.375rem] leading-7 font-bold text-ink lg:text-[2rem] lg:leading-10 rtl:leading-8 lg:rtl:leading-12"
          >
            {t.title}
          </h1>
          <p className="font-medium text-ink-muted">{t.body}</p>
        </div>
        {/* The card's width on phones (Fill), its label's width on desktop (Hug). */}
        <Link
          to={`/${locale}/dashboard/add-child`}
          className={`${buttonClasses("primary")} w-full lg:w-auto`}
        >
          {dict.dashboard.addChild}
        </Link>
        {/* Body Small (14/22, 14/24 in Arabic) with a 20px brand icon. */}
        <ul className="flex w-full flex-col gap-3 text-start">
          {t.points.map((point, index) => {
            const Icon = POINT_ICONS[index] ?? HeartIcon;
            return (
              <li
                key={index}
                className="flex items-center gap-2 text-sm leading-[22px] font-medium rtl:leading-6"
              >
                <Icon className="size-5 shrink-0 text-primary" />
                {point}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
