import jwt from "jsonwebtoken";
import config from "../config/env.js";
import User from "../Models/User.js";

export default async function authenticate(req, res, next) {
  const header = req.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ status: "fail", message: "Authentication required" });
  }

  const token = header.slice(7);

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
  } catch {
    return res.status(401).json({ status: "fail", message: "Invalid or expired token" });
  }

  const user = await User.findById(payload.userId).select(
    "role status emailVerifiedAt tokenVersion",
  );

  if (!user || user.status !== "active") {
    return res.status(401).json({ status: "fail", message: "Invalid or inactive account" });
  }

  // A token from before the last password change. Tokens made before this check existed carry no
  // version and count as 0, like an account whose password never changed.
  if ((payload.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
    return res.status(401).json({ status: "fail", message: "Invalid or expired token" });
  }

  req.user = {
    _id: user._id,
    role: user.role,
    emailVerified: Boolean(user.emailVerifiedAt),
  };
  next();
}
