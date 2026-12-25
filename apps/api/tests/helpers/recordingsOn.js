// Import this before anything that reads the settings: recordings are kept, and teachers may listen
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.AUDIO_RETENTION_DAYS = "14";
process.env.AUDIO_DIR = path.join(tmpdir(), `recordings-${randomBytes(6).toString("hex")}`);
process.env.AUDIO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
process.env.AUDIO_TOKEN_SECRET = randomBytes(32).toString("hex");
