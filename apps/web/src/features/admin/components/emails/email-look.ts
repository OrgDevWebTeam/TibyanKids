import { type outcomeOf } from "@/features/admin/utils/emails";
import { FOCUS_RING } from "@/shared/components/frame-look";

// Emails (docs/contracts/admin-emails.md): news to the
// people who turned it on, offers with a coupon, messages to chosen people, and the email about a suspended or deactivated account once more.

export const DOT = " · ";
export const PANEL = "min-w-0 space-y-5 rounded-card border border-line bg-surface p-5 lg:p-6";
export const LINK = `min-h-9 rounded-lg px-2 text-sm font-bold text-primary hover:bg-secondary disabled:opacity-50 ${FOCUS_RING}`;
export const POLL_MS = 5000;
export const LOOKS: Record<ReturnType<typeof outcomeOf>, string> = {
  nobody: "bg-surface-muted text-ink",
  failed: "bg-danger-tint text-danger",
  sending: "bg-info-tint text-info",
  sent: "bg-success-tint text-success",
  stopped: "bg-danger-tint text-danger",
};
