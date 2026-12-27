import { useState } from "react";
import { useI18n } from "@/shared/i18n/locale-data";
import { formatNumber } from "@/shared/i18n/format";
import { ageLabel } from "@/features/content/utils/content-list";
import { CheckIcon, CloseIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { panel, link, levels, sub, type Domain, type Entry, type Kind } from "./controls";

// Taxonomy: every piece of live content with its tags, and its switch. Deactivated content stays
// published but no child gets it (PATCH /content/:id/visibility). Beside the list, the mapping rules
// of the chosen content's competency: which age bands and levels may carry it.

export type Rule = Entry & {
  domain: Domain;
  active: boolean;
  ageBands?: string[];
  levels?: string[];
  mapped: { id: string; title: string; ageBand: string; level: string; type: Kind }[];
};
export type Live = {
  id: string;
  code: string | null;
  title: { en: string; ar: string | null };
  type: Kind;
  domain: Domain | null;
  ageBands: string[];
  level: string | null;
  active: boolean;
  used: number;
  competencies: string[];
};
export type Data = { domains: Domain[]; ageBands: string[]; entries: Rule[]; content: Live[] };

/** An on and off switch with no label of its own: the row says what it is. */
export function Toggle({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onChange(!on);
      }}
      className={
        "relative h-7 w-12 shrink-0 rounded-full " +
        (on ? "bg-primary" : "bg-control") +
        " " +
        FOCUS_RING
      }
    >
      <span
        aria-hidden="true"
        className={
          "absolute top-1 size-5 rounded-full bg-surface motion-safe:transition-[inset-inline-start] " +
          (on ? "start-6" : "start-1")
        }
      />
    </button>
  );
}

/** Which age bands and levels the chosen content's competency allows: the tags the editor checks. */
export function MappingRules({
  rule,
  ageBands,
  title,
  onEdit,
}: {
  rule: Rule | undefined;
  ageBands: string[];
  title: string;
  onEdit?: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  const [open, setOpen] = useState(false);
  return (
    <aside className={panel + " grid gap-4"} aria-labelledby="mapping-rules">
      <div>
        <h2 id="mapping-rules" className="text-xl font-bold">
          {t.rules}
        </h2>
        <p className="text-sm text-ink-muted">
          <bdi>{rule ? `${rule.name[locale]} · ${rule.code} · ${t[rule.domain]}` : title}</bdi>
        </p>
      </div>
      {rule ? (
        <>
          <table className="w-full text-center text-sm">
            <thead>
              <tr>
                <th className="py-1 text-start font-medium text-ink-muted">{t.age}</th>
                {levels.map((level, i) => (
                  <th
                    key={level}
                    className="py-1 font-medium text-ink-muted"
                    title={t[level as keyof typeof t]}
                  >
                    {t.levelShort.replace("{n}", formatNumber(locale, i + 1))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ageBands.map((band) => (
                <tr key={band}>
                  <th className="py-1 text-start font-bold">
                    <bdi>{ageLabel(band, locale)}</bdi>
                  </th>
                  {levels.map((level) => {
                    const allowed =
                      (rule.ageBands ?? ageBands).includes(band) &&
                      (rule.levels ?? levels).includes(level);
                    const Icon = allowed ? CheckIcon : CloseIcon;
                    return (
                      <td key={level} className="p-1">
                        <span
                          className={
                            "mx-auto grid size-8 place-items-center rounded-md " +
                            (allowed
                              ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                              : "bg-background text-ink-muted")
                          }
                        >
                          <Icon className="size-4" />
                          <span className="sr-only">{allowed ? t.allowed : t.notAllowed}</span>
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-sm text-ink-muted">{t.rulesNote}</p>
          <p className="rounded-control bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-800 dark:text-emerald-200">
            {t.mappedIn.replace("{count}", formatNumber(locale, rule.mapped.length))}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={link}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {t.viewMapped}
            </button>
            {onEdit && (
              <button type="button" className={link + " ms-auto"} onClick={onEdit}>
                {t.edit}
              </button>
            )}
          </div>
          {open && (
            <ul className="grid gap-1 text-sm">
              {rule.mapped.map((m) => (
                <li key={m.id}>
                  <bdi className="font-bold">{m.title}</bdi>
                  <span className={sub}>
                    {[
                      t[m.type],
                      ageLabel(m.ageBand, locale),
                      m.level ? t[m.level as keyof typeof t] : t.allLevels,
                    ].join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="text-sm text-ink-muted">{t.noRules}</p>
      )}
    </aside>
  );
}
