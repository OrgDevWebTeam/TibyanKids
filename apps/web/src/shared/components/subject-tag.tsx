import { useI18n } from "@/shared/i18n/locale-data";
import { type Subject } from "@/shared/api/teacher-profile";

// A subject's tag, in its domain's colours.
const SUBJECT_TAG: Record<Subject, string> = {
  quran:
    "bg-[#d4f7e6] text-[#0f7a52] in-data-[theme=dark]:bg-[#0a5238] in-data-[theme=dark]:text-[#96eabe]",
  arabic:
    "bg-[#fff4de] text-[#e5a300] in-data-[theme=dark]:bg-[#604607] in-data-[theme=dark]:text-[#ffdd99]",
};

/** The subject of a session. */
export function SubjectTag({ subject }: { subject: Subject }) {
  const { dict } = useI18n();
  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-sm leading-5 font-bold ${SUBJECT_TAG[subject]}`}
    >
      {dict.sessions.subjects[subject]}
    </span>
  );
}
