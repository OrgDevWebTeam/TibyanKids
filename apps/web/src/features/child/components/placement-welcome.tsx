import { Button } from "@tibyan/ui";
import { useLayoutEffect, useRef } from "react";
import { type PlanetName, PlanetArt } from "@/features/child/components/placement/planet-art";
import { RotatePrompt } from "@/features/child/components/lesson/rotate-prompt";
import { useI18n } from "@/shared/i18n/locale-data";
import { ArrowBackIcon } from "@/shared/components/dashboard-icons";
import { GLASS } from "@/features/child/components/placement/quest-header";
import "@/features/child/styles/welcome.css";

// The child's first screen before the placement test (FE-05): the planets on their orbit, and Start.

// Clockwise from the top, as in the frames: Faith, Quran, Arabic, Manners, Future skills.
const ORBIT: PlanetName[] = ["faith", "quran", "arabic", "manners", "future"];

type PlacementWelcomeProps = {
  onStart: () => void;
  /** Back to the parent's dashboard, through the parent gate (2026-12-30; Ola drew none). */
  onBack: () => void;
};

/** The page before the placement test. */
export function PlacementWelcome({ onStart, onBack }: PlacementWelcomeProps) {
  const { dict, locale } = useI18n();
  const t = dict.placement.welcome;
  const heading = useRef<HTMLHeadingElement>(null);
  const arabic = locale === "ar";

  // Before the rotate prompt opens (in its effect), so closing the prompt brings focus back here.
  useLayoutEffect(() => heading.current?.focus(), []);

  return (
    <main className="relative flex min-h-dvh items-center justify-center">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={dict.parentGate.title}
        onClick={onBack}
        className={`absolute start-4 top-4 z-10 grid size-10 place-items-center rounded-full tablet:start-10 tablet:top-6 tablet:size-11 desktop:start-16 desktop:top-8 desktop:size-12 ${GLASS} focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus`}
      >
        <ArrowBackIcon className="size-6 rtl:-scale-x-100" />
      </button>
      {/* The frame's Content: one column, side by side on phones held sideways. */}
      <div className="cw-welcome flex flex-col items-center gap-6 px-4 py-6 phone-landscape:flex-row phone-landscape:gap-10 phone-landscape:px-12 phone-landscape:py-4 tablet:px-16 desktop:min-h-[828px] desktop:gap-8">
        {/* "Planet orbit": decorative, the heading says what the screen is for. */}
        <div aria-hidden="true" className="cw-orbit">
          <svg className="cw-welcome-ring">
            <circle />
          </svg>
          <div className="cw-orbit-spin">
            {ORBIT.map((planet) => (
              <div key={planet} className={`cw-orbit-slot cw-orbit-${planet}`}>
                <div className="cw-orbit-upright">
                  <PlanetArt
                    planet={planet}
                    rtl={arabic}
                    words={planet === "future" ? undefined : t.words[planet]}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* "Copy" (and "Copy + Start" on phones): 320px wide on phones, the title's width above. */}
        <div className="flex w-80 flex-col items-center gap-6 tablet:w-auto tablet:gap-4">
          <h1
            ref={heading}
            tabIndex={-1}
            className={`text-center text-2xl font-bold text-ink focus:outline-none tablet:text-[40px] tablet:font-extrabold desktop:text-[56px] ${
              arabic
                ? "leading-9 tablet:leading-[60px] desktop:leading-[84px]"
                : "leading-8 tablet:leading-12 desktop:leading-16"
            }`}
          >
            {t.title}
          </h1>
          <Button
            variant="fun"
            fullWidth
            className="cw-welcome-start tablet:w-80"
            onClick={onStart}
          >
            {t.start}
          </Button>
        </div>
      </div>

      <RotatePrompt />
    </main>
  );
}
