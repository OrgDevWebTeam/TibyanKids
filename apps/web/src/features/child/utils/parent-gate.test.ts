import { describe, expect, it } from "vitest";
import { afterWrong, gateAt, GATE_LOCK_MS, lockTime, type GateState } from "./parent-gate";

const NOW = 1_000_000;

describe("parent gate", () => {
  it("locks for a minute on the fifth wrong password", () => {
    let state: GateState = { wrong: 0, lockedUntil: 0 };
    for (let tries = 1; tries <= 4; tries += 1) {
      state = afterWrong(state, NOW);
      expect(state).toEqual({ wrong: tries, lockedUntil: 0 });
    }
    expect(afterWrong(state, NOW).lockedUntil).toBe(NOW + GATE_LOCK_MS);
  });

  it("starts the tries again once the lock is over", () => {
    const locked = { wrong: 5, lockedUntil: NOW + GATE_LOCK_MS };
    expect(gateAt(locked, NOW + GATE_LOCK_MS - 1)).toEqual(locked);
    expect(gateAt(locked, NOW + GATE_LOCK_MS)).toEqual({ wrong: 0, lockedUntil: 0 });
    expect(afterWrong(locked, NOW + GATE_LOCK_MS)).toEqual({ wrong: 1, lockedUntil: 0 });
  });

  it("writes the time left as minutes and seconds", () => {
    expect(lockTime(60_000)).toBe("1:00");
    expect(lockTime(58_200)).toBe("0:59");
    expect(lockTime(4_000)).toBe("0:04");
    expect(lockTime(-5)).toBe("0:00");
  });
});
