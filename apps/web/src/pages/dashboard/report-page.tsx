import { PROBLEM_TYPES, REPORT_LIMITS, sendReport } from "@/features/report/report-form";
import { useI18n } from "@/i18n/locale-data";
import { ReportPage } from "@/pages/report-form-page";

// The parent's Report (Figma "Parent Dashboard", section 9).

export function Component() {
  const { dict } = useI18n();
  return (
    <ReportPage
      words={dict.report}
      types={PROBLEM_TYPES}
      send={sendReport}
      home="dashboard"
      descriptionMax={REPORT_LIMITS.description}
    />
  );
}
