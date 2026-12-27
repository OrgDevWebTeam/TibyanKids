import { type ReactNode } from "react";

// Line icons and drawings from the designer's landing page. Decorative only: every control that
// shows one also has words or an aria-label.

/** One icon, drawn from its lines. */
function Icon({ children, className = "lp-icon" }: { children: ReactNode; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

type IconProps = { className?: string };

/** The check icon. */
export const CheckIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M8 12.5l2.5 2.5L16 9.5" />
  </Icon>
);

/** The arrow icon. */
export const ArrowIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Icon>
);

/** The prev icon. */
export const PrevIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M15 6l-6 6 6 6" />
  </Icon>
);

/** The next icon. */
export const NextIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M9 6l6 6-6 6" />
  </Icon>
);

/** The menu icon. */
export const MenuIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Icon>
);

/** The close icon. */
export const CloseIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);

/** The moon icon. */
export const MoonIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
  </Icon>
);

/** The sun icon. */
export const SunIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </Icon>
);

/** The journey rail's rocket, from the designer's file. It points the way the page scrolls. */
export const Rocket = () => (
  <svg
    className="lp-rail-rocket"
    width="24"
    height="44"
    viewBox="0 0 48 96"
    aria-hidden="true"
    focusable="false"
  >
    <path
      d="M15 47 5 68l11-5m17-16 10 21-11-5"
      fill="var(--lp-violet-400)"
      stroke="var(--lp-violet-200)"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path
      d="M24 4C14 16 12 31 13 51l3 17h16l3-17C36 31 34 16 24 4Z"
      fill="#fff"
      stroke="var(--lp-violet-400)"
      strokeWidth="2.5"
      strokeLinejoin="round"
    />
    <path
      d="M19 18c-3 9-4 19-3 27"
      fill="none"
      stroke="#e9e4ff"
      strokeWidth="3"
      strokeLinecap="round"
    />
    <circle
      cx="24"
      cy="35"
      r="6"
      fill="var(--lp-violet-500)"
      stroke="var(--lp-violet-200)"
      strokeWidth="2"
    />
    <path d="M18 59h12l-2 8h-8Z" fill="var(--lp-violet-200)" />
    <rect x="18" y="69" width="12" height="5" rx="2.5" fill="var(--lp-mint-500)" />
    <g className="lp-rail-flame">
      <path d="M17.5 76.5q6.5 21 13 0z" fill="var(--lp-mint-500)" opacity=".9" />
      <path d="M21 76.5q3 11 6 0z" fill="#e3faf0" opacity=".85" />
    </g>
  </svg>
);

/** The lock icon. */
export const LockIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <rect x="5" y="10" width="14" height="10" rx="3" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </Icon>
);

/** The heart icon. */
export const HeartIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z" />
  </Icon>
);

/** The shield icon. */
export const ShieldIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z" />
    <path d="M9 12l2 2 4-4" />
  </Icon>
);

/** The children icon. */
export const KidsIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <circle cx="8" cy="7" r="3" />
    <circle cx="17" cy="9" r="2.5" />
    <path d="M3 20c0-3.3 2.2-6 5-6s5 2.7 5 6M13.5 20c.3-2.6 1.7-4.5 3.5-4.5s3.5 2 3.5 4.5" />
  </Icon>
);

/** The chart icon. */
export const ChartIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </Icon>
);

/** The mic icon. */
export const MicIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </Icon>
);

/** The note icon. */
export const NoteIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M5 4h10l4 4v12H5z" />
    <path d="M14 4v5h5M8 13h8M8 17h5" />
  </Icon>
);

/** The video icon. */
export const VideoIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <rect x="2" y="6" width="14" height="12" rx="3" />
    <path d="M16 10l6-3v10l-6-3" />
  </Icon>
);

/** The "no ads" icon. */
export const NoAdsIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="M4 4l16 16" />
  </Icon>
);

/** The tick icon. */
export const TickIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
);

/** The plus icon. */
export const PlusIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);

/** The four-point star of the design, filled. */
export const InstagramIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.5" r=".6" fill="currentColor" />
  </Icon>
);

/** The youtube icon. */
export const YoutubeIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <rect x="2" y="5" width="20" height="14" rx="4" />
    <path d="M10 9l5 3-5 3z" fill="currentColor" />
  </Icon>
);

/** The facebook icon. */
export const FacebookIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M14 8h3V4h-3a4 4 0 0 0-4 4v3H7v4h3v6h4v-6h3l1-4h-4V8z" />
  </Icon>
);

/** The whatsapp icon. */
export const WhatsappIcon = ({ className }: IconProps) => (
  <Icon className={className}>
    <path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z" />
    <path d="M9 9c0 3 3 6 6 6l1-1.5-2-1-1 .8c-1-.5-1.8-1.3-2.3-2.3l.8-1-1-2z" />
  </Icon>
);

/** One spark of the burst. */
export const Glint = () => (
  <svg className="lp-glint" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M12 0c.9 6.6 4.4 10.4 12 12-7.6 1.6-11.1 5.4-12 12-.9-6.6-4.4-10.4-12-12C7.6 10.4 11.1 6.6 12 0z" />
  </svg>
);
