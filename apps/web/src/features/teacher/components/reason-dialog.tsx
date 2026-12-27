import { useState } from "react";
import { AlertBanner, Button, Dialog, SelectField } from "@tibyan/ui";
import { ACCESS_REASONS, openStudentProgress } from "@/features/teacher/api/students-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

/**
 * "Why are you opening this?", before a child's progress while the platform asks for a reason (no
 * design yet). The reasons are a fixed list: the audit log keeps the choice for good.
 */
export function ReasonDialog({
  childId,
  opened,
  cancel,
}: {
  childId: string;
  opened: () => void;
  cancel: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.students.reason;
  const [reason, choose] = useState("");
  const [busy, send] = useState(false);
  const [failed, fail] = useState(false);
  async function submit() {
    const session = getSession();
    if (busy || !reason || session.status !== "signed-in") return;
    send(true);
    fail(false);
    const result = await openStudentProgress(session.token, childId, reason);
    send(false);
    if (result.ok) opened();
    else fail(true);
  }
  return (
    <Dialog open title={t.title} closeLabel={t.cancel} onClose={cancel}>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p>{t.help}</p>
        <SelectField
          id="progress-reason"
          label={t.label}
          required
          disabled={busy}
          value={reason}
          onChange={(e) => choose(e.target.value)}
          options={[
            { value: "", label: t.choose },
            ...ACCESS_REASONS.map((value) => ({ value, label: dict.accessReasons[value] })),
          ]}
        />
        {failed && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={cancel}>
            {t.cancel}
          </Button>
          <Button type="submit" disabled={busy || !reason}>
            {t.open}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
