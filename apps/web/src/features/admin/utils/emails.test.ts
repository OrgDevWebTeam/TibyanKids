import { describe, expect, it } from "vitest";
import { emptyNews, leftOut, outcomeOf, readNews, type SentNews } from "./emails";

const limits = { subject: 10, body: 20, label: 5, url: 40, people: 3 };
const draft = {
  ...emptyNews(),
  subject: " New ",
  body: "One\n\nTwo",
};

describe("outcomeOf", () => {
  const news = (more: Partial<SentNews>) =>
    ({ status: "sent", total: 5, sent: 0, failed: 0, ...more }) as SentNews;
  it("says sent only when somebody got it", () => {
    expect(outcomeOf(news({ sent: 4, failed: 1 }))).toBe("sent");
    expect(outcomeOf(news({ total: 0 }))).toBe("nobody");
    expect(outcomeOf(news({ failed: 5 }))).toBe("failed");
    expect(outcomeOf(news({ status: "sending" }))).toBe("sending");
    expect(outcomeOf(news({ status: "stopped", sent: 2 }))).toBe("stopped");
  });
  it("counts who was left out only once it is finished", () => {
    expect(leftOut(news({ sent: 3, failed: 1 }))).toBe(1);
    expect(leftOut(news({ sent: 6 }))).toBe(0);
    expect(leftOut(news({ status: "sending", sent: 1 }))).toBe(0);
  });
});

describe("readNews", () => {
  it("sends the trimmed text, and no button unless there is one", () => {
    expect(readNews({ ...draft, url: "not used" }, limits)).toEqual({
      values: {
        subject: "New",
        body: "One\n\nTwo",
        link: null,
        kind: "news",
        audience: { type: "all" },
        coupon: null,
      },
      wrong: {},
    });
  });

  it("needs every text, within the limits", () => {
    const { wrong } = readNews({ ...draft, subject: "12345678901", body: " " }, limits);
    expect(wrong).toEqual({ subject: "tooLong", body: "needed" });
  });

  it("says who it is for, and only an offer has a coupon", () => {
    const person = { id: "a", name: null, email: "a@example.com", role: "parent", plan: null };
    const chosen = {
      ...draft,
      coupon: "WELCOME",
      plans: ["family"],
      people: [{ ...person, productNews: false, offers: true }],
    };
    const target = (
      more: Partial<typeof chosen> & { kind?: "offer" | "message"; to?: "plans" | "people" },
    ) => {
      const { values, wrong } = readNews({ ...chosen, ...more }, limits);
      return [values.audience, values.coupon, wrong.audience];
    };
    expect(target({ kind: "offer", to: "plans" })).toEqual([
      { type: "plans", plans: ["family"] },
      "WELCOME",
      undefined,
    ]);
    expect(target({ kind: "message" })).toEqual([{ type: "people", ids: ["a"] }, null, undefined]);
    expect(target({ to: "plans" })[1]).toBeNull();
    expect(readNews({ ...draft, kind: "offer" }, limits).wrong).toEqual({ coupon: "needed" });
    expect(target({ to: "people", people: [] })[2]).toBe("nobody");
    expect(target({ to: "plans", plans: [] })[2]).toBe("nobody");
  });

  it("takes only an https address for the button", () => {
    const withLink = { ...draft, hasLink: true, label: "Go" };
    const at = (url: string) => readNews({ ...withLink, url }, limits).wrong.url;
    for (const url of ["", "tibyan", "http://a.com", "javascript:alert(1)"])
      expect(at(url)).toBe("badUrl");
    expect(at(`https://a.com/${"x".repeat(40)}`)).toBe("tooLong");
    expect(at(" https://a.com/new ")).toBeUndefined();
  });
});
