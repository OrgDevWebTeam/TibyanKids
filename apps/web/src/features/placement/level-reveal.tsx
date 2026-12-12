import { buttonClasses } from "@tibyan/ui";
import { type CSSProperties, type RefObject } from "react";
import { Link } from "react-router";
import { useI18n } from "@/i18n/locale-data";
import { type PlacementTrack } from "./placement-api";
import "./level-reveal.css";

// "Level reveal · Animated" (Figma "Child World · 6–8", section 3 · assessment), in Phone
// landscape, Tablet and Desktop. The number sits in the middle of the screen, the words and the
// button under it. Not here: the XP reward and its count-up (the API gives no XP for the test).

/** Where the trails meet in the 1440×1024 frame: the flash's centre, 16px under the number's. */
const MEET = { x: 720, y: 528 };

const at = (degrees: number, radius: number) => {
  const angle = (degrees * Math.PI) / 180;
  return `${(MEET.x + radius * Math.cos(angle)).toFixed(1)} ${(MEET.y + radius * Math.sin(angle)).toFixed(1)}`;
};

/** Eight light trails, one every 45°, curving in from beyond the screen's edge. */
const TRAILS = Array.from({ length: 8 }, (_, index) => {
  const degrees = index * 45 + 22.5;
  return `M${at(degrees, 820)} Q${at(degrees + 55, 430)} ${MEET.x} ${MEET.y}`;
});

/** Eight sparkles, one every 45°. */
const SPARKLES = Array.from({ length: 8 }, (_, index) => `${index * 45}deg`);

type LevelRevealProps = {
  level: number;
  track: PlacementTrack;
  heading: RefObject<HTMLHeadingElement | null>;
  /** Where the button goes: back to the placement page, which opens the chosen subject. */
  next: string;
};

export function LevelReveal({ level, track, heading, next }: LevelRevealProps) {
  const { dict } = useI18n();
  const t = dict.placement;
  // Read out in place of the bare number: "Level 2, Quran" ("المستوى 2، القرآن").
  const spoken = t.level.replace("{level}", String(level)).replace("{track}", t.tracks[track]);

  return (
    <main className="relative grid min-h-dvh grid-rows-[1fr_auto_1fr] justify-items-center overflow-hidden px-4 text-center">
      <svg
        aria-hidden="true"
        className="cw-reveal-trails pointer-events-none absolute inset-0 size-full"
        viewBox="0 0 1440 1024"
        preserveAspectRatio="xMidYMid slice"
      >
        {TRAILS.map((path) => (
          <g key={path}>
            <path d={path} pathLength={1} className="cw-reveal-trail" />
            <path d={path} pathLength={1} className="cw-reveal-dot" />
          </g>
        ))}
      </svg>

      {/* The number, its glow, the flash and the sparkles' ring (--ring). Full width, so the glow,
          wider than the number, is centred by mx-auto. */}
      <div className="relative row-start-2 w-full [--ring:84px] tablet:[--ring:128px] desktop:[--ring:160px]">
        <span
          aria-hidden="true"
          className="cw-reveal-glow pointer-events-none absolute inset-x-0 top-[calc(50%+8.5px)] mx-auto size-[190px] -translate-y-1/2 rounded-full bg-[#7c5cff] blur-[26.5px] tablet:top-[calc(50%+16px)] tablet:size-[272px] tablet:blur-[38px] desktop:size-[340px] desktop:blur-[47.5px]"
        />
        <span
          aria-hidden="true"
          className="cw-reveal-flash pointer-events-none absolute inset-x-0 top-[calc(50%+8.5px)] mx-auto size-[67px] rounded-full bg-white blur-[10px] tablet:top-[calc(50%+16px)] tablet:size-24 tablet:blur-[14.5px] desktop:size-[120px] desktop:blur-[18px]"
        />
        {SPARKLES.map((angle) => (
          <svg
            key={angle}
            aria-hidden="true"
            viewBox="0 0 22 22"
            className="cw-reveal-sparkle pointer-events-none absolute inset-x-0 top-1/2 mx-auto size-[22px] fill-white"
            style={{ "--angle": angle } as CSSProperties}
          >
            <path d="M11 0C12 7 15 10 22 11C15 12 12 15 11 22C10 15 7 12 0 11C7 10 10 7 11 0Z" />
          </svg>
        ))}
        <h1
          ref={heading}
          tabIndex={-1}
          className="cw-reveal-number relative text-[104px] leading-[109px] font-extrabold text-white [text-shadow:0_0_9px_#fff,0_0_25px_#7c5cff] focus:outline-none tablet:text-[160px] tablet:leading-[168px] tablet:[text-shadow:0_0_13px_#fff,0_0_35px_#7c5cff] desktop:text-[200px] desktop:leading-[210px] desktop:[text-shadow:0_0_16px_#fff,0_0_44px_#7c5cff]"
        >
          <span aria-hidden="true">{level}</span>
          <span className="sr-only">{spoken}</span>
        </h1>
      </div>

      {/* Copy + action: the words above the button. */}
      <div className="cw-reveal-copy row-start-3 mt-[18px] flex flex-col items-center gap-3 self-start tablet:mt-8 tablet:gap-4 desktop:mt-9 desktop:gap-6">
        <p className="text-[15px] leading-[22px] font-bold text-[#a99bdb] tablet:text-base tablet:leading-6 desktop:text-lg desktop:leading-6 desktop:rtl:leading-7">
          {t.didIt}
        </p>
        <Link
          to={next}
          className={`cw-reveal-action ${buttonClasses("fun")} w-[205.71px] phone-landscape:min-h-12 tablet:w-[260px] desktop:w-[320px]`}
        >
          {t.enterWorld}
        </Link>
      </div>
    </main>
  );
}
