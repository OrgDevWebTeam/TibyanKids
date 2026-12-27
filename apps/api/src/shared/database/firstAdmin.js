// The first platform admin of a new server. Every other one is made with an account that exists, so
// this works only while there is none, whatever its state (docs/DEPLOYMENT.md, "Staging from a USB drive").
import bcrypt from "bcrypt";
import User from "../../features/accounts/models/User.js";
import { firstAdminSchema } from "../../features/accounts/validation/authValidation.js";
import { recordAudit } from "../security/audit.js";
import { inTransaction } from "./inTransaction.js";
import { isNobodys } from "../email/mailer.js";

/** Makes the account, or throws an Error whose message says what to change. */
export async function createFirstAdmin(input) {
  const checked = firstAdminSchema.safeParse(input);
  if (!checked.success) throw new Error(checked.error.issues.map((i) => i.message).join("\n"));
  const { name, email, password } = checked.data;
  // Its sign-in codes and a forgotten password go there
  if (isNobodys(email)) throw new Error("Use a real email address: codes are sent to it");
  if (await User.exists({ role: "platform_admin" })) {
    throw new Error("This server already has a platform admin. Nothing was changed.");
  }
  if (await User.exists({ email })) throw new Error("This email already has an account");

  const passwordHash = await bcrypt.hash(password, 10);
  return inTransaction(async (session) => {
    const [admin] = await User.create(
      [
        {
          name,
          email,
          passwordHash,
          role: "platform_admin",
          status: "active",
          emailVerifiedAt: new Date(),
        },
      ],
      { session },
    );
    await recordAudit({
      action: "user.created",
      target: { type: "User", id: admin._id },
      meta: { toRole: "platform_admin", reason: "First admin, made on the server" },
      session,
    });
    return admin;
  });
}
