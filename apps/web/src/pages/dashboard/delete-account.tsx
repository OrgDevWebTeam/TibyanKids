import { AlertBanner, TextField } from "@tibyan/ui";
import { useId, useState } from "react";
import { useNavigate } from "react-router";
import {
  deleteFamilyAccount,
  googleProofProblem,
  passwordProblem,
} from "@/features/account/family-account";
import { forgetAccount } from "@/features/auth/saved-accounts";
import { useGoogleButton } from "@/features/auth/use-google-button";
import { useI18n } from "@/i18n/locale-data";
import { getSession, signOut } from "@/lib/session/session-store";
import { ConfirmDeleteForm, DangerZone } from "./danger-zone";
import { DashboardDialog } from "./dashboard-dialog";

// "Delete account" on Parent Profile (DELETE /families/me, BE-13): the account, the family and all
// the children's data, for good. The design has no frame for it: it follows Remove child's, with
// the parent's password in place of the child's name (Osama, 15/12). A parent who signs in with
// Google may have no password, so they can confirm with the same Google account (Osama, 16/12).

type DeleteAccountProps = { email?: string; googleLinked?: boolean };

export function DeleteAccount({ email, googleLinked }: DeleteAccountProps) {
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
          googleLinked={googleLinked}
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
  googleLinked?: boolean;
  deleting: boolean;
  onDeleting: (deleting: boolean) => void;
  onClose: () => void;
};

/** In its own component, so it starts empty every time the dialog opens. */
function DeleteForm({ id, email, googleLinked, deleting, onDeleting, onClose }: DeleteFormProps) {
  const { dict, locale } = useI18n();
  const t = dict.parentProfile.deleteAccount;
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [wrong, setWrong] = useState(false);
  const [failure, setFailure] = useState<string>();
  // Google's token, kept until the red button is pressed: choosing the account deletes nothing.
  const [credential, setCredential] = useState<string>();

  async function confirm() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    onDeleting(true);
    setWrong(false);
    setFailure(undefined);
    const result = await deleteFamilyAccount(
      session.token,
      credential ? { credential } : { password },
    );
    onDeleting(false);
    if (!result.ok) {
      if (credential) {
        // Each try needs a new token from Google.
        setCredential(undefined);
        const refused = googleProofProblem(result.error);
        if (refused) return setFailure(t.google[refused]);
        return setFailure(result.error.status === 429 ? t.tooMany : t.failed);
      }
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
      ready={credential !== undefined || password !== ""}
      deleting={deleting}
      onClose={onClose}
      onConfirm={confirm}
    >
      {credential ? (
        <AlertBanner tone="success">{t.google.confirmed}</AlertBanner>
      ) : (
        <>
          {googleLinked && (
            <GoogleConfirm
              lead={t.google.lead}
              or={t.google.or}
              onCredential={(next) => {
                setCredential(next);
                setPassword("");
                setWrong(false);
                setFailure(undefined);
              }}
            />
          )}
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
        </>
      )}
    </ConfirmDeleteForm>
  );
}

type GoogleConfirmProps = {
  lead: string;
  /** The word between Google's button and the password; left out when there is no password. */
  or?: string;
  onCredential: (credential: string) => void;
};

/** Google's button above the password. Nothing shows when it cannot load: the password still works. */
export function GoogleConfirm({ lead, or, onCredential }: GoogleConfirmProps) {
  const { holder, isReady } = useGoogleButton(onCredential);
  return (
    <div className="flex flex-col gap-3">
      {isReady && <p className="leading-6 font-bold text-ink rtl:leading-7">{lead}</p>}
      {/* Google's frame is light: the same scheme keeps the browser from painting a box behind it. */}
      <div ref={holder} className="flex justify-center scheme-light empty:hidden" />
      {isReady && or && (
        <p className="flex items-center gap-3 text-sm font-medium text-ink-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
          {or}
        </p>
      )}
    </div>
  );
}
