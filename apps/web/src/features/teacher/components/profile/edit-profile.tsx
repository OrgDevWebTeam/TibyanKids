import { AlertBanner, Button } from "@tibyan/ui";
import { useId } from "react";
import { countryOptions } from "@/shared/utils/countries";
import { TeacherPageHeader } from "@/shared/components/teacher-frame";
import type { DetailsProblems } from "@/features/teacher/utils/profile-edit";
import { useI18n } from "@/shared/i18n/locale-data";
import type { Draft, OpenForm } from "./profile-parts";
import { DetailsForm } from "./edit-details";
import { ExperienceList, QualificationList } from "./edit-lists";

/* ---------------------------------------------------------------------------------------------- */
/* Edit                                                                                            */
/* ---------------------------------------------------------------------------------------------- */

/** The teacher's profile, open to change. */
export function EditProfile({
  draft,
  detailsProblems,
  onDraft,
  open,
  onOpen,
  saving,
  problem,
  onCancel,
  onSave,
}: {
  draft: Draft;
  detailsProblems: DetailsProblems;
  onDraft: (draft: Draft) => void;
  open: OpenForm | null;
  onOpen: (form: OpenForm | null) => void;
  saving: boolean;
  problem: "failed" | "finish-item" | null;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.profile;
  const id = useId();
  const nationalities = [{ value: "", label: t.notSet }, ...countryOptions(locale)];

  const experienceForm = open?.kind === "experience" ? open : null;
  const qualificationForm = open?.kind === "qualification" ? open : null;

  return (
    <>
      <TeacherPageHeader title={t.editTitle} subtitle={t.editSubtitle}>
        <div className="flex flex-wrap gap-4">
          <Button variant="ghost" onClick={onCancel} disabled={saving}>
            {t.cancel}
          </Button>
          <Button onClick={onSave} loading={saving}>
            {t.saveChanges}
          </Button>
        </div>
      </TeacherPageHeader>

      {problem && (
        <AlertBanner tone="danger">
          {problem === "failed" ? t.saveFailed : t.finishItem}
        </AlertBanner>
      )}

      {/* Profile details: the H5 title, a subtle line, then the rows, 16px apart. */}
      <DetailsForm
        id={id}
        draft={draft}
        detailsProblems={detailsProblems}
        onDraft={onDraft}
        nationalities={nationalities}
      />

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <ExperienceList
          experienceForm={experienceForm}
          draft={draft}
          open={open}
          onOpen={onOpen}
          onDraft={onDraft}
        />

        <QualificationList
          qualificationForm={qualificationForm}
          draft={draft}
          open={open}
          onOpen={onOpen}
          onDraft={onDraft}
        />
      </div>
    </>
  );
}
