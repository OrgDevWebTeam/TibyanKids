import { renderToStaticMarkup } from "react-dom/server";
import { it, expect, vi } from "vitest";
import en from "@/shared/i18n/dictionaries/en.json";
import { QuestionPreview } from "@/features/review/pages/review-detail";
import { availableActions } from "@/features/review/pages/reports";
import { Records } from "./moderation-list";
vi.mock("@/shared/i18n/locale-data", () => ({ useI18n: () => ({ locale: "en", dict: en }) }));
vi.mock("@/features/review/pages/review-layout", () => ({ useReview: () => ({}) }));
it("prevents invalid moderation controls", () => {
  const item = {
    id: "a",
    contentId: "b",
    createdAt: "",
    reporterRole: "teacher" as const,
    contentStatus: "published",
    status: "open" as const,
  };
  // Resolve, a note to the author, or dismiss; no "send to Content Admin" (Mohammad, 2026-12-26)
  expect(availableActions(item)).toEqual(["unpublish", "resolve", "note", "dismiss"]);
  expect(availableActions({ ...item, contentStatus: "archived" })).toEqual([
    "resolve",
    "note",
    "dismiss",
  ]);
  // After a note it stays open
  expect(availableActions({ ...item, status: "in_review" })).toEqual([
    "unpublish",
    "resolve",
    "note",
    "dismiss",
  ]);
  expect(availableActions({ ...item, status: "dismissed" })).toEqual([]);
  expect(availableActions({ ...item, status: "fixed" })).toEqual([]);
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
