import { AlertBanner, Button, Dialog, TextField } from "@tibyan/ui";
import { useId, useState } from "react";
import { TEACHER_CARD } from "@/shared/components/teacher-frame";
import { fill } from "@/shared/utils/session-format";
import { type QuranReportReason, reportQuranAyah } from "@/features/teacher/api/teacher-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { NOTE_MAX } from "./recitation-notes";
import { CardTitle } from "./recitation-parts";

const FLAG_REASONS = ["verse_text", "reference_audio", "inappropriate", "other"] as const;

/**
 * Flagging content: the teacher reports that the Quran content of this ayah is wrong (POST
 * /teacher/quran-reports). The report names the ayah only; children and parents never see it.
 * The button shows while the recording waits for a review, as in the design.
 */
export function FlagContentCard({
  surah,
  surahLabel,
  ayah,
  canFlag,
  onSent,
}: {
  surah: number;
  surahLabel: string;
  ayah: number;
  canFlag: boolean;
  onSent: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.recitation.flag;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<QuranReportReason>("verse_text");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"details" | "already-reported" | "failed">();

  function close() {
    if (busy) return;
    setOpen(false);
    setProblem(undefined);
  }

  async function send() {
    if (reason === "other" && !details.trim()) {
      setProblem("details");
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in" || busy) return;
    setBusy(true);
    setProblem(undefined);
    const result = await reportQuranAyah(session.token, { surah, ayah, reason, details });
    setBusy(false);
    if (result === "sent") {
      setOpen(false);
      setReason("verse_text");
      setDetails("");
      onSent();
      return;
    }
    setProblem(result);
  }

  return (
    <section aria-labelledby={id} className={TEACHER_CARD}>
      <CardTitle id={id}>{t.title}</CardTitle>
      <p className="text-sm leading-[22px] font-medium text-ink">{t.body}</p>
      {canFlag && (
        <Button variant="secondary" fullWidth onClick={() => setOpen(true)}>
          {t.button}
        </Button>
      )}
      <Dialog
        open={open}
        onClose={close}
        title={t.dialogTitle}
        closeLabel={dict.teacher.recitation.close}
        actions={
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>
              {t.cancel}
            </Button>
            <Button type="submit" form={`${id}-form`} loading={busy}>
              {t.send}
            </Button>
          </>
        }
      >
        <form
          id={`${id}-form`}
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <p className="leading-6 font-medium text-ink-muted">{t.dialogBody}</p>
          <dl className="flex flex-col gap-0.5">
            <dt className="text-sm leading-5 font-medium text-ink-muted">{t.content}</dt>
            <dd className="text-sm leading-5 font-bold text-ink">
              {fill(t.contentValue, { surah: surahLabel, ayah: String(ayah) })}
            </dd>
          </dl>
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-2 leading-6 font-bold text-ink">{t.whatsWrong}</legend>
            {FLAG_REASONS.map((value) => (
              <label
                key={value}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-control leading-6 font-bold text-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
              >
                <input
                  type="radio"
                  name={`${id}-reason`}
                  value={value}
                  checked={reason === value}
                  onChange={() => {
                    setReason(value);
                    setProblem(undefined);
                  }}
                  className="size-5 accent-[var(--tibyan-primary)]"
                />
                {t.reasons[value]}
              </label>
            ))}
          </fieldset>
          <TextField
            id={`${id}-details`}
            label={t.details}
            note={reason === "other" ? undefined : t.optional}
            placeholder={t.detailsPlaceholder}
            value={details}
            maxLength={NOTE_MAX}
            required={reason === "other"}
            error={problem === "details" ? t.detailsNeeded : undefined}
            onChange={(event) => {
              setDetails(event.target.value);
              setProblem(undefined);
            }}
          />
          {(problem === "already-reported" || problem === "failed") && (
            <AlertBanner tone={problem === "failed" ? "danger" : "info"}>
              {problem === "failed" ? t.failed : t.already}
            </AlertBanner>
          )}
        </form>
      </Dialog>
    </section>
  );
}
