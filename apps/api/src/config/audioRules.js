// SEC-006: recordings are stored only when a retention time is set, and then they must be protected.
// Returns the problems found. An empty list means the settings are fine.
// Kept free of imports so it can be tested without the app settings.
export function audioSettingProblems(env) {
  // 0 days means that no recording is stored, so there is nothing to protect
  if (env.AUDIO_RETENTION_DAYS === 0) return [];

  const problems = [];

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
