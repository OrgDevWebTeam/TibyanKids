import { describe, expect, it, vi } from "vitest";
import { deviceTimeZone, oncePerZone } from "./time-zone";

describe("deviceTimeZone", () => {
  it("takes a place, and nothing that names none", () => {
    expect(deviceTimeZone("America/New_York")).toBe("America/New_York");
    expect(["UTC", "Etc/GMT+5", ""].map((zone) => deviceTimeZone(zone))).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe("oncePerZone", () => {
  it("saves once for each login and zone, and tries again after a failure", async () => {
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");
    const at = (timeZone: string) =>
      zone.mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);
    const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const sync = oncePerZone(save);
    at("Asia/Amman");
    await sync("a");
    await sync("a");
    await sync("a");
    expect(save).toHaveBeenCalledTimes(2);
    at("America/New_York");
    await sync("a");
    await sync("b");
    expect(save.mock.calls.slice(2)).toEqual([
      ["a", "America/New_York"],
      ["b", "America/New_York"],
    ]);
    zone.mockRestore();
  });
});
