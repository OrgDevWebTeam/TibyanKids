import { describe, expect, it } from "vitest";
import { googleProofProblem } from "./family-account";

describe("googleProofProblem", () => {
  it("names a refused confirmation, and nothing else", () => {
    const refused = (code?: string) => googleProofProblem({ kind: "forbidden", status: 403, code });
    expect(refused("google_mismatch")).toBe("mismatch");
    expect(refused("google_expired")).toBe("expired");
    expect(refused()).toBeUndefined();
  });
});
