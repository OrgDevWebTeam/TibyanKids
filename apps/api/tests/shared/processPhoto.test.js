import { describe, it } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { processPhoto } from "../../src/shared/storage/processPhoto.js";

// Makes a plain red picture, so the tests need no image files
const picture = () =>
  sharp({ create: { width: 1200, height: 800, channels: 3, background: "red" } });

describe("processing a profile picture", () => {
  it("makes a 512 by 512 WebP", async () => {
    const result = await processPhoto(await picture().png().toBuffer());
    const info = await sharp(result).metadata();

    assert.deepEqual([info.format, info.width, info.height], ["webp", 512, 512]);
  });

  it("removes hidden information", async () => {
    const input = await picture()
      .jpeg()
      .withExif({ IFD0: { Copyright: "secret" } })
      .toBuffer();
    assert.ok((await sharp(input).metadata()).exif);

    const info = await sharp(await processPhoto(input)).metadata();

    assert.equal(info.exif, undefined);
  });

  it("refuses files that are not allowed pictures", async () => {
    const gif = await picture().gif().toBuffer();

    for (const input of [Buffer.from("not a picture"), Buffer.alloc(0), gif]) {
      await assert.rejects(processPhoto(input), { statusCode: 400 });
    }
  });
});
