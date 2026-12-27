import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_REPORT,
  missingFields,
  sendReport,
  sendTeacherReport,
  toNewReport,
} from "./report-form";

afterEach(() => vi.unstubAllGlobals());

describe("missingFields", () => {
  it("asks for the type, subject and description", () => {
    expect(missingFields(EMPTY_REPORT)).toEqual(["type", "subject", "description"]);
  });

  it("asks what the problem is only for Other", () => {
    const values = { problem: " ", subject: "Sound", description: "No sound" };
    expect(missingFields({ ...values, type: "other" })).toEqual(["problem"]);
    expect(missingFields({ ...values, type: "technical" })).toEqual([]);
  });
});

describe("toNewReport", () => {
  it("trims the text and drops the problem of another type", () => {
    const values = { problem: " Colours ", subject: " Sound ", description: " No sound " };
    expect(toNewReport({ ...values, type: "content" })).toEqual({
      type: "content",
      subject: "Sound",
      description: "No sound",
    });
    expect(toNewReport({ ...values, type: "other" }).problem).toBe("Colours");
  });
});

describe("sendReport", () => {
  it("posts the report and returns its reference", async () => {
    const answer = { report: { id: "r1", reference: "R-0001" } };
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(Response.json(answer, { status: 201 })),
    );
    vi.stubGlobal("fetch", fetch);
    const report = { type: "technical", subject: "Sound", description: "No sound" } as const;
    expect(await sendReport("token", report)).toEqual({ ok: true, data: answer.report });
    const [path, options] = fetch.mock.calls[0]!;
    expect(path).toBe("/api/v1/reports");
    expect(options).toMatchObject({ method: "POST", body: JSON.stringify(report) });
    await sendTeacherReport("token", { ...report, type: "harassment" });
    expect(fetch.mock.calls[1]![0]).toBe("/api/v1/teacher/reports");
  });
});
