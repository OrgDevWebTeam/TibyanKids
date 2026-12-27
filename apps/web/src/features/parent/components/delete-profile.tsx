import { TextField } from "@tibyan/ui";
import { useId, useState } from "react";
import { useNavigate, useRevalidator } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { confirmsName } from "@/features/parent/utils/child-profile";
import { type ChildDetails, deleteChild } from "@/shared/api/children-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { ConfirmDeleteForm, DangerZone } from "./danger-zone";
import { DashboardDialog } from "@/shared/components/dashboard-dialog";

// "Remove child" on Child Profile (Figma "Parent Dashboard", section 7: Danger zone and Delete
// confirm; BE-13). Deleting is for good, so the parent types the child's name and ticks that they
// understand before the red button works. The API checks the name too.

/** Keeps a name in its own direction inside a sentence of the other language. */
const isolate = (text: string) => `⁨${text}⁩`;

/** Deletes the child's profile, after the password. */
export function DeleteProfile({ child }: { child: ChildDetails }) {
  const { dict } = useI18n();
  const t = dict.dashboard.deleteProfile;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const close = () => setOpen(false);

  return (
    <DangerZone
      id={id}
      heading={t.heading}
      body={fill(t.body, { child: isolate(child.name) })}
      onOpen={() => setOpen(true)}
    >
      <DashboardDialog
        open={open}
        labelledBy={`${id}-title`}
        width="sm:max-w-[520px]"
        onEscape={deleting ? undefined : close}
      >
        <DeleteForm
          child={child}
          id={id}
          deleting={deleting}
          onDeleting={setDeleting}
          onClose={close}
        />
      </DashboardDialog>
    </DangerZone>
  );
}

type DeleteFormProps = {
  child: ChildDetails;
  id: string;
  deleting: boolean;
  onDeleting: (deleting: boolean) => void;
  onClose: () => void;
};

/** In its own component, so it starts empty every time the dialog opens. */
function DeleteForm({ child, id, deleting, onDeleting, onClose }: DeleteFormProps) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard.deleteProfile;
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const [typed, setTyped] = useState("");
  const [failed, setFailed] = useState(false);

  async function confirm() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    onDeleting(true);
    setFailed(false);
    const result = await deleteChild(session.token, child);
    // Not found: already deleted, on another device.
    if (!result.ok && result.error.kind !== "not-found") {
      onDeleting(false);
      return setFailed(true);
    }
    onDeleting(false);
    onClose();
    // The child leaves the sidebar, and the dashboard opens on the first of the others.
    await revalidator.revalidate();
    void navigate(`/${locale}/dashboard`, { replace: true });
  }

  return (
    <ConfirmDeleteForm
      id={id}
      title={fill(t.title, { child: isolate(child.name) })}
      lead={fill(t.lead, { child: isolate(child.name) })}
      items={[t.growth, t.tasks, t.quran]}
      understandLabel={t.understand}
      keepLabel={fill(t.keep, { child: isolate(child.name) })}
      confirmLabel={fill(t.confirm, { child: isolate(child.name) })}
      failure={failed ? t.failed : undefined}
      ready={confirmsName(typed, child.name)}
      deleting={deleting}
      onClose={onClose}
      onConfirm={confirm}
    >
      <TextField
        id={`${id}-name`}
        // The design writes the name in capitals; Arabic has none.
        label={fill(t.typeName, { name: isolate(child.name.trim().toLocaleUpperCase(locale)) })}
        autoComplete="off"
        dir="auto"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
    </ConfirmDeleteForm>
  );
}
