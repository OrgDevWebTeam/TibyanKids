import {
  sendTeacherReport,
  TEACHER_DESCRIPTION_MAX,
  TEACHER_PROBLEM_TYPES,
} from "@/shared/utils/report-form";
import { useI18n } from "@/shared/i18n/locale-data";
import { ReportPage } from "@/shared/components/report-form-page";

// The teacher's Report: harassment, a rude parent, a technical problem or anything else. It goes to
// the Platform Admin's Reports page only, and the answer comes in Notifications.

/** Where a teacher reports a problem. */
export function Component() {
  const { dict } = useI18n();
  const { urgent, ...words } = dict.teacher.report;
  return (
    <ReportPage
      words={{ ...dict.report, ...words }}
      types={TEACHER_PROBLEM_TYPES}
      send={sendTeacherReport}
      home="teacher/dashboard"
      descriptionMax={TEACHER_DESCRIPTION_MAX}
      noteFor={(type) => (type === "harassment" || type === "child_safety" ? urgent : undefined)}
    />
  );
}
