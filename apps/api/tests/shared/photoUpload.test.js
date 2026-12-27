import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import photoUpload from "../../src/shared/middleware/photoUpload.js";
import { CHILD_PHOTO_MAX_UPLOAD_BYTES } from "../../src/shared/constants.js";

describe("photo upload", () => {
  let server;

  before(async () => {
    const app = express();
    app.put("/", photoUpload, (req, res) => res.json({ size: req.file.size }));
    // Express needs all four parameters to treat this as an error handler
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    app.use((error, req, res, _next) => res.status(error.statusCode).json({}));
    server = app.listen(0);
    await once(server, "listening");
  });
  after(() => {
    server.closeAllConnections();
    server.close();
  });

  // Sends one file of the given size under each field name
  const send = (fields, size = 10) => {
    const form = new FormData();
    for (const field of fields) form.append(field, new Blob([Buffer.alloc(size)]), "a.jpg");
    return fetch(`http://127.0.0.1:${server.address().port}/`, { method: "PUT", body: form });
  };

  it("puts the file in req.file", async () => {
    const res = await send(["photo"]);

    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { size: 10 });
  });

  it("refuses a missing file, a wrong name or two files", async () => {
    for (const fields of [[], ["image"], ["photo", "photo"]]) {
      assert.equal((await send(fields)).status, 400, fields.join());
    }
  });

  it("refuses a file that is too large", async () => {
    const res = await send(["photo"], CHILD_PHOTO_MAX_UPLOAD_BYTES + 1);

    assert.equal(res.status, 413);
  });
});
