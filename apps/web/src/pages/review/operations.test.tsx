import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import en from "@/i18n/dictionaries/en.json";
import { Results } from "./statistics";
import { Select } from "./controls";
vi.mock("@/i18n/locale-data", () => ({ useI18n: () => ({ locale: "en", dict: en }) }));
vi.mock("./review-layout", () => ({ useReview: () => ({}) }));
const mission = {
  id: "task",
  title: "Mission",
  domain: "faith" as const,
  level: "beginner",
  codes: [],
  total: 4,
  outcomes: {
    independent: { count: 2, percent: 50 },
    reminder: { count: 1, percent: 25 },
    not_observed: { count: 1, percent: 25 },
  },
};
it("renders observation counts, outcome labels and both distributions", () => {
  const html = renderToStaticMarkup(<Results item={mission} charts />);
  expect(html).toContain("conic-gradient");
  expect(html).toContain("height:50%");
  expect(html).toContain(en.reviewAdmin.not_observed);
  expect(html).toContain("25%");
});
it("shows no chart without observations", () => {
  const html = renderToStaticMarkup(<Results item={{ ...mission, total: 0 }} charts />);
  expect(html).toContain(en.reviewAdmin.noAnswers);
  expect(html).not.toContain("conic-gradient");
});
it("labels publication filters separately from actions", () => {
  const html = renderToStaticMarkup(
    <Select
      title={en.reviewAdmin.state}
      value="ready"
      options={["blocked", "ready", "published"]}
      change={() => undefined}
    />,
  );
  expect(html).toContain(en.reviewAdmin.blocked);
  expect(html).toContain(en.reviewAdmin.published);
  expect(html).not.toContain(en.reviewAdmin.publishNow);
});
