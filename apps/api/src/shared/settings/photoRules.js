// Where children's profile pictures may be kept (SEC-003). Returns the problems found. An empty list
// means the settings are fine. Kept free of imports so it can be tested without the app settings.
export function photoSettingProblems(env) {
  const problems = [];

  if (env.PHOTO_STORE === "s3") {
    for (const setting of ["PHOTO_S3_BUCKET", "PHOTO_S3_REGION", "PHOTO_ENCRYPTION_KEY"]) {
      if (!env[setting]) problems.push({ setting, message: "is required when PHOTO_STORE is s3" });
    }
    // Every file in the recordings bucket without a recording is deleted (recordingRemoval.js), so
    // pictures kept there would be lost
    if (
      env.PHOTO_S3_BUCKET &&
      env.AUDIO_STORE === "s3" &&
      env.PHOTO_S3_BUCKET === env.AUDIO_S3_BUCKET
    ) {
      problems.push({ setting: "PHOTO_S3_BUCKET", message: "must not be the recordings bucket" });
    }
  } else if (env.NODE_ENV === "production") {
    // A server's own folder is lost when it is redeployed, and other servers cannot read it
    problems.push({ setting: "PHOTO_STORE", message: "must be s3 in production" });
  }

  if (env.PHOTO_ENCRYPTION_KEY && env.PHOTO_ENCRYPTION_KEY === env.AUDIO_ENCRYPTION_KEY) {
    problems.push({
      setting: "PHOTO_ENCRYPTION_KEY",
      message: "must not be the same as AUDIO_ENCRYPTION_KEY",
    });
  }

  return problems;
}
