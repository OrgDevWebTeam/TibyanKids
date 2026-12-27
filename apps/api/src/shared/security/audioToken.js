// Short-lived, signed permission for one user to listen to one recording (SEC-003)
import jwt from "jsonwebtoken";

const ALGORITHM = "HS256";
// Written into every token, so a token made for something else is refused
const AUDIENCE = "audio-recording";

/** Makes and reads the short-lived links to a recording. */
export function createAudioTokens({ secret, lifetimeSeconds }) {
  return {
    create({ recordingId, userId }) {
      return jwt.sign({ recordingId: String(recordingId), userId: String(userId) }, secret, {
        algorithm: ALGORITHM,
        audience: AUDIENCE,
        expiresIn: lifetimeSeconds,
      });
    },

    // Who may listen to what, or null when the token is wrong, changed or expired
    check(token) {
      try {
        const { recordingId, userId } = jwt.verify(token, secret, {
          algorithms: [ALGORITHM],
          audience: AUDIENCE,
        });
        return { recordingId, userId };
      } catch {
        return null;
      }
    },
  };
}
