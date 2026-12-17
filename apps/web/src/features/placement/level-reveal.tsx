import { buttonClasses } from "@tibyan/ui";
import { type CSSProperties, type RefObject, useEffect, useState } from "react";
import { Link } from "react-router";
import { formatTemplate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type PlacementTrack } from "./placement-api";
import "./level-reveal.css";

// "Level reveal · Animated" (Figma "Child World · 6–8", section 3 · assessment), in Phone
// landscape, Tablet and Desktop. The number sits in the middle of the screen, the XP badge
// above it, the words and the button under it.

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

/** "XP count (count-up · HOLD steps)": when each fifth of the XP shows, from the timeline. */
const COUNT_STEPS_MS: readonly number[] = [4300, 4400, 4550, 4700, 4800];

/** The bolt of the XP badges, in the text's colour. */
export function XpBolt({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`fill-current stroke-current ${className}`}
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
    </svg>
  );
}

/**
 * "XP reward (neon · count-up)": the XP just earned, above what is revealed. Left to right in both
 * directions, as in the Arabic frames. With reduced motion the full number shows at once.
 */
export function XpBadge({
  xp,
  steps = COUNT_STEPS_MS,
  className = "",
}: {
  xp: number;
  /** When each part of the XP shows; a constant of the caller. */
  steps?: readonly number[];
  className?: string;
}) {
  const { dict, locale } = useI18n();
  const last = steps.length;
  const [step, setStep] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ? last : 0,
  );

  const shown = `+${Math.round((xp * step) / last)}`;

  useEffect(() => {
    const timers = steps.map((ms, index) =>
      window.setTimeout(() => setStep((now) => Math.max(now, index + 1)), ms),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [steps]);

  return (
    <p
      dir="ltr"
      className={`cw-reveal-xp flex h-[41px] w-fit min-w-[82px] items-center justify-center gap-1 rounded-full border-2 border-[#ffc53d] px-3 text-base font-bold text-[#ffc53d] [box-shadow:0_0_8px_#ffc53d,0_0_24px_#ffc53d] [text-shadow:0_0_8px_#ffc53d] tablet:h-14 tablet:min-w-28 tablet:gap-2 tablet:ps-[18px] tablet:pe-5 tablet:text-xl ${className}`}
    >
      <XpBolt className="size-5 [filter:drop-shadow(0_0_3px_#ffc53d)_drop-shadow(0_0_7px_#ffc53d)] tablet:size-[26px]" />
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{formatTemplate(locale, dict.placement.xp, { xp })}</span>
    </p>
  );
}

/**
 * The light trails that meet on what is revealed. The celebrations use them too, in their planet's
 * colours (--cw-reveal-light and --cw-reveal-halo). The meeting point is 50% 51.5625% of the box.
 */
export function RevealTrails({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      className={`cw-reveal-trails pointer-events-none absolute ${className}`}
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
  );
}

/** The sparkles, from the middle of their parent out to a ring of --ring. */
export function RevealSparkles({ className }: { className: string }) {
  return SPARKLES.map((angle) => (
    <svg
      key={angle}
      aria-hidden="true"
      viewBox="0 0 22 22"
      className={`cw-reveal-sparkle pointer-events-none absolute inset-x-0 mx-auto size-[22px] fill-white ${className}`}
      style={{ "--angle": angle } as CSSProperties}
    >
      <path d="M11 0C12 7 15 10 22 11C15 12 12 15 11 22C10 15 7 12 0 11C7 10 10 7 11 0Z" />
    </svg>
  ));
}

type LevelRevealProps = {
  level: number;
  /** The XP the test just gave: no badge for 0. */
  xp: number;
  track: PlacementTrack;
  heading: RefObject<HTMLHeadingElement | null>;
  /** Where the button goes: back to the placement page, which opens the chosen subject. */
  next: string;
};

export function LevelReveal({ level, xp, track, heading, next }: LevelRevealProps) {
  const { dict } = useI18n();
  const t = dict.placement;
  // Read out in place of the bare number: "Level 2, Quran" ("المستوى 2، القرآن").
  const spoken = t.level.replace("{level}", String(level)).replace("{track}", t.tracks[track]);

  return (
    <main className="relative grid min-h-dvh grid-rows-[1fr_auto_1fr] justify-items-center overflow-hidden px-4 text-center">
      <RevealTrails className="inset-0 size-full" />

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
        <RevealSparkles className="top-1/2" />
        <h1
          ref={heading}
          tabIndex={-1}
          className="cw-reveal-number relative text-[104px] leading-[109px] font-extrabold text-white [text-shadow:0_0_9px_#fff,0_0_25px_#7c5cff] focus:outline-none tablet:text-[160px] tablet:leading-[168px] tablet:[text-shadow:0_0_13px_#fff,0_0_35px_#7c5cff] desktop:text-[200px] desktop:leading-[210px] desktop:[text-shadow:0_0_16px_#fff,0_0_44px_#7c5cff]"
        >
          <span aria-hidden="true">{level}</span>
          <span className="sr-only">{spoken}</span>
        </h1>
        {xp > 0 && (
          <XpBadge
            xp={xp}
            className="absolute inset-x-0 bottom-[calc(100%-4.5px)] mx-auto tablet:bottom-[calc(100%+20px)] desktop:bottom-[calc(100%+24px)]"
          />
        )}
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
