import { describe, expect, it } from "vitest";
import { uploadError, videoSize } from "./recording-api";

describe("session recordings", () => {
  it("names why an upload failed", () => {
    expect(uploadError(413)).toBe("too-large");
    expect(uploadError(400)).toBe("not-video");
    expect(uploadError(503)).toBe("not-set-up");
    expect(uploadError(404)).toBe("gone");
    expect(uploadError(409)).toBe("gone");
    expect(uploadError(500)).toBe("failed");
  });

  it("gives a video's size in MB or GB", () => {
    expect(videoSize("en", 350 * 1024 * 1024)).toBe("350 MB");
    expect(videoSize("en", 1.5 * 1024 ** 3)).toBe("1.5 GB");
    expect(videoSize("en", 10)).toBe("1 MB");
  });
});
