import { FOCUS_RING } from "./frame-look";

// Parent profile's settings (Figma "Parent Dashboard", section 8 · Parent Profile, with its
// Editing frames; docs/contracts/parent-settings.md): Personal information and its edit form,
// Safety and security (the password) and Notifications. The design has no frame for changing the
// password, so that pop-up follows Delete profile's (noted for Ola).

export const CARD = "rounded-card border border-line bg-surface p-6";

// 16px on a phone, for every card but the details.
export const PHONE_PADDING = "max-lg:p-4";

// Elevation/1: the details, security and notifications cards.
export const RAISED =
  "shadow-[0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent),0_1px_2px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

export const TITLE = "text-lg leading-6 font-bold text-ink rtl:leading-7";

/** Link · Change: always underlined, 44px to touch. */
export const LINK = `min-h-11 rounded-sm px-1 leading-6 font-bold text-link underline underline-offset-4 hover:no-underline disabled:text-ink-disabled ${FOCUS_RING}`;

/** The design's checkbox: 24px, border/strong, the brand fill and a white check when ticked. */
export const CHECKBOX = `peer size-6 cursor-pointer appearance-none rounded-lg border-2 border-control bg-surface checked:border-primary checked:bg-primary hover:border-control-hover aria-disabled:cursor-wait ${FOCUS_RING}`;

// Inputs/Text field: 64px with border/input at rest. The hover, editing, error and disabled looks
// stay the shared field's.
export const FIELD =
  "h-16 [&:not(:hover,:focus,:disabled,[aria-invalid=true])]:border-[#9c8eff] in-data-[theme=dark]:[&:not(:hover,:focus,:disabled,[aria-invalid=true])]:border-[#7c5cff]";
