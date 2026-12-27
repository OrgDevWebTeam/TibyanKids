import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import en from "@/shared/i18n/dictionaries/en.json";
import { Decision } from "./placement-detail";

vi.mock("@/shared/i18n/locale-data", () => ({ useI18n: () => ({ locale: "en", dict: en }) }));
vi.mock("./review-layout", () => ({ useReview: () => ({}) }));

const t = en.placementAdmin.review;
const yes = () => Promise.resolve(true);
/** A disabled button's attribute, as React writes it. */
const OFF = 'disabled=""';

function decision(status: string, mine = false) {
  return renderToStaticMarkup(
    <Decision
      version={{ code: "QC-E-4", status: status as "in_review" }}
      mine={mine}
      busy={false}
      onApprove={yes}
      onReject={yes}
      onPublish={() => undefined}
    />,
  );
}

/** The button with these words, if there is one. */
const button = (html: string, words: string) =>
  new RegExp(`<button[^>]*>${words}</button>`).exec(html)?.[0];

describe("the reviewer's decision on a placement item", () => {
  it("approves or asks for changes to a version in review", () => {
    const html = decision("in_review");
    expect(button(html, t.approve)).not.toContain(OFF);
    expect(button(html, t.reject)).toBeDefined();
    expect(button(html, t.publish)).toBeUndefined();
    expect(html).not.toContain(t.yours);
  });

  it("does not let a reviewer approve what they wrote", () => {
    const html = decision("in_review", true);
    expect(html).toContain(t.yours);
    expect(button(html, t.approve)).toContain(OFF);
  });

  it("publishes an approved version, or sends it back", () => {
    const html = decision("approved", true);
    expect(button(html, t.publish)).not.toContain(OFF);
    expect(button(html, t.reject)).toBeDefined();
    expect(button(html, t.approve)).toBeUndefined();
    // Publishing is not approving: whoever wrote it may still publish it
    expect(html).not.toContain(t.yours);
  });

  it("has nothing to decide on a version not in review", () => {
    for (const status of ["draft", "rejected", "published", "archived"]) {
      const html = decision(status);
      expect(html).toContain(t.notInReview);
      expect(html).not.toContain("<button");
    }
  });
});
