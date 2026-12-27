import { describe, expect, it } from "vitest";
import { type ApiError } from "@/shared/api/client";
import { toJoinResult } from "./lesson-api";

const failure = (error: ApiError) => ({ ok: false as const, error });

describe("toJoinResult", () => {
  it("opens a Google Meet link", () => {
    const url = "https://meet.google.com/abc-defg-hij";
    expect(toJoinResult({ ok: true, data: { room: { url } } })).toEqual({ status: "open", url });
  });

  it("refuses a link that is not a Google Meet one", () => {
    const url = "https://example.test/abc-defg-hij";
    expect(toJoinResult({ ok: true, data: { room: { url } } })).toEqual({ status: "failed" });
  });

  it("tells a closed room and a missing link apart from a failure", () => {
    const closed = failure({ kind: "conflict", status: 409, code: "room_closed" });
    const noLink = failure({ kind: "conflict", status: 409, code: "no_link" });
    expect(toJoinResult(closed)).toEqual({ status: "closed" });
    expect(toJoinResult(noLink)).toEqual({ status: "no_link" });
    expect(toJoinResult(failure({ kind: "network" }))).toEqual({ status: "failed" });
  });
});
