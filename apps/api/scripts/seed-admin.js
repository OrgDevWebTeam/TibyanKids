import mongoose from "mongoose";
import bcrypt from "bcrypt";
import config from "../src/shared/settings/env.js";
import User from "../src/features/accounts/models/User.js";

// ADMIN_ROLE is optional: a platform admin without it
const NAMES = { platform_admin: "Local Platform Admin", content_admin: "Local Content Admin" };

async function seedAdmin() {
  if (config.nodeEnv !== "development") {
    throw new Error("This script is only allowed in development.");
  }

  const localDatabase = /^mongodb:\/\/(?:[^@/]+@)?(?:localhost|127\.0\.0\.1)(?::\d+)?\//i;

  if (!localDatabase.test(config.databaseUrl)) {
    throw new Error("Only a local database is allowed.");
  }

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const role = process.env.ADMIN_ROLE || "platform_admin";

  if (!email || !password || password.length < 12) {
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters).");
  }

  if (!Object.hasOwn(NAMES, role)) {
    throw new Error(`ADMIN_ROLE must be one of: ${Object.keys(NAMES).join(", ")}.`);
  }

  await mongoose.connect(config.databaseUrl);

  const existing = await User.findOne({ email });

  if (existing) {
    throw new Error("An account with this email already exists.");
  }

  await User.create({
    name: NAMES[role],
    email,
    passwordHash: await bcrypt.hash(password, 10),
    role,
    status: "active",
    emailVerifiedAt: new Date(),
  });

  console.log(`${NAMES[role]} created: ${email}`);
}

try {
  await seedAdmin();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
