import { PROBLEM_TYPES, REPORT_LIMITS, sendReport } from "@/shared/utils/report-form";
import { useI18n } from "@/shared/i18n/locale-data";
import { ReportPage } from "@/shared/components/report-form-page";

// The parent's Report (Figma "Parent Dashboard", section 9).

/** Where a parent reports a problem. */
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
