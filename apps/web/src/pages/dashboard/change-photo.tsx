import { AlertBanner, Button } from "@tibyan/ui";
import { useId, useState } from "react";
import { type ChildDetails } from "@/features/children/children-api";
import { ChildPhotoField } from "@/features/dashboard/child-photo-field";
import { useI18n } from "@/i18n/locale-data";
import { useDashboard } from "./dashboard-context";
import { DashboardDialog } from "./dashboard-dialog";

type ChangePhotoProps = { child: ChildDetails; open: boolean; onClose: () => void };

/**
 * Child Profile · Change photo (Figma "Parent Dashboard", section 7): the photo upload, then Save
 * photo and Cancel. The ready-made avatars come with their API.
 */
export function ChangePhoto({ child, open, onClose }: ChangePhotoProps) {
  const titleId = useId();
  const [saving, setSaving] = useState(false);
  return (
    <DashboardDialog
      open={open}
      labelledBy={titleId}
      width="sm:max-w-[520px]"
      onEscape={saving ? undefined : onClose}
    >
      <PhotoForm
        child={child}
        titleId={titleId}
        saving={saving}
        onSaving={setSaving}
        onClose={onClose}
      />
    </DashboardDialog>
  );
}

type PhotoFormProps = {
  child: ChildDetails;
  titleId: string;
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onClose: () => void;
};

/** In its own component, so it starts empty every time the dialog opens. */
function PhotoForm({ child, titleId, saving, onSaving, onClose }: PhotoFormProps) {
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
      <ChildPhotoField text={t} photo={photo} onChoose={setFile} />
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => void save()} loading={saving} disabled={!file}>
          {t.save}
        </Button>
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          {dict.dashboard.profile.cancel}
        </Button>
      </div>
    </>
  );
}
