import {
  type ExperienceDraft,
  type QualificationDraft,
  byRecent,
  emptyExperience,
  emptyQualification,
  experienceDraft,
  putItem,
  qualificationDraft,
  removeItem,
} from "@/features/teacher/utils/profile-edit";
import { Button } from "@tibyan/ui";
import {
  AwardIcon,
  BookOpenIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { isolate } from "@/shared/utils/session-format";
import { useI18n } from "@/shared/i18n/locale-data";
import { ExperienceForm, QualificationForm } from "@/features/teacher/components/profile-forms";
import {
  type Draft,
  type OpenForm,
  ListCard,
  Items,
  ExperienceItem,
  QualificationItem,
  EmptyList,
} from "./profile-parts";

type ExperienceListProps = {
  experienceForm: { kind: "experience"; index: number | null; draft: ExperienceDraft } | null;
  draft: Draft;
  open: OpenForm | null;
  onOpen: (form: OpenForm | null) => void;
  onDraft: (draft: Draft) => void;
};

/** The jobs, with a form for the one being edited. */
export function ExperienceList({
  experienceForm,
  draft,
  open,
  onOpen,
  onDraft,
}: ExperienceListProps) {
  const { dict } = useI18n();
  const t = dict.teacher.profile;
  return (
    <ListCard
      title={t.experience}
      className="xl:flex-1"
      action={
        !(experienceForm && experienceForm.index === null) &&
        draft.experiences.length > 0 && (
          <Button
            variant="secondary"
            disabled={open !== null}
            onClick={() => onOpen({ kind: "experience", index: null, draft: emptyExperience() })}
          >
            <PlusIcon />
            {t.addExperience}
          </Button>
        )
      }
    >
      {experienceForm && experienceForm.index === null && (
        <ExperienceForm
          title={t.addExperience}
          draft={experienceForm.draft}
          onChange={(next) => onOpen({ ...experienceForm, draft: next })}
          onCancel={() => onOpen(null)}
          onSave={(item) => {
            onDraft({
              ...draft,
              experiences: byRecent(putItem(draft.experiences, null, item)),
            });
            onOpen(null);
          }}
        />
      )}
      {draft.experiences.length === 0 && !experienceForm ? (
        <EmptyList
          icon={<BookOpenIcon />}
          title={t.emptyExperienceTitle}
          body={t.emptyExperienceBody}
          action={t.addExperience}
          onAction={() => onOpen({ kind: "experience", index: null, draft: emptyExperience() })}
        />
      ) : (
        <Items>
          {draft.experiences.map((item, index) =>
            experienceForm?.index === index ? (
              <li key={index} className="py-4">
                <ExperienceForm
                  title={t.editExperience}
                  draft={experienceForm.draft}
                  onChange={(next) => onOpen({ ...experienceForm, draft: next })}
                  onCancel={() => onOpen(null)}
                  onSave={(saved) => {
                    onDraft({
                      ...draft,
                      experiences: byRecent(putItem(draft.experiences, index, saved)),
                    });
                    onOpen(null);
                  }}
                />
              </li>
            ) : (
              <ExperienceItem
                key={index}
                item={item}
                actions={
                  <ItemActions
                    name={item.title}
                    editLabel={t.editEntry}
                    removeLabel={t.removeEntry}
                    disabled={open !== null}
                    onEdit={() =>
                      onOpen({ kind: "experience", index, draft: experienceDraft(item) })
                    }
                    onRemove={() =>
                      onDraft({ ...draft, experiences: removeItem(draft.experiences, index) })
                    }
                  />
                }
              />
            ),
          )}
        </Items>
      )}
    </ListCard>
  );
}

type QualificationListProps = {
  qualificationForm: {
    kind: "qualification";
    index: number | null;
    draft: QualificationDraft;
  } | null;
  draft: Draft;
  open: OpenForm | null;
  onOpen: (form: OpenForm | null) => void;
  onDraft: (draft: Draft) => void;
};

/** The qualifications, with a form for the one being edited. */
export function QualificationList({
  qualificationForm,
  draft,
  open,
  onOpen,
  onDraft,
}: QualificationListProps) {
  const { dict } = useI18n();
  const t = dict.teacher.profile;
  return (
    <ListCard
      title={t.qualifications}
      className="xl:w-[520px] xl:shrink-0"
      action={
        !(qualificationForm && qualificationForm.index === null) &&
        draft.qualifications.length > 0 && (
          <Button
            variant="secondary"
            disabled={open !== null}
            onClick={() =>
              onOpen({ kind: "qualification", index: null, draft: emptyQualification() })
            }
          >
            <PlusIcon />
            {t.addQualification}
          </Button>
        )
      }
    >
      {qualificationForm && qualificationForm.index === null && (
        <QualificationForm
          title={t.addQualification}
          draft={qualificationForm.draft}
          onChange={(next) => onOpen({ ...qualificationForm, draft: next })}
          onCancel={() => onOpen(null)}
          onSave={(item) => {
            onDraft({ ...draft, qualifications: putItem(draft.qualifications, null, item) });
            onOpen(null);
          }}
        />
      )}
      {draft.qualifications.length === 0 && !qualificationForm ? (
        <EmptyList
          icon={<AwardIcon />}
          title={t.emptyQualificationsTitle}
          body={t.emptyQualificationsBody}
          action={t.addQualification}
          onAction={() =>
            onOpen({ kind: "qualification", index: null, draft: emptyQualification() })
          }
        />
      ) : (
        <Items>
          {draft.qualifications.map((item, index) =>
            qualificationForm?.index === index ? (
              <li key={index} className="py-4">
                <QualificationForm
                  title={t.editQualification}
                  draft={qualificationForm.draft}
                  onChange={(next) => onOpen({ ...qualificationForm, draft: next })}
                  onCancel={() => onOpen(null)}
                  onSave={(saved) => {
                    onDraft({
                      ...draft,
                      qualifications: putItem(draft.qualifications, index, saved),
                    });
                    onOpen(null);
                  }}
                />
              </li>
            ) : (
              <QualificationItem
                key={index}
                item={item}
                actions={
                  <ItemActions
                    name={item.name}
                    editLabel={t.editQualificationLabel}
                    removeLabel={t.removeQualification}
                    disabled={open !== null}
                    onEdit={() =>
                      onOpen({ kind: "qualification", index, draft: qualificationDraft(item) })
                    }
                    onRemove={() =>
                      onDraft({
                        ...draft,
                        qualifications: removeItem(draft.qualifications, index),
                      })
                    }
                  />
                }
              />
            ),
          )}
        </Items>
      )}
    </ListCard>
  );
}

/** Edit and Remove: ghost icon buttons, 44px or more, 8px apart. */
function ItemActions({
  name,
  editLabel,
  removeLabel,
  disabled,
  onEdit,
  onRemove,
}: {
  name: string;
  editLabel: string;
  removeLabel: string;
  disabled: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const BUTTON = `grid size-11 place-items-center rounded-full sm:size-14 text-on-secondary hover:bg-background disabled:cursor-not-allowed disabled:text-ink-disabled ${FOCUS_RING}`;
  return (
    <>
      <button
        type="button"
        aria-label={`${editLabel}: ${isolate(name)}`}
        disabled={disabled}
        onClick={onEdit}
        className={BUTTON}
      >
        <PencilIcon className="size-6" />
      </button>
      <button
        type="button"
        aria-label={`${removeLabel}: ${isolate(name)}`}
        disabled={disabled}
        onClick={onRemove}
        className={BUTTON}
      >
        <TrashIcon className="size-6" />
      </button>
    </>
  );
}
