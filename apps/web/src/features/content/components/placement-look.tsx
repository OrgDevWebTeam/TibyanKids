import { AlertBanner, Button, StatusBadge, type StatusTone } from "@tibyan/ui";
import { useCallback, useEffect, useState } from "react";
import { ageLabel } from "@/features/content/utils/content-list";
import { kindOf } from "@/features/content/utils/placement-form";
import type { PlacementStatus, PlacementVersion } from "@/features/content/api/placement-items-api";
import { formatDate, formatNumber } from "@/shared/i18n/format";
import type { Locale } from "@/shared/i18n/config";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";

// The parts of the placement test's screens (docs/contracts/placement-items.md) that the content
// team's pages and the reviewers' share: the status, the approval, the bank's health, and an item's
// preview, history and versions.

export type Words = Dictionary["placementAdmin"];

/** Fills the `{name}` slots of a text: numbers in the page language, words as they are. */
export function fill(locale: Locale, text: string, values: Record<string, string | number>) {
  return text.replace(/\{(\w+)\}/g, (slot, name: string) => {
    const value = values[name];
    return value === undefined
      ? slot
      : typeof value === "number"
        ? formatNumber(locale, value)
        : value;
  });
}

const TONES: Record<PlacementStatus, StatusTone> = {
  draft: "neutral",
  in_review: "info",
  approved: "success",
  rejected: "warning",
  published: "success",
  archived: "neutral",
};

export function StatusTag({ status }: { status: PlacementStatus }) {
  const { dict } = useI18n();
  return <StatusBadge tone={TONES[status]}>{dict.placementAdmin.statuses[status]}</StatusBadge>;
}

/** The kind of an item, as the team names it: "Arabic: read a word aloud". */
export function useKindName() {
  const t = useI18n().dict.placementAdmin;
  return (version: Pick<PlacementVersion, "type" | "body">) =>
    t.kinds[kindOf(version.type, version.body)];
}

/** "Words · Hard" for a question, "Passage" for the rest. */
export function useStepName() {
  const t = useI18n().dict.placementAdmin;
  return (version: Pick<PlacementVersion, "step" | "difficulty">) =>
    [
      version.step && t.steps[version.step],
      version.difficulty && t.difficulties[version.difficulty],
    ]
      .filter(Boolean)
      .join(" · ");
}

export function useAges() {
  const { locale } = useI18n();
  return (bands: readonly string[]) =>
    bands.map((band) => ageLabel(band, locale)).join(locale === "ar" ? "، " : ", ");
}

/** Text kept in its own direction inside an Arabic sentence: a Latin name, a date. */
const isolate = (locale: Locale) => (text: string) =>
  locale === "ar" ? `\u2068${text}\u2069` : text;

/** The name before its role: "O-04" of "O-04 (religious reviewer)". */
const shortName = (by: string) => by.replace(/\s*\(.*\)\s*$/, "") || by;

/**
 * Who approved the version: a reviewer in the app, or (the seed) someone outside it. Nothing when
 * neither did: the status says where it stands.
 */
export function ApprovalLine({
  version,
  details = false,
}: {
  version: Pick<PlacementVersion, "approval" | "signOff">;
  /** The whole record of an approval given outside the app, as on the item's own page. */
  details?: boolean;
}) {
  const { dict, locale } = useI18n();
  const t = dict.placementAdmin;
  const { approval, signOff } = version;
  const isolated = isolate(locale);
  if (approval) {
    const date = approval.at
      ? formatDate(locale, new Date(approval.at), { dateStyle: "medium" })
      : "";
    return (
      <span className="text-sm text-ink-muted">
        {approval.by
          ? fill(locale, t.approvedBy, { name: isolated(approval.by.name) })
          : t.approvedGone}
        {date && SEPARATOR + isolated(date)}
      </span>
    );
  }
  if (!signOff) return null;
  return (
    <span className="flex flex-col text-sm text-ink-muted">
      <span>{fill(locale, t.signedOff, { name: isolated(shortName(signOff.by)) })}</span>
      {details && (
        <bdi className="text-xs">
          {fill(locale, t.signOffDetails, {
            by: signOff.by,
            method: signOff.method,
            recordedBy: signOff.recordedBy,
            date: signOff.date,
          })}
        </bdi>
      )}
    </span>
  );
}

/** Something read from the API: a skeleton while it comes, an error with Try again if it fails. */
export function useLoaded<T>(load: () => Promise<ApiResult<T>>) {
  const [result, setResult] = useState<ApiResult<T>>();
  const read = useCallback(() => {
    setResult(undefined);
    void load().then(setResult);
  }, [load]);
  useEffect(() => {
    let live = true;
    void load().then((value) => live && setResult(value));
    return () => {
      live = false;
    };
  }, [load]);
  return { result, read };
}

export function Failed({ title, retry }: { title: string; retry: () => void }) {
  const t = useI18n().dict.placementAdmin;
  return (
    <AlertBanner
      tone="danger"
      action={
        <Button variant="secondary" onClick={retry}>
          {t.retry}
        </Button>
      }
    >
      {title}
    </AlertBanner>
  );
}
export const SEPARATOR = " · ";
