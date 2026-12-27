import { buttonClasses } from "@tibyan/ui";
import type { RefObject } from "react";
import { Link } from "react-router";
import type { DonePlacement } from "@/shared/api/placement-api";
import { XpBadge } from "@/features/child/components/placement/level-reveal";
import { QuestPlanet } from "@/features/child/components/placement/quest-planet";
import { useI18n } from "@/shared/i18n/locale-data";

/** Between the two parts: well done, the XP, and on to the Quran planet. No level yet. */
export function Break({
  done,
  heading,
  next,
}: {
  done: DonePlacement;
  heading: RefObject<HTMLHeadingElement | null>;
  next: string;
}) {
  const { dict } = useI18n();
  const t = dict.placement;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 text-center tablet:gap-8">
      {done.xp > 0 && <XpBadge xp={done.xp} steps={BREAK_STEPS_MS} />}
      <QuestPlanet track={done.next ?? done.track} />
      <h1
        ref={heading}
        tabIndex={-1}
        className="text-2xl leading-9 font-bold text-ink focus:outline-none tablet:text-[40px] tablet:leading-[60px]"
      >
        {t.breakTitle}
      </h1>
      <Link to={next} className={`${buttonClasses("fun")} w-[206px] tablet:w-[320px]`}>
        {t.breakNext}
      </Link>
    </main>
  );
}

/** The break has no reveal to wait for, so its XP counts up at once. */
const BREAK_STEPS_MS: readonly number[] = [150, 250, 400, 550, 650];
