import { useState } from "react";
import { AlertBanner, Button, Dialog } from "@tibyan/ui";
import { openStudentProgress } from "@/features/teacher/teacher-api";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";

const REASON_MAX = 200;

/**
 * "Why are you opening this?", before a child's progress while the platform asks for a reason (no
 * design yet). The reason goes to the audit log, so it must not name the child.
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
  const [reason, write] = useState("");
  const [busy, send] = useState(false);
  const [failed, fail] = useState(false);
  async function submit() {
    const session = getSession();
    if (busy || !reason.trim() || session.status !== "signed-in") return;
    send(true);
    fail(false);
    const result = await openStudentProgress(session.token, childId, reason.trim());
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
        <p id="reason-help">{t.help}</p>
        <label className="font-bold text-ink">
          {t.label}
          <textarea
            className="mt-2 block w-full rounded-control border-2 border-control bg-surface p-3 font-medium"
            rows={2}
            required
            maxLength={REASON_MAX}
            aria-describedby="reason-help"
            value={reason}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        {failed && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={cancel}>
            {t.cancel}
          </Button>
          <Button type="submit" disabled={busy || !reason.trim()}>
            {t.open}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
