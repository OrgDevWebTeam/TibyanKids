import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import {
  AUDIT_ACTIONS,
  AUDIT_CATALOG,
  ROUTINE_ACTIONS,
  actionsOf,
} from "../../src/shared/security/auditCatalog.js";

const SRC = new URL("../../src/", import.meta.url);

describe("the audit catalog", () => {
  it("is the same in the web app", async () => {
    const web = await import("../../../web/src/features/admin/utils/audit-catalog.ts");
    assert.deepEqual(web.AUDIT_CATALOG, AUDIT_CATALOG);
  });

  it("has every action once", () => {
    assert.equal(
      new Set(AUDIT_ACTIONS).size,
      Object.values(AUDIT_CATALOG).flatMap((area) => Object.values(area).flat()).length,
    );
    for (const action of ROUTINE_ACTIONS) assert.ok(actionsOf({ risk: "low" }).includes(action));
  });

  it("knows every action that a route records", async () => {
    const names = (await readdir(SRC, { recursive: true })).filter((name) =>
      name.endsWith("Routes.js"),
    );
    const files = await Promise.all(
      names.map((name) => readFile(new URL(name.replaceAll("\\", "/"), SRC), "utf8")),
    );
    const used = files.flatMap((text) =>
      [...text.matchAll(/audited\(\s*"([^"]+)"/g)].map((match) => match[1]),
    );
    assert.ok(used.length > 40);
    for (const action of used) assert.ok(AUDIT_ACTIONS.includes(action), action);
  });
});
