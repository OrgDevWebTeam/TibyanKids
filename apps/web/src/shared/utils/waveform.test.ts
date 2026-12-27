import { describe, expect, it } from "vitest";
import { clock, peaksOf } from "./waveform";

describe("clock", () => {
  it("writes minutes and seconds, and dashes for a length nobody knows yet", () => {
    expect([clock(0), clock(42.9), clock(125)]).toEqual(["0:00", "0:42", "2:05"]);
    expect([clock(Number.NaN), clock(Infinity), clock(-1)]).toEqual(["--:--", "--:--", "--:--"]);
  });
});

describe("peaksOf", () => {
  it("gives the loudest sample of each part, against the loudest of all", () => {
    expect(peaksOf(new Float32Array([0.1, -0.25, 0.5, 0]), 2)).toEqual([0.5, 1]);
  });
  it("is flat for silence", () => {
    expect(peaksOf(new Float32Array(4), 2)).toEqual([0, 0]);
  });
});
