import { buttonClasses } from "@tibyan/ui";
import { Link } from "react-router";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiError } from "@/shared/api/client";

/** The API refused because the family's plan has no more of it (docs/contracts/admin-plans.md). */
export const isPlanLimit = (error: ApiError) =>
  error.kind === "conflict" && error.code === "plan_limit";

/** The API refused because the family's plan has no place for this child now. */
export const isChildLocked = (error: ApiError) =>
  error.kind === "conflict" && error.code === "child_locked";

/** The way to the plans, in place of a button the family's plan has nothing left for. */
export function PlanButton({ free, className = "" }: { free: boolean; className?: string }) {
  const { dict, locale } = useI18n();
  return (
    <Link
      to={`/${locale}/dashboard/subscription/plans`}
      className={`${buttonClasses("primary")} ${className}`}
    >
      {free ? dict.planLimit.subscribe : dict.planLimit.upgrade}
    </Link>
  );
}

/** What the plan has no more of, and the way to the other plans. For a parent, inside a banner. */
export function PlanLimit({ of }: { of: "children" | "oneToOne" | "groupSessions" }) {
  const { dict, locale } = useI18n();
  const t = dict.planLimit;
  return (
    <>
      {t[of]}{" "}
      <Link
        to={`/${locale}/dashboard/subscription/plans`}
        className="font-bold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {t.seePlans}
      </Link>
    </>
  );
}
