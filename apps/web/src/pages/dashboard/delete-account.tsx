import { TextField } from "@tibyan/ui";
import { useId, useState } from "react";
import { useNavigate } from "react-router";
import { deleteFamilyAccount, passwordProblem } from "@/features/account/family-account";
import { forgetAccount } from "@/features/auth/saved-accounts";
import { useI18n } from "@/i18n/locale-data";
import { getSession, signOut } from "@/lib/session/session-store";
import { ConfirmDeleteForm, DangerZone } from "./danger-zone";
import { DashboardDialog } from "./dashboard-dialog";

// "Delete account" on Parent Profile (DELETE /families/me, BE-13): the account, the family and all
// the children's data, for good. The design has no frame for it: it follows Remove child's, with
// the parent's password in place of the child's name (Osama, 15/12).

export function DeleteAccount({ email }: { email?: string }) {
  const { dict } = useI18n();
  const t = dict.parentProfile.deleteAccount;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const close = () => setOpen(false);

  return (
    <DangerZone id={id} heading={t.heading} body={t.body} onOpen={() => setOpen(true)}>
      <DashboardDialog
        open={open}
        labelledBy={`${id}-title`}
        width="sm:max-w-[520px]"
        onEscape={deleting ? undefined : close}
      >
        <DeleteForm
          id={id}
          email={email}
          deleting={deleting}
          onDeleting={setDeleting}
          onClose={close}
        />
      </DashboardDialog>
    </DangerZone>
  );
}

type DeleteFormProps = {
  id: string;
  email?: string;
  deleting: boolean;
  onDeleting: (deleting: boolean) => void;
  onClose: () => void;
};

/** In its own component, so it starts empty every time the dialog opens. */
function DeleteForm({ id, email, deleting, onDeleting, onClose }: DeleteFormProps) {
  const { dict, locale } = useI18n();
  const t = dict.parentProfile.deleteAccount;
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [wrong, setWrong] = useState(false);
  const [failure, setFailure] = useState<string>();

  async function confirm() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    onDeleting(true);
    setWrong(false);
    setFailure(undefined);
    const result = await deleteFamilyAccount(session.token, password);
    onDeleting(false);
    if (!result.ok) {
      const problem = passwordProblem(result.error);
      if (problem !== "wrong") return setFailure(problem === "too-many" ? t.tooMany : t.failed);
      setWrong(true);
      return document.getElementById(`${id}-password`)?.focus();
    }
    // The sign-in page must not offer an account that is gone.
    if (email) forgetAccount(email);
    signOut();
    void navigate(`/${locale}/sign-in`, { replace: true });
  }

  return (
    <ConfirmDeleteForm
      id={id}
      title={t.title}
      lead={t.lead}
      items={[t.children, t.reports, t.quran, t.account]}
      understandLabel={t.understand}
      keepLabel={t.keep}
      confirmLabel={t.heading}
      failure={failure}
      ready={password !== ""}
      deleting={deleting}
      onClose={onClose}
      onConfirm={confirm}
    >
      <TextField
        id={`${id}-password`}
        type="password"
        dir="ltr"
        label={t.password}
        autoComplete="current-password"
        value={password}
        error={wrong ? t.wrong : undefined}
        onChange={(event) => {
          setPassword(event.target.value);
          setWrong(false);
        }}
      />
    </ConfirmDeleteForm>
  );
}
