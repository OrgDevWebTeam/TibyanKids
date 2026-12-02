import { type ReactNode } from "react";

// Line icons of the Sessions section (Figma "Parent Dashboard", section 14) that the dashboard's
// own set does not have: Lucide paths, 24×24, stroke = current colour. Decorative only: every
// control that shows one also has a text label.

function Icon({ children, className }: { children: ReactNode; className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

type IconProps = { className?: string };

/** PD/Glyph/video: joining a session. */
export const VideoIcon = ({ className = "size-5 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
    <rect x="2" y="6" width="14" height="12" rx="2" />
  </Icon>
);

/** PD/Glyph/sliders: the teacher filter. */
export const SlidersIcon = ({ className = "size-5 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <path d="M21 4h-7" />
    <path d="M10 4H3" />
    <path d="M21 12h-9" />
    <path d="M8 12H3" />
    <path d="M21 20h-5" />
    <path d="M12 20H3" />
    <path d="M14 2v4" />
    <path d="M8 10v4" />
    <path d="M16 18v4" />
  </Icon>
);

/** The calendar's previous month: points back in the reading direction, mirrored in Arabic. */
export const ChevronBackIcon = ({ className = "size-5 shrink-0" }: IconProps) => (
  <Icon className={`${className} rtl:-scale-x-100`}>
    <path d="m15 18-6-6 6-6" />
  </Icon>
);

/** Glyph/clock: a session's hour, a teacher's free times. */
export const ClockIcon = ({ className = "size-4 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 6v6l4 2" />
  </Icon>
);

/** Glyph/user: who a session is for. */
export const UserIcon = ({ className = "size-4 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </Icon>
);

/** Glyph/arrow-left: Back links. Points back in the reading direction, mirrored in Arabic. */
export const ArrowBackIcon = ({ className = "size-4 shrink-0" }: IconProps) => (
  <Icon className={`${className} rtl:-scale-x-100`}>
    <path d="m12 19-7-7 7-7" />
    <path d="M19 12H5" />
  </Icon>
);

/** Glyph/chevron-down: the closed filter. */
export const ChevronDownIcon = ({ className = "size-5 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);

/** Glyph/info: the joining note of Confirm your booking. */
export const InfoIcon = ({ className = "size-5 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 16v-4" />
    <path d="M12 8h.01" />
  </Icon>
);

/** A chosen chip: a check. */
export const CheckSmallIcon = ({ className = "size-4 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <path d="M20 6 9 17l-5-5" />
  </Icon>
);
