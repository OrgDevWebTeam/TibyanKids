import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "@/shared/api/client";
import { savePet, syncPet } from "./pet-api";
import { choosePet, chosenPet } from "@/features/child/utils/pet-choice";

vi.mock("@/shared/api/client", () => ({ apiRequest: vi.fn() }));

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  vi.mocked(apiRequest).mockReset();
  vi.mocked(apiRequest).mockResolvedValue({ ok: true, data: { pet: "cat" } });
});

describe("the child's pet", () => {
  it("comes from the API on a new device", () => {
    expect(syncPet("t", "c1", "bird")).toBe("bird");
    expect(chosenPet("c1")).toBe("bird");
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it("goes to the API when only this device has it", () => {
    choosePet("c1", "cat");
    expect(syncPet("t", "c1", null)).toBe("cat");
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/children/c1/pet", {
      method: "PUT",
      token: "t",
      body: { pet: "cat" },
    });
  });

  it("is this device's when the API did not answer, and is asked for when nobody has it", () => {
    choosePet("c1", "cat");
    expect(syncPet("t", "c1", undefined)).toBe("cat");
    expect(syncPet("t", "c2", null)).toBeUndefined();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it("is kept here only once the API saved it", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ ok: false, error: { kind: "network" } });
    await savePet("t", "c1", "dog");
    expect(chosenPet("c1")).toBeUndefined();
  });
});
