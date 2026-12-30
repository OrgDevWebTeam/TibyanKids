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
import {
  EMPTY_PIN_PAIR,
  NewPinFields,
  type PinPair,
  pinOf,
  pinPairProblem,
} from "@/shared/components/new-pin-fields";

// Add Child (O01). The photo follows only once the consent is recorded: without it there are only avatars.
// Then the child's PIN, which is required (2026-12-30; Ola drew no step for it): the child is saved
// with it, so no child is ever without one.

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
  const [step, setStep] = useState<"details" | "pin">("details");
  const [pins, setPins] = useState<PinPair>(EMPTY_PIN_PAIR);
  const [pinChecked, setPinChecked] = useState(false);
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

  /** The details are checked, then the PIN step opens. */
  function next(event: FormEvent) {
    event.preventDefault();
    const found = validateChildForm(values, new Date());
    // Drawn at once, so the first field with a problem can take focus and its message is read out.
    flushSync(() => setErrors(found));
    if (Object.keys(found).length > 0) {
      form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
      return;
    }
    flushSync(() => setStep("pin"));
    document.getElementById("new-child-pin")?.focus();
  }

  function back() {
    flushSync(() => setStep("details"));
    document.getElementById("child-name")?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    flushSync(() => setPinChecked(true));
    if (pinPairProblem(pins)) {
      form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
      return;
    }

    const session = getSession();
    if (session.status !== "signed-in") return;
    setState("saving");
    const result = await createChild(session.token, {
      ...toNewChild(values),
      ...(avatar ? { avatarId: avatar } : {}),
      pin: pinOf(pins),
    });
    if (!result.ok) return setState(isPlanLimit(result.error) ? "limit" : "failed");

    if (photo && canAddPhoto) photos.saveWhenActive(result.data.id, photo);
    // The new child joins the sidebar, chosen, and their profile opens, PIN and all.
    await revalidator.revalidate();
    void navigate(childPage(locale, "profile", result.data.id));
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
          aria-labelledby={step === "pin" ? "child-pin-step" : "child-details"}
          onSubmit={(event) => (step === "pin" ? void submit(event) : next(event))}
          className="flex flex-col gap-6 rounded-button border border-line bg-surface p-6"
        >
          <p className="text-sm leading-[22px] font-bold text-ink-muted">
            {t.stepOf.replace("{step}", step === "pin" ? "2" : "1")}
          </p>
          {step === "pin" ? (
            <div className="flex flex-col gap-1">
              <h2 id="child-pin-step" className="text-xl leading-7 font-bold text-ink">
                {t.pinStep.title.replace("{name}", values.name.trim())}
              </h2>
              <p className="leading-6 font-medium text-ink-muted">{t.pinStep.intro}</p>
            </div>
          ) : (
            <h2 id="child-details" className="text-xl leading-7 font-bold text-ink">
              {t.details}
            </h2>
          )}
          {state === "failed" && <AlertBanner tone="danger">{t.saveFailed}</AlertBanner>}
          {state === "limit" && (
            <AlertBanner tone="danger">
              <PlanLimit of="children" />
            </AlertBanner>
          )}

          {step === "pin" && (
            <NewPinFields id="new-child" pair={pins} onChange={setPins} checked={pinChecked} />
          )}

          {/* Kept, not only hidden, so Back finds them as they were */}
          <div hidden={step === "pin"} className="flex flex-col gap-6">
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

            {/* One field a row. The design marks no field required, so only assistive tech is told. */}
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
          </div>

          {/* The width of the card on phones; at the end of the row on wider screens. */}
          <div className="flex flex-col-reverse gap-3 lg:flex-row lg:justify-end">
            {step === "pin" && (
              <Button variant="ghost" disabled={state === "saving"} onClick={back}>
                {t.pinStep.back}
              </Button>
            )}
            <Button type="submit" loading={state === "saving"}>
              {step === "pin" ? t.submit : t.pinStep.next}
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
