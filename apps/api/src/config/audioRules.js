// SEC-006: recordings are stored only when a retention time is set, and then they must be protected.
// Returns the problems found. An empty list means the settings are fine.
// Kept free of imports so it can be tested without the app settings.
export function audioSettingProblems(env) {
  const problems = [];

  // Checked even at 0 days: the bucket is still needed to delete the recordings from before
  if (env.AUDIO_STORE === "s3") {
    for (const setting of ["AUDIO_S3_BUCKET", "AUDIO_S3_REGION"]) {
      if (!env[setting]) problems.push({ setting, message: "is required when AUDIO_STORE is s3" });
    }
  }

  // 0 days means that no new recording is stored, so there is nothing more to protect
  if (env.AUDIO_RETENTION_DAYS === 0) return problems;

  // A server's own folder is lost when it is redeployed, and other servers cannot read it
  if (env.NODE_ENV === "production" && env.AUDIO_STORE !== "s3") {
    problems.push({
      setting: "AUDIO_STORE",
      message: "must be s3 in production when recordings are stored",
    });
  }

  if (!env.AUDIO_ENCRYPTION_KEY) {
    problems.push({
      setting: "AUDIO_ENCRYPTION_KEY",
      message: "is required when recordings are stored",
    });
  }

  if (!env.AUDIO_TOKEN_SECRET) {
    problems.push({
      setting: "AUDIO_TOKEN_SECRET",
      message: "is required when recordings are stored",
    });
  } else if (env.AUDIO_TOKEN_SECRET === env.JWT_SECRET) {
    problems.push({
      setting: "AUDIO_TOKEN_SECRET",
      message: "must not be the same as JWT_SECRET",
    });
  }

  return problems;
}

// Decided by Mohammad on 2026-12-19 (docs/audio-retention.md). The web app's terms say it too.
export const DECIDED_RETENTION_DAYS = 14;

/**
 * The decision, for a server that does not set it: once it has the key that encrypts recordings,
 * those a teacher reviews are kept for 14 days, and that teacher may listen. Without the key
 * nothing is stored. A value the server sets always wins.
 */
export function withAudioDecision(env) {
  const days = env.AUDIO_RETENTION_DAYS ?? (env.AUDIO_ENCRYPTION_KEY ? DECIDED_RETENTION_DAYS : 0);
  return {
    ...env,
    AUDIO_RETENTION_DAYS: days,
    TEACHER_RECORDING_ACCESS: env.TEACHER_RECORDING_ACCESS ?? (days > 0 ? "on" : "off"),
  };
}
