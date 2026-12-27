import { AlertBanner, Button, TextField } from "@tibyan/ui";
import { useState } from "react";
import { useNavigate } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { type Locale } from "@/shared/i18n/config";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  logIn,
  register,
  resendEmailCode,
  type SignedInAccount,
  unverifiedAccount,
  verifyEmailCode,
} from "@/shared/session/account";
import { homeOf } from "@/shared/session/area-access";
import { getSession, signIn, signOut, useSession } from "@/shared/session/session-store";
import { type ApiResult } from "@/shared/api/client";

// Development only: signs in a test parent on the local API (apps/api), creating the account the
// first time. Real sign-in (G06) comes with its task. Production bundles do not contain this page.

// Local test accounts only: the test ID becomes the email, and every test account shares this
// password, with the capital letter and symbol the API asks of new passwords. The `.test` domain is
// reserved, so no real address can match.
const TEST_EMAIL_DOMAIN = "tibyan.test";
const TEST_PASSWORD = "Local-test-password";
// The API requires the accepted policy version at registration. This is the test value the API's
// own tests use; real sign-up sends the published version.
const TEST_POLICY_VERSION = "v1";

// The text lives here, not in the dictionaries, so it stays out of production bundles with the page.
const TEXT: Record<
  Locale,
  {
    pageTitle: string;
    heading: string;
    intro: string;
    noApi: string;
    refused: string;
    signedInAs: string;
    signOut: string;
    idLabel: string;
    idHint: string;
    start: string;
    codeLabel: string;
    codeHint: string;
    codeRefused: string;
    verify: string;
  }
> = {
  en: {
    pageTitle: "Dev session",
    heading: "Test parent session",
    intro:
      "Signs in a test parent on the local API, creating the account the first time, and keeps the session on this device until you sign out. Use a different parent ID to test a second family.",
    noApi: "The API did not answer. Is it running?",
    refused: "The API refused the test account.",
    signedInAs: "Signed in as",
    signOut: "Sign out",
    idLabel: "Test parent ID",
    idHint: "Letters, digits and dashes. The same ID always opens the same family.",
    start: "Start session",
    codeLabel: "Email code",
    codeHint: "A new account needs its 4-digit code once. The API prints it in its console.",
    codeRefused: "The API refused this code. Start again for a new one.",
    verify: "Verify and start",
  },
  ar: {
    pageTitle: "جلسة تجريبية",
    heading: "جلسة ولي أمر تجريبية",
    intro:
      "تسجّل دخول ولي أمر تجريبي على الـ API المحلي، وتنشئ الحساب في المرة الأولى، وتحفظ الجلسة على هذا الجهاز حتى تسجّل الخروج. استخدم معرّفًا مختلفًا لتجربة عائلة ثانية.",
    noApi: "لم يردّ الـ API. هل هو يعمل؟",
    refused: "رفض الـ API الحساب التجريبي.",
    signedInAs: "تم الدخول باسم",
    signOut: "تسجيل الخروج",
    idLabel: "معرّف ولي الأمر التجريبي",
    idHint: "حروف إنجليزية وأرقام وشرطات. المعرّف نفسه يفتح العائلة نفسها دائمًا.",
    start: "ابدأ الجلسة",
    codeLabel: "رمز البريد",
    codeHint: "يحتاج الحساب الجديد إلى رمزه المكوّن من 4 أرقام مرة واحدة. يطبعه الـ API في نافذته.",
    codeRefused: "رفض الـ API هذا الرمز. ابدأ من جديد لتحصل على رمز آخر.",
    verify: "تحقّق وابدأ",
  },
};

const API_COMMAND = "pnpm --filter @tibyan/api dev";

type TestSession = { account: SignedInAccount; needsCode: boolean };

/**
 * Logs the test parent in, and registers it first if the account does not exist yet. An account
 * whose email is not verified needs the code the API prints before it can be used.
 */
async function startTestSession(subject: string): Promise<ApiResult<TestSession>> {
  const email = `${subject}@${TEST_EMAIL_DOMAIN}`;
  const loggedIn = await logIn(email, TEST_PASSWORD);
  if (loggedIn.ok) {
    // The test account is a parent, who is never asked for an admin's code
    if ("twoStep" in loggedIn.data) throw new Error("This is an admin's account");
    return { ok: true, data: { account: loggedIn.data, needsCode: false } };
  }
  const unverified = unverifiedAccount(loggedIn);
  if (unverified) {
    await resendEmailCode(unverified.token);
    return { ok: true, data: { account: unverified, needsCode: true } };
  }
  if (loggedIn.error.kind !== "unauthorized") return loggedIn;
  const registered = await register({
    name: subject,
    email,
    password: TEST_PASSWORD,
    policyVersion: TEST_POLICY_VERSION,
    childConsent: true,
  });
  return registered.ok
    ? { ok: true, data: { account: registered.data, needsCode: true } }
    : registered;
}

export function Component() {
  const { locale } = useI18n();
  const text = TEXT[locale];
  const navigate = useNavigate();
  const session = useSession();
  const [subject, setSubject] = useState("dev-parent-1");
  const [problem, setProblem] = useState<"noApi" | "refused" | "codeRefused">();
  const [isWorking, setIsWorking] = useState(false);
  const [waiting, setWaiting] = useState<SignedInAccount>();
  const [code, setCode] = useState("");

  async function handleStart() {
    setIsWorking(true);
    setProblem(undefined);
    const result = await startTestSession(subject.trim());
    setIsWorking(false);
    if (!result.ok) {
      const noAnswer = result.error.kind === "network" || result.error.kind === "server";
      setProblem(noAnswer ? "noApi" : "refused");
      return;
    }
    if (result.data.needsCode) return setWaiting(result.data.account);
    open(result.data.account);
  }

  async function handleCode(account: SignedInAccount) {
    setIsWorking(true);
    setProblem(undefined);
    const checked = await verifyEmailCode(account.token, code.trim());
    setIsWorking(false);
    setCode("");
    if (checked === "verified") return open(account);
    setProblem("codeRefused");
    setWaiting(undefined);
  }

  function open({ token, account }: SignedInAccount) {
    setWaiting(undefined);
    // The email too, as the sign-in page keeps it: the parent gate checks the password with it.
    signIn(token, account, undefined, `${subject.trim()}@${TEST_EMAIL_DOMAIN}`);
    // A test teacher or admin (made by docs/tools) opens their own pages.
    const home = homeOf(getSession());
    void navigate(`/${locale}/${home}`);
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-8 sm:px-6">
      <PageTitle title={text.pageTitle} />
      <h1 className="text-2xl font-bold">{text.heading}</h1>
      <p className="max-w-xl text-ink-muted">{text.intro}</p>
      {problem && (
        <AlertBanner tone="danger">
          {text[problem]}
          {problem === "noApi" && (
            <>
              {" "}
              <code dir="ltr">{API_COMMAND}</code>
            </>
          )}
        </AlertBanner>
      )}
      {session.status === "signed-in" ? (
        <div className="flex flex-col items-start gap-3">
          <p>
            {text.signedInAs} <bdi dir="ltr">{session.account.userId}</bdi> (
            <bdi dir="ltr">{session.account.roles.join(", ")}</bdi>)
          </p>
          <Button variant="secondary" onClick={signOut}>
            {text.signOut}
          </Button>
        </div>
      ) : (
        <form
          className="flex max-w-md flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void (waiting ? handleCode(waiting) : handleStart());
          }}
        >
          {waiting && (
            <TextField
              id="dev-code"
              label={text.codeLabel}
              hint={text.codeHint}
              dir="ltr"
              inputMode="numeric"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          )}
          {!waiting && (
            <TextField
              id="dev-subject"
              label={text.idLabel}
              hint={text.idHint}
              dir="ltr"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
            />
          )}
          <Button type="submit" loading={isWorking} className="self-start">
            {waiting ? text.verify : text.start}
          </Button>
        </form>
      )}
    </main>
  );
}
