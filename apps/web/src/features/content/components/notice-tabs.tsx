import type { Dispatch, SetStateAction } from "react";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

type NoticeTabsProps = {
  tab: "unread" | "all";
  counts: { all: number; unread: number } | undefined;
  setTab: Dispatch<SetStateAction<"unread" | "all">>;
  setFailed: Dispatch<SetStateAction<boolean>>;
};

/** The kinds of notices, with how many are new. */
export function NoticeTabs({ tab, counts, setTab, setFailed }: NoticeTabsProps) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.notifications;
  return (
    <div role="group" aria-label={t.tabsLabel} className="flex flex-wrap gap-2">
      {TABS.map((name) => {
        const on = name === tab;
        // While the first page loads the tabs have no counts (438-197867)
        const label = counts
          ? t.tab
              .replace("{name}", t.tabs[name])
              .replace("{count}", formatNumber(locale, counts[name]))
          : t.tabs[name];
        return (
          <button
            key={name}
            type="button"
            aria-pressed={on}
            onClick={() => {
              setTab(name);
              setFailed(false);
            }}
            className={`min-h-[54px] rounded-full border-2 px-[18px] text-[15px] leading-5 font-bold whitespace-nowrap ${FOCUS_RING} ${
              on
                ? "border-primary bg-secondary text-on-secondary"
                : "border-control bg-surface text-ink hover:border-control-hover"
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

export const TABS = ["all", "unread"] as const;
