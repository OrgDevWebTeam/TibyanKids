import { Button } from "@tibyan/ui";
import { useLayoutEffect, useRef } from "react";
import { ClockIcon } from "@/features/dashboard/dashboard-icons";
import { type PlanetName, PlanetArt } from "@/features/placement/planet-art";
import { RotatePrompt } from "@/features/story/rotate-prompt";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import "@/features/placement/welcome.css";

// The child's first screen before the placement test (FE-05): Figma "Child World · 6–8",
// section "2.Welcome", in Phone landscape (844×390, and 568×320 for small phones), Tablet
// (1024×768) and Desktop (1440×1024), English and Arabic. The five planets turn slowly around a
// dashed orbit (24s a turn, the planets stay upright, still with reduced motion), then "Pick your
// adventure level!", how many short games the test has, and Start. On a phone held upright the
// rotate prompt asks the child to turn it. The design has no portrait layout: there the orbit sits
// above the text. The number of games is the API's (the questions of every test still to take),
// not the frames' sample "5".

// Clockwise from the top, as in the frames: Faith, Quran, Arabic, Manners, Future skills.
const ORBIT: PlanetName[] = ["faith", "quran", "arabic", "manners", "future"];

type PlacementWelcomeProps = {
  /** How many questions the child has to answer, across the tests still to take. */
  games: number;
  onStart: () => void;
};

export function PlacementWelcome({ games, onStart }: PlacementWelcomeProps) {
  const { dict, locale } = useI18n();
  const t = dict.placement.welcome;
  const heading = useRef<HTMLHeadingElement>(null);
  const arabic = locale === "ar";

  // Before the rotate prompt opens (in its effect), so closing the prompt brings focus back here.
  useLayoutEffect(() => heading.current?.focus(), []);

  return (
    <main className="relative flex min-h-dvh items-center justify-center">
      {/* The frame's Content: one column, side by side on phones held sideways. On desktops the
          frame's column ("Right") is 780px high with its content at the top. */}
      <div className="cw-welcome flex flex-col items-center gap-6 px-4 py-6 phone-landscape:flex-row phone-landscape:gap-10 phone-landscape:px-12 phone-landscape:py-4 tablet:px-16 desktop:min-h-[828px] desktop:gap-8">
        {/* "Planet orbit": decorative, the heading says what the screen is for. */}
        <div aria-hidden="true" className="cw-orbit">
          <svg className="cw-orbit-ring">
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
          <div className="flex flex-col items-center gap-3 tablet:contents">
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
            <p
              className={`flex items-center gap-2 text-[17px] font-medium text-ink-muted tablet:text-lg ${
                arabic ? "leading-7 tablet:leading-[30px]" : "leading-[26px] tablet:leading-7"
              }`}
            >
              <ClockIcon className="size-5 shrink-0" />
              {plural(locale, games, t.games)}
            </p>
          </div>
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
