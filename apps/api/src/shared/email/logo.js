// The logo at the top of every email. It travels inside the email (cid:), so it shows without loading
// anything from the internet: mail apps hide pictures from outside, and one could tell when an email is
// opened.
import { readFileSync } from "node:fs";

const LOGO_ID = "tibyan-kids-logo";

/** The address of the logo inside the email. */
export const LOGO_SRC = `cid:${LOGO_ID}`;

/** Twice the size it is shown in, for sharp screens. Light, for a dark background. */
const LOGO = Object.freeze({
  filename: "logo.png",
  content: readFileSync(new URL("./logo.png", import.meta.url)).toString("base64"),
  content_type: "image/png",
  content_id: LOGO_ID,
});

/** What an email with this HTML carries, as Resend takes it; undefined without the logo. */
export const picturesOf = (html) => (html?.includes(LOGO_SRC) ? [LOGO] : undefined);
