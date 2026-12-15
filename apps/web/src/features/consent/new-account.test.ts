import { afterEach, describe, expect, it } from "vitest";
import { forgetNewAccount, isNewAccount, markNewAccount } from "./new-account";

afterEach(() => forgetNewAccount());

describe("the new account", () => {
  it("is no account until one is created", () => {
    expect(isNewAccount("u1")).toBe(false);
  });

  it("is the account just created, not another one", () => {
    markNewAccount("u1");
    expect(isNewAccount("u1")).toBe(true);
    expect(isNewAccount("u2")).toBe(false);
  });

  it("is forgotten once the parent answers", () => {
    markNewAccount("u1");
    forgetNewAccount();
    expect(isNewAccount("u1")).toBe(false);
  });
});
