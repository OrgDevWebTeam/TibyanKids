import { describe, expect, it } from "vitest";
import {
  ayahWord,
  confidenceOf,
  focusAreas,
  inJuzAmma,
  lastAyahOf,
  levelNumber,
} from "./review-format";
import { toReportResult } from "@/features/teacher/api/teacher-api";
import { toNoteDetail } from "@/features/teacher/api/notes-api";

// The recitation review's helpers (Figma "Teacher dashboard", 11 · Recitation review).

describe("confidenceOf", () => {
  it("takes the least sure finding, as Low, Medium or High", () => {
    expect(confidenceOf([{ confidence: 0.9 }, { confidence: 0.61 }])).toEqual({
      level: "low",
      percent: 61,
    });
    expect(confidenceOf([{ confidence: 0.8 }])).toEqual({ level: "medium", percent: 80 });
    expect(confidenceOf([{ confidence: 0.93 }])).toEqual({ level: "high", percent: 93 });
    expect(confidenceOf([])).toBeUndefined();
  });
});

describe("ayahWord", () => {
  it("finds the flagged word, counting from 1", () => {
    expect(ayahWord("لَمْ يَلِدْ وَلَمْ يُولَدْ", 4)).toBe("يُولَدْ");
    expect(ayahWord("لَمْ يَلِدْ", 5)).toBeUndefined();
    expect(ayahWord(undefined, 1)).toBeUndefined();
  });
});

describe("the learning context", () => {
  it("names the level and Juz’ Amma as the design does", () => {
    expect(levelNumber("intermediate")).toBe(2);
    expect(inJuzAmma(112)).toBe(true);
    expect(inJuzAmma(2)).toBe(false);
  });

  it("turns repeated mistakes into focus areas, each once", () => {
    expect(
      focusAreas(["ERR_TAJ_MADD_SHORT", "ERR_TAJ_QALQALA_OMIT", "ERR_PRON_MADD_ASLI_SHORT"]),
    ).toEqual(["madd", "qalqalah"]);
    expect(focusAreas(["ERR_TECH_MODELS_DISAGREE"])).toEqual([]);
  });

  it("knows the surah's last ayah from the ayat served", () => {
    const ayat = [
      { surah: 112, ayah: 1 },
      { surah: 112, ayah: 4 },
      { surah: 113, ayah: 5 },
    ];
    expect(lastAyahOf(ayat, 112)).toBe(4);
    expect(lastAyahOf(ayat, 1)).toBeUndefined();
  });
});

describe("toNoteDetail", () => {
  it("keeps the AI's codes and numbers, and counts each earlier try's flags", () => {
    const note = toNoteDetail({
      id: "n1",
      childId: "c1",
      source: "uncertain_ayah",
      surah: 112,
      ayah: 3,
      attemptId: "a1",
      status: "open",
      decision: null,
      decisions: ["correct", "needs_practice", "poor_audio"],
      decidedAt: null,
      createdAt: "2026-12-16T09:00:00.000Z",
      aiDecision: "uncertain",
      aiChecked: true,
      level: "intermediate",
      findings: [{ wordIndex: 4, code: "ERR_TAJ_MADD_SHORT", confidence: 0.61 }],
      earlierAttempts: [{ at: "2026-12-13T09:00:00.000Z", decision: "error", findings: [{}, {}] }],
      comment: null,
    });
    expect(note.findings).toEqual([{ wordIndex: 4, code: "ERR_TAJ_MADD_SHORT", confidence: 0.61 }]);
    expect(note.earlierAttempts).toEqual([
      { at: "2026-12-13T09:00:00.000Z", decision: "error", flags: 2 },
    ]);
    expect(note.level).toBe("intermediate");
    expect(note.comment).toBeNull();
  });
});

describe("toReportResult", () => {
  it("tells a sent report from one already open and a failure", () => {
    expect(toReportResult({ ok: true, data: {} })).toBe("sent");
    expect(toReportResult({ ok: false, error: { kind: "http", status: 409 } as never })).toBe(
      "already-reported",
    );
    expect(toReportResult({ ok: false, error: { kind: "http", status: 500 } as never })).toBe(
      "failed",
    );
  });
});
