import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ar from "@/shared/i18n/dictionaries/ar.json";
import en from "@/shared/i18n/dictionaries/en.json";
import { canAddNote, type FamilyMission } from "@/shared/api/missions-api";
import { TaskCard } from "./task-card";

const t = en.familyTasks;
const base: FamilyMission = {
  id: "a1",
  status: "pending",
  title: "Set the table together",
  description: "Let them choose where each plate goes.",
  estimatedMinutes: 10,
  assignedAt: "2026-11-25T08:00:00.000Z",
};
const render = (mission: FamilyMission) =>
  renderToStaticMarkup(
    <TaskCard t={t} locale="en" mission={mission} onObserve={() => Promise.resolve(true)} />,
  );

describe("TaskCard", () => {
  it("asks how an open task went, with the three answers the API accepts", () => {
    const markup = render(base);
    expect(markup).toContain(t.howDidItGo);
    for (const value of ["independent", "reminder", "not_observed"]) {
      expect(markup).toContain(`value="${value}"`);
    }
    expect(markup).toContain(t.confirm);
    // No time chip: the design shows the title and the status only (Osama, 14/12).
    expect(markup).not.toContain("10 min");
    expect(markup).toContain(t.status.pending);
  });

  it("shows a done task's answer and note, without a confirm button", () => {
    const markup = render({
      ...base,
      status: "completed",
      observation: { status: "reminder", note: "She remembered the spoons." },
    });
    expect(markup).toMatch(/checked=""[^>]*value="reminder"|value="reminder"[^>]*checked=""/);
    expect(markup).toContain("She remembered the spoons.");
    expect(markup).not.toContain(t.confirm);
  });

  it("shows a note added after the answer with the first one", () => {
    const markup = render({
      ...base,
      status: "completed",
      observation: { status: "reminder", note: "First." },
      additionalNote: "Second.",
    });
    expect(markup).toContain("First.");
    expect(markup).toContain("Second.");
  });

  it("says what the child should do, in the app's language, and whose task it is", () => {
    const markup = renderToStaticMarkup(
      <TaskCard
        t={ar.familyTasks}
        locale="ar"
        childName="Layla"
        mission={{ ...base, arabicTitle: "رتبا الطاولة", text: { en: "Set it.", ar: "رتبها." } }}
        onObserve={() => Promise.resolve(true)}
      />,
    );
    expect(markup).toContain("رتبا الطاولة");
    expect(markup).toContain("رتبها.");
    expect(markup).toContain("Layla");
  });

  it("lets nobody confirm a task that its lesson completes", () => {
    const link = { planet: "faith", contentId: "c1", title: { en: "Wudu", ar: null } } as const;
    const open = render({ ...base, link });
    expect(open).toContain("when your child finishes “Wudu”");
    expect(open).not.toContain(t.howDidItGo);
    expect(open).not.toContain(t.confirm);
    const done = render({ ...base, status: "completed", link });
    expect(done).toContain("Your child finished “Wudu”.");
  });

  it("shows a suggestion for the parent with only one button", () => {
    const card = (mission: FamilyMission) =>
      renderToStaticMarkup(
        <TaskCard
          t={t}
          locale="en"
          mission={mission}
          onObserve={() => Promise.resolve(true)}
          onFinish={() => Promise.resolve(true)}
        />,
      );
    const suggestion = {
      ...base,
      forParent: true,
      text: { en: "Ask why Asia gave it back.", ar: null },
    };
    const open = card(suggestion);
    expect(open).toContain(t.suggestion.label);
    expect(open).toContain("Ask why Asia gave it back.");
    expect(open).toContain(t.suggestion.done);
    expect(open).not.toContain(t.howDidItGo);
    expect(open).not.toContain(t.confirm);
    const done = card({ ...suggestion, status: "completed" });
    expect(done).toContain(t.status.completed);
    expect(done).not.toContain(t.suggestion.done);
  });

  it("tells the parent about the story under its task", () => {
    const html = render({
      ...base,
      story: {
        title: { en: "The lost lantern", ar: null },
        notes: [{ en: "Asia gives back what is not hers.", ar: null }],
      },
    });
    expect(html).toContain("The lost lantern");
    expect(html).toContain("Asia gives back what is not hers.");
  });

  it("says when a task ended without an answer", () => {
    expect(render({ ...base, status: "expired" })).toContain(t.endedBody);
  });
});

describe("canAddNote", () => {
  const done: FamilyMission = {
    ...base,
    status: "completed",
    completedAt: "2026-11-25T08:00:00.000Z",
    observation: { status: "independent" },
  };
  const at = (time: string) => new Date(time);

  it("takes one note in the 24 hours after the answer", () => {
    expect(canAddNote(done, at("2026-11-26T07:59:59.000Z"))).toBe(true);
    expect(canAddNote(done, at("2026-11-26T08:00:00.000Z"))).toBe(false);
  });

  it("takes none on an open task or one that already has it", () => {
    const now = at("2026-11-25T09:00:00.000Z");
    expect(canAddNote(base, now)).toBe(false);
    expect(canAddNote({ ...done, additionalNote: "x" }, now)).toBe(false);
  });
});
