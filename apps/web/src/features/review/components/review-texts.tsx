import { useEffect, useState } from "react";
import { apiRequest } from "@/shared/api/client";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { button, field, panel } from "./controls";

// Every sentence of the content in English and Arabic, side by side. The author writes one language
// and our translator the other, so the reviewer reads both here and corrects them before approving
// (docs/contracts/content-translation.md).

/** One sentence; `key` is the API's own name for it, such as "question.0.choice.1". */
export type ReviewText = { key: string; en: string; ar: string; max: number };

const SIDES = ["en", "ar"] as const;

/** The cards whose parts are named without the card. */
const CARDS: readonly string[] = ["faith", "manners"];
const OWN_NAMES: Record<string, string> = {
  "mission.title": "missionTitle",
  "mission.task": "missionTask",
};

/** The texts the reviewer can correct. */
export function ReviewTexts({
  id,
  token,
  texts,
  editable,
  saved,
  onDirty,
  onSaved,
}: {
  id: string;
  token: string;
  texts: ReviewText[];
  /** Only while it is in review. */
  editable: boolean;
  /** The last save went through; the page read the content again since. */
  saved: boolean;
  /** Some wording is changed and not saved: the content cannot be approved yet. */
  onDirty: (dirty: boolean) => void;
  onSaved: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.reviewTexts;
  const [rows, setRows] = useState(texts);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  const changed = rows.filter((row, at) =>
    SIDES.some((side) => row[side].trim() !== texts[at]?.[side].trim()),
  );
  const blank = changed.some((row) => SIDES.some((side) => row[side].trim() === ""));

  const dirty = changed.length > 0;
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  /** "Question 2 · choice B", from the API's key. */
  function nameOf(key: string) {
    const [first = "", ...rest] = key.split(".");
    const letters = dict.contentAdmin.add.panels[locale].letters;
    const place = rest.at(-2) === "choice" ? letters[Number(rest.at(-1))] : undefined;
    const base =
      first === "question"
        ? t.question.replace("{n}", formatNumber(locale, Number(rest[0]) + 1))
        : first === "outcome"
          ? t.outcome.replace("{n}", formatNumber(locale, Number(rest[0]) + 1))
          : t.names[
              (OWN_NAMES[key] ?? (CARDS.includes(first) ? rest[0] : first)) as keyof typeof t.names
            ];
    return [base, place && t.choice.replace("{letter}", place)].filter(Boolean).join(" · ");
  }

  async function save() {
    setState("saving");
    const result = await apiRequest(`/api/v1/content/${encodeURIComponent(id)}/texts`, {
      token,
      method: "PATCH",
      body: { texts: changed.map(({ key, en, ar }) => ({ key, en: en.trim(), ar: ar.trim() })) },
    });
    setState(result.ok ? "idle" : "failed");
    if (result.ok) onSaved();
  }

  return (
    <section aria-labelledby="review-texts" className={`${panel} grid min-w-0 gap-4`}>
      <div>
        <h2 id="review-texts" className="text-xl font-bold">
          {t.title}
        </h2>
        <p className="text-sm text-ink-muted">{editable ? t.sub : t.readOnly}</p>
      </div>
      <ul className="grid gap-4">
        {rows.map((row, at) => (
          <li
            key={row.key}
            className="grid gap-2 border-t border-line pt-4 first:border-t-0 first:pt-0"
          >
            <h3 className="text-sm font-bold text-ink-muted">{nameOf(row.key)}</h3>
            <div className="grid gap-3 md:grid-cols-2">
              {SIDES.map((side) => (
                <label key={side} className="grid gap-1 text-sm">
                  <span className="font-bold">{t.languages[side]}</span>
                  <textarea
                    lang={side}
                    dir={side === "ar" ? "rtl" : "ltr"}
                    rows={Math.min(6, Math.ceil(row[side].length / 32) || 1)}
                    maxLength={row.max}
                    readOnly={!editable}
                    value={row[side]}
                    aria-label={`${nameOf(row.key)} · ${t.languages[side]}`}
                    onChange={(event) => {
                      const value = event.target.value;
                      setState("idle");
                      setRows((now) =>
                        now.map((other, place) =>
                          place === at ? { ...other, [side]: value } : other,
                        ),
                      );
                    }}
                    className={`${field} text-base leading-7 read-only:bg-background`}
                  />
                </label>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {editable && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            className={button}
            disabled={changed.length === 0 || blank || state === "saving"}
            onClick={() => void save()}
          >
            {t.save}
          </button>
          <p role="status" className="text-sm text-ink-muted">
            {blank ? t.blank : saved && !dirty ? t.saved : ""}
          </p>
          {state === "failed" && (
            <p role="alert" className="text-sm text-danger">
              {t.failed}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
