import { AlertBanner, Button, TextField } from "@tibyan/ui";
import { type FormEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link, useNavigate, useRevalidator } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { PlanButton, PlanLimit, isPlanLimit } from "@/shared/components/plan-limit";
import { dateOfBirthRange } from "@/shared/utils/child-form";
import {
  type ChildFormErrors,
  type ChildFormValues,
  EMPTY_CHILD_FORM,
  toNewChild,
  validateChildForm,
} from "@/features/parent/utils/child-profile";
import { avatarChoices, avatarsFor } from "@/shared/utils/avatars";
import { type AvatarId, createChild } from "@/shared/api/children-api";
import { childPage } from "@/shared/utils/child-address";
import { ChildPhotoField } from "@/features/parent/components/child-photo-field";
import { ArrowBackIcon } from "@/shared/components/dashboard-icons";
import { GenderField } from "@/features/parent/components/gender-field";
import { isFree } from "@/shared/utils/family-plan";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { useDashboard } from "@/features/parent/utils/dashboard-context";

// Add Child (Figma "Parent Dashboard", section 6; O01): the profile picture, which only the parent
// adds, a photo or one of the ready-made avatars (all of them until a gender is chosen, then only
// the ones that match it, as when editing; an avatar of the other gender is let go); the
// name and nickname; the date of birth and gender. Children need no email or phone number (privacy
// rules). The details are sent first, with the avatar (POST /api/v1/children). A photo follows once
// the family's consent is recorded for the new child (PUT /children/:id/photo): a family that did
// not accept has only the avatars ("Consent rejected · avatars only", in the design).

const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** Adds a child to the family. */
export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.addChild;
  const { kids, consent, photos, plan } = useDashboard();
  // A photo or an avatar: choosing one drops the other.
  const [photo, setPhoto] = useState<File>();
  const [avatar, setAvatar] = useState<AvatarId | null>(null);
  const consentKnown = consent.state.status === "ready";
  const canAddPhoto = consent.state.status === "ready" && consent.state.choice.state === "accepted";
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const [values, setValues] = useState<ChildFormValues>(EMPTY_CHILD_FORM);
  const [errors, setErrors] = useState<ChildFormErrors>({});
  const [state, setState] = useState<"idle" | "saving" | "failed" | "limit">("idle");
  const form = useRef<HTMLFormElement>(null);
  const range = dateOfBirthRange(new Date());
  const offered = avatarsFor(values.gender || undefined);

  // Not while this form is being saved: the new child can be the plan's last
  const noPlace = plan?.canAddChild === false && state === "idle";

  const errorText = (field: keyof ChildFormValues) => {
    const error = errors[field];
    return error && t.errors[error];
  };

  /** A changed field drops its old message; the whole form is checked again on submit. */
  function change<K extends keyof ChildFormValues>(field: K, value: ChildFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateChildForm(values, new Date());
    // Drawn at once, so the first field with a problem can take focus and its message is read out.
    flushSync(() => setErrors(found));
    if (Object.keys(found).length > 0) {
      form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
      return;
    }

    const session = getSession();
    if (session.status !== "signed-in") return;
    setState("saving");
    const result = await createChild(session.token, {
      ...toNewChild(values),
      ...(avatar ? { avatarId: avatar } : {}),
    });
    if (!result.ok) return setState(isPlanLimit(result.error) ? "limit" : "failed");

    if (photo && canAddPhoto) photos.saveWhenActive(result.data.id, photo);
    // The new child joins the sidebar, chosen, and their profile opens to set the PIN.
    await revalidator.revalidate();
    void navigate(childPage(locale, "profile", result.data.id), {
      state: { setPinFor: result.data.id },
    });
  }

  return (
    <>
      <PageTitle title={dict.screens.addChild} />
      {/* A family's first child is added before there is a dashboard to go back to. */}
      {kids.length > 0 && (
        <Link
          to={`/${locale}/dashboard`}
          className={`inline-flex items-center gap-2 self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-4 ${FOCUS_RING}`}
        >
          <ArrowBackIcon />
          {dict.dashboard.back}
        </Link>
      )}
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl leading-10 font-bold text-ink">{dict.screens.addChild}</h1>
        {!noPlace && <p className="text-ink-muted">{t.intro}</p>}
      </header>

      {noPlace ? (
        <section className="flex flex-col items-start gap-4 rounded-button border border-line bg-surface p-6">
          <p className="leading-6 font-medium text-ink">{dict.planLimit.children}</p>
          <PlanButton free={isFree(plan)} />
        </section>
      ) : (
        <form
          ref={form}
          noValidate
          aria-labelledby="child-details"
          onSubmit={(event) => void submit(event)}
          className="flex flex-col gap-6 rounded-button border border-line bg-surface p-6"
        >
          <h2 id="child-details" className="text-xl leading-7 font-bold text-ink">
            {t.details}
          </h2>
          {state === "failed" && <AlertBanner tone="danger">{t.saveFailed}</AlertBanner>}
          {state === "limit" && (
            <AlertBanner tone="danger">
              <PlanLimit of="children" />
            </AlertBanner>
          )}

          {consentKnown && (
            <>
              <ChildPhotoField
                text={t.photo}
                mode="add"
                canUpload={canAddPhoto}
                onChoose={(file) => {
                  setPhoto(file);
                  setAvatar(null);
                }}
                avatars={avatarChoices(offered, t.photo)}
                avatar={avatar}
                onAvatar={(choice) => {
                  setAvatar(choice);
                  setPhoto(undefined);
                }}
              />
              <hr className="border-line" />
            </>
          )}

          {/* One field a row, as in the design; it marks no field required (no asterisk), so the
            required ones only say so to assistive tech. */}
          <div className="flex flex-col gap-4">
            <TextField
              id="child-name"
              label={t.nameLabel}
              error={errorText("name")}
              aria-required="true"
              autoComplete="off"
              value={values.name}
              onChange={(event) => change("name", event.target.value)}
            />
            <TextField
              id="child-nickname"
              label={t.nicknameLabel}
              note={t.photo.optional}
              hint={t.nicknameHint}
              error={errorText("nickname")}
              autoComplete="off"
              value={values.nickname}
              onChange={(event) => change("nickname", event.target.value)}
            />
            <TextField
              id="child-birth"
              type="date"
              dir="ltr"
              label={t.dateOfBirthLabel}
              error={errorText("dateOfBirth")}
              aria-required="true"
              min={range.min}
              max={range.max}
              value={values.dateOfBirth}
              onChange={(event) => change("dateOfBirth", event.target.value)}
            />
            <GenderField
              label={t.genderLabel}
              names={t.genders}
              value={values.gender}
              onChange={(gender) => {
                change("gender", gender);
                // An avatar of the other gender is no longer offered, so it is no longer chosen.
                if (avatar && !avatarsFor(gender).includes(avatar)) setAvatar(null);
              }}
            />
          </div>

          {/* The width of the card on phones; at the end of the row on wider screens. */}
          <div className="flex flex-col lg:items-end">
            <Button type="submit" loading={state === "saving"}>
              {t.submit}
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
