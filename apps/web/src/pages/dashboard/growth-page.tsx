import { Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useState } from "react";
import { PageTitle } from "@/components/page-title";
import {
  BookOpenIcon,
  HeartIcon,
  SparklesIcon,
  ZapIcon,
} from "@/features/dashboard/dashboard-icons";
import { GROWTH_CARDS, GROWTH_COLOURS, growthChip } from "@/features/growth/growth-cards";
import { type GrowthMap, getGrowth } from "@/features/growth/growth-api";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { useSelectedChild } from "./dashboard-context";

// Child Growth (FE-10, Figma "Parent Dashboard", section 3): one card per growth domain (Manners,
// Arabic, Future skills, Faith), from the Growth Map (GET /children/:id/growth). The design's
// "Growth history" chart and each card's weekly bars need the domain's history over time, which
// the API does not keep yet, so they come with it. Quran has its own tab in the design (Quran
// progress). A domain without evidence says so: it is not a low level (FR-GRW-001).

const CARD =
  "flex flex-col gap-4 rounded-card border border-[#eeebf7] bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] dark:border-line";

const ICONS = {
  character: HeartIcon,
  arabic: BookOpenIcon,
  future_skills: ZapIcon,
  faith: SparklesIcon,
} as const;

export function Component() {
  const child = useSelectedChild();
  return <ChildGrowth key={child.id} childId={child.id} />;
}

function ChildGrowth({ childId }: { childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.growth;
  const child = useSelectedChild();
  const [growth, setGrowth] = useState<ApiResult<GrowthMap>>();

  const load = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setGrowth(undefined);
    setGrowth(await getGrowth(session.token, childId));
  }, [childId]);

  useEffect(() => void load(), [load]);

  const forms = { female: t.subtitleHer, male: t.subtitleHim } as const;
  const subtitle = (child.gender ? forms[child.gender] : t.subtitle).replace("{name}", child.name);

  return (
    <>
      <PageTitle title={t.title} />
      <div className="flex flex-col gap-1">
        <h2 className="text-[32px] leading-10 font-bold text-ink">{t.title}</h2>
        <p className="leading-6 font-medium text-ink-muted">{subtitle}</p>
      </div>

      {!growth ? (
        <ul aria-busy="true" className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          {GROWTH_CARDS.map((domain) => (
            <li key={domain} className={CARD}>
              <Skeleton className="h-10 w-2/3" />
              <Skeleton className="h-16 w-full" />
            </li>
          ))}
        </ul>
      ) : !growth.ok ? (
        <div role="alert" className={`${CARD} items-start`}>
          <p className="font-bold text-ink">{t.loadFailed}</p>
          <Button variant="secondary" onClick={() => void load()}>
            {dict.common.retry}
          </Button>
        </div>
      ) : (
        <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          {GROWTH_CARDS.map((name) => {
            const domain = growth.data.domains.find((item) => item.domain === name);
            const chip = growthChip(domain);
            const Icon = ICONS[name];
            return (
              <li
                key={name}
                className={CARD}
                style={{
                  ["--growth-text" as string]: GROWTH_COLOURS[name].text,
                  ["--growth-tint" as string]: GROWTH_COLOURS[name].tint,
                }}
              >
                {/* The chip goes under the name when both do not fit on one line. */}
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--growth-tint)] text-[var(--growth-text)]"
                  >
                    <Icon className="size-5" />
                  </span>
                  <h3 className="text-lg leading-6 font-bold text-ink">{t.domains[name]}</h3>
                  <span className="shrink-0 rounded-full bg-[var(--growth-tint)] px-3 py-1 text-sm leading-[14px] font-extrabold text-[var(--growth-text)]">
                    {t.chips[chip]}
                  </span>
                </div>
                <p className="text-sm leading-[22px] font-medium text-ink">
                  {domain?.nextGoal
                    ? t.nextGoal.replace("{goal}", domain.nextGoal.name[locale])
                    : t.noGoal}
                </p>
                <p className="text-sm leading-5 font-medium text-ink-muted">
                  {plural(locale, domain?.evidenceCount ?? 0, t.evidence)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
