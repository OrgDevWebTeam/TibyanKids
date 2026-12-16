import { renderToStaticMarkup } from "react-dom/server";
import { it, expect, vi } from "vitest";
import en from "@/i18n/dictionaries/en.json";
import { QuestionPreview } from "./review-detail";
import { availableActions } from "./reports";
import { Records } from "./moderation-list";
vi.mock("@/i18n/locale-data", () => ({ useI18n: () => ({ locale: "en", dict: en }) }));
vi.mock("./review-layout", () => ({ useReview: () => ({}) }));
it("prevents invalid moderation controls", () => {
  const item = {
    id: "a",
    contentId: "b",
    createdAt: "",
    reporterRole: "teacher" as const,
    contentStatus: "published",
    status: "open" as const,
  };
  expect(availableActions(item)).toEqual(["unpublish", "forward", "dismiss"]);
  expect(availableActions({ ...item, contentStatus: "archived" })).toEqual(["forward", "dismiss"]);
  expect(availableActions({ ...item, status: "in_review" })).toEqual(["dismiss"]);
  expect(availableActions({ ...item, status: "dismissed" })).toEqual([]);
});
it("only marks an authored answer", () => {
  const q = { prompt: "Question", choices: [{ code: "one", label: { en: "Option", ar: "نعم" } }] };
  expect(renderToStaticMarkup(<QuestionPreview q={q} />)).not.toContain(en.reviewAdmin.correct);
  expect(renderToStaticMarkup(<QuestionPreview q={{ ...q, answer: "one" }} />)).toContain(
    en.reviewAdmin.correct,
  );
});
it("distinguishes empty lists from no filter matches", () => {
  for (const active of [true, false]) {
    const html = renderToStaticMarkup(
      <Records
        data={{ page: 1, total: 0, pages: 0 }}
        change={() => undefined}
        active={active}
        empty={en.reviewAdmin.queueEmpty}
      >
        {null}
      </Records>,
    );
    expect(html).toContain(active ? en.reviewAdmin.emptyResults : en.reviewAdmin.queueEmpty);
  }
});
