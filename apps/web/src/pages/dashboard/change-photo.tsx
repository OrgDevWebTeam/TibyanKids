import { AlertBanner, Button } from "@tibyan/ui";
import { useId, useState } from "react";
import { fill } from "@/features/auth/auth-rules";
import { type ChildDetails } from "@/features/children/children-api";
import { ChildPhotoField } from "@/features/dashboard/child-photo-field";
import { TrashIcon } from "@/features/dashboard/dashboard-icons";
import { useI18n } from "@/i18n/locale-data";
import { useDashboard } from "./dashboard-context";
import { DANGER_BUTTON, DashboardDialog, DialogClose } from "./dashboard-dialog";

type ChangePhotoProps = { child: ChildDetails; open: boolean; onClose: () => void };

/** Keeps a name in its own direction inside a sentence of the other language. */
const isolate = (text: string) => `⁨${text}⁩`;

/**
 * Child Profile · Change photo (Figma "Parent Dashboard", section 7): the photo upload, then Save
 * photo, and Remove picture when there is one; the x closes it. Remove picture asks first
 * (Remove picture confirm), and its x and Keep picture go back to the photo. Once removed, the
 * profile shows the child's initial (Picture removed). The ready-made avatars come with their API.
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
      width="sm:max-w-[520px]"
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
  const photo = photos.urls.get(child.id);
  const [file, setFile] = useState<File>();
  const [error, setError] = useState<string>();

  async function save() {
    if (!file) return;
    onSaving(true);
    setError(undefined);
    const result = await photos.save(child.id, file);
    onSaving(false);
    if (result.ok) return onClose();
    // 400 and 413: a file the API does not take.
    setError(result.error.kind === "invalid" ? t.wrongFile : t.saveFailed);
  }

  return (
    <>
      <h2 id={titleId} className="sr-only">
        {photo ? t.change : t.add}
      </h2>
      {!saving && <DialogClose label={t.close} onClick={onClose} />}
      <ChildPhotoField text={t} photo={photo} onChoose={setFile} />
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      {/* Actions: Save photo, and Remove picture at the other end. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button onClick={() => void save()} loading={saving} disabled={!file}>
          {t.save}
        </Button>
        {photo && (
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
  const [failed, setFailed] = useState(false);
  const bodies = { female: t.removeBodyHer, male: t.removeBodyHim } as const;

  async function remove() {
    onBusy(true);
    setFailed(false);
    const result = await photos.remove(child.id);
    onBusy(false);
    // Not found: already removed, on another device.
    if (result.ok || result.error.kind === "not-found") return onRemoved();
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
