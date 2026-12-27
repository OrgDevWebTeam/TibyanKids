// A planet lesson's video (up to 200 MB) is written to a temporary file as it arrives, never held
// in memory. The controller removes the file when it is done with it.
import multer from "multer";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import AppError from "../AppError.js";
import { VIDEO_MAX_BYTES } from "../../features/content/services/planetVideos.js";

export const VIDEO_UPLOAD_DIR = path.join(tmpdir(), "tibyan-video-uploads");

const upload = multer({
  storage: multer.diskStorage({
    destination(req, file, done) {
      mkdirSync(VIDEO_UPLOAD_DIR, { recursive: true, mode: 0o700 });
      done(null, VIDEO_UPLOAD_DIR);
    },
    // A random name: the sender's file name never reaches the disk
    filename: (req, file, done) => done(null, randomUUID()),
  }),
  limits: {
    fileSize: VIDEO_MAX_BYTES,
    files: 1,
    // The video's length in seconds, which the browser reads (it cannot for AVI or MKV)
    fields: 1,
    fieldSize: 20,
  },
}).single("file");

/** Takes a planet's video, up to 200 MB. */
export default function planetVideoUpload(req, res, next) {
  upload(req, res, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE") {
      return next(new AppError(413, "The video is larger than 200 MB"));
    }

    if (error) {
      return next(new AppError(400, "Invalid video upload"));
    }

    if (!req.file || !req.file.size) {
      return next(new AppError(400, "A video is required"));
    }

    next();
  });
}
