import { AlertBanner, Button, Dialog, TextField } from "@tibyan/ui";
import { useState } from "react";
import {
  type AssignProblem,
  type TeacherAssignment,
  assignProblem,
  createAssignment,
  endAssignment,
  isObjectId,
} from "@/features/admin/api/admin-api";
import { CheckIcon, LockIcon, TriangleAlertIcon } from "@/shared/components/dashboard-icons";
import { fill, isolate } from "@/shared/utils/session-format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { type Notice, names } from "./assignment-parts";

/**
 * Assign dialog: the teacher, "Assign to" (one child; a class has no API yet) and the child. When
 * the API refuses, the design's Conflict box says why and Assign waits for a change. "Change"
 * opens it for a row's child: the new teacher is assigned first, then the old assignment ends.
 */
export function AssignDialog({
  replacing,
  onClose,
  onDone,
}: {
  replacing?: TeacherAssignment;
  onClose: () => void;
  onDone: (next: Notice) => void;
}) {
  const { dict } = useI18n();
  const t = dict.admin.assignments;
  const d = t.dialog;
  const [teacherId, setTeacherId] = useState("");
  const [childId, setChildId] = useState(replacing?.childId ?? "");
  const [problem, setProblem] = useState<AssignProblem | null>(null);
  const [left, setLeft] = useState({ teacher: false, child: false });
  const [working, setWorking] = useState(false);

  const ids = { teacherId: teacherId.trim(), childId: childId.trim() };
  const wrong = (value: string, shown: boolean) =>
    (shown && value !== "" && !isObjectId(value)) || problem === "invalid";
  const teacherError =
    problem === "teacher"
      ? d.noTeacher
      : wrong(ids.teacherId, left.teacher)
        ? d.idError
        : undefined;
  const childError =
    problem === "child" ? d.noChild : wrong(ids.childId, left.child) ? d.idError : undefined;
  const conflict = problem === "consent" || problem === "duplicate" ? problem : null;
  const ready = isObjectId(ids.teacherId) && isObjectId(ids.childId) && conflict === null;

  async function submit() {
    if (!ready) return;
    const session = getSession();
    if (session.status !== "signed-in") return;
    setWorking(true);
    setProblem(null);
    const made = await createAssignment(session.token, ids);
    if (!made.ok) {
      setWorking(false);
      setProblem(assignProblem(made.error));
      return;
    }
    const assignment = made.data.assignment;
    if (!replacing) {
      onDone({ kind: "assigned", assignment });
      return;
    }
    const ended = await endAssignment(session.token, replacing.id);
    onDone(
      ended.ok
        ? { kind: "changed", assignment }
        : { kind: "changedHalf", assignment, old: replacing },
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={replacing ? fill(d.changeTitle, { child: isolate(names.child(replacing)) }) : d.title}
      closeLabel={d.close}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {d.cancel}
          </Button>
          <Button loading={working} disabled={!ready} onClick={() => void submit()}>
            <CheckIcon className="size-5 shrink-0" />
            {d.confirm}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <TextField
          id="assign-teacher"
          label={d.teacher}
          hint={d.teacherHint}
          value={teacherId}
          autoComplete="off"
          spellCheck={false}
          error={teacherError}
          onBlur={() => setLeft((was) => ({ ...was, teacher: true }))}
          onChange={(event) => {
            setTeacherId(event.target.value);
            setProblem(null);
          }}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 leading-6 font-bold text-ink">{d.assignTo}</legend>
          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 leading-6 font-bold text-ink-muted">
              <input type="radio" name="assign-to" disabled className="size-5" />
              {d.aClass}
            </label>
            <label className="flex items-center gap-2 leading-6 font-bold text-ink">
              <input
                type="radio"
                name="assign-to"
                defaultChecked
                className="size-5 accent-primary"
              />
              {d.oneChild}
            </label>
          </div>
        </fieldset>
        <TextField
          id="assign-child"
          label={d.child}
          hint={replacing ? undefined : d.childHint}
          value={childId}
          readOnly={Boolean(replacing)}
          autoComplete="off"
          spellCheck={false}
          error={childError}
          onBlur={() => setLeft((was) => ({ ...was, child: true }))}
          onChange={(event) => {
            setChildId(event.target.value);
            setProblem(null);
          }}
        />
        {replacing && (
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {fill(d.replaces, { teacher: isolate(names.teacher(replacing)) })}
          </p>
        )}
        {conflict && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-control border border-s-4 border-warning-fill bg-warning-tint/40 p-4"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-warning-fill text-ink">
              <TriangleAlertIcon className="size-5" />
            </span>
            <div className="flex flex-col gap-1">
              <p className="leading-6 font-bold text-warning">{d[conflict].title}</p>
              <p className="leading-6 font-medium text-ink">{d[conflict].body}</p>
            </div>
          </div>
        )}
        {problem === "other" && (
          <AlertBanner tone="danger" title={d.failedTitle}>
            {d.failedBody}
          </AlertBanner>
        )}
        {conflict && (
          <p className="flex items-center justify-end gap-2 text-sm leading-5 font-medium text-ink-muted">
            <LockIcon className="size-4 shrink-0" />
            {d.resolve}
          </p>
        )}
      </form>
    </Dialog>
  );
}

/** "Remove": ends the assignment after the admin confirms, with its weekly lessons. */
export function RemoveDialog({
  assignment,
  onClose,
  onDone,
}: {
  assignment: TeacherAssignment;
  onClose: () => void;
  onDone: (next: Notice) => void;
}) {
  const { dict } = useI18n();
  const t = dict.admin.assignments;
  const r = t.removeDialog;
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const values = {
    teacher: isolate(names.teacher(assignment)),
    child: isolate(names.child(assignment)),
  };

  async function remove() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setWorking(true);
    setFailed(false);
    const ended = await endAssignment(session.token, assignment.id);
    setWorking(false);
    if (ended.ok) {
      onDone({ kind: "removed", assignment });
    } else if (ended.error.kind === "conflict" || ended.error.kind === "not-found") {
      onDone({ kind: "alreadyEnded" });
    } else {
      setFailed(true);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={fill(r.title, values)}
      closeLabel={t.dialog.close}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t.dialog.cancel}
          </Button>
          <Button variant="danger" loading={working} onClick={() => void remove()}>
            {r.confirm}
          </Button>
        </>
      }
    >
      <p className="leading-6 font-medium text-ink">{fill(r.body, values)}</p>
      {failed && (
        <AlertBanner tone="danger" title={t.dialog.failedTitle}>
          {t.dialog.failedBody}
        </AlertBanner>
      )}
    </Dialog>
  );
}
