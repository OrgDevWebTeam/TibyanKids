import { AlertBanner, Button, buttonClasses, TextField } from "@tibyan/ui";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link, useLocation, useRevalidator } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { childPicture } from "@/shared/utils/avatars";
import { dateOfBirthRange, parseDate } from "@/shared/utils/child-form";
import { type ChildDetails, updateChild } from "@/shared/api/children-api";
import {
  childChanges,
  type ChildFormErrors,
  type ChildFormValues,
  toChildForm,
  validateChildForm,
} from "@/features/parent/utils/child-profile";
import { childPage } from "@/shared/utils/child-address";
import { PhotoEditBadge } from "@/features/parent/components/child-photo-field";
import { ArrowBackIcon, PencilIcon } from "@/shared/components/dashboard-icons";
import { GenderField } from "@/features/parent/components/gender-field";
import { Avatar } from "@/shared/components/parent-frame";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { ChangePhoto } from "@/features/parent/components/change-photo";
import { ChildPinCard } from "@/features/parent/components/child-pin-card";
import { ChildQrCard } from "@/features/parent/components/child-qr-card";
import { useDashboard, useSelectedChild } from "@/features/parent/utils/dashboard-context";
import { DeleteProfile } from "@/features/parent/components/delete-profile";

// Child Profile (Figma "Parent Dashboard", section 7): the child's photo (only with the parent's
// consent), the details, which the parent can change (PATCH /api/v1/children/:id), the nickname and
// gender included, the sign-in QR code, the child PIN (FE-06) and Remove child (BE-13). Add Child
// opens this page on the new child with the PIN ready to be typed (Osama, 15/12).

// card/radius, border/subtle and Elevation/1.
const CARD =
  "rounded-card border border-line bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";
const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

export function Component() {
  const child = useSelectedChild();
  return <Profile key={child.id} child={child} />;
}

function Profile({ child }: { child: ChildDetails }) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard;
  const p = t.profile;
  const revalidator = useRevalidator();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const { state } = useLocation();
  const setPinFor = (state as { setPinFor?: string } | null)?.setPinFor;
  const heading = useRef<HTMLHeadingElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);

  const born = parseDate(child.dateOfBirth);

  function startEditing() {
    setSaved(false);
    setEditing(true);
  }

  function stopEditing(didSave: boolean) {
    setEditing(false);
    setSaved(didSave);
    // The sidebar and the header show the new name too.
    if (didSave) void revalidator.revalidate();
    // Back to where the parent was: the heading after saving, the edit button after cancelling.
    requestAnimationFrame(() => (didSave ? heading.current : editButton.current)?.focus());
  }

  return (
    <>
      <PageTitle title={dict.screens.childProfile} />
      <Link
        to={childPage(locale, "", child.id)}
        className={`-mx-1 inline-flex items-center gap-2 self-start rounded-control px-1 leading-6 font-bold text-link underline decoration-2 underline-offset-4 hover:bg-background active:bg-secondary ${FOCUS_RING}`}
      >
        <ArrowBackIcon />
        {t.back}
      </Link>

      <ProfileHeader child={child} />

      {/* The design's two columns: the details, and a 400px column with the sign-in QR code, the
          child's PIN and Remove child. */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <section
          aria-labelledby="profile-info"
          className={`flex flex-col gap-5 ${CARD} ${editing ? "border-primary" : ""}`}
        >
          <div className="flex min-h-11 items-center justify-between gap-3">
            <h2
              id="profile-info"
              ref={heading}
              tabIndex={-1}
              className="text-xl leading-7 font-bold text-ink focus:outline-none"
            >
              {p.info}
            </h2>
            {editing ? (
              // The design's "Editing" chip, in place of the edit button.
              <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-caption font-bold text-on-secondary">
                <PencilIcon className="size-4" />
                {p.editing}
              </span>
            ) : (
              <button
                ref={editButton}
                type="button"
                aria-label={p.edit}
                onClick={startEditing}
                className={`grid size-11 place-items-center rounded-control text-link hover:bg-surface-muted ${FOCUS_RING}`}
              >
                <PencilIcon />
              </button>
            )}
          </div>

          {/* Always there, so screen readers announce the message; empty, it takes no space. */}
          <div role="status" className="empty:-mt-5">
            {saved && <AlertBanner tone="success">{p.saved}</AlertBanner>}
          </div>

          {editing ? (
            <ProfileForm child={child} onDone={stopEditing} />
          ) : (
            <dl className="-my-4 flex flex-col divide-y divide-line">
              <Detail label={p.name}>
                <bdi>{child.name}</bdi>
              </Detail>
              {/* Always there: empty until the parent adds one (Osama, 15/12). */}
              <Detail label={p.nickname}>
                <bdi>{child.nickname}</bdi>
              </Detail>
              <Detail label={p.dateOfBirth}>
                {born ? formatDate(locale, born, { dateStyle: "long", timeZone: "UTC" }) : ""}
              </Detail>
              {child.gender && (
                <Detail label={p.gender}>{dict.addChild.genders[child.gender]}</Detail>
              )}
            </dl>
          )}
        </section>
        <div className="flex flex-col gap-6">
          <ChildQrCard child={child} />
          <ChildPinCard
            childId={child.id}
            hasPin={child.hasPin}
            startEditing={setPinFor === child.id}
            onSaved={() => void revalidator.revalidate()}
          />
          <DeleteProfile child={child} />
        </div>
      </div>
    </>
  );
}

/**
 * Profile header: the 80px picture (the photo, else the avatar, else the initial) with its edit
 * badge, the nickname (the name when there is none) and the way into the child's interface. Changing
 * the picture needs the parent's consent, so without it the picture only shows.
 */
function ProfileHeader({ child }: { child: ChildDetails }) {
  const { dict, locale } = useI18n();
  const t = dict.addChild.photo;
  const { photos } = useDashboard();
  const [changing, setChanging] = useState(false);
  const picture = childPicture(photos.urls.get(child.id), child.avatarId);
  const changeText = picture ? t.change : t.add;
  const avatar = <Avatar name={child.name} size="profile" photo={picture} />;

  return (
    <header className={`flex flex-wrap items-center gap-4 ${CARD}`}>
      {child.status === "active" ? (
        <button
          type="button"
          aria-label={changeText}
          onClick={() => setChanging(true)}
          className={`relative shrink-0 rounded-full hover:brightness-95 ${FOCUS_RING}`}
        >
          {avatar}
          <PhotoEditBadge />
        </button>
      ) : (
        avatar
      )}
      <h1 className="min-w-0 flex-1 basis-40 truncate text-[2rem] leading-10 font-bold text-ink max-sm:basis-full">
        <bdi>{child.nickname || child.name}</bdi>
      </h1>
      <Link
        to={`/${locale}/child-pin`}
        state={{ childId: child.id }}
        className={`${buttonClasses("primary")} max-sm:w-full`}
      >
        {dict.dashboard.enterChildInterface}
      </Link>
      <ChangePhoto child={child} open={changing} onClose={() => setChanging(false)} />
    </header>
  );
}

/** Row: 16px above and below, a Caption over a Label, 4px apart; a line between rows. */
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-4">
      <dt className="text-caption text-ink-muted">{label}</dt>
      <dd className="min-h-6 leading-6 font-bold text-ink">{children}</dd>
    </div>
  );
}

type FormProps = { child: ChildDetails; onDone: (didSave: boolean) => void };

/** The design's editing state, filled with the saved details; only changed fields are sent. */
function ProfileForm({ child, onDone }: FormProps) {
  const { dict } = useI18n();
  const t = dict.addChild;
  const p = dict.dashboard.profile;
  const [values, setValues] = useState<ChildFormValues>(() => toChildForm(child));
  const [errors, setErrors] = useState<ChildFormErrors>({});
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  const form = useRef<HTMLFormElement>(null);
  const range = dateOfBirthRange(new Date());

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

    const changes = childChanges(child, values);
    if (Object.keys(changes).length === 0) return onDone(false);

    const session = getSession();
    if (session.status !== "signed-in") return;
    setState("saving");
    const result = await updateChild(session.token, child.id, changes);
    if (!result.ok) return setState("failed");
    onDone(true);
  }

  return (
    <form
      ref={form}
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-5"
    >
      {state === "failed" && <AlertBanner tone="danger">{t.saveFailed}</AlertBanner>}
      <TextField
        id="profile-name"
        label={p.name}
        aria-required="true"
        autoComplete="off"
        value={values.name}
        error={errorText("name")}
        onChange={(event) => change("name", event.target.value)}
      />
      <TextField
        id="profile-nickname"
        label={p.nickname}
        autoComplete="off"
        value={values.nickname}
        error={errorText("nickname")}
        onChange={(event) => change("nickname", event.target.value)}
      />
      <TextField
        id="profile-birth"
        label={p.dateOfBirth}
        type="date"
        dir="ltr"
        aria-required="true"
        min={range.min}
        max={range.max}
        value={values.dateOfBirth}
        error={errorText("dateOfBirth")}
        onChange={(event) => change("dateOfBirth", event.target.value)}
      />
      <GenderField
        label={p.gender}
        names={t.genders}
        value={values.gender}
        onChange={(gender) => change("gender", gender)}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={state === "saving"}>
          {state === "saving" ? p.saving : p.save}
        </Button>
        <Button variant="ghost" onClick={() => onDone(false)} disabled={state === "saving"}>
          {p.cancel}
        </Button>
      </div>
    </form>
  );
}
