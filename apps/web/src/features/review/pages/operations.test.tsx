import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import en from "@/shared/i18n/dictionaries/en.json";
import { topOf } from "@/features/review/components/statistics-types";
import { Select } from "@/features/review/components/controls";
vi.mock("@/shared/i18n/locale-data", () => ({ useI18n: () => ({ locale: "en", dict: en }) }));
vi.mock("./review-layout", () => ({ useReview: () => ({}) }));
const outcomes = {
  independent: { count: 1, percent: 25 },
  reminder: { count: 1, percent: 25 },
  not_observed: { count: 2, percent: 50 },
};
it("finds the answer most parents chose, and none without answers", () => {
  expect(topOf(outcomes, 4)).toBe("not_observed");
  expect(topOf({ ...outcomes, independent: { count: 3, percent: 60 } }, 6)).toBe("independent");
  expect(topOf(outcomes, 0)).toBeNull();
});
it("labels publication filters, with the first option's own words", () => {
  const html = renderToStaticMarkup(
    <Select
      title={en.reviewAdmin.state}
      value="ready"
      options={["ready", "published", "declined"]}
      change={() => undefined}
      allLabel={en.reviewAdmin.allStatuses}
    />,
  );
  expect(html).toContain(en.reviewAdmin.allStatuses);
  expect(html).toContain(en.reviewAdmin.declined);
  expect(html).not.toContain(en.reviewAdmin.publishNow);
});
