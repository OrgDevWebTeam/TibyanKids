import { useRef, useState } from "react";
import { useLoaderData } from "react-router";
import { LoadFailed } from "@/shared/components/load-failed";
import { PageTitle } from "@/shared/components/page-title";
import { SuccessToast } from "@/shared/components/teacher-frame";
import {
  byRecent,
  checkDetails,
  hasChanges,
  isClean,
  toYears,
} from "@/features/teacher/utils/profile-edit";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import {
  type ProfileFields,
  type TeacherProfile,
  editableFields,
  getMyProfile,
  saveMyProfile,
} from "@/shared/api/teacher-profile";
import { getSession } from "@/shared/session/session-store";
import {
  FIELD_IDS,
  type Draft,
  toDraft,
  type OpenForm,
} from "@/features/teacher/components/profile/profile-parts";
import { ViewProfile } from "@/features/teacher/components/profile/view-profile";
import { EditProfile } from "@/features/teacher/components/profile/edit-profile";

// The teacher's own profile (FE-08, Figma "tibyan v2", 1 · Profile: View, Edit, Add experience,
// Edit qualification, Empty sections, Saved). View shows what parents read before booking; Edit
// changes the details and the two lists in place, and Save changes sends the whole profile
// (PUT /teacher/profile, Mousa's contract v1.2).

type Data = { profile: ApiResult<TeacherProfile> };

/** Reads the teacher's profile. */
export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  return { profile: await getMyProfile(session.token) };
}

/** The teacher's profile. */
export function Component() {
  const data = useLoaderData<Data>();
  if (!data.profile.ok) return <LoadFailed />;
  return <ProfileScreen initial={data.profile.data} />;
}

/** The profile, to read or to change. */
function ProfileScreen({ initial }: { initial: TeacherProfile }) {
  const { dict } = useI18n();
  const t = dict.teacher.profile;
  const [profile, setProfile] = useState(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tried, setTried] = useState(false);
  const [open, setOpen] = useState<OpenForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<"failed" | "finish-item" | null>(null);
  const [toast, setToast] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  function startEditing(form: OpenForm | null = null) {
    setDraft(toDraft(profile));
    setTried(false);
    setOpen(form);
    setProblem(null);
    setToast(false);
  }

  function stopEditing() {
    setDraft(null);
    setOpen(null);
    setProblem(null);
  }

  async function save() {
    if (!draft) return;
    if (open) {
      setProblem("finish-item");
      return;
    }
    setTried(true);
    const found = checkDetails(draft.name, draft.years, draft.ageBands);
    if (!isClean(found)) {
      setProblem(null);
      const first = found.name ? "name" : found.yearsOfExperience ? "years" : "ages";
      document.getElementById(FIELD_IDS[first])?.focus();
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSaving(true);
    setProblem(null);
    const { years, ...rest } = draft;
    const fields: ProfileFields = {
      ...rest,
      name: rest.name.trim(),
      city: rest.city.trim(),
      background: rest.background.trim(),
      teaches: { quran: rest.teaches.quran.trim(), arabic: rest.teaches.arabic.trim() },
      yearsOfExperience: toYears(years),
      experiences: byRecent(draft.experiences),
    };
    const result = hasChanges(editableFields(profile), fields)
      ? await saveMyProfile(session.token, fields)
      : ({ ok: true, data: profile } as const);
    setSaving(false);
    if (!result.ok) {
      setProblem("failed");
      return;
    }
    setProfile(result.data);
    stopEditing();
    setToast(true);
    headingRef.current?.focus();
  }

  return (
    <>
      <PageTitle title={draft ? t.editTitle : t.title} />
      {toast && (
        <SuccessToast
          title={t.savedTitle}
          body={t.savedBody}
          closeLabel={t.close}
          onClose={() => setToast(false)}
        />
      )}
      {draft ? (
        <EditProfile
          draft={draft}
          detailsProblems={tried ? checkDetails(draft.name, draft.years, draft.ageBands) : {}}
          onDraft={setDraft}
          open={open}
          onOpen={(form) => {
            setOpen(form);
            setProblem(null);
          }}
          saving={saving}
          problem={problem}
          onCancel={stopEditing}
          onSave={save}
        />
      ) : (
        <ViewProfile profile={profile} onEdit={startEditing} headingRef={headingRef} />
      )}
    </>
  );
}
