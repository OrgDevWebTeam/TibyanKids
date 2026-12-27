import { Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useState } from "react";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { fill, isolate } from "@/shared/utils/session-format";
import {
  type StudentSurah,
  listStudentSurahs,
  markSurahMemorized,
} from "@/features/teacher/api/students-api";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

/**
 * The surahs this student knows by heart: the Quran teacher checks each one, and the parent sees it.
 * Nothing for a teacher who gives only Arabic.
 */
export function MemorizedSurahs({ childId, childName }: { childId: string; childName: string }) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.students.memorized;
  const [surahs, setSurahs] = useState<StudentSurah[] | "not-quran" | "failed">();
  const [saving, setSaving] = useState<ReadonlySet<number>>(new Set());
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSurahs(undefined);
    setSurahs(await listStudentSurahs(session.token, childId));
  }, [childId]);
  useEffect(() => void load(), [load]);

  async function mark({ surah }: StudentSurah, memorized: boolean) {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setFailed(false);
    setSaving((now) => new Set(now).add(surah));
    const saved = await markSurahMemorized(session.token, childId, surah, memorized);
    setSaving((now) => new Set([...now].filter((item) => item !== surah)));
    if (!saved) return setFailed(true);
    setSurahs((now) =>
      Array.isArray(now)
        ? now.map((item) => (item.surah === surah ? { ...item, memorized } : item))
        : now,
    );
  }

  if (surahs === "not-quran") return null;
  return (
    <section className={TEACHER_CARD} aria-labelledby="memorized-surahs">
      <div className="flex flex-col gap-1">
        <h2 id="memorized-surahs" className="text-lg leading-7 font-bold text-ink">
          {t.title}
        </h2>
        <p className="text-sm leading-5 text-ink-muted">
          {t.hint.replaceAll("{child}", isolate(childName))}
        </p>
      </div>
      {surahs === undefined ? (
        <Skeleton className="h-32 w-full" />
      ) : surahs === "failed" ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="font-bold text-ink">{t.loadFailed}</p>
          <Button variant="secondary" onClick={() => void load()}>
            {dict.common.retry}
          </Button>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {surahs.map((item) => (
            <li key={item.surah}>
              <label
                className={`grid h-full cursor-pointer grid-cols-[auto_1fr] items-center gap-x-4 rounded-card border p-4 hover:border-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus has-disabled:cursor-wait ${
                  item.memorized ? "border-success bg-success-tint" : "border-line"
                }`}
              >
                <input
                  type="checkbox"
                  checked={item.memorized}
                  disabled={saving.has(item.surah)}
                  onChange={(event) => void mark(item, event.target.checked)}
                  className="row-span-2 size-6 accent-primary outline-none"
                />
                <span className="leading-6 font-bold text-ink">{item.name[locale]}</span>
                <span className="text-sm leading-5 font-medium text-ink-muted">
                  {fill(t.ayat, {
                    done: formatNumber(locale, item.ayatRight),
                    all: formatNumber(locale, item.ayat),
                  })}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {failed && (
        <p role="alert" className="text-sm leading-5 font-medium text-danger">
          {t.failed}
        </p>
      )}
    </section>
  );
}
