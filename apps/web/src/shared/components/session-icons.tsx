import { type ReactNode } from "react";

// Line icons of the Sessions section (Figma "Parent Dashboard", section 14) that the dashboard's
// own set does not have: Lucide paths, 24×24, stroke = current colour. Decorative only: every
// control that shows one also has a text label.

/** One icon, drawn from its lines. */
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

/** Glyph/book-open: a teacher's experience (Teacher profile). */
export const BookOpenIcon = ({ className = "size-5 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <path d="M12 7v14" />
    <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
  </Icon>
);

/** Glyph/graduation-cap: a teacher's qualification (Teacher profile). */
export const GraduationCapIcon = ({ className = "size-5 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
    <path d="M22 10v6" />
    <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
  </Icon>
);

/** Glyph/circle-x: the Cancelled tag of a session card. */
export const CircleXIcon = ({ className = "size-4 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="m15 9-6 6" />
    <path d="m9 9 6 6" />
  </Icon>
);

/** Glyph/globe: a teacher's nationality. */
export const GlobeIcon = ({ className = "size-4 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
    <path d="M2 12h20" />
  </Icon>
);

/** Glyph/users: the ages a teacher teaches. */
export const UsersIcon = ({ className = "size-4 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </Icon>
);

/** The award icon. */
export const AwardIcon = ({ className = "size-5 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526" />
    <circle cx="12" cy="8" r="6" />
  </Icon>
);

/** The languages icon. */
export const LanguagesIcon = ({ className = "size-5 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <path d="m5 8 6 6" />
    <path d="m4 14 6-6 2-3" />
    <path d="M2 5h12" />
    <path d="M7 2h1" />
    <path d="m22 22-5-10-5 10" />
    <path d="M14 18h6" />
  </Icon>
);

/** The medal icon. */
export const MedalIcon = ({ className = "size-5 shrink-0" }: IconProps) => (
  <Icon className={className}>
    <path d="M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15" />
    <path d="M11 12 5.12 2.2" />
    <path d="m13 12 5.88-9.8" />
    <path d="M8 7h8" />
    <circle cx="12" cy="17" r="5" />
    <path d="M12 18v-2h-.5" />
  </Icon>
);
