import { AlertBanner, Button } from "@tibyan/ui";
import { useId, useState } from "react";
import { useRevalidator } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { avatarChoices, avatarsFor } from "@/shared/utils/avatars";
import { type AvatarId, type ChildDetails, updateChild } from "@/shared/api/children-api";
import { ChildPhotoField } from "./child-photo-field";
import { TrashIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { useDashboard } from "@/features/parent/utils/dashboard-context";
import { DANGER_BUTTON, DashboardDialog, DialogClose } from "@/shared/components/dashboard-dialog";

type ChangePhotoProps = { child: ChildDetails; open: boolean; onClose: () => void };

/** Keeps a name in its own direction inside a sentence of the other language. */
const isolate = (text: string) => `⁨${text}⁩`;

/** Nothing to undo: what a step that had nothing to do returns. */
const DONE: ApiResult<void> = { ok: true, data: undefined };

/** Not found: already gone, on another device. */
const gone = (result: ApiResult<unknown>) => result.ok || result.error.kind === "not-found";

/** Sets or clears the child's avatar (PATCH /children/:id, #168). */
async function setAvatar(childId: string, avatarId: AvatarId | null): Promise<ApiResult<void>> {
  const session = getSession();
  if (session.status !== "signed-in") return { ok: false, error: { kind: "unauthorized" } };
  const result = await updateChild(session.token, childId, { avatarId });
  return result.ok ? DONE : result;
}

/**
 * Child Profile · Change photo (Figma "Parent Dashboard", section 7): the photo upload and the
 * avatars that match the child's gender (all of them while it is not set), then Save photo, and
 * Remove picture when there is one; the x closes it. Whatever was saved last stays: a new photo
 * clears the avatar, a new avatar deletes the photo. Remove picture asks first (Remove picture
 * confirm), and its x and Keep picture go back to the photo. Once removed, the profile shows the
 * child's initial (Picture removed).
 */
export function ChangePhoto({ child, open, onClose }: ChangePhotoProps) {
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  function close() {
    setConfirming(false);
    onClose();
  }

  return (
    <DashboardDialog
      open={open}
      labelledBy={titleId}
      // Popover · Change photo is 690px wide; Remove picture confirm keeps its 520px.
      width={confirming ? "sm:max-w-[520px]" : "sm:max-w-[690px]"}
      onEscape={busy ? undefined : confirming ? () => setConfirming(false) : close}
    >
      {confirming ? (
        <RemovePhoto
          child={child}
          titleId={titleId}
          busy={busy}
          onBusy={setBusy}
          onKeep={() => setConfirming(false)}
          onRemoved={close}
        />
      ) : (
        <PhotoForm
          child={child}
          titleId={titleId}
          saving={busy}
          onSaving={setBusy}
          onRemove={() => setConfirming(true)}
          onClose={close}
        />
      )}
    </DashboardDialog>
  );
}

type PhotoFormProps = {
  child: ChildDetails;
  titleId: string;
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onRemove: () => void;
  onClose: () => void;
};

/** In its own component, so it starts empty every time the dialog opens. */
function PhotoForm({ child, titleId, saving, onSaving, onRemove, onClose }: PhotoFormProps) {
  const { dict } = useI18n();
  const t = dict.addChild.photo;
  const { photos } = useDashboard();
  const revalidator = useRevalidator();
  const photo = photos.urls.get(child.id);
  // The photo shows before the avatar, so with a photo no avatar is chosen.
  const current = photo ? null : child.avatarId;
  const [file, setFile] = useState<File>();
  const [avatar, setChosenAvatar] = useState<AvatarId | null>(current);
  const [error, setError] = useState<string>();
  const changed = file !== undefined || avatar !== current;

  async function savePhoto(photoFile: File): Promise<ApiResult<void>> {
    const result = await photos.save(child.id, photoFile);
    // The photo shows first, so an avatar left behind would only be hidden.
    if (result.ok && child.avatarId) await setAvatar(child.id, null);
    return result;
  }

  async function saveAvatar(chosen: AvatarId): Promise<ApiResult<void>> {
    const result = await setAvatar(child.id, chosen);
    // Unless the API says there is no photo: one that did not load is still deleted.
    if (!result.ok || (!photo && child.hasPhoto === false)) return result;
    const removed = await photos.remove(child.id);
    return gone(removed) ? DONE : removed;
  }

  async function save() {
    if (!changed) return;
    onSaving(true);
    setError(undefined);
    const result = file ? await savePhoto(file) : avatar ? await saveAvatar(avatar) : DONE;
    // The sidebar and the header show the new picture.
    await revalidator.revalidate();
    onSaving(false);
    if (result.ok) return onClose();
    // 400 and 413: a file the API does not take.
    setError(file && result.error.kind === "invalid" ? t.wrongFile : t.saveFailed);
  }

  return (
    <>
      <h2 id={titleId} className="sr-only">
        {photo || child.avatarId ? t.change : t.add}
      </h2>
      {!saving && <DialogClose label={t.close} onClick={onClose} />}
      <ChildPhotoField
        text={t}
        mode="change"
        photo={photo}
        onChoose={(chosen) => {
          setFile(chosen);
          setChosenAvatar(null);
        }}
        avatars={avatarChoices(avatarsFor(child.gender), t)}
        avatar={avatar}
        onAvatar={(chosen) => {
          setChosenAvatar(chosen);
          setFile(undefined);
        }}
      />
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {/* Actions: Save photo, and Remove picture at the other end. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button onClick={() => void save()} loading={saving} disabled={!changed}>
          {t.save}
        </Button>
        {(photo || child.avatarId) && (
          <button type="button" onClick={onRemove} disabled={saving} className={DANGER_BUTTON}>
            <TrashIcon className="size-5" />
            {t.remove}
          </button>
        )}
      </div>
    </>
  );
}

type RemovePhotoProps = {
  child: ChildDetails;
  titleId: string;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onKeep: () => void;
  onRemoved: () => void;
};

/**
 * Remove picture confirm: the 56px error bubble, the question and what happens next, then Keep
 * picture (secondary) and Remove picture (danger), 24px apart.
 */
function RemovePhoto({ child, titleId, busy, onBusy, onKeep, onRemoved }: RemovePhotoProps) {
  const { dict } = useI18n();
  const t = dict.addChild.photo;
  const { photos } = useDashboard();
  const revalidator = useRevalidator();
  const [failed, setFailed] = useState(false);
  const bodies = { female: t.removeBodyHer, male: t.removeBodyHim } as const;

  /** The photo and the avatar both go, so the initial shows. */
  async function remove() {
    onBusy(true);
    setFailed(false);
    let result = await photos.remove(child.id);
    if (gone(result) && child.avatarId) {
      result = await setAvatar(child.id, null);
      await revalidator.revalidate();
    }
    onBusy(false);
    if (gone(result)) return onRemoved();
    setFailed(true);
  }

  return (
    <>
      {!busy && <DialogClose label={t.close} onClick={onKeep} />}
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-danger-tint text-danger"
      >
        <TrashIcon className="size-6" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-2xl leading-8 font-bold text-ink rtl:leading-9">
          {fill(t.removeTitle, { child: isolate(child.name) })}
        </h2>
        <p className="leading-6 font-medium text-ink-muted rtl:leading-7">
          {child.gender ? bodies[child.gender] : t.removeBody}
        </p>
      </div>
      {failed && <AlertBanner tone="danger">{t.removeFailed}</AlertBanner>}
      <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
        <Button variant="secondary" onClick={onKeep} disabled={busy}>
          {t.keep}
        </Button>
        <button
          type="button"
          onClick={() => void remove()}
          disabled={busy}
          aria-busy={busy || undefined}
          className={DANGER_BUTTON}
        >
          {busy ? (
            <span
              aria-hidden="true"
              className="size-5 animate-spin rounded-full border-2 border-current border-e-transparent"
            />
          ) : (
            <TrashIcon className="size-5" />
          )}
          {t.remove}
        </button>
      </div>
    </>
  );
}
