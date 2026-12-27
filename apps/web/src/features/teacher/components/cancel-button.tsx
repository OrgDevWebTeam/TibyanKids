import { useEffect, useId, useState } from "react";
import { cancelClosesAt } from "@/shared/utils/family-sessions";
import { DANGER_GHOST } from "@/shared/components/session-card";
import { useI18n } from "@/shared/i18n/locale-data";

// The longest a browser timer can wait (about 24 days): a later session is looked at again then
const MAX_TIMER_MS = 2 ** 31 - 1;

/**
 * The teacher's Cancel session with its rule under it, the same as the parent's: it works until 15
 * minutes before `startsAt`, and turns off right then.
 */
export function CancelButton({
  startsAt,
  label,
  describedBy,
  onClick,
}: {
  startsAt?: string;
  label: string;
  describedBy?: string;
  onClick: () => void;
}) {
  const { dict } = useI18n();
  const ruleId = useId();
  const [now, setNow] = useState(() => Date.now());
  const closes = startsAt === undefined ? undefined : cancelClosesAt(startsAt);
  const open = closes === undefined || now <= closes;

  useEffect(() => {
    if (closes === undefined || now > closes) return;
    const wait = Math.min(Math.max(0, closes - Date.now()) + 50, MAX_TIMER_MS);
    const timer = window.setTimeout(() => setNow(Date.now()), wait);
    return () => window.clearTimeout(timer);
  }, [closes, now]);

  return (
    <div className="flex flex-col items-center text-center">
      <button
        type="button"
        disabled={!open}
        aria-describedby={[describedBy, ruleId].filter(Boolean).join(" ")}
        onClick={onClick}
        className={DANGER_GHOST}
      >
        {label}
      </button>
      <p id={ruleId} className="text-xs leading-4 font-medium text-ink-muted">
        {open ? dict.sessions.cancelOpen : dict.sessions.cancelClosed}
      </p>
    </div>
  );
}
