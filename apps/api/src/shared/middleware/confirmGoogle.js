// "Confirm it's you" with Google, for a parent who signs in with Google and has no password: the
// token must be for the Google account joined to this one, and just made by Google's button. Without
// a `credential` in the body it does nothing, and the route asks for the password as before.
import User from "../../features/accounts/models/User.js";
import { GoogleOffError, GoogleUnavailableError } from "../security/googleToken.js";

const MAX_AGE_MS = 5 * 60 * 1000;

/** Confirms the person with Google, in place of the password. */
export default async function confirmGoogle(req, res, next) {
  const { credential } = req.body;
  if (credential === undefined) return next();

  // 403 and not 401: the web app treats a 401 as "signed out"
  const refuse = (status, error, message) =>
    res.status(status).json({ status: "fail", error, message });

  const off = () => refuse(503, "google_off", "Google sign-in is not set up");
  const verify = req.app.locals.verifyGoogleToken;
  if (!verify) return off();
  let account;
  try {
    account = await verify(credential);
  } catch (error) {
    if (error instanceof GoogleOffError) return off();
    if (!(error instanceof GoogleUnavailableError)) throw error;
    console.error(error.message);
    return refuse(503, "google_unavailable", "Google cannot be reached, try again later");
  }
  if (!account || Date.now() - account.issuedAt.getTime() > MAX_AGE_MS) {
    return refuse(403, "google_expired", "Confirm with Google again");
  }
  const user = await User.findById(req.user._id).select("+googleId").lean();
  if (!user?.googleId || user.googleId !== account.googleId) {
    return refuse(403, "google_mismatch", "This is not the Google account of this parent");
  }
  req.confirmedWithGoogle = true;
  return next();
}
