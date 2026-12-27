// The account the platform sends email with, and what is still missing before the launch, for the
// Settings page (docs/contracts/admin-settings.md). The key goes in and never comes out again.
import PlatformSettings, { SETTINGS_ID } from "../../../shared/models/PlatformSettings.js";
import { paymentMode, readAccount } from "../../billing/services/paymentAccount.js";
import config from "../../../shared/settings/env.js";
import { lockMailKey, mailAccount, readMailAccount } from "../../../shared/settings/mailAccount.js";
import { refreshSettings, settings } from "../../../shared/settings/platformSettings.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { mailer } from "../../../shared/email/mailer.js";
import { asActiveAdmin } from "../services/adminUsers.js";

/** The email settings as the admin sees them, without the key. */
const show = (saved) => {
  const { apiKey, from, source } = readMailAccount(saved?.mail);
  return {
    version: saved?.version ?? 0,
    from,
    // saved: entered here. server: RESEND_API_KEY of the server. none: no email leaves the server
    source,
    hasKey: Boolean(apiKey),
  };
};
/** The saved settings. */
const read = (session = null) => PlatformSettings.findById(SETTINGS_ID).session(session).lean();
/** The error when the settings changed since they were read. */
const stale = () => new AppError(409, "The settings changed. Check them again", "stale");

/** GET /admin/settings/email */
export async function getMailSettings(_req, res) {
  res.set("Cache-Control", "no-store").json({ status: "success", ...show(await read()) });
}

/** POST /admin/settings/email: after the password, and only when Resend really sends with them. */
export async function saveMailSettings(req, res) {
  const { version, from, apiKey } = req.body;
  const saved = await read();
  if ((saved?.version ?? 0) !== version) throw stale();
  const before = readMailAccount(saved?.mail);
  const next = { from, apiKey: apiKey ?? before.apiKey };
  if (!next.apiKey) throw new AppError(400, "The key is missing", "key_missing");
  if (before.source === "saved" && next.from === before.from && next.apiKey === before.apiKey)
    throw new AppError(400, "Nothing to save", "unchanged");
  try {
    await mailer.tryMailAccount(next);
  } catch (error) {
    console.error("Email settings:", error.message);
    // No answer, their limit or their own problem says nothing about the key
    const refused = [400, 401, 403, 422].includes(error.status);
    throw refused
      ? new AppError(400, "Resend did not accept these settings", "email_refused")
      : new AppError(502, "Resend did not answer", "email_unavailable");
  }

  let result;
  try {
    result = await asActiveAdmin(req, async (session) => {
      const note = (field, oldValue, newValue) =>
        recordAudit({
          actor: req.user,
          action: "settings.updated",
          target: { type: "PlatformSettings" },
          meta: { field, oldValue, newValue, method: "password" },
          session,
        });
      let last;
      if (next.from !== before.from) last = await note("mailFrom", before.from ?? "not set", from);
      // Never the key or a part of it
      if (next.apiKey !== before.apiKey || !last)
        last = await note("resendApiKey", before.apiKey ? "hidden" : "not set", "changed");
      const updated = await PlatformSettings.findOneAndUpdate(
        { _id: SETTINGS_ID, version: { $eq: Number(version) } },
        {
          $set: { mail: { from, key: lockMailKey(next.apiKey) }, version: version + 1 },
        },
        { upsert: version === 0, returnDocument: "after", session },
      ).lean();
      if (!updated) throw stale();
      return { updated, auditId: last._id, auditedAt: last.createdAt };
    });
  } catch (error) {
    // Two admins saved the first change ever at the same moment
    if (error.code === 11000) throw stale();
    throw error;
  }
  await refreshSettings();
  const { updated, ...receipt } = result;
  res.set("Cache-Control", "no-store").json({ status: "success", ...show(updated), ...receipt });
}

/** What a real site needs, whether it is there and where it is set; never a value. */
export async function getReadiness(_req, res) {
  const account = await readAccount();
  const here = (key, ok) => ({ key, ok: Boolean(ok), where: "settings" });
  const server = (key, ok, variable) => ({ key, ok: Boolean(ok), where: "server", variable });
  const isLocal = (address) => /\/\/(localhost|127\.|\[::1\])/.test(address ?? "");
  res.set("Cache-Control", "no-store").json({
    status: "success",
    environment: config.nodeEnv,
    checks: [
      here("siteAddress", settings.siteAddress.startsWith("https://")),
      here("email", mailAccount()),
      here("payments", paymentMode() === "live" && account.clientSecret && account.webhookId),
      here("cards", paymentMode() === "live" && account.cards),
      here("company", account.company?.name && account.company.address),
      here("supportEmail", settings.supportEmail),
      here("google", settings.googleClientId),
      here("adminTwoStep", settings.adminTwoStep),
      server("environment", config.nodeEnv === "production", "NODE_ENV"),
      server("aiService", !isLocal(config.aiServiceUrl), "AI_SERVICE_URL"),
      server("recordings", config.audioEncryptionKey, "AUDIO_ENCRYPTION_KEY"),
      server("recordingStore", config.audioStore === "s3", "AUDIO_STORE"),
      server("photos", config.photoEncryptionKey, "PHOTO_ENCRYPTION_KEY"),
      server("photoStore", config.photoStore === "s3", "PHOTO_STORE"),
      server("contentStore", config.contentMediaStore === "s3", "CONTENT_MEDIA_STORE"),
      server("sessionVideos", config.sessionVideoKey, "SESSION_VIDEO_ENCRYPTION_KEY"),
      server("proxy", config.trustProxy > 0, "TRUST_PROXY"),
    ],
  });
}
